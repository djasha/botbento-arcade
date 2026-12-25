import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import { pathToFileURL } from "node:url";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { inspectGlb } from "../../../scripts/pack.mjs";
import { createCoopLockstep } from "../../coop-net.js";
import { COLLECTION_KEY, createCollection, readCollection } from "./collection.js";
import { garland } from "./flowers.js";
import { matches, runwayBounds } from "./hud.js";
import { createAsset, createGame, meta, prepare } from "./index.js";
import { CUE, FINALE_AT, LENGTH, ROUNDS, SHOW_TICKS, STATIONS, botPolicy, createSimulation, spotlight } from "./sim.js";
import { ACCESSORIES, BASES, DYES, PIECES, SIGNATURES, SLOTS, THEMES, duoHarmony, emptyLook, scoreLook, showRating, starsFor } from "./wardrobe.js";

const DT = 1 / 60, IDLE = { x: 0, y: 0 }, STAGES = meta.coop.stages.map((s) => s.id);
const pad = (b, p) => ({ ...b, pressed: !!b.action && !p.a, altPressed: !!b.alt && !p.b });
const bots = (skill) => (s) => s.players.map((p, i) => pad(botPolicy(s, skill, i), p));
const station = (type, key) => STATIONS.find((s) => s.type === type && (key === undefined || s.k === key || s.slot === key));
/** The finished look a theme asks for, in one of its silhouettes and dyes. */
const ideal = (th, base = 0, dye = 0) => ({ base: { k: th.bases[base], q: 2, d: th.dyes[dye] }, ...th.wants });

function show(options, drive, watch) {
  let result = null, ticks = 0, progress = 0; const seen = {};
  const sim = createSimulation({ seed: 721, ...options, finish: (r) => { assert.equal(result, null, "finish fires once"); result = r; } });
  while (!result && ticks++ <= SHOW_TICKS) {
    sim.update(DT, ...drive(sim.state)); for (const e of sim.events) seen[e.t] = (seen[e.t] ?? 0) + 1;
    const now = sim.status().progress; assert.ok(now >= progress, "progress never runs backwards"); progress = now; watch?.(sim);
  }
  return { sim, result, seen, ticks };
}
/** A show parked at the start of one phase. */
function at(phase, options = {}) {
  const sim = createSimulation({ seed: 5, coopMode: "local2p", ...options }); let n = 0;
  while (sim.state.phase !== phase && n++ < SHOW_TICKS) sim.update(DT, IDLE, IDLE);
  assert.equal(sim.state.phase, phase); return sim;
}
/** Stands a stylist at a station, facing it, then presses a button once. */
function press(sim, slot, where, button) {
  const p = sim.state.players[slot], q = where.r ? { x: where.x, z: where.type === "dye" ? where.z - where.r - .36 : where.z + where.r + .36 } : { x: where.sx, z: where.sz };
  const l = Math.hypot(where.x - q.x, where.z - q.z) || 1; Object.assign(p, q, { vx: 0, vz: 0, fx: (where.x - q.x) / l, fz: (where.z - q.z) / l, cool: 0 });
  const tick = (input) => sim.update(DT, slot ? IDLE : input, slot ? input : IDLE);
  tick(IDLE); assert.equal(p.focus, where.id, `focus should rest on ${where.type} ${where.k ?? where.slot ?? ""}`);
  tick({ ...IDLE, [button]: true, [button === "action" ? "pressed" : "altPressed"]: true }); tick(IDLE);
}
const settle = (sim, n) => { for (let i = 0; i < n; i++) sim.update(DT, IDLE, IDLE); };

test("meta carries the co-op contract", () => {
  assert.equal(meta.coop.kind, "coop"); assert.equal(meta.coop.camera, "shared"); assert.equal(meta.coop.triggers, "buttons"); assert.equal(meta.coop.onlineLockstep, true); assert.equal(meta.coop.supportsVersus, true);
  assert.deepEqual(STAGES, ["grand-atelier", "shibuya-prism", "riviera-terrace"]);
  assert.deepEqual(meta.coop.characters.map((c) => c.id), ["celine", "sora", "amara", "ren"]);
});

test("createAsset builds valid, exportable meshes without a DOM", async () => {
  assert.equal(typeof document, "undefined");
  const asset = createAsset(meta.accent), box = new T.Box3().setFromObject(asset), size = box.getSize(new T.Vector3()); let meshes = 0;
  assert.ok(asset instanceof T.Group); assert.ok(size.y > .5 && [size.x, size.y, size.z].every(Number.isFinite));
  asset.traverse((o) => { if (!o.isMesh) return; meshes++; assert.ok(!o.material.isShaderMaterial, "exportable materials only"); const p = o.geometry.attributes.position; assert.ok(p.count > 2); for (const v of p.array) assert.ok(Number.isFinite(v)); });
  assert.ok(meshes >= 6);
  // The shop's own exporter and inspector. GLTFExporter wants the browser's FileReader.
  const had = globalThis.FileReader; if (!had) globalThis.FileReader = class { async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend({ target: this }); } };
  try { const glb = Buffer.from(await new GLTFExporter().parseAsync(asset, { binary: true })), found = await inspectGlb(glb, "starlight"); assert.equal(found.meshes, meshes); assert.ok(found.triangles > 2000 && glb.length < 4e6, `${found.triangles} triangles, ${glb.length} bytes`); }
  finally { if (!had) delete globalThis.FileReader; }
});

test("the baked set stays lean and uses names the host will serve", () => {
  const root = new URL("../../../public/starlight/", import.meta.url); let bytes = 0;
  for (const dir of ["", "tex/"]) for (const f of readdirSync(new URL(dir, root), { withFileTypes: true })) { if (f.isDirectory()) continue; assert.match("starlight/" + dir + f.name, /^starlight\/(?:tex\/)?[a-z0-9_]{1,40}\.(jpg|webp|hdr|glb|json)$/); bytes += statSync(new URL(dir + f.name, root)).size; }
  assert.ok(bytes > 3e6 && bytes < 8e6, `${bytes} bytes`);
});

test("the simulation uses only bit-exact arithmetic", () => {
  const code = readFileSync(new URL("./sim.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.deepEqual([...new Set([...code.matchAll(/Math\.(\w+)/g)].map((m) => m[1]))].filter((f) => !["sqrt", "imul", "min", "max", "ceil", "round"].includes(f)), []);
  assert.doesNotMatch(code, /Date\.|performance\.|\*\*/);
});

test("two devices fed the same inputs stay bit-exact through backstage and catwalk", () => {
  for (const subMode of ["coop", "versus"]) {
    const host = createSimulation({ seed: 99, coopMode: "online2p", subMode }), guest = createSimulation({ seed: 99, coopMode: "online2p", subMode }), phases = new Set();
    for (let i = 0; i < 9600; i++) {
      // Inputs cross the wire as JSON, and both devices apply both pads.
      const wire = JSON.stringify(bots(.8)(host.state)); host.update(DT, ...JSON.parse(wire)); guest.update(DT, ...JSON.parse(wire)); phases.add(host.state.phase);
      assert.deepEqual(guest.events, host.events); if (i % 60 === 0) assert.equal(JSON.stringify(guest.state), JSON.stringify(host.state), `tick ${i}`);
    }
    assert.deepEqual([...phases].sort(), Object.keys(LENGTH).sort()); assert.equal(JSON.stringify(guest.state), JSON.stringify(host.state)); assert.ok(host.state.score > 0);
  }
});

test("reset replays the same show, and another seed deals another one", () => {
  const { sim, result } = show({ coopMode: "local2p" }, bots(.7)), again = show({ coopMode: "local2p" }, bots(.7)); assert.deepEqual(again.result, result);
  sim.reset(); assert.equal(JSON.stringify(sim.state), JSON.stringify(createSimulation({ seed: 721, coopMode: "local2p" }).state));
  assert.ok([1, 2, 3, 4, 5].some((seed) => JSON.stringify(createSimulation({ seed }).state.cues) !== JSON.stringify(createSimulation({ seed: 721 }).state.cues)));
});

test("picking, stitching, dyeing and dressing build a look", () => {
  const sim = at("atelier"), s = sim.state, p = s.players[0], th = THEMES[s.themes[0]], k = th.bases[0];
  press(sim, 0, station("rack", k), "action"); assert.deepEqual(p.item, { k, q: 0, d: -1 });
  // Hold the machine's button and let go inside the gold band.
  const sew = station("sew"); Object.assign(p, { x: sew.sx, z: sew.sz, vx: 0, vz: 0, fx: 0, fz: 1, cool: 0 }); sim.update(DT, IDLE, IDLE); sim.update(DT, { ...IDLE, alt: true, altPressed: true }, IDLE);
  const goal = (s.gold[0] + s.gold[1]) / 2 * 100; while (p.sew < goal) sim.update(DT, { ...IDLE, alt: true }, IDLE); sim.update(DT, IDLE, IDLE); assert.equal(p.item.q, 2, "gold band gives a couture finish"); settle(sim, 12);
  for (let d = 0; d <= th.dyes[0]; d++) { press(sim, 0, station("dye"), "alt"); assert.equal(p.item.d, d); settle(sim, 16); }
  press(sim, 0, station("model", 0), "action"); assert.equal(p.item, null); assert.deepEqual(s.looks[0].base, { k, q: 2, d: th.dyes[0] });
  for (const slot of SLOTS) { press(sim, 0, station("display", th.wants[slot]), "action"); press(sim, 0, station("model", 0), "action"); assert.equal(s.looks[0][slot], th.wants[slot]); }
  assert.equal(scoreLook(s.looks[0], th).total, 100);
  press(sim, 0, station("model", 0), "action"); assert.equal(p.item.k, k, "a garment comes off again");
});

test("letting go of the machine early or late misses the gold band", () => {
  for (const [hold, q] of [[20, 0], [55, 1], [140, 1]]) {
    const sim = at("atelier"), p = sim.state.players[0], sew = station("sew"); press(sim, 0, station("rack", "suit"), "action"); Object.assign(p, { x: sew.sx, z: sew.sz, vx: 0, vz: 0, fx: 0, fz: 1, cool: 0 }); sim.update(DT, IDLE, IDLE);
    for (let i = 0; i < hold; i++) sim.update(DT, { ...IDLE, alt: true, altPressed: i === 0 }, IDLE); sim.update(DT, IDLE, IDLE); assert.equal(p.item.q, q, `held ${hold}`);
  }
});

test("partners pass garments by toss and over the styling table", () => {
  const sim = at("atelier"), s = sim.state, [a, b] = s.players, table = station("table");
  press(sim, 0, station("rack", "gown"), "action"); Object.assign(a, { x: -4.6, z: 1.2 }); settle(sim, 2); assert.equal(a.focus, -1); sim.update(DT, { ...IDLE, alt: true, altPressed: true }, IDLE); assert.equal(a.item, null); settle(sim, 40); assert.equal(b.item.k, "gown", "the partner catches it");
  press(sim, 1, table, "action"); assert.equal(b.item, null); assert.equal(s.table.filter(Boolean).length, 1); press(sim, 0, table, "action"); assert.equal(a.item.k, "gown");
  const solo = at("atelier", { subMode: "versus" }); press(solo, 0, station("rack", "gown"), "action"); Object.assign(solo.state.players[0], { x: -4.6, z: 1.2 }); settle(solo, 2); solo.update(DT, { ...IDLE, alt: true, altPressed: true }, IDLE); assert.equal(solo.state.players[0].item.k, "gown", "rivals keep their garments");
});

test("every theme rewards its own recipe and Duo Harmony needs two palette dyes", () => {
  assert.equal(THEMES.length, 4); assert.equal(BASES.length, 4); assert.equal(ACCESSORIES.length, 8);
  for (const th of THEMES) {
    const a = ideal(th), b = ideal(th, 1, 1), off = DYES.findIndex((_, i) => !th.dyes.includes(i)), wrong = BASES.find((k) => !th.bases.includes(k)); assert.equal(scoreLook(a, th).total, 100); assert.ok(scoreLook(b, th).total >= 98);
    assert.ok(scoreLook({ ...a, base: { ...a.base, d: off } }, th).total < 100); assert.ok(scoreLook({ ...a, base: { ...a.base, k: wrong } }, th).total < 90); assert.ok(scoreLook({ ...a, base: { ...a.base, q: 0 } }, th).total < 90);
    for (const slot of SLOTS) { const rival = ACCESSORIES.find((k) => PIECES[k].slot === slot && k !== th.wants[slot]); assert.ok(scoreLook({ ...a, [slot]: rival }, th).total < 100); assert.ok(scoreLook({ ...a, [slot]: null }, th).total < scoreLook({ ...a, [slot]: rival }, th).total); }
    assert.ok(duoHarmony(a, b, th)); assert.ok(!duoHarmony(a, ideal(th, 1, 0), th), "matching dyes are a uniform"); assert.ok(!duoHarmony(a, emptyLook(), th)); assert.ok(!duoHarmony(a, { ...b, base: { ...b.base, d: off } }, th));
  }
  assert.equal(scoreLook(emptyLook(), THEMES[0]).total, 0); assert.deepEqual([0, 30, 54, 74, 92].map(starsFor), [1, 2, 3, 4, 5]);
});

test("dressing both models in tune fires Duo Harmony and pays more", () => {
  const run = (dye) => {
    const sim = at("atelier"), s = sim.state, th = THEMES[s.themes[0]], seen = []; s.looks[0] = ideal(th); s.looks[1] = { ...ideal(th, 1, 1), base: null, feet: null }; s.players[1].item = { k: th.bases[1], q: 2, d: th.dyes[dye] };
    const p = s.players[1], m = station("model", 1); Object.assign(p, { x: m.x, z: m.z + m.r + .36, fx: 0, fz: -1 }); sim.update(DT, IDLE, IDLE); sim.update(DT, IDLE, { ...IDLE, action: true, pressed: true }); seen.push(...sim.events.map((e) => e.t));
    while (s.phase !== "judging") sim.update(DT, IDLE, IDLE); return { seen, harmony: s.results[0].harmony, team: s.team, fit: s.results[0].cards[0].stars[2] };
  };
  const tune = run(1), clash = run(0); assert.ok(tune.seen.includes("harmony") && tune.harmony); assert.ok(!clash.seen.includes("harmony") && !clash.harmony); assert.equal(tune.team - clash.team, 400); assert.ok(tune.fit > clash.fit);
});

test("two perfect looks lift the curtain early and bank the seconds", () => {
  const sim = at("atelier"), s = sim.state, th = THEMES[s.themes[0]]; s.looks = [ideal(th), ideal(th, 1, 1)]; s.harmony = true; settle(sim, 1);
  assert.ok(sim.events.some((e) => e.t === "early")); assert.ok(s.early >= 44); assert.ok(s.team > 0); settle(sim, 2); assert.equal(s.phase, "change");
});

test("poses are graded by timing, wrong buttons break the combo and synced beats pay the team", () => {
  const hit = (off, wrong) => {
    const sim = at("catwalk"), s = sim.state, i = s.cues[0].findIndex((c) => c.kind === CUE.pose || c.kind === CUE.twirl), c = s.cues[0][i]; while (s.t < c.t + off) sim.update(DT, IDLE, IDLE);
    const twirl = (c.kind === CUE.twirl) !== !!wrong; sim.update(DT, twirl ? { ...IDLE, alt: true, altPressed: true } : { ...IDLE, action: true, pressed: true }, IDLE); return { grade: s.players[0].hits[i], hype: s.players[0].hype, combo: s.players[0].combo };
  };
  const [w1, w2, w3] = createSimulation({}).state.window; assert.equal(hit(0).grade, 3); assert.equal(hit(-w1).grade, 3); assert.equal(hit(w1 + 1).grade, 2); assert.equal(hit(w2 + 1).grade, 1); assert.equal(hit(-w3 - 2).grade, undefined, "too early only freestyles");
  const fluff = hit(0, true); assert.equal(fluff.grade, 0); assert.equal(fluff.combo, 0); assert.ok(fluff.hype < hit(0).hype);
  // Directions count on the stick; both players landing the finale is a synced finale.
  const sim = at("catwalk"), s = sim.state, tilt = [[-1, 0], [1, 0], [0, 1], [0, -1]], events = [];
  while (s.phase === "catwalk") { const c = s.cues[0].find((q) => q.t === s.t), n = !c ? IDLE : c.kind < 4 ? { x: tilt[c.kind][0], y: tilt[c.kind][1] } : c.kind === CUE.twirl ? { ...IDLE, alt: true, altPressed: true } : { ...IDLE, action: true, pressed: true }; sim.update(DT, n, n); events.push(...sim.events); }
  assert.ok(s.players.every((p) => p.hits.every((g) => g === 3)), "a clean show is all Perfect"); assert.equal(s.sync, s.cues[0].length); assert.ok(events.some((e) => e.t === "sync" && e.last)); assert.ok(s.players[0].hype > 90);
  assert.ok(s.cues[0].at(-1).t === FINALE_AT && Array.from({ length: 1500 }, (_, t) => spotlight(t, 0, 0)).every((v) => v >= -.81 && v <= .81));
});

test("judges give one to five stars, and strong shows unlock prestige pieces", () => {
  const strong = show({ coopMode: "local2p", difficulty: "relaxed" }, bots(1)), idle = show({ coopMode: "local2p" }, () => [IDLE, IDLE]);
  for (const { sim, result } of [strong, idle]) { assert.equal(sim.state.results.length, ROUNDS); for (const r of sim.state.results) for (const c of r.cards) { assert.equal(c.stars.length, 3); assert.ok(c.stars.every((v) => Number.isInteger(v) && v >= 1 && v <= 5)); assert.equal(c.sum, c.stars.reduce((a, b) => a + b)); assert.equal(!!c.prestige, c.sum >= 12); } assert.equal(result.score, sim.status().score); assert.equal(sim.status().progress, 1); }
  assert.ok(strong.sim.state.players.every((p) => p.prestige > 0)); assert.ok(strong.sim.state.results.some((r) => r.harmony)); assert.ok(strong.result.score > idle.result.score * 5); assert.ok(idle.sim.state.results.every((r) => r.cards.every((c) => c.stars[0] === 1)));
});

test("the solo co-stylist dresses and poses unaided, and carries an idle player", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const { sim, result, seen } = show({ coopMode: "solo", difficulty }, () => [IDLE, undefined], (q) => { if (q.state.phase === "judging" && q.state.t === 1) assert.ok(q.state.looks.every((l) => l.base), "both models are dressed"); });
    assert.ok(result && sim.state.players[1].ai && !sim.state.players[0].ai); assert.ok(seen.dress >= 12 && seen.hit >= 15, JSON.stringify(seen)); assert.ok(sim.state.players[1].stars > sim.state.players[0].stars - 6);
  }
  // A dropped partner is covered and can take the pad back.
  const sim = at("atelier", { coopMode: "online2p" }); sim.update(DT, IDLE, null); assert.ok(sim.state.players[1].ai); sim.update(DT, IDLE, IDLE); assert.ok(!sim.state.players[1].ai);
});

test("Style-Off keeps the wardrobes apart and names one winner", () => {
  const { sim, result } = show({ coopMode: "local2p", subMode: "versus" }, (s) => [pad(botPolicy(s, 1, 0), s.players[0]), pad(botPolicy(s, .1, 1), s.players[1])]);
  assert.equal(result.winner, 0); assert.ok(result.scores[0] > result.scores[1]); assert.equal(sim.state.harmonies, 0); assert.equal(sim.state.team, 0);
});

test("the full game plays a scored show in all three venues without a DOM", async () => {
  assert.equal(await prepare(), null, "no baked art is fetched in Node");
  const totals = STAGES.map((stageId) => {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6), buzz = []; let end = null;
    const game = createGame({ scene, camera, renderer: null, stage: null, seed: 721, options: { coopMode: "local2p", stageId, character: "sora", partner: "amara", rumble: (slot, ...n) => buzz.push([slot, ...n]) }, finish: (r) => { end = r; } });
    game.render(1 / 60, "ready"); let n = 0;
    while (!end && n++ <= SHOW_TICKS) { game.update(DT, game.botPolicy(0), game.botPolicy(1)); if (n % 20 === 0) game.render(1 / 60, "play", .5); }
    game.render(1 / 60, "ended"); assert.ok(end && game.status().progress === 1); assert.ok(camera.position.toArray().every(Number.isFinite)); assert.deepEqual([...new Set(buzz.map((b) => b[0]))].sort(), [0, 1], "each player's own pad rumbles"); assert.ok(buzz.every((b) => b.slice(1).every(Number.isFinite)));
    const eye = camera.position.clone(), state = JSON.stringify(game.inspect());
    for (let i = 0; i < 30; i++) game.render(DT, "ended");
    assert.ok(!eye.equals(camera.position), "results camera keeps orbiting");
    assert.equal(JSON.stringify(game.inspect()), state);
    assert.equal(game.inspect().results.length, ROUNDS); game.reset(); assert.equal(game.status().score, 0); assert.equal(game.status().progress, 0); game.dispose(); game.dispose(); return end;
  });
  assert.deepEqual(totals[1], totals[0]); assert.deepEqual(totals[2], totals[0], "the venue never changes the score"); assert.ok(totals[0].score > 5000);
});

test("half ticks move stylists, airborne garments, hips, follow lights and camera without touching lockstep", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6);
  const game = createGame({ scene, camera, options: { coopMode: "local2p" } }), s = game.inspect();
  const stylist = scene.getObjectByName("stylist"), muse = scene.getObjectByName("muse");
  const step = (a = IDLE, b = IDLE) => game.update(DT, a, b);
  const draw = alpha => game.render(DT / 2, "play", alpha);
  while (s.phase !== "atelier") step();
  const p = s.players[0], start = p.x;
  step({ x: -1, y: 0 }); draw(0);
  assert.equal(stylist.position.x, start);
  draw(.5); assert.ok(Math.abs(stylist.position.x - (start + p.x) / 2) < 1e-8);
  const spin = muse.rotation.y;
  draw(1); assert.equal(stylist.position.x, p.x); assert.notEqual(muse.rotation.y, spin);
  p.item = { k: "mini", d: 1, q: 2 };
  step({ ...IDLE, alt: true, altPressed: true }); step(); draw(0);
  const flight = scene.children[0].children.find(o => o.visible && o.position.y > 1.25 && o.children[0]?.userData.material);
  assert.ok(flight); const x = flight.position.x;
  draw(.5); assert.ok(flight.position.x > x);
  while (s.phase !== "catwalk" || s.t < 320) step();
  step({ x: 1, y: 0 }); draw(0);
  const z = muse.position.z, lane = muse.position.x, hip = muse.getObjectByName("hips").quaternion.clone();
  const lights = scene.getObjectByName("Runway spots"), spot = lights.instanceMatrix.array.slice();
  const eye = camera.position.clone(), snapshot = JSON.stringify(s);
  draw(.5);
  assert.ok(muse.position.z > z && muse.position.x > lane);
  assert.ok(!hip.equals(muse.getObjectByName("hips").quaternion));
  assert.notDeepEqual(spot, lights.instanceMatrix.array);
  assert.ok(!eye.equals(camera.position));
  const half = muse.position.z;
  draw(1); assert.ok(Math.abs(half - (z + muse.position.z) / 2) < 1e-8);
  assert.equal(JSON.stringify(s), snapshot);
  const frozen = camera.position.clone(); game.render(.05, "paused"); assert.ok(frozen.equals(camera.position));
  game.dispose();
});

test("theme badges distinguish exact requests from partial credit", () => {
  for (const th of THEMES) {
    const look = ideal(th, 1, 2);
    assert.deepEqual(matches(look, th), { palette: true, cut: true, accessories: 4 });
    look.base.k = BASES.find(k => !th.bases.includes(k));
    look.base.d = DYES.findIndex((_, i) => !th.dyes.includes(i));
    look.head = th.wants.head === "hat" ? "tiara" : "hat";
    assert.deepEqual(matches(look, th), { palette: false, cut: false, accessories: 3 });
    assert.deepEqual(matches(emptyLook(), th), { palette: false, cut: false, accessories: 0 });
  }
});

test("approach and equip each turn the model exactly once without advancing on a stalled peer", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6);
  const game = createGame({ scene, camera, options: { coopMode: "online2p" } }), s = game.inspect();
  const muse = scene.getObjectByName("muse"), model = station("model", 0);
  const step = (p = IDLE) => game.update(DT, p, IDLE);
  const draw = () => game.render(DT, "play", 1);
  while (s.phase !== "atelier") step();
  draw();
  const player = s.players[0];
  Object.assign(player, { x: model.x, z: model.z + 1.4 });
  for (const k of [null, "gown", "hat"]) {
    if (k) player.item = { k, q: 2, d: 1 };
    step(k ? { ...IDLE, pressed: true } : IDLE); draw();
    assert.equal(player.focus, model.id);
    const start = muse.rotation.y;
    for (let i = 0; i < 32; i++) step();
    draw();
    assert.ok(Math.abs(muse.rotation.y - start - Math.PI) < 1e-6);
    const halfway = muse.rotation.y;
    draw(); assert.equal(muse.rotation.y, halfway);
    for (let i = 0; i < 32; i++) step();
    draw();
    assert.ok(Math.abs(muse.rotation.y - start - Math.PI * 2) < 1e-6);
  }
  assert.equal(s.looks[0].head, "hat");
  game.dispose();
});

test("a synced cover holds camera and poses while ticks continue, then releases", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6);
  const game = createGame({ scene, camera, options: { coopMode: "local2p" } }), s = game.inspect();
  const step = (p = IDLE) => { game.update(DT, p, p); game.render(DT, "play", 1); };
  while (s.phase !== "catwalk" || s.t < FINALE_AT) game.update(DT, IDLE, IDLE);
  step({ ...IDLE, pressed: true });
  assert.equal(s.sync, 1);
  for (let i = 0; i < 12; i++) step();
  const eye = camera.position.clone(), hips = scene.getObjectByName("muse").getObjectByName("hips");
  const pose = hips.quaternion.clone(), tick = s.tick;
  for (let i = 0; i < 15; i++) step();
  assert.equal(s.tick, tick + 15);
  assert.ok(eye.equals(camera.position) && pose.equals(hips.quaternion));
  for (let i = 0; i < 6; i++) step();
  assert.ok(!eye.equals(camera.position));
  game.dispose();
});

test("stage aliases, cast, accent, difficulty, quality, reduced motion and online feedback follow options", () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1.6), buzz = [];
  const game = createGame({ scene, camera, options: {
    stage: { id: "shibuya-prism" }, character: { id: "ren" }, partner: "amara", accent: "#abcdef",
    difficulty: "expert", quality: "low", reducedMotion: true, coopMode: "online2p", localSlot: 1,
    subMode: "versus", rumble: slot => buzz.push(slot),
  } });
  const s = game.inspect(), [first, second] = scene.getObjectsByProperty("name", "stylist");
  const particles = root => root.getObjectsByProperty("isMesh", true).find(m => m.geometry.attributes.born);
  assert.equal(particles(scene).geometry.instanceCount, 360);
  assert.equal(particles(scene).visible, false);
  assert.equal(scene.background.getHexString(), "0b0718");
  assert.equal(s.versus, true); assert.deepEqual(s.window, [4, 9, 15]);
  assert.ok(first.getObjectByName("studio_b") && second.getObjectByName("studio_b"));
  assert.ok(second.getObjectByName("studio_b").material.userData.u.uDye.value.equals(new T.Color("#abcdef").lerp(new T.Color("#2a2030"), .18)));
  assert.equal(scene.getObjectsByProperty("name", "Runway spots")[0].isInstancedMesh, true);
  const ready = camera.position.clone(); game.render(.05, "ready"); assert.ok(ready.equals(camera.position));
  while (s.phase !== "catwalk") game.update(DT, IDLE, IDLE);
  while (s.t <= s.cues[0][0].t + s.window[2] + 1) game.update(DT, IDLE, IDLE);
  assert.deepEqual(buzz, [1]);
  game.dispose();
  assert.equal(createSimulation({ difficulty: "bad" }).state.difficulty, "standard");
  const otherScene = new T.Scene();
  const other = createGame({ scene: otherScene, camera, rumble: () => assert.fail("rumble disabled"), options: { stageId: "riviera-terrace", stage: "grand-atelier", rumble: false } });
  assert.equal(otherScene.background.getHexString(), "e98a66");
  assert.equal(particles(otherScene).geometry.instanceCount, 900);
  assert.equal(particles(otherScene).visible, true);
  const state = other.inspect();
  while (state.phase !== "atelier") other.update(DT, IDLE);
  assert.equal(state.players[1].ai, true);
  while (state.phase !== "catwalk") other.update(DT, IDLE);
  while (!state.players[0].hits.length) other.update(DT, IDLE);
  other.dispose();
});

test("Arcade input separates split keys, touch, and two gamepads", async t => {
  const { controls } = await import(process.env.STARLIGHT_CONTROLS
    ? pathToFileURL(process.env.STARLIGHT_CONTROLS) : "../../controls.js");
  const win = new EventTarget(), pad = new EventTarget(), abort = new AbortController();
  const pads = [], original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  globalThis.window = win;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { getGamepads: () => pads } });
  t.after(() => {
    abort.abort(); delete globalThis.window;
    if (original) Object.defineProperty(globalThis, "navigator", original); else delete globalThis.navigator;
  });
  const input = controls({ pad, signal: abort.signal, playing: () => true, overlay: () => false, triggers: meta.coop.triggers });
  input.setSplit2p(true);
  const sample = () => [input.sample(), input.sampleP2()].map(n => [n.x, n.y, n.pressed, n.altPressed]);
  const press = code => win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
  for (const k of ["KeyW", "KeyF", "ArrowLeft", "KeyM"]) press(k);
  assert.deepEqual(sample(), [[0, 1, true, false], [-1, 0, false, true]]);
  input.clear(); press("KeyG"); press("KeyN");
  assert.deepEqual(sample(), [[0, 0, false, true], [0, 0, true, false]]);
  input.clear();
  const touch = (id, pointerId) => {
    const el = { id, dataset: { input: id }, setPointerCapture() {}, firstElementChild: { style: {} },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 60, height: 60 }) };
    pad.closest = () => el;
    pad.dispatchEvent(Object.assign(new Event("pointerdown"), { pointerId, clientX: 60, clientY: 0, button: 0 }));
  };
  touch("stick", 1); touch("action", 2);
  assert.deepEqual(sample(), [[1, 1, true, false], [0, 0, false, false]]);
  pad.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
  touch("alt", 3);
  assert.deepEqual(sample(), [[0, 0, false, true], [0, 0, false, false]]);
  input.clear();
  for (let i = 0; i < 2; i++) pads.push({ axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) });
  sample();
  pads[0].axes[0] = 1; pads[1].axes[1] = -1;
  pads[0].buttons[0].pressed = pads[1].buttons[1].pressed = true;
  assert.deepEqual(sample(), [[1, 0, true, false], [0, 1, false, true]]);
  assert.deepEqual(sample(), [[1, 0, false, false], [0, 1, false, false]]);
  pads[0].buttons[0].pressed = pads[1].buttons[1].pressed = false;
  pads[0].buttons[6].pressed = pads[1].buttons[7].pressed = true;
  assert.deepEqual(sample(), [[1, 0, false, true], [0, 1, true, false]]);
});

test("Arcade mute, pause, resume and disposal gate the score and all effect buses", async t => {
  const { createAudio } = await import("./audio.js");
  const win = globalThis.window = new EventTarget();
  t.after(() => { delete globalThis.window; });
  let ctx, enabled = false, starts = 0, closes = 0;
  function param() {
    return { value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; },
      setTargetAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  }
  function node() {
    return { gain: param(), threshold: param(), ratio: param(), frequency: param(), Q: param(),
      connect(next) { return next; }, start() { starts++; }, stop() {} };
  }
  win.AudioContext = class {
    constructor() { ctx = this; this.state = "suspended"; this.sampleRate = 8000; this.currentTime = 0; this.destination = {}; }
    createDynamicsCompressor = node;
    createWaveShaper() { return this.ceiling = node(); }
    createGain() { const n = node(); this.main ??= n; return n; }
    createOscillator = node;
    createBiquadFilter = node;
    createBufferSource = node;
    createBuffer() { return { getChannelData: () => new Float32Array(32) }; }
    async suspend() { this.state = "suspended"; }
    async resume() { this.state = "running"; }
    async close() { this.state = "closed"; closes++; }
  };
  const a = createAudio("grand-atelier", () => enabled);
  const s = { phase: "catwalk", t: 0, players: [{ hype: 40 }, { hype: 90 }] };
  a.tick(s, 0); assert.equal(ctx, undefined);
  enabled = true; win.dispatchEvent(new Event("pointerdown")); a.tick(s, 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.state, "running"); assert.ok(starts > 3);
  assert.equal(ctx.ceiling.curve.at(-1), 1); assert.ok(ctx.main.gain.value < 1);
  a.event({ t: "harmony" });
  const dressed = starts;
  a.event({ t: "sync", last: true }); a.event({ t: "judges" });
  assert.ok(starts > dressed);
  const before = starts;
  s.t = 30; a.tick(s, 0); assert.ok(starts > before, "applause leaves the beat intact");
  a.quiet(); assert.equal(ctx.state, "suspended"); assert.equal(ctx.main.gain.value, 0);
  const paused = starts; a.event({ t: "sync", last: true }); a.event({ t: "judges" }); a.event({ t: "hit", grade: 3 }); assert.equal(starts, paused);
  a.tick(s, 0); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.state, "running");
  enabled = false; a.tick(s, 0); assert.equal(ctx.state, "suspended");
  a.dispose(); a.dispose(); enabled = true;
  win.dispatchEvent(new Event("keydown")); a.tick(s, 0);
  assert.equal(ctx.state, "closed"); assert.equal(closes, 1);
});

// ---- the collection -------------------------------------------------------------------
/** localStorage in miniature. `fail` makes every call throw, as a blocked or full store does. */
const shelf = (text) => ({ text, fail: false, writes: 0, getItem(k) { assert.equal(k, COLLECTION_KEY); if (this.fail) throw new Error("blocked"); return this.text ?? null; }, setItem(k, v) { assert.equal(k, COLLECTION_KEY); if (this.fail) throw new Error("full"); this.writes++; this.text = v; } });
/** A collection with this many stars. */
const earned = (stars, storage = null) => { const c = createCollection(STAGES, storage); for (let n = stars; n > 0; n -= 5) c.record(STAGES[0], Math.min(5, n)); return c; };

test("the collection saves shows, best venue ratings and star unlocks across sessions", () => {
  assert.equal(COLLECTION_KEY, "botbento.arcade.starlight.collection.v1");
  const storage = shelf(), first = createCollection(STAGES, storage);
  assert.deepEqual(first.data, { v: 1, shows: 0, stars: 0, best: { "grand-atelier": 0, "shibuya-prism": 0, "riviera-terrace": 0 }, off: [] }); assert.equal(first.worn(), 0); assert.equal(storage.writes, 0, "looking changes nothing");
  assert.deepEqual(first.record("riviera-terrace", 4), { venue: "riviera-terrace", stars: 4, best: true, unlocked: ["sheen"] });
  assert.deepEqual(first.record("riviera-terrace", 2), { venue: "riviera-terrace", stars: 2, best: false, unlocked: [] });
  const next = createCollection(STAGES, storage); // Another day.
  assert.deepEqual(next.data, { v: 1, shows: 2, stars: 6, best: { "grand-atelier": 0, "shibuya-prism": 0, "riviera-terrace": 4 }, off: [] }); assert.ok(next.saved);
  assert.deepEqual(next.record("grand-atelier", 5).unlocked, ["tiara"]); assert.deepEqual(next.record("shibuya-prism", 5).unlocked, ["cape"]); next.record("shibuya-prism", 5); assert.deepEqual(next.record("shibuya-prism", 5).unlocked, ["halo"]);
  assert.equal(next.worn(), 0b1111, "unlocks are worn straight away"); assert.equal(first.record("grand-atelier", 1).unlocked.length, 0, "an older tab adds to the newer total"); assert.equal(JSON.parse(storage.text).shows, 7);
  assert.equal(next.toggle("cape"), false); assert.equal(createCollection(STAGES, storage).worn(), 0b1011); assert.equal(next.toggle("cape"), true); assert.equal(next.worn(), 0b1111);
  assert.ok(SIGNATURES.every((s, i) => !i || s.stars > SIGNATURES[i - 1].stars)); assert.equal(earned(2).toggle("sheen"), false, "a locked piece stays off"); assert.equal(earned(2).worn(), 0);
});

test("missing, blocked, full and damaged storage never stops a show", () => {
  for (const text of ["", "{", "null", "7", "[]", '{"shows":"x","stars":-4,"best":3,"off":{}}']) assert.deepEqual(createCollection(STAGES, shelf(text)).data, readCollection(null, STAGES), text);
  assert.deepEqual(readCollection({ shows: 2.9, stars: 1e9, best: { "grand-atelier": 99, "shibuya-prism": NaN, moon: 5 }, off: ["cape", "cape", "crown"] }, STAGES), { v: 1, shows: 2, stars: 10, best: { "grand-atelier": 5, "shibuya-prism": 0, "riviera-terrace": 0 }, off: ["cape"] });
  const none = createCollection(STAGES); assert.equal(none.saved, false, "Node has no device storage"); none.record(STAGES[1], 5); assert.equal(none.data.stars, 5);
  const blocked = shelf(); blocked.fail = true; const c = createCollection(STAGES, blocked); c.record(STAGES[0], 5); c.record(STAGES[0], 5); assert.equal(c.data.stars, 10, "a blocked store still counts this session"); assert.equal(c.saved, false);
  blocked.fail = false; c.record(STAGES[0], 5); assert.equal(JSON.parse(blocked.text).stars, 15, "and catches up once it opens"); assert.ok(c.saved);
});

test("a show is rated from the cards its players earned", () => {
  const cards = (a, b) => [{ stars: a }, { stars: b }];
  assert.equal(showRating(cards(45, 45), false, [0]), 5); assert.equal(showRating(cards(9, 9), false, [0]), 1); assert.equal(showRating(cards(45, 27), false, [0]), 4, "sharing averages both looks");
  assert.equal(showRating(cards(45, 9), true, [1]), 1, "a rival's cards are not yours"); assert.equal(showRating(cards(18, 36), true, [0, 1]), 4, "one screen keeps its better rival"); assert.equal(showRating(cards(0, 0), false, [0]), 1);
});

/** Wanders and poses but never dresses a model, so no curtain rises early and the show runs its full length. */
const roam = (tick, slot) => ({ x: Math.sin(tick / (31 + slot * 9)), y: Math.cos(tick / (47 - slot * 5)), action: false, alt: tick % (50 + slot * 7) < 6, pressed: false, altPressed: tick % (50 + slot * 7) === 0 });

for (const subMode of ["coop", "versus"]) for (const full of [false, true]) test(`two online players with different collections stay in lockstep: ${subMode}, ${full ? "all 14,220 ticks" : "dressing and posing"}`, () => {
  assert.equal(SHOW_TICKS, 14220);
  {
    const boxes = [earned(25), createCollection(STAGES, null)], results = [], pending = [[], []], scenes = [new T.Scene(), new T.Scene()];
    const plain = createSimulation({ seed: 721, coopMode: "online2p", subMode, finish: (r) => { results[2] = r; } });
    const games = [0, 1].map((localSlot) => createGame({ scene: scenes[localSlot], camera: new T.PerspectiveCamera(50, 1.6), seed: 721, options: { coopMode: "online2p", localSlot, subMode, stageId: STAGES[2], collection: boxes[localSlot] }, finish: (r) => { assert.ok(!results[localSlot]); results[localSlot] = structuredClone(r); } }));
    const peers = games.map((_, localSlot) => createCoopLockstep({ localSlot, send: (m) => pending[1 - localSlot].push(m) })); let same = 0;
    for (let frame = 0; frame <= SHOW_TICKS + 20 && !(results[0] && results[1]); frame++) {
      peers.forEach((peer, i) => peer.pushLocal(full ? roam(frame, i) : games[i].botPolicy(i)));
      peers.forEach((peer, i) => {
        if (frame % (3 + i) === 0) for (const m of pending[i].splice(0)) assert.ok(peer.receiveRemote(m.tick, m.frames));
        while (!games[i].inspect().ended && peer.tickDue) { const pair = peer.takeTick(); if (!pair) break; games[i].update(DT, pair.p1, pair.p2); if (!i) plain.update(DT, pair.p1, pair.p2); }
        // The peers draw at different rates, and one toggles a signature mid-show.
        if (frame % (i ? 97 : 41) === 0) games[i].render(DT, "play", .5);
      });
      if (frame === 7000) boxes[0].toggle("cape");
      const [a, b] = games.map((g) => g.inspect()); if (a.tick === b.tick && frame % 30 === 0) { assert.deepEqual(a, b); same++; }
    }
    assert.ok(same > 50, `${same} checkpoints`); assert.equal(games[0].inspect().tick, games[1].inspect().tick); if (full) assert.equal(games[0].inspect().tick, SHOW_TICKS);
    assert.deepEqual(games[0].inspect(), games[1].inspect()); assert.deepEqual(games[0].inspect(), plain.state, "a collection leaves no trace in the simulation"); assert.deepEqual(results[0], results[1]); assert.deepEqual(results[0], results[2]);
    const [rich, fresh] = boxes.map((c) => c.data); assert.equal(rich.shows, 6); assert.equal(fresh.shows, 1); assert.equal(fresh.best[STAGES[2]], showRating(games[1].inspect().players, subMode === "versus", [1])); games.forEach((g) => g.dispose());
  }
});

test("a finished show is counted once, however long its results stay open", () => {
  const collection = createCollection(STAGES, null); let end = 0;
  const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), options: { coopMode: "local2p", collection }, finish: () => end++ });
  while (!end) game.update(DT, IDLE, IDLE); assert.equal(game.inspect().tick, SHOW_TICKS); for (let i = 0; i < 90; i++) { game.update(DT, IDLE, IDLE); game.render(DT, "ended"); }
  assert.equal(end, 1); assert.equal(collection.data.shows, 1); assert.equal(collection.data.stars, 1); game.reset(); assert.equal(collection.data.shows, 1); game.dispose();
});

test("signatures restyle only their owner's look, reuse its materials and come off cleanly", () => {
  const dressed = (stars, options) => {
    const scene = new T.Scene(), game = createGame({ scene, camera: new T.PerspectiveCamera(50, 1.6), options: { stageId: STAGES[2], coopMode: "local2p", collection: stars === null ? null : earned(stars), ...options } }), s = game.inspect();
    while (s.phase !== "atelier") game.update(DT, IDLE, IDLE); for (const l of s.looks) Object.assign(l, { base: { k: "gown", q: 2, d: 0 }, back: "cape", head: "tiara", neck: "pearls", feet: "heels" }); game.render(DT, "play");
    const sparks = scene.getObjectsByProperty("isMesh", true).find((m) => m.geometry.attributes.born);
    return { scene, game, sparks, looks: scene.getObjectsByProperty("name", "muse").map((m) => ["gown", "tiara", "cape"].map((k) => { const { material } = m.getObjectByName(k), u = material.userData.u; return [u.uDye.value.getHexString(), u.uTrim.value.getHexString(), u.uSparkle.value, u.uGlow.value, u.uFinish.value.toArray(), material.opacity]; })) };
  };
  const plain = dressed(null), none = dressed(2), all = dressed(25), online = dressed(25, { coopMode: "online2p", localSlot: 1 }), still = dressed(25, { reducedMotion: true });
  assert.deepEqual(none.looks, plain.looks); assert.equal(none.sparks.geometry.instanceCount, 900); assert.equal(all.sparks.geometry.instanceCount, 1028);
  for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) assert.notDeepEqual(all.looks[i][k], plain.looks[i][k]);
  assert.deepEqual(online.looks[0], plain.looks[0], "a partner keeps the plain look"); assert.deepEqual(online.looks[1], all.looks[1]); assert.deepEqual(online.sparks.material.uniforms.worn.value, [0, 1]);
  assert.equal(still.sparks.visible, true, "reduced motion keeps the halo"); assert.equal(still.sparks.material.uniforms.uSpin.value, 0);
  const meshes = (scene) => scene.getObjectsByProperty("isMesh", true).length; assert.equal(meshes(all.scene), meshes(plain.scene), "no signature adds a mesh"); for (const { game } of [plain, none, all, online, still]) game.dispose();
});

test("the Riviera garland is smooth, repeatable and part of the existing trim draw", () => {
  for (const high of [true, false]) {
    const g = garland({ high }), again = garland({ high }); assert.deepEqual(g.petals.attributes.position.array, again.petals.attributes.position.array, "every client grows the same flowers"); let triangles = 0, soft = 0, corners = 0;
    for (const part of [g.petals, g.leaves]) {
      const { position: p, normal: n, color: c } = part.attributes, index = part.index.array; triangles += index.length / 3; assert.equal(p.count, n.count); assert.equal(p.count, c.count); assert.ok([...p.array, ...n.array, ...c.array].every(Number.isFinite)); assert.ok(index.every((i) => i < p.count));
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); assert.ok(Math.abs(x) < 4.2 && y < 6.8, "inside the wall, below the cornice"); const reach = y < 2.65 ? Math.abs(x) : Math.hypot(x, y - 2.65), room = part === g.petals ? 3.15 : 2.95; assert.ok(reach > room, `clear of the doorway, ${reach}`); }
      for (let i = 0; i < index.length; i += 3) { const at = (k) => new T.Vector3().fromBufferAttribute(n, index[i + k]); corners++; soft += at(0).distanceTo(at(1)) > .02; }
    }
    assert.ok(soft / corners > .9, "petals are shaded across, not in flat facets"); assert.ok(triangles < (high ? 34000 : 20000), `${triangles} triangles`); assert.ok(g.lights.length > 30);
  }
  const scene = new T.Scene(), game = createGame({ scene, camera: new T.PerspectiveCamera(), options: { stageId: "riviera-terrace" } }); assert.equal(scene.getObjectsByProperty("isMesh", true).filter((m) => m.geometry.attributes.finish).length, 2, "one trim batch backstage and one on the runway"); game.dispose();
});

test("a garment rail lights up as a stylist walks to it, without touching the show", () => {
  const scene = new T.Scene(), game = createGame({ scene, camera: new T.PerspectiveCamera(50, 1.6), options: { coopMode: "local2p" } }), s = game.inspect(), glow = scene.getObjectByName("Rack glow"), levels = glow.material.uniforms.levels.value;
  while (s.phase !== "atelier") game.update(DT, IDLE, IDLE); const p = s.players[0], rack = station("rack", "suit"), i = BASES.indexOf("suit"), step = (n) => { for (let k = 0; k < n; k++) { game.update(DT, IDLE, IDLE); game.render(DT, "play"); } };
  step(30); assert.equal(glow.visible, false, "nothing is drawn while nobody is near");
  Object.assign(p, { x: rack.sx, z: rack.sz + 1.6 }); step(30); const walking = levels[i].w; assert.ok(glow.visible && walking > .02 && walking < .5, `${walking}`);
  Object.assign(p, { x: rack.sx, z: rack.sz, fx: 0, fz: -1 }); step(20); assert.equal(p.focus, rack.id); assert.ok(levels[i].w > .85 && levels[3].w < .02); const { start, count } = glow.geometry.drawRange; assert.ok(count > 0 && count < glow.geometry.index.count, "only the rails in reach are drawn"); assert.ok(start > 0);
  const before = levels[i].w; game.update(DT, { ...IDLE, action: true, pressed: true }, IDLE); assert.equal(p.item.k, "suit"); game.render(DT, "play"); assert.ok(levels[i].w > before + .4, "taking a garment flares its rail");
  Object.assign(p, { x: 0, z: 2 }); step(60); assert.equal(glow.visible, false); game.dispose();
});

test("phone HUD clears the stats and both pad edges inside the reduced stage", () => {
  for (const [width, height, rail] of [[390, 844, 76], [360, 780, 76], [844, 390, 46]]) {
    const bottom = height - rail;
    const stick = { top: bottom - 150, height: 132, width: 132, right: 146 };
    const pedals = { top: bottom - 110, height: 52, width: 180, left: width - 194 };
    const { bar, floor, center, gap } = runwayBounds({ width, top: 0, left: 0, bottom }, 74, stick, pedals);
    assert.ok(bar >= 82);
    if (height > width) assert.ok(bottom - floor < Math.min(stick.top, pedals.top));
    else {
      assert.ok(gap > 300);
      assert.ok(center - gap / 2 > stick.right && center + gap / 2 < pedals.left);
    }
  }
});

test("a partial stick walks backstage and holds one runway pose per player", () => {
  const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), options: { coopMode: "local2p" } });
  const s = game.inspect();
  while (s.phase !== "atelier") game.update(DT, IDLE, IDLE);
  assert.deepEqual(game.mapInput({ x: .4, y: .22 }, "touch"), { x: .4, y: .22 });
  while (s.phase !== "catwalk") game.update(DT, IDLE, IDLE);
  const step = (x, y) => game.update(DT,
    game.mapInput({ x, y }, "gamepad", 0), game.mapInput({ x: y, y: x }, "gamepad", 1));
  step(.42, .26);
  const first = s.players.map(p => p.poseAt);
  for (let i = 0; i < 15; i++) step(.38, .4);
  assert.deepEqual(s.players.map(p => p.poseAt), first);
  assert.deepEqual(s.players.map(p => p.dir), [CUE.right, CUE.up]);
  step(.08, .05);
  assert.deepEqual(s.players.map(p => p.dir), [-1, -1]);
  step(-.49, .1);
  assert.deepEqual(s.players.map(p => p.dir), [CUE.left, CUE.down]);
  game.dispose();
});
