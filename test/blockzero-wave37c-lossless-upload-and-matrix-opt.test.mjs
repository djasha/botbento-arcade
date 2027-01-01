// Wave 37C: the same frames for less CPU work and fewer uploads. Effects, weather, vehicles, flags and dressing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { dressingPlan, dressLevel, instanceDressing } from "../src/games/blockzero/dressing.js";
import { createEffects } from "../src/games/blockzero/effects.js";
import { palestine } from "../src/games/blockzero/flags.js";
import { mapWorld, maps } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { vehicleView } from "../src/games/blockzero/vehicle-mesh.js";
import { createWeather } from "../src/games/blockzero/weather.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave37c/", import.meta.url);
const capture = process.env.BZ_WAVE === "37c";

const cache = new Map();
async function model(name) {
  if (cache.has(name)) return cache.get(name);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new T.Texture() }));
  const bytes = readFileSync(new URL("../public/blockzero/tex/" + name + ".glb", import.meta.url));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  cache.set(name, scene);
  return scene;
}
/** Names of the objects whose held matrix no longer says what their position, turn and scale say.
 *  The Hind's rotor meshes are left out: their mast lean is written straight into the matrix. */
function stale(root) {
  const now = new T.Matrix4(), out = [];
  root.traverse(o => { if (!o.matrixAutoUpdate && !/^heli_rotor_(main|tail)$/.test(o.name) && !now.compose(o.position, o.quaternion, o.scale).equals(o.matrix)) out.push(o.name || o.type); });
  return out;
}

test("dressing and flags hold a current matrix from the frame they are built", async () => {
  let checked = 0;
  for (const { id } of maps()) {
    const { manifest } = mapWorld(id);
    const root = new T.Group(), owned = [], releases = [];
    palestine(root, id, { value: 0 }, owned, await model(id));
    for (const multi of [false, true])
      for (const [name, models] of dressingPlan(manifest, "high"))
        releases.push(instanceDressing(root, await model(name), manifest, models, true, true, multi).dispose);
    if (!manifest.night && !manifest.landscape) {
      releases.push(dressLevel(root, await model(id), id, manifest.props));
      if (manifest.detail || id === "testsite") releases.push(dressLevel(root, await model(id + "-detail"), id, manifest.detail, true));
      if (manifest.fixtures) releases.push(dressLevel(root, await model(id === "testsite" ? "testsite-detail" : id), id, manifest.fixtures, true));
    }
    for (const o of root.children) o.traverse(mesh => {
      assert.equal(mesh.matrixAutoUpdate, false, id + " " + (mesh.name || mesh.type));
      checked++;
    });
    assert.deepEqual(stale(root).filter(name => name !== "Group"), [], id);
    root.updateMatrixWorld(true);
    root.traverse(o => { if (o !== root) assert.ok(o.matrixWorld.equals(o.matrix), id + " " + o.name + " world matrix"); });
    for (const release of releases) release();
    for (const o of owned) { o.geometry.dispose(); o.material.dispose(); }
  }
  assert.ok(checked > 200, checked + " fixtures");
});

const eye = (x, y, z, yaw) => {
  const camera = new T.PerspectiveCamera(62, 16 / 9, .1, 400);
  camera.position.set(x, y, z); camera.rotation.y = yaw; camera.updateMatrixWorld(true);
  return camera;
};

test("a batched draw list is rebuilt only when the view, a shadow pass or a visibility changes it", async () => {
  const { manifest } = mapWorld("neorebirth"), root = new T.Group(), handles = [];
  for (const [name, models] of dressingPlan(manifest, "high"))
    handles.push(instanceDressing(root, await model(name), manifest, models, true, true, true));
  const batches = root.children.filter(o => o.isBatchedMesh);
  assert.ok(batches.length);
  const list = b => [b._multiDrawCount, ...b._multiDrawStarts.subarray(0, b._multiDrawCount),
    ...b._multiDrawCounts.subarray(0, b._multiDrawCount), ...b._indirectTexture.image.data.subarray(0, b._multiDrawCount)];
  const views = [eye(0, 3, 40, 0), eye(20, 6, -10, 2.1), eye(-30, 2, 5, -1.4)], sun = eye(0, 60, 0, .4);
  for (const batch of batches) {
    const draw = camera => batch.onBeforeRender({}, null, camera, batch.geometry, batch.material);
    const rebuilt = camera => { T.BatchedMesh.prototype.onBeforeRender.call(batch, {}, null, camera, batch.geometry, batch.material); return list(batch); };
    for (const camera of views) {
      draw(camera);
      const held = list(batch), version = batch._indirectTexture.version;
      draw(camera); draw(camera);
      assert.equal(batch._indirectTexture.version, version, "the same view uploads nothing");
      assert.deepEqual(list(batch), held);
      assert.deepEqual(rebuilt(camera), held, "and is the list three would build again");
      // A shadow pass writes the list for another camera: the next view pass must restore its own.
      batch.onBeforeShadow({}, null, camera, sun, batch.geometry, batch.material);
      draw(camera);
      assert.deepEqual(list(batch), held);
      const slot = batch._indirectTexture.image.data[0];
      batch.setVisibleAt(slot, false);
      draw(camera);
      assert.equal(batch._multiDrawCount, held[0] - 1, "hidden at once");
      batch.setVisibleAt(slot, true);
      draw(camera);
      assert.deepEqual(list(batch), held);
    }
  }
  for (const h of handles) h.dispose();
});

test("instanced fixtures are culled again on the frame the frustum turns", async () => {
  const { manifest } = mapWorld("neonquay");
  async function dress() {
    const root = new T.Group(), handles = [];
    for (const [name, models] of dressingPlan(manifest, "high"))
      handles.push(instanceDressing(root, await model(name), manifest, models, true, true));
    return { root, handles, see(camera) {
      const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const h of handles) h.update(frustum);
    } };
  }
  const drawn = ({ root }) => root.children.map(m => [m.name, m.count, m.visible, ...m.instanceMatrix.array.subarray(0, m.count * 16)]);
  const held = await dress();
  for (const camera of [eye(0, 2, 0, 0), eye(0, 2, 0, 0), eye(0, 2, 0, 1.9), eye(12, 2, -4, 1.9), eye(0, 2, 0, 0)]) {
    const fresh = await dress();
    held.see(camera); fresh.see(camera);
    assert.deepEqual(drawn(held), drawn(fresh));
    const versions = held.root.children.map(m => m.instanceMatrix.version);
    held.see(camera);
    assert.deepEqual(held.root.children.map(m => m.instanceMatrix.version), versions);
    for (const h of fresh.handles) h.dispose();
  }
  for (const h of held.handles) h.dispose();
});

const uploads = fx => fx.group.children.flatMap(o => !o.geometry ? [] :
  [...Object.values(o.geometry.attributes).map(a => (a.data ?? a).version), o.instanceMatrix?.version ?? 0, o.instanceColor?.version ?? 0]);
const everything = fx => {
  fx.explode(2, .2, -8, 2, true); fx.flashbang(0, .5, -3); fx.smoke(1, 0, -5); fx.body(0, 1.2, -4, 0, 0, "head");
  fx.impact({ x: 0, y: 1, z: -3, nx: 0, ny: 0, nz: 1, mat: 0 }, 1);
  fx.muzzle(1, 1, 2, 1, false, true); fx.tracer(1, 1, 2, 1, 1, -20);
  for (let i = 0; i < 20; i++) fx.shell(0, 1.5, 0, 1, 2, -1, false, false);
  fx.head({ x: 0, y: 1.6, z: -3, fx: 0, fz: 0 });
};

test("idle effects upload nothing and empty pools are not drawn, before and after a fight", () => {
  const fx = createEffects({ scene: new T.Scene(), rig: lightRig(), collision: { raycast: () => null, ground: () => 0 }, high: true });
  function rest() {
    fx.update(1 / 60);
    const before = uploads(fx);
    for (let i = 0; i < 200; i++) fx.update(1 / 60);
    assert.deepEqual(uploads(fx), before);
    for (const o of fx.group.children) if (o.isMesh && (o.isInstancedMesh ? o.count : o.geometry.instanceCount) === 0)
      assert.equal(o.visible, false, o.name || "unnamed pool");
    assert.deepEqual(stale(fx.group), []);
  }
  rest();
  const quiet = uploads(fx);
  everything(fx);
  fx.update(1 / 60);
  assert.notDeepEqual(uploads(fx), quiet, "the fight is sent to the GPU");
  assert.ok(fx.group.children.some(o => o.isMesh && o.visible));
  for (let i = 0; i < 1200; i++) fx.update(.1);
  rest();
  fx.dispose();
});

// Recorded from 990ea0b, before this pass: every effects pool byte for byte through a seeded script of
// hits, shots and blasts, and the random state it ends in (libm sin/cos 1-ULP rounding differs by OS).
const GOLDEN_BY_OS = {
  linux: { true: ["0cd93a4696dca6a2", 1438124234], false: ["e00d396c89fb6bfb", 74444789] },
  darwin: { true: ["a437b6ccdec1ec32", 1438124234], false: ["e6b0a7cbe990ecbc", 74444789] },
};
const GOLDEN = GOLDEN_BY_OS[process.platform];
function film(high) {
  // three names every new object from Math.random: build the one-time caches before seeding.
  createEffects({ scene: new T.Scene(), rig: lightRig(), collision: { raycast: () => null, ground: () => 0 }, high }).dispose();
  let seed = 37;
  const real = Math.random;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const collision = { raycast: (x, y, z, dx, dy) => dy < 0 ? { t: y, nx: 0, ny: 1, nz: 0 } : x > 3 ? { t: 1, nx: -1, ny: 0, nz: 0 } : null, ground: () => 0 };
  const fx = createEffects({ scene: new T.Scene(), rig: lightRig(), collision, sunDir: new T.Vector3(.5, .6, .6), high });
  const hash = createHash("sha256");
  const take = () => fx.group.traverse(o => {
    if (o.geometry) for (const name of Object.keys(o.geometry.attributes).sort()) { const a = o.geometry.attributes[name]; hash.update(new Uint8Array((a.data ?? a).array.buffer)); }
    if (o.isInstancedMesh) { hash.update(new Uint8Array(o.instanceMatrix.array.buffer, 0, o.count * 64)); if (o.instanceColor) hash.update(new Uint8Array(o.instanceColor.array.buffer, 0, o.count * 12)); hash.update("n" + o.count); }
    if (o.isMesh) hash.update("v" + o.visible + (o.geometry.instanceCount ?? ""));
    if (o.matrixWorld) { o.updateWorldMatrix(true, false); hash.update(new Uint8Array(new Float32Array(o.matrixWorld.elements).buffer)); }
  });
  const normals = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [.6, .64, .48], [0, -1, 0]];
  const frags = [{ owner: 1, kind: "frag", x: 0, y: 1, z: -2, vx: 1, vy: 2, vz: -3, fuse: 2, rest: false }, { owner: 2, kind: "gl40", x: 1, y: 2, z: -4, vx: 4, vy: 1, vz: -20, fuse: 1.5, rest: false }, { owner: 3, utility: "smoke", x: 2, y: 0, z: -2, vx: 0, vy: 0, vz: 0, fuse: 1, rest: true }];
  const drops = [{ id: 1, x: 0, y: 0, z: -6, state: "ready" }], strikes = [{ x: 4, z: -9, fuse: .8 }];
  let frame = 0;
  for (let mat = 0; mat < 7; mat++) for (const [nx, ny, nz] of normals) {
    const r = { x: mat * .3 - 1, y: 1.2, z: -3, nx, ny, nz, mat };
    fx.impact(mat === 2 && ny ? { ...r, type: "slash" } : r, mat & 1 ? .7 : 1);
    if (!(frame++ % 4)) { fx.update(1 / 60, { list: frags, strikes, drops }); for (const f of frags) if (!f.rest) { f.x += f.vx / 60; f.y += f.vy / 60; f.z += f.vz / 60; f.fuse -= 1 / 60; } take(); }
  }
  fx.muzzle(1, 1.4, 2, 1, false); fx.tracer(1, 1.4, 2, 1, 1.4, -20); fx.muzzle(1, 1.4, 2, 1, true, true); take();
  fx.explode(2, .2, -8, 2.1, true); fx.flashbang(0, .5, -3); fx.smoke(1, 0, -5); fx.body(0, 1.2, -4, 0, 0, "head"); fx.body(4, 1.2, -4, 0, 0, "upper"); fx.fall(1, 0, 1);
  for (let i = 0; i < 90; i++) fx.shell(0, 1.5, 0, i % 3 - 1, 2, -1, i & 1, !!(i & 2));
  fx.head({ x: 0, y: 1.6, z: -3, fx: 0, fz: 0 }); fx.support(true, { x: 0, y: 0, z: 0, alive: true, overclock: 0 });
  fx.pins([{ x: 1, y: 0, z: 1, kind: "move", alpha: 1 }]);
  for (let i = 0; i < 600; i++) { fx.update(1 / 60, { list: i < 40 ? frags : [], strikes: i < 30 ? strikes : [], drops: i < 100 ? drops : [] }); if (i % 7 === 0) take(); }
  fx.support(false, {}); fx.clear(); take(); fx.update(1 / 60); take();
  Math.random = real; fx.dispose();
  return [hash.digest("hex").slice(0, 16), seed];
}
test("every particle, decal, casing and ring is the one 990ea0b drew", () => {
  for (const high of [true, false]) assert.deepEqual(film(high), GOLDEN[high], high ? "high" : "low");
});

// A young generation too large to be collected inside a batch: the heap delta is then the true allocation.
const METER = `
import { setFlagsFromString, GCProfiler } from "node:v8"; import { runInNewContext } from "node:vm";
const T = await import("three");
const { createEffects } = await import("./src/games/blockzero/effects.js");
const { lightRig } = await import("./src/games/blockzero/world.js");
setFlagsFromString("--expose-gc"); const gc = runInNewContext("gc");
const out = {};
for (const [name, mat, nz] of [["concrete", 0, 1], ["wood", 1, 1], ["metal", 2, 1]]) {
  const fx = createEffects({ scene: new T.Scene(), rig: lightRig(), collision: { raycast: () => null, ground: () => 0 }, high: true });
  const hit = { x: .5, y: 1.2, z: -3.5, nx: .1, ny: .1, nz: .99, mat }, N = 5000, costs = [];
  const clear = o => { for (const k in o.geometry?.attributes) o.geometry.attributes[k].clearUpdateRanges?.(); };
  const batch = () => { for (let i = 0; i < N; i++) fx.impact(hit); };
  for (let k = 0; k < 12; k++) { batch(); fx.group.traverse(clear); }
  for (let k = 0; k < 7; k++) {
    gc(); const watch = new GCProfiler(); watch.start(); const from = process.memoryUsage().heapUsed; batch();
    const cost = process.memoryUsage().heapUsed - from;
    if (!watch.stop().statistics.length) costs.push(cost / N);
  }
  out[name] = costs.sort((a, b) => a - b)[costs.length >> 1];
}
console.log(JSON.stringify(out));`;
test("an impact allocates less than half of what it did on 990ea0b", t => {
  const cost = JSON.parse(execFileSync(process.execPath, ["--min-semi-space-size=512", "--max-semi-space-size=512", "--input-type=module", "-e", METER],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" }));
  t.diagnostic(JSON.stringify(cost));
  // 990ea0b on Node 22: concrete 6720, wood 1949, metal 3009. What is left is mostly Math.random's own boxes.
  assert.ok(cost.concrete < 3300 && cost.wood < 1200 && cost.metal < 1900, JSON.stringify(cost));
});

test("a still camera asks the roof once, and every step asks again", () => {
  const world = mapWorld("neonquay");
  let asked = 0;
  const collision = { ...world.collision, ceiling: () => { asked++; return 3; } };
  const weather = createWeather(new T.Scene(), { ...world, collision }, "high"), p = new T.Vector3(0, -5, 0);
  for (let i = 0; i < 60; i++) weather.update(i / 60, p, true, false);
  assert.equal(asked, 1);
  assert.equal(weather.mesh.visible, false, "under a roof");
  p.x += .01; weather.update(1, p, true, false);
  assert.equal(asked, 2);
  assert.equal(weather.mesh.matrixAutoUpdate, false);
  weather.dispose();
});

test("a parked fleet does no matrix or ground work and wakes on the frame anything changes", async () => {
  const world = mapWorld("verdantnexus"), scene = new T.Scene();
  let asked = 0, composed = 0;
  const collision = { ...world.collision, ground: (...a) => { asked++; return world.collision.ground(...a); } };
  const calls = [], fx = { engine: () => {}, clink: () => calls.push("clink"), dust: () => calls.push("dust") };
  const fleet = vehicleView(scene, null, fx, collision, world.id, await model("vehicles"), await model("quadra"), await model("bike"));
  const list = createMatch({ world, size: 1 }).vehicles.map(v => ({ ...v, seats: [...v.seats] }));
  let frame = 0;
  const step = () => { fleet.update(list, null, 1 / 60, ++frame / 60, 9); };
  const real = T.Object3D.prototype.updateMatrix;
  T.Object3D.prototype.updateMatrix = function () { composed++; real.call(this); };
  try {
    for (let i = 0; i < 400; i++) step();
    const helis = list.filter(v => v.air).length, instanced = [];
    scene.traverse(o => { if (o.isInstancedMesh) instanced.push(o); });
    const versions = () => instanced.map(o => o.instanceMatrix.version);
    const rest = versions();
    asked = composed = 0;
    for (let i = 0; i < 100; i++) step();
    assert.equal(asked, 0, "no ground queries");
    assert.ok(composed <= 200 * helis, composed / 100 + " matrices a frame: only the idling rotors");
    assert.deepEqual(versions(), rest, "no instance buffer is sent again");
    assert.deepEqual(stale(scene), []);

    const find = (air, style) => { const n = list.findIndex(v => !!v.air === air && (air || (v.style ?? "") === style)); return [list[n], fleet.models[n]]; };
    const snapshot = m => { const out = []; m.root.traverse(o => out.push(...o.matrix.elements)); return out; };
    for (const [air, style] of [[false, ""], [false, "quadra"], [false, "bike"], [true, ""]]) {
      const [v, m] = find(air, style), name = air ? "hind" : style || "terzo";
      for (const [change, apply] of [
        ["throttle", () => { v.speed = 12; v.z -= .2; }],
        ["steering", () => { v.yaw += .05; v.z -= .2; }],
        ["a millimetre", () => { v.x += .001; }],
        ["a lean", () => { v.roll = .1; v.pitch = .05; }],
        ["a respawn", () => { v.x += 9; v.z += 7; v.speed = v.roll = v.pitch = 0; }],
      ]) {
        const before = snapshot(m);
        apply(); asked = 0; step();
        assert.notDeepEqual(snapshot(m), before, name + " moves on the frame of " + change);
        assert.deepEqual(stale(scene), [], name + " after " + change);
        assert.deepEqual(m.root.position.toArray(), [v.x, v.y, v.z]);
        if (change === "a respawn" || change === "a millimetre") assert.ok(asked > 0, name + " looks for the ground again");
        for (let i = 0; i < 30; i++) step();
      }
      // Boarding lights the lamps without the hull moving at all.
      const lamps = fleet.beams.count;
      v.seats[0] = 7; v.team = 0; step();
      assert.deepEqual(stale(scene), [], name + " boarded");
      assert.ok(fleet.beams.count >= lamps && fleet.beams.visible, name + " lamps");
      const wheels = m.wheels?.map(w => w.matrix.elements.slice());
      v.hp = v.maxHp * .2;
      for (let i = 0; i < 90; i++) step();
      assert.deepEqual(stale(scene), [], name + " damaged");
      if (wheels && style !== "bike") assert.deepEqual(m.wheels.map(w => w.matrix.elements.slice()), wheels, "damage turns no wheel");
      v.hp = 0; step();
      assert.equal(m.root.visible, false, name + " wreck leaves at once");
      v.hp = v.maxHp; v.seats[0] = null; v.team = null; step();
      assert.equal(m.root.visible, true);
    }
    for (let i = 0; i < 900; i++) step();
    asked = 0; for (let i = 0; i < 50; i++) step();
    assert.equal(asked, 0, "and sleeps again");
  } finally {
    T.Object3D.prototype.updateMatrix = real;
    fleet.dispose();
  }
});

// The live High stage on SwiftShader: a parked fleet, a fight in the rain, and the Frost Station budget.
const entry = `
import * as T from "three";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
import { createTheatre } from "/src/games/blockzero/theatre.js";
import { loadMapArt, setArtBudget, prepareAssets } from "/src/games/blockzero/assets.js";
import { createMatch } from "/src/games/blockzero/sim.js";
import * as lighting from "/src/games/blockzero/quality.js";
window.shoot = async ({ id, view, park, fight }) => {
  let seed = 37;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  performance.now = () => 1000;
  const renderer = new T.WebGLRenderer({ powerPreference: "low-power" }), gl = renderer.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("SwiftShader")) throw Error(gpu);
  const sent = { buffers: 0, textures: 0 };
  for (const [name, key] of [["bufferSubData", "buffers"], ["texSubImage2D", "textures"]]) {
    const real = gl[name].bind(gl);
    gl[name] = (...a) => { sent[key]++; return real(...a); };
  }
  const kinds = new Set(Object.getOwnPropertyNames(WebGL2RenderingContext.prototype)
    .filter(n => /^(?:UNSIGNED_INT_|INT_)?SAMPLER_/.test(n)).map(n => gl[n]));
  let peak = 0;
  const link = gl.linkProgram;
  gl.linkProgram = function (p) {
    link.call(this, p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    let units = 0;
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const u = gl.getActiveUniform(p, i); if (kinds.has(u.type)) units += u.size; }
    peak = Math.max(peak, units);
  };
  renderer.setSize(1920, 1080);
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  setArtBudget("high");
  const world = mapWorld(id), art = await loadMapArt(id, world.manifest);
  await prepareAssets();
  const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera(view[6], 16 / 9, .05, 900), renderer, setDraw() {} };
  const theatre = createTheatre({ stage, world, art, lighting, high: true, settings: { graphics: "high", aa: "smaa", shadows: true, bloom: true } });
  const match = createMatch({ world, mode: "tdm", size: 2 });
  for (const p of match.list) p.alive = false;
  for (const [index, x, y, z, yaw] of park ?? [])
    Object.assign(match.vehicles[index], { x, y, z, yaw, padY: y, team: 0, seats: match.vehicles[index].seats.map((s, i) => i ? s : 99) });
  theatre.attach(match, -1, [0, 1]);
  theatre.post.resize();
  await theatre.map.details.start();
  await theatre.warm();
  const options = { mode: "play", place(camera) { camera.position.fromArray(view); camera.lookAt(...view.slice(3, 6)); } };
  const frame = dt => {
    theatre.capture(); theatre.render(dt, options); theatre.hands.scene.visible = false; theatre.post();
    const e = gl.getError();
    if (e !== gl.NO_ERROR) throw Error("WebGL error " + e);
    return renderer.info.render.calls;
  };
  frame(.12); frame(.12);
  for (let i = 0; i < 6; i++) frame(1 / 30);
  sent.buffers = sent.textures = 0;
  let calls;
  for (let i = 0; i < 4; i++) calls = frame(1 / 30);
  const parked = { calls, ...sent };
  const moved = [];
  const now = new T.Matrix4();
  for (const name of ["Palestinian flags", "Roof poles", "Flag uplights", "Flag signs", "Field equipment", "Scenery", "City rain"])
    stage.scene.getObjectByName(name)?.traverse(o => {
      if (o.matrixAutoUpdate || !now.compose(o.position, o.quaternion, o.scale).equals(o.matrix)) moved.push(name);
    });
  const flags = !!stage.scene.getObjectByName("Palestinian flags"), rain = !!stage.scene.getObjectByName("City rain")?.visible;
  if (fight) {
    const y = world.collision.ground(-9, 3, -1.5, .05, .3, false), fx = theatre.fx;
    fx.explode(-9, y + .1, -2.2, 1.1);
    for (let i = 0; i < 4; i++) frame(1 / 30);
    for (const [x, h, z, nx, ny, mat] of [[-11.5, .02, 1.6, 0, 1, 0], [-10.5, .02, 2.4, 0, 1, 1], [-11, .9, -.4, -1, 0, 0]])
      fx.impact({ x, y: y + h, z, nx, ny, nz: 0, mat }, 1);
    fx.explode(-8, y + .1, 1.4, .7);
    frame(1 / 30);
    for (let i = 0; i < 3; i++) {
      const z = 2.6 - i * .2;
      fx.muzzle(-14.5, 1.35, z, 1, false); fx.tracer(-14.5, 1.35, z, -6, 1.4 + i * .25, -1.5 + i, i ? "rifle" : "kestrel"); fx.shell(-14.5, 1.3, 2.6, 1, 2, -.4, false, false);
    }
    calls = frame(1 / 60);
  }
  const image = renderer.domElement.toDataURL("image/webp", .955);
  theatre.dispose(); theatre.post.dispose(); renderer.dispose();
  return { parked, calls, peak, moved, flags, rain, image };
};`;
const scenes = {
  // The Terzo, the Quadra, the Kusanagi GT and a Hind, lit and crewed, under the rooftop flags.
  "verdantnexus-fleet-and-flags-parity": { id: "verdantnexus", view: [1, 5.2, 38, 0, 2.6, 10, 48],
    park: [[0, 5.5, 0, 15, .55], [4, -5.5, 0, 14, -.6], [5, -.2, 0, 21, 2.5], [1, 1.5, 4.4, 5, 2.6]] },
  "neonquay-combat-vfx-parity": { id: "neonquay", view: [-17.6, 2.5, 3.6, -7, 2.4, -1.4, 66], fight: true },
  // The parked view of Wave 23A. Not a proof.
  "froststation-parked": { id: "froststation", view: [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76] },
};

// Set BZ_PLAYWRIGHT to a Playwright module (or 1), and BZ_WAVE=37c to rewrite the proofs.
test("SwiftShader 1080p: clean frames, static fixtures hold, Frost Station stays inside its draws", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 600000,
}, async t => {
  const { build } = await import("vite");
  const playwright = process.env.BZ_PLAYWRIGHT || "playwright";
  const { chromium } = await import(playwright === "1" ? "playwright" : playwright);
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave37c"' },
    plugins: [{ name: "wave37c", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022", rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  if (capture) mkdirSync(gallery, { recursive: true });
  for (const [name, scene] of Object.entries(scenes)) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), errors = [];
    page.setDefaultTimeout(300000);
    page.on("pageerror", e => errors.push(e.stack));
    page.on("console", m => { if (m.type() === "error" || /GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
    page.on("requestfailed", r => errors.push(r.url()));
    page.on("response", r => { if (!r.ok()) errors.push(r.url() + " " + r.status()); });
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public" + path });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => typeof window.shoot === "function");
    const { image, ...result } = await page.evaluate(s => window.shoot(s), scene);
    await page.close();
    t.diagnostic(name + " " + JSON.stringify(result));
    assert.deepEqual(errors, [], name);
    assert.deepEqual(result.moved, [], name + " static fixtures");
    assert.ok(result.peak > 0 && result.peak <= 15, name + " uses " + result.peak + " samplers");
    assert.ok(result.flags, name);
    if (scene.id === "froststation") {
      assert.ok(result.calls <= 65, result.calls + " draws");
      // Nothing moves and nothing is fired: no buffer and no draw list goes to the GPU again.
      assert.deepEqual([result.parked.buffers, result.parked.textures], [0, 0], name);
    } else assert.ok(result.rain, name + " rain");
    if (capture && name.endsWith("parity")) writeFileSync(new URL(name + ".webp", gallery), Buffer.from(image.split(",")[1], "base64"));
  }
});

test("the two inspected proofs are 1920 by 1080 WebP frames", () => {
  for (const name of Object.keys(scenes)) if (name.endsWith("parity"))
    assert.deepEqual(webp(readFileSync(new URL(name + ".webp", gallery))), [1920, 1080], name);
});
