import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VARIANTS, createCat, createToy, poseCat, poseToy } from "./toys.js";

// GLTFExporter reads blobs through FileReader, which Node does not ship.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
};

const bounds = (object) => { // visible meshes only, exact vertices
  object.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3();
  object.traverseVisible((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return box;
};
const near = (value, want, slack, label) => assert.ok(Math.abs(value - want) <= slack, `${label}: ${value} vs ${want}`);
const cost = (object) => {
  let draws = 0, triangles = 0;
  object.traverse((m) => { if (m.isMesh) { draws++; triangles += m.geometry.index.count / 3; } });
  return { draws, triangles };
};
const transforms = (object) => {
  const list = [];
  object.traverse((n) => list.push(...n.position, ...n.quaternion, ...n.scale, +n.visible));
  return list;
};
const healthy = (object) => object.traverse((m) => {
  if (!m.isMesh) return;
  for (const name of ["position", "normal", "color"]) assert.ok(m.geometry.attributes[name].array.every(Number.isFinite), `${m.name} ${name}`);
});

for (const variant of VARIANTS) {
  test(`${variant} has die-cast proportions, sits on its tires and stays in budget`, () => {
    const toy = createToy("#ff533f", variant), box = bounds(toy), size = box.getSize(new THREE.Vector3());
    near(size.x, 1.36, 0.1, "width"); near(size.z, 2.32, 0.04, "length"); near(size.y, 1.05, 0.15, "height");
    near(box.min.y, 0, 0.006, "ground");
    const { draws, triangles } = cost(toy);
    assert.ok(draws <= 28, `draws ${draws}`); assert.ok(triangles < 42000, `triangles ${triangles}`);
    healthy(toy);
    assert.doesNotThrow(() => JSON.stringify(toy.userData));
    // Nose at -Z, tail at +Z.
    assert.ok(bounds(toy.getObjectByName("toy-head")).max.z < 0); assert.ok(bounds(toy.getObjectByName("toy-tail")).min.z > 1);
  });
}

test("shading normals agree with triangle winding on every part", () => {
  const [a, b, c, n, m] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (const model of [...VARIANTS.map((v) => createToy("#fff", v)), createCat()]) model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position, normal } } = mesh.geometry;
    let wrong = 0, area = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => index.getX(i + k));
      a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q); c.fromBufferAttribute(position, r);
      n.copy(b).sub(a).cross(c.sub(a));
      m.fromBufferAttribute(normal, p).add(b.fromBufferAttribute(normal, q)).add(c.fromBufferAttribute(normal, r));
      area += n.length();
      if (n.dot(m) < 0) wrong += n.length();
    }
    assert.ok(wrong / area < 0.005, `${model.name} ${mesh.name}: ${(wrong / area * 100).toFixed(2)}% inverted`);
  });
});

test("variants have distinct silhouettes and independent materials", () => {
  const shapes = VARIANTS.map((v) => createToy("#18b59b", v).getObjectByName("toy-paint").geometry.attributes.position.count);
  assert.equal(new Set(shapes).size, VARIANTS.length);
  const a = createToy(), b = createToy();
  poseToy(a, { brake: 1 });
  assert.ok(a.getObjectByName("toy-tail").material.emissiveIntensity > b.getObjectByName("toy-tail").material.emissiveIntensity);
  assert.notEqual(a.getObjectByName("toy-paint").geometry, b.getObjectByName("toy-paint").geometry);
});

test("poseToy is absolute: forward roll, right steer, boost flame", () => {
  const toy = createToy(), pose = { roll: 2, steer: 0.3, boost: 0.8, brake: 0.2, time: 3 };
  const once = transforms(poseToy(toy, pose));
  for (let i = 0; i < 50; i++) poseToy(toy, { roll: i, steer: -0.2, boost: 1, time: i });
  assert.deepEqual(transforms(poseToy(toy, pose)), once);
  // Rolling forward carries the top of the tire toward -Z, steering right swings the nose toward +X.
  const top = new THREE.Vector3(0, 1, 0).applyEuler(poseToy(toy, { roll: 0.5 }).getObjectByName("toy-spin-front-left").rotation);
  assert.ok(top.z < 0);
  const nose = new THREE.Vector3(0, 0, -1).applyEuler(poseToy(toy, { steer: 0.3 }).getObjectByName("toy-pivot-front-left").rotation);
  assert.ok(nose.x > 0);
  assert.equal(toy.getObjectByName("toy-pivot-rear-left").rotation.y, 0);
  assert.equal(toy.getObjectByName("toy-flame").visible, false);
  assert.equal(poseToy(toy, { boost: 1 }).getObjectByName("toy-flame").visible, true);
});

test("every car carries its own animal, in plain sight of the chase camera", () => {
  const kinds = new Set(), eye = new THREE.Vector3(0, 2.6, 5.46), ray = new THREE.Raycaster();
  for (const variant of VARIANTS) {
    const toy = poseToy(createToy("#ff533f", variant)), head = toy.getObjectByName("toy-driver"), box = (toy.updateMatrixWorld(true), bounds(head));
    kinds.add(toy.userData.driver);
    let seen = 0, tries = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const aim = new THREE.Vector3(THREE.MathUtils.lerp(box.min.x, box.max.x, i / 8), THREE.MathUtils.lerp(box.min.y, box.max.y, j / 8), head.position.z);
      ray.set(eye, aim.sub(eye).normalize());
      if (!ray.intersectObject(head).length) continue;
      tries++;
      if (ray.intersectObject(toy, true).find((hit) => hit.object.visible && hit.object.name !== "toy-glass").object === head) seen++;
    }
    assert.ok(seen / tries > 0.55, `${variant}: ${seen} of ${tries} rays reach the driver`);
  }
  assert.equal(kinds.size, VARIANTS.length);
});

test("drivers, airbrakes, scarves and thrusters answer the controls", () => {
  for (const variant of VARIANTS) {
    const toy = createToy("#23c1cb", variant), at = (name, pose) => poseToy(toy, pose).getObjectByName(name);
    assert.ok(at("toy-driver", { steer: 0.4 }).rotation.y < -0.2, "looks toward the turn");
    assert.ok(at("toy-driver", { boost: 1 }).rotation.x > at("toy-driver", { brake: 1 }).rotation.x);
    const idle = at("toy-glow", {}).material.color.r;
    assert.ok(at("toy-glow", { boost: 1 }).material.color.r > idle + 1);
    assert.ok(Math.abs(at("toy-scarf", { time: 0.1 }).rotation.x - at("toy-scarf", { time: 0.45 }).rotation.x) > 1e-3);
    if (variant === "bolt") continue; // a cage and spare instead of a wing
    const rest = at("toy-wing", {}).rotation.x;
    assert.ok(at("toy-wing", { brake: 1 }).rotation.x > rest + 0.3);
  }
});

test("livery stays readable in every paint the game can choose", () => {
  for (const variant of VARIANTS) for (const accent of ["#fc563b", "#23c1cb", "#f8bc37", "#3da977", "#ae72f1", "#ed5c99", "#f38c33", "#436bea", "#75b639", "#ffffff", "#101010"]) {
    const toy = createToy(accent, variant), { draws, triangles } = cost(toy);
    assert.ok(draws <= 20 && triangles < 42000); healthy(toy);
  }
});

test("the kitten peers over the tabletop within budget", () => {
  const cat = createCat(), box = bounds(cat), { draws, triangles } = cost(cat);
  assert.ok(box.min.y >= 0, `min ${box.min.y}`);
  assert.ok(draws <= 40, `draws ${draws}`); assert.ok(triangles < 60000, `triangles ${triangles}`);
  const skull = bounds(cat.getObjectByName("cat-skull"));
  near(skull.max.x - skull.min.x, 8, 0.9, "head width"); near((skull.max.x + skull.min.x) / 2, 0, 0.25, "head centre");
  healthy(cat);
  assert.doesNotThrow(() => JSON.stringify(cat.userData));
});

test("the right paw reaches from z = 3 to z = 8 and never sinks into the table", () => {
  const cat = createCat(), right = cat.getObjectByName("cat-paw-right"), left = cat.getObjectByName("cat-paw-left");
  near(bounds(poseCat(cat, { swipe: 0 }) && right).max.z, 3, 0.02, "rest"); near(bounds(left).max.z, 3, 0.02, "left rest");
  near(bounds(poseCat(cat, { swipe: 1 }) && right).max.z, 8, 0.02, "reach"); near(bounds(left).max.z, 3, 0.02, "left stays");
  let last = 0;
  for (let i = 0; i <= 20; i++) {
    poseCat(cat, { swipe: i / 20, time: i * 0.37 });
    const paw = bounds(right);
    assert.ok(paw.max.z >= last, "extension is monotonic"); assert.ok(paw.min.y >= 0 && bounds(cat).min.y >= 0, `dips at ${i}`);
    last = paw.max.z;
  }
});

test("poseCat is absolute and the kitten blinks, looks and flicks an ear", () => {
  const cat = createCat(), pose = { time: 2.7, swipe: 0.4, gaze: -0.6 }, once = transforms(poseCat(cat, pose));
  for (let i = 0; i < 50; i++) poseCat(cat, { time: i, swipe: 1, gaze: 1 });
  assert.deepEqual(transforms(poseCat(cat, pose)), once);
  const lid = (time) => poseCat(cat, { time }).getObjectByName("cat-lid-upper-left").rotation.x;
  assert.ok(lid(2.7) > lid(1) + 1);
  const ear = (time) => poseCat(cat, { time }).getObjectByName("cat-ear-left").rotation.y;
  assert.ok(Math.abs(ear(3.65) - ear(1)) > 0.2);
  const look = (gaze) => poseCat(cat, { gaze }).getObjectByName("cat-look-left").rotation.y;
  assert.ok(look(1) > look(-1));
});

test("both subjects survive a GLB round trip and still pose", async () => {
  for (const [make, pose, probe] of [[() => createToy("#2f7bff", "bolt"), (g) => poseToy(g, { roll: 1, steer: 0.2 }), "toy-spin-rear-right"], [createCat, (g) => poseCat(g, { swipe: 1 }), "cat-paw-right"]]) {
    const original = make(), glb = await new GLTFExporter().parseAsync(original, { binary: true });
    assert.ok(glb.byteLength > 1e5 && glb.byteLength < 6e6, `bytes ${glb.byteLength}`);
    const { scene } = await new GLTFLoader().parseAsync(glb, "");
    const copy = scene.children[0];
    pose(copy); pose(original);
    const a = bounds(copy), b = bounds(original);
    near(a.max.distanceTo(b.max), 0, 1e-3, "bounds");
    assert.ok(copy.getObjectByName(probe));
  }
});
