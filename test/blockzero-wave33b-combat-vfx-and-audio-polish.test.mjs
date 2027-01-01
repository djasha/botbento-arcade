// Wave 33B: hot-core blasts, material-aware bullet strikes and incandescent flares from the same fixed
// pools, and combat audio with weight: concussion, rumble, cover slap-back, clear confirms.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { createSound } from "../src/games/blockzero/audio.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createSfxBank, FALLBACK, synth } from "../src/games/blockzero/sfx-bank.js";
import { EARLY } from "../src/games/blockzero/sfx-space.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { webp } from "./blockzero-map-art.mjs";

// Effects -----------------------------------------------------------------------
const CONCRETE = 0, WOOD = 1, METAL = 2;
const open = { raycast: () => null, ground: () => 0 };
const wall = mat => ({ x: 0, y: 1.2, z: -3, nx: 0, ny: 0, nz: 1, mat });
const drop = (id, x = 0) => ({ id, x, y: 0, z: -6, state: "ready" });

function rig(high = true) {
  const scene = new THREE.Scene(), fx = createEffects({ scene, rig: lightRig(), collision: open, high });
  const particles = fx.group.children[0].geometry, holes = fx.group.children.find(o => o.geometry?.attributes.aInfo).geometry;
  const { aFrom, aVel, aLook, aHue } = particles.attributes;
  /** Every particle written since the last wipe, as plain numbers. */
  const written = () => {
    const out = [];
    for (let i = 0; i < aFrom.count; i++) if (aLook.getX(i) > 0) out.push({ i, born: aFrom.getW(i), life: aLook.getX(i), size: aLook.getY(i), kind: aLook.getZ(i), fall: aLook.getW(i),
      y: aFrom.getY(i), v: [aVel.getX(i), aVel.getY(i), aVel.getZ(i)], drag: aVel.getW(i), r: aHue.getX(i), g: aHue.getY(i), b: aHue.getZ(i) });
    return out;
  };
  const wipe = () => aLook.array.fill(0);
  const arrays = () => { const out = []; fx.group.traverse(o => { if (o.geometry) out.push(...Object.values(o.geometry.attributes).map(a => (a.data ?? a).array)); if (o.isInstancedMesh) out.push(o.instanceMatrix.array); }); return out; };
  const drawn = () => fx.group.children.filter(o => o.isMesh && o.visible).length;
  return { scene, fx, particles, holes, written, wipe, arrays, drawn };
}
const luminance = p => .2126 * p.r + .7152 * p.g + .0722 * p.b;
function everything(fx, frame) {
  for (const [size, orbital] of [[1, false], [2, false], [.84, false], [2.1, true]]) fx.explode(2, .2, -8, size, orbital);
  for (const mat of [CONCRETE, WOOD, METAL]) fx.impact(wall(mat));
  fx.muzzle(1, 1.4, 2, 1, false); fx.tracer(1, 1.4, 2, 0, 1.2, -3, "heavy");
  fx.update(1 / 60, frame);
}

// Runs first: other rigs in this process would leave the shared call sites polymorphic and blur the count.
// What V8 inlines varies from run to run, and an out-of-line call boxes each fraction it is handed (16 B).
// A single object per particle would cost many times these bounds.
test("shots, flares and strikes allocate no objects per particle once warm, only the odd boxed number", t => {
  const { fx } = rig(), frame = { list: [], strikes: [], drops: [drop(1), drop(2, 4)] };
  const hits = [wall(METAL), wall(CONCRETE), wall(WOOD)];
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc"), count = 40000;
  const clearRanges = o => { if (!o.geometry) return; for (const key in o.geometry.attributes) o.geometry.attributes[key].clearUpdateRanges?.(); };
  const measure = step => {
    const batch = () => { for (let i = 0; i < count; i++) { step(i); fx.group.traverse(clearRanges); } };
    batch(); batch();
    let least = Infinity;
    for (let i = 0; i < 8 && least >= 1; i++) {
      gc();
      const before = process.memoryUsage().heapUsed;
      batch();
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / count);
    }
    return least;
  };
  const steady = measure(() => { fx.muzzle(1, 1.3, 2, 1, false); fx.tracer(1, 1.3, 2, 3, 1, -40); fx.update(1 / 60, frame); });
  const strike = measure(i => fx.impact(hits[i % 3]));
  t.diagnostic("shots and flares " + steady.toFixed(3) + " bytes per frame, strikes " + strike.toFixed(1) + " bytes each");
  assert.ok(steady < 96, steady + " bytes per frame");
  assert.ok(strike < 480, strike + " bytes per strike");
  fx.dispose();
});

test("blasts, strikes, tracers and flares live in the same preallocated slots, high and low, and clear() rests them", () => {
  for (const high of [true, false]) {
    const { scene, fx, particles, arrays, drawn } = rig(high), frame = { list: [], strikes: [], drops: [drop(1)] };
    const first = arrays(), children = fx.group.children.length, slots = particles.attributes.aFrom.count;
    fx.update(1 / 60);
    assert.equal(drawn(), 0, "idle draws nothing");
    for (let n = 0; n < 40; n++) everything(fx, frame);
    assert.ok(drawn() >= 4, "particles, tracers, trails and decals are on screen");
    for (const [i, array] of arrays().entries()) { assert.equal(array, first[i], "a pool was replaced"); assert.ok(array.every(Number.isFinite)); }
    assert.equal(fx.group.children.length, children); assert.equal(particles.attributes.aFrom.count, slots);
    for (let i = 0; i < 1800; i++) fx.update(1 / 60);
    assert.equal(drawn(), 0, "everything burns out");
    everything(fx, frame); fx.clear();
    assert.equal(drawn(), 0); assert.ok(particles.attributes.aFrom.array.every(v => v === -99));
    everything(fx, frame); assert.ok(drawn() >= 4, "and the pools work again after a map switch");
    fx.dispose(); assert.equal(scene.children.length, 0);
  }
});

test("a blast goes from a white-hot core through fire to a dark rolling column, with glowing embers and sparks", () => {
  for (const high of [true, false]) {
    const { fx, written, wipe } = rig(high);
    fx.update(.5); wipe(); fx.explode(0, .1, -8, 1);
    const all = written(), kind = k => all.filter(p => p.kind === k);
    const core = kind(2).filter(p => p.fall === 0 && p.size > 3);
    assert.ok(core.some(p => luminance(p) > 40 && p.life < .25), "a blinding flash");
    assert.ok(core.some(p => p.r > p.g && p.g > p.b && p.life > .25), "inside an amber corona");
    // The cards near the ground know how high they are, and fade out before it can slice them.
    for (const p of [...core, ...kind(3), ...kind(6)]) assert.ok(p.drag < 0 && Math.abs(p.y - -p.drag) < .05, "height above the floor " + p.drag);
    const fire = kind(4), soot = kind(1).filter(p => p.r < .07), column = soot.filter(p => p.born > .5);
    assert.equal(fire.length, high ? 18 : 8);
    assert.equal(column.length, high ? 14 : 5, "the column waits for the fire");
    assert.ok(column.every(p => p.born < .72 && p.v[1] > 2 && p.life > 1.5 && p.fall < 0), "and then rolls upward");
    assert.ok(fire.every(p => Math.max(...fire.map(f => f.i)) < Math.min(...core.map(c => c.i))), "the core draws over the fire");
    const embers = kind(2).filter(p => p.fall > 0 && p.r > 5);
    assert.equal(embers.length, high ? 26 : 9);
    assert.equal(kind(9).length, high ? 62 : 20);
    assert.ok(kind(9).every(p => p.r > p.g && p.g > p.b && p.fall === 12), "white-gold streaks that fall");
    // Still drawn until the last held puff has faded.
    const end = Math.max(...all.map(p => p.born + p.life));
    fx.update(end - .5 - .05); assert.ok(fx.group.children[0].visible);
    fx.update(.1); assert.ok(!fx.group.children[0].visible);
    fx.dispose();
  }
});

test("metal throws a ricochet shower, concrete throws a jet, a skirt and a cracked crater, wood stays soft", () => {
  for (const high of [true, false]) {
    const { fx, holes, written, wipe } = rig(high), info = holes.attributes.aInfo;
    const hit = mat => { wipe(); const slot = holes.instanceCount; fx.impact(wall(mat)); return { all: written(), decal: info.getX(slot) }; };
    const metal = hit(METAL), stone = hit(CONCRETE), wood = hit(WOOD);
    assert.deepEqual([metal.decal, stone.decal, wood.decal], [1, .25, 0]);
    const sparks = s => s.all.filter(p => p.kind === 9);
    assert.equal(sparks(metal).length, high ? 14 : 7);
    assert.ok(sparks(metal).every(p => p.r > p.g && p.g > p.b && p.r > 10 && p.fall > 9), "white-gold, and they fall");
    assert.ok(sparks(stone).length === 3 && sparks(wood).length === 1);
    assert.ok(metal.all.every(p => p.kind !== 8), "heated-blade steel stays the blade's own");
    const puffs = s => s.all.filter(p => p.kind === 1);
    assert.ok(puffs(stone).length >= (high ? 12 : 6) && puffs(wood).length === 2 && puffs(metal).length === 2);
    // The skirt runs along the face: spread sideways and up, barely away from it.
    const skirt = puffs(stone).filter(p => p.drag === 8);
    assert.ok(Math.max(...skirt.map(p => p.v[0])) > 0 && Math.min(...skirt.map(p => p.v[0])) < 0);
    assert.ok(skirt.every(p => Math.abs(p.v[2]) < .6), "in the plane of the wall");
    fx.dispose();
  }
});

test("a supply flare burns at an incandescent tip under a lit smoke column, in the same 24 slots on either tier", () => {
  for (const high of [true, false]) {
    const { fx, particles, written, wipe } = rig(high);
    fx.update(.1);
    const idle = particles.instanceCount, beams = fx.group.getObjectByName("Trails").geometry, lines = beams.instanceCount;
    wipe(); fx.update(.1, { drops: [drop(1)] });
    const flare = written(), of = k => flare.filter(p => p.kind === k);
    assert.equal(particles.instanceCount, idle + 24); assert.equal(beams.instanceCount, lines + 1); assert.equal(flare.length, 24);
    assert.deepEqual([of(1.25).length, of(6).length, of(2).length, of(9).length], [18, 1, 1, 4]);
    const [tip] = of(2), smoke = of(1.25);
    assert.ok(luminance(tip) > 12, "hot core " + luminance(tip));
    assert.ok(Math.min(tip.i, ...of(6).map(p => p.i)) > Math.max(...smoke.map(p => p.i)), "the tip draws over its smoke");
    // Each puff keeps its own seed from frame to frame, so the column does not flicker as it drifts.
    const seeds = smoke.map(p => p.drag);
    fx.update(.1, { drops: [drop(1)] });
    assert.deepEqual(written().filter(p => p.kind === 1.25).map(p => p.drag), seeds);
    assert.ok(seeds.every(s => s < 0) && new Set(seeds.map(s => s.toFixed(3))).size === 18);
    const low = smoke.filter(p => p.y < 3), high_ = smoke.filter(p => p.y > 11);
    assert.ok(Math.min(...low.map(p => p.g)) > Math.max(...high_.map(p => p.g)) * 2, "lit from below");
    fx.update(.1, { drops: [] });
    assert.equal(particles.instanceCount, idle);
    fx.dispose();
  }
});

test("the first round out of a flash leaves one wisp along its line, never for suppressed fire", () => {
  const { fx, written, wipe } = rig();
  const wisps = () => written().filter(p => p.kind === 1 && p.drag === 5);
  for (const own of [true, false]) {
    wipe(); fx.muzzle(1, 1.4, 2, 1, own); fx.tracer(1, 1.4, 2, 1, 1.4, -20); fx.tracer(1, 1.4, 2, 3, 1.4, -20);
    const out = wisps();
    assert.equal(out.length, 2, "one wisp of two puffs, whatever the pellets do");
    assert.ok(out.every(p => p.v[2] < -1 && Math.abs(p.v[0]) < 1e-6), "along the shot");
  }
  wipe(); fx.muzzle(1, 1.4, 2, .18, false); fx.tracer(1, 1.4, 2, 1, 1.4, -20, "quiet"); fx.tracer(9, 9, 9, 1, 1, 1);
  assert.equal(wisps().length, 0);
  fx.dispose();
});

test("idle on Frost Station and Neon Quay, the effects group has its 14 objects and draws none of them", () => {
  for (const id of ["froststation", "neonquay"]) for (const graphics of ["high", "low"]) {
    const world = mapWorld(id), stage = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() };
    const theatre = createTheatre({ stage, world, settings: { graphics } }), match = createMatch({ world, mode: "tdm", size: 2 });
    for (const actor of match.list) actor.alive = false;
    theatre.attach(match);
    theatre.render(1 / 60, { mode: "menu" });
    const { group } = theatre.fx;
    assert.equal(group.children.length, 14, "no new meshes");
    assert.deepEqual(group.children.filter(o => o.isMesh && o.visible).map(o => o.name), [], id + " " + graphics);
    theatre.dispose();
  }
});

// Sound -------------------------------------------------------------------------
/** A Web Audio stand-in that refuses what a browser refuses: a level or a time that is not a finite number. */
function device({ oscillators = true, delays = true, state = "running" } = {}) {
  const log = { sources: [], oscillators: [], delays: [], panners: [], pans: [], nodes: [] };
  const finite = (...values) => values.forEach(v => assert.ok(Number.isFinite(v), "AudioParam got " + v));
  const param = initial => {
    let value = initial; const calls = [];
    return { calls, get value() { return value; }, set value(v) { finite(v); value = v; },
      setTargetAtTime(v, at, k) { finite(v, at, k); calls.push(["target", v, at]); value = v; },
      setValueAtTime(v, at) { finite(v, at); calls.push(["set", v, at]); value = v; },
      linearRampToValueAtTime(v, at) { finite(v, at); calls.push(["linear", v, at]); },
      exponentialRampToValueAtTime(v, at) { finite(v, at); assert.ok(v > 0, "exponential to " + v); calls.push(["exponential", v, at]); } };
  };
  const node = (type, more) => { const n = { type, to: [], connect(m) { this.to.push(m); return m; }, disconnect() {}, ...more }; log.nodes.push(n); return n; };
  const listener = { setPosition() {}, setOrientation() {} };
  const context = { log, currentTime: 0, sampleRate: 24000, state, listener,
    async resume() {}, async close() {}, async decodeAudioData() { throw Error("no clips"); },
    createGain: () => node("gain", { gain: param(1) }), createConvolver: () => node("convolver", { buffer: null }), createWaveShaper: () => node("shaper"),
    createBiquadFilter: () => node("filter", { frequency: param(0), Q: param(0) }),
    createDynamicsCompressor: () => node("compressor", { threshold: param(0), knee: param(0), ratio: param(0), attack: param(0), release: param(0) }),
    createStereoPanner() { const n = node("stereo", { pan: param(0) }); log.pans.push(n); return n; },
    createPanner() { const n = node("panner", { positionX: param(0), positionY: param(0), positionZ: param(0), setPosition() {} }); log.panners.push(n); return n; },
    createBufferSource() { const n = node("source", { playbackRate: param(1), start(at = 0) { finite(at); this.at = at; this.on = true; log.sources.push(this); }, stop() { this.on = false; } }); return n; },
    createBuffer(channels, length, rate) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { duration: length / rate, length, sampleRate: rate, numberOfChannels: channels, getChannelData: i => data[i] }; },
  };
  context.destination = node("destination");
  if (oscillators) context.createOscillator = () => node("oscillator", { frequency: param(440), start(at) { finite(at); log.oscillators.push(this); }, stop(at) { if (at !== undefined) finite(at); } });
  if (delays) context.createDelay = () => { const n = node("delay", { delayTime: param(0) }); log.delays.push(n); return n; };
  return context;
}
const seeded = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647;
const deaf = { fetch: async () => ({ ok: false }) };
function bankOn(ctx, options) { const bank = createSfxBank({ context: ctx, random: seeded(), ...deaf, ...options }); bank.listener(0, 1.6, 0); return bank; }
const lengthOf = name => synth(device(), name, seeded()).length;
/** What one call adds: the cue lengths it starts, and the concussion peaks. */
function heard(ctx, run) {
  const s = ctx.log.sources.length, o = ctx.log.oscillators.length; ctx.currentTime += 5;
  for (const v of ctx.log.sources) v.onended?.();
  for (const v of ctx.log.oscillators) v.onended?.();
  run();
  const peaks = ctx.log.oscillators.slice(o).map(osc => Math.max(...osc.to[0].gain.calls.filter(c => c[0] === "linear").map(c => c[1])));
  return { cues: ctx.log.sources.slice(s).map(v => v.buffer.length), sources: ctx.log.sources.slice(s), peaks };
}
const boom = (bank, z, more) => () => bank.event({ type: "explode", kind: "frag", x: 0, y: 0, z, ...more }, { localId: 0 });

test("a close blast cracks and thumps, a far one rolls in late, and a wall or a smaller charge softens the thump", () => {
  const ctx = device(), bank = bankOn(ctx), crack = lengthOf("blast_crack"), rumble = lengthOf("blast_rumble");
  const near = heard(ctx, boom(bank, -4)), far = heard(ctx, boom(bank, -95));
  assert.ok(near.cues.includes(crack) && !near.cues.includes(rumble) && near.peaks.length === 1);
  assert.ok(far.cues.includes(rumble) && !far.cues.includes(crack) && far.peaks.length === 0);
  assert.ok(far.sources.find(s => s.buffer.length === rumble).at > ctx.currentTime + .2, "sound takes its time");
  const [mid, car, gl40, walled] = [boom(bank, -20), boom(bank, -4, { kind: "vehicle" }), boom(bank, -4, { kind: "gl40" }), boom(bank, -4, { occlusion: 1 })].map(run => heard(ctx, run).peaks[0]);
  assert.ok(mid < near.peaks[0] && car > near.peaks[0] && gl40 < near.peaks[0] && walled < near.peaks[0], [near.peaks[0], mid, car, gl40, walled].join(" "));
  assert.deepEqual(heard(ctx, boom(bank, -4, { kind: "flash" })).peaks, []);
  for (const osc of ctx.log.oscillators) assert.ok(osc.frequency.calls.at(-1)[1] < osc.frequency.calls[0][1], "the pitch falls");
  bank.configure({ master: 0 });
  assert.deepEqual(heard(ctx, boom(bank, -4)), { cues: [], sources: [], peaks: [] }, "muted is muted");
  bank.dispose();
});

test("heavy rifles thump the chest close up and crack past at mid range, light and suppressed guns do not", () => {
  const ctx = device(), bank = bankOn(ctx), crack = lengthOf("shot_crack");
  const shot = (gun, p) => heard(ctx, () => bank.fire(gun, p));
  assert.equal(shot("longbow", { own: true }).peaks.length, 1);
  assert.ok(!shot("longbow", { own: true }).cues.includes(crack), "your own is already a crack");
  const enemy = shot("heron", { x: 0, y: 1.6, z: -25 });
  assert.ok(enemy.cues.includes(crack) && enemy.peaks.length === 1 && enemy.peaks[0] < shot("heron", { own: true }).peaks[0]);
  assert.ok(!shot("heron", { x: 0, y: 1.6, z: -8 }).cues.includes(crack));
  for (const [gun, p] of [["bx14", { own: true }], ["koi9", { own: true }], ["longbow", { own: true, quiet: true }], ["longbow", { x: 0, y: 1.6, z: -80 }]]) {
    const out = shot(gun, p);
    assert.ok(!out.peaks.length && !out.cues.includes(crack), gun);
  }
  bank.dispose();
});

test("a headshot, a kill or breaking armour ducks the gunfire for a tenth of a second and rides above it", () => {
  const ctx = device(), bank = bankOn(ctx);
  const end = n => { while (n.to.length) n = n.to.at(-1); return n; };
  const shot = heard(ctx, () => bank.fire("bx14", { own: true })).sources[0];
  let guns = shot; while (guns.to.at(-1).to.at(-1).type !== "compressor" && guns.to.at(-1).to.at(-1).type !== "destination") guns = guns.to.at(-1);
  assert.equal(guns.type, "gain"); assert.equal(end(shot).type, "destination");
  const ducks = run => { const n = guns.gain.calls.length; const out = heard(ctx, run); return { dipped: guns.gain.calls.slice(n).map(c => c[1]), out }; };
  const head = ducks(() => bank.playHitConfirm("head"));
  assert.deepEqual(head.dipped, [.6, 1]);
  for (const source of head.out.sources) { const path = []; for (let n = source; n; n = n.to.at(-1)) path.push(n); assert.ok(!path.includes(guns), "the confirm goes round the ducked bus"); }
  for (const run of [() => bank.playKillConfirm(), () => bank.event({ type: "armor", id: 0 }, { localId: 0 }), () => bank.playArmor({ broke: true }), () => bank.playIncoming({ x: 3, z: 0, damage: 60 })])
    assert.deepEqual(ducks(run).dipped, [.6, 1]);
  assert.deepEqual(ducks(() => bank.playHitConfirm("upper")).dipped, []);
  assert.deepEqual(ducks(() => bank.playIncoming({ x: 3, z: 0, damage: 12 })).dipped, []);
  assert.equal(ducks(() => bank.playArmor({ broke: true })).out.peaks.length, 1, "a hull giving way thumps");
  bank.dispose();
});

test("blades and moving parts never repeat a pitch: 3 to 5% apart, turn about, and placed in the stereo field", () => {
  for (const random of [seeded(), () => .5, () => 0, () => .999999]) {
    const ctx = device(), bank = bankOn(ctx, { random });
    for (const event of [{ type: "slash" }, { type: "reload", phase: "start", weapon: "bx14" }, { type: "reload", phase: "insert", weapon: "bx14" }]) {
      const rates = [], pans = [];
      for (let i = 0; i < 12; i++) {
        const before = ctx.log.pans.length;
        rates.push(heard(ctx, () => bank.event({ id: 0, ...event }, { localId: 0 })).sources[0].playbackRate.value);
        pans.push(ctx.log.pans[before]?.pan.value);
      }
      for (const [i, rate] of rates.entries()) {
        assert.ok(Math.abs(rate - 1) >= .0299 && Math.abs(rate - 1) <= .0501, event.type + " " + rate);
        if (i) assert.ok((rate - 1) * (rates[i - 1] - 1) < 0, "the other way from the last");
      }
      assert.ok(pans.every(p => Math.abs(p) > 0 && Math.abs(p) < .25), "off centre, not off to one side: " + pans);
      if (event.type === "slash") assert.ok(pans[0] * pans[1] < 0, "swings cross");
    }
    bank.dispose();
  }
});

test("firing in cover slaps back off three short delays, built once and without a feedback loop", () => {
  const ctx = device(), bank = bankOn(ctx);
  const sends = run => { const out = heard(ctx, run); return out.sources.filter(source => { const seen = [source]; for (const n of seen) for (const m of n.to) if (!seen.includes(m)) seen.push(m); return seen.some(n => n.type === "delay"); }).length; };
  bank.setEnvironment("depot", false);
  assert.equal(sends(() => bank.fire("bx14", { own: true })), 0, "none in the open");
  assert.equal(ctx.log.delays.length, 0);
  bank.setEnvironment(undefined, true);
  assert.equal(sends(() => bank.fire("bx14", { own: true })), 1);
  assert.equal(sends(() => bank.fire("bx14", { x: 2, y: 1.6, z: -6 })), 1, "a neighbour's shot too");
  assert.equal(sends(() => bank.fire("bx14", { x: 0, y: 1.6, z: -40 })), 0);
  assert.equal(sends(() => bank.playFootstep({ own: true, surface: "metal" })), 0);
  bank.setEnvironment(undefined, .5);
  assert.equal(sends(() => bank.fire("bx14", { own: true })), 1, "an alley or a bridge counts by degree");
  assert.equal(ctx.log.delays.length, EARLY.length);
  assert.ok(ctx.log.delays.every(d => d.delayTime.value > .005 && d.delayTime.value < .05));
  const walk = (n, trail) => { assert.ok(!trail.includes(n), "feedback"); for (const m of n.to) walk(m, [...trail, n]); };
  ctx.log.delays.forEach(d => walk(d, []));
  bank.dispose();
});

test("no device, a locked device, or one without oscillators or delay lines: every cue still runs without a throw", async t => {
  const events = [{ type: "fire", weapon: "longbow" }, { type: "explode", kind: "vehicle", x: 2, y: 0, z: -3 }, { type: "hit", zone: "head" }, { type: "armor" }, { type: "kill", head: true }, { type: "slash", x: 0, y: 1, z: -1, nx: 0, ny: 0, nz: 1 }, { type: "reload", phase: "start", weapon: "bx14" }, { type: "toss" }];
  const all = sound => { for (const e of events) sound.event({ id: 0, ...e }, { localId: 0 }); sound.listener(0, 1.6, 0, 0, 0, "depot", undefined, { shelter: 1 }); sound.ui("unlock"); };
  const saved = [globalThis.AudioContext, globalThis.fetch]; t.after(() => { [globalThis.AudioContext, globalThis.fetch] = saved; });
  delete globalThis.AudioContext; globalThis.fetch = deaf.fetch;
  const headless = createSound({ music: false }); await headless.resume(); assert.doesNotThrow(() => all(headless)); headless.dispose();
  for (const options of [{ state: "suspended" }, { oscillators: false, delays: false }, {}]) {
    let ctx; globalThis.AudioContext = function () { return ctx = device(options); };
    const sound = createSound({ music: false }); await sound.resume();
    assert.doesNotThrow(() => { all(sound); all(sound); }, JSON.stringify(options));
    if (options.delays === false) assert.equal(ctx.log.oscillators.length + ctx.log.delays.length, 0);
    assert.ok(ctx.log.sources.length > 8);
    sound.dispose();
  }
});

test("rain, cover, blasts and blades together through the game's own sound: finite levels, one rain loop, HRTF on request", async t => {
  let ctx; const saved = [globalThis.AudioContext, globalThis.fetch]; t.after(() => { [globalThis.AudioContext, globalThis.fetch] = saved; });
  globalThis.AudioContext = function () { return ctx = device(); }; globalThis.fetch = deaf.fetch;
  const sound = createSound({ music: false }); await sound.resume(); sound.ambience(false);
  const loops = () => ctx.log.sources.filter(s => s.loop && s.on).length, here = shelter => sound.listener(0, 30, 0, 0, 0, "neonquay", undefined, { rain: true, shelter });
  here(0); assert.equal(loops(), 2, "air and rain");
  for (let i = 0; i < 60; i++) {
    ctx.currentTime += .1; here((i % 5) / 4);
    sound.event({ type: "fire", weapon: i % 2 ? "longbow" : "sunbird", id: i % 3, ox: i % 30, oy: 30, oz: -6, rays: [] }, { localId: 0 });
    if (i % 7 === 0) sound.event({ type: "explode", kind: "frag", x: i, y: 30, z: -8 }, { localId: 0 });
    if (i % 5 === 0) sound.event({ type: "slash", id: 0 }, { localId: 0 });
    if (i % 11 === 0) sound.event({ type: "hit", zone: "head", id: 0 }, { localId: 0 });
  }
  assert.equal(loops(), 2, "the rain is never stacked or lost");
  assert.ok(ctx.log.panners.some(p => p.panningModel === "HRTF"));
  sound.configure({ hrtf: false }); for (const s of ctx.log.sources) s.onended?.();
  const before = ctx.log.panners.length; sound.event({ type: "fire", weapon: "bx14", id: 2, ox: 5, oy: 30, oz: -3, rays: [] }, { localId: 0 });
  assert.ok(ctx.log.panners.slice(before).every(p => p.panningModel === "equalpower"));
  sound.dispose();
});

test("the new and polished stand-ins are finite, audible, end without a click and stay under full scale", () => {
  for (const name of ["shot_crack", "blast_crack", "blast_rumble", "helmet_ping", "armor_shatter", "armor_crack"]) {
    assert.ok(FALLBACK[name], name);
    for (const seed of [3, 7, 101, 9001]) {
      const a = synth(device(), name, seeded(seed)).getChannelData(0);
      let peak = 0; for (const v of a) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
      assert.ok(peak > .15 && peak < 1, name + " " + peak);
      assert.ok(Math.abs(a.at(-1)) < .01, name + " tail");
    }
  }
});

// A real browser, on the processor ------------------------------------------------
const gallery = new URL("../docs/performance/blockzero-wave33b/", import.meta.url);
const blast = "fx.explode(-4,col.ground(-4,3,.3,.05,.3,false)+.1,.3,1.15);";
// A wall on Neo Rebirth that is concrete on one side and metal on the other. Every strike takes the map's own material.
const strikes = `
  const eye=new T.Vector3(-32,1.7,-34), muzzle=new T.Vector3(-31.1,1.25,-34.7);
  const hit=([ox,oy])=>{ const h=col.raycast(eye.x+ox,eye.y+oy,eye.z,0,0,-1,30); return {x:eye.x+ox,y:eye.y+oy,z:eye.z-h.t,nx:h.nx,ny:h.ny,nz:h.nz,mat:h.mat}; };
  const at=[[-1.3,.15],[-.85,-.35],[-1.55,-.5],[.45,.35],[.95,-.1],[1.5,.3],[.7,-.6]].map(hit);
  if (!at.some(r=>r.mat===0) || !at.some(r=>r.mat===2)) throw Error("the wall is one material: "+at.map(r=>r.mat));
  for (const i of [0,2,3,5,6]) { fx.impact(at[i],1.4); frame(.04); }
  fx.impact(at[1],1.4); fx.impact(at[4],1.4);
  fx.muzzle(muzzle.x,muzzle.y,muzzle.z,1,false,false);
  fx.tracer(muzzle.x,muzzle.y,muzzle.z,at[1].x,at[1].y,at[1].z,"heavy");
  fx.tracer(muzzle.x,muzzle.y,muzzle.z,at[4].x,at[4].y,at[4].z,"rifle");`;
const flare = `
  const y=col.ground(-7,3,.5,.05,.3,false), pods=supply(); match.drops=[{id:1,x:-7,y,z:.5,groundY:y,state:"ready",age:9}];
  for (let i=0;i<40;i++) { pods.update(match.drops); frame(1/30); }`;
const views = {
  "explosion-hotcore-fireball": { map: "coastalmeridian", cam: [-13, 2.5, -.6], at: [-4, 2.9, .3], fov: 62, act: blast, steps: 15, dt: .018 },
  "impacts-sparks-and-dust": { map: "neorebirth", cam: [-32, 1.7, -34], at: [-32, 1.55, -38], fov: 56, act: strikes, steps: 2, dt: .03 },
  "flare-incandescent-plume": { map: "coastalmeridian", cam: [-13, 2.3, -.8], at: [-7, 3.4, .5], fov: 58, act: flare, steps: 2, dt: .016 },
  "idle-froststation": { map: "froststation", cam: [2, 1.71, -7.7], at: [-1.28, 2.38, 1.2], fov: 76, guard: true },
  "idle-neonquay": { map: "neonquay", cam: [-16, 1.23, 1], at: [-6, 1.62, -.55], fov: 58, guard: true },
};
const capture = process.env.BZ_WAVE33B_CAPTURE === "1";

const page = `
  import * as T from "three";
  import { mapWorld } from "/src/games/blockzero/maps/registry.js";
  import { createTheatre, supplyView } from "/src/games/blockzero/theatre.js";
  import { loadMapArt, setArtBudget, prepareAssets } from "/src/games/blockzero/assets.js";
  import { createMatch } from "/src/games/blockzero/sim.js";
  import { createSfxBank } from "/src/games/blockzero/sfx-bank.js";
  import * as lighting from "/src/games/blockzero/quality.js";
  window.draw = async ({ map: id, cam, at, fov, act, steps = 1, dt = .016 }) => {
    const renderer = new T.WebGLRenderer({ powerPreference:"low-power" }), gl = renderer.getContext();
    const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
    if (!gpu.includes("SwiftShader")) throw Error(gpu);
    renderer.setSize(1920,1080); renderer.shadowMap.type = T.PCFShadowMap; document.body.appendChild(renderer.domElement);
    const world = mapWorld(id); setArtBudget("high");
    const art = await loadMapArt(id,world.manifest);
    const stage = { scene:new T.Scene(), camera:new T.PerspectiveCamera(fov,16/9,.05,900), renderer, setDraw(){} };
    await prepareAssets();
    const theatre = createTheatre({ stage, world, art, lighting, high:true, settings:{ graphics:"high", aa:"smaa", shadows:true, bloom:true } });
    const match = createMatch({ world, mode:"tdm", size:2 });
    for (const p of match.list) p.alive = false;
    theatre.attach(match,-1,[0,1]); theatre.post.resize(); await theatre.map.details.start(); await theatre.warm();
    const options = { mode:"play", place(camera) { camera.position.set(...cam); camera.lookAt(...at); } };
    const frame = d => { theatre.capture(); theatre.render(d, options); theatre.hands.scene.visible = false; theatre.post(); const e = gl.getError(); if (e !== gl.NO_ERROR) throw Error("WebGL error " + e); return renderer.info.render.calls; };
    frame(.12); frame(0);
    const idle = frame(0);
    theatre.fx.group.visible = false; const without = frame(0); theatre.fx.group.visible = true;
    let pods;
    if (act) new Function("fx","col","match","frame","supply","T", act)(theatre.fx, world.collision, match, frame, () => pods = supplyView(stage.scene, stage.scene.environment), T);
    let calls = idle;
    for (let i = 0; i < steps; i++) { pods?.update(match.drops); calls = frame(dt); }
    const image = renderer.domElement.toDataURL("image/webp",.955);
    theatre.dispose(); pods?.dispose(); theatre.post.dispose(); renderer.dispose();
    return { idle, without, calls, image };
  };
  // The game's limiter and soft ceiling around the recorded bank, rendered faster than real time.
  window.mix = async (scene) => {
    const ctx = new OfflineAudioContext(2, 24000 * 3, 24000), limiter = ctx.createDynamicsCompressor(), ceiling = ctx.createWaveShaper();
    limiter.threshold.value = -13; limiter.knee.value = 8; limiter.ratio.value = 12; limiter.attack.value = .002; limiter.release.value = .16;
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1; return Math.abs(x) < .7 ? x : Math.sign(x) * (.7 + .28 * Math.tanh((Math.abs(x) - .7) / .28)); });
    limiter.connect(ceiling); ceiling.connect(ctx.destination);
    const bank = createSfxBank({ context: ctx, destination: limiter, random: () => .5 });
    const loaded = (await bank.preload()).loaded;
    bank.listener(0, 1.6, 0); bank.setEnvironment("neonquay", scene === "cover" || scene === "everything" ? 1 : 0);
    const explode = z => bank.event({ type: "explode", kind: "vehicle", x: 0, y: 0, z }, {});
    if (scene === "near") explode(-4);
    if (scene === "far") explode(-95);
    if (scene === "cover") bank.fire("longbow", { own: true });
    if (scene === "everything") {
      bank.configure({ rain: true, master: 1 });
      for (const gun of ["longbow", "sunbird", "magnum", "breach12"]) bank.fire(gun, { own: true });
      for (let i = 0; i < 8; i++) bank.fire("heron", { x: i - 4, y: 1.6, z: -12 - i * 3 });
      explode(-3); explode(-5);
      bank.playHitConfirm("head"); bank.playKillConfirm({ headshot: true }); bank.playArmor({ broke: true }); bank.playIncoming({ x: 2, z: 0, damage: 70 });
      bank.event({ type: "slash", id: 0, x: 0, y: 1, z: -1, nx: 0, ny: 0, nz: 1 }, { localId: 0 });
      bank.event({ type: "reload", id: 0, phase: "start", weapon: "bx14" }, { localId: 0 });
    }
    const out = await ctx.startRendering();
    let peak = 0, sum = 0, low = 0, held = 0, bad = 0;
    for (let c = 0; c < 2; c++) for (const v of out.getChannelData(c)) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; held += .025 * (v - held); low += held * held; }
    bank.dispose();
    return { loaded, peak, rms: Math.sqrt(sum / out.length / 2), low: Math.sqrt(low / out.length / 2), bad };
  };`;

// Set BZ_PLAYWRIGHT to a Playwright module (or 1), and BZ_WAVE33B_CAPTURE=1 to rewrite the proofs.
test("SwiftShader 1080p and an offline mix: effects add no idle draws, frames are clean and nothing clips", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 600000,
}, async t => {
  const { build } = await import("vite");
  const playwright = process.env.BZ_PLAYWRIGHT || "playwright";
  const { chromium } = await import(playwright === "1" ? "playwright" : playwright);
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: JSON.stringify("wave33b") },
    plugins: [{ name: "wave33b", resolveId: id => id === "proof" ? "\0proof" : null, load: id => id === "\0proof" ? page : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022", rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CHROME_BIN,
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  const errors = [];
  async function visit() {
    const tab = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    tab.on("pageerror", e => errors.push(e.stack));
    tab.on("console", m => { if (m.type() === "error" || /WebGL: INVALID|GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
    await tab.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public" + path });
      return route.fulfill({ status: 404 });
    });
    await tab.goto("http://localhost/");
    await tab.waitForFunction(() => window.draw);
    return tab;
  }
  if (capture) mkdirSync(gallery, { recursive: true });
  for (const [name, { guard, ...view }] of Object.entries(views)) {
    const tab = await visit(), { image, idle, without, calls } = await tab.evaluate(v => window.draw(v), view);
    await tab.close();
    t.diagnostic(name + " " + JSON.stringify({ idle, without, calls }));
    assert.equal(idle, without, name + ": the effects group draws nothing at rest");
    if (guard) assert.equal(calls, idle, name);
    else if (capture) writeFileSync(new URL(name + ".webp", gallery), Buffer.from(image.split(",")[1], "base64"));
  }
  const tab = await visit(), mix = {};
  for (const scene of ["near", "far", "cover", "everything"]) mix[scene] = await tab.evaluate(s => window.mix(s), scene);
  t.diagnostic(JSON.stringify(mix));
  for (const [scene, m] of Object.entries(mix)) {
    assert.ok(m.loaded > 40, "the recordings load");
    assert.equal(m.bad, 0, scene);
    assert.ok(m.rms > .001 && m.peak < .99, scene + " peaks at " + m.peak);
  }
  assert.ok(mix.near.low > mix.far.low * 2, "the concussion is close by");
  assert.deepEqual(errors, []);
});

test("the three proofs ship at full HD", () => {
  for (const name of Object.keys(views).filter(n => !views[n].guard)) assert.deepEqual(webp(readFileSync(new URL(name + ".webp", gallery))), [1920, 1080], name);
});
