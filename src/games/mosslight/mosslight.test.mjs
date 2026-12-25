import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { inspectGlb } from "../../../scripts/pack.mjs";
import * as game from "./index.js";
import { kit, KIND } from "./assets.js";
import { createAudio } from "./audio.js";
import { chapters } from "./chapters.js";
import { ivy } from "./foliage.js";
import { createHud } from "./hud.js";
import { createGuide } from "./guide.js";
import { Batch, random } from "./masonry.js";
import { createMotion } from "./motion.js";
import { meta } from "./meta.js";
import { BODY, HEAD, LIMITS, LINK, STEP, createSimulation, modeOf, reflect } from "./sim.js";

const STAGES = meta.coop.stages.map(s => s.id), IDLE = { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false };
const GLOW = { ...IDLE, alt: true };
const start = (stageId, mode = "online2p", more = {}) => {
  const ends = [], sim = createSimulation({ options: { stageId, mode, ...more }, finish: e => ends.push(e) });
  sim.ends = ends;
  return sim;
};
/** Presses are edges, the same as the arcade's own input layer reports them. */
function thumbs() { let last = IDLE; return now => { const out = { ...IDLE, ...now }; out.pressed = Boolean(out.action && !last.action); out.altPressed = Boolean(out.alt && !last.alt); last = out; return out; }; }
/** Drops a sprite onto the ground at a spot. */
function put(sim, hero, x, z) {
  const h = sim.heroes[hero], o = sim.floorAt(x, z, 99);
  assert.ok(o, `no floor at ${x}, ${z}`);
  Object.assign(h, { x, y: o.y, z, vx: 0, vy: 0, vz: 0, grounded: true, ground: o.id, down: 0, dizzy: 0, launched: 0 });
}
const hold = (sim, seconds, a = IDLE, b = IDLE) => { for (let i = 0; i < seconds * 60; i++) sim.update(STEP, a, b); };
const at = (sim, beat) => { sim.beat = sim.def.beats.findIndex(b => b.id === beat); assert.ok(sim.beat >= 0); };
function playOut(sim, drive, limit = 20_000) { for (let i = 0; i < limit && !sim.finished; i++) sim.update(STEP, ...drive(sim, i)); return sim; }

test("meta carries the co-op contract", () => {
  assert.equal(meta.title, "Mosslight: Two Lanterns");
  assert.equal(game.meta, meta);
  const c = meta.coop;
  assert.deepEqual([c.kind, c.camera, c.triggers, c.onlineLockstep, c.localLabel, c.onlineLabel], ["coop", "dynamic-split", "buttons", true, "2P Local Co-Op", "Play Co-Op Online"]);
  assert.deepEqual(STAGES, ["whispering-grove", "clockwork-aqueduct", "sky-sanctuary"]);
  assert.deepEqual(chapters.map(ch => ch.id), STAGES);
  assert.deepEqual(c.characters.map(ch => ch.id), ["pip", "lumi"]);
  assert.equal(modeOf({ mode: "pvp" }), "online2p"); assert.equal(modeOf({}), "solo"); assert.equal(modeOf({ coopMode: "local2p", mode: "solo" }), "local2p");
  for (const name of ["createGame", "createAsset", "createSimulation", "prepare"]) assert.equal(typeof game[name], "function", name);
});

test("createAsset builds a coloured, exportable diorama without a DOM", async () => {
  assert.equal(typeof document, "undefined");
  const asset = game.createAsset(meta.accent);
  assert.ok(asset instanceof THREE.Group);
  let meshes = 0, triangles = 0;
  const names = new Set();
  asset.traverse(o => {
    names.add(o.name);
    if (!o.isMesh) return;
    const { position, normal, color } = o.geometry.attributes;
    meshes++; triangles += (o.geometry.index?.count ?? position.count) / 3;
    assert.equal(normal.count, position.count); assert.ok(!color || color.count === position.count);
    assert.ok(!o.material.map, "the asset carries its colour in its vertices");
  });
  assert.ok(meshes > 20 && triangles > 8000 && triangles < 60_000, `${meshes} meshes, ${triangles} triangles`);
  for (const part of ["Pip", "Lumi"]) assert.ok([...names].some(n => n.toLowerCase().includes(part.toLowerCase())), part);
  const box = new THREE.Box3().setFromObject(asset).getSize(new THREE.Vector3());
  assert.ok(box.x > 1 && box.y > 1 && box.z > .5);

  const reader = globalThis.FileReader;
  globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then(r => { this.result = r; this.onloadend?.(); }); } readAsDataURL() { throw new Error("no images expected"); } };
  try {
    const glb = Buffer.from(await new GLTFExporter().parseAsync(asset, { binary: true, onlyVisible: true }));
    const seen = await inspectGlb(glb, "mosslight");
    assert.equal(Math.round(seen.triangles), Math.round(triangles));
  } finally { if (!reader) delete globalThis.FileReader; }
});

test("rules use only arithmetic that is identical on every device", () => {
  for (const file of ["sim.js", "chapters.js", "companion.js"]) {
    const code = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
    assert.doesNotMatch(code, /\b(document|window|performance|Date|three)\b|\bMath\.(random|sin|cos|tan|asin|acos|atan2?|pow|exp|log\w*|hypot|cbrt)\b|\*\*/, file);
    const taken = /const \{([^}]+)\} = Math/.exec(code)?.[1] ?? "";
    assert.doesNotMatch(taken, /random|sin|cos|tan|pow|exp|log|hypot|cbrt/, file);
  }
});

test("two devices stay bit-exact through every chapter", () => {
  for (const stage of STAGES) for (const pads of ["bots", "wild"]) {
    const a = start(stage), b = start(stage), one = thumbs(), two = thumbs();
    let seed = 7;
    const dice = () => (seed = Math.imul(seed, 48271) & 0x7fffffff) / 0x7fffffff;
    let wild = [IDLE, IDLE];
    for (let i = 0; i < 6000 && !a.finished; i++) {
      if (i % 11 === 0) wild = [0, 1].map(() => ({ x: Math.round(dice() * 2 - 1), y: Math.round(dice() * 2.4 - .9), action: dice() < .3, alt: dice() < .35 }));
      const bots = pads === "bots" || dice() < .5;
      const p1 = one(bots ? a.botPolicy(0) : wild[0]), p2 = two(bots ? a.botPolicy(1) : wild[1]);
      // Device B plans for itself too, so its private planner state matches.
      if (bots) { b.botPolicy(0); b.botPolicy(1); }
      a.update(STEP, p1, p2);
      b.update(1 / 144, JSON.parse(JSON.stringify(p1)), JSON.parse(JSON.stringify(p2))); // the frame rate must not matter
      if (i % 20 === 0 || a.finished) assert.equal(a.digest(), b.digest(), `${stage}, ${pads}, tick ${i}`);
    }
    assert.equal(a.digest(), b.digest());
    if (pads === "bots") { assert.ok(a.finished, stage); assert.deepEqual(a.ends, b.ends); }
  }
});

test("a friend who drops out is played by the companion, in step on both devices", () => {
  const a = start(STAGES[0]), b = start(STAGES[0]);
  for (const s of [a, b]) playOut(s, (sim, i) => [i < 400 ? { ...IDLE, y: 1, x: .2 } : null, null]);
  assert.ok(a.finished); assert.equal(a.digest(), b.digest()); assert.equal(a.ends[0].score, b.ends[0].score);
});

test("reset replays the same run", () => {
  const s = start(STAGES[2]);
  const run = () => { playOut(s, sim => [sim.botPolicy(0), sim.botPolicy(1)], 3500); return s.digest(); };
  const first = run(); s.reset(); assert.equal(s.tick, 0); assert.equal(run(), first);
});

test("grove: the drawbridge needs a sprite on both plates", () => {
  const s = start(STAGES[0]);
  put(s, 0, -4.6, -20); put(s, 1, 0, -17); hold(s, 2);
  assert.ok(s.dev.plateL.on && !s.dev.plateR.on && !s.dev.chains.on); assert.ok(!s.byId.draw.on);
  put(s, 1, 4.6, -20); hold(s, 2.5);
  assert.ok(s.dev.chains.on && s.byId.draw.on && !s.byId.leaf.on, "bridge down, gate open");
  put(s, 0, 0, -17); hold(s, 1);
  assert.ok(s.dev.chains.on, "an opened bridge stays open");
});

test("grove: only Pip charges sun crystals, only Lumi grows vines", () => {
  const s = start(STAGES[0]);
  put(s, 0, -5, -37.6); put(s, 1, 5, -58.4); hold(s, 2, GLOW, GLOW);
  assert.ok(!s.dev.lotus.on && !s.dev.sunseed.on, "wrong sprites, no light");
  put(s, 0, 5, -58.4); put(s, 1, -5, -37.6); hold(s, .3, GLOW, GLOW);
  assert.ok(s.dev.sunseed.v > 0 && !s.dev.sunseed.on, "a crystal takes time to charge");
  hold(s, 1.8, GLOW, GLOW);
  assert.ok(s.dev.lotus.on && s.byId.vine.on, "vine bridge grown");
  assert.ok(s.dev.sunseed.on);
  const z = s.byId.ferry.z; hold(s, 3, IDLE, IDLE);
  assert.ok(s.byId.ferry.z < z - 1, "the charged crystal drives the sun-lift");
  assert.ok(!s.dev.lotus.on && !s.byId.vine.on, "vines rest when the glow stops");
  assert.ok(s.dev.sunseed.on, "the crystal keeps its charge");
});

test("grove: lilies rise, brambles burn, and the seal answers only a Harmony Link", () => {
  const s = start(STAGES[0]);
  assert.ok(!s.byId.pad1.on && s.byId.bramble.on);
  put(s, 0, 3.9, -60.1); put(s, 1, -3.6, -60.1); hold(s, 4, GLOW, GLOW);
  assert.ok(s.byId.pad1.on && s.byId.pad4.on && !s.byId.bramble.on);
  put(s, 0, -1.6, -85.4); put(s, 1, 1.6, -85.4); hold(s, 3, GLOW, IDLE);
  assert.ok(!s.link.on && !s.dev.seal.on, "one voice is not enough");
  hold(s, 2, GLOW, GLOW);
  assert.ok(s.link.on && s.dev.seal.on); hold(s, 1.5); assert.ok(!s.byId.moondoor.on);
  put(s, 0, 0, -84); put(s, 1, 0, 3); hold(s, .5, GLOW, GLOW);
  assert.ok(!s.link.on && s.link.gap > LINK, "the ribbon has a length");
});

test("aqueduct: both wheels must run at once", () => {
  const s = start(STAGES[1]);
  put(s, 1, -6.4, -1.7); put(s, 0, 0, 2); hold(s, 2, IDLE, GLOW);
  assert.ok(s.dev.wheelbud.on && !s.dev.works.on);
  hold(s, 8); assert.ok(!s.dev.wheelbud.on, "the wheel winds down alone");
  put(s, 0, 6.4, -1.7); hold(s, 2, GLOW, GLOW);
  assert.ok(s.dev.works.on);
  const y = s.byId.liftA.y; hold(s, 2); assert.notEqual(s.byId.liftA.y, y);
});

test("aqueduct: the seesaw throws a friend up to the winch terrace", () => {
  const s = start(STAGES[1]);
  put(s, 1, -2.6, -21.5); hold(s, .5);
  assert.equal(s.heroes[1].ground, "panA"); assert.ok(s.dev.seesaw.tilt < 0);
  Object.assign(s.heroes[0], { x: 2.6, y: 8, z: -21.5, vy: 0, grounded: false, ground: "" });
  let threw = false, top = 0;
  for (let i = 0; i < 240; i++) { s.update(STEP, IDLE, IDLE); threw ||= s.events.some(e => e.kind === "launch" && e.hero === 1); top = Math.max(top, s.heroes[1].y); if (threw && s.heroes[1].grounded) break; }
  assert.ok(threw && top > 9.2, `rose to ${top}`);
  assert.equal(s.heroes[1].ground, "upper", "and landed on the terrace above");
});

test("aqueduct: mirrors bend, and both beams together open the sluice", () => {
  assert.deepEqual(reflect(1, [0, -1]), [1, 0]); assert.deepEqual(reflect(3, [0, -1]), [-1, 0]); assert.equal(reflect(0, [0, -1]), null);
  const s = start(STAGES[1]);
  put(s, 0, -6.5, -33.4); put(s, 1, 6.5, -33.4); hold(s, 1.5, GLOW, GLOW);
  assert.ok(!s.dev.eyeS.on && !s.dev.eyeM.on, "the mirrors start out of true");
  assert.equal(s.beams.length, 2);
  // Lumi turns each mirror by hand until it is true. Pip cannot.
  hold(s, 9.5); assert.equal(s.beams.length, 0, "the lamps fade while the mirrors are set");
  const m1 = s.dev.m1.state; put(s, 0, -5.2, -40.2); hold(s, .2); hold(s, .1, GLOW); assert.equal(s.dev.m1.state, m1);
  for (const [id, x, z, want] of [["m1", -5.2, -40.2, 1], ["m2", -2.2, -39.2, 1], ["m3", 5.2, -45.2, 3], ["m4", 2.2, -44.2, 3]])
    for (let n = 0; s.dev[id].state !== want; n++) { assert.ok(n < 4, id); put(s, 1, x, z); hold(s, .25); hold(s, .1, IDLE, GLOW); }
  put(s, 0, -6.5, -33.4); put(s, 1, 6.5, -33.4); hold(s, 2, GLOW, IDLE);
  assert.ok(s.dev.eyeS.on && !s.dev.eyeM.on && !s.dev.prism.on, "one beam wakes one eye");
  hold(s, 2, GLOW, GLOW);
  assert.ok(s.dev.eyeS.on && s.dev.eyeM.on && s.dev.prism.on); hold(s, 2); assert.ok(!s.byId.sluice.on);
});

test("aqueduct: the barge waits for both, then rides the flood", () => {
  const s = start(STAGES[1]);
  put(s, 0, 1.2, -57.2); hold(s, 2); assert.ok(!s.dev.crew.on);
  put(s, 1, -1.2, -57.2); hold(s, 14);
  assert.ok(s.byId.barge.z < -92); assert.equal(s.heroes[0].ground, "barge"); assert.equal(s.heroes[1].ground, "barge");
});

test("sanctuary: a ribbon through the crystal draws a bridge of light", () => {
  const s = start(STAGES[2]);
  put(s, 0, -4.8, -9); put(s, 1, -3.4, -9); hold(s, 3, GLOW, GLOW);
  assert.ok(s.link.on && !s.dev.relay1.on, "the ribbon must touch the crystal");
  put(s, 1, 4.8, -9); hold(s, 2.5, GLOW, GLOW);
  assert.ok(s.dev.relay1.on && s.byId.ray1.on);
});

test("sanctuary: warm hands, three dreams and the last line wake the Guardian", () => {
  const s = start(STAGES[2]);
  at(s, "heart"); put(s, 0, -6, -78); put(s, 1, 4.5, -78);
  at(s, "hands"); put(s, 0, -5, -84.6); put(s, 1, 5, -84.6);
  hold(s, 4, GLOW, GLOW); assert.ok(s.dev.hands.on); assert.equal(s.def.beats[s.beat].id, "heart");
  // Dreams only answer a ribbon; follow each one from both sides.
  for (const id of ["shard1", "shard2", "shard3"]) for (let i = 0; i < 400 && !s.dev[id].on; i++) { const d = s.dev[id]; s.rings.length = 0; put(s, 0, d.x - 3, d.z); put(s, 1, d.x + 3, d.z); s.update(STEP, GLOW, GLOW); }
  hold(s, .5); assert.ok(s.dev.heart.on); assert.equal(s.def.beats[s.beat].id, "harmony");
  put(s, 0, -3, -84.5); put(s, 1, 0, -80); s.rings.length = 0; hold(s, 5, GLOW, GLOW);
  assert.ok(!s.dev.awake.on, "both seals must be held");
  put(s, 0, -3, -84.5); put(s, 1, 3, -84.5); hold(s, 2, GLOW, GLOW); assert.ok(!s.dev.awake.on && s.dev.awake.v > .3);
  hold(s, 3, GLOW, GLOW); assert.ok(s.dev.awake.on); assert.equal(s.phase, "outro");
});

test("sanctuary: a snore bumps whoever stands in it, and a hop clears it", () => {
  const bump = hop => {
    const s = start(STAGES[2]); at(s, "hands"); put(s, 0, 0, -76); put(s, 1, 0, -70); s.rings.push({ r: 14, id: 99 });
    let hit = false;
    for (let i = 0; i < 60; i++) { const near = 16 - s.rings[0].r < 1.1, now = hop && near; s.update(STEP, { ...IDLE, action: now, pressed: now && s.heroes[0].grounded }, IDLE); hit ||= s.events.some(e => e.kind === "bump" && e.hero === 0); }
    return hit;
  };
  assert.equal(bump(false), true); assert.equal(bump(true), false);
});

test("movement: coyote hops, flutter and bubbles", () => {
  const s = start(STAGES[0]), jump = { ...IDLE, action: true, pressed: true };
  put(s, 0, 6.3, 1.5);
  const rise = (second) => { const q = start(STAGES[0]); let top = 0; q.update(STEP, jump, IDLE); for (let i = 0; i < 70; i++) { q.update(STEP, second && i === 20 ? jump : { ...IDLE, action: true }, IDLE); top = Math.max(top, q.heroes[0].y); } return top; };
  assert.ok(rise(false) > 1.4); assert.ok(rise(true) > rise(false) + .4, "the flutter adds height");
  // Walk off the edge and press a few ticks late: it still counts.
  let fell = 0; while (s.heroes[0].grounded && fell++ < 60) s.update(STEP, { ...IDLE, x: 1 }, IDLE);
  assert.ok(!s.heroes[0].grounded); hold(s, 3 / 60, { ...IDLE, x: 1 }); s.update(STEP, { ...jump, x: 1 }, IDLE);
  assert.ok(s.events.some(e => e.kind === "hop") && s.heroes[0].vy > 8);
  // Falling in costs a moment, never the run.
  hold(s, 3, { ...IDLE, x: 1 }); assert.ok(s.stumbles >= 1); hold(s, 2); assert.ok(s.heroes[0].grounded && !s.heroes[0].down);
});

// -- bodies, springs, relics and calls --------------------------------------
const gap = s => Math.hypot(s.heroes[0].x - s.heroes[1].x, s.heroes[0].z - s.heroes[1].z);
const clipped = s => gap(s) < BODY - .12 && Math.abs(s.heroes[0].y - s.heroes[1].y) < HEAD - .3;
const toward = (h, x, z, more) => { const dx = x - h.x, dz = z - h.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / .5) / d; return { ...IDLE, x: dx * k, y: -dz * k, ...more }; };
/** One friend stands at a spot, the other starts `side` metres away and hops over. Returns the greatest height. */
function hopOver(s, hero, x, z, floor, { side = 1.8, hold: held = true, ticks = 150, friend = true, flutter = 0, step = () => {} } = {}) {
  const h = s.heroes[hero], m = s.heroes[1 - hero], press = thumbs();
  const stand = (o, at) => { const f = s.floorAt(at, z, floor + .2); assert.ok(f, `floor at ${at}, ${z}`); Object.assign(o, { x: at, y: f.y, z, vx: 0, vy: 0, vz: 0, grounded: true, ground: f.id, down: 0, springs: 0 }); };
  stand(h, x + side); if (friend) stand(m, x);
  let top = 0;
  for (let i = 0; i < ticks; i++) {
    const mine = press({ ...toward(h, x, z), action: i >= 2 && (held || i < 6) && i !== flutter + 1 });
    s.update(STEP, hero ? IDLE : mine, hero ? mine : IDLE);
    top = Math.max(top, h.y - floor); step(i);
  }
  return top;
}

test("bodies: Pip and Lumi ease apart and never stand in one another", () => {
  // Dropped into one another, they part smoothly, without a jolt.
  const s = start(STAGES[0]);
  put(s, 0, 0, -19); put(s, 1, .1, -19);
  let last = gap(s), jump = 0;
  for (let i = 0; i < 60; i++) { s.update(STEP, IDLE, IDLE); jump = Math.max(jump, gap(s) - last); assert.ok(gap(s) >= last - 1e-9); last = gap(s); }
  assert.ok(last > BODY - .02, `parted to ${last}`); assert.ok(jump < .5, `largest step ${jump}`);
  // Walking at each other, from many sides, or both at one spot.
  for (let k = 0; k < 12; k++) {
    const sim = start(STAGES[0]), a = k / 12 * Math.PI * 2, x = Math.cos(a) * 2.4, z = Math.sin(a) * 2.4;
    put(sim, 0, x, -19.5 + z); put(sim, 1, -x, -19.5 - z);
    for (let i = 0; i < 240; i++) {
      const to = k % 2 ? [[0, -19.5], [0, -19.5]] : [[-x, -19.5 - z], [x, -19.5 + z]];
      sim.update(STEP, toward(sim.heroes[0], ...to[0]), toward(sim.heroes[1], ...to[1]));
      assert.ok(!clipped(sim), `angle ${k}, tick ${i}: ${gap(sim)}`);
    }
    if (!(k % 2)) for (const [i, w] of [[0, -1], [1, 1]]) assert.ok(Math.hypot(sim.heroes[i].x - w * x, sim.heroes[i].z + 19.5 - w * z) < .6, "each gets past the other");
  }
});

test("bodies: a friend is never pushed off a ledge or into a wall", () => {
  const s = start(STAGES[0]);
  put(s, 1, 6.7, -17); put(s, 0, 4, -17);
  for (let i = 0; i < 240; i++) { s.update(STEP, { ...IDLE, x: 1 }, IDLE); assert.ok(!clipped(s), `tick ${i}`); assert.ok(s.heroes[1].grounded, `Lumi was pushed off at tick ${i}`); }
  assert.ok(s.heroes[1].x < 7.3);
  const w = start(STAGES[0]);
  put(w, 1, -4.5, -33.2); put(w, 0, -4.5, -35);
  for (let i = 0; i < 240; i++) w.update(STEP, { ...IDLE, y: -1 }, IDLE);
  assert.ok(w.heroes[1].z < -33 + .12 && w.heroes[0].z < -33 + .12, "neither is inside the keep wall");
});

test("bodies: bots cross every chapter without clipping", () => {
  for (const stage of STAGES) {
    const s = start(stage), one = thumbs(), two = thumbs();
    let deep = 0, run = 0;
    playOut(s, sim => { run = clipped(sim) && !sim.heroes.some(h => h.down || h.launched) ? run + 1 : 0; deep = Math.max(deep, run); return [one(sim.botPolicy(0)), two(sim.botPolicy(1))]; });
    assert.ok(deep <= 6, `${stage}: overlapped for ${deep} ticks`);
  }
});

test("spring: a friend's head throws you higher than any hop, for both sprites", () => {
  for (const hero of [0, 1]) {
    const alone = hopOver(start(STAGES[0]), hero, 0, -19, .6, { friend: false, flutter: 22 });
    const seen = [], s = start(STAGES[0]);
    const top = hopOver(s, hero, 0, -19, .6, { step: () => seen.push(...s.events.filter(e => e.kind === "spring")) });
    assert.ok(s.springs >= 1); assert.equal(seen[0].hero, hero); assert.equal(seen[0].mate, 1 - hero); assert.equal(seen[0].combo, 1);
    assert.ok(alone < 3 && top > alone + 1, `spring ${top}, hop and flutter ${alone}`);
    assert.ok(Math.abs(s.heroes[1 - hero].y - .6) < 1e-9, "the friend below stays on the ground");
  }
});

test("spring: holding Hop goes again and rises in pitch, letting go slides off", () => {
  const combos = [], s = start(STAGES[0]);
  hopOver(s, 0, 0, -19, .6, { ticks: 260, step: () => combos.push(...s.events.filter(e => e.kind === "spring").map(e => e.combo)) });
  assert.ok(combos.length >= 3); assert.deepEqual(combos.slice(0, 3), [1, 2, 3]);
  const off = start(STAGES[0]);
  hopOver(off, 0, 0, -19, .6, { hold: false, ticks: 240 });
  assert.equal(off.springs, 1); assert.ok(off.heroes[0].grounded && !clipped(off), "down beside the friend");
});

test("spring: no door or keep wall can be cleared from a friend's head", () => {
  for (const x of [0, -4.6]) {
    const s = start(STAGES[0]), h = s.heroes[0], press = thumbs();
    put(s, 1, x, -24.5); put(s, 0, x, -22.8);
    for (let i = 0; i < 400; i++) { s.update(STEP, press({ ...(h.springs ? { ...IDLE, y: 1 } : toward(h, x, -24.5)), action: i > 2 && i % 40 !== 0 }), IDLE); assert.ok(h.z > -32.6, `over the gate at ${h.z}`); }
  }
});

test("relics: three to a chapter, the high ones need a friend's head", () => {
  for (const [i, stage] of STAGES.entries()) {
    const def = chapters[i];
    assert.equal(def.relics.length, 3, stage);
    for (const [k, r] of def.relics.entries()) {
      if (r.stand === undefined) continue;
      for (const flutter of [0, 14, 24]) { const s = start(stage); hopOver(s, 0, r.x, r.z, r.stand, { friend: false, flutter }); assert.equal(s.relics[k].got, 0, `${stage} ${k}: alone`); }
      for (const hero of [0, 1]) {
        const s = start(stage), before = s.score, seen = [];
        hopOver(s, hero, r.x, r.z, r.stand, { step: () => seen.push(...s.events.filter(e => e.kind === "relic")) });
        assert.equal(s.relics[k].got, hero + 1, `${stage} ${k}: off a friend`);
        assert.equal(seen.length, 1); assert.deepEqual([seen[0].hero, seen[0].index, seen[0].count], [hero, k, 1]);
        assert.equal(s.gold, 1); assert.equal(s.inspect().relics, 1); assert.ok(s.score - before >= 300 && (s.score - before - 300) % 40 === 0);
      }
    }
  }
});

test("relics: the other five hang within a hop of ground the story leads to", () => {
  const reach = (stage, k, solid, prepare, tries) => tries.some(([x, z, second]) => {
    const s = start(stage), o = s.byId[solid], h = s.heroes[0], r = s.relics[k], press = thumbs();
    prepare?.(s, o); s.heroes[1].down = 9999;
    Object.assign(h, { x: o.x + x, y: o.y, z: o.z + z, vx: 0, vy: 0, vz: 0, grounded: true, ground: solid, down: 0 });
    for (let i = 0; i < 90 && !r.got; i++) s.update(STEP, press({ ...toward(h, r.x, r.z), action: i >= 2 && i !== second - 1 }), IDLE);
    return r.got && !h.down;
  });
  const ride = (id, ready) => (s, o) => { for (let i = 0; i < 2000 && !ready(o); i++) { Object.assign(s.dev[id], { on: true, v: 1, timer: 99, lit: true }); for (const h of s.heroes) h.down = 9; s.update(STEP, IDLE, IDLE); } };
  const spread = (w, d) => [-1, 0, 1].flatMap(a => [-1, 0, 1].flatMap(b => [0, 16, 24, 30].map(f => [a * w, b * d, f])));
  assert.ok(reach(STAGES[0], 1, "ferry", ride("sunseed", o => o.z < -47.5), spread(1.3, 1.3)), "from the sun-lift");
  assert.ok(reach(STAGES[0], 2, "garden", null, spread(6.5, 2)), "in the moon garden");
  assert.ok(reach(STAGES[1], 0, "liftA", ride("works", o => o.y > 3.8), spread(1.4, 1.4)), "between the lifts");
  assert.ok(reach(STAGES[1], 2, "barge", (s, o) => { s.dev.crew.on = true; o.t = .5; s.update(STEP, IDLE, IDLE); }, spread(1.6, 1.6)), "from the leaf barge");
  assert.ok(reach(STAGES[2], 0, "isletL", null, spread(1.4, 1.4)), "off the first islet");
  assert.ok(reach(STAGES[2], 1, "ray2", (s, o) => { s.dev.relay2.on = true; o.on = true; o.t = 1; }, spread(1, 3)), "above the bridge of light");
});

test("solo: Glow under a high relic and the companion comes to lend its head", () => {
  for (const [stage, k, beat] of [[STAGES[0], 0, 1], [STAGES[1], 1, 2], [STAGES[2], 2, 3]]) {
    const s = start(stage, "solo"), r = s.relics[k], [me, friend] = s.heroes, press = thumbs();
    s.beat = beat;
    for (const [h, x, z] of [[me, r.x + 1.8, r.z], [friend, r.x + 4, r.z + 1.5]]) { const o = s.floorAt(x, z, r.stand + .2); Object.assign(h, { x, y: o.y, z, vx: 0, vz: 0, grounded: true, ground: o.id }); }
    for (let i = 0; i < 180 && Math.hypot(friend.x - r.x, friend.z - r.z) > .35; i++) s.update(STEP, press(GLOW));
    assert.ok(Math.hypot(friend.x - r.x, friend.z - r.z) <= .35, stage + ": the companion comes");
    for (let i = 0; i < 100 && !r.got; i++) s.update(STEP, press(toward(me, r.x, r.z, { action: i > 1 })));
    assert.equal(r.got, 1, stage);
  }
});

test("calls: whoever waits at a shared gate calls the friend to the other place", () => {
  const s = start(STAGES[0]), pings = [], run = (n, a = IDLE) => { for (let i = 0; i < n; i++) { s.update(STEP, a, IDLE); pings.push(...s.events.filter(e => e.kind === "ping")); } };
  at(s, "drawbridge"); put(s, 0, -4.6, -20); put(s, 1, 0, -17);
  run(10); assert.equal(s.inspect().call, 2, "Lumi is needed"); assert.deepEqual([s.call.x, s.call.z], [4.6, -20]); assert.equal(pings.length, 0, "no chime at first");
  run(60); assert.equal(pings.length, 1); assert.deepEqual([pings[0].hero, pings[0].by], [1, 0]);
  run(120); assert.equal(pings.length, 1, "it does not nag");
  run(1, { ...GLOW, altPressed: true }); assert.equal(pings.length, 2, "Glow repeats it");
  put(s, 1, 4.6, -20); run(2); assert.equal(s.inspect().call, 0, "answered");
  // The other way round, and a crystal only one of them can wake.
  const o = start(STAGES[0]); at(o, "drawbridge"); put(o, 1, 4.6, -20); put(o, 0, 0, -17); hold(o, .2);
  assert.equal(o.inspect().call, 1); assert.ok(Math.abs(o.call.x + 4.6) < .1);
  const v = start(STAGES[0]); at(v, "ravine"); put(v, 0, -5, -40.4); put(v, 1, 4, -36); hold(v, .5);
  assert.equal(v.inspect().call, 2, "only Lumi grows the vine"); assert.ok(v.call.x < 0);
});

test("two devices stay bit-exact through springs, shoves, relics and calls", () => {
  for (const [stage, k, beat] of [[STAGES[0], 0, 1], [STAGES[1], 1, 2], [STAGES[2], 2, 3]]) {
    const a = start(stage), b = start(stage), one = thumbs(), two = thumbs(), r = chapters[STAGES.indexOf(stage)].relics[k];
    let seed = 11, wild = [IDLE, IDLE], pings = 0, met = 0;
    const dice = () => (seed = Math.imul(seed, 48271) & 0x7fffffff) / 0x7fffffff;
    for (const s of [a, b]) { s.beat = beat; for (const [h, x] of [[s.heroes[0], r.x], [s.heroes[1], r.x + 2]]) { const o = s.floorAt(x, r.z, r.stand + .2); Object.assign(h, { x, y: o.y, z: r.z, grounded: true, ground: o.id }); } }
    for (let i = 0; i < 2400; i++) {
      if (i % 17 === 0) wild = [0, 1].map(() => ({ ...IDLE, action: dice() < .6, alt: dice() < .3 }));
      const stay = Math.floor(i / 300) % 2, [p, l] = a.heroes, mix = (h, m, still, w) => ({ ...(still ? toward(h, r.x, r.z) : toward(h, m.x, m.z)), action: !still && w.action, alt: w.alt });
      const pads = [one(mix(p, l, !stay, wild[0])), two(mix(l, p, stay, wild[1]))];
      a.update(STEP, ...pads); b.update(1 / 120, ...JSON.parse(JSON.stringify(pads)));
      pings += a.events.filter(e => e.kind === "ping").length; if (gap(a) < BODY + .05) met++;
      assert.equal(a.digest(), b.digest(), `${stage}, tick ${i}`); assert.deepEqual(a.events, b.events);
    }
    assert.ok(a.springs > 2 && a.gold >= 1 && met > 20, `${stage}: ${a.springs} springs, ${a.gold} relics, ${met} touches`);
  }
});

test("the guide lights the way without extra draws, and only while it is needed", () => {
  const seen = { halo: 0, wave: 0 }, fx = { halo(...v) { seen.halo++; assert.ok(v.slice(0, 4).every(Number.isFinite)); }, wave(...v) { seen.wave++; assert.ok(v.slice(0, 4).every(Number.isFinite)); } };
  const guide = createGuide(fx), heroes = [{ x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }], call = { id: "a", hero: 1, x: 0, y: 0, z: 4 };
  guide.update(null, heroes, STEP, 0); assert.deepEqual(seen, { halo: 0, wave: 0 });
  for (let i = 0; i < 60; i++) guide.update(call, heroes, STEP, i * STEP);
  assert.equal(guide.power, 1);
  seen.halo = seen.wave = 0; guide.update(call, heroes, STEP, 1); assert.ok(seen.halo <= 17 && seen.halo > 8 && seen.wave <= 5 && seen.wave > 2);
  for (let i = 0; i < 60; i++) guide.update(null, heroes, STEP, 1 + i * STEP);
  assert.equal(guide.power, 0);
});

test("the raised drawbridge has an underside", () => {
  const faces = under => { const b = new Batch(0); b.block(0, 0, 0, 4, .3, .7, { random: random(3), tint: [.5, .4, .3], under }); const c = b.chunk(0); let down = 0; for (let i = 0; i < c.idx.length; i += 3) if ([0, 1, 2].every(k => c.nor[c.idx[i + k] * 3 + 1] < -.9)) down++; return { down, verts: c.pos.length / 3 }; };
  assert.equal(faces(undefined).down, 0); assert.equal(faces(1).down, 2); assert.equal(faces(1).verts - faces(undefined).verts, 4);
});

test("scoring: lanterns, fireflies, memories, speed and a clean run", () => {
  for (const stage of STAGES) {
    const s = start(stage), one = thumbs(), two = thumbs();
    let flies = 0, stones = 0, lanterns = 0;
    playOut(s, sim => { for (const e of sim.events) { if (e.kind === "firefly") flies++; if (e.kind === "memory") stones++; if (e.kind === "beat") lanterns++; } return [one(sim.botPolicy(0)), two(sim.botPolicy(1))]; });
    assert.equal(s.ends.length, 1, stage);
    const end = s.ends[0], beats = s.def.beats.length;
    assert.equal(lanterns, beats); assert.equal(s.caught, flies); assert.equal(s.found, stones);
    assert.ok(end.score >= beats * 500 + flies * 40 + stones * 200 + 1500, `${stage} ${end.score}`);
    assert.ok(end.score <= beats * 800 + s.total * 40 + 600 + 900 + 1500 + 2100 + 500);
    assert.deepEqual(end.scores, [end.score, end.score], "co-op shares one score");
    const st = s.status(); assert.equal(st.progress, 1); assert.equal(st.primary, `${flies} / ${s.def.fireflies.length}`); assert.equal(st.secondary, `${beats} / ${beats}`);
  }
});

test("local two-player runs on through all three chapters", () => {
  const s = start(STAGES[0], "local2p"), one = thumbs(), two = thumbs(), seen = new Set();
  playOut(s, sim => { seen.add(sim.def.id); return [one(sim.botPolicy(0)), two(sim.botPolicy(1))]; }, 40_000);
  assert.deepEqual([...seen], STAGES); assert.ok(s.finished); assert.match(s.ends[0].title, /valley glows/);
});

test("solo: the companion solves its half of every gate", () => {
  for (const stage of STAGES) for (const character of ["pip", "lumi"]) for (const difficulty of ["relaxed", "expert"]) {
    const s = start(stage, "solo", { character, difficulty }), pad = thumbs();
    playOut(s, sim => [pad(sim.botPolicy(0))]);
    assert.equal(s.beat, s.def.beats.length, `${stage} as ${character}, ${difficulty}: stuck at ${s.def.beats[s.beat]?.id}`);
    assert.ok(s.tick < 9000, `${stage} as ${character} took ${s.tick}`);
  }
});

test("solo: a slow or wandering player never strands the companion", () => {
  for (const stage of STAGES) {
    const s = start(stage, "solo"), pad = thumbs();
    playOut(s, (sim, i) => {
      // Half the time stand still or walk off somewhere, half the time play.
      const mood = Math.floor(i / 260) % 4;
      return [pad(mood === 1 ? IDLE : mood === 3 ? { ...IDLE, x: i % 520 < 260 ? 1 : -1, y: -.3, action: i % 40 < 10 } : sim.botPolicy(0))];
    });
    assert.equal(s.beat, s.def.beats.length, `${stage}: stuck at ${s.def.beats[s.beat]?.id}`);
  }
});

test("solo: hop and glow together trade places", () => {
  const s = start(STAGES[0], "solo");
  assert.equal(s.active, 0); hold(s, 1);
  s.update(STEP, { ...IDLE, action: true, alt: true, pressed: true, altPressed: true });
  assert.equal(s.active, 1); const z = s.heroes[1].z; hold(s, .5, { ...IDLE, y: 1 }); assert.ok(s.heroes[1].z < z - 1);
});

test("a run always ends inside the arcade's replay and room limits", () => {
  assert.ok(LIMITS.solo < 14_400 && LIMITS.online2p < 18_000);
  for (const mode of ["solo", "online2p"]) {
    const s = start(STAGES[0], mode); hold(s, LIMITS[mode] / 60 + 1);
    assert.equal(s.ends.length, 1); assert.equal(s.tick, LIMITS[mode]); assert.match(s.ends[0].title, /rest/);
  }
});

test("every chapter tells its story and always has a hint", () => {
  for (const ch of chapters) {
    assert.equal(ch.memories.length, 3); assert.ok(ch.fireflies.length > 15);
    for (const b of ch.beats) { assert.ok(b.story.length && b.hint.length && b.name); for (const t of [...b.story, ...b.hint]) assert.ok(t.length < 110, t); }
  }
});

test("the painted kit covers every piece, with stand-ins for offline play", () => {
  for (const [name, p] of Object.entries(kit())) { assert.ok(p.index.length >= 3 && p.pos.length === p.nor.length && p.kind in KIND, name); }
  const dir = new URL("../../../public/mosslight/", import.meta.url);
  const files = [...readdirSync(dir), ...readdirSync(new URL("tex/", dir)).map(f => "tex/" + f)].filter(f => f !== "tex");
  for (const f of files) assert.match(f, /^(?:tex\/)?[a-z0-9_]{1,40}\.(webp|hdr|glb)$/);
  const size = files.reduce((n, f) => n + statSync(new URL(f, dir)).size, 0);
  assert.ok(size > 1e6 && size < 8e6, `${size} bytes`);
  const loader = readFileSync(new URL("assets.js", import.meta.url), "utf8");
  assert.match(loader, /art\.model\("props"\)/, "the loader asks for props.glb");
  const glb = readFileSync(new URL("props.glb", dir)), json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  for (const [prefix, limit] of [["rock", 140], ["stump", 550], ["bust", 1100]]) {
    const meshes = json.meshes.filter(m => m.name.startsWith(prefix));
    assert.ok(meshes.length, prefix);
    for (const mesh of meshes) {
      const triangles = mesh.primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
      assert.ok(triangles <= limit, mesh.name + " has " + triangles + " triangles");
    }
  }
  const baked = new Set(Object.keys(json.scenes[0].extras.pivots));
  for (const name of Object.keys(kit())) assert.ok(baked.has(name), `${name} is missing from props.glb`);
});

test("sound and words stay silent where there is no browser", () => {
  const sim = start(STAGES[0]), audio = createAudio({ audible: () => true }), hud = createHud({ canvas: {}, mode: "solo" });
  audio.event({ kind: "hop", hero: 0 }); audio.frame({ state: "play", sim }); assert.equal(audio.live, false); audio.dispose();
  hud.event({ kind: "beat" }, sim); hud.render({}); hud.reset(sim); hud.dispose();
});

test("credits name every third-party source and publish no private path", () => {
  const read = f => readFileSync(new URL(f, import.meta.url), "utf8"), credits = read("CREDITS.md");
  const used = [...(readFileSync(new URL("../../../scripts/mosslight/textures.mjs", import.meta.url), "utf8") + readFileSync(new URL("../../../scripts/mosslight/models.mjs", import.meta.url), "utf8")).matchAll(/"([a-z]+(?:_[a-z0-9]+)+)"/g)].map(m => m[1]);
  assert.ok(used.length >= 13);
  for (const id of new Set(used)) if (id !== "nor_gl") assert.ok(credits.includes("https://polyhaven.com/a/" + id), id);
  for (const dir of ["./", "../../../scripts/mosslight/"]) for (const f of readdirSync(new URL(dir, import.meta.url))) if (/\.(m?js|md|py|sh|html)$/.test(f)) assert.doesNotMatch(read(dir + f), /\/(?:home|Users)\/[a-z]/, f);
  assert.ok(existsSync(new URL("README.md", import.meta.url)));
});

test("alpha samples fixed ticks for both heroes, link, pan, lift, seesaw, wheel and Guardian", () => {
  const s = start(STAGES[1]), motion = createMotion(s);
  const digest = s.digest();
  motion.remember();
  s.heroes[0].x += .4; s.heroes[1].z -= .2;
  s.byId.liftA.y += .4; s.byId.panB.y += .2; s.dev.seesaw.tilt = 0;
  s.link.v = .6; s.dev.works.on = true;
  motion.advance();
  const end = s.digest();
  const read = t => {
    const p = motion.sample(t);
    return [p.heroes[0].x, p.heroes[1].z, p.solids.liftA.y, p.solids.panB.y,
      p.devices.seesaw.tilt, p.link, p.wheel, p.gear];
  };
  const a = read(0), b = read(1), middle = read(.5);
  for (let i = 0; i < a.length; i++) {
    assert.notEqual(a[i], b[i]);
    assert.ok(Math.abs(middle[i] - (a[i] + b[i]) / 2) < 1e-10);
  }
  assert.notEqual(digest, end); assert.equal(s.digest(), end);
  motion.remember(); s.heroes[0].x += 10; motion.advance();
  assert.equal(motion.sample(0).heroes[0].x, s.heroes[0].x, "respawns cut instead of sliding through walls");
  const sky = start(STAGES[2]), giant = createMotion(sky);
  giant.remember(); sky.dev.awake.on = true; sky.beat = 5; giant.advance();
  const awake = giant.sample(1).wake, half = giant.sample(.5);
  assert.equal(half.wake, awake / 2); assert.equal(half.clock, STEP / 2);
  assert.ok(half.breath > 0 && half.warm > 0);
  sky.reset(); giant.reset(); assert.equal(giant.sample(.5).wake, 0);
});

test("stage, character, partner, difficulty and mode aliases share one slot order", () => {
  const s = createSimulation({ options: { stage: STAGES[1], partner: "pip", difficulty: "expert", coopMode: "local2p" } });
  assert.equal(s.chapter, 1); assert.equal(s.active, 1); assert.equal(s.difficulty, "expert");
  const x = s.heroes[1].x;
  hold(s, .2, { ...IDLE, x: 1 });
  assert.ok(s.heroes[1].x > x);
  assert.equal(s.heroes[0].vx, 0);
  const a = start(STAGES[2], "pvp", { stage: STAGES[1], localSlot: 1, character: "lumi" });
  const b = start(STAGES[2], "online2p", { localSlot: 0, partner: "pip" });
  assert.equal(a.chapter, 2);
  for (let i = 0; i < 300; i++) {
    a.update(STEP, null, IDLE); b.update(STEP, null, IDLE);
    assert.equal(a.digest(), b.digest());
  }
  const timers = ["relaxed", "standard", "expert"].map(difficulty => {
    const sim = start(STAGES[1], "solo", { difficulty });
    put(sim, 0, 6.4, -1.7); hold(sim, 1.1, GLOW);
    return sim.dev.forge.timer;
  });
  assert.ok(timers[0] > timers[1] && timers[1] > timers[2]);
});

test("the game warms programs, honours reduced motion, rumble and quality, and releases the scene", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), buzz = [], programs = [];
  const renderer = {
    domElement: {}, shadowMap: { enabled: false, autoUpdate: true },
    setRenderTarget() {}, getRenderTarget() { return null; }, setScissorTest() {},
    compile(s) { programs.push(s); },
  };
  const run = game.createGame({ scene, camera, renderer, options: {
    stage: STAGES[1], character: "lumi", localSlot: 1, coopMode: "online2p",
    quality: "low", reducedMotion: true, rumble: (...args) => buzz.push(args),
  } });
  assert.deepEqual(programs, [scene], "low quality online has no post or split pass");
  run.render(STEP, "ready");
  const uniforms = {};
  scene.getObjectByName("Foliage").material.onBeforeCompile({ uniforms, vertexShader: "", fragmentShader: "" });
  assert.equal(uniforms.uWind.value, .3);
  run.update(STEP, { ...GLOW, altPressed: true }, IDLE); run.render(STEP);
  assert.deepEqual(buzz, [], "a remote cast does not vibrate our pad");
  run.update(STEP, IDLE, { ...GLOW, altPressed: true }); run.render(STEP);
  assert.equal(buzz.length, 1); assert.equal(buzz[0][0], 0);
  run.update(STEP, IDLE, { ...IDLE, x: 1 });
  const before = run.digest();
  const pos = a => { run.render(STEP / 2, "play", a); return scene.getObjectByName("pip").position.x; };
  const x0 = pos(0), x1 = pos(.5), x2 = pos(1);
  assert.ok(x0 < x1 && x1 < x2); assert.equal(run.digest(), before);
  run.dispose(); assert.equal(scene.children.length, 0); assert.equal(renderer.shadowMap.autoUpdate, true);
  const disabled = game.createGame({ scene, camera, renderer, rumble: () => assert.fail("rumble disabled"),
    options: { coopMode: "local2p", rumble: false, accent: "#1199ff" } });
  assert.equal(programs.length, 6, "high quality warms the scene, three post shaders and seam");
  disabled.update(STEP, { ...GLOW, altPressed: true }, IDLE); disabled.render(STEP);
  disabled.dispose();
});

test("every chapter folds into a few draws, and ivy tapers and blooms", () => {
  for (const stageId of STAGES) {
    const scene = new THREE.Scene(), renderer = { domElement: {}, shadowMap: { enabled: false, autoUpdate: true }, setRenderTarget() {}, getRenderTarget() { return null; }, setScissorTest() {}, compile() {} };
    const run = game.createGame({ scene, camera: new THREE.PerspectiveCamera(), renderer, options: { stageId, coopMode: "local2p" } });
    run.update(STEP, IDLE, IDLE); run.render(STEP);
    const kinds = {}, count = [];
    scene.traverseVisible(o => { if (!(o.isMesh || o.isPoints) || !o.material || o.layers.mask === 0) return; count.push(o); if (o.name) kinds[o.name] = (kinds[o.name] ?? 0) + 1; });
    for (const name of ["Foliage", "Stone", "Lamps", "Sprites", "Running water"]) assert.equal(kinds[name], 1, `${stageId}: ${name} is one draw`);
    // Per-eye objects before culling. Split uses two post passes plus the seam.
    assert.ok(count.length <= 18, `${stageId}: ${count.length} objects per eye`);
    run.dispose(); assert.equal(scene.children.length, 0);
  }
  const long = ivy(random(4), 3), across = (from, to) => { let w = 0; for (let i = 0; i < long.pos.length; i += 3) if (long.pos[i + 1] <= -from && long.pos[i + 1] > -to) w = Math.max(w, Math.abs(long.pos[i])); return w; };
  assert.ok(long.pos.every(Number.isFinite)); assert.ok(across(0, .3) > .15, "a leafy knot at the lip");
  assert.ok(Math.max(...long.ext.filter((_, i) => i % 4 === 0)) === 1, "blossoms glow");
  assert.deepEqual(ivy(random(4), 3).pos, long.pos, "the same seed grows the same vine");
});

test("audio follows the Arcade toggle, pause, resume, chapter changes and disposal", async t => {
  const saved = globalThis.AudioContext;
  t.after(() => { if (saved) globalThis.AudioContext = saved; else delete globalThis.AudioContext; });
  let ctx, sources = 0, count = 0, audible = false;
  const param = () => ({
    value: 0, cancelScheduledValues() {},
    setValueAtTime(value) { assert.ok(Number.isFinite(value)); this.value = value; },
    setTargetAtTime(value) { this.setValueAtTime(value); },
    linearRampToValueAtTime(value) { this.setValueAtTime(value); },
    exponentialRampToValueAtTime(value) { assert.ok(value > 0); this.setValueAtTime(value); },
  });
  const node = () => ({
    threshold: param(), ratio: param(), gain: param(), frequency: param(), detune: param(), Q: param(),
    connect(to) { return to; }, disconnect() {}, addEventListener() {},
    start(at = 0) { assert.ok(at >= 0); sources++; }, stop() {},
  });
  globalThis.AudioContext = class {
    constructor() { ctx = this; count++; }
    sampleRate = 8000; state = "suspended"; currentTime = 0;
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createOscillator = node; createGain = node; createDynamicsCompressor = node;
    createBiquadFilter = node; createConvolver = node; createBufferSource = node;
    resume() { this.state = "running"; }
    suspend() { this.state = "suspended"; }
    close() { this.state = "closed"; }
  };
  const audio = createAudio({ audible: () => audible }), sim = start(STAGES[0]);
  const frame = (state = "play") => audio.frame({ state, sim });
  frame(); audible = true; frame("ready"); assert.equal(count, 0);
  frame(); assert.ok(audio.live);
  const first = sources;
  audio.event({ kind: "hop", hero: 0 }); assert.ok(sources > first);
  audible = false; frame(); const muted = sources;
  audio.event({ kind: "cast", hero: 1 }); assert.equal(sources, muted);
  assert.equal(audio.live, false);
  audible = true; frame(); frame("paused");
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(ctx.state, "suspended");
  for (const stageId of STAGES) {
    ctx.currentTime += 15;
    audio.frame({ state: "play", sim: start(stageId) });
    assert.ok(audio.live);
  }
  assert.equal(count, 1);
  audio.dispose(); audio.dispose(); frame();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(ctx.state, "closed"); assert.equal(audio.live, false); assert.equal(count, 1);
});

test("both seats keep partial stick angles and can tap Hop just before a repeat spring", () => {
  for (const slot of [0, 1]) {
    const sim = start(STAGES[0]), h = sim.heroes[slot], mate = sim.heroes[1 - slot];
    const step = input => sim.update(STEP, slot ? IDLE : input, slot ? input : IDLE);
    step({ ...IDLE, x: .2, y: .4 });
    assert.ok(h.vx > 0 && Math.abs(h.vz + 2 * h.vx) < 1e-6);
    put(sim, slot, 0, -19); put(sim, 1 - slot, .3, -19);
    Object.assign(h, { grounded: false, y: mate.y + HEAD + .28, vy: -5, coyote: 0, springs: 1 });
    step({ ...IDLE, action: true, pressed: true });
    for (let i = 0; i < 5 && h.springs === 1; i++) step(IDLE);
    assert.equal(h.springs, 2);
    assert.ok(h.vy > 10 && !h.buffer);
  }
});
