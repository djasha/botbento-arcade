import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createAsset } from "./vessel.js";

function bounds(boat) {
  const box = new THREE.Box3().setFromObject(boat);
  const size = box.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.z - 10) < 0.08);
  assert.ok(Math.abs(size.x - 3.4) < 0.1);
  assert.ok(box.min.y < -0.65 && box.min.y > -1.12 && box.max.y > 5.8);
  assert.ok(Math.abs(box.getCenter(new THREE.Vector3()).x) < 0.02);
  const hull = boat.getObjectByName("Deep V hull").geometry.attributes.position;
  let bow = 0, stern = 0;
  for (let i = 0; i < hull.count; i++) {
    if (hull.getZ(i) < -4.87) bow = Math.max(bow, Math.abs(hull.getX(i)));
    if (hull.getZ(i) > 4.58) stern = Math.max(stern, Math.abs(hull.getX(i)));
  }
  assert.ok(bow > 0 && bow < 0.1 && stern > 1.3);
}

test("the launch is full scale with a raised bow facing −Z", () => {
  const boat = createAsset();
  assert.ok(boat.isGroup && boat.position.length() === 0);
  bounds(boat);
});

test("all batches have valid indexed triangles and unit normals", () => {
  const boat = createAsset();
  assert.ok(boat.children.length > 0 && boat.children.length < 30);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const mesh of boat.children) {
    assert.ok(mesh.isMesh && mesh.material.isMeshStandardMaterial);
    const { attributes: { position, color, normal }, index } = mesh.geometry;
    assert.equal(normal.count, position.count);
    assert.equal(color.count, position.count);
    assert.equal(index.count % 3, 0);
    assert.ok(index.array.every(i => i < position.count));
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(color.array.every(v => v >= 0 && v <= 1));
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 0.001);
    }
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1));
      c.fromBufferAttribute(position, index.getX(i + 2));
      n.fromBufferAttribute(normal, index.getX(i));
      assert.ok(b.sub(a).cross(c.sub(a)).dot(n) > 1e-8, mesh.name);
    }
  }
});

test("each livery is independent and preserves port, starboard and cabin lights", () => {
  const first = createAsset(), second = createAsset("#0466de");
  const tint = boat => boat.getObjectByName("Rescue enamel").material.color;
  assert.equal(tint(first).getHexString(), "ff5429");
  assert.equal(tint(second).getHexString(), "0466de");
  tint(second).setHex(0x112233);
  assert.equal(tint(first).getHexString(), "ff5429");
  const port = first.getObjectByName("Port light");
  const starboard = first.getObjectByName("Starboard light");
  assert.ok(new THREE.Box3().setFromObject(port).max.x < 0);
  assert.ok(new THREE.Box3().setFromObject(starboard).min.x > 0);
  assert.ok(port.material.emissive.r > port.material.emissive.g);
  assert.ok(starboard.material.emissive.g > starboard.material.emissive.r);
  const cabin = first.getObjectByName("Amber wheelhouse").material;
  assert.ok(cabin.emissiveIntensity > 0 && cabin.emissive.r > cabin.emissive.g && cabin.emissive.g > cabin.emissive.b);
});

test("a standalone binary glTF round trip retains dimensions, livery, and emission", async () => {
  // Bridge the exporter’s FileReader call using the native Node Blob.
  const original = globalThis.FileReader;
  if (!original) globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  try {
    const bytes = await new GLTFExporter().parseAsync(createAsset("#ff7142"), { binary: true });
    const header = new DataView(bytes);
    assert.equal(header.getUint32(0, true), 0x46546c67);
    assert.equal(header.getUint32(4, true), 2);
    assert.equal(header.getUint32(8, true), bytes.byteLength);
    assert.ok(bytes.byteLength < 1024 * 1024);
    const manifest = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true))));
    assert.ok(manifest.buffers.every(buffer => !buffer.uri) && !manifest.images);
    const loaded = (await new GLTFLoader().parseAsync(bytes, "")).scene;
    // The loader normalises node names, so use material names for lookup.
    loaded.traverse(node => { if (node.isMesh) node.name = node.material.name; });
    bounds(loaded);
    assert.equal(loaded.getObjectByName("Rescue enamel").material.color.getHexString(), "ff7142");
    assert.ok(loaded.getObjectByName("Amber wheelhouse").material.emissiveIntensity > 0);
    assert.ok(loaded.getObjectByName("Warm work lights").material.emissiveIntensity > 1);
  } finally {
    if (!original) delete globalThis.FileReader;
  }
});
