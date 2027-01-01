import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {setFlagsFromString} from "node:v8";
import {runInNewContext} from "node:vm";
import * as THREE from "three";
import {build} from "vite";
import {iconBtn} from "../src/icons.js";
import {createViewmodel} from "../src/games/blockzero/viewmodel.js";
import {cleanBuild,GUNS} from "../src/games/blockzero/weapons.js";

// First person ---------------------------------------------------------------
function hands(t,id="bx14",change={}) {
  const camera=new THREE.PerspectiveCamera(60,16/9); camera.sunDir=new THREE.Vector3(0,1,0);
  const model=createViewmodel({sunDir:camera.sunDir,sunColor:[1,1,1],katana:async()=>null});
  t.after(()=>model.dispose());
  model.equip([{id,build:cleanBuild(id,{})}]);
  const view={gun:id,knife:false,visible:true,grounded:true,ads:0,sprint:0,speed:0,slide:0,throwing:0,melee:0,mantle:0,blocked:0,
    lookX:0,lookY:0,shade:1,indoor:0,strafe:0,time:0,reload:0,swap:0,mag:20,motion:1,...change};
  const step=(n=1,next={},dt=1/60)=>{ Object.assign(view,next); for(let i=0;i<n;i++) { view.time+=dt; model.update(dt,view,camera); } };
  // The pose as pitch, yaw, roll and place.
  const pose=()=>{ const {quaternion:q,position:p}=model.gun.root, e=new THREE.Euler().setFromQuaternion(q,"YXZ"); return {pitch:e.x,yaw:e.y,roll:e.z,x:p.x,y:p.y,z:p.z}; };
  const sight=()=>new THREE.Vector3().fromArray(model.gun.sight).applyQuaternion(model.gun.root.quaternion).add(model.gun.root.position);
  step(60);
  return {model,view,step,pose,sight};
}
const near=(a,b,slack,label)=>assert.ok(Math.abs(a-b)<=slack,label+": "+a+" against "+b);

test("the gun trails a turn of the head, catches up without swinging past and never runs off",t=>{
  const h=hands(t,"bx14",{}), rest=h.pose();
  h.step(40,{lookX:.05,lookY:.04}); const left=h.pose();
  assert.ok(left.yaw<rest.yaw-.02 && left.x>rest.x+.002,"a turn to the left leaves the muzzle on the right");
  assert.ok(left.pitch<rest.pitch-.01,"a look up leaves it low");
  h.step(40,{lookX:-.05,lookY:-.04}); const right=h.pose();
  near(right.yaw-rest.yaw,rest.yaw-left.yaw,1e-3,"both sides alike");
  h.step(60,{lookX:.224,lookY:.224}); assert.ok(Math.abs(h.pose().yaw)<.08,"a flick meets a soft limit");
  h.view.lookX=h.view.lookY=0;
  let last=Math.abs(h.pose().yaw);
  for(let i=0;i<60;i++) { h.step(); const now=h.pose().yaw; assert.ok(now<1e-4,"swings past"); assert.ok(Math.abs(now)<=last+1e-6,"comes straight back"); last=Math.abs(now); }
  assert.ok(last<1e-3,"home within a second");
  // The same half second of turning at 30 and at 240 frames a second.
  const slow=hands(t), fast=hands(t); slow.step(6,{lookX:.05},1/30); fast.step(48,{lookX:.05},1/240);
  near(slow.pose().yaw,fast.pose().yaw,2e-3,"frame rate");
});

test("down the sights four fifths of the sway are gone and every gun keeps its sight in the middle",t=>{
  for(const id of GUNS) {
    const hip=hands(t,id), still=hip.pose().roll; hip.step(90,{lookX:.05}); const loose=hip.pose().roll-still;
    const aimed=hands(t,id,{ads:1}), flat=aimed.pose().roll; aimed.step(90,{lookX:.05,lookY:.05}); const tight=aimed.pose().roll-flat;
    assert.ok(loose>.005,id+" sways"); near(tight/loose,.2,.02,id+" keeps a fifth");
    for(let i=0;i<60;i++) {
      if(i%6===0) aimed.model.fire();
      aimed.step(1,{lookX:Math.sin(i)*.2,lookY:Math.cos(i)*.2,strafe:3,speed:4});
      const at=aimed.sight(); assert.ok(Math.hypot(at.x,at.y)<1e-6,id+" sight leaves the middle");
      assert.ok(Math.abs(aimed.pose().roll)<.12,id+" stays level");
    }
  }
});

test("aiming moves one way only, in and out, and a hip shot returns without a wobble",t=>{
  const h=hands(t), rest=h.pose(), off=[], miss=()=>{ const at=h.sight(); return Math.hypot(at.x,at.y); };
  for(let i=0;i<=12;i++) { h.step(1,{ads:i/12}); off.push(miss()); }
  for(let i=1;i<off.length;i++) assert.ok(off[i]<=off[i-1],"the sight comes straight in, frame "+i);
  assert.ok(off[6]<off[0]*.35 && off[12]<1e-6,"two thirds of the way at half time "+off[6]);
  const roll=h.pose().roll; assert.ok(Math.abs(roll)<.035,"a small settle "+roll);
  for(let i=0;i<30;i++) { h.step(); assert.ok(h.pose().roll<1e-4,"settles from one side"); assert.ok(miss()<1e-6,"centred"); }
  for(let i=12;i>=0;i--) h.step(1,{ads:i/12});
  h.step(60); near(h.pose().x,rest.x,1e-3,"back at the hip");
  for(const id of ["bx14","breach12","magnum"]) {
    const g=hands(t,id), z=g.pose().z; g.model.fire(); let peak=0, low=Infinity;
    for(let i=0;i<60;i++) { g.step(); const d=g.pose().z-z; peak=Math.max(peak,d); low=Math.min(low,d); }
    assert.ok(peak>.004 && peak<.09,id+" kick "+peak); assert.ok(low>-1e-4,id+" swings past "+low); near(g.pose().z,z,1e-4,id+" settles");
  }
});

test("a slide rolls and drops the gun, then snaps it upright; the sights stay level",t=>{
  const h=hands(t,"bx14",{speed:0}), rest=h.pose();
  h.step(1,{slide:.6}); const first=h.pose().roll; h.step(24); const low=h.pose();
  assert.ok(first-rest.roll<.08,"it eases in, "+first);
  assert.ok(low.roll-rest.roll>.3 && low.roll-rest.roll<.38,"cant "+(low.roll-rest.roll));
  assert.ok(rest.y-low.y>.015 && rest.y-low.y<.045,"drop "+(rest.y-low.y));
  h.view.slide=0; let last=low.roll;
  for(let i=0;i<18;i++) { h.step(); const now=h.pose().roll; assert.ok(now<=last+1e-6 && now>rest.roll-.004,"one clean way back"); last=now; }
  near(last,rest.roll,.02,"upright within 0.3 s"); h.step(40); near(h.pose().roll,rest.roll,1e-6,"exactly upright");
  const aimed=hands(t,"bx14",{ads:1}), level=aimed.pose().roll; aimed.step(30,{slide:.6}); near(aimed.pose().roll,level,1e-6,"sighted");
});

test("with motion off nothing but the shot moves the gun",t=>{
  for(const motion of [false,0]) for(const knife of [false,true]) {
    const h=hands(t,"bx14",{motion}), at=()=>{ const o=knife?h.model.root.children.find(n=>n.isMesh && n.visible && n.scale.x<0):h.model.gun.root; return [...o.position.toArray(),...o.quaternion.toArray()]; };
    h.step(30,{knife}); const rest=at();
    for(let i=0;i<120;i++) {
      h.step(1,{lookX:Math.sin(i)*.2,lookY:Math.cos(i)*.2,speed:5,strafe:4,slide:i%60<30?.5:0});
      at().forEach((v,n)=>near(v,rest[n],1e-7,"moved "+(knife?"blade ":"gun ")+n));
    }
  }
  const h=hands(t,"bx14",{motion:false}), z=h.pose().z; h.model.fire(); h.step(3); assert.ok(h.pose().z>z+.003,"the shot still kicks");
});

test("a frame of the gun in hand allocates nothing and adds nothing to the scene",t=>{
  setFlagsFromString("--expose-gc"); const gc=runInNewContext("gc");
  const states={hip:{ads:0,sprint:0,slide:0},aim:{ads:1},half:{ads:.5},slide:{ads:0,slide:.5},sprint:{slide:0,sprint:1}};
  for(const id of ["bx14","breach12","longbow","gl40","m9"]) {
    const h=hands(t,id,{speed:4.5,strafe:1}), census=()=>{ const out=new Set(); h.model.scene.traverse(o=>{ out.add(o); if(o.geometry) out.add(o.geometry); if(o.material) out.add(o.material); }); return out; };
    const before=census(), camera=new THREE.PerspectiveCamera(60,16/9); camera.sunDir=new THREE.Vector3(0,1,0);
    const batch=()=>{ const {view,model}=h; for(let i=0;i<6000;i++) { view.time+=.016; view.lookX=Math.sin(i*.1)*.04; model.update(1/60,view,camera); } };
    for(let lap=0;lap<2;lap++) for(const name in states) { Object.assign(h.view,states[name]); batch(); }
    for(const name in states) {
      Object.assign(h.view,states[name]); batch();
      let least=Infinity;
      for(let i=0;i<8 && least>=2;i++) { gc(); const from=process.memoryUsage().heapUsed; batch(); least=Math.min(least,(process.memoryUsage().heapUsed-from)/6000); }
      t.diagnostic(id+" "+name+" "+least.toFixed(2)+" bytes a frame"); assert.ok(least<2,id+" "+name+" "+least+" bytes a frame");
    }
    const after=census(); assert.equal(after.size,before.size); for(const o of after) assert.ok(before.has(o),"something new in the view");
  }
});

// The live HUD ---------------------------------------------------------------
// Real match, theatre, feed, HUD and touch controls in SwiftShader. Set
// BZ_WAVE35B_CAPTURE=1 to also stream the maps and export the three proofs.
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
  const visible=n=>n && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(a,b)=>a.right>b.left+.5 && a.left<b.right-.5 && a.top<b.bottom-.5 && a.bottom>b.top+.5;
  const faults=new Map(), check=(ok,label)=>{ if(!ok) { const key=label.replace(/^turn \\d+/,"turn").replace(/ \\|.*/,""); if(!faults.has(key)) faults.set(key,label); } };
  const name=n=>n.id||n.dataset.action||n.dataset.tool||n.className;
  const SOLID=".match,.sweep,.sweep.scan b,.mate,.frag,.net,.ring-strip,.vitals,.arsenal,.talk,.corner button,.bz-touch button,.hudtop button,.medal,.multi,.radio,.line-banner,.storm,.supply-toast";
  const show=r=>[r.left,r.top,r.right,r.bottom].map(Math.round).join(" ");
  /** What a ping paints: the whole marker, or a chip with its pointer. */
  const painted=n=>n.classList.contains("edge")?[box(n.querySelector("i")),box(n.querySelector("span"))]:[box(n)];
  function layout(where) {
    const solid=all(SOLID).filter(visible);
    for(const [i,n] of solid.entries()) {
      const a=box(n);
      check(a.left>=0 && a.right<=innerWidth && a.top>=0 && a.bottom<=innerHeight,where+": "+name(n)+" leaves the screen");
      if(n.matches(".storm,.medal,.hudtop button")) for(const o of solid) if(o!==n && !n.contains(o)) check(!meet(a,box(o)),where+": "+name(n)+" meets "+name(o)+" | "+show(a)+" | "+show(box(o)));
    }
    for(const n of all(".ping").filter(visible)) for(const a of painted(n)) {
      check(a.left>=0 && a.right<=innerWidth && a.top>=0 && a.bottom<=innerHeight,where+": a ping leaves the screen");
      for(const o of solid) check(o.matches(".radio") && n.classList.contains("edge") || !meet(a,box(o)),where+": "+n.className+" meets "+name(o)+" | "+show(a)+" | "+show(box(o)));
    }
    // The smallest phones have thumb buttons all round the middle, so three chips may touch there. Never a button.
    const chips=all(".ping.edge").filter(visible);
    for(const [i,n] of chips.entries()) for(const o of chips.slice(i+1)) check(Math.min(innerWidth,innerHeight)<=320 || !painted(n).some(a=>painted(o).some(b=>meet(a,b))),where+": two chips in one place");
    for(const n of [document.documentElement,document.body,root,...all(".storm,.ping span")]) check(n.scrollWidth<=n.clientWidth,where+": "+name(n)+" overflows");
  }

  window.exercise=async (mode,proof,map)=>{
    const battle=mode!=="tdm", world=mapWorld(map);
    const gl=canvas.getContext("webgl2",{powerPreference:"low-power",preserveDrawingBuffer:true});
    const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    if(!device.includes("SwiftShader")) throw Error(device);
    const settings={overlay:!battle,graphics:"high",shadows:true,aa:"smaa",bloom:true,fov:85,keys:{},motion:true};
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
    const match=createMatch({world,mode,squadSize:4,roster,seed:35}), [p,a,b,c]=match.list;
    for(const q of match.list) q.shield=0;
    match.step();
    const [x,y,z,tx,ty,tz]=SPOT[map];
    Object.assign(p,{x,y,z,yaw:Math.atan2(x-tx,z-tz),pitch:Math.atan2(ty-y-1.6,Math.hypot(x-tx,z-tz)),hp:battle?64:91});
    Object.assign(a,{x:x-14,y,z:z+9,hp:92}); Object.assign(b,{x:x+6,y,z:z+12,hp:46}); Object.assign(c,{x:x+5,y,z:z-60});
    if(battle) Object.assign(match.ring,{x:0,z:0,phase:2,hold:0,left:42,radius:400,closing:true,active:mode==="resurgence"});
    theatre.attach(match,p.id); theatre.post?.resize();
    if(proof) await theatre.map.details.start?.();
    for(let i=0;i<45;i++) { theatre.capture(); theatre.render(1/60,{mode:"play"}); }
    const input=createInput({element:canvas,settings,initialDevice:touch?"touch":"kbm"});
    const hud=createHud(root,{label:input.label,touch});
    hud.show(true); hud.device(input.device);
    const feed=createFeed({theatre,hud,manifest:world.manifest,settings});
    const extra={camera,online:true,device:input.device,ping:38,telemetry:{rttMs:38,jitterMs:4,quality:"excellent",packetLossPct:0}};
    const tick=(dt=1/60)=>feed.update(dt,extra);
    /** A call whose spot shows at these pixels. */
    const ray=new T.Vector3();
    function call(kind,sx,sy,distance) {
      ray.set(sx/innerWidth*2-1,1-sy/innerHeight*2,.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(distance).add(camera.position);
      return {x:ray.x,y:ray.y,z:ray.z,kind,distance,alpha:1,screen:{}};
    }
    tick(); await document.fonts.ready; await frame(); await frame();
    const W=innerWidth, H=innerHeight, mx=W/2, my=H/2, high=92, pings=theatre.activePings=[];
    for(const [from,to,weapon] of [[4,7,"bx14"],[8,5,"longbow"]]) hud.event({type:"kill",id:from,target:to,weapon});
    if(battle || touch) hud.said({team:true,name:"Nova",text:"Hold",side:"#62f7e3"});

    // Three calls in the open and one right on the crosshair.
    const open=touch?[["move",mx+W*.1,my-14],["vehicle",mx-W*.14,my+6],["danger",mx,my+20]]:[["move",W*.33,H*.47],["vehicle",W*.63,H*.4],["danger",mx+12,my+44]];
    for(const [kind,sx,sy] of open) pings.push(call(kind,sx,sy,42));
    tick(.3); await frame();
    const marks=all(".ping");
    check(marks.length===3,"three markers");
    for(const [i,[kind]] of open.entries()) {
      check(marks[i].classList.contains(kind),"class "+kind);
      const art=[...marks[i].querySelectorAll("svg")].filter(visible);
      check(art.length===1 && art[0].dataset.kind===kind,"one badge of its own for "+kind);
      check(marks[i].querySelector("em").textContent==="42 M","distance of "+kind);
    }
    check(new Set(marks.map(n=>n.querySelector(".hem").getAttribute("d"))).size===1,"shared markup");
    check(new Set(marks.map(n=>getComputedStyle(n).color)).size===3,"three colours");

    // The fade around the crosshair.
    const pin=pings[2], opacity=()=>Number(marks[2].style.opacity), at=(sx,sy)=>{ Object.assign(pin,call("danger",sx,sy,42)); tick(0); return opacity(); };
    const fades=[at(mx,my),at(mx+60,my+high/2),at(mx,my+high+50),at(mx+85,my+high/2),at(mx+102,my+high/2)];
    check(fades[0]===.28 || touch && marks[2].classList.contains("edge"),"faint at the crosshair "+fades);
    // Phones have panels this close, which turn the marker into a chip.
    if(!touch) check(fades[1]===.28 && fades[2]===.28 && fades[3]>.35 && fades[3]<.95 && fades[4]===1,"a ramp around it "+fades);
    Object.assign(pin,call(...open[2],42)); tick(0);

    // No storm inside the ring, and none outside a battle.
    const edge=$(".gas-edge"), pill=$(".storm");
    check(edge.hidden && pill.hidden,"no gas inside the ring");
    const settle=n=>{ for(let i=0;i<n;i++) tick(); };
    if(battle) {
      match.ring.radius=Math.max(4,Math.hypot(p.x,p.z)-27); settle(40); await frame();
      check(visible(edge) && visible(pill),"gas outside the ring");
      check(pill.textContent==="STORM DAMAGE · MOVE TO SAFE ZONE","warning "+pill.textContent);
      check(getComputedStyle(pill).pointerEvents==="none" && getComputedStyle(edge).pointerEvents==="none","never takes a press");
      const light=Number(edge.style.opacity); check(light>.7 && light<1,"strength "+light);
      check(getComputedStyle(edge).backgroundImage!==getComputedStyle($(".wound")).backgroundImage,"its own look");
      match.ring.radius=2; settle(60); check(Number(edge.style.opacity)===1,"stronger further out");
      match.ring.warmup=3; settle(30); check(edge.hidden && pill.hidden,"no gas before the drop"); match.ring.warmup=0;
      match.ring.radius=400; settle(30); check(edge.hidden && pill.hidden,"gone inside the ring");
      match.ring.radius=Math.max(4,Math.hypot(p.x,p.z)-27); settle(40);
    } else { feed.view.outside=40; settle(30); check(edge.hidden && pill.hidden,"no gas in "+mode); }
    layout("open");

    const reduced=()=>document.getAnimations().filter(a=>a.playState==="running" && /bz-ping|bz-drift/.test(a.animationName)).length;
    const moving=reduced(); settings.motion=false; tick(); await frame(); check(reduced()===0,"motion off"); settings.motion=true; tick();
    pin.kind="danger"; Object.assign(pin,call("danger",mx+W*.3,my-10,42)); tick(0); await frame();
    check(reduced()>0,"the danger badge pulses");

    window.drawn=null;
    if(proof) {
      Object.assign(pin,call(...open[2],42));
      if(!touch) { const side=new T.Vector3(70,-4,20).applyQuaternion(camera.quaternion).add(camera.position); pings.push({x:side.x,y:side.y,z:side.z,kind:"vehicle",distance:73,alpha:1,screen:{}}); }
      tick(.3); theatre.post(); theatre.post(); await frame(); layout("proof");
      window.drawn={calls:stage.renderer.info.render.calls};
    }

    // Everywhere the view can turn: chips glide round every panel and keep to the free space.
    window.sweep=async()=>{
      const home=camera.quaternion.clone(), turn=new T.Quaternion(), up=new T.Vector3(0,1,0), nodes=all(".ping"), grown=new MutationObserver(()=>{});
      pings.length=0;
      for(const [i,kind] of ["move","vehicle","danger"].entries()) pings.push({x:camera.position.x+Math.cos(i*.9)*40,y:camera.position.y+i*9-9,z:camera.position.z+Math.sin(i*.9)*40,kind,distance:140-i*49,alpha:1,screen:{}});
      grown.observe($(".pings"),{childList:true,subtree:true});
      let chips=0;
      for(let i=0;i<96;i++) {
        camera.quaternion.copy(home).premultiply(turn.setFromAxisAngle(up,i/96*Math.PI*2)); camera.updateMatrixWorld(true);
        tick(.05); layout("turn "+i);
        for(const n of nodes) if(!n.hidden && n.classList.contains("edge")) { chips++; check(visible(n.querySelector("u")) && !visible(n.querySelector("b")),"chip has a pointer and no word"); check(/^rotate\\(-?[\\d.]+rad\\)$/.test(n.querySelector("u").style.transform),"pointer"); }
      }
      check(all(".ping").every((n,i)=>n===nodes[i]),"pool replaced");
      const words=grown.takeRecords().filter(r=>[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1));
      check(!words.length,"elements made while turning");
      const quiet=new MutationObserver(()=>{}); quiet.observe($(".pings"),{attributes:true,childList:true,characterData:true,subtree:true});
      for(let i=0;i<40;i++) tick(0);
      check(!quiet.takeRecords().length,"an unchanged frame wrote to the markers");
      camera.quaternion.copy(home); camera.updateMatrixWorld(true);
      // Two calls from behind in one direction must both stay readable.
      const back=new T.Vector3(0,0,30).applyQuaternion(home).add(camera.position);
      pings.length=0; for(const kind of ["move","danger"]) pings.push({x:back.x,y:back.y,z:back.z,kind,distance:30,alpha:1,screen:{}});
      tick(.3); await frame(); layout("behind");
      check(all(".ping.edge").filter(visible).length===2,"both calls from behind");
      pings.length=0; tick(); check(!all(".ping").some(visible),"calls end");

      // The real gun through a slide, a shot down the sights and back.
      const gun=theatre.hands.gun.root, roll=()=>new T.Euler().setFromQuaternion(gun.quaternion,"YXZ").z, play=n=>{ for(let i=0;i<n;i++) { theatre.capture(); theatre.render(1/60,{mode:"play"}); } };
      play(30); const rest=roll(); p.slide=.6; play(20); const canted=roll(); p.slide=0; play(40);
      check(canted-rest>.25,"slide cant "+(canted-rest)); check(Math.abs(roll()-rest)<.03,"upright again "+(roll()-rest));
      p.ads=1; play(40); const s=new T.Vector3().fromArray(theatre.hands.gun.sight).applyQuaternion(gun.quaternion).add(gun.position);
      check(Math.hypot(s.x,s.y)<1e-5,"sight in the middle "+s.x+" "+s.y); p.ads=0; play(10);
      // Storm with everything else that may share the top of the screen.
      if(battle) {
        hud.event({type:"supplyInbound"}); tick(); await frame(); layout("supply notice");
        hud.round(); check(edge.hidden && pill.hidden,"a new round starts clear"); settle(40);
        p.hp=0; p.alive=false; tick(); check(!visible(edge) && !visible(pill),"gone with the player");
      }
      return {faults:[...faults.values()],chips,moving,gl:gl.getError()};
    };
    return {faults:[...faults.values()],drawn:window.drawn};
  };
  const SPOT={neonquay:[-17.84,0,2.49,-4.16,2.4,-2.06],neorebirth:[-30.3,9.08,59,-16,6.4,29]};
`;

const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const gallery=new URL("../docs/performance/blockzero-wave35b/",import.meta.url);
const capture=process.env.BZ_WAVE35B_CAPTURE==="1";

async function browser(t,errors) {
  const {output}=await build({configFile:false,logLevel:"error",define:{__ART_VERSION__:'"35b"'},
    plugins:[{name:"feel35",resolveId:id=>id==="feel35"?"\0feel35":null,load:id=>id==="\0feel35"?entry:null}],
    build:{write:false,copyPublicDir:false,target:"es2022",rolldownOptions:{input:"feel35",output:{entryFileNames:"feel.js"}}}});
  const files=new Map(output.map(f=>["/"+f.fileName,f.code??f.source]));
  const css=["style","play"].map(name=>readFileSync("src/"+name+".css","utf8")).join("\n");
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="icon" href="data:,"><style>${css}</style><body class="game"><main class="stage" data-mode="play" data-live="match">
    <canvas id="world"></canvas><div class="hudtop"><div class="tools">${iconBtn("flag","Report issue","report-issue")}${iconBtn("pause","Pause","pause")}</div></div>
    </main><script type="module" src="/feel.js"></script>`;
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
  const dir=mkdtempSync(join(scratch,"bz-35b-"));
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
  return async (width,height,mode,name,map)=>{
    const mobile=width<1080, proof=!!name && capture;
    await send("Emulation.setDeviceMetricsOverride",{width,height,mobile,deviceScaleFactor:1});
    await send("Emulation.setTouchEmulationEnabled",{enabled:mobile});
    const url="http://127.0.0.1:"+server.address().port+"/?mode="+mode+"&width="+width;
    await send("Page.navigate",{url});
    for(let i=0;i<150;i++) {
      await delay(50);
      if(await run(`location.href===${JSON.stringify(url)} && !!window.exercise`).catch(()=>false)) break;
    }
    const first=await run(`exercise("${mode}",${proof},"${map}")`);
    if(proof) {
      const {data}=await send("Page.captureScreenshot",{format:"webp",quality:96});
      mkdirSync(gallery,{recursive:true});
      writeFileSync(new URL(name+".webp",gallery),Buffer.from(data,"base64"));
    }
    return {...first,...await run("sweep()")};
  };
}

const screens=[
  [1920,1080,"tdm","combat-pings-world-desktop","neonquay"],
  [1920,1080,"resurgence","br-storm-gas-edge-desktop","neorebirth"],
  [844,390,"resurgence","combat-pings-mobile-844","neorebirth"],
  [390,844,"resurgence",null,"neorebirth"],[390,844,"tdm",null,"neonquay"],[844,390,"tdm",null,"neonquay"],
  [1280,720,"br",null,"neorebirth"],[320,568,"br",null,"neorebirth"],[640,320,"resurgence",null,"neorebirth"]
];
test("SwiftShader: pings, chips and the storm stay clear of every panel and thumb button",{skip:!chrome,timeout:600000},async t=>{
  const errors=[], run=await browser(t,errors), only=process.env.BZ_ONLY;
  for(const [width,height,mode,proof,map] of screens) {
    const label=width+"x"+height+" "+mode;
    if(only && !label.includes(only)) continue;
    const state=await run(width,height,mode,proof,map);
    t.diagnostic(label+" "+JSON.stringify({...state,faults:state.faults.length}));
    assert.equal(state.gl,0); assert.ok(state.chips>40,label+" chips "+state.chips);
    errors.push(...state.faults.map(f=>label+" "+f));
  }
  assert.deepEqual(errors,[]);
});

test("the three proofs ship",()=>{
  for(const [,,,name] of screens) if(name) {
    const file=readFileSync(new URL(name+".webp",gallery));
    assert.equal(file.toString("latin1",8,12),"WEBP"); assert.ok(file.length>20000,name);
  }
});
