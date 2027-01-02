import { CONNECT_CONFIRM } from "../../account.js";
import { inviteFpsChat } from "../../invite.js";
import { MODES } from "./sim.js";
import { WEAPONS, CLASSES, byClass, SLOTS, ATTACHMENTS, MELEE, SPRINT, allows, tune, rankOf, LEVELS } from "./weapons.js";
import { connectionStatus, connectionText, slotAction, slotBar } from "./loadouts.js";
import { emblem, icon, postcard, gunIcon } from "./icons.js";
import { cloneSlot, cloneTarget, factoryFitted, owns, resetAttachments, resetSettings } from "./profile.js";
import { privacyFields } from "./privacy.js";
import { assets, canStream, fileUrl } from "./assets.js";
import { drawFinish } from "./finishes.js";
import { ACHIEVEMENT_XP, CAMOS, ACHIEVEMENTS, progress, careerSummary, weaponMastery, nextUnlocks } from "./awards.js";
import { isBattle, squads, defaultSquad, screens, setupRules, readRules, choices, matchTerms } from "./rules.js";
import { bindings as defaults, padRanges, padChoices, padLabel, badge, menuPad, navigate } from "./input.js";
import { glass, mount } from "./ui-style.js";
import { drawMapBlueprint, mapMeta } from "./map-blueprint.js";
import { playerCap } from "./maps/catalog.js";
import { crest } from "./brand.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const cap = s => s[0].toUpperCase() + s.slice(1);
const choice = (id, name = cap(id)) => ({id, name});
const options = ids => ids.map(id => choice(id));
const pages = {home:"Play",loadout:"Loadout",settings:"Settings"};
const groups = {
  Graphics: [
    ["graphics","Quality preset",["auto","low","medium","high","ultra"]],
    ["aa","Anti-aliasing",["auto","smaa","msaa","off"]], ["sharpness","Sharpness",0,1,.01],
    ["scale","Render scale",.5,1,.05], ["shadows","Shadows"], ["bloom","Bloom"],
    ["fov","Field of view",75,115,1],
  ],
  "Gameplay & HUD":[["crosshair","Crosshair",["white","mint","gold","off"]], ["overlay","FPS / ping"], ["numbers","Damage numbers"], ["motion","Reduced motion"],
  ],
  "Controls & shortcuts": [],
  "Audio & voice": [["openMic","Open mic when connected"],["voiceChannel","Channel",["team","all"]],["master","Master volume",0,1,.01],["sfx","Effects volume",0,1,.01],["hrtf","Spatial audio · HRTF"]],
  "Account & Privacy": [],
};
// Wave 38C — one tap sets what costs frames. FOV, sharpness and screen size stay the player's own.
export const quickProfiles = {
  smooth:{label:"Smooth (Max FPS)",name:"Smooth",note:"Max FPS",set:{graphics:"medium",scale:.85,aa:"auto",shadows:true,bloom:true}},
  balanced:{label:"Balanced (Auto)",name:"Balanced",note:"Auto",set:{graphics:"auto",scale:1,aa:"auto",shadows:true,bloom:true}},
  high:{label:"High Visuals",name:"High",note:"Visuals",set:{graphics:"high",scale:1,aa:"smaa",shadows:true,bloom:true}},
  ultra:{label:"Ultra Showcase",name:"Ultra",note:"Showcase",set:{graphics:"ultra",scale:1,aa:"smaa",shadows:true,bloom:true}},
};
// Profiles saved before the anti-aliasing list hold a switch.
const aaMode = aa => typeof aa==="boolean" ? (aa?"auto":"off") : aa ?? "auto";
/** The profile these settings are exactly, or "custom". */
export function matchProfile(s) {
  const now={graphics:s.graphics??"auto",scale:s.scale??1,aa:aaMode(s.aa),shadows:s.shadows!==false,bloom:s.bloom!==false};
  return Object.keys(quickProfiles).find(id=>Object.entries(quickProfiles[id].set)
    .every(([key,value])=>key==="scale"?Math.abs(now.scale-value)<.001:now[key]===value)) ?? "custom";
}
const profileLabel = id => quickProfiles[id]?.label ?? "Custom";
/** What these settings draw. Anti-aliasing and bloom follow resolveAA and bloomLevels in post.js. */
export function visualSummary(s) {
  const graphics=s.graphics??"auto", chosen=aaMode(s.aa);
  return { fov:Math.round(s.fov??90), scale:Math.round((s.scale??1)*100), auto:chosen==="auto",
    aa:chosen!=="auto"?chosen:["high","ultra"].includes(graphics)?"smaa":graphics==="low"?"off":"msaa",
    shadows:s.shadows!==false, bloom:s.bloom!==false && graphics!=="low" };
}
function summaryBody(s) {
  const v=visualSummary(s), half=v.fov*Math.PI/360, at=n=>+n.toFixed(1);
  const x=24*Math.sin(half), y=at(28-24*Math.cos(half));
  const fx=(key,text,on)=>`<li data-fx="${key}" class="${on?"on":"off"}">${text}</li>`;
  return `<div class="readout" data-readout="fov"><svg viewBox="0 0 48 30" aria-hidden="true"><path d="M24 28L${at(24-x)} ${y}A24 24 0 0 1 ${at(24+x)} ${y}Z"/></svg>FOV <b>${v.fov}°</b></div>
    <div class="readout" data-readout="scale">Effective scale <b>${v.scale}%</b></div>
    <ul aria-label="Active effects">${fx("aa","AA "+({smaa:"SMAA",msaa:v.auto?"MSAA 2×":"MSAA 4×",off:"Off"})[v.aa]+(v.auto && v.aa!=="off"?" · Auto":""),v.aa!=="off")+
      fx("shadows","Shadows "+(v.shadows?"On":"Off"),v.shadows)+fx("bloom","Bloom "+(v.bloom?"On":"Off"),v.bloom)}</ul>
    ${(s.graphics??"auto")==="auto"?"<small>Auto quality fits the detail to your device and may skip bloom on phones.</small>":""}`;
}
/** The match reticle and read-outs over a bright and a dark backdrop. */
export function hudPreview(s) {
  const crosshair=["mint","gold","off"].includes(s.crosshair)?s.crosshair:"white";
  const numbers=s.numbers!==false, overlay=!!s.overlay, still=s.motion===false;
  const half=(cls,name)=>`<div class="${cls}">${crosshair==="off"?"":'<i class="reticle"><b></b><b></b><b></b><b></b></i>'}${numbers?"<em>28</em>":""}<span>${name}</span></div>`;
  const flag=(key,name,on)=>`<li data-flag="${key}" class="${on?"on":"off"}">${name} <b>${on?"On":"Off"}</b></li>`;
  const spoken="HUD preview in daylight and neon night: "+(crosshair==="off"?"crosshair off":crosshair+" crosshair")+
    ", damage numbers "+(numbers?"on":"off")+", FPS and ping "+(overlay?"on":"off");
  return `<div class="hud-preview" data-crosshair="${crosshair}">
    <div class="hud-scene" role="img" aria-label="${spoken}">${half("day","Daylight")}${half("night","Neon night")}
      ${overlay?'<p class="net-sample">120 FPS · 28 MS</p>':""}${crosshair==="off"?'<p class="reticle-off">Crosshair off</p>':""}</div>
    <ul>${flag("numbers","Damage numbers",numbers)+flag("overlay","FPS / ping",overlay)+flag("motion","Reduced motion",still)}</ul>
  </div>`;
}
const controlGroup="Controls & shortcuts";
const padRow=(id,title)=>[id,title,...(padChoices[id]?[padChoices[id]]:padRanges[id].slice(1))];
const controlRows={
  general:[["autoSprint","Always sprint"],["holdAds","Hold to aim"],["holdCrouch","Hold to crouch"],["invertY","Invert Y"]],
  kbm:[["mouse","Mouse sensitivity",.01,20,.01],["adsMouse","ADS multiplier",.1,2,.05]],
  gamepad:[
    padRow("padLayout","Button preset"),padRow("padSens","Horizontal sensitivity"),padRow("padSensY","Vertical ratio"),
    padRow("padAds","ADS multiplier"),padRow("padCurve","Aim response curve"),padRow("padTurnBoost","Outer turn boost"),
    padRow("deadzone","Left stick deadzone"),padRow("deadzoneRight","Right stick deadzone"),padRow("assistMode","Aim assist mode"),
    ["vibration","Vibration"],padRow("padGlyphs","Button icons"),
  ],
  touch:[["touchSens","Touch sensitivity",.1,5,.05],["touchScale","Touch controls size",.6,1.6,.05],["autoFire","Touch auto-fire"]],
};
const controlTypes={general:"General",kbm:"Mouse & Keyboard",gamepad:"Controller",touch:"Touch"};
const padTitles={bumperJumper:"Bumper Jumper",stickAndMove:"Stick & Move",xbox:"Xbox",ps:"PlayStation",switch:"Switch"};
const guide={jump:"Jump",crouch:"Crouch / Slide",melee:"Melee",reload:"Reload / Use",swap:"Swap",sprint:"Sprint",
  ads:"Aim",fire:"Fire",frag:"Grenade",tactical:"Ping",ability:"Ability",quick:"Loadout",utility:"Cycle / Hold to inspect",streak1:"Use streak",ping:"Ping twice for danger",pause:"Pause"};
// Every action with a key of its own, in the order a player looks for them.
const actions = {
  Movement: {forward:"Move forward",back:"Move back",left:"Move left",right:"Move right",sprint:"Sprint",walk:"Walk quietly",jump:"Jump · Climb",crouch:"Crouch · Slide"},
  Combat: {fire:"Fire",ads:"Aim down sights",reload:"Reload",melee:"Melee",swap:"Last weapon",primary:"Primary weapon",secondary:"Secondary weapon",knife:"Knife",
    grenade:"Throw grenade (number key)",frag:"Throw grenade",utility:"Cycle grenade type",ability:"Operator ability",inspect:"Inspect weapon",
    streak1:"UAV · 3 eliminations",streak2:"Overclock · 5 eliminations",streak3:"Orbital Strike · 7 eliminations"},
  "Squad & voice": {ping:"Tactical ping",talk:"Push to talk",mute:"Mute microphone",deafen:"Deafen voice chat",radio:"Tactical radio",chat:"All chat",teamChat:"Team chat"},
  "Match & menus": {quick:"Quick loadout · Field supply loadout",scoreboard:"Scoreboard",help:"In-game help",pause:"Pause menu"},
};
const actionName = id => Object.values(actions).find(list=>list[id])?.[id] ?? cap(id);
const keyName = code => ({Mouse0:"LMB",Mouse1:"MMB",Mouse2:"RMB",ShiftLeft:"Shift",ControlLeft:"Ctrl",AltLeft:"Alt",ShiftRight:"Right Shift",ControlRight:"Right Ctrl",AltRight:"Right Alt",
  Escape:"Esc",Backquote:"`",Minus:"-",Equal:"=",BracketLeft:"[",BracketRight:"]",Backslash:"\\",Semicolon:";",Quote:"'",Comma:",",Period:".",Slash:"/"})[code]
  ?? code.replace(/^(Key|Digit)/,"").replace(/^Mouse(\d)$/,(_,n)=>"Mouse "+(+n+1)).replace(/^Arrow/,"").replace(/^Numpad(.+)$/,"Num $1");
// The match and the page listen for these themselves, so a binding there would do two things.
const reserved = /^F([2-6]|11)$/;
// Notices that only confirm something leave by themselves. Errors, links and calls to act stay until the player moves on.
const passing = /^(Invite link copied|Spectator link copied|Cloud synced|Swapped with|All settings restored|Controls restored)/;
const kitNotice = /^(Cloned to Slot|Attachments reset)/;
const SIDES = [{id:0,name:"Balance teams"},{id:1,name:"Alpha"},{id:2,name:"Bravo"}];
// Domination runs on the directory simulation, including in private rooms.
const onlineModes = {...MODES, domination:{id:"domination",name:"Domination",teams:true,goal:200,seconds:420}};
// Single-stroke insignia shared by the featured mode and its playlist.
const playlists = {
  tdm:["Outscore the opposing team.","M6 6l7 2 22 22-5 5L8 13zM24 31l7-7m1 8 4 4M6 36l9-9M8 24l10 10M26 15l7-7 4-1-1 5-7 7"],
  resurgence:["Keep a squadmate alive to redeploy.","M7 19a15 15 0 1 1 4 13M2 12l5 8 8-5M21 29V14m-7 7 7-7 7 7"],
  hardpoint:["Hold the rotating zone to score.","M21 3 39 21 21 39 3 21zM21 13l8 8-8 8-8-8zM21 1v8m0 24v8M1 21h8m24 0h8"],
  domination:["Capture and defend three flags.","M7 38V6l12-3 6 6 11-2v17l-12 2-6-6-11 3M2 38h11"],
  ffa:["Hunt every rival for the most kills.","M21 6a15 15 0 1 1 0 30 15 15 0 1 1 0-30ZM21 1v12m0 16v12M1 21h12m16 0h12M18 21l3-3 3 3-3 3z"],
  br:["Survive the ring. Be the last squad standing.","M3 19a18 15 0 0 1 36 0l-6-2-6 2-6-2-6 2-6-2zM15 19Q15 4 21 4t6 15M3 19l16 16m20-16L23 35M15 19l5 16m7-16-5 16M18 35h6v4h-6z"],
};
const modeName = id => id==="ffa"?"Free for All":onlineModes[id].name;
const insignia = id => `<svg class="insignia" aria-hidden="true" viewBox="0 0 42 42" fill="none" stroke="currentColor" stroke-width="2.4"><path d="${playlists[id][1]}"/></svg>`;
const photo = map => /^(data:image\/|blob:)/.test(map.preview) ? `<img alt="" data-arena="${esc(map.id)}" src="${esc(map.preview)}">` : "";
const blueprint = id => `<canvas aria-hidden="true" data-blueprint="${esc(id)}"></canvas>`;
const dimensions = meta => meta.width+"×"+meta.depth+" m";
// A label is its text, or [text, class] for one with a colour of its own.
const chips = labels => labels.filter(Boolean).map(l=>{
  const [text,cls]=[l].flat();
  return `<span${cls?` class="${cls}"`:""}>${esc(text)}</span>`;
}).join("");
// One dotted line to read or copy. With room to spare the sheet hides the dots and gives each fact a plate.
const facts = labels => labels.filter(Boolean).map(l=>{
  const [text,cls]=[l].flat();
  return `<b${cls?` class="${cls}"`:""}>${esc(text)}</b>`;
}).join('<span class="dot"> · </span>');
const mark = d => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="${d}"/></svg>`;
const marks = {
  ride:mark("M4 17H2v-5l3-1 3-5h8l4 5 2 1v5h-2M9 17h6M4 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M15 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0"),
  redeploy:mark("M4 11a8.5 8.5 0 1 1 2 7M1 7l3 5 5-3M12.5 17V9m-4 4 4-4 4 4"),
};

const TIPS = [
  "Slide with Ctrl while sprinting. You can aim, fire and jump out of it.", "Jump at a ledge to pull yourself up. Most cover can be climbed.",
  "Three eliminations in one life call the UAV. Five give Overclock, seven an Orbital Strike.", "Head, upper body and lower body take different damage. Aim high.",
  "A suppressor keeps you off the enemy radar when you fire.", "Rounds pass through teammates. They will still flinch, so mind your lane.",
  "The olive, watermelon and tatreez finishes are earned with achievements. See Career.", "Crouch behind cover: your hitbox drops with your view.",
];
const metrics = [
  ["Magazine",w=>w.mag,50],["Range",w=>w.launcher?undefined:w.falloff[0],90," m"],["Shell speed",w=>w.launcher?.speed,45," m/s"],
  ["Aim time",w=>w.ads*1000,420," ms",true],["Recoil",w=>w.recoil.pitch,4,"°",true],
  ["Reload",w=>w.reload,4," s",true],["RPM",w=>w.rpm,1100],["Sprint",w=>w.move*SPRINT,9," m/s"],["Hip spread",w=>w.hip,6,"°",true],
];
const zones=[["Head","head"],["Chest","damage"],["Limbs","lower"]];
// Compare the displayed numbers, including the sign on lower-is-better stats.
// A launcher's shell speed and a rifle's falloff have no common baseline.
export function compareStats(equipped, candidate=equipped) {
  function row(name, before, after, max, unit="", lower=false) {
    const value=+after.toFixed(2), base=+(before??after).toFixed(2);
    const delta=+(value-base).toFixed(2), scale=Math.max(max,base,value);
    return {name,value,unit,delta,tone:!delta?"":(delta<0)===lower?"gain":"loss",
      start:100*Math.min(base,value)/scale,width:100*Math.abs(delta)/scale};
  }
  const stats=[];
  for (const [name,get,max,unit,lower] of metrics) {
    const value=get(candidate);
    if (value!=null) stats.push(row(name,get(equipped),value,max,unit,lower));
  }
  // Compare complete shots even when a shotgun fires several pellets.
  const base=equipped.launcher?candidate:equipped;
  const max=Math.max(base.head*base.pellets,candidate.head*candidate.pellets);
  const damage=candidate.launcher?[]:zones.map(([name,key])=>row(name,base[key]*base.pellets,candidate[key]*candidate.pellets,max));
  return {stats,damage};
}
function gunStats(equipped,candidate=equipped,label="") {
  const {stats,damage}=compareStats(equipped,candidate), shell=candidate.launcher;
  const badge=r=>r.delta?`<em class="delta ${r.tone}">${r.delta>0?"+":""}${r.delta}${r.unit}</em>`:"";
  const bar=r=>`<div class="track"><i style="width:${r.start}%"></i>${r.delta?`<i class="${r.tone}" style="width:${r.width}%"></i>`:""}</div>`;
  const heading=`<h2>${gunIcon(equipped.id)}${esc(equipped.name)}<span class="comparing">${label?icon("arrow")+esc(label):"Equipped"}</span></h2>`;
  const hit=shell?[["Direct hit",shell.direct,"1 shot to kill"],["Blast",shell.damage+"–"+shell.edge,"centre to edge"],["Radius",shell.radius+" m","walls stop it"]]
    .map(([name,value,note])=>`<div>${name}<strong>${value}</strong><small>${note}</small>${bar({start:100})}</div>`).join(""):damage.map(r=>{
      const shots=Math.ceil(100/r.value), pellets=candidate.pellets;
      const value=pellets>1 && !r.delta?r.value/pellets+"×"+pellets:r.value;
      return `<div data-stat="${r.name}">${r.name}<strong>${value}${badge(r)}</strong><small>${shots} shot${shots===1?"":"s"} to kill</small>${bar(r)}</div>`;
    }).join("");
  return heading+`<div class="damage">${hit}</div>`+stats.map(r=>
    `<div data-stat="${r.name}">${r.name}<b>${r.value}${r.unit}${badge(r)}</b>${bar(r)}</div>`).join("");
}
// The blade everybody carries: the same row format, read from what the simulation swings.
const DRAW = .22;
const bladeMetrics = [["Swing speed",MELEE.time,1,"s"],["Lunge reach",MELEE.range,3," m"],["Draw time",DRAW*1000,420,"ms"]];
const smithTabs = ["primary","secondary","operator","melee"];
const btn = (key, html, cls="", attrs="") => `<button type="button" data-do="${esc(key)}" class="${cls}" ${attrs}>${html}</button>`;
const groupLabel = {Graphics:"Graphics","Gameplay & HUD":"Gameplay","Controls & shortcuts":"Controls","Audio & voice":"Audio","Account & Privacy":"Account"};
const tabs = (key, labels, current) => `<div class="tabs">${labels.map(s=>btn(key+":"+s,esc(key==="group"?groupLabel[s]:cap(s)),"",'aria-pressed="'+(current===s)+'"')).join("")}</div>`;
const swatch = (id, height=128) => `<canvas aria-hidden="true" class="swatch" width="512" height="${height}" data-skin="${id}"></canvas>`;
const track = (label, fraction) => `<div class="track" role="progressbar" aria-label="${label}" aria-valuenow="${Math.round(fraction*1000)/10}"><i class="gain" style="width:${100*fraction}%"></i></div>`;
const xpBadge = xp => `<em class="xp-badge">+${xp} XP</em>`;
const figures = stats => Object.entries(stats).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");

function spotlight(a) {
  const unit=a.stat==="hold"?" s":"";
  return `<div class="chase">${swatch(a.camoId,512)}<div>
    <div class="career-line"><strong>${a.camoName}</strong>${xpBadge(a.xp)}</div>
    <small>${a.note}</small>${track(a.name,a.progress)}
    <div class="career-line"><span>${a.current} / ${a.goal}${unit} · ${a.percent}%</span><b>${a.remaining}${unit} left</b></div>
  </div></div>`;
}
function masteryCard(m) {
  return `<div data-class="${m.stat}" data-tier="${m.tier}">
    <div class="career-line"><strong>${m.name}</strong><b>${m.tier}</b></div>
    <div class="career-line">${gunIcon(byClass(m.stat)[0]??"melee")}<span>${m.kills} kills</span><small>${m.nextTier?m.nextTier+" at "+m.target:"Max tier"}</small></div>
    ${track(m.name,m.progress)}
  </div>`;
}
const pretty = (key,v) => ["scale","sharpness","master","sfx","touchScale","deadzone","deadzoneRight","padTurnBoost","padSensY","padAds"].includes(key) ? Math.round(v*100)+"%" : String(v);
const controls = "button:not(:disabled),input:not(:disabled),select,summary";

const shortPart = { iron:"Iron", holo:"Red dot", reflex:"2×", scope:"Scope", acog:"ACOG",
  standard:"Stock", compensator:"Comp", brake:"Brake", foregrip:"Vertical", angled:"Angled", laser:"Laser" };

function attachmentCard(weapon, key, build) {
  const list=ATTACHMENTS[key].filter(o=>allows(weapon,key,o.id));
  const index=Math.max(0,list.findIndex(o=>o.id===build[key]));
  const pips=list.map((_,i)=>`<i class="${i===index?"lit":""}"></i>`).join("");
  const chips=list.map((o,i)=>btn("part:"+key+":"+o.id,esc(shortPart[o.id]??o.name),"part",
    `aria-label="${esc(o.name)}" title="${esc(o.name+" · "+o.note)}" aria-pressed="${i===index}"`)).join("");
  return `<div class="attachment" role="group" aria-label="${cap(key)}">
    <div class="part-title">${icon(key)}<b>${cap(key)}</b><span>${index+1} / ${list.length}</span><span class="pips" aria-hidden="true">${pips}</span></div>
    <strong>${esc(list[index].name)}</strong><div class="parts">${chips}</div><small>${esc(list[index].note)}</small></div>`;
}

// The operator card and Ready bar share a row on phones, leaving the full
// width of the turntable for the squad.
const squadCss = `
.bz.lobby{
  &:has(.squadded){background:linear-gradient(90deg,#070b0e88,transparent 24% 76%,#070b0e66),linear-gradient(#070b0ea6,transparent 26% 66%,#070b0e99)}
  &:has(.squadded):before{mask-image:linear-gradient(100deg,black,transparent 30%)}
  @container (width >= 1050px){
    & .home.squadded{--brand-width:clamp(250px,21cqw,410px);--setup-width:clamp(342px,26cqw,448px)}
    & .home.squadded .brand{width:var(--brand-width)}
    & .home.squadded .setup{width:var(--setup-width)}
    & .home.squadded .champion{width:auto;inset-inline:calc(var(--pad) + var(--brand-width)) calc(var(--pad) + var(--setup-width))}
  }
  & .squad-bar{display:flex;align-items:stretch;gap:.4em;width:100%;min-width:0;${glass}padding:.35em;font:1.2em/1 var(--num);letter-spacing:.08em}
  & .squad-bar>strong{display:flex;align-items:center;gap:.4em;flex:1;min-width:0;padding-left:.55em;font-weight:400;color:white;white-space:nowrap}
  & .squad-bar>strong b{color:var(--mint);font-weight:400}
  & .squad-names{display:none;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--pale);font:12px/1.2 Arial,sans-serif;letter-spacing:0}
  & .squad-bar button{flex:none;justify-content:center;min-height:36px;padding:.3em .8em;border-radius:0;font:inherit;letter-spacing:inherit;color:var(--pale);border:1px solid var(--line)}
  & .squad-bar button[aria-pressed=true]{color:#071519;background:var(--mint);border-color:var(--mint)}
  & .squad-bar.down>strong{color:#ffcf6b;white-space:normal;min-height:36px;line-height:1.15}
  & .squad-bar.down .squad-dot{background:#ffcf6b;box-shadow:0 0 7px #ffcf6b}
  & .squad-bar.offline>strong{color:#ff6b6b}
  & .squad-bar.offline .squad-dot{background:#ff6b6b;box-shadow:0 0 7px #ff6b6b}
  & .squad-bar .squad-retry{color:#ff6b6b;border-color:#ff6b6b}
  @media (prefers-reduced-motion:no-preference){ &:not(.still) .squad-bar.down:not(.offline) .squad-dot{animation:bz-line 1.2s ease-in-out infinite alternate} }
  & .squad-tags{position:absolute;inset:0;pointer-events:none}
  & .squad-tag{position:absolute;visibility:hidden;width:max-content;padding:5px 9px;background:linear-gradient(115deg,#102531e8,#081017bf);border:1px solid #d7faff40;border-left:2px solid var(--mint);box-shadow:0 3px 10px #0005;color:white;text-align:left;white-space:nowrap}
  & .squad-tag.placed{visibility:visible;transform:translate(-50%,-100%)}
  & .squad-tag.away{visibility:hidden}
  & .squad-tag.host{border-color:var(--gold)}
  & .squad-tag b{display:flex;align-items:center;gap:6px;font:18px/1 var(--num);letter-spacing:.06em}
  & .squad-tag b span,& .squad-tag small{overflow:hidden;text-overflow:ellipsis}
  & .squad-tag small{display:block;margin-top:2px;font:600 10px/1.1 Arial,sans-serif;letter-spacing:.12em;color:var(--pale)}
  & .squad-tag i{flex:none;font:600 9px/1 Arial,sans-serif;letter-spacing:.08em}
  & .squad-tag .lit{width:7px;height:7px;background:var(--mint);box-shadow:0 0 6px #4fe9da99}
  & .squad-tag .crown{color:var(--gold)}
  @container (width < 710px) and (height >= 665px){
    & .home.squadded{gap:6px}
    & .home.squadded .brand{order:-1;position:static;width:min(100%,450px);margin:0;grid-template-columns:20% minmax(0,1fr) auto;gap:8px;align-items:center}
    & .squadded .stitch,& .squadded .studio small{display:none}
    & .squadded .studio{height:100%;justify-content:center;padding:3px}
    & .squadded .studio .op-change{padding:0;border:0;font-size:11px}
    & .home.squadded .squad-bar{font-size:15px;padding:3px}
    & .squadded .squad-bar button{padding-inline:.55em}
    & .home.squadded .champion{height:clamp(130px,100cqh - 510px,310px)}
    & .home.squadded .setup{gap:5px;padding:10px}
    & .squad-tag{padding:3px 5px}
    & .squad-tag b{font-size:14px;gap:4px;letter-spacing:.02em}
    & .squad-tag small{font-size:9px;letter-spacing:.04em}
    & .squad-tag .crown{font-size:0}
    & .squad-tag .crown:after{content:"★";font-size:10px}
  }
  @container (width < 710px) and (height < 665px){
    & .home.squadded{gap:6px}
    & .home.squadded .brand{display:contents}
    & .home.squadded .brand>:not(.squad-bar){display:none}
    & .home .squad-bar{position:static;flex:none;width:min(100%,450px)}
    & .squad-names{display:block}
  }
  @container (height < 495px){
    & .home.squadded{flex-direction:column;gap:4px}
    & .home.squadded .brand{display:contents}
    & .home.squadded .brand>:not(.squad-bar){display:none}
    & .home .squad-bar{position:static;flex:none;width:min(100%,740px);font-size:14px;padding:2px}
    & .home .squad-bar button{min-height:28px}
    & .home.squadded .setup,& .home.squadded .setup:has([data-do=online]){flex:1;min-height:0;margin:0 auto}
    & .squad-names{display:block}
  }
}`;

export function createLobby(root,{profile,maps,looks,label,on,portable=false}) {
  const el = mount(root,"lobby");
  const state = {mode:"tdm",map:maps[0].id,rules:{},room:"",team:0,status:"",online:true,invited:false};
  let filter="all", battleCount="auto", squadSize, copied=false, copyTimer;
  // Everyone else in the lobby of this room code. The host picks the match for all.
  const friends=()=>queue==="online" && state.party?.members || [];
  // The line to the squad, as party.js reports it. A broken one takes the squad's place on screen.
  const squadLine=()=>queue==="online" ? state.squadLink?.state : undefined;
  const squadDown=()=>squadLine()==="reconnecting" || squadLine()==="offline";
  const squadShown=()=>friends().length>0 || squadDown();
  const roomDot=()=>squadLine()==="connected" && !friends().length ? '<i class="squad-dot" role="img" aria-label="Squad line connected"></i>' : "";
  const guest=()=>friends().length>0 && !state.party.host;
  let lent=null;   // the host's bot strength; the player's own setting stays as it is
  const strength=()=>lent ?? settings().difficulty;
  let confirmUntil=0, rulesOpen=false, toastTimer, selector;
  const controlsRoot=()=>selector || rulesOpen ? el.querySelector('[role="dialog"]')??el : el;
  function matchRules() {
    const {botCount}=settings(), difficulty=strength();
    const rules={...Object.fromEntries(Object.entries(choices).map(([key,values])=>[key,values[0]])),
      target:75,...state.rules,difficulty,botCount};
    if (isBattle(state.mode)) {
      rules.difficulty=difficulty==="off"?"standard":difficulty;
      rules.squadSize=squadSize??defaultSquad(state.mode);
      rules.minutes=state.rules.minutes || MODES[state.mode].seconds/60;
      rules.botCount=battleCount;
      delete rules.friendlyFire; delete rules.respawn; delete rules.target;
    }
    return rules;
  }
  let screen, editing=false, paused=false, slot="primary", category, pane="guns", group="Graphics", queue="local", binding, raf, preview;
  const fallback=globalThis.matchMedia?.("(pointer: coarse)").matches?"touch":"kbm";
  let device=fallback, family="xbox", control=device;
  const glyph=action=>`<kbd data-pad-key="${action}"></kbd>`;
  function paintPad() {
    el.dataset.device=device;
    for (const node of el.querySelectorAll("[data-pad-key]")) badge(node,padLabel(node.dataset.padKey,settings(),family));
  }
  function useDevice(next,detected=family) {
    if (device===next && family===detected) return;
    device=next; family=detected;
    paintPad();
    on.device?.(next,family);
  }
  // Each entry is offered only where the button answers. An open dialog has Select and Back.
  function legend() {
    const item=(actions,words,cls="")=>`<span${cls&&` class="${cls}"`}>${actions.map(glyph).join(" ")} ${words}</span>`;
    let entries=item(["select"],"Select")+item(["back"],"Back");
    if (!(selector || rulesOpen || editing || binding || naming)) {
      const gunsmith=(screen==="loadout" || screen==="respawn") && slot!=="operator" && slot!=="melee";
      const triggers=screen==="home"?"Local / Online":screen==="career"?"Filter":gunsmith?"Guns · Parts":screen==="settings" && group===controlGroup?"Input type":"";
      entries+=item(["bumper","frag"],"Tabs")+(triggers?item(["ads","fire"],triggers):"")+(previewArea()?item(["rightStick"],"Rotate","rotate"):"")+
        (screen==="home"?item(["swap"],friends().length?"Ready":"Rules")+(queue==="local" || state.online?item(["reload"],"Play"):""):"")+
        (screen==="settings" && group!=="Account & Privacy"?item(["reload"],"Reset"):"");
    }
    return `<footer class="pad-legend">${entries}</footer>`;
  }
  const previewArea=()=>!selector && !rulesOpen && !editing && ["home","loadout","respawn"].includes(screen);

  el.addEventListener("change",e=>{
    if (!e.target.dataset.rule) return;
    state.rules=readRules(el);
    const {difficulty,botCount}=state.rules;
    lent=null;
    if (state.rules.weapons==="knives") el.querySelector('[data-rule="headshots"]').value="false";
    if (rulesOpen && isBattle(state.mode)) {
      battleCount=botCount; settings().difficulty=difficulty;
      changed(); return;
    }
    if (difficulty!==settings().difficulty || botCount!==settings().botCount) {
      Object.assign(settings(),{difficulty,botCount});
      changed();
    }
  });
  let inspected=null, naming=false, asking=0, replacing;
  const explanation="Sync controls, loadouts, default operator, career & quick-join friends";
  let signIn;
  function clearSignIn() {
    signIn?.abort();
    signIn=null;
  }
  async function connect() {
    if(state.embedded) return on.account?.("connect");
    if(signIn && !signIn.signal.aborted) return;
    const attempt=signIn=new AbortController();
    render(true);
    try {
      if(await on.account?.("connect",attempt.signal)) return;
    } catch {}
    if(signIn!==attempt) return;
    attempt.abort();
    render(true);
    el.querySelector('[data-do="connect:retry"]')?.focus({preventScroll:true});
  }
  function connectionNotice() {
    if (!signIn) return "";
    const retry=signIn.signal.aborted;
    const title=!retry?"Connecting to BotBento…":navigator.onLine===false?"You’re offline":"Sign-in unavailable";
    return `<section class="link-notice" aria-label="BotBento sign-in">
      <div aria-live="polite"><strong>${title}</strong>${retry?"<small>Progress stays on this device.</small>":""}</div>
      ${retry?btn("connect:retry","Try again","again"):""}
      ${btn("cancelLink",retry?(state.user?"Close":"Keep playing"):"Cancel")}</section>`;
  }
  function accountPill() {
    if (portable) return btn("account","Offline","connection portable",'aria-label="Offline copy · How to play online"');
    const u=state.user;
    const text=esc(connectionText(state));
    if (!u) return btn("connect:nav",'<span>'+text+'</span><em>Sign in</em>',"connection guest",'aria-label="Connect BotBento" title="'+explanation+'"');
    const status=connectionStatus(state.sync);
    const glyph=status==="Synced"?"check":status==="Syncing…"?"reset":"save";
    return btn("account",`<b>${icon(glyph)}</b><span>@${esc(u.handle)}</span><em>${status}</em>`,
      "connection linked"+(status==="Synced"?" synced":""),`aria-label="${text}" title="${explanation}"`);
  }
  function privacyPanel() {
    if (portable) return `<div class="privacy"><div>
      <h3>Offline copy</h3>
      <p>Play solo here. This file keeps progress on this device and doesn’t sync with your BotBento account.</p>
      </div><div class="account-actions">
      <h3>Play online</h3>
      <p>Open the web game to sign in and invite friends.</p>
      <a class="primary-link" href="https://arcade.botbento.com/blockzero.html" target="_blank" rel="noopener noreferrer">Open Block Zero online ↗</a>
      </div></div>`;
    const u=state.user;
    const card=`<div class="account-id"><div class="account-avatar">${esc((u?.displayName||"G").slice(0,1))}</div>
      <div><h3>${esc(u?.displayName||"Guest")}</h3><small>${u?"@"+esc(u.handle)+" · BotBento Connected":"Connect your BotBento account"}</small>
      <small>${state.syncedAt?"Last cloud sync · "+esc(new Date(state.syncedAt).toLocaleString()):u?esc(state.sync||"Awaiting cloud sync"):explanation}</small></div></div>`;
    const actions=btn("connect",u?"Switch BotBento Account":"Connect BotBento Account","primary-link")+btn("sync","Sync Now","",u?"":"disabled")+
      btn("copyFriend","Copy Friend Join Link")+btn("chat","Open BotBento Chat")+(u?btn("disconnect","Sign Out / Disconnect","loss"):"");
    const controls=Object.entries(privacyFields).map(([key,[title,values,labels]])=>
      cycle(key,title,values.map((v,i)=>choice(v,labels?.[i]??cap(String(v)))),settings()[key],v=>settings()[key]=v)).join("");
    return `<div class="privacy"><div>${card}<div class="account-actions">${actions}</div>
      ${!u&&!state.embedded?"<small>Play as Guest anytime — your loadouts, rank and progress save automatically on this device.</small>":""}</div>
      <div><h3>Privacy</h3>${controls}<small>Room and voice changes apply on your next connection. BotBento manages friends and invitations.</small></div></div>`;
  }
  const framing=()=>`<div class="framing"><span>Drag to rotate</span>${btn("frame:full","Full body")}${btn("frame:gear","Gear")}${btn("frame:face","Face")}</div>`;
  const abilities=["Stim Shot","Pulse Scan","Deployable Cover","Blink Dash","Cluster Charge","Blink Dash","Stim Shot","Pulse Scan",
    "Pulse Scan","Blink Dash","Stim Shot","Cluster Charge","Deployable Cover","Pulse Scan",
    "Pulse Scan","Blink Dash","Deployable Cover","Stim Shot","Stim Shot","Pulse Scan"];
  function roster(chosen) {
    return '<div class="roster">'+looks.map(l=>btn("inspect:"+l.id,
      (canStream()?`<img alt="" loading="lazy" width="220" height="240" src="${esc(fileUrl("weapons/portrait"+l.id+".webp"))}">`:"")+
      `<span>${esc(l.name)}<small>${esc(l.role)}</small>${l.id>=8?"<em>Cyber</em>":""}</span>${profile.look===l.id?"<i>✓</i>":""}`,"",
      'aria-pressed="'+(chosen.id===l.id)+'"')).join("")+'</div>'+
      (chosen.id===profile.look?'<div class="default-op">✓　Default Lobby Operator</div>':btn("default","Set as Default","cta"));
  }
  const settings = () => profile.settings;
  const changed = (equipment=false) => on.change(profile,equipment);
  const cycles = new Map();
  function cycle(key,title,items,value,set,locked=false) {
    const index = Math.max(0,items.findIndex(o=>o.id===value));
    cycles.set(key,dir => set(items[(index+dir+items.length)%items.length].id));
    return btn("cycle:"+key,`<span>${esc(title)}</span><strong>${esc(items[index]?.name)}</strong><i aria-hidden="true">‹　›</i>`,"cycle",locked?'disabled title="The host picks the match"':items.length<2?"disabled":"");
  }
  function choose(key,id) {
    if (guest()) return;
    state[key]=id;
    if (key==="mode" && id==="domination") queue="online";
    if (state.mode==="resurgence" && !mapMeta(state.map)?.resurgence) {
      const large=maps.find(m=>m.id==="neorebirth")??maps.find(m=>mapMeta(m.id)?.resurgence);
      if (key==="mode" && large) state.map=large.id;
      else state.mode="tdm";
    }
  }
  function feature(key,name,summary,art,kind="") {
    const arena=key==="map", title=arena?"Arena":"Game mode";
    const locked=guest()?'disabled title="The host picks the match"':"";
    const large=arena && state.mode==="resurgence"?maps.filter(m=>mapMeta(m.id)?.resurgence):[];
    const list=arena?(large.length?large:maps):Object.values(queue==="local"?MODES:onlineModes);
    const index=list.findIndex(m=>m.id===state[key]);
    cycles.set(key,dir=>choose(key,list[(index+dir+list.length)%list.length].id));
    const arrow=locked || (list.length<2?"disabled":"");
    // The preloader reads the current name from the forward cycle control.
    const step=dir=>btn((dir<0?"previous:":"cycle:")+key,(dir<0?"‹":"›<strong hidden>"+esc(name)+"</strong>"),
      "step",`${arrow} aria-label="${dir<0?"Previous":"Next"} ${title.toLowerCase()}"`);
    const body=`${art}<span class="feature-text"><span class="kicker">${title} <em>${locked?"Host locked":"Change ›"}</em></span>
      <strong>${esc(name)}</strong><span class="feature-meta">${summary}</span></span>`;
    return `<div class="feature ${arena?"arena":"playlist"}${kind}">${step(-1)}${btn("select:"+key,body,"feature-main",`${locked} aria-haspopup="dialog"`)}${step(1)}</div>`;
  }
  function mapCard(map) {
    const meta=mapMeta(map.id,state.mode);
    const summary=meta?facts([meta.sizeTier,dimensions(meta),meta.maxPlayers+"P",meta.vehicles&&["Vehicles","tag-ride"],[meta.theme,"biome"]]):esc(map.blurb);
    return feature("map",map.name,summary,(photo(map)||postcard(map.id))+(meta?blueprint(map.id):""));
  }
  /** What ends a match of this mode under the rules on screen. */
  function objective(id) {
    if (isBattle(id)) return "Last squad wins";
    const {goal}=matchTerms({target:75,...state.rules},id,onlineModes[id]);
    return id==="tdm" || id==="ffa"?"First to "+goal+" kills":goal+" points";
  }
  function modeCard(rules) {
    const {mode,map}=state, count=rules.botCount==="auto"?onlineModes[mode].size:rules.botCount+1;
    const battle=isBattle(mode), sixes=count===12 && rules.difficulty!=="off";
    const format=battle?mode==="br"?"One life":"Squad respawn":({tdm:sixes&&"6v6",ffa:"Solo",hardpoint:"Moving zone",domination:"Three flags"})[mode];
    const summary=facts([format&&[format,"format"],battle && mapMeta(map)?.resurgence?"Supply drops":objective(mode),battle&&count+"P"]);
    return feature("mode",modeName(mode),summary,insignia(mode),battle?" battle":"");
  }
  function arenaDetails(map) {
    const m=mapMeta(map.id,state.mode);
    if (!m) return `<h2>${esc(map.name)}</h2>`;
    const change=state.mode==="resurgence" && !m.resurgence;
    return `<div class="intel-head"><div><h2>${esc(map.name)}</h2><small>${m.theme}</small></div>${photo(map)||postcard(map.id)}</div>
      <div class="intel-stats">${chips([m.sizeTier,dimensions(m),(change?playerCap(map.id,"tdm"):m.maxPlayers)+"P max"])}</div>
      <div class="traits">${chips([m.vehicles&&[m.bike?"Cars + Bike + Heli":"Cars + Heli","tag-ride"],m.resurgence&&["Resurgence","tag-back"],m.night&&"Night",m.vertical&&"Vertical"])}</div>
      <p>${change?"Switches to Team Deathmatch":m.note}</p>`;
  }
  function arenaGrid() {
    return `<div class="arena-grid">${maps.map(map=>{
      const m=mapMeta(map.id);
      const switchMode=state.mode==="resurgence" && !m?.resurgence;
      const tags=m?`<b>${m.maxPlayers}P</b>${m.vehicles?`<b class="tag-ride">${marks.ride}<span>Vehicles</span></b>`:""}${m.resurgence?`<b class="tag-back">${marks.redeploy}<span>Resurgence</span></b>`:""}`:"";
      return btn("pick:"+map.id,`${photo(map)||blueprint(map.id)}<span class="tier">${m?.sizeTier??"Custom"}${switchMode?" → TDM":""}</span><strong>${esc(map.name)}</strong><span class="tile-tags">${tags}</span>`,
        "arena-tile"+(switchMode?" switches":""),`aria-pressed="${map.id===state.map}"`);
    }).join("")}</div>
      <div class="intel"><div class="plan">${blueprint(state.map)}<div class="map-key"><span><b>◆</b> Hardpoint</span><span><b>»</b> Alpha</span><span><b>«</b> Bravo</span><span class="tag-ride"><b>${marks.ride}</b> Vehicles</span></div></div><div class="intel-copy" aria-live="polite">${arenaDetails(maps.find(m=>m.id===state.map))}</div></div>`;
  }
  function modeGrid() {
    return '<div class="mode-grid">'+Object.keys(playlists).map(id=>{
      const battle=isBattle(id), online=id==="domination", large=mapMeta(state.map)?.resurgence;
      const redirect=id==="resurgence" && !large;
      const format=(battle?"Squads":id==="ffa"?"Solo":"Teams")+" · "+(id==="br"?"One life":id==="resurgence"?"Redeploy":"Respawn");
      const tags=[[playerCap(redirect?"neorebirth":state.map,id)+"P max","lead"],[objective(id),"lead"],
        redirect?"Neo Rebirth":online?"Online only":large&&(battle?"Supply drops":"Vehicles")];
      return btn("pick:"+id,`${insignia(id)}<span><strong>${modeName(id)}</strong><span class="format">${format}</span><span class="pitch">${playlists[id][0]}</span><span class="traits">${chips(tags)}</span></span>`,
        "mode-tile"+(battle?" battle":""),`aria-pressed="${state.mode===id}"${online&&!state.online?" disabled":""}`);
    }).join("")+"</div>";
  }
  function selectorDialog() {
    const arena=selector==="map", title=arena?"Select arena":"Select game mode";
    return `<div class="rule-shade selector-shade"><section class="panel selector ${selector}-selector" role="dialog" aria-modal="true" aria-label="${title}">
      <header><h2>${title}</h2><span>${arena?maps.length+" arenas":"6 modes"}</span>${arena?"":'<span class="families"><span>Arena tactical</span><span class="battle">Battle royale</span></span>'}${btn("cancel","×","dismiss",'aria-label="Close"')}</header>
      <div class="selection">${arena?arenaGrid():modeGrid()}</div>${legend()}</section></div>`;
  }
  function previewArena(button) {
    const canvas=el.querySelector(".intel canvas"), id=button.dataset.do.slice(5);
    if (!canvas || canvas.dataset.blueprint===id) return;
    canvas.dataset.blueprint=id;
    el.querySelector(".intel-copy").innerHTML=arenaDetails(maps.find(m=>m.id===id));
    drawMapBlueprint(canvas,id);
  }
  function dismissSelector(id) {
    const key=selector;
    if (id) choose(key,id);
    selector=null;
    render(true);
    el.querySelector('[data-do="select:'+key+'"]')?.focus({preventScroll:true});
  }
  function home() {
    if(editing) return `<section class="panel code"><h2>Private room</h2><output>${esc(state.room)||"Enter a code"}</output>
      <div>${Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",c=>btn("char:"+c,c)).join("")}</div>
      ${btn("erase","Delete")}${btn("done","Done","cta")}</section>`;
    const map = maps.find(m=>m.id===state.map) || maps[0];
    const local = queue==="local", rules=matchRules();
    const {goal}=matchTerms(rules,state.mode,onlineModes[state.mode]);
    const battle=isBattle(state.mode);
    const summary=battle?["Match Rules",rules.minutes+"m",(rules.botCount==="auto"?MODES[state.mode].size:rules.botCount+1)+" combatants"]:["Match Rules",rules.minutes?rules.minutes+"m":"Unlimited",
      goal+(state.mode==="hardpoint" || state.mode==="domination"?" pts":" Kills"),rules.botCount==="auto"?"Auto":rules.botCount+" bots"];
    const bots=cycle("difficulty","Bots",options(battle?choices.difficulty.filter(d=>d!=="off"):["off","beginner","standard","hardened","expert"]),rules.difficulty,v=>{
      lent=null; state.rules.difficulty=settings().difficulty=v;
      changed();
    },guest());
    const squad=friends().length>0, bar=squadShown(), {primary}=profile.loadout, weapon=WEAPONS[primary];
    return `<section class="home${bar?" squadded":""}"><div class="champion">${framing()}${squad?squadTags():""}</div><div class="brand">${crest()}<div class="stitch"></div>${btn("studio",'<span class="op-meta"><strong>'+esc(looks?.find(l=>l.id===profile.look)?.name??"Vex")+'</strong><small>Active operator</small></span>'+(weapon?'<span class="op-kit">'+gunIcon(primary)+'<b>'+esc(weapon.name)+'</b></span>':"")+'<em class="op-change">Change ›</em>',"studio")}${bar?squadBar():""}</div>
      <div class="panel setup">${tabs("queue",["local","online"],queue)}
      ${mapCard(map)}${modeCard(rules)}
      ${battle?cycle("squadSize","Squad Size",squads.map((name,i)=>choice(i+1,name)),rules.squadSize,v=>squadSize=v,guest()):""}
      ${bots}
      ${btn("rules",icon("settings")+summary[0]+'<span class="details"><span class="dot"> · </span>'+esc(summary.slice(1).join(" · "))+'</span>',"rules-pill",'aria-label="'+esc(summary.join(" · "))+'" aria-haspopup="dialog"'+(guest()?' disabled title="The host picks the match"':""))}
      ${local ? "" : `
        <div class="room"><input aria-label="Your name" data-field="name" placeholder="Your name" maxlength="16" autocomplete="off" value="${esc(profile.name==="Player"?"":profile.name)}">
          <input aria-label="Private room code" data-field="room" placeholder="Room code" maxlength="64" autocomplete="off" value="${esc(state.room)}">${roomDot()}</div>
        <div class="bz-invites">${btn("copy",copyLabel(),copied?"copied":"")}${btn("friend","Invite on BotBento")}</div>
        ${battle?"":cycle("team","Side",onlineModes[state.mode].teams?SIDES:SIDES.slice(0,1),state.team,v=>state.team=v)}
        ${btn("servers","Server browser　›","servers")}`}
      ${btn(local?"play":"online",`<span>${local?"Play":state.invited?"Join your friend":state.room?"Private match":"Quick Play"}</span>${icon("arrow")}`,"cta",!local&&!state.online?"disabled":"")}
      ${local?btn("ranked",icon("career")+" Ranked run","ranked"):""}</div></section>`;
  }
  // Squad -----------------------------------------------------------------------
  function squadBar() {
    const list=friends();
    if (!list.length) {
      const off=squadLine()==="offline";
      return `<div class="squad-bar down${off?" offline":""}" role="group" aria-label="Squad"><strong><i class="squad-dot" aria-hidden="true"></i><span aria-live="polite">${off?"Squad offline":"Reconnecting squad…"}</span></strong>${
        off?btn("squadRetry","Retry","squad-retry"):""}</div>`;
    }
    const {ready}=state.party;
    return `<div class="squad-bar" role="group" aria-label="Squad"><strong>${squadLine()==="connected"?'<i class="squad-dot" role="img" aria-label="Connected"></i>':""}SQUAD <b>${list.length+1}/4</b><span class="squad-names">${esc(list.map(m=>m.name).join(" · "))}</span></strong>${
      btn("ready",ready?"READY":"NOT READY","ready",'aria-pressed="'+Boolean(ready)+'"')}</div>`;
  }
  function squadTags() {
    return '<div class="squad-tags">'+friends().map(m=>`<div class="squad-tag${m.host?" host":""}" data-member="${m.id}">${tagText(m)}</div>`).join("")+"</div>";
  }
  function tagText(m) {
    return `<b><span>${esc(m.name)}</span>${m.host?'<i class="crown">HOST</i>':""}${
      m.ready?'<i class="lit" role="img" aria-label="Ready"></i>':""}</b><small>${esc((looks?.find(l=>l.id===m.look)?.name??"Vex").toUpperCase())}</small>`;
  }
  /** Friends come, go and change while the player types a name, so only their own elements are replaced. */
  function paintSquad() {
    const home=el.querySelector(".home"), brand=home?.querySelector(".brand"), champion=home?.querySelector(".champion");
    if (!brand || !champion) return;
    const squad=friends().length>0, bar=squadShown(), focused=document.activeElement?.dataset?.do;
    home.classList.toggle("squadded",bar);
    brand.querySelector(".squad-bar")?.remove();
    if (bar) brand.insertAdjacentHTML("beforeend",squadBar());
    const room=home.querySelector(".room");
    room?.querySelector(".squad-dot")?.remove();
    if (room && roomDot()) room.insertAdjacentHTML("beforeend",roomDot());
    // Keep placed tags on screen between a socket update and the next draw.
    const tags=champion.querySelectorAll(".squad-tag");
    if (squad && tags.length===friends().length && friends().every((m,i)=>Number(tags[i].dataset.member)===m.id)) {
      friends().forEach((m,i)=>{
        tags[i].classList.toggle("host",!!m.host);
        tags[i].innerHTML=tagText(m);
      });
    } else {
      champion.querySelector(".squad-tags")?.remove();
      if (squad) champion.insertAdjacentHTML("beforeend",squadTags());
    }
    // Y says Ready as soon as there is somebody to be ready for.
    const keysBar=el.querySelector(".pad-legend");
    if (keysBar) { keysBar.outerHTML=legend(); paintPad(); }
    if (focused==="ready" || focused==="squadRetry") (brand.querySelector('[data-do="'+focused+'"]')||home.querySelector(".cta"))?.focus({preventScroll:true});
    syncPreview();
  }
  function dressSquad() {
    if (!squadShown() || document.querySelector("style[data-bz-party]")) return;
    const sheet=document.createElement("style"); sheet.dataset.bzParty=""; sheet.textContent=squadCss; document.head.append(sheet);
  }
  /** Takes in the party. True when the match setup on screen is no longer right. */
  function seat(party) {
    const was=guest(), previous=state.party?.plan, before=[state.map,state.mode,squadSize,strength(),state.team].join();
    state.party=party;
    if (!party) lent=null;
    dressSquad();
    if (guest()) {
      const {map,mode,difficulty,squadSize:size}=party.plan;
      if (maps.some(m=>m.id===map)) state.map=map;
      if (onlineModes[mode]) state.mode=mode;
      if (isBattle(mode)) squadSize=size;
      else if (!was || previous?.team!==party.plan.team || previous?.mode!==mode) state.team=party.plan.team??0;
      lent=difficulty;
      rulesOpen=false; selector=null;
    }
    return was!==guest() || before!==[state.map,state.mode,squadSize,strength(),state.team].join();
  }
  /** Tells the game which room the squad meets in: only in the online menus, never in a match. */
  function muster() {
    const away=queue!=="online" || paused || !screen || !(screen in pages || screen==="career");
    on.party?.(away?null:{room:state.room,plan:{map:state.map,mode:state.mode,difficulty:matchRules().difficulty,
      ...(isBattle(state.mode)?{squadSize:squadSize??defaultSquad(state.mode)}:{team:state.team})}});
  }
  // Areas of the home screen where people can stand: beside the brand, or below it.
  function stages(hero) {
    const box=q=>{ const r=el.querySelector(q)?.getBoundingClientRect(); return r?.width?r:null; };
    const setup=box(".setup"), brand=box(".brand"), frame=box(".framing"), whole=el.getBoundingClientRect();
    const right=setup && setup.top<hero.bottom && setup.left>hero.left?setup.left-14:hero.right;
    const top=hero.top, bottom=Math.min(hero.bottom,frame?frame.top-7:hero.bottom);
    if (!brand || brand.bottom<=hero.top) return [{left:hero.left,right,top,bottom}];
    return [{left:brand.right+14,right,top,bottom},{left:whole.left+12,right,top:Math.max(top,brand.bottom+8),bottom}];
  }
  /** Puts each nameplate over its friend, inside the free area and never over the next one. */
  function placeTags(anchors) {
    const tags=el.querySelector(".squad-tags"), hero=preview?.hero;
    if (!tags || !hero) return;
    const columns=[...anchors].sort((a,b)=>a.x-b.x);
    // The offer to go back to a lost match sits above the friends; no nameplate goes under it.
    const bar=state.reconnect?el.querySelector(".rejoin")?.getBoundingClientRect():null;
    for (const [i,a] of columns.entries()) {
      const tag=tags.querySelector(`[data-member="${a.id}"]`); if (!tag) continue;
      const left=Math.max(a.left??hero.left,i?(columns[i-1].x+a.x)/2+3:-Infinity);
      const right=Math.min(a.right??hero.right,columns[i+1]?(columns[i+1].x+a.x)/2-3:Infinity);
      tag.classList.add("placed"); tag.classList.toggle("away",!a.visible || right-left<32);
      tag.style.maxWidth=Math.max(0,Math.min(180,Math.floor(right-left)))+"px";
      const half=tag.offsetWidth/2, x=Math.max(left+half,Math.min(right-half,a.x));
      const y=bar && x-half<bar.right && x+half>bar.left?Math.max(a.y,bar.bottom+4+tag.offsetHeight):a.y;
      tag.style.left=((x-hero.left)/hero.width*100).toFixed(2)+"%"; tag.style.top=Math.round(y-hero.top)+"px";
    }
  }
  function ruleDialog() {
    return `<div class="rule-shade"><section class="panel rule-dialog" role="dialog" aria-modal="true" aria-label="Match Rules">
      ${setupRules(settings(),matchRules(),state.mode)}${btn("rulesDone","Done","cta")}</section></div>`;
  }
  function reward(c,career=false) {
    const a=ACHIEVEMENTS.find(a=>a.id===c.need),owned=owns(c.id,profile);
    const pct=owned?1:a?progress(a,profile.stats):1;
    const status=owned?"Unlocked":a?Math.min(a.goal,profile.stats[a.stat]||0)+" / "+a.goal+(a.stat==="hold"?" s":""):"";
    const detail=a?`<small>${a.note}</small>${track(a.name,pct)}
      <small>${career&&owned?icon("check")+" ":""}${status}</small>`:"<small>"+(c.note??"Standard collection")+"</small>";
    if(career) return `<div class="${owned?"complete":""}">${swatch(c.id)}
      <div class="career-line"><strong>${a.name}</strong>${xpBadge(ACHIEVEMENT_XP)}</div>
      <span>${c.name}</span>${detail}</div>`;
    return btn("finish:"+c.id,swatch(c.id)+"<strong>"+c.name+"</strong>"+(a?"<span>"+a.name+"</span>":"")+detail,"finish",
      `aria-disabled="${!owned}" aria-pressed="${(profile.loadout.camos[profile.loadout[slot]]||"factory")===c.id}"`);
  }
  // Four names share one row down to the narrowest phone, so they scale with the menu.
  // On a controller the two bumpers stand at the ends of the row they walk.
  const slotTabs=()=>`<div class="tabs"><kbd class="tab-key" data-pad-key="bumper"></kbd>${smithTabs.map(s=>btn("slot:"+s,cap(s),"",
    `style="font-size:clamp(12px,1.05cqw,17px);letter-spacing:.02em;padding-inline:2px;white-space:nowrap" aria-pressed="${slot===s}"`)).join("")}<kbd class="tab-key" data-pad-key="frag"></kbd></div>`;
  function bladeCard() {
    // A touch screen has a button for the quick slash and nothing for the third slot.
    // "kb" is what a controller in hand hides: keys, and the third slot no pad button reaches.
    const touch=device==="touch", row=(what,key,pad="",only="")=>`<div${only}><dt>${what}</dt><dd>${touch?"Melee button":`<kbd class="kb">${esc(keyOf(key))}</kbd>${pad}`}</dd></div>`;
    return btn("blade",gunIcon("melee")+"<span>Thermal Katana<small>For Close-Quarters &amp; Quick Melee</small></span>","gun",'aria-pressed="true"')+
      `<dl class="shortcuts">${touch?"":row("Equip · Slot 3","knife","",' class="kb"')}${row("Instant quick slash","melee"," "+glyph("melee"))}${
        touch?"":row("Inspect superheated edge","inspect"," Hold "+glyph("inspect"))}</dl><small>The quick slash lands in ${MELEE.hit} s from any gun, which is back in hand right after.</small>`;
  }
  function bladeStats(pace) {
    const strikes=n=>{ const hits=Math.ceil(100/n); return hits+" strike"+(hits===1?"":"s")+" to kill"; };
    return `<div class="damage"><span>Damage<br>per strike</span>${[["From behind",MELEE.back],["From the front",MELEE.damage]].map(([name,value])=>
      `<span class="zone-stat"><i style="width:${value/MELEE.back*100}%"></i>${name} <strong>${value}</strong><br>${strikes(value)}</span>`).join("")}</div>`+
      // Two by two: these names are too long for a third of a phone.
      `<div style="grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:inherit">`+[...bladeMetrics,["Movement speed",pace,SPRINT," m/s"]].map(([name,value,max,unit])=>
        `<div>${name}<b>${+value.toFixed(2)}${unit}</b><div class="track"><i style="width:${Math.min(100,value/max*100)}%"></i></div></div>`).join("")+"</div>";
  }
  function buildTools(id) {
    const {index,replace}=cloneTarget(profile), confirm=replace && replacing===index;
    const clone=btn("slotClone",icon("copy")+(confirm?"Replace Slot "+(index+1)+"?":"Clone Slot"),confirm?"ask":"",
      `title="${replace?"Confirm replacement of":"Clone to"} Slot ${index+1}"`);
    const reset=btn("resetAttachments",icon("reset")+"Reset Attachments","",factoryFitted(profile.loadout,id)?"disabled":"");
    return `<div class="build-tools">${clone}${reset}</div>`;
  }
  function loadout() {
    const load = profile.loadout, operator = slot==="operator", melee = slot==="melee", id=melee?slot:load[slot], build=load.builds[id];

    let tools="",stats="",title;
    if (operator) {
      const list=looks.map(l=>typeof l==="string"?choice(l):l);
      const chosen=list.find(l=>l.id===(inspected??profile.look))||list[0];
      title=chosen?.name;
      if(chosen?.role) stats=`<div class="bio"><b>${esc(chosen.role)} · ${esc(abilities[chosen.id])}</b><p>${esc(chosen.bio)}</p><small>Equal hitboxes. In server matches, use your ability and cycle grenades with the controls shown on your HUD.</small></div>`;
      tools=roster(chosen);
    } else if (melee) {
      title="Thermal Katana";
      tools=bladeCard();
      stats=bladeStats(tune(load.primary,load.builds[load.primary]).move*SPRINT);
    } else {
      const group=category||WEAPONS[id].class;
      tools=tabs("pane",["guns","parts","finishes"],pane);
      if(pane==="guns") {
        if(slot==="primary") tools+='<div class="tabs">'+Object.keys(CLASSES).filter(k=>k!=="side").map(k=>
          btn("class:"+k,CLASSES[k].short,"",`title="${CLASSES[k].name}" aria-pressed="${group===k}"`)).join("")+'</div>';
        tools+='<div class="gun-list">'+byClass(group).map(k=>btn("gun:"+k,gunIcon(k)+`<span>${WEAPONS[k].name}<small>${WEAPONS[k].note}</small></span>`,"gun",'aria-pressed="'+(k===id)+'"')).join("")+'</div>';
      } else if(pane==="finishes") tools+='<div class="finishes">'+CAMOS.map(c=>reward(c)).join("")+'</div>';
      else tools+=SLOTS.map(key=>attachmentCard(id,key,build)).join("");
      stats=gunStats(tune(id,build));
    }
    const firearm=!operator && !melee;
    const utilities=firearm && profile.presets?.length?buildTools(id):"";
    const specs=firearm?'class="panel specs ballistics" aria-live="polite"':'class="panel specs"';
    if (!firearm) stats=`<h2>${operator?"":gunIcon(id)}${esc(title)}</h2>`+stats;
    return `<section class="smith${firearm?" firearm":""}">${operator?"":slotBar(profile,{account:state,naming,asking:asking>Date.now()})}<div class="panel kit"><h2>${operator?"Operators":"Gunsmith"}</h2>${utilities}${slotTabs()}${tools}
      ${screen==="respawn"?btn("resume","Deploy","cta"):""}</div>
      <div class="display"><div class="model">${operator?framing():""}</div><div ${specs}>${stats}</div></div></section>`;
  }
  const keyOf=action=>keyName(settings().keys[action]??defaults[action]);
  function quickStrip(s) {
    const match=matchProfile(s);
    return `<div class="quick-profile" data-profile="${match}"><p>Quick Profile <b aria-live="polite">${profileLabel(match)}</b></p>
      <div role="group" aria-label="Quick Profile">${Object.entries(quickProfiles).map(([id,p])=>
        btn("preset:"+id,`<strong>${p.name}</strong> <small>${p.note}</small>`,"",`aria-label="${p.label}" aria-pressed="${match===id}"`)).join("")}</div></div>`;
  }
  /** A dragged slider keeps its place: only the read-outs beside it change. */
  function paintSummary() {
    const strip=el.querySelector(".visual-summary");
    if (!strip) return;
    const s=settings(), match=matchProfile(s), quick=el.querySelector(".quick-profile");
    strip.innerHTML=summaryBody(s);
    quick.dataset.profile=match;
    quick.querySelector("p b").textContent=profileLabel(match);
    for (const b of quick.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b.dataset.do==="preset:"+match));
  }
  /** Keys that belong to a place or a moment, not to an action of their own. */
  function shortcutList() {
    const jump=keyOf("jump"), crouch=keyOf("crouch"), ping=keyOf("ping"), quick=keyOf("quick");
    const middle=Object.values(settings().keys).includes("Mouse1")?"":" / Middle click";
    return `<h3>Fixed shortcuts</h3><dl class="shortcuts">${Object.entries({
      "Squad ping":ping+middle,"Danger ping":"Double-tap "+ping+middle,
      "Enter / exit vehicle":"F","Change vehicle seat":"1–4 / Tab / "+keyOf("ability"),
      "Helicopter climb / descend":jump+" / C or "+crouch,"Cut Grav-Chute":jump+" / "+crouch,
      "Open supply drop":"E","Pick from field supply":quick+", then 1–9",
      "Loadout slots 1–5":"F2–F6","Fullscreen":"F11 / Alt+Enter","Back / close window":"Esc",
    }).map(([what,key])=>`<div><dt>${esc(what)}</dt><dd><kbd>${esc(key)}</kbd></dd></div>`).join("")}</dl>`;
  }
  function settingsPage() {
    const s=settings();
    if(group==="Account & Privacy") return `<section class="panel preferences account"><h2>Settings</h2>
      ${tabs("group",Object.keys(groups),group)}${privacyPanel()}</section>`;
    const controls=group===controlGroup;
    const subTabs=controls?'<div class="tabs control-types">'+Object.entries(controlTypes).map(([id,title])=>
      btn("control:"+id,esc(title),"",'aria-pressed="'+(control===id)+'"')).join("")+'</div>':"";
    const shortcuts=controls && control==="kbm"?Object.entries(actions).map(([title,list])=>`<section><h3>${esc(title)}</h3>`+Object.keys(list).map(action=>btn("bind:"+action,
      `<span>${esc(actionName(action))}</span><kbd>${binding===action?"Press a key…":esc(keyOf(action))}</kbd>`,"setting")).join("")+"</section>").join("")+"<section>"+shortcutList()+"</section>" :
      "";
    const rows=(controls?controlRows[control]:groups[group]).map(([key,title,min,max,step])=>{
        const val=key==="motion"?!s.motion:key==="numbers"?s.numbers!==false:s[key];
        if(Array.isArray(min)) {
          const choices=key==="aa"?min.map(id=>choice(id,({smaa:"SMAA",msaa:"MSAA 4×"})[id])):min.map(id=>choice(id,padTitles[id]));
          return cycle(key,title,choices,key==="aa" && typeof val==="boolean" ? (val?"auto":"off") : val,v=>s[key]=v);
        }
        if(min==null && typeof val!=="number") return btn("toggle:"+key,title+"<strong>"+(val?"On":"Off")+"</strong>","setting",'aria-pressed="'+!!val+'"');
        return `<label class="setting">${title}<input type="range" min="${min??0}" max="${max??1}" step="${step??.01}" value="${Number(val)}" data-range="${key}"><output>${esc(pretty(key,val))}</output></label>`;
      }).join("");
    const allReset=
      btn("reset:all",confirmUntil>Date.now()?"Confirm reset of all settings":"Reset All Settings to Default","loss");
    const resets='<div class="bz-resets">'+(!controls || control==="general"?allReset:control==="gamepad"?
      btn("reset:controller","Reset Controller Defaults"):control==="touch"?btn("reset:touch","Reset Touch Defaults"):
      btn("reset:keys","Reset Keybindings")+btn("reset:controls","Reset Controls to Default")+allReset)+"</div>";
    if (controls) {
      const layout=control==="gamepad"?`<aside class="pad-guide"><h3>Button layout</h3>
        ${Object.entries(guide).map(([id,title])=>`<div>${glyph(id)}${title}</div>`).join("")}</aside>`:"";
      return `<section class="panel preferences controls-panel" data-control="${control}"><h2>Settings</h2>${tabs("group",Object.keys(groups),group)}${subTabs}
        <div class="control-body"><div class="control-rows">${rows}</div>${layout}</div>
        ${shortcuts?`<small>Choose a binding, then press a key. Conflicts swap keys. Esc cancels.</small><div class="key-groups">${shortcuts}</div>`:""}${resets}</section>`;
    }
    // The preview stays beside the switches that change it; the long match form follows.
    const body=group==="Gameplay & HUD"?hudPreview(s)+rows+setupRules(s,matchRules())+resets:
      group==="Graphics"?quickStrip(s)+btn("fullscreen","Fullscreen · Alt+Enter","setting")+
        cycle("screenSize","Screen Size",Object.entries(screens).map(([id,name])=>choice(id,name)),s.screenSize,v=>s.screenSize=v)+
        resets+`<div class="visual-summary">${summaryBody(s)}</div>`+rows:resets+rows;
    return `<section class="panel preferences"><h2>Settings</h2>${tabs("group",Object.keys(groups),group)}
      ${body}</section>`;
  }
  function career() {
    const {rank,into,need}=rankOf(profile.xp),s=careerSummary(profile),next=nextUnlocks(profile);
    const kd=s.kd.toFixed(2),win=s.winRate+"%";
    const rewards=CAMOS.filter(c=>c.need);
    const count=rewards.reduce((n,c)=>n+Number(owns(c.id,profile)),0);
    const visible=rewards.filter(c=>filter==="all" || owns(c.id,profile)===(filter==="unlocked"));
    return `<section class="panel career" aria-label="Career">
      <header class="crest">${emblem(rank)}
        <div><small>Rank ${rank} · ${profile.xp} XP</small><h2>${esc(profile.name)}</h2>
          ${track("Rank "+rank,rank===LEVELS?1:into/need)}
          <small>${rank===LEVELS?"Maximum rank":(need-into)+" XP to rank "+(rank+1)}</small></div>
        <div class="career-badges"><b>${count} / ${rewards.length} Finishes</b><span>${win} Win Rate</span><span>${kd} K/D</span></div>
      </header>
      <div class="career-stats">
        <div><h3>${icon("optic")}Combat Record</h3>
          <dl class="numbers">${figures({"K/D":kd,"Win Rate":win,"Headshot %":s.headshotRate+"%",Kills:s.kills,Wins:s.wins,"Best Streak":s.best})}</dl></div>
        <div><h3>${icon("overclock")}Tactical Highlights</h3>
          <dl class="highlights">${figures({Matches:s.matches,Deaths:s.deaths,Assists:s.assists,Headshots:s.heads,Longshots:s.far,
            Melee:s.melee,Airborne:s.air,Frags:s.frags,Orbital:s.orbital,"Objective Hold":s.hold+" s"})}</dl></div>
      </div>
      <div class="progression">
        <div><h3>${icon("career")}Next Unlocks</h3><div class="spotlight">${next.map(spotlight).join("") ||
          `<p>${icon("check")}All ${rewards.length} mastery finishes unlocked</p>`}</div></div>
        <div><h3>${icon("loadout")}Weapon Class Mastery</h3><div class="mastery">${weaponMastery(s).map(masteryCard).join("")}</div></div>
      </div>
      <div class="career-line catalog"><h3>${icon("career")}Achievements &amp; Finishes</h3>
        ${tabs("awards",["all","unlocked","in progress"],filter)}</div>
      <div class="finishes">${visible.map(c=>reward(c,true)).join("") || "<small>"+(count?"All finishes unlocked":"Finish a match to earn Carbon")+"</small>"}</div>
    </section>`;
  }
  function pause() {
    const operator=cycle("look","Default character",looks.map(l=>typeof l==="string"?choice(l):l),profile.look,v=>profile.look=v);
    return `<section class="panel pause"><h2>Paused</h2><div class="stitch"></div>${btn("resume","Resume"+icon("play"),"cta")}${state.voice?btn("voice","Voice chat<strong>"+esc(state.voice)+"</strong>","setting"):""}${state.share?btn("invite","Invite in BotBento Chat")+btn("watch","Copy spectator link")+(state.calls?btn("call","Start BotBento call"):""):""}${operator}${btn("page:loadout","Loadout")}${btn("page:settings","Settings")}${btn("fullscreen","Fullscreen")}${btn("quit","Leave match","loss")}</section>`;
  }
  let trip=null;
  function loading() {
    const map=maps.find(m=>m.id===trip.map)||maps[0];
    return `<section class="loading">${crest()}<h2>${esc(map.name)} · ${esc(MODES[trip.mode]?.name ?? (trip.mode==="br"?"Battle Royale":"Domination"))}</h2><div class="bar"><i></i></div><p>${esc(TIPS[Math.floor(Math.random()*TIPS.length)])}</p></section>`;
  }
  function syncPreview() {
    const hole=el.querySelector(".model,.champion"), rect=hole?.getBoundingClientRect();
    if(!rect?.width) { if(preview) on.preview(null); preview=null; return; }
    const load=profile.loadout, weapon=load[slot];
    preview=hole.className==="champion"?{look:profile.look,gun:load.primary,build:load.builds[load.primary],camo:load.camos[load.primary]||"factory",hero:rect,rect:el.clientWidth<710 || el.clientHeight<485?rect:el.getBoundingClientRect()}:slot==="operator"?{look:inspected??profile.look,gun:load.primary,build:load.builds[load.primary],camo:load.camos[load.primary]||"factory",rect}:slot==="melee"?{weapon:"melee",rect}:{weapon,build:load.builds[weapon],camo:load.camos[weapon]||"factory",rect};
    const squad=preview.hero?friends():[];
    if (squad.length) Object.assign(preview,{squad,stages:stages(rect),onAnchors:placeTags});
    on.preview(preview);
  }
  const observer=new ResizeObserver(syncPreview);
  const blueprints=new ResizeObserver(entries=>{
    for(const {target} of entries) drawMapBlueprint(target,target.dataset.blueprint);
  });
  // Background downloads must not rebuild the lobby, reset focus or restart
  // the operator preview. Hovered and selected arenas can be different.
  function previewReady(map) {
    if (screen!=="home") return;
    const image=photo(map);
    if (!image) return;
    if (map.id===state.map) {
      const art=el.querySelector(".arena .feature-main > svg");
      if (art) art.outerHTML=image;
    }
    if (selector!=="map") return;
    if (el.querySelector(".intel canvas")?.dataset.blueprint===map.id) {
      const art=el.querySelector(".intel-head > svg");
      if (art) art.outerHTML=image;
    }
    for (const tile of el.querySelectorAll(".arena-tile canvas[data-blueprint]")) {
      if (tile.dataset.blueprint!==map.id) continue;
      blueprints.unobserve(tile);
      tile.outerHTML=image;
    }
  }
  let careerAtlas;
  function paintSwatches() {
    const atlas=assets()?.skins?.image || (careerAtlas?.naturalWidth ? careerAtlas : null);
    for (const canvas of el.querySelectorAll("canvas[data-skin]")) drawFinish(canvas,CAMOS.find(c=>c.id===canvas.dataset.skin),atlas);
    // The cover can be interactive before the 3D operator pack is ready. Use
    // the same cached image and replace the procedural patterns in place.
    if (screen==="career" && !atlas && !careerAtlas && !portable && canStream() && typeof Image!=="undefined") {
      careerAtlas=new Image();
      careerAtlas.crossOrigin="anonymous";
      careerAtlas.onload=()=>{ if (screen==="career") paintSwatches(); };
      careerAtlas.src=fileUrl("weapons/skins.webp");
    }
  }
  function render(keep=false) {
    // A friend's change may redraw the menu while the player types.
    const typing=keep&&document.activeElement?.matches?.(".room input")?document.activeElement:null;
    const key=keep&&document.activeElement?.dataset.do, scroll=keep?el.querySelector("main")?.scrollTop:0;
    const kitScroll=keep?el.querySelector(".kit")?.scrollTop:0;
    const rosterScroll=keep?el.querySelector(".roster")?.scrollTop:null;
    cycles.clear(); observer.disconnect(); blueprints.disconnect();
    const bare=["pause","respawn","loading"].includes(screen);
    el.dataset.screen=screen;
    el.classList.toggle("still",settings().motion===false);
    const rank=rankOf(profile.xp).rank;
    const careerBtn=btn("page:career",icon("career")+'<span>Career</span><b class="rank-badge">'+emblem(rank)+rank+'</b>',"rank-btn",'aria-pressed="'+(screen==="career")+'"');
    const nav=bare?"":`<nav>${paused?btn("page:pause",icon("back")+" Back"):Object.entries(pages).map(([k,v])=>btn("page:"+k,icon(k==="home"?"play":k)+v,"",'aria-pressed="'+(screen===k)+'"')).join("")}
      ${accountPill()}${paused?`<span class="rank">${emblem(rank)}${rank}</span>`:careerBtn}</nav>`;
    const notice='<div role="status">'+esc(state.status)+'</div>';
    const rejoin=state.reconnect && !bare ? '<div class="rejoin">'+notice+'<span class="rejoin-label">Match connection lost</span>'+btn("reconnect","Reconnect","again")+btn("forget","✕","dismiss",'aria-label="Dismiss reconnect"')+'</div>' : "";
    const content=nav+(bare?'':connectionNotice())+rejoin+'<main>'+({home,loadout,respawn:loadout,career,pause,loading,settings:settingsPage}[screen])()+'</main>'+(rejoin?"":notice);
    el.innerHTML=selector || rulesOpen?'<div inert class="behind-rules">'+content+'</div>'+(selector?selectorDialog():ruleDialog()):content;
    if (!selector && screen!=="loading") el.insertAdjacentHTML?.("beforeend",legend());
    paintPad();
    for (const canvas of el.querySelectorAll("canvas[data-blueprint]")) blueprints.observe(canvas);
    paintSwatches();
    const hole=el.querySelector(".model,.champion");
    if(hole) observer.observe(hole);
    if(scroll) el.querySelector("main").scrollTop=scroll;
    if(kitScroll) el.querySelector(".kit").scrollTop=kitScroll;
    const roster=el.querySelector(".roster");
    if(roster) {
      if(rosterScroll!=null) roster.scrollTop=rosterScroll;
      else roster.querySelector('[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
    }
    syncPreview();
    for (const activeTab of el.querySelectorAll(".preferences .tabs [aria-pressed=true]")) {
      const strip=activeTab.parentElement;
      strip.scrollLeft=activeTab.offsetLeft+(activeTab.offsetWidth-strip.clientWidth)/2;
    }
    const focus=key&&[...controlsRoot().querySelectorAll(controls)].find(n=>n.dataset.do===key);
    const selected=selector && el.querySelector('.selection [aria-pressed=true]');
    (focus||selected||el.querySelector(".rule-dialog select")||el.querySelector(".code div button")||el.querySelector(".cta:not(:disabled)")||el.querySelector("main")?.querySelector("button:not(:disabled)")||el.querySelector("nav [aria-pressed=true]"))?.focus({preventScroll:true});
    const field=typing&&el.querySelector('[data-field="'+typing.dataset.field+'"]');
    if (field) { field.value=typing.value; field.focus({preventScroll:true}); field.setSelectionRange(typing.selectionStart,typing.selectionEnd); }
    muster();
  }
  function fade() {
    clearTimeout(toastTimer);
    const brief=kitNotice.test(state.status);
    el.classList.toggle("kit-notice",brief);
    if (brief || state.status===CONNECT_CONFIRM || passing.test(state.status||"")) toastTimer=setTimeout(()=>status(""),brief?2200:4500);
  }
  function status(text) {
    state.status=text; fade();
    if(screen) el.querySelector('[role=status]').textContent=text;
  }
  const copyLabel=()=>copied?"Copied ✓":icon("copy")+" Copy invite";
  function paintCopy() {
    const b=el.querySelector('[data-do="copy"]'); if (!b) return;
    b.innerHTML=copyLabel(); b.classList.toggle("copied",copied);
  }
  /** The button says so at once, where the eye already is. */
  function copiedFor(ms) {
    clearTimeout(copyTimer); copied=ms>0; paintCopy();
    if (copied) copyTimer=setTimeout(copiedFor,ms,0);
  }
  async function copy(friend=false) {
    if(!state.room) state.room=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
    const url=new URL(location.href);
    url.hash=new URLSearchParams({fps:state.room,map:state.map,mode:state.mode}).toString();
    try { history.replaceState(null,"",url.href); } catch { /* An embedded page keeps its address. */ }
    render(true);
    if (friend) {
      return inviteFpsChat(window,{roomId:state.room,map:state.map,mode:state.mode,voiceMode:onlineModes[state.mode].teams?"team":"all"},status);
    }
    try { await navigator.clipboard.writeText(url.href); copiedFor(1800); status("Invite link copied. Send it to your friend, then start the match."); }
    catch { status(url.href); }
  }
  function act(action,dir=1) {
    const [op,id,option]=action.split(":"), {mode,map,room}=state;
    status(""); binding=null;
    if(signIn && op!=="connect") { clearSignIn(); el.querySelector(".link-notice")?.remove(); }
    if (action!=="reset:all") confirmUntil=0;
    if (op!=="slotReset") asking=0;
    const confirmed=replacing;
    replacing=undefined;
    const wasNaming=naming;
    if (naming) keepName();
    switch(op) {
      case "reset":
        if (id==="all" && Date.now()>=confirmUntil) {
          confirmUntil=Date.now()+4500;
          setTimeout(()=>{
            if (screen==="settings" && confirmUntil && Date.now()>=confirmUntil) {
              confirmUntil=0;
              const b=el.querySelector('[data-do="reset:all"]');
              if (b) b.textContent="Reset All Settings to Default";
            }
          },4550);
          break;
        }
        confirmUntil=0;
        if (id==="all") { state.rules={}; battleCount="auto"; squadSize=undefined; }
        profile.settings=resetSettings(profile.settings,id==="controls"?true:id==="all"?false:id);changed();
        status(id==="all"?"All settings restored":"Controls restored");
        break;
      case "char": if(state.room.length<64) state.room+=id; break;
      case "erase": state.room=state.room.slice(0,-1); break;
      case "done": editing=false; break;
      case "inspect": inspected=Number(id); break;
      case "default": profile.look=inspected; changed(true); break;
      case "frame": return on.frame?.({full:2.04,gear:1.105,face:.54}[id]);
      case "wear": if(slotAction(profile,op,id)) {category=null; changed(true);} break;
      case "slotClone":
        if (!cloneSlot(profile,confirmed)) { replacing=cloneTarget(profile).index; break; }
        changed(); status("Cloned to Slot "+(profile.slot+1)); break;
      case "resetAttachments":
        if (resetAttachments(profile.loadout,profile.loadout[slot])) { changed(true); status("Attachments reset"); }
        break;
      case "slotSave": slotAction(profile,op); changed(); break;
      case "slotRename":
        naming=!wasNaming; render(true); el.querySelector("[data-slot-name]")?.select(); return;
      case "slotReset":
        if (Date.now()>asking) {asking=Date.now()+4000; break;}
        asking=0; slotAction(profile,op); category=null; changed(true); break;
      case "slotName": break;
      case "studio": slot="operator"; inspected=null; screen="loadout"; break;
      case "account": screen="settings"; group="Account & Privacy"; break;
      case "connect": return connect();
      case "cancelLink": el.querySelector('[data-do="connect:nav"],[data-do="connect"]')?.focus({preventScroll:true}); return;
      case "sync": case "disconnect": case "chat": return on.account?.(op);
      case "copyFriend": queue="online"; return copy();
      case "page": inspected=null; editing=false; screen=id; if (id==="settings" && group===controlGroup) control=device; render(); return;
      case "queue":
        if (portable && id==="online") return act("account");
        queue=id; if(queue==="local" && !MODES[state.mode]) state.mode="tdm"; break;
      case "slot": inspected=null; slot=id; category=null; pane="guns"; break;
      case "pane": pane=id; break;
      case "class": slot="primary"; category=id; break;
      case "part": {
        const load=profile.loadout, weapon=load[slot];
        if (!SLOTS.includes(id) || !allows(weapon,id,option)) return;
        load.builds[weapon][id]=option;
        changed(true);
        break;
      }
      case "gun": profile.loadout[slot]=id; changed(true); break;
      case "finish":
        if(!owns(id,profile)) return;
        profile.loadout.camos[profile.loadout[slot]]=id; changed(true); break;
      case "awards": filter=id; break;
      case "group": group=id; if (group===controlGroup) control=device; break;
      case "control": control=id; break;
      case "select": if (!guest()) selector=id; break;
      case "pick": return dismissSelector(id);
      case "cancel": return dismissSelector();
      case "previous": cycles.get(id)(-1); break;
      case "cycle": cycles.get(id)(dir); if(!["mode","map","difficulty","team","squadSize"].includes(id)) changed(id==="look" || screen==="loadout" || screen==="respawn"); break;
      case "toggle": settings()[id]=!(settings()[id]??(id==="numbers")); changed(); break;
      case "preset": Object.assign(settings(),quickProfiles[id].set); changed(); break;
      case "bind": binding=id; break;
      case "rules": rulesOpen=true; break;
      case "rulesDone":
        rulesOpen=false; render(true); el.querySelector('[data-do="rules"]')?.focus({preventScroll:true}); return;
      case "ready": return on.ready?.(!state.party?.ready);
      case "reconnect": return on.reconnect?.();
      case "forget": state.reconnect=false; on.dismiss?.(); break;
      case "squadRetry": return on.retry?.();
      case "copy": return copy();
      case "fullscreen": return on.fullscreen();
      case "friend": return copy(true);
      case "servers": return on.servers({setup:matchRules(),setupMode:mode,setupMap:map});
      case "invite": case "watch": case "call": return on.share(action);
      case "online": return on.online({mode,map,room,team:isBattle(mode)?0:state.team,rules:matchRules()});
      case "play": return on.play({mode,map,rules:matchRules()});
      case "ranked": case "resume": case "quit": case "voice": return on[op]();
    }
    if(screen) { render(true);
      if (op==="group" || op==="control") el.querySelector("main")?.scrollTo?.(0,0);
      if(["slot","pane","class"].includes(op)) el.querySelector(".kit").scrollTop=0; }
  }
  /** Takes over whatever is typed in the name field. */
  function keepName() {
    const field=el.querySelector("[data-slot-name]"); naming=false;
    if (field) {slotAction(profile,"slotName",field.value); changed();}
  }
  let pressed=null;
  el.onclick=e=>{
    // Both the press and the release have to be outside: a drag out of a select is no click on the backdrop.
    if((selector || rulesOpen) && e.target.matches?.(".rule-shade") && pressed===e.target) return act(selector?"cancel":"rulesDone");
    if(e.target.getAttribute?.("role")==="status" && !window.getSelection()?.toString()) {
      // Putting away the news of a lost match puts away the offer to go back to it.
      if (state.reconnect && state.status.startsWith("The connection to the match was lost")) return act("forget");
      return status("");
    }
    const b=e.target.closest("button");
    if(b && !b.disabled) act(b.dataset.do,e.target.closest("i")&&e.clientX<b.getBoundingClientRect().right-32?-1:1);
  };
  el.oninput=e=>{
    const n=e.target,key=n.dataset.range;
    if(key) {
      settings()[key]=n.valueAsNumber; n.nextElementSibling.textContent=pretty(key,n.valueAsNumber); changed(); paintSummary();
    } else {
      if(n.dataset.rule||n.dataset.slotName!==undefined) return;
      if(n.dataset.field==="name") { profile.name=n.value.trim()||"Player"; changed(); return; }
      state.room=n.value.replace(/[^\w-]/g,""); n.value=state.room; state.invited=false; el.querySelector(".cta span").textContent=state.room?"Private match":"Quick Play";
      muster();
    }
  };
  function move(key) {
    const n=document.activeElement, left=key==="ArrowLeft", horizontal=left||key==="ArrowRight";
    if(screen==="loading") return;
    if(selector) {
      navigate(controlsRoot(),key,()=>dismissSelector());
      syncArenaPreview();
      return;
    }
    if(key==="Escape") {
      if(rulesOpen) return act("rulesDone");
      if(signIn) return act("cancelLink");
      if(editing) { editing=false; render(); }
      else if(binding) { binding=null; render(true); }
      else if(screen==="pause"||screen==="respawn") on.resume();
      else act(paused?"page:pause":"page:home");
      return;
    }
    if(n?.tagName==="SELECT") return navigate(controlsRoot(),key);
    if(key==="Enter") {
      if(n.matches("[data-field=room]")) { editing=true; render(); }
      else if(el.contains(n)) n.click();
      return;
    }
    if(horizontal&&n.dataset.do?.startsWith("part:")) {
      const chips=[...n.parentElement.children], i=chips.indexOf(n);
      const next=chips[(i+(left?-1:1)+chips.length)%chips.length];
      return next.focus();
    }
    if(horizontal&&n.closest?.(".feature")) return act("cycle:"+n.dataset.do.split(":")[1],left?-1:1);
    if(horizontal&&n.dataset.do?.startsWith("cycle:")) return act(n.dataset.do,left?-1:1);
    if(horizontal&&n.type==="range") { left?n.stepDown():n.stepUp(); n.dispatchEvent(new Event("input",{bubbles:true})); return; }
    if(screen==="career"&&!horizontal) {
      const area=el.querySelector("main");
      if(key==="ArrowDown"&&area.scrollHeight>area.scrollTop+area.clientHeight+1||key==="ArrowUp"&&area.scrollTop>0) {
        area.scrollBy(0,key==="ArrowDown"?100:-100); return;
      }
    }
    navigate(controlsRoot(),key);
  }
  function rebind(code) {
    if(reserved.test(code)) return status(code+(code==="F11"?" is for fullscreen":" picks a loadout slot")+". Choose another key.");
    const keys={...defaults,...settings().keys}, other=Object.keys(keys).find(k=>keys[k]===code);
    if(other&&other!==binding) { keys[other]=keys[binding]; status("Swapped with "+actionName(other)); }
    keys[binding]=code; settings().keys=keys; binding=null; changed(); render(true);
  }
  // In an inactive frame, focus() can move activeElement without firing focusin.
  function syncArenaPreview() {
    if (selector!=="map") return;
    const tile=document.activeElement;
    if (tile?.matches(".arena-tile") && el.contains(tile)) previewArena(tile);
  }
  el.addEventListener("focusin",syncArenaPreview);
  // Only replace the readout. The focused control, scroller and turntable
  // keep their identity and the profile is untouched until activation.
  function compareOption(e) {
    const button=e.target, action=button.dataset?.do;
    if (!action || !(action.startsWith("gun:") || action.startsWith("part:"))) return;
    const panel=el.querySelector(".ballistics");
    if (!panel) return;
    const leaving=e.type==="mouseleave" || e.type==="pointerleave" || e.type==="focusout";
    if (leaving && panel.dataset.compare!==action) return;
    const {loadout}=profile, id=loadout[slot];
    if (!id) return;
    const build=loadout.builds[id], equipped=tune(id,build);
    if (leaving || button.getAttribute("aria-pressed")==="true") {
      if (panel.dataset.compare) {
        delete panel.dataset.compare;
        panel.innerHTML=gunStats(equipped);
      }
    } else if (panel.dataset.compare!==action) {
      const [op,key,option]=action.split(":");
      const next=op==="gun"?tune(key,loadout.builds[key]):tune(id,{...build,[key]:option});
      panel.dataset.compare=action;
      panel.innerHTML=gunStats(equipped,next,op==="gun"?next.name:button.getAttribute("aria-label"));
    }
  }
  for (const event of ["pointerenter","pointerleave","mouseleave","focusin","focusout"]) el.addEventListener(event,compareOption,true);
  el.onpointerover=e=>{
    const tile=selector==="map" && e.target.closest(".arena-tile");
    if (tile && e.pointerType==="mouse" && tile!==document.activeElement) {
      tile.focus({preventScroll:true});
      syncArenaPreview();
    }
  };
  el.onpointermove=e=>{if (e.pointerType==="mouse" && (e.movementX || e.movementY)) useDevice("kbm");};
  el.onpointerdown=e=>{
    useDevice(e.pointerType==="touch"?"touch":"kbm");
    pressed=e.target;
    if(binding&&e.pointerType==="mouse"&&e.target.closest("button")?.dataset.do==="bind:"+binding) {
      e.preventDefault(); rebind("Mouse"+e.button);
    }
  };
  el.oncontextmenu=e=>e.preventDefault();
  function keyboard(e) {
    if(!screen||e.isComposing||e.metaKey||e.ctrlKey&&!binding) return;
    useDevice("kbm");
    e.stopPropagation();
    // One press takes one step back. A held key would close the rules, then the page, then resume the match.
    if((e.key==="Escape" || e.key==="Enter")&&e.repeat) { e.preventDefault(); return; }
    if(binding&&e.key!=="Escape") {
      e.preventDefault(); if(e.repeat||!e.code) return;
      rebind(e.code); return;
    }
    if (e.target.tagName==="SELECT" && e.key!=="Escape" && e.key!=="Tab") return;
    if(naming&&e.target.dataset?.slotName!==undefined&&["Enter","Escape"].includes(e.key)) {
      e.preventDefault(); if(e.key==="Enter") act("slotName"); else {naming=false; render(true);}
      return;
    }
    if(e.key==="Enter"&&document.activeElement.matches(".room input")) { e.preventDefault(); el.querySelector(".cta").click(); return; }
    if(e.key==="Tab") {
      const list=[...controlsRoot().querySelectorAll(controls)],i=list.indexOf(document.activeElement);
      e.preventDefault(); list[(i+(e.shiftKey?-1:1)+list.length)%list.length]?.focus();
      syncArenaPreview(); return;
    }
    if(e.key==="Escape"||e.key.startsWith("Arrow")&&document.activeElement.type!=="text") {
      e.preventDefault(); move(e.key);
    }
  }
  function padKey(key) {
    if (screen==="loading") return;
    if (key==="Start" && paused) return on.resume();
    if (selector || rulesOpen || editing || binding || naming) {
      if (binding && key!=="Escape") return;
      if (naming && key==="Escape") { naming=false; render(true); return; }
      return move(key);
    }
    const dir=key.endsWith("Prev")?-1:1;
    function cycleTab(op,choices,value) {
      const next=choices[(choices.indexOf(value)+dir+choices.length)%choices.length];
      const tab=el.querySelector('[data-do="'+op+':'+next+'"]');
      // A real click also focuses the selected attachment in the 3D preview.
      if (tab?.click) tab.click(); else act(op+":"+next);
      if (op!=="page") el.querySelector('[data-do="'+op+':'+next+'"]')?.focus();
    }
    const smith=screen==="loadout" || screen==="respawn";
    if (key==="Prev" || key==="Next") {
      if (!document.activeElement?.closest?.("nav")) {
        if (screen==="settings") return cycleTab("group",Object.keys(groups),group);
        if (smith) return cycleTab("slot",smithTabs,slot);
      }
      return cycleTab("page",paused?["pause","loadout","settings"]:["home","loadout","settings","career"],screen);
    }
    if (key==="InnerPrev" || key==="InnerNext") {
      if (screen==="home") return cycleTab("queue",["local","online"],queue);
      if (screen==="settings" && group===controlGroup) return cycleTab("control",Object.keys(controlTypes),control);
      if (smith && slot!=="operator" && slot!=="melee") return cycleTab("pane",["guns","parts","finishes"],pane);
      if (screen==="career") return cycleTab("awards",["all","unlocked","in progress"],filter);
      return;
    }
    if (key==="Rules" && screen==="home") return act(friends().length?"ready":"rules");
    if (key==="Quick") {
      if (screen==="home" && (queue==="local" || state.online)) return act(queue==="local"?"play":"online");
      if (screen==="settings") {
        const reset=el.querySelector(".bz-resets button");
        if (reset) { reset.focus(); act(reset.dataset.do); }
        return;
      }
    }
    move(key);
  }
  const poll=menuPad(padKey,f=>useDevice(f?"gamepad":fallback,f??family),(x,y)=>{
    if (previewArea()) on.stick?.(x,y);
  });
  function pad(t) {
    raf=requestAnimationFrame(pad);
    if (screen!=="loading") poll(t);
  }
  function open(name="home") {
    clearSignIn();
    if(!screen) { window.addEventListener("keydown",keyboard,true); poll.reset(); raf=requestAnimationFrame(pad); }
    clearTimeout(toastTimer); state.status="";
    screen=name; selector=null; editing=rulesOpen=naming=false; asking=0; replacing=undefined;
    if(name==="settings" && group===controlGroup) control=device;
    if(name==="loadout"||name==="respawn") { slot="primary"; category=null; pane="guns"; }
    paused=name==="pause"||name==="respawn"; binding=null;
    el.hidden=false; render();
  }
  function close() {
    clearSignIn();
    window.removeEventListener("keydown",keyboard,true); cancelAnimationFrame(raf); observer.disconnect(); blueprints.disconnect();
    clearTimeout(toastTimer); state.status=""; state.reconnect=false; clearTimeout(copyTimer); copied=false;
    screen=null; selector=null; editing=rulesOpen=naming=false; binding=null; el.hidden=true; el.replaceChildren(); syncPreview(); muster();
  }
  function update(patch) {
    // The app handles consent over the game. Retire only its prompt on return, even
    // if the host returns a guest or the same profile after a cancelled switch.
    if("user" in patch && state.status===CONNECT_CONFIRM) status("");
    if(patch.profile) profile=patch.profile;
    if("user" in patch && patch.user?.handle!==state.user?.handle) {clearSignIn();inspected=null;state.syncedAt=null;}
    if(patch.looks) looks=patch.looks;
    if(patch.queue) queue=patch.queue;
    if("party" in patch) {
      const {party,...rest}=patch, redraw=seat(party);
      if(!Object.keys(rest).length) { if(screen) redraw?render(true):paintSquad(); return; }
    }
    if("squadLink" in patch) {
      state.squadLink=patch.squadLink; dressSquad();
      // Only the squad's own places are repainted: the player may be typing the room code.
      if(Object.keys(patch).length===1) { if(screen) paintSquad(); return; }
    }
    // Nothing to redraw when there was no offer and there is none.
    if(Object.keys(patch).every(k=>k==="reconnect") && !patch.reconnect===!state.reconnect) return;
    Object.assign(state,patch);
    if("status" in patch) fade();
    if(!maps.some(m=>m.id===state.map)) state.map=maps[0].id;
    if(screen) {
      if(el.querySelector("input:active,input:focus")&&Object.keys(patch).every(k=>["profile","sync","user","syncedAt"].includes(k))) return;
      if(Object.keys(patch).every(k=>k==="status")) status(state.status);
      else render(true);
    }
  }
  /** Full-screen card while a match is prepared: { map, mode }. */
  function load(next) { trip=next; open("loading"); }
  return {el,open,close,update,previewReady,load,useDevice,get device(){return device;},get family(){return family;},
    get screen() { return screen; }, get team() { return isBattle(state.mode)?0:state.team; },
    dispose(){close(); el.remove();}};
}
