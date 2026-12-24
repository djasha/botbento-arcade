import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, Color, Group, Matrix4, Texture } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { palestine, rooftops } from "../src/games/blockzero/flags.js";
import { dressingPlan, instanceDressing } from "../src/games/blockzero/dressing.js";
import { batchRigidFinishes } from "../src/games/blockzero/rigid-batches.js";
import { collectResources } from "../src/games/blockzero/vram-cache.js";
import { art, captureMaps, pack, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave23a/", import.meta.url);
const views = {
  froststation: {
    card: [-6.8, 1.54, 21.13, .5, 4.34, 4.6, 89],
    courtyard: [-6.8, 1.54, 21.13, .5, 4.98, 4.6, 67],
    bunker: [-4.65, 1.54, 5.88, -.29, 2.87, -1.66, 73],
    // Look back through the opposite portal with the parked rover in the frustum.
    benchmark: [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76],
  },
  citadelruins: {
    plaza: [-3.85, 1.78, 15.6, 0, 4.54, 0, 58],
    ramparts: [8, 4.7, -6, 0, 8, -24, 62],
  },
  neorebirth: { benchmark: [-30.3, 10.68, 59, -16, 6.4, 29, 64] },
};
const budgets = { froststation: 65, citadelruins: 70, neorebirth: 95 };
const capture = process.env.BZ_WAVE23A_CAPTURE === "1";
test("High on SwiftShader includes shadows, streamed dressing, vehicles and post", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 420000,
}, t => captureMaps(t, views, capture ? gallery : null, "wave23a", "wave23a", budgets));

// Original bytes at 73d1c4b. Include spawns, colliders, objectives and every nav edge.
const layout = {
  froststation: ["5ae1a4437e2d10958f07eae617fe17f98c3c1d2941952c8ccc55df3a5b288ef6",
    "9d23685b4eda47967507a44ddf7d08023c28d1e004017ad351517706ceee3a54"],
  citadelruins: ["3920a3a7c5b969d760b5c7fd1742fd209adb4657790279cdc8d242339b3908b5",
    "71f68eb75ad180f05f0257b2ffeb3f7854ed3b01c2806ebd6610c2d08fece6fd"],
  neorebirth: ["a4fd9018b7147cf374be25b4d4ba23b211f198e94c888a983d71eeee59aa81ae",
    "25a03539f60530bdb8acf9611149dd4e9f588311e14dbd0ac9a13b2c43b03489"],
};

async function model(name) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  const bytes = readFileSync(new URL("tex/" + name + ".glb", art));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld();
  return scene;
}

for (const [id, hashes] of Object.entries(layout)) {
  const read = file => readFileSync(new URL("maps/" + id + "/" + file, art));
  test(id + " preserves gameplay and navigation byte for byte", () => {
    const files = [read("manifest.json"), read("navmesh.json")];
    assert.deepEqual(files.map(bytes => createHash("sha256").update(bytes).digest("hex")), hashes);
    assert.deepEqual(extraMaps[id], JSON.parse(files[0]));
  });
  if (id === "neorebirth") continue;
  const frost = id === "froststation";

  test(id + " has 2K playable surfaces with paired OpenGL normals and packed ARM", () => {
    const world = pack("maps/" + id + "/world", frost ? 1_150_000 : 1_350_000);
    world.material("glow");
    world.material(frost ? "visor" : "water");
    const tiles = frost ? { sand: "snow_02", slush: "snow_03", bunker: "concrete_wall_006", steel: "rusty_metal_02" }
      : { road: "cobblestone_floor_08", stone: "sandstone_blocks_05", ashlar: "castle_brick_01" };
    for (const [key, scan] of Object.entries(tiles)) {
      world.scan(key, scan);
      const m = world.material(key), n = key === "ashlar" ? 384 : 512;
      assert.deepEqual(world.image(m.pbrMetallicRoughness.baseColorTexture).size, [2048, 2048]);
      assert.deepEqual(world.image(m.normalTexture).size, [n, n]);
      assert.deepEqual(world.image(m.occlusionTexture).size, [256, 256]);
    }
    const details = frost ? { freight: "rusty_corrugated_iron", slab: "dirty_concrete", trim: "metal_plate_02" }
      : { earth: "brown_mud_leaves_01", timber: "bark_willow" };
    for (const [key, scan] of Object.entries(details)) world.scan(key, scan);
  });

  test(id + " packs credited Poly Haven props, foliage and cliff scans", () => {
    const props = pack("tex/" + id, frost ? 900_000 : 950_000);
    for (const key of ["ridge0", "ridge1", "ridge2", "rock"]) props.scan(key, "cliff_side");
    props.scan("streetscape", "streetscape");
    props.material(frost ? "sign" : "tapestry");
    if (!frost) props.scan("cloth", "rough_linen");
    const tree = props.material("foliage");
    assert.equal(tree.alphaMode, "MASK");
    assert.equal(props.image(tree.pbrMetallicRoughness.baseColorTexture).name, frost ? "fir_tree_01" : "olive");
    const authors = frost ? { portable_generator: "James Ray Cock", barrel_03: "Serhii Khromov", concrete_road_barrier_02: "Amal Kumar" }
      : { wooden_crate_01: "James Ray Cock", ceramic_pot: "Aron Łyczek", jug_01: "Kuutti Siitonen", antique_ceramic_vase_01: "James Ray Cock" };
    const { sources } = props.nodes.find(node => node.name === "streetscape").extras;
    assert.deepEqual(sources, Object.entries(authors).map(([key, author]) => ({
      source: "https://polyhaven.com/a/" + key, author, license: "CC0-1.0",
    })));
    const credits = readFileSync(new URL("maps/EXTRA_MAPS_CREDITS.md", art), "utf8");
    for (const { source, author } of sources) assert.ok(credits.includes(source) && credits.includes(author), source);
  });

  test(id + " keeps packed triangles out of spawns, walkways, vaults and landings", async () => {
    const { geometry, matrixWorld } = (await model(id)).getObjectByName("streetscape");
    const bvh = new MeshBVH(geometry, { indirect: true });
    const inverse = matrixWorld.clone().invert(), body = new Box3();
    const { nav, manifest, collision } = mapWorld(id);
    function clear(x, y, z, radius, height = 1.82) {
      body.min.set(x - radius, y + .035, z - radius);
      body.max.set(x + radius, y + height, z + radius);
      assert.ok(!bvh.intersectsBox(body, inverse), "prop on route at " + [x, y, z]);
    }
    for (const [x, y, z] of Object.values(manifest.spawns).flat()) clear(x, y, z, 1.36);
    const route = new Map(nav.nodes.map(node => [node.i, node]));
    for (const a of route.values()) {
      clear(a.x, a.y, a.z, .36);
      for (const j of a.to) {
        const b = route.get(j);
        if (!b) continue;
        const length = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.ceil(length / .24);
        const hop = a.hop?.has(j), drop = a.y - b.y >= manifest.minDrop;
        let y = a.y;
        if (hop) {
          // A vault can begin and end on the ground. Cross at the actual
          // ledge height chosen by buildNav, above the intervening cover.
          const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
          const hit = collision.raycast(a.x, a.y + .56, a.z, dx, 0, dz, length, true, true);
          const t = Math.max(0, hit.t - .38);
          y = Math.max(b.y, collision.ledge(a.x + dx * t, a.y, a.z + dz * t, dx, dz).y);
        }
        for (let k = 1; k < steps; k++) {
          const x = a.x + (b.x - a.x) * k / steps, z = a.z + (b.z - a.z) * k / steps;
          if (!hop && !drop) y = collision.ground(x, y, z, .2, .46);
          clear(x, y, z, hop || drop ? .3 : .36, hop ? 1.24 : 1.82);
        }
      }
    }
  });

  test(id + " ships a 2K sky, HDR probe, map card and two full-HD proofs", () => {
    assert.deepEqual(webp(read("sky.webp")), [2048, 1024]);
    assert.deepEqual(webp(read("shade.webp")), frost ? [896, 672] : [944, 736]);
    assert.match(read("probe.hdr").toString("ascii", 0, 80), /-Y 128 \+X 256/);
    assert.deepEqual(webp(read("preview.webp")), [864, 268]);
    for (const name of Object.keys(views[id]).filter(key => key !== "benchmark" && key !== "card")) {
      assert.deepEqual(webp(readFileSync(new URL(id + "-" + name + ".webp", gallery))), [1920, 1080]);
    }
  });
}

test("Citadel flags sample the awnings' linen and keep the same folds offline", async t => {
  const props = await model("citadelruins");
  const clock = { value: 0 }, owned = [];
  t.after(() => { for (const m of owned) { m.geometry.dispose(); m.material.dispose(); } });
  function flags(source) {
    const group = new Group();
    palestine(group, "citadelruins", clock, owned, source);
    const cloth = group.getObjectByName("Palestinian flags");
    assert.equal(cloth.geometry.attributes.wind.count, rooftops.citadelruins.length * 2 * 33 * 11);
    assert.equal(cloth.material.uniforms.clock, clock);
    return cloth.material;
  }
  const online = flags(props), offline = flags(null);
  assert.equal(online.uniforms.linen.value, props.getObjectByName("cloth").material.map);
  assert.equal(offline.uniforms.linen.value, undefined);
  assert.equal(online.vertexShader, offline.vertexShader);
});

test("rigid batches preserve every indexed triangle, joint transform, glass pane and texture", async () => {
  const source = await model("vehicles");
  const textures = () => new Set([...collectResources(source)].filter(t => t.isTexture));
  const indexCounts = () => source.children.map(joint => {
    let count = 0;
    joint.traverse(m => { if (m.isMesh) count += m.geometry.index.count; });
    return [joint.name, joint.matrix.toArray(), count];
  });
  const before = indexCounts(), maps = textures(), body = source.getObjectByName("rover_body");
  const glass = body.children.filter(m => m.material.transparent);
  batchRigidFinishes(source);
  assert.deepEqual(indexCounts(), before);
  assert.deepEqual(textures(), maps);
  assert.deepEqual(body.children.filter(m => m.material.transparent), glass);
  assert.ok(body.children.length <= 6);
  const { attributes } = source.getObjectByName("rover_body_finishes").geometry;
  for (const name of ["finish", "radiance", "color", "normal"]) assert.equal(attributes[name].count, attributes.position.count);
});

test("Neo multi-draw retains every fixture, transform, colour and shadow setting", async () => {
  const manifest = extraMaps.neorebirth;
  const plain = new Group(), packed = new Group(), handles = [];
  function placements(group) {
    const result = [], matrix = new Matrix4(), color = new Color();
    for (const mesh of group.children) {
      assert.ok(mesh.visible);
      for (let i = 0; i < (mesh.isBatchedMesh ? mesh.instanceCount : mesh.count); i++) {
        mesh.getMatrixAt(i, matrix);
        mesh.getColorAt(i, color);
        const indices = mesh.isBatchedMesh ? mesh.getGeometryRangeAt(mesh.getGeometryIdAt(i)).indexCount : mesh.geometry.index.count;
        result.push(JSON.stringify([indices, matrix.elements, color.toArray(), mesh.castShadow, mesh.receiveShadow, mesh.material.map.uuid]));
      }
    }
    return result.sort();
  }
  for (const [name, models] of dressingPlan(manifest, "high")) {
    const source = await model(name);
    handles.push(instanceDressing(plain, source, manifest, models, true, true),
      instanceDressing(packed, source, manifest, models, true, true, true));
  }
  assert.ok(packed.children.length < plain.children.length);
  assert.deepEqual(placements(packed), placements(plain));
  for (const handle of handles) handle.dispose();
  assert.equal(plain.children.length + packed.children.length, 0);
});
