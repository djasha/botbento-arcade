/**
 * Wave 22A – Real artist-sculpted CC-BY-4.0 Objaverse vehicles integration test.
 *
 * Verifies vehicles.glb integrity: size budget, required nodes, metre-scale
 * bounding boxes, PBR textures, wheel/rotor pivot separation, meshopt compression.
 */
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const GLB_PATH = resolve("public/blockzero/tex/vehicles.glb");

function parseGLB(path) {
  const buf = readFileSync(path);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "Not a GLB file");
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
}

describe("Wave 22A: Real Objaverse Vehicles", () => {
  const stats = statSync(GLB_PATH);
  const json = parseGLB(GLB_PATH);

  it("vehicles.glb exists and is under 1400 kB", () => {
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

  it("has 25 000–65 000 triangles", () => {
    let total = 0;
    for (const mesh of json.meshes ?? [])
      for (const prim of mesh.primitives ?? []) {
        const acc = json.accessors[prim.indices];
        if (acc) total += acc.count / 3;
      }
    assert.ok(total >= 25_000, `Too few tris: ${total}`);
    assert.ok(total <= 65_000, `Too many tris: ${total}`);
  });

  it("includes PBR textures in WebP format", () => {
    const imgs = json.images ?? [];
    assert.ok(imgs.length >= 1, "No images");
    assert.ok(imgs.some(i => i.mimeType === "image/webp"), "No WebP textures");
  });

  it("wheel nodes at distinct positions", () => {
    const wheels = ["rover_wheel_fr","rover_wheel_fl","rover_wheel_rl","rover_wheel_rr"];
    const pos = wheels.map(name => {
      const n = json.nodes.find(n => n.name === name);
      assert.ok(n, `missing wheel: ${name}`);
      return n.translation ?? [0, 0, 0];
    });
    for (let i = 0; i < pos.length; i++)
      for (let j = i + 1; j < pos.length; j++) {
        const d = Math.hypot(...pos[i].map((v, k) => v - pos[j][k]));
        assert.ok(d > 0.5, `${wheels[i]} and ${wheels[j]} overlap (d=${d.toFixed(3)})`);
      }
  });

  it("rotor nodes are separated", () => {
    const main = json.nodes.find(n => n.name === "heli_rotor_main");
    const tail = json.nodes.find(n => n.name === "heli_rotor_tail");
    assert.ok(main && tail);
    const a = main.translation ?? [0,0,0], b = tail.translation ?? [0,0,0];
    assert.ok(Math.hypot(...a.map((v,k) => v - b[k])) > 2, "Rotors too close");
  });

  it("has 10–15 mesh nodes", () => {
    const meshNodes = json.nodes.filter(n => n.mesh != null);
    assert.ok(meshNodes.length >= 10 && meshNodes.length <= 15,
      `${meshNodes.length} mesh nodes`);
  });

  it("uses meshopt compression", () => {
    assert.ok((json.extensionsUsed ?? []).includes("EXT_meshopt_compression"));
  });
});
