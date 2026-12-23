import assert from "node:assert/strict";
import test from "node:test";
import { INTRO_TICKS, MAX_HP, MAX_METER, createDuel, duelInput } from "./duel.js";
import { createDuelLockstep, createPvpSpectator, decodeInput, encodeInput, isValidInputByte, validPvpPacket, validPvpRuns } from "./pvp.js";
import { DUEL_STAGES, FIGHTERS, pickFighter, pickStage } from "./roster.js";
import { controls } from "../../controls.js";
import { Match } from "../../../worker/match.js";

const DT = 1 / 60;

function skipIntro(sim) {
  for (let i = 0; i <= INTRO_TICKS; i++) sim.update(DT, {});
  assert.equal(sim.inspect().phase, "fight");
}

function runSmart(difficulty = "standard", seed = 721) {
  let result = null;
  const sim = createDuel({ seed, difficulty, finish: (r) => { result = r; } });
  let prevA = false, prevB = false, prevProg = 0;
  for (let t = 0; t < 14400 && !result; t++) {
    const move = duelInput(sim.inspect(), 0.9, true);
    const input = { ...move, pressed: move.action && !prevA, altPressed: move.alt && !prevB };
    prevA = !!move.action;
    prevB = !!move.alt;
    sim.update(DT, input);
    const st = sim.status();
    assert.ok(st.progress >= prevProg, `progress regressed at tick ${t}`);
    prevProg = st.progress;
  }
  return { sim, result };
}

test("roster defines 4 original fighters and 3 stages with safe fallbacks", () => {
  assert.equal(FIGHTERS.length, 4);
  assert.equal(DUEL_STAGES.length, 3);
  assert.equal(pickFighter("nadia").id, "nadia");
  assert.equal(pickFighter("unknown").id, "kaelen");
  assert.equal(pickStage("storm-dojo").id, "storm-dojo");
  assert.equal(pickStage("unknown").id, "lantern-courtyard");
});

test("deterministic identical runs match across resets and finish with nondecreasing progress", () => {
  const a = runSmart("standard", 721);
  const b = runSmart("standard", 721);
  assert.ok(a.result, "match should finish inside MAX_TICKS");
  assert.deepEqual(a.result, b.result);
  assert.equal(a.sim.status().progress, 1);
  assert.equal(a.sim.status().score, a.result.score);
  assert.ok(a.result.score > 1500, `expected strong score, got ${a.result.score}`);

  a.sim.reset();
  assert.equal(a.sim.status().score, 0);
  assert.equal(a.sim.status().progress, 0);
  assert.equal(a.sim.inspect().hp, MAX_HP);
});

test("neutral AFK player finishes inside cap with zero score", () => {
  let result = null;
  const sim = createDuel({ seed: 721, difficulty: "standard", finish: (r) => { result = r; } });
  for (let t = 0; t < 14400 && !result; t++) sim.update(DT, {});
  assert.ok(result, "neutral match must conclude");
  assert.equal(result.score, 0);
  assert.equal(result.title, "Defeat");
});

test("special wave spawns a projectile and EX super spends 100 meter", () => {
  const sim = createDuel({ seed: 721, difficulty: "relaxed" });
  skipIntro(sim);
  sim.update(DT, { x: 1, alt: true, altPressed: true });
  for (let i = 0; i < 14; i++) sim.update(DT, {});
  assert.ok(sim.inspect().projectiles >= 1, "Forward+Special should launch an energy wave");

  sim.reset();
  skipIntro(sim);
  sim.state.fighters[0].meter = MAX_METER;
  sim.update(DT, { y: -1, alt: true, altPressed: true });
  assert.equal(sim.inspect().meter, 0, "EX super must consume full meter");
  assert.equal(sim.inspect().move, "super");
});

test("double-tap forward triggers a dash", () => {
  const sim = createDuel({ seed: 721, difficulty: "relaxed" });
  skipIntro(sim);
  sim.update(DT, { x: 1 });
  sim.update(DT, {});
  sim.update(DT, { x: 1 });
  assert.equal(sim.inspect().state, "dash");
});

test("2-player direct simulation supports symmetrical inputs, projectile clash, and KO", () => {
  let result = null;
  const sim = createDuel({ seed: 721, mode: "local2p", finish: (r) => { result = r; } });
  skipIntro(sim);

  // Both fighters fire waves at the same tick and clash mid-arena.
  sim.update(DT, { x: 1, alt: true, altPressed: true }, { x: -1, alt: true, altPressed: true });
  for (let i = 0; i < 36; i++) sim.update(DT, {}, {});
  assert.equal(sim.inspect().hp, MAX_HP, "clashing waves should cancel before hitting P1");
  assert.equal(sim.inspectSlot(1).hp, MAX_HP, "clashing waves should cancel before hitting P2");

  // Drive P2 aggressively against a standing P1 until P2 wins the match.
  let prevA = false, prevB = false;
  for (let t = 0; t < 12000 && !result; t++) {
    const move2 = duelInput(sim.inspectSlot(1), 0.9, true);
    const in2 = { ...move2, pressed: move2.action && !prevA, altPressed: move2.alt && !prevB };
    prevA = !!move2.action;
    prevB = !!move2.alt;
    sim.update(DT, {}, in2);
  }
  assert.ok(result, "2P match should finish cleanly");
  assert.equal(result.winner, 1);
  assert.equal(result.title, "Player 2 Wins");
  assert.ok(result.scores[1] > result.scores[0]);
});

test("PvP 1-byte codec round-trips valid inputs and rejects impossible axes", () => {
  const sample = { x: -1, y: 1, action: true, alt: true, pressed: true, altPressed: false };
  const byte = encodeInput(sample);
  assert.equal(isValidInputByte(byte), true);
  assert.deepEqual(decodeInput(byte), sample);
  assert.equal(isValidInputByte(3), false);
  assert.equal(isValidInputByte(12), false);
  assert.equal(isValidInputByte(256), false);
  assert.equal(validPvpPacket({ tick: 0, frames: [byte] }), true);
  assert.equal(validPvpPacket({ tick: 0, frames: [] }), false);
  assert.equal(validPvpPacket({ tick: 0, frames: [3] }), false);
  assert.equal(validPvpPacket({ tick: 5, frames: [0] }, 6), false);
});

test("deterministic lockstep keeps two PvP clients bit-for-bit identical across a full duel", () => {
  let res1 = null, res2 = null;
  const sim1 = createDuel({ seed: 721, mode: "pvp", localSlot: 0, finish: (r) => { res1 = r; } });
  const sim2 = createDuel({ seed: 721, mode: "pvp", localSlot: 1, finish: (r) => { res2 = r; } });
  const net1to2 = [], net2to1 = [];
  const ls1 = createDuelLockstep({ localSlot: 0, delay: 3, send: (m) => net1to2.push(m) });
  const ls2 = createDuelLockstep({ localSlot: 1, delay: 3, send: (m) => net2to1.push(m) });

  let p1A = false, p1B = false, p2A = false, p2B = false;
  for (let frame = 0; frame < 9000 && (!res1 || !res2); frame++) {
    const m1 = duelInput(sim1.inspectSlot(0), 0.85, true);
    const in1 = { ...m1, pressed: m1.action && !p1A, altPressed: m1.alt && !p1B };
    p1A = !!m1.action; p1B = !!m1.alt;
    const m2 = duelInput(sim2.inspectSlot(1), 0.72, false);
    const in2 = { ...m2, pressed: m2.action && !p2A, altPressed: m2.alt && !p2B };
    p2A = !!m2.action; p2B = !!m2.alt;

    if (!res1) ls1.pushLocal(in1);
    if (!res2) ls2.pushLocal(in2);
    // Simulate variable packet delivery every other frame.
    if (frame % 2 === 1) {
      while (net1to2.length) { const p = net1to2.shift(); ls2.receiveRemote(p.tick, p.frames); }
      while (net2to1.length) { const p = net2to1.shift(); ls1.receiveRemote(p.tick, p.frames); }
    }
    let s1;
    while (!res1 && (s1 = ls1.takeTick())) sim1.update(DT, s1.p1, s1.p2);
    let s2;
    while (!res2 && (s2 = ls2.takeTick())) sim2.update(DT, s2.p1, s2.p2);
  }
  ls1.flush(); ls2.flush();
  while (net1to2.length) { const p = net1to2.shift(); ls2.receiveRemote(p.tick, p.frames); }
  while (net2to1.length) { const p = net2to1.shift(); ls1.receiveRemote(p.tick, p.frames); }
  let tail;
  while (!res1 && (tail = ls1.takeTick())) sim1.update(DT, tail.p1, tail.p2);
  while (!res2 && (tail = ls2.takeTick())) sim2.update(DT, tail.p1, tail.p2);

  assert.ok(res1 && res2, "both PvP clients must reach match completion");
  assert.equal(res1.winner, res2.winner);
  assert.deepEqual(res1.scores, res2.scores);
  assert.equal(sim1.state.tick, sim2.state.tick);
  assert.equal(sim1.inspectSlot(0).hp, sim2.inspectSlot(0).hp);
  assert.equal(sim1.inspectSlot(1).hp, sim2.inspectSlot(1).hp);
});

test("lockstep hands off to AI cleanly when either remote duelist leaves", () => {
  // P2 client left alone after P1 disconnects.
  let res = null;
  const sim = createDuel({ seed: 721, mode: "pvp", localSlot: 1, finish: (r) => { res = r; } });
  const ls = createDuelLockstep({ localSlot: 1, delay: 2 });
  ls.markRemoteLeft();
  for (let i = 0; i < 4000 && !res; i++) {
    ls.pushLocal({ x: -1, action: i % 4 === 0, pressed: i % 4 === 0 });
    const step = ls.takeTick();
    assert.ok(step && step.p2 !== null);
    if (step.tick >= 2) assert.ok(step.aiFallback && step.p1 === null);
    sim.update(DT, step.p1, step.p2);
  }
  assert.ok(res || sim.state.tick > 3000);
});

test("split 2P keyboard controls separate P1 (WASD+F/G) and P2 (Arrows+N/M) without cross-talk", (t) => {
  const pad = new EventTarget();
  const keyboard = new EventTarget();
  const old = globalThis.window;
  globalThis.window = keyboard;
  const ac = new AbortController();
  t.after(() => {
    ac.abort();
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  });
  const c = controls({ pad, playing: () => true, begin: () => {}, pause: () => {}, overlay: () => false, signal: ac.signal });
  c.setSplit2p(true);
  const fire = (type, code) => keyboard.dispatchEvent(Object.assign(new Event(type), { code }));

  fire("keydown", "KeyD");
  fire("keydown", "KeyF");
  fire("keydown", "ArrowLeft");
  fire("keydown", "KeyN");
  const s1 = c.sample();
  const s2 = c.sampleP2();
  assert.equal(s1.x, 1);
  assert.equal(s1.pressed, true);
  assert.equal(s2.x, -1);
  assert.equal(s2.pressed, true);

  fire("keyup", "KeyD");
  fire("keyup", "KeyF");
  fire("keyup", "ArrowLeft");
  fire("keyup", "KeyN");
  c.setSplit2p(false);
  fire("keydown", "ArrowRight");
  assert.equal(c.sample().x, 1);
});

test("Worker Match enables PvP relay for 2-player ironveil rooms and enforces bounds", async (t) => {
  const sockets = [];
  const RealResponse = globalThis.Response;
  const RealPair = globalThis.WebSocketPair;
  const RealNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;

  class MockSocket {
    constructor() { this.readyState = 1; this.out = []; this.state = null; }
    send(s) { this.out.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
    serializeAttachment(s) { this.state = structuredClone(s); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = new MockSocket(); this[1] = new MockSocket(); } };
  globalThis.Response = class extends RealResponse {
    constructor(body, init) {
      if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; }
      else super(body, init);
    }
  };
  t.after(() => {
    globalThis.WebSocketPair = RealPair;
    globalThis.Response = RealResponse;
    Date.now = RealNow;
  });

  const ctx = {
    acceptWebSocket(s) { sockets.push(s); },
    getWebSockets() { return sockets; },
    storage: { async setAlarm() {} },
  };
  const match = new Match(ctx);
  await match.join("ironveil", "standard");
  await match.join("ironveil", "standard");
  const [p1, p2] = sockets;
  match.receive(p1, JSON.stringify({ type: "start" }));
  const startMsg = p1.out.find((m) => m.type === "start");
  assert.equal(startMsg?.pvp, true, "2-player ironveil room must start in live PvP mode");

  // Advance past countdown and relay a valid packet.
  now += 3100;
  p2.out.length = 0;
  match.receive(p1, JSON.stringify({ type: "pvp", tick: 0, frames: [2, 18] }));
  assert.deepEqual(p2.out, [{ type: "pvp", number: 1, tick: 0, frames: [2, 18] }]);

  // Reject impossible axis byte (3) and non-monotonic tick (0 < 2).
  now += 50;
  p2.out.length = 0;
  match.receive(p1, JSON.stringify({ type: "pvp", tick: 2, frames: [3] }));
  match.receive(p1, JSON.stringify({ type: "pvp", tick: 0, frames: [0] }));
  assert.equal(p2.out.length, 0);

  // Accept bounded pvpFinish.
  p1.out.length = 0;
  match.receive(p1, JSON.stringify({ type: "pvpFinish", score: 4200, winner: 1 }));
  assert.deepEqual(p1.out, [{ type: "finish", number: 1, score: 4200, winner: 1 }]);
});

test("createPvpSpectator replays live packets and late-join RLE runs identically to both duelists", () => {
  const simP1 = createDuel({ seed: 721, mode: "pvp", localSlot: 0 });
  const simP2 = createDuel({ seed: 721, mode: "pvp", localSlot: 1 });
  const simLiveWatch = createDuel({ seed: 721, mode: "pvp", localSlot: 0 });
  const simLateWatch = createDuel({ seed: 721, mode: "pvp", localSlot: 0 });
  const liveWatch = createPvpSpectator(simLiveWatch);
  const lateWatch = createPvpSpectator(simLateWatch);

  const ls1 = createDuelLockstep({
    localSlot: 0, delay: 3,
    send: (m) => { ls2.receiveRemote(m.tick, m.frames); liveWatch.push(0, m.tick, m.frames); },
  });
  const ls2 = createDuelLockstep({
    localSlot: 1, delay: 3,
    send: (m) => { ls1.receiveRemote(m.tick, m.frames); liveWatch.push(1, m.tick, m.frames); },
  });

  let a1 = false, b1 = false, a2 = false, b2 = false;
  for (let f = 0; f < 360; f++) {
    const m1 = duelInput(simP1.inspectSlot(0), 0.8, true);
    const in1 = { ...m1, pressed: m1.action && !a1, altPressed: m1.alt && !b1 };
    a1 = !!m1.action; b1 = !!m1.alt;
    const m2 = duelInput(simP2.inspectSlot(1), 0.7, false);
    const in2 = { ...m2, pressed: m2.action && !a2, altPressed: m2.alt && !b2 };
    a2 = !!m2.action; b2 = !!m2.alt;
    ls1.pushLocal(in1);
    ls2.pushLocal(in2);
    let s1, s2;
    while ((s1 = ls1.takeTick())) simP1.update(DT, s1.p1, s1.p2);
    while ((s2 = ls2.takeTick())) simP2.update(DT, s2.p1, s2.p2);
    liveWatch.advance(DT, false);
  }
  ls1.flush(); ls2.flush();
  for (let i = 0; i < 30; i++) liveWatch.advance(DT, true);

  // Late-joining spectator loads RLE history from both duelists and catches up.
  const r1 = ls1.exportRuns(), r2 = ls2.exportRuns();
  assert.equal(validPvpRuns(r1), true);
  assert.equal(validPvpRuns(r2), true);
  assert.equal(lateWatch.loadRuns(0, r1), true);
  assert.equal(lateWatch.loadRuns(1, r2), true);
  for (let i = 0; i < 40; i++) lateWatch.advance(DT, true);

  // Advance P1 to the exact same final tick as the spectators if needed.
  let s1;
  while ((s1 = ls1.takeTick())) simP1.update(DT, s1.p1, s1.p2);
  assert.equal(liveWatch.tick, simP1.state.tick);
  assert.equal(lateWatch.tick, simP1.state.tick);
  assert.equal(simLiveWatch.inspectSlot(0).hp, simP1.inspectSlot(0).hp);
  assert.equal(simLiveWatch.inspectSlot(1).hp, simP1.inspectSlot(1).hp);
  assert.equal(simLateWatch.inspectSlot(0).hp, simP1.inspectSlot(0).hp);
  assert.equal(simLateWatch.inspectSlot(1).hp, simP1.inspectSlot(1).hp);
});

test("Worker Match relays bounded pvpSync to late-joining watchers and blocks invalid runs", async (t) => {
  const sockets = [];
  const RealResponse = globalThis.Response;
  const RealPair = globalThis.WebSocketPair;
  const RealNow = Date.now;
  let now = 1_700_000_000_000;
  Date.now = () => now;

  class MockSocket {
    constructor() { this.readyState = 1; this.out = []; this.state = null; }
    send(s) { this.out.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
    serializeAttachment(s) { this.state = structuredClone(s); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = new MockSocket(); this[1] = new MockSocket(); } };
  globalThis.Response = class extends RealResponse {
    constructor(body, init) {
      if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; }
      else super(body, init);
    }
  };
  t.after(() => {
    globalThis.WebSocketPair = RealPair;
    globalThis.Response = RealResponse;
    Date.now = RealNow;
  });

  const ctx = {
    acceptWebSocket(s) { sockets.push(s); },
    getWebSockets() { return sockets; },
    storage: { async setAlarm() {} },
  };
  const match = new Match(ctx);
  await match.join("ironveil", "standard");
  await match.join("ironveil", "standard");
  const [p1, p2] = sockets;
  match.receive(p1, JSON.stringify({ type: "start" }));
  now += 4000;

  // Late watcher joins mid-duel; players receive { type: "sync" }.
  p1.out.length = 0; p2.out.length = 0;
  await match.watch("ironveil", "standard");
  const watcher = sockets[2];
  assert.ok(watcher.out.some((m) => m.type === "start" && m.pvp === true));
  assert.ok(p1.out.some((m) => m.type === "sync"));

  // Valid pvpSync relays to watcher; invalid axis run (3) is dropped.
  watcher.out.length = 0;
  match.receive(p1, JSON.stringify({ type: "pvpSync", runs: [256 * 10 + 3] }));
  assert.equal(watcher.out.length, 0);
  match.receive(p1, JSON.stringify({ type: "pvpSync", runs: [256 * 10 + 2] }));
  assert.deepEqual(watcher.out, [{ type: "pvpSync", number: 1, runs: [256 * 10 + 2] }]);
});

test("Worker Match validates ironveil lobby fighter and stage picks before start", async (t) => {
  const sockets = [];
  const RealResponse = globalThis.Response;
  const RealPair = globalThis.WebSocketPair;
  class MockSocket {
    constructor() { this.readyState = 1; this.out = []; this.state = null; }
    send(s) { this.out.push(JSON.parse(s)); }
    close() { this.readyState = 3; }
    serializeAttachment(s) { this.state = structuredClone(s); }
    deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
  }
  globalThis.WebSocketPair = class { constructor() { this[0] = new MockSocket(); this[1] = new MockSocket(); } };
  globalThis.Response = class extends RealResponse {
    constructor(body, init) {
      if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; }
      else super(body, init);
    }
  };
  t.after(() => {
    globalThis.WebSocketPair = RealPair;
    globalThis.Response = RealResponse;
  });

  const match = new Match({
    acceptWebSocket(s) { sockets.push(s); },
    getWebSockets() { return sockets; },
    storage: { async setAlarm() {} },
  });
  await match.join("ironveil", "standard");
  await match.join("ironveil", "standard");
  const [p1, p2] = sockets;

  // Host picks fighter + stage; Guest picks fighter and cannot override stage; invalid values ignored.
  match.receive(p1, JSON.stringify({ type: "pick", fighter: "tariq", stage: "storm-dojo" }));
  match.receive(p2, JSON.stringify({ type: "pick", fighter: "vesper", stage: "basalt-crucible" }));
  match.receive(p2, JSON.stringify({ type: "pick", fighter: "bogus" }));
  match.receive(p1, JSON.stringify({ type: "start" }));
  const startMsg = p1.out.find((m) => m.type === "start");
  assert.deepEqual(startMsg?.picks, ["tariq", "vesper"]);
  assert.equal(startMsg?.stage, "storm-dojo");
});

test("a directional special survives exactly six recovery ticks and keeps its direction", () => {
  for (const recovery of [6, 7]) {
    const sim = createDuel({});
    skipIntro(sim);
    const f = sim.state.fighters[0];
    Object.assign(f, { state: "blockstun", timer: recovery });
    sim.update(DT, { x: 1, altPressed: true }, {});
    for (let i = 0; i < recovery; i++) sim.update(DT, {}, {});
    assert.equal(f.move, recovery === 6 ? "special" : null);
    assert.equal(f.command, null);
  }
});

test("hit-stop captures both players' dash and EX edges without moving either fighter", () => {
  const sim = createDuel({});
  skipIntro(sim);
  const [a, b] = sim.state.fighters;
  b.meter = MAX_METER;
  const positions = [a.x, b.x];
  sim.state.hitstop = 6;
  for (let i = 0; i < 6; i++) {
    sim.update(DT, { x: i === 0 || i === 2 ? 1 : 0 }, i === 0 ? { y: -1, altPressed: true } : {});
    assert.deepEqual([a.x, b.x], positions);
    assert.equal(b.meter, MAX_METER);
  }
  sim.update(DT, {}, {});
  assert.equal(a.state, "dash");
  assert.equal(b.move, "super");
  assert.equal(b.meter, 0);
  assert.equal(b.command, null);
});

test("heavy impact stops the match clock for six ticks", () => {
  const sim = createDuel({});
  skipIntro(sim);
  const [a, b] = sim.state.fighters;
  a.x = -.5;
  b.x = .5;
  sim.update(DT, { altPressed: true }, {});
  for (let i = 0; i < 14 && b.hp === MAX_HP; i++) sim.update(DT, {}, {});
  assert.ok(b.hp < MAX_HP);
  assert.equal(sim.state.hitstop, 6);
  const clock = sim.state.roundTick;
  for (let i = 0; i < 6; i++) sim.update(DT, {}, {});
  assert.equal(sim.state.roundTick, clock);
  sim.update(DT, {}, {});
  assert.equal(sim.state.roundTick, clock - 1);
});
