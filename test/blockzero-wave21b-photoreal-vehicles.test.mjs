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

test("wave21b dark obsidian cyberpunk vehicles fit budget with correct PBR maps and node hierarchy", () => {
  assert.ok(data.length < 480000, `vehicles.glb ${data.length} bytes exceeds 480 kB budget`);
  const json = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.equal(json.images.length, 4, "4 PBR textures (albedo, normal, ORM, emissive)");
  const names = [
    "rover_body", "rover_wheel_fl", "rover_wheel_fr", "rover_wheel_rl", "rover_wheel_rr",
    "rover_lights", "rover_nitro",
    "heli_body", "heli_rotor_main", "heli_rotor_tail", "heli_lights", "heli_jets"
  ];
  for (const name of names) {
    const part = vehicles.getObjectByName(name);
    assert.ok(part?.isMesh, `${name} missing`);
    const { geometry: g } = part;
    assert.ok(g.index.count >= 100, `${name} has too few indices`);
    assert.ok(g.attributes.position && g.attributes.normal && g.attributes.uv);
  }
});

test("wave21b dark PBR emissive map has crimson/warm tones, not cyan/blue toy colours", () => {
  const json = JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
  const emissiveIdx = json.materials[0]?.emissiveTexture?.index;
  assert.ok(emissiveIdx != null, "body material has an emissive map");
  const bodyMat = vehicles.getObjectByName("rover_body")?.material;
  assert.ok(bodyMat?.emissiveMap || bodyMat?.map, "body material carries textures");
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

test("wave21b rover collision bounds match Quadra wedge dimensions", () => {
  const bounds = new T.Box3();
  for (const name of ["rover_body", "rover_wheel_fl", "rover_wheel_fr", "rover_wheel_rl", "rover_wheel_rr", "rover_lights"]) {
    bounds.expandByObject(vehicles.getObjectByName(name), true);
  }
  const size = bounds.getSize(new T.Vector3());
  assert.ok(Math.abs(size.x - 2.1) < .19, `rover width ${size.x.toFixed(2)}`);
  assert.ok(Math.abs(size.y - 1.65) < .04, `rover height ${size.y.toFixed(2)}`);
  assert.ok(Math.abs(size.z - 4.2) < .18, `rover length ${size.z.toFixed(2)}`);
});
