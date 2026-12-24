import test from "node:test";
import assert from "node:assert/strict";
import { LiveRoom } from "../worker/fps-live.js";
import * as wire from "../worker/fps-protocol.js";
import { createNetSession } from "../src/games/blockzero/netmatch.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { BTN } from "../src/games/blockzero/sim.js";
import { STATE, decodeCommands, decodeFrame, encodeCommands, encodeEntities, encodeFires, encodeFrame, quantise, readState, sameState, writeState } from "../src/games/blockzero/netcode.js";

const world = mapWorld("testsite");
/** A room and its players on one virtual clock, with latency and jitter between them. */
function network({ delay = 40, jitter = 0, seed = 7, ...options } = {}) {
  let time = 1000, order = 0, a = seed; const mail = [], dice = () => (a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const room = new LiveRoom({ now: () => time, random: dice, ...options }), stats = { up: 0, down: 0, frames: 0, biggest: 0 };
  const post = (line, run) => { line.at = Math.max(line.at, time + delay + dice() * jitter); mail.push({ at: line.at, order: order++, run }); };
  class Socket {
    constructor(url) {
      this.url = url; this.readyState = 0; this.bufferedAmount = 0; const up = this.up = { at: 0 }, down = { at: 0 };
      this.peer = { bufferedAmount: 0, send: data => { const copy = data.slice(0); stats.down += copy.byteLength; stats.frames++; stats.biggest = Math.max(stats.biggest, copy.byteLength); post(down, () => this.readyState === 1 && this.onmessage?.({ data: copy.buffer ?? copy })); }, close: code => post(down, () => this.end(code)) };
      post(up, () => { room.connect(this.peer); post(down, () => { this.readyState = 1; this.onopen?.(); }); });
    }
    send(data) { const copy = data.slice(0); stats.up += copy.byteLength; post(this.up, () => room.receive(this.peer, copy)); }
    close(code = 1000, reason = "") { post(this.up, () => room.disconnect(this.peer, code, reason, reason === "Leave match")); this.end(code); }
    end(code) { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code }); }
  }
  let beat = 0;
  return {
    room, stats, get time() { return time; },
    join: (name, more = {}) => createNetSession({ wire, url: "http://test", world, map: "testsite", mode: room.mode, room: "quick", profile: { name, look: 1, loadout: more.loadout }, WebSocketImpl: Socket, now: () => time, ...more }),
    /** Runs both sides for some seconds. `each` is called for every client tick. */
    async run(seconds, each = () => {}) { for (let n = Math.round(seconds * 120); n > 0; n--) { time += 1000 / 120; mail.sort((x, y) => x.at - y.at || x.order - y.order); while (mail.length && mail[0].at <= time) mail.shift().run(); each(); if (++beat % 2 === 0) room.tick(); if (n % 60 === 0) await null; } },
  };
}
async function joined(net, ...names) { const wait = Promise.all(names.map(n => Array.isArray(n) ? net.join(...n) : net.join(n))); let out = null; wait.then(x => out = x); for (let i = 0; i < 40 && !out; i++) { await net.run(.1); await new Promise(setImmediate); } assert.ok(out, "nobody got in"); return out; }
/** Ground from which a target `far` ahead (towards -z) stays in view while it steps `wide` to both sides. */
function open(far, wide = 0) {
  const floor = (x, z) => world.collision.ground(x, 1, z, .3, .5), flat = (x, z) => floor(x, z) > -.05 && floor(x, z) < .06 && world.collision.clear(x - .5, .5, z, x + .5, .5, z);
  for (let z = 17; z > far - 17; z -= .5) for (let x = -30; x < 30; x += .5) { let ok = flat(x, z); for (let s = -wide; ok && s <= wide; s += .4) ok = flat(x + s, z - far) && world.collision.clear(x, 1.6, z, x + s, 1.2, z - far); if (ok) return [x, z]; }
  assert.fail("no open lane");
}
const command = (yaw, buttons = 0, more = {}) => ({ moveX: 0, moveZ: 0, yaw, pitch: 0, buttons, slot: -1, streak: -1, ...more });

test("commands, states and frames survive the wire", () => {
  const list = [quantise(command(3, 9, { moveX: .3, moveZ: -1, slot: 1 })), quantise(command(-9, 255, { streak: 2 }))], back = decodeCommands(new DataView(encodeCommands(list, { first: 77, life: 3, view: 41.5 })));
  assert.deepEqual(back, { first: 77, life: 3, view: 41.5, list }); assert.equal(decodeCommands(new DataView(new ArrayBuffer(12))), null);
  const room = new LiveRoom({ mode: "tdm" }), p = room.match.list[3]; p.ads = .5; p.guns[0].mag = 7; const state = writeState(p), copy = structuredClone({ ...p, brain: null, ledger: null });
  assert.equal(state.length, STATE); readState(copy, state); assert.ok(sameState(state, writeState(copy))); copy.guns[0].mag = 6; assert.ok(!sameState(state, writeState(copy)));
  const shot = { id: 4, weapon: "gale12", quiet: true, ads: 1, ox: 1, oy: 2, oz: 3, rays: [{ x: 5, y: 2, z: 3, nx: -1, ny: 0, nz: 0, mat: 3, kind: "wall" }] };
  const f = decodeFrame(new DataView(encodeFrame({ tick: 9, ack: 4, life: 2, hp: 55, left: 100.5, score: [3, 4], zone: 1, owner: -1, zoneLeft: 12, contested: true, count: 1, shots: 1 }, state, encodeEntities([p], () => 3, () => 9), encodeFires([shot]), '[{"type":"end"}]').buffer));
  assert.equal(f.hp, 55); assert.equal(f.owner, -1); assert.deepEqual(f.score, [3, 4]); assert.ok(sameState(f.state, state)); assert.ok(Math.abs(f.entities[2] - p.x) < .01); assert.equal(f.entities[11], 9);
  assert.equal(f.fires[0].weapon, "gale12"); assert.equal(f.fires[0].rays[0].mat, 3); assert.equal(f.events[0].type, "end");
});

for (const [name, line] of [["a good line", { delay: 15 }], ["a poor line", { delay: 70, jitter: 45 }]]) test("prediction and server agree on " + name, async t => {
  const net = network(line), [a] = await joined(net, "Ana"); let tick = 0, calls = 0; const events = {};
  assert.equal(net.room.players.filter(s => !s.isBot).length, 1); const seat = net.room.players.find(s => s.name === "Ana");
  await net.run(20, () => { tick++; const turn = Math.sin(tick / 140) * 2.6, b = (tick % 400 < 300 ? BTN.sprint : BTN.ads) | (tick % 180 < 8 ? BTN.jump : 0) | (tick % 260 < 60 ? BTN.crouch : 0) | (tick % 480 > 360 ? BTN.fire : 0) | (tick % 1400 === 5 ? BTN.reload : 0) | (tick % 1222 === 9 ? BTN.frag : 0); a.step(command(turn, b, { moveZ: 1, moveX: Math.sin(tick / 80) * .6, slot: tick % 800 === 0 ? tick / 800 % 2 : -1 })); for (const e of a.match.drain()) events[e.type] = (events[e.type] ?? 0) + 1; calls++; });
  const me = a.match.byId(a.id); assert.equal(me.name, "Ana"); assert.ok(calls > 1000); assert.ok(events.fire > 20 && events.jump > 5 && events.step > 20, JSON.stringify(events));
  // Repairs are for the unexpected: rewards, respawns, a stalled line.
  assert.ok(a.repairs < 25, a.repairs + " repairs"); assert.equal(a.match.list.length, 12);
  const lag = Math.hypot(me.x - seat.p.x, me.z - seat.p.z); if (me.alive && seat.p.alive) assert.ok(lag < 4, "apart by " + lag);
  const rate = net.stats.down / 20 / 1024; t.diagnostic(a.repairs + " repairs, " + rate.toFixed(1) + " KB/s down, " + (net.stats.up / 20 / 1024).toFixed(1) + " up, biggest frame " + net.stats.biggest); assert.ok(rate < 32, rate.toFixed(1) + " KB/s"); a.close();
});

test("two people see, shoot and kill each other", async () => {
  const net = network({ delay: 35, jitter: 10, targetPlayers: 2, maxPlayers: 2 }), [a, b] = await joined(net, ["Ana", { team: 1 }], ["Ben", { team: 2 }]);
  const seat = n => net.room.players.find(s => s.name === n), pa = seat("Ana").p, pb = seat("Ben").p; assert.notEqual(pa.team, pb.team); assert.equal(a.match.byId(b.id).name, "Ben"); assert.equal(b.match.byId(a.id).look, 1);
  // Bring them face to face on open ground, then let the server tell both.
  const [x, z] = open(7); Object.assign(pa, { x, y: 0, z, shield: 0 }); Object.assign(pb, { x, y: 0, z: z - 7, shield: 0 });
  const seen = { a: {}, b: {} }, note = (o, s) => { for (const e of s.match.drain()) { o[e.type] = (o[e.type] ?? 0) + 1; if (e.type === "kill") o.last = e; } };
  await net.run(1, () => { a.step(command(0)); b.step(command(Math.PI)); note(seen.a, a); note(seen.b, b); });
  const ghost = a.match.byId(b.id); assert.ok(ghost.alive); assert.ok(Math.hypot(ghost.x - pb.x, ghost.z - pb.z) < .1, "the picture is off");
  await net.run(1.6, () => { const pitch = Math.atan2(ghost.y + 1.2 - (a.match.byId(a.id).y + 1.65), 7); a.step(command(0, BTN.fire | BTN.ads, { pitch })); b.step(command(Math.PI)); note(seen.a, a); note(seen.b, b); });
  assert.ok(seen.a.fire > 3); assert.ok(seen.a.hit > 1, JSON.stringify(seen)); assert.equal(seen.a.kill, 1); assert.equal(seen.b.last.target, b.id); assert.equal(seen.b.last.id, a.id); assert.ok(seen.b.fire > 3, "Ben never saw the muzzle"); assert.ok(seen.a.score >= 1);
  assert.equal(a.match.byId(a.id).kills, 1); assert.equal(b.match.byId(b.id).deaths, 1); assert.equal(b.match.byId(b.id).alive, false); assert.equal(a.match.score[0], 1);
  b.loadout({ primary: "koi9", secondary: "magnum" });
  await net.run(4, () => { a.step(command(0)); b.step(command(Math.PI)); note(seen.a, a); note(seen.b, b); });
  assert.ok(b.match.byId(b.id).alive); assert.equal(b.match.byId(b.id).guns[0].id, "koi9"); assert.equal(a.match.byId(b.id).guns[1].id, "magnum"); assert.ok(a.match.byId(b.id).alive); a.close(); b.close();
});

test("a moving target is hit where the shooter sees it", async t => {
  const net = network({ delay: 60, targetPlayers: 2, maxPlayers: 2 }), [a, b] = await joined(net, ["Ana", { team: 1, loadout: { primary: "longbow", secondary: "m9" } }], ["Ben", { team: 2 }]); let hits = 0, shots = 0, tick = 0;
  const seat = n => net.room.players.find(s => s.name === n), pa = seat("Ana").p, pb = seat("Ben").p; const lane = open(14, 2.2); Object.assign(pa, { x: lane[0], y: 0, z: lane[1], shield: 0 }); Object.assign(pb, { x: lane[0], y: 0, z: lane[1] - 14, shield: 0 }); await net.run(.6, () => { a.step(command(-Math.PI / 2)); b.step(command(0)); a.match.drain(); b.match.drain(); });
  await net.run(16, () => {
    tick++; pb.hp = 250; const g = a.match.byId(b.id), me = a.match.byId(a.id), dx = g.x - me.x, dz = g.z - me.z, yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(g.y + 1.25 - me.y - 1.65, Math.hypot(dx, dz));
    const clear = world.collision.clear(me.x, me.y + 1.65, me.z, g.x, g.y + 1.25, g.z); a.step(command(yaw - me.ky, BTN.ads | (tick % 180 < 6 && clear ? BTN.fire : 0), { pitch: pitch - me.kp })); b.step(command(0, 0, { moveX: Math.sin(tick / 50) > 0 ? 1 : -1 })); b.match.drain();
    for (const e of a.match.drain()) { if (e.type === "fire" && e.id === a.id && e.rays[0].kind === "body") shots++; if (e.type === "hit" && e.id === a.id) hits++; }
  });
  t.diagnostic(hits + " hits of " + shots + " that looked like hits"); assert.ok(shots >= 4); assert.equal(hits, shots); a.close(); b.close();
});

test("a dropped line resumes, a bot covers, and leaving frees the place", async () => {
  const net = network({ delay: 10 }), [a] = await joined(net, "Ana"), id = a.id, seat = net.room.players.find(s => s.name === "Ana"), run = s => net.run(s, () => { a.step(command(0)); a.match.drain(); });
  await run(.5); net.room.disconnect(seat.socket, 1006); assert.ok(seat.away && !seat.p.driven); await run(.2);
  for (let i = 0; i < 20 && seat.away; i++) { await new Promise(r => setTimeout(r, 50)); await run(.2); }
  assert.ok(!seat.away && seat.p.driven, "never came back"); await run(.5); assert.equal(a.id, id); assert.equal(a.status, "connected"); assert.ok(a.match.byId(id).alive === seat.p.alive);
  a.close(); await net.run(.5); assert.ok(seat.isBot); assert.equal(net.room.sessions.size, 0);
});

test("the next round starts with the same people", async () => {
  const net = network({ delay: 10, mode: "ffa" }), [a, b] = await joined(net, "Ana", "Ana"); let rounds = 0, ends = 0; a.onround = () => rounds++; assert.deepEqual(net.room.players.filter(s => !s.isBot).map(s => s.name).sort(), ["Ana", "Ana 2"]);
  const run = s => net.run(s, () => { a.step(command(0)); b.step(command(0)); ends += a.match.drain().filter(e => e.type === "end").length; b.match.drain(); }); await run(1); net.room.match.goal = 0; await run(1); assert.equal(ends, 1); assert.ok(a.match.finished); await run(6.8);
  assert.equal(rounds,0); await run(.5);
  assert.equal(a.match.world.id,"depot"); assert.equal(b.match.world.id,"depot");
  assert.equal(rounds, 1); assert.ok(!a.match.finished); assert.ok(a.match.byId(a.id).alive); assert.equal(a.match.byId(a.id).name, "Ana"); a.close(); b.close();
});

test("nobody runs faster than time", async () => {
  const net = network({ delay: 5, targetPlayers: 2, maxPlayers: 2 }), [a] = await joined(net, "Ana"), seat = net.room.players.find(s => s.name === "Ana"); Object.assign(seat.p, { x: -28, y: 0, z: 13, shield: 0 }); await net.run(.4, () => { a.step(command(-Math.PI / 2)); a.match.drain(); });
  let gone = 0, x = seat.p.x, z = seat.p.z; await net.run(3, () => { for (let i = 0; i < 3; i++) { a.step(command(-Math.PI / 2, BTN.sprint, { moveZ: 1 })); a.match.drain(); } gone += Math.hypot(seat.p.x - x, seat.p.z - z); x = seat.p.x; z = seat.p.z; });
  assert.ok(gone < 7.9 * 3.7, gone + " m in 3 s"); a.close();
});

test("directory codes use the snapshot room and carry the operator and full gun selection", async t => {
  const { createDirectorySession } = await import("../src/games/blockzero/directory-match.js");
  const room = "bz_me_" + "a".repeat(32);
  const server = new LiveRoom({room, map:"depot", mode:"tdm"});
  assert.equal(server.world, null);
  assert.equal(server.layout.id, "depot");
  const session = await createDirectorySession({world, profile:{look:4,loadout:{primary:"heron",secondary:"magnum"}},
    mode:"tdm",map:"testsite",room,playerName:"Archer",voiceMode:"off",hash:""});
  t.after(() => session.close());
  const p = session.match.byId(session.id);
  assert.equal(session.match.goal,50);
  assert.equal(p.look,4);
  assert.equal(p.guns[0].id,"heron");
  assert.equal(p.guns[1].id,"magnum");
  assert.equal(p.name,"Archer");
});

test("short code owner sets rules, switches map and swaps both players on the same sockets",async t=>{
  const net=network({delay:5,room:"squad"});
  const rules={difficulty:"expert",botCount:2,minutes:3,health:60,respawn:4,weapons:"pistols",target:25};
  const [a,b]=await joined(net,["Ana",{rules,team:1}],["Ben",{team:2}]);
  t.after(()=>{a.close();b.close();});
  assert.equal(net.room.players.filter(s=>s.isBot&&!s.benched).length,2);
  assert.equal(a.match.seconds,180);assert.equal(b.match.goal,25);
  assert.equal(a.match.byId(a.id).hp,60);assert.equal(b.match.byId(b.id).gun,1);
  const tokens=[...net.room.sessions.keys()];
  const run=s=>net.run(s,()=>{a.step(command(0));b.step(command(0));});
  net.room.match.goal=0; await run(.2);
  assert.equal(a.link.rotation.leader,a.id);
  const pick={map:"skydeck",mode:"hardpoint",difficulty:"off",swap:true};
  b.link.nextMatch(pick,true); await run(.1); assert.ok(a.match.finished);
  a.link.nextMatch(pick,true); await run(.2);
  assert.equal(a.match.world.id,"skydeck");assert.equal(b.match.mode,"hardpoint");
  assert.equal(a.match.byId(a.id).team,1);assert.equal(b.match.byId(b.id).team,0);
  assert.equal(a.match.list.length,2);assert.deepEqual([...net.room.sessions.keys()],tokens);
});

test("directory client follows the deployed room through a map change without reconnecting",async t=>{
  const {createDirectorySession}=await import("../src/games/blockzero/directory-match.js");
  const room="bz_me_"+"b".repeat(32), server=new LiveRoom({room,mode:"tdm",targetPlayers:4});
  let connects=0;
  class Link {
    constructor() {
      connects++;
      this.peer={send:bytes=>{
        const data=bytes.slice();
        queueMicrotask(()=>this.onmessage({data:data.buffer??data}));
      },close(){}};
      server.connect(this.peer);
      queueMicrotask(()=>{this.onopen();server.tick();});
    }
    send(bytes){server.receive(this.peer,bytes);}
    close(){server.disconnect(this.peer,1000,"",true);}
  }
  const session=await createDirectorySession({url:"https://arcade.test",WebSocketImpl:Link,
    world,profile:{look:1,loadout:{primary:"scout"}},mode:"tdm",map:"testsite",room,voiceMode:"off",hash:""});
  t.after(()=>session.close());
  const id=session.id, first=session.match;
  let rounds=0; session.onround=()=>rounds++;
  server.finish(1);await new Promise(setImmediate);
  assert.ok(first.finished); assert.equal(session.link.rotation.leader,id);
  session.link.nextMatch({...session.link.rotation,mode:"ffa"},true);
  await new Promise(setImmediate);
  assert.equal(connects,1);assert.equal(rounds,1);assert.equal(session.id,id);
  assert.equal(session.match.world.id,"depot");assert.equal(session.match.mode,"ffa");
  assert.equal(session.match.byId(id).guns[0].id,"scout");
});

test("first directory welcome replaces the lobby arena, mode and prediction geometry",async t=>{
  const {createDirectorySession}=await import("../src/games/blockzero/directory-match.js");
  const room="bz_me_"+"c".repeat(32);
  const server=new LiveRoom({room,map:"skydeck",mode:"ffa",botFill:false});
  class Link {
    constructor(){
      this.peer={send:bytes=>{
        const data=bytes.slice();
        queueMicrotask(()=>this.onmessage({data:data.buffer??data}));
      },close(){}};
      server.connect(this.peer);
      queueMicrotask(()=>{this.onopen();server.tick();});
    }
    send(bytes){server.receive(this.peer,bytes);}
    close(){server.disconnect(this.peer,1000,"",true);}
  }
  const session=await createDirectorySession({url:"https://arcade.test",WebSocketImpl:Link,
    world,profile:{look:1,loadout:{primary:"scout"}},mode:"tdm",map:"testsite",room,voiceMode:"off",hash:""});
  t.after(()=>session.close());
  assert.equal(session.match.world,mapWorld("skydeck"));
  assert.equal(session.match.mode,"ffa");
  assert.equal(session.link.collisionMap.id,"skydeck");
  const p=session.match.byId(session.id);
  assert.ok(Math.abs(p.z)>18 && Math.abs(p.z)<22);
  const actor=server.players.find(q=>q.id===session.id);
  const direction=-Math.sign(p.z);
  // Walk the clear side lane, injecting snapshots mid-interpolation.
  const distances=[];
  for(let tick=0;tick<48;tick++){
    const z=p.z;
    session.step(command(p.yaw,0,{moveZ:1}));
    if(tick%4===1){server.tick();await new Promise(setImmediate);}
    distances.push(direction*(p.z-z));
  }
  assert.ok(Math.min(...distances)>.03 && Math.max(...distances)-Math.min(...distances)<.001);
  assert.ok(Math.abs(actor.z-p.z)<.001);
  assert.equal(actor.seq,12);
});

test("server browser routes embedded guest clicks to BotBento and keeps standalone links",async t=>{
  const {createFpsLobby}=await import("../src/games/blockzero/cloud-lobby.js");
  const original=globalThis.document;
  t.after(()=>{if(original) globalThis.document=original;else delete globalThis.document;});
  for (const embedded of [true,false]) {
    const elements=new Map(), sent=[];
    const select=q=>{
      if(!elements.has(q)) elements.set(q,{elements:{mode:{},visibility:{}},target:"_top",
        querySelector:()=>({}),removeAttribute(k){delete this[k];}});
      return elements.get(q);
    };
    const ui={querySelector:select,querySelectorAll:()=>[]};
    globalThis.document={createElement:()=>({attachShadow:()=>ui,remove(){}})};
    const win=Object.assign(new EventTarget(),{location:{hash:""},open:assert.fail});
    const account={embedded,listen(cb){cb(null);return ()=>{};},sendHostMessage:m=>sent.push(m),
      signInHref:()=>{assert.ok(!embedded);return "https://app.botbento.com/arcade/connect?returnTo=test";}};
    const lobby=createFpsLobby({root:{append(){}},win,account,hidden:true,url:"https://arcade.botbento.com",
      fetchImpl:async()=>Response.json({},{status:503})});
    try {
      const link=select("#account a");
      assert.equal(sent.length,0);
      if (embedded) {
        const event=new Event("click",{cancelable:true});
        link.onclick(event);
        assert.ok(event.defaultPrevented);
        assert.deepEqual(sent,[{type:"botbento.arcade.connect.v1"}]);
        assert.equal(select("#notice").textContent,"Confirm account connection in BotBento…");
      } else {
        assert.equal(link.href,account.signInHref());
        assert.equal(link.target,"_top");
      }
    } finally {await lobby.destroy();}
  }
});
