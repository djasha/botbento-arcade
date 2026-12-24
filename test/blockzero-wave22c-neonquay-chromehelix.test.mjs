import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, Group, Texture, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { palestine, rooftops } from "../src/games/blockzero/flags.js";
import { art, captureMaps, pack, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave22c/", import.meta.url);
const views = {
  neonquay: {
    alley: [-17.84, 1.57, 2.49, -4.16, 4.26, -2.06, 62],
    waterfront: [25.5, 5.84, 19.94, 12.56, 7.7, 36.5, 63],
  },
  chromehelix: {
    atrium: [8.09, 1.44, -4.63, .23, 4.74, 1.35, 75],
    skybridge: [-31.16, 5.43, -2.46, -1.81, 6.65, 4.61, 62],
  },
};

// Frozen at a7c01e0. Include spawns, collision, objectives and every nav edge.
const layout = {
  neonquay: ["b0b8b4345538c6427b2950425fa5fc4b7a7f745b6b62942d9fb7dce07e9cfe09",
    "9c203c05623cab58418aee02b762b3e5089af5066ca0cb86300935f320e1babb"],
  chromehelix: ["b2218f0d0fde44005e74c510b6d18bfcba44785d0d855b435f76e3f6c4c667d4",
    "ba35a956a4dcf87a5ea65f700541785d531cf0f4790a36cb01c5ad4744a46ff0"],
};

const artists = {
  c9043d3066954260aef09877526f5b16: "Vishchun",
  "92a9fab2c7e64bccbc0511be0096994e": "ul1tka",
  "5849c107ecb7472bb1eef028f5b97f0d": "Alex Bes",
  f4fb7741b2a94ae3938355c1c34554a8: "Diego T. Yamaguchi",
  f13930bcb012407bb11360f2861b6536: "ribot02",
  "3f1e626ed7374579ac6aa51b37a26eae": "thekillinggmoon",
  ab3efdd259a54d4aba5f878eacbe3f20: "Alt",
  b0d0304c927b450d904163fa43978519: "EXHALE",
};

if (process.env.BZ_WAVE22C_CAPTURE === "1") test("capture both High maps on SwiftShader", { timeout: 420000 }, t =>
  captureMaps(t, views, gallery, "wave22c", "wave22c"));

// Decode the exact shipped positions, including the meshopt transforms.
// Browser capture exercises real WebP decoding and shader compilation.
async function geometryOf(bytes, name) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld();
  return name ? scene.getObjectByName(name) : scene;
}

for (const [id, shots] of Object.entries(views)) {
  const quay = id === "neonquay";
  const read = file => readFileSync(new URL("maps/" + id + "/" + file, art));

  test(id + " preserves the authoritative layout and navigation graph", () => {
    const files = [read("manifest.json"), read("navmesh.json")];
    assert.deepEqual(files.map(bytes => createHash("sha256").update(bytes).digest("hex")), layout[id]);
    assert.deepEqual(extraMaps[id], JSON.parse(files[0]));
  });

  test(id + " shares the linen atlas and retains the animated folds offline", async t => {
    const props = await geometryOf(readFileSync(new URL("tex/" + id + ".glb", art)));
    const linen = props.getObjectByName("billboard").material.map;
    assert.ok(linen.isTexture);
    const clock = { value: 0 };
    const material = source => {
      const group = new Group(), owned = [];
      palestine(group, id, clock, owned, source);
      const flags = group.getObjectByName("Palestinian flags");
      assert.equal(flags.geometry.attributes.wind.count, rooftops[id].length * 2 * 33 * 11);
      assert.equal(flags.material.uniforms.clock, clock);
      t.after(() => { for (const mesh of owned) { mesh.geometry.dispose(); mesh.material.dispose(); } });
      return flags.material;
    };
    const online = material(props), offline = material(null);
    assert.equal(online.uniforms.linen.value, linen);
    assert.equal(offline.uniforms.linen.value, undefined);
    assert.equal(online.vertexShader, offline.vertexShader);
  });

  test(id + " binds photographic surfaces to the original night shader slots", () => {
    const world = pack("maps/" + id + "/world", quay ? 1_350_000 : 1_100_000);
    for (const key of quay ? ["glow", "visor", "harbour"] : ["glow", "rainGlass", "hologram"])
      world.material(key);
    world.scan("metal", "rusty_metal_02");
    world.scan("plate", "metal_plate_02");
    world.scan("slab", "dirty_concrete");
    for (const [key, name] of [["wet", "asphalt_pit_lane"], ["alloy", "concrete_wall_006"], ["freight", "rusty_corrugated_iron"]]) {
      world.scan(key, name);
      const m = world.material(key);
      assert.deepEqual(world.image(m.pbrMetallicRoughness.baseColorTexture).size, [2048, 2048]);
      assert.deepEqual(world.image(m.normalTexture).size, [512, 512]);
      assert.deepEqual(world.image(m.occlusionTexture).size, [256, 256]);
    }
  });

  test(id + " keeps freight muted and luminous trim confined to small fixtures", async () => {
    const scene = await geometryOf(read("world.glb"));
    const color = scene.getObjectByName("freight").geometry.attributes.color;
    for (let i = 0; i < color.count; i++) {
      const rgb = [color.getX(i), color.getY(i), color.getZ(i)];
      assert.ok(Math.max(...rgb) - Math.min(...rgb) < .45, "saturated cargo " + rgb);
    }
    // Check in metres after undoing mesh quantization. The longest lens
    // spans 2.56 m, well short of the old full-width illuminated borders.
    const { geometry, matrixWorld } = scene.getObjectByName("glow");
    const a = new Vector3(), b = new Vector3();
    for (let i = 0; i < geometry.index.count; i++) {
      const j = i % 3 === 2 ? i - 2 : i + 1;
      a.fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i)).applyMatrix4(matrixWorld);
      b.fromBufferAttribute(geometry.attributes.position, geometry.index.getX(j)).applyMatrix4(matrixWorld);
      assert.ok(a.distanceTo(b) < 2.6, "long emissive edge " + a.distanceTo(b));
    }
  });

  test(id + " keeps the new street models clear of every standing navigation node", async () => {
    const bytes = readFileSync(new URL("tex/" + id + ".glb", art));
    const { geometry, matrixWorld } = await geometryOf(bytes, "streetscape");
    const bvh = new MeshBVH(geometry, { indirect: true });
    const inverse = matrixWorld.clone().invert(), body = new Box3();
    for (const [x, y, z] of JSON.parse(read("navmesh.json")).nodes) {
      // Leave a few centimetres for contact with walkable roofs and hoods.
      body.min.set(x - .36, y + .035, z - .36);
      body.max.set(x + .36, y + 1.82, z + .36);
      assert.ok(!bvh.intersectsBox(body, inverse), "prop intersects route at " + [x, y, z]);
    }
  });

  test(id + " includes credited Objaverse models, facade scans and separate display artwork", () => {
    const props = pack("tex/" + id, 950_000);
    const base = key => props.image(props.material(key).pbrMetallicRoughness.baseColorTexture).name;
    assert.equal(base("tower"), (quay ? "Facade025A" : "Facade022A") + "-office");
    assert.equal(base("billboard"), "signs");
    assert.equal(base("streetscape"), "streetscape");
    assert.equal(props.image(props.material("streetscape").emissiveTexture).name, "shop-lights");
    assert.equal(props.image(props.material("tapestry").emissiveTexture).name, "displays");
    const credits = readFileSync(new URL("maps/EXTRA_MAPS_CREDITS.md", art), "utf8");
    const { sources } = props.nodes.find(n => n.name === "streetscape").extras;
    const expected = quay ? { ...artists, da77a8c75ddd4d7a8391912ba35735b8: "3D Error 404" } : artists;
    assert.deepEqual(sources.map(s => s.source.slice(-32)).sort(), Object.keys(expected).sort());
    for (const { source, author, license } of sources) {
      assert.match(license, /^CC-BY-4\.0 /);
      const artist = expected[source.slice(-32)];
      assert.equal(author.split(" (")[0], artist);
      assert.ok(credits.includes(source) && credits.includes(artist), source);
    }
  });

  test(id + " ships a 2K sky, HDR probe, map card and two 1080p proofs", () => {
    assert.deepEqual(webp(read("sky.webp")), [2048, 1024]);
    assert.deepEqual(webp(read("shade.webp")), [896, 896]);
    assert.match(read("probe.hdr").toString("ascii", 0, 80), /-Y 128 \+X 256/);
    assert.deepEqual(webp(read("preview.webp")), [864, 268]);
    for (const name of Object.keys(shots)) {
      const path = new URL(id + "-" + name + ".webp", gallery);
      assert.deepEqual(webp(readFileSync(path)), [1920, 1080], path.pathname);
    }
  });
}
