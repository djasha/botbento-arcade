import "./party.css";
import { createPadMenu } from "./gamepad.js";
import { connectParty } from "./party-client.js";
import { readLink } from "./catalog.js";
import { chatShare } from "./invite.js";
import { arcadeService } from "./online.js";
import { app, sheet, icon, share } from "./ui.js";
import { entryView, panelView, getGame, partyName, suggestedName } from "./party-view.js";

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
  let previousBar="", previousPanel="", previousDock="", failedRound;
  function filterGames() {
    const input=card.querySelector(".pt-picker input");
    const query=input.value.trim().toLowerCase().replace(/\s+/g,"");
    let matches=0;
    for(const item of card.querySelectorAll('[data-do="select"]')){
      const game=getGame(item.dataset.id);
      item.hidden=!!query && !(game.title+" "+game.genre+" "+game.id).toLowerCase().replace(/\s+/g,"").includes(query);
      if(!item.hidden)matches++;
    }
    card.querySelector(".pt-picker output").textContent=matches+(matches===1?" game":" games");
    card.querySelector(".pt-empty").hidden=matches!==0;
  }
  card.addEventListener("input",event=>{
    if(!event.target.matches(".pt-picker input"))return;
    filterGames();
    root.scrollTop=0;
  },{signal});

  function renderPanel(html) {
    if(html===previousPanel)return;
    previousPanel=html;
    const active=document.activeElement;
    const focus=card.contains(active)?active.dataset.do:"";
    const picking=!status && screen==="games" && p.host===p.you;
    const wasPicking=!!card.querySelector(".pt-picker");
    if(picking && wasPicking){
      // A player joining can change which games fit. Keep the search field,
      // selection and IME composition intact while replacing the options.
      const next=document.createElement("template");
      next.innerHTML=html;
      card.querySelector(".pt-results").replaceWith(next.content.querySelector(".pt-results"));
    } else card.innerHTML=html;
    if(picking)filterGames();
    let target;
    if(picking!==wasPicking){
      root.scrollTop=0;
      target=card.querySelector(picking?'.pt-list button:not(:disabled)':'[data-do="pick"]');
    }else if(focus==="select"){
      target=card.querySelector('[data-id="'+active.dataset.id+'"]:not(:disabled)')||card.querySelector(".pt-picker input");
    }else if(focus)target=card.querySelector('[data-do="'+focus+'"]');
    if(target && target!==active)target.focus({preventScroll:true});
  }
  let editor;
  function editName(panel) {
    const controller=new AbortController(), {signal}=controller;
    const input=panel.querySelector("input");
    const suggestion=panel.querySelector(".pt-suggestion");
    const retry=panel.querySelector('[data-do="retry"]');
    const hint=panel.querySelector("p"), save=panel.querySelector('[data-do="save"]');
    let proposed="", filled=false, previous="", offline=false;
    // The normal account bridge validates the host. Never put a profile in
    // the lobby snapshot or silently apply it to an anonymous seat.
    import("./account.js").then(({createAccount})=>{
      if(signal.aborted)return;
      createAccount(null,window,signal).listen(profile=>{
        const next=suggestedName(profile);
        if(filled && next!==proposed && input.value===proposed){
          input.value=previous;
          filled=false;
        }
        proposed=next;
        suggestion.querySelector("bdi").textContent=proposed;
        suggestion.hidden=!proposed;
      });
    }).catch(()=>{ /* Entering a nickname still works without the account module. */ });
    input.addEventListener("input",()=>{
      filled=false;
      if(!offline)hint.textContent="";
    },{signal});
    suggestion.addEventListener("click",()=>{
      if(!proposed)return;
      if(!filled)previous=input.value;
      input.value=proposed;
      filled=true;
      if(!offline)hint.textContent="";
      input.focus();
    },{signal});
    // The BotBento iframe intentionally disallows HTML form submission.
    // Handle the button and explicit Enter through the same party command.
    function commit(){
      if(status)return;
      const name=partyName(input.value);
      if(!name){
        hint.textContent="Use 1–18 letters, digits, spaces, hyphens or underscores.";
        input.focus();
        return;
      }
      if(!connection.send("name",{name})){
        if(!status)hint.textContent="Your name wasn’t saved. Try again.";
        return;
      }
      screen=current?.running?"menu":"";
      render();
    }
    return {commit,close:()=>controller.abort(), update(){
      retry.hidden=status!=="retry";
      save.hidden=!retry.hidden;
      if(status){
        offline=true;
        save.disabled=true;
        hint.textContent=retry.hidden?"Reconnecting… Your name hasn’t been saved.":"Reconnect to save your name.";
      }else if(offline){
        offline=false;
        save.disabled=false;
        hint.textContent="Connected. Save when you’re ready.";
      }
    }};
  }
  function render() {
    if(editor){
      if(screen==="name" && (!status || status==="offline" || status==="connecting" || status==="retry")){
        editor.update();
        return;
      }
      editor.close();
      editor=undefined;
    }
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
      const actions='<button data-do="menu">'+icon("users",17)+'Party · '+p.seats.filter(s=>s.online).length+
        '</button><b>'+getGame(p.game).title+'</b><button data-do="'+(p.host===p.you?"pick":"invite")+'">'+
        (p.host===p.you ? icon("grid",16)+"Switch game" : icon("share",16)+"Invite")+'</button>';
      if(previousDock!==actions){dock.innerHTML=actions;previousDock=actions}
    }
    if(root.hidden)return;
    const hint=failedRound!==undefined && !current
      ? "The game couldn’t connect. Your seat is saved. Try again in a minute." : "";
    const view=status?entryView(getGame(p?.game || firstGame),status,embedded):panelView(p,screen,embedded,note||hint,!embedded && !!navigator.share);
    renderPanel(playing && screen==="menu"?'<button data-do="resume" class="pt-resume">'+icon("back")+'Back to game</button>'+view:view);
    if(!status && screen==="name")editor=editName(card.querySelector(".pt-name"));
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
  let warmed;
  function canWarm(id) {
    if (!id || id==="lantern" || p?.game!==id || p.phase!=="lobby" || status || document.hidden || !navigator.onLine) return false;
    const net=navigator.connection;
    if (net?.saveData || ["slow-2g","2g","3g"].includes(net?.effectiveType)) return false;
    return p.seats.some(s=>s.n!==p.host && (p.you===p.host || s.n===p.you) && s.online && s.ready);
  }
  async function warmParty() {
    const id=p?.game;
    if (warmed===id || !canWarm(id)) return;
    warmed=id;
    // Fetch code only. Recheck after the player arrives in case a guest
    // changed their mind. Art, game setup and sockets wait for Play.
    try {
      const player=await import("./player.js");
      if (canWarm(id)) { await player.gameCode(id); return; }
    } catch { /* Play still uses its regular loading and error handling. */ }
    if (warmed===id) warmed=undefined;
  }
  document.addEventListener("visibilitychange",warmParty,{signal});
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
    warmParty();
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
    if(!p || (status && !(editor && action==="close")))return;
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
    if(action==="save")return editor?.commit();
    if(action==="resume")screen="";
    if(action==="close")screen=current?.running?"menu":"";
    if(action==="select"){
      if(!connection.send("select",{game:button.dataset.id}))return;
      screen="";
    }
    if(action==="ready")connection.send("ready",{ready:!p.seats.find(s=>s.n===p.you).ready});
    if(action==="launch"||action==="back")connection.send(action);
    render();
    if(screen==="name")card.querySelector("input")?.focus();
  }
  createPadMenu({root,signal,enabled:()=>!root.hidden,
    first:()=>card.querySelector(".pt-list button:not([hidden]):not(:disabled),.pt-main:not(:disabled)")||card.querySelector("button"),
    onBack(){if(screen){screen=screen!=="menu" && current?.running?"menu":"";render();}}});
  root.addEventListener("click",click);
  dock.addEventListener("click",click);
  window.addEventListener("keydown",e=>{
    if(root.hidden || !screen)return;
    e.stopImmediatePropagation();
    if(editor && e.key==="Enter" && e.target.matches?.(".pt-name input") && !e.isComposing && e.keyCode!==229){
      e.preventDefault();
      if(!e.repeat)editor.commit();
      return;
    }
    if(e.key==="Escape"){
      e.preventDefault();
      const search=card.querySelector(".pt-picker input");
      if(search?.value){
        search.value="";
        filterGames();
        root.scrollTop=0;
        return;
      }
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
