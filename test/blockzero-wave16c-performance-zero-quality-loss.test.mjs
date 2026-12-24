import test from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { group as pack3d } from "../scripts/blockzero/cyber/render.mjs";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch, TICK } from "../src/games/blockzero/sim.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { createFeed } from "../src/games/blockzero/feed.js";
import { createEffects, touch } from "../src/games/blockzero/effects.js";
import { createOperators, poseGap, NEAR, CROWDED, CROWD, LOOKS } from "../src/games/blockzero/operators.js";
import { createWorldView, lightRig } from "../src/games/blockzero/world.js";
import { dressLevel, dressingPlan, instanceDressing } from "../src/games/blockzero/dressing.js";
import { bloomLevels, createPost } from "../src/games/blockzero/post.js";

test("only automatic software rendering defers the solo home preview",async()=>{
  const { useLobbyCover }=await import("../src/games/blockzero/index.js");
  const gpu=name=>({ getContext:()=>({
    getExtension:key=>key==="WEBGL_debug_renderer_info" && { UNMASKED_RENDERER_WEBGL:1 },
    getParameter:key=>key===1?name:null
  }) });
  for (const name of ["ANGLE (Google, Vulkan SwiftShader Device (Subzero))","llvmpipe (LLVM 17.0)","Microsoft Basic Render Driver"]) {
    assert.equal(useLobbyCover(gpu(name),"auto"),true);
    assert.equal(useLobbyCover(gpu(name),"high"),false);
  }
  assert.equal(useLobbyCover(gpu("Apple M2 Pro"),"auto"),false);
  assert.equal(useLobbyCover({getContext:()=>({getExtension:()=>null})},"auto"),false);
  assert.equal(useLobbyCover({getContext:()=>{throw Error("unavailable");}},"auto"),false);
});

const collect = (() => { setFlagsFromString("--expose-gc"); return runInNewContext("gc"); })();
const at = path => new URL("../public/blockzero/" + path, import.meta.url);
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Node has no WebP decoder. Geometry, materials and matrices are the shipped ones.
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
const model = async path => (await loader.parseAsync(new Uint8Array(readFileSync(at(path))).buffer, "")).scene;

const weapons = {
  moves: JSON.parse(readFileSync(at("weapons/moves.json"))),
  operator: await pack3d(at("weapons/operator.glb").pathname), street: await pack3d(at("weapons/street.glb").pathname),
  cyber: await pack3d(at("weapons/cyber.glb").pathname), vanguard: await pack3d(at("weapons/vanguard.glb").pathname),
  lite: await pack3d(at("weapons/lite.glb").pathname),
};
const BONES = weapons.moves.bones, ROW = BONES.length * 12 + 8;
const palette = ops => {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  ops.mesh.customDepthMaterial.onBeforeCompile(shader);
  return shader.uniforms.uBones.value.image.data;
};
// Points on the body in its bind pose, each carried by one bone.
const PROBES = [["pelvis", 0, .9, 0], ["head", 0, 1.7, 0], ["hand_l", .75, 1.44, -.07], ["hand_r", -.75, 1.44, -.07], ["foot_l", .09, .1, 0], ["foot_r", -.09, .1, 0]]
  .map(([name, ...p]) => [BONES.indexOf(name), ...p]);
function probe(data, row, [bone, x, y, z], out) {
  const o = row * ROW + bone * 12;
  return out.set(data[o] * x + data[o + 1] * y + data[o + 2] * z + data[o + 3], data[o + 4] * x + data[o + 5] * y + data[o + 6] * z + data[o + 7], data[o + 8] * x + data[o + 9] * y + data[o + 10] * z + data[o + 11]);
}

/**
 * Plays one Resurgence round and feeds the same players, the same frame, to two
 * sets of operators: the theatre's own, and one that solves everybody every frame.
 */
function round(players, seconds) {
  const world = mapWorld("neorebirth"), camera = new THREE.PerspectiveCamera(60, 16 / 9, .05, 900), scene = new THREE.Scene();
  const random = Math.random; let seed = 7;
  Math.random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  // Both sets draw the same numbers whatever order they run in.
  const fixed = run => { const keep = Math.random; Math.random = () => .37; try { return run(); } finally { Math.random = keep; } };
  const theatre = createTheatre({ stage: { scene, camera }, world, pack: weapons, high: true, settings: {} });
  const full = createOperators({ scene: new THREE.Scene(), pack: weapons, rig: lightRig(), camera, collision: world.collision, capacity: 100 });
  const match = createMatch({ world, mode: "resurgence", size: players, squadSize: 4, seed: 5, player: { bot: true } });
  const { ops } = theatre, a = palette(full), b = palette(ops), P = new THREE.Vector3(), Q = new THREE.Vector3();
  const cost = { full: [], tuned: [], feed: [], fx: [] }, near = [], far = [], stat = { bad: 0, broken: 0, drawn: 0, skipped: 0, combatants: 0, frames: 0 };
  for (const name of ["fire", "hurt", "fall", "clear"]) {
    const own = ops[name];
    ops[name] = (...args) => { const copy = structuredClone(args); fixed(() => full[name](...copy)); return fixed(() => own(...args)); };
  }
  let measuring = false, turn = 0;
  const update = ops.update;
  ops.update = (list, dt, clock, options) => {
    assert.ok(options.cull && options.spread, "the theatre asks for culling and staggered poses");
    const before = () => { const t = performance.now(); fixed(() => full.update(list, dt, clock, { ...options, cull: false, spread: false })); return performance.now() - t; };
    const after = () => { const t = performance.now(); fixed(() => update(list, dt, clock, options)); return performance.now() - t; };
    // Someone who comes back into view may lead with the other foot. Compare them in step.
    for (const [id, actor] of full.actors) { const own = ops.actors.get(id); if (own) own.phase = actor.phase; }
    let x, y;
    if (turn++ & 1) { x = before(); y = after(); } else { y = after(); x = before(); }
    if (!measuring) return;
    cost.full.push(x); cost.tuned.push(y); stat.frames++; stat.combatants += list.length;
    // Rows keep the order of the players in both sets.
    let k = 0; const rows = [];
    for (let i = 0; i < ops.mesh.instanceCount; i++) if (ops.mesh.getVisibleAt(i)) rows.push(i);
    for (let i = 0; i < full.mesh.instanceCount; i++) {
      if (!full.mesh.getVisibleAt(i)) continue;
      const row = rows[k], same = row !== undefined && probe(a, i, PROBES[0], P).distanceTo(probe(b, row, PROBES[0], Q)) < .6 && a[i * ROW + 267] === b[row * ROW + 267];
      if (!same) {
        // Left out: no part of this body may be inside the picture.
        stat.skipped++;
        for (const point of PROBES) { probe(a, i, point, P).project(camera); if (P.z < 1 && Math.abs(P.x) < 1 && Math.abs(P.y) < 1) { stat.bad++; break; } }
        continue;
      }
      k++; stat.drawn++;
      const distance = Math.hypot(probe(a, i, PROBES[0], P).x - camera.position.x, P.z - camera.position.z);
      let worst = 0;
      for (const point of PROBES) {
        probe(a, i, point, P); probe(b, row, point, Q);
        if (!Number.isFinite(Q.x + Q.y + Q.z)) stat.broken++;
        P.project(camera); Q.project(camera);
        if (P.z < 1 && Math.abs(P.x) < 1.1 && Math.abs(P.y) < 1.1) worst = Math.max(worst, Math.hypot((P.x - Q.x) * 960, (P.y - Q.y) * 540));
      }
      (distance <= CROWDED ? near : far).push(worst);
    }
  };
  const fx = theatre.fx.update; theatre.fx.update = (...args) => { const t = performance.now(); fx(...args); if (measuring) cost.fx.push(performance.now() - t); };
  const size = { innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight };
  Object.assign(globalThis, { innerWidth: 1920, innerHeight: 1080 });
  try {
    theatre.attach(match, 0);
    const feed = createFeed({ theatre, hud: { el: { clientWidth: 1920, clientHeight: 1080 }, update() {} }, settings: {}, manifest: world.manifest });
    const events = [], extra = { camera }, dt = 1 / 60;
    for (let time = 0, acc = 0; time < seconds; time += dt) {
      acc += dt;
      while (acc >= TICK) { acc -= TICK; theatre.capture(); for (const p of match.list) if (p.alive) p.hp = 5000; match.step({}); theatre.react(match.drain(events)); }
      if (!match.byId(theatre.viewer).alive) { const next = match.list.find(p => p.alive && !p.ride); if (next) theatre.watch(next.id); }
      measuring = time > seconds - 5;
      theatre.render(dt, { alpha: acc / TICK, mode: "play" });
      const t = performance.now(); feed.update(dt, extra); if (measuring) cost.feed.push(performance.now() - t);
    }
  } finally { Math.random = random; for (const k in size) if (size[k] === undefined) delete globalThis[k]; else globalThis[k] = size[k]; }
  near.sort((x, y) => x - y); far.sort((x, y) => x - y);
  return { cost, near, far, stat, theatre, scene };
}

for (const players of [48, 100]) test(players + "-player Resurgence on Neo Rebirth poses its operators in a fraction of the time with the same picture", t => {
  const { cost, near, far, stat, theatre, scene } = round(players, 24);
  const full = median(cost.full), tuned = median(cost.tuned), rest = median(cost.feed) + median(cost.fx), pick = (l, f) => l[Math.floor(l.length * f)] ?? 0;
  t.diagnostic(`${players} players: operators ${full.toFixed(3)} -> ${tuned.toFixed(3)} ms per frame (${(full / tuned).toFixed(1)}x), feed + effects ${rest.toFixed(3)} ms`);
  t.diagnostic(`picture at 1080p: <=${CROWDED} m p99 ${pick(near, .99).toFixed(4)} px of ${near.length}; farther p50 ${pick(far, .5).toFixed(2)}, p95 ${pick(far, .95).toFixed(2)} px of ${far.length}; ${stat.skipped} bodies outside the view were skipped`);
  assert.ok(stat.frames > 280 && stat.combatants / stat.frames > players * .8, "a crowded round was measured");
  assert.ok(tuned < full * .75, `${tuned} ms against ${full} ms`);
  assert.ok(rest < full, "the feed and the effects stay small");
  assert.equal(stat.broken, 0, "no NaN reaches the bone texture");
  assert.equal(stat.bad, 0, "nobody inside the picture is skipped");
  assert.ok(stat.skipped > stat.frames, "bodies outside the picture are not solved");
  assert.ok(near.length && far.length);
  assert.ok(pick(near, .99) < .25, "close bodies are solved every frame");
  assert.ok(pick(far, .5) < .5 && pick(far, .95) < 2.5, "distant bodies stay within a pixel or two");
  assert.ok(theatre.ops.mesh.castShadow && theatre.ops.mesh.matrixAutoUpdate === false);
  theatre.dispose();
  assert.equal(scene.matrixAutoUpdate, true, "the stage gets its scene back as it was");
});

test("poses run at full rate up close and never below 30 Hz far away", () => {
  assert.equal(NEAR, 48); assert.equal(CROWDED, 32); assert.equal(CROWD, 24);
  for (const crowd of [0, CROWD, CROWD + 1, 100]) for (let d = 0; d <= CROWDED; d += 4) assert.equal(poseGap(d, crowd), 0);
  for (let d = 0; d <= NEAR; d += 4) assert.equal(poseGap(d, CROWD), 0);
  assert.ok(poseGap(CROWDED + 1, CROWD + 1) > 0);
  let before = 0;
  for (let d = 0; d < 400; d += 5) { const gap = poseGap(d, 100); assert.ok(gap >= before && gap <= 1 / 30 + 1e-9); assert.ok(!gap || gap >= 1 / 60 - 1e-9); before = gap; }
});

test("the full roster keeps its looks and the bone buffer is reused", () => {
  assert.equal(LOOKS.length, 20);
  const world = mapWorld("neorebirth"), camera = new THREE.PerspectiveCamera(60, 16 / 9, .05, 900);
  const theatre = createTheatre({ stage: { scene: new THREE.Scene(), camera }, world, pack: weapons, high: true, settings: {} });
  const data = palette(theatre.ops);
  theatre.attach(createMatch({ world, mode: "resurgence", size: 48, squadSize: 4, seed: 5, player: { bot: true } }), 0);
  for (let i = 0; i < 30; i++) theatre.render(1 / 60, { alpha: 0, mode: "play" });
  assert.equal(palette(theatre.ops), data);
  assert.ok(theatre.ops.mesh.receiveShadow && theatre.ops.mesh.castShadow);
  theatre.dispose();
});

test("effects reuse fixed pools, upload only what changed and rest when nothing is alive", () => {
  const world = mapWorld("neorebirth"), scene = new THREE.Scene(), fx = createEffects({ scene, rig: lightRig(), collision: world.collision, high: true });
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 0);
  const buffers = () => { const out = []; fx.group.traverse(o => { if (o.geometry) out.push(...Object.values(o.geometry.attributes).map(a => (a.data ?? a).array)); if (o.isInstancedMesh) out.push(o.instanceMatrix.array); }); return out; };
  const frame = clock => fx.update(1 / 60, clock, camera, { list: [], strikes: [], drops: [] });
  const drawn = () => { let n = 0; fx.group.traverseVisible(o => { if (o.isMesh || o.isPoints) n += o.isInstancedMesh ? o.count : o.geometry.instanceCount === 0 ? 0 : 1; }); return n; };
  const first = buffers(); let clock = 0;
  frame(clock); const idle = drawn();
  for (let i = 0; i < 400; i++) { fx.tracer(0, 2, 0, 9, 2, i % 7); if (!(i % 5)) frame(clock += 1 / 60); }
  assert.ok(drawn() > idle, "tracers are on screen");
  for (let i = 0; i < 1800; i++) frame(clock += 1 / 60);
  assert.equal(drawn(), idle, "nothing is left to draw");
  const last = buffers(); assert.equal(last.length, first.length); last.forEach((array, i) => assert.equal(array, first[i], "a pool was replaced"));

  // Scattered writes stay apart until there are too many of them.
  const attribute = new THREE.InstancedBufferAttribute(new Float32Array(400), 4);
  touch([attribute], 3, 2); touch([attribute], 50, 1);
  assert.deepEqual(attribute.updateRanges, [{ start: 12, count: 8 }, { start: 200, count: 4 }]);
  for (let i = 0; i < 40; i++) touch([attribute], i * 2, 1);
  assert.ok(attribute.updateRanges.length <= 8, "ranges never pile up while a tab is hidden");
  fx.dispose();
});

// ---- The still parts of a map.
const sphere = new THREE.Sphere(), box = new THREE.Box3(), matrix = new THREE.Matrix4();
function settled(root, tag) {
  let meshes = 0; const keys = [];
  root.traverse(o => {
    if (o.isLight || o.isCamera || o === root && o.name !== "map") return;
    assert.equal(o.matrixAutoUpdate, false, tag + " " + (o.name || o.type));
    if (!o.isMesh) return;
    const own = o.isInstancedMesh || o.isBatchedMesh ? o.boundingSphere : o.geometry.boundingSphere;
    assert.ok(own && Number.isFinite(own.radius) && own.radius >= 0 && [own.center.x, own.center.y, own.center.z].every(Number.isFinite), tag + " bounds of " + (o.name || o.type));
    meshes++;
    for (const m of [o.material].flat()) { const key = m.customProgramCacheKey(); assert.equal(typeof key, "string"); assert.equal(m.customProgramCacheKey(), key); keys.push(key); }
    if (!o.isInstancedMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, matrix); box.copy(o.geometry.boundingBox).applyMatrix4(matrix).getBoundingSphere(sphere);
      assert.ok(own.center.distanceTo(sphere.center) <= own.radius + 1e-3, tag + " " + o.name + " leaves instance " + i + " outside");
    }
  });
  return { meshes, keys };
}

const atlases = new Map(), atlas = async name => atlases.get(name) ?? (atlases.set(name, await model("tex/" + name + ".glb")), atlases.get(name));
const build = async (manifest, cascades) => {
  const root = new THREE.Group(), handles = [];
  for (const [name, models] of dressingPlan(manifest, "high")) handles.push(instanceDressing(root, await atlas(name), manifest, models, true, cascades));
  return { root, handles };
};
test("all 462 props stand still with measured bounds, shared programs and their shadows", async () => {
  let props = 0;
  for (const { id } of maps()) {
    const { manifest } = mapWorld(id), plain = await build(manifest, false), rematch = await build(manifest, false), cascaded = await build(manifest, true);
    const first = settled(plain.root, id);
    assert.deepEqual(settled(rematch.root, id).keys, first.keys, "programs are shared from match to match");
    assert.ok(first.keys.every(k => k.startsWith("fixture-")));
    assert.notDeepEqual(settled(cascaded.root, id).keys, first.keys, "cascaded shadows are a different program");
    for (const o of plain.root.children) {
      props += o.count; assert.equal(o.receiveShadow, true, id + " " + o.name);
      assert.equal(o.castShadow, cascaded.root.getObjectByName(o.name).castShadow, "both sun setups agree on " + o.name);
    }
    for (const h of [...plain.handles, ...rematch.handles, ...cascaded.handles]) h.dispose();
  }
  assert.equal(props, 480);
});

test("cascades drop a prop only when neither it nor its shadow can be seen", async t => {
  const { manifest } = mapWorld("neorebirth"), camera = new THREE.PerspectiveCamera(60, 16 / 9, .05, 900);
  const { root, handles } = await build(manifest, false), again = await build(manifest, true);
  const casts = root.children.filter(o => o.castShadow);
  for (const name of ["forklift", "container_open"]) if (root.getObjectByName(name)) assert.ok(casts.includes(root.getObjectByName(name)), name + " grounds itself");

  const frustum = new THREE.Frustum(), sun = new THREE.Vector3(...manifest.sun.dir).normalize(), p = new THREE.Vector3();
  let kept = 0, dropped = 0;
  const original = root.children.map(o => Array.from({ length: o.count }, (_, i) => { const m = new THREE.Matrix4(); o.getMatrixAt(i, m); return m; }));
  for (let view = 0; view < 12; view++) {
    camera.position.set(Math.sin(view) * 40, 2 + view % 3 * 4, Math.cos(view * 1.7) * 40); camera.rotation.set(0, view * .9, 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const h of again.handles) h.update(frustum);
    root.children.forEach((o, n) => {
      const live = again.root.children[n], shown = new Set();
      for (let i = 0; i < live.count; i++) { live.getMatrixAt(i, matrix); shown.add(matrix.elements.map(v => v.toFixed(3)).join()); }
      original[n].forEach(m => {
        if (shown.has(m.elements.map(v => v.toFixed(3)).join())) { kept++; return; }
        dropped++; box.copy(o.geometry.boundingBox).applyMatrix4(m);
        assert.ok(!frustum.intersectsBox(box), o.name + " vanished in view");
        if (!o.castShadow) return;
        for (let k = 0; k < 8; k++) { p.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z); p.addScaledVector(sun, -p.y / sun.y); assert.ok(!frustum.containsPoint(p), o.name + " lost a visible shadow"); }
      });
    });
  }
  assert.ok(kept && dropped, "views see some of the props and not others");
  t.diagnostic(`Neo Rebirth on High: ${(100 * kept / (kept + dropped)).toFixed(0)}% of its props submitted in an average view`);
  for (const h of [...handles, ...again.handles]) h.dispose();
});

test("map groups, level props and flags are frozen without losing a visual flag", async () => {
  for (const id of ["neorebirth", "testsite", "canyonoutpost"]) {
    const { manifest } = mapWorld(id), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const map = createWorldView({ scene, manifest, rig: lightRig(), high: true });
    const { meshes, keys } = settled(map.group, id);
    assert.ok(meshes > 3);
    const twin = createWorldView({ scene: new THREE.Scene(), manifest, rig: lightRig(), high: true });
    assert.deepEqual(settled(twin.group, id).keys, keys, id + " asks for the same programs every time"); twin.dispose();
    assert.ok(map.sun.castShadow); assert.equal(map.sun.shadow.autoUpdate, false, "the fixed sun is baked once");
    let casters = 0, receivers = 0; map.group.traverse(o => { if (o.isMesh) { casters += o.castShadow; receivers += o.receiveShadow; } });
    assert.ok(casters && receivers, "architecture casts and receives");

    // The moving-shadow pass sleeps while no operator is drawn and wakes with the first one.
    const crowd = new THREE.Object3D(); map.trackOperators(crowd, camera);
    const moving = map.group.children.find(o => o.isDirectionalLight && o !== map.sun);
    map.sun.shadow.needsUpdate = false;
    map.update(1 / 60, camera, 900, true); assert.equal(moving.shadow.autoUpdate, true);
    map.update(1 / 60, camera, 900, false); assert.deepEqual([moving.shadow.autoUpdate, moving.shadow.needsUpdate], [false, true]);
    moving.shadow.needsUpdate = false;
    map.update(1 / 60, camera, 900, false); assert.equal(moving.shadow.needsUpdate, false, "cleared once");
    map.update(1 / 60, camera, 900, true); assert.equal(moving.shadow.autoUpdate, true);
    map.setShadows(false, map.sun.shadow.mapSize.x); assert.equal(map.sun.shadow.needsUpdate, false);
    map.dispose();
  }
  const { manifest } = mapWorld("canyonoutpost"), root = new THREE.Group(), release = dressLevel(root, await model("tex/canyonoutpost.glb"), "canyonoutpost", manifest.props);
  const level = settled(root, "level props"); assert.ok(level.meshes); assert.deepEqual([...new Set(level.keys)], ["dressing"]);
  assert.ok(root.children.every(o => o.receiveShadow));
  release();
});

// ---- Post pipeline.
function screen(width = 1280, height = 720) {
  const targets = new Set(), freed = new Set(), reads = { size: 0, css: 0 };
  const follow = to => { targets.add(to); to.addEventListener("dispose", () => freed.add(to)); };
  const renderer = {
    getContext() {}, info: { reset() {}, autoReset: true }, autoClear: true, toneMapping: THREE.ACESFilmicToneMapping, capabilities: { maxSamples: 8 },
    domElement: { get clientWidth() { reads.css++; return width; }, get clientHeight() { reads.css++; return height; } },
    getDrawingBufferSize(v) { reads.size++; return v.set(width, height); }, shadowMap: { autoUpdate: true, needsUpdate: false },
    setRenderTarget(to) { this.to = to; if (to && !targets.has(to)) follow(to); },
    clear() {}, clearDepth() {},
    render(scene) { if (this.log) this.log(scene, this.to); },
  };
  return { renderer, targets, freed, reads };
}
function withWindow(t) {
  globalThis.window = { devicePixelRatio: 1 }; globalThis.Image = class {};
  t.after(() => { delete globalThis.window; delete globalThis.Image; });
}

test("the animated lobby keeps just one GPU frame in flight without stalling aim, resize or disposal", t => {
  withWindow(t);
  const { renderer } = screen(), scenes = { world: {}, hands: { visible: false } };
  let frames = 0, issued = 0, ready = false;
  const released = [];
  renderer.log = scene => { if (scene === scenes.world) frames++; };
  renderer.getContext = () => ({
    SYNC_GPU_COMMANDS_COMPLETE: 10, TIMEOUT_EXPIRED: 20,
    fenceSync(type, flags) { assert.deepEqual([type, flags], [10, 0]); return ++issued; },
    clientWaitSync(sync, flags, timeout) {
      assert.deepEqual([sync, flags, timeout], [issued, 0, 0]);
      return ready ? 1 : 20;
    },
    deleteSync(sync) { released.push(sync); },
  });
  const options = { renderer, scenes, settings: { graphics: "low", aa: "auto", bloom: false }, high: false };
  const preview = { x: 0, y: 0, width: 256, height: 180, scene: {}, soft: true };
  const post = createPost({ ...options, pacePreview: true });
  post.overlay = preview;
  post(); post(); post(); assert.equal(frames, 1);
  ready = true; post(); assert.equal(frames, 2);
  ready = false; post.resize(); post(); assert.equal(frames, 3);
  post.overlay = null; post(); assert.equal(frames, 4);
  post.overlay = preview; post(); post.dispose();
  assert.deepEqual(released, [1, 2, 3, 4]);
  const match = createPost(options);
  match.overlay = preview;
  match(); match(); match.dispose();
  assert.deepEqual([frames, issued], [7, 4]);
});

test("bloom holds exactly the steps in use and every preset cleans up after itself", t => {
  withWindow(t);
  const scenes = { world: {}, hands: { visible: true }, handsCamera: {} };
  for (const high of [true, false]) {
    const { renderer, targets, freed, reads } = screen(), settings = { graphics: "auto", aa: "auto", bloom: true };
    const post = createPost({ renderer, scenes, settings, high });
    for (const graphics of ["low", "medium", "auto", "high", "ultra"]) for (const aa of ["auto", "msaa", "smaa", "off", false]) for (const bloom of [true, false]) {
      Object.assign(settings, { graphics, aa, bloom }); post.configure();
      const levels = bloom && high ? ["high", "ultra"].includes(graphics) ? 4 : 3 : 0, tag = [high, graphics, aa, bloom].join();
      assert.equal(bloomLevels(settings, high), levels); assert.equal(post.levels, levels, tag);
      let steps = 0, smaa = aa === "smaa" || aa === "auto" && ["high", "ultra"].includes(graphics) ? 3 : 0;
      renderer.log = () => steps++;
      Object.assign(reads, { size: 0, css: 0 }); post();
      assert.equal(steps, 2 + (levels ? levels * 2 - 1 : 0) + smaa + 1, tag);
      assert.deepEqual(reads, { size: 0, css: 0 }, "drawing never asks the page for its size");
      assert.equal(post.uniforms.uBloom.value, levels ? .19 : 0); assert.equal(!!post.uniforms.b.value, !!levels);
    }
    // Toggled without a call to configure, and the soft backdrop of a menu.
    settings.bloom = false; post(); assert.equal(post.levels, 0);
    post.overlay = { soft: true, scene: {}, camera: {}, x: 0, y: 0, width: 100, height: 100 };
    post(); assert.equal(post.levels, 2); post.overlay = null;
    settings.bloom = true; post(); assert.equal(post.levels, bloomLevels(settings, high));
    post.resize(640, 360); assert.deepEqual([post.width, post.height], [640, 360]);
    post.dispose();
    for (const target of targets) assert.ok(freed.has(target), "a render target leaked");
    assert.deepEqual([renderer.autoClear, renderer.toneMapping, renderer.info.autoReset], [true, THREE.ACESFilmicToneMapping, true]);
  }
});

test("a frame of the post pipeline allocates nothing", t => {
  withWindow(t);
  const scenes = { world: {}, hands: { visible: true }, handsCamera: {} };
  for (const graphics of ["low", "auto", "high", "ultra"]) for (const aa of ["msaa", "smaa"]) {
    const { renderer } = screen(), post = createPost({ renderer, scenes, settings: { graphics, aa, bloom: true }, high: graphics !== "low" });
    for (let i = 0; i < 20000; i++) post();
    let least = Infinity;
    for (let k = 0; k < 8 && least > 40; k++) { collect(); const before = process.memoryUsage().heapUsed; for (let i = 0; i < 2000; i++) post(); least = Math.min(least, (process.memoryUsage().heapUsed - before) / 2000); }
    assert.ok(least < 40, graphics + " " + aa + " leaves " + least.toFixed(0) + " bytes per frame");
    post.dispose();
  }
});

// The same filters the shaders run, on the CPU: a bright spot through both chains.
test("the three-step glow has the reach and strength of the four-step one", t => {
  withWindow(t);
  const recipe = graphics => {
    const { renderer } = screen(512, 512), out = [], post = createPost({ renderer, scenes: { world: {}, hands: {}, handsCamera: {} }, settings: { graphics, aa: "off" }, high: true });
    renderer.log = scene => { const u = scene.children?.[0]?.material?.uniforms; if (u?.px?.value.isVector3) out.push([u.px.value.z, u.px.value.x * u.t.value.image.width]); };
    post(); post.dispose(); return out;
  };
  const four = recipe("high"), three = recipe("auto");
  assert.deepEqual(four.map(([g, r]) => [g, +r.toFixed(3)]), [[.82, 1.4], [.82, 1.4], [.82, 1.4]], "High keeps its chain");
  assert.equal(three.length, 2);
  const W = 256, plane = size => ({ size, d: new Float64Array(size * size) });
  const tap = (p, u, v) => { const x = u * p.size - .5, y = v * p.size - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, c = (a, b) => p.d[Math.min(p.size - 1, Math.max(0, b)) * p.size + Math.min(p.size - 1, Math.max(0, a))]; return (c(i, j) * (1 - f) + c(i + 1, j) * f) * (1 - g) + (c(i, j + 1) * (1 - f) + c(i + 1, j + 1) * f) * g; };
  const each = (p, run) => { for (let y = 0; y < p.size; y++) for (let x = 0; x < p.size; x++) run(y * p.size + x, (x + .5) / p.size, (y + .5) / p.size); return p; };
  const down = p => { const s = 1 / p.size, o = plane(p.size >> 1); return each(o, (i, u, v) => { o.d[i] = .5 * tap(p, u, v) + .125 * (tap(p, u + s, v + s) + tap(p, u - s, v + s) + tap(p, u + s, v - s) + tap(p, u - s, v - s)); }); };
  const up = (p, o, [gain, reach]) => { const s = reach / p.size, k = s * .7; each(o, (i, u, v) => { o.d[i] += gain * ((tap(p, u - s, v) + tap(p, u + s, v) + tap(p, u, v - s) + tap(p, u, v + s)) * .166 + (tap(p, u - k, v - k) + tap(p, u + k, v - k) + tap(p, u - k, v + k) + tap(p, u + k, v + k)) * .084); }); };
  const glow = (source, ups) => { const chain = [down(source)]; while (chain.length <= ups.length) chain.push(down(chain.at(-1))); ups.forEach((step, i) => up(chain[ups.length - i], chain[ups.length - i - 1], step)); return chain[0]; };
  for (const [radius, x, y] of [[.6, 128, 128], [2, 125, 130], [6, 124, 126], [14, 128, 125]]) {
    const source = plane(W); each(source, (i, u, v) => { if (Math.hypot(u * W - .5 - x, v * W - .5 - y) <= radius) source.d[i] = 20; });
    const a = glow(source, four), b = glow(source, three); let error = 0, power = 0, worst = 0, peak = 0;
    a.d.forEach((v, i) => { error += (v - b.d[i]) ** 2; power += v * v; worst = Math.max(worst, Math.abs(v - b.d[i])); peak = Math.max(peak, v); });
    assert.ok(Math.sqrt(error / power) < .06, "a spot of " + radius + " px differs by " + Math.sqrt(error / power));
    assert.ok(worst < peak * .05);
  }
});

test("the grade pass only samples what it needs and keeps its effects", t => {
  withWindow(t);
  const { renderer } = screen(); let shader;
  const post = createPost({ renderer, scenes: { world: {}, hands: {}, handsCamera: {} }, settings: { graphics: "high", aa: "off" }, high: true });
  renderer.log = scene => { const m = scene.children?.[0]?.material; if (m?.uniforms.uBloom) shader = m.fragmentShader; };
  post(); post.dispose();
  assert.match(shader, /if\(uBloom>0\.\)c\+=texture2D\(b,vUv\)/); assert.match(shader, /if\(sharpness>0\.\)\{/); assert.match(shader, /if\(uScope>\.01\)\{/);
  assert.equal(shader.match(/texture2D\(b,/g).length, 1); assert.match(shader, /vec3 film\(/);
});

// ---- Render scale.
async function controller() {
  const source = readFileSync(new URL("../src/scene.js", import.meta.url), "utf8");
  // The controller has no imports. Strip the renderer imports and Vite glob.
  const plain = source.replace(/^import .* from .*;$/gm, "").replace(/import\.meta\.glob\([^)]*\)/, "{}");
  return (await import("data:text/javascript," + encodeURIComponent(plain))).resolutionScale;
}
/** A machine whose frame takes `load(scale)` seconds of work on a 60 Hz display. */
function drive(sample, load, seconds, scale = 1) {
  const steps = [];
  for (let time = 0; time < seconds;) { const dt = Math.max(1 / 60, load(scale, time)); time += dt; const next = sample(dt, 1 / 120); if (next) { steps.push([time, scale, next]); scale = next; } }
  return { scale, steps };
}
test("render scale settles between two steps instead of swinging", async t => {
  const resolutionScale = await controller();
  // Holds 60 Hz at .85 and misses it at .9: the worst case for a controller that only looks at the last window.
  const load = scale => 1 / 60 * (scale > .86 ? 1.12 : .8);
  const sample = resolutionScale(false); sample.aim(1 / 60);
  const { scale, steps } = drive(sample, load, 600);
  assert.ok(Math.abs(scale - .85) < .051);
  const { resolutionController } = await import("../src/motion.js"), old = resolutionController(false); old.aim(1 / 60);
  const was = drive(old, load, 600).steps.length;
  const late = steps.filter(([time]) => time > 120);
  t.diagnostic(`ten minutes at the edge: ${was} resizes before, ${steps.length} now, ${late.length} after the first two minutes`);
  assert.ok(steps.length < was / 2 && late.length <= 24);
  for (let i = 1; i < steps.length; i++) if (steps[i][2] > steps[i][1]) assert.ok(steps[i][0] - steps[i - 1][0] > 4.9, "a step up waits for four calm windows");
  for (const [, from, to] of steps) assert.ok(Math.abs(from - to) < .101);

  // Steady machines never resize, busy ones reach the floor, and a lifted load earns full sharpness again.
  const calm = resolutionScale(false); assert.equal(drive(calm, () => 1 / 60, 300).steps.length, 0);
  for (const [low, floor] of [[false, .7], [true, .65]]) {
    const busy = resolutionScale(low); assert.equal(drive(busy, () => 1 / 30, 30).scale, floor);
    const back = drive(busy, () => 1 / 60, 120, floor); assert.equal(back.scale, 1);
    assert.ok(back.steps.every(([, from, to]) => to > from), "recovery only goes up");
  }
  // Neither pauses nor a lone hitch count.
  const paused = resolutionScale(false); for (let i = 0; i < 200; i++) { assert.equal(paused(0), undefined); assert.equal(paused(.4), undefined); }
  const hitch = resolutionScale(false); assert.equal(drive(hitch, (_, time) => time > 5 && time < 5.05 ? .05 : 1 / 60, 60).steps.length, 0);
});
