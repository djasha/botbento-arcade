import { arenas } from "./maps/catalog.js";

// Shared by setup forms, offline simulation and the directory room policy.
export const choices = {
  difficulty: ["standard", "off", "beginner", "hardened", "expert"],
  botCount: ["auto", ...Array.from({length:99}, (_,i)=>i+1)],
  minutes: [7,3,5,10,15,20,0], target: [50,25,75,100,150], respawn: [2,0,4,6],
  health: [100,60,150], regen: [true,false], headshots: [false,true],
  friendlyFire: [false,true], abilities: [true,false], weapons: ["all","snipers","pistols","cqc","knives"]
};
export function cleanRules(value={}) {
  if (!value || typeof value!=="object" || Array.isArray(value)) return null;
  const out={};
  for (const [key,v] of Object.entries(value)) {
    if (!Object.hasOwn(choices,key) || !choices[key].includes(v)) return null;
    out[key]=v;
  }
  if (out.headshots && out.weapons==="knives") return null;
  return out;
}
export function matchTerms(value, mode, defaults) {
  const r=cleanRules(value) ?? {};
  return {difficulty:"standard", botCount:"auto", health:100, regen:true, abilities:true, respawn:3, ...r,
    seconds:r.minutes===undefined?defaults.seconds:r.minutes*60 || 65535,
    goal:!r.target || mode==="br"?defaults.goal:Math.ceil(r.target*({ffa:.5,hardpoint:4,domination:4}[mode]??1))};
}
export const primaryAllowed=(mode,slot)=>mode==="snipers"?[3,7,14].includes(slot):mode==="cqc"?[1,2,11,12,13].includes(slot):true;
export const slotAllowed=(mode,slot)=>slot===15 || (mode!=="knives" && (slot===4?mode!=="snipers" && mode!=="cqc":mode!=="pistols" && primaryAllowed(mode,slot)));
export function inSpawn(p,seconds) {
  return !p.engaged && (seconds<10 || Math.hypot(p.x-p.spawnX,p.z-p.spawnZ,p.y-p.spawnY)<=3);
}
export function ruleTags(r={}) {
  return [r.difficulty==="off"?"No bots":(r.difficulty??"standard")+" · "+(r.botCount??"auto"),
    r.minutes===0?"Unlimited":r.minutes && r.minutes+" min", r.target && r.target+" base", r.respawn!=null && r.respawn+"s respawn",
    r.health && r.health+" HP", r.regen===false && "No regen", r.headshots && "HS only",r.friendlyFire && "FF",r.abilities===false && "No abilities",r.weapons].filter(Boolean).join(" · ");
}
const labels=["Bot Strength","Bot Count","Time limit","Score limit","Respawn","Health","Regen","Headshots only","Friendly fire","Abilities & streaks","Weapon mode"];
export const screens={full:"Full (100%)",wide:"Wide (92%)",cinema:"Cinema (16:9)",compact:"Compact (82%)"};
export function setupRules({difficulty,botCount},rules) {
  return '<div class="bz-rules"><strong>Match Rules</strong><div>'+
    rulesForm({...rules,difficulty,botCount})+'</div></div>';
}
function ruleLabel(key,v) {
  if (key==="minutes") return v?v+" min":"Unlimited";
  if (key==="target") return v+" base";
  if (key==="respawn") return v+" s";
  if (key==="health") return v+" HP";
  if (typeof v==="boolean") return v?"On":"Off";
  return typeof v==="string"?v[0].toUpperCase()+v.slice(1):v;
}
export function rulesForm(r={},limit=23) {
  return Object.entries(choices).map(([key,values],i)=>'<label>'+labels[i]+'<select data-rule="'+key+'">'+
    values.filter(v=>key!=="botCount" || v==="auto" || v<=limit).map(v=>'<option value="'+v+'"'+(r[key]===v?' selected':'')+'>'+
      ruleLabel(key,v)+'</option>').join("")+'</select></label>').join("");
}
export function readRules(root) {
  const r={};
  for (const el of root.querySelectorAll("[data-rule]")) {
    const key=el.dataset.rule;
    r[key]=choices[key].find(v=>String(v)===el.value);
  }
  if (r.weapons==="knives") r.headshots=false;
  return r;
}

// Intermission choices are sent as bounded indices, never arbitrary client state.
export { arenas };
export const playlists=["tdm","ffa","hardpoint","domination","br"];
export const BREAK_SECONDS=8, NEXT=14;
export function nextMatch(map,mode,difficulty) {
  return {map:arenas[(arenas.indexOf(map)+1)%arenas.length],mode,difficulty,swap:false};
}
export function rotationPacket({map,mode,difficulty,swap},now=false,leader=0) {
  return Uint8Array.of(NEXT,arenas.indexOf(map),playlists.indexOf(mode),choices.difficulty.indexOf(difficulty),+swap,+now,leader).buffer;
}
export function readRotation(data) {
  if (data?.byteLength!==7) return;
  const [type,a,m,d,swap,now,leader]=new Uint8Array(data.buffer??data,data.byteOffset??0,7);
  if (type!==NEXT || !arenas[a] || !playlists[m] || !choices.difficulty[d] || swap>1 || now>1) return;
  return {map:arenas[a],mode:playlists[m],difficulty:choices.difficulty[d],swap:!!swap,now:!!now,leader};
}
