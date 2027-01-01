import { fullscreenControls } from "./fullscreen.js";
import "./play.css";
import { offerFiles } from "./exports.js";
import { best, playLink, pretty, points, seed } from "./catalog.js";
import { app, sheet, icon, iconBtn, action, reduced, modal, brand, instructions, padControls, padHint, padTriggers, $, toast, share, store } from "./ui.js";
import { chatShare, reportPlay } from "./invite.js";
import { controls, liveMoves, SETTLE } from "./controls.js";
import { createPadMenu, padCount, padNotice, rumblePad } from "./gamepad.js";
import { bindSettings, createEffects, frameMeter, getAudioSettings, getSettings, onSettingsChange, settingsPanel, isPhoneApp, touchDevice, updateSettings } from "./settings.js";
import { createStage, loadGame } from "./scene.js";
export { gameCode } from "./scene.js";
import { watchDensity } from "./display.js";
import { checkpoints } from "./checkpoint.js";
import { createReplay, playback, record, MAX_TICKS } from "./replay.js";
import { arcadeService, connect, fromInvite, submitAutomaticScore } from "./online.js";
import { createAccount, connectLink } from "./account.js";
import { createFavorites } from "./favorites.js";
import { playClock } from "./history.js";
import { backLink } from "./back.js";
import { poster } from "./brand.js";
import { coopConfig, coopOptions } from "./coop.js";
import { syncLabel } from "./coop-net.js";
import { bindPicker, picker } from "./coop-picker.js";
import { esc } from "./releases.js";
import { mountFightHud } from "./games/ironveil/hud.js";
import { crest, logo } from "./games/blockzero/brand.js";

// Strong motor, weak motor, milliseconds.
const rumble={hit:[.55,.35,130],boost:[.12,.4,110],win:[.3,.6,320],lose:[.6,.2,280]};
export async function run(edition, entry = {mode:"menu"}){
  const {game:g,difficulty,accent,target}=edition;
  const coop=coopConfig(g), phoneApp=isPhoneApp(), touch=touchDevice();
  const picks=coop && {character:coop.characters[0]?.id,partner:coop.characters[1]?.id,stage:coop.stages[0]?.id,subMode:coop.subMode};
  const portable=entry.mode==="portable";
  // Single-game downloads can discard the course reuse path entirely.
  const reuseCircuit=(typeof __SOLO_GAME__==="string"?__SOLO_GAME__:g.id)==="crumbcircuit";
  // The standalone build defines __SOLO_OPTICS__. Drop the lazy import there
  // as well as hiding the controls, since every reachable chunk gets inlined.
  const canReport=typeof __SOLO_OPTICS__==="undefined"&&!portable;
  if(canReport)import("./report-ui.js").then(({installErrorBuffer})=>installErrorBuffer(window)).catch(()=>{});
  const party=entry.party;
  const home=portable?"https://arcade.botbento.com/":"./";
  // A game with its own identity shows its logo instead of a plain title.
  const splash=g.id==="blockzero"?`<div class="splash" role="status" aria-label="Loading ${g.title}">${crest("")}<i></i></div>`:`<div class="loading" role="status">Loading ${g.title}…</div>`;
  document.title=g.title+" · BotBento Arcade";
  document.body.className="game";
  app.innerHTML=`
    <div class="stage" data-game="${g.id}" data-mode="loading">
      ${portable ? `<img class="poster" src="${g.cover}" alt="">` : poster(g)}
      <canvas id="world" aria-label="${g.title}, a 3D ${g.genre.toLowerCase()} game"></canvas>
      <div class="hudtop">
        <a class="round" id="leave" href="${portable ? home : "./games/" + g.id}" aria-label="Back">${icon("back")}</a>
        <div id="stats" hidden>
          <div><small>Score</small><b id="score">0</b></div>
          <div><small>${g.primaryLabel}</small><b id="primary"></b></div>
          <div><small>${g.secondaryLabel}</small><b id="secondary"></b></div>
        </div>
        <div class="tools">${portable?"":iconBtn("star","Favorite game","fav-game")}${iconBtn("mix","Bot Arena","arena")}${iconBtn("help","How to play","controls")}${canReport?iconBtn("flag","Report issue","report-issue"):""}${iconBtn("muted","Sound","audio")}${iconBtn("wide","Full screen","full")}${iconBtn("pause","Pause","pause")}</div>
      </div>
      <div id="fps-counter" hidden></div>
      <div id="progress" hidden><i></i></div>
      ${coop?.twoOnly ? '<div class="coop-rail">' : ""}
      <div id="rivals" hidden></div><div id="hint" hidden></div>
      ${coop?.twoOnly ? "</div>" : ""}
      <div id="overlay">${splash}</div>
      <div id="pad" hidden>
        ${g.id==="sunspire"||coop?'<button id="stick" aria-label="Move" data-input="stick"><i></i></button>':`<div class="steer"><button data-input="left" aria-label="Steer left">${icon("back",25)}</button><button data-input="right" aria-label="Steer right">${icon("next",25)}</button></div>`}
        <div class="pedals">
          ${g.throttle ? `<div class="throttle">
            <button data-input="up" aria-label="Accelerate">${icon("next",23)}</button>
            ${g.throttle==="both" ? '<button data-input="down" aria-label="Ease off">'+icon("next",23)+'</button>' : ""}
          </div>` : ""}
          <button data-input="alt">${g.alt}</button><button class="main-pedal" data-input="action">${g.action}</button>
        </div>
      </div>
    </div>`;

  const root=$(".stage"),canvas=$("#world"),overlay=$("#overlay"),pad=$("#pad");
  const fightHud = g.id === "ironveil" ? mountFightHud(root) : null;
  if (g.id === "ironveil") root.dataset.fighter = "1";
  const storage=store();
  const listener=new AbortController();
  if(!portable)backLink($("#leave"));
  const signal=listener.signal;
  const account=portable?null:createAccount(storage,window,signal);
  const favorites=portable?null:createFavorites(storage);
  const saves=checkpoints(storage,edition);
  // Your minutes and finished runs, kept on this device. A downloaded game keeps none.
  const clock=portable?null:playClock(storage,g.id,{signal});
  function played(score){
    const play=clock?.finish({level:difficulty,score});
    if(play)import("./friends.js").then(({createFriends})=>createFriends({storage,account}).share(play)).catch(()=>{});
  }
  const service=portable?null:arcadeService(location.origin,import.meta.env.VITE_ARCADE_SERVICE);
  const online=portable?null:connect(edition,storage,service,account);
  const roomsEnabled=online&&(!coop||coop.onlineLockstep===true);
  let invite;
  let saved=saves.resume(), log, rival, race, restoring=false;
  let lastBest=null,arena,arenaConfig,session,factory,customBuilt=false;
  // Games with their own lobby and matches export createLive(). It runs in mode
  // "live" beside the ranked run, which keeps scores, rooms and replays.
  let live=null,soloOptions;
  // Legacy custom renderers infer the divider from the canvas shape. Constrain
  // only their local split views, leaving shared, online and solo views full size.
  function fitSplit(local) {
    const layout=local && (g.id==="turbokart"||g.id==="mosslight") ? getSettings().splitLayout : "auto";
    if(layout==="auto")delete canvas.dataset.split;
    else canvas.dataset.split=layout;
  }
  function buildGame(settings={}){
    game?.dispose?.();
    stage.clear();
    const coopMode=settings.mode==="pvp"?"online2p":settings.mode==="local2p"?"local2p":"solo";
    fitSplit(coopMode==="local2p");
    customBuilt=coopMode!=="solo"||settings.mode==="botvbot";
    const options=coop && coopOptions(coop,{
      coopMode,localSlot:settings.localSlot,subMode:settings.subMode??picks.subMode,
      character:settings.character??picks.character,partner:settings.partner??settings.opponent??picks.partner,rumble:rumbleSlot,
      stageId:settings.stageId??settings.environment??picks.stage,
    });
    if(!customBuilt)soloOptions=options;
    game=factory.createGame({...stage,stage,seed,rumble:rumbleSlot,options:{
      difficulty,accent,...options,
      environment:options?.stageId??settings.environment,
      character:options?.character??settings.character,
      opponent:options?.partner??settings.opponent,
      mode:settings.mode,localSlot:options?.localSlot??settings.localSlot,
      map:settings.map, lobby:settings.lobby,
      get settings(){return getSettings()},
      get isTouch(){return input.device()==="touch"},
      isPhoneApp:phoneApp, device:input.device,
      getAudioSettings,onSettingsChange,audible,getAudioContext:audio.context,
    },
      reducedMotion:reduced,finish,sound:kind=>{if(!restoring){audio.sound(kind);feel(kind)}}});
  }
  function isTwoPlayer(){
    return Boolean(race?.pvp)||arenaConfig?.localMode==="local2p"||arenaConfig?.localMode==="botvbot";
  }
  function unavailable(){
    if(!disposed)toast("Couldn’t load this feature. Please try again.");
    return {};
  }
  async function openArena(){
    const {arenaPanel}=await import("./arena-panel.js").catch(unavailable);
    if(!arenaPanel)return;
    if(disposed||mode!=="ready"||sheet.open)return;
    arenaPanel(g,difficulty,config=>{
      if(!config.localMode&&(g.id==="sunspire"||coop))buildGame(config);
      startRun({config});
    },account);
  }
  const rivals=$("#rivals");
  let mode="loading",game,stage,disposed=false,pendingFrame=0,last=0,acc=0,highScore=best(storage,g,difficulty);
  const meter=frameMeter($("#fps-counter"));
  let showFps=getSettings().showFps;
  const chat=portable?null:chatShare(window, signal);
  if(chat)$(".hudtop a").style.visibility="hidden";
  const audio=createEffects({asyncOutput:g.id==="crumbcircuit"});
  function audible(){
    const mix=getAudioSettings();
    return mix.music>0||mix.sfx>0;
  }
  // The menu comes first: a press it uses must not also start a run. Block Zero's
  // lobby and matches read the controller themselves.
  let rested=-Infinity;
  createPadMenu({root:()=>mode==="ready"?root:overlay,signal,cycle:true,bars:".hudtop",
    enabled:()=>mode!=="play"&&mode!=="live"&&mode!=="loading"&&performance.now()-rested>SETTLE,
    first:()=>overlay.querySelector(".bright:enabled,#again:enabled"),
    leaveA:()=>!sheet.open&&(mode==="ready"||mode==="paused"||mode==="ended"&&!race?.together),onBack:padBack});
  const input=controls({pad,touch,playing:()=>mode==="play",begin,pause:togglePause,overlay:()=>sheet.open,signal,onDevice:paintPad,onPads:paintSeats,triggers:padTriggers(g)});
  let move;
  const deferred={defer:true,out:{}}, pair={p1:{},p2:{}};
  function rumbleSlot(slot,strong,weak,ms){
    if(restoring||mode!=="play"||(slot!==0&&slot!==1))return false;
    if(race?.pvp&&slot!==race.slot)return false;
    if(!race?.pvp&&arenaConfig?.localMode!=="local2p"&&slot!==0)return false;
    const index=input.padIndex(race?.pvp?0:slot);
    return index>=0&&rumblePad(index,strong,weak,ms);
  }
  function paintSeats(event){
    if(event)padNotice(event,toast,(slot,connected)=>{
      if(race?.pvp && slot===0)return race.slot;
      if(arenaConfig?.localMode==="local2p" && padCount()===(connected?1:0) && input.padIndex(1)===0)return 1;
      return slot;
    });
    if(!coop)return;
    const count=padCount();
    for(const pill of root.querySelectorAll("[data-seat]")){
      const slot=Number(pill.dataset.seat), index=input.padIndex(slot);
      const connected=index>=0&&index<count;
      pill.dataset.connected=String(connected);
      const keys=slot?"Arrows + N/M":"WASD + F/G";
      const pad=connected?"Pad "+(index+1):slot===0&&input.device()==="touch"?"Touch":"Keys";
      pill.textContent="P"+(slot+1)+" · "+(pill.closest(".coop-rail")||pad==="Touch"?pad:(connected?pad+" / ":"")+keys);
      pill.title=keys;
    }
  }
  function feel(kind){
    if(!rumble[kind]||input.device()!=="gamepad")return;
    rumbleSlot(race?.pvp?race.slot:0,...rumble[kind]);
    if(arenaConfig?.localMode==="local2p")rumbleSlot(1,...rumble[kind]);
  }
  function padBack(){
    if(mode==="paused")begin();
    else if(mode==="ended")$("#modes")?.click();
    else if(!chat)$("#leave").click();
  }
  // Button names appear once a controller is in use, and leave with it.
  function paintPad(){
    if(root.dataset.device!==input.device()){
      root.dataset.device=input.device();
      if(coop)paintSeats();
    }
    if(overlay.hidden)return;
    overlay.querySelector(".pad-hint")?.remove();
    const card=overlay.querySelector(".launch>div,.result");
    if(!card||mode==="unavailable"||input.device()!=="gamepad")return;
    const line=document.createElement("div");
    line.className="pad-hint";
    const hints=mode==="ready"?[[["a"],"Start"],...padControls(g).slice(0,-1)]
      :mode==="paused"?[[["move"],"Choose"],[["a"],"Select"],[["start"],"Resume"]]
      :[[["move"],"Choose"],[["a"],race?.together?"Select":"Play again"],[["b"],"Menu"]];
    line.innerHTML=padHint([...hints,[["lb","rb"],"Cycle controls"]],input.family());
    card.append(line);
  }
  const fields=Object.fromEntries(["score","primary","secondary","hint","progress","stats","pause","controls"].map(k=>[k,$("#"+k)]));
  const bar=$("#progress i");
  const set=(element,value)=>{if(element.textContent!==value)element.textContent=value};
  let shownScore,shownProgress,sidebarAt=0;
  const raceLine=document.createElement("span"),sync=document.createElement("span");
  sync.className="sync";
  sync.title="Round trip to the room server";
  function updateHud(now=performance.now()){
    const status=game.status();
    if(shownScore!==status.score){
      shownScore=status.score;
      set(fields.score,points(shownScore));
    }
    set(fields.primary,String(status.primary));
    set(fields.secondary,String(status.secondary));
    set(fields.hint,status.hint||"");
    const hideHint=!status.hint;
    if(fields.hint.hidden!==hideHint)fields.hint.hidden=hideHint;
    // The widest progress track is 246 CSS pixels. Skip sub-pixel churn.
    const progress=Math.round(Math.max(0,Math.min(1,status.progress))*1000);
    if(shownProgress!==progress){
      shownProgress=progress;
      bar.style.transform="scaleX("+progress/1000+")";
    }
    fightHud?.update(game.fightHud?.(), mode==="play");
    // Score comparisons and RTT change much less often than the simulation.
    if(now<sidebarAt || (!race&&!arena&&!rival))return;
    sidebarAt=now+100;
    if(race)race.send(status, log);
    if(arena)set(rivals,arena.snapshot().slice(1).map(p=>p.name+' '+points(p.score)).join(' · '));
    if(race){
      set(raceLine,race.line());
      if(race.pvp){
        const waiting=race.lockstep.stalled,hideSync=!race.together;
        if(sync.hidden!==hideSync)sync.hidden=hideSync;
        if(sync.hasAttribute("data-waiting")!==waiting)sync.toggleAttribute("data-waiting",waiting);
        set(sync,syncLabel(race.rtt,waiting));
      }
    }
    else if(rival){
      const r=rival.snapshot();
      set(rivals,(rival.source==="best"?"Best replay":"Pace bot")+"  "+points(r.score)+(r.finished?" ✓":""));
    }
  }
  function state(next){
    if(mode==="play"&&next!=="play")rested=performance.now();
    meter.reset(showFps&&(next==="play"||next==="live"),next==="paused"||mode==="paused");
    mode=next;
    root.dataset.mode=next;
    const playing=mode==="play";
    clock?.active(playing);
    reportPlay(chat,mode,{spectator:arenaConfig?.localMode==="botvbot" || race?.spectate,
      disconnected:race?.disconnected,hidden:document.hidden});
    input.clear();
    overlay.hidden=playing||mode==="live";
    pad.hidden=fields.stats.hidden=fields.progress.hidden=!playing;
    fields.pause.hidden=!playing&&mode!=="live";
    $("#arena").hidden=mode!=="ready";
    fields.controls.hidden=playing||mode==="loading";
    fields.hint.hidden=true;
    rivals.hidden=!playing||(!rival&&!race&&!arena&&arenaConfig?.localMode!=="local2p");
    shownScore=undefined;
    sidebarAt=0;
    if(!playing)fightHud?.update(null,false);
    overlay.replaceChildren();
    last=0;
    acc=0;
    waitingForPeer=false;
  }
  function shareRun(score){
    const path=playLink(g,{...edition,target:score||target});
    return share(portable?new URL(path,home).href:path,g.title,score?"Can you beat "+points(score)+" in "+g.title+"?":g.objective);
  }
  function bindRemix(){
    const button=$("#edit");
    if(!button)return;
    if(portable){
      button.textContent="Play online";
      button.onclick=()=>location.assign(new URL(playLink(g,edition,true),home));
      return;
    }
    button.onclick=async()=>{
      if(button.disabled)return;
      button.disabled=true;
      try{
        const {remix}=await import("./gallery.js");
        if(!disposed&&button.isConnected&&!sheet.open)remix(g,edition,chat,account);
      }catch{
        if(!disposed&&button.isConnected)toast("Remix couldn’t open. Try again.");
      }finally{button.disabled=false}
    };
  }
  const seatPills='<div class="coop-seats" role="status"><span data-seat="0"></span><span data-seat="1"></span></div>';
  function showIntro(){
    invite=roomsEnabled?fromInvite(location.hash):null;
    saved=saves.resume();
    state("ready");
    const intro=saved?"Continue your "+points(saved.score)+"-point run on this device.":target?"Score more than "+points(target)+" to win this challenge.":g.objective;
    overlay.innerHTML=`<div class="launch">
      <div><div class="eyeline"><i style="background:${accent}"></i>${pretty(difficulty)} ${highScore?'<span>Best '+points(highScore)+'</span>':''}</div>
      <h1>${g.id==="blockzero"?logo():g.title}</h1><p>${intro}</p>${picker(coop)}</div>
      <div class="launch-menu">
        <div class="launch-actions"><button class="button bright" id="start">${action("play",online&&invite?(coop?"Join match":"Join race"):saved?"Continue":target?"Take challenge":"Play solo")}</button>${iconBtn("share","Share game","send-game")}</div>
        <div class="race-links">
          ${live?'<button id="full-game">Lobby and matches</button>':''}
          ${saved||invite?'<button id="fresh">'+(invite&&saved?'Continue save':'Solo run')+'</button>':''}
          ${coop?'<button id="local-2p">'+esc(coop.localLabel??"2P Local")+'</button>':''}
          <button id="settings">Settings</button>
          <button id="bot">Race a bot</button>
          ${roomsEnabled&&!invite?'<button id="friends">'+(coop?esc(coop.onlineLabel??"Play Co-Op Online"):'Play together')+'</button>':''}
          ${online?'<button id="scores">Leaderboard</button>':''}
        </div>
        ${coop?seatPills:""}
      </div></div>`;
    paintPad();
    if(coop){
      paintSeats();
      const paintPicks=bindPicker(overlay,(field,value)=>{
        if(picks[field]===value)return;
        if(field==="character"){
          picks.characterChosen=true;
          if(picks.partner===value)picks.partner=picks.character;
        }
        if(coop.distinctCharacters&&field==="partner"&&value===picks.character)picks.character=picks.partner;
        picks[field]=value;
        paintPicks(picks);
        buildGame();
        game.reset();
        game.render(0,"ready");
        stage.draw();
      });
      paintPicks(picks);
    }
    if($("#full-game"))$("#full-game").onclick=openLive;
    $("#send-game").onclick=()=>shareRun();
    $("#settings").onclick=openSettings;
    $("#start").onclick=begin;
    $("#bot").onclick=()=>startRun({bot:true});
    if($("#local-2p"))$("#local-2p").onclick=()=>startRun({config:{
      gameId:g.id,difficulty,localMode:"local2p",subMode:picks.subMode,
      character:picks.character,environment:picks.stage,opponent:coopOptions(coop,picks).partner,
    }});
    if($("#fresh"))$("#fresh").onclick=()=>startRun(invite&&saved?{resume:saved}:{});
    if($("#friends"))$("#friends").onclick=()=>openRoom(null);
    if($("#scores"))$("#scores").onclick=showScores;
  }
  function openLive(){
    if(disposed||!live)return;
    race?.stop();race=null;rival=null;
    game.hideHud?.();
    state("live");
    live.open();
    schedule();
  }
  async function showScores(){
    const {leaderboard}=await import("./social.js").catch(unavailable);
    if(!leaderboard)return;
    if(disposed||sheet.open||mode==="play")return;
    const bestRun=saves.top();
    leaderboard(edition,online,lastBest&&(!bestRun||lastBest.score>bestRun.score)?lastBest:bestRun);
  }
  async function openRoom(token,joinOnly=false){
    audio.unlock();
    const {lobby}=await import("./social.js").catch(unavailable);
    if(!lobby){party?.failed();return}
    if(disposed||mode!=="ready"||sheet.open)return;
    lobby(edition,online,token,room=>startRun({room}),audio.unlock,chat,picks,room=>{
      // Build and compile the selected course during the countdown. Both
      // devices can then start ticking without waiting for a new scene.
      buildRoom(room);
      game.reset();
      game.render(0,"ready");
      stage.draw();
      preparedRoom=room;
    },party,joinOnly);
  }
  window.addEventListener("hashchange",()=>{
    if(!roomsEnabled||mode!=="ready"||fromInvite(location.hash)===invite)return;
    if(sheet.open)sheet.close();
    showIntro();
  },{signal});
  function snapshot(){
    if(!log||race||restoring||mode!=="play"||isTwoPlayer())return "empty";
    return saves.save(log,!!rival);
  }
  function begin(){
    if(!game||sheet.open||disposed||mode==="play"||mode==="live")return;
    if(mode==="ready"&&invite&&online){openRoom(invite);return}
    if(mode==="ended"&&race?.together){race.rematch();return}
    if(mode==="paused")activate();
    else startRun(mode==="ready"&&saved?{resume:saved}:{bot:!!rival&&!race,config:arenaConfig});
  }
  let createArena,createRival,starting=0,preparedRoom;
  function buildRoom(room){
    buildGame({mode:"pvp",localSlot:room.slot,subMode:room.subMode,character:room.picks?.[0],
      partner:room.picks?.[1],environment:room.stage});
  }
  async function startRun({resume,bot=false,room,config}){
    const attempt=++starting;
    try{
      if(config && !config.localMode && !createArena)({createArena}=await import("./bot-arena.js"));
      if((bot||resume?.bot) && !createRival)({createRival}=await import("./rival.js"));
    }catch{unavailable();return}
    if(disposed||attempt!==starting)return;
    // A guest may still be looking at the leaderboard when the host restarts.
    if(room && race===room && sheet.open)sheet.close();
    if(!game||disposed||sheet.open)return;
    if(race!==room)race?.stop();
    race=room;
    arenaConfig=config;
    session=null;
    if(race?.pvp){
      if(preparedRoom!==race)buildRoom(race);
      preparedRoom=null;
    }
    else if(config?.localMode)buildGame({...config,mode:config.localMode});
    else if(resume && coop?.twoOnly){
      const restored=coopOptions(coop,resume.log.picks);
      Object.assign(picks,{stage:restored.stageId,character:restored.character,partner:restored.partner,subMode:restored.subMode});
      // Playback resets the simulation. Keep the warm scene only if every
      // normalized pick still matches and the player is coming from solo.
      if(!reuseCircuit||customBuilt||Object.keys(restored).some(key=>restored[key]!==soloOptions?.[key]))buildGame(restored);
    }else if(customBuilt)buildGame();
    input.setSplit2p(config?.localMode==="local2p");
    move=liveMoves(g.id,input);
    rivals.innerHTML=config?.localMode==="local2p"?seatPills:"";
    if(race){
      rivals.append(raceLine);
      if(race.pvp)rivals.append(sync);
    }
    paintSeats();
    log=resume?.log??createReplay(g.id,difficulty,soloOptions);
    arena=config&&!config.localMode?createArena({...config,picks:log.picks,mode:"human-vs-bots"}):null;
    rival=(!isTwoPlayer()&&(bot||resume?.bot))?createRival(g.id,difficulty,{bestReplay:saves.top()?.log,picks:log.picks}):null;
    if(resume&&!isTwoPlayer()){
      restoring=true;
      try{
        playback(log,game);
        if(rival)for(let i=0;i<log.ticks;i++)rival.step();
      }finally{restoring=false}
    }else game.reset();
    clock?.start();
    if(!race&&!isTwoPlayer())saved=null;
    activate();
  }
  function activate(){
    audio.unlock();
    document.activeElement?.blur();
    state("play");
    if (chat?.hidden || document.hidden) { pause(); return; }
    updateHud();
    schedule();
  }
  function pause(){
    if(mode==="live"){live.pause(true);return}
    if(mode!=="play")return;
    const save=snapshot();
    state("paused");
    const note=race?"The room clock keeps running. Restart leaves the room.":save==="saved"?"Saved on this device.":save==="changed"?"Another tab has a newer save. This run stays in this tab.":save==="unavailable"?"Auto-save is unavailable in this browser.":"";
    overlay.innerHTML=`<div class="result">
      <div class="kicker">${g.title} · ${pretty(difficulty)}</div><h2>Paused</h2><p>${points(game.status().score)} points so far</p><small class="save-note">${note}</small>
      <div class="actions"><button id="resume" class="button bright">${action("play","Resume")}</button>
      <button id="again" class="button glass">${action("replay","Restart")}</button>
      ${canReport?iconBtn("flag","Report issue","report-paused"):""}</div>
      <div class="actions"><button id="settings" class="button text">Settings</button><button id="challenge" class="button text">${race?.canWatch()?"Share watch link":"Share game"}</button>${!race&&!portable?'<button id="edit" class="button text">Remix</button>':""}${chat?"":'<a href="'+home+'" class="button text">Exit to arcade</a>'}</div></div>`;
    bindRemix();
    paintPad();
    $("#settings").onclick=openSettings;
    $("#resume").onclick=begin;
    if(canReport)$("#report-paused").onclick=reportIssue;
    $("#again").onclick=()=>startRun({bot:!!rival&&!race,config:arenaConfig});
    $("#challenge").onclick=()=>race?.canWatch()?race.inviteViewer():shareRun();
  }
  function openSettings(){
    let unbind;
    modal("Settings",settingsPanel(),g.title,()=>unbind?.());
    unbind=bindSettings($(".arcade-settings"),()=>sheet.close());
  }
  function togglePause(){
    if(mode==="live")return;
    if(mode==="paused")begin();else pause();
  }
  async function reportIssue(){
    const ui=await import("./report-ui.js").catch(unavailable);
    if(!ui.openQuickReport||!root.isConnected||sheet.open)return;
    const running=mode==="play", match=mode==="live"&&live.state==="match";
    const runMode=race?"online2p":arenaConfig?.localMode??(arena?"arena":rival?"bot":"solo");
    const context={mode:running||mode==="paused"||mode==="ended"?runMode:mode,difficulty,fps:meter.fps};
    await ui.openQuickReport({game:g.id,title:g.title,source:"ingame",service,storage,context,
      onOpen(){if(running||match)pause()},
      onClose(){
        if(disposed||document.hidden||chat?.hidden||sheet.open)return;
        if(running&&mode==="paused")begin();
        if(match&&mode==="live"&&live.state==="paused")live.resume();
      },
    });
  }
  function finish({score,title,detail,winner,scores}){
    if(mode!=="play"||restoring)return;
    const custom=isTwoPlayer();
    if(race?.pvp)race.finishPvp({score,winner,scores});
    else if(race)race.finish(log);
    else if(!custom)saves.clear();
    if(!custom){
      saves.remember(log,score);
      if(score>0&&(!lastBest||score>lastBest.score))lastBest={log,score};
    }
    let versus="";
    if(rival){
      for(let i=0;i<MAX_TICKS&&!rival.snapshot().finished;i++)rival.step();
      const rivalScore=rival.snapshot().score;
      versus=(rival.source==="best"?"Best replay":"Pace bot")+" · "+points(rivalScore)+" · "+(score>rivalScore?"You win":score===rivalScore?"Draw":"Try to beat it");
    }
    const improved=!custom&&score>highScore;
    if(!custom)highScore=Math.max(score,highScore,best(storage,g,difficulty,score));
    state("ended");
    played(custom?0:score);
    set(fields.score,points(score));
    const checkpoint = race ? saves.resume() : null;
    let caption=target?(score>target?"Challenge won":"Target "+points(target)):improved?"New personal best":"Personal best "+points(highScore);
    if(custom){
      const team=(race?.subMode??arenaConfig?.subMode??coop?.subMode)==="coop";
      if(team)caption=race?"Online Co-Op":"Local Co-Op";
      else if(race)caption="Live 1v1 Head-to-Head";
      else caption=arenaConfig.localMode==="local2p"?"Local 2P Versus · P1 WASD+F/G · P2 Arrows+N/M":"Bot vs Bot Exhibition";
    }
    overlay.innerHTML=`<div class="result" role="status">
      <div class="kicker">${g.title} · ${pretty(difficulty)}</div><h2></h2>
      <strong>${points(score)}</strong><div class="best">${caption}</div><p></p>
      ${online&&!custom&&score>0?'<small class="save-note" id="score-sync" role="status"></small>':''}
      ${!portable&&!chat&&account&&!account.isSignedIn()?'<small class="save-note"><a id="score-connect" class="inline-link" href="'+account.signInHref()+'">Sign in with BotBento</a> to sync scores &amp; favorites across devices</small>':''}
      ${versus?'<small class="save-note">'+versus+'</small>':''}
      ${race?'<section class="room-result"><b>'+(race.pvp?'Match result':'Room standings')+'</b><small id="race-summary" role="status"></small></section>':''}
      ${race?.together&&race.host?`<div class="actions" id="rematch-actions">
        <button id="rematch" class="button bright" disabled>${action("replay","Play again together")}</button>
        ${coop.stages.length>1?'<button id="next-stage" class="button glass" disabled>Next stage</button>':""}
      </div>`:""}
      <div class="actions"><button id="again" class="button ${race?.together?"soft":"bright"}">${action("replay",race?(checkpoint?"Continue solo":"Play solo"):"Play again")}</button><button id="challenge" class="button glass">${action("share",score?"Challenge":"Share game")}</button></div>
      <div class="actions">${online?'<button id="scores" class="button text">Leaderboard</button>':''}<button id="edit" class="button text">Remix</button>${custom?'':'<button class="button text" id="recording">Replay</button>'}<button id="modes" class="button text">Menu</button></div>
    </div>`;
    connectLink($("#score-connect"), account, toast);
    if(race)race.refreshResult();
    if($("#rematch"))$("#rematch").onclick=()=>race.rematch();
    if($("#next-stage")){
      const next=coop.stages[(coop.stages.findIndex(s=>s.id===race.stage)+1)%coop.stages.length];
      $("#next-stage").textContent="Next stage · "+(next.name??next.label??next.id);
      $("#next-stage").onclick=()=>race.rematch(next.id);
    }
    if($("#scores"))$("#scores").onclick=showScores;
    if($("#recording"))$("#recording").onclick=async()=>{
      const modules=await Promise.all([import("./arena-panel.js"),import("./bot-arena.js")]).catch(()=>null);
      if(!modules){unavailable();return}
      const [{inspectSession},{createArena}]=modules;
      if(disposed||mode!=="ended")return;
      if(!session){
        const match=arena??createArena({gameId:g.id,difficulty,picks:log.picks,bots:[],mode:"human-vs-bots"});
        if(!arena)playback(log,{reset(){},update(_,move){match.step(move)},status(){}});
        for(let i=0;i<MAX_TICKS&&!match.finished();i++)match.step();
        session=match.finalize();
      }
      await inspectSession(session);
    };
    $("#modes").onclick=()=>{
      input.setSplit2p(false);
      if((arenaConfig||race?.pvp)&&(g.id==="sunspire"||coop))buildGame();
      rivals.replaceChildren();
      arena=arenaConfig=null;race?.stop();race=null;rival=null;saved=saves.resume();game.reset();showIntro();schedule()};
    set($(".result h2"),race&&!race.pvp?"Race complete":title);
    set($(".result p"),race&&g.id==="ionwake"?"Against course rivals · "+title+" · "+detail:detail);
    $("#again").onclick=()=>checkpoint?startRun({resume:checkpoint}):arenaConfig?.localMode?startRun({config:arenaConfig}):race?startRun({}):begin();
    $("#challenge").onclick=()=>shareRun(score);
    bindRemix();
    paintPad();
    const syncNote=$("#score-sync");
    if(online&&!custom&&score>0&&syncNote){
      const runLog=log;
      set(syncNote,"Saving score…");
      submitAutomaticScore({online,storage,log:runLog,score,improved,race:Boolean(race),account}).then(savedRank=>{
        if(disposed||!syncNote.isConnected)return;
        if(savedRank)set(syncNote,savedRank.text);
        else set(syncNote,"Personal best "+points(highScore)+" saved");
      }).catch(()=>{
        if(!disposed&&syncNote.isConnected)set(syncNote,"Saved locally · Open Leaderboard to retry");
      });
    }
  }
  function soundLabel(){
    const b=$("#audio");
    b.title=!getSettings().muted?"Mute":"Turn on sound";
    b.setAttribute("aria-label",b.title);
    b.innerHTML=icon(!getSettings().muted?"sound":"muted");
  }
  function help(){
    modal("How to play",instructions(g,input.device()==="gamepad"?input.family():"")+'<button class="button bright" id="got-it">'+action("check","Got it")+'</button>',g.title);
    $("#got-it").onclick=()=>sheet.close();
    if(!portable&&!chat)offerFiles(g,{difficulty,accent});
  }
  function stop(){
    if(disposed)return;
    snapshot();
    race?.stop();
    disposed=true;
    listener.abort();
    cancelAnimationFrame(pendingFrame);
    observer.disconnect();
    live?.dispose();
    fightHud?.destroy();
    game?.dispose?.();
    stage?.dispose();
    audio.dispose();
  }
  function fail(){
    stop();
    if(party){party.failed();return}
    state("unavailable");
    overlay.innerHTML='<div class="result">'+brand+'<h2>3D is unavailable</h2><p>Try reloading in a browser with WebGL 2 and hardware acceleration enabled.</p><div class="actions"><button class="button bright" id="reload">Reload</button><a href="'+home+'" class="button glass">Back to arcade</a></div></div>';
    $("#reload").onclick=()=>location.reload();
  }
  function redrawSurface(){
    if(!game||disposed)return;
    stage.resize();
    if(mode==="live")live.frame(0);else game.render(0,mode);
    stage.draw();
  }
  const observer=new ResizeObserver(redrawSurface);
  const density=watchDensity(redrawSurface);
  signal.addEventListener("abort",density.dispose,{once:true});
  let waitingForPeer=false;
  function schedule(){
    if(!pendingFrame&&!disposed&&!document.hidden&&!chat?.hidden)pendingFrame=requestAnimationFrame(frame);
  }
  function frame(now){
    pendingFrame=0;
    if(disposed||document.hidden||chat?.hidden||!game||mode==="paused")return;
    density.check(now);
    if((canReport||showFps)&&last&&(mode==="play"||mode==="live"&&live.playing))meter.sample(now-last);
    if(mode==="live"){
      const step=last?Math.min(.1,(now-last)/1000):0;
      last=now;
      if(live.playing)stage.adapt(step);
      live.frame(step);
      // The loading card is DOM-only. Avoid drawing the outgoing lobby or
      // submitting hidden world frames while the match shaders compile.
      if (live.state!=="loading") stage.draw();
      schedule();
      return;
    }
    const playing=mode==="play";
    if(!playing&&mode!=="ready")return;
    if(!playing&&sheet.open){schedule();return}
    const dt=last?Math.max(0,Math.min(.1,(now-last)/1000)):0;
    last=now;
    if(playing){
      acc+=dt;
      const advanced=acc+1e-9>=1/60;
      while(acc+1e-9>=1/60&&mode==="play") {
        acc=Math.max(0,acc-1/60);
        if(race?.pvp&&race.lockstep){
          if(race.lockstep.canPush())race.lockstep.pushLocal(move(game),deferred);
          let steps=0;
          while(steps<4&&mode==="play"&&race.lockstep.tickDue){
            const synced=race.lockstep.takeTick(pair);
            if(!synced)break;
            game.update(1/60,synced.p1,synced.p2);
            steps++;
          }
          waitingForPeer=steps===0;
        } else if(arenaConfig?.localMode==="local2p"){
          game.update(1/60,move(game),move(game,1));
        } else if(arenaConfig?.localMode==="botvbot"&&game.botPolicy){
          const b1=game.botPolicy(0,arenaConfig.bots?.[0]);
          const b2=game.botPolicy(1,arenaConfig.bots?.[1]);
          game.update(1/60,b1,b2);
        } else {
          rival?.step();
          const taken=record(log,move(game));
          arena?.step(taken);
          game.update(1/60,taken);
          if(mode==="play"&&log.ticks%300===0)snapshot();
        }
      }
      if(mode==="play"&&race?.pvp&&race.lockstep)race.lockstep.flushIfReady();
      if(advanced&&mode==="play")updateHud(now);
    }
    if (playing) stage.adapt(dt);
    game.render(Math.min(.067,dt),mode,mode==="play"&&!waitingForPeer ? Math.min(1,acc*60) : 1);
    stage.draw();
    if(mode==="play"||mode==="ready"&&!reduced)schedule();
  }
  state("loading");
  overlay.innerHTML=splash;
  const favBtn=$("#fav-game");
  function favLabel(){
    if(!favBtn||!favorites)return;
    const saved=favorites.has("game:"+g.id);
    favBtn.classList.toggle("saved",saved);
    favBtn.title=saved?"Remove from favorites":"Add to favorites";
    favBtn.setAttribute("aria-label",favBtn.title);
    favBtn.setAttribute("aria-pressed",String(saved));
    favBtn.innerHTML=icon(saved?"starFill":"star");
  }
  account?.onFavorites((favs,connected)=>{ if(favorites?.setAccount(connected?favs:null)) favLabel(); });
  if(favBtn&&favorites){
    favLabel();
    favBtn.onclick=()=>{
      const saved=favorites.toggle("game:"+g.id);
      favLabel();
      const version=account?.identityVersion();
      account?.syncFavorite("game:"+g.id,saved).then(({synced})=>{
        if(!synced&&account?.isSignedIn()&&version===account.identityVersion()&&favorites.has("game:"+g.id)===saved){
          toast("Favorites couldn't sync. Check your connection.");
        }
      });
      toast(saved?"Added to favorites":"Removed from favorites");
    };
  }
  soundLabel();
  $("#audio").onclick=()=>updateSettings({muted:!getSettings().muted});
  const unsubscribe=onSettingsChange((next,previous)=>{
    if(next.muted!==previous.muted)soundLabel();
    if(next.showFps!==previous.showFps){
      showFps=next.showFps;
      meter.reset(showFps&&(mode==="play"||mode==="live"),true);
    }
    if(next.splitLayout!==previous.splitLayout)fitSplit(arenaConfig?.localMode==="local2p");
    live?.mute();
  });
  signal.addEventListener("abort",unsubscribe,{once:true});
  $("#controls").onclick=help;
  $("#pause").onclick=pause;
  if(canReport){
    $("#report-issue").onclick=reportIssue;
    // The live lobby handles keys on window in capture phase, including
    // Tab, Escape and arrows. Let the native dialog own those keys instead.
    window.addEventListener("keydown",event=>{
      if(mode==="live"&&sheet.open&&!event.metaKey&&!event.ctrlKey&&sheet.querySelector(".quick-report"))event.stopImmediatePropagation();
    },{capture:true,signal});
  }
  const full=$("#full");
  full.hidden=(!document.fullscreenEnabled || (!!chat && g.id!=="blockzero"));
  const fullscreen=fullscreenControls(document,window,full,signal,()=>stage?.resize(),()=>mode==="live",
    ()=>toast("Fullscreen is unavailable in this view."));
  chat?.onVisibility(visible=>{
    if(!visible){pause();cancelAnimationFrame(pendingFrame);pendingFrame=0}
    else if(mode==="ready"||mode==="live"){last=0;schedule()}
  });
  window.addEventListener("blur",pause,{signal});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden)pause();
    else if(mode==="ready"||mode==="live"){last=0;schedule()}
  },{signal});
  window.addEventListener("pagehide",e=>{if(e.persisted)pause();else stop()},{signal});
  if(party) {
    if(party.signal.aborted){stop();return}
    party.signal.addEventListener("abort",stop,{once:true});
    $("#leave").hidden=true;
  }
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fail()},{signal});
  try{
    const quality=getSettings().quality;
    const lobby=Boolean(g.id==="blockzero"&&entry.mode==="menu"&&!target&&!invite&&!new URLSearchParams(location.search).has("arena"));
    const loading=loadGame(g.id,lobby);
    if(!document.hidden)audio.prepare();
    // Block Zero resolves MSAA in its HDR target before the fullscreen grade.
    stage=createStage(canvas,quality,g.id==="blockzero"?false:undefined);
    factory=await loading;
    if(disposed)return;
    live=factory.createLive?.({root,canvas,stage,account,storage,game:()=>game,rebuild:buildGame,reducedMotion:reduced,playing:on=>{clock?.active(on);chat?.playing?.(on)},fullscreen,
      audible,ranked(){game.reset();showIntro();schedule()}})??null;
    if(reuseCircuit&&saved&&!party&&!location.hash&&!target){
      const {stage,character,partner,subMode}=coopOptions(coop,saved.log.picks);
      Object.assign(picks,{stage,character,partner,subMode});
    }
    buildGame({lobby});
    $("#arena").onclick=openArena;
    if(party){
      if(lobby) {
        observer.observe(canvas);
        openLive();
        await live.connect({mode:"tdm",map:"testsite",waitForParty:party.loaded});
        if(!disposed&&!live.session)party.failed();
        return;
      }
      const launch=await party.loaded();
      if(disposed||!launch)return;
      observer.observe(canvas);
      if(online) {
        game.reset();
        showIntro();
        await openRoom(launch.room);
        schedule();
      } else party.failed();
      return;
    }
    if(lobby){observer.observe(canvas);openLive();return}
    game.reset();game.render(0,"ready");stage.draw();observer.observe(canvas);
    showIntro();
    if(live&&entry.mode==="menu"&&!target&&!invite&&!new URLSearchParams(location.search).has("arena"))openLive();
    if(entry.mode==="menu"&&new URLSearchParams(location.search).get("arena")==="1")openArena();
    if (entry.mode === "solo") begin();
    if (coop && entry.mode === "menu" && location.hash === "#local2p") $("#local-2p").click();
    if (entry.mode === "host" || entry.mode === "join") {
      if (roomsEnabled) openRoom(entry.mode === "join" ? entry.key : null, Boolean(coop && entry.mode === "join"));
      else toast("Multiplayer is unavailable here. You can play solo.");
    }
    schedule();
  }catch(error){console.error(error);fail()}
}
