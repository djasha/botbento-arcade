import { choices, screens } from "../src/games/blockzero/rules.js";
import { privacyOf, privacyRules } from "../src/games/blockzero/privacy.js";
import { CAMOS } from "../src/games/blockzero/awards.js";
import { bindings, cleanKeys, controllerSettings, padChoices, padRanges } from "../src/games/blockzero/input.js";
import { WEAPON_ORDER } from "../src/games/blockzero/weapons.js";
import { validBuild, validOperator } from "./fps-protocol.js";

// Private, self-reported cloud saves. Never use these counters to award a
// verified leaderboard score or use the cosmetic badge for authorization.
const {padSens:gamepad,...padDefaults}=controllerSettings();
const initial = {
  displayName:"Operator",badge:"",xp:0,rank:1,kills:0,deaths:0,wins:0,builds:[],
  operatorId:0,skins:{},achievements:[],
  settings:{...privacyOf(),fov:90,mouse:1,gamepad,touch:1,...padDefaults,keybinds:{},graphics:"auto",aa:"auto",sharpness:.3,scale:1,audio:1}
};
// Lane A career IDs. A selected finish must have its achievement in the
// merged save. Keep the wire IDs stable when display names change.
const unlocks = new Map(CAMOS.filter(c=>c.need).map(c=>[c.id,c.need]));
const issued = new Set(CAMOS.filter(c=>!c.need).map(c=>c.id));
const awards = new Set(unlocks.values());
const object=x=>x && typeof x==="object" && !Array.isArray(x);
const inRange=(x,min,max)=>Number.isFinite(x) && x>=min && x<=max;
const settingsRules={
  screenSize:x=>typeof x==="string" && Object.hasOwn(screens,x),
  difficulty:x=>choices.difficulty.includes(x), botCount:x=>choices.botCount.slice(0,24).includes(x),
  ...privacyRules,
  fov:x=>inRange(x,55,130),mouse:x=>inRange(x,.01,20),touch:x=>inRange(x,.01,20),
  ...Object.fromEntries(Object.entries(padRanges).map(([k,[,min,max]])=>[k==="padSens"?"gamepad":k,x=>inRange(x,min,max)])),
  ...Object.fromEntries(Object.entries(padChoices).map(([k,values])=>[k,x=>values.includes(x)])),
  vibration:x=>typeof x==="boolean",audio:x=>inRange(x,0,1),
  aa:x=>typeof x==="boolean" || ["auto","off","smaa","msaa"].includes(x),
  scale:x=>inRange(x,.5,1), sharpness:x=>inRange(x,0,1), sfx:x=>inRange(x,0,1),
  adsMouse:x=>inRange(x,.1,2), touchSens:x=>inRange(x,.1,5), autoSprint:x=>x===null || typeof x==="boolean",
  // Which of the five named classes is in hand. The classes travel as builds.
  loadoutSlot:x=>Number.isInteger(x) && inRange(x,0,4),
  crosshair:x=>["white","mint","gold","off"].includes(x),voiceChannel:x=>["team","all"].includes(x),
  ...Object.fromEntries("shadows bloom overlay invertY assist holdAds holdCrouch autoFire hrtf motion numbers openMic".split(" ").map(k=>[k,x=>typeof x==="boolean"])),
  graphics:x=>["auto","low","medium","high","ultra"].includes(x),
  keybinds:x=>object(x) && Object.keys(x).length<=40 && Object.entries(x).every(([action,key])=>
    Object.hasOwn(bindings,action) && typeof key==="string" && /^[a-zA-Z0-9_-]{1,32}$/.test(key))
};
const label=(x,max)=>typeof x==="string" && !/[<>\x00-\x1f\x7f]/.test(x) && new TextEncoder().encode(x).length<=max;
export function mergeProfile(current,patch) {
  if (!object(patch)) return null;
  const next=structuredClone({...initial,...current,settings:{...initial.settings,...current?.settings}});
  if (!validOperator(next.operatorId)) next.operatorId=initial.operatorId;
  const old=current?.settings;
  if (old && old.padCurve==null) {
    const {padSens,...rest}=controllerSettings({...old,padSens:old.gamepad*5});
    Object.assign(next.settings,rest,{gamepad:padSens,keybinds:cleanKeys(old.keybinds,true)});
  }
  // Resolve achievements first regardless of the order of PATCH fields.
  if (Object.hasOwn(patch,"achievements")) {
    const ids=patch.achievements;
    if (!Array.isArray(ids) || ids.length>awards.size || !ids.every(id=>awards.has(id)) ||
        new Set(ids).size!==ids.length) return null;
    next.achievements=[...new Set([...next.achievements,...ids])];
  }
  for (const [key,value] of Object.entries(patch)) {
    if (!Object.hasOwn(initial,key)) return null;
    if (key==="achievements") continue;
    if (key==="operatorId") {
      if (!validOperator(value)) return null;
      next.operatorId=value;
    } else if (key==="skins") {
      if (!object(value) || Object.keys(value).length>WEAPON_ORDER.length) return null;
      for (const [id,skin] of Object.entries(value)) {
        if (!/^(?:\d|[1-9]\d)$/.test(id) || +id>=WEAPON_ORDER.length) return null;
        if (!issued.has(skin) && (!unlocks.has(skin) || !next.achievements.includes(unlocks.get(skin)))) return null;
        next.skins[id]=skin;
      }
    } else if (key==="settings") {
      if (!object(value)) return null;
      for (const [setting,v] of Object.entries(value)) {
        if (!Object.hasOwn(settingsRules,setting) || !settingsRules[setting](v)) return null;
        next.settings[setting]=setting==="keybinds" && Object.keys(v).length?{...next.settings.keybinds,...v}:v;
      }
      if ("assistMode" in value) next.settings.assist=value.assistMode!=="off";
      else if ("assist" in value) next.settings.assistMode=value.assist?"dynamic":"off";
      if (!settingsRules.keybinds(next.settings.keybinds)) return null;
    } else if (key==="builds") {
      if (!Array.isArray(value) || value.length>12 || !value.every(b=>object(b) &&
          Object.keys(b).every(k=>["name","primary","secondary","attachments","secondaryAttachments"].includes(k)) &&
          (b.name===undefined || label(b.name,80)) && validBuild(b.primary,b.secondary,b.attachments,b.secondaryAttachments))) return null;
      next.builds=structuredClone(value);
    } else if (key==="displayName" || key==="badge") {
      if (!label(value,key==="badge"?32:20) || (key==="displayName" && !value.trim())) return null;
      next[key]=value.trim();
    } else {
      if (!Number.isInteger(value) || !inRange(value,0,key==="rank"?10000:2147483647)) return null;
      next[key]=Math.max(next[key],value);
    }
  }
  return next;
}

export async function readFpsJson(request) {
  if (!request.headers.get("Content-Type")?.startsWith("application/json") || !request.body) return null;
  const reader=request.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let body="", size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) return JSON.parse(body+decoder.decode());
      if ((size+=value.byteLength)>8192) { await reader.cancel(); return null; }
      body+=decoder.decode(value,{stream:true});
    }
  } catch { return null; }
}

export class FpsProfile {
  constructor(ctx) {
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS profile(id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
  }
  async fetch(request) {
    // Finish all asynchronous reads before the synchronous SQLite read/merge/write.
    const patch=request.method==="GET"?{}:await readFpsJson(request);
    const [row]=this.sql.exec("SELECT data FROM profile WHERE id=1");
    const profile=mergeProfile(row && JSON.parse(row.data),patch);
    if (!profile) return Response.json({error:"Invalid profile"},{status:422});
    if (request.method!=="GET") this.sql.exec("INSERT OR REPLACE INTO profile VALUES(1,?)",JSON.stringify(profile));
    return Response.json(profile);
  }
}

const credential=/^(?:Bearer [A-Za-z0-9._~+/-]{20,2048}={0,2}|Device [a-f0-9]{48})$/;
async function profileKey(auth) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("blockzero/profile/v1/"+auth));
  const key=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  return key;
}

// The edge reads only the saved settings. No identity, bearer token or
// self-reported relationship crosses the boundary into a room.
export async function matchPrivacy(auth,env,roomId) {
  if (!credential.test(auth)) return null;
  const key=await profileKey(auth);
  const stub=env.FPS_PROFILE.get(env.FPS_PROFILE.idFromName(key));
  const res=await stub.fetch(new Request("https://fps.internal/profile"));
  if (!res.ok) return null;
  const privacy=privacyOf((await res.json()).settings);
  // Optional host RPC. This binding alone knows which scoped profiles are
  // contacts. Room-scoped peer aliases expire with the access grant.
  if (env.BOTBENTO_CONTACTS && typeof roomId==="string" && /^[a-zA-Z0-9_-]{1,64}$/.test(roomId)) {
    const context=await env.BOTBENTO_CONTACTS.matchContext(key,roomId);
    const alias=v=>typeof v==="string" && /^[0-9a-f]{32}$/.test(v);
    if (alias(context?.peer)) {
      privacy.peer=context.peer;
      privacy.contacts=Array.isArray(context.contacts)?context.contacts.filter(alias).slice(0,100):[];
      privacy.invitedByFriend=context.invitedByFriend===true;
      if (privacy.showPublicHandle && /^[a-zA-Z0-9._-]{1,19}$/.test(context.handle||"")) privacy.handle=context.handle;
    }
  }
  return privacy;
}

export async function handleFpsProfile(request,env,origin) {
  const shelf=new URL(request.url).pathname==="/v1/fps/achievements";
  const headers={"Access-Control-Allow-Origin":origin,"Vary":"Origin","Cache-Control":"private, no-store",
    "Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":shelf?"GET, OPTIONS":"GET, PATCH, OPTIONS"};
  if (request.method==="OPTIONS") return new Response(null,{status:204,headers});
  if (request.method!=="GET" && (shelf || request.method!=="PATCH")) return new Response(null,{status:405,headers});
  const auth=request.headers.get("Authorization")||"";
  if (!credential.test(auth))
    return new Response(null,{status:401,headers});
  const limiter=request.method==="GET"?env.READS:env.WRITES;
  if (!(await limiter.limit({key:request.headers.get("CF-Connecting-IP")||"unknown"})).success)
    return new Response(null,{status:429,headers});
  const key=await profileKey(auth);
  const stub=env.FPS_PROFILE.get(env.FPS_PROFILE.idFromName(key));
  const result=await stub.fetch(new Request("https://fps.internal/profile",{
    method:request.method,headers:{"Content-Type":request.headers.get("Content-Type")||""},
    body:request.body,duplex:"half"
  }));
  // Only the public award vocabulary crosses into the private player shelf.
  // Never forward profile fields, provider errors or unknown identifiers.
  if (shelf) {
    if (!result.ok) return new Response(null,{status:result.status,headers});
    const {achievements}=await result.json();
    const unlocked=new Set(Array.isArray(achievements)?achievements:[]);
    return Response.json({achievements:[...awards].filter(id=>unlocked.has(id))},{headers});
  }
  return new Response(result.body,{status:result.status,headers:{...headers,"Content-Type":"application/json"}});
}
