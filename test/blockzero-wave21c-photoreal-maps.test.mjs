import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { art, captureMaps, pack, webp } from "./blockzero-map-art.mjs";
import test from "node:test";

const gallery = new URL("../docs/performance/blockzero-wave21c/", import.meta.url);
const views = {
  verdantnexus: {
    street: [1.8, 1.61, 10.6, 0, 7.3, -17, 60],
    interior: [-39.1, 1.52, -33, -27.7, 1.56, -35.3, 74],
    forest: [-185.5, 7.76, -152.2, -155, 10.7, -132, 59],
    harbor: [104, 2.1, 209, 73, 11.7, 177, 65],
  },
  neorebirth: {
    plaza: [-3.62, 2.72, 29.51, -2.81, 7.55, 12.49, 54],
    street: [50.91, 1.53, 4.67, 57.6, 4.2, -11, 61],
  },
};

test("Verdant Nexus binds the scans, lamp spill and glass facades to the intended UV sets", () => {
  const world = pack("maps/verdantnexus/world", 2_400_000);
  const props = pack("tex/verdantnexus", 1_400_000);
  const trees = pack("tex/verdantnexus-detail", 2_400_000);
  world.scan("road", "asphalt_pit_lane");
  world.scan("stone", "concrete_wall_006");
  world.scan("tile", "dirty_concrete");
  world.scan("sand", "brown_mud_leaves_01");
  world.scan("alloy", "rusty_metal_02");
  props.scan("steel", "rusty_corrugated_iron");
  props.scan("horizon1", "cliff_side");
  for (const key of ["road", "tile"]) {
    assert.equal(world.material(key).emissiveTexture.texCoord, 1);
    assert.ok(Object.hasOwn(world.meshes[key].attributes, "TEXCOORD_1"));
  }
  for (const key of ["pine", "fir"]) {
    const m = trees.material(key);
    assert.equal(m.alphaMode, "MASK");
    assert.equal(trees.image(m.normalTexture).name, "pine_bark_nor_gl");
    assert.equal(trees.image(m.pbrMetallicRoughness.metallicRoughnessTexture).name, "pine_bark_arm");
  }
  const facades = [0, 1, 2, 3].map(i => props.material("office" + i));
  assert.equal(new Set(facades.map(m => props.image(m.emissiveTexture).name)).size, 4);
});

test("Neo Rebirth upgrades the initial scans at matching material slots after streaming", () => {
  const world = pack("maps/neorebirth/world", 1_800_000);
  const props = pack("tex/neorebirth", 1_100_000);
  const detail = pack("tex/neorebirth-detail", 2_600_000);
  world.scan("wet", "asphalt_pit_lane");
  world.scan("alloy", "concrete_wall_006");
  world.scan("freight", "rusty_corrugated_iron");
  world.scan("metal", "rusty_metal_02");
  props.scan("towerCliffs", "cliff_side");
  for (const key of Object.keys(detail.meshes)) assert.ok(world.meshes[key] || props.meshes[key], key);
  for (const key of ["wet", "alloy"]) {
    const m = detail.material(key);
    assert.deepEqual(detail.image(m.pbrMetallicRoughness.baseColorTexture).size, [2048, 2048]);
    assert.deepEqual(detail.image(m.normalTexture).size, [1024, 1024]);
  }
});

test("both maps batch the selected artist models and ship their attribution with the meshes", () => {
  const credits = readFileSync(new URL("maps/EXTRA_MAPS_CREDITS.md", art), "utf8");
  const shared = [
    "c9043d3066954260aef09877526f5b16", "92a9fab2c7e64bccbc0511be0096994e",
    "5849c107ecb7472bb1eef028f5b97f0d", "f4fb7741b2a94ae3938355c1c34554a8",
    "f13930bcb012407bb11360f2861b6536", "3f1e626ed7374579ac6aa51b37a26eae",
  ];
  const verdant = [
    "c271103cd2f84ed3992baeda6416bbb0", "ab3efdd259a54d4aba5f878eacbe3f20",
    "8bc4ca48b2e244ff8b5ba714a2ec1963", "da77a8c75ddd4d7a8391912ba35735b8",
    "b0d0304c927b450d904163fa43978519",
  ];
  for (const id of Object.keys(views)) {
    const nexus = id === "verdantnexus";
    const props = pack("tex/" + id, nexus ? 1_400_000 : 1_100_000);
    const m = props.material("streetscape");
    assert.equal(m.name, "props"); // Untiled in both world shaders.
    assert.equal(props.image(m.pbrMetallicRoughness.baseColorTexture).name, "streetscape");
    assert.equal(props.image(m.emissiveTexture).name, "shop-lights");
    const { sources } = props.nodes.find(n => n.name === "streetscape").extras;
    const expected = nexus ? [...shared, ...verdant] : [...shared];
    assert.deepEqual(sources.map(s => s.source.slice(-32)).sort(), expected.sort());
    for (const { author, source, license } of sources) {
      assert.match(license, /^CC-BY-4\.0 /);
      assert.ok(credits.includes(source) && credits.includes(author.split(" (")[0]), source);
    }
  }
});

// Optional, local proof run. Use the production theatre, streamed detail,
// shadows and colour grade. Intercept all URLs in memory, including the GLBs.
if (process.env.BZ_WAVE21C_CAPTURE === "1") test("capture both High maps on SwiftShader", { timeout: 420000 }, async t => {
  await captureMaps(t, views, gallery, "wave21c", "w21c");
});

for (const [id, shots] of Object.entries(views)) test(id + " ships its sky, HDR probe, signage and full-HD proof", () => {
  const read = file => readFileSync(new URL("maps/" + id + "/" + file, art));
  assert.deepEqual(webp(read("sky.webp")), [2048, 1024]);
  assert.deepEqual(webp(read("preview.webp")), [864, 268]);
  const header = read("probe.hdr").toString("ascii", 0, 80);
  assert.ok(header.includes(id === "verdantnexus" ? "-Y 256 +X 512" : "-Y 128 +X 256"));
  const props = pack("tex/" + id, id === "verdantnexus" ? 1_400_000 : 1_100_000);
  assert.equal(props.material("lane").alphaMode, "MASK");
  assert.equal(props.image(props.material("tapestry").emissiveTexture).name, "displays");
  for (const key of Object.keys(shots)) {
    const path = new URL(id + "-" + key + ".webp", gallery);
    assert.deepEqual(webp(readFileSync(path)), [1920, 1080], path.pathname);
  }
});
