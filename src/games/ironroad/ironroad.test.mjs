import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { exportAsset } from "../../../scripts/pack.mjs";
import { levels, seed } from "../../catalog.js";
import { MAX_TICKS, createReplay, pack, record } from "../../replay.js";
import { checkReplay } from "../../verify-run.js";
import { createRival } from "../../rival.js";
import { runBotArenaMatch } from "../../bot-arena.js";
import { Match } from "../../../worker/match.js";
import * as game from "./index.js";
import { BLOCKS, JUMPS, LANES, LENGTH, LIMIT, NITRO, STRIPS, THROTTLE, createSimulation, pilot } from "./sim.js";
import { FRONT, REAR } from "./vehicle-mesh.js";
import { place } from "./route.js";
import { meta } from "./meta.js";

const dt = 1 / 60;

// Run a policy to the end. Collects every event and the recorded replay.
function race(difficulty, policy, every = 1) {
  let end = null, finishes = 0, held = {}, before = {};
  const events = [], log = createReplay("ironroad", difficulty);
  const sim = createSimulation({ seed, difficulty, finish: e => { end = e; finishes++; } });
  while (!end && log.ticks < MAX_TICKS) {
    if (log.ticks % every === 0) held = policy(sim.inspect(), log.ticks) ?? {};
    const input = { ...held, pressed: !!held.action && !before.action, altPressed: !!held.alt && !before.alt };
    before = held;
    sim.update(dt, record(log, input));
    events.push(...sim.state.events);
  }
  return { sim, end, finishes, events, log };
}
const until = (sim, input, done, limit = 3000) => {
  for (let i = 0; i < limit && !done(sim.inspect()); i++) sim.update(dt, typeof input === "function" ? input(sim.inspect()) : input);
  assert.ok(done(sim.inspect()), "condition was not reached");
};

test("exports the shared game contract", () => {
  for (const name of ["createGame", "createAsset", "createShowcaseAsset", "prepare", "createSimulation", "botPolicy"])
    assert.equal(typeof game[name], "function", name);
  assert.equal(game.meta, meta);
  assert.equal(game.botPolicy, pilot);
});

test("the simulation stays free of rendering, clocks, randomness and engine-dependent maths", () => {
  const code = readFileSync(new URL("./sim.js", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\bimport\b|document|window|performance|Date\b|Math\.(random|sin|cos|tan|atan|pow|exp|log|hypot|cbrt)/);
});

test("obstacles and boosters leave a clear lane and keep off the broken spans", () => {
  for (const b of BLOCKS) {
    assert.ok(LANES.includes(b.x) && Math.abs(b.x) < LIMIT);
    assert.ok(LANES.some(lane => !BLOCKS.some(o => Math.abs(o.d - b.d) < 40 && o.x === lane)));
    assert.ok(JUMPS.every(j => b.d < j.d - 40 || b.d > j.land + 40), "blocked landing at " + b.d);
  }
  for (const s of STRIPS) assert.ok(JUMPS.every(j => s.d < j.d || s.d > j.land));
});

for (const difficulty of levels) {
  test(difficulty + " replays bit for bit, verifies on the server and rejects tampering", () => {
    const a = race(difficulty, s => pilot(s, { fast: true }), 3);
    const b = race(difficulty, s => pilot(s, { fast: true }), 3);
    assert.deepEqual(a.sim.inspect(), b.sim.inspect());
    assert.deepEqual(a.end, b.end);
    assert.equal(a.finishes, 1);
    assert.equal(a.sim.status().progress, 1);
    const run = pack(a.log), expected = { game: "ironroad", difficulty, score: a.end.score };
    assert.deepEqual(checkReplay(JSON.stringify(run), expected).result, a.end);
    assert.equal(checkReplay(run, { ...expected, score: a.end.score + 1 }), null);
    for (const other of levels) if (other !== difficulty) assert.equal(checkReplay({ ...run, difficulty: other }, { score: a.end.score }), null);

    // Nothing moves after the flag, and reset returns to the exact grid.
    const last = a.sim.inspect();
    a.sim.update(dt, { x: 1, action: true });
    assert.deepEqual(a.sim.inspect(), last);
    a.sim.reset();
    assert.deepEqual(a.sim.inspect(), createSimulation({ seed, difficulty }).inspect());
  });

  test(difficulty + " neutral cruise reaches the line, and driving always beats it", () => {
    const cruise = race(difficulty, () => ({}));
    assert.equal(cruise.finishes, 1);
    assert.equal(cruise.sim.inspect().d, LENGTH);
    assert.ok(!cruise.events.some(e => e.type === "fall"), "cruising clears every gap");
    const driven = race(difficulty, s => pilot(s), 9);
    assert.ok(driven.end.score > cruise.end.score * 1.4);
    assert.ok(driven.log.ticks < cruise.log.ticks);
  });
}

test("nitro is faster than throttle, drains the tank and needs a reserve to light", () => {
  const gas = createSimulation(), nitro = createSimulation();
  for (let i = 0; i < 130; i++) {
    gas.update(dt, { y: 1 });
    nitro.update(dt, { y: 1, action: true });
  }
  assert.ok(nitro.inspect().speed > gas.inspect().speed + 4);
  assert.ok(nitro.inspect().boosting && nitro.inspect().charge < gas.inspect().charge);
  assert.ok(gas.inspect().speed < THROTTLE + 8 && nitro.inspect().speed < NITRO + 8);
  until(nitro, { y: 1, action: true }, s => !s.boosting);
  assert.ok(nitro.inspect().charge < 6);
  nitro.update(dt, { y: 1, action: true });
  assert.equal(nitro.inspect().boosting, false, "an empty tank does not flicker");
  gas.update(dt, { y: -1, action: true });
  assert.equal(gas.inspect().boosting, false, "braking overrides nitro");
});

test("a held drift swings wider, refills nitro and pays when released", () => {
  const grip = createSimulation(), slide = createSimulation();
  for (let i = 0; i < 60; i++) for (const s of [grip, slide]) s.update(dt, { y: 1 });
  for (let i = 0; i < 30; i++) {
    grip.update(dt, { x: -1, y: 1 });
    slide.update(dt, { x: -1, y: 1, alt: true });
  }
  const s = slide.inspect();
  assert.ok(s.drifting && s.drift === 30 && s.slides === 0);
  assert.ok(s.charge > grip.inspect().charge + 5);
  slide.update(dt, { y: 1 });
  const after = slide.inspect();
  assert.equal(after.slides, 1);
  // 30 ticks at 2.5 each. A slipstream tick may land on the same frame.
  assert.ok([75, 80].includes(after.bonus - s.bonus));
  assert.equal(after.combo, 2);
  // A tap is not a drift.
  const tap = createSimulation();
  for (let i = 0; i < 70; i++) tap.update(dt, { x: i > 60 ? 1 : 0, y: 1, alt: i > 60 && i < 66 });
  assert.equal(tap.inspect().slides, 0);
});

test("ramps fly the gap, a steady landing pays, and crawling off the lip winches the car back", () => {
  const keepLane = s => ({ ...pilot(s), alt: s.airborne > 0 });
  const fly = createSimulation();
  until(fly, keepLane, s => s.airborne > 0);
  assert.ok(fly.inspect().d >= JUMPS[0].lip);
  const air = fly.inspect();
  until(fly, keepLane, s => !s.airborne);
  const landed = fly.inspect();
  assert.ok(landed.d > JUMPS[0].land && landed.height === 0);
  assert.ok(landed.bonus >= air.bonus + 150 && landed.combo > air.combo);

  const crawl = createSimulation({ difficulty: "relaxed" });
  until(crawl, s => ({ ...pilot(s, { easy: true }), y: s.d > JUMPS[0].d - 60 ? -1 : 0, action: false, alt: false }), s => s.fall > 0, 4000);
  assert.ok(crawl.inspect().d < JUMPS[0].land);
  until(crawl, {}, s => !s.fall);
  assert.ok(crawl.inspect().d > JUMPS[0].land);
  assert.equal(crawl.inspect().combo, 1);
});

test("overtakes, slipstreams, boosters, checkpoints and crashes all reach the score", () => {
  const { events, sim, end } = race("standard", s => pilot(s, { fast: true }));
  const seen = new Set(events.map(e => e.type));
  for (const type of ["pass", "strip", "nitro", "slide", "jump", "land", "checkpoint"]) assert.ok(seen.has(type), type);
  const s = sim.inspect();
  assert.ok(s.passes >= 5 && s.slip > 0 && s.rank === 1);
  assert.equal(events.filter(e => e.type === "checkpoint").length, 5);
  assert.equal(end.score, sim.status().score);

  // Aim at the first barricade: speed, chain and clean streak all go.
  const crash = createSimulation(), block = BLOCKS[0];
  until(crash, q => ({ y: 1, x: Math.abs(block.x - q.x - .13 * q.vx) > .4 ? Math.sign(block.x - q.x - .13 * q.vx) : 0 }), q => q.hits === 1);
  assert.equal(crash.inspect().combo, 1);
  assert.ok(crash.inspect().speed < 45 && crash.inspect().stun > 0);
});

test("the clock ends a parked race once, without a placing bonus", () => {
  for (const difficulty of levels) {
    const { end, finishes, sim } = race(difficulty, () => ({ y: -1, alt: true }));
    assert.equal(finishes, 1);
    assert.equal(end.title, "Out of time");
    assert.ok(sim.status().progress < 1);
    assert.equal(end.score, Math.floor(sim.inspect().d) + sim.inspect().bonus);
  }
});

function inspectModel(root) {
  let triangles = 0;
  const v = new THREE.Vector3();
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position, normal } } = mesh.geometry;
    assert.ok(index && index.count % 3 === 0);
    for (let i = 0; i < index.count; i++) assert.ok(index.getX(i) < position.count);
    assert.ok(position.array.every(Number.isFinite));
    for (let i = 0; i < normal.count; i += 7) assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < .001);
    triangles += index.count / 3;
  });
  return triangles;
}

test("the interceptor keeps its geometry and independent paint through a GLB round trip", async () => {
  const a = game.createAsset(), b = game.createAsset("#1a6cbc");
  assert.equal(b.getObjectByName("Livery").material.color.getHexString(), "1a6cbc");
  assert.equal(a.getObjectByName("Livery").material.color.getHexString(), meta.accent.slice(1));
  const { bytes, geometry } = await exportAsset("ironroad");
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const triangles = inspectModel(scene);
  assert.ok(triangles > 60000, "sculpted, not a placeholder: " + triangles);
  assert.equal(triangles, geometry.triangles);
  assert.equal(triangles, inspectModel(a));
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
  assert.ok(size.z > 4 && size.z < 6 && size.x > 1.8 && size.x < 2.8 && size.y > 1 && size.y < 2.4);
  // Both axles sit inside the body, front ahead of rear on the -z heading.
  assert.ok(FRONT.z < REAR.z && REAR.z - FRONT.z > 2);
});

test("the drawn road is continuous and stays the width the race uses", () => {
  const at = (d, side) => place(d, side, 0, new THREE.Vector3());
  for (let d = 0; d < LENGTH; d += 2) {
    const a = at(d, 0), b = at(d + 2, 0);
    const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    assert.ok(step > 1.9 && step < 2.1, "step " + step + " at " + d);
    const l = at(d, -LIMIT), r = at(d, LIMIT);
    assert.ok(Math.abs(l.distanceTo(r) - 2 * LIMIT) < .02);
  }
});

test("resizing keeps the car in frame, and disposing returns the scene untouched", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1, .08, 1800), other = new THREE.Group();
  scene.add(other);
  const run = game.createGame({ scene, camera, quality: "low", reducedMotion: true });
  const owned = new Set();
  scene.traverse(o => {
    if (o === scene || o === other) return;
    if (o.geometry) owned.add(o.geometry);
    for (const m of [o.material].flat()) if (m) owned.add(m);
    if (o.isInstancedMesh) owned.add(o);
  });
  assert.ok(owned.size > 100);
  for (const r of owned) r.addEventListener("dispose", () => owned.delete(r));
  const car = scene.getObjectByName(meta.assetName);
  assert.ok(car);
  for (const aspect of [.46, 2.15, 1.6]) {
    camera.aspect = aspect;
    for (let i = 0; i < 90; i++) { run.update(dt, { x: i % 40 < 9 ? 1 : 0, y: 1, action: true }); run.render(dt, "play"); }
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    const p = car.getWorldPosition(new THREE.Vector3()).project(camera);
    assert.ok(Math.abs(p.x) < .9 && Math.abs(p.y) < .95 && p.z < 1, "aspect " + aspect + ": " + p.toArray());
  }
  for (const mode of ["ready", "play", "ended"]) run.render(dt, mode);
  run.dispose();
  run.dispose();
  assert.equal(owned.size, 0);
  assert.deepEqual(scene.children, [other]);
  assert.equal(scene.fog, null);
  assert.equal(scene.environment, null);
});

test("bundled art is local, complete and inside the download budget", () => {
  const root = new URL("../../../public/ironroad/", import.meta.url);
  let bytes = 0;
  for (const dir of ["", "tex/"]) for (const f of readdirSync(new URL(dir, root), { withFileTypes: true }))
    if (f.isFile()) bytes += readFileSync(new URL(dir + f.name, root)).length;
  assert.ok(bytes > 0 && bytes < 6e6, bytes + " bytes");
  for (const name of ["props.glb", "detail.glb", "tex/preview.webp", "tex/sky.hdr", "tex/asphalt_diff.webp", "tex/asphalt_nor.webp"])
    assert.ok(existsSync(new URL(name, root)), name);
  for (const f of readdirSync(new URL("./", import.meta.url)))
    if (f.endsWith(".js")) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /https?:\/\//, f);
});

test("Bot Arena personalities race the same course and score apart", async () => {
  const bots = ["guardian", "trailblazer", "scholar", "trickster"];
  const session = await runBotArenaMatch({ gameId: "ironroad", bots });
  assert.equal(session.outcome, "finished");
  assert.equal(session.botFeedback.length, 4);
  assert.ok(session.botFeedback.every(f => f.detectedIssues.length === 0));
  assert.ok(new Set(Object.values(session.scores)).size > 1);
});

test("a four-player room relays live progress and ranks only verified finishes", () => {
  const players = [1, 2, 3, 4].map(number => ({
    state: { number, game: "ironroad", difficulty: "standard", born: Date.now(), start: 0, stamp: 0, progress: 0, finished: false },
    readyState: 1, out: [], send(s) { this.out.push(JSON.parse(s)); }, close() { this.readyState = 3; },
    serializeAttachment(s) { this.state = s; }, deserializeAttachment() { return this.state; },
  }));
  const room = new Match({ getWebSockets: () => players });
  room.receive(players[0], '{"type":"start"}');
  assert.ok(players.every(p => p.state.start === players[0].state.start && p.state.start > 0));
  for (const p of players) p.state.start = Date.now() - 200000;
  room.receive(players[0], '{"type":"tick","score":501,"progress":280}');
  assert.equal(players[3].out.at(-1).score, 501);
  const bot = createRival("ironroad");
  while (!bot.snapshot().finished) bot.step();
  room.receive(players[1], JSON.stringify({ type: "finish", run: bot.exportReplay(), score: 9999999 }));
  assert.equal(players[2].out.at(-1).type, "finish");
  assert.equal(players[2].out.at(-1).score, bot.snapshot().score);
  room.receive(players[2], JSON.stringify({ type: "finish", run: { ...bot.exportReplay(), ticks: 900 } }));
  assert.deepEqual(players[0].out.at(-1), { type: "unranked", number: 3 });
});
