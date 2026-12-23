const keys = new Map([
  ["ArrowLeft","left"],["KeyA","left"],["ArrowRight","right"],["KeyD","right"],
  ["ArrowUp","up"],["KeyW","up"],["ArrowDown","down"],["KeyS","down"],
  ["Space","action"],["KeyJ","action"],["ShiftLeft","alt"],["ShiftRight","alt"],["KeyK","alt"],
]);

const p1Keys = new Map([
  ["KeyA","left"],["KeyD","right"],["KeyW","up"],["KeyS","down"],
  ["Space","action"],["KeyF","action"],["KeyJ","action"],
  ["ShiftLeft","alt"],["KeyG","alt"],["KeyK","alt"],
]);

const p2Keys = new Map([
  ["ArrowLeft","left"],["ArrowRight","right"],["ArrowUp","up"],["ArrowDown","down"],
  ["KeyN","action"],["Slash","action"],["Numpad1","action"],
  ["KeyM","alt"],["Period","alt"],["Numpad2","alt"],["ShiftRight","alt"],
]);

export function controls({pad,playing,begin,pause,overlay,signal}) {
  const held = new Map();
  const held2 = new Map();
  const pointerTargets = new Map();
  const edges=new Set();
  const edges2=new Set();
  let split2p = false;
  function has(action){return Array.from(held.values()).includes(action)}
  function has2(action){return Array.from(held2.values()).includes(action)}
  function press(key,what) {
    if(what && !has(what))edges.add(what);
    held.set(key,what);
  }
  function press2(key,what) {
    if(what && !has2(what))edges2.add(what);
    held2.set(key,what);
  }
  function release(id) {
    held.delete(id);
    held2.delete(id);
    const element=pointerTargets.get(id);
    pointerTargets.delete(id);
    if(element?.id==="stick"){
      element.firstElementChild.style.transform="";
      held.delete(id+"x");held.delete(id+"y");
    }
    if(element&&![...pointerTargets.values()].includes(element))delete element.dataset.held;
  }
  const clear=()=>{
    for(const id of held.keys())release(id);
    held2.clear();
    edges.clear();
    edges2.clear();
  };
  window.addEventListener("keydown",event=>{
    if(event.ctrlKey||event.metaKey||event.altKey||overlay()||event.isComposing)return;
    const button=event.target.closest?.("button,a,input,textarea,summary");
    if(["KeyP","Escape"].includes(event.code)&&!event.repeat){
      event.preventDefault();pause();return;
    }
    if(!playing()){
      if(!button&&!event.repeat&&["Enter","Space"].includes(event.code)){
        event.preventDefault();begin();
      }
      return;
    }
    if(event.code==="Space"&&button&&button.matches(":focus-visible"))return;
    if(split2p){
      const w2=p2Keys.get(event.code);
      if(w2){
        event.preventDefault();
        if(!event.repeat)press2(event.code,w2);
        return;
      }
      const w1=p1Keys.get(event.code);
      if(!w1)return;
      event.preventDefault();
      if(!event.repeat)press(event.code,w1);
      return;
    }
    const what=keys.get(event.code);
    if(!what)return;
    event.preventDefault();
    if(!event.repeat)press(event.code,what);
  },{signal});
  window.addEventListener("keyup",e=>release(e.code),{signal});
  pad.addEventListener("contextmenu",e=>e.preventDefault(),{signal});
  pad.addEventListener("pointerdown",e=>{
    const el=e.target.closest("[data-input]");
    if(!el||!playing()||e.button!==0)return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    pointerTargets.set(e.pointerId,el);
    el.dataset.held="";
    if(el.id==="stick")moveStick(e);
    else press(e.pointerId,el.dataset.input);
  },{signal});
  function moveStick(e){
    const el=pointerTargets.get(e.pointerId);
    if(el?.id!=="stick")return;
    const r=el.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
    const scale=Math.min(1,28/(Math.hypot(x,y)||1));
    el.firstElementChild.style.transform="translate("+x*scale+"px,"+y*scale+"px)";
    held.set(e.pointerId,"stick");
    held.set(e.pointerId+"x",Math.abs(x*scale)<9?null:x<0?"left":"right");
    held.set(e.pointerId+"y",Math.abs(y*scale)<9?null:y<0?"up":"down");
  }
  pad.addEventListener("pointermove",moveStick,{signal});
  for(const type of ["pointerup","pointercancel","lostpointercapture"])
    pad.addEventListener(type,e=>release(e.pointerId),{signal});
  return {
    clear,
    setSplit2p(on){ split2p = Boolean(on); clear(); },
    sample(){
      const read=new Set(held.values());
      const down=k=>read.has(k)||edges.has(k);
      const state={
        x:Number(down("right"))-Number(down("left")),y:Number(down("up"))-Number(down("down")),
        action:down("action"),alt:down("alt"),pressed:edges.has("action"),altPressed:edges.has("alt")
      };
      edges.clear();
      return state;
    },
    sampleP2(){
      const read=new Set(held2.values());
      const down=k=>read.has(k)||edges2.has(k);
      const state={
        x:Number(down("right"))-Number(down("left")),y:Number(down("up"))-Number(down("down")),
        action:down("action"),alt:down("alt"),pressed:edges2.has("action"),altPressed:edges2.has("alt")
      };
      edges2.clear();
      return state;
    }
  };
}

const scores={jump:[370,510],land:[183],boost:[162,324,648],hit:[125,76],coin:[880,1320],win:[440,554,659,880],lose:[262,220,165],chime:[523,784]};
export function makeAudio(storage) {
  let ctx,on=true;
  try { on = storage?.getItem("arcade.sound")!=="off"; } catch {}
  function unlock(){
    if(!on)return;
    try {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!ctx&&Audio)ctx=new Audio();
      if(ctx?.state==="suspended")ctx.resume().catch(()=>{});
    }catch{}
  }
  function sound(kind){
    if(!ctx || !on || ctx.state!=="running")return;
    const bad=kind==="hit"||kind==="lose";
    (scores[kind]||scores.chime).forEach((frequency,i)=>{
      const start=ctx.currentTime+.058*i;
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.type=bad?"triangle":"sine";
      osc.frequency.setValueAtTime(frequency,start);
      if(kind==="boost")osc.frequency.exponentialRampToValueAtTime(frequency*1.8,start+.18);
      if(bad)osc.frequency.exponentialRampToValueAtTime(frequency*.56,start+.16);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(.044,start+.013);
      gain.gain.exponentialRampToValueAtTime(.0001,start+.21);
      osc.connect(gain);gain.connect(ctx.destination);
      osc.start(start);osc.stop(start+.215);
    });
  }
  return {sound,unlock,enabled:()=>on,
    toggle(){
      on=!on;try{storage?.setItem("arcade.sound",on?"on":"off")}catch{}
      if(on){unlock();sound("chime")}
      else if(ctx)ctx.suspend().catch(()=>{});
      return on;
    },
    dispose(){ctx?.close().catch(()=>{});}
  };
}
