import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { readFileSync } from "node:fs";
import { workshop } from "./craft.js";
import { miniatureLens } from "./lens.js";
import { course } from "./circuit.js";
import { buildRoad } from "./road.js";
import { surfaceLight } from "./lightbox.js";
import { wake } from "./wake.js";

test("a fast multisampled race ignores a short dip but reacts to sustained overload", async () => {
  // Load the stage's real scale controller without Vite's world loader.
  const source = readFileSync(new URL("../../scene.js", import.meta.url), "utf8")
    .replace(/^import .* from .*;$/gm, "")
    .replace(/import\.meta\.glob\([^)]*\)/, "{}");
  const { resolutionScale } = await import("data:text/javascript," + encodeURIComponent(source));
  const renderer = { isWebGLRenderer: true, extensions: { has: () => true } };
  const lens = miniatureLens(renderer, true);
  const sample = resolutionScale(false);
  const drive = (seconds) => sample(seconds, lens.minFrameTime);
  // One double interval in every six, then a steady run at full refresh.
  for (let i = 0; i < 180; i++) assert.equal(drive(i % 6 === 0 ? 1 / 60 : 1 / 120), undefined);
  for (let i = 0; i < 600; i++) assert.equal(drive(1 / 120), undefined);
  assert.ok(Array.from({ length: 60 }, () => drive(1 / 30)).some((scale) => scale < 1));
  assert.ok(Array.from({ length: 3600 }, () => drive(1 / 120)).includes(1));
  lens.dispose();
  const low = miniatureLens(renderer, false);
  assert.equal(low.minFrameTime, 0);
  low.dispose();
});

test("the two cameras and the shadow map can each cull the same long shelf independently", () => {
  const scene = new T.Scene();
  const art = workshop(scene, true, "Shelves");
  art.box("#555555", 0, 5, 0, 20, 1, 1);
  art.finish();
  const [shelf] = scene.children;
  assert.ok(shelf.castShadow);
  const clip = (y) =>
    new T.Frustum().setFromProjectionMatrix(new T.Matrix4().makeOrthographic(-1, 1, y + 1, y - 1, -1, 1));
  const below = clip(0),
    eye = clip(5),
    edge = clip(3.51);
  assert.ok(below.intersectsSphere(shelf.geometry.boundingSphere), "the sphere alone overdraws");
  assert.equal(shelf.intersectsFrustum(below), false);
  assert.ok(shelf.intersectsFrustum(eye));
  assert.ok(shelf.intersectsFrustum(edge));
  assert.equal(shelf.intersectsFrustum(below), false);
});

test("button halos use the whole course for transparent sorting before per-camera culling", () => {
  const scene = new T.Scene();
  const animate = buildRoad(scene, course("sofa"), false);
  const halos = scene.getObjectByName("Button halos");
  const coins = scene.getObjectByName("Gold buttons");
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 30);
  camera.position.set(0, 100, 0);
  camera.lookAt(0, 200, 0);

  animate(0, 0, 0, new Map());
  const all = halos.count;
  assert.ok(all > 0);
  animate(0, 0, 0, new Map(), camera);
  assert.equal(halos.count, all);
  // Like Three's first sort pass, retain this centre for the life of the mesh.
  halos.computeBoundingSphere();
  const centre = halos.boundingSphere.center.clone();
  animate(1, 60, 0, new Map(), camera);
  assert.equal(halos.count, 0);
  assert.equal(coins.count, 0);
  assert.deepEqual(halos.boundingSphere.center, centre);
  animate(1, 60, 0, new Map());
  assert.equal(halos.count, all);
});

test("shared lighting programs generate identical source for every finish in the group", () => {
  const programs = new Map();
  for (const id of ["toast", "sofa", "moon", "bath"]) {
    for (const finish of [
      "chrome",
      "satin",
      "paint",
      "metal",
      "fabric",
      "felt",
      "leaf",
      "peel",
      "sugar",
      "berry",
      "syrup",
      "road",
      "floor",
    ]) {
      const mat = new T.MeshStandardMaterial();
      surfaceLight(mat, id, finish);
      const shader = {
        vertexShader: T.ShaderLib.standard.vertexShader,
        fragmentShader: T.ShaderLib.standard.fragmentShader,
      };
      mat.onBeforeCompile(shader);
      const key = mat.customProgramCacheKey();
      if (programs.has(key)) assert.deepEqual(shader, programs.get(key), key);
      else programs.set(key, shader);
    }
  }
  assert.ok(programs.size < 25);
});

test("fading tyres only upload colour and never leak a previous race into a restart", () => {
  const scene = new T.Scene(),
    car = new T.Group();
  const flame = new T.Mesh();
  flame.name = "toy-flame";
  flame.userData.ports = [];
  car.add(flame);
  const effect = wake(scene, [{ car }], false);
  const { geometry } = scene.getObjectByName("Fading skid marks");
  const { position, color } = geometry.attributes;
  function step(tick, drift) {
    car.position.z = -tick * 0.25;
    effect.step([{ slot: 0, air: 0, drift }], tick);
  }
  step(1, 1);
  step(2, 1);
  step(3, 1);
  assert.ok(geometry.drawRange.count && position.version);
  const old = position.version,
    shade = color.version;
  step(4, 0);
  assert.equal(position.version, old);
  assert.ok(color.version > shade);
  step(4, 0);
  assert.equal(color.version, shade + 1);
  effect.reset();
  assert.equal(geometry.drawRange.count, 0);
  assert.ok(color.array.every((v) => v === 0));
  step(1, 1);
  step(2, 1);
  assert.ok(position.version > old);
  assert.equal(color.array.filter((v, i) => i % 4 === 3 && v > 0).length, 8);
});
