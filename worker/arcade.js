import { DurableObject } from "cloudflare:workers";
import { collection, levels } from "../src/catalog.js";
import { body, table, playerId } from "./board.js";
import { Match } from "./match.js";
import { serveSite, siteOrigin } from "./site.js";

const games=new Set(collection.map(g=>g.id));
const trusted = new Set(["https://djasha.github.io","https://botbento.com","https://app.botbento.com",siteOrigin]);
const matchPath=/^\/v1\/(board|race)\/([a-z]+)\/([a-z]+)(?:\/([0-9a-f]{32}))?$/;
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
  async fetch(request,env){
    const url=new URL(request.url);
    const origin=request.headers.get("Origin");
    if(url.pathname==="/health" && request.method==="GET")return response({ok:true,version:1});
    if(!url.pathname.startsWith("/v1/"))return serveSite(request,games);
    const path=matchPath.exec(url.pathname);
    if(!path || !games.has(path[2]) || !levels.includes(path[3]) || Boolean(path[4])!==(path[1]==="race"))
      return error("Unknown course",404);
    const room=path[1]==="race";
    if((origin || room || request.method!=="GET") && !trusted.has(origin))return error("Play from the arcade",403);
    if(request.method==="OPTIONS")return cors(new Response(null,{status:204}),origin);
    if(room ? request.method!=="GET" || request.headers.get("Upgrade")?.toLowerCase()!=="websocket" :
        !["GET","POST","DELETE"].includes(request.method))
      return cors(error("Invalid game action",405),origin);
    try{
      const source=request.headers.get("CF-Connecting-IP") || "unknown";
      const limit=room||request.method!=="GET"?env.WRITES:env.READS;
      if(!(await limit.limit({key:source})).success)return cors(error("Try again in a minute",429),origin);
      const object=env.ARCADE.get(env.ARCADE.idFromName(url.pathname));
      const result=await object.fetch(request);
      return room?result:cors(result,origin);
    }catch{
      return cors(error("The arcade service is taking a break",503),origin);
    }
  },
};

export class Arena extends DurableObject {
  constructor(ctx,env){super(ctx,env);this.match=new Match(ctx)}
  async fetch(request){
    const [,kind,game,difficulty]=matchPath.exec(new URL(request.url).pathname);
    if(kind==="race")return this.match.join(game,difficulty);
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
