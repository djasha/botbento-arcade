import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, Group, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { MeshBVH } from "three-mesh-bvh";
import { extraMaps } from "../src/games/blockzero/maps/extra-maps.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { palestine, rooftops } from "../src/games/blockzero/flags.js";
import { pads } from "../src/games/blockzero/vehicles.js";
import { art, captureMaps, pack, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave24a/", import.meta.url);
const views = {
  canyonoutpost: {
    bridge: [-17.9, 6.8, -.6, 13.1, 6, .66, 56],
    outpost: [-21.1, 5.6, -5.6, -30, 6.55, -15, 58],
  },
  coastalmeridian: {
    harbor: [-12.8, 11.65, 16, -.5, 7.34, 43, 59],
    town: [-6, 1.82, 5.2, 11, 6.85, -13, 56],
  },
  spiredistrict: {
    card: [.16, 1.52, 18.51, -2, 6.42, -4, 72],
    avenue: [.16, 1.52, 18.51, -2, 4.4, -4, 65],
    plaza: [-4.31, 1.59, -10.45, .4, 4, 1, 71],
  },
};
const budgets = { canyonoutpost: 70, coastalmeridian: 75, spiredistrict: 75 };
const capture = process.env.BZ_WAVE24A_CAPTURE === "1";
test("High renders the dressed arenas within the draw budgets on SwiftShader", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 420000,
}, t => captureMaps(t, views, capture ? gallery : null, "wave24a", "wave24a", budgets));

// SHA-256 of each manifest and serialized runtime graph at b2495d0. Spire
// also has a checked-in graph, the regions build theirs directly from hulls.
const layout = {
  canyonoutpost: ["2d904691a19e3692bef12cef66497000dbbf0d23b90f940fd4a86d0410cf4e93",
    "650795c8598783e363a15ad5e472b8eb94a9aca42424f7f76ec2bfa06ed2a73d"],
  coastalmeridian: ["49ad6d0d67d34e98a3f439ef69df2060dfe4c582abd7134e6fb0cedd96186974",
    "5744a011b2730c1692c653c480a8ffb0f2ca5d96212f2359af748550faa8d037"],
  spiredistrict: ["2bd6a62574882266d8445dccd58c4e1ffcf9c2b1ce66bb13a8c103a0c923de48",
    "e5810921c37c628958d3e97411f0f838ac4b33cf3324e8f039bee06f645531e2"],
};
const limits = {
  canyonoutpost: [950000, 600000, 600000],
  coastalmeridian: [1150000, 680000, 550000],
  spiredistrict: [2450000, 700000],
};
const regional = {
  stone: "concrete_wall_006", slab: "dirty_concrete", steel: "rusty_metal_02", freight: "rusty_corrugated_iron",
};
const surfaces = {
  canyonoutpost: { ...regional, sand: "gravelly_sand", cliff: "rock_face_03" },
  coastalmeridian: { ...regional, road: "asphalt_pit_lane", wall: "white_stucco" },
  spiredistrict: {
    brick: "red_brick_03", pavers: "concrete_pavers_02", avenue: "asphalt_pit_lane",
    limestone: "white_stucco", iron: "rusty_metal_02",
  },
};
const sourceIds = {
  canyonoutpost: ["barrel_03", "wooden_crate_01", "concrete_road_barrier_02", "8cda4370170746d393aa311a7c080c50"],
  coastalmeridian: ["wooden_crate_01", "barrel_03"],
  spiredistrict: ["3f1e626ed7374579ac6aa51b37a26eae", "b0d0304c927b450d904163fa43978519", "ab3efdd259a54d4aba5f878eacbe3f20"],
};
const authors = {
  barrel_03: "Serhii Khromov", wooden_crate_01: "James Ray Cock", concrete_road_barrier_02: "Amal Kumar",
  "8cda4370170746d393aa311a7c080c50": "Evan", "3f1e626ed7374579ac6aa51b37a26eae": "thekillinggmoon",
  b0d0304c927b450d904163fa43978519: "EXHALE", ab3efdd259a54d4aba5f878eacbe3f20: "Alt",
};

async function decode(id) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  const bytes = readFileSync(new URL("tex/" + id + ".glb", art));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld();
  return scene;
}

for (const [id, shots] of Object.entries(views)) {
  const read = file => readFileSync(new URL("maps/" + id + "/" + file, art));
  const [worldLimit, propLimit, detailLimit] = limits[id];
  test(id + " preserves collision, spawns, objectives and every navigation edge", () => {
    const bytes = read("manifest.json"), graph = JSON.stringify(mapWorld(id).nav.export());
    assert.deepEqual([bytes, graph].map(b => createHash("sha256").update(b).digest("hex")), layout[id]);
    assert.deepEqual(extraMaps[id], JSON.parse(bytes));
    if (id === "spiredistrict") assert.deepEqual(read("navmesh.json"), Buffer.from(graph));
  });

  test(id + " has 2K surfaces with corresponding normals and packed AO, roughness and metalness", () => {
    const world = pack("maps/" + id + "/world", worldLimit);
    for (const [key, scan] of Object.entries(surfaces[id])) {
      world.scan(key, scan);
      const m = world.material(key);
      assert.deepEqual(world.image(m.pbrMetallicRoughness.baseColorTexture).size, [2048, 2048]);
      assert.deepEqual(world.image(m.normalTexture).size, [512, 512]);
      assert.deepEqual(world.image(m.occlusionTexture).size, [256, 256]);
    }
    world.material("glow");
    world.material("sign");
    if (id === "spiredistrict") {
      world.material("tint");
      for (let i = 1; i <= 5; i++) world.scan("tower" + i, "tower" + i);
    } else {
      if (id === "coastalmeridian") world.material("sea");
      const detail = pack("tex/" + id + "-detail", detailLimit);
      for (const [key] of extraMaps[id].detail) detail.scan(key, "field-detail");
    }
  });

  test(id + " maps the woven flags and every artist credit back to the packed models", async t => {
    const props = pack("tex/" + id, propLimit);
    props.scan("streetscape", "streetscape");
    props.scan("cloth", "rough_linen");
    for (const [key] of extraMaps[id].props ?? [["fire_escape"], ["ac_unit"], ["window_shutter"], ["street_lamp"]])
      props.scan(key, "field");
    const credits = readFileSync(new URL("maps/EXTRA_MAPS_CREDITS.md", art), "utf8").split("## Wave 24A").at(-1);
    const entries = props.nodes.flatMap(n => n.extras?.sources ?? []);
    assert.equal(entries.length, sourceIds[id].length);
    for (const uid of sourceIds[id]) {
      const record = entries.find(({ source }) => source.endsWith(uid));
      assert.ok(record, uid);
      assert.equal(record.author.split(" (")[0], authors[uid]);
      assert.equal(record.license.split(" ")[0], uid.length === 32 ? "CC-BY-4.0" : "CC0-1.0");
      assert.ok(credits.includes(record.source) && credits.includes(authors[uid]));
    }
    const source = await decode(id);
    function flag(atlas) {
      const group = new Group(), owned = [], clock = { value: 0 };
      palestine(group, id, clock, owned, atlas);
      t.after(() => owned.forEach(o => { o.geometry.dispose(); o.material.dispose(); }));
      const cloth = group.getObjectByName("Palestinian flags");
      assert.equal(cloth.geometry.attributes.wind.count, rooftops[id].length * 2 * 33 * 11);
      assert.equal(cloth.material.uniforms.clock, clock);
      return cloth.material;
    }
    const live = flag(source), offline = flag(null);
    assert.equal(live.uniforms.linen.value, source.getObjectByName("cloth").material.map);
    assert.equal(live.vertexShader, offline.vertexShader);
    assert.equal(offline.uniforms.linen.value, undefined);
  });

  test(id + " keeps all artist prop triangles clear of spawns, vehicle lanes and standing routes", async () => {
    const { geometry, matrixWorld } = (await decode(id)).getObjectByName("streetscape");
    const tree = new MeshBVH(geometry, { indirect: true });
    const inverse = matrixWorld.clone().invert(), box = new Box3();
    const { manifest, nav } = mapWorld(id);
    function clear(x, y, z, r, height = 1.82) {
      box.min.set(x - r, y + .025, z - r);
      box.max.set(x + r, y + height, z + r);
      assert.ok(!tree.intersectsBox(box, inverse), "blocked at " + [x, y, z]);
    }
    for (const [x, y, z] of Object.values(manifest.spawns).flat()) clear(x, y, z, 1.36);
    for (const [i, [x, y, z]] of (pads[id] ?? []).entries()) clear(x, y, z, i ? 4.8 : 2.25, i ? 45 : 2.3);
    if (id !== "spiredistrict") {
      const bridge = id === "canyonoutpost";
      box.min.set(bridge ? -48 : -56, bridge ? 4 : 0, bridge ? -4 : -5);
      box.max.set(bridge ? 48 : 56, bridge ? 6.3 : 2.3, bridge ? 4 : 9);
      assert.ok(!tree.intersectsBox(box, inverse));
    }
    const nodes = new Map(nav.nodes.map(n => [n.i, n]));
    for (const a of nodes.values()) {
      clear(a.x, a.y, a.z, .36);
      for (const i of a.to) {
        const b = nodes.get(i);
        if (!b || a.hop?.has(i) || Math.abs(b.y - a.y) >= manifest.minDrop) continue;
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .24);
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          clear(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, .36);
        }
      }
    }
  });

  test(id + " ships a matched sky and probe, preview card and two full-HD playfield captures", () => {
    assert.deepEqual(webp(read("sky.webp")), [2048, 1024]);
    assert.match(read("probe.hdr").toString("ascii", 0, 80), /-Y 128 \+X 256/);
    assert.deepEqual(webp(read("preview.webp")), [864, 268]);
    for (const name of Object.keys(shots).filter(n => n !== "card")) {
      assert.deepEqual(webp(readFileSync(new URL(id + "-" + name + ".webp", gallery))), [1920, 1080]);
    }
  });
}
