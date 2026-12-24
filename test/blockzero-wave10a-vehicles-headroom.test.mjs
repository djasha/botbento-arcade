import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
import {PerspectiveCamera, Scene} from "three";
import {compactPage} from "../scripts/pack.mjs";
import {soloBundle} from "../scripts/standalone.mjs";
import {collection, editionCode} from "../src/catalog.js";
import {raceDocument} from "../src/portable.js";
import {arenas} from "../src/games/blockzero/maps/catalog.js";
import {extraMaps, testsite, testsiteCollision} from "../src/games/blockzero/maps/extra-maps.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createCollision} from "../src/games/blockzero/collision.js";
import {createMatch, BTN, TICK} from "../src/games/blockzero/sim.js";
import {CHUTE} from "../src/games/blockzero/vehicles.js";
import {vehicleView, wounds} from "../src/games/blockzero/vehicle-mesh.js";
import {createTheatre} from "../src/games/blockzero/theatre.js";
import {createSound} from "../src/games/blockzero/audio.js";
import {whenQuiet} from "../src/games/blockzero/index.js";
import {FpsRoom, movePlayer} from "../worker/fps-room.js";
import {LiveRoom} from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";

const neo=mapWorld("neorebirth"), root=new URL("../",import.meta.url);
const repeat=(n,fn)=>{ for (let i=0;i<n;i++) fn(i); };
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1};
const near=(p,v,dx=3)=>Object.assign(p,{x:v.x+dx,y:v.y,z:v.z,shield:0,wait:0});
const advance=(m,n,cmd={})=>repeat(n,()=>m.step({0:{...idle,...cmd}}));
const fixture=(n=1)=>createMatch({world:neo,roster:Array.from({length:n},(_,id)=>({id,team:+(id===n-1 && n>1),bot:false,loadout:{primary:"bx14"}}))});

// Headroom ------------------------------------------------------------------
const bz=collection.find(g=>g.id==="blockzero"), finish=editionCode({difficulty:"standard",accent:bz.accent});
async function unpack(html,{Stream=DecompressionStream}={}) {
  const [,race,mark,boot]=/<script data-race="([^"]+)" data-finish="([^"]+)">([^]*)<\/script>/.exec(html);
  const app={textContent:""}, added=[], tag={dataset:{race,finish:mark},after:s=>added.push(s)};
  const document={currentScript:tag,getElementById:id=>id==="app"?app:null,createElement:name=>({name,dataset:{}})};
  const run=vm.runInNewContext(boot,{document,atob,Blob,Response,Uint8Array,Object,DecompressionStream:Stream});
  document.currentScript=null;   // as in a browser once the first script has returned
  await run.catch(()=>{});
  return {app,added};
}
test("the offline page stays far below its budget and unpacks to the very same game",async()=>{
  const {js,css}=await soloBundle("blockzero",{}), read=name=>readFile(new URL(name,root));
  const cover=(await read("public/covers/blockzero.webp")).toString("base64");
  const credits=(await read("LICENSE"))+"\n"+(await read("THIRD_PARTY.md"));
  const page=`<!doctype html><style>${css}</style><template>${credits.replaceAll("<","&lt;")}</template><img hidden id="cover" src="data:image/webp;base64,${cover}"><main id="app"></main>
<script data-race="blockzero" data-finish="${finish}">${js}</script></body></html>`;
  const small=compactPage(page), bytes=Buffer.byteLength(small);
  assert.ok(Buffer.byteLength(page)-bytes>800000,"compactPage reclaims > 800 KB before the 2.5 MB standalone guard");
  assert.ok(bytes<2350000,bytes+" bytes");
  assert.equal(small,compactPage(page),"packing is deterministic");
  assert.equal(small.match(/<\/script>/gi).length,1);
  // An edition is still made by exchanging the finish, which has to reach the unpacked game.
  const edition=raceDocument(small,"blockzero",{difficulty:"expert",accent:bz.accent}), {added:[game]}=await unpack(edition);
  assert.equal(game.textContent===js,true,"byte for byte"); assert.equal(game.name,"script");
  assert.deepEqual({...game.dataset},{race:"blockzero",finish:editionCode({difficulty:"expert",accent:bz.accent})});
});
test("a browser that cannot unpack the page says so, and a damaged page never runs",async()=>{
  const page=`<main id="app"></main><script data-race="blockzero" data-finish="${finish}">run("$& $1")</script></html>`, small=compactPage(page);
  assert.equal((await unpack(small)).added[0].textContent,'run("$& $1")');
  const old=await unpack(small,{Stream:class { constructor(){throw new Error("unsupported");} }});
  assert.match(old.app.textContent,/current browser/); assert.equal(old.added.length,0);
  const at=small.indexOf('"H4sI')+30, torn=small.slice(0,at)+(small[at]==="A"?"B":"A")+small.slice(at+1);
  assert.equal((await unpack(torn)).added.length,0);
  assert.throws(()=>compactPage("<html></html>"),/one game script/);
});
test("the repacked layouts equal the public manifests, number for number",async()=>{
  const layouts=[testsite,...Object.values(extraMaps)];
  assert.equal(layouts.length,arenas.length);
  for (const [i,id] of arenas.entries()) {
    const manifest=JSON.parse(await readFile(new URL(`public/blockzero/maps/${id}/manifest.json`,root)));
    assert.deepStrictEqual(layouts[i],manifest,id); assert.equal(JSON.stringify(layouts[i]),JSON.stringify(manifest),id);
  }
  assert.equal(testsiteCollision.colliders,testsite.colliders);
});

// Grav-chute ----------------------------------------------------------------
/** A pilot in a helicopter that hangs `height` metres over open ground. */
function aloft(height,n=1) {
  const m=fixture(n), p=m.list[0], v=m.vehicles[1];
  near(p,v); assert.ok(m.fleet.request(p,1));
  Object.assign(v,{x:-3,z:41,yaw:0,grounded:false}); m.vehicles[0].hp=0; m.vehicles[0].wait=1e9;
  v.y=neo.collision.ground(-3,1,41)+height;
  m.fleet.drive(v,idle,TICK);
  return {m,p,v,floor:v.y-height};
}
test("bailing out up high opens the grav-chute, holds the fall and lands without a scratch",()=>{
  const {m,p}=aloft(30);
  assert.ok(m.fleet.request(p,1)); assert.equal(p.chute,true);
  let ticks=0; const x=p.x;
  while (!p.grounded && ticks++<2000) { advance(m,1,{moveX:1}); assert.ok(p.vy>=-CHUTE.fall-1e-9,"fell at "+p.vy); }
  assert.ok(p.grounded && ticks>500 && ticks<800,ticks+" ticks");
  assert.ok(p.x-x>25,"steers freely, moved "+(p.x-x));
  assert.equal(p.chute || p.eject,false,"stowed on touchdown");
  advance(m,1); assert.ok(p.alive); assert.equal(p.hp,100);
});
test("steering answers at once, in any direction, and letting go brakes",()=>{
  const {m,p}=aloft(36); m.fleet.request(p,1);
  advance(m,60,{moveZ:1}); assert.ok(p.vz<-7.5 && p.vz>-9,"forward "+p.vz);
  advance(m,90,{moveZ:-1}); assert.ok(p.vz>7.5,"reversed "+p.vz);
  advance(m,120); assert.ok(Math.hypot(p.vx,p.vz)<.01);
});
test("a low hop needs no chute, and a pilot blown out of the sky gets one",()=>{
  const low=aloft(3); low.m.fleet.request(low.p,1); assert.ok(low.p.eject && !low.p.chute);
  while (!low.p.grounded) advance(low.m,1);
  assert.ok(!low.p.eject); assert.equal(low.p.hp,100);
  const {m,p,v}=aloft(25,2), enemy=m.list[1]; p.shield=0;
  m.fleet.damage(v,enemy,v.hp);
  assert.ok(!p.ride && p.chute,"ejected under a chute"); assert.ok(p.alive); const hp=p.hp; assert.equal(hp,100,"thrown clear of the wreck");
  let n=0; while (!p.grounded && n++<1500) { advance(m,1); assert.ok(p.vy>=-CHUTE.fall-1e-9); }
  assert.ok(p.grounded && p.alive && p.hp>=hp);
});
for (const [name,button] of [["Jump",BTN.jump],["Crouch",BTN.crouch]]) test(name+" held while flying keeps the chute, pressed again cuts it",()=>{
  const {m,p}=aloft(12); m.fleet.request(p,1);
  advance(m,60,{buttons:button}); assert.ok(p.chute,"still held from the climb or descent");
  advance(m,2); assert.ok(p.chute);
  advance(m,1,{buttons:button}); assert.ok(!p.chute && !p.eject);
  advance(m,40); assert.ok(p.vy<-10 && !p.chute,"drops freely and stays cut, "+p.vy);
});
test("boarding, dying and spawning put the chute away",()=>{
  const {m,p,v}=aloft(20); m.fleet.request(p,1); assert.ok(p.chute);
  assert.ok(m.fleet.request(p,1)); assert.ok(p.ride===v && !p.chute && !p.eject);
  m.fleet.request(p,1); assert.ok(p.chute); m.hurt(p,p,999,"fall"); assert.ok(!p.alive && !p.chute);
  p.chute=p.eject=true; m.spawn(p); assert.ok(!p.chute && !p.eject);
});

function join(room,team=1) {
  const socket={send(){},close(){}}, send=packet=>room.receive(socket,wire.encodePacket(packet));
  room.connect(socket); send({type:wire.MSG_C2S_HELLO,name:"Pilot",primary:0,secondary:4,team});
  const p=room.clients.get(socket).player; let seq=0;
  return {p,input:cmd=>send({...idle,type:wire.MSG_C2S_INPUT,seq:++seq,weaponSlot:0,...cmd})};
}
function roomAloft(height) {
  const room=new FpsRoom({map:"neorebirth",botFill:false}), a=join(room), v=room.vehicles[1];
  near(a.p,v); a.input({vehicle:1}); room.tick(); assert.equal(a.p.ride,v);
  Object.assign(v,{x:-3,z:41,yaw:0,grounded:false}); room.vehicles[0].hp=0; room.vehicles[0].wait=1e9;
  v.y=neo.collision.ground(-3,1,41)+height; room.fleet.drive(v,idle,1/30);
  return {room,v,...a};
}
test("the directory room flies the same chute with authority",()=>{
  const {room,p,input}=roomAloft(24);
  input({vehicle:1}); room.tick(); assert.ok(!p.ride && p.chute); const x=p.x;
  let n=0; while (!p.grounded && n++<400) { if (n%6===1) input({moveX:1}); room.tick(); assert.ok(p.vy>=-CHUTE.fall-1e-9,"fell at "+p.vy); }
  assert.ok(p.grounded && n>100,n+" ticks"); assert.ok(p.x-x>15); assert.ok(!p.chute && !p.eject && p.previousButtons<256); assert.equal(p.hp,100);
  const cut=roomAloft(24); cut.input({vehicle:1,buttons:BTN.jump}); cut.room.tick(); assert.ok(cut.p.chute,"the held climb key does not cut");
  cut.input({buttons:BTN.jump}); repeat(3,()=>cut.room.tick()); assert.ok(cut.p.chute);
  cut.input({}); cut.room.tick(); cut.input({buttons:BTN.jump}); cut.room.tick(); assert.ok(!cut.p.chute);
  cut.input({}); repeat(12,()=>cut.room.tick()); assert.ok(cut.p.vy<-10,"free fall "+cut.p.vy);
  const shot=roomAloft(24), enemy=join(shot.room,2).p, on=shot.room.vehicles[1]; shot.room.fleet.damage(on,enemy,on.hp);
  assert.ok(!shot.p.ride && shot.p.chute && shot.p.hp===100,"thrown clear of the wreck");
  const low=roomAloft(3); low.input({vehicle:1}); low.room.tick(); assert.ok(!low.p.ride && !low.p.chute);
});
test("both movers agree on fall speed and landing height",()=>{
  const world={...neo.manifest,width:neo.manifest.size[0],depth:neo.manifest.size[1],boxes:[],staticCount:0};
  const {m,p}=aloft(20); m.fleet.request(p,1);
  const q={x:p.x,y:p.y,z:p.z,vx:0,vy:0,vz:0,grounded:false,eject:true,previousButtons:0,weapon:0};
  repeat(60,()=>{ advance(m,4); movePlayer(q,{moveX:0,moveZ:0,buttons:0},world); });
  assert.ok(q.chute && p.chute); assert.ok(Math.abs(p.y-q.y)<.12,p.y+" and "+q.y);
});
for (const managed of [true,false]) test((managed?"directory":"live")+" client predicts the bailout, the glide and the cut",async t=>{
  const {createNetSession}=await import("../src/games/blockzero/netmatch.js"), {createDirectorySession}=await import("../src/games/blockzero/directory-match.js");
  let ms=1000;
  const options={room:managed?"bz_me_"+"b".repeat(32):"quick",mode:"tdm",map:"neorebirth",now:()=>ms}, server=new LiveRoom({...options,targetPlayers:2,botFill:false});
  class Link {
    constructor() {
      this.readyState=1; this.bufferedAmount=0;
      this.peer={bufferedAmount:0,send:bytes=>{ const data=bytes.slice(); queueMicrotask(()=>this.onmessage({data:data.buffer??data})); },close(){}};
      server.connect(this.peer); queueMicrotask(()=>{this.onopen();server.tick();});
    }
    send(bytes){server.receive(this.peer,bytes);}
    close(){server.disconnect(this.peer,1000,"",true);}
  }
  const session=await (managed?createDirectorySession:createNetSession)({...options,url:"https://arcade.test",WebSocketImpl:Link,world:neo,profile:{name:"Pilot",look:1,loadout:{primary:"bx14"}},voiceMode:"off",hash:"",wire});
  t.after(()=>session.close());
  const authority=managed?server:server.match, p=managed?server.players.find(p=>p.id===session.id):authority.byId(session.id);
  const me=session.match.byId(session.id), [rover,v]=authority.vehicles;
  async function tick(vehicle=0,cmd={}) {
    for (let i=0;i<(managed?4:2);i++) { ms+=1000/120; session.step({...idle,...cmd,vehicle:i?0:vehicle}); }
    server.tick(); await new Promise(setImmediate);
  }
  near(p,v); await tick(1); await tick(); assert.equal(me.seat,0);
  rover.hp=0; rover.wait=1e9; Object.assign(v,{x:-3,z:41,yaw:0,y:neo.collision.ground(-3,1,41)+26,grounded:false});
  for (let i=0;i<8;i++) await tick();
  await tick(1); assert.ok(!p.ride && p.chute);
  let open=0, worst=0;
  for (let i=0;i<40;i++) { await tick(0,{moveX:1}); open+=me.chute; if (i>3) worst=Math.max(worst,Math.hypot(me.x-p.x,me.y-p.y,me.z-p.z)); }
  assert.ok(open>34,"open in "+open+" of 40 pictures"); assert.ok(worst<(managed?.6:1.2),"strayed "+worst);   // the live client runs a few ticks ahead
  assert.ok(p.vy>=-CHUTE.fall-1e-4);
  await tick(0,{buttons:BTN.crouch}); await tick(); await tick(); await tick(); await tick();
  assert.ok(!p.chute && p.vy<-CHUTE.fall,"cut on the server"); assert.equal(me.chute,false,"and in the picture");
});

// Pictures ------------------------------------------------------------------
const flat=createCollision([[0,-.5,0,200,.5,200,0,0,0]],[400,400]);
function showroom(collision=flat) {
  const calls={engine:0,clink:0,dust:[]}, scene=new Scene(), fx={engine(){calls.engine++;},clink(){calls.clink++;},dust(...a){calls.dust.push(a);}};
  return {calls,scene,view:vehicleView(scene,null,fx,collision,"neorebirth")};
}
const hull=(air,more)=>({id:air?2:1,air,kind:air?"heli":"rover",x:0,y:0,z:0,yaw:0,padY:0,hp:air?420:500,maxHp:air?420:500,seats:[0,null,null,null],team:0,speed:0,side:0,lift:0,pitch:0,roll:0,boost:false,...more});
test("rover wheels roll with the speed, the front pair steers and turbo lights the jet",()=>{
  const {view,scene}=showroom(), v=hull(false,{speed:12}), dt=1/60, drive=(n,turn)=>repeat(n,()=>{ v.yaw+=turn*dt; v.x-=Math.sin(v.yaw)*v.speed*dt; v.z-=Math.cos(v.yaw)*v.speed*dt; view.update([v],null,dt,0,9); });
  drive(1,0); const [m]=view.models, front=m.wheels.filter(w=>w.position.z<0), rear=m.wheels.filter(w=>w.position.z>0);
  assert.equal(front.length,2);
  const spin=(speed)=>{ v.speed=speed; const was=rear[0].rotation.x; drive(10,0); return was-rear[0].rotation.x; };
  const slow=spin(6), fast=spin(18); assert.ok(slow>0 && Math.abs(fast/slow-3)<1e-6); assert.ok(spin(-6)<0,"backwards in reverse");
  v.speed=9; drive(60,1.2); assert.ok(front.every(w=>w.rotation.y>.15 && w.rotation.y<=.55),"left lock "+front[0].rotation.y); assert.ok(rear.every(w=>w.rotation.y===0));
  drive(60,-1.2); assert.ok(front[0].rotation.y<-.15); drive(60,0); assert.ok(Math.abs(front[0].rotation.y)<.01,"straightens");
  assert.equal(m.flare.visible,false); v.boost=true; drive(30,0); assert.ok(m.flare.visible && m.flare.scale.z>.7);
  view.dispose(); assert.equal(scene.children.length,0);
});
test("a helicopter leans smoothly, burns harder in a climb and raises dust only near the ground",()=>{
  const {view,calls,scene}=showroom(), v=hull(true,{y:4}), dt=1/60, fly=(n,climb=0)=>repeat(n,()=>{ v.y+=climb*dt; view.update([v],null,dt,0,9); });
  fly(90); const [m]=view.models, resting=m.power;
  assert.ok(m.wash.visible && m.wash.material.opacity>0 && calls.dust.length>8,"rotor wash"); assert.ok(calls.dust.every(([x,y,z])=>Math.abs(Math.hypot(x,z)-4.2)<1e-9 && Math.abs(y)<1e-9));
  v.pitch=-.2; v.roll=.3; fly(1); assert.ok(Math.abs(m.shell.rotation.x)<.06,"no snap"); fly(120); assert.ok(m.shell.rotation.x<-.18 && m.shell.rotation.z>.25);
  fly(60,8); assert.ok(m.power>resting+.3,"thrust "+resting+" to "+m.power); assert.ok(m.jets.visible);
  v.y=9.5; fly(2); const n=calls.dust.length; fly(60); assert.equal(m.wash.visible,false); assert.equal(calls.dust.length,n);
  Object.assign(v,{y:0,team:null}); fly(120); assert.equal(m.wash.visible,false,"parked"); assert.ok(m.power<.04);
  view.dispose(); assert.equal(scene.children.length,0);
});
test("hull damage shows in two steps: smoke below 45%, sparks and a pulsing red bar below 25%",()=>{
  for (const air of [true,false]) {
    const {view,calls}=showroom(), v=hull(air,{y:air?20:0}); let time=0;
    const run=share=>{ v.hp=Math.round(v.maxHp*share); calls.engine=calls.clink=0; const red=[]; repeat(120,()=>{ time+=1/60; view.update([v],null,1/60,time,9); red.push(view.models[0].alarm.material.color.r); }); return {smoke:calls.engine,sparks:calls.clink,bar:view.models[0].alarm.visible,swing:Math.max(...red)-Math.min(...red)}; };
    assert.deepEqual(run(.46),{smoke:0,sparks:0,bar:false,swing:0});
    const hurt=run(.44); assert.ok(hurt.smoke>8 && !hurt.sparks && !hurt.bar);
    const dying=run(.24); assert.ok(dying.smoke>hurt.smoke && dying.sparks>5 && dying.bar && dying.swing>3);
    assert.deepEqual(run(0),{smoke:0,sparks:0,bar:false,swing:0},"a wreck is hidden");
    assert.equal(wounds(v),0); view.dispose();
  }
});
test("chutes unfold over their owners and fold away again",()=>{
  const {view}=showroom(), o={id:0,x:1,y:20,z:2,yaw:0,alive:true,chute:true}, crowd=[o,{...o,id:1,chute:false}];
  repeat(30,()=>view.update([],null,1/60,0,9,crowd)); assert.equal(view.chutes.count,1); assert.ok(view.chutes.visible); assert.equal(o.unfold,1);
  o.chute=false; repeat(30,()=>view.update([],null,1/60,0,9,crowd)); assert.equal(view.chutes.count,0); view.dispose();
});

function cockpit(index,world=neo,settings={}) {
  const camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world,high:false,settings}), m=fixture(), p=m.list[0], v=m.vehicles[index];
  near(p,v); assert.ok(m.fleet.request(p,1)); t.attach(m,p.id); t.render(1/60);
  return {t,m,p,v,camera,frames:(n,fn=()=>{})=>repeat(n,()=>{ fn(); t.render(1/60); })};
}
test("the chase camera trails a turn and turbo opens the view by eight degrees without a jump",()=>{
  const {t,v,camera,frames}=cockpit(0), fov=camera.fov;
  Object.assign(v,{x:-3,z:41}); let widest=0, last=fov; v.boost=true;
  frames(120,()=>{ widest=Math.max(widest,Math.abs(camera.fov-last)); last=camera.fov; }); assert.ok(Math.abs(camera.fov-fov-8)<.1,"opened by "+(camera.fov-fov)); assert.ok(widest<.6);
  v.boost=false; frames(120); assert.ok(Math.abs(camera.fov-fov)<.1);
  frames(20,()=>{ v.yaw+=2/60; }); const lag=v.yaw-camera.rotation.y; assert.ok(lag>.05 && lag<.45,"lag "+lag); frames(90); assert.ok(Math.abs(v.yaw-camera.rotation.y)<.002);
  t.dispose();
  const calm=cockpit(0,neo,{motion:false}), before=calm.camera.fov; calm.v.boost=true; calm.frames(60); assert.equal(calm.camera.fov,before,"reduced motion"); calm.t.dispose();
});
test("a dive widens the helicopter's view, and a wall draws the camera in before it gets there",()=>{
  const {t,v,camera,frames}=cockpit(1); Object.assign(v,{x:-3,z:41,y:40,speed:20}); frames(90); const level=camera.fov;
  frames(60,()=>{ v.y-=8/60; }); assert.ok(camera.fov>level+1.5,level+" to "+camera.fov); t.dispose();
  // Back a rover towards every wall around the plaza. The lens must never pass one.
  const rover=cockpit(0), {collision}=neo, eye=()=>Math.hypot(rover.camera.position.x-rover.v.x,rover.camera.position.y-rover.v.y-1.3,rover.camera.position.z-rover.v.z); let shortest=9;
  for (let a=0;a<6.28;a+=.4) {
    Object.assign(rover.v,{x:-3,y:0,z:41,yaw:a}); rover.frames(120);
    rover.frames(150,()=>{
      const x=rover.v.x+Math.sin(a)*8/60, z=rover.v.z+Math.cos(a)*8/60; if (!collision.blocked(x,0,z,2.2,2.1,.2)) Object.assign(rover.v,{x,z});
    });
    shortest=Math.min(shortest,eye());
    assert.ok(collision.clear(rover.v.x,rover.v.y+1.3,rover.v.z,...rover.camera.position.toArray()),"clear line at "+a);
  }
  assert.ok(shortest<6,"some wall pulled it in, "+shortest); rover.t.dispose();
});
test("the boom shortens over several frames as a rover backs up to a wall",()=>{
  const wall=createCollision([[0,-.5,0,100,.5,100,0,0,0],[0,5,20,60,5,.5,0,0,0]],[200,200]), world={...neo,collision:wall};
  const {t,v,camera,frames}=cockpit(0,world), reach=()=>Math.hypot(camera.position.x-v.x,camera.position.y-v.y-1.3,camera.position.z-v.z);
  Object.assign(v,{x:0,y:0,z:0,yaw:0}); frames(120); const free=reach(); let was=free, step=0;
  frames(260,()=>{ if (v.z<16) v.z+=6/60; const now=reach(); step=Math.max(step,Math.abs(now-was)); was=now; assert.ok(camera.position.z<19.5); });
  assert.ok(reach()<free-3,free+" to "+reach()); assert.ok(step<.35,"largest step "+step+" m"); t.dispose();
});

// Sound ---------------------------------------------------------------------
function audioContext(log) {
  const param=v=>({value:v,set:0,setTargetAtTime(x,at,k){ assert.ok(Number.isFinite(x) && Number.isFinite(at) && k>0,"bad automation "+x); this.value=x; this.set++; }});
  const node=more=>{ const n={to:[],connect(x){ this.to.push(x); return x; },disconnect(){ this.cut=true; },...more}; log.nodes.push(n); return n; };
  const source=more=>node({playing:false,start(){ this.playing=true; log.started.push(this); },stop(at=0){ this.stopAt=at; if (!(at>context.currentTime)) this.playing=false; },...more});
  const context={currentTime:0,sampleRate:48000,state:"running",destination:node(),listener:{setPosition(){},setOrientation(){}},resume:async()=>{},close:async()=>{ log.closed=true; },
    createGain:()=>node({gain:param(1)}),createConvolver:()=>node({buffer:null}),createStereoPanner:()=>node({pan:param(0)}),createWaveShaper:()=>node({}),createPanner:()=>node({positionX:param(0),positionY:param(0),positionZ:param(0),setPosition(){}}),
    createBiquadFilter:()=>node({frequency:param(0),Q:param(0)}),createDynamicsCompressor:()=>node({threshold:param(0),knee:param(0),ratio:param(0),attack:param(0),release:param(0)}),
    createBufferSource:()=>source({playbackRate:param(1)}),createOscillator:()=>source({frequency:param(440)}),
    createBuffer(channels,length,rate){ log.baked++; const d=Array.from({length:channels},()=>new Float32Array(length)); return {duration:length/rate,length,sampleRate:rate,numberOfChannels:channels,getChannelData:i=>d[i]}; },decodeAudioData:async()=>{ throw new Error("no clips here"); }};
  context.tick=seconds=>{ context.currentTime+=seconds; for (const s of log.started) if (s.playing && s.stopAt<=context.currentTime) { s.playing=false; s.onended?.(); } };
  return context;
}
async function speakers(t) {
  const log={nodes:[],started:[],baked:0,closed:false}; let ctx; const before=Object.getOwnPropertyDescriptor(globalThis,"AudioContext");
  globalThis.AudioContext=class { constructor(){ return ctx=audioContext(log); } };
  t.after(()=>before?Object.defineProperty(globalThis,"AudioContext",before):delete globalThis.AudioContext);
  const sound=createSound({music:false}); await sound.resume(); log.started.length=0;
  return {log,ctx,sound,loops:()=>log.started.filter(s=>s.playing && (s.loop || s.frequency))};
}
const loudest=s=>s.to.map(n=>n.gain?.value ?? n.to?.[0]?.gain?.value ?? 0)[0];
test("both engines start once, follow the drive and fall silent on exit, pause and dispose",async t=>{
  const {log,ctx,sound,loops}=await speakers(t);
  for (const air of [true,false]) {
    const v=hull(air,{y:air?10:0}); sound.engine(v); const n=loops().length, nodes=log.nodes.length, baked=log.baked; assert.ok(n>=4,"layers "+n);
    for (let i=0;i<120;i++) { ctx.tick(1/60); v.speed=Math.min(22,i/4); v.y+=air?.1:0; v.yaw+=.02; v.boost=!air && i>60; sound.engine(v); }
    assert.equal(log.nodes.length,nodes,"no node is made while driving"); assert.equal(log.baked,baked); assert.equal(loops().length,n);
    if (air) sound.engine(null); else sound.setPaused(true);
    ctx.tick(.5); assert.equal(loops().length,0,"silent"); sound.engine(null);
  }
  const v=hull(true); sound.engine(v); const running=loops(); assert.ok(running.length); sound.dispose();
  assert.ok(running.every(s=>!s.playing && s.cut) && log.closed); assert.doesNotThrow(()=>{ sound.engine(v); sound.engine(null); sound.setPaused(true); sound.dispose(); });
});
test("speed and height raise the rotor, turbo and drift open their layers and a crash crunches once",async t=>{
  const {log,ctx,sound,loops}=await speakers(t), hold=(v,n=30)=>repeat(n,()=>{ ctx.tick(1/30+.001); sound.engine(v); });
  const pitches=()=>loops().filter(s=>s.frequency && s.type==="sawtooth").map(s=>s.frequency.value);
  const heli=hull(true); hold(heli); const calm=pitches(); assert.equal(calm.length,2,"twin turbines"); heli.speed=20; heli.y=35; hold(heli); assert.ok(pitches().every((hz,i)=>hz>calm[i]*1.2)); sound.engine(null); ctx.tick(1);
  const rover=hull(false,{speed:20}), wind=()=>{ const s=loops().find(s=>s.loop); return s.to.map(f=>f.to[0].gain.value); };
  hold(rover); const [rush,screech]=wind(); assert.equal(screech,0); rover.boost=true; hold(rover); assert.ok(wind()[0]>rush+.08,"whoosh"); rover.side=9; hold(rover); assert.ok(wind()[1]>.1,"screech"); rover.side=0; hold(rover); assert.equal(wind()[1],0);
  const shots=()=>log.started.filter(s=>!s.loop && !s.frequency).length; let n=shots();
  repeat(20,()=>{ rover.speed=Math.max(0,rover.speed-24/30); hold(rover,1); }); assert.equal(shots(),n,"braking is no crash");
  rover.speed=20; hold(rover,2); n=shots(); rover.speed=0; hold(rover,3); assert.equal(shots(),n+1); assert.ok(loudest(log.started.at(-1))>.4); sound.dispose();
});
test("opening, cutting and landing a chute each reach the speakers once",async t=>{
  const {t:theatre,m,p,v}=cockpit(1), {log,sound}=await speakers(t), heard=[];
  const tick=cmd=>{ m.step({0:{...idle,...cmd}}); for (const e of theatre.react(m.drain())) if (e.type==="chute") { heard.push(e.phase); const n=log.started.length; sound.event(e,{localId:0}); assert.equal(log.started.length,n+1); } };
  const drop=height=>{ Object.assign(v,{x:-3,z:41,yaw:0,grounded:false,speed:0,lift:0,y:neo.collision.ground(-3,1,41)+height}); if (!p.ride) { near(p,v); m.fleet.request(p,1); } tick(); tick({vehicle:1}); };
  m.vehicles[0].hp=0; m.vehicles[0].wait=1e9; tick();
  drop(9); while (!p.grounded) tick(); tick(); assert.deepEqual(heard,["open","land"]);
  heard.length=0; drop(9); repeat(20,()=>tick()); tick({buttons:BTN.jump}); while (!p.grounded) tick(); assert.deepEqual(heard,["open","cut"]);
  sound.dispose(); theatre.dispose();
});

// Late operator packs -------------------------------------------------------
test("a late crowd waits out the firefight and never outlives its match",async()=>{
  let quiet=false, turns=0; const done=[], jobs=["atlas","build","swap"].map(name=>()=>done.push([name,turns]));
  const work=whenQuiet(jobs,{quiet:()=>quiet,turn:async()=>{ turns++; await new Promise(setImmediate); if (turns===50) quiet=true; if (turns===51) quiet=false; if (turns===80) quiet=true; }});
  assert.equal(await work,true);
  assert.deepEqual(done,[["atlas",50],["build",80],["swap",81]],"one job per idle turn, only in quiet ones");
  let gone=false; const late=[]; const waiting=whenQuiet([()=>late.push(1)],{quiet:()=>false,gone:()=>gone,turn:()=>new Promise(setImmediate)}); await new Promise(setImmediate); gone=true;
  assert.equal(await waiting,false); assert.equal(late.length,0);
});
test("the theatre is quiet when paused, dead or freshly back, and never in a fight",()=>{
  const camera=new PerspectiveCamera(60,16/9,.05,900), t=createTheatre({stage:{scene:new Scene(),camera},world:neo,high:false}), m=fixture(2), [p,foe]=m.list;
  t.attach(m,0); const draw=(n=1,dt=1/60)=>repeat(n,()=>t.render(dt));
  p.shield=2; draw(); assert.ok(t.quiet,"nobody can hit a shielded arrival"); p.engaged=true; draw(); assert.ok(!t.quiet,"but it has opened fire");
  p.shield=0; p.engaged=false; draw(30); assert.ok(!t.quiet); draw(4,0); assert.ok(t.quiet,"paused"); draw(); assert.ok(!t.quiet);
  m.events.length=0; m.hurt(p,foe,999,"bx14"); t.react(m.drain()); draw(10); assert.ok(!t.quiet,"the fall itself plays out"); draw(50); assert.ok(t.quiet,"between lives");
  t.render(1/60,{mode:"menu"}); assert.ok(t.quiet); t.dispose();
});
