import { DurableObject } from "cloudflare:workers";
import { collection, titles, levels } from "../src/catalog.js";
import { body, table, playerId, matchCourse, objectName } from "./board.js";
import { handleFps, FpsProfile } from "./fps-room.js";
import { LiveRoom } from "./fps-live.js";
import { PARTY_PATH, handleFpsParty } from "./fps-party.js";
export { LiveRoom as FpsRoom, FpsProfile };
export { FpsDirectory } from "./fps-directory.js";
import { Match } from "./match.js";
import { serveSite, siteOrigin } from "./site.js";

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
    if(url.pathname.startsWith("/v1/fps/")) {
      // A page may always talk to the server it came from. A proxy may end TLS, so compare the host only.
      const source = origin || (request.method === "GET" && !request.headers.has("Upgrade") ? url.origin : null);
      const local = source && URL.canParse(source) && new URL(source).host === url.host;
      const pages = local ? new Set(trusted).add(source) : trusted;
      try { return await (url.pathname === PARTY_PATH ? handleFpsParty : handleFps)(request, env, pages); }
      catch { return cors(error("Multiplayer unavailable",503),origin); }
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
      const result=await object.fetch(target);
      return room?result:cors(result,origin);
    }catch{
      return cors(error("The arcade service is taking a break",503),origin);
    }
  },
};

export class Arena extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.match=new Match(ctx)}
  async fetch(request){
    const course=matchCourse(new URL(request.url).pathname,games,levels);
    if(!course)return error("Unknown course",404);
    const {kind,game,difficulty}=course;
    if(kind==="race")return this.match.join(game,difficulty);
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
    if(Object.keys(data).length!==2)return error("Use a completed replay");
    const result=this.board.submit(player,data.run,game,difficulty);
    return result?response(result):error("Play to the end to submit a score",422);
  }
  webSocketMessage(socket,message){this.match.receive(socket,message)}
  webSocketClose(socket,code){
    try{socket.close(code===1000?1000:1001)}catch{}
    this.match.roster();
  }
  webSocketError(socket){try{socket.close(1011,"Connection lost")}catch{}this.match.roster()}
  alarm(){this.match.expire()}
}
