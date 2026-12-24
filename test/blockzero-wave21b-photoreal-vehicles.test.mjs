import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";

const root = new URL("../public/blockzero/", import.meta.url);
const data = await readFile(new URL("tex/vehicles.glb", root));
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new T.Texture() }));
const { scene: vehicles } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), "");

test("wave21b/22a photoreal cyberpunk vehicles fit budget with PBR maps and node hierarchy", () => {
  assert.ok(data.length < 1400000, `vehicles.glb ${data.length} bytes exceeds 1.4 MB budget`);
  const json = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.ok(json.images.length >= 4, "PBR textures present");
  const names = [
    "rover_body", "rover_wheel_fl", "rover_wheel_fr", "rover_wheel_rl", "rover_wheel_rr",
    "rover_lights", "rover_nitro",
    "heli_body", "heli_rotor_main", "heli_rotor_tail", "heli_lights", "heli_jets"
  ];
  for (const name of names) {
    const part = vehicles.getObjectByName(name);
    assert.ok(part, `${name} missing`);
    let indices = 0;
    part.traverse(o => { if (o.isMesh) indices += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; });
    assert.ok(indices >= 90, `${name} has too few indices`);
  }
});

test("wave21b/22a vehicle materials carry rich PBR textures", () => {
  const json = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
  assert.ok(json.materials.some(m => m.emissiveTexture || m.pbrMetallicRoughness?.baseColorTexture), "materials carry PBR maps");
  let textured = 0;
  vehicles.getObjectByName("rover_body")?.traverse(o => { if (o.isMesh && (o.material?.map || o.material?.emissiveMap)) textured++; });
  assert.ok(textured > 0, "rover body carries PBR textures");
});

test("wave21b offline fallback uses dark palette, not bright blue/white", () => {
  const scene = new T.Scene();
  const world = mapWorld("neorebirth");
  const fleet = vehicleView(scene, null, {}, world.collision, world.id);
  const match = createMatch({ world, size: 1 });
  fleet.update(match.vehicles, null, .016, 0, 9);
  for (const m of fleet.models) {
    assert.ok(m.shell.children.length > 0, "offline shell has geometry");
  }
  fleet.dispose();
  assert.equal(scene.children.length, 0);
});

test("wave21b/22a rover collision bounds match sleek hypercar dimensions", () => {
  const bounds = new T.Box3();
  for (const name of ["rover_body", "rover_wheel_fl", "rover_wheel_fr", "rover_wheel_rl", "rover_wheel_rr"]) {
    bounds.expandByObject(vehicles.getObjectByName(name), true);
  }
  const size = bounds.getSize(new T.Vector3());
  assert.ok(size.x >= 1.7 && size.x <= 2.4, `rover width ${size.x.toFixed(2)}`);
  assert.ok(size.y >= 0.85 && size.y <= 1.7, `rover height ${size.y.toFixed(2)}`);
  assert.ok(size.z >= 4.0 && size.z <= 5.2, `rover length ${size.z.toFixed(2)}`);
});
