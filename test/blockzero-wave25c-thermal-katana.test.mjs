import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { Box3, PerspectiveCamera, Scene, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createKatanaLoader, KATANA, loadKatana } from "../src/games/blockzero/katana-model.js";
import { createViewmodel } from "../src/games/blockzero/viewmodel.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { createSfxBank, FALLBACK, synth } from "../src/games/blockzero/sfx-bank.js";
import { MELEE } from "../src/games/blockzero/weapons.js";

const bytes = readFileSync(new URL("../public/blockzero/tex/katana.glb", import.meta.url));
const jsonEnd = 20 + bytes.readUInt32LE(12), json = JSON.parse(bytes.toString("utf8", 20, jsonEnd)), bin = bytes.subarray(jsonEnd + 8);

/** The game's loader and decoder. Node cannot decode WebP, so textures stay empty. */
async function model() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new Texture() }));
  return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "")).scene;
}

const meshes = root => { const out = []; root.traverse(o => o.isMesh && out.push(o)); return out; };
function points(mesh) {
  mesh.updateWorldMatrix(true, false);
  const at = mesh.geometry.attributes.position;
  return Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld));
}
const settle = () => new Promise(setImmediate);

test("katana.glb is small, meshopt and WebP packed, named and credited", () => {
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(bytes.length <= 220_000, bytes.length + " bytes");
  assert.ok(json.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.deepEqual(json.nodes.map(n => n.name).sort(), ["katana_blade", "katana_edge", "katana_hilt"]);
  const primitives = json.meshes.flatMap(m => m.primitives);
  assert.ok(primitives.length <= 4);
  const triangles = primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
  assert.ok(triangles > 2000 && triangles <= 6500, triangles + " triangles");
  assert.ok(json.images.length);
  for (const image of json.images) {
    const view = json.bufferViews[image.bufferView], at = view.byteOffset ?? 0;
    assert.equal(image.mimeType, "image/webp");
    assert.equal(bin.toString("ascii", at, at + 4) + bin.toString("ascii", at + 8, at + 12), "RIFFWEBP");
  }
  const credit = JSON.stringify(json.nodes.find(n => n.name === "katana_hilt").extras);
  for (const word of ["Wawann", "CC-BY-4.0", "80d9caaa1fa04502af666135196456e1"]) assert.ok(credit.includes(word), word);
});

test("the grip sits at the origin, the blade runs along -Z and the hot edge faces down", async () => {
  const root = await model(), box = new Box3().setFromObject(root), size = box.getSize(new Vector3());
  assert.ok(size.z > .88 && size.z < .95, "length " + size.z);
  assert.ok(size.x < .09 && size.y < .12, "cross section " + size.x + " x " + size.y);
  assert.ok(box.min.z < KATANA.tip + .02 && box.max.z < .2, "from " + box.min.z + " to " + box.max.z);
  // The grip wraps the origin.
  const grip = new Box3().setFromPoints(points(root.getObjectByName("katana_hilt")).filter(p => Math.abs(p.z) < .02));
  assert.ok(Math.abs(grip.getCenter(new Vector3()).x) < .004 && Math.abs(grip.getCenter(new Vector3()).y) < .006);
  assert.ok(grip.getSize(new Vector3()).x > .015 && grip.getSize(new Vector3()).y > .022);
  const mean = name => { const list = points(root.getObjectByName(name)); return list.reduce((sum, p) => sum + p.y, 0) / list.length; };
  assert.ok(mean("katana_edge") < mean("katana_blade") - .008, "the edge is below the flat");
  const edge = root.getObjectByName("katana_edge").material;
  assert.ok(edge.emissiveMap && edge.emissiveIntensity > 1);
});

test("one decode serves every match, each with its own materials, and it can be freed twice", async () => {
  let requests = 0, fail = true;
  const load = createKatanaLoader(async () => { requests++; if (fail) throw Error("lost"); return model(); });
  await assert.rejects(load(), /lost/);
  fail = false;
  const [one, two] = await Promise.all([load(), load()]);
  assert.equal(requests, 2, "a failed fetch is asked for again, a good one only once");
  assert.notEqual(one, two);
  assert.equal(one.name, "thermal katana");
  const [a, b] = [meshes(one), meshes(two)];
  assert.equal(a.length, 3);
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].geometry, b[i].geometry);
    assert.notEqual(a[i].material, b[i].material);
    assert.equal(a[i].frustumCulled, false);
  }
  let geometries = 0, materials = 0;
  for (const { geometry, material } of a) {
    geometry.addEventListener("dispose", () => geometries++);
    material.addEventListener("dispose", () => materials++);
  }
  new Scene().add(one);
  one.userData.dispose();
  one.userData.dispose();
  assert.deepEqual([one.parent, materials, geometries], [null, 3, 0]);
  two.userData.dispose();
  assert.equal(geometries, 3);
});

test("the heat breathes within bounds, holds still on reduced motion and allocates nothing", async () => {
  const root = await createKatanaLoader(model)(), edge = root.getObjectByName("katana_edge").material, base = edge.emissiveIntensity;
  let low = base, high = base;
  for (let i = 0; i < 600; i++) {
    root.userData.pulse(i / 60);
    low = Math.min(low, edge.emissiveIntensity);
    high = Math.max(high, edge.emissiveIntensity);
  }
  assert.ok(high > base * 1.08 && low < base * .92 && high < base * 1.16 && low > base * .84, [low, base, high].join(" "));
  root.userData.pulse(3, 0);
  assert.equal(edge.emissiveIntensity, base);
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc"), batch = () => { for (let i = 0; i < 100000; i++) root.userData.pulse(i / 60); };
  batch();
  let least = Infinity;
  for (let i = 0; i < 8 && least >= .5; i++) {
    gc();
    const before = process.memoryUsage().heapUsed;
    batch();
    least = Math.min(least, (process.memoryUsage().heapUsed - before) / 100000);
  }
  assert.ok(least < .5, least + " bytes per pulse");
  root.userData.dispose();
});

test("offline, nothing is fetched and no katana is offered", async () => {
  assert.equal(await loadKatana(), null);
});

async function armed(t, katana) {
  const camera = new PerspectiveCamera();
  camera.sunDir = new Vector3(0, 1, 0);
  const hands = createViewmodel({ sunDir: camera.sunDir, sunColor: [1, 1, 1], katana });
  t.after(() => hands.dispose());
  await settle();
  await settle();
  hands.equip([{ id: "bx14", build: {} }]);
  const view = { gun: "bx14", knife: true, visible: true, grounded: true, ads: 0, sprint: 0, speed: 0, slide: 0, throwing: 0, melee: 0,
    mantle: 0, blocked: 0, lookX: 0, lookY: 0, shade: 1, indoor: 0, strafe: 0, time: 0, reload: 0, swap: 0 };
  const update = (change = {}) => { Object.assign(view, change); hands.update(1 / 60, view, camera); };
  update();
  const knife = () => hands.root.children.find(o => o.isMesh && o.scale.x < 0);
  return { hands, view, update, camera, knife, trail: hands.root.getObjectByName("slash trail") };
}
const mounted = () => createKatanaLoader(model);
const idle = { alive: true, knife: true, slot: -1 }, look = { slot: -1, buttons: 0, inspect: true };

for (const [name, source] of [["no", async () => null], ["a lost", async () => { throw Error("404"); }], ["an offline", undefined]])
  test(name + " katana leaves the knife in the hand", async t => {
    const { hands, update, knife, trail } = await armed(t, source);
    assert.equal(hands.katana, null);
    assert.equal(knife().visible, true);
    update({ melee: .7 });
    assert.equal(trail.visible, false);
    hands.inspect(idle, look);
    assert.equal(hands.inspecting, false);
    update({ knife: false, melee: .7 });
    assert.equal(hands.gun.root.visible, true, "a quick melee without the katana keeps the gun up");
  });

test("the katana takes the knife's pose by its grip and keeps the knife's motion", async t => {
  const plain = await armed(t, async () => null), { hands, update, knife } = await armed(t, mounted());
  const steel = hands.katana;
  assert.ok(steel);
  assert.equal(steel.visible, true);
  assert.equal(knife().visible, false);
  assert.equal(hands.gun.root.visible, false);
  assert.ok(steel.scale.x < 0, "mirrored with the right hand");
  steel.updateMatrix();
  const grip = new Vector3().applyMatrix4(steel.matrix), tip = new Vector3(0, 0, KATANA.tip).applyMatrix4(steel.matrix);
  const fist = new Vector3(.004, .006, .045).multiply(knife().scale).applyQuaternion(knife().quaternion).add(knife().position);
  assert.ok(grip.distanceTo(fist) < 1e-6, "held where the fist closes");
  assert.ok(tip.z < grip.z - .3 && tip.y > grip.y + .2, "blade up and forward from the hand");
  // The gun is stowed in both games, so the guard hand and right arm are still driven.
  assert.ok(plain.knife().visible);
});

test("every swing, draw and inspection stays in front of the camera", async t => {
  const { hands, update, view } = await armed(t, mounted());
  const steel = hands.katana, cloud = meshes(steel).flatMap(mesh => points(mesh).map(p => p.applyMatrix4(steel.matrixWorld.clone().invert())));
  let nearest = -Infinity;
  const check = () => {
    steel.updateMatrix();
    const p = new Vector3();
    for (let i = 0; i < cloud.length; i += 5) nearest = Math.max(nearest, p.copy(cloud[i]).applyMatrix4(steel.matrix).z);
  };
  for (const aspect of [16 / 9, .5]) {
    for (let i = 20; i >= 0; i--) { update({ swap: i / 20, melee: 0 }); check(); }
    for (let i = 37; i >= 0; i--) { update({ melee: i / 37 }); check(); }
    hands.inspect(idle, look);
    assert.equal(hands.inspecting, true);
    for (let i = 0; i < 156; i++) { update({ time: view.time + 1 / 60 }); check(); }
    assert.equal(hands.inspecting, false, "the inspection ends on its own");
  }
  assert.ok(nearest < -.08, "closest point to the eye " + nearest);
});

test("inspection turns the blade across the view and any action cancels it", async t => {
  const { hands, update } = await armed(t, mounted()), steel = hands.katana;
  const along = () => new Vector3(0, 0, -1).applyQuaternion(steel.quaternion);
  const guard = along();
  hands.inspect(idle, look);
  for (let i = 0; i < 40; i++) update();
  assert.ok(Math.abs(along().x) > .7 && along().distanceTo(guard) > .5, "shown side on");
  update({ melee: .9 });
  assert.equal(hands.inspecting, true, "the view alone decides the swing");
  hands.inspect({ ...idle, melee: .5 }, look);
  assert.equal(hands.inspecting, false);
  hands.inspect(idle, look);
  update({ knife: false, melee: 0 });
  assert.equal(hands.inspecting, false);
  assert.equal(steel.visible, false);
});

test("the slash trail shows only mid-swing and reuses one fixed buffer", async t => {
  const { hands, update, trail } = await armed(t, mounted());
  const points = trail.geometry.attributes.position, array = points.array, size = array.length;
  assert.equal(trail.visible, false);
  const seen = [];
  for (let i = 37; i >= 0; i--) {
    update({ melee: i / 37 });
    seen.push(trail.visible);
    if (trail.visible) assert.ok(array.every(Number.isFinite) && trail.material.uniforms.fade.value > 0);
  }
  assert.ok(seen.filter(Boolean).length >= 8 && !seen[0] && !seen.at(-1), seen.map(Number).join(""));
  assert.equal(trail.geometry.attributes.position.array, array);
  assert.equal(array.length, size);
  // Its newest samples lie along the blade.
  update({ melee: .7 });
  const steel = hands.katana;
  steel.updateMatrix();
  const tip = new Vector3(0, .004, KATANA.tip).applyMatrix4(steel.matrix);
  assert.ok(new Vector3().fromBufferAttribute(points, 1).distanceTo(tip) < .01);
  update({ visible: false });
  assert.equal(trail.visible, false);
});

test("a quick melee draws the katana over the gun and puts it away again", async t => {
  const { hands, update, trail } = await armed(t, mounted()), steel = hands.katana;
  update({ knife: false, melee: 0 });
  assert.deepEqual([steel.visible, hands.gun.root.visible], [false, true]);
  update({ melee: .7 });
  assert.deepEqual([steel.visible, hands.gun.root.visible, trail.visible], [true, false, true]);
  update({ melee: 0 });
  assert.deepEqual([steel.visible, hands.gun.root.visible, trail.visible], [false, true, false]);
  const low = hands.gun.root.position.y;
  for (let i = 0; i < 40; i++) update();
  assert.ok(hands.gun.root.position.y > low + .1, "the gun rises back to the hip");
});

test("disposal frees the katana, including one that arrives late", async t => {
  const { hands } = await armed(t, mounted()), steel = hands.katana;
  hands.dispose();
  assert.equal(steel.parent, null);
  assert.equal(hands.katana, null);
  const pending = Promise.withResolvers();
  let freed = 0;
  const late = createViewmodel({ sunDir: new Vector3(0, 1, 0), sunColor: [1, 1, 1], katana: () => pending.promise });
  late.dispose();
  const root = await createKatanaLoader(model)(), dispose = root.userData.dispose;
  root.userData.dispose = () => { freed++; dispose(); };
  pending.resolve(root);
  await settle();
  assert.deepEqual([freed, late.katana, root.parent], [1, null, null]);
});

test("blade hits and close headshots spark from the fixed pool", () => {
  for (const high of [true, false]) {
    const scene = new Scene(), fx = createEffects({ scene, rig: lightRig(), collision: { raycast: () => null, ground: () => 0 }, high });
    const geometry = fx.group.children[0].geometry, look = geometry.attributes.aLook, hue = geometry.attributes.aHue;
    const sparks = () => { let n = 0; for (let i = 0; i < look.count; i++) if (look.getZ(i) === 8) n++; return n; };
    const size = [look.array.length, geometry.instanceCount, fx.group.children.length];
    const fresh = shot => { look.array.fill(0); shot(); return sparks(); };
    const wall = { x: 0, y: 1.2, z: -2, nx: 0, ny: 0, nz: 1, mat: 2 };
    const count = high ? 30 : 12;
    assert.equal(fresh(() => fx.impact({ ...wall, type: "slash" })), count);
    assert.equal(fresh(() => fx.impact(wall)), 0, "bullets keep their own sparks");
    for (const [zone, distance, lit] of [["upper", MELEE.range, true], ["upper", 6, false], ["lower", 1.5, false], ["head", 6, true], ["head", 20, false]])
      assert.equal(fresh(() => fx.body(0, 1.4, -distance, 0, 0, zone)), lit ? count : 0, zone + " at " + distance);
    // Each bounces on the floor under the hit.
    fresh(() => fx.impact({ ...wall, type: "slash" }));
    for (let i = 0; i < look.count; i++) if (look.getZ(i) === 8) assert.ok(Math.abs(hue.getW(i) - .012) < 1e-6);
    for (let i = 0; i < 500; i++) fx.impact({ ...wall, type: "slash" });
    assert.deepEqual([look.array.length, geometry.instanceCount, fx.group.children.length], size, "no new meshes or slots");
    fx.dispose?.();
  }
});

/** The least a sound bank needs: sources that remember what they started. */
function deaf() {
  const started = [], param = value => ({ value, setTargetAtTime() {} });
  const node = extra => ({ connect: n => n, disconnect() {}, ...extra });
  return { started, currentTime: 0, sampleRate: 48000, state: "running", destination: node(),
    createGain: () => node({ gain: param(1) }), createStereoPanner: () => node({ pan: param(0) }), createConvolver: () => node({ buffer: null }),
    createBiquadFilter: () => node({ frequency: param(0), Q: param(0) }), createPanner: () => node({ positionX: param(0), positionY: param(0), positionZ: param(0) }),
    createBufferSource() { const n = node({ playbackRate: param(1), start: () => started.push(n), stop() {} }); return n; },
    createBuffer(channels, length, rate) { const data = new Float32Array(length); return { duration: length / rate, length, getChannelData: () => data }; } };
}

test("drawing the blade and striking a wall have their own short synthesised cues", async () => {
  const length = name => {
    assert.ok(FALLBACK[name], name);
    const buffer = synth(deaf(), name, () => .3);
    let peak = 0;
    for (const v of buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
    assert.ok(buffer.duration < 1 && peak > .02 && peak <= 2.5, name + " " + peak);
    return buffer.length;
  };
  const draw = length("blade_draw"), clash = length("blade_clash"), context = deaf();
  const bank = createSfxBank({ context, fetch: async () => ({ ok: false }) });
  await bank.preload();
  const heard = event => {
    const from = context.started.length;
    context.currentTime += 5;
    bank.event({ id: 0, ...event }, { localId: 0 });
    return context.started.slice(from).map(source => source.buffer.length);
  };
  assert.ok(heard({ type: "swap", weapon: "knife" }).includes(draw));
  assert.ok(!heard({ type: "swap", weapon: "bx14" }).includes(draw));
  assert.ok(heard({ type: "slash", x: 0, y: 1, z: -1, nx: 0, ny: 0, nz: 1, mat: 2 }).includes(clash));
  assert.ok(!heard({ type: "slash", body: true }).includes(clash), "flesh does not ring");
  bank.dispose();
});
