import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { Box3, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const root = new URL("../public/blockzero/", import.meta.url);
// Every shipped GLB: size budget in kB (about 1% above the packed file), nodes, primitives and triangles.
const FILES = {
  "maps/canyonoutpost/world": [796, 9, 9, 9152],
  "maps/chromehelix/world": [1072, 10, 10, 41204],
  "maps/citadelruins/world": [1102, 8, 8, 41948],
  "maps/coastalmeridian/world": [1104, 13, 13, 24693],
  "maps/depot/collision": [13, 1, 1, 1050],
  "maps/depot/world": [2043, 2, 11, 68482],
  "maps/froststation/world": [1080, 9, 9, 40646],
  "maps/neonquay/world": [1202, 10, 10, 53048],
  "maps/neorebirth/world": [1042, 9, 9, 80058],
  "maps/skydeck/collision": [11, 1, 1, 884],
  "maps/skydeck/world": [1996, 3, 10, 61778],
  "maps/spiredistrict/world": [2108, 17, 17, 114013],
  "maps/testsite/world": [3457, 3, 24, 151341],
  "maps/verdantnexus/world": [2264, 10, 10, 90730],
  "tex/bike": [360, 4, 4, 12395],
  "tex/canyonoutpost-detail": [372, 4, 4, 6758],
  "tex/canyonoutpost": [352, 5, 5, 20794],
  "tex/chromehelix": [543, 6, 6, 25227],
  "tex/citadelruins": [687, 8, 8, 44194],
  "tex/civilians": [373, 3, 3, 5913],
  "tex/coastalmeridian-detail": [391, 5, 5, 16265],
  "tex/coastalmeridian": [547, 7, 7, 33044],
  "tex/depot": [1481, 19, 19, 49633],
  "tex/froststation": [716, 7, 7, 52640],
  "tex/gear": [165, 3, 3, 8140],
  "tex/katana": [163, 3, 3, 4760],
  "tex/neonquay": [690, 7, 7, 37851],
  "tex/neorebirth-detail": [2020, 5, 5, 20856],
  "tex/neorebirth": [835, 9, 9, 33809],
  "tex/outskirts": [800, 6, 6, 69344],
  "tex/quadra": [416, 6, 6, 10502],
  "tex/skydeck": [605, 10, 10, 12149],
  "tex/spiredistrict": [589, 11, 11, 28428],
  "tex/sunny": [405, 1, 2, 17784],
  "tex/testsite-detail": [1719, 35, 35, 101523],
  "tex/testsite": [445, 3, 3, 15432],
  "tex/vehicles": [1310, 12, 58, 48549],
  "tex/verdantnexus-detail": [793, 6, 6, 321],
  "tex/verdantnexus": [1323, 12, 12, 51348],
  "weapons/attachments": [241, 23, 11, 7044],
  "weapons/breach12": [140, 7, 3, 2813],
  "weapons/bx14": [371, 9, 4, 8860],
  "weapons/cyber": [1281, 34, 12, 104495],
  "weapons/dummy": [19, 2, 2, 2337],
  "weapons/gale12": [357, 7, 3, 10484],
  "weapons/hands": [564, 23, 3, 23645],
  "weapons/heron": [383, 9, 4, 11728],
  "weapons/koi9": [441, 9, 4, 17974],
  "weapons/lite": [782, 22, 22, 27855],
  "weapons/longbow": [338, 11, 5, 13159],
  "weapons/m9": [337, 7, 3, 9418],
  "weapons/magnum": [319, 9, 4, 7316],
  "weapons/nightjar": [366, 9, 4, 11108],
  "weapons/operator": [1989, 146, 124, 158257],
  "weapons/osprey": [365, 9, 4, 11220],
  "weapons/scout": [419, 11, 5, 17031],
  "weapons/street": [637, 28, 6, 53509],
  "weapons/sunbird": [346, 9, 4, 9442],
  "weapons/tern": [391, 9, 4, 11808],
  "weapons/vanguard": [1238, 34, 12, 106424],
  "weapons/vectors": [276, 9, 4, 6103],
  "weapons/wasp": [365, 9, 4, 10676],
};
const TOTAL = 49_000_000;
// Mesh names the game looks up, and the maps whose baked light is sampled through TEXCOORD_1.
const NAMES = {
  "maps/testsite/world": ["world", "props", "far"], "maps/depot/world": ["world", "props"], "maps/skydeck/world": ["world", "props", "far"],
  "maps/spiredistrict/world": ["brick", "pavers", "glow", ...[1, 2, 3, 4, 5].map(n => "tower" + n)],
  "maps/neonquay/world": ["wet", "alloy", "glow", "visor", "harbour"], "maps/chromehelix/world": ["wet", "alloy", "glow", "rainGlass", "hologram"],
  "maps/neorebirth/world": ["wet", "alloy", "glow", "hologram", "visor", "ocean"], "tex/neorebirth-detail": ["wet", "alloy", "trim", "glow", "towerCliffs"],
  "tex/neonquay": ["tower", "billboard"], "tex/chromehelix": ["tower", "billboard"], "tex/neorebirth": ["tower", "billboard"],
  "maps/verdantnexus/world": ["road", "tile", "glow", "glass", "sea", "sand", "towerTrim", "alloy"],
  "tex/verdantnexus": ["horizon1", "horizon2", "office0", "office1", "office2", "office3", "sign"],
  "tex/verdantnexus-detail": ["pine", "fir", "jacaranda", "boulder", "fern", "maglevLight"],
  "tex/citadelruins": ["ridge0", "ridge1", "ridge2", "foliage"], "tex/outskirts": ["ridge0", "ridge1", "ridge2", "testsite", "depot", "skydeck"],
  "tex/gear": ["flashbang", "smoke_grenade", "combat_knife"], "tex/katana": ["katana_hilt", "katana_blade", "katana_edge"], "tex/civilians": ["walker0", "walker1", "walker2"], "weapons/hands": ["arm", "watch", "band"], "weapons/dummy": ["dummy_head", "dummy_body"],
  "weapons/operator": ["glove_open", ...[0, 1, 2, 3, 4].flatMap(n => ["look" + n, "look" + n + "_far"])],
  "weapons/street": [5, 6, 7].flatMap(n => ["look" + n, "look" + n + "_far"]),
  "weapons/cyber": [8, 9, 10, 11, 12, 13].flatMap(n => ["look" + n, "look" + n + "_far"]),
  "weapons/vanguard": [14, 15, 16, 17, 18, 19].flatMap(n => ["look" + n, "look" + n + "_far"]),
};
const BAKED = ["maps/testsite/world", "maps/depot/world", "maps/skydeck/world"];

function parse(id) {
  const bytes = readFileSync(new URL(id + ".glb", root)), end = 20 + bytes.readUInt32LE(12);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  return { bytes, json: JSON.parse(bytes.toString("utf8", 20, end)), bin: bytes.subarray(end + 8) };
}

/** The game's loader and decoder. Node cannot decode WebP, so textures stay empty. */
function load({ bytes }) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
}

test("every Block Zero GLB has a budget and the whole set stays inside its own", () => {
  const found = globSync("**/*.glb", { cwd: root }).map(f => f.replaceAll("\\", "/").slice(0, -4)).sort();
  assert.deepEqual(found, Object.keys(FILES).sort());
  let total = 0;
  for (const id of found) {
    const { length } = readFileSync(new URL(id + ".glb", root));
    assert.ok(length <= FILES[id][0] * 1000, `${id} takes ${length} bytes`);
    total += length;
  }
  assert.ok(total <= TOTAL, `all GLBs take ${total} bytes`);
});

for (const [id, [, nodes, primitives, triangles]] of Object.entries(FILES)) test(id + ".glb loads with its meshes, UVs and skins intact", async () => {
  const file = parse(id), { json, bin } = file, all = json.meshes.flatMap(m => m.primitives);
  assert.deepEqual([json.nodes.length, all.length], [nodes, primitives]);

  // Vertex and index streams use the original meshopt codec, the one EXT_meshopt_compression allows.
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"));
  for (const { extensions } of json.bufferViews) {
    const packed = extensions?.EXT_meshopt_compression;
    if (packed) assert.equal(bin[packed.byteOffset ?? 0], packed.mode === "TRIANGLES" ? 0xe1 : 0xa0);
  }
  // No vertex data is shipped that nothing draws.
  const used = new Set([...all.flatMap(p => [p.indices, ...Object.values(p.attributes)]), ...(json.skins ?? []).map(s => s.inverseBindMatrices)]);
  assert.equal(used.size, json.accessors.length, "unused accessors");
  for (const image of json.images ?? []) {
    const view = json.bufferViews[image.bufferView], at = view.byteOffset ?? 0;
    assert.equal(image.mimeType, "image/webp");
    assert.equal(bin.toString("ascii", at, at + 4) + bin.toString("ascii", at + 8, at + 12), "RIFFWEBP");
    assert.equal(bin.readUInt32LE(at + 4) + 8, view.byteLength);
  }

  const { scene } = await load(file), meshes = [];
  scene.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, primitives);
  let count = 0;
  for (const { name, geometry: g, material, isSkinnedMesh, skeleton } of meshes) {
    const { position, normal, uv, uv1, skinIndex, skinWeight } = g.attributes, size = position.count;
    for (const a of Object.values(g.attributes)) assert.equal(a.count, size, name);
    assert.ok(g.index.array.every(i => i < size), name + " has an index out of range");
    count += g.index.count / 3;
    const box = new Box3().setFromBufferAttribute(position);
    assert.ok([...box.min, ...box.max].every(Number.isFinite) && !box.isEmpty(), name + " has no extent");
    if (material.map) assert.ok(normal && uv, name + " needs a normal and a UV for its textures");
    if (BAKED.includes(id) && name !== "far" && !name.startsWith("far_")) assert.ok(uv1, name + " lost its lightmap UV");
    if (isSkinnedMesh) {
      assert.ok(skinIndex && skinWeight && skeleton.bones.every(Boolean), name);
      for (let i = 0; i < size; i++) for (const get of ["getX", "getY", "getZ", "getW"])
        if (skinWeight[get](i) > 0) assert.ok(skinIndex[get](i) < skeleton.bones.length, name + " is bound to a missing bone");
    }
  }
  assert.equal(count, triangles);
  for (const name of NAMES[id] ?? []) assert.ok(scene.getObjectByName(name), "missing " + name);
  assert.equal(meshes.some(m => m.isSkinnedMesh), ["operator", "street", "cyber", "vanguard", "hands"].some(n => id === "weapons/" + n));
});
