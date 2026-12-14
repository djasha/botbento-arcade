// node src/games/ionwake/model.test.mjs
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { createAsset } from "./model.js";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((r) => { this.result = `data:application/octet-stream;base64,${Buffer.from(r).toString("base64")}`; this.onloadend?.(); }); }
};

const a = createAsset();
const b = createAsset("#22cc88");
const size = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3());
const centre = new THREE.Box3().setFromObject(a).getCenter(new THREE.Vector3());
let tris = 0;
const report = {};
a.traverse((m) => {
  if (!m.isMesh) return;
  const P = m.geometry.getAttribute("position");
  const N = m.geometry.getAttribute("normal");
  assert.equal(P.count % 3, 0);
  let bad = 0;
  const [p, q, r, n, e1, e2] = [0, 0, 0, 0, 0, 0].map(() => new THREE.Vector3());
  for (let i = 0; i < P.count; i += 3) {
    p.fromBufferAttribute(P, i); q.fromBufferAttribute(P, i + 1); r.fromBufferAttribute(P, i + 2);
    const face = e1.subVectors(q, p).cross(e2.subVectors(r, p));
    for (let k = 0; k < 3; k++) {
      n.fromBufferAttribute(N, i + k);
      assert.ok(Number.isFinite(n.x + n.y + n.z) && Math.abs(n.length() - 1) < 1e-3, `${m.name} normal`);
      if (face.lengthSq() > 1e-12 && face.dot(n) < 0) bad++;
    }
  }
  for (const v of P.array) assert.ok(Number.isFinite(v));
  report[m.name] = { tris: P.count / 3, inwardNormals: bad };
  tris += P.count / 3;
});
console.log(report);
console.log({ size: size.toArray().map((v) => +v.toFixed(3)), centre: centre.toArray().map((v) => +v.toFixed(3)), drawCalls: a.children.length, tris, exhaust: a.userData.exhaust });

assert.ok(Math.abs(size.x - 4.8) < 0.15 && Math.abs(size.y - 1.4) < 0.12 && Math.abs(size.z - 6.4) < 0.15, "size");
assert.ok(centre.length() < 0.01, "centred");
assert.ok(a.children.length < 30 && tris < 24000, "budget");
assert.equal(a.userData.exhaust.length, 3);
assert.ok(a.userData.exhaust.every((e) => e[2] > 0));
assert.notEqual(a.children[0].geometry, b.children[0].geometry);
assert.notEqual(a.userData.materials.accent, b.userData.materials.accent);
assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(a.userData))).sort(), ["exhaust", "size"]);
assert.equal(b.userData.materials.accent.color.getHexString(), "22cc88");
assert.deepEqual(Array.from(a.children[0].geometry.getAttribute("position").array), Array.from(createAsset().children[0].geometry.getAttribute("position").array), "repeatable");
for (const r of Object.values(report)) assert.equal(r.inwardNormals, 0, "normals agree with winding");

const gltf = await new GLTFExporter().parseAsync(a, { binary: false });
assert.equal(gltf.meshes.length, a.children.length);
console.log("gltf ok:", gltf.meshes.length, "meshes,", gltf.materials.length, "materials,", (gltf.extensionsUsed ?? []).join(","));
