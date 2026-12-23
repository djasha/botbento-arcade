import assert from "node:assert/strict";
import { readFile, stat, readdir } from "node:fs/promises";
import test from "node:test";
import { attenuation, createSfxBank, cutoff, FALLBACK, GUN_SFX, SFX_NAMES, synth, withSfxBank } from "../src/games/blockzero/sfx-bank.js";

const folder = new URL("../public/blockzero/audio/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", folder)));
const required = `ar_fire heavy_ar_fire smg_fire shotgun_fire sniper_fire pistol_fire suppressed_fire mag_out mag_in bolt_rack shotgun_shell dry_fire
  step_asphalt step_dirt step_metal slide_scrape jump_cloth land_thud frag_explode flash_pop flash_ring smoke_hiss knife_slash hitmarker headshot_crunch kill_confirm body_impact`.split(/\s+/);

function fakeContext() {
  const log = { started: [], panners: [], filters: [], decoded: 0 }, param = v => ({ value: v, setTargetAtTime(x) { this.value = x; } });
  const node = extra => ({ connect() {}, disconnect() {}, ...extra });
  return { log, currentTime: 0, sampleRate: 48000, state: "running", destination: node(),
    listener: { positionX: param(0), positionY: param(0), positionZ: param(0), forwardX: param(0), forwardY: param(0), forwardZ: param(0), upX: param(0), upY: param(0), upZ: param(0) },
    createGain: () => node({ gain: param(1) }), createBiquadFilter() { const n = node({ frequency: param(0), Q: param(0) }); log.filters.push(n); return n; },
    createPanner() { const n = node({ positionX: param(0), positionY: param(0), positionZ: param(0) }); log.panners.push(n); return n; },
    createBufferSource() { const n = node({ playbackRate: param(1), start(at) { n.at = at; log.started.push(n); }, stop() {} }); return n; },
    createBuffer(_, length, rate) { const data = new Float32Array(length); return { duration: length / rate, synth: true, getChannelData: () => data }; },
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
  assert.ok(total < 1.2 * 1024 * 1024); assert.equal(total, manifest.totalBytes);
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
    const bank = createSfxBank({ context: ctx, fetch: get }), out = await bank.preload(); assert.equal(out.loaded, 0);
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
  bank.fire("longbow", { x: 60, y: 1.7, z: 0 }); assert.equal(ctx.log.started.length, 2); assert.equal(ctx.log.panners[0].positionX.value, 60); assert.ok(ctx.log.started[1].at > .1); assert.ok(ctx.log.filters.length >= 2);
  bank.fire("longbow", { own: true }); assert.equal(ctx.log.started.length, 3); assert.equal(bank.play("step_dirt", { x: 400, z: 0 }), false); assert.equal(bank.play("nonsense"), false);
  for (const id of Object.keys(GUN_SFX)) assert.ok(FALLBACK[GUN_SFX[id][0]], id); bank.dispose();
});
test("a full firefight stays inside the voice budget", () => {
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, voices: 12 }); for (let i = 0; i < 200; i++) bank.fire("koi9", { x: i % 30, y: 1, z: 4 });
  assert.ok(bank.stats().voices <= 12); bank.dispose(); assert.equal(bank.stats().voices, 0);
});
test("the overlay keeps the sound API and hands unknown cues back", async () => {
  const calls = [], base = Object.fromEntries(["listener", "event", "step", "fire", "ui", "ambience", "configure", "dispose"].map(k => [k, (...a) => { calls.push([k, a[0]]); }])); base.resume = async () => { calls.push(["resume"]); };
  const ctx = fakeContext(), bank = createSfxBank({ context: ctx, fetch: disk }), sound = withSfxBank(base, bank, { surfaces: ["concrete", "wood", "metal"], shellReload: id => id === "breach12" });
  assert.deepEqual(Object.keys(sound).sort(), Object.keys(base).sort());
  sound.event({ type: "fire", weapon: "bx14", id: 0 }, { localId: 0 }); assert.equal(calls.at(-1)[0], "event", "procedural until loaded");
  await bank.preload(); const n = calls.length;
  for (const e of [{ type: "fire", weapon: "bx14", id: 0 }, { type: "step", mat: 2, id: 0 }, { type: "hit", zone: "head", id: 0 }, { type: "reload", phase: "shell", weapon: "breach12", id: 0 }, { type: "explode", x: 5, y: 0, z: 5 }]) sound.event(e, { localId: 0 });
  assert.equal(calls.length, n); assert.equal(ctx.log.started.length, 5); sound.event({ type: "whizz", x: 1, y: 1, z: 1 }, { localId: 0 }); assert.equal(calls.length, n + 1); sound.dispose();
});
