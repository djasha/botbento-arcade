import { arenas, playerCap, resurgenceMaps } from "./maps/catalog.js";

export const isBattle = mode => mode==="br" || mode==="resurgence";
export const squads = ["Solo (1)","Duo (2)","Trio (3)","Quads (4)"];
export const defaultCount = mode => mode==="resurgence"?48:50;
export const defaultSquad = mode => mode==="resurgence"?4:1;

// Shared by setup forms, offline simulation and the directory room policy.
export const choices = {
  difficulty: ["standard", "off", "beginner", "hardened", "expert"],
  botCount: ["auto", ...Array.from({length:99}, (_,i)=>i+1)],
  minutes: [7,3,4,5,10,15,20,0], target: [50,25,75,100,150], respawn: [2,0,4,6],
  health: [100,60,150], regen: [true,false], headshots: [false,true],
  friendlyFire: [false,true], abilities: [true,false], weapons: ["all","snipers","pistols","cqc","knives"]
};
export function cleanRules(value={}) {
  if (!value || typeof value!=="object" || Array.isArray(value)) return null;
  const out={};
  for (const [key,v] of Object.entries(value)) {
    if (key==="squadSize" && Number.isInteger(v) && v>=1 && v<=4) { out[key]=v; continue; }
    if (!Object.hasOwn(choices,key) || !choices[key].includes(v)) return null;
    out[key]=v;
  }
  if (out.headshots && out.weapons==="knives") return null;
  return out;
}
export function matchTerms(value, mode, defaults) {
  const r=cleanRules(value) ?? {};
  return {difficulty:"standard", botCount:"auto", health:100, regen:true, abilities:true, respawn:3, ...r,
    ...(isBattle(mode) && {squadSize:r.squadSize??defaultSquad(mode),friendlyFire:false}),
    seconds:r.minutes===undefined || (isBattle(mode) && !r.minutes)?defaults.seconds:r.minutes*60 || 65535,
    goal:!r.target || isBattle(mode)?defaults.goal:Math.ceil(r.target*({ffa:.5,hardpoint:4,domination:4}[mode]??1))};
}
export const primaryAllowed=(mode,slot)=>mode==="snipers"?[3,7,14,17].includes(slot):mode==="cqc"?[1,2,11,12,13].includes(slot):true;
export const slotAllowed=(mode,slot)=>slot===15 || (mode!=="knives" && (slot===4?mode!=="snipers" && mode!=="cqc":mode!=="pistols" && primaryAllowed(mode,slot)));
export function inSpawn(p,seconds) {
  return !p.engaged && (seconds<10 || Math.hypot(p.x-p.spawnX,p.z-p.spawnZ,p.y-p.spawnY)<=3);
}
export function ruleTags(r={}) {
  return [squads[r.squadSize-1],r.difficulty==="off"?"No bots":(r.difficulty??"standard")+" · "+(r.botCount??"auto"),
    r.minutes===0?"Unlimited":r.minutes && r.minutes+" min", r.target && r.target+" base", r.respawn!=null && r.respawn+"s respawn",
    r.health && r.health+" HP", r.regen===false && "No regen", r.headshots && "HS only",r.friendlyFire && "FF",r.abilities===false && "No abilities",r.weapons].filter(Boolean).join(" · ");
}
const labels=["Bot Strength","Bot Count","Time limit","Score limit","Respawn","Health","Regen","Headshots only","Friendly fire","Abilities & streaks","Weapon mode"];
export const screens={full:"Full (100%)",wide:"Wide (92%)",cinema:"Cinema (16:9)",compact:"Compact (82%)"};
export function setupRules({difficulty,botCount},rules,mode) {
  return '<div class="bz-rules"><strong>Match Rules</strong><div>'+
    (isBattle(mode)?rulesForm(rules,99,mode):rulesForm({...rules,difficulty,botCount}))+'</div></div>';
}
function ruleLabel(key,v) {
  if (key==="minutes") return v?v+" min":"Unlimited";
  if (key==="target") return v+" base";
  if (key==="respawn") return v+" s";
  if (key==="health") return v+" HP";
  if (typeof v==="boolean") return v?"On":"Off";
  return typeof v==="string"?v[0].toUpperCase()+v.slice(1):v;
}
export function rulesForm(r={},limit=23,mode) {
  const battle=isBattle(mode);
  return Object.entries(choices).map(([key,values],i)=>battle && ["friendlyFire","respawn","target"].includes(key)?"":'<label>'+(battle && key==="botCount"?"Combatants":labels[i])+'<select data-rule="'+key+'">'+
    values.filter(v=>!(battle && (v==="off" || v===0)) && (key!=="botCount" || v==="auto" || v<=limit && (!battle || v>=39))).map(v=>'<option value="'+v+'"'+(r[key]===v?' selected':'')+'>'+
      (battle && key==="botCount" && v!=="auto"?v+1:ruleLabel(key,v))+'</option>').join("")+'</select></label>').join("");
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
export { arenas, playerCap, resurgenceMaps };
export const playlists=["tdm","ffa","hardpoint","domination","br","resurgence"];
export const BREAK_SECONDS=8, NEXT=14;
export function nextMatch(map,mode,difficulty,squadSize=defaultSquad(mode)) {
  // Resurgence stays on the arenas that seat a full lobby.
  const pool=mode==="resurgence"?resurgenceMaps:arenas;
  return {map:pool[(pool.indexOf(map)+1)%pool.length],mode,difficulty,swap:false,...(isBattle(mode) && {squadSize})};
}
export function rotationPacket({map,mode,difficulty,swap,squadSize},now=false,leader=0) {
  // BR has no side swap. Keep the original 7-byte packet and reserve
  // values 2–5 of the teams field for its four squad sizes.
  const teams=isBattle(mode) && squadSize ? squadSize+1 : +swap;
  return Uint8Array.of(NEXT,arenas.indexOf(map),playlists.indexOf(mode),choices.difficulty.indexOf(difficulty),teams,+now,leader).buffer;
}
export function readRotation(data) {
  if (data?.byteLength!==7) return;
  const [type,a,m,d,teams,now,leader]=new Uint8Array(data.buffer??data,data.byteOffset??0,7);
  if (type!==NEXT || !arenas[a] || !playlists[m] || !choices.difficulty[d] || teams>(isBattle(playlists[m])?5:1) || now>1) return;
  return {map:arenas[a],mode:playlists[m],difficulty:choices.difficulty[d],swap:teams===1,now:!!now,leader,...(teams>=2 && {squadSize:teams-1})};
}
