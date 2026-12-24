import { playerCap, resurgenceMaps, isBattle, defaultSquad, defaultCount, cleanRules } from "../src/games/blockzero/rules.js";
import { FPS_MAPS as maps, FPS_MODES as modes } from "./fps-protocol.js";
import { defaultVisibility } from "../src/games/blockzero/privacy.js";
import { readFpsJson } from "./fps-profile.js";

const regions=["wnam","enam","weur","eeur","apac","me"];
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
function view({roomId,map,mode,region,maxPlayers,rules,botFill,voiceMode,visibility,humanCount,botCount,closed,reserved,hash}) {
  return {roomId,map,mode,region,maxPlayers,rules,...(isBattle(mode) && {squadSize:rules.squadSize??defaultSquad(mode)}),botFill,voiceMode,visibility,humanCount,botCount,closed,
    hasPasscode:!!hash,open:!closed && humanCount+reserved<maxPlayers};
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
// Resurgence without a chosen arena goes to a large one, starting with the
// first and spreading out as more lobbies open.
function dropZone(rooms) {
  const used=map=>rooms.filter(r=>r.mode==="resurgence" && r.map===map).length;
  return resurgenceMaps.reduce((best,map)=>used(map)<used(best)?map:best);
}

// Only the edge can supply X-Fps-Privacy. Grants hold a snapshot of the
// approved settings for a single room, including short reconnects.
// The room identity and policy are immutable for the lifetime of an invite.
export class FpsDirectory {
  constructor(ctx) {
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, updated INTEGER, listed INTEGER, data TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS expiry ON rooms(updated)");
    this.sql.exec("UPDATE rooms SET data=json_remove(data,'$.players') WHERE json_type(data,'$.players') IS NOT NULL");
    this.sql.exec("CREATE TABLE IF NOT EXISTS grants(token TEXT PRIMARY KEY, room TEXT, expires INTEGER, privacy TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS grantExpiry ON grants(expires)");
    this.now=Date.now;
  }
  prune() {
    this.sql.exec("DELETE FROM rooms WHERE updated < ?",this.now()-lifetime);
    this.sql.exec("DELETE FROM grants WHERE expires <= ?",this.now());
  }
  async alarm() {
    this.prune();
    if ([...this.sql.exec("SELECT 1 FROM rooms UNION ALL SELECT 1 FROM grants LIMIT 1")].length)
      await this.storage.setAlarm(this.now()+lifetime);
  }
  save(room) {
    room.updatedAt=this.now();
    this.sql.exec("INSERT OR REPLACE INTO rooms VALUES(?,?,?,?)",room.roomId,room.updatedAt,
      +(room.visibility==="public" && !room.hash),JSON.stringify(room));
  }
  publicRooms() {
    return Array.from(this.sql.exec("SELECT data FROM rooms WHERE listed=1 ORDER BY updated DESC"),r=>JSON.parse(r.data))
      .filter(r=>r.visibility==="public" && !r.hash);
  }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const data=request.method==="POST"?await readFpsJson(request):{};
    if (!data || typeof data!=="object" || Array.isArray(data)) return error("Expected JSON");
    this.prune();
    if (path==="/v1/fps/friends-playing") return error("Presence is managed by BotBento",403);
    const privacy=JSON.parse(request.headers.get("X-Fps-Privacy")||"null");
    if (path==="/v1/fps/access") {
      if (!privacy) return error("Profile required",401);
      if (typeof data.roomId!=="string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(data.roomId)) return error("Invalid room");
      const access=randomId();
      this.sql.exec("INSERT INTO grants VALUES(?,?,?,?)",access,data.roomId,this.now()+60*lifetime,JSON.stringify(privacy));
      if (await this.storage.getAlarm()===null) await this.storage.setAlarm(this.now()+lifetime);
      return Response.json({access});
    }
    if (path==="/redeem") {
      const [row]=this.sql.exec("SELECT privacy FROM grants WHERE token=? AND room=?",data.access,data.roomId);
      return row?Response.json(JSON.parse(row.privacy)):error("Invalid match access",403);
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
        // An automatic invitation requires host-verified contact status for
        // friends-only recipients. A pasted link is an explicit manual join.
        if (data.invitation && privacy?.allowInvitesFrom!=="everyone" &&
            !(privacy?.allowInvitesFrom==="friends" && privacy.invitedByFriend))
          return error("Invitation blocked by privacy settings",409);
        if (room.hash && (!passcode || await hashPasscode(passcode,room.salt)!==room.hash))
          return error("Passcode required",403);
        return invite(room);
      }
      if (path==="/authorize") {
        if (room.map!==data.map || room.mode!==data.mode) return error("Wrong room",404);
        if (room.hash && room.ticket!==data.ticket) return error("Passcode required",403);
        return Response.json(view(room));
      }
      const {humanCount,botCount,reserved,closed}=data;
      if (![humanCount,botCount,reserved].every(n=>Number.isInteger(n) && n>=0 && n<=room.maxPlayers) ||
          typeof closed!=="boolean") return error("Invalid occupancy");
      if (!maps.includes(data.map) || !modes.includes(data.mode) || room.maxPlayers>playerCap(data.map,data.mode)) return error("Invalid rotation");
      if (isBattle(data.mode)) {
        const squadSize=data.squadSize??room.rules.squadSize??defaultSquad(data.mode);
        if (!cleanRules({squadSize})) return error("Invalid squad size");
        room.rules.squadSize=squadSize;
      } else delete room.rules.squadSize;
      room.map=data.map; room.mode=data.mode;
      if (data.difficulty!==undefined && cleanRules({difficulty:data.difficulty}) && typeof data.botFill==="boolean") {
        room.rules.difficulty=data.difficulty;
        room.botFill=data.botFill;
      }
      delete room.players;
      Object.assign(room,{humanCount,botCount,reserved,closed});
      this.save(room);
      return new Response(null,{status:204});
    }
    const quick=path==="/v1/fps/quickplay";
    if (!quick && path!=="/v1/fps/servers") return error("Unknown route",404);
    const region=data.region??request.headers.get("X-Fps-Region")??"weur";
    const {mode="tdm"}=data, resurgence=mode==="resurgence";
    const {map=resurgence?dropZone(this.publicRooms()):"testsite"}=data;
    if (!maps.includes(map) || !modes.includes(mode) || !regions.includes(region)) return error("Invalid destination");
    const rules=cleanRules(data.rules), battle=isBattle(mode);
    if (!rules) return error("Invalid rules");
    if (battle) {
      const squadSize=data.squadSize??rules.squadSize??defaultSquad(mode);
      if (!cleanRules({squadSize})) return error("Invalid squad size");
      rules.squadSize=squadSize;
      delete rules.friendlyFire;
    }
    const cap=playerCap(map,mode);
    if (resurgence && rules.botCount>=cap) rules.botCount=cap-1;
    if (quick) {
      const {...wanted}=rules;
      // "Auto" asks for no particular number of bots.
      if (resurgence && wanted.botCount==="auto") delete wanted.botCount;
      const best=choose(this.publicRooms().filter(room=>Object.entries(wanted).every(([k,v])=>room.rules?.[k]===v) &&
        (!resurgence || data.map || room.humanCount || resurgenceMaps.includes(room.map))),data,region);
      if (best) return invite(best);
      // Every seat stays open to people, while bots fill the drop to its usual size.
      if (resurgence && !Number(rules.botCount)) rules.botCount=Math.min(defaultCount(mode),cap)-1;
    }
    const {name="Block Zero",maxPlayers:seats=quick && resurgence && !Number(data.rules?.botCount)?cap:battle?(Number(rules.botCount)+1||defaultCount(mode)):Math.max(12,Number(data.rules?.botCount)+1||0),botFill=true,
      voiceMode=mode==="ffa" || battle && rules.squadSize===1?"all":"team",visibility=quick?"public":defaultVisibility(privacy?.defaultRoomJoin)}=quick?{}:data;
    // The setup form can still hold a large arena's seats when a smaller one is picked.
    const maxPlayers=resurgence && Number.isInteger(seats) && seats<=100?Math.min(seats,cap):seats;
    if (rules.botCount>=maxPlayers) return error("Invalid match rules or bot count");
    if (typeof name!=="string" || !name.trim() || name.length>48 || /[<>\x00-\x1f]/.test(name) ||
        !Number.isInteger(maxPlayers) || maxPlayers<(battle?40:2) || maxPlayers>cap ||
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
