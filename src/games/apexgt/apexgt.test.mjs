import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createGame, createAsset, createSimulation, botPolicy, prepare, meta } from "./index.js";
import { corners, FIELD, HALF, LENGTH, LIMIT, pace } from "./sim.js";
import { track, sample } from "./track.js";
import { checkReplay } from "../../verify-run.js";
import { createReplay, record } from "../../replay.js";
import { createRival } from "../../rival.js";
import { runBotArenaMatch } from "../../bot-arena.js";
import { Match } from "../../../worker/match.js";

const DT = 1 / 60;

function drive({ difficulty = "standard", skill = .5, reaction = 3, policy, log } = {}) {
  let result = null, a = false, b = false, best = 0;
  const seen = new Set(), sim = createSimulation({ seed: 721, difficulty, finish: r => { result = r; }, sound: kind => seen.add(kind) });
  for (let t = 0; t < 14400 && !result; t++) {
    const s = sim.inspect(), move = policy ? policy(s, t) : botPolicy(s, { skill, reaction });
    const input = { x: 0, y: 0, action: false, alt: false, ...move, pressed: !!move.action && !a, altPressed: !!move.alt && !b };
    a = !!move.action; b = !!move.alt;
    sim.update(DT, log ? record(log, input) : input);
    const { progress } = sim.status();
    assert.ok(progress >= best, "progress never runs backwards");
    best = progress;
  }
  return { sim, result, seen };
}

test("the circuit is a closed, drivable 5.4 km loop with room for every car", () => {
  assert.equal(LENGTH, 5400);
  assert.ok(corners.length >= 10 && new Set(corners.map(c => c.name)).size === corners.length);
  assert.ok(corners.some(c => c.side > 0) && corners.some(c => c.side < 0));
  let climb = 0, tight = 0;
  for (let d = 0; d < LENGTH; d += 5) {
    const x = sample(track.px, d + 5) - sample(track.px, d), z = sample(track.pz, d + 5) - sample(track.pz, d);
    assert.ok(Math.abs(Math.hypot(x, z) - 5) < .35, `even spacing at ${d}`);
    climb = Math.max(climb, sample(track.py, d));
    tight = Math.max(tight, Math.abs(sample(track.k, d)));
  }
  assert.ok(climb > 30, "the corniche climbs above the harbour");
  assert.ok(1 / tight > LIMIT * 2, "the inside wall never folds over itself");
  assert.ok(pace.every(v => v > 20));
});

test("runs are deterministic across instances, resets and difficulty names", () => {
  const a = drive(), b = drive();
  assert.ok(a.result);
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.sim.inspect(), b.sim.inspect());
  assert.equal(a.sim.status().score, a.result.score);
  assert.equal(a.sim.status().progress, 1);
  const frozen = a.sim.status();
  a.sim.update(DT, { x: 1, y: 1, action: true });
  assert.deepEqual(a.sim.status(), frozen, "a finished race ignores input");
  a.sim.reset();
  assert.deepEqual({ score: a.sim.status().score, progress: a.sim.status().progress, rank: a.sim.inspect().rank }, { score: 0, progress: 0, rank: FIELD });
});

test("a hands-off cruise and a dragged brake both finish inside the replay cap", () => {
  const cruise = drive({ policy: () => ({}) }), slow = drive({ policy: () => ({ alt: true }) }), flat = drive({ policy: () => ({ y: 1 }) });
  for (const run of [cruise, slow, flat]) { assert.ok(run.result); assert.equal(run.sim.status().progress, 1); }
  assert.ok(cruise.result.score < drive().result.score);
  assert.ok(slow.sim.inspect().time > cruise.sim.inspect().time);
});

test("tucking in behind a rival builds a tow, charges ERS and pays", () => {
  const sim = createSimulation({ difficulty: "standard" }), s = sim.state;
  s.rivals.forEach((r, i) => { r.d = i ? 900 + i * 20 : 20; r.x = 0; r.v = 60; });
  s.v = 60; s.energy = 20;
  const alone = createSimulation({ difficulty: "standard" });
  alone.state.rivals.forEach((r, i) => { r.d = 900 + i * 20; });
  alone.state.v = 60; alone.state.energy = 20;
  for (let i = 0; i < 90; i++) { sim.update(DT, { y: 1 }); alone.update(DT, { y: 1 }); }
  assert.equal(sim.inspect().draft, 1);
  assert.equal(alone.inspect().draft, 0);
  assert.ok(sim.inspect().v > alone.inspect().v + 1);
  assert.ok(sim.inspect().energy > alone.inspect().energy + 10);
  assert.ok(sim.inspect().bonus > 100);
});

test("braking while turning in starts a drift, and holding it scores", () => {
  const sounds = [], sim = createSimulation({ difficulty: "standard", sound: k => sounds.push(k) }), s = sim.state, c = corners.find(v => v.name === "Old Hairpin");
  s.rivals.forEach(r => { r.d = 5000 + r.i * 20; });
  s.d = c.d - 22; s.corner = corners.indexOf(c); s.v = 40; s.x = -c.side * 5;
  let peak = 0;
  for (let i = 0; i < 90; i++) { sim.update(DT, { x: c.side, alt: i < 14, altPressed: !i }); peak = Math.max(peak, Math.abs(sim.inspect().driftTime)); }
  assert.ok(sounds.includes("land"));
  assert.ok(peak > .55, `held for ${peak}`);
  for (let i = 0; i < 40; i++) sim.update(DT, {});
  assert.equal(sim.inspect().drift, 0);
  assert.ok(sim.inspect().bonus >= 140 && sim.inspect().chain > 1);
});

test("ERS needs charge, adds speed and drains while deployed", () => {
  const boosted = createSimulation({ difficulty: "standard" }), plain = createSimulation({ difficulty: "standard" });
  for (const sim of [boosted, plain]) sim.state.rivals.forEach(r => { r.d = 1500 + r.i * 20; });
  for (let i = 0; i < 100; i++) { boosted.update(DT, { y: 1, action: true, pressed: !i }); plain.update(DT, { y: 1 }); }
  assert.ok(boosted.inspect().boost);
  assert.ok(boosted.inspect().v > plain.inspect().v + 8);
  assert.ok(boosted.inspect().energy < plain.inspect().energy - 25);
  boosted.state.energy = 3; boosted.state.boost = false;
  boosted.update(DT, { action: true, pressed: true });
  assert.equal(boosted.inspect().boost, false, "a flat battery cannot deploy");
});

test("apexes and overtakes multiply, and walls break the chain", () => {
  const sim = createSimulation({ difficulty: "standard" }), s = sim.state, c = corners[1];
  s.rivals.forEach(r => { r.d = 5000 + r.i * 20; });
  s.corner = 1; s.d = c.d - 1; s.x = c.x; s.v = 40; s.chain = 3; s.chainClock = 9;
  sim.update(DT, {}); sim.update(DT, {});
  assert.equal(sim.inspect().apexes, 1);
  assert.equal(sim.inspect().chain, 4);
  assert.equal(sim.inspect().bonus, 400 * 3);
  s.rivals[0].d = s.d - 5.3; s.rivals[0].x = s.x > 0 ? -5 : 5; s.rivals[0].v = 20;
  for (let i = 0; i < 6; i++) sim.update(DT, {});
  assert.equal(sim.inspect().passes, 1);
  assert.equal(sim.inspect().chain, 5);
  s.x = LIMIT - .01; s.vx = 9;
  sim.update(DT, { x: 1 });
  assert.equal(sim.inspect().hits, 1);
  assert.equal(sim.inspect().chain, 1);
  assert.ok(sim.inspect().x <= LIMIT && LIMIT > HALF);
});

for (const difficulty of ["relaxed", "standard", "expert"]) test(`a skilled ${difficulty} race wins and its replay verifies exactly`, () => {
  const log = createReplay("apexgt", difficulty), { result, sim } = drive({ difficulty, skill: 1, reaction: 1, log });
  assert.ok(result);
  assert.equal(sim.inspect().rank, 1);
  assert.equal(checkReplay(log, { game: "apexgt", difficulty })?.score, result.score);
  const bot = createRival("apexgt", difficulty);
  let state;
  do state = bot.step(); while (!state.finished);
  assert.equal(checkReplay(bot.exportReplay())?.score, state.score);
});

test("the hypercar exports as a compact, repeatable GLB and loads back", async () => {
  class FileReader { readAsArrayBuffer(blob) { blob.arrayBuffer().then(r => { this.result = r; this.onloadend(); }); } }
  globalThis.FileReader ??= FileReader;
  const pack = () => new GLTFExporter().parseAsync(createAsset(meta.accent), { binary: true });
  const [one, two] = [await pack(), await pack()];
  assert.ok(Buffer.from(one).equals(Buffer.from(two)));
  const { scene } = await new GLTFLoader().parseAsync(one, "");
  let triangles = 0;
  scene.traverse(node => { if (node.isMesh) triangles += node.geometry.index.count / 3; });
  assert.ok(triangles >= 80000 && triangles <= 120000, `${triangles} triangles`);
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
  assert.ok(size.z > 4.3 && size.z < 5.2 && size.x > 1.9 && size.x < 2.3 && size.y > 1 && size.y < 1.4, size.toArray().join());
  const paint = createAsset("#ff0000");
  let red = false;
  paint.traverse(node => { if (node.material?.color?.getHexString() === "ff0000") red = true; });
  assert.ok(red, "Remix paint reaches the bodywork");
});

test("the world builds without a browser, follows the race and hands the stage back", async () => {
  assert.equal(await prepare(), null, "Node and offline editions use procedural stand-ins");
  for (const quality of ["high", "low"]) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1.6, .08, 1800);
    let result = null, view = "none";
    const game = createGame({ scene, camera, quality, seed: 721, options: {}, reducedMotion: quality === "low", setDraw: fn => { view = fn; }, finish: r => { result = r; } });
    assert.equal(view, null, "post-processing stays off without WebGL");
    game.reset();
    game.render(DT, "ready");
    assert.ok(scene.getObjectByName("Player") && scene.getObjectByName("Circuit") && scene.getObjectByName("Sea"));
    camera.aspect = .46; camera.updateProjectionMatrix();
    game.render(DT, "ready");
    let edge = false;
    for (let i = 0; i < 6000 && !result; i++) {
      const move = botPolicy(game.inspect(), { skill: 1, reaction: 1 });
      game.update(DT, { ...move, pressed: move.action && !edge });
      edge = move.action;
      if (i % 30 === 0) {
        game.render(DT, "play");
        assert.ok(camera.position.toArray().every(Number.isFinite) && Number.isFinite(camera.fov));
        assert.ok(camera.position.distanceTo(scene.getObjectByName("Player").position) < 14);
      }
    }
    assert.ok(result && game.status().score === result.score);
    game.render(DT, "ended");
    scene.traverse(node => { for (const v of node.geometry?.attributes.position?.array.slice(0, 30) ?? []) assert.ok(Number.isFinite(v)); });
    game.dispose();
    assert.equal(scene.environment, null);
  }
});

test("Bot Arena, rooms and spectators accept Apex GT", async () => {
  const match = await runBotArenaMatch({ gameId: "apexgt", bots: ["guardian", "trailblazer"] });
  assert.equal(match.outcome, "finished");
  assert.notEqual(match.botFeedback[0].score, match.botFeedback[1].score);

  const { WebSocketPair: pair, Response: RealResponse } = globalThis, sockets = [];
  class Socket { sent = []; readyState = 1; send(v) { this.sent.push(JSON.parse(v)); } close() { this.readyState = 3; } serializeAttachment(v) { this.kept = structuredClone(v); } deserializeAttachment() { return structuredClone(this.kept ?? null); } }
  globalThis.WebSocketPair = class { constructor() { this[0] = this[1] = new Socket(); } };
  globalThis.Response = class extends RealResponse { constructor(body, init) { super(init?.status === 101 ? null : body, init?.status === 101 ? { status: 200 } : init); this.webSocket = init?.webSocket; } };
  try {
    const room = new Match({ acceptWebSocket: s => sockets.push(s), getWebSockets: () => sockets, storage: { async setAlarm() {} } });
    for (let i = 0; i < 2; i++) assert.ok((await room.join("apexgt", "standard")).webSocket);
    assert.ok((await room.watch("apexgt", "standard")).webSocket);
    assert.equal(sockets.length, 3);
    assert.ok(sockets.every(s => s.sent.length));
  } finally { globalThis.WebSocketPair = pair; globalThis.Response = RealResponse; }
});
