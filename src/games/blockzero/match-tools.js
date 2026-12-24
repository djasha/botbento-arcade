import { badge, menuPad, navigate } from "./input.js";
import { byClass, WEAPONS } from "./weapons.js";
import { slotAction, slotBar, slotStatus } from "./loadouts.js";
import { inSpawn } from "./rules.js";
import { spectator,targets } from "./spectator.js";
import { botLook } from "../../../worker/fps-protocol.js";
import { gunIcon } from "./icons.js";

const calls=["Enemy Spotted","Need Backup","Push","Fall Back","Hold","Roger"];
const classes=["ar","smg","sg","mk","hvy","side"], SIDE=5, UTILITY=6, OPERATOR=7;
const groups=["Assault rifles","SMGs","Shotguns","Marksman","Heavy","Sidearms","Utility","Operator"];
const utility=["Fragmentation","Flashbang","Smoke"];
export function matchTools({hud,match,input,me,net,data,account=()=>({}),looks,active,save,apply,gear,send,call,reset}) {
  const root=document.createElement("div"), watch=spectator(match.world.collision);
  root.className="match-tools";
  root.innerHTML='<div class="bz-strip"></div><button class="bz-buy"></button><div class="bz-watch" hidden><b></b><strong></strong><span></span><meter min="0"></meter><small></small></div><section hidden></section><meter class="bz-mic" min="0" max="1" hidden></meter>';
  hud.el.append(root);
  const [strip,buy,bar,panel,mic]=root.children;
  const stop=new AbortController(), listen=(type,fn)=>window.addEventListener(type,fn,{capture:true,signal:stop.signal});
  let naming=false,asking=0;
  let menu="",group=-1,previous="",target=null,select,radio,age=0;
  const voice=net?.voice;
  const say=text=>hud.said({name:"Squad",text});
  const watching=()=>net?.spectate || !me()?.alive;
  const candidates=()=>targets(match.list,net?.spectate && (!match.br || net.observer)?null:me(),match.rules.teams);
  const cycle=(step,index)=>{target=watch.pick(candidates(),step,index);};
  function dismiss(lock=true) {
    if (menu==="voice") hud.event({type:"scoreboard",down:false});
    menu=""; naming=false; asking=0; panel.hidden=true; panel.replaceChildren(); input.suppressHeld(); reset();
    if (lock && active() && input.device==="kbm") input.lock();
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
      calls.forEach((text,i)=>button((i+1)+"  "+text,()=>select(i),grid));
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
        button((voice.isMuted(p.id)?"Unmute ":"Mute ")+p.name,update(()=>voice.toggleMute(p.id)),row);
        const range=document.createElement("input");range.type="range";range.min=0;range.max=1;range.step=.01;range.value=voice.volume(p.id);
        range.setAttribute("aria-label",p.name+" volume");range.oninput=()=>voice.setVolume(p.id,+range.value);row.append(range);
      }
    } else {
      for (const k of ["fire","ads","sprint","jump","crouch","primary","secondary","knife","frag","swap","ability","utility","ping","inspect","radio","chat","teamChat","talk","mute","deafen","quick","scoreboard"]) {
        const n=document.createElement("span"); n.textContent=input.label(k).text+"  ·  "+k;grid.append(n);
      }
    }
    panel.querySelector(".bz-grid button")?.focus({preventScroll:true});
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
  listen("mousedown",e=>{
    if (active() && watching() && !menu && [0,2].includes(e.button) && e.target.tagName==="CANVAS") {
      e.preventDefault();e.stopImmediatePropagation();cycle(e.button===0?1:-1);
    }
  });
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
  let lastIcon, lastWatch;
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
    buy.hidden=spec || !!menu || !grace && input.device!=="touch";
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
    strip.hidden=spec || !!menu || input.device!=="kbm";
    if (!strip.hidden) {
      const key=(p.knife?2:p.gun)+"-"+p.guns[0].id+"-"+p.guns[1].id;
      if (previous!==key) {
        previous=key;strip.replaceChildren();
        [...p.guns.map(g=>g.stats.name),"Knife","Grenade"].forEach((name,i)=>{
          const n=document.createElement("span");n.textContent=(i+1)+" "+name;n.classList.toggle("current",i===(p.knife?2:p.gun));strip.append(n);
        });
        if (data.settings.motion) strip.animate([{opacity:.3,translate:"0 5px"},{opacity:1,translate:"0 0"}],{duration:155});
      }
    }
    mic.hidden=!voice?.enabled; if(!mic.hidden) mic.value=voice.level;
    if (!spec) {age=0; watch.reset();target=null;}
    else if (!target?.alive && (net?.spectate || (age+=dt)>.42 || target)) cycle(0);
    bar.hidden=!target; hud.el.classList.toggle("watching",!!target);
    if (!target) return {};
    const [name,mode,stats,hp,hint]=bar.children,g=target.guns[target.gun];
    const device=input.device+input.family+data.settings.padGlyphs;
    if (lastWatch!==device) {
      lastWatch=device;
      hint.hidden=input.device==="touch";
      if (input.device==="gamepad") {
        hint.innerHTML="<kbd></kbd> / <kbd></kbd> Next / Prev · <kbd></kbd> 1P / 3P / Free";
        ["fire","ads","swap"].forEach((action,i)=>badge(hint.children[i],input.label(action)));
      } else hint.textContent="LMB / RMB Next / Prev · V 1P / 3P / Free · [ ] Switch";
    }
    name.textContent=target.name+" · "+(looks[target.look??botLook(target.id)]?.name??"Operator");
    mode.textContent=watch.mode;
    stats.textContent=(match.br?"SQUAD "+target.team:match.rules.teams?target.team?"BRAVO":"ALPHA":"SOLO")+" · "+Math.ceil(target.hp)+" HP · "+(target.knife?"Knife":g.stats.name+" "+g.mag)+" · K/D "+target.kills+"/"+target.deaths;
    hp.max=target.maxHp??100;hp.value=target.hp;
    return watched?{watched:target,place:watch.update(target,watched,dt)}:{};
  }
  return {action,update,ping,get radio(){return radio?.until>match.time?radio:null;},get busy(){return !!menu;},
    dispose(){stop.abort();root.remove();hud.el.classList.remove("watching");}};
}
