import assert from "node:assert/strict";
import { readFile, stat, readdir } from "node:fs/promises";
import test from "node:test";
import { ALIAS, attenuation, bed, createSfxBank, cutoff, ENVIRONMENTS, FALLBACK, ground, GUN_SFX, impulse, SFX_NAMES, STANCES, synth, soundOcclusion, withSfxBank } from "../src/games/blockzero/sfx-bank.js";
import { arenas } from "../src/games/blockzero/maps/catalog.js";

const folder = new URL("../public/blockzero/audio/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", folder)));
const required = `ar_fire heavy_ar_fire smg_fire shotgun_fire sniper_fire pistol_fire suppressed_fire mag_out mag_in bolt_rack shotgun_shell dry_fire
  step_asphalt step_dirt step_metal slide_scrape jump_cloth land_thud frag_explode flash_pop flash_ring smoke_hiss knife_slash hitmarker headshot_crunch kill_confirm body_impact
  battle_rifle_fire burst_fire smg45_fire machine_pistol_fire auto_shotgun_fire scout_fire dmr_fire magnum_fire suppressed_rifle_fire bolt_cycle shotgun_pump shell_casing step_wood gear_rustle slide_dirt slide_metal slide_wood
  bullet_whiz bullet_snap ricochet impact_concrete impact_metal impact_dirt impact_wood impact_glass headshot_dink hit_lower hit_upper hit_head kill_headshot grenade_bounce distant_rifle_tail distant_heavy_tail`.split(/\s+/);

function fakeContext() {
  const log = { started: [], panners: [], filters: [], gains: [], rooms: [], decoded: 0 }, param = v => ({ value: v, setTargetAtTime(x) { this.value = x; } });
  const node = extra => ({ to: [], connect(n) { this.to.push(n); return n; }, disconnect() {}, ...extra });
  return { log, currentTime: 0, sampleRate: 48000, state: "running", destination: node(),
    listener: { positionX: param(0), positionY: param(0), positionZ: param(0), forwardX: param(0), forwardY: param(0), forwardZ: param(0), upX: param(0), upY: param(0), upZ: param(0) },
    createGain() { const n = node({ gain: param(1) }); log.gains.push(n); return n; }, createConvolver() { const n = node({ buffer: null }); log.rooms.push(n); return n; }, createStereoPanner: () => node({ pan: param(0) }), createBiquadFilter() { const n = node({ frequency: param(0), Q: param(0) }); log.filters.push(n); return n; },
    createPanner() { const n = node({ positionX: param(0), positionY: param(0), positionZ: param(0) }); log.panners.push(n); return n; },
    createBufferSource() { const n = node({ playbackRate: param(1), start(at) { n.at = at; log.started.push(n); }, stop() {} }); return n; },
    createBuffer(channels, length, rate) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { duration: length / rate, length, sampleRate: rate, numberOfChannels: channels, synth: true, getChannelData: i => data[i] }; },
    async decodeAudioData(bytes) { log.decoded++; return { duration: .5, bytes: bytes.byteLength }; } };
}
const disk = async url => { try { const bytes = await readFile(new URL(String(url).split("/").pop(), folder)); return { ok: true, json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }; } catch { return { ok: false }; } };

test("the manifest lists every cue, and every listed file is on disk, small and real audio", async () => {
  let total = 0; const listed = new Set(["manifest.json"]);
  for (const name of required) assert.ok(manifest.clips[name], name);
  assert.deepEqual(Object.keys(manifest.clips).sort(), [...SFX_NAMES].sort());
  await Promise.all(Object.values(manifest.clips).flatMap(clip => clip.variants.flatMap(file => manifest.formats.map(async ext => {
    const path = new URL(`${file}.${ext}`, folder), size = (await stat(path)).size, head = (await readFile(path)).subarray(0, 48);
    listed.add(`${file}.${ext}`); total += size;
    assert.ok(size > 400 && size < 25 * 1024, `${file}.${ext} is ${size} bytes`);
    if (ext === "opus") assert.ok(head.subarray(0, 4).equals(Buffer.from("OggS")) && head.includes("OpusHead"));
    else assert.equal(head.readUInt16BE(0) & 0xffe0, 0xffe0);
  }))));
  assert.ok(total < 1.8 * 1024 * 1024); assert.equal(total, manifest.totalBytes);
  const extra = (await readdir(folder)).filter(f => !listed.has(f) && !/^shots\.(wav|json)$/.test(f)); assert.deepEqual(extra, []);
});
test("every clip names free-licensed sources", () => {
  for (const [name, clip] of Object.entries(manifest.clips)) { assert.ok(clip.sources.length, name); for (const s of clip.sources) assert.match(manifest.sources[s.split(":")[0]].license, /^(CC0-1\.0|CC-BY-4\.0|PD)$/); }
});
test("preload decodes the bank once and play uses it", async () => {
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, fetch: disk }), out = await bank.preload();
  const files = Object.values(manifest.clips).reduce((n, c) => n + c.variants.length, 0);
  assert.equal(out.loaded, files); assert.deepEqual(out.failed, []); assert.ok(bank.ready);
  await bank.preload(); assert.equal(ctx.log.decoded, files);
  assert.ok(bank.play("ar_fire", { own: true })); assert.equal(ctx.log.started[0].buffer.synth, undefined); assert.equal(ctx.log.panners.length, 0);
  const pick = new Set(); for (let i = 0; i < 6; i++) { bank.play("step_metal", { own: true }); pick.add(ctx.log.started.at(-1).buffer); } assert.ok(pick.size > 1, "variants rotate");
  bank.dispose();
});
test("MP3 covers a browser that cannot decode Opus", async () => {
  const ctx = fakeContext(), seen = []; ctx.decodeAudioData = async bytes => { if (Buffer.from(bytes).includes("OpusHead")) throw Error("no opus"); return { duration: 1 }; };
  const bank = createSfxBank({ context: ctx, fetch: url => { seen.push(url); return disk(url); } }), out = await bank.preload("combat");
  assert.deepEqual(out.failed, []); assert.ok(out.loaded >= 9); assert.ok(seen.some(u => u.endsWith("hitmarker.mp3"))); assert.ok(!seen.some(u => u.includes("ar_fire"))); bank.dispose();
});
test("offline, broken or missing files fall back to synthesis without throwing", async () => {
  for (const get of [async () => { throw Error("offline"); }, async () => ({ ok: false }), async () => ({ ok: true, json: async () => { throw Error("bad json"); } }), async url => String(url).endsWith("json") ? disk(url) : { ok: true, arrayBuffer: async () => new ArrayBuffer(3) }]) {
    const ctx = fakeContext(); ctx.decodeAudioData = async () => { throw Error("corrupt"); };
    const bank = createSfxBank({ context: ctx, fetch: get, voices: 999 }), out = await bank.preload(); assert.equal(out.loaded, 0);
    for (const name of SFX_NAMES) assert.ok(bank.play(name), name);
    assert.ok(ctx.log.started.every(s => s.buffer.synth)); bank.dispose();
  }
  const silent = createSfxBank({ fetch: null }); await silent.preload(); assert.equal(silent.play("ar_fire"), false); assert.doesNotThrow(() => { silent.event({ type: "fire", weapon: "bx14" }); silent.listener(1, 2, 3); silent.configure({ master: .2 }); silent.dispose(); silent.dispose(); });
  assert.equal(silent.play("ar_fire"), false);
});
test("stand-ins are finite, audible and bounded", () => {
  const ctx = fakeContext();
  for (const name of Object.keys(FALLBACK)) { const data = synth(ctx, name).getChannelData(0); let peak = 0; for (const v of data) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); } assert.ok(peak > .02 && peak < 2.5, `${name} ${peak}`); }
});
test("distance quietens and muffles, and far gunfire brings its tail", () => {
  assert.equal(attenuation(0), 1); assert.equal(attenuation(500), 0); assert.ok(attenuation(10) > attenuation(40)); assert.ok(cutoff(80) < cutoff(5)); assert.ok(cutoff(10, 1) < cutoff(10, 0)); assert.equal(attenuation(NaN), 1);
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, random: () => .5 }); bank.listener(0, 1.7, 0);
  bank.fire("longbow", { x: 60, y: 1.7, z: 0 }); assert.equal(ctx.log.started.length, 2, "crack and tail"); assert.equal(ctx.log.panners[0].positionX.value, 60); assert.ok(ctx.log.started[1].at > .1); assert.ok(ctx.log.filters.length >= 2);
  bank.fire("longbow", { own: true }); assert.equal(ctx.log.started.length, 5, "shot, bolt and brass"); assert.equal(bank.play("step_dirt", { x: 400, z: 0 }), false); assert.equal(bank.play("nonsense"), false);
  for (const id of Object.keys(GUN_SFX)) assert.ok(FALLBACK[GUN_SFX[id][0]], id); bank.dispose();
});
test("a full firefight stays inside the voice budget", () => {
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, voices: 12 }); for (let i = 0; i < 200; i++) bank.fire("koi9", { x: i % 30, y: 1, z: 4 });
  assert.ok(bank.stats().voices <= 12); bank.dispose(); assert.equal(bank.stats().voices, 0);
});
test("the overlay keeps the sound API and hands unknown cues back", async () => {
  const calls = [], base = Object.fromEntries(["listener", "event", "step", "fire", "ui", "ambience", "configure", "dispose"].map(k => [k, (...a) => { calls.push([k, a[0]]); }])); base.resume = async () => { calls.push(["resume"]); };
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, fetch: disk }), sound = withSfxBank(base, bank, { surfaces: ["concrete", "wood", "metal"], shellReload: id => id === "breach12" });
  for (const key of Object.keys(base)) assert.equal(typeof sound[key], "function", key);
  for (const key of ["updateListener", "setEnvironment", "setPaused", "playFootstep", "playSlide", "playJump", "playLand", "playImpact", "playFlyby", "playHitConfirm", "playKillConfirm"]) assert.equal(typeof sound[key], "function", key);
  sound.event({ type: "fire", weapon: "bx14", id: 0 }, { localId: 0 }); assert.equal(calls.at(-1)[0], "event", "procedural until loaded");
  await bank.preload(); const n = calls.length;
  for (const e of [{ type: "fire", weapon: "bx14", id: 0 }, { type: "step", mat: 2, id: 0 }, { type: "hit", zone: "head", id: 0 }, { type: "reload", phase: "shell", weapon: "breach12", id: 0 }, { type: "explode", x: 5, y: 0, z: 5 }]) sound.event(e, { localId: 0 });
  assert.equal(calls.length, n); assert.ok(ctx.log.started.length >= 5); sound.event({ type: "heartbeat" }, { localId: 0 }); assert.equal(calls.length, n + 1);
  sound.setEnvironment("depot"); sound.event({ type: "step", mat: 1, id: 0 }, { localId: 0, indoor: true }); assert.equal(bank.stats().indoors, 1, "the game's own indoor flag moves the player inside"); sound.dispose();
});

const started = (ctx, from = 0) => ctx.log.started.slice(from).map(s => s.buffer);
/** Follows a voice from its source to the output and lists what it passes. */
function chain(source) { const out = []; for (let n = source; n; n = n.to?.at(-1)) out.push(n); return out; }
const seeded = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647;

test("voices are placed with HRTF and an inverse distance curve, and the listener follows the camera", () => {
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, random: () => .5 }), l = ctx.listener;
  bank.updateListener({ x: 3, y: 1.7, z: -4 }, { x: 2, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }); bank.play("step_wood", { pos: { x: 3, y: 1.7, z: 6 } });
  assert.deepEqual([l.positionX.value, l.positionY.value, l.positionZ.value], [3, 1.7, -4]); assert.deepEqual([l.forwardX.value, l.forwardZ.value, l.upY.value], [1, 0, 1], "forward is normalised");
  const pan = ctx.log.panners[0]; assert.equal(pan.panningModel, "HRTF"); assert.equal(pan.distanceModel, "inverse"); assert.ok(pan.refDistance > 0 && pan.rolloffFactor > 0); assert.deepEqual([pan.positionX.value, pan.positionZ.value], [3, 6]);
  bank.listener(0, 1, 0, Math.PI / 2, 0); assert.ok(Math.abs(l.forwardX.value + 1) < 1e-9 && Math.abs(l.forwardZ.value) < 1e-9, "yaw form agrees with the camera");
  bank.updateListener({ x: NaN, y: 0, z: 0 }, null); assert.equal(l.positionX.value, 0, "a bad frame changes nothing");
  // Straight ahead against straight behind: the same distance, but duller at the back.
  bank.listener(0, 1.7, 0); const n = ctx.log.filters.length; bank.play("step_metal", { x: 0, y: 1.7, z: -10 }); bank.play("step_metal", { x: 0, y: 1.7, z: 10 }); assert.ok(ctx.log.filters[n + 1].frequency.value < ctx.log.filters[n].frequency.value * .7);
  const old = fakeContext(); let set = 0; old.listener = { setPosition() { set++; }, setOrientation() { set++; } }; createSfxBank({ context: old }).play("hitmarker"); assert.ok(set >= 2, "browsers with the older listener"); bank.dispose();
});
test("a wall muffles to about 850 Hz and quietens, by flag, by amount or by ray test", () => {
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, random: () => .5 }), at = { x: 0, y: 0, z: -12 }, low = () => ctx.log.filters.at(-1).frequency.value, amp = () => ctx.log.started.at(-1).to[0].gain.value;
  bank.play("ar_fire", at); const open = [low(), amp()]; bank.play("ar_fire", { ...at, occluded: true }); assert.ok(low() > 750 && low() <= 850, `${low()}`); assert.ok(amp() < open[1] * .7 && amp() > open[1] * .4, "gentle"); assert.ok(open[0] > 8000);
  bank.play("ar_fire", { ...at, occlusion: .5 }); assert.ok(low() > 850 && low() < open[0]); bank.dispose();
  const rays = [], seen = createSfxBank({ context: ctx, occlude(a, b) { rays.push([a, b]); return b.x > 0; } }); seen.play("step_dirt", { x: 5, y: 0, z: 0 }); assert.ok(low() <= 850); seen.play("step_dirt", { x: -5, y: 0, z: 0 }); assert.ok(low() > 8000, "clear on the open side"); assert.equal(rays.length, 2);
  seen.play("step_dirt", { x: 5, y: 0, z: 0, occluded: false }); assert.equal(rays.length, 2, "an explicit answer skips the ray"); seen.dispose();
  const broken = createSfxBank({ context: ctx, occlude() { throw Error("no map"); } }); assert.ok(broken.play("step_dirt", { x: 5, y: 0, z: 0 })); broken.dispose();
});
test("every gun in the game has a recording of its own", () => {
  const guns = ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "sunbird", "scout", "magnum", "tern", "osprey", "wasp", "nightjar", "gale12", "heron"];
  assert.equal(new Set(guns.map(id => GUN_SFX[id][0])).size, guns.length); for (const id of guns) assert.ok(manifest.clips[GUN_SFX[id][0]].variants.length >= 2, id);
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, random: () => .5 }), count = fn => { const n = ctx.log.started.length; fn(); return ctx.log.started.length - n; };
  assert.equal(count(() => bank.fire("bx14", { x: 0, y: 0, z: -8 })), 1, "close: the crack alone"); assert.equal(count(() => bank.fire("bx14", { x: 0, y: 0, z: -90 })), 2, "far: the boom joins");
  assert.ok(ctx.log.started.at(-1).at > ctx.log.started.at(-2).at); assert.equal(count(() => bank.fire("bx14", { x: 0, y: 0, z: -90, quiet: true })), 0, "suppressed fire does not carry"); assert.equal(count(() => bank.fire("nightjar", { x: 0, y: 0, z: -20 })), 1); bank.dispose();
});
test("four grounds, four takes each, and a stance changes how a step sounds and how far it carries", async () => {
  assert.deepEqual(["asphalt", "concrete", "metal", "wood", "dirt", "sand", undefined, "constructor"].map(ground), ["asphalt", "asphalt", "metal", "wood", "dirt", "dirt", "asphalt", "asphalt"]);
  for (const s of ["asphalt", "dirt", "metal", "wood"]) assert.equal(manifest.clips["step_" + s].variants.length, 4);
  const ctx = fakeContext(); ctx.decodeAudioData = async bytes => ({ duration: .2, id: bytes.byteLength }); const bank = createSfxBank({ context: ctx, fetch: disk, random: seeded(), voices: 999 }); await bank.preload("movement");
  const heard = {};
  for (const surface of ["asphalt", "dirt", "metal", "wood"]) { const n = ctx.log.started.length; for (let i = 0; i < 24; i++) bank.playFootstep({ pos: { x: 1, y: 0, z: -2 }, surface, stance: "walk" }); const steps = ctx.log.started.slice(n); heard[surface] = new Set(steps.map(s => s.buffer)); assert.equal(heard[surface].size, 4, surface); for (let i = 1; i < steps.length; i++) assert.notEqual(steps[i].buffer, steps[i - 1].buffer, "no take plays twice running"); assert.ok(new Set(steps.map(s => s.playbackRate.value.toFixed(4))).size > 15, "pitch wanders"); }
  assert.equal(new Set(Object.values(heard).flatMap(s => [...s])).size, 16);
  const level = stance => { const n = ctx.log.started.length; bank.playFootstep({ pos: { x: 0, y: 0, z: -5 }, surface: "asphalt", stance }); const s = ctx.log.started[n]; return s.to[0].gain.value; };
  assert.ok(level("crouch") < level("walk") * .6 && level("walk") < level("sprint")); let n = ctx.log.started.length; bank.playFootstep({ surface: "dirt", stance: "sprint", self: true }); assert.equal(ctx.log.started.length - n, 2, "kit rustles at a sprint");
  const far = stance => bank.playFootstep({ pos: { x: 0, y: 0, z: -20 }, surface: "asphalt", stance }); assert.equal(far("crouch"), false); assert.ok(far("walk")); assert.ok(STANCES.sprint[2] > STANCES.walk[2]);
  n = ctx.log.panners.length; bank.step("wood", { own: true }); assert.equal(ctx.log.panners.length, n, "own feet stay in the head"); bank.dispose();
});
test("slides, jumps, landings, impacts and near misses follow the surface and the speed", () => {
  const ctx = fakeContext(), names = []; const bank = createSfxBank({ context: ctx, random: () => .5 }), take = fn => {
    // The mock clock never advances. Finish each separate take before the next.
    for (const src of ctx.log.started) src.onended?.();
    const n = ctx.log.started.length; fn(); return ctx.log.started.slice(n);
  };
  const slides = ["asphalt", "dirt", "metal", "wood"].map(surface => take(() => bank.playSlide({ self: true, surface })).at(-1).buffer); assert.equal(new Set(slides).size, 4);
  const thud = velocity => take(() => bank.playLand({ self: true, surface: "metal", velocity })).at(-1).to[0].gain.value; assert.ok(thud(2) < thud(6) && thud(6) < thud(12)); assert.ok(take(() => bank.playJump({ self: true })).length === 2);
  const hits = ["concrete", "metal", "dirt", "wood", "glass", "body"].map(surface => take(() => bank.playImpact({ pos: { x: 2, y: 1, z: 0 }, surface })).at(-1).buffer); assert.equal(new Set(hits).size, 6);
  assert.equal(take(() => bank.playFlyby({ pos: { x: 1, y: 1, z: 0 } })).length, 2, "snap and whizz"); assert.equal(take(() => bank.playFlyby({ pos: { x: 1, y: 1, z: 0 }, supersonic: false })).length, 1);
  for (const [name, clip] of Object.entries(ALIAS)) { assert.ok(FALLBACK[clip]); assert.ok(bank.play(name, { self: true })); }
  const rays = [{ kind: "wall", x: 1, y: 1, z: -3, mat: 2 }, { kind: "sky", x: 0, y: 90, z: 0, mat: 0 }, { kind: "wall", x: 1, y: 1, z: -900, mat: 0 }]; assert.equal(take(() => bank.event({ type: "fire", weapon: "bx14", id: 3, ox: 4, oy: 1, oz: 0, rays }, { localId: 0, surfaces: ["concrete", "wood", "metal"] })).length, 2, "one shot, one mark in earshot"); bank.dispose();
});
test("each map has its own acoustics, and a doorway crossfades instead of cutting", () => {
  const ctx = fakeContext(), shapes = new Set();
  for (const spec of Object.values(ENVIRONMENTS)) for (const side of ["outdoors", "indoors"]) { const ir = impulse(ctx, spec[side], seeded()); assert.equal(ir.sampleRate, ctx.sampleRate); assert.equal(ir.numberOfChannels, 2); let sum = 0; for (const v of ir.getChannelData(0)) { assert.ok(Number.isFinite(v)); sum += v * v; } assert.ok(sum > 0); shapes.add(ir.length); }
  assert.deepEqual(Object.keys(ENVIRONMENTS).sort(), [...arenas].sort(), "every arena has a space"); assert.equal(arenas.length, 12); assert.equal(shapes.size, 24, "twelve maps, indoors and out"); assert.ok(ENVIRONMENTS.testsite.indoors.time < ENVIRONMENTS.testsite.outdoors.time);
  const bank = createSfxBank({ context: ctx, random: seeded() }); bank.setEnvironment("testsite", false); assert.equal(ctx.log.rooms.length, 2); const gate = room => ctx.log.gains.find(g => g.to.includes(room)).gain.value, [open, shut] = ctx.log.rooms;
  assert.ok(gate(open) === 1 && gate(shut) === 0); bank.setEnvironment(undefined, .5); assert.ok(Math.abs(gate(open) - Math.SQRT1_2) < 1e-9 && Math.abs(gate(shut) - Math.SQRT1_2) < 1e-9, "equal power half way"); bank.setEnvironment(undefined, true); assert.ok(gate(open) < 1e-9 && gate(shut) === 1);
  bank.setEnvironment("skydeck", 0); assert.equal(ctx.log.rooms.length, 4); assert.ok(gate(open) === 0 && gate(shut) === 0 && gate(ctx.log.rooms[2]) === 1); bank.setEnvironment("testsite"); assert.equal(ctx.log.rooms.length, 4, "spaces are built once"); assert.equal(bank.stats().map, "testsite");
  bank.setEnvironment("__proto__"); assert.equal(bank.stats().map, "testsite"); bank.dispose();
  const bare = fakeContext(); delete bare.createConvolver; const plain = createSfxBank({ context: bare }); plain.setEnvironment("depot"); assert.ok(plain.play("ar_fire", { self: true })); plain.dispose();
});
test("the ambient bed loops quietly, follows the settings and stops on pause, in menus and in a hidden tab", () => {
  const ctx = fakeContext(); for (const { bed: kind } of Object.values(ENVIRONMENTS)) { const loop = bed(ctx, kind, seeded()), a = loop.getChannelData(0); let sum = 0, peak = 0; for (const v of a) { sum += v * v; peak = Math.max(peak, Math.abs(v)); } assert.ok(Math.sqrt(sum / a.length) < .02 && peak < .15, kind); assert.ok(Math.abs(a[0] - a.at(-1)) < .03, "no click at the seam"); }
  const page = { on: {}, visibilityState: "visible", baseURI: "https://example.test/", addEventListener(t, f) { this.on[t] = f; }, removeEventListener(t) { delete this.on[t]; } }; globalThis.document = page;
  try {
    const bank = createSfxBank({ context: ctx }); bank.setEnvironment("depot", 0); const loop = ctx.log.started.at(-1), gain = loop.to[0].to[0].gain, out = loop.to[0].to[0].to[0]; assert.equal(loop.loop, true); assert.equal(gain.value, 1);
    bank.setEnvironment(undefined, 1); assert.ok(gain.value < .5, "the outside recedes indoors"); bank.setPaused(true); assert.equal(gain.value, 0); bank.setPaused(false); assert.ok(gain.value > 0);
    page.visibilityState = "hidden"; page.on.visibilitychange(); assert.equal(gain.value, 0); page.visibilityState = "visible"; page.on.visibilitychange(); assert.ok(gain.value > 0); bank.setAmbience(false); assert.equal(gain.value, 0); bank.setAmbience(true);
    bank.configure({ master: 0 }); assert.equal(out.gain.value, 0, "master volume rules the bed"); bank.configure({ master: .5, ambience: 0 }); assert.equal(gain.value, 0); bank.dispose(); assert.deepEqual(page.on, {}, "listeners are removed");
  } finally { delete globalThis.document; }
});
test("a hit tells you the zone, and a kill tells you it was a headshot and how many in a row", async () => {
  for (const load of [false, true]) {   // synthesised first, then the recordings
    const ctx = fakeContext(); ctx.decodeAudioData = async bytes => ({ duration: .3, id: bytes.byteLength }); const bank = createSfxBank({ context: ctx, fetch: disk, random: () => .5, voices: 99 }); if (load) await bank.preload("combat");
    const last = () => ctx.log.started.at(-1), rate = () => last().playbackRate.value, zones = ["lower", "upper", "head"].map(zone => { assert.ok(bank.playHitConfirm(zone)); return [last().buffer, last().to[0].gain.value]; });
    assert.equal(new Set(zones.map(z => z[0])).size, 3); assert.equal(!!last().buffer.synth, !load); assert.ok(zones[0][1] < zones[1][1] && zones[1][1] < zones[2][1]); assert.equal(ctx.log.panners.length, 0, "in the head, not in the world");
    bank.playHitConfirm("elbow"); assert.equal(last().buffer, zones[1][0]); bank.playHitConfirm("constructor"); assert.equal(last().buffer, zones[1][0]);
    bank.playKillConfirm(); const plain = last().buffer; bank.playKillConfirm({ headshot: true }); assert.notEqual(last().buffer, plain); assert.ok(!zones.some(z => z[0] === last().buffer || z[0] === plain));
    const climb = [1, 2, 3, 4, 9].map(streak => { bank.playKillConfirm({ streak }); return rate(); }); assert.equal(climb[0], 1); assert.ok(climb[1] > climb[0] && climb[2] > climb[1] && climb[3] > climb[2]); assert.equal(climb[4], climb[3]); assert.ok(climb[3] < 1.6, "subtle");
    // From the game's own events: quick kills are counted, and the count lapses.
    const say = (type, more) => bank.event({ type, id: 0, ...more }, { localId: 0 }); ctx.currentTime = 100; say("kill", {}); assert.equal(rate(), 1); ctx.currentTime = 102; say("kill", { head: true }); assert.equal(rate(), climb[1]); ctx.currentTime = 104; say("kill", {}); assert.equal(rate(), climb[2]); ctx.currentTime = 120; say("kill", {}); assert.equal(rate(), 1);
    for (const [i, zone] of ["lower", "upper", "head"].entries()) { say("hit", { zone, target: 4 }); assert.equal(last().buffer, zones[i][0], zone); } const n = ctx.log.started.length; say("kill", { self: true }); bank.event({ type: "kill", id: 3 }, { localId: 0 }); assert.equal(ctx.log.started.length, n, "no chime for a fall or for someone else"); bank.dispose();
  }
});

test("six reusable HRTF slots, eighteen voices and early distance rejection", () => {
  const ctx=fakeContext(), bank=createSfxBank({context:ctx}), near={x:3,z:1};
  for (const name of ["gear_rustle","shell_casing","distant_rifle_tail","impact_dirt"]) bank.play(name,near);
  bank.play("step_metal",{x:19,z:0});
  bank.play("ar_fire",{x:39,z:0});
  assert.ok(ctx.log.panners.every(p=>p.panningModel==="equalpower"));
  const before=[ctx.log.gains.length,ctx.log.filters.length,ctx.log.panners.length];
  assert.equal(bank.play("gear_rustle",{x:19,z:0}),false);
  assert.equal(bank.playFootstep({x:29,z:0,stance:"sprint"}),false);
  assert.deepEqual([ctx.log.gains.length,ctx.log.filters.length,ctx.log.panners.length],before);
  for(let i=0;i<7;i++) bank.play("ar_fire",near);
  assert.equal(ctx.log.panners.filter(p=>p.panningModel==="HRTF").length,6);
  assert.equal(ctx.log.panners.at(-1).panningModel,"equalpower");
  ctx.log.started.at(-2).onended();
  assert.equal(bank.stats().hrtf,5);
  bank.play("step_wood",near);
  assert.equal(bank.stats().hrtf,6);
  for(let i=0;i<40;i++) bank.play("ar_fire",near);
  assert.equal(bank.stats().voices,18);
  assert.ok(bank.playKillConfirm());
  assert.equal(bank.stats().voices,18);
  assert.ok(bank.stats().hrtf<=6);
  bank.dispose(); assert.equal(bank.stats().hrtf,0);
});

test("occlusion checks are shared per emitter for 100 ms, never across maps or grenade impacts", () => {
  let rays=0;
  const wall=soundOcclusion(),ear={x:0,y:0,z:0},collision={clear(){rays++;return false;}};
  const e={type:"fire",id:0,x:5,y:1,z:3};
  assert.equal(wall(e,ear,collision,1),1);
  assert.equal(wall({...e,type:"step"},ear,collision,100),1);
  for (const patch of [{type:"gear_rustle"},{type:"step",x:29},{x:66}]) assert.equal(wall({...e,...patch},ear,collision,100),0);
  assert.equal(rays,1);
  wall({...e,type:"explode"},ear,collision,100);
  wall({...e,id:1},ear,collision,100);
  wall(e,ear,collision,101);
  wall(e,ear,{...collision},102);
  assert.equal(rays,5);
});
