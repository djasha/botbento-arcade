// Wave 36B: the altimeter of the drop, the warmup pill with its fuse, and what both of them sound like.
import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {build} from "vite";
import {iconBtn} from "../src/icons.js";
import {createSound} from "../src/games/blockzero/audio.js";
import {createSfxBank,FALLBACK,synth} from "../src/games/blockzero/sfx-bank.js";

// Sound -------------------------------------------------------------------------
/** An AudioContext that remembers every node, which wires are still in and every value it was told. */
function device({state="running",oscillators=true}={}) {
  const log={nodes:[],sources:[],values:[]}; let ctx;
  const param=v=>{
    let now=v; const told=x=>{ assert.ok(Number.isFinite(x),"an AudioParam was given "+x); log.values.push(x); now=x; };
    return {get value() { return now; },set value(x) { told(x); },
      setTargetAtTime(x,at,k) { assert.ok(Number.isFinite(at) && at>=0 && k>0); told(x); },
      setValueAtTime(x,at) { assert.ok(Number.isFinite(at)); told(x); },linearRampToValueAtTime(x) { told(x); },exponentialRampToValueAtTime(x) { assert.ok(x>0); told(x); }};
  };
  const node=(kind,more)=>{ const n={kind,to:[],connect(x) { this.to.push(x); return x; },disconnect() { this.to=[]; this.cut=true; },...more}; log.nodes.push(n); return n; };
  const source=(kind,more)=>{
    const n=node(kind,{on:false,start(at=0) { assert.ok(Number.isFinite(at)); this.on=true; this.from=at; },
      stop(at=0) { assert.ok(Number.isFinite(at)); if (at>ctx.currentTime) this.end=at; else { this.on=false; } },...more});
    log.sources.push(n); return n;
  };
  ctx={log,currentTime:0,sampleRate:48000,state,destination:{kind:"out",to:[]},async resume() {},async close() { this.closed=true; },
    listener:{setPosition(...a) { a.forEach(x=>assert.ok(Number.isFinite(x))); },setOrientation() {}},
    createGain:()=>node("gain",{gain:param(1)}),createBiquadFilter:()=>node("filter",{type:"lowpass",frequency:param(350),Q:param(1)}),
    createConvolver:()=>node("convolver"),createWaveShaper:()=>node("shaper"),createStereoPanner:()=>node("pan",{pan:param(0)}),
    createPanner:()=>node("panner",{positionX:param(0),positionY:param(0),positionZ:param(0),setPosition() {}}),
    createDynamicsCompressor:()=>node("limiter",{threshold:param(0),knee:param(0),ratio:param(0),attack:param(0),release:param(0)}),
    createBufferSource:()=>source("buffer",{buffer:null,playbackRate:param(1)}),
    createBuffer(n,length,rate) { const d=Array.from({length:n},()=>new Float32Array(length)); return {duration:length/rate,length,sampleRate:rate,numberOfChannels:n,getChannelData:i=>d[i]}; },
    async decodeAudioData() { throw Error("no clips"); },
    /** Time passes: what is due to end ends, as in a browser. */
    tick(dt) { this.currentTime+=dt; for (const s of log.sources) if (s.on && (s.end<=this.currentTime || !s.loop && s.buffer && this.currentTime>=s.from+s.buffer.duration)) { s.on=false; s.onended?.(); } }};
  if (oscillators) ctx.createOscillator=()=>source("tone",{type:"sine",frequency:param(440)});
  return ctx;
}
/** The real ones, read once: a test may put up several devices, and the browser tests below need the true fetch back. */
const real=[globalThis.AudioContext,globalThis.fetch];
async function speakers(t,options) {
  let ctx, y=0;
  globalThis.AudioContext=function () { return ctx=device(options); }; globalThis.fetch=async()=>({ok:false});
  t.after(()=>{ [globalThis.AudioContext,globalThis.fetch]=real; });
  const sound=createSound({music:false}); await sound.resume(); sound.ambience(false); t.after(()=>sound.dispose());
  const {log}=ctx, before=new Set(log.nodes);
  /** The running loops of the descent: every loop that was not there at the start. */
  const loops=()=>log.sources.filter(s=>s.loop && s.on && s.end===undefined && !before.has(s));
  const fall=(speed,seconds,map,air)=>{ for (let i=0;i<Math.round(seconds*60);i++) { ctx.tick(1/60); y-=speed/60; sound.listener(0,y,0,0,0,map,undefined,air); } };
  return {ctx,log,sound,loops,fall,before};
}
const stats=a=>{ let peak=0, sum=0; for (const v of a) { assert.ok(Number.isFinite(v)); peak=Math.max(peak,Math.abs(v)); sum+=v*v; } return {peak,rms:Math.sqrt(sum/a.length)}; };
/** Power at one frequency (Goertzel). */
const power=(a,hz,rate=24000)=>{ const k=2*Math.cos(2*Math.PI*hz/rate); let x=0,y=0; for (const v of a) [x,y]=[v+k*x-y,x]; return (x*x+y*y-k*x*y)/a.length; };
const seeded=(a=7)=>()=>{ a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };

test("the wind opens with a dive, softens under the canopy and leaves no node behind",async t=>{
  const {ctx,log,sound,loops,fall}=await speakers(t);
  fall(0,.5); assert.equal(loops().length,0);
  const count=log.nodes.length;
  sound.event({type:"chute",id:0,phase:"open"},{localId:0}); fall(13,1.5);
  assert.equal(loops().length,1,"one loop, whatever the layers"); const [wind]=loops();
  const made=()=>log.nodes.slice(count).filter(n=>n===wind || wind.to.includes(n) || wind.to.some(f=>f.to.includes(n)));
  const bands=()=>wind.to.map(f=>({type:f.type,hz:f.frequency.value,level:f.to[0].gain.value}));
  const layers=made(), glide=bands(); assert.equal(glide[0].type,"bandpass"); assert.ok(glide.every(b=>b.level>0 && b.level<.5));
  sound.event({type:"chute",id:0,phase:"cut"},{localId:0}); fall(27,1);
  const dive=bands(); assert.equal(loops()[0],wind,"the same loop is driven on"); assert.equal(log.sources.filter(s=>s.loop && s===wind).length,1);
  assert.ok(dive[0].level>glide[0].level*1.8 && dive[0].hz>glide[0].hz*1.6,JSON.stringify([glide,dive]));
  assert.ok(dive.reduce((a,b)=>a+b.level,0)<.9,"room is left in the mix");
  sound.event({type:"chute",id:0,phase:"open"},{localId:0}); fall(13,.8);
  const again=bands(); assert.ok(again[0].level<dive[0].level*.6 && again[0].hz<dive[0].hz*.7,"eases off under the canopy");
  // Somebody else's chute changes nothing for this ear.
  sound.event({type:"chute",id:9,phase:"cut",x:4,y:0,z:4},{localId:0}); fall(13,.3); assert.ok(Math.abs(bands()[0].level-again[0].level)<.03);
  sound.event({type:"chute",id:0,phase:"land"},{localId:0});
  assert.equal(loops().length,0); assert.ok(wind.to.every(f=>f.to[0].gain.value===0),"ramps to silence"); assert.ok(wind.end>ctx.currentTime+.1,"and not with a click");
  fall(0,1); assert.ok(!wind.on && layers.length>=3 && layers.every(n=>n.cut),"every node of it is unplugged");
  assert.ok(log.values.length>100);
});

test("pausing, menus, a vehicle, a broken position and the end of the game all stop the wind",async t=>{
  const {ctx,log,sound,loops,fall}=await speakers(t);
  fall(27,1); assert.equal(loops().length,1); sound.setPaused(true); assert.equal(loops().length,0); fall(27,1); assert.equal(loops().length,0); sound.setPaused(false);
  fall(27,1); assert.equal(loops().length,1); sound.ambience(true); assert.equal(log.sources.filter(s=>s.loop && s.on && s.to[0]?.kind==="filter" && s.to[0].type==="bandpass" && s.end===undefined).length,0); sound.ambience(false);
  fall(27,1); assert.equal(loops().length,1); const [wind]=loops(), taps=[wind,...wind.to,...wind.to.flatMap(f=>f.to)].filter(n=>n.kind!=="gain" || n.to.length);
  sound.dispose(); assert.ok(!wind.on && taps.filter(n=>n===wind || n.kind==="filter").every(n=>n.cut),"dispose cuts at once"); assert.ok(ctx.closed);
  assert.doesNotThrow(()=>{ fall(27,1); sound.event({type:"chute",id:0,phase:"open"},{localId:0}); sound.ui("tick"); sound.ui("deploy"); sound.dispose(); }); assert.equal(loops().length,0);
});

test("no sound device, a locked one and one without oscillators: every cue of the drop runs without a throw",async t=>{
  const all=sound=>{
    for (const phase of ["open","cut","open","land"]) for (const id of [0,3]) sound.event({type:"chute",id,phase,x:2,y:1,z:3},{localId:0});
    for (const cue of ["tick","tick","tick","deploy"]) sound.ui(cue);
    for (let i=0;i<90;i++) sound.listener(0,80-i*.4,0); sound.listener(NaN,NaN,0); sound.listener(0,1.6,0);
  };
  delete globalThis.AudioContext; t.after(()=>{ [globalThis.AudioContext]=real; });
  const mute=createSound({music:false}); await mute.resume(); assert.doesNotThrow(()=>all(mute)); mute.dispose();
  for (const options of [{state:"suspended"},{oscillators:false},{}]) {
    const {sound,log}=await speakers(t,options), from=log.sources.length;
    assert.doesNotThrow(()=>all(sound),JSON.stringify(options)); assert.ok(log.sources.length>from+6); sound.dispose();
  }
});

test("three chimes climb to the deploy tone; each cue of the drop is one voice",async t=>{
  const {ctx,log,sound}=await speakers(t), shots=()=>log.sources.filter(s=>!s.loop), play=run=>{ const n=shots().length; run(); const made=shots().slice(n); assert.equal(made.length,1); return made[0]; };
  const pitch=()=>{ const s=play(()=>sound.ui("tick")); ctx.tick(1); return s.playbackRate.value; };
  const first=[pitch(),pitch(),pitch()]; assert.ok(first[0]<first[1] && first[1]<first[2] && first[2]<1.2,"3, 2, 1 rise "+first);
  const launch=play(()=>sound.ui("deploy")); assert.ok(launch.buffer.duration>.5); ctx.tick(5);
  assert.deepEqual([pitch(),pitch()],first.slice(0,2),"the next warmup starts from the bottom");
  const clips=["open","cut","land"].map(phase=>{ const s=play(()=>sound.event({type:"chute",id:0,phase},{localId:0})); ctx.tick(2); return s.buffer; });
  assert.equal(new Set([...clips,launch.buffer]).size,4,"each has a sound of its own");
  // Far off it is not heard, and nothing of the old pool stands in for it.
  const n=shots().length; sound.event({type:"chute",id:5,phase:"open",x:400,y:0,z:0},{localId:0}); assert.equal(shots().length,n);
});

test("the new cues are clean: finite, audible, never clipped, never cut off",()=>{
  const ctx=device(), clip=name=>{ assert.ok(FALLBACK[name],name); return synth(ctx,name,seeded()).getChannelData(0); };
  const want={chute_open:[.25,.95,.7,1.4],chute_cut:[.12,.9,.1,.5],chute_land:[.2,.9,.15,.6],warmup_tick:[.1,.5,.08,.3],warmup_deploy:[.2,.9,.5,1.1]};
  for (const [name,[low,high,short,long]] of Object.entries(want)) {
    const a=clip(name), {peak,rms}=stats(a), seconds=a.length/24000;
    assert.ok(peak>low && peak<high,name+" peaks at "+peak); assert.ok(rms>.008,name+" rms "+rms);
    assert.ok(seconds>=short && seconds<=long,name+" lasts "+seconds); assert.ok(Math.abs(a.at(-1))<.01,name+" ends without a click");
  }
  const open=clip("chute_open"), snap=open.subarray(0,2400), hum=open.subarray(9600,19200);
  assert.ok(stats(snap).peak>2*stats(hum).peak,"the cloth cracks first"); assert.ok(power(hum,130)>6*power(hum,1500),"a low hum stays");
  const land=clip("chute_land"); assert.ok(power(land,60)>8*power(land,1500),"a landing is low and soft");
  const go=clip("warmup_deploy"), at=(from,hz)=>power(go.subarray(from*24000,(from+.09)*24000),hz);
  assert.ok(at(0,659)>at(0,1318) && at(.22,1318)>at(.22,659),"the deploy tone climbs");
});

test("the night rain is untouched by a drop through it",async t=>{
  const {log,sound,fall}=await speakers(t), loops=()=>log.sources.filter(s=>s.loop && s.on && s.end===undefined), wet={rain:true,shelter:0};
  sound.listener(0,0,0,0,0,"neorebirth",undefined,wet); const rain=loops(); assert.equal(rain.length,2,"air and rain");
  fall(27,1,"neorebirth",wet); assert.equal(loops().length,3); assert.ok(rain.every(s=>s.on));
  sound.event({type:"chute",id:0,phase:"land"},{localId:0}); fall(0,1,"neorebirth",wet); assert.deepEqual(loops(),rain);
});

test("the bank speaks the three moves of a chute for everybody, yours and theirs",()=>{
  const ctx=device(), bank=createSfxBank({context:ctx,fetch:async()=>({ok:false}),random:seeded()}); bank.resume();
  for (const phase of ["open","cut","land"]) { assert.equal(bank.event({type:"chute",id:0,phase},{localId:0}),true); assert.equal(bank.event({type:"chute",id:2,phase,x:6,y:0,z:0},{localId:0}),true); ctx.tick(3); }
  assert.ok(ctx.log.nodes.some(n=>n.kind==="panner"),"theirs has a place in the world"); assert.equal(bank.event({type:"chute",id:2,phase:"open",x:500,y:0,z:0},{localId:0}),false);
  assert.equal(bank.stats().voices,0,"all voices handed back"); bank.dispose();
});

// The live HUD ---------------------------------------------------------------
// Real match, theatre, feed, HUD and touch controls in SwiftShader. Set
// BZ_WAVE36B_CAPTURE=1 to also stream the maps and export the three proofs.
const entry=`
  import * as T from "three";
  import {createMatch} from "/src/games/blockzero/sim.js";
  import {mapWorld} from "/src/games/blockzero/maps/registry.js";
  import {createTheatre} from "/src/games/blockzero/theatre.js";
  import {createHud} from "/src/games/blockzero/hud.js";
  import {createInput} from "/src/games/blockzero/input.js";
  import {createFeed} from "/src/games/blockzero/feed.js";
  import {setArtBudget,loadMapArt,prepareAssets} from "/src/games/blockzero/assets.js";
  import * as lighting from "/src/games/blockzero/quality.js";

  const root=document.querySelector(".stage"), canvas=document.querySelector("#world"), touch=innerWidth<1080;
  const $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)];
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  const box=n=>n.getBoundingClientRect();
  const visible=n=>!!n && !n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(a,b)=>a.right>b.left+.5 && a.left<b.right-.5 && a.top<b.bottom-.5 && a.bottom>b.top+.5;
  const faults=new Map(), check=(ok,label)=>{ if(!ok) { const key=label.replace(/ \\|.*/,""); if(!faults.has(key)) faults.set(key,label); } };
  const name=n=>n.id||n.dataset.action||n.dataset.tool||n.className||n.tagName;
  const show=r=>[r.left,r.top,r.right,r.bottom].map(Math.round).join(" ");
  const MINE=".chute,.staging";
  const SOLID=MINE+",.sweep,.sweep.scan b,.mate,.ring-strip,.net,.frag,.vitals,.arsenal,.talk [role=log]>div,.corner button,.bz-touch button,.hudtop button,.medal,.multi,.radio,.line-banner,.storm,.supply-toast,.coach,.bz-buy,.aim i,.prompt>*,.xp>*";
  const painted=n=>n.classList.contains("edge")?[box(n.querySelector("i")),box(n.querySelector("span"))]:[box(n)];
  const looks=n=>getComputedStyle(n,"::after").content.replace(/^"|"$/g,"");
  /** Nothing may meet the two panels, and what they say must fit inside them. */
  function layout(where) {
    const solid=all(SOLID).filter(visible), mine=all(MINE).filter(visible);
    check(mine.length===1,where+": one panel, not "+mine.length);
    for(const n of mine) {
      const a=box(n);
      check(a.left>=0 && a.right<=innerWidth && a.top>=0 && a.bottom<=innerHeight,where+": "+name(n)+" leaves the screen | "+show(a));
      for(const o of solid) if(o!==n && !n.contains(o)) check(!meet(a,box(o)),where+": "+name(n)+" meets "+name(o)+" | "+show(a)+" | "+show(box(o)));
      for(const p of all(".ping").filter(visible)) for(const b of painted(p)) check(!meet(a,b),where+": "+name(n)+" meets a ping | "+show(a)+" | "+show(b));
      check(n.scrollWidth<=n.clientWidth && n.scrollHeight<=n.clientHeight+1,where+": "+name(n)+" cuts its words | "+[n.scrollWidth,n.clientWidth,n.scrollHeight,n.clientHeight]);
      const parts=[...n.children].filter(c=>visible(c) && !c.matches("u"));
      for(const [i,c] of parts.entries()) {
        const b=box(c); check(b.left>=a.left && b.right<=a.right+.5 && b.top>=a.top && b.bottom<=a.bottom+.5,where+": "+c.tagName+" sticks out of "+name(n)+" | "+show(a)+" | "+show(b));
        for(const o of parts.slice(i+1)) check(!meet(b,box(o)),where+": "+c.tagName+" meets "+o.tagName+" in "+name(n)+" | "+show(b)+" | "+show(box(o)));
      }
      check(Math.min(...[...n.querySelectorAll("b,span,em,small")].filter(visible).map(c=>parseFloat(getComputedStyle(c).fontSize)))>=10,where+": small print in "+name(n));
    }
    for(const n of [document.documentElement,document.body,root,$(".hud")]) check(n.scrollWidth<=n.clientWidth,where+": "+name(n)+" overflows | "+n.scrollWidth);
  }
  const report=more=>({faults:[...faults.values()],...more});

  // The two panels by themselves, on a made-up view ----------------------------
  window.states=async()=>{
    const cues=[], input=createInput({element:canvas,settings:{keys:{}},initialDevice:"kbm"});
    const hud=createHud(root,{label:input.label,touch:false,on:{cue:k=>cues.push(k)}}); hud.show(true); hud.device("kbm");
    const gun={id:"bx14",name:"BX-14",mag:30,size:30,reserve:90}, battle={alive:48,squads:12,capacity:48,left:60,hold:20,phase:1,closing:false,active:true,squadSize:4,warmup:0,dropShield:0,alt:null,dive:false};
    const view={me:1,team:1,mode:"resurgence",alive:true,hp:100,time:300,matchTime:10,goal:1,score:[0,0],ranking:[{id:1,name:"Ann",team:1}],weapon:gun,other:{...gun,id:"m9"},tags:[],banked:[0,0,0],streak:0,frags:2,spread:1,ads:0,shield:0,overclock:0,uav:0,crosshair:"white",chute:null,battle};
    const draw=(change={},dt=1/60)=>{ Object.assign(battle,change); hud.update(view,dt); };
    const scale=n=>n.getAnimations().length?NaN:new DOMMatrix(getComputedStyle(n).transform).a, style=document.createElement("style");
    style.textContent="*{transition:none!important}"; document.head.append(style);
    const chute=$(".chute"), staging=$(".staging"), rush=$(".rush"), rim=$(".rim"), fuse=$(".staging u>i"), depth=$(".depth>i"), guard=$(".guard>i");
    const attr=(n,k)=>n.getAttribute(k), tone=n=>getComputedStyle(n).getPropertyValue("--tone").trim();
    /** Frames that change nothing must leave the page alone. */
    function quiet(where,run,limit=0) {
      const seen=new MutationObserver(()=>{}), what={subtree:true,childList:true,attributes:true,characterData:true};
      for(const n of [chute,staging,rush,rim]) seen.observe(n,what);
      run(); const list=seen.takeRecords(); seen.disconnect();
      check(list.length<=limit,where+" wrote "+list.length+" | "+list.slice(0,4).map(r=>r.type+" "+r.target.nodeName+"."+(r.target.className||"")+" "+r.attributeName));
      return list;
    }
    await document.fonts.ready;

    // Waiting for somebody to fight: no countdown, no alarm, no chime.
    draw({warmup:3,squads:1,alive:1}); check(staging.textContent.includes("WAITING FOR ANOTHER SQUAD"),"waiting "+staging.textContent);
    check(staging.classList.contains("waiting") && !staging.classList.contains("soon") && scale(fuse)===1,"the fuse stays whole"); check(attr(staging.querySelector("em"),"data-squads")==="1 SQUAD","one squad");
    for(let s=3;s>0;s-=.1) draw({warmup:s}); check(!cues.length,"no chime for a lone squad "+cues); draw({warmup:0}); cues.length=0;

    // The fuse burns down with the clock.
    draw({warmup:12,squads:9,alive:31}); check(visible(staging) && !visible(chute),"staging up");
    check(looks(staging.querySelector("b"))===" · PRACTICE COMBAT","practice "+looks(staging.querySelector("b"))); check(visible(staging.querySelector("b")),"title");
    check(staging.textContent.replace(/\\s+/g," ").trim()==="PRE-GAME WARMUP · DEPLOYING IN 12s · 31/48 COMBATANTS","one plain sentence "+staging.textContent); check(attr(staging.querySelector("em"),"data-squads")==="9 SQUADS","squads");
    check(tone(staging)==="#4fe9da","mint"); const width=box(staging).width, seen=[];
    for(let s=12;s>3.05;s-=.05) { draw({warmup:s}); seen.push(scale(fuse)); check(Math.abs(scale(fuse)-s/12)<.01,"fuse at "+s); }
    check(seen.every((v,i)=>!i || v<=seen[i-1]),"the fuse only burns down"); check(!cues.length,"too early to chime");
    quiet("a still warmup",()=>{ for(let i=0;i<60;i++) draw(); });
    const second=quiet("a warmup second",()=>{ for(let i=0;i<20;i++) draw({warmup:battle.warmup-.001}); },2); check(second.every(r=>r.attributeName==="style"),"only the fuse moves within a second");

    // Three, two, one.
    for(let s=3;s>0;s-=1/60) {
      draw({warmup:s}); check(staging.classList.contains("soon") && tone(staging)==="#ffc24a","gold at "+s.toFixed(1));
      check(staging.querySelector("span>i:last-child").textContent==="DEPLOYING IN "+Math.max(1,Math.ceil(s-.02))+"s","count "+s); check(Math.abs(box(staging).width-width)<2,"the pill keeps its width | "+box(staging).width+" "+width);
    }
    check(!visible(staging.querySelector("b")),"the count has the line"); check(getComputedStyle(staging.querySelector("span")).color==="rgb(255, 194, 74)","gold words");
    check(cues.join()==="tick,tick,tick","chimes "+cues); draw({warmup:0,alt:142,dropShield:4.5}); check(cues.join()==="tick,tick,tick,deploy","launch "+cues); check(!visible(staging),"gone at the launch");
    hud.update({...view,scoreboard:true,battle:{...battle,warmup:5}},1/60); check(!visible(staging),"never over the scoreboard"); hud.round(); cues.length=0;

    // The drop: behind the shield first.
    draw({warmup:0,alt:142,dropShield:4.5,dive:false}); const badge=()=>chute.querySelector("b").innerText.replace(/\\s+/g," ").trim(), seenBadge=()=>[...chute.querySelectorAll("b i:not(.aside)")].map(n=>n.textContent).join("");
    check(visible(chute) && seenBadge()==="DROP SHIELD 5s","badge "+seenBadge()); check(tone(chute)==="#62dcff","cyan"); check(visible(chute.querySelector(".guard")) && scale(guard)===1,"shield whole"); check(Number(rim.style.opacity)===1,"shield glow");
    check(chute.querySelector("strong").textContent==="142" && Math.abs(scale(depth)-142/180)<.005,"142 of 180 m "+scale(depth)); check(/^GLIDING · 13 M\\/S$/.test(attr(chute.querySelector("span"),"data-rate")),"rate "+attr(chute.querySelector("span"),"data-rate"));
    check(attr(chute.querySelector("small em"),"data-act")==="CUT CHUTE" && chute.querySelector("kbd").textContent==="Space","hint "+chute.querySelector("small").textContent);
    let last=2; for(let s=4.5;s>0;s-=.05) { draw({dropShield:s}); const now=scale(guard); check(now<=last && Math.abs(now-s/4.5)<.01,"shield drains at "+s); last=now; check(seenBadge()==="DROP SHIELD "+Math.ceil(s)+"s","seconds"); }
    check(getComputedStyle(chute.querySelector("b i:last-child"),"::before").content.includes("·"),"the dot"); draw({dropShield:0}); check(seenBadge()==="GRAV-CHUTE OPEN" && !visible(chute.querySelector(".guard")),"canopy "+seenBadge()); check(Number(rim.style.opacity)===0,"shield glow gone");

    // A dive of 27 m/s: the rim builds smoothly, the gauge falls, the sink rate is read off the altimeter.
    check(!visible(rush),"still air under the canopy"); let height=142; const glow=[];
    const sink=(speed,seconds,dive)=>{ for(let i=0;i<seconds*60;i++) { height=Math.max(0,height-speed/60); draw({alt:Math.round(height),dive}); glow.push(Number(rush.style.opacity)*!rush.hidden); check(Math.abs(scale(depth)-Math.round(height)/180)<.004,"gauge"); } };
    sink(27,1.5,true); check(seenBadge()==="FAST DIVE" && tone(chute)==="#ffb14a","dive "+seenBadge()); check(attr(chute.querySelector("small em"),"data-act")==="DEPLOY CHUTE","deploy"); const rate=()=>Number(/(\\d+) M/.exec(attr(chute.querySelector("span"),"data-rate"))[1]);
    check(/^DIVING/.test(attr(chute.querySelector("span"),"data-rate")) && Math.abs(rate()-27)<=1,"dive rate "+rate()); check(glow.at(-1)===1 && glow.every((v,i)=>!i || v>=glow[i-1] && v-glow[i-1]<=.06),"the rim builds without a jump | "+glow.slice(0,50));
    glow.length=0; sink(13,1.4,false); check(glow.at(-1)===0 && glow[2]>.8 && glow.every((v,i)=>!i || v<=glow[i-1] && glow[i-1]-v<=.07),"and eases off | "+glow.slice(0,40)); check(rush.hidden,"rim gone"); check(/^GLIDING/.test(attr(chute.querySelector("span"),"data-rate")) && Math.abs(rate()-13)<=1,"glide rate "+rate());
    draw(); draw({},.3); draw({},3); draw({},3); quiet("a still altimeter",()=>{ for(let i=0;i<120;i++) draw(); });
    const metre=quiet("a metre",()=>draw({alt:battle.alt-1}),4); check(metre.some(r=>r.target===chute.querySelector("strong")),"the metre shows");

    // Reduced motion, by the game's own switch.
    draw({dive:true}); for(let i=0;i<60;i++) draw(); check(rush.getAnimations({subtree:true}).some(a=>a.animationName==="bz-rush"),"streaks move"); view.still=true; for(let i=0;i<60;i++) draw();
    check(!rush.getAnimations({subtree:true}).length && Number(rush.style.opacity)<=.46 && getComputedStyle(rush,"::after").display==="none","calm rim "+rush.style.opacity); view.still=false;
    for(const s of [2.5]) { draw({alt:null,dive:false,warmup:s}); check(staging.getAnimations({subtree:true}).some(a=>a.animationName==="bz-beat"),"beat"); view.still=true; draw(); check(!staging.getAnimations({subtree:true}).length,"no beat"); view.still=false; draw({warmup:0}); }

    // Low, then down. A dive cut short by death leaves no glow either.
    hud.round(); draw({alt:9,dive:false}); check(visible(chute) && !visible(chute.querySelector("small")),"too low to cut"); draw({alt:null}); check(!visible(chute) && !visible(rush),"gone at touchdown"); quiet("on the ground",()=>{ for(let i=0;i<60;i++) draw(); });
    draw({alt:90,dive:true}); for(let i=0;i<40;i++) draw(); check(visible(rush),"rim"); view.alive=false; draw(); check(!visible(rush) && !visible(chute),"gone with the player"); view.alive=true;
    draw({alt:90,dive:true}); for(let i=0;i<40;i++) draw(); hud.round(); check(!visible(rush) && !visible(chute),"a new round is clear");
    // Out of a helicopter there is no dive and no shield.
    draw({alt:null,dive:false}); view.chute=64; draw(); check(seenBadge()==="GRAV-CHUTE OPEN" && chute.querySelector("strong").textContent==="64" && attr(chute.querySelector("small em"),"data-act")==="CUT CHUTE","bail out"); check(attr(chute.querySelector("span"),"data-rate")==="GLIDING · 6 M/S","bail rate "+attr(chute.querySelector("span"),"data-rate"));
    for(const [device,family,want] of [["gamepad","xbox","A"],["gamepad","ps","✕"],["touch",null,"Jump"]]) { hud.device(device); const k=chute.querySelector("kbd"); check(visible(k) && k.textContent.length>0,device+" key"); }
    hud.dispose(); return report({glow:glow.length});
  };

  // The whole screen -------------------------------------------------------------
  window.exercise=async (proof)=>{
    const map="neorebirth", mode="resurgence", world=mapWorld(map);
    const gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    if(!device.includes("SwiftShader")) throw Error(device);
    const settings={overlay:false,graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:true};
    const stage={scene:new T.Scene(),camera:new T.PerspectiveCamera(60,innerWidth/innerHeight,.05,900),setDraw(){}}, camera=stage.camera;
    const loadout={primary:"bx14",secondary:"m9",builds:{bx14:{optic:"holo"}}};
    let art,pack;
    if(proof) {
      const renderer=stage.renderer=new T.WebGLRenderer({canvas,context:gl});
      renderer.setSize(innerWidth,innerHeight); renderer.shadowMap.type=T.PCFShadowMap;
      setArtBudget("high"); [art,pack]=await Promise.all([loadMapArt(map,world.manifest),prepareAssets(loadout)]);
    }
    const theatre=createTheatre({world,stage,art,pack,lighting,high:proof,settings});
    const roster=["Viper","Nova","Atlas","Echo","Rook","Jett","Frost","Flint","Sable","Ghost","Onyx","Mako"].map((name,id)=>({id,name,bot:false,loadout}));
    const match=createMatch({world,mode,squadSize:4,roster,seed:36}), [p,a,b,c]=match.list, ring=match.ring;
    for(const q of match.list) q.shield=0;
    match.step();
    const input=createInput({element:canvas,settings,initialDevice:touch?"touch":"kbm"});
    const hud=createHud(root,{label:input.label,touch});
    hud.show(true); hud.device(input.device);
    const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera,online:true,device:input.device,ping:38,telemetry:{rttMs:38,jitterMs:4,quality:"excellent",packetLossPct:0}};
    const tick=(dt=1/60)=>feed.update(dt,extra), run=(n,dt)=>{ for(let i=0;i<n;i++) tick(dt); };
    const aim=(x,y,z,tx,ty,tz)=>Object.assign(p,{x,y,z,yaw:Math.atan2(x-tx,z-tz),pitch:Math.atan2(ty-y-1.6,Math.hypot(x-tx,z-tz)),vx:0,vy:0,vz:0});
    const see=n=>{ for(let i=0;i<n;i++) { theatre.capture(); theatre.render(1/60,{mode:"play"}); } };
    Object.assign(ring,{x:0,z:0,phase:1,hold:31,left:31,radius:400,active:true,capacity:48});
    theatre.attach(match,p.id); theatre.post?.resize();
    if(proof) await theatre.map.details.start?.();
    await document.fonts.ready;
    const shot=async where=>{ tick(); await frame(); await new Promise(r=>setTimeout(r,160)); layout(where); if(proof) { theatre.post(); theatre.post(); await frame(); } };
    const pings=theatre.activePings=[], ray=new T.Vector3();
    const call=(kind,sx,sy,distance)=>{ ray.set(sx/innerWidth*2-1,1-sy/innerHeight*2,.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position); return {x:ray.x,y:ray.y,z:ray.z,kind,distance,alpha:1,screen:{}}; };
    const mates=(x,y,z)=>{ Object.assign(a,{x:x-14,y,z:z+9,hp:92}); Object.assign(b,{x:x+6,y,z:z+12,hp:71}); Object.assign(c,{x:x+5,y,z:z-24,hp:100}); };

    // Practice before the drop, with everything that may share the top of the screen.
    window.warm=async (seconds,name)=>{
      aim(-30.3,9.08,59,-16,6.4,29); mates(-30.3,9.08,59); Object.assign(p,{grounded:true,sky:false,chute:false,dive:false,eject:false,hp:100}); p.dropShield=0;
      Object.assign(ring,{warmup:seconds,alt:null,dive:false,dropShield:0}); see(20); tick();
      await shot(name); return report();
    };
    /** The drop from so high up: looking down on the city. */
    window.drop=async (height,change,name)=>{
      const floor=world.collision.ground(-4,30,70,.24,.3); aim(-4,floor+height,92,-2,floor,10); mates(-4,floor+height-9,92);
      Object.assign(p,{grounded:false,sky:true,eject:true,chute:!change.dive,dive:!!change.dive,hp:100}); p.vy=change.dive?-27:-13; p.air=1; p.speed=13;
      Object.assign(ring,{warmup:0,dropShield:0,dive:false,...change}); see(24);
      for(let i=90;i>=0;i--) { ring.alt=Math.round(height+i/60*(change.dive?27:13)); tick(); }
      await shot(name); return report();
    };
    window.sweep=async ()=>{
      await warm(10.4,"warmup"); await warm(2.4,"last seconds");
      // A line on the radio and a word in the chat. Nobody dies in the practice, so there is no kill and no medal to share with.
      if(touch) hud.said({team:true,name:"Nova",text:"Hold",side:"#62f7e3"});
      ring.warmup=5.5; tick(); ring.warmup=4.9; tick(); tick(.05); check(visible($(".radio")),"the radio calls the drop"); await shot("warmup with radio");
      ring.squads=1; await shot("waiting"); ring.squads=3; extra.lost=true; extra.reconnect={attempt:2,maxAttempts:6}; await shot("warmup, line down"); extra.lost=false; run(150);
      for(const [kind,x,y] of [["move",.5,.2],["danger",.52,.12],["vehicle",.2,.5]]) pings.push(call(kind,innerWidth*x,innerHeight*y,40)); tick(.3); await shot("warmup pings"); pings.length=0; tick();
      hud.clearBanners();
      await drop(142,{dropShield:3.4},"shield"); await drop(104,{dive:true},"dive"); await drop(60,{},"glide"); await drop(9,{},"low");
      await drop(118,{dive:true,dropShield:2.2},"shielded dive");
      for(const [kind,x,y] of [["move",.5,.66],["danger",.46,.72],["vehicle",.56,.6]]) pings.push(call(kind,innerWidth*x,innerHeight*y,60)); tick(.3); await shot("drop pings"); pings.length=0; tick();
      // Somebody who comes back drops into the middle of it all.
      for(const [from,to,weapon] of [[4,7,"bx14"],[8,5,"longbow"]]) hud.event({type:"kill",id:from,target:to,weapon});
      hud.event({type:"friendly"}); tick(); await shot("feed and notice"); hud.event({type:"kill",id:p.id,target:6,weapon:"longbow",zone:"head",head:true,far:88}); tick(.05); await shot("medal"); run(300);
      extra.lost=true; extra.reconnect={attempt:2,maxAttempts:6}; await shot("line down"); extra.lost=false; run(150);
      hud.event({type:"supplyInbound"}); tick(); await shot("supply notice"); run(400);
      if(touch) { hud.said({team:true,name:"Nova",text:"Push",side:"#62f7e3"}); await shot("drop chat"); }
      const clip=p.guns[p.gun].mag; p.guns[p.gun].mag=2; tick(); await shot("low on ammunition"); p.guns[p.gun].mag=clip;
      extra.coach={key:"W",text:"Hold to steer"}; tick(); await shot("coach"); extra.coach=null;
      if(!touch) { hud.device("gamepad"); extra.device="gamepad"; await shot("controller"); extra.device="kbm"; hud.device("kbm"); }
      if(touch && (!visible($("#pause")) || !visible($(".bz-touch button")))) check(false,"missing controls");
      ring.alt=null; ring.dropShield=0; ring.dive=false; p.sky=p.chute=p.eject=p.dive=false; run(60); check(!visible($(".chute")) && !visible($(".rush")) && !visible($(".staging")),"clear after the landing");
      return report({gl:gl.getError()});
    };
    return report();
  };
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave36b/",import.meta.url);
const capture=process.env.BZ_WAVE36B_CAPTURE==="1";

async function bundle() {
  const {output}=await build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"36b"'},
    plugins:[{name:"drop36",resolveId:id=>id==="drop36"?"\0drop36":null,load:id=>id==="\0drop36"?entry:null}],
    build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"drop36",output:{entryFileNames:"drop.js"}}}});
  return new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
}
async function browser(t,errors,files) {
  files??=await bundle();
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/drop.js"></script>`;
  const server=createServer((req,res)=>{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/") return res.writeHead(200,{"content-type":"text/html"}).end(html);
    if(files.has(path)) return res.writeHead(200,{"content-type":"text/javascript"}).end(files.get(path));
    if(path.startsWith("/blockzero/") && existsSync("public"+path)) return res.end(readFileSync("public"+path));
    res.writeHead(404).end();
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const scratch=join(homedir(),".cache","botbento-scratch");
  mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-36b-"));
  const child=spawn(chrome,["--headless=new","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
    "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-dev-shm-usage","--no-first-run","--mute-audio",
    "--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],
    {stdio:["ignore","ignore","pipe"],env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""}});
  let socket,id=0,stderr="";
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk).slice(-1500);});
  const exited=new Promise(done=>child.once("exit",done));
  t.after(async()=>{
    if(socket?.readyState===WebSocket.OPEN) {
      send("Browser.close").catch(()=>{});
      await Promise.race([exited,delay(5000,null,{ref:false})]);
    }
    if(child.exitCode===null && !child.signalCode) { child.kill(); await exited; }
    socket?.close(); server.closeAllConnections(); server.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  });
  const portFile=join(dir,"DevToolsActivePort");
  for(let i=0;i<400 && child.exitCode===null && !child.signalCode && !existsSync(portFile);i++) await delay(75);
  assert.ok(existsSync(portFile),"Chrome failed to start. "+stderr);
  const port=readFileSync(portFile,"utf8").split("\n")[0];
  const tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
  socket=new WebSocket(tabs.find(tab=>tab.type==="page").webSocketDebuggerUrl);
  await new Promise((done,fail)=>{socket.onopen=done; socket.onerror=fail;});
  const pending=new Map();
  socket.onmessage=({data})=>{
    const m=JSON.parse(data), job=pending.get(m.id), p=m.params;
    if(m.method==="Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description??p.exceptionDetails.text);
    if(m.method==="Runtime.consoleAPICalled" && p.type==="error") errors.push(p.args.map(a=>a.value??a.description).join(" "));
    if(m.method==="Network.responseReceived" && p.response.status>=400) errors.push(p.response.status+" "+p.response.url);
    if(m.method==="Network.loadingFailed" && !p.canceled) errors.push(p.errorText);
    if(job) { pending.delete(m.id); m.error?job.reject(Error(m.error.message)):job.resolve(m.result); }
  };
  function send(method,params={}) {
    const job=Promise.withResolvers(); pending.set(++id,job);
    socket.send(JSON.stringify({id,method,params})); return job.promise;
  }
  await send("Runtime.enable"); await send("Network.enable");
  async function run(expression) {
    const {result,exceptionDetails}=await send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text);
    return result.value;
  }
  let visit=0;
  async function open(width,height,reduced=false) {
    const mobile=width<1080;
    await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1});
    await send("Emulation.setTouchEmulationEnabled",{enabled:mobile});
    await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:reduced?"reduce":"no-preference"}]});
    const url="http://127.0.0.1:"+server.address().port+"/?visit="+ ++visit;
    await send("Page.navigate",{url});
    for(let i=0;i<150;i++) {
      await delay(50);
      if(await run(`location.href===${JSON.stringify(url)} && !!window.exercise`).catch(()=>false)) break;
    }
  }
  const snap=async name=>{
    const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
    const to=name.startsWith("/")?name:new URL(name+".webp",gallery); if(!name.startsWith("/")) mkdirSync(gallery,{recursive:true});
    writeFileSync(to,Buffer.from(data,"base64"));
  };
  return {open,run,snap};
}

test("SwiftShader: the altimeter and the warmup pill through every state, without a wasted write",{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {open,run}=await browser(t,errors);
  await open(1920,1080); const state=await run("states()"); errors.push(...state.faults); assert.deepEqual(errors,[]);
});

test("SwiftShader: a system that asks for less motion gets a steady rim and bars that do not glide",{skip:!chrome,timeout:300000},async t=>{
  const errors=[], {open,run}=await browser(t,errors);
  await open(1280,720,true); await run("exercise(false)"); await run('drop(120,{dive:true},"calm dive")');
  const [opacity,streaks,moving]=await run('[+document.querySelector(".rush").style.opacity,getComputedStyle(document.querySelector(".rush"),"::after").display,document.querySelector(".hud").getAnimations({subtree:true}).filter(a=>/bz-rush|bz-beat/.test(a.animationName)||a.transitionProperty==="transform").length]');
  assert.ok(opacity>.2 && opacity<.5,"rim "+opacity); assert.equal(streaks,"none"); assert.equal(moving,0); assert.deepEqual(errors,[]);
});

// The first three carry the proofs: [name, how to get there].
const proofs=[["skydrop-dive-desktop",1920,1080,'drop(142,{dive:true,dropShield:3.4},"proof")'],["warmup-countdown-desktop",1920,1080,'warm(2.6,"proof")'],["skydrop-mobile-844",844,390,'drop(118,{dropShield:3.4},"proof")']];
const screens=[[1920,1080],[390,844],[844,390],[1280,720],[320,568],[568,320],[360,640],[667,375],[768,1024],[1024,768],[430,932],[375,667],[740,360],[932,430],[640,900]];
test("SwiftShader: both panels stay clear of every panel, chip and thumb button from 320 to 1920",{skip:!chrome,timeout:600000},async t=>{
  const errors=[], only=process.env.BZ_ONLY, queue=screens.filter(([w,h])=>!only || only.split(",").includes(w+"x"+h)), code=await bundle();
  // A few browsers side by side: every screen is a page of its own, so none can touch another.
  // All of them settle before the test ends, so that one failure leaves no browser behind.
  const ends=await Promise.allSettled(Array.from({length:Math.min(5,queue.length)},async()=>{
    const {open,run,snap}=await browser(t,errors,code);
    while(queue.length) {
      const [width,height]=queue.shift(), label=width+"x"+height;
      await open(width,height); await run("exercise(false)");
      if(process.env.BZ_SHOTS) for(const [name,go] of [["warm",'warm(7.4,"w")'],["soon",'warm(2.4,"s")'],["shield",'drop(142,{dropShield:3.4},"d")'],["dive",'drop(104,{dive:true},"d")']]) { await run(go); await snap(process.env.BZ_SHOTS+"/"+label+"-"+name+".webp"); }
      const state=await run("sweep()");
      t.diagnostic(label+" faults "+state.faults.length); assert.equal(state.gl,0); errors.push(...state.faults.map(f=>label+" "+f));
    }
  }));
  for(const end of ends) if(end.status==="rejected") throw end.reason;
  assert.deepEqual(errors,[]);
});

test("SwiftShader: the proofs, on the streamed map",{skip:!chrome || !capture,timeout:600000},async t=>{
  const errors=[], {open,run,snap}=await browser(t,errors);
  for(const [name,width,height,go] of proofs) {
    await open(width,height); await run("exercise(true)"); const state=await run(go); await snap(name); errors.push(...state.faults.map(f=>name+" "+f));
  }
  assert.deepEqual(errors,[]);
});

test("the three proofs ship",()=>{
  for(const [name] of proofs) { const file=readFileSync(new URL(name+".webp",gallery)); assert.equal(file.toString("latin1",8,12),"WEBP"); assert.ok(file.length>20000,name); }
});
