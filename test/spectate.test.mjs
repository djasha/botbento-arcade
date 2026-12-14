import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collection } from "../src/catalog.js";
import { createReplay, record, pack, playback } from "../src/replay.js";
import { createSimulation } from "../src/verify-run.js";
import { BUFFER, MAX_STEPS, STALL_MS, choose, createFeed, createPlayback, parse, status, watchUrl } from "../src/watch-playback.js";

const dt = 1 / 60;
const input = i => ({
  x: [0, 1, 0, -1][Math.floor(i / 47) % 4], y: 1,
  action: i % 161 < 61, pressed: i % 161 === 0,
});
function log(ticks, id = "ionwake", steer = input) {
  const out = createReplay(id, "standard");
  for (let i = 0; i < ticks; i++) record(out, steer(i));
  return pack(out);
}
function counter() {
  const game = { ticks: 0, resets: 0, reset() { game.ticks = 0; game.resets++; }, update(step) { assert.equal(step, dt); game.ticks++; } };
  return game;
}

for (const { id } of collection) {
  test(id + " live updates, played through the buffer, match a straight replay", () => {
    const sim = () => createSimulation({ game: id, difficulty: "standard", seed: 721 }, () => {});
    const feed = createFeed(id, "standard");
    const live = sim(), watcher = createPlayback(live);
    for (let frame = 0; frame < 700; frame++) {
      const sent = Math.min(600, frame);
      if (sent && (sent % 24 === 0 || sent === 600)) feed.view(1, JSON.stringify(log(sent, id)));
      watcher.advance(feed.runs.get(1), dt, frame > 610);
    }
    assert.equal(watcher.tick, 600);
    assert.deepEqual(live.status(), playback(log(600, id), sim()));
  });
}

test("jitter buffer waits, plays at real time, then rebuffers without resetting", () => {
  const feed = createFeed("ionwake", "standard"), game = counter(), view = createPlayback(game);
  feed.view(1, log(BUFFER - 1));
  assert.equal(view.advance(feed.runs.get(1), dt), "buffering");
  assert.equal(game.ticks, 0);
  feed.view(1, log(BUFFER));
  assert.equal(view.advance(feed.runs.get(1), dt), "playing");
  assert.equal(game.ticks, 1);
  for (let i = 0; i < 80; i++) view.advance(feed.runs.get(1), dt);
  assert.equal(game.ticks, BUFFER);
  assert.equal(view.advance(feed.runs.get(1), dt), "buffering");
  assert.equal(feed.view(1, log(BUFFER + 60)), "extended");
  assert.equal(view.advance(feed.runs.get(1), dt), "playing");
  assert.equal(game.resets, 1);
});

test("late join and player change catch up in bounded slices", () => {
  const feed = createFeed("ionwake", "standard"), game = counter(), view = createPlayback(game);
  feed.view(1, log(1000));
  assert.equal(view.advance(feed.runs.get(1), dt), "catching");
  assert.equal(game.ticks, MAX_STEPS);
  let phase = "catching";
  for (let i = 0; i < 10 && phase === "catching"; i++) phase = view.advance(feed.runs.get(1), dt);
  assert.equal(phase, "playing");
  assert.ok(game.ticks >= 1000 - BUFFER && game.ticks <= 1000);
  feed.view(2, log(500));
  assert.equal(view.advance(feed.runs.get(2), dt), "catching");
  assert.equal(game.resets, 2);
  assert.equal(game.ticks, MAX_STEPS);
});

test("a slow device yields on its time budget", () => {
  let now = 0;
  const game = counter(), view = createPlayback(game, () => now += 5);
  view.advance({ generation: 1, log: log(1000) }, dt);
  assert.equal(game.ticks, 60);
});

test("nothing is simulated after the game finishes", () => {
  let view;
  const game = counter(), update = game.update;
  game.update = step => { update(step); if (game.ticks === 10) view.end(); };
  view = createPlayback(game);
  const entry = { generation: 1, log: log(600) };
  assert.equal(view.advance(entry, dt), "ended");
  assert.equal(view.advance(entry, 1), "ended");
  assert.equal(game.ticks, 10);
});

test("only valid runs replace the latest one", () => {
  const feed = createFeed("ionwake", "standard");
  assert.equal(feed.view(1, log(100)), "new");
  const { generation } = feed.runs.get(1);
  assert.equal(feed.view(1, log(60)), "stale");
  assert.equal(feed.view(1, log(100)), "same");
  for (const bad of ["{", { ...log(200), ticks: 201 }, log(200, "skyloom")])
    assert.equal(feed.view(1, bad), "invalid");
  assert.equal(feed.view(5, log(200)), "invalid");
  assert.equal(feed.runs.get(1).log.ticks, 100);
  assert.equal(feed.runs.get(1).generation, generation);
  assert.equal(feed.view(1, log(200, "ionwake", () => ({ x: -1 }))), "replaced");
  assert.notEqual(feed.runs.get(1).generation, generation);
});

test("defaults to the host, keeps a choice and keeps a finished result", () => {
  const feed = createFeed("ionwake", "standard");
  const at = over => choose({ picked: null, current: null, roster: [1, 2], host: 1, feed, ...over });
  assert.equal(at(), 1);
  assert.equal(at({ picked: 2 }), 2);
  assert.equal(at({ picked: 3 }), 1);
  assert.equal(at({ current: 1, roster: [2], host: 2 }), 2);
  feed.view(1, log(10));
  feed.finish(1, 5);
  assert.equal(at({ current: 1, roster: [2], host: 2 }), 1);
});

test("states stay truthful", () => {
  const base = { link: "open", started: true, phase: "playing", number: 2 };
  const id = over => status({ ...base, ...over }).id;
  assert.equal(id(), "live");
  assert.equal(id({ link: "connecting" }), "connecting");
  assert.equal(id({ link: "retrying" }), "retrying");
  assert.equal(id({ link: "failed" }), "failed");
  assert.equal(id({ link: "expired" }), "expired");
  assert.equal(id({ started: false, phase: "empty" }), "waiting");
  assert.equal(id({ phase: "empty" }), "norun");
  assert.equal(id({ phase: "catching" }), "catching");
  assert.equal(id({ phase: "buffering" }), "buffering");
  assert.equal(id({ phase: "buffering", quiet: STALL_MS + 1 }), "stalled");
  assert.equal(id({ phase: "ended" }), "verifying");
  assert.equal(id({ result: { score: 9 } }), "live", "no spoiler before playback ends");
  assert.equal(id({ phase: "ended", result: { score: 9 } }), "finished");
  assert.equal(id({ phase: "drained", result: { score: 9 }, link: "expired" }), "finished");
  assert.equal(id({ phase: "drained", result: { score: null } }), "unranked");
});

test("protocol input is bounded and the address is read-only watch", () => {
  const key = "a".repeat(32);
  assert.equal(watchUrl("https://x.test", "ionwake", "expert", key), "wss://x.test/v1/watch/ionwake/expert/" + key);
  assert.equal(watchUrl("https://x.test", "ionwake", "expert", key.toUpperCase()), null);
  assert.equal(watchUrl(null, "ionwake", "expert", key), null);
  assert.deepEqual(parse('{"type":"roster","players":[2,9,1],"host":7,"watchers":-1}'),
    { type: "roster", players: [1, 2], host: 1, watchers: 0 });
  for (const bad of ["x", "null", '{"type":"finish","number":1,"score":-2}', '{"type":"view","number":8}', " ".repeat(70000)])
    assert.equal(parse(bad), null);
});

test("the spectator never writes, stores or makes sound", () => {
  const source = ["spectate.js", "watch-playback.js"].map(f => readFileSync(new URL("../src/" + f, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(source, /\.send\(|localStorage|sessionStorage|\bstore\(|makeAudio|controls\.js|fetch\(|\.submit\(|\bbest\(/);
});
