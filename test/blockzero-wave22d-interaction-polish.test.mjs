// What a player feels between two states: getting out, being blown up, dropping in, drowning, watching others.
// Nobody may end up inside a wall, under the map, stuck in a seat that is gone, or behind a camera that jumps.
import test from "node:test";
import assert from "node:assert/strict";
import {setFlagsFromString} from "node:v8";
import {runInNewContext} from "node:vm";
import {PerspectiveCamera, Scene} from "three";
import {createChase, Smooth} from "../src/games/blockzero/chase.js";
import {createCollision} from "../src/games/blockzero/collision.js";
import {createInput} from "../src/games/blockzero/input.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createMatch, BTN, TICK} from "../src/games/blockzero/sim.js";
import {spectator} from "../src/games/blockzero/spectator.js";
import {createTheatre} from "../src/games/blockzero/theatre.js";
import {createFleet, pads} from "../src/games/blockzero/vehicles.js";
import {defaultLoadout} from "../src/games/blockzero/weapons.js";
import {FpsRoom} from "../worker/fps-room.js";
import * as wire from "../worker/fps-protocol.js";

const neo=mapWorld("neorebirth"), HZ=wire.TICK_RATE;
const repeat=(n,fn)=>{ for (let i=0;i<n;i++) fn(i); };
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1};
const roster=n=>Array.from({length:n},(_,id)=>({id,team:+(id===n-1 && n>1),bot:false,loadout:{primary:"bx14"}}));
const fixture=(n=1,more={})=>createMatch({world:neo,roster:roster(n),...more});
const board=(m,p,v,action=1)=>{ Object.assign(p,{x:v.x+3,y:v.y,z:v.z,shield:0,wait:0}); assert.ok(m.fleet.request(p,action)); assert.equal(p.ride,v); };
/** A repeatable stream of numbers from 0 to 1. */
const dice=(seed=7)=>()=>(seed=seed*16807%2147483647)/2147483647;
const finite=(o,keys,why)=>{ for (const k of keys) assert.ok(Number.isFinite(o[k]),why+": "+k+" is "+o[k]); };
const free=(col,p,why)=>{
  finite(p,["x","y","z"],why);
  assert.ok(!col.blocked(p.x,p.y,p.z,.36,1.82,.02),why+" stands inside a wall");
  const floor=col.ground(p.x,p.y,p.z,.24,.3);
  assert.ok(floor>=0 && p.y>=floor-.01,why+" has no ground below, "+floor);
};

// Getting out ---------------------------------------------------------------
for (const id of Object.keys(pads)) test("every seat lets go into free space beside the walls and shores of "+id,()=>{
  const {collision:col,manifest:{size}}=mapWorld(id), p={id:0,team:0,hp:100}, fleet=createFleet(id,()=>col,[p],{size}), roll=dice(11);
  let tight=0, tried=0, chutes=0;
  for (let i=0;i<60000 && tight<400;i++) {
    const v=fleet.list[i%2], x=(roll()-.5)*(size[0]-8), z=(roll()-.5)*(size[1]-8), top=col.ground(x,2+roll()*14,z,.1,0,false);
    if (!(top>=0)) continue;
    const y=v.air && i%4===1?top+6+roll()*8:top;
    if (y>40 || col.blocked(x,y,z,v.r,v.height,.08)) continue;
    // Only poses with a wall, a drop or water within reach of a door are of interest here.
    const hemmed=col.blocked(x,y,z,v.r+1.1,1.7,.5) || [0,1,2,3].some(k=>!(col.ground(x+Math.cos(k*1.57)*(v.r+1),y,z+Math.sin(k*1.57)*(v.r+1),.2,.4,false)>=y-2));
    if (!hemmed) continue;
    tight++;
    for (const other of fleet.list) if (other!==v) Object.assign(other,{x:900,z:900});
    Object.assign(v,{x,y,z,yaw:roll()*6.28,seats:[0,null,null,null],team:0});
    const seat=tight%4; v.seats=[0,1,2,3].map(k=>k===seat?0:null); Object.assign(p,{ride:v,seat,chute:false,eject:false,x,y,z});
    tried++;
    assert.ok(fleet.exit(p),"refused at "+[x,y,z]); assert.equal(p.ride,null); assert.deepEqual(v.seats,[null,null,null,null]); assert.equal(v.team,null);
    free(col,p,id+" "+v.kind+" at "+[x,y,z].map(n=>n.toFixed(2))); chutes+=p.chute;
  }
  assert.ok(tried>=150,"only "+tried+" tight poses"); assert.ok(chutes>0,"some of them were in the air");
});

/** An island in the void with whatever stands on it. */
function yard(extra=[],players=[{id:0,team:0,hp:100}],half=30) {
  const col=createCollision([[0,-.5,0,half,.5,half,0,0,0],...extra]), size=[120,120], blasts=[];
  const fleet=createFleet("neorebirth",()=>col,players,{size,hit(){},explode:v=>blasts.push(v)});
  Object.assign(fleet.list[1],{x:-50,z:-50}); Object.assign(fleet.list[2],{x:-50,z:50});
  const v=fleet.list[0]; Object.assign(v,{x:0,y:0,z:0,yaw:0});
  const seat=(p,i=0,hull=v)=>{ hull.seats[i]=p.id; hull.team=0; Object.assign(p,{ride:hull,seat:i,x:hull.x,y:hull.y,z:hull.z}); };
  return {col,fleet,v,players,blasts,seat};
}
test("the rider takes the free door, the tail, or the roof when walls stand on every side",()=>{
  const wall=(x,z,hx,hz)=>[x,2,z,hx,2,hz,0,0,0], W=2.4;
  const left=wall(-W,0,.1,6), right=wall(W,0,.1,6), front=wall(0,-W,6,.1), back=wall(0,W,6,.1);
  const leave=walls=>{ const y=yard(walls), [p]=y.players; y.seat(p); assert.ok(y.fleet.exit(p)); free(y.col,p,walls.length+" walls"); return p; };
  const own=leave([]); assert.ok(own.x<-2 && Math.abs(own.z)<.1,"the driver's own door");
  assert.ok(leave([left]).x>2,"the other door"); assert.ok(leave([left,right]).z>2,"over the tail");
  assert.ok(leave([left,right,back]).z<-2,"over the nose");
  const up=leave([left,right,front,back]); assert.ok(Math.hypot(up.x,up.z)<.01 && up.y>2.1,"onto the roof"); assert.ok(up.eject && !up.grounded);
});
test("at the shore everybody steps out on land, and at a cliff on the level side",()=>{
  for (let a=0;a<6.28;a+=.35) for (let seat=0;seat<4;seat++) {
    const y=yard(), [p]=y.players; Object.assign(y.v,{x:28.5,z:28.5,yaw:a}); y.seat(p,seat);
    assert.ok(y.fleet.exit(p)); free(y.col,p,"shore at yaw "+a); assert.equal(p.y,0); assert.ok(p.grounded);
    const hill=yard([[0,4,0,5,4,5,0,0,0]]), [q]=hill.players; Object.assign(hill.v,{x:3,y:8,z:0,yaw:a}); hill.seat(q,seat);
    assert.ok(hill.fleet.exit(q)); assert.equal(q.y,8,"nobody walks off the cliff at yaw "+a); assert.ok(q.grounded && !q.eject);
  }
});
test("over open water a pilot stays aboard, but a wreck lets go of everybody",()=>{
  const y=yard([],[{id:0,team:0,hp:100},{id:1,team:0,hp:100}]), [p,q]=y.players, h=y.fleet.list[1]; Object.assign(h,{x:55,y:20,z:0}); y.seat(p,0,h); y.seat(q,1,h);
  assert.equal(y.fleet.request(p,1),false); assert.equal(p.ride,h); assert.equal(h.seats[0],0);
  y.fleet.damage(h,{id:9,team:1},9999); assert.equal(p.ride,null); assert.equal(q.ride,null); finite(p,["x","y","z"],"pilot"); finite(q,["x","y","z"],"gunner"); assert.ok(p.chute && q.chute);
});
test("four riders who leave together do not end up inside each other",()=>{
  const y=yard([],Array.from({length:4},(_,id)=>({id,team:0,hp:100}))); y.players.forEach((p,i)=>y.seat(p,i));
  for (const p of y.players) { assert.ok(y.fleet.exit(p)); free(y.col,p,"rider "+p.id); }
  for (const p of y.players) for (const q of y.players) if (p!==q) assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>.7,p.id+" and "+q.id);
});

// Blown up ------------------------------------------------------------------
for (const index of [0,1]) test("an explosion under a driver and a passenger gives both their legs, view and weapon back: "+["rover","heli"][index],()=>{
  const m=fixture(3), [p,q,foe]=m.list, v=m.vehicles[index], camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false});
  board(m,p,v); board(m,q,v); assert.equal(q.seat,1); if (index) v.y+=14;
  repeat(30,()=>m.step({0:{...idle,moveZ:1,buttons:BTN.sprint}}));
  t.attach(m,p.id); repeat(20,()=>t.render(1/60)); assert.equal(t.hands.scene.visible,false); assert.ok(Math.hypot(camera.position.x-v.x,camera.position.z-v.z)>4,"in the chase view");
  p.shield=q.shield=9;   // the blast itself is another matter, see below
  m.fleet.damage(v,foe,9999); assert.equal(v.hp,0);
  assert.deepEqual(v.seats,[null,null,null,null]); assert.equal(v.team,null);
  assert.deepEqual([v.speed,v.side,v.lift,v.roll,v.pitch,v.boost,v.ai.moveX,v.ai.moveZ,v.ai.buttons],[0,0,0,0,0,false,0,0,0],"no jets and nobody at the controls");
  for (const r of [p,q]) { assert.equal(r.ride,null); assert.equal(r.seat,-1); finite(r,["x","y","z","vx","vy","vz","yaw","pitch"],"thrown out"); assert.ok(!neo.collision.blocked(r.x,r.y,r.z,.36,1.82,.02)); }
  t.react(m.drain()); t.capture(); t.render(1/60);
  assert.equal(t.hands.scene.visible,true,"the weapon is up again"); assert.ok(Math.hypot(camera.position.x-p.x,camera.position.y-p.y-1.6,camera.position.z-p.z)<.6,"the view is back in the head");
  assert.equal(t.fleet.models[index].root.visible,false);
  // Down to the ground, then both can walk and fire like anybody else.
  repeat(9/TICK,()=>m.step({0:idle,1:idle})); m.drain();
  for (const r of [p,q]) { assert.ok(r.alive && r.grounded && !r.chute && !r.eject); r.shield=0; }
  const shots=p.guns[p.gun].mag, at={x:p.x,z:p.z}; repeat(60,()=>m.step({0:{...idle,yaw:p.yaw,buttons:BTN.fire,moveZ:-1},1:idle}));
  assert.ok(p.guns[p.gun].mag<shots,"fires"); assert.ok(Math.hypot(p.x-at.x,p.z-at.z)>.1,"walks"); t.dispose();
});
test("a blast that kills the crew leaves no seat, no chase view and no wheel behind either",()=>{
  const m=fixture(3), [p,q,foe]=m.list, [v]=m.vehicles, camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false});
  board(m,p,v); board(m,q,v); t.attach(m,p.id); repeat(20,()=>t.render(1/60)); m.fleet.damage(v,foe,9999);
  for (const r of [p,q]) { assert.equal(r.alive,false); assert.equal(r.ride,null); assert.equal(r.seat,-1); }
  const draw=()=>{ t.capture(); m.step({0:idle,1:idle}); t.react(m.drain()); t.render(TICK); finite(camera.position,["x","y","z"],"death view"); }; draw(); assert.ok(p.deaths===1 && foe.kills===2);
  repeat(5/TICK,draw); assert.ok(p.alive && !p.ride); assert.equal(t.hands.scene.visible,true); assert.ok(Math.hypot(camera.position.x-p.x,camera.position.z-p.z)<.3); t.dispose();
});
test("whoever has just bailed out is left alone by the wreck behind",()=>{
  const m=fixture(3), [p,q,foe]=m.list, v=m.vehicles[1]; board(m,p,v); board(m,q,v); v.y+=16;
  assert.ok(m.fleet.request(p,1)); assert.ok(p.chute); m.step({0:idle,1:idle}); const {x,y,z}=p;
  m.fleet.damage(v,foe,9999); assert.deepEqual([p.x,p.y,p.z],[x,y,z]); assert.equal(q.ride,null); assert.ok(p.chute && q.chute);
  repeat(9/TICK,()=>m.step({0:idle,1:idle})); assert.ok(p.grounded && !p.chute); assert.equal(p.ride,null);
});

// From the practice into the sky -------------------------------------------------
test("the sky-drop takes everybody out of the seats of the practice and cleans the scene",()=>{
  const m=createMatch({world:neo,mode:"resurgence",seed:7,player:{name:"Ann",loadout:defaultLoadout()}}), me=m.list.find(p=>!p.bot), mate=m.list.find(p=>p!==me && p.team===me.team), v=m.vehicles[1];
  for (const p of m.list) p.brain=null;
  board(m,me,v); board(m,mate,v); v.y+=10; const camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false}); t.attach(m,me.id);
  let cleared=0; const clear=t.fx.clear; t.fx.clear=()=>{ cleared++; clear(); };
  const fly=()=>{ t.capture(); m.step({[me.id]:{...idle,moveZ:1,buttons:BTN.jump}}); t.react(m.drain()); t.render(TICK); finite(camera.position,["x","y","z"],"camera"); };
  while (m.warmup>0) { assert.equal(cleared,0); fly(); }
  assert.equal(cleared,1,"once, at the drop"); assert.equal(t.hands.scene.visible,true);
  for (const p of m.list) { assert.ok(!p.ride); assert.ok(p.sky && p.chute && p.alive); }
  for (const [i,h] of m.vehicles.entries()) { assert.deepEqual(h.seats,[null,null,null,null]); assert.equal(h.team,null); assert.equal(h.speed,0); assert.deepEqual([h.x,h.y,h.z],pads.neorebirth[i].slice(0,3)); }
  repeat(60,fly); assert.equal(cleared,1); assert.ok(Math.hypot(camera.position.x-me.x,camera.position.z-me.z)<1,"first person all the way down"); t.dispose();
});
test("a room empties its vehicles at the drop as well",()=>{
  const room=new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:8,random:dice(3),warmup:2}), [p]=room.players, v=room.vehicles[0];
  for (const q of room.players) q.isBot=false;
  Object.assign(p,{x:v.x+3,y:v.y,z:v.z}); assert.ok(room.fleet.request(p,1)); repeat(2*HZ-1,()=>room.tick()); assert.equal(p.ride,v); room.tick(); assert.equal(room.warmupEnd,0);
  assert.equal(p.ride,null); assert.ok(p.y>v.y+20); assert.deepEqual(v.seats,[null,null,null,null]); assert.equal(v.team,null);
});
test("a new life starts with a weapon that is ready and with none of the old keys",()=>{
  const m=fixture(), [p]=m.list, g=p.guns[p.gun]; g.mag=1; repeat(20,()=>m.step({0:{...idle,buttons:BTN.reload|BTN.ads}})); assert.ok(p.reloading);
  Object.assign(p,{held:3,shells:2}); m.spawn(p); assert.deepEqual([p.reloading,p.reload,p.reloadFor,p.shells,p.held,p.ads,p.throwing,p.grab],[false,0,0,0,0,0,0,null]);
  p.shield=0; repeat(90,()=>m.step({0:idle})); const mag=p.guns[p.gun].mag; repeat(12,()=>m.step({0:{...idle,buttons:BTN.fire}})); assert.ok(p.guns[p.gun].mag<mag);

  const win=new EventTarget(), doc=new EventTarget(), element=new EventTarget(); win.navigator={getGamepads:()=>[]}; doc.defaultView=win; doc.hidden=false; doc.pointerLockElement=element; doc.exitPointerLock=()=>{}; element.ownerDocument=doc;
  const input=createInput({element,initialDevice:"kbm",settings:{holdAds:false,holdCrouch:false}}), press=code=>{ for (const type of ["keydown","keyup"]) win.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{code})); };
  const hint={vehicle:{kind:"rover"},seat:1}; input.sample(TICK,hint); press("ControlLeft"); assert.ok(input.sample(TICK,hint).buttons&BTN.crouch,"latched");
  press("KeyF"); press("Space"); press("Digit5"); input.spawn(0); const fresh=input.sample(TICK); assert.deepEqual([fresh.buttons,fresh.vehicle||0,fresh.streak,fresh.slot],[0,0,-1,-1]); input.dispose();
});

// The water -----------------------------------------------------------------
test("nobody falls for ever: the water takes them in every rule set, alone and in a room",()=>{
  const {collision:col,manifest:{size}}=neo; let sea; for (let x=-size[0]/2+2;!sea && x<size[0]/2;x+=2) for (let z=-size[1]/2+2;z<size[1]/2;z+=2) if (!Number.isFinite(col.ground(x,40,z,2,0))) { sea={x,z}; break; }
  assert.ok(sea,"this map has a shore");
  for (const rules of [undefined,{headshots:true}]) {
    const m=createMatch({world:neo,roster:roster(2),rules}), [p]=m.list; Object.assign(p,{...sea,y:3,vy:0,shield:0,grounded:false}); repeat(4/TICK,()=>p.alive && m.step({0:idle})); assert.equal(p.alive,false,JSON.stringify(rules)); assert.equal(p.deaths,1);
    // Any other fall still spares a player of a headshots match.
    if (rules) { const [,q]=m.list; q.shield=0; m.hurt(q,q,60,"fall"); assert.equal(q.hp,q.maxHp); }
  }
  for (const [rules,mode] of [[{},"tdm"],[{headshots:true},"tdm"],[{},"resurgence"]]) {
    const room=new FpsRoom({map:"neorebirth",mode,rules,targetPlayers:8,random:dice(5),warmup:mode==="resurgence"?3:0}), [p]=room.players; for (const q of room.players) q.isBot=false;
    const sink=()=>Object.assign(p,{...sea,y:3,vy:0,grounded:false,chute:false,eject:false});
    if (room.warmupEnd) { sink(); repeat(2*HZ,()=>room.tick()); assert.ok(p.hp>0 && p.y>=0,"the practice puts them back"); while (room.warmupEnd) room.tick(); }
    const deaths=p.deaths; sink(); p.sky=false; repeat(3*HZ,()=>p.hp && room.tick()); assert.equal(p.hp,0,mode+JSON.stringify(rules)); assert.equal(p.deaths,deaths+1); assert.ok(p.y>-20,"at once, not after "+p.y);
  }
});

// The driver's camera -----------------------------------------------------------
test("at 120 Hz the chase camera stays smooth, bounded and out of every wall",()=>{
  for (const [id,index] of [["neorebirth",0],["neorebirth",1],["coastalmeridian",0],["verdantnexus",1]]) {
    const world=mapWorld(id), col=world.collision, m=createMatch({world,size:1}), [p]=m.list, v=m.vehicles[index], camera=new PerspectiveCamera(60,16/9,.05,900), chase=createChase(col), wide=new Smooth(15), roll=dice(7);
    v.seats[0]=p.id; Object.assign(p,{ride:v,seat:0}); let cmd, was=null, jumps=0; const frames=120*40, name=id+" "+v.kind;
    repeat(frames,i=>{
      if (i%90===0) cmd={moveX:roll()<.4?0:roll()*2-1,moveZ:roll()<.8?1:-1,buttons:(roll()<.6?BTN.sprint:0)|(v.air?roll()<.4?BTN.jump:roll()<.4?BTN.crouch:0:0)};
      m.fleet.drive(v,cmd,TICK); chase.update(camera,v,TICK,1,wide); const c=camera.position, r=camera.rotation;
      finite(c,["x","y","z"],name); finite(r,["x","y","z"],name); finite(camera,["fov"],name);
      const arm=Math.hypot(c.x-v.x,c.y-v.y-1.3,c.z-v.z); assert.ok(arm<13,name+" boom "+arm); assert.ok(camera.fov>=55.9 && camera.fov<=64.1);
      assert.ok(col.clear(v.x,v.y+1.3,v.z,c.x,c.y,c.z),name+": something between the lens and the hull in frame "+i);
      if (was) { assert.ok(Math.abs(Math.atan2(Math.sin(r.y-was.yaw),Math.cos(r.y-was.yaw)))<.03 && Math.abs(r.x-was.pitch)<.012 && Math.abs(r.z-was.roll)<.01,name+": the view jerks"); if (Math.abs(chase.boom-was.boom)>.35) jumps++; }
      was={yaw:r.y,pitch:r.x,roll:r.z,boom:chase.boom};
    });
    // Only something that swings straight into the line of sight may pull the lens in at once.
    assert.ok(jumps<=6,name+": "+jumps+" jumps in "+frames+" frames");
  }
});
test("a kerb lifts the hull at once and the camera softly, and a wall behind raises the view",()=>{
  const col=createCollision([[0,-.5,0,200,.5,200,0,0,0],[0,5,60,60,5,.5,0,0,0]]), camera=new PerspectiveCamera(60,16/9,.05,900), wide=new Smooth(15), chase=createChase(col), v={id:1,air:false,x:0,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,boost:false};
  const run=(n,fn=()=>{})=>repeat(n,i=>{ fn(i); chase.update(camera,v,TICK,1,wide); }); run(240); const {y}=camera.position; let last=y, step=0; v.y=.4;
  run(120,()=>{ step=Math.max(step,camera.position.y-last); last=camera.position.y; }); assert.ok(step>0 && step<.04,"largest step "+step); assert.ok(Math.abs(camera.position.y-y-.4)<.01);
  const tilt=camera.rotation.x; v.y=0; v.z=57; run(1); run(240); assert.ok(camera.position.z<59.5); assert.ok(camera.rotation.x<tilt-.2,"looks down from "+camera.rotation.x); assert.ok(camera.position.y>2.4);
  v.x=100; v.z=-80; run(1); assert.ok(Math.abs(camera.position.x-100)<.01 && camera.position.z>-80 && camera.position.z<-70,"a hull that was moved is followed at once");
});
test("the hull is drawn between two ticks and never flickers at the end of the boom",()=>{
  const m=fixture(), [p]=m.list, [v]=m.vehicles, camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false}); board(m,p,v); t.attach(m,p.id);
  t.capture(); const x=v.x, yaw=v.yaw; v.x+=.24; v.yaw+=.02; t.render(TICK,{alpha:.25}); const {root}=t.fleet.models[0]; assert.ok(Math.abs(root.position.x-x-.06)<1e-9); assert.ok(Math.abs(root.rotation.y-yaw-.005)<1e-9);
  t.capture(); v.x+=30; t.render(TICK,{alpha:.25}); assert.equal(root.position.x,v.x,"no flight across the map");
  const hull={...v,x:0,y:0,z:0}, rider={ride:hull,seat:0}, shown=boom=>{ t.fleet.update([hull],rider,TICK,0,boom,[]); return t.fleet.models[0].root.visible; };
  assert.equal(shown(8),true); assert.equal(shown(2.5),false); assert.equal(shown(2.7),false,"stays away until there is room"); assert.equal(shown(3.1),true); assert.equal(shown(2.7),true); t.dispose();
});
test("a frame of the chase camera allocates nothing",t=>{
  setFlagsFromString("--expose-gc"); const gc=runInNewContext("gc"), col=neo.collision, camera=new PerspectiveCamera(60,16/9,.05,900), wide=new Smooth(15);
  for (const air of [false,true]) {
    const chase=createChase(col), v={id:1,air,x:-3.1,y:.1,z:41.1,yaw:.1,pitch:.01,roll:.01,speed:20.5,boost:true};
    const batch=()=>{ for (let i=0;i<20000;i++) { v.yaw+=.004; v.x=-3+Math.sin(i*.01)*3; v.y=(air?9:0)+.2*Math.abs(Math.sin(i*.05)); v.z=41+Math.cos(i*.01)*3; chase.update(camera,v,TICK,1,wide); } };
    batch(); let least=Infinity; for (let i=0;i<10 && least>=1;i++) { gc(); const before=process.memoryUsage().heapUsed; batch(); least=Math.min(least,(process.memoryUsage().heapUsed-before)/20000); }
    t.diagnostic((air?"heli ":"rover ")+least.toFixed(3)+" bytes per frame, the measurement included"); assert.ok(least<1,least+" bytes per frame");
  }
});

// Watching others ---------------------------------------------------------------
test("a spectator hops between people on foot, in every seat and under a chute without a bad frame",()=>{
  const m=fixture(5,{mode:"ffa"}), [me,foot,driver,gunner,diver]=m.list, [rover,heli]=m.vehicles, camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false}), watch=spectator(neo.collision);
  for (const p of m.list) { p.shield=0; p.team=0; } board(m,driver,rover); board(m,gunner,heli,1); assert.ok(m.fleet.request(gunner,4)); heli.y+=9; repeat(10,()=>m.step({}));
  Object.assign(foot,{x:4,y:0,z:48}); Object.assign(diver,{x:-3,y:24,z:44,eject:true,chute:true,grounded:false}); me.alive=false; me.hp=0; t.attach(m,me.id);
  const order=[foot,driver,gunner,diver,driver,foot,gunner,foot], look={look:[.01,-.004],moveX:.3,moveZ:1,buttons:0};
  for (const mode of ["1P","3P","Free"]) {
    assert.equal(watch.mode,mode);
    for (const p of order) {
      watch.pick(m.list.filter(q=>q.alive),0,m.list.filter(q=>q.alive).indexOf(p)); assert.equal(watch.id,p.id);
      repeat(90,()=>{
        t.capture(); m.step({}); t.react(m.drain()); t.render(TICK,{watched:p,place:watch.update(p,look,TICK)});
        finite(camera.position,["x","y","z"],mode+" "+p.id); finite(camera.quaternion,["x","y","z","w"],mode+" "+p.id); finite(camera,["fov"],mode); finite(t.ear,["x","y","z","yaw","pitch"],mode);
      });
      const away=Math.hypot(camera.position.x-p.x,camera.position.y-p.y,camera.position.z-p.z);
      if (mode==="1P") { assert.equal(t.hands.scene.visible,p!==driver,"the weapon of "+p.id); assert.ok(p===driver?away>4:away<2.4,mode+" of "+p.id+" from "+away); }
      if (mode==="3P" && p.ride) assert.ok(away>5,"outside the hull, "+away); if (mode==="3P" && !p.ride) assert.ok(away<4.6,"close to "+p.id+", "+away);
      if (mode==="3P") for (const model of t.fleet.models.slice(0,2)) assert.equal(model.root.visible,true);
    }
    watch.toggle();
  }
  // Back in one's own shoes.
  watch.reset(); assert.equal(watch.mode,"1P"); m.spawn(me); t.react(m.drain()); t.capture(); t.render(TICK,{look:{yaw:me.yaw,pitch:0}}); assert.equal(t.hands.scene.visible,true); assert.ok(Math.hypot(camera.position.x-me.x,camera.position.z-me.z)<.2); t.dispose();
});
