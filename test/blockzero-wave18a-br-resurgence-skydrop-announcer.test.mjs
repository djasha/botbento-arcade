// Before a battle there is practice, then everybody drops out of the sky. Whoever comes back comes from
// above as well, behind a shield that ends with the first shot. Both clocks, local and room, must agree.
import test from "node:test";
import assert from "node:assert/strict";
import {createCollision} from "../src/games/blockzero/collision.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createMatch, createStorm, stormSeconds, squadDrop, airRedeploy, random, BTN, GAS, MODES, SKY, TICK, WARMUP} from "../src/games/blockzero/sim.js";
import {CALLS, createAnnouncer, lineSeconds, pickVoice, radio} from "../src/games/blockzero/announcer.js";
import {createSound} from "../src/games/blockzero/audio.js";
import {createHud} from "../src/games/blockzero/hud.js";
import {createInput, SNAP, steadyStick} from "../src/games/blockzero/input.js";
import {createDirectorySession} from "../src/games/blockzero/directory-match.js";
import {createProfile} from "../src/games/blockzero/profile.js";
import {defaultLoadout} from "../src/games/blockzero/weapons.js";
import {FpsRoom, movePlayer, registerFpsMap} from "../worker/fps-room.js";
import {LiveRoom} from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import { cpuNow } from "./support/cpu-clock.mjs";

const HZ=wire.TICK_RATE, B=wire.BUTTONS, neo=mapWorld("neorebirth"), site=mapWorld("testsite");
const near=(a,b,e,why)=>assert.ok(Math.abs(a-b)<=e,(why??"")+" "+a+" ≠ "+b);
const repeat=(n,f)=>{for (let i=0;i<n;i++) f(i);};
const idle={moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1};
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

/** As the game starts one: a person with a loadout, the rest bots. */
function local({world=neo,mode="resurgence",still=true,...more}={}) {
  const m=createMatch({world,mode,seed:7,player:{name:"Ann",loadout:defaultLoadout()},...more}), me=m.list.find(p=>!p.bot);
  if (still) for (const p of m.list) p.brain=null;
  return {m,me,step:(cmd={},n=1)=>repeat(n,()=>m.step({[me.id]:{...idle,yaw:me.yaw,...cmd}})),seconds:(s,cmd)=>repeat(Math.round(s/TICK),()=>m.step({[me.id]:{...idle,yaw:me.yaw,...cmd}}))};
}
const hello={type:wire.MSG_C2S_HELLO,team:0,name:"Echo",primary:0,secondary:4};
function join(room,info={}) {
  const packets=[], socket={send(bytes) {const p=wire.decodePacket(bytes);assert.ok(p,"a packet of the room does not decode");packets.push(p);},close() {}};
  room.connect(socket); room.receive(socket,wire.encodePacket({...hello,...info}));
  return {packets,socket,player:room.clients.get(socket)?.player,get snap() {return packets.findLast(p=>p.type===wire.MSG_S2C_SNAPSHOT);},of:event=>packets.filter(p=>p.event===event)};
}
const still=room=>{for (const p of room.players) p.isBot=false;return room;};
const shield=Math.round(SKY.shield*HZ);

// The practice ----------------------------------------------------------------------
for (const mode of ["br","resurgence"]) test("local "+mode+": six seconds of harmless practice, then everybody drops with everything reset",()=>{
  const {m,me,step,seconds}=local({mode,still:false}); assert.equal(WARMUP,6); assert.equal(m.warmup,6); assert.equal(m.ring.warmup,6); assert.equal(m.ring.capacity,m.list.length);
  assert.ok(m.list.every(p=>!p.sky && !p.chute),"practice is on the ground");
  const at={x:me.x,z:me.z}; seconds(1.5,{moveZ:1}); assert.ok(flat(at,me)>2,"free to move");
  const mag=me.guns[0].mag; me.gun=0; seconds(.5,{buttons:BTN.fire}); assert.ok(me.guns[0].mag<mag,"free to shoot");
  const foe=m.list.find(p=>m.enemies(me,p)); foe.shield=me.shield=0;
  m.hurt(foe,me,5000,"bx14","head"); assert.ok(foe.alive && foe.hp===1); m.hurt(me,foe,5000,"frag"); assert.ok(me.alive); m.hurt(me,me,1000,"fall"); assert.ok(me.alive && me.hp>=1);
  me.frags=0; me.banked=[1,1,1]; me.guns[1].mag=0; const left=m.ring.left, events=m.drain(); let ticks=m.tick;
  while (m.warmup>0) {assert.equal(m.ring.phase,1); assert.ok(m.list.every(p=>p.alive)); step(); events.push(...m.drain()); ticks++;}
  assert.equal(ticks,6/TICK); assert.equal(m.ring.warmup,0); assert.equal(m.ring.left,left,"the storm waited");
  assert.equal(events.filter(e=>e.type==="skydrop").length,1); assert.equal(events.filter(e=>e.type==="kill" || e.type==="score").length,0);
  for (const p of m.list) {
    assert.ok(p.alive && p.sky && p.chute && !p.grounded && p.hp===100,p.name); near(p.dropShield,SKY.shield,.02); near(p.shield,SKY.shield,.02);
    assert.deepEqual([p.kills,p.deaths,p.assists,p.streak,p.score,p.frags,p.banked,p.overclock,p.uav],[0,0,0,0,0,2,[0,0,0],0,0]);
    assert.ok(p.guns.every(g=>g.mag===g.stats.mag && g.reserve===g.stats.reserve));
    const high=p.y-p.bound.y; assert.ok(high>=SKY.height-1 && high<=SKY.height+SKY.spread,p.name+" at "+high);
    assert.equal(m.world.collision.ceiling(p.x,p.y,p.z,.3),Infinity);
  }
  const squads=Map.groupBy(m.list,p=>p.team); assert.ok(squads.size>8);
  for (const s of squads.values()) for (const p of s) assert.ok(flat(p,s[0])<10 && Math.abs(p.y-s[0].y)<3,"a squad drops side by side");
  const leads=[...squads.values()].map(s=>s[0]); assert.ok(Math.max(...leads.map(p=>flat(p,leads[0])))>80,"squads spread over the map");
});
test("scripted matches keep their ground start, warmup:0 drops at once",()=>{
  for (const m of [createMatch({world:neo,mode:"br"}),createMatch({world:site,mode:"tdm",player:{loadout:defaultLoadout()}})]) {assert.equal(m.warmup,0);assert.ok(m.list.every(p=>!p.sky));}
  assert.ok(createMatch({world:neo,mode:"br",warmup:0}).list.every(p=>p.sky && p.dropShield===SKY.shield));
});
test("online: eight seconds of harmless practice, then the same drop for the whole room",()=>{
  const room=new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:48,random:random(3),warmup:8}), a=join(room), me=a.player;
  assert.ok(room.players.every(p=>p.grounded)); const foe=room.players.find(p=>p.team!==me.team);
  repeat(60,()=>room.tick()); near(a.snap.ring.warmup,6,.11); assert.equal(a.snap.ring.capacity,48); assert.equal(a.snap.ring.alive,48); assert.equal(a.snap.alphaScore,0);
  room.damage(foe,me,900,wire.HIT_ZONE.HEAD); assert.equal(me.hp,1); room.damage(null,me,900); assert.equal(me.hp,1); assert.equal(foe.kills+me.deaths,0); assert.equal(a.of(wire.EVENTS.KILL).length,0);
  me.grenade=0; me.mag=1; me.abilityReady=9999; repeat(8*HZ-60-1,()=>room.tick()); assert.ok(room.warmupEnd); assert.ok(me.hp>50,"wounds of the practice close fast");
  const drops=room.drops.length; room.tick(); assert.equal(room.warmupEnd,0); assert.equal(room.dropStart,8*HZ); assert.equal(room.drops.length,drops);
  assert.equal(room.players.length,48);
  for (const p of room.players) {
    assert.ok(p.hp===100 && !p.grounded && p.y-p.bound.y>=SKY.height-1 && p.y-p.bound.y<=SKY.height+SKY.spread); assert.equal(p.dropEnd,room.serverTick+shield);
    assert.deepEqual([p.kills,p.deaths,p.score,p.streak,p.abilityReady,p.grenade,p.mag],[0,0,0,0,0,2,p.stats.mag]);
  }
  assert.equal(a.snap.ring.warmup,0); near(a.snap.ring.dropShield,4.5,.11); assert.equal(a.snap.ring.phase,1);
  room.tick(); assert.ok(room.players.every(p=>p.chute),"every canopy is open one tick later"); assert.equal(room.battle.ring.left,60);
  repeat(7*HZ,()=>room.tick()); assert.ok(room.players.filter(p=>p.hp).every(p=>p.grounded),"all down within seven seconds");
});
test("a room waits a little for people who still come in, twelve seconds at most, and three once it is full",()=>{
  const start=()=>{const r=new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:40,random:random(3),warmup:8});return r;};
  let room=start(); join(room); assert.equal(room.warmupEnd,8*HZ,"the first one waits eight"); join(room,{name:"Two"}); assert.ok(room.warmupEnd>8*HZ && room.warmupEnd<11*HZ);
  repeat(8,i=>join(room,{name:"P"+i})); assert.equal(room.warmupEnd,12*HZ); repeat(12*HZ,()=>room.tick()); assert.equal(room.warmupEnd,0); assert.equal(room.dropStart,12*HZ);
  room=start(); repeat(39,i=>join(room,{name:"P"+i})); repeat(30,()=>room.tick()); join(room,{name:"Last"}); assert.equal(room.players.filter(p=>!p.isBot).length,40); assert.equal(room.warmupEnd,30+3*HZ);
  room=new FpsRoom({map:"neorebirth",mode:"br",botFill:false,squadSize:1,random:random(3),warmup:8}); join(room); repeat(20*HZ,()=>room.tick()); assert.ok(room.warmupEnd,"nobody drops alone");
  join(room,{name:"Two"}); repeat(5*HZ,()=>room.tick()); assert.equal(room.warmupEnd,0); assert.ok(room.dropStart>0 && !room.ended);
});
test("a room behind the network always warms up, and so does its next round",async()=>{
  const old=[globalThis.WebSocketPair,globalThis.Response];
  class Pair {constructor() {this[0]={};this[1]=Object.assign(new EventTarget(),{accept() {},send() {},close() {}});}}
  try {
    globalThis.WebSocketPair=Pair; globalThis.Response=class {constructor(b,o) {Object.assign(this,o);}};
    const room=new LiveRoom({storage:{}},{}); room.fetch(new Request("https://fps.local/v1/fps/neorebirth/resurgence/bz_me_"+"a".repeat(32))); clearTimeout(room.timer);
    assert.equal(room.warmupEnd,8*HZ); assert.ok(room.staged); room.configure({map:"neorebirth",mode:"br",room:room.room,targetPlayers:40}); assert.equal(room.warmupEnd,8*HZ);
    const plain=new FpsRoom({mode:"tdm",warmup:8}); assert.equal(plain.warmupEnd,0,"only a battle has one"); assert.equal(plain.staged,false);
  } finally {[globalThis.WebSocketPair,globalThis.Response]=old;}
});

// The drop --------------------------------------------------------------------------
test("the canopy glides at 14 m/s, a dive is fast, opens again by itself and never hurts",()=>{
  const start=()=>{const k=local({warmup:0});k.floor=()=>k.me.y-k.m.world.collision.ground(k.me.x,k.me.y,k.me.z,.3,0);return k;};
  let {m,me,step,floor}=start(); const from={x:me.x,z:me.z}, yaw=me.yaw; repeat(180,()=>step({moveZ:1,yaw})); near(Math.hypot(me.vx,me.vz),SKY.speed,.6,"glide"); near(-me.vy,SKY.fall,.5,"sink"); assert.ok(flat(from,me)>12);
  assert.ok(me.chute && m.ring.alt>0 && !m.ring.dive); let n=180; while (!me.grounded && n++<2000) step(); const slow=n*TICK; assert.ok(slow>4 && slow<7.5,slow+" s"); assert.ok(me.hp===100 && !me.chute && !me.sky); assert.equal(m.ring.alt,null);
  ({m,me,step,floor}=start()); step(); step({buttons:BTN.jump}); assert.ok(me.dive && !me.chute); let fastest=0, opened=0; n=0;
  while (!me.grounded && n++<2000) {step(); fastest=Math.max(fastest,-me.vy); if (me.chute && !opened) opened=floor();}
  assert.ok(fastest>22 && fastest<=SKY.dive+.2,"dive "+fastest); near(opened,SKY.flare,1.5,"opens by itself"); assert.ok(n*TICK<slow-1,"faster than gliding"); assert.equal(me.hp,100);
  ({m,me,step,floor}=start()); step(); step({buttons:BTN.jump}); step({},30); step({buttons:BTN.crouch}); assert.ok(me.chute && !me.dive,"a second press opens it");
});
test("the room and the prediction of a client fly the same drop, tick for tick",()=>{
  for (const plan of [()=>0,i=>i===10?B.jump:0,i=>i===5||i===40?B.jump:0,i=>i<9?B.jump:0]) {
    const room=new FpsRoom({map:"neorebirth",mode:"br",targetPlayers:40,random:random(3),warmup:0}), p=room.players[0], q={x:p.x,y:p.y,z:p.z,vy:0,grounded:false}; let ticks=0;
    while (!p.grounded && ticks<400) {const input={moveX:.6,moveZ:-.3,yaw:0,pitch:0,buttons:plan(ticks++),weaponSlot:0}; movePlayer(p,input,room.map); movePlayer(q,input,room.map); assert.deepEqual([p.x,p.y,p.z,p.previousButtons],[q.x,q.y,q.z,q.previousButtons],"tick "+ticks);}
    assert.ok(ticks>60 && ticks<220,ticks+" ticks"); assert.ok(p.previousButtons<256 && !p.chute);
  }
});
test("the drop shield stops everything for 4.5 seconds and ends on time, on both clocks",()=>{
  const {m,me,step,seconds}=local({warmup:0}), foe=m.list.find(p=>m.enemies(me,p));
  for (const how of ["bx14","frag","gas","vehicle"]) m.hurt(me,how==="gas"?me:foe,60,how); assert.equal(me.hp,100); seconds(4.48); assert.ok(me.dropShield>0); m.hurt(me,foe,60,"bx14"); assert.equal(me.hp,100);
  seconds(.05); assert.equal(me.dropShield,0); assert.equal(me.shield,0); m.hurt(me,foe,60,"bx14"); assert.equal(me.hp,40);
  const room=still(new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:40,random:random(3),warmup:0})), [p]=room.players, enemy=room.players.find(q=>q.team!==p.team);
  repeat(shield-1,()=>{room.damage(enemy,p,60);room.damage(null,p,60);room.tick();}); assert.equal(p.hp,100); assert.ok(p.dropEnd>room.serverTick); room.tick(); room.damage(enemy,p,60); assert.equal(p.hp,40);
});
test("a shot, a throw or a blow breaks the shield at once",()=>{
  for (const [buttons,ticks] of [[BTN.fire,60],[BTN.frag,150],[BTN.melee,60]]) {
    const {m,me,step}=local({warmup:0}), foe=m.list.find(p=>m.enemies(me,p)); step({},60); assert.ok(me.dropShield>3); let n=0; step({buttons}); while (me.dropShield>0 && n++<ticks) step();
    assert.equal(me.shield,0,"button "+buttons); assert.ok(n<ticks); m.hurt(me,foe,30,"bx14"); assert.equal(me.hp,70);
  }
  const fresh=()=>{const r=still(new FpsRoom({map:"neorebirth",mode:"br",targetPlayers:40,random:random(3),warmup:0}));repeat(5,()=>r.tick());return r;};
  for (const act of [(r,p)=>r.shoot(p,{ox:p.x,oy:p.y+1.62,oz:p.z,dx:0,dy:0,dz:1,weaponSlot:p.weapon,renderTick:r.serverTick,seq:1}),(r,p)=>r.throwGrenade(p,0),(r,p)=>r.melee(p)]) {
    const r=fresh(), [p]=r.players, enemy=r.players.find(q=>q.team!==p.team); r.damage(enemy,p,30); assert.equal(p.hp,100); act(r,p); r.damage(enemy,p,30); assert.equal(p.hp,70);
  }
});
test("bots fly to their landing and hold fire until they stand",()=>{
  const {m,seconds}=local({still:false,warmup:0}); const shots=m.list.filter(p=>p.bot).map(p=>p.shots); seconds(3); assert.deepEqual(m.list.filter(p=>p.bot).map(p=>p.shots),shots); assert.equal(m.ring.alive,m.list.length);
  seconds(5); const down=m.list.filter(p=>p.bot && p.alive && !p.sky); assert.ok(down.length>20 && down.every(p=>p.grounded || p.y<30));
});

// Coming back -----------------------------------------------------------------------
test("local redeploy: high over a living mate, under open sky, with canopy and shield",()=>{
  const {m,me,step,seconds}=local({warmup:0}); seconds(9); const mate=m.list.find(p=>p!==me && p.team===me.team), foe=m.list.find(p=>m.enemies(me,p));
  m.hurt(me,foe,500,"bx14"); assert.ok(!me.alive); near(me.respawn,12,.05); m.drain(); seconds(11.9); assert.ok(!me.alive); seconds(.15); assert.ok(me.alive);
  const high=me.y-Math.max(mate.y,me.bound.y); assert.ok(high>=SKY.redeploy-2 && high<=SKY.redeploy+SKY.band,high+" m"); assert.ok(flat(me,mate)<16); assert.equal(m.world.collision.ceiling(me.x,me.y,me.z,.3),Infinity);
  assert.ok(me.chute && me.sky && me.dropShield>4.3 && me.hp===100); m.hurt(me,foe,90,"bx14"); assert.equal(me.hp,100); step({buttons:BTN.fire},30); m.hurt(me,foe,90,"bx14"); assert.equal(me.hp,10);
});
test("online redeploy: the same, and the shield travels to that player only",()=>{
  const room=new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:40,random:random(3),warmup:0}), a=join(room), b=join(room,{name:"Two"}), me=a.player, mate=still(room).players.find(p=>p!==me && p.team===me.team), foe=room.players.find(p=>p.team!==me.team);
  repeat(9*HZ,()=>room.tick()); assert.ok(me.grounded); assert.equal(a.snap.ring.dropShield,0); room.damage(foe,me,200); assert.equal(me.hp,0); repeat(12*HZ,()=>room.tick());
  assert.equal(me.hp,100); const high=me.y-Math.max(mate.y,me.bound.y); assert.ok(high>=SKY.redeploy-2 && high<=SKY.redeploy+SKY.band,high+" m"); assert.ok(flat(me,mate)<16);
  near(a.snap.ring.dropShield,4.5,.2); assert.equal(b.snap.ring.dropShield,0); room.damage(foe,me,90); assert.equal(me.hp,100); room.tick(); assert.ok(me.chute);
  repeat(shield,()=>room.tick()); assert.equal(a.snap.ring.dropShield,0); room.damage(foe,me,90); assert.equal(me.hp,10);
});
test("every map offers open sky for each squad and for each redeploy",()=>{
  for (const id of ["neorebirth","coastalmeridian","froststation","citadelruins","canyonoutpost"]) {
    const m=createMatch({world:mapWorld(id),mode:"br",size:100,warmup:0}), sites=m.list.map(p=>p.bound), {collision:col}=m.world;
    for (const p of m.list) {assert.ok(p.sky,id); assert.equal(col.ceiling(p.x,p.y,p.z,.3),Infinity); near(col.ground(p.x,p.y,p.z,.3,0),p.bound.y,8,id);}
    for (let i=0;i<20;i++) {const n=m.world.nav.nodes[Math.floor(i*m.world.nav.nodes.length/20)], s=airRedeploy(sites,m.ring,n,i); assert.ok(s && col.ceiling(s.x,s.y,s.z,.3)===Infinity);}
  }
});

// The storm -------------------------------------------------------------------------
const mega=(()=>{
  const half=300, colliders=[[0,-.5,0,half,.5,half,0,0,0]]; for (let x=-240;x<=240;x+=80) for (let z=-240;z<=240;z+=80) colliders.push([x+18,3,z+9,5,3,4,0,0,0]);
  const points=[[-200,0,-200],[200,0,200],[-200,0,200],[200,0,-200]];
  return {...neo.manifest,id:"megatest",name:"Mega",size:[600,600],bounds:[[-half,0,-half],[half,40,half]],colliders,mannequins:[],spawns:{alpha:points,bravo:points,ffa:points},hardpoints:[{name:"A",p:[0,0,0],r:5}]};
})();
/** A map of 600 by 600 metres, coarsely meshed: nothing on it is special to the rules. */
function megaWorld() {
  const collision=createCollision(mega.colliders,mega.size), nodes=[]; for (let x=-294;x<=294;x+=7) for (let z=-294;z<=294;z+=7) if (collision.ground(x,1,z,.4,0)<.5 && collision.ceiling(x,.1,z,.4)===Infinity) nodes.push({x,y:0,z,links:[]});
  return {id:mega.id,manifest:mega,collision,nav:{...neo.nav,nodes}};
}
test("five rings hold, close, bite harder each time and scale with the map",()=>{
  assert.deepEqual(GAS,[3,6,10,16,24]);
  for (const [size,factor] of [[neo.manifest.size,1],[[600,600],2]]) for (const mode of ["br","resurgence"]) {
    const total=stormSeconds(MODES[mode].seconds,...size), full=Math.hypot(...size)/2, ring={radius:full,active:mode==="resurgence"}, storm=createStorm(ring,total*HZ,HZ); near(total,MODES[mode].seconds*factor,1);
    const seen=new Map(); let was=full, phase=1, held=new Set(), closed=new Set(), pace=0;
    for (let t=0;t<total*HZ;t+=5) {
      storm(t); assert.ok(ring.phase===phase || ring.phase===phase+1,"no ring is skipped"); phase=ring.phase; assert.ok(ring.radius<=was+1e-9); pace=Math.max(pace,(was-ring.radius)*HZ/5); was=ring.radius;
      seen.set(phase,(seen.get(phase)??0)+5/HZ); (ring.closing?closed:held).add(phase); assert.ok(ring.closing || ring.hold>0); assert.ok(ring.hold<=ring.left);
    }
    assert.deepEqual([...seen.keys()],[1,2,3,4,5]); assert.deepEqual([...held],[1,2,3,4]); assert.deepEqual([...closed],[1,2,3,4,5]); assert.ok(pace<7.9,"a runner outpaces the gas, "+pace+" m/s");
    storm(total*HZ); assert.equal(ring.radius,0); near([...seen.values()].reduce((a,b)=>a+b),total,1); assert.ok(seen.get(1)>=60*factor-1 && seen.get(5)<seen.get(1));
  }
});
test("a 600 × 600 m map plays by the same rules in both simulations, and ring four locks resurgence",()=>{
  registerFpsMap(mega); const world=megaWorld();
  const check=(m,players,at,events)=>{
    assert.equal(m.terms.seconds,2*MODES.resurgence.seconds); assert.equal(m.ring.phase,1); assert.ok(m.ring.active); near(m.ring.radius,Math.hypot(600,600)/2,.01);
    const spread=Math.max(...players.map(p=>flat(p,players[0]))); assert.ok(spread>300,"spread "+spread);
    for (const [share,phase] of [[.26,2],[.51,3],[.74,3]]) {at(share);assert.equal(m.ring.phase,phase);assert.ok(m.ring.active);}
    at(.7505); assert.equal(m.ring.phase,4); assert.equal(m.ring.active,false); at(.76); at(.89); assert.equal(m.ring.phase,5); assert.ok(m.ring.closing); assert.equal(events(),1);
  };
  const m=createMatch({world,mode:"resurgence",warmup:0}); for (const p of m.list) {p.brain=null;} let locks=0;
  check(m,m.list,s=>{m.tick=Math.round(s*480/TICK)-1;for (const p of m.list) {p.hp=100;p.x*=.05;p.z*=.05;}m.step();locks+=m.drain().filter(e=>e.type==="resurgenceDisabled").length;},()=>locks);
  const room=still(new FpsRoom({map:"megatest",mode:"resurgence",targetPlayers:48,random:random(3),warmup:0})), told=[], event=room.event;
  // The wire has no number for this map, so nobody can join it: listen to the room itself.
  room.event=function(...a) {told.push(a[0]);return event.apply(this,a);};
  check(room,room.players,s=>{room.serverTick=Math.round(s*480*HZ)-1;for (const p of room.players) {p.x*=.05;p.z*=.05;}room.tick();},()=>told.filter(e=>e===wire.EVENTS.RESURGENCE_DISABLED).length);
});
test("whoever is down when ring four begins stays down, and the gas takes its rate each second",()=>{
  const {m,me}=local({warmup:0}), foe=m.list.find(p=>m.enemies(me,p)), at=s=>{m.tick=Math.round(s*240/TICK)-1;m.step();};
  at(.745); me.shield=me.dropShield=0; m.hurt(me,foe,500,"bx14"); assert.ok(me.redeployAt); at(.7501); assert.ok(me.eliminated && !me.redeployAt); m.step(); assert.ok(!me.alive);
  for (const [phase,share] of [[1,.1],[2,.3],[3,.6],[4,.8],[5,.9]]) {
    const {m,me}=local({warmup:0}); m.tick=Math.floor(share*240)/TICK-1; for (const p of m.list) {p.x=p.z=0;p.y=0;p.sky=false;p.shield=p.dropShield=0;} me.x=me.z=500; m.step(); assert.equal(m.ring.phase,phase); assert.equal(me.hp,100-GAS[phase-1],"ring "+phase);
  }
});
test("the ring travels in the old 24 bytes: new clients read all of it, old packets still decode",()=>{
  const base={type:wire.MSG_S2C_SNAPSHOT,serverTick:9,ackSeq:0,alphaScore:7,bravoScore:9,hardpointIdx:0,hardpointOwner:0,timeLeftSec:60,combatants:[]};
  const ring={x:1,z:2,radius:30,phase:5,left:12,active:false,alive:3,squads:2,squadSize:4,hold:0,closing:true,warmup:0,dropShield:3.2};
  const bytes=wire.encodePacket({...base,ring}), out=wire.decodePacket(bytes); assert.equal(out.ring.phase,5); assert.equal(out.ring.closing,true); near(out.ring.dropShield,3.2,.051); assert.equal(out.alphaScore,0);
  const {hold,closing,warmup,dropShield,...plain}=ring, old=wire.decodePacket(wire.encodePacket({...base,ring:{...plain,phase:4}}),out); assert.equal(old.ring.phase,4); assert.equal(old.ring.hold,undefined); assert.equal(old.alphaScore,7);
  assert.equal(new DataView(bytes.buffer??bytes,bytes.byteOffset??0).byteLength,wire.encodePacket({...base,ring:{...plain,phase:4}}).byteLength,"not one byte more");
  const practice=wire.decodePacket(wire.encodePacket({...base,ring:{...ring,phase:1,closing:false,active:true,warmup:7.4,capacity:100}})).ring; assert.deepEqual([practice.phase,practice.capacity,practice.hold],[1,100,0]); near(practice.warmup,7.4,.051);
});

// A whole client --------------------------------------------------------------------
test("a client sees the practice, drops with the room, glides where the room says and lands unhurt",async t=>{
  const code="bz_me_"+"b".repeat(32); let now=1e6; LiveRoom.prototype.warmupSeconds=8; t.after(()=>{delete LiveRoom.prototype.warmupSeconds;});
  const room=new LiveRoom({map:"neorebirth",mode:"resurgence",room:code,squadSize:4,targetPlayers:40,random:random(3),now:()=>now});
  class Socket {
    constructor() {this.bufferedAmount=0;this.readyState=1;this.peer={bufferedAmount:0,send:p=>{const d=p.slice(0);queueMicrotask(()=>this.onmessage({data:d.buffer??d}));},close() {}};room.connect(this.peer);queueMicrotask(()=>this.onopen());}
    send(d) {room.receive(this.peer,d);if (wire.decodePacket(d)?.type===wire.MSG_C2S_HELLO) room.tick();} close() {room.disconnect(this.peer,1000,"Leave match",true);}
  }
  const profile=createProfile(); t.after(()=>profile.dispose());
  const session=await createDirectorySession({world:neo,mode:"resurgence",url:"https://fps.local",room:code,map:"neorebirth",WebSocketImpl:Socket,profile:profile.data,rules:{squadSize:4,botCount:39}}); t.after(()=>session.close());
  const mine=room.players.find(p=>p.id===session.id), me=()=>session.match.byId(session.id), cmd={yaw:0,pitch:0,moveX:0,moveZ:1,slot:-1,streak:-1,buttons:0};
  const frame=async(more={})=>{repeat(4,()=>session.step({...cmd,...more}));now+=1000/HZ;room.tick();await new Promise(r=>setImmediate(r));};
  assert.ok(room.warmupEnd); for (let i=0;i<20;i++) await frame(); assert.ok(session.match.ring.warmup>5); assert.ok(me().alive && !me().sky);
  while (room.warmupEnd) await frame({moveZ:0}); for (let i=0;i<20;i++) await frame(); session.step(cmd);
  assert.equal(session.match.ring.warmup,0); assert.ok(me().sky && me().chute && me().dropShield>3,"dropping"); near(me().x,mine.x,2.5); near(me().z,mine.z,2.5); near(me().y,mine.y,2.5); assert.ok(session.match.ring.alt>20); assert.equal(me().deaths,0);
  const others=session.match.list.filter(p=>p.remote && p.alive); assert.ok(others.length>30 && others.filter(p=>p.chute).length>30,"the sky is full of canopies");
  while (!mine.grounded) await frame(); for (let i=0;i<6;i++) await frame({moveZ:0}); assert.ok(!me().sky && !me().chute); near(me().y,mine.y,.3); near(me().x,mine.x,.6); assert.equal(me().hp,100);
});

// Movement --------------------------------------------------------------------------
function runner() {
  const k=local({world:site,mode:"tdm",size:2}), {m,me}=k; const n=site.nav.nodes.map(n=>({n,d:[0,1,2,3,4,5,6,7].map(i=>site.collision.raycast(n.x,n.y+.6,n.z,-Math.sin(i*Math.PI/4),0,-Math.cos(i*Math.PI/4),40)?.t??40)})).map(({n,d})=>({n,best:Math.max(...d),i:d.indexOf(Math.max(...d))})).sort((a,b)=>b.best-a.best)[0];
  m.list.filter(p=>p!==me).forEach(p=>{p.alive=false;p.respawn=99;}); Object.assign(me,{x:n.n.x,y:n.n.y,z:n.n.z,yaw:n.i*Math.PI/4,shield:0}); k.step({},5); me.yaw=n.i*Math.PI/4; return {...k,run:(b=0,n=1)=>k.step({yaw:me.yaw,moveZ:1,buttons:BTN.sprint|b},n)};
}
test("a second press of crouch ends a slide at a run, and a jump carries its speed",()=>{
  let {me,run}=runner(); run(0,90); assert.ok(me.sprint>.9); run(BTN.crouch); assert.ok(me.slide>0,"slides"); run(0,20); assert.ok(me.slide>0); run(BTN.crouch); assert.equal(me.slide,0); run(0,2);
  assert.ok(me.sprint>.9 && Math.hypot(me.vx,me.vz)>5,"runs on, "+Math.hypot(me.vx,me.vz)); assert.ok(me.slideWait<=.45); run(0,24); assert.ok(me.height>1.6,"stands up");
  ({me,run}=runner()); run(0,90); run(BTN.crouch); run(0,12); const fast=Math.hypot(me.vx,me.vz); run(BTN.jump); assert.ok(!me.slide && me.vy>4); near(Math.hypot(me.vx,me.vz),fast,.8); assert.ok(me.slideWait<=.7);
});
test("the rifle fires sooner out of a sprint",()=>{
  const {me,run,step}=runner(); run(0,90); const mag=me.guns[me.gun].mag; let n=0; while (me.guns[me.gun].mag===mag && n++<120) step({yaw:me.yaw,moveZ:1,buttons:BTN.fire}); const wait=n*TICK*1000; assert.ok(wait<190,wait+" ms");
});
test("a ledge is caught from further away and at an angle",()=>{
  const wall=createCollision([[0,-.5,0,40,.5,40,0,0,0],[0,.6,-10,6,.6,3,0,0,0]],[80,80]), world={...site,collision:wall};
  const climb=(gap,turn)=>{const m=createMatch({world,mode:"tdm",size:2,player:{loadout:defaultLoadout()}}), me=m.list.find(p=>!p.bot); for (const p of m.list) p.brain=null; m.list.filter(p=>p!==me).forEach(p=>{p.alive=false;p.respawn=99;}); Object.assign(me,{x:0,y:0,z:-7+gap,yaw:turn,vx:0,vz:0,grounded:true}); let n=0; while (me.y<1.15 && n++<240) m.step({[me.id]:{...idle,yaw:turn,moveZ:1,buttons:n<3||n>20&&n<24?BTN.jump:0}}); return n*TICK;};
  for (const [gap,turn] of [[.6,0],[.75,.45],[.75,-.45]]) {const time=climb(gap,turn);assert.ok(time<1.1,gap+" m at "+turn+": "+time+" s");}
});

// The controller --------------------------------------------------------------------
function gamepad(t,settings={}) {
  const pad={id:"Xbox Wireless Controller",connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  const element=new EventTarget(), doc=new EventTarget(), win=new EventTarget(); element.ownerDocument=doc; doc.defaultView=win; win.navigator={getGamepads:()=>[pad]}; const input=createInput({element,settings}); t.after(()=>input.dispose());
  return {pad,input,set:(...on)=>pad.buttons.forEach((b,i)=>{b.pressed=on.includes(i);b.value=+b.pressed;}),sample:(view={},dt=1/60)=>input.sample(dt,view)};
}
test("the stick filter calms a shiver at the edge of the dead zone and leaves a flick alone",t=>{
  const s=steadyStick(); let raw=0, calm=0, last=.13, before=null;
  for (let i=0;i<240;i++) {const x=.13+(i%2?.012:-.012); s.step(x,0,1/60,.1); if (before!=null) {raw+=Math.abs(x-last);calm+=Math.abs(s.x-before);} last=x;before=s.x;} assert.ok(calm<raw*.45,"shiver "+calm+" of "+raw);
  for (const to of [.9,-.9,.6,.2]) {s.step(.12,0,1/60,.1);s.step(to,0,1/60,.1);assert.equal(s.x,to,"no lag on a flick to "+to);}
  s.reset(); s.step(.11,0,1/60,.1); s.step(.16,0,1/60,.1); for (let i=0;i<30;i++) s.step(.16,0,1/60,.1); near(s.x,.16,.004,"a slow aim arrives");
  const {pad,sample}=gamepad(t); pad.axes[2]=1; assert.ok(Math.abs(sample().look[0])>.03,"full speed in the first frame"); pad.axes[2]=0; assert.equal(Math.abs(sample().look[0]),0,"and stops in the next");
});
test("raising the sights eases onto a close target for 140 ms, then lets go",t=>{
  assert.equal(SNAP.seconds,.14); const aim=(settings,{yaw=.05,stick=0,mode={}}={})=>{
    const {pad,set,sample}=gamepad(t,settings), target={yaw,pitch:-.02,distance:18,rate:0}, path=[]; pad.axes[2]=.3; sample(); pad.axes[2]=stick; sample(); set(6);
    for (let i=0;i<30;i++) {const c=sample({target,ads:Math.min(1,i/12),...mode}); if (i<30) path.push(c.look[0]); if (!stick) {target.yaw-=c.look[0];target.pitch-=c.look[1];}} return {path,left:target.yaw};
  };
  const {path,left}=aim({}); assert.ok(path[0]>0,"starts at once"); assert.ok(left<.03 && left>.01,"most of the way, not all of it: "+left); assert.ok(path.slice(9).every(v=>v===0),"gone after 140 ms: "+path.slice(9,12)); assert.ok(path[1]>=path[6],"fades");
  assert.ok(aim({assistMode:"precision"}).left>left); assert.equal(aim({assistMode:"off"}).left,.05); assert.equal(aim({},{yaw:.14}).left,.14,"outside the cone"); assert.ok(aim({},{stick:1}).path.every(v=>v<=0),"a full push wins"); assert.equal(aim({},{mode:{vehicle:{kind:"rover"},seat:0}}).left,.05,"not at the wheel");
});
test("under the canopy the left stick leans in smoothly and A cuts and opens on every layout",t=>{
  for (const padLayout of ["default","bumperJumper","stickAndMove","tactical"]) {
    const {pad,set,sample}=gamepad(t,{padLayout}); sample({chute:true}); pad.axes[0]=1; const first=sample({chute:true}).moveX; assert.ok(first<.6,"leans"); for (let i=0;i<40;i++) sample({chute:true}); assert.ok(sample({chute:true}).moveX>.97);
    assert.equal(sample({}).moveX,1,"on foot it is direct"); set(0); assert.equal(sample({chute:true}).buttons&BTN.jump,BTN.jump,padLayout+" cuts"); set(); sample({}); for (let i=0;i<30;i++) sample({}); set(0); assert.equal(sample({}).buttons&BTN.jump,BTN.jump,padLayout+" opens again"); set(); sample({});
  }
});

// The radio -------------------------------------------------------------------------
function voicebox({voices=[{lang:"en-US",name:"Google US English",localService:false},{lang:"de-DE",name:"Hans",localService:true},{lang:"en-GB",name:"Daniel",localService:true}]}={}) {
  const spoken=[], cues=[], sink={on:true,level:.6,ready:()=>sink.on,volume:()=>sink.level,cue:(name,delay)=>cues.push(name)}; let cancels=0;
  const synth={getVoices:()=>voices,speak:u=>spoken.push(u),cancel:()=>{cancels++;}}, call=createAnnouncer({synth:()=>synth,utterance:text=>({text})}); call.attach(sink);
  return {call,spoken,cues,sink,get cancels() {return cancels;},run:(s,dt=1/30)=>{for (let t=0;t<s;t+=dt) call.update(dt);}};
}
test("the radio says one line at a time, the important first, and drops what is stale",()=>{
  const {call,spoken,cues,run}=voicebox(); assert.ok(call.say("supply") && call.say("gas") && call.say("locked")); assert.deepEqual(call.waiting,["locked","gas","supply"]);
  assert.equal(call.say("uav"),false,"full"); assert.ok(call.say("drop"),"but not for what matters more"); assert.deepEqual(call.waiting,["locked","drop","gas"]);
  run(.05); assert.equal(call.line,CALLS.locked.text); assert.equal(spoken.length,1); run(1); assert.equal(spoken.length,1,"nobody talks over it"); assert.deepEqual(cues,["squelch"]);
  spoken[0].onend(); run(.6); assert.equal(call.key,"drop"); run(9); assert.ok(!spoken.some(u=>u.text===CALLS.gas.text.replace(" — ",", ")),"the gas call was five seconds old"); assert.equal(call.line,"");
  const u=spoken[0]; assert.equal(u.voice.name,"Daniel"); assert.equal(u.volume,.6); assert.ok(u.rate>1 && u.rate<1.3 && u.pitch>.6 && u.pitch<1);
});
test("the same call waits its turn, and the end of the match cuts in",()=>{
  const {call,spoken,run}=voicebox(); assert.ok(call.say("gas")); assert.equal(call.say("gas"),false,"waiting"); run(.05); assert.equal(call.say("gas"),false,"on air"); spoken[0].onend(); run(8); assert.equal(call.say("gas"),false,"too soon"); run(6); assert.ok(call.say("gas"));
  run(.05); call.say("supply"); assert.ok(call.say("victory")); run(.05); assert.equal(call.line,"Victory — area secured."); assert.deepEqual(call.waiting,[]); call.clear(); assert.equal(call.line,""); assert.ok(call.say("gas"),"a new match starts fresh");
  assert.equal(call.say("nonsense"),false); assert.equal(pickVoice([]),null); assert.equal(pickVoice([{lang:"fr-FR",name:"Paul"}]),null);
});
test("muted, paused or without a voice: silence or an earcon, and always the subtitle",()=>{
  for (const mute of [s=>{s.on=false;},s=>{s.level=0;}]) {const {call,spoken,cues,sink,run}=voicebox();mute(sink);call.say("gas");run(.05);assert.equal(call.line,CALLS.gas.text);assert.equal(spoken.length+cues.length,0);run(lineSeconds(CALLS.gas.text)+.1);assert.equal(call.line,"");}
  const live=voicebox(); live.call.say("gas"); live.run(.05); assert.ok(live.call.speaking); live.sink.level=0; live.run(.05); assert.ok(!live.call.speaking && live.cancels===1,"muting cuts the voice");
  const plain=voicebox({voices:[]}); plain.call.say("wipe"); plain.run(.05); assert.deepEqual(plain.cues,["squelch","radioGood"]); assert.equal(plain.spoken.length,0);
  const failing=voicebox(); failing.call.say("gas"); failing.run(.05); failing.spoken[0].onerror(); assert.deepEqual(failing.cues,["squelch","radioWarn"]); assert.equal(failing.call.line,CALLS.gas.text);
  const stuck=voicebox(); stuck.call.say("gas"); stuck.call.say("supply"); stuck.run(4.9); stuck.run(6); assert.notEqual(stuck.call.key,"gas","a stuck voice does not block the radio");
  for (const call of [createAnnouncer(),createAnnouncer({synth:()=>{throw Error("forbidden");}})]) {const cues=[];assert.doesNotThrow(()=>{call.attach({ready:()=>true,volume:()=>1,cue:n=>cues.push(n)});call.say("gas");});if (cues) try {call.update(.1);} catch {assert.fail("speech must never break the match");}assert.equal(call.line,CALLS.gas.text);assert.deepEqual(cues,["squelch","radioWarn"]);}
});
test("the ring and the events call the right lines for the right side",()=>{
  const {call}=voicebox(), take=()=>{const w=call.waiting;call.clear();return w;}, ring=more=>({phase:1,closing:false,warmup:0,...more});
  call.watch(ring({warmup:5.1})); call.watch(ring({warmup:4.99})); call.watch(ring({warmup:.01})); call.watch(ring()); assert.deepEqual(take(),["drop","deploying"]);
  call.watch(ring()); call.watch(ring({closing:true})); call.watch(ring({closing:true})); assert.deepEqual(take(),["gas"]); call.watch(ring({closing:true,phase:4})); call.watch(ring({closing:true,phase:5})); assert.deepEqual(take(),["final"]);
  call.watch(ring({warmup:3})); call.watch(ring({closing:true})); assert.ok(!call.waiting.includes("gas")); call.clear();
  const view={me:1,team:1,battle:{warmup:0},ranking:[{id:1,team:1},{id:2,team:1},{id:9,team:4}]}, heard=(...e)=>{for (const x of e) call.event(x,view);return take();};
  assert.deepEqual(heard({type:"spawn",id:2}),[]); assert.deepEqual(heard({type:"kill",id:9,target:2},{type:"spawn",id:2}),["redeploy"]); assert.deepEqual(heard({type:"kill",id:2,target:9},{type:"spawn",id:9}),[]); assert.deepEqual(heard({type:"kill",id:9,target:1},{type:"spawn",id:1}),[]);
  assert.deepEqual(heard({type:"activate",id:9,streak:"uav"},{type:"activate",id:9,streak:"orbital"}),["orbital","uav"]); assert.deepEqual(heard({type:"activate",id:2,streak:"uav"},{type:"activate",id:9,streak:"overclock"}),[]);
  assert.deepEqual(heard({type:"squadWipe",team:1}),["wipe"]); assert.deepEqual(heard({type:"squadWipe",team:4}),[]); assert.deepEqual(heard({type:"supplyInbound"}),["supply"]); assert.deepEqual(heard({type:"resurgenceDisabled"}),["locked"]);
  assert.deepEqual(heard({type:"end",winner:1}),["victory"]); assert.deepEqual(heard({type:"end",winner:4}),["failed"]); assert.deepEqual(heard({type:"end",winner:-1}),[]); view.battle=null; assert.deepEqual(heard({type:"end",winner:1},{type:"supplyInbound"}),[]);
});

// Sound -----------------------------------------------------------------------------
async function speakers(t) {
  const started=[]; let ctx; const param=v=>({value:v,setTargetAtTime(x,at,k) {assert.ok(Number.isFinite(x) && Number.isFinite(at) && k>0);this.value=x;}});
  const node=more=>({to:[],connect(x) {this.to.push(x);return x;},disconnect() {this.cut=true;},...more});
  const source=more=>node({playing:false,start() {this.playing=true;started.push(this);},stop(at=0) {this.stopAt=at;if (!(at>ctx.currentTime)) this.playing=false;},...more});
  class Context {
    constructor() {ctx=this;Object.assign(this,{currentTime:0,sampleRate:48000,state:"running",destination:node(),listener:{setPosition() {},setOrientation() {}}});} async resume() {} async close() {}
    createGain() {return node({gain:param(1)});} createConvolver() {return node({});} createStereoPanner() {return node({pan:param(0)});} createWaveShaper() {return node({});} createPanner() {return node({positionX:param(0),positionY:param(0),positionZ:param(0),setPosition() {}});}
    createBiquadFilter() {return node({frequency:param(0),Q:param(0)});} createDynamicsCompressor() {return node({threshold:param(0),knee:param(0),ratio:param(0),attack:param(0),release:param(0)});} createBufferSource() {return source({playbackRate:param(1)});} createOscillator() {return source({frequency:param(440)});}
    createBuffer(n,length,rate) {const d=Array.from({length:n},()=>new Float32Array(length));return {duration:length/rate,length,sampleRate:rate,numberOfChannels:n,getChannelData:i=>d[i]};} async decodeAudioData() {throw Error("no clips");}
  }
  const old=globalThis.AudioContext; globalThis.AudioContext=Context; t.after(()=>{globalThis.AudioContext=old;}); const sound=createSound({music:false}); await sound.resume(); t.after(()=>sound.dispose()); started.length=0;
  const loop=()=>started.find(s=>s.loop && s.playing && s.stopAt===undefined); let y=0;
  return {sound,started,loop,level:()=>loop()?.to[0].to[0].gain.value??0,fall(speed,s) {for (let i=0;i<s*60;i++) {ctx.currentTime+=1/60;y-=speed/60;sound.listener(0,y,0);}}};
}
test("the wind grows with the fall, dies at touchdown, and stays out of pauses and hops",async t=>{
  const {sound,started,loop,level,fall}=await speakers(t); fall(0,1); fall(8,.2); assert.ok(!loop(),"a hop is silent"); fall(0,.2);
  fall(13,1.2); const glide=level(); assert.ok(glide>.08); fall(27,.6); const dive=level(); assert.ok(dive>glide*1.8,glide+" → "+dive); fall(6,.6); assert.ok(level()<glide);
  const s=loop(); fall(0,.06); assert.ok(!loop() && s.to[0].to[0].gain.value===0,"silent within two frames of landing"); fall(13,1.2); assert.ok(loop()); sound.event({type:"land",id:0},{localId:0}); assert.ok(!loop(),"boots on the ground");
  fall(13,1.2); assert.ok(loop()); sound.setPaused(true); assert.ok(!loop()); fall(13,1); assert.ok(!loop()); sound.setPaused(false); const n=started.length; fall(4000,.1); fall(0,.1); assert.equal(started.length,n,"a respawn is no fall");
});
test("the announcer borrows the sound object: chimes when it plays, nothing when muted or paused",async t=>{
  const {sound,started}=await speakers(t); t.after(()=>radio.clear()); const heard=()=>{radio.clear();const n=started.length;radio.say("gas");radio.update(.05);assert.equal(radio.line,CALLS.gas.text);return started.length-n;};
  assert.equal(heard(),2,"squelch and earcon, as Node has no speech"); sound.setPaused(true); assert.equal(heard(),0); sound.setPaused(false); sound.configure({master:0}); assert.equal(heard(),0); sound.configure({master:.8,sfx:0}); assert.equal(heard(),0); sound.configure({sfx:1}); assert.equal(heard(),2); sound.ambience(true); assert.equal(heard(),0);
  sound.ambience(false); for (const cue of ["tick","deploy","radioInfo","radioGood","radioWarn","radioBad"]) {const n=started.length;sound.ui(cue);assert.equal(started.length,n+1,cue);} sound.dispose(); assert.equal(heard(),0);
});

// The HUD ---------------------------------------------------------------------------
function replace(t,values) {
  for (const [name,value] of Object.entries(values)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
}
const empty=new Set(["img","input","br","path","use","circle","rect","source"]);
/** Splits at commas outside brackets. */
const split=s=>{let depth=0,out=[""];for (const c of s) {if ("([".includes(c)) depth++;if (")]".includes(c)) depth--;if (c==="," && !depth) out.push("");else out[out.length-1]+=c;}return out.map(p=>p.trim());};
const unescape=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,c)=>({amp:"&",lt:"<",gt:">",quot:'"',"#39":"'"})[c]);
/** Enough of a document to run the lobby, the HUD and the server browser without a browser. */
function page(t) {
  class Node extends EventTarget {
    constructor(tag) {
      super(); Object.assign(this,{tag,attrs:{},childNodes:[],parentNode:null,own:""}); const self=this, name=k=>"data-"+k.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
      this.dataset=new Proxy({},{get:(_,k)=>self.attrs[name(k)],set:(_,k,v)=>{self.attrs[name(k)]=String(v);return true;},has:(_,k)=>name(k) in self.attrs});
      this.style=Object.assign({},{setProperty(k,v) {this[k]=v;}});
    }
    get tagName() {return this.tag.toUpperCase();} get className() {return this.attrs.class??"";} set className(v) {this.attrs.class=v;}
    get classList() {
      const list=()=>this.className.split(/\s+/).filter(Boolean);
      return {contains:c=>list().includes(c),add:c=>{this.className=[...new Set([...list(),c])].join(" ");},remove:c=>{this.className=list().filter(x=>x!==c).join(" ");},toggle:(c,on=!list().includes(c))=>on?this.classList.add(c):this.classList.remove(c)};
    }
    get ownerDocument() {return document;} get parentElement() {return this.parentNode;} get children() {return this.childNodes.filter(n=>n.tag!=="#text");} get childElementCount() {return this.children.length;}
    get firstChild() {return this.childNodes[0]??null;} get firstElementChild() {return this.children[0]??null;} get lastElementChild() {return this.children.at(-1)??null;}
    get previousElementSibling() {const all=this.parentNode.children;return all[all.indexOf(this)-1]??null;}
    get textContent() {return this.own+this.childNodes.map(c=>c.textContent).join("");} set textContent(v) {this.replaceChildren();if (v!=="") this.append(String(v));}
    append(...n) {for (let c of n) {if (typeof c==="string") {const text=new Node("#text");text.own=c;c=text;}c.remove();c.parentNode=this;this.childNodes.push(c);}}
    remove() {if (this.parentNode) this.parentNode.childNodes=this.parentNode.childNodes.filter(c=>c!==this);this.parentNode=null;}
    replaceChildren(...n) {for (const c of this.childNodes) c.parentNode=null;this.childNodes=[];this.append(...n);}
    replaceWith(n) {const p=this.parentNode, i=p.childNodes.indexOf(this);n.remove();this.parentNode=null;n.parentNode=p;p.childNodes[i]=n;}
    set innerHTML(html) {this.html=html;this.replaceChildren();this.insertAdjacentHTML("beforeend",html);} get innerHTML() {return this.html;}
    insertAdjacentHTML(_,html) {
      let at=this;
      for (const [,close,tag,attrs,text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g)) {
        if (text!==undefined) {if (text.trim()) at.append(unescape(text));continue;}
        if (close) {let p=at;while (p!==this && p.tag!==tag) p=p.parentNode;if (p!==this) at=p.parentNode;continue;}
        const n=new Node(tag);for (const [,k,a,b,c] of attrs.matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) n.attrs[k]=unescape(a??b??c??"");
        at.append(n);if (!empty.has(tag) && !attrs.trimEnd().endsWith("/")) at=n;
      }
    }
    one(sel) {
      if (this.tag==="#text") return false;
      const parts=sel.match(/^[\w#-]+|\.[\w-]+|#[\w-]+|\[[^\]]+\]|:(?:not|is|has)\((?:[^()]|\([^)]*\))*\)|:[\w-]+/g)??[];
      return parts.length>0 && parts.every(p=>{
        if (p[0]===".") return this.classList.contains(p.slice(1)); if (p[0]==="#") return this.attrs.id===p.slice(1);
        if (p.startsWith(":not(")) return !this.matches(p.slice(5,-1)); if (p.startsWith(":is(")) return this.matches(p.slice(4,-1));
        if (p===":disabled") return this.disabled; if (p===":focus") return document.activeElement===this; if (p[0]===":") return false;
        if (p[0]==="[") {const [,k,v]=/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p)??[];return k in this.attrs && (v===undefined || this.attrs[k]===v);}
        return p===this.tag;});
    }
    matches(query) {
      return split(query).some(s=>{
        const parts=s.replace(/\s*>\s*/g," > ").split(/\s+(?![^(\[]*[)\]])/); let n=this; if (!n.one(parts.pop())) return false;
        while (parts.length) {const child=parts.at(-1)===">";if (child) parts.pop();const want=parts.pop();n=n.parentNode;if (!child) while (n && !n.one(want)) n=n.parentNode;if (!n?.one(want)) return false;}
        return true;});
    }
    closest(q) {let n=this;while (n && !n.matches(q)) n=n.parentNode;return n;} contains(n) {while (n && n!==this) n=n.parentNode;return !!n;}
    querySelectorAll(q) {return this.childNodes.flatMap(c=>[...(c.matches(q)?[c]:[]),...c.querySelectorAll(q)]);} querySelector(q) {return this.querySelectorAll(q)[0]??null;}
    // Form controls.
    get type() {return this.attrs.type??"";} set type(v) {this.attrs.type=v;} get name() {return this.attrs.name;} get id() {return this.attrs.id;}
    get options() {return this.querySelectorAll("option");} get selected() {return this.closest("select").value===this.value;}
    get value() {
      if (this.tag!=="select") return this._value??this.attrs.value??(this.tag==="option"?this.textContent:"");
      const all=this.options;return (all.find(o=>o.attrs.value===this._value)??all.find(o=>"selected" in o.attrs)??all[0])?.attrs.value??"";
    }
    set value(v) {this._value=String(v);} get checked() {return this._checked??"checked" in this.attrs;} set checked(v) {this._checked=v;}
    get disabled() {return "disabled" in this.attrs;} set disabled(v) {if (v) this.attrs.disabled="";else delete this.attrs.disabled;}
    get hidden() {return "hidden" in this.attrs;} set hidden(v) {if (v) this.attrs.hidden="";else delete this.attrs.hidden;}
    get open() {return "open" in this.attrs;} set open(v) {if (v) this.attrs.open="";else delete this.attrs.open;}
    showModal() {assert.ok(!this.open);this.open=true;} close() {if (!this.open) return;this.open=false;this.onclose?.();}
    get elements() {
      const all=this.querySelectorAll("input,select,button"); return new Proxy({},{get(_,k) {
        const found=all.filter(n=>n.name===k); if (found[0]?.type!=="radio") return found[0];
        return {get value() {return found.find(n=>n.checked)?.value??"";},set value(v) {for (const n of found) n.checked=n.value===v;}};}});
    }
    attachShadow() {return this.shadow=new Node("#shadow");}
    getBoundingClientRect() {return this.box??{left:0,top:0,right:0,bottom:0,width:0,height:0};} get clientWidth() {return 0;} get clientHeight() {return 0;} get offsetWidth() {return 0;} get offsetLeft() {return 0;}
    focus() {document.activeElement=this;} blur() {if (document.activeElement===this) document.activeElement=null;} select() {} scrollIntoView() {} setSelectionRange() {}
    setAttribute(k,v) {this.attrs[k]=String(v);} getAttribute(k) {return this.attrs[k]??null;} removeAttribute(k) {delete this.attrs[k];}
    animate() {const a={cancel:()=>{this.playing=this.playing.filter(x=>x!==a);}};(this.playing??=[]).push(a);return a;} getAnimations({subtree}={}) {return [...this.playing??[],...subtree?this.children.flatMap(c=>c.getAnimations({subtree})):[]];}
    getContext() {return new Proxy({},{get:(o,k)=>o[k]??(()=>({addColorStop() {}})),set:(o,k,v)=>{o[k]=v;return true;}});}
  }
  const document=new Node("html"); document.head=new Node("head"); document.body=new Node("body"); document.append(document.head,document.body); document.hidden=false; document.visibilityState="visible";
  document.createElement=tag=>new Node(tag); document.activeElement=null; document.baseURI="https://arcade.test/"; document.exitPointerLock=()=>{}; document.defaultView={HTMLElement:class {}};
  const window=Object.assign(new EventTarget(),{location:new URL("https://arcade.test/blockzero.html"),document,navigator:{clipboard:{writeText:async()=>{}}}});
  const frames=[], pads=[]; window.parent=window;
  replace(t,{document,window,location:window.location,ResizeObserver:class {observe() {} disconnect() {}},requestAnimationFrame:f=>frames.push(f),cancelAnimationFrame() {},Path2D:class {moveTo() {} lineTo() {}},
    matchMedia:()=>({matches:false,addEventListener() {}}),addEventListener() {},removeEventListener() {},navigator:{getGamepads:()=>pads,clipboard:window.navigator.clipboard},CSS:{supports:()=>false},__ART_VERSION__:"test"});
  /** A key as the window sees it first. Returns whether the menu took it. */
  const key=(code,more={})=>{const e=Object.assign(new Event("keydown",{cancelable:true,bubbles:true}),{code,key:code.replace(/^(Key|Digit)/,""),repeat:false,...more});window.dispatchEvent(e);return e.defaultPrevented;};
  return {document,window,root:document.body,key,pads,frame() {for (const f of frames.splice(0)) f(performance.now());}};
}
const gun={id:"bx14",name:"BX-14",mag:30,size:30,reserve:90};
const view=(battle,more={})=>({me:1,team:1,mode:"resurgence",alive:true,hp:100,time:300,matchTime:10,goal:1,score:[0,0],ranking:[{id:1,name:"Ann",team:1,kills:0,deaths:1},{id:2,name:"Ben",team:2,kills:0,deaths:1}],weapon:gun,other:{...gun,id:"m9"},tags:[],banked:[0,0,0],streak:0,frags:2,spread:1,ads:0,shield:0,overclock:0,uav:0,crosshair:"white",
  battle:{alive:48,squads:12,capacity:48,left:60,hold:20,phase:1,closing:false,active:true,squadSize:4,warmup:0,dropShield:0,alt:null,dive:false,...battle},...more});
function screen(t) {
  let hud; t.after(()=>hud?.dispose());   // before the page goes
  const web=page(t), cues=[]; hud=createHud(web.root,{label:a=>({kind:"key",text:a}),on:{cue:k=>cues.push(k)}}); hud.show(true); hud.device("kbm");
  const $=q=>hud.el.querySelector(q), said=q=>$(q).hidden?null:$(q).textContent.replace(/\s+/g," ").trim(); return {hud,cues,$,said,draw:(battle,more,dt=.016)=>hud.update(view(battle,more),dt)};
}
test("the staging pill counts down with ticks and hands over to the drop",t=>{
  const {hud,cues,said,draw}=screen(t); draw({warmup:5.6}); assert.equal(said(".staging"),"PRE-GAME WARMUP · DEPLOYING IN 6s · 48/48 COMBATANTS"); assert.match(said(".ring-strip"),/RING 1\/5 · AFTER THE DROP/);
  draw({warmup:5}); assert.equal(said(".staging"),"PRE-GAME WARMUP · DEPLOYING IN 5s · 48/48 COMBATANTS"); for (let s=4.9;s>.05;s-=.05) draw({warmup:s}); assert.deepEqual(cues,["tick","tick","tick"]);
  draw({alt:62,dropShield:4.5}); assert.equal(said(".staging"),null); assert.deepEqual(cues,["tick","tick","tick","deploy"]); draw({warmup:3,squads:1,alive:1}); assert.match(said(".staging"),/WAITING FOR ANOTHER SQUAD · 1\/48/); hud.round(); assert.equal(said(".staging"),null);
  draw({warmup:3},{scoreboard:true}); assert.ok(hud.el.querySelectorAll(".row").filter(r=>!r.hidden && !r.className.includes("head")).every(r=>r.children[2].textContent==="0"),"a practice has no deaths");
});
test("the drop badge shows shield, height and what the next press does, then goes",t=>{
  const {$,said,draw}=screen(t); draw({alt:42,dropShield:3.4},{chute:42}); assert.equal(said(".chute"),"AIR DEPLOY · DROP SHIELD 4s42 M ALTcutFAST DIVE"); assert.ok(+$(".rim").style.opacity>.9);
  draw({alt:30,dropShield:2,dive:true},{chute:null}); assert.match(said(".chute"),/DROP SHIELD 2s30 M ALT.*OPEN CHUTE/); draw({alt:26,dive:true}); assert.match(said(".chute"),/FAST DIVE/); assert.equal(+$(".rim").style.opacity,0,"no shield, no glow"); draw({alt:8},{chute:8}); assert.equal($(".chute small").hidden,true,"too low to dive");
  draw({alt:undefined},{chute:null}); assert.match(said(".chute"),/8 M ALT/,"a fresh snapshot does not flicker"); draw({alt:null},{chute:null}); assert.equal(said(".chute"),null); draw({alt:null},{chute:30}); assert.equal(said(".chute"),"GRAV-CHUTE OPEN30 M ALTcutCUT CHUTE","out of a helicopter as before");
});
test("the ring strip counts to the gas, warns when it closes and before resurgence ends",t=>{
  const {$,said,draw}=screen(t); draw({phase:2,hold:20}); assert.match(said(".ring-strip"),/RING 2\/5 · CLOSES IN 0:20/); assert.match(said(".ring-strip"),/RESURGENCE: ACTIVE/); draw({phase:2,hold:0,closing:true,left:33},{outside:7}); assert.match(said(".ring-strip"),/GAS CLOSING · RING 2\/5 · 0:33 · 7 m to safety/); assert.ok($(".ring-strip").className.includes("closing"));
  draw({phase:3,hold:0,closing:true,left:15}); assert.match(said(".ring-strip"),/RESURGENCE ENDS IN 0:15/); draw({phase:4,active:false,hold:9,left:20}); assert.match(said(".ring-strip"),/RESURGENCE: DISABLED/); draw({hold:undefined,closing:undefined,phase:2,left:30}); assert.match(said(".ring-strip"),/RING 2 · 0:30/,"an older room");
});
test("the radio ticker shows what is said and leaves nothing behind",t=>{
  const {hud,$,said,draw}=screen(t); draw({}); draw({closing:true}); draw({closing:true}); assert.equal(said(".radio"),"RADIO"+CALLS.gas.text); assert.ok($(".radio").className.includes("radioWarn")); for (let i=0;i<300;i++) draw({closing:true}); assert.equal(said(".radio"),null);
  hud.event({type:"kill",id:2,target:1,weapon:"bx14"}); hud.event({type:"resurgenceDisabled"}); draw({closing:true}); assert.equal(said(".radio"),"RADIO"+CALLS.locked.text); hud.clearBanners(); assert.equal(said(".radio"),null); assert.equal(radio.line,""); hud.show(false); assert.deepEqual(radio.waiting,[]);
});

// The budget ------------------------------------------------------------------------
test("100-player Resurgence with warmup, sky drop and air redeploys stays under 0.12 ms/tick",t=>{
  let best=Infinity;
  // The first room only gets the code compiled. Then three minutes, as long as the earlier
  // benchmark of the room, but with every tick counted from the first one of the warmup.
  for (let round=0;round<5 && best>=.1;round++) {
    const room=new FpsRoom({map:"neorebirth",mode:"resurgence",squadSize:4,targetPlayers:100,random:random(77+round),warmup:8}), socket={bufferedAmount:0,send() {},close() {}};
    // Somebody receives every snapshot. Reading it is the work of their own machine, not of the room.
    room.connect(socket); room.receive(socket,wire.encodePacket(hello)); const mine=room.clients.get(socket).player; assert.equal(room.players.length,100);
    const spent=[0,0,0], n=[0,0,0]; let back=0;
    for (let i=0;i<180*HZ && !room.ended;i++) {
      // Somebody is always on the way back down.
      if (!room.warmupEnd && i>16*HZ && i%HZ===0) {const p=room.players[(i/HZ*7)%100|0], foe=room.players.find(q=>q.team!==p.team && q.hp); if (p!==mine && p.hp && p.grounded && foe) {room.damage(foe,p,200); if (p.redeployAt) p.redeployAt=p.respawn=room.serverTick+2;}}
      const part=room.warmupEnd?0:i<16*HZ?1:2, start=cpuNow(); room.tick(); spent[part]+=cpuNow()-start; n[part]++;
      if (part===2 && room.players.some(p=>p.previousButtons&1024)) back++;
    }
    assert.ok(back>10*HZ,"redeploys in the air for "+back+" ticks"); if (!round) continue;
    const average=spent.reduce((a,b)=>a+b)/n.reduce((a,b)=>a+b); best=Math.min(best,average);
    t.diagnostic(average.toFixed(4)+" ms/tick over "+n.reduce((a,b)=>a+b)+" ticks: warmup "+(spent[0]/n[0]).toFixed(3)+", drop "+(spent[1]/n[1]).toFixed(3)+", battle with redeploys "+(spent[2]/n[2]).toFixed(3)+", redeploys in the air in "+back);
  }
  assert.ok(best<.12,best+" ms/tick");
});
