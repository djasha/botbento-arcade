import { badge, menuPad, navigate, readPad } from "./input.js";
import { byClass, WEAPONS } from "./weapons.js";
import { slotAction, slotBar, slotStatus } from "./loadouts.js";
import { inSpawn } from "./rules.js";
import { spectator,targets } from "./spectator.js";
import { gunIcon } from "./icons.js";

const calls=["Enemy Spotted","Need Backup","Push","Fall Back","Hold","Roger"];
const classes=["ar","smg","sg","mk","hvy","side"], SIDE=5, UTILITY=6, OPERATOR=7;
const groups=["Assault rifles","SMGs","Shotguns","Marksman","Heavy","Sidearms","Utility","Operator"];
const utility=["Fragmentation","Flashbang","Smoke"];
// In the order of the calls: the colour says what kind of call it is, the drawing says which.
const radioLooks=[
  ["threat",'<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'],
  ["threat",'<path d="M12 3 2 21h20Z"/><path d="M12 10v4M12 17v1"/>'],
  ["advance",'<path d="m5 12 7-7 7 7M5 19l7-7 7 7"/>'],
  ["tactical",'<path d="M9 5 4 10l5 5"/><path d="M4 10h10q6 0 6 6v4"/>'],
  ["tactical",'<path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z"/><path d="M8 12h8"/>'],
  ["ack",'<path d="m4 13 5 5L20 6"/>'],
];
const shortcuts=[
  ["Combat",[["fire","Fire"],["ads","Aim Down Sights"],["reload","Reload"],["sprint","Sprint"],["jump","Jump"],["crouch","Crouch / Slide"],
    ["primary","Primary Weapon"],["secondary","Secondary Weapon"],["knife","Thermal Katana"],["frag","Grenade / Utility"],["swap","Switch Weapon"]]],
  ["Tactical & Loadout",[["ability","Operator Ability"],["utility","Cycle Utility"],["ping","Tactical Ping"],["inspect","Inspect Weapon"],
    ["radio","Tactical Radio"],["quick","Quick Loadout"]]],
  ["Squad & Comms",[["chat","All Chat"],["teamChat","Team Chat"],["talk","Push to Talk"],["mute","Mute Mic"],["deafen","Deafen Audio"],
    ["scoreboard","Scoreboard / Voice"]]],
];
const wave='<span class="bz-wave" aria-hidden="true"><span></span><span></span><span></span></span>';
// Added to the shared sheet's look once per page. The class chains out-rank its rules.
const styles=`
.bz .match-tools .bz-comms{position:absolute;left:var(--edge);top:34%;display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:5px;max-width:min(42%,230px)}
.bz .match-tools .bz-speakers{display:grid;grid-template-columns:minmax(0,1fr);justify-items:start;gap:3px;max-width:100%}
.bz .match-tools .bz-talker{display:flex;align-items:center;gap:7px;max-width:100%;padding:4px 9px;font-size:.82em;color:var(--team);
  background:#07131de8;border:1px solid var(--team);border-left-width:3px;border-radius:2px}
.bz .match-tools .bz-talker b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz .match-tools .bz-wave{display:flex;flex:none;align-items:flex-end;gap:2px;height:11px}
.bz .match-tools .bz-wave span{width:3px;height:100%;background:currentColor;transform-origin:bottom;animation:bz-wave .9s ease-in-out infinite}
.bz .match-tools .bz-wave span:nth-child(2){animation-delay:-.6s}
.bz .match-tools .bz-wave span:nth-child(3){animation-delay:-.3s}
@keyframes bz-wave{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
.bz .match-tools .bz-mic-row{display:grid;gap:4px;justify-items:stretch;max-width:100%}
.bz .match-tools .bz-mic-state{display:flex;align-items:center;gap:6px;padding:5px 10px;font:700 11px/1.2 Arial,sans-serif;letter-spacing:.08em;
  color:#dbe8ee;background:#07131deb;border:1px solid #ffffff55;border-radius:99px;white-space:nowrap}
.bz .match-tools .bz-mic-state::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.bz .match-tools [data-mic=live]{color:#05201d;background:var(--mint);border-color:var(--mint);text-shadow:none}
.bz .match-tools [data-mic=live]::before{animation:bz-hot 1s ease-in-out infinite}
.bz .match-tools [data-mic=muted]{color:var(--gold);border-color:var(--gold)}
.bz .match-tools [data-mic=deafened]{color:var(--red);border-color:var(--red)}
@keyframes bz-hot{50%{opacity:.3}}
.bz .match-tools meter.bz-mic{position:static;display:block;width:100%;height:6px;border:0;border-radius:3px;background:#07131deb;
  -webkit-appearance:none;appearance:none;overflow:hidden}
.bz .match-tools meter.bz-mic::-webkit-meter-bar{background:#07131deb;border:0;border-radius:3px;height:6px}
.bz .match-tools meter.bz-mic::-webkit-meter-optimum-value{background:var(--mint)}
.bz .match-tools meter.bz-mic::-moz-meter-bar{background:var(--mint)}

.bz .bz-strip{background:linear-gradient(155deg,#0e151be0,#070b0fe8);border:1px solid var(--line);box-shadow:0 6px 22px #0004}
.bz .bz-strip span{display:flex;align-items:center;gap:.5em}
.bz .bz-strip span+span{border-left:1px solid var(--line)}
.bz .bz-strip b{display:inline-grid;place-items:center;min-width:1.5em;height:1.5em;border:1px solid #ffffff4a;border-radius:2px;font-size:.9em}
.bz .bz-strip .current b{border-color:var(--mint)}

.bz .match-tools .bz-radio .bz-grid button{position:relative;justify-content:flex-start;gap:.65em;text-align:left;line-height:1.15;
  border-color:#ffffff24;border-left:3px solid var(--role);border-radius:2px}
.bz .match-tools .bz-radio .bz-grid button:is(:hover,:focus-visible){color:white;border-color:var(--role);
  background:linear-gradient(100deg,color-mix(in srgb,var(--role) 34%,#0b151b),#0b151bd9)}
.bz .match-tools [data-role=threat]{--role:#ff6f5c}.bz .match-tools [data-role=advance]{--role:#4fe9da}
.bz .match-tools [data-role=tactical]{--role:#ffb84a}.bz .match-tools [data-role=ack]{--role:#c3d2dc}
.bz .match-tools .bz-radio .bz-grid button svg{flex:none;width:1.5em;height:1.5em;color:var(--role)}
.bz .match-tools .bz-radio .bz-grid button span{flex:1;min-width:0}
/* The page around the game styles every kbd, so the badge states all of its own box. */
.bz .match-tools .bz-radio .bz-grid kbd{flex:none;order:1;width:1.7em;height:1.7em;padding:0;font:700 12px/1 Arial,sans-serif;
  color:var(--role);background:#07131d;border:1px solid var(--role);border-radius:3px}
@media (min-width:560px) and (min-height:520px){
  .bz .match-tools .bz-radio .bz-grid button{flex-direction:column;justify-content:center;gap:4px;padding:6px;text-align:center;
    border-left-width:1px;border-top:3px solid var(--role)}
  .bz .match-tools .bz-radio .bz-grid button span{flex:none}
  .bz .match-tools .bz-radio .bz-grid kbd{position:absolute;top:4px;left:4px;font-size:10px}
  /* The title sits in the middle of the ring: two whole words, never broken letters. */
  .bz .match-tools .bz-radio h2{width:140px;font-size:1.7em;line-height:1.05;text-align:center;overflow-wrap:normal}
}

.bz .match-tools .bz-voice-status{display:flex;align-items:center;gap:7px;width:max-content;max-width:100%;margin:.8em 0 0;padding:6px 12px;
  font:700 11px/1.25 Arial,sans-serif;letter-spacing:.09em;color:var(--mint);background:#4fe9da17;border:1px solid #4fe9da70;border-radius:99px}
.bz .match-tools .bz-voice-status::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.bz .match-tools [data-voice=muted]{color:var(--gold);background:#ffb84a17;border-color:#ffb84a80}
.bz .match-tools [data-voice=deafened]{color:var(--red);background:#ff6f5c17;border-color:#ff6f5c80}
.bz .match-tools :is([data-voice=off],[data-voice=listen]){color:var(--pale);background:#ffffff0d;border-color:#ffffff38}
.bz .match-tools .bz-voice .bz-grid{margin-block:.9em}
.bz .match-tools .bz-peer{align-items:center;border-top:1px solid var(--line)}
.bz .match-tools .bz-peer button{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;text-align:left}
.bz .match-tools .bz-peer .bz-wave{visibility:hidden;color:var(--mint)}
.bz .match-tools .bz-peer button:is(:hover,:focus-visible) .bz-wave{color:inherit}
.bz .match-tools .bz-peer.speaking button{border-color:var(--mint);box-shadow:inset 3px 0 var(--mint)}
.bz .match-tools .bz-peer.speaking .bz-wave{visibility:visible}
.bz .match-tools .bz-empty{margin:0;padding:.9em;text-align:center;color:var(--pale);border:1px dashed #ffffff38;border-radius:2px}

.bz .match-tools .bz-help{width:min(94%,920px)}
.bz .match-tools .bz-help .bz-grid{grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;gap:10px;margin-bottom:0}
.bz .match-tools .bz-group{min-width:0;padding:.3em .8em .5em;background:#ffffff08;border:1px solid var(--line);border-radius:2px}
.bz .match-tools .bz-group h3{margin:.5em 0;color:var(--mint);font:1.15em/1.2 var(--num);letter-spacing:.09em}
.bz .match-tools .bz-group:nth-child(2) h3{color:var(--gold)}
.bz .match-tools .bz-key-row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:2.35em;border-top:1px solid var(--line);font-size:.9em}
.bz .match-tools .bz-key-row span{min-width:0}
.bz .match-tools .bz-key-row kbd{flex:none;width:auto;min-width:2.3em;padding:0 .45em}
.bz .match-tools .bz-help small{margin-top:.7em}

/* Sideways phones have the chat climbing the left edge, so the dock moves up beside the sweep. */
@container (orientation:landscape) and (height<520px){
  .bz.coarse .match-tools .bz-comms{top:var(--edge);left:calc(var(--edge) + min(19cqw,92px) + 14px);max-width:min(22%,180px)}
}
/* The score table takes the whole middle. The squad audio header still shows the microphone. */
.bz.hud:has(.results:not([hidden])) .bz-comms{display:none}
@container (width<760px){
  .bz .match-tools .bz-help .bz-grid{grid-template-columns:minmax(0,1fr)}
}
@container (width<960px){
  .bz .match-tools .bz-comms{max-width:min(46%,200px)}
  .bz .match-tools .bz-mic-state{font-size:10px;padding:4px 8px;letter-spacing:.05em}
}
/* A short upright phone keeps its status row under the sweep, where this dock would land. */
@container (orientation:portrait) and (height<744px){
  .bz.coarse .match-tools .bz-comms{top:42%}
}
@media (prefers-reduced-motion:reduce){
  .bz .match-tools .bz-wave span,.bz .match-tools [data-mic=live]::before{animation:none}
  .bz .match-tools .bz-wave span:nth-child(1){transform:scaleY(.55)}
  .bz .match-tools .bz-wave span:nth-child(3){transform:scaleY(.75)}
}
`;
// Reuse the camera's exact cycle order for the counter. Only rebuild the filtered
// list on a spawn, death, departure, team change or switch to observer.
export function watchRoster(match) {
  const living=[], sides=[];
  let lastViewer, lastTeam, list=[];
  return viewer=>{
    let i=0, changed=viewer!==lastViewer || viewer?.team!==lastTeam;
    for (const p of match.list) if (p.alive) {
      if (living[i]!==p || sides[i]!==p.team) {
        living[i]=p; sides[i]=p.team; changed=true;
      }
      i++;
    }
    if (changed || living.length!==i) {
      living.length=sides.length=i; lastViewer=viewer; lastTeam=viewer?.team;
      list=targets(living,viewer,match.rules.teams);
    }
    return list;
  };
}

export function matchTools({hud,match,input,me,net,data,account=()=>({}),looks,active,save,apply,gear,send,call,reset}) {
  const root=document.createElement("div"), watch=spectator(match.world.collision);
  root.className="match-tools";
  const doc=hud.el.ownerDocument??document;
  if (!doc.querySelector("style[data-bz-tools]")) {
    const sheet=doc.createElement("style"); sheet.dataset.bzTools=""; sheet.textContent=styles; doc.head.append(sheet);
  }
  root.innerHTML='<div class="bz-strip"></div><button class="bz-buy"></button><div class="bz-comms" hidden><div class="bz-speakers"></div><div class="bz-mic-row"><span class="bz-mic-state"></span><meter class="bz-mic" min="0" max="1" hidden></meter></div></div><section hidden></section>';
  hud.el.append(root);
  const [strip,buy,dock,panel]=root.children;
  const [talkers,micRow]=dock.children, [micState,mic]=micRow.children;
  const stop=new AbortController(), listen=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal:stop.signal});
  let naming=false,asking=0;
  let menu="",group=-1,previous="",target=null,select,radio,age=0;
  let voiceStatus,peers=[];
  const chips=new Map();
  const voice=net?.voice;
  const say=text=>hud.said({name:"Squad",text});
  const watching=()=>net?.spectate || !me()?.alive;
  const roster=watchRoster(match);
  const candidates=()=>roster(net?.spectate && (!match.br || net.observer)?null:me());
  const cycle=(step,index)=>{target=watch.pick(candidates(),step,index);};
  // The feed already sends the HUD the watched operator's telemetry. Keep one
  // card and give it the information that only the camera and its roster know.
  const director={target:null,index:0,count:0,teams:match.rules.teams,remoteAmmo:!!match.directoryMode,
    select(step) {
      if (!active() || menu || !watching()) return;
      if (step) cycle(step); else watch.toggle();
    }};
  hud.setDirector(director);
  function dismiss(lock=true) {
    if (menu==="voice") hud.event({type:"scoreboard",down:false});
    menu=""; naming=false; asking=0; panel.hidden=true; panel.replaceChildren(); input.suppressHeld(); reset();
    if (lock && !cursor && active() && input.device==="kbm") input.lock();
  }
  function open(kind) {
    pad.reset(); menu=kind; group=-1; panel.hidden=false;
    input.clear(); reset(); input.unlock(); render();
  }
  function button(text,fn,parent=panel) {
    const b=document.createElement("button"); b.textContent=text; b.onclick=fn; parent.append(b); return b;
  }
  /** Runs a button of the loadout bar. Switching puts the guns in hand; the rest keeps the menu open. */
  function slotDo(op,value) {
    const field=panel.querySelector("[data-slot-name]");
    if (field && op!=="slotCancel") {slotAction(data,"slotName",field.value);keep();}
    const was=naming; naming=false;
    if (op==="slotRename") naming=!was;
    else if (op==="slotReset" && Date.now()>asking) {asking=Date.now()+4000;return render();}
    else if (slotAction(data,op,value)==="wear") {
      asking=0; apply(data.loadout);
      if (op==="wear") return dismiss();
    } else if (op==="slotSave") keep();
    asking=0;
    if (menu==="quick") {render(); panel.querySelector("[data-slot-name]")?.select();}
  }
  const keep=()=>save({presets:data.presets,slot:data.slot});
  function render() {
    panel.replaceChildren(); panel.className="bz-"+menu;
    voiceStatus=null; peers=[];
    const h=document.createElement("h2");
    h.textContent=menu==="quick"?groups[group]??"Quick loadout":menu==="radio"?"Tactical radio":menu==="voice"?"Squad audio":"Shortcuts";
    panel.append(h); button("×",()=>dismiss()).className="bz-close";
    if (menu==="quick") {
      panel.insertAdjacentHTML("beforeend",slotBar(data,{account:account(),naming,asking:asking>Date.now()}));
      const bar=panel.lastElementChild;
      bar.onclick=e=>{const b=e.target.closest("button");if(b) slotDo(...b.dataset.do.split(":"));};
      bar.onkeydown=e=>{
        if (e.target.dataset.slotName===undefined) return;
        e.stopPropagation(); if(e.isComposing) return;
        if (e.key==="Enter") {e.preventDefault();slotDo("slotName",e.target.value);}
        else if (e.key==="Escape") {e.preventDefault();slotDo("slotCancel");}
      };
    }
    if (menu==="voice" && voice) {
      voiceStatus=document.createElement("p"); voiceStatus.className="bz-voice-status"; voiceStatus.setAttribute("role","status");
      panel.append(voiceStatus);
    }
    const grid=document.createElement("div"); grid.className="bz-grid"; panel.append(grid);
    let items=[];
    if (menu==="quick") {
      const guns=group>=0 && group<=SIDE?byClass(classes[group]):[];
      items=group<0?groups:group===UTILITY?utility:group===OPERATOR?looks.map(l=>l.name):guns.map(id=>WEAPONS[id].name);
      select=i=>{
        if (!items[i]) return;
        if (group===-1) {group=i;render();return;}
        if (group===UTILITY) gear(i);
        else if (group===OPERATOR) apply(data.loadout,i);
        else apply({...data.loadout,[group===SIDE?"secondary":"primary"]:guns[i]});
        dismiss();
      };
      items.forEach((item,i)=>{
        const b=button((i+1)+"  "+item,()=>select(i),grid);
        if (guns[i]) b.insertAdjacentHTML("beforeend",gunIcon(guns[i]));
      });
      if (group>=0) button("‹ Categories",()=>{group=-1;render();});
    } else if (menu==="radio") {
      select=i=>{if (!calls[i]) return; send(calls[i]); ping(me()); dismiss();};
      calls.forEach((text,i)=>{
        const b=button("",()=>select(i),grid), [role,drawing]=radioLooks[i];
        b.dataset.role=role;
        b.innerHTML='<kbd>'+(i+1)+'</kbd><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+drawing+'</svg><span>'+text+'</span>';
      });
    } else if (menu==="voice" && voice) {
      const update=fn=>()=>{fn(); render();}, v=voice.state;
      button(v.enabled?"Disconnect mic":"Enable voice",()=>voice.enableVoice(!v.enabled).then(()=>{if(menu==="voice")render();}),grid);
      button(voice.selfMuted?"Unmute · M":"Mute · M",update(()=>voice.setSelfMuted(!voice.selfMuted)),grid);
      button(v.deafened?"Listen · N":"Deafen · N",update(()=>voice.setDeafened(!v.deafened)),grid);
      button(v.openMic?"Open mic":"Hold V",update(()=>save({settings:{openMic:!v.openMic}})),grid);
      if (net.link.voiceMode!=="team") button(v.channel?"All":"Team",update(()=>save({settings:{voiceChannel:v.channel?"team":"all"}})),grid);
      if (window.parent!==window && net.managed) button("Squad Call",call,grid);
      for (const p of match.list) if (p!==me() && !p.bot && (!match.rules.teams || p.team===me()?.team)) {
        const row=document.createElement("div");row.className="bz-peer";panel.append(row);
        button((voice.isMuted(p.id)?"Unmute ":"Mute ")+p.name,update(()=>voice.toggleMute(p.id)),row).insertAdjacentHTML("beforeend",wave);
        peers.push([row,p.id]);
        const range=document.createElement("input");range.type="range";range.min=0;range.max=1;range.step=.01;range.value=voice.volume(p.id);
        range.setAttribute("aria-label",p.name+" volume");range.oninput=()=>voice.setVolume(p.id,+range.value);row.append(range);
      }
      if (!peers.length) {
        const note=document.createElement("p"); note.className="bz-empty";
        note.textContent="No human squadmates in this room yet"; panel.append(note);
      }
      paintVoice();
    } else if (menu==="help") keyList(grid);
    panel.querySelector(".bz-grid button")?.focus({preventScroll:true});
  }
  /** The keys for the device in hand. An action it cannot do there shows a dash, never its code name. */
  function keyList(grid) {
    let gaps=false;
    for (const [title,rows] of shortcuts) {
      const column=document.createElement("div"); column.className="bz-group"; grid.append(column);
      const heading=document.createElement("h3"); heading.textContent=title; column.append(heading);
      for (const [action,words] of rows) {
        const row=document.createElement("div"), name=document.createElement("span"), key=document.createElement("kbd");
        row.className="bz-key-row"; name.textContent=words;
        const label=input.label(action);
        if (label.text===action) { key.textContent="—"; gaps=true; }
        else badge(key,label);
        row.append(name,key); column.append(row);
      }
    }
    if (gaps) {
      const note=document.createElement("small"); note.textContent="— No button for this on the device you are using.";
      panel.append(note);
    }
  }
  /** Only what changed is written, so this can run every frame. */
  function write(node,key,mood,text) {
    if (node.dataset[key]!==mood) node.dataset[key]=mood;
    if (node.textContent!==text) node.textContent=text;
  }
  function paintVoice() {
    if (!voiceStatus) return;
    const v=voice.state, to=" · "+(v.channel?"ALL":"TEAM");
    write(voiceStatus,"voice",...v.pending?["off","CONNECTING…"]:!v.enabled?["off","VOICE OFF"]:v.deafened?["deafened","DEAFENED"]:
      v.listenOnly?["listen","LISTEN ONLY"]:voice.selfMuted?["muted","MIC MUTED"]:
      v.openMic?["open","OPEN MIC"+to]:["ptt","PUSH TO TALK"+to]);
    for (const [row,id] of peers) row.classList.toggle("speaking",!!voice.isSpeaking?.(id));
  }
  function hide(node,hidden) { if (node.hidden!==hidden) node.hidden=hidden; }
  /** The in-match voice dock: who is talking, and whether your own microphone is sending. */
  function paintDock() {
    hide(dock,!voice?.enabled);
    if (dock.hidden) { hide(mic,true); return; }
    const v=voice.state, own=me(), talking=new Map(v.speaking?[[0,own]]:[]);
    for (const id of voice.speakers?.keys()??[]) talking.set(id,match.byId?.(id));
    for (const [id,chip] of chips) if (!talking.has(id)) { chip.remove(); chips.delete(id); }
    for (const [id,p] of talking) {
      let chip=chips.get(id);
      if (!chip) {
        chip=document.createElement("div"); chip.className="bz-talker";
        chip.innerHTML=wave+"<b></b>"; chips.set(id,chip); talkers.append(chip);
      }
      const side=!id?"var(--gold)":match.rules.teams && p?.team===own?.team?"var(--mint)":"var(--red)";
      if (chip._side!==side) { chip._side=side; chip.style.setProperty("--team",side); }
      const who=chip.lastElementChild, name=id?p?.name??"Listener":"You";
      if (who.textContent!==name) who.textContent=name;
    }
    const [mood,text]=v.deafened?["deafened","DEAFENED"]:v.listenOnly?["listen","LISTEN ONLY"]:voice.selfMuted?["muted","MUTED"]:
      v.openMic || voice.live?["live","MIC LIVE"]:["ptt","HOLD "+input.label("talk").text.toUpperCase()+" · PTT"];
    write(micState,"mic",mood,text);
    // A level only means something while the microphone can be heard.
    hide(mic,mood!=="live" && mood!=="ptt");
    if (!mic.hidden && mic.value!==voice.level) mic.value=voice.level;
  }
  function ping(p){if (p) radio={x:p.x,z:p.z,until:match.time+4};}
  function action(name,down) {
    if (name==="scoreboard" && voice && down && !menu) {
      // Leave Tab held while using the roster mixer, without cancelling the board on unlock.
      open("voice");hud.event({type:"scoreboard",down:true});return true;
    }
    if (!down) return false;
    if (name==="camera") { watch.toggle(); return true; }
    if (name==="watchNext" || name==="watchPrev") { cycle(name==="watchNext"?1:-1); return true; }
    if (["quick","help","radio"].includes(name)) {
      if (!watching() || name==="help" || name==="quick" && !net?.spectate) open(name);
      return true;
    }
    if (name==="mute" || name==="deafen") {
      if (!voice) say("Voice unavailable here");
      else if (name==="mute") {voice.setSelfMuted(!voice.selfMuted);say(voice.selfMuted?"Mic muted":"Mic unmuted");}
      else {voice.setDeafened(!voice.state.deafened);say(voice.state.deafened?"Deafened":"Audio restored");}
      return true;
    }
    return false;
  }
  buy.onclick=()=>open("quick");
  listen("keyup",e=>{if(menu==="voice" && e.code===(data.settings.keys.scoreboard??"Tab")) {hud.event({type:"scoreboard",down:false});dismiss();}});
  listen("keydown",e=>{
    if(!active() || e.target?.matches?.("input:not([type=range]),textarea") || e.metaKey || e.altKey) return;
    const n=Number(e.code.slice(5))-1;
    let run;
    if (menu && (e.code==="Escape" || e.code===(data.settings.keys[menu]??({quick:"KeyB",help:"F1",radio:"KeyC"})[menu]))) run=()=>dismiss();
    else if ((!menu || menu==="quick") && /^F[2-6]$/.test(e.code) && !net?.spectate) run=()=>slotDo("wear",+e.code[1]-2);
    else if (menu) {
      if (/^Digit[1-9]$/.test(e.code) && ["quick","radio"].includes(menu)) run=()=>select(n);
      else if(e.code==="Enter") run=()=>panel.querySelector("button:focus")?.click();
      else if(menu==="voice" && ["KeyM","KeyN","KeyV"].includes(e.code)) return;
      else run=()=>{};
    } else if (watching()) {
      if (["KeyV","KeyC"].includes(e.code)) run=()=>watch.toggle();
      else if (["Space","BracketRight","BracketLeft"].includes(e.code)) run=()=>cycle(e.code==="BracketLeft"?-1:1);
      else if (/^Digit[1-9]$/.test(e.code)) run=()=>cycle(0,n);
    }
    if(run){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)run();}
  });
  // Give the director the pointer while the card is up. In orbit and free cam
  // a drag looks around, while a click still switches players.
  let cursor=false, relock=false, drag=null, dx=0, dy=0;
  listen("mousedown",e=>{
    if (!active() || !watching() || menu || ![0,2].includes(e.button) || e.target.tagName!=="CANVAS" || e.sourceCapabilities?.firesTouchEvents) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const step=e.button===0?1:-1;
    if (!cursor || watch.mode==="1P") cycle(step);
    else drag={x:e.clientX,y:e.clientY,step,moved:false};
  });
  listen("mousemove",e=>{
    if (!drag || !e.buttons) return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if (!drag.moved && Math.abs(x)+Math.abs(y)<4) return;
    drag.moved=true; drag.x=e.clientX; drag.y=e.clientY; dx+=x; dy+=y;
  });
  listen("mouseup",()=>{
    if (drag && !drag.moved) director.select(drag.step);
    drag=null;
  });
  listen("blur",()=>{ drag=null; dx=dy=0; });
  const pad=menuPad(key=>{
    if (key==="Start") return dismiss();
    navigate(panel,key,()=>{
      if (menu==="quick" && group>=0) { group=-1;render(); }
      else dismiss();
    });
  },family=>input.active(family?"gamepad":"kbm",true,family??input.family));
  const quickBadge=document.createElement("kbd"), quickText=document.createElement("span");
  buy.append(quickBadge,quickText);
  const spectatorView={watching:true};
  let lastIcon, bumpers=0;
  // Input handles the triggers and face buttons. Also accept either shoulder
  // button once per press, without borrowing the combat ability chord.
  function shoulders() {
    const pad=readPad(window.navigator), buttons=pad?.buttons;
    const next=(buttons?.[4]?.pressed?1:0)|(buttons?.[5]?.pressed?2:0), edge=next&~bumpers;
    bumpers=next;
    if (!edge || next===3 || doc.hidden || doc.activeElement?.closest(".talk")) return;
    director.select(edge===1?-1:1);
  }
  function update(dt) {
    const p=me(),spec=watching();
    if (menu) pad();
    // The death recap also accepts Change Loadout before a spectator
    // target exists. Sampling is suspended while the panel has focus.
    const watched=spec && !menu ? input.sample(dt,spectatorView) : null;
    if (menu==="quick") {
      const badge=panel.querySelector(".slot-state"), [state,words]=slotStatus(data,account());
      if (badge && badge.dataset.state!==state) {badge.dataset.state=state;badge.textContent=words;}
    }
    const grace=p && inSpawn(p,match.time-p.spawned);
    hide(buy,spec || !!menu || !grace && input.device!=="touch");
    if (!buy.hidden) {
      const key=input.label("quick");
      const icon=(key.family??key.kind)+key.text;
      if (lastIcon!==icon) {
        badge(quickBadge,key); quickBadge.hidden=input.device==="touch"; lastIcon=icon;
      }
      const left=Math.ceil(10-match.time+p.spawned);
      const text="Quick Loadout"+(grace?" · "+(left>0?left+"s":"Spawn"):"");
      if (quickText.textContent!==text) quickText.textContent=text;
    }
    hide(strip,spec || !!menu || input.device!=="kbm");
    if (!strip.hidden) {
      const key=(p.knife?2:p.gun)+"-"+p.guns[0].id+"-"+p.guns[1].id;
      if (previous!==key) {
        previous=key;strip.replaceChildren();
        [...p.guns.map(g=>g.stats.name),"Knife","Grenade"].forEach((name,i)=>{
          const n=document.createElement("span"),number=document.createElement("b");number.textContent=i+1;
          n.append(number," "+name);n.classList.toggle("current",i===(p.knife?2:p.gun));strip.append(n);
        });
        if (data.settings.motion) strip.animate([{opacity:.3,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:155});
      }
    }
    paintDock();
    if (menu==="voice" && voice) paintVoice();
    if (!spec) {
      age=bumpers=0; watch.reset(); director.target=target=null; cursor=false;
      if (relock && !menu && input.device==="kbm") input.lock();
      relock=false; drag=null; dx=dy=0;
      return {};
    }
    if (watched && input.device==="gamepad") shoulders();
    const list=candidates();
    let index=list.indexOf(target);
    if (index<0 && (net?.spectate || (age+=dt)>.42 || target)) {
      target=watch.pick(list); index=list.indexOf(target);
    }
    director.target=target; director.index=index+1; director.count=list.length;
    if (!target) return {};
    // live.js treats an unclaimed pointer unlock as a request to pause.
    cursor=input.device==="kbm";
    if (cursor && input.locked) { relock=true; input.unlock(); }
    if (watched && (dx || dy)) {
      const rate=.0013*(data.settings.mouse??1);
      watched.look[0]-=dx*rate; watched.look[1]-=dy*rate*(data.settings.invertY?-1:1);
      dx=dy=0;
    }
    return watched?{watched:target,place:watch.update(target,watched,dt)}:{};
  }
  return {action,update,ping,get radio(){return radio?.until>match.time?radio:null;},get busy(){return !!menu || cursor;},
    dispose(){stop.abort();root.remove();watch.reset();hud.setDirector(null);}};
}
