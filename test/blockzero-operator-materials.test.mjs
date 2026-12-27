import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Scene, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createOperators, LOOKS } from "../src/games/blockzero/operators.js";
import { fieldGear } from "../src/games/blockzero/field-gear.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { upgradeOperators } from "../src/games/blockzero/assets.js";

const root = new URL("../public/blockzero/weapons/", import.meta.url);
const pack = { moves: JSON.parse(readFileSync(new URL("moves.json", root))) };
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Decode the actual packed, quantized meshes. Node doesn't have a WebP decoder.
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
for (const name of ["operator", "street", "cyber", "lite"]) {
  const file = readFileSync(new URL(name + ".glb", root));
  pack[name] = (await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "")).scene;
}
const source = (id, far) => (id < 5 ? pack.operator : id < 8 ? pack.street : pack.cyber)
  .getObjectByName("look" + id + (far ? "_far" : ""));
const bind = [[0, .917, -.05]];

test("fitted gear preserves all 14 source meshes, normalized attributes, bone indices and triangle budgets", () => {
  for (const { id } of LOOKS) for (const far of [false, true]) {
    const model = source(id, far), original = model.geometry, before = original.index.array.slice();
    const gear = fieldGear(model, id, far, bind);
    assert.equal(gear, fieldGear(model, id, far, bind));
    assert.deepEqual(original.index.array, before);
    const extra = (gear.index.count - original.index.count) / 3;
    if (far && id !== 5 && id !== 6) {
      assert.equal(gear, original);
      continue;
    }
    assert.ok(far ? extra <= 0 : extra > 0 && extra <= 4500, model.name + " " + extra);
    const { position, normal, skinIndex, skinWeight, _detail } = gear.attributes;
    for (const [key, a] of Object.entries(original.attributes)) {
      assert.equal(gear.attributes[key].normalized, a.normalized);
      assert.equal(gear.attributes[key].array.constructor, a.array.constructor);
      assert.equal(gear.attributes[key].count, position.count);
    }
    assert.ok(gear.index.array.every(i => i < position.count));
    const joints = model.skeleton.bones;
    if (id === 5 || id === 6 || id === 9) {
      const oldTriangles = new Set();
      for (let i = 0; i < gear.index.count; i += 3) oldTriangles.add(gear.index.getX(i));
      assert.ok(before.some((v, i) => i % 3 === 0 && !oldTriangles.has(v)), "superseded facial parts are removed");
    }
    for (let i = original.attributes.position.count; i < position.count; i++) {
      assert.ok(position.getY(i) > 0 && position.getY(i) <= 1, model.name + " packed position overflow");
      assert.ok(Math.abs(position.getX(i)) < .35 && Math.abs(position.getZ(i)) < .4);
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < .02);
      assert.ok(["spine_02", "spine_03", "head"].includes(joints[skinIndex.getX(i)].name));
      assert.equal(skinWeight.getX(i), 1);
      assert.equal(skinWeight.getY(i), 0);
      assert.ok(skinIndex.getW(i) >= 33 && skinIndex.getW(i) <= 37);
      assert.ok(_detail.getX(i) >= 0 && _detail.getX(i) <= 1);
    }
  }
});

function crowd(options = {}) {
  return createOperators({ scene: new Scene(), camera: new PerspectiveCamera(), rig: lightRig(), pack, capacity: 100, ...options });
}
function uniforms(ops) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  ops.mesh.material.userData.after(shader);
  return shader.uniforms;
}

test("a 100-player crowd caps detailed kits at three, keeps both draw batches and drops all distant detail", t => {
  const actors = Array.from({ length: 100 }, (_, id) => ({
    id, look: id % LOOKS.length, team: id % 2, x: 0, y: 0, z: -1 - id / 10,
    yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true,
    ads: 0, sprint: 0, gun: "bx14", reload: 0, throwing: 0, melee: 0, mantle: 0, alive: true, hp: 100,
  }));
  for (const low of [true, false]) {
    const ops = crowd({ low });
    t.after(() => ops.dispose());
    assert.equal(ops.group.children.filter(c => c.isBatchedMesh).length, 2);
    assert.equal(Boolean(uniforms(ops).uFabric), !low);
    for (const offset of [0, 40]) {
      ops.update(actors, .016, 1 + offset);
      assert.equal(ops.mesh.instanceCount, actors.length);
      let triangles = 0, reference = 0;
      for (const actor of actors) {
        const range = ops.mesh.getGeometryRangeAt(ops.mesh.getGeometryIdAt(actor.id));
        const far = low || offset > 0 || actor.id >= 3;
        const original = source(actor.look, far);
        assert.equal(range.indexCount, fieldGear(original, actor.look, far, bind).index.count);
        triangles += range.indexCount / 3;
        reference += original.geometry.index.count / 3;
      }
      assert.ok(triangles - reference <= (low || offset ? 0 : 3 * 4500));
      if (!offset) for (const actor of actors) actor.z -= 40;
    }
    for (const actor of actors) actor.z += 40;
  }
});

test("lobby and match share one mipmapped material tile across streamed upgrades and release it on last use", () => {
  const hero = crowd({ capacity: 1 }), friends = crowd({ capacity: 3, preview: true });
  const ops = crowd({ pack: { ...pack, cyber: null } });
  const tile = uniforms(hero).uFabric.value;
  assert.equal(tile.image.data.byteLength, 65536);
  assert.ok(tile.generateMipmaps);
  assert.equal(tile, uniforms(friends).uFabric.value);
  assert.notEqual(friends.mesh.material.customProgramCacheKey(), ops.mesh.material.customProgramCacheKey());
  let disposed = 0;
  tile.addEventListener("dispose", () => disposed++);
  upgradeOperators(ops, crowd());
  assert.equal(tile, uniforms(ops).uFabric.value);
  hero.dispose();
  friends.dispose();
  assert.equal(disposed, 0);
  ops.dispose();
  assert.equal(disposed, 1);
});
