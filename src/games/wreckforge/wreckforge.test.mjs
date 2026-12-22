import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { exportAsset } from "../../../scripts/pack.mjs";
import { MAX_REPLAY_BYTES, MAX_TICKS, createReplay, pack, record } from "../../replay.js";
import { checkReplay } from "../../verify-run.js";
import { runBotArenaMatch } from "../../bot-arena.js";
import { validateSessionRecording } from "../../session-recorder.js";
import { Match } from "../../../worker/match.js";
import { createAsset, createGame, meta, prepare } from "./index.js";
import { COLUMN, LEVEL, TANK, ZONES, buildLevel } from "./level.js";
import { GONE, STAND, botPolicy, createSimulation } from "./sim.js";

const DT = 1 / 60;

function drive(difficulty, skill, { log, every = 4 } = {}) {
  let result = null, buttons = {}, alt = false, fire = false, progress = 0;
  const seen = {}, sim = createSimulation({ seed: 721, difficulty, finish: (r) => { assert.equal(result, null, "finish fires once"); result = r; } });
  for (let i = 0; i < MAX_TICKS && !result; i++) {
    if (skill !== null && i % every === 0) buttons = botPolicy(sim.inspect(), skill);
    const input = { ...buttons, pressed: !!buttons.action && !fire, altPressed: !!buttons.alt && !alt };
    fire = !!buttons.action; alt = !!buttons.alt;
    sim.update(DT, log ? record(log, input) : input);
    for (const e of sim.world.events) seen[e.t] = (seen[e.t] ?? 0) + 1;
    const now = sim.status().progress;
    assert.ok(now >= progress, "progress never runs backwards"); progress = now;
  }
  return { sim, result, seen };
}

// Knock out members directly and let gravity settle the argument.
function settle(sim, ticks) { for (let i = 0; i < ticks; i++) sim.update(DT, {}); }

test("the level is five escalating zones of load-bearing structures", () => {
  assert.equal(ZONES.length, 5);
  const { nodes, structures } = buildLevel();
  assert.ok(nodes.length > 3000);
  assert.equal(structures.length, LEVEL.length);
  assert.ok(nodes.some((n) => n.type === TANK));
  assert.ok(nodes.every((n) => [n.x, n.y, n.z, n.hx, n.hy, n.hz].every(Number.isFinite)));
});

test("identical inputs give identical wreckage, and reset restores every member", () => {
  const a = drive("standard", .5), b = drive("standard", .5);
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.sim.inspect(), b.sim.inspect());
  const fresh = createSimulation({ seed: 721, difficulty: "standard" });
  a.sim.reset();
  assert.deepEqual(a.sim.inspect(), fresh.inspect());
  assert.deepEqual(a.sim.status(), fresh.status());
  assert.equal(a.sim.status().score, 0);
});

test("felling towers sets off chains: columns, storeys, tanks and rubble", () => {
  const { sim, result, seen } = drive("standard", .95);
  assert.ok(result.score > 100000, "a strong run pays, got " + result.score);
  assert.ok(sim.inspect().felled >= 12);
  assert.ok(seen.topple >= 8, "whole structures lean and go");
  assert.ok(seen.tank >= 2 && seen.shatter > 200 && seen.land > 100);
  assert.ok(Array.from(sim.world.pile).some((h) => h > 1), "rubble piles up in the height field");
  for (const n of sim.world.nodes) assert.ok(Number.isFinite(n.x + n.y + n.z + n.qw));
});

test("shells cut ground columns and the unsupported storeys above come down", () => {
  const sim = createSimulation({ seed: 721, difficulty: "standard" });
  const site = sim.world.sites.find((s) => s.plan.kind === "frame"), own = sim.world.nodes.slice(site.plan.first, site.plan.last);
  assert.ok(own.every((n) => n.st === STAND));
  let i = 0;
  while (own.some((n) => n.st === STAND && n.plan.storey >= 2) && i++ < 900) sim.update(DT, { ...botPolicy(sim.inspect(), 1), alt: false });
  const upper = own.filter((n) => n.plan.storey >= 2 && n.plan.type === COLUMN);
  assert.ok(upper.length > 8 && upper.every((n) => n.st !== STAND), "no storey floats");
  settle(sim, 420);
  assert.ok(upper.every((n) => n.st === GONE || n.y < upper[0].plan.y), "everything reached the ground");
});

test("a driver who never touches the controls still finishes, slowly and badly", () => {
  for (const difficulty of ["standard", "relaxed", "expert"]) {
    const { result, sim } = drive(difficulty, null);
    assert.ok(result, difficulty + " ends inside the replay cap");
    assert.equal(sim.status().progress, 1);
    assert.ok(result.score < drive(difficulty, .5).result.score / 10);
    const before = sim.inspect();
    sim.update(DT, { x: 1, action: true, pressed: true });
    assert.deepEqual(sim.inspect(), before, "nothing moves after the finish");
  }
});

test("replays verify on all three difficulties and stay small", () => {
  for (const difficulty of ["standard", "relaxed", "expert"]) {
    const log = createReplay("wreckforge", difficulty), { result } = drive(difficulty, .95, { log });
    const text = JSON.stringify(pack(log));
    assert.ok(text.length < MAX_REPLAY_BYTES);
    assert.equal(checkReplay(text, { game: "wreckforge", difficulty }).score, result.score);
    record(log, {});
    assert.equal(checkReplay(log), null, "one extra tick is refused");
  }
});

test("turbo ram spends charge once and needs a fresh press", () => {
  const sim = createSimulation({ seed: 721, difficulty: "standard" }), start = sim.inspect().charge;
  sim.update(DT, { alt: true, altPressed: true });
  assert.ok(sim.inspect().ram > 0);
  assert.ok(sim.inspect().charge < start);
  assert.ok(sim.world.events.some((e) => e.t === "ram"));
});

test("the rig exports as clean, deterministic, repaintable geometry", async () => {
  const { bytes: buf, geometry } = await exportAsset("wreckforge"), again = await exportAsset("wreckforge");
  assert.ok(buf.equals(again.bytes));
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString());
  assert.equal(buf.toString("ascii", 0, 4), "glTF");
  assert.equal(json.images, undefined);
  assert.ok(geometry.triangles > 60000, "hero detail, got " + geometry.triangles);
  const names = json.nodes.map((n) => n.name);
  for (const part of ["Turret", "Siege Mortar", "Battering Plow", "Livery"]) assert.ok(names.includes(part), part);

  const rig = createAsset("#ff0000"), n = new T.Vector3();
  rig.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.geometry.index && o.geometry.index.count % 3 === 0);
    const a = o.geometry.attributes.normal;
    for (let i = 0; i < a.count; i += 7) assert.ok(Math.abs(n.fromBufferAttribute(a, i).length() - 1) < 1e-3, o.name);
  });
  assert.equal(rig.getObjectByName("Livery").material.color.getHexString(), "ff0000");
});

test("scene builds, plays, resizes and disposes without a browser", async () => {
  await prepare();
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(56, 1.6, .08, 1800);
  let end = null;
  const game = createGame({ scene, camera, renderer: null, setDraw() {}, quality: "high", seed: 721, options: { accent: meta.accent, difficulty: "standard" }, finish: (r) => { end = r; }, sound() {} });
  assert.ok(scene.children.length >= 1);
  assert.equal(game.status().progress, 0);
  for (let i = 0; i < 420; i++) {
    const b = botPolicy(game.inspect(), 1);
    game.update(DT, { ...b, altPressed: b.alt });
    if (i === 200) { camera.aspect = .46; camera.updateProjectionMatrix(); }
    if (i % 3 === 0) game.render(DT * 3, "play");
    assert.ok(Number.isFinite(camera.position.x + camera.position.y + camera.position.z + camera.fov));
  }
  assert.equal(end, null);
  assert.ok(game.status().score > 1000);
  game.render(DT, "ended"); game.reset(); game.render(0, "ready");
  assert.equal(game.status().score, 0);
  game.dispose(); game.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(scene.environment, null);
});

test("Bot Arena sessions diverge by personality and replay", async () => {
  const session = await runBotArenaMatch({ gameId: "wreckforge", bots: ["guardian", "trailblazer"] });
  assert.ok(validateSessionRecording(session));
  assert.equal(session.outcome, "finished");
  assert.notEqual(session.botFeedback[0].score, session.botFeedback[1].score);
});

test("live rooms start two rigs together and relay progress", () => {
  const seats = [1, 2].map((number) => ({
    state: { number, game: "wreckforge", difficulty: "standard", born: Date.now(), start: 0, stamp: 0, progress: 0, finished: false },
    readyState: 1, out: [], send(s) { this.out.push(JSON.parse(s)); }, close() { this.readyState = 3; },
    serializeAttachment(s) { this.state = s; }, deserializeAttachment() { return this.state; },
  }));
  const room = new Match({ getWebSockets: () => seats }), [a, b] = seats;
  room.roster();
  room.receive(a, '{"type":"start"}');
  assert.ok(a.state.start && a.state.start === b.state.start);
  a.state.start = b.state.start = Date.now() - 60000;
  room.receive(a, '{"type":"tick","score":12480,"progress":120}');
  assert.equal(b.out.at(-1).type, "tick");
  assert.equal(b.out.at(-1).score, 12480);
});
