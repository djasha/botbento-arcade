import { DurableObject } from "cloudflare:workers";
import { collection, titles, levels } from "../src/catalog.js";
import { body, table, playerId, matchCourse, objectName } from "./board.js";
import { handleFps, FpsProfile } from "./fps-room.js";
import { LiveRoom } from "./fps-live.js";
import { PARTY_PATH, handleFpsParty } from "./fps-party.js";
export { LiveRoom as FpsRoom, FpsProfile };
export { FpsDirectory } from "./fps-directory.js";
import { handleParty, ArcadeParty, partyPath } from "./party.js";
import { codePath, codeRequest, issueCode, resolveCode } from "./coop-code.js";
import { Match } from "./match.js";
import { handleReports, isReportsPath, reportCall, reportTable, reportsPath } from "./reports.js";
import { serveSite, siteOrigin } from "./site.js";
import { collectFeed, digest, friendCall, friendList, friendRequest, inside } from "./social.js";

const siteGames=new Set(titles.map(g=>g.id));
const games=new Set(collection.map(g=>g.id));
const trusted = new Set(["https://djasha.github.io","https://botbento.com","https://app.botbento.com",siteOrigin]);
const response=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const error=(message,status=400)=>response({error:message},status);

function cors(res,origin) {
  const copy = new Response(res.body,res);
  if(trusted.has(origin))copy.headers.set("Access-Control-Allow-Origin",origin);
  copy.headers.set("Vary","Origin");
  copy.headers.set("Access-Control-Allow-Methods","GET, POST, DELETE, OPTIONS");
  copy.headers.set("Access-Control-Allow-Headers","Content-Type");
  copy.headers.set("Access-Control-Max-Age","3600");
  return copy;
}

export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url);
    const origin=request.headers.get("Origin");
    if(url.pathname==="/health" && request.method==="GET")return response({ok:true,version:1});
    if(!url.pathname.startsWith("/v1/"))return serveSite(request,siteGames,fetch,ctx,env.ASSETS);
    if(url.pathname===partyPath) {
      try { return await handleParty(request,env,siteOrigin,siteGames); }
      catch { return error("Party unavailable",503); }
    }
    if(url.pathname.startsWith("/v1/fps/")) {
      // A page may always talk to the server it came from. A proxy may end TLS, so compare the host only.
      const source = origin || (request.method === "GET" && !request.headers.has("Upgrade") ? url.origin : null);
      const local = source && URL.canParse(source) && new URL(source).host === url.host;
      const pages = local ? new Set(trusted).add(source) : trusted;
      try { return await (url.pathname === PARTY_PATH ? handleFpsParty : handleFps)(request, env, pages); }
      catch { return cors(error("Multiplayer unavailable",503),origin); }
    }
    if(isReportsPath(url.pathname))return handleReports(request,env,trusted,async message=>{
      const res=await env.ARCADE.get(env.ARCADE.idFromName(reportsPath)).fetch(new Request(inside+reportsPath,{method:"POST",body:JSON.stringify(message)}));
      if(!res.ok)throw new Error("Unavailable");
      return res.json();
    });
    if(url.pathname==="/v1/feed" || url.pathname==="/v1/friends")return social(request,env,url,origin);
    if(url.pathname===codePath){
      if(!trusted.has(origin))return error("Play from the arcade",403);
      if(request.method==="OPTIONS")return cors(new Response(null,{status:204}),origin);
      if(request.method!=="POST")return cors(error("Invalid action",405),origin);
      try{
        if(!(await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP") || "unknown"})).success)
          return cors(error("Try again in a minute",429),origin);
        const invite=await resolveCode(env,(await body(request))?.code);
        if(!invite)return cors(error("Unknown code",404),origin);
        const {game,difficulty,token}=invite;
        return cors(response({game,difficulty,token}),origin);
      }catch{return cors(error("Rooms unavailable",503),origin)}
    }
    const course=matchCourse(url.pathname,games,levels);
    if(!course)return error("Unknown course",404);
    const room=course.room;
    if((origin || room || request.method!=="GET") && !trusted.has(origin))return error("Play from the arcade",403);
    if(request.method==="OPTIONS")return cors(new Response(null,{status:204}),origin);
    if(room ? request.method!=="GET" || request.headers.get("Upgrade")?.toLowerCase()!=="websocket" :
        !["GET","POST","DELETE"].includes(request.method))
      return cors(error("Invalid game action",405),origin);
    try{
      const source=request.headers.get("CF-Connecting-IP") || "unknown";
      const limit=room||request.method!=="GET"?env.WRITES:env.READS;
      if(!(await limit.limit({key:source})).success)return cors(error("Try again in a minute",429),origin);
      const name=await objectName(url.pathname,course);
      const object=env.ARCADE.get(env.ARCADE.idFromName(name));
      const target=course.kind==="race"
        ? new Request(new URL(`/v1/race/${course.game}/${course.difficulty}/${name.slice(name.lastIndexOf("/")+1)}`,url),request)
        : request;
      if(course.kind==="race"){
        target.headers.delete("X-Create-Code");
        target.headers.delete("X-Join-Only");
        if(url.search==="?code=create")target.headers.set("X-Create-Code",url.pathname.split("/").at(-1));
        if(url.search==="?join=1")target.headers.set("X-Join-Only","1");
      }
      const result=await object.fetch(target);
      return room?result:cors(result,origin);
    }catch{
      return cors(error("The arcade service is taking a break",503),origin);
    }
  },
};

// The home page: what everyone scored lately, and a player's own friends.
async function social(request,env,url,origin){
  const feed=url.pathname==="/v1/feed", method=feed?"GET":"POST";
  const own=origin && URL.canParse(origin) && new URL(origin).host===url.host;
  if(origin ? !own && !trusted.has(origin) : !feed)return error("Open this from the arcade",403);
  if(request.method==="OPTIONS")return cors(new Response(null,{status:204}),origin);
  if(request.method!==method)return cors(error("Invalid request",405),origin);
  try{
    const data=feed?null:await body(request);
    if(!feed && !data)return cors(error("Invalid request"),origin);
    const limit=feed||data.op==="read"?env.READS:env.WRITES;
    if(!(await limit.limit({key:request.headers.get("CF-Connecting-IP") || "unknown"})).success)return cors(error("Try again in a minute",429),origin);
    const call=async(name,message)=>{
      const res=await env.ARCADE.get(env.ARCADE.idFromName(name)).fetch(new Request(inside+name,{method:"POST",body:JSON.stringify(message)}));
      if(!res.ok)throw new Error("Unavailable");
      return res.json();
    };
    if(feed){
      const res=cors(response(await call("/feed",{})),origin);
      res.headers.set("Cache-Control","public, max-age=30");
      return res;
    }
    const {status,error:message,...result}=await friendRequest(data,(id,m)=>call("/friends/"+id,m),siteGames);
    return cors(message?error(message,status):response(result),origin);
  }catch{return cors(error("The arcade service is taking a break",503),origin)}
}

export class Arena extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.match=new Match(ctx)}
  // Calls from this Worker only. A visitor's request always keeps its own host.
  async internal(url,request){
    if(url.pathname==="/feed"){
      if(!this.feed || Date.now()-this.feed.at>60000){
        this.feed={at:Date.now(),data:collectFeed([...siteGames],async(game,level)=>{
          const name="/v1/board/"+game+"/"+level;
          return (await this.env.ARCADE.get(this.env.ARCADE.idFromName(name)).fetch(new Request(inside+name))).json();
        })};
        this.feed.data.catch(()=>{this.feed=null});
      }
      return response(await this.feed.data);
    }
    if(url.pathname===reportsPath){
      this.reports??=reportTable(this.ctx.storage.sql);
      return response(reportCall(this.reports,await request.json()));
    }
    if(url.pathname.startsWith("/v1/board/")){
      this.board??=table(this.ctx.storage.sql);
      return response(digest(this.ctx.storage.sql,this.board));
    }
    this.friends??=friendList(this.ctx.storage.sql,url.pathname.slice("/friends/".length));
    const result=friendCall(this.friends,await request.json());
    return result?response(result):error("Unknown request");
  }
  async fetch(request){
    const url=new URL(request.url);
    if(url.origin===inside && url.pathname===codePath)return codeRequest(this.ctx.storage,request);
    if(url.origin===inside && url.pathname===partyPath)return this.party.fetch(request);
    if(url.origin===inside)return this.internal(url,request);
    const course=matchCourse(url.pathname,games,levels);
    if(!course)return error("Unknown course",404);
    const {kind,game,difficulty}=course;
    if(kind==="race"){
      const token=request.headers.get("X-Create-Code");
      return this.match.join(game,difficulty,{
        joinOnly:request.headers.has("X-Join-Only"),
        issueCode:token ? expires=>issueCode(this.env,{game,difficulty,token,expires}) : null,
      });
    }
    if(kind==="watch")return this.match.watch(game,difficulty);
    this.board??=table(this.ctx.storage.sql);
    if(request.method==="GET")return response({rows:this.board.read()});
    const data=await body(request);
    if(!data)return error("Invalid submission");
    const player=await playerId(data.key,game+"/"+difficulty);
    if(!player)return error("Invalid player");
    if(request.method==="DELETE"){
      this.board.remove(player);
      return response({removed:true,rows:this.board.read()});
    }
    if(!Object.hasOwn(data,"run") || Object.keys(data).some(k=>!["key","run","handle"].includes(k)) ||
      ("handle" in data && (typeof data.handle !== "string" || !/^[a-z][a-z0-9_]{2,29}$/.test(data.handle))))
      return error("Use a completed replay");
    const result=await this.board.submit(player,data.run,game,difficulty,data.handle);
    return result?response(result):error("Play to the end to submit a score",422);
  }
  get party(){return this.lobby ??= new ArcadeParty(this.ctx,siteGames)}
  isParty(socket){return this.lobby || (this.group ??= this.ctx.getTags(socket).includes("party"))}
  webSocketMessage(socket,message){
    if(this.isParty(socket))return this.party.receive(socket,message);
    this.match.receive(socket,message)
  }
  webSocketClose(socket,code){
    if(this.isParty(socket))return this.party.closed(socket,code);
    try{socket.close(code===1000?1000:1001)}catch{}
    this.match.roster();
  }
  webSocketError(socket){if(this.isParty(socket))return this.party.closed(socket);try{socket.close(1011,"Connection lost")}catch{}this.match.roster()}
  async alarm(){
    if(await this.ctx.storage.get("invite"))return this.ctx.storage.deleteAll();
    if(this.lobby || this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='party'").toArray().length)
      return this.party.sweep();
    this.match.expire()
  }
}
