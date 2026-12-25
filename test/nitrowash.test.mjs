// Nitro Wash as the site ships it: listed everywhere, with real pictures, a clean
// model for the asset library and an offline copy inside the size budget.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { aura } from "../src/auras.js";
import { collection, levels, seed } from "../src/catalog.js";
import { genres } from "../src/gallery-filters.js";
import { meta } from "../src/games/nitrowash/meta.js";
import { pilot } from "../src/games/nitrowash/sim.js";
import { medalCount, targets } from "../src/medals.js";
import { added, notes, runLength } from "../src/notes.js";
import { createReplay } from "../src/replay.js";
import { driver } from "../src/rival.js";
import { shots } from "../src/shots.js";
import { createSimulation } from "../src/verify-run.js";
import { checkPublicText, exportAsset, inspectGlb } from "../scripts/pack.mjs";
import { soloBundle } from "../scripts/standalone.mjs";

const id = "nitrowash", file = name => new URL("../" + name, import.meta.url), size = name => statSync(file(name)).size;
const game = collection.find(g => g.id === id);

test("the gallery lists it as a race with its own card, medals, news and light", () => {
  assert.ok(game);
  assert.equal(game.title, "Nitro Wash");
  assert.ok(genres.racing.matches(game));
  assert.equal(game.accent, meta.accent);
  assert.deepEqual(targets[id], [...targets[id]].sort((a, b) => a - b));
  assert.match(JSON.stringify(notes[id]), /Nitro Wash opens/);
  assert.equal(added(id), "2026-12-25");
  assert.equal(runLength[id], "70 sec");
  assert.ok(Buffer.from(aura(id).split(",")[1], "base64").toString("latin1").startsWith("RIFF"));
});

// Reads the size from the three kinds of WebP header.
function webp(name) {
  const b = readFileSync(file(name)), kind = b.toString("latin1", 12, 16);
  assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP", name);
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === "VP8L") { const n = b.readUInt32LE(21); return [(n & 16383) + 1, (n >> 14 & 16383) + 1]; }
  return [b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383];
}

test("covers and gameplay pictures exist at full size", () => {
  assert.deepEqual(webp(`public/covers/${id}.webp`), [2176, 1360]);
  assert.deepEqual(webp(`public/covers/card/${id}.webp`), [1120, 700]);
  assert.deepEqual(webp(`public/covers/compact/${id}.webp`), [480, 300]);
  assert.deepEqual(webp(`public/covers/${id}-model.webp`), [1060, 750]);
  for (const width of [640, 1120, 1920]) {
    const b = readFileSync(file(`public/covers/avif/${id}-${width}.avif`));
    assert.equal(b.toString("latin1", 4, 12), "ftypavif");
    assert.ok(b.length > 20000 && b.length < 320000);
  }
  assert.ok(shots[id].length >= 4);
  for (const { small, large, alt } of shots[id]) {
    assert.ok(alt.length > 8);
    assert.deepEqual(webp("public/" + small.slice(2)), [640, 360]);
    assert.deepEqual(webp("public/" + large.slice(2)), [1600, 900]);
  }
});

test("the pace bot earns a medal on every level and a quick driver earns gold", () => {
  for (const difficulty of levels) {
    const log = createReplay(id, difficulty);
    let end = null;
    const sim = createSimulation(log, e => end = e), bot = driver(log, sim);
    for (let i = 0; !end && i < 9000; i++) sim.update(1 / 60, bot(i));
    assert.ok(medalCount(id, end.score) >= 1, difficulty + " " + end.score);
  }
  let end = null;
  const sim = createSimulation({ game: id, seed, difficulty: "standard" }, e => end = e);
  while (!end) sim.update(1 / 60, pilot(sim.inspect(), { fast: true }));
  assert.equal(medalCount(id, end.score), 3);
});

test("the library model is a clean, original GLB", async () => {
  const { bytes, geometry } = await exportAsset(id);
  assert.ok(geometry.triangles > 60000);
  assert.ok(bytes.length < 6e6);
  await inspectGlb(bytes, id);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true))));
  assert.ok(!json.images && !json.textures, "no textures");
  assert.ok(json.nodes.some(n => n.name === meta.assetName));
});

test("sources hold no private text, and the offline page stays inside 2.5 MB", async () => {
  const folder = `src/games/${id}/`;
  for (const name of readdirSync(file(folder))) checkPublicText(name, readFileSync(file(folder + name), "utf8"));
  const models = Object.fromEntries(["iris", "iris-six"].map(name => [name, readFileSync(file(`public/models/${name}.glb`)).toString("base64")]));
  const { js, css } = await soloBundle(id, models);
  checkPublicText("offline " + id, js);
  const total = Buffer.byteLength(js) + Buffer.byteLength(css) + Math.ceil(size(`public/covers/${id}.webp`) / 3) * 4 + size("LICENSE") + size("THIRD_PARTY.md") + 4000;
  assert.ok(total < 2_500_000, total + " bytes");
  assert.ok(!existsSync(file("public/" + id)), "no downloads beside the code");
});
