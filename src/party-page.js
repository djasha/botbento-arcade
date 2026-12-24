import "./party.css";
import { createPadMenu } from "./gamepad.js";
import { connectParty } from "./party-client.js";
import { readLink } from "./catalog.js";
import { chatShare } from "./invite.js";
import { arcadeService } from "./online.js";
import { app, sheet, icon, share } from "./ui.js";
import { entryView, panelView, getGame } from "./party-view.js";

export function openParty(firstGame, code, lantern) {
  const base = arcadeService(location.origin,import.meta.env.VITE_ARCADE_SERVICE);
  const life = new AbortController(), {signal}=life;
  const chat = chatShare(window,signal);
  const root = document.createElement("aside");
  root.id="party-panel";
  root.setAttribute("aria-label","Game party");
  const card=document.createElement("div");
  card.className="pt-card";
  const dock=document.createElement("div");
  dock.id="party-dock";
  root.append(card);
  document.body.append(root,dock);
  let connection, status = !base ? "unavailable" : code ? "welcome" : "create";
  let p, current, screen="", note="", transient, lastRound;
  const embedded = window !== window.parent || Boolean(chat);
  if (embedded) root.classList.add("pt-app");
  function say(text) {
    clearTimeout(transient);
    note=text;
    render();
    transient=setTimeout(()=>{note="";render()},4000);
  }
  let previousBar="", failedRound;
  function render() {
    const playing = !status && current?.running;
    root.hidden=Boolean(playing && !screen);
    app.inert=!root.hidden;
    const inline = chat?.inlineParty;
    if (inline) {
      const players = playing && root.hidden ? p.seats.filter(s=>s.online).length : 0;
      const host = !!players && p.host===p.you;
      const signature = players + ":" + host;
      if (previousBar!==signature){previousBar=signature;chat.bar(players,host)}
    }
    dock.hidden=inline || !playing || !root.hidden;
    document.body.classList.toggle("pt-playing",!!playing && !inline);
    if (playing && !inline) {
      dock.innerHTML='<button data-do="menu">'+icon("users",17)+'Party · '+p.seats.filter(s=>s.online).length+
        '</button><b>'+getGame(p.game).title+'</b><button data-do="'+(p.host===p.you?"pick":"invite")+'">'+
        (p.host===p.you ? icon("grid",16)+"Switch game" : icon("share",16)+"Invite")+'</button>';
    }
    if(root.hidden)return;
    // Roster and visibility updates must not replace an active input or IME.
    if(!status && screen==="name" && card.querySelector("form"))return;
    const focus=card.contains(document.activeElement)?document.activeElement.dataset.do:"";
    const hint=failedRound!==undefined && !current
      ? "The game couldn’t connect. Your seat is saved. Try again in a minute." : "";
    const view=status?entryView(getGame(p?.game || firstGame),status,embedded):panelView(p,screen,embedded,note||hint,!embedded && !!navigator.share);
    card.innerHTML=playing && screen==="menu"?'<button data-do="resume" class="pt-resume">'+icon("back")+'Back to game</button>'+view:view;
    if(focus)card.querySelector('[data-do="'+focus+'"]')?.focus({preventScroll:true});
  }
  function unload() {
    if(!current)return;
    const old=current;
    current=null;
    old.release(null);
    old.life.abort();
    if(sheet.open)sheet.close();
    document.exitPointerLock?.();
    app.replaceChildren();
    document.body.className="";
  }
  // Prepare the selected game once per round. Network play starts only after
  // the server confirms that everybody has a playable scene on their device.
  async function load(round) {
    const run = {round,life:new AbortController(),size:p.seats.filter(s=>s.inRound).length};
    const wait = new Promise(resolve=>{run.release=resolve});
    current=run;
    const party={
      signal:run.life.signal,
      size:run.size,
      menu(){if(current===run){screen="menu";render();}},
      loaded() {
        if(current===run) {
          run.loaded=true;
          if(p.phase==="loading")connection.send("loaded");
          else if(p.room)run.release({room:p.room});
        }
        return wait;
      },
      back(){ if(current===run)connection.send("back"); },
      failed(){
        if(current!==run)return;
        connection.send("back");
        unload();
        failedRound=round;
        screen="";
        render();
      }
    };
    try{
      if(p.game==="lantern"){
        const script=document.createElement("script");
        script.src=lantern;
        script.party={...party,root:app,seed:round+671};
        script.onerror=party.failed;
        party.signal.addEventListener("abort",()=>script.remove(),{once:true});
        app.append(script);
      }else{
        const game=readLink("?game="+p.game);
        const {run:mount}=await import("./player.js");
        if(current===run)await mount(game,{mode:"menu",party});
      }
    }catch{ party.failed(); }
  }
  function update(next) {
    const game=getGame(next.game);
    if(!game)return;
    const previous=p;
    p=next;
    status="";
    if (lastRound!==p.round) {
      note="";
      if(screen!=="name" || p.phase!=="lobby")screen="";
      // Keep the reason through the server’s return-to-lobby acknowledgement.
      if (p.phase!=="lobby" || previous?.game!==p.game || previous?.round!==failedRound) failedRound=undefined;
      lastRound=p.round;
      unload();
    }
    if (!previous || previous.game!==p.game) {
      document.title=game.title+" · BotBento Arcade";
      // Update standalone bookmarks in place. Embedded players keep the
      // same WebView and pass the new title through the host bridge.
      if(!embedded && code && base===location.origin && location.pathname!=="/"+p.game+".html") {
        try{window.history.replaceState(window.history.state,"","/"+p.game+".html#party="+code)}catch{}
      }
      chat?.party(p.game);
    }
    const here=p.seats.find(s=>s.n===p.you);
    if(!here.inRound)unload();
    else if(!current && p.phase==="playing" && !["blockzero","lantern"].includes(p.game)){
      connection.send("standby");
      note="You’re back in the party. Ready for the next round.";
    }
    else if(!current)void load(p.round);
    if(current?.loaded && p.phase==="loading" && !here.loaded)connection.send("loaded");
    if(current && p.phase==="playing" && p.room){
      current.release({room:p.room});
      current.running=true;
    }
    render();
  }
  function join(fresh=false) {
    if(!base)return;
    if(fresh){code="";p=null;lastRound=undefined}
    connection=connectParty({base,game:firstGame,code,signal,change:update,
      embedded,seat:chat?.seat,
      welcomed(link,proof){
        code=link;
        if(embedded){chat?.rememberSeat(code,proof);return}
        // A standalone tab can resume after a reload. No query string.
        try{window.history.replaceState(window.history.state,"","#party="+code)}catch{}
      },
      state(value){
        status=value;
        if(["full","expired","left","elsewhere"].includes(value))unload();
        render();
      }
    });
  }
  function link(){
    return "https://arcade.botbento.com/"+p.game+".html#party="+code;
  }
  function click(event){
    const button=event.target.closest("[data-do]");
    if (!button || button.disabled)return;
    const action=button.dataset.do;
    if(action==="join")return join();
    if(action==="new")return join(true);
    if(action==="exit")return chat?.exitParty();
    if(action==="retry")return status==="full"?join():connection.reconnect();
    if(!p || status)return;
    if(action==="leave"){
      connection.leave();
      if(embedded)chat?.exitParty();
      return;
    }
    if(action==="invite"){
      if(chat?.party(p.game,code))return;
      if(embedded)return say("Open your BotBento invites or copy the link.");
      window.open("https://app.botbento.com/?arcadeInvite=party#"+p.game+"."+code,"_blank","noopener,noreferrer");
      return;
    }
    if(action==="share"&&!embedded)return void share(link(),"BotBento Arcade","Join my party in "+getGame(p.game).title);
    if(action==="copy"){
      const url=link();
      Promise.resolve().then(()=>navigator.clipboard.writeText(url)).then(()=>say("Invite link copied."),()=>{
        const input=document.createElement("input");
        input.value=url;input.readOnly=true;input.setAttribute("aria-label","Party link");
        card.querySelector(".pt-hint")?.replaceChildren(input);
        input.focus();input.select();
      });
      return;
    }
    if(action==="name"||action==="menu"||action==="pick"){
      document.exitPointerLock?.();
      screen=action==="pick"?"games":action;
    }
    if(action==="save")return;
    if(action==="resume")screen="";
    if(action==="close")screen=current?.running?"menu":"";
    if(action==="select"){connection.send("select",{game:button.dataset.id});screen="";}
    if(action==="ready")connection.send("ready",{ready:!p.seats.find(s=>s.n===p.you).ready});
    if(action==="launch"||action==="back")connection.send(action);
    render();
    if(screen==="name")card.querySelector("input")?.focus();
  }
  card.addEventListener("submit",event=>{
    event.preventDefault();
    const name=String(new FormData(event.target).get("name")||"").trim();
    if(!/^[\p{L}\p{N}_ -]{1,18}$/u.test(name)){
      card.querySelector("form p").textContent="Use 1–18 letters, digits, spaces, hyphens or underscores.";
      return;
    }
    screen=current?.running?"menu":"";
    connection.send("name",{name});
    render();
  });
  createPadMenu({root,signal,enabled:()=>!root.hidden,
    first:()=>card.querySelector(".pt-main:not(:disabled)")||card.querySelector("button"),
    onBack(){if(screen) {screen="";render();}}});
  root.addEventListener("click",click);
  dock.addEventListener("click",click);
  window.addEventListener("keydown",e=>{
    if(root.hidden || !screen)return;
    e.stopImmediatePropagation();
    if(e.key==="Escape"){
      e.preventDefault();
      screen=screen==="menu"?"":current?.running?"menu":"";
      render();
    }
  },{capture:true,signal});
  chat?.controls(action=>{
    if(!current?.running || status || !root.hidden) return;
    document.exitPointerLock?.();
    if(action==="invite") {if(p.seats.length<4)chat.party(p.game,code);else{screen="menu";render()}return}
    screen=action==="pick" && p.host===p.you?"games":"menu";
    render();
  });
  chat?.listen(active=>{
    if(active&&!connection&&base)join();
    else if(active&&p)chat.party(p.game);
    render();
  });
  render();
}
