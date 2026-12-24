// A dropped line, a sleeping phone or a broken packet must never cost a player
// the match. Clients first, then whole directory sessions, then the room.
import test from "node:test";
import assert from "node:assert/strict";
import { createLink, FINAL, MAX_ATTEMPTS, PING_EVERY, RETRY_DELAYS } from "../src/games/blockzero/netlink.js";
import { createFpsNetClient } from "../src/games/blockzero/net.js";
import { createDirectorySession } from "../src/games/blockzero/directory-match.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { random } from "../src/games/blockzero/sim.js";
import { encodeEnter } from "../src/games/blockzero/netcode.js";
import { FpsRoom } from "../worker/fps-room.js";
import { LiveRoom } from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import { cpuNow } from "./support/cpu-clock.mjs";

const HZ=wire.TICK_RATE, E=wire.EVENTS, TOKEN="a".repeat(32), MANAGED="bz_me_"+"a".repeat(32);
const settle=()=>new Promise(setImmediate);
const PING=wire.encodePacket({type:wire.MSG_C2S_PING,timestamp:1});

// The page ---------------------------------------------------------------------
/** A window, document and navigator that count who listens. */
function page(t) {
  class Target {
    listeners=new Set();
    addEventListener(type,run) {this.listeners.add(type+"|"+ids(run));(this[type]??=new Set()).add(run);}
    removeEventListener(type,run) {this.listeners.delete(type+"|"+ids(run));this[type]?.delete(run);}
    fire(type) {for (const run of [...this[type]??[]]) run({type});}
  }
  const seen=new Map(), ids=run=>{if (!seen.has(run)) seen.set(run,seen.size);return seen.get(run);};
  const window=new Target(), document=Object.assign(new Target(),{visibilityState:"visible"}), navigator={onLine:true};
  for (const [name,value] of Object.entries({window,document,navigator})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>{delete globalThis[name];if (old) Object.defineProperty(globalThis,name,old);});
  }
  return {window,document,navigator,
    get listeners() {return window.listeners.size+document.listeners.size;},
    show(on) {document.visibilityState=on?"visible":"hidden";document.fire("visibilitychange");}};
}
/** Sockets, timers and a clock in the hands of the test. */
function wires(t) {
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  const all=[]; let time=0;
  class Socket {
    constructor(url) {Object.assign(this,{url,readyState:0,bufferedAmount:0,sent:[]});all.push(this);}
    open() {this.readyState=1;this.onopen?.();}
    send(data) {assert.equal(this.readyState,1,"sent on a socket that is not open");this.sent.push(data.slice(0));}
    drop(code=1006) {this.readyState=3;this.onclose?.({code});}
    close(code) {this.closed=code??1000;this.readyState=3;}
    say(packet) {this.onmessage?.({data:wire.encodePacket(packet)});}
    pongs() {this.say({type:wire.MSG_S2C_PONG,timestamp:time});}
    count(type) {return this.sent.filter(d=>new Uint8Array(d)[0]===type).length;}
    get pings() {return this.count(wire.MSG_C2S_PING);}
    get first() {return wire.decodePacket(this.sent[0]);}
  }
  return {all,Socket,now:()=>time,get last() {return all.at(-1);},
    /** Time passes and timers run, one second at a time. */
    run(ms,each) {while (ms>0) {const n=Math.min(ms,1000);time+=n;t.mock.timers.tick(n);ms-=n;each?.();}},
    /** Time passes but nothing runs, as on a sleeping phone. */
    sleep(ms) {time+=ms;}};
}
const hello=(more={})=>({type:wire.MSG_S2C_WELCOME,playerId:3,team:2,serverTick:10,tickRate:30,mapId:"testsite",mode:"tdm",roomCode:"quick",resumeToken:TOKEN,roster:[],...more});
const clients=[
  ["netlink.js",(net,on)=>createLink({wire,url:"http://test",map:"testsite",mode:"tdm",room:"quick",enter:{name:"Ana",team:0},WebSocketImpl:net.Socket,now:net.now,random:()=>.5,...on})],
  ["net.js",(net,on)=>createFpsNetClient({url:"https://play.test",hash:"",WebSocketImpl:net.Socket,now:net.now,random:()=>.5,...on})],
];
const joined=net=>{net.last.open();net.last.say(hello());};

for (const [name,make] of clients) {
  test(name+": a short drop resumes the same place with its token and reports how long it took",t=>{
    page(t); const net=wires(t), notes=[], client=make(net,{onConnection:c=>notes.push(c)});
    joined(net); net.last.drop();
    assert.deepEqual([notes.at(-1).state,notes.at(-1).attempt,notes.at(-1).nextRetryMs],["reconnecting",1,RETRY_DELAYS[0]]);
    net.run(400); net.last.drop();
    assert.equal(notes.at(-1).attempt,2);
    net.run(900); assert.equal(net.all.length,3);
    net.last.open();
    assert.equal(net.last.first.type,wire.MSG_C2S_RESUME); assert.equal(net.last.first.resumeToken,TOKEN);
    net.last.say(hello({resumeToken:"b".repeat(32)}));
    assert.deepEqual([notes.at(-1).state,notes.at(-1).attempt],["connected",2]);
    assert.equal(client.status.retries,0); assert.equal(client.telemetry.reconnecting,false);
    // The next drop uses the newest token and starts at the shortest wait again.
    net.last.drop(); assert.equal(notes.at(-1).nextRetryMs,RETRY_DELAYS[0]);
    net.run(400); net.last.open(); assert.equal(net.last.first.resumeToken,"b".repeat(32));
    client.close();
  });

  for (const event of ["online","visibilitychange"]) test(name+": "+event+" ends a slow backoff at once",t=>{
    const web=page(t), net=wires(t), notes=[], client=make(net,{onConnection:c=>notes.push(c)});
    joined(net);
    for (const wait of RETRY_DELAYS.slice(0,3)) {net.last.drop();net.run(wait);}
    net.last.drop(); assert.equal(notes.at(-1).nextRetryMs,3200);
    const wake=()=>event==="online"?web.window.fire("online"):web.show(true);
    if (event==="visibilitychange") {web.show(false);assert.equal(net.all.length,4,"hiding the page is not a reason to connect");}
    wake(); assert.equal(net.all.length,5);
    // Neither the old timer nor a second event opens another socket.
    wake(); net.last.open(); wake(); net.last.say(hello()); wake(); net.run(4000,()=>net.last.pongs());
    assert.equal(net.all.length,5); assert.equal(net.last.first.resumeToken,TOKEN);
    // Failures from before the outage no longer count.
    net.last.drop(); assert.deepEqual([notes.at(-1).attempt,notes.at(-1).nextRetryMs],[1,400]);
    client.close();
  });

  test(name+": waking from sleep pings and does not take the pause for a dead line",t=>{
    const web=page(t), net=wires(t), notes=[], client=make(net,{onConnection:c=>notes.push(c.state)});
    joined(net); net.run(4000,()=>net.last.pongs());
    for (const wake of [()=>web.show(true),()=>web.window.fire("online"),()=>{}]) {
      const before=net.last.pings;
      web.document.visibilityState="hidden"; net.sleep(600000); web.document.visibilityState="visible"; wake();
      // Even if no event comes, the first late timer notices the gap.
      net.run(1000); assert.ok(net.last.pings>before); assert.equal(net.last.closed,undefined);
      net.run(3000,()=>net.last.pongs());
    }
    assert.equal(net.all.length,1); assert.equal(notes.at(-1),"connected");
    // A line that really died in the meantime is found out soon after.
    net.sleep(60000); web.show(true); net.run(10000);
    assert.notEqual(net.all[0].closed,undefined); assert.equal(notes.at(-1),"reconnecting");
    client.close();
  });

  test(name+": a hidden page is patient, a visible one is not",t=>{
    const web=page(t), net=wires(t), client=make(net); joined(net);
    web.show(false); net.run(12000); assert.equal(net.last.closed,undefined,"gave up while hidden");
    // Timers of a hidden page may only run once a minute, but its messages still arrive.
    let pings=net.last.pings;
    for (let i=0;i<20;i++) {net.sleep(3500);net.last.pongs();assert.ok(net.last.pings>pings,"no ping rides on incoming messages");pings=net.last.pings;}
    t.mock.timers.tick(1000); assert.equal(net.last.closed,undefined);
    net.run(17000); assert.notEqual(net.all[0].closed,undefined,"a dead line stayed open for ever");
    client.close();
  });

  test(name+": the heartbeat keeps an idle line open, and a slow handshake is left alone",t=>{
    page(t); const net=wires(t), client=make(net);
    net.run(7000); assert.equal(net.all.length,1,"a room that is waking up was given up");
    net.last.open(); net.run(7000); assert.equal(net.last.closed,undefined);
    assert.equal(net.last.pings,0,"pinged a room that has not let us in"); net.last.say(hello());
    const before=net.last.pings; net.run(60000,()=>net.last.pongs());
    assert.equal(net.last.pings-before,60000/PING_EVERY); assert.equal(net.all.length,1);
    client.close();
  });

  test(name+": close() removes every timer and listener, from any state and any number of times",t=>{
    const web=page(t), net=wires(t);
    for (const prepare of [()=>{},()=>net.last.open(),()=>joined(net),()=>{joined(net);net.last.drop();},()=>{joined(net);net.last.drop();net.run(400);},
      ()=>{joined(net);net.last.drop();net.run(400);net.last.open();net.last.drop(4001);}]) {
      const notes=[], client=make(net,{onConnection:c=>notes.push(c.state)});
      assert.equal(web.listeners,2); prepare(); assert.equal(web.listeners,2);
      client.close(); assert.equal(web.listeners,0); assert.equal(notes.at(-1),"disconnected");
      const sockets=net.all.length, sent=net.last.sent.length, said=notes.length;
      client.close(); web.window.fire("online"); web.show(true); net.last.drop(); net.run(90000);
      assert.deepEqual([net.all.length,net.last.sent.length,notes.length],[sockets,sent,said]);
    }
    // A refusal is an end as well.
    for (const code of FINAL) {
      const client=make(net); joined(net); net.last.drop(code); assert.equal(web.listeners,0,"still listening after "+code);
      const sockets=net.all.length; web.window.fire("online"); net.run(20000); assert.equal(net.all.length,sockets); client.close();
    }
  });

  test(name+": six failures are the end, unless the browser knows there is no network",t=>{
    const web=page(t), net=wires(t), notes=[]; let client=make(net,{onConnection:c=>notes.push(c.state)}); joined(net);
    const fail=()=>{for (let i=0;i<=MAX_ATTEMPTS;i++) {net.last.drop();net.run(5000);}};
    fail(); assert.equal(notes.at(-1),"disconnected"); assert.equal(net.all.length,1+MAX_ATTEMPTS); client.close();
    client=make(net,{onConnection:c=>notes.push(c.state)}); joined(net); web.navigator.onLine=false;
    fail(); assert.equal(notes.at(-1),"reconnecting"); web.navigator.onLine=true; web.window.fire("online");
    net.last.open(); assert.equal(net.last.first.resumeToken,TOKEN); net.last.say(hello()); assert.equal(notes.at(-1),"connected");
    // It does not go on for ever.
    web.navigator.onLine=false; for (let i=0;i<20;i++) {net.last.drop();net.run(5000);}
    assert.equal(notes.at(-1),"disconnected"); assert.equal(web.listeners,0); client.close();
  });
}

test("netlink.js: commands do not pile up behind a stalled line",t=>{
  page(t); const net=wires(t), client=createLink({wire,url:"http://test",map:"testsite",mode:"tdm",room:"quick",enter:{name:"Ana"},WebSocketImpl:net.Socket,now:net.now}), command=new ArrayBuffer(8);
  joined(net); assert.equal(client.send(command),true);
  net.run(1000); assert.equal(client.send(command),true); net.run(1000); assert.equal(client.send(command),false);
  net.last.pongs(); assert.equal(client.send(command),true); client.close();
});

test("net.js: a loadout lost with the line is sent again after the resume",t=>{
  page(t); const net=wires(t), client=createFpsNetClient({url:"https://play.test",hash:"",WebSocketImpl:net.Socket,now:net.now,random:()=>.5});
  const kit={primary:2,secondary:4,attachments:0,secondaryAttachments:0,operatorId:3}; joined(net);
  assert.equal(client.loadout(kit),true); net.last.drop(); net.run(400); joined(net);
  const again=net.last.sent.map(d=>wire.decodePacket(d)).filter(p=>p?.type===wire.MSG_C2S_LOADOUT);
  assert.equal(again.length,1); assert.equal(again[0].primary,2); assert.equal(again[0].operatorId,3);
  // Once the room confirms it there is nothing left to repeat.
  net.last.say({type:wire.MSG_S2C_EVENT,event:E.LOADOUT,actor:3,target:2,value:0,seq:4|3<<20});
  net.last.drop(); net.run(400); joined(net); assert.equal(net.last.count(wire.MSG_C2S_LOADOUT),0); client.close();
});

// Whole sessions ----------------------------------------------------------------
/** A directory session on a room, with a cable the test can pull. */
async function session(t,options={}) {
  const web=page(t), net={time:0,cut:false,sockets:[],code:null}, {mode="resurgence",squadSize=4}=options;
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  const room=new FpsRoom({mode,room:MANAGED,squadSize,targetPlayers:mode==="resurgence"?40:6,now:()=>net.time,random:random(14)});
  room.think=()=>{}; // Only scripted hits.
  class Socket {
    constructor() {
      this.readyState=0; this.bufferedAmount=0; net.sockets.push(this);
      this.peer={bufferedAmount:0,send:data=>{const copy=data.slice(0);queueMicrotask(()=>{if (this.readyState===1) this.onmessage({data:copy.buffer??copy});});},
        close:code=>queueMicrotask(()=>this.end(code))};
      queueMicrotask(()=>{if (net.cut) return this.end(1006);room.connect(this.peer);this.readyState=1;this.onopen();});
    }
    send(data) {assert.equal(this.readyState,1);room.receive(this.peer,data.slice(0));}
    end(code) {if (this.readyState===3) return;this.readyState=3;this.onclose?.({code});}
    close(code,reason) {this.readyState=3;net.closes=(net.closes??0)+1;room.disconnect(this.peer,code,"",reason==="Leave match");}
  }
  const still={moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1};
  Object.assign(net,{web,room,notes:[],
    async run(seconds,each) {
      for (let n=Math.round(seconds*HZ);n>0;n--) {
        net.time+=1000/HZ; t.mock.timers.tick(1000/HZ); await settle();
        if (net.me && !net.quiet) for (let i=0;i<4;i++) net.me.step(still);
        room.tick(); each?.(); await settle();
      }
    },
    pull() {net.cut=true;room.disconnect(net.sockets.at(-1).peer,1006);net.sockets.at(-1).end(1006);},
  });
  createDirectorySession({url:"https://fps.local",hash:"",world:mapWorld("testsite"),map:"testsite",mode,room:MANAGED,WebSocketImpl:Socket,now:()=>net.time,random:()=>.5,
    profile:{look:1,loadout:{primary:"scout"}},rules:{squadSize}}).then(s=>{net.me=s;s.onconnection=c=>net.notes.push(c);s.onlost=()=>net.lost=true;s.onround=()=>net.rounds=(net.rounds??0)+1;});
  for (let i=0;i<20 && !net.me;i++) await net.run(1/HZ);
  assert.ok(net.me); net.seat=room.players.find(p=>p.id===net.me.id); t.after(()=>net.me.close());
  return net;
}

test("a blip in live Resurgence keeps the seat, squad, kills, loadout and the match on screen",async t=>{
  const net=await session(t), {me,room,seat}=net, {id,match}=me, mate=room.players.find(p=>p!==seat && p.team===seat.team);
  Object.assign(seat,{kills:4,score:400,deaths:1}); await net.run(.5);
  const before={team:seat.team,primary:seat.primary,x:seat.x,z:seat.z,people:room.players.length};
  net.pull(); await net.run(1);
  assert.equal(me.status,"reconnecting"); assert.equal(me.telemetry.reconnecting,true); assert.ok(seat.away); assert.equal(net.lost,undefined);
  net.cut=false; await net.run(2);
  assert.equal(me.status,"connected"); assert.deepEqual([me.id,me.match],[id,match]); assert.equal(net.rounds,undefined);
  assert.equal(room.players.find(p=>p.id===id),seat); assert.equal(seat.away,false);
  assert.deepEqual({team:seat.team,primary:seat.primary,x:seat.x,z:seat.z,people:room.players.length},before);
  const shown=match.byId(id); assert.deepEqual([shown.kills,shown.deaths,shown.score,shown.team],[4,1,400,mate.team]);
  assert.ok(shown.alive); assert.equal(shown.guns[0].id,"scout");
  const states=net.notes.map(c=>c.state); assert.equal(states[0],"reconnecting"); assert.equal(states.at(-1),"connected"); assert.ok(net.notes.at(-1).attempt>0);
  // The seat still obeys.
  net.quiet=true; for (let i=0;i<8;i++) me.step({moveX:1,moveZ:0,yaw:0,pitch:0,buttons:0,slot:0,streak:-1}); assert.ok(seat.input.moveX>.9);
});

test("a player who falls, drops and returns during the countdown redeploys on time",async t=>{
  const net=await session(t), {me,room,seat}=net, foe=room.players.find(p=>p.team!==seat.team);
  room.damage(foe,seat,999); await net.run(.2); const due=seat.redeployAt; assert.ok(due>room.serverTick);
  net.pull(); await net.run(2); net.cut=false; net.web.window.fire("online"); await net.run(.5);
  assert.equal(me.status,"connected"); assert.equal(seat.redeployAt,due); assert.equal(me.spectate,false);
  const shown=()=>me.match.byId(me.id); assert.equal(shown().alive,false); assert.ok(Math.abs(shown().respawn-(due-room.serverTick)/HZ)<.2);
  await net.run((due-room.serverTick)/HZ+.3); assert.ok(shown().alive && seat.hp===room.terms.health); assert.equal(seat.deaths,1);
});

test("a managed team match keeps its score through several drops in a row",async t=>{
  const net=await session(t,{mode:"tdm"}), {me,room,seat}=net, {id,match}=me;
  Object.assign(seat,{kills:7,deaths:2}); const {team}=seat; room.alphaScore=12;
  for (let i=0;i<5;i++) {net.pull();net.cut=false;await net.run(.2);net.web.window.fire("online");await net.run(.4);assert.equal(me.status,"connected");}
  assert.deepEqual([me.id,me.match,seat.team,seat.kills,seat.deaths],[id,match,team,7,2]); assert.equal(room.players.filter(p=>!p.isBot).length,1);
  assert.equal(room.sessions.size,1); assert.equal(room.clients.size,1); assert.equal(me.match.score[0],12); assert.equal(net.lost,undefined);
});

test("a drop during the break returns to the result and follows the next round",async t=>{
  const net=await session(t,{mode:"tdm"}), {me,room}=net, {id,match}=me; let ends=0;
  await net.run(.2); match.drain(); room.finish(1); await net.run(.5); assert.ok(match.finished);
  net.pull(); await net.run(.5); net.cut=false; await net.run(1.5);
  assert.equal(me.status,"connected"); assert.equal(me.match,match); assert.equal(net.lost,undefined); assert.equal(me.link.rotation.leader,id);
  for (const e of match.drain()) if (e.type==="end") ends++; assert.equal(ends,1,"the result was announced again");
  await net.run(8); assert.equal(net.rounds,1); assert.notEqual(me.match,match); assert.equal(me.id,id); assert.equal(me.match.finished,false);
});

test("standing through the whole break is not taken for a flood",async t=>{
  const net=await session(t,{mode:"tdm"}); net.room.finish(1); await net.run(7.5);
  assert.equal(net.me.status,"connected"); assert.equal(net.notes.length,0); await net.run(1); assert.equal(net.rounds,1); assert.equal(net.sockets.length,1);
});

test("an idle session stays connected, and closing twice leaves nothing behind",async t=>{
  const net=await session(t,{mode:"tdm"}), {me,room,web}=net; net.quiet=true;
  await net.run(30); assert.equal(net.sockets.length,1); assert.equal(me.status,"connected"); assert.equal(net.notes.length,0);
  assert.ok(web.listeners>=2);
  me.close(); assert.equal(web.window.listeners.size,0); assert.equal(web.document.listeners.size,0);
  assert.equal(room.clients.size,0); assert.equal(room.sessions.size,0,"an explicit goodbye kept the seat"); assert.equal(net.closes,1);
  me.close(); me.close(); web.window.fire("online"); await net.run(10);
  assert.equal(net.closes,1); assert.equal(net.sockets.length,1); assert.equal(net.lost,undefined,"told that the match was lost after leaving it");
});

test("closing a session in mid-reconnect stops the retries",async t=>{
  const net=await session(t,{mode:"tdm"}); net.pull(); await net.run(.2); const n=net.sockets.length;
  net.me.close(); net.me.close(); net.cut=false; net.web.window.fire("online"); await net.run(12);
  assert.equal(net.sockets.length,n); assert.equal(net.web.listeners,0); assert.equal(net.lost,undefined);
});

// The room ------------------------------------------------------------------------
const HELLO={type:wire.MSG_C2S_HELLO,name:"Taro",primary:0,secondary:4,team:1}, back=resumeToken=>({type:wire.MSG_C2S_RESUME,resumeToken});
function person(room,packet=HELLO,options) {
  const s={got:[],send(d) {const p=wire.decodePacket(d);if (p) this.got.push(p);},close(code) {this.code??=code;}};
  room.connect(s,options); room.receive(s,wire.encodePacket(packet));
  s.player=room.clients.get(s)?.player; s.token=s.got.find(p=>p.type===wire.MSG_S2C_WELCOME)?.resumeToken; return s;
}
/** A room without bot decisions. */
function quiet(options={}) {
  const clock={now:0}, room=new FpsRoom({mode:"resurgence",squadSize:2,targetPlayers:40,random:random(3),now:()=>clock.now,...options});
  room.think=()=>{};
  return {room,clock,run(n) {while (n-->0) {clock.now+=1000/HZ;room.tick();}}};
}

test("a driver who drops leaves the seat to others and returns on foot, alive, with everything",()=>{
  const {room,clock,run}=quiet({map:"coastalmeridian",targetPlayers:100,squadSize:4}), a=person(room), p=a.player, v=room.vehicles[0]; assert.ok(v);
  run(3); Object.assign(p,{x:v.x+v.r+.6,y:v.y,z:v.z,grounded:true,kills:3,score:350}); p.vehicle=1; run(1); assert.equal(p.ride,v);
  // A request for another seat that was still on its way is void.
  p.vehicle=2; room.disconnect(a,1006);
  assert.equal(p.ride,null); assert.ok(v.seats.every(s=>s!==p && s!==p.id)); assert.equal(p.vehicle,0);
  run(60); assert.ok(p.hp>0); const {hp}=p, foe=room.players.find(q=>q.team!==p.team); room.damage(foe,p,999); assert.equal(p.hp,hp,"killed while away");
  clock.now=19000; const b=person(room,back(a.token)); assert.equal(b.player,p); run(2);
  assert.equal(p.ride,null); assert.deepEqual([p.kills,p.score,p.deaths,p.away],[3,350,0,false]); assert.ok(p.hp>0);
  Object.assign(p,{x:v.x+v.r+.6,y:v.y,z:v.z,grounded:true}); p.vehicle=1; run(1); assert.equal(p.ride,v,"cannot board again");
});

test("squad, side and countdown survive up to 20 s; after that the seat goes to a bot",()=>{
  const {room,clock,run}=quiet(), a=person(room), p=a.player, foe=room.players.find(q=>q.team!==p.team); run(2);
  room.damage(foe,p,999); const {redeployAt:due,team,primary}=p; room.disconnect(a,1006); run(6*HZ); assert.equal(p.hp,0,"redeployed while away");
  const b=person(room,back(a.token)); assert.deepEqual([b.player,p.redeployAt,p.team,p.primary],[p,due,team,primary]);
  room.disconnect(b,1006); run(due-room.serverTick+30); assert.equal(p.hp,0); assert.equal(p.eliminated,false);
  // The moment passed while away: the redeploy comes with the return.
  const c=person(room,back(b.token)); run(2); assert.equal(c.player,p); assert.ok(p.hp>0);
  room.disconnect(c,1006); clock.now+=20001; room.expire(); assert.equal(person(room,back(c.token)).code,4001);
  assert.ok(p.isBot && !p.away); assert.equal(room.players.length,40); assert.equal(room.sessions.size,0);
});

test("the last enemy's blip does not end a battle, but leaving does",()=>{
  for (const leave of [false,true]) {
    const {room,clock,run}=quiet({mode:"br",squadSize:1,botFill:false}), a=person(room), b=person(room,{...HELLO,name:"Ben"}); run(2);
    assert.equal(room.players.length,2); assert.ok(!room.ended); room.disconnect(b,1006,"",leave); run(2*HZ);
    if (leave) {assert.ok(room.ended);assert.equal(room.winner,a.player.team);continue;}
    assert.ok(!room.ended,"won because of a blip"); const c=person(room,back(b.token)); assert.equal(c.player,b.player); run(HZ); assert.ok(!room.ended);
    room.disconnect(c,1006); for (let i=0;i<21;i++) {room.receive(a,PING);assert.ok(i>19 || !room.ended);run(HZ);} assert.ok(room.ended); assert.equal(room.winner,a.player.team);
  }
});

test("a teammate's blip does not wipe the squad",()=>{
  const {room,run}=quiet(), a=person(room), p=a.player, mate=room.players.find(q=>q!==p && q.team===p.team), foe=room.players.find(q=>q.team!==p.team); run(2);
  // One holds the line while the other is away, and falls.
  mate.isBot=false; room.disconnect(a,1006); room.damage(foe,mate,999);
  assert.equal(mate.eliminated,false); assert.ok(mate.redeployAt>room.serverTick); assert.equal(p.away,true); assert.ok(!a.got.some(e=>e.event===E.SQUAD_WIPE));
  run(mate.redeployAt-room.serverTick+60); assert.equal(mate.hp,0); assert.equal(mate.eliminated,false,"given up before the seat was");
  person(room,back(a.token)); run(2); assert.ok(mate.hp>0); assert.equal(mate.team,p.team);
});

test("a resume in the break is welcome; a newcomer opens the next round of an empty room",()=>{
  const {room,clock,run}=quiet({mode:"tdm",targetPlayers:6,squadSize:undefined}), a=person(room), b=person(room,{...HELLO,name:"Ben"}); a.player.kills=5; run(3); room.finish(1);
  room.disconnect(b,1006); const c=person(room,back(b.token)); assert.equal(c.player,b.player); assert.equal(c.code,undefined);
  assert.ok(c.got.some(p=>p.type===wire.MSG_S2C_SNAPSHOT)); assert.ok(c.got.some(p=>p.event===E.MATCH_END && p.actor===1));
  assert.equal(person(room).code,4004,"a newcomer walked into a finished match"); assert.equal(person(room,back("f".repeat(32))).code,4004);
  // Something is said often enough to keep a hidden page's line open.
  let said=0; const {send}=a; a.send=d=>{said++;send.call(a,d);}; run(4*HZ); assert.ok(said>=2);
  room.disconnect(a,1006); room.disconnect(c,1006); clock.now+=1000; assert.ok(room.reserved());
  const d=person(room,{...HELLO,name:"Cleo"}); assert.equal(d.code,undefined); assert.ok(!room.ended); assert.ok(d.player);
  assert.equal(person(room,back(a.token)).code,undefined,"the new round forgot who was away");
});

test("a reloaded page gets its seat back and can move",()=>{
  const {room,run}=quiet({mode:"tdm",targetPlayers:6,squadSize:undefined}), key="c".repeat(32), a=person(room,HELLO,{key}), p=a.player; run(2);
  const walk=(s,seq)=>room.receive(s,wire.encodePacket({type:wire.MSG_C2S_INPUT,seq,weaponSlot:p.primary,moveX:1,moveZ:0,yaw:0,pitch:0,buttons:0}));
  walk(a,900); room.disconnect(a,1001); run(5); const b=person(room,HELLO,{key}); assert.equal(b.player,p); assert.equal(p.input.moveX,0);
  walk(b,1); assert.ok(p.input.moveX>.9,"the seat ignores the new page"); run(1); assert.equal(p.ackSeq,1);
});

test("a stall that ends in a burst is forgiven, a flood is not",()=>{
  for (const [stall,burst,code] of [[0,101,4008],[3000,200,undefined],[60000,700,4008]]) {
    const {room,clock}=quiet({mode:"tdm",targetPlayers:6,squadSize:undefined}), a=person(room); clock.now+=stall;
    for (let i=0;i<burst;i++) room.receive(a,PING); assert.equal(a.code,code,stall+" ms, "+burst+" packets");
  }
  // 75 packets a second is still the most over time.
  const {room,clock}=quiet({mode:"tdm",targetPlayers:6,squadSize:undefined}), a=person(room); let n=0;
  while (!a.code && n<5000) {clock.now+=1000/150;room.receive(a,PING);n++;} assert.equal(a.code,4008); assert.ok(n<300);
});

test("damaged packets never throw and never keep a seat",()=>{
  const dice=random(1414), samples=[HELLO,back(TOKEN),{type:wire.MSG_C2S_PING,timestamp:5},{type:wire.MSG_C2S_ABILITY},{type:wire.MSG_C2S_CHAT,channel:0,text:"gg"},
    {type:wire.MSG_C2S_LOADOUT,primary:2,secondary:4,attachments:0,secondaryAttachments:0,operatorId:1},{type:wire.MSG_C2S_INPUT,seq:1,weaponSlot:0,moveX:1,moveZ:0,yaw:1,pitch:0,buttons:1},
    {type:wire.MSG_C2S_VOICE_STATE,enabled:1,channel:0,speaking:0},{type:wire.MSG_C2S_VOICE_SIGNAL,targetId:2,kind:"ice",payload:{candidate:"x"}}]
    .map(p=>new Uint8Array(wire.encodePacket(p))); samples.push(new Uint8Array(encodeEnter({name:"Ana",team:1,look:1})),Uint8Array.of(18,1,2,3,0,1,0));
  const {room,clock,run}=quiet({map:"testsite",mode:"tdm",targetPlayers:6,squadSize:undefined}); const live=new LiveRoom({now:()=>clock.now,random:random(9)});
  for (const target of [room,live]) for (let i=0;i<3000;i++) {
    clock.now+=50; const s={send() {},close() {}}; target.connect(s);
    if (i%2) target.receive(s,(target===live?samples.at(-2):samples[0]).slice().buffer);
    const bytes=samples[Math.floor(dice()*samples.length)], bad=bytes.slice(0,Math.floor(dice()*(bytes.length+1)));
    for (let k=Math.floor(dice()*3);k>0 && bad.length;k--) bad[Math.floor(dice()*bad.length)]=dice()*256;
    for (const data of [bad.buffer,i%50?null:"text",i%50?null:new ArrayBuffer(0),i%50?null:new ArrayBuffer(1e6)]) if (data!==null || i%50===0) target.receive(s,data);
    if (i%10===0) target.tick(); target.disconnect(s,1006,"",i%3===0);
  }
  run(5); clock.now+=20001;
  for (const target of [room,live]) {target.expire();assert.equal(target.clients.size,0);assert.equal(target.sessions.size,0,"leaked seats");assert.ok(target.players.length<=target.maxPlayers);assert.equal(target.players.filter(p=>!p.isBot).length,0);}
});

test("a burst of reconnects holds exactly one seat and one client",()=>{
  for (const mode of ["tdm","resurgence"]) {
    const {room,clock,run}=quiet({mode,targetPlayers:mode==="tdm"?6:40,squadSize:mode==="tdm"?undefined:2}); let s=person(room); const {player}=s, size=room.players.length; player.kills=2;
    for (let i=0;i<200;i++) {
      if (i%3) room.disconnect(s,1006); // Otherwise the old line is still open when the new one arrives.
      clock.now+=i%5*100; const next=person(room,back(s.token)); assert.equal(next.player,player,"lost the seat at "+i); if (i%7===0) room.disconnect(s,1006); s=next; run(1);
    }
    assert.deepEqual([room.clients.size,room.sessions.size,room.players.length,player.kills,player.away],[1,1,size,2,false]);
  }
});

test("leaving on purpose frees the seat at once, on foot or in a vehicle",()=>{
  const {room,run}=quiet({map:"coastalmeridian",targetPlayers:100,squadSize:4}), a=person(room), p=a.player, v=room.vehicles[0]; run(3);
  Object.assign(p,{x:v.x+v.r+.6,y:v.y,z:v.z,grounded:true}); p.vehicle=1; run(1); assert.equal(p.ride,v);
  room.disconnect(a,1000,"Leave match",true); assert.equal(room.sessions.size,0); assert.equal(room.clients.size,0); assert.ok(!p.ride && v.seats.every(s=>s!==p.id));
  assert.equal(room.players.length,100); assert.ok(p.isBot); assert.equal(person(room,back(a.token)).code,4001); run(5);
});

test("a failing tick does not stop the clock of a room",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]}); t.mock.method(console,"error",()=>{});
  const old=[globalThis.WebSocketPair,globalThis.Response]; t.after(()=>{[globalThis.WebSocketPair,globalThis.Response]=old;if (!old[0]) delete globalThis.WebSocketPair;});
  let server; globalThis.WebSocketPair=class {constructor() {this[0]={};server=this[1]={accept() {},send() {},close() {},addEventListener() {}};}};
  globalThis.Response=class {constructor(body,init) {Object.assign(this,init);}};
  const room=new FpsRoom({mode:"tdm",targetPlayers:6}); await room.fetch(new Request("https://fps.local/v1/fps/testsite/tdm/quick",{headers:{Upgrade:"websocket"}}));
  assert.ok(room.clients.size); let ticks=0; room.tick=()=>{ticks++;throw new Error("boom");};
  for (let i=0;i<30;i++) t.mock.timers.tick(100); assert.ok(ticks>5); assert.equal(console.error.mock.callCount(),1); room.disconnect(server); assert.equal(room.timer,null);
});

test("100-player Resurgence with people dropping and returning stays under 0.12 ms/tick",t=>{
  let now=0; const room=new FpsRoom({map:"neorebirth",mode:"resurgence",squadSize:4,targetPlayers:100,random:random(77),now:()=>now}), frame={send() {},close() {}};
  room.connect(frame); room.receive(frame,wire.encodePacket(HELLO)); let s=person(room,{...HELLO,name:"Ben"});
  const blocks=[]; let spent=0,n=0;
  for (let i=0;i<5400;i++) {
    now+=1000/HZ; if (i%90===0) room.disconnect(s,1006); if (i%90===45) {const next=person(room,back(s.token));assert.ok(next.player);s=next;} s.got.length=0;
    if (i%30===0) room.receive(frame,PING);
    const start=cpuNow(); room.tick(); spent+=cpuNow()-start; n++;
    if (n===900) {blocks.push(spent/n);spent=n=0;}
  }
  // The first block is still being compiled.
  blocks.shift(); const average=blocks.reduce((a,b)=>a+b)/blocks.length; t.diagnostic(average.toFixed(4)+" ms/tick, blocks "+blocks.map(x=>x.toFixed(3)).join(" "));
  assert.ok(average<.12,average);
});
