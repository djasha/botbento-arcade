/**
 * Wave 22A – Real artist-sculpted Objaverse vehicles integration test.
 *
 * Loads vehicles.glb with Three.js GLTFLoader + MeshoptDecoder and verifies:
 *   - File size within budget
 *   - All required node names present
 *   - Correct Y-up axis orientation (tires on y≈0, roof at y≈1+)
 *   - Metre-scale bounding boxes match game dimensions
 *   - Rotor main is on top and horizontal
 *   - Rotor tail is at the rear
 *   - Meshopt compression enabled
 */
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createRequire } from "node:module";

const TOOLS = resolve(process.env.HOME, ".cache/botbento-scratch/vehicle-tools");
const req = createRequire(resolve(TOOLS, "package.json"));
const { MeshoptDecoder } = req("meshoptimizer");

const GLB_PATH = resolve("public/blockzero/tex/vehicles.glb");

function parseGLBJson(path) {
  const buf = readFileSync(path);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "Not a GLB file");
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
}

async function loadGLB(path) {
  await MeshoptDecoder.ready;
  // Polyfill minimal browser APIs for GLTFLoader in Node
  if (typeof self === "undefined") globalThis.self = globalThis;
  if (typeof createImageBitmap === "undefined")
    globalThis.createImageBitmap = async () => ({width: 1, height: 1, close() {}});
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const data = readFileSync(path);
  const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return new Promise((ok, fail) => loader.parse(ab, "", ok, fail));
}

function getBox(scene, nameFilter) {
  const box = new THREE.Box3();
  scene.traverse(obj => {
    if (obj.isMesh && nameFilter(obj.name || obj.parent?.name || "")) {
      const b = new THREE.Box3().setFromObject(obj);
      box.union(b);
    }
  });
  return box;
}

function nodeBox(scene, name) {
  const node = scene.getObjectByName(name);
  if (!node) return null;
  return new THREE.Box3().setFromObject(node);
}

describe("Wave 22A: Real Objaverse Vehicles", () => {
  const stats = statSync(GLB_PATH);
  const json = parseGLBJson(GLB_PATH);

  it("vehicles.glb exists and is under 1800 kB", () => {
    assert.ok(stats.size > 100_000, `Too small: ${stats.size}`);
    assert.ok(stats.size < 1_800_000, `Too large: ${stats.size} (${(stats.size/1024).toFixed(0)} kB)`);
  });

  it("contains all required rover nodes", () => {
    const names = json.nodes.map(n => n.name);
    for (const req of ["rover_body","rover_lights","rover_nitro",
      "rover_wheel_fr","rover_wheel_fl","rover_wheel_rl","rover_wheel_rr"])
      assert.ok(names.includes(req), `missing node: ${req}`);
  });

  it("contains all required heli nodes", () => {
    const names = json.nodes.map(n => n.name);
    for (const req of ["heli_body","heli_rotor_main","heli_rotor_tail","heli_lights","heli_jets"])
      assert.ok(names.includes(req), `missing node: ${req}`);
  });

  it("has 25k–65k triangles", () => {
    let total = 0;
    for (const mesh of json.meshes ?? [])
      for (const prim of mesh.primitives ?? []) {
        const acc = json.accessors[prim.indices];
        if (acc) total += acc.count / 3;
      }
    assert.ok(total >= 25_000, `Too few tris: ${total}`);
    assert.ok(total <= 65_000, `Too many tris: ${total}`);
  });

  it("includes PBR textures in WebP", () => {
    const imgs = json.images ?? [];
    assert.ok(imgs.length >= 1, "No images");
    assert.ok(imgs.some(i => i.mimeType === "image/webp"), "No WebP textures");
  });

  it("uses meshopt compression", () => {
    assert.ok((json.extensionsUsed ?? []).includes("EXT_meshopt_compression"));
  });

  it("has 10–15 mesh nodes", () => {
    const meshNodes = json.nodes.filter(n => n.mesh != null);
    assert.ok(meshNodes.length >= 10 && meshNodes.length <= 15,
      `${meshNodes.length} mesh nodes`);
  });

  // ── Three.js GLTFLoader axis/dimension tests ───────────────────────
  let gltf;
  it("loads in Three.js GLTFLoader + MeshoptDecoder", async () => {
    gltf = await loadGLB(GLB_PATH);
    assert.ok(gltf.scene, "No scene");
    gltf.scene.updateMatrixWorld(true);
  });

  it("rover combined: lengthZ > widthX > heightY, tires on y≈0", async () => {
    if (!gltf) return;
    const box = getBox(gltf.scene, n => n.startsWith("rover"));
    const size = new THREE.Vector3();
    box.getSize(size);
    // lengthZ > widthX > heightY
    assert.ok(size.z > size.x, `lengthZ(${size.z.toFixed(2)}) should > widthX(${size.x.toFixed(2)})`);
    assert.ok(size.x > size.y, `widthX(${size.x.toFixed(2)}) should > heightY(${size.y.toFixed(2)})`);
    // heightY between 0.7 and 1.6 (Terzo Millennio is a very low hypercar at ~1m)
    assert.ok(size.y >= 0.7 && size.y <= 1.6, `heightY=${size.y.toFixed(2)} should be 0.7–1.6`);
    // min.y near 0 (tires on ground, allowing small clearance)
    assert.ok(box.min.y >= -0.1 && box.min.y <= 0.25, `min.y=${box.min.y.toFixed(2)} should be near 0`);
    // lengthZ between 4.2 and 5.4
    assert.ok(size.z >= 4.2 && size.z <= 5.4, `lengthZ=${size.z.toFixed(2)} should be 4.2–5.4`);
  });

  it("heli combined: lengthZ > widthX, lengthZ > heightY", async () => {
    if (!gltf) return;
    const box = getBox(gltf.scene, n => n.startsWith("heli"));
    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(size.z > size.x, `lengthZ(${size.z.toFixed(2)}) should > widthX(${size.x.toFixed(2)})`);
    assert.ok(size.z > size.y, `lengthZ(${size.z.toFixed(2)}) should > heightY(${size.y.toFixed(2)})`);
    // heightY between 2.5 and 4.8
    assert.ok(size.y >= 2.5 && size.y <= 4.8, `heightY=${size.y.toFixed(2)} should be 2.5–4.8`);
    // min.y near 0
    assert.ok(box.min.y >= -0.2 && box.min.y <= 0.3, `min.y=${box.min.y.toFixed(2)} should be near 0`);
  });

  it("heli_rotor_main: on top (y>1.2) and horizontal (sizeX,Z >> sizeY)", async () => {
    if (!gltf) return;
    const box = nodeBox(gltf.scene, "heli_rotor_main");
    assert.ok(box, "heli_rotor_main not found");
    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(box.min.y > 1.2, `rotor min.y=${box.min.y.toFixed(2)} should be > 1.2`);
    assert.ok(size.x > size.y * 3, `rotor sizeX(${size.x.toFixed(2)}) should be > 3 × sizeY(${size.y.toFixed(2)})`);
    assert.ok(size.z > size.y * 3, `rotor sizeZ(${size.z.toFixed(2)}) should be > 3 × sizeY(${size.y.toFixed(2)})`);
  });

  it("heli_rotor_tail: at the rear (z>2.5) and elevated (y>1.0)", async () => {
    if (!gltf) return;
    const box = nodeBox(gltf.scene, "heli_rotor_tail");
    assert.ok(box, "heli_rotor_tail not found");
    const center = new THREE.Vector3();
    box.getCenter(center);
    assert.ok(center.z > 2.5, `tail center.z=${center.z.toFixed(2)} should be > 2.5 (rear)`);
    assert.ok(center.y > 1.0, `tail center.y=${center.y.toFixed(2)} should be > 1.0`);
  });

  it("wheel nodes at distinct positions in correct quadrants", () => {
    const wheels = {
      rover_wheel_fr: {x: [0.3, 1.5], z: [-2.5, -0.3]},
      rover_wheel_fl: {x: [-1.5, -0.3], z: [-2.5, -0.3]},
      rover_wheel_rl: {x: [-1.5, -0.3], z: [0.3, 2.5]},
      rover_wheel_rr: {x: [0.3, 1.5], z: [0.3, 2.5]},
    };
    for (const [name, {x: [xlo, xhi], z: [zlo, zhi]}] of Object.entries(wheels)) {
      const node = json.nodes.find(n => n.name === name);
      assert.ok(node, `missing wheel: ${name}`);
      const [px, py, pz] = node.translation ?? [0, 0, 0];
      assert.ok(px >= xlo && px <= xhi, `${name} x=${px.toFixed(3)} should be in [${xlo},${xhi}]`);
      assert.ok(pz >= zlo && pz <= zhi, `${name} z=${pz.toFixed(3)} should be in [${zlo},${zhi}]`);
      assert.ok(py >= 0.1 && py <= 0.6, `${name} y=${py.toFixed(3)} should be near hub height`);
    }
  });
});
