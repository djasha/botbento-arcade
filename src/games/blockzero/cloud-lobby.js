import { localForm } from "../../local-form.js";
import { menuPad, navigate } from "./input.js";
import { palette, glass } from "./ui-style.js";
import { handoffFpsCall, VOICE } from "./comms.js";
import { isBattle, squads, defaultSquad, defaultCount, playerCap, readRules, rulesForm, ruleTags } from "./rules.js";
import { defaultVisibility } from "./privacy.js";
import { createAccount, connectLink } from "../../account.js";
import { slotTag } from "./loadouts.js";
import { fpsMatchCard, inviteFpsChat } from "../../invite.js";
import { createFpsProfileClient } from "./net.js";
import { mergeProfile } from "../../../worker/fps-profile.js";
import { drawMapBlueprint } from "./map-blueprint.js";
import { mapNames as maps } from "./maps/catalog.js";

const modes={tdm:"Team Deathmatch",ffa:"Free for All",hardpoint:"Hardpoint",domination:"Domination",br:"Battle Royale",resurgence:"Resurgence BR"};
const noop=()=>{};
const defaults=mergeProfile(null,{});
function playerName(name) {
  let result="";
  for (const c of name.replace(/[<>\x00-\x1f]/g,"").trim()) {
    if (new TextEncoder().encode(result+c).length>20) break;
    result+=c;
  }
  return result || "Operator";
}

const regions={wnam:"North America West",enam:"North America East",weur:"Western Europe",eeur:"Eastern Europe",apac:"Asia Pacific",me:"Middle East"};
/** The room in a pasted code or link, and whether the link was made for spectators. Null if there is none. */
export function readRoomCode(text) {
  let value=String(text??"").trim();
  // A BotBento Chat link carries the invitation encoded.
  try { value=decodeURIComponent(value); } catch {}
  const [,kind,room]=/(?:^|[#&])(watch|fps)=([^&#\s]*)/.exec(value)??[];
  const roomId=kind?room:value;
  return /^[a-zA-Z0-9_-]{1,64}$/.test(roomId)?{roomId,watch:kind==="watch"}:null;
}
/** Best first: a free seat, then people to play with, then the shortest way there. */
export function sortServers(rooms,pings={}) {
  const ping=room=>pings[room.region]??Infinity;
  return [...rooms].sort((a,b)=>!!b.open-!!a.open || !!b.humanCount-!!a.humanCount ||
    ping(a)-ping(b) || b.humanCount-a.humanCount);
}
/** Every word has to be somewhere on the card. Room ids are hexadecimal, so short words do not search them. */
export function matchesServer(room,query) {
  const id=room.roomId.toLowerCase();
  const card=[maps[room.map],room.map,modes[room.mode],room.mode,room.region,regions[room.region],room.name,
    room.voiceMode+" voice",room.hasPasscode && "passcode",ruleTags(room.rules)].filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every(word=>card.includes(word) || (word.length>3 && id.includes(word)));
}
const pingGrade=ms=>ms==null?"unknown":ms<60?"good":ms<=120?"fair":"poor";
const plural=(n,word)=>n+" "+word+(n===1?"":"s");

// Keep a separate guest profile. Never carry account A's local edits to B.
// Counters are high-water marks. On first sign-in import distinct guest builds,
// prefer cloud settings, then replay edits made while the GET was in flight.
export function createLobbySync({account,url,initial={},localProfile,onProfile=noop,onSync=noop,fetchImpl,storage}) {
  let guest=mergeProfile(null,initial)??defaults, current, closed=false;
  const report=(session,state)=>{
    if (session!==current || closed) return;
    onProfile(structuredClone(session.profile));
    onSync(state,session.user);
  };
  async function flush(session=current) {
    clearTimeout(session.timer);
    if (session.saving) return session.saving;
    if (!session.client || !session.dirty) return;
    session.saving=(async()=>{
      while (session.dirty) {
        session.dirty=false;
        try {
          const saved=await session.client.save(session.profile);
          if (!session.dirty) session.profile=saved;
          if (!session.dirty) report(session,"Synced");
        } catch {
          session.dirty=true;
          report(session,"Save pending");
          if (!closed && current===session) session.timer=setTimeout(()=>flush(session),10000);
          break;
        }
      }
      session.saving=null;
    })();
    return session.saving;
  }
  async function load(session) {
    const {user}=session;
    try {
      const deviceKey=user?await account.scopedScoreKey("blockzero/profile"):undefined;
      if (closed || session!==current) return;
      if (user && !deviceKey) {
        session.localOnly=true;
        session.pending=[];
        return report(session,"Account sync unavailable");
      }
      const client=createFpsProfileClient({url,deviceKey,storage,fetchImpl});
      const cloud=await client.load();
      if (closed || session!==current) return;
      const merged=mergeProfile(session.profile,cloud);
      if (!merged) throw new Error("Invalid save");
      const seen=new Set();
      merged.builds=[...cloud.builds,...session.profile.builds].filter(b=>{
        // A named slot counts once, whatever it is called on either side.
        const tag=slotTag(b.name), key=tag?"F"+tag:b.name || JSON.stringify(b);
        if (seen.has(key)) return false;
        seen.add(key); return true;
      }).slice(0,12);
      if (JSON.stringify(cloud.settings)===JSON.stringify(defaults.settings)) merged.settings=session.profile.settings;
      if (JSON.stringify(cloud)===JSON.stringify(defaults)) merged.operatorId=session.profile.operatorId;
      if (user) merged.displayName=playerName(user.displayName);
      for (const patch of session.pending) Object.assign(merged,mergeProfile(merged,patch));
      session.pending=[];
      session.profile=merged;
      if (!user) guest=merged;
      session.client=client;
      session.dirty=JSON.stringify(merged)!==JSON.stringify(cloud);
      report(session,session.dirty?"Saving":"Synced");
      await flush(session);
    } catch {
      if (closed || session!==current) return;
      report(session,"Offline · retrying");
      session.timer=setTimeout(()=>load(session),10000);
    }
  }
  const unlisten=account.listen(user=>{
    if (current) void flush(current);
    const session=current={user,profile:localProfile?mergeProfile(null,localProfile())??structuredClone(defaults):structuredClone(guest),pending:[]};
    report(session,"Loading");
    session.ready=load(session);
  });
  return {
    get ready(){return current.ready;},
    get profile(){return structuredClone(current.profile);},
    save(patch) {
      const next=mergeProfile(current.profile,patch);
      if (closed || !next) return false;
      if (JSON.stringify(next)===JSON.stringify(current.profile)) return true;
      current.profile=next;
      if (!current.user) guest=next;
      if (!current.client) {
        if (!current.localOnly) current.pending.push(structuredClone(patch));
      }
      else {
        current.dirty=true;
        clearTimeout(current.timer);
        current.timer=setTimeout(()=>flush(),500);
      }
      report(current,current.client?"Saving":"Local");
      return true;
    },
    async authorize(){
      const session=current;
      await session.ready;
      await flush(session);
      if (closed || session!==current || !session.client || session.dirty)
        throw new Error("Sync your profile before joining a match.");
      return session.client.authorize();
    },
    async now(){
      const session=current;
      await session.ready;
      if (session!==current) return;
      if (!session.client) {clearTimeout(session.timer);return load(session);}
      session.dirty=true;
      report(session,"Saving");
      await flush(session);
    },
    flush:()=>flush(),
    destroy(){closed=true; unlisten(); return flush();}
  };
}

const squadOptions=squads.map((name,i)=>`<option value="${i+1}">${name}</option>`).join("");
const options=items=>Object.entries(items).map(([id,name])=>`<option value="${id}">${name}</option>`).join("");
const template=`
<style>
:host{${palette}display:block;position:absolute;inset:0;overflow:auto;z-index:30;color:#faffff;color-scheme:dark;
  background:radial-gradient(ellipse at 80% 0,#4fe9da0d,transparent 55%),linear-gradient(115deg,#070b0eda,#070b0e66);
  font:600 15px/1.35 Arial,sans-serif;container-type:inline-size;scrollbar-width:thin}
[hidden],:host([hidden]){display:none!important}
*{box-sizing:border-box}
main{padding:clamp(14px,3.6vmin,48px);display:grid;gap:clamp(14px,2.4vh,26px);grid-template-columns:minmax(0,1fr)}
header,nav,footer,.row,.bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,section,dialog{${glass}}
header{gap:clamp(8px,2cqw,24px);padding-right:12px;box-shadow:inset 0 -1px #4fe9da50}
section,footer{width:min(100%,1050px);margin:auto;padding:clamp(12px,2.8vmin,32px)}
.row,.bar{justify-content:space-between}
h1,h2,p{margin:0}h1,h2,button,legend{font:1.3em/1 var(--num);letter-spacing:.055em;text-transform:uppercase}
h1{font-size:clamp(20px,2.5cqw,32px)}h1 span,output,a{color:var(--mint)}h2{font-size:2em}
small{display:block;font:500 .9em/1.4 Arial,sans-serif;color:var(--pale)}
button,input,select{min-height:44px;border:1px solid var(--line);border-radius:2px;background:#ffffff0c;padding:9px 14px;color:inherit;max-width:100%}
select,input{font:inherit;min-width:0}option{color:white;background:#10171b}
[hidden]{display:none!important}button,select{cursor:pointer}button:enabled:hover,select:hover{background:var(--blade);box-shadow:inset 0 -2px var(--mint)}
:host([data-pad]) :focus,:focus-visible{outline:3px solid var(--gold);outline-offset:-3px}button:disabled{opacity:.5;cursor:default}
#back{min-height:48px;background:var(--blade);box-shadow:inset 0 -2px var(--mint);color:var(--mint)}
#account{margin-left:auto;color:var(--mint);background:#14383166;font-size:.9em;overflow-wrap:anywhere}
#account a,#account b:not(:empty){display:inline-block;padding:12px;text-decoration:none}
#account small:not(:empty){display:inline;padding-right:12px;color:inherit}
.primary{background:var(--amber);clip-path:var(--cut);color:#17120a;border:0;font-size:1.6em;padding-inline:24px}
.primary:enabled:hover{background:#ffcf6b;box-shadow:none}
nav{margin-bottom:28px;gap:8px}nav select{flex:1 1 150px}
nav{margin-bottom:12px}
.find{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 24px;align-items:start;margin-bottom:22px}
.find>*,#code-form{display:flex;gap:8px;flex-wrap:wrap;align-items:center;min-width:0}
.find input:not([type=checkbox]){flex:1 1 150px;width:0}
.find input::placeholder{color:var(--pale);opacity:.85}
.find .check{min-height:44px;gap:8px;white-space:nowrap;cursor:pointer}.find .check input{min-height:0;height:20px;margin:0}
#code-error{flex-basis:100%;font-size:14px}#code-error:empty{display:none}
.head>div{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}
#count{padding:4px 11px;border:1px solid #4fe9da50;border-radius:99px;background:#14383166;color:var(--mint);font-size:13px;font-variant-numeric:tabular-nums}
#refresh{min-width:136px}
#list{margin-top:12px;display:grid;gap:8px;grid-template-columns:minmax(0,1fr)}
.row{display:grid;grid-template-columns:minmax(0,1fr) 196px 84px auto;gap:10px 20px;padding:12px 14px;
  border:1px solid var(--line);border-left:3px solid var(--mint);border-radius:2px;background:#ffffff08}
.row:hover{background:#ffffff0f}.row.shut{border-left-color:#ffffff38}.row.shut .info b{color:var(--pale)}
.row b{display:block;overflow-wrap:anywhere;font-size:1.15em}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:5px 0}
.tags em{font:700 12px/1.3 Arial,sans-serif;padding:3px 8px;border-radius:2px;background:#ffffff14}
.tags .region{color:var(--mint);background:#14383199;letter-spacing:.05em}.tags .lock{color:var(--gold);background:#3b2b0f}
.row small{overflow-wrap:anywhere}
.seats{display:grid;gap:7px;font-size:13px;font-variant-numeric:tabular-nums}
.meter{display:flex;height:5px;border-radius:9px;overflow:hidden;background:#ffffff1c}
.meter i{background:var(--mint)}.meter i+i{background:#8fa3ab}
.row output{justify-self:start;padding:4px 10px;border:1px solid;border-radius:99px;font-size:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
[data-ping=good]{color:#4fe9da}[data-ping=fair]{color:#ffcf6b}[data-ping=poor]{color:#ff6b6b}[data-ping=unknown]{color:var(--pale)}
.actions{display:flex;gap:8px}.actions button{min-width:88px;flex:1}
.actions button:first-child{background:#14383199;border-color:#4fe9da80;color:var(--mint)}
.actions button:first-child:enabled:hover{background:var(--blade)}
#notice button{min-height:44px;margin-left:12px}#notice .stop::before{content:attr(aria-label)}
dialog{color:inherit;width:min(570px,96vw);max-height:94dvh;overflow:auto;padding:clamp(14px,3vw,24px);clip-path:var(--cut)}
.bar button[aria-label=Cancel]{width:44px;padding:0;font:24px/1 Arial,sans-serif}
#setup form{grid-template-columns:minmax(0,1fr);gap:14px}
#setup .warning:empty{display:none}
#setup .primary{min-height:48px}
details{border:1px solid var(--line);background:#ffffff05}
summary{list-style:none;display:flex;align-items:center;min-height:48px;padding:10px 12px;gap:12px;cursor:pointer}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";margin-left:auto;color:var(--mint);font:22px/1 Arial,sans-serif}
details[open] summary::after{content:"−"}
summary canvas{width:82px;max-width:30%}
summary small{font-size:12px;margin-bottom:2px}
details>.grid{margin:0;padding:4px 10px 12px}
#setup fieldset{padding:4px 10px 12px}
#setup legend{position:absolute;clip-path:inset(50%)}
#setup .basics{grid-template-columns:repeat(2,minmax(0,1fr))}
#setup .basics label:first-child,#setup .basics:has(#squad-label[hidden]) label:last-child{grid-column:1/-1}
#setup .basics select{padding-inline:8px}
@media(max-width:480px){
  #setup .basics label:last-child,#setup .basics:has(#squad-label:not([hidden])) label:nth-last-child(2){grid-column:1/-1}
}
@media(max-width:355px){#setup fieldset{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-height:650px){
  #setup{padding:12px;max-height:calc(100dvh - 16px)}
  #setup form,#setup .basics{gap:9px}#setup label{font-size:13px;gap:3px}
  #setup summary{min-height:44px;padding-block:6px}#setup summary canvas{width:68px}
}
dialog::backdrop{background:#03090dbd}form,label{display:grid;gap:16px}label{gap:5px;min-width:0}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
fieldset{border:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:0;margin:0;min-width:0}
fieldset label{cursor:pointer;text-align:center;background:#ffffff0c;padding:7px;font-size:13px;position:relative}
fieldset label:has(:checked){color:var(--mint);background:var(--blade);box-shadow:inset 0 -2px var(--mint)}
fieldset input{position:absolute;opacity:0}fieldset label:focus-within{outline:3px solid var(--gold)}
canvas{width:100%;display:block}label.check{display:flex;align-items:center}input[type=checkbox]{width:20px;accent-color:var(--mint)}
footer{border-top:1px solid var(--line)}#notice,.warning{color:var(--gold)}
#terms{padding-bottom:18px;overflow-wrap:anywhere}#terms b{color:var(--mint)}
#notice:empty{display:none}#notice:not(:empty){padding:12px;background:#0b121bf5;overflow-wrap:anywhere}
@container (width < 720px){
  header{padding:0;gap:6px}h1{order:3;flex-basis:100%;padding:8px 12px 12px}
  #account{font-size:12px}#account a{padding-inline:6px}#back{font-size:16px}
  nav>*{flex:1 0 43%!important}button,select,input,.primary{font-size:15px;padding:8px}
  .find{grid-template-columns:minmax(0,1fr)}.grid{grid-template-columns:1fr}
  .row{grid-template-columns:minmax(0,1fr) auto;gap:10px 14px}.info,.actions{grid-column:1/-1}
}
@container (width < 480px){
  .head{flex-wrap:nowrap}.head>div{flex:1;min-width:0}.head h2{font-size:1.45em}
  #refresh{min-width:104px}#count{font-size:12px;padding-inline:9px}
}
@container (width < 340px){.find input:not([type=checkbox]){font-size:13.5px}}
</style>
<main>
<header><button id="back">‹ Back to lobby</button><h1><span>Block Zero</span> · Server Browser</h1>
<div id="account"><b></b><a target="_top">+ Guest · Connect BotBento</a><small></small></div></header>
<p id="notice" role="status"></p><section>
<nav><select id="map" aria-label="Map"><option value="">All maps</option>${options(maps)}</select>
<select id="mode" aria-label="Mode"><option value="">All modes</option>${options(modes)}</select>
<select id="squad" aria-label="Squad Size" hidden>${squadOptions}</select>
<button id="quick" class="primary">Quick Play →</button><button id="create">Create server</button></nav>
<div class="find"><div><input id="search" type="search" aria-label="Filter servers" placeholder="Filter servers" title="Map, mode, region, rules or room code" autocomplete="off" spellcheck="false">
<label class="check"><input id="hide-full" type="checkbox">Hide full</label></div>
<form id="code-form"><input id="code" aria-label="Join by code or link" aria-describedby="code-error" placeholder="Join by code or link" autocomplete="off" autocapitalize="none" spellcheck="false">
<button type="submit">Join</button><button type="button" id="code-watch">Watch</button><p id="code-error" class="warning" role="alert"></p></form></div>
<small id="terms"></small>
<div class="bar head"><div><h2>Public servers</h2><small id="count"></small></div><button id="refresh">Refresh</button></div>
<div id="list">Finding servers…</div></section>
<footer hidden><b></b><button id="chat">Invite in BotBento Chat</button><button id="copy">Copy invite link</button><button id="watch">Copy spectate link</button></footer>
</main>
<dialog id="setup"><form>
<div class="bar"><h2>Create server</h2><button type="button" aria-label="Cancel">×</button></div>
<details id="map-picker"><summary><canvas id="map-preview" width="280" height="160" aria-hidden="true"></canvas><span><small>Map</small><b id="map-name"></b></span></summary>
<fieldset><legend>Map</legend>${Object.entries(maps).map(([id,name])=>`<label><input type="radio" name="map" value="${id}"><canvas width="280" height="160"></canvas>${name}</label>`).join("")}</fieldset></details>
<div class="grid basics"><label>Mode<select name="mode">${options(modes)}</select></label>
<label id="squad-label" hidden>Squad Size<select id="size">${squadOptions}</select></label>
<label>Player cap<input name="maxPlayers" type="number" required min="2" max="24" value="12"></label>
<label>Voice<select name="voiceMode"><option value="team">Team</option><option value="all">Open</option><option value="off">Off</option></select></label>
<label>Visibility<select name="visibility"><option value="private">Private</option><option value="open">Unlisted · link only</option><option value="public">Public</option></select></label></div>
<label id="code-field">Passcode (optional)<input type="password" name="passcode" autocomplete="new-password" maxlength="64"></label>
<details id="match-options"><summary>Match rules &amp; bots</summary><div id="rules" class="grid">${rulesForm({},99)}</div></details>
<p class="warning" role="alert"></p><button type="submit" class="primary">Create &amp; join</button>
</form></dialog>
<dialog id="locked"><form><div class="bar"><h2>Private match</h2><button type="button" aria-label="Cancel">×</button></div>
<label>Passcode<input name="passcode" type="password" maxlength="64" required></label>
<p class="warning" role="alert"></p><button type="submit" class="primary">Join</button></form></dialog>`;

export function createFpsLobby({root,account,url=location.origin,onJoin,onProfile,initial,localProfile,onSync=noop,onBack=noop,autoJoin=true,hidden=false,
  fetchImpl=globalThis.fetch,win=window,storage,onDevice=noop}={}) {
  const abort=new AbortController(), {signal}=abort;
  try { storage??=win.localStorage; } catch {}
  account??=createAccount(storage,win,signal,{fetchImpl});
  const host=document.createElement("div"), ui=host.attachShadow({mode:"open"});
  host.hidden=hidden;
  ui.innerHTML=template;
  root.append(host);
  const $=selector=>ui.querySelector(selector);
  const list=$("#list"), notice=$("#notice"), setup=$("#setup"), locked=$("#locked");
  const form=$("#setup form"), fields=form.elements, unlock=$("#locked form");
  // attempt: the join in progress. chosen: the setup the lobby came with.
  let rooms=[], busy=false, refreshing=false, match, attempt=0, chosen={};
  // stop: the Cancel button of a join in progress. origin: what was in focus when it began.
  let failed=false, stop=null, origin, summary="";
  const pings={}, rows=new Map(), copied=new Map();
  /** A message never takes away the way out of a join. */
  function say(text) { notice.textContent=text; if (stop) notice.append(stop); }
  const signIn=$("#account a");
  if (!account.embedded) signIn.href=account.signInHref();
  connectLink(signIn,account,say);
  const sync=createLobbySync({account,url,initial,localProfile,onProfile,storage,fetchImpl,onSync(state,user) {
    onSync(state,user);
    $("#account b").textContent=user?"@"+user.handle:"";
    signIn.hidden=!!user;
    $("#account small").textContent=user?" · "+state:"";
    describe();
  }});
  /** What Quick Play and a new server will use, in the words of the lobby. */
  function describe() {
    if (!chosen.rules) return;
    const mode=filters().mode, access={private:"Private",open:"Unlisted · link only",public:"Public"};
    $("#terms").innerHTML="<b>Your setup</b> · "+ruleTags(formRules(mode))+" · New servers: "+access[defaultVisibility(settings().defaultRoomJoin)];
  }
  const settings=()=>sync?.profile.settings??{};
  /** Nobody waits for this join any more. Its answer, if one still comes, opens nothing. */
  function cancel() { attempt++; quiet(); working(false); }
  function quiet() { stop=null; notice.textContent=""; }
  /** While a join is in progress, nothing else that would start one can be pressed. */
  function working(on) {
    if (on) origin=ui.activeElement;
    busy=on;
    for (const button of [$("#quick"),$("#create"),$("#code-form button"),$("#code-watch")]) button.disabled=on;
    for (const [button,label] of [[form.querySelector('[type="submit"]'),"Create & join"],[unlock.querySelector('[type="submit"]'),"Join"]]) {
      button.disabled=on; button.textContent=on?"Connecting…":label;
    }
    for (const room of rooms) if (rows.has(room.roomId)) actions(rows.get(room.roomId),room);
    if (!on) { refocus(origin); origin=null; }
  }
  /** Disabled and moved elements lose the focus. Give it back unless the player has gone elsewhere. */
  function refocus(element) { if (element?.isConnected && !ui.activeElement) element.focus({preventScroll:true}); }
  function dismiss(dialog) { if (busy) cancel(); dialog.close(); }
  const endpoint=path=>new URL("/v1/fps/"+path,url);
  async function request(path,body,limit=signal) {
    const auth=body && path!=="quickplay"?await sync.authorize():{};
    const response=await fetchImpl(endpoint(path),{method:body?"POST":"GET",signal:limit,cache:"no-store",redirect:"error",
      headers:body?{"Content-Type":"application/json",...auth}:{},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw Object.assign(new Error(data.error||"Multiplayer unavailable ("+response.status+")"),{status:response.status});
    return data;
  }
  function filters() {
    return {map:$("#map").value||undefined,mode:$("#mode").value||undefined};
  }
  function actions(row,room) {
    const [join,watch]=row.querySelectorAll("button");
    join.disabled=busy || !room.open;
    join.textContent=room.open?"Join":room.closed?"Closed":"Full";
    watch.disabled=busy;
  }
  function showPing(row,region) {
    const output=row.querySelector("output"), ms=pings[region];
    output.dataset.ping=pingGrade(ms);
    output.textContent=ms==null?"— ms":"~"+ms+" ms";
  }
  /** One row for each room for as long as the room is listed, so an update never pulls a button from under the pointer. */
  function card(room) {
    let row=rows.get(room.roomId);
    if (!row) {
      row=document.createElement("div");
      row.className="row";
      row.dataset.room=room.roomId;
      row.innerHTML='<div class="info"><b></b><div class="tags"><em class="mode"></em><em class="region"></em><em class="lock">🔒 Passcode</em></div><small></small></div>'+
        '<div class="seats"><span></span><div class="meter" aria-hidden="true"><i></i><i></i></div></div><output></output>'+
        '<div class="actions"><button>Join</button><button>Watch</button></div>';
      const [join,watch]=row.querySelectorAll("button");
      join.onclick=()=>enter("servers/join",{roomId:room.roomId});
      watch.onclick=()=>enter("servers/join",{roomId:room.roomId},true);
      rows.set(room.roomId,row);
    }
    const put=(selector,text)=>{row.querySelector(selector).textContent=text;};
    const name=maps[room.map]??room.map, mode=modes[room.mode]??room.mode;
    row.classList.toggle("shut",!room.open);
    put("b",name); put(".mode",mode); put(".region",room.region.toUpperCase());
    row.querySelector(".region").title=regions[room.region]??"";
    row.querySelector(".lock").hidden=!room.hasPasscode;
    put("small",[room.voiceMode+" voice",ruleTags(room.rules)].join(" · "));
    put("span",room.humanCount+" humans + "+room.botCount+" bots / "+room.maxPlayers);
    const seats=row.querySelectorAll("i");
    [room.humanCount,room.botCount].forEach((n,i)=>{seats[i].style.width=Math.min(100,n/room.maxPlayers*100)+"%";});
    const [join,watch]=row.querySelectorAll("button");
    join.setAttribute("aria-label","Join "+name+", "+mode);
    watch.setAttribute("aria-label","Watch "+name+", "+mode);
    showPing(row,room.region); actions(row,room);
    return row;
  }
  function count() { $("#count").textContent=[summary,refreshing && "Refreshing…"].filter(Boolean).join(" · "); }
  function render() {
    const {map,mode}=filters(), query=$("#search").value.trim(), hideFull=$("#hide-full").checked;
    const listed=rooms.filter(room=>(!map || room.map===map) && (!mode || room.mode===mode) &&
      (!isBattle(mode) || room.squadSize===Number($("#squad").value)));
    const shown=sortServers(listed.filter(room=>(!hideFull || room.open) && (!query || matchesServer(room,query))),pings);
    // Bots fill seats, but nobody comes to a server for them.
    summary=failed?"Unavailable":shown.length?plural(shown.length,"server")+" · "+
      plural(shown.reduce((n,room)=>n+room.humanCount,0),"player"):"0 matching servers";
    count();
    for (const id of rows.keys()) if (!rooms.some(room=>room.roomId===id)) rows.delete(id);
    const cards=shown.map(card), now=list.children;
    if (!cards.length) list.textContent=failed?"Server list unavailable. Try refreshing.":
      listed.length?"No matching rooms. Change the filter to see "+plural(listed.length,"more server")+".":
      "No matching rooms. Quick Play will open one for you.";
    else if (cards.length!==now.length || cards.some((row,i)=>row!==now[i])) {
      const focus=ui.activeElement;
      list.replaceChildren(...cards);
      refocus(focus);
    }
  }
  async function refresh() {
    if (refreshing || host.hidden || signal.aborted) return;
    const button=$("#refresh"), focus=ui.activeElement===button;
    refreshing=true; button.disabled=true; button.textContent="Refreshing…";
    count();
    try {
      // A server that never answers must not lock the button.
      rooms=(await request("servers",undefined,AbortSignal.any([signal,AbortSignal.timeout(10000)]))).servers;
      failed=false;
      render();
      // One real room per region per refresh keeps probe traffic bounded.
      const sample=new Map(rooms.map(room=>[room.region,room]));
      await Promise.all([...sample.values()].map(async({map,mode,roomId,region})=>{
        const start=performance.now();
        try {
          const res=await fetchImpl(endpoint("servers/ping/"+map+"/"+mode+"/"+roomId),{
            cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(3000)])});
          if (!res.ok) throw new Error();
          pings[region]=Math.round(performance.now()-start);
        } catch { delete pings[region]; }
        for (const room of rooms) if (room.region===region && rows.has(room.roomId)) showPing(rows.get(room.roomId),region);
      }));
    } catch { rooms=[]; failed=true; }
    finally {
      refreshing=false; button.disabled=false; button.textContent="Refresh";
      if (!signal.aborted) {
        render();
        if (focus) refocus(button);
      }
    }
  }
  function showMatch(room) {
    match=room?fpsMatchCard(room):null;
    $("footer").hidden=!match;
    if (match) $("footer b").textContent=maps[match.map]+" · "+modes[match.mode];
  }
  const inviteChat=(notify=say)=>inviteFpsChat(win,match,notify);
  async function enter(path,body,spectate=false,invite=false) {
    if (busy || signal.aborted) return;
    const mine=++attempt;
    working(true);
    stop=document.createElement("button");
    // The label is drawn by the style sheet: the text of the notice stays the message alone.
    stop.type="button"; stop.className="stop"; stop.setAttribute("aria-label","Cancel"); stop.onclick=cancel;
    say("Connecting…");
    const dialog=ui.querySelector("dialog[open]");
    if (dialog) dialog.querySelector(".warning").textContent="";
    try {
      const result=await request(path,body);
      if (signal.aborted || mine!==attempt) return;
      dialog?.close();
      fields.passcode.value=unlock.elements.passcode.value="";
      $("#code").value="";
      showMatch(result);
      quiet();
      if(invite) void inviteChat();
      const profile=sync.profile;
      await onJoin({url,room:result.roomId,map:result.map,mode:result.mode,hash:"",spectate,
        presenceRoom:result,maxPlayers:result.maxPlayers,rules:result.rules,ticket:result.ticket,voiceMode:result.voiceMode,playerName:playerName(account.current()?.displayName||profile.displayName)},profile);
    } catch (e) {
      if (signal.aborted || mine!==attempt) return;
      quiet(); working(false);
      if (e.status===409 && body.invitation) {
        notice.textContent="Automatic invitations are restricted. ";
        const accept=document.createElement("button");
        accept.textContent="Use this link";
        accept.onclick=()=>enter(path,{roomId:body.roomId},spectate);
        notice.append(accept);
      } else if (e.status===403 && path==="servers/join" && !locked.open) {
        localForm(unlock,()=>{
          enter(path,{roomId:body.roomId,passcode:unlock.elements.passcode.value},spectate);
        });
        locked.querySelector(".warning").textContent="";
        locked.showModal();
      } else {
        (dialog?.open?dialog.querySelector(".warning"):notice).textContent=e.message;
      }
    } finally { if (mine===attempt && busy) working(false); }
  }
  function formRules(mode) {
    const rules=readRules(form);
    if (isBattle(mode)) {
      rules.squadSize=Number((setup.open?$("#size"):$("#squad")).value);
      delete rules.friendlyFire; delete rules.target; delete rules.respawn;
      rules.botCount="auto";
    } else if (rules.botCount>playerCap(fields.map.value,mode)-1) rules.botCount="auto";
    return rules;
  }
  function modeChanged() {
    const mode=fields.mode.value, br=isBattle(mode), rules=readRules(form);
    $("#squad-label").hidden=!br;
    $("#size").value=filters().mode===mode?$("#squad").value:defaultSquad(mode);
    fields.maxPlayers.min=br?40:2;
    fields.maxPlayers.max=playerCap(fields.map.value,mode);
    const count=Number(rules.botCount)+1;
    fields.maxPlayers.value=Math.min(+fields.maxPlayers.max,br?Math.max(40,count||defaultCount(mode)):Math.max(12,count||0));
    fields.voiceMode.value=mode==="ffa" || br && $("#size").value==="1"?"all":"team";
    if (br) rules.minutes=chosen.mode===mode && chosen.rules?.minutes || (mode==="resurgence"?4:10);
    $("#rules").innerHTML=rulesForm(rules,fields.maxPlayers.max-1,mode);
    if (br) form.querySelector('[data-rule="botCount"]').parentElement.hidden=true;
  }
  fields.mode.onchange=modeChanged;
  function mapPreview() {
    const selected=fields.map.value;
    const canvas=$("#map-preview");
    drawMapBlueprint(canvas,selected);
    $("#map-name").textContent=maps[selected];
  }
  for (const map of ui.querySelectorAll("input[name=map]")) map.onchange=()=>{
    mapPreview();
    const cap=playerCap(fields.map.value,fields.mode.value);
    fields.maxPlayers.max=cap;
    fields.maxPlayers.value=Math.min(cap,Number(fields.maxPlayers.value));
    if (!isBattle(fields.mode.value)) $("#rules").innerHTML=rulesForm(readRules(form),cap-1,fields.mode.value);
  };
  fields.visibility.onchange=()=>{
    fields.passcode.disabled=fields.visibility.value!=="private";
    $("#code-field").hidden=fields.passcode.disabled;
    if (fields.passcode.disabled) fields.passcode.value="";
  };
  for (const canvas of ui.querySelectorAll("fieldset canvas")) drawMapBlueprint(canvas,canvas.previousElementSibling.value);
  for (const dialog of [setup,locked]) {
    dialog.querySelector("button").onclick=()=>dismiss(dialog);
    dialog.oncancel=()=>{ if (busy) cancel(); };
    // A press beside the dialog closes it. The dialog's own padding is the same target, so compare places.
    const beside=e=>{
      const r=dialog.getBoundingClientRect();
      return e.target===dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom);
    };
    let pressed=false;
    dialog.onpointerdown=e=>{pressed=beside(e);};
    dialog.onclick=e=>{ if (pressed && beside(e)) dismiss(dialog); pressed=false; };
    dialog.onclose=()=>{dialog.querySelector("input[type=password]").value="";};
  }
  function openSetup(privateMatch) {
    fields.map.value=filters().map??(maps[chosen.map]?chosen.map:"testsite");
    mapPreview();
    $("#map-picker").open=false;
    $("#match-options").open=false;
    setup.querySelector(".warning").textContent="";
    fields.mode.value=filters().mode??"tdm";
    fields.visibility.value=privateMatch ? "private" : defaultVisibility(settings().defaultRoomJoin);
    fields.visibility.onchange();
    modeChanged(); setup.showModal(); setup.scrollTop=0;
  }
  $("#create").onclick=()=>openSetup(false);
  localForm(form,()=>{
    enter("servers",{...Object.fromEntries(new FormData(form)),maxPlayers:Number(fields.maxPlayers.value),rules:formRules(fields.mode.value),botFill:readRules(form).difficulty!=="off"});
  });
  // Bot settings are one preference, wherever they are changed. The lobby hears of it through the profile.
  form.onchange=e=>{
    const key=e.target.dataset?.rule;
    if (key==="difficulty" || key==="botCount" && !isBattle(fields.mode.value)) sync.save({settings:{[key]:readRules(form)[key]}});
    describe();
  };
  function byCode(watch) {
    const field=$("#code"), code=readRoomCode(field.value);
    $("#code-error").textContent=code?"":field.value.trim()?"That is not a room code or an invite link.":"Enter a room code or paste an invite link.";
    if (!code) return field.focus();
    // Pasted by the player, so it is no automatic invitation. A spectate link opens as one.
    enter("servers/join",{roomId:code.roomId},watch || code.watch);
  }
  localForm($("#code-form"),()=>byCode(false));
  $("#code-watch").onclick=()=>byCode(true);
  $("#code").oninput=()=>{$("#code-error").textContent="";};
  const pad=menuPad(key=>{
    const dialog=[setup,locked].find(d=>d.open);
    navigate(dialog??ui,key,()=>dialog?dismiss(dialog):back(),ui.activeElement);
  },family=>{
    host.toggleAttribute("data-pad",!!family);
    onDevice(family?"gamepad":"kbm",family??undefined);
  });
  host.onpointerdown=host.onpointermove=host.onkeydown=e=>{
    host.removeAttribute("data-pad");
    onDevice(e.pointerType==="touch"?"touch":"kbm");
  };
  let animation;
  function poll(t) {
    if (host.hidden) return;
    animation=requestAnimationFrame(poll);
    pad(t);
  }
  function hide() {
    globalThis.cancelAnimationFrame?.(animation);
    host.hidden=true; cancel();
    for (const dialog of [setup,locked]) if (dialog.open) dialog.close();
  }
  function back() { hide(); onBack(); }
  $("#back").onclick=back;
  // Escape leaves one thing at a time: a dialog first, then the browser. Holding it down leaves only one.
  win.addEventListener("keydown",e=>{
    if (host.hidden || e.key!=="Escape" || e.isComposing) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const dialog=[setup,locked].find(d=>d.open);
    if (dialog) dismiss(dialog); else back();
  },{signal,capture:true});
  $("#quick").onclick=()=>enter("quickplay",{...filters(),pings,rules:formRules(filters().mode)});
  // A message about the last try says nothing about the next one.
  function changed() { if (!busy) notice.textContent=""; describe(); render(); }
  $("#refresh").onclick=()=>{ if (!busy) notice.textContent=""; void refresh(); };
  $("#map").onchange=$("#squad").onchange=$("#search").oninput=$("#hide-full").onchange=changed;
  $("#mode").onchange=()=>{
    const mode=filters().mode;
    $("#squad").hidden=!isBattle(mode);
    $("#squad").value=defaultSquad(mode);
    changed();
  };
  $("#chat").onclick=()=>inviteChat();
  async function copy(link,button,label) {
    try { await win.navigator.clipboard.writeText(link); }
    catch { say(link); return; }
    say("Link copied.");
    if (!button || signal.aborted) return;
    clearTimeout(copied.get(button));
    // Keep the width, or the buttons beside it jump.
    button.style.minWidth=button.offsetWidth+"px";
    button.textContent="Copied ✓";
    copied.set(button,setTimeout(()=>{button.textContent=label; button.style.minWidth="";},2000));
  }
  $("#copy").onclick=()=>copy(match.joinUrl,$("#copy"),"Copy invite link");
  $("#watch").onclick=()=>copy(match.watchUrl,$("#watch"),"Copy spectate link");
  const timer=setInterval(()=>{ if (!host.hidden && !win.document.hidden) void refresh(); },12000);
  win.addEventListener("pagehide",sync.flush,{signal});
  const params=new URLSearchParams(win.location.hash.slice(1));
  const roomId=params.get("watch")||params.get("fps");
  if (roomId && autoJoin) void enter("servers/join",{roomId,invitation:true},!!params.get("watch"));
  void refresh();
  if (!hidden) animation=requestAnimationFrame(poll);
  return {sync,showMatch,refresh,
    quick:options=>enter("quickplay",{...options,pings}),
    access:async roomId=>(await request("access",{roomId})).access,
    join:(roomId,watch)=>enter("servers/join",{roomId,invitation:true},watch),
    rotated:(map,mode)=>showMatch({...match,map,mode}),
    invite:inviteChat,
    call:()=>handoffFpsCall(win,{roomCode:match.roomId,mapId:match.map,mode:match.mode},match.voiceMode==="all"?VOICE.ALL:VOICE.TEAM),
    watch:()=>copy(match.watchUrl),
    tell:say,
    hide,show(rules,mode,privateMatch=false,map){
      if (!busy) notice.textContent="";
      if (rules) {
        chosen={rules,mode,map};
        $("#mode").value=mode??"";
        $("#mode").onchange();
        if (rules.squadSize) $("#squad").value=rules.squadSize;
        $("#rules").innerHTML=rulesForm(rules,99,mode);
        for (const field of form.querySelectorAll("[data-rule]")) {
          const value=rules[field.dataset.rule];
          if (value!==undefined) field.value=String(value);
        }
      } else {
        // Opened by a link: at least the bots are as the player likes them.
        for (const field of form.querySelectorAll('[data-rule="difficulty"],[data-rule="botCount"]')) field.value=String(settings()[field.dataset.rule]??field.value);
        chosen={...chosen,rules:readRules(form)};
      }
      describe();
      globalThis.cancelAnimationFrame?.(animation); pad.reset(); animation=requestAnimationFrame(poll);
      host.hidden=false; $("#back").focus({preventScroll:true}); void refresh();
      if (privateMatch) openSetup(true);
    },
    destroy(){globalThis.cancelAnimationFrame?.(animation); abort.abort(); clearInterval(timer); for (const id of copied.values()) clearTimeout(id); host.remove(); return sync.destroy();}};
}
