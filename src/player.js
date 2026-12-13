import "./play.css";
import { best, playLink, pretty, points, seed } from "./catalog.js";
import { app, sheet, icon, iconBtn, action, reduced, modal, brand, instructions, $, toast, share, store } from "./ui.js";
import { controls, makeAudio } from "./controls.js";
import { createStage, loadGame } from "./scene.js";

export async function run(edition){
  const {game:g,difficulty,accent,target}=edition;
  document.title=g.title+" · BotBento Arcade";
  document.body.className="game";
  app.innerHTML=`
    <div class="stage" data-mode="loading">
      <img class="poster" src="${g.cover}" alt="">
      <canvas id="world" aria-label="${g.title}, a 3D ${g.genre.toLowerCase()} game"></canvas>
      <div class="hudtop">
        <a class="round" href="./" aria-label="Back to arcade">${icon("back")}</a>
        <div id="stats" hidden>
          <div><small>Score</small><b id="score">0</b></div>
          <div><small>${g.primaryLabel}</small><b id="primary"></b></div>
          <div><small>${g.secondaryLabel}</small><b id="secondary"></b></div>
        </div>
        <div class="tools">${iconBtn("help","How to play","controls")}${iconBtn("muted","Sound","audio")}${iconBtn("wide","Full screen","full")}${iconBtn("pause","Pause","pause")}</div>
      </div>
      <div id="progress" hidden><i></i></div><div id="hint" hidden></div>
      <div id="overlay"><div class="loading" role="status">Loading ${g.title}…</div></div>
      <div id="pad" hidden>
        <div class="steer"><button data-input="left" aria-label="Steer left">${icon("back",25)}</button><button data-input="right" aria-label="Steer right">${icon("next",25)}</button></div>
        <div class="pedals"><button data-input="alt">${g.alt}</button><button class="main-pedal" data-input="action">${g.action}</button></div>
      </div>
    </div>`;

  const root=$(".stage"),canvas=$("#world"),overlay=$("#overlay"),pad=$("#pad");
  const storage=store();
  let mode="loading",game,stage,disposed=false,pendingFrame=0,last=0,acc=0,highScore=best(storage,g,difficulty);
  const listener=new AbortController();
  const signal=listener.signal;
  const audio=makeAudio(storage);
  const input=controls({pad,playing:()=>mode==="play",begin,pause:togglePause,overlay:()=>sheet.open,signal});
  const fields=Object.fromEntries(["score","primary","secondary","hint","progress","stats","pause","controls"].map(k=>[k,$("#"+k)]));
  const bar=$("#progress i");
  const set=(element,value)=>{if(element.textContent!==value)element.textContent=value};
  function updateHud(){
    const status=game.status();
    set(fields.score,points(status.score));
    set(fields.primary,status.primary);
    set(fields.secondary,status.secondary);
    set(fields.hint,status.hint||"");
    fields.hint.hidden=mode!=="play"||!status.hint;
    bar.style.transform="scaleX("+Math.max(0,Math.min(1,status.progress))+")";
  }
  function state(next){
    mode=next;
    root.dataset.mode=next;
    const playing=mode==="play";
    input.clear();
    overlay.hidden=playing;
    fields.pause.hidden=pad.hidden=fields.stats.hidden=fields.progress.hidden=!playing;
    fields.controls.hidden=playing||mode==="loading";
    fields.hint.hidden=true;
    overlay.replaceChildren();
    last=0;
    acc=0;
  }
  function shareRun(score){
    const path=playLink(g,{...edition,target:score||target});
    return share(path,g.title,score?"Can you beat "+points(score)+" in "+g.title+"?":g.objective);
  }
  function showIntro(){
    state("ready");
    overlay.innerHTML=`<div class="launch">
      <div><div class="eyeline"><i style="background:${accent}"></i>${pretty(difficulty)} ${highScore?'<span>Best '+points(highScore)+'</span>':''}</div>
      <h1>${g.title}</h1><p>${target?"Score more than "+points(target)+" to win this challenge.":g.objective}</p></div>
      <div class="launch-actions"><button class="button bright" id="start">${action("play",target?"Take challenge":"Start game")}</button>${iconBtn("share","Share game","send-game")}</div></div>`;
    $("#send-game").onclick=()=>shareRun();
    $("#start").onclick=begin;
  }
  function begin(){
    if(!game||sheet.open||disposed||mode==="play")return;
    if(mode!=="paused")game.reset();
    audio.unlock();
    document.activeElement?.blur();
    state("play");
    updateHud();
    schedule();
  }
  function pause(){
    if(mode!=="play")return;
    state("paused");
    overlay.innerHTML=`<div class="result">
      <div class="kicker">${g.title} · ${pretty(difficulty)}</div><h2>Paused</h2><p>${points(game.status().score)} points so far</p>
      <div class="actions"><button id="resume" class="button bright">${action("play","Resume")}</button>
      <button id="again" class="button glass">${action("replay","Restart")}</button></div>
      <div class="actions"><button id="challenge" class="button text">Share game</button><a href="./" class="button text">Exit to arcade</a></div></div>`;
    $("#resume").onclick=begin;
    $("#again").onclick=()=>{game.reset();begin()};
    $("#challenge").onclick=()=>shareRun();
  }
  function togglePause(){
    if(mode==="paused")begin();else pause();
  }
  function finish({score,title,detail}){
    if(mode!=="play")return;
    const improved=score>highScore;
    highScore=Math.max(score,highScore,best(storage,g,difficulty,score));
    state("ended");
    const caption=target?(score>target?"Challenge won":"Target "+points(target)):improved?"New personal best":"Personal best "+points(highScore);
    overlay.innerHTML=`<div class="result" role="status">
      <div class="kicker">${g.title} · ${pretty(difficulty)}</div><h2></h2>
      <strong>${points(score)}</strong><div class="best">${caption}</div><p></p>
      <div class="actions"><button id="again" class="button bright">${action("replay","Play again")}</button><button id="challenge" class="button glass">${action("share",score?"Challenge":"Share game")}</button></div>
      <div class="actions"><button id="edit" class="button text">Remix</button><a href="./" class="button text">More games</a></div>
    </div>`;
    set($(".result h2"),title);set($(".result p"),detail);
    $("#again").onclick=begin;
    $("#challenge").onclick=()=>shareRun(score);
    $("#edit").onclick=async()=>{const {remix}=await import("./gallery.js");remix(g,edition)};
  }
  function soundLabel(){
    const b=$("#audio");
    b.title=audio.enabled()?"Mute":"Turn on sound";
    b.setAttribute("aria-label",b.title);
    b.innerHTML=icon(audio.enabled()?"sound":"muted");
  }
  function help(){
    modal("How to play",instructions(g)+'<button class="button bright" id="got-it">'+action("check","Got it")+'</button>',g.title);
    $("#got-it").onclick=()=>sheet.close();
  }
  function stop(){
    if(disposed)return;
    disposed=true;
    listener.abort();
    cancelAnimationFrame(pendingFrame);
    observer.disconnect();
    game?.dispose?.();
    stage?.dispose();
    audio.dispose();
  }
  function fail(){
    stop();
    state("unavailable");
    overlay.innerHTML='<div class="result">'+brand+'<h2>3D is unavailable</h2><p>Try reloading in a browser with WebGL 2 and hardware acceleration enabled.</p><div class="actions"><button class="button bright" id="reload">Reload</button><a href="./" class="button glass">Back to arcade</a></div></div>';
    $("#reload").onclick=()=>location.reload();
  }
  const observer=new ResizeObserver(()=>{
    if(!game||disposed)return;
    stage.resize();game.render(0,mode);stage.draw();
  });
  function schedule(){
    if(!pendingFrame&&!disposed&&!document.hidden)pendingFrame=requestAnimationFrame(frame);
  }
  function frame(now){
    pendingFrame=0;
    if(disposed||document.hidden||!game||mode==="paused")return;
    const playing=mode==="play";
    if(!playing&&mode!=="ready")return;
    if(!playing&&last&&now-last<1000/25){schedule();return}
    const dt=last?Math.min(.1,(now-last)/1000):0;
    last=now;
    if(playing){
      acc+=dt;
      while(acc>=1/60&&mode==="play") {
        acc-=1/60;
        game.update(1/60,input.sample());
      }
      if(mode==="play")updateHud();
    }
    game.render(Math.min(.067,dt),mode);
    stage.draw();
    if(mode==="play"||mode==="ready"&&!reduced)schedule();
  }
  state("loading");
  overlay.innerHTML='<div class="loading" role="status">Loading '+g.title+'…</div>';
  soundLabel();
  $("#audio").onclick=()=>{audio.toggle();soundLabel()};
  $("#controls").onclick=help;
  $("#pause").onclick=pause;
  const full=$("#full");
  if(!document.fullscreenEnabled)full.hidden=true;
  else {
    full.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      }catch{toast("Fullscreen is unavailable in this view.")}
    };
    document.addEventListener("fullscreenchange",()=>{
      full.title=document.fullscreenElement?"Exit full screen":"Full screen";
      full.setAttribute("aria-label",full.title);
    },{signal});
  }
  window.addEventListener("blur",pause,{signal});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden)pause();
    else if(mode==="ready"){last=0;schedule()}
  },{signal});
  window.addEventListener("pagehide",e=>{if(e.persisted)pause();else stop()},{signal});
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();fail()},{signal});
  try{
    const quality=matchMedia("(pointer: coarse), (max-width: 760px)").matches?"low":"high";
    const mod=await loadGame(g.id);
    if(disposed)return;
    stage=createStage(canvas,quality);
    game=mod.createGame({...stage,seed,options:{difficulty,accent},reducedMotion:reduced,finish,sound:audio.sound});
    game.reset();game.render(0,"ready");stage.draw();observer.observe(canvas);
    showIntro();
    schedule();
  }catch(error){console.error(error);fail()}
}
