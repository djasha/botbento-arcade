import { test } from "node:test";
import assert from "node:assert/strict";
import { Match } from "../worker/match.js";
import { createRival } from "../src/rival.js";

function fullRun(game, difficulty = "standard") {
  const bot = createRival(game, difficulty);
  while (!bot.snapshot().finished) bot.step();
  return bot.exportReplay();
}

function createHarness() {
  const sockets = [];
  let alarm = null;
  const RealResponse = globalThis.Response;
  const RealPair = globalThis.WebSocketPair;

  class MockSocket {
    constructor() {
      this.readyState = 1;
      this.out = [];
      this.state = null;
      this.closed = null;
      this.writes = 0;
    }
    send(s) {
      if (this.readyState !== 1) throw new Error("Closed");
      this.out.push(JSON.parse(s));
    }
    close(code = 1000, reason = "") {
      this.readyState = 3;
      this.closed = { code, reason };
    }
    serializeAttachment(s) {
      this.writes += 1;
      this.state = structuredClone(s);
    }
    deserializeAttachment() {
      return this.state ? structuredClone(this.state) : null;
    }
  }

  class MockWebSocketPair {
    constructor() {
      this[0] = new MockSocket();
      this[1] = new MockSocket();
    }
  }

  globalThis.WebSocketPair = MockWebSocketPair;
  globalThis.Response = class extends RealResponse {
    constructor(body, init) {
      if (init?.status === 101) {
        return { status: 101, webSocket: init.webSocket };
      }
      super(body, init);
    }
  };

  const ctx = {
    getWebSockets: () => sockets,
    acceptWebSocket(server) { sockets.push(server); },
    storage: {
      async setAlarm(t) { alarm = t; },
    },
  };
  const room = new Match(ctx);

  return {
    ctx,
    room,
    sockets,
    MockSocket,
    get alarm() { return alarm; },
    async join(game = "skyloom", difficulty = "standard") {
      const before = sockets.length;
      const res = await room.join(game, difficulty);
      return { res, server: sockets.length > before ? sockets.at(-1) : null };
    },
    async watch(game = "skyloom", difficulty = "standard") {
      const before = sockets.length;
      const res = await room.watch(game, difficulty);
      return { res, server: sockets.length > before ? sockets.at(-1) : null };
    },
    restore() {
      globalThis.Response = RealResponse;
      globalThis.WebSocketPair = RealPair;
    },
  };
}

test("welcome advertises practiceAvailable, host toggles practice, replays are no-ops, and toggling off blocks solo start", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("skyloom", "standard")).server;
    assert.deepEqual(p1.out[0], { type: "welcome", number: 1, practiceAvailable: true });
    assert.deepEqual(p1.out[1], { type: "roster", players: [1], host: 1, watchers: 0 });
    assert.equal(p1.state.practice, false);

    // Replaying false while already off causes no mutation or broadcast.
    const writesBeforeOff = p1.writes;
    const outBeforeOff = p1.out.length;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p1.writes, writesBeforeOff);
    assert.equal(p1.out.length, outBeforeOff);

    // Enabling practice updates attachments and broadcasts roster with practice: true.
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: true }));
    assert.equal(p1.state.practice, true);
    assert.deepEqual(p1.out.at(-1), { type: "roster", players: [1], host: 1, watchers: 0, practice: true });

    // Replaying true while already on causes no mutation or broadcast.
    const writesBeforeOn = p1.writes;
    const outBeforeOn = p1.out.length;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: true }));
    assert.equal(p1.writes, writesBeforeOn);
    assert.equal(p1.out.length, outBeforeOn);

    // Toggling off updates attachments, omits practice from roster, and blocks solo start.
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p1.state.practice, false);
    assert.deepEqual(p1.out.at(-1), { type: "roster", players: [1], host: 1, watchers: 0 });
    assert.equal("practice" in p1.out.at(-1), false);

    h.room.receive(p1, JSON.stringify({ type: "start" }));
    assert.equal(p1.state.start, 0);
  } finally {
    h.restore();
  }
});

test("rejects unprivileged guest, watcher, and bad practice commands without mutation or broadcast", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("skyloom", "standard")).server;
    const p2 = (await h.join("skyloom", "standard")).server;
    const w1 = (await h.watch("skyloom", "standard")).server;

    const snapshot = () => ({
      writes: [p1.writes, p2.writes, w1.writes],
      outs: [p1.out.length, p2.out.length, w1.out.length],
    });
    const before = snapshot();

    // Unprivileged guest cannot toggle practice.
    h.room.receive(p2, JSON.stringify({ type: "practice", enabled: true }));
    assert.deepEqual(snapshot(), before);

    // Watcher cannot toggle practice.
    h.room.receive(w1, JSON.stringify({ type: "practice", enabled: true }));
    assert.deepEqual(snapshot(), before);

    // Bad commands from host are rejected narrowly.
    const badPayloads = [
      "{",
      "[]",
      "null",
      JSON.stringify({ type: "practice" }),
      JSON.stringify({ type: "practice", enabled: 1 }),
      JSON.stringify({ type: "practice", enabled: 0 }),
      JSON.stringify({ type: "practice", enabled: "true" }),
      JSON.stringify({ type: "practice", enabled: null }),
      JSON.stringify({ type: "practice", enabled: true, extra: 1 }),
      JSON.stringify({ type: "practice", enabled: true }) + " ".repeat(80),
    ];
    for (const raw of badPayloads) {
      h.room.receive(p1, raw);
    }
    assert.deepEqual(snapshot(), before);
    assert.equal(p1.state.practice, false);
    assert.equal(p2.state.practice, false);
    assert.equal(w1.state.practice, false);

    // Valid host toggle updates all room sockets (players + watcher).
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: true }));
    assert.equal(p1.state.practice, true);
    assert.equal(p2.state.practice, true);
    assert.equal(w1.state.practice, true);
    assert.deepEqual(w1.out.at(-1), { type: "roster", players: [1, 2], host: 1, watchers: 1, practice: true });

    // Guest and watcher still cannot toggle off.
    const afterEnable = snapshot();
    h.room.receive(p2, JSON.stringify({ type: "practice", enabled: false }));
    h.room.receive(w1, JSON.stringify({ type: "practice", enabled: false }));
    assert.deepEqual(snapshot(), afterEnable);
  } finally {
    h.restore();
  }
});

test("new pre-start player inherits practice, host migration preserves it, and stale host is rejected", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("coastline", "standard")).server;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: true }));

    // Player 2 joins pre-start and inherits practice: true.
    const p2 = (await h.join("coastline", "standard")).server;
    assert.equal(p2.state.practice, true);
    assert.deepEqual(p2.out[0], { type: "welcome", number: 2, practiceAvailable: true });
    assert.deepEqual(p2.out[1], { type: "roster", players: [1, 2], host: 1, watchers: 0, practice: true });

    // Host p1 disconnects -> host migrates to p2, preserving practice: true.
    p1.close(1000);
    h.room.roster();
    assert.deepEqual(p2.out.at(-1), { type: "roster", players: [2], host: 2, watchers: 0, practice: true });
    assert.equal(p2.state.practice, true);

    // Stale closed host p1 cannot toggle practice or start.
    const p2Writes = p2.writes;
    const p2Outs = p2.out.length;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: false }));
    h.room.receive(p1, JSON.stringify({ type: "start" }));
    assert.equal(p2.writes, p2Writes);
    assert.equal(p2.out.length, p2Outs);
    assert.equal(p2.state.practice, true);
    assert.equal(p2.state.start, 0);

    // Player 3 joins into freed seat 1 and inherits practice: true.
    const p3 = (await h.join("coastline", "standard")).server;
    assert.equal(p3.state.number, 1);
    assert.equal(p3.state.practice, true);
    assert.deepEqual(p3.out.at(-1), { type: "roster", players: [1, 2], host: 1, watchers: 0, practice: true });

    // Former host p2 (now guest behind seat 1) cannot toggle practice.
    const beforeStale = p3.out.length;
    h.room.receive(p2, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p3.out.length, beforeStale);
    assert.equal(p3.state.practice, true);

    // New host p3 can toggle off and updates p2 as well.
    h.room.receive(p3, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p3.state.practice, false);
    assert.equal(p2.state.practice, false);
    assert.deepEqual(p2.out.at(-1), { type: "roster", players: [1, 2], host: 1, watchers: 0 });
  } finally {
    h.restore();
  }
});

test("single player starts with practice enabled, no mid-race changes, late watcher syncs practice, no bot seat or score", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("skyloom", "standard")).server;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: true }));

    // Single human alone may start while practice is enabled.
    h.room.receive(p1, JSON.stringify({ type: "start" }));
    assert.ok(p1.state.start > Date.now());
    assert.equal(h.room.players().length, 1);
    const startMsg = p1.out.at(-1);
    assert.equal(startMsg.type, "start");
    assert.equal(startMsg.start, p1.state.start);
    assert.equal(startMsg.practice, true);

    // Late player still rejected once racing.
    assert.equal((await h.join("skyloom", "standard")).res.status, 409);

    // No mid-race practice changes (both during countdown and active race).
    const writesDuringCountdown = p1.writes;
    const outDuringCountdown = p1.out.length;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p1.writes, writesDuringCountdown);
    assert.equal(p1.out.length, outDuringCountdown);
    assert.equal(p1.state.practice, true);

    p1.state.start = Date.now() - 180_000;
    const writesActive = p1.writes;
    const outActive = p1.out.length;
    h.room.receive(p1, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(p1.writes, writesActive);
    assert.equal(p1.out.length, outActive);
    assert.equal(p1.state.practice, true);

    // Late watcher joining running practice race receives practice: true in roster and start sync.
    const wLate = (await h.watch("skyloom", "standard")).server;
    assert.equal(wLate.state.practice, true);
    assert.deepEqual(wLate.out[0], { type: "watching", started: true });
    assert.deepEqual(wLate.out[1], { type: "roster", players: [1], host: 1, watchers: 1, practice: true });
    assert.equal(wLate.out[2].type, "start");
    assert.equal(wLate.out[2].start, p1.state.start);
    assert.equal(wLate.out[2].practice, true);

    // Real player finish validation works normally; no synthetic bot finish is emitted.
    const proof = fullRun("skyloom", "standard");
    h.room.receive(p1, JSON.stringify({ type: "finish", run: proof }));
    const finishes = p1.out.filter(m => m.type === "finish");
    assert.equal(finishes.length, 1);
    assert.equal(finishes[0].number, 1);
    assert.ok(finishes[0].score > 0);
  } finally {
    h.restore();
  }
});

test("supports hibernated attachments across DO wake-up and preserves real 4-player capacity", async () => {
  const h = createHarness();
  try {
    // Seed an old-shape hibernated pre-start attachment (no role, no practice).
    const legacy = new h.MockSocket();
    legacy.state = {
      number: 1, game: "breakwater", difficulty: "standard",
      born: Date.now(), start: 0, stamp: 0, progress: 0, finished: false,
    };
    h.sockets.push(legacy);

    // Roster omits practice when absent.
    h.room.roster();
    assert.deepEqual(legacy.out.at(-1), { type: "roster", players: [1], host: 1 });

    // Replaying false on legacy attachment is a no-op.
    const legacyWrites = legacy.writes;
    const legacyOuts = legacy.out.length;
    h.room.receive(legacy, JSON.stringify({ type: "practice", enabled: false }));
    assert.equal(legacy.writes, legacyWrites);
    assert.equal(legacy.out.length, legacyOuts);

    // Host enables practice on legacy attachment, then DO hibernates and wakes with a fresh Match(ctx).
    h.room.receive(legacy, JSON.stringify({ type: "practice", enabled: true }));
    assert.equal(legacy.state.practice, true);

    const wokenRoom = new Match(h.ctx);
    // Fill remaining 3 real seats -> total 4 real seats still allowed with practice on.
    for (let seat = 2; seat <= 4; seat++) {
      const res = await wokenRoom.join("breakwater", "standard");
      assert.equal(res.status, 101);
      assert.equal(h.sockets.at(-1).state.number, seat);
      assert.equal(h.sockets.at(-1).state.practice, true);
    }
    // 5th real player still rejected.
    assert.equal((await wokenRoom.join("breakwater", "standard")).status, 409);

    // Woken room starts with practice: true and late watcher receives practice: true.
    wokenRoom.receive(legacy, JSON.stringify({ type: "start" }));
    assert.equal(legacy.out.at(-1).type, "start");
    assert.equal(legacy.out.at(-1).practice, true);

    const wokenAgain = new Match(h.ctx);
    const wRes = await wokenAgain.watch("breakwater", "standard");
    assert.equal(wRes.status, 101);
    const watcher = h.sockets.at(-1);
    assert.equal(watcher.out[1].practice, true);
    assert.equal(watcher.out[2].type, "start");
    assert.equal(watcher.out[2].practice, true);
  } finally {
    h.restore();
  }
});
