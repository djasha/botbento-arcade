import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createFpsNetClient, createRemoteBuffer } from "../src/games/blockzero/net.js";
import { createLineMonitor, createLink, PING_EVERY } from "../src/games/blockzero/netlink.js";
import { createDirectorySession } from "../src/games/blockzero/directory-match.js";
import { createNetSession } from "../src/games/blockzero/netmatch.js";
import { decodeCommands, encodeFrame, writeState } from "../src/games/blockzero/netcode.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createCollision } from "../src/games/blockzero/collision.js";
import { buildNav } from "../src/games/blockzero/nav.js";
import * as wire from "../worker/fps-protocol.js";
import { cpuNow } from "./support/cpu-clock.mjs";

const close = (a,b,epsilon=1e-6) => assert.ok(Math.abs(a-b)<epsilon, a+" versus "+b);
const actor = (x, fields) => ({id:2,x,y:0,z:0,yaw:0,pitch:0,flags:1,deaths:0,hp:100,team:2,weapon:0,ammo:24,...fields});
const packet = (...combatants) => ({combatants});

for (const hz of [5,30]) test(hz+" Hz tracks retain fast motion across history wrap and a missed packet", () => {
  for (const speed of [25,29,31,35]) {
    const buffer=createRemoteBuffer(), dt=1000/hz;
    let time=0;
    for (let n=0;n<32;n++) {
      const previous=time;
      time+=n===12?2*dt:dt;
      const metres=time*speed/1000;
      buffer.push(packet(actor(.8*metres,{z:.6*metres,y:n*.1,yaw:n%2?3.1:-3.1})),time);
      if (!n) continue;
      const mid=(previous+time)/2, [row]=buffer.sample(mid+80);
      close(row.x,.8*mid*speed/1000); close(row.z,.6*mid*speed/1000);
      close(row.y,(n-.5)*.1); close(Math.abs(row.yaw),Math.PI);
      close(Math.hypot(row.vx,row.vz),speed);
    }
  }
});

test("interest culling keeps a 5 Hz rider moving between 30 Hz near updates", () => {
  const b=createRemoteBuffer();
  for (let n=0;n<60;n++) {
    const now=n*1000/30, near=actor(now*.005,{id:3});
    b.push(n%6?packet(near):packet(near,actor(now*.035)),now);
    if (n<6) continue;
    for (let i=0;i<4;i++) {
      const time=now+i*1000/120, [local,distant]=b.sample(time,60);
      close(local.x,(time-60)*.005);
      close(distant.x,(time-200)*.035);
    }
  }
});

test("crossing the 5 Hz boundary in either direction never reverses or jumps the rider", ()=>{
  const buffer=createRemoteBuffer();
  let previous=0;
  for (let n=0;n<165;n++) {
    const now=n*1000/120;
    if (n%4===0) {
      const visible=n<20 || n>=84 || n%24===0;
      buffer.push(visible?packet(actor(now*.035)):packet(),now);
    }
    const [row]=buffer.sample(now,60);
    assert.ok(row.x>=previous-1e-6 && row.x-previous<.4);
    previous=row.x;
  }
  close(previous,(164*1000/120-60)*.035);
});

test("deaths, flag transitions and true teleports snap immediately and erase velocity", () => {
  for (const [x,dt,change] of [[2,200,{deaths:1}],[2,200,{flags:0}],[2,200,{flags:3}],
    [7,33,{}],[9,200,{}],[29,1500,{}]]) {
    const b=createRemoteBuffer();
    b.push(packet(actor(0)),0); b.push(packet(actor(x,change)),dt);
    const [row]=b.sample(dt/2,0);
    assert.deepEqual([row.x,row.vx,row.reset],[x,0,true]);
    close(b.sample(dt+500,0)[0].x,x);
  }
  const b=createRemoteBuffer();
  b.push(packet(actor(0,{flags:0})),0); b.push(packet(actor(1)),33);
  close(b.sample(5,0)[0].x,1);
});

test("coasting keeps 30 ms of speed, brakes continuously to rest by 65 ms and respects cover", () => {
  const coast=map=>{
    const b=createRemoteBuffer(map);
    b.push(packet(actor(0)),0); b.push(packet(actor(3.5)),100);
    return late=>b.sample(100+late,0)[0];
  };
  const sample=coast();
  close(sample(30).x,4.55); close(sample(30).vx,35);
  let x=sample(30).x, vx=35;
  for (let ms=31;ms<=65;ms++) {
    const row=sample(ms);
    assert.ok(row.x>x && row.vx<vx && row.vx>=0);
    x=row.x; vx=row.vx;
  }
  close(vx,0); close(x,3.5+.035*(30+35/3)); close(sample(3000).x,x);
  const stopped=coast({boxes:[[4.4,0,-1,4.5,2,1]]});
  close(stopped(30).x,4.4-.32); close(stopped(1000).x,4.4-.32); close(stopped(65).vx,0);
  const b=createRemoteBuffer();
  b.push(packet(actor(0)),0); b.push(packet(actor(5)),15);
  close(b.sample(500,0)[0].x,5);
});

// Binary codecs and mocked timers exercise both transports without a network.
function cable(t, time=0) {
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  let socket;
  class Socket {
    sent=[];
    readyState=0;
    bufferedAmount=0;
    constructor() { socket=this; }
    send(bytes) { this.sent.push(bytes.slice(0)); }
    get pings() { return this.sent.filter(p=>new Uint8Array(p)[0]===wire.MSG_C2S_PING).map(p=>wire.decodePacket(p).timestamp); }
    say(msg) { this.onmessage({data:msg instanceof ArrayBuffer?msg:wire.encodePacket(msg)}); }
    pong(timestamp) { this.say({type:wire.MSG_S2C_PONG,timestamp}); }
    close() { this.readyState=3; }
  }
  const options={wire, WebSocketImpl:Socket, now:()=>time, random:()=>.5, hash:"", url:"https://arcade.test",
    map:"neorebirth", mode:"tdm", room:"quick", enter:{name:"Pilot"}, voiceMode:"off", manualTicks:true};
  const advance=ms=>{ time+=ms; t.mock.timers.tick(ms); };
  function welcome(serverTick=1) {
    socket.readyState=1; socket.onopen();
    socket.say({type:wire.MSG_S2C_WELCOME,playerId:1,team:1,mapId:options.map,mode:options.mode,serverTick,
      roomCode:"quick",resumeToken:"a".repeat(32),roster:[{id:1,name:"Pilot"},{id:2,name:"Scout"}]});
  }
  function reconnect(serverTick) {
    const old=socket;
    old.close(); old.onclose({code:1006}); advance(500);
    assert.notEqual(socket,old); welcome(serverTick);
    assert.equal(wire.decodePacket(socket.sent[0]).type,wire.MSG_C2S_RESUME);
    return old;
  }
  return {options, advance, welcome, reconnect, get socket(){return socket;}};
}

for (const make of [createLink,createFpsNetClient]) {
  test(make.name+" primes RTT in under half a second, then switches weights and cadence", t=>{
    const net=cable(t), client=make(net.options);
    t.after(()=>client.close());
    net.advance(1250); assert.equal(net.socket.pings.length,0);
    net.welcome();
    const {socket}=net;
    assert.equal(client.status.rttMs,0);
    assert.equal(socket.pings.length,1);
    net.advance(100); socket.pong(socket.pings[0]); assert.equal(client.status.rttMs,100);
    net.advance(249); assert.equal(socket.pings.length,1);
    net.advance(1); assert.equal(socket.pings.length,2);
    net.advance(20); socket.pong(socket.pings[1]); assert.equal(client.telemetry.rttMs,48);
    net.advance(PING_EVERY-21); assert.equal(socket.pings.length,2);
    net.advance(1); net.advance(28); socket.pong(socket.pings[2]); assert.equal(client.status.rttMs,35);
    net.advance(PING_EVERY-28); net.advance(75); socket.pong(socket.pings[3]); assert.equal(client.status.rttMs,49);
    net.advance(200); socket.pong(socket.pings[3]); assert.equal(client.status.rttMs,49);
  });

  test(make.name+" discards old socket replies and timers, including across uint32 wrap", t=>{
    const net=cable(t,2**32-100), client=make(net.options);
    t.after(()=>client.close());
    net.welcome();
    const old=net.reconnect(10), {socket}=net;
    assert.equal(old.pings.length,1);
    assert.equal(socket.pings.length,1);
    net.advance(24); old.pong(old.pings[0]); socket.pong(old.pings[0]); socket.pong(123);
    assert.equal(client.status.rttMs,0);
    socket.pong(socket.pings[0]); assert.equal(client.status.rttMs,24);
    net.advance(326); assert.equal(socket.pings.length,2);
    net.advance(20); socket.pong(socket.pings[1]); assert.equal(client.status.rttMs,21);
    assert.equal(client.telemetry.quality,"excellent");
    net.reconnect(25); assert.equal(client.status.rttMs,0);
    net.advance(40); net.socket.pong(net.socket.pings[0]); assert.equal(client.status.rttMs,40);
  });
}

test("an outage leaves no loss, jitter or peak delay pressure on a restarted line", ()=>{
  const status={rttMs:23}, line=createLineMonitor({tickMs:10,status}), {telemetry}=line;
  line.arrive(1,10); line.arrive(401,8500);
  assert.equal(telemetry.quality,"poor"); assert.ok(telemetry.jitterMs>0 && telemetry.packetLossPct>90);
  const delay=line.delayMs;
  line.restart(); line.arrive(2,1000000);
  assert.equal(line.delayMs,delay);
  assert.equal(telemetry.jitterMs,0); assert.equal(telemetry.packetLossPct,0);
  assert.equal(telemetry.quality,"excellent");
  line.arrive(3,1000010); assert.ok(line.delayMs<delay);
});

const profile={name:"Pilot",look:1,loadout:{primary:"scout",secondary:"m9"}};
const idle={moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1};
const hull=(driver,x=-3)=>({id:1,x,y:0,z:41,yaw:0,pitch:0,roll:0,speed:0,hp:500,kind:"rover",seats:[driver,null,null,null]});

test("directory motion uses sample velocity through bursts and stops on teleports and new lives", async t=>{
  const net=cable(t), world=mapWorld(net.options.map);
  const pending=createDirectorySession({...net.options,world,profile});
  net.welcome();
  const send=(serverTick,x,fields)=>net.socket.say({type:wire.MSG_S2C_SNAPSHOT,serverTick,timeLeftSec:300,
    combatants:[actor(-6,{id:1,z:41,team:1}),actor(x,{z:41,...fields})]});
  send(1,-3);
  const session=await pending; t.after(()=>session.close());
  const remote=session.match.byId(2);
  for (let i=1;i<=6;i++) { net.advance(1000/30); send(i+1,-3+i/5); }
  session.step(idle);
  assert.ok(remote.vx>0 && remote.vx<6.01,"a burst must not become one view tick of velocity");
  for (let i=0;i<15;i++) session.step(idle);
  close(remote.vx,6,.25);
  net.advance(34); send(8,33); session.step(idle);
  close(remote.x,33); close(remote.vx,0); close(remote.speed,0);
  net.advance(34); send(9,34,{flags:0,hp:0}); session.step(idle);
  net.advance(34); send(10,35,{deaths:1}); session.step(idle);
  assert.ok(remote.alive); close(remote.x,35); close(remote.vx,0);
  assert.ok(!session.match.drain().some(e=>e.id===2 && e.type==="step"));
});

test("directory resume resets the latched substep, pins the driver and drops pre-seat inputs on exit", async t=>{
  const net=cable(t), world=mapWorld(net.options.map);
  const pending=createDirectorySession({...net.options,world,profile});
  const send=(serverTick,x,driver=null)=>net.socket.say({type:wire.MSG_S2C_SNAPSHOT,serverTick,alphaScore:8,
    timeLeftSec:300,combatants:[actor(x,{id:1,z:41,team:1,kills:4,deaths:1,ammo:7})],vehicles:[hull(driver)]});
  net.welcome(); send(2,-6);
  const session=await pending; t.after(()=>session.close());
  const {match,id}=session, me=match.byId(id);
  session.step({...idle,moveX:1,buttons:8});
  const eye=me.x;
  net.reconnect(12); send(13,-5.5);
  assert.equal(session.match,match); assert.equal(match.byId(id),me);
  assert.deepEqual([me.kills,me.score,me.deaths,me.guns[0].id,me.guns[0].mag,match.score[0]],[4,400,1,"scout",7,8]);
  close(me.x,-5.5); close(me.x+me.fix.x,eye);
  session.step(idle); close(me.x,-5.5); close(me.speed,0);
  assert.ok(Math.abs(me.fix.x)<Math.abs(eye+5.5));
  net.advance(34); send(14,-3.52,1);
  assert.equal(me.ride,match.vehicles[0]); close(me.fix.x,0);
  session.step({...idle,moveX:1});
  net.reconnect(30); send(31,-3.52,1);
  for (let i=0;i<5;i++) session.step({...idle,moveX:1});
  close(me.x,-3.52); close(me.fix.x,0); close(me.speed,0);
  net.advance(34); send(32,-6);
  assert.ok(!me.ride);
  close(me.x,-6); close(me.x+me.fix.x,-3.52);
  for (let i=0;i<40;i++) session.step(idle);
  close(me.x,-6); close(me.vx,0); close(me.fix.x,0,.03);
  assert.equal(match.drain().filter(e=>e.type==="spawn" && e.id===id).length,0);
});

test("live resume keeps life, kit, ammo, score and aim, with one view correction or a pinned seat", async t=>{
  const net=cable(t), world=mapWorld(net.options.map);
  const pending=createNetSession({...net.options,world,profile});
  const authority=createMatch({world,online:true,passive:true,size:1,first:1,player:profile}).list[0];
  authority.guns[0].mag=5;
  function frame(tick,life,x,vehicle=hull(null)) {
    Object.assign(authority,{x,y:0,z:41,yaw:1.1});
    const head={tick,life,hp:88,ack:0,score:[12,7],left:200,vehicles:[vehicle]};
    const board={type:"board",rows:[[1,6,2,1,650,3,4,0]]};
    net.socket.say(encodeFrame(head,writeState(authority),[],[],JSON.stringify([board])).buffer);
  }
  net.welcome(); frame(2,7,-6);
  const session=await pending; t.after(()=>session.close());
  const {id,match}=session, me=match.byId(id);
  match.drain(); me.fix.x=.1; me.yaw=.3;
  net.reconnect(55);
  session.step({...idle,yaw:.3}); session.step({...idle,yaw:.3});
  const commands=decodeCommands(new DataView(net.socket.sent.at(-1)));
  assert.deepEqual([commands.first,commands.life],[1,7]);
  const eye=me.x+me.fix.x;
  frame(56,7,-5.5);
  assert.equal(session.match,match); assert.equal(session.round,1);
  assert.equal(me,match.byId(id)); assert.deepEqual(match.score,[12,7]);
  assert.deepEqual([me.alive,me.hp,me.kills,me.score,me.guns[0].id,me.guns[0].mag],[true,88,6,650,"scout",5]);
  close(me.x,-5.5); close(me.x+me.fix.x,eye); close(me.yaw,.3);
  session.step(idle); assert.ok(Math.abs(me.fix.x)<Math.abs(eye+5.5));
  frame(58,7,-3.52,hull(1)); assert.equal(me.seat,0); close(me.fix.x,0);
  net.reconnect(105); frame(106,7,-2.52,hull(1,-2));
  close(me.fix.x,0); close(me.x,me.ride.x-.52);
  assert.ok(!match.drain().some(e=>e.type==="spawn"));
  net.reconnect(155); frame(156,8,-8);
  close(me.x,-8); close(me.fix.x,0);
  assert.equal(match.drain().filter(e=>e.type==="spawn" && e.id===id).length,1);
});


test("open floor acceleration preserves stacked levels, ramps, yawed cover, costs and jump links", t=>{
  const manifest={bounds:[[-36,0,-36],[36,12,36]],spawns:{alpha:[[-30,0,-30]]},
    waypoints:[[-6,0,0],[6,3,0]],minDrop:1.1};
  const col=createCollision([
    [0,-.5,0,36,.5,36], [0,1.5,0,4,1.5,2,0,1], [7,2.9,0,3,.1,3],
    [12,.6,5,1,.6,5,.61], [-9,.75,0,.35,.75,4,.23],
  ],[72,72]);
  function build(list) {
    let probes=0;
    const nav=buildNav(manifest,{...col,list,ground(...args){ probes++; return col.ground(...args); }});
    return {nav,probes};
  }
  const reference=build(undefined), fast=build(col.list);
  assert.ok(fast.probes<reference.probes*.25);
  assert.deepEqual(fast.nav.nodes,reference.nav.nodes);
  assert.ok(fast.nav.nodes.some(n=>n.y===3));
  assert.ok(fast.nav.nodes.some(n=>n.hop?.size));
  t.diagnostic(reference.probes+" → "+fast.probes+" ground probes on the same layout");
});

test("vehicle penalties are evaluated once per target per search and never cached across moves", ()=>{
  const {nav}=mapWorld("testsite");
  const start=nav.nodes[0], goal=nav.nodes.at(-1);
  const path=nav.path(start,goal), middle=path[Math.floor(path.length/2)];
  let blocked=middle;
  const visited=new Set(), fleet={occupied(x,y,z) {
    const key=[x,y,z].join(",");
    assert.ok(!visited.has(key),"repeated vehicle check at "+key); visited.add(key);
    return x===blocked?.x && y===blocked.y && z===blocked.z;
  }};
  assert.ok(!nav.path(start,goal,.5,fleet).includes(middle));
  blocked=null; visited.clear();
  assert.deepEqual(nav.path(start,goal,.5,fleet),path);
});

test("Verdant opening bounds work on tick one and reproduces all 47 seeded baseline routes by tick 24", t=>{
  const now=cpuNow(), world=mapWorld("verdantnexus");
  t.diagnostic("mapWorld "+(cpuNow()-now).toFixed(2)+" CPU ms");
  assert.equal(world.nav.nodes.length,209361);
  function run() {
    const match=createMatch({world,seed:271,mode:"resurgence",size:48,player:{loadout:{}}});
    let checks=0;
    const occupied=match.fleet.occupied, work=[], times=[], snapshots=[];
    match.fleet.occupied=(...args)=>{ checks++; return occupied(...args); };
    for (let i=0;i<24;i++) {
      const start=cpuNow(), last=checks; match.step();
      times.push(cpuNow()-start); work.push(checks-last);
      snapshots.push(match.list.map(p=>[p.x,p.y,p.z,p.yaw,p.hp,p.ride?.id,p.brain?.goal?.i,p.brain?.path.length]));
    }
    const paths=match.list.slice(1).map(p=>p.brain.path.map(n=>n.i));
    assert.equal(paths.filter(p=>p.length).length,47);
    // Captured at 372e2a5 with the same player, seed, roster and map.
    assert.equal(createHash("sha256").update(JSON.stringify(paths)).digest("hex"),
      "570757d77a9eaff59abbfb967066cba9aa1a5ecffc8a0e4edb216f0bee06a635");
    // Gate deterministic amounts of work so machine load cannot fail the test.
    assert.ok(work[0]<5000 && Math.max(...work)<60000 && checks<450000,JSON.stringify(work));
    t.diagnostic("first five CPU ms "+times.slice(0,5).map(ms=>ms.toFixed(2)).join(", ")+
      ", peak over 24 ticks "+Math.max(...times).toFixed(2)+", occupancy checks "+checks);
    return {snapshots,work};
  }
  assert.deepEqual(run(),run());
});
