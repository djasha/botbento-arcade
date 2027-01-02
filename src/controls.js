import { PAD, readPad, padCount, watchPads, shapeStick, curve, vibrateTouch } from "./gamepad.js";

const keys = new Map([
  ["ArrowLeft","left"],["KeyA","left"],["ArrowRight","right"],["KeyD","right"],
  ["ArrowUp","up"],["KeyW","up"],["ArrowDown","down"],["KeyS","down"],
  ["KeyF","action"],["KeyN","action"],["KeyG","alt"],["KeyM","alt"],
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

// Replays, rooms and the leaderboard check hold three positions per axis at
// 60 Hz. These games ease their steering over several ticks, so a half-tilted
// stick is sent as a full turn on half of them. The log keeps exactly those
// ticks, and a run made with a controller verifies like any other.
const eased = new Set(["coastline","breakwater","ironroad","nitrowash","frostline","starvault","ionwake","apexgt","skyloom","wreckforge","turbokart","crumbcircuit","kazedrift"]);
const freeMove = new Set(["bentokitchen","mosslight","starlight","pawsfury"]);
/** Milliseconds after a run before its buttons work the menu. */
export const SETTLE = 500;
const RISE = .5, FALL = .36, LEAN = .35, REST = .22;
export function digital(game, reuse = false) {
  const both = freeMove.has(game), soft = both || eased.has(game), old = {x:0,y:0}, owed = {x:0,y:0};
  function snap(axis,v,on,off) {
    const size = Math.abs(v), sign = Math.sign(v);
    return old[axis] = size >= (old[axis] === sign ? off : on) ? sign : 0;
  }
  function spread(axis,v) {
    if (Math.abs(v) < .06) v = 0;
    else if (Math.abs(v) > .95) v = Math.sign(v);
    if (Number.isInteger(v)) { owed[axis] = 0; return old[axis] = v; }
    const due = owed[axis] + v, step = due >= .5 ? 1 : due <= -.5 ? -1 : 0;
    owed[axis] = due - step;
    return old[axis] = step;
  }
  /** Keys pass through as they are. */
  return input => {
    if (Number.isInteger(input.x) && Number.isInteger(input.y)) {
      old.x = input.x; old.y = input.y; owed.x = owed.y = 0;
      return input;
    }
    // A handbrake slide ends the moment the wheel is straight, so hold it over.
    const x = soft && !(game === "ironroad" && input.alt) ? spread("x",input.x) : snap("x",input.x,LEAN,REST);
    // Free movement eases in every direction. Racing brakes stay immediate.
    const y = both || soft && input.y > 0 ? spread("y",input.y) : snap("y",input.y,RISE,FALL);
    if (!reuse) return {...input, x, y};
    input.x = x;
    input.y = y;
    return input;
  };
}

// Map only live samples. Playback and remote packets already contain the
// resulting ticks. Each local seat keeps its own fractional travel.
export function liveMoves(id, input) {
  const shape = [digital(id,true),digital(id,true)];
  return (game, slot = 0) => {
    const raw = slot ? input.sampleP2() : input.sample();
    const mapped = game.mapInput?.(raw, input.device(), slot) ?? raw;
    // Only the borrowed sample is ours to mutate.
    return shape[slot](mapped === raw ? raw : Object.assign(raw, mapped));
  };
}

export function controls({pad,playing,begin,pause,overlay,signal,onDevice,onPads,touch=false,triggers="drive"}) {
  const held = new Map();
  const held2 = new Map();
  const pointerTargets = new Map();
  const stick = { id:null, x:0, y:0, originX:0, originY:0 };
  const defaultDevice = touch ? "touch" : "keyboard";
  // These masks change only on keyboard/touch events. A quick tap lasts one
  // tick even if the key was released before the next simulation step.
  const bits = { left:1, right:2, up:4, down:8, action:16, alt:32 };
  const states = [{}, {}];
  let down = 0, down2 = 0, edges = 0, edges2 = 0;
  function refreshHeld() {
    down = down2 = 0;
    for (const action of held.values()) down |= bits[action];
    for (const action of held2.values()) down2 |= bits[action];
  }
  let split2p = false;
  // One seat per player: which controller buttons were down on the last tick.
  const seats = [{down:0,stale:0,fresh:true},{down:0,stale:0,fresh:true}];
  // With one controller and two players, it follows whoever is not on the keys.
  let lone = 0, device = defaultDevice, family = "pad", paused = -Infinity, played = -Infinity;
  const options = {triggers};
  function setDevice(next,kind=family) {
    if (device === next && family === kind) return;
    device = next; family = kind;
    onDevice?.(device,family);
  }
  function give(seat) {
    if (lone === seat) return;
    lone = seat;
    if (padCount() < 2) padsChanged();
  }
  function padsChanged(event) {
    for (const s of seats) { s.fresh = true; s.down = 0; }
    onPads?.(event);
  }
  function padIndex(player) {
    return !split2p || padCount() > 1 ? player : player === lone ? 0 : -1;
  }
  /** Add this seat's controller to what the keys and the touch pad say. */
  function blend(state,player) {
    const seat = seats[player];
    const own = padIndex(player);
    const p = own < 0 ? null : readPad(own,options);
    if (!p) { seat.down = 0; seat.fresh = true; return state; }
    const bits = Number(p.action) | Number(p.alt) << 1;
    // A button still down from a menu is not a press here.
    if (seat.fresh) { seat.stale = bits; seat.fresh = false; }
    seat.stale &= bits;
    const now = bits & ~seat.stale, edge = now & ~seat.down;
    seat.down = now;
    if (device!=="gamepad" && !pointerTargets.size && (now || p.x || p.y)) setDevice("gamepad",p.family);
    state.x ||= p.x;
    state.y ||= p.y;
    state.action ||= Boolean(now & 1);
    state.alt ||= Boolean(now & 2);
    state.pressed ||= Boolean(edge & 1);
    state.altPressed ||= Boolean(edge & 2);
    return state;
  }
  function press(key,what) {
    edges |= bits[what] & ~down;
    held.set(key,what);
    refreshHeld();
  }
  function press2(key,what) {
    edges2 |= bits[what] & ~down2;
    held2.set(key,what);
    refreshHeld();
  }
  function release(id) {
    held.delete(id);
    held2.delete(id);
    const element=pointerTargets.get(id);
    pointerTargets.delete(id);
    if(element?.id==="stick"){
      stick.id=null;
      stick.x=stick.y=0;
      element.firstElementChild.style.transform="";
      element.style?.removeProperty("--origin");
    }
    refreshHeld();
    if(element&&![...pointerTargets.values()].includes(element))delete element.dataset.held;
  }
  const clear=()=>{
    for(const id of pointerTargets.keys())release(id);
    held.clear();
    held2.clear();
    down = down2 = edges = edges2 = 0;
    for(const s of seats){s.down=0;s.fresh=true}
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
    if(split2p ? p1Keys.has(event.code)||p2Keys.has(event.code) : keys.has(event.code))setDevice("keyboard");
    if(split2p){
      const w2=p2Keys.get(event.code);
      if(w2){
        event.preventDefault();
        give(0);
        if(!event.repeat)press2(event.code,w2);
        return;
      }
      const w1=p1Keys.get(event.code);
      if(!w1)return;
      event.preventDefault();
      give(1);
      if(!event.repeat)press(event.code,w1);
      return;
    }
    const what=keys.get(event.code);
    if(!what)return;
    event.preventDefault();
    if(!event.repeat)press(event.code,what);
  },{signal});
  window.addEventListener("keyup",e=>release(e.code),{signal});
  // A tap anywhere brings back the touch controls after controller play.
  window.addEventListener("pointerdown",e=>{
    if(e.pointerType==="touch")setDevice("touch");
  },{capture:true,signal});
  pad.addEventListener("contextmenu",e=>e.preventDefault(),{signal});
  pad.addEventListener("pointerdown",e=>{
    const el=e.target.closest("[data-input]");
    if(!el||!playing()||e.button!==0)return;
    e.preventDefault();
    if(el.id==="stick"&&stick.id!==null)return;
    setDevice("touch");
    if(split2p)give(1);
    el.setPointerCapture(e.pointerId);
    pointerTargets.set(e.pointerId,el);
    el.dataset.held="";
    if(el.id==="stick"){
      stick.id=e.pointerId;
      const r=el.getBoundingClientRect();
      stick.radius=Math.max(1,Math.min(r.width,r.height)/2);
      // Compact embedded pads without room for a full throw use a fixed
      // center so a tap on the edge still reaches the corresponding axis.
      stick.fixed=stick.radius<44;
      stick.originX=stick.fixed?r.left+r.width/2:e.clientX;
      stick.originY=stick.fixed?r.top+r.height/2:e.clientY;
      if(stick.fixed){moveStick(e);return}
      // Float the artwork without moving the capture target or reading layout
      // on every move. Limit its travel near the screen edge and other buttons.
      const offset=v=>Math.max(-12,Math.min(12,v));
      const dx=offset(e.clientX-r.left-r.width/2),dy=offset(e.clientY-r.top-r.height/2);
      el.style?.setProperty("--origin","translate("+dx+"px,"+dy+"px)");
    }else{
      press(e.pointerId,el.dataset.input);
      if(e.pointerType==="touch")vibrateTouch();
    }
  },{signal});
  function moveStick(e){
    if(e.pointerId!==stick.id)return;
    const x=e.clientX-stick.originX,y=e.clientY-stick.originY;
    const radius=stick.fixed?stick.radius:44, scale=Math.min(1,radius/(Math.hypot(x,y)||1));
    if(stick.fixed){
      stick.x=Math.sign(x)*curve(Math.abs(x)/radius);
      stick.y=Math.sign(-y)*curve(Math.abs(y)/radius);
    }else shapeStick(x/radius,-y/radius,stick);
    const knob=pointerTargets.get(stick.id).firstElementChild;
    knob.style.transform="var(--origin, translate(0,0)) translate("+x*scale+"px,"+y*scale+"px)";
  }
  pad.addEventListener("pointermove",moveStick,{signal});
  for(const type of ["pointerup","pointercancel","lostpointercapture"])
    pad.addEventListener(type,e=>release(e.pointerId),{signal});
  window.addEventListener("blur",clear,{signal});
  signal?.addEventListener("abort",clear,{once:true});
  // Start and the menus work between runs too, when nothing asks for samples.
  watchPads(e=>{
    if(e.active&&!pointerTargets.size)setDevice("gamepad",e.family);
    if(playing())played=e.now;
    if(overlay())return;
    if(e.edges&PAD.START&&e.now-paused>220&&e.take(PAD.START)){paused=e.now;pause();return}
    // The last blows of a round must not skip its result.
    if(!playing()&&e.now-played>SETTLE&&e.take(PAD.A))begin();
  },{signal});
  window.addEventListener("gamepadconnected",padsChanged,{signal});
  window.addEventListener("gamepaddisconnected",event=>{
    padsChanged(event);
    if(device!=="gamepad"||split2p&&padCount())return;
    setDevice(defaultDevice);
    if(playing())pause();
  },{signal});
  return {
    clear, padIndex,
    device:()=>device,
    family:()=>family,
    setSplit2p(on){ split2p = Boolean(on); lone = 0; clear(); },
    sample: () => sample(0),
    sampleP2: () => sample(1),
  };
  // Borrowed until this seat is sampled again. Replay and network encoders
  // consume it synchronously before the next tick.
  function sample(slot) {
    const state = states[slot];
    const edge = slot ? edges2 : edges;
    const mask = (slot ? down2 : down) | edge;
    state.x = Number(!!(mask & 2)) - Number(!!(mask & 1));
    state.y = Number(!!(mask & 4)) - Number(!!(mask & 8));
    if(!slot){
      state.x ||= stick.x;
      state.y ||= stick.y;
    }
    state.action = !!(mask & 16);
    state.alt = !!(mask & 32);
    state.pressed = !!(edge & 16);
    state.altPressed = !!(edge & 32);
    if (slot) edges2 = 0; else edges = 0;
    return blend(state,slot);
  }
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
