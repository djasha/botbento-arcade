import { handoffFpsCall, VOICE } from "./comms.js";
import { readRules, rulesForm, ruleTags } from "./rules.js";
import { defaultVisibility } from "./privacy.js";
import { createAccount } from "../../account.js";
import { fpsMatchCard, inviteFpsChat } from "../../invite.js";
import { createFpsProfileClient } from "./net.js";
import { mergeProfile } from "../../../worker/fps-profile.js";
import { testsiteCollision, extraMaps } from "./maps/extra-maps.js";

const maps={testsite:"Test Site",depot:"Bento Depot",skydeck:"Skydeck",spiredistrict:"Spire District"};
const modes={tdm:"Team Deathmatch",ffa:"Free for All",hardpoint:"Hardpoint",domination:"Domination",br:"Battle Royale"};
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
        const key=b.name || JSON.stringify(b);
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

const options=items=>Object.entries(items).map(([id,name])=>`<option value="${id}">${name}</option>`).join("");
const template=`
<style>
:host{display:block;position:absolute;inset:0;overflow:auto;z-index:30;background:radial-gradient(ellipse at 85% 0,#1a3946,#09131e 65%);color:#edf6fa;font:500 15px/1.45 system-ui;color-scheme:dark}
[hidden],:host([hidden]){display:none!important}
*{box-sizing:border-box}main{max-width:940px;margin:auto;padding:clamp(16px,5vw,62px) 18px}
header,nav,footer,.row,.bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
header,.row,.bar{justify-content:space-between}h1,h2,p{margin:0}h1{font-size:clamp(30px,6vw,60px);letter-spacing:-.05em;line-height:1.1}
small,output{color:#a8c2cf}small{display:block}strong,a{color:#6ff1ca}strong{letter-spacing:.14em;font-size:12px}
button,input,select{min-height:42px;border:1px solid #486472;border-radius:7px;background:#132635;padding:9px 14px;color:inherit;font:inherit;max-width:100%}
button,select{cursor:pointer}button{font-weight:700}button:hover,select:hover{border-color:#6ff1ca}
:focus-visible{outline:3px solid #ffcc62}button:disabled{opacity:.5;cursor:default}
.primary{background:#6ff1ca;color:#072123;border:0;padding-inline:26px}.primary:hover{background:#9effdf}
nav{margin:28px 0 36px}nav select{flex:1}#account{text-align:right}
.row{border-top:1px solid #2d4353;padding:14px 0}.row b{display:block;overflow-wrap:anywhere}
.row>div:first-child{flex:1;min-width:160px}.row output{min-width:64px}#list{margin:12px 0 24px}
dialog{background:#0d1c2a;color:inherit;border:1px solid #486472;border-radius:16px;padding:22px;width:min(570px,96vw)}
dialog::backdrop{background:#030910bc}form{display:grid;gap:16px}label{display:grid;gap:4px;min-width:0}input{min-width:0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
fieldset{border:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:0;margin:0;min-width:0}
fieldset label{cursor:pointer;text-align:center;background:#132635;border-radius:6px;padding:7px;font-size:13px}
fieldset label:has(:checked){outline:2px solid #6ff1ca}fieldset input{position:absolute;opacity:0}fieldset label:focus-within{outline:3px solid #ffcc62}
canvas{width:100%;display:block}label.check{display:flex;align-items:center}input[type=checkbox]{width:20px}
footer{border-top:1px solid #2d4353;padding:16px 0}#notice,.warning{color:#ffcc62}
@media(max-width:560px){#account{text-align:left}nav>*{flex:1 0 42%!important}button,select,input{font-size:14px;padding:8px}.row{gap:7px}.row>div:first-child{flex-basis:100%}.grid{grid-template-columns:1fr}}
</style>
<main>
<header><div><button id="back">‹ Back</button> <strong>BLOCK ZERO / ONLINE</strong><h1>Multiplayer</h1></div>
<div id="account"><b></b> <a target="_top">Sign in with BotBento</a><small></small></div></header>
<nav><select id="map" aria-label="Map"><option value="">All maps</option>${options(maps)}</select>
<select id="mode" aria-label="Mode"><option value="">All modes</option>${options(modes)}</select>
<button id="quick" class="primary">Quick Play →</button><button id="create">Create server</button></nav>
<div class="bar"><h2>Public servers</h2><button id="refresh">Refresh</button></div>
<div id="list">Finding servers…</div>
<footer hidden><b></b><button id="chat">Invite in BotBento Chat</button><button id="copy">Copy invite link</button><button id="watch">Copy spectate link</button></footer>
<p id="notice" role="status"></p>
</main>
<dialog id="setup"><form>
<div class="bar"><h2>Create server</h2><button type="button" aria-label="Cancel">×</button></div>
<fieldset><legend>Map</legend>${Object.entries(maps).map(([id,name])=>`<label><input type="radio" name="map" value="${id}"><canvas width="280" height="160"></canvas>${name}</label>`).join("")}</fieldset>
<div class="grid"><label>Mode<select name="mode">${options(modes)}</select></label>
<label>Player cap<input name="maxPlayers" type="number" required min="2" max="24" value="12"></label>
<label>Visibility<select name="visibility"><option value="private">Private</option><option value="open">Unlisted · link only</option><option value="public">Public</option></select></label>
<label>Voice<select name="voiceMode"><option value="team">Team</option><option value="all">Open</option><option value="off">Off</option></select></label></div>
<div class="grid">${rulesForm({},99)}</div>
<label>Passcode (optional)<input type="password" name="passcode" autocomplete="new-password" maxlength="64"></label>
<p class="warning" role="alert"></p><button class="primary">Create &amp; join</button>
</form></dialog>
<dialog id="locked"><form><div class="bar"><h2>Private match</h2><button type="button" aria-label="Cancel">×</button></div>
<label>Passcode<input name="passcode" type="password" maxlength="64" required></label>
<p class="warning" role="alert"></p><button class="primary">Join</button></form></dialog>`;

export function createFpsLobby({root,account,url=location.origin,onJoin,onProfile,initial,localProfile,onSync=noop,onBack=noop,autoJoin=true,hidden=false,
  fetchImpl=globalThis.fetch,win=window,storage}={}) {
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
  let rooms=[], busy=false, refreshing=false, match;
  const pings={};
  const sync=createLobbySync({account,url,initial,localProfile,onProfile,storage,fetchImpl,onSync(state,user) {
    onSync(state,user);
    $("#account b").textContent=user?.displayName??"Guest";
    $("#account a").href=account.signInHref();
    $("#account a").hidden=!!user;
    $("#account small").textContent=(user?"BotBento":"Device")+" · "+state;
  }});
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
      if ((map && room.map!==map) || (mode && room.mode!==mode)) continue;
      const row=document.createElement("div");
      row.className="row";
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
    busy=true; notice.textContent="Connecting…";
    const dialog=ui.querySelector("dialog[open]");
    if (dialog) dialog.querySelector(".warning").textContent="";
    try {
      const result=await request(path,body);
      if (signal.aborted) return;
      dialog?.close();
      fields.passcode.value=unlock.elements.passcode.value="";
      showMatch(result);
      notice.textContent="";
      if(invite) void inviteChat();
      const profile=sync.profile;
      await onJoin({url,room:result.roomId,map:result.map,mode:result.mode,hash:"",spectate,
        presenceRoom:result,maxPlayers:result.maxPlayers,rules:result.rules,ticket:result.ticket,voiceMode:result.voiceMode,playerName:playerName(account.current()?.displayName||profile.displayName)},profile);
    } catch (e) {
      if (signal.aborted) return;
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
        locked.showModal();
        notice.textContent="";
      } else (dialog?.open?dialog.querySelector(".warning"):notice).textContent=e.message;
    } finally { busy=false; }
  }
  function modeChanged() {
    const br=fields.mode.value==="br";
    fields.maxPlayers.min=br?50:2;
    fields.maxPlayers.max=br?100:24;
    fields.maxPlayers.value=Math.max(br?50:12,Number(readRules(form).botCount)+1||0);
    fields.voiceMode.value=br || fields.mode.value==="ffa"?"all":"team";
  }
  fields.mode.onchange=modeChanged;
  fields.visibility.onchange=()=>{
    fields.passcode.disabled=fields.visibility.value!=="private";
    if (fields.passcode.disabled) fields.passcode.value="";
  };
  for (const canvas of ui.querySelectorAll("canvas")) drawMap(canvas,canvas.previousElementSibling.value);
  for (const dialog of [setup,locked]) {
    dialog.querySelector("button").onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.querySelector("input[type=password]").value="";};
  }
  $("#create").onclick=()=>{
    fields.map.value=filters().map??"testsite";
    fields.mode.value=filters().mode??"tdm";
    fields.visibility.value=defaultVisibility(sync.profile.settings.defaultRoomJoin);
    fields.visibility.onchange();
    modeChanged(); setup.showModal();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    enter("servers",{...Object.fromEntries(new FormData(form)),maxPlayers:Number(fields.maxPlayers.value),rules:readRules(form),botFill:readRules(form).difficulty!=="off"});
  };
  $("#back").onclick=()=>{host.hidden=true; onBack();};
  $("#quick").onclick=()=>enter("quickplay",{...filters(),pings,rules:readRules(form)});
  $("#refresh").onclick=refresh;
  $("#map").onchange=$("#mode").onchange=render;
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
  return {sync,showMatch,refresh,
    quick:options=>enter("quickplay",{...options,pings}),
    access:async roomId=>(await request("access",{roomId})).access,
    join:(roomId,watch)=>enter("servers/join",{roomId,invitation:true},watch),
    rotated:(map,mode)=>showMatch({...match,map,mode}),
    invite:inviteChat,
    call:()=>handoffFpsCall(win,{roomCode:match.roomId,mapId:match.map,mode:match.mode},match.voiceMode==="all"?VOICE.ALL:VOICE.TEAM),
    watch:()=>copy(match.watchUrl),
    hide(){host.hidden=true;},show(rules){
      if (rules) {
        for (const field of form.querySelectorAll("[data-rule]")) field.value=String(rules[field.dataset.rule]);
      }
      host.hidden=false; void refresh();
    },
    destroy(){abort.abort(); clearInterval(timer); host.remove(); return sync.destroy();}};
}
