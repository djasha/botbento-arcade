import { cleanRules } from "../src/games/blockzero/rules.js";
import { readFpsJson } from "./fps-profile.js";

const regions=["wnam","enam","weur","eeur","apac","me"];
const maps=["testsite","depot","skydeck"], modes=["tdm","ffa","hardpoint","domination","br"];
const lifetime=60000;
const randomId=()=>crypto.randomUUID().replaceAll("-","");
const error=(error,status=422)=>Response.json({error},{status});
export const managedRoom=/^bz_(wnam|enam|weur|eeur|apac|me)_[a-f0-9]{32}$/;
export function regionFor({continent,country,longitude}={}) {
  if (/^(JO|AE|SA|KW|BH|QA|OM|IL|PS|IQ|LB|TR|EG)$/.test(country)) return "me";
  if (continent==="NA" || continent==="SA") return Number(longitude)<-100?"wnam":"enam";
  if (continent==="AS" || continent==="OC") return "apac";
  return Number(longitude)>18?"eeur":"weur";
}
export function directory(env) {
  const ns=env.FPS_DIRECTORY;
  return ns.get(ns.idFromName("blockzero/v1"));
}
export function internalDirectory(env,path,data) {
  return directory(env).fetch(new Request("https://fps.internal/"+path,{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)
  }));
}
async function hashPasscode(passcode,salt) {
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",encoder.encode(passcode),"PBKDF2",false,["deriveBits"]);
  const hash=await crypto.subtle.deriveBits({name:"PBKDF2",salt:encoder.encode(salt),
    iterations:100000,hash:"SHA-256"},key,256);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
function view({salt,hash,ticket,reserved,players,...room}) {
  return {...room,hasPasscode:!!hash,open:!room.closed && room.humanCount+reserved<room.maxPlayers};
}
function invite(room,status=200) {
  const base="https://arcade.botbento.com/blockzero.html#";
  const params=room.roomId+"&map="+room.map+"&mode="+room.mode;
  return Response.json({...view(room),joinUrl:base+"fps="+params,watchUrl:base+"watch="+params,
    ticket:room.ticket},{status});
}
function choose(rooms,{map,mode,pings},region) {
  // Probe results are advisory and affect only this caller's selection.
  function latency(room) {
    const ms=pings?.[room.region];
    return Number.isFinite(ms) && ms>=0 && ms<=5000?ms:room.region===region?100:500;
  }
  return rooms.filter(r=>(!map || r.map===map) && (!mode || r.mode===mode) && view(r).open)
    .sort((a,b)=>Number(!!b.humanCount)-Number(!!a.humanCount) ||
      latency(a)-latency(b) || b.humanCount-a.humanCount)[0];
}

// Only /v1/fps/servers, /servers/join and /quickplay are forwarded by the edge.
// The room identity and policy are immutable for the lifetime of an invite.
export class FpsDirectory {
  constructor(ctx) {
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, updated INTEGER, listed INTEGER, data TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS expiry ON rooms(updated)");
    this.now=Date.now;
  }
  prune() { this.sql.exec("DELETE FROM rooms WHERE updated < ?",this.now()-lifetime); }
  async alarm() {
    this.prune();
    if ([...this.sql.exec("SELECT 1 FROM rooms LIMIT 1")].length)
      await this.storage.setAlarm(this.now()+lifetime);
  }
  save(room) {
    room.updatedAt=this.now();
    this.sql.exec("INSERT OR REPLACE INTO rooms VALUES(?,?,?,?)",room.roomId,room.updatedAt,
      +(room.visibility==="public" && !room.hash),JSON.stringify(room));
  }
  publicRooms() {
    return Array.from(this.sql.exec("SELECT data FROM rooms WHERE listed=1 ORDER BY updated DESC"),r=>JSON.parse(r.data));
  }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const data=request.method==="POST"?await readFpsJson(request):{};
    if (!data || typeof data!=="object" || Array.isArray(data)) return error("Expected JSON");
    this.prune();
    if (path==="/v1/fps/friends-playing" && request.method==="GET") {
      const requested=new URL(request.url).searchParams.get("handles")?.toLowerCase().split(",")??[];
      if (!requested.length || requested.length>50 || !requested.every(h=>/^[a-z0-9._-]{1,48}$/.test(h))) return error("Invalid handles");
      const wanted=new Set(requested), friends=[];
      for (const row of this.sql.exec("SELECT data FROM rooms WHERE json_extract(data,'$.visibility') IN ('open','public') ORDER BY updated DESC")) {
        const room=JSON.parse(row.data);
        if (room.hash || !["open","public"].includes(room.visibility)) continue;
        for (const player of room.players??[]) if (wanted.delete(player.handle)) friends.push({...player,room:view(room)});
        if (!wanted.size) break;
      }
      return Response.json({friends});
    }
    if (path==="/v1/fps/servers" && request.method==="GET")
      return Response.json({servers:this.publicRooms().map(view)});
    if (request.method!=="POST") return error("Method not allowed",405);
    const {passcode=""}=data;
    if (typeof passcode!=="string" || passcode.length>64) return error("Invalid passcode");
    if (["/heartbeat","/authorize","/v1/fps/servers/join"].includes(path)) {
      if (typeof data.roomId!=="string" || !managedRoom.test(data.roomId)) return error("Invalid room");
      const [row]=this.sql.exec("SELECT data FROM rooms WHERE id=?",data.roomId);
      if (!row) return error("Room expired",404);
      const room=JSON.parse(row.data);
      if (path==="/v1/fps/servers/join") {
        if (room.hash && (!passcode || await hashPasscode(passcode,room.salt)!==room.hash))
          return error("Passcode required",403);
        return invite(room);
      }
      if (room.map!==data.map || room.mode!==data.mode) return error("Wrong room",404);
      if (path==="/authorize") {
        if (room.hash && room.ticket!==data.ticket) return error("Passcode required",403);
        return Response.json(view(room));
      }
      const {humanCount,botCount,reserved,closed}=data;
      if (["public","open"].includes(room.visibility) && !room.hash) {
        room.players=(Array.isArray(data.players)?data.players:[]).slice(0,room.maxPlayers)
          .filter(p=>typeof p?.handle==="string" && /^[a-z0-9._-]{1,48}$/.test(p.handle) && typeof p.displayName==="string")
          .map(({handle,displayName})=>({handle,displayName:displayName.replace(/[<>\x00-\x1f]/g,"").slice(0,32)}));
      }
      Object.assign(room,{humanCount,botCount,reserved,closed});
      this.save(room);
      return new Response(null,{status:204});
    }
    const quick=path==="/v1/fps/quickplay";
    if (!quick && path!=="/v1/fps/servers") return error("Unknown route",404);
    const region=data.region??request.headers.get("X-Fps-Region")??"weur";
    const {map="testsite",mode="tdm"}=data;
    if (!maps.includes(map) || !modes.includes(mode) || !regions.includes(region)) return error("Invalid destination");
    if (quick) {
      const best=choose(this.publicRooms(),data,region);
      if (best) return invite(best);
    }
    const {name="Block Zero",maxPlayers=mode==="br"?100:12,botFill=true,
      voiceMode=["br","ffa"].includes(mode)?"all":"team",visibility="public"}=quick?{}:data;
    const rules=cleanRules(quick?{}:data.rules);
    if (!rules || rules.botCount>=maxPlayers) return error("Invalid match rules or bot count");
    if (typeof name!=="string" || !name.trim() || name.length>48 || /[<>\x00-\x1f]/.test(name) ||
        !Number.isInteger(maxPlayers) || maxPlayers<2 || maxPlayers>(mode==="br"?100:24) ||
        typeof botFill!=="boolean" || !["team","all","off"].includes(voiceMode) ||
        !["public","open","private"].includes(visibility) || (passcode && visibility!=="private"))
      return error("Invalid settings. Passcodes require a private room.");
    const room={roomId:"bz_"+region+"_"+randomId(),name:name.trim(),region,map,mode,maxPlayers,
      rules,botFill:botFill && rules.difficulty!=="off",voiceMode,visibility,humanCount:0,botCount:0,reserved:0,closed:false,pingHint:region};
    if (passcode) {
      room.salt=randomId();
      room.hash=await hashPasscode(passcode,room.salt);
      room.ticket=randomId();
    }
    this.save(room);
    if (await this.storage.getAlarm()===null) await this.storage.setAlarm(this.now()+lifetime);
    return invite(room,201);
  }
}
