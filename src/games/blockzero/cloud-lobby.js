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
import { testsiteCollision, extraMaps } from "./maps/extra-maps.js";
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

// Collision data keeps the previews accurate even in offline builds without art.
function drawMap(canvas,id) {
  const {colliders,size:[w,h],hardpoints}=id==="testsite"?testsiteCollision:extraMaps[id];
  const ctx=canvas.getContext("2d");
  const scale=Math.min(264/w,146/h);
  ctx.translate(140,80); ctx.scale(scale,scale);
  ctx.fillStyle="#163640"; ctx.fillRect(-w/2,-h/2,w,h);
  for (const [x,y,z,a,b,c,angle] of colliders) {
    if (y+b<=0) continue;
    ctx.save(); ctx.translate(x,z); ctx.rotate(-angle);
    ctx.fillStyle=y>2?"#80acb9":"#487480"; ctx.fillRect(-a,-c,2*a,2*c); ctx.restore();
  }
  for (const {p:[x,,z]} of hardpoints) {
    ctx.fillStyle="#ffcc62"; ctx.beginPath(); ctx.arc(x,z,1,0,Math.PI*2); ctx.fill();
  }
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
.row{border-top:1px solid var(--line);padding:14px 0}.row b{display:block;overflow-wrap:anywhere}
.row>div:first-child{flex:1;min-width:160px}.row output{min-width:64px}#list{margin-top:12px}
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
  .row{gap:7px}.row>div:first-child{flex-basis:100%}.grid{grid-template-columns:1fr}
}
</style>
<main>
<header><button id="back">‹ Back to lobby</button><h1><span>Block Zero</span> · Server Browser</h1>
<div id="account"><b></b><a target="_top">+ Guest · Connect BotBento</a><small></small></div></header>
<p id="notice" role="status"></p><section>
<nav><select id="map" aria-label="Map"><option value="">All maps</option>${options(maps)}</select>
<select id="mode" aria-label="Mode"><option value="">All modes</option>${options(modes)}</select>
<select id="squad" aria-label="Squad Size" hidden>${squadOptions}</select>
<button id="quick" class="primary">Quick Play →</button><button id="create">Create server</button></nav>
<small id="terms"></small>
<div class="bar"><h2>Public servers</h2><button id="refresh">Refresh</button></div>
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
<p class="warning" role="alert"></p><button class="primary">Create &amp; join</button>
</form></dialog>
<dialog id="locked"><form><div class="bar"><h2>Private match</h2><button type="button" aria-label="Cancel">×</button></div>
<label>Passcode<input name="passcode" type="password" maxlength="64" required></label>
<p class="warning" role="alert"></p><button class="primary">Join</button></form></dialog>`;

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
  const pings={};
  const signIn=$("#account a");
  if (!account.embedded) signIn.href=account.signInHref();
  connectLink(signIn,account,text=>{notice.textContent=text;});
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
  function cancel() { attempt++; busy=false; notice.textContent=""; }
  function dismiss(dialog) { if (busy) cancel(); dialog.close(); }
  const endpoint=path=>new URL("/v1/fps/"+path,url);
  async function request(path,body) {
    const auth=body && path!=="quickplay"?await sync.authorize():{};
    const response=await fetchImpl(endpoint(path),{method:body?"POST":"GET",signal,cache:"no-store",redirect:"error",
      headers:body?{"Content-Type":"application/json",...auth}:{},body:body?JSON.stringify(body):undefined});
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw Object.assign(new Error(data.error||"Multiplayer unavailable ("+response.status+")"),{status:response.status});
    return data;
  }
  function filters() {
    return {map:$("#map").value||undefined,mode:$("#mode").value||undefined};
  }
  function render() {
    const {map,mode}=filters();
    list.replaceChildren();
    for (const room of rooms) {
      if ((map && room.map!==map) || (mode && room.mode!==mode) ||
          (isBattle(mode) && room.squadSize!==Number($("#squad").value))) continue;
      const row=document.createElement("div");
      row.className="row";
      row.dataset.room=room.roomId;
      row.innerHTML="<div><b></b><small></small></div><span></span><output></output><button>Join</button>";
      row.querySelector("b").textContent=maps[room.map];
      row.querySelector("small").textContent=[modes[room.mode],room.region.toUpperCase(),room.voiceMode+" voice",ruleTags(room.rules)].join(" · ");
      row.querySelector("span").textContent=room.humanCount+" humans + "+room.botCount+" bots / "+room.maxPlayers;
      const ping=row.querySelector("output");
      ping.dataset.region=room.region;
      ping.textContent=pings[room.region]==null?"— ms":"~"+pings[room.region]+" ms";
      const join=row.querySelector("button");
      join.disabled=!room.open;
      if (!room.open) join.textContent=room.closed?"Closed":"Full";
      join.onclick=()=>enter("servers/join",{roomId:room.roomId});
      list.append(row);
    }
    if (!list.childElementCount) list.textContent="No matching rooms. Quick Play will open one for you.";
  }
  async function refresh() {
    if (refreshing || host.hidden || signal.aborted) return;
    refreshing=true;
    try {
      rooms=(await request("servers")).servers;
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
        for (const output of list.querySelectorAll("output")) if (output.dataset.region===region)
          output.textContent=pings[region]==null?"— ms":"~"+pings[region]+" ms";
      }));
    } catch { list.textContent="Server list unavailable. Try refreshing."; }
    finally { refreshing=false; }
  }
  function showMatch(room) {
    match=room?fpsMatchCard(room):null;
    $("footer").hidden=!match;
    if (match) $("footer b").textContent=maps[match.map]+" · "+modes[match.mode];
  }
  const inviteChat=(notify=text=>{notice.textContent=text;})=>inviteFpsChat(win,match,notify);
  async function enter(path,body,spectate=false,invite=false) {
    if (busy || signal.aborted) return;
    const mine=++attempt;
    busy=true; notice.textContent="Connecting…";
    const dialog=ui.querySelector("dialog[open]");
    if (dialog) dialog.querySelector(".warning").textContent="";
    try {
      const result=await request(path,body);
      if (signal.aborted || mine!==attempt) return;
      dialog?.close();
      fields.passcode.value=unlock.elements.passcode.value="";
      showMatch(result);
      notice.textContent="";
      if(invite) void inviteChat();
      const profile=sync.profile;
      await onJoin({url,room:result.roomId,map:result.map,mode:result.mode,hash:"",spectate,
        presenceRoom:result,maxPlayers:result.maxPlayers,rules:result.rules,ticket:result.ticket,voiceMode:result.voiceMode,playerName:playerName(account.current()?.displayName||profile.displayName)},profile);
    } catch (e) {
      if (signal.aborted || mine!==attempt) return;
      if (e.status===409 && body.invitation) {
        notice.textContent="Automatic invitations are restricted. ";
        const accept=document.createElement("button");
        accept.textContent="Use this link";
        accept.onclick=()=>enter(path,{roomId:body.roomId},spectate);
        notice.append(accept);
      } else if (e.status===403 && path==="servers/join" && !locked.open) {
        unlock.onsubmit=event=>{
          event.preventDefault();
          enter(path,{roomId:body.roomId,passcode:unlock.elements.passcode.value},spectate);
        };
        locked.querySelector(".warning").textContent="";
        locked.showModal();
        notice.textContent="";
      } else {
        notice.textContent="";
        (dialog?.open?dialog.querySelector(".warning"):notice).textContent=e.message;
      }
    } finally { if (mine===attempt) busy=false; }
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
    canvas.width=280;
    drawMap(canvas,selected);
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
  for (const canvas of ui.querySelectorAll("fieldset canvas")) drawMap(canvas,canvas.previousElementSibling.value);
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
  form.onsubmit=e=>{
    e.preventDefault();
    enter("servers",{...Object.fromEntries(new FormData(form)),maxPlayers:Number(fields.maxPlayers.value),rules:formRules(fields.mode.value),botFill:readRules(form).difficulty!=="off"});
  };
  // Bot settings are one preference, wherever they are changed. The lobby hears of it through the profile.
  form.onchange=e=>{
    const key=e.target.dataset?.rule;
    if (key==="difficulty" || key==="botCount" && !isBattle(fields.mode.value)) sync.save({settings:{[key]:readRules(form)[key]}});
    describe();
  };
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
  $("#map").onchange=$("#squad").onchange=changed;
  $("#mode").onchange=()=>{
    const mode=filters().mode;
    $("#squad").hidden=!isBattle(mode);
    $("#squad").value=defaultSquad(mode);
    changed();
  };
  $("#chat").onclick=()=>inviteChat();
  async function copy(link) {
    try { await win.navigator.clipboard.writeText(link); notice.textContent="Link copied."; }
    catch { notice.textContent=link; }
  }
  $("#copy").onclick=()=>copy(match.joinUrl);
  $("#watch").onclick=()=>copy(match.watchUrl);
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
    tell(text){notice.textContent=text;},
    hide,show(rules,mode,privateMatch=false,map){
      notice.textContent="";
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
    destroy(){globalThis.cancelAnimationFrame?.(animation); abort.abort(); clearInterval(timer); host.remove(); return sync.destroy();}};
}
