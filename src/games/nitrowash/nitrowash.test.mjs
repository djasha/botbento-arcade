import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
import { BAR, CRUISE, JUMPS, LANES, LENGTH, NITRO, OBSTACLES, OVERDRIVE, THROTTLE, WASHES, createSimulation, lift, pilot, roomAt, shallowsAt, washAt } from "./sim.js";
import { FRONT, JETS, REAR } from "./model.js";
import { place, surface } from "./route.js";
import { meta } from "./meta.js";

const dt = 1 / 60;

// Run a policy to the end. Collects every event and the recorded replay.
function race(difficulty, policy, every = 1) {
  let end = null, finishes = 0, held = {}, before = {};
  const events = [], log = createReplay("nitrowash", difficulty);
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
const until = (sim, input, done, limit = 4000) => {
  for (let i = 0; i < limit && !done(sim.state); i++) sim.update(dt, typeof input === "function" ? input(sim.inspect()) : input);
  assert.ok(done(sim.state), "condition was not reached");
};
// An empty course, so nobody else feeds or spoils the reading.
const alone = config => { const sim = createSimulation(config); sim.state.rivals.length = 0; return sim; };
const toward = (s, x) => { const e = x - s.x - .13 * s.vx; return Math.abs(e) > .3 ? Math.sign(e) : 0; };

test("exports the shared game contract", () => {
  for (const name of ["createGame", "createAsset", "prepare", "createSimulation", "botPolicy"]) assert.equal(typeof game[name], "function", name);
  assert.equal(game.meta, meta);
  assert.equal(game.botPolicy, pilot);
  const run = game.createGame({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() });
  for (const name of ["reset", "update", "render", "status", "inspect", "dispose"]) assert.equal(typeof run[name], "function", name);
  run.dispose();
});

test("the simulation stays free of rendering, clocks, randomness and engine-dependent maths", () => {
  const code = readFileSync(new URL("./sim.js", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\bimport\b|document|window|performance|Date\b|Math\.(random|sin|cos|tan|atan|pow|exp|log|hypot|cbrt)/);
});

test("every obstacle leaves a clear lane, landings stay open and the shallows can be driven", () => {
  for (const o of OBSTACLES) {
    assert.ok(LANES.includes(o.x) && Math.abs(o.x) < roomAt(o.d));
    assert.ok(LANES.some(lane => !OBSTACLES.some(q => Math.abs(q.d - o.d) < 40 && Math.abs(q.x - lane) < q.half + .9)), "blocked at " + o.d);
    assert.ok(JUMPS.every(j => o.d < j.d - 20 || o.d > j.end + 60), "blocked landing at " + o.d);
    // The clean line through a wash must never lead into a rock.
    if (washAt(o.d)) assert.ok(Math.abs(shallowsAt(o.d) - o.x) > o.half, "rock on the bar at " + o.d);
  }
  assert.deepEqual(OBSTACLES.map(o => o.d), OBSTACLES.map(o => o.d).sort((a, b) => a - b));
  for (const w of WASHES) for (let d = Math.max(0, w.from); d < Math.min(LENGTH, w.to); d += 4)
    assert.ok(Math.abs(shallowsAt(d)) + BAR < roomAt(d) && Math.abs(shallowsAt(d + 4) - shallowsAt(d)) < 1.6, "bar at " + d);
});

for (const difficulty of levels) {
  test(difficulty + " replays bit for bit, verifies on the server and rejects tampering", () => {
    const a = race(difficulty, s => pilot(s, { fast: true }), 3), b = race(difficulty, s => pilot(s, { fast: true }), 3);
    assert.deepEqual(a.sim.inspect(), b.sim.inspect());
    assert.deepEqual(a.end, b.end);
    assert.equal(a.finishes, 1);
    assert.equal(a.sim.status().progress, 1);
    const run = pack(a.log), expected = { game: "nitrowash", difficulty, score: a.end.score };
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
    const driven = race(difficulty, s => pilot(s), 6);
    assert.ok(driven.end.score > cruise.end.score * 1.4);
    assert.ok(driven.log.ticks < cruise.log.ticks);
  });
}

test("two jets beat the throttle, four beat two and burn double, and an empty bottle does not flicker", () => {
  const [gas, two, four] = [{ y: 1 }, { y: 1, action: true }, { y: 1, alt: true }].map(input => { const sim = alone(); for (let i = 0; i < 70; i++) sim.update(dt, input); return sim; });
  assert.ok(two.state.speed > gas.state.speed + 3 && four.state.speed > two.state.speed + 2);
  assert.deepEqual([gas, two, four].map(sim => sim.state.burn), [0, 1, 2]);
  assert.ok(100 - four.state.charge > 100 - two.state.charge + 15);
  assert.ok(CRUISE < THROTTLE && THROTTLE < NITRO && NITRO < OVERDRIVE);
  until(four, { y: 1, alt: true }, s => !s.burn);
  four.update(dt, { y: 1, alt: true });
  assert.equal(four.state.burn, 0);
  two.update(dt, { y: -1, action: true });
  assert.equal(two.state.burn, 0, "braking overrides nitro");
});

test("a drift slides wider than grip, fills the bottle and throws the car out when it ends", () => {
  const start = () => { const sim = alone(); until(sim, s => ({ y: 1, x: toward(s, 9) }), s => s.d > 140 && s.speed > 40); return sim; };
  const grip = start(), slide = start();
  for (let i = 0; i < 40; i++) { grip.update(dt, { x: -1, y: 1 }); slide.update(dt, { x: -1, y: i < 2 ? -1 : 1 }); }
  const s = slide.inspect();
  assert.ok(s.drifting === -1 && s.drift >= 38 && s.slides === 0);
  assert.ok(s.charge > grip.state.charge + 5);
  until(slide, { y: 1 }, q => !q.drifting, 20);
  assert.ok(slide.state.slides === 1 && slide.state.kick > 0 && slide.state.combo === 2 && slide.state.bonus > s.bonus);
  // A tap is not a drift.
  const tap = start();
  for (let i = 0; i < 6; i++) tap.update(dt, { x: 1, y: -1 });
  until(tap, { y: 1 }, q => !q.drifting, 20);
  assert.equal(tap.state.slides, 0);
});

test("dunes launch a fast car, a straight landing pays, and a slow one rolls over", () => {
  const fly = alone(), keep = s => ({ ...pilot(s), x: s.airborne ? 0 : pilot(s).x });
  until(fly, keep, s => s.airborne > 0);
  assert.ok(fly.state.d >= JUMPS[0].crest && fly.state.height > 1);
  fly.state.combo = 1;
  const air = fly.inspect(), seen = [];
  until(fly, s => { seen.push(...fly.state.events); return keep(s); }, s => !s.airborne);
  seen.push(...fly.state.events);
  assert.ok(seen.some(e => e.type === "land" && e.straight));
  assert.ok(fly.state.bonus >= air.bonus + 150 && fly.state.combo > air.combo);
  const crawl = alone({ difficulty: "relaxed" });
  let top = 0;
  until(crawl, s => { top = Math.max(top, s.height - lift(s.d)); return { ...pilot(s, { easy: true }), y: s.d > JUMPS[0].d - 90 && s.speed > 28 ? -1 : 0, x: 0 }; }, s => s.d > JUMPS[0].end);
  assert.ok(top < .1);
});

test("the shallow line through the flood charges nitro and pays, deep water drags", () => {
  const clean = alone(), deep = alone(), to = f => s => ({ y: 1, x: toward(s, f(s)) });
  for (let i = 0; i < 100; i++) { clean.update(dt, to(s => shallowsAt(s.d + 8))(clean.inspect())); deep.update(dt, to(() => 8)(deep.inspect())); }
  assert.ok(washAt(clean.state.d) && clean.state.skims >= 1 && !clean.state.wading);
  assert.ok(deep.state.wading && deep.state.skims === 0);
  assert.ok(clean.state.charge > deep.state.charge + 12 && clean.state.speed > deep.state.speed + 2);
  assert.match(deep.status().hint, /Deep water/);
});

test("timber shatters at speed and stops a slow car, boulders always win", () => {
  const block = OBSTACLES.find(o => !o.kind), rock = OBSTACLES.find(o => o.kind);
  const hit = (o, input) => { const sim = alone(), seen = []; until(sim, s => { seen.push(...sim.state.events); return { y: 1, x: toward(s, o.x), ...input(s) }; }, s => s.d > o.d + 3); return { s: sim.state, seen }; };
  const fast = hit(block, s => ({ action: s.d > block.d - 130 }));
  assert.ok(fast.s.smashes === 1 && fast.s.hits === 0 && fast.seen.some(e => e.type === "smash" && e.id === block.id));
  const slow = hit(block, s => ({ y: 0 }));
  assert.ok(slow.s.hits === 1 && slow.s.smashes === 0 && slow.s.combo === 1);
  const stone = hit(rock, s => ({ action: s.d > rock.d - 60 }));
  assert.ok(stone.seen.some(e => e.type === "crash" && e.kind === 1) && stone.s.speed < THROTTLE);
});

test("a full run overtakes, drafts, drifts, jumps, skims and smashes its way to first", () => {
  const { events, sim, end } = race("standard", s => pilot(s, { fast: true })), seen = new Set(events.map(e => e.type)), s = sim.inspect();
  for (const type of ["pass", "nitro", "slide", "grip", "jump", "land", "splash", "smash"]) assert.ok(seen.has(type), type);
  assert.ok(events.some(e => e.type === "nitro" && e.jets === 4));
  assert.ok(s.passes >= 5 && s.slip > 0 && s.skims > 2 && s.rank === 1);
  assert.equal(end.title, "King of the wash");
  assert.equal(end.score, sim.status().score);
});

test("the storm swallows a parked car once, without a placing bonus", () => {
  for (const difficulty of levels) {
    const { end, finishes, sim } = race(difficulty, () => ({ y: -1 }));
    assert.equal(finishes, 1);
    assert.equal(end.title, "Swallowed by the storm");
    assert.ok(sim.status().progress < 1);
    assert.equal(end.score, Math.floor(sim.inspect().d) + sim.inspect().bonus);
  }
});

function inspectModel(root) {
  let triangles = 0;
  const v = new THREE.Vector3();
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position, normal } } = mesh.geometry, count = index?.count ?? position.count;
    assert.equal(count % 3, 0);
    if (index) for (let i = 0; i < count; i++) assert.ok(index.getX(i) < position.count);
    assert.ok(position.array.every(Number.isFinite));
    for (let i = 0; i < normal.count; i += 7) assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < .001, mesh.name);
    for (const m of [mesh.material].flat()) for (const key of ["map", "normalMap", "roughnessMap", "aoMap", "emissiveMap"]) assert.ok(!m[key], mesh.name + " " + key);
    triangles += count / 3;
  });
  return triangles;
}

test("the Rustfang keeps its sculpting and independent paint through a GLB round trip", async () => {
  const a = game.createAsset(), b = game.createAsset("#1a6cbc");
  assert.equal(a.name, meta.assetName);
  const paint = root => { const found = new Set(); root.traverse(o => { if (o.material?.name === "Livery" || o.name === "Livery") found.add(o.material.color.getHexString()); }); return [...found]; };
  assert.deepEqual(paint(a), [meta.accent.slice(1)]);
  assert.deepEqual(paint(b), ["1a6cbc"]);
  const { bytes, geometry } = await exportAsset("nitrowash");
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const triangles = inspectModel(scene);
  assert.ok(triangles > 60000, "sculpted, not a placeholder: " + triangles);
  assert.equal(triangles, geometry.triangles);
  assert.equal(triangles, inspectModel(a));
  assert.ok(bytes.length < 6e6, bytes.length + " bytes");
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3());
  assert.ok(size.z > 4 && size.z < 6.5 && size.x > 1.8 && size.x < 3 && size.y > 1.4 && size.y < 3.6, size.toArray().join(" x "));
  assert.ok(FRONT.z < REAR.z && REAR.z - FRONT.z > 2);
  assert.equal(JETS.length, 4);
});

test("the drawn course is continuous, holds water in every wash and is dry between them", () => {
  const at = (d, x) => place(d, x, 0, new THREE.Vector3());
  for (let d = 0; d < LENGTH; d += 2) {
    const step = at(d, 0).setY(0).distanceTo(at(d + 2, 0).setY(0));
    assert.ok(step > 1.9 && step < 2.1, "step " + step + " at " + d);
    assert.ok(Math.abs(at(d, -9).setY(0).distanceTo(at(d, 9).setY(0)) - 18) < .05);
    assert.ok(Math.abs(at(d, 0).y - surface(d, 0)) < 3);
  }
  for (const w of WASHES) { const middle = Math.min(LENGTH - 20, (Math.max(0, w.from) + w.to) / 2); assert.ok(surface(middle, shallowsAt(middle) + 6) < 0, "water at " + middle); }
  for (const d of [700, 1300, 2700, 3000, 3900]) assert.ok(surface(d, 0) > .2, "dry at " + d);
});

test("resizing keeps the car in frame, and disposing returns the scene untouched", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1, .08, 1800), other = new THREE.Group();
  scene.add(other);
  const run = game.createGame({ scene, camera, quality: "low", reducedMotion: true }), owned = new Set();
  scene.traverse(o => {
    if (o === scene || o === other) return;
    if (o.geometry) owned.add(o.geometry);
    for (const m of [o.material].flat()) if (m) owned.add(m);
    if (o.isInstancedMesh) owned.add(o);
  });
  assert.ok(owned.size > 60);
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
  for (const mode of ["ready", "play", "paused", "ended"]) run.render(dt, mode);
  run.reset();
  assert.equal(run.status().score, 0);
  run.dispose();
  run.dispose();
  assert.equal(owned.size, 0);
  assert.deepEqual(scene.children, [other]);
  assert.equal(scene.fog, null);
  assert.equal(scene.environment, null);
});

test("nothing is fetched: every source is local code", () => {
  for (const f of readdirSync(new URL("./", import.meta.url)))
    if (f.endsWith(".js")) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), "utf8"), /https?:\/\/|\bfetch\(|TextureLoader|GLTFLoader/, f);
});

test("Bot Arena personalities race the same course and score apart", async () => {
  const session = await runBotArenaMatch({ gameId: "nitrowash", bots: ["guardian", "trailblazer", "scholar", "trickster"] });
  assert.equal(session.outcome, "finished");
  assert.equal(session.botFeedback.length, 4);
  assert.ok(session.botFeedback.every(f => f.detectedIssues.length === 0));
  assert.ok(new Set(Object.values(session.scores)).size > 1);
});

test("a four-player room relays live progress and ranks only verified finishes", () => {
  const players = [1, 2, 3, 4].map(number => ({
    state: { number, game: "nitrowash", difficulty: "standard", born: Date.now(), start: 0, stamp: 0, progress: 0, finished: false },
    readyState: 1, out: [], send(s) { this.out.push(JSON.parse(s)); }, close() { this.readyState = 3; },
    serializeAttachment(s) { this.state = s; }, deserializeAttachment() { return this.state; },
  }));
  const room = new Match({ getWebSockets: () => players });
  room.receive(players[0], '{"type":"start"}');
  assert.ok(players.every(p => p.state.start === players[0].state.start && p.state.start > 0));
  for (const p of players) p.state.start = Date.now() - 200000;
  room.receive(players[0], '{"type":"tick","score":501,"progress":280}');
  assert.equal(players[3].out.at(-1).score, 501);
  const bot = createRival("nitrowash");
  while (!bot.snapshot().finished) bot.step();
  room.receive(players[1], JSON.stringify({ type: "finish", run: bot.exportReplay(), score: 9999999 }));
  assert.equal(players[2].out.at(-1).type, "finish");
  assert.equal(players[2].out.at(-1).score, bot.snapshot().score);
  room.receive(players[2], JSON.stringify({ type: "finish", run: { ...bot.exportReplay(), ticks: 900 } }));
  assert.deepEqual(players[0].out.at(-1), { type: "unranked", number: 3 });
});
