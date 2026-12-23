import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { collection, levels } from "../src/catalog.js";
import { createReplay, record } from "../src/replay.js";
import { createRival } from "../src/rival.js";
import { watchKey } from "../src/watch-key.js";
import { matchCourse, objectName, maxBody } from "../worker/board.js";
import { Match } from "../worker/match.js";

const GAMES = new Set(collection.map(g => g.id));
const RACE_GAMES = ["coastline", "skyloom", "afterglow", "breakwater", "ionwake", "frostline", "starvault", "sunspire", "ironveil", "ironroad", "wreckforge", "apexgt", "blockzero"];

function fullRun(game, difficulty = "standard") {
  const bot = createRival(game, difficulty);
  while (!bot.snapshot().finished) bot.step();
  return bot.exportReplay();
}

function partialRun(game, difficulty = "standard", ticks = 30) {
  const log = createReplay(game, difficulty);
  for (let i = 0; i < ticks; i++) record(log, { x: i % 10 < 5 ? 1 : 0, y: 0 });
  return log;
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
    room,
    sockets,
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

test("watchKey validates 32-char lowercase hex and returns first 16 bytes of SHA-256('botbento.watch.v1/' + token)", async () => {
  const token = "0123456789abcdef0123456789abcdef";
  const expected = createHash("sha256")
    .update("botbento.watch.v1/" + token, "ascii")
    .digest("hex")
    .slice(0, 32);

  const key = await watchKey(token);
  assert.equal(key, expected);
  assert.match(key, /^[0-9a-f]{32}$/);
  assert.notEqual(key, token);
  assert.notEqual(await watchKey("fedcba9876543210fedcba9876543210"), key);

  for (const bad of [
    "",
    null,
    undefined,
    12345,
    "0123456789abcdef0123456789abcde",
    "0123456789abcdef0123456789abcdef0",
    "0123456789ABCDEF0123456789abcdef",
    "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
  ]) {
    await assert.rejects(() => watchKey(bad), TypeError);
  }
});

test("routing maps race and watch to the same canonical DO name without exposing raceToken, preserves boards, and blocks Lantern watch", async () => {
  const token = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  const key = await watchKey(token);

  for (const game of RACE_GAMES) {
    for (const difficulty of levels) {
      const racePath = `/v1/race/${game}/${difficulty}/${token}`;
      const watchPath = `/v1/watch/${game}/${difficulty}/${key}`;
      const boardPath = `/v1/board/${game}/${difficulty}`;

      const raceCourse = matchCourse(racePath, GAMES, levels);
      const watchCourse = matchCourse(watchPath, GAMES, levels);
      const boardCourse = matchCourse(boardPath, GAMES, levels);

      assert.deepEqual(raceCourse, { kind: "race", game, difficulty, room: true });
      assert.deepEqual(watchCourse, { kind: "watch", game, difficulty, room: true });
      assert.deepEqual(boardCourse, { kind: "board", game, difficulty, room: false });

      const raceObj = await objectName(racePath, raceCourse);
      const watchObj = await objectName(watchPath, watchCourse);
      const boardObj = await objectName(boardPath, boardCourse);

      assert.equal(raceObj, `/v1/watch/${game}/${difficulty}/${key}`);
      assert.equal(watchObj, `/v1/watch/${game}/${difficulty}/${key}`);
      assert.equal(raceObj, watchObj);
      assert.ok(!raceObj.includes(token));
      assert.equal(boardObj, boardPath);
    }
  }

  // Lantern board preserved; Lantern race & watch denied.
  const lanternBoard = matchCourse("/v1/board/lantern/standard", GAMES, levels);
  assert.deepEqual(lanternBoard, { kind: "board", game: "lantern", difficulty: "standard", room: false });
  assert.equal(await objectName("/v1/board/lantern/standard", lanternBoard), "/v1/board/lantern/standard");

  for (const denied of [
    `/v1/watch/lantern/standard/${key}`,
    `/v1/watch/lantern/expert/${key}`,
    `/v1/race/lantern/standard/${token}`,
    `/v1/watch/skyloom/standard`,
    `/v1/watch/skyloom/standard/${key.toUpperCase()}`,
    `/v1/watch/unknown/standard/${key}`,
  ]) {
    assert.equal(matchCourse(denied, GAMES, levels), null);
  }
});

test("watchers join lobby or running race, stay read-only, never take a seat, and allow 1-player + watcher start", async () => {
  const h = createHarness();
  try {
    // Cannot watch an empty room.
    const empty = await h.watch("skyloom", "standard");
    assert.equal(empty.res.status, 404);
    assert.equal(empty.server, null);

    // 1 player joins lobby.
    const p1 = await h.join("skyloom", "standard");
    assert.equal(p1.res.status, 101);
    assert.ok(h.alarm > Date.now());
    assert.deepEqual(p1.server.out[0], { type: "welcome", number: 1, practiceAvailable: true });
    assert.deepEqual(p1.server.out[1], { type: "roster", players: [1], host: 1, watchers: 0 });

    // 1 player cannot start alone.
    h.room.receive(p1.server, JSON.stringify({ type: "start" }));
    assert.equal(p1.server.state.start, 0);

    // Watcher joins lobby.
    const w1 = await h.watch("skyloom", "standard");
    assert.equal(w1.res.status, 101);
    assert.equal(w1.server.state.role, "watcher");
    assert.equal(w1.server.state.number, undefined);
    assert.deepEqual(w1.server.out[0], { type: "watching", started: false });
    assert.deepEqual(w1.server.out[1], { type: "roster", players: [1], host: 1, watchers: 1 });
    assert.deepEqual(p1.server.out.at(-2), { type: "roster", players: [1], host: 1, watchers: 1 });
    assert.deepEqual(p1.server.out.at(-1), { type: "sync" });

    // Watcher cannot start, tick, view, or finish.
    const beforeP1 = p1.server.out.length;
    const beforeW1 = w1.server.out.length;
    h.room.receive(w1.server, JSON.stringify({ type: "start" }));
    h.room.receive(w1.server, JSON.stringify({ type: "tick", score: 500, progress: 100 }));
    h.room.receive(w1.server, JSON.stringify({ type: "view", run: partialRun("skyloom") }));
    h.room.receive(w1.server, JSON.stringify({ type: "finish", run: fullRun("skyloom") }));
    assert.equal(p1.server.state.start, 0);
    assert.equal(p1.server.out.length, beforeP1);
    assert.equal(w1.server.out.length, beforeW1);

    // 1 player with 1 watcher CAN start.
    h.room.receive(p1.server, JSON.stringify({ type: "start" }));
    assert.ok(p1.server.state.start > Date.now());
    assert.equal(w1.server.state.start, p1.server.state.start);
    assert.equal(p1.server.out.at(-1).type, "start");
    assert.equal(w1.server.out.at(-1).type, "start");

    // Watcher sending oversized payload is closed with 1009.
    const w2 = await h.watch("skyloom", "standard");
    assert.equal(w2.res.status, 101);
    h.room.receive(w2.server, "x".repeat(maxBody + 1));
    assert.equal(w2.server.readyState, 3);
    assert.equal(w2.server.closed.code, 1009);
  } finally {
    h.restore();
  }
});

for(const game of ["coastline","frostline","starvault","wreckforge","apexgt","blockzero"]) test(game+" enforces max 4 players and max 8 watchers independently", async () => {
  const h = createHarness();
  try {
    const players = [];
    for (let i = 0; i < 4; i++) {
      const p = await h.join(game, "standard");
      assert.equal(p.res.status, 101);
      players.push(p.server);
    }
    assert.equal((await h.join(game, "standard")).res.status, 409);

    const watchers = [];
    for (let i = 0; i < 8; i++) {
      const w = await h.watch(game, "standard");
      assert.equal(w.res.status, 101);
      watchers.push(w.server);
    }
    assert.equal((await h.watch(game, "standard")).res.status, 409);

    const lastRoster = players[0].out.filter(m => m.type === "roster").at(-1);
    assert.deepEqual(lastRoster, { type: "roster", players: [1, 2, 3, 4], host: 1, watchers: 8 });
  } finally {
    h.restore();
  }
});

test("validates view bounds, rate limits, monotonicity, scoping, stripping, and final view on finish", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("skyloom", "standard")).server;
    const p2 = (await h.join("skyloom", "standard")).server;
    const w1 = (await h.watch("skyloom", "standard")).server;

    // Non-host cannot start.
    h.room.receive(p2, JSON.stringify({ type: "start" }));
    assert.equal(p1.state.start, 0);

    // Host starts.
    h.room.receive(p1, JSON.stringify({ type: "start" }));
    // View during countdown is ignored.
    const run30 = partialRun("skyloom", "standard", 30);
    const wBefore = w1.out.length;
    h.room.receive(p1, JSON.stringify({ type: "view", run: run30 }));
    assert.equal(w1.out.length, wBefore);

    // Move start back so race is active (180s elapsed).
    const activeStart = Date.now() - 180_000;
    for (const s of [p1, p2, w1]) s.state.start = activeStart;

    // Reject empty run, wrong game, wrong difficulty, extra keys inside run.
    h.room.receive(p1, JSON.stringify({ type: "view", run: createReplay("skyloom", "standard") }));
    h.room.receive(p1, JSON.stringify({ type: "view", run: partialRun("coastline", "standard", 30) }));
    h.room.receive(p1, JSON.stringify({ type: "view", run: partialRun("skyloom", "expert", 30) }));
    h.room.receive(p1, JSON.stringify({ type: "view", run: { ...run30, chat: "hi" } }));
    assert.equal(w1.out.length, wBefore);

    // Reject time-bound violation: 600 ticks = 10s, but only 1s elapsed.
    p1.state.start = Date.now() - 1000;
    h.room.receive(p1, JSON.stringify({ type: "view", run: partialRun("skyloom", "standard", 600) }));
    assert.equal(w1.out.length, wBefore);
    p1.state.start = activeStart;

    // Accept valid view; strip extra top-level fields; forward only to watchers, never to p2.
    const p2Before = p2.out.length;
    h.room.receive(p1, JSON.stringify({ type: "view", run: run30, chat: "no-pii", email: "a@b.c" }));
    assert.equal(p2.out.length, p2Before);
    assert.deepEqual(w1.out.at(-1), { type: "view", number: 1, run: run30 });
    // Replay is never persisted in socket attachment.
    assert.equal("run" in p1.state, false);
    assert.equal("runs" in p1.state, false);

    // Rate limited within 240ms.
    const run60 = partialRun("skyloom", "standard", 60);
    h.room.receive(p1, JSON.stringify({ type: "view", run: run60 }));
    assert.equal(w1.out.at(-1).run.ticks, 30);

    // After 240ms, reject tick regression (< 30), accept monotonic (>= 30).
    p1.state.viewStamp = Date.now() - 300;
    h.room.receive(p1, JSON.stringify({ type: "view", run: partialRun("skyloom", "standard", 20) }));
    assert.equal(w1.out.at(-1).run.ticks, 30);
    h.room.receive(p1, JSON.stringify({ type: "view", run: run60 }));
    assert.equal(w1.out.at(-1).run.ticks, 60);

    // When all watchers leave, view is ignored.
    w1.close(1000);
    h.room.roster();
    p1.state.viewStamp = Date.now() - 300;
    h.room.receive(p1, JSON.stringify({ type: "view", run: partialRun("skyloom", "standard", 90) }));
    assert.equal(p1.state.viewTicks, 60);

    // Re-add watcher and verify valid finish sends final normalized view before finish.
    const w2 = (await h.watch("skyloom", "standard")).server;
    const proof = fullRun("skyloom", "standard");
    h.room.receive(p1, JSON.stringify({ type: "finish", run: proof, score: 999999 }));
    assert.deepEqual(w2.out.at(-2), { type: "view", number: 1, run: proof });
    assert.equal(w2.out.at(-1).type, "finish");
    assert.equal(w2.out.at(-1).number, 1);
    assert.ok(w2.out.at(-1).score > 0 && w2.out.at(-1).score < 999999);

    // Invalid finish sends invalid to player and unranked to peer & watcher.
    h.room.receive(p2, JSON.stringify({ type: "finish", run: {} }));
    assert.deepEqual(p2.out.at(-1), { type: "invalid" });
    assert.deepEqual(w2.out.at(-1), { type: "unranked", number: 2 });
  } finally {
    h.restore();
  }
});

test("supports late sync, post-finish sync, and old attachment shapes", async () => {
  const h = createHarness();
  try {
    // Seed an old-shape player attachment (pre-watch hibernation).
    const oldPlayer = {
      state: { number: 1, game: "skyloom", difficulty: "standard", born: Date.now(), start: Date.now() - 180_000, stamp: 0, progress: 0, finished: false },
      readyState: 1,
      out: [],
      send(s) { this.out.push(JSON.parse(s)); },
      close(code = 1000, reason = "") { this.readyState = 3; this.closed = { code, reason }; },
      serializeAttachment(s) { this.state = structuredClone(s); },
      deserializeAttachment() { return structuredClone(this.state); },
    };
    h.sockets.push(oldPlayer);

    // Late watcher joins running race with old-shape player.
    const w1 = (await h.watch("skyloom", "standard")).server;
    assert.deepEqual(w1.out[0], { type: "watching", started: true });
    assert.deepEqual(w1.out[1], { type: "roster", players: [1], host: 1, watchers: 1 });
    assert.equal(w1.out[2].type, "start");
    assert.deepEqual(oldPlayer.out.at(-1), { type: "sync" });

    // Player sends view, then another watcher joins immediately (< 240ms) -> sync bypasses 240ms limit.
    const run40 = partialRun("skyloom", "standard", 40);
    h.room.receive(oldPlayer, JSON.stringify({ type: "view", run: run40 }));
    assert.deepEqual(w1.out.at(-1), { type: "view", number: 1, run: run40 });

    const w2 = (await h.watch("skyloom", "standard")).server;
    assert.deepEqual(oldPlayer.out.at(-1), { type: "sync" });
    h.room.receive(oldPlayer, JSON.stringify({ type: "view", run: run40 }));
    assert.deepEqual(w2.out.at(-1), { type: "view", number: 1, run: run40 });

    // Player finishes validly.
    const proof = fullRun("skyloom", "standard");
    h.room.receive(oldPlayer, JSON.stringify({ type: "finish", run: proof }));
    assert.equal(oldPlayer.state.finished, true);
    const verifiedScore = w1.out.at(-1).score;

    // Late watcher joins AFTER finish -> receives finish + triggers post-finish sync.
    const w3 = (await h.watch("skyloom", "standard")).server;
    assert.deepEqual(w3.out[0], { type: "watching", started: true });
    assert.equal(w3.out[2].type, "start");
    assert.deepEqual(w3.out[3], { type: "finish", number: 1, score: verifiedScore });
    assert.deepEqual(oldPlayer.out.at(-1), { type: "sync" });

    // Spoofed/mismatched post-finish view is rejected.
    const w3Before = w3.out.length;
    h.room.receive(oldPlayer, JSON.stringify({ type: "view", run: partialRun("skyloom", "standard", 50) }));
    assert.equal(w3.out.length, w3Before);

    // Exact verified run on post-finish sync is accepted and forwarded.
    h.room.receive(oldPlayer, JSON.stringify({ type: "view", run: proof }));
    assert.deepEqual(w3.out.at(-1), { type: "view", number: 1, run: proof });

    // Further post-finish view without another sync is ignored.
    const w3After = w3.out.length;
    h.room.receive(oldPlayer, JSON.stringify({ type: "view", run: proof }));
    assert.equal(w3.out.length, w3After);
  } finally {
    h.restore();
  }
});

test("closes watchers on empty room so they cannot see a later match, and enforces room expiry", async () => {
  const h = createHarness();
  try {
    const p1 = (await h.join("breakwater", "standard")).server;
    const w1 = (await h.watch("breakwater", "standard")).server;
    const w2 = (await h.watch("breakwater", "standard")).server;

    // Last player leaves -> watchers are closed immediately.
    p1.close(1000);
    h.room.roster();
    assert.equal(w1.readyState, 3);
    assert.equal(w2.readyState, 3);
    assert.match(w1.closed.reason, /expired/i);

    // New match starts in same DO -> previous watchers receive nothing.
    const w1Count = w1.out.length;
    const pNew = (await h.join("breakwater", "standard")).server;
    assert.equal(pNew.state.number, 1);
    assert.equal(w1.out.length, w1Count);

    // Expiry via alarm closes both players and watchers.
    const w3 = (await h.watch("breakwater", "standard")).server;
    h.room.expire();
    assert.equal(pNew.readyState, 3);
    assert.equal(w3.readyState, 3);

    // Expired room rejects new watchers with 410 and closes stale player.
    const pOld = (await h.join("breakwater", "standard")).server;
    pOld.state.born = Date.now() - 11 * 60 * 1000;
    const expiredWatch = await h.watch("breakwater", "standard");
    assert.equal(expiredWatch.res.status, 410);
    assert.equal(pOld.readyState, 3);
  } finally {
    h.restore();
  }
});
