import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { soloBundle } from "../scripts/standalone.mjs";
import { surfaceMap } from "../src/games/ionwake/surfaces.js";

const ids = ["ionwake", "breakwater", "coastline", "apexgt", "frostline", "sunspire"];
const read = name => readFile(new URL("../" + name, import.meta.url));

function shaderFor(material) {
  if (material.isShaderMaterial) return material;
  const source = T.ShaderLib[material.isMeshPhysicalMaterial ? "physical" : "standard"];
  const shader = { uniforms: {}, vertexShader: source.vertexShader, fragmentShader: source.fragmentShader };
  material.onBeforeCompile(shader);
  return shader;
}

function checkLook(id, scene, meshes, high) {
  const find = name => scene.getObjectByName(name).material;
  const light = scene.children.flatMap(root => root.getObjectsByProperty("isDirectionalLight", true));
  assert.equal(light.some(sun => sun.castShadow && sun.shadow.radius > 1), high);
  assert.ok(meshes.some(m => m.material.blending === T.AdditiveBlending));
  if (id !== "apexgt") assert.ok(scene.fog?.isFogExp2);
  if (id !== "frostline") {
    assert.ok(meshes.some(m => m.material.fragmentShader?.includes("causticLight(")));
  }
  const rim = { ionwake: "ionwake-accent", breakwater: "Deep V hull", coastline: "Lacquer", frostline: "Livery" }[id];
  if (rim) assert.ok(shaderFor(find(rim)).uniforms.rimTint.value.isColor);

  switch (id) {
    case "ionwake": {
      const lake = meshes.find(m => m.material.uniforms?.mirrored);
      assert.equal(!!lake.isReflector, high);
      assert.equal(lake.material.uniforms.mirrored.value, Number(high));
      assert.ok(find("ionwake-glow").emissiveIntensity > 2);
      break;
    }
    case "breakwater":
      assert.ok(find("Deep V hull").roughness < find("Lines and fenders").roughness / 2);
      assert.ok(find("optic").emissiveIntensity > 3);
      assert.ok(find("North Channel").uniforms.uTime.value > 0);
      break;
    case "coastline":
      assert.ok(find("Lacquer").metalness > .5);
      assert.ok(find("Running lights").emissiveIntensity > 2);
      assert.equal(find("Limestone 0").uniforms.relief.value, find("Wet blacktop").uniforms.pavement.value);
      break;
    case "apexgt": {
      const road = meshes.find(m => m.material.customProgramCacheKey() === "apexgt-road" + high).material;
      assert.ok(road.normalMap && road.roughnessMap);
      assert.equal(!!road.defines.WET_MIRROR, high);
      const paint = meshes.filter(m => m.material.customProgramCacheKey().startsWith("apexgt-car-paint"));
      assert.ok(paint.some(m => m.isInstancedMesh) && paint.some(m => !m.isInstancedMesh));
      for (const m of paint) assert.match(shaderFor(m.material).fragmentShader, /outgoingLight\s*\+=\s*rim/);
      break;
    }
    case "sunspire":
    case "frostline": {
      const surfaces = meshes.filter(m => m.geometry.attributes.finishId);
      assert.ok(surfaces.length);
      const kinds = new Set();
      for (const m of surfaces) {
        for (const k of m.geometry.attributes.finishId.array) kinds.add(k);
        assert.ok(m.material.map.isDataTexture);
      }
      assert.deepEqual(kinds, new Set([0, 1, 2, 3]));
      const shader = shaderFor(surfaces[0].material);
      assert.match(shader.fragmentShader, /float roughnessFactor/);
      assert.match(shader.fragmentShader, /transmit|scatter/);
      assert.ok(scene.getObjectByName("Emissive halos").isInstancedMesh);
      if (id === "sunspire") assert.equal(find("Mosaic canals").uniforms.clock.value > 0, high, "reduced motion freezes water");
      break;
    }
  }
}

// Include hidden sections, shared geometry, textures and offscreen targets.
function trackDisposal(scene) {
  const counts = new Map(), meshes = [];
  const track = resource => {
    if (counts.has(resource)) return;
    counts.set(resource, 0);
    resource.addEventListener("dispose", () => counts.set(resource, counts.get(resource) + 1));
  };
  if (scene.environment?.isTexture) track(scene.environment);
  scene.traverse(node => {
    if (node.isInstancedMesh) track(node);
    if (node.isReflector) track(node.getRenderTarget());
    if (node.geometry) track(node.geometry);
    if (!node.material) return;
    meshes.push(node);
    for (const m of [node.material].flat()) {
      track(m);
      for (const value of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u.value)]) {
        if (value?.isTexture && !value.isRenderTargetTexture) track(value);
      }
    }
  });
  return { meshes, verify() {
    for (const [resource, count] of counts) assert.equal(count, 1, resource.name || resource.type || resource.constructor.name);
  } };
}

for (const id of ids) test(id + " preserves replay state, render quality and resource ownership", async () => {
  const { createGame } = await import("../src/games/" + id + "/index.js");
  const results = [];
  for (const quality of ["low", "high"]) {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(56, 1.6, .08, 1800);
    const renderer = { toneMapping: T.NoToneMapping, toneMappingExposure: .67 };
    const oldFog = new T.Fog(0x777777, 1, 10), host = new T.Group(), late = new T.Group();
    scene.fog = oldFog;
    scene.add(host);
    const game = createGame({ scene, camera, renderer, quality, seed: 729, options: { difficulty: "standard" },
      reducedMotion: quality === "low", sound() {}, finish() {} });
    scene.add(late);
    const initial = structuredClone(game.inspect());
    game.render(1/60, "ready");
    assert.equal(renderer.toneMapping, T.ACESFilmicToneMapping);
    assert.deepEqual(game.inspect(), initial);
    const resources = trackDisposal(scene);
    for (let tick = 0; tick < 180; tick++) {
      game.update(1/60, { x: Math.sin(tick * .08), y: 1, action: tick % 65 < 12 });
      if (tick % (quality === "high" ? 6 : 17) === 0) game.render(1/60, "play");
    }
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    checkLook(id, scene, resources.meshes, quality === "high");
    results.push(structuredClone([game.inspect(), game.status()]));
    game.reset();
    assert.deepEqual(game.inspect(), initial);
    game.dispose();
    game.dispose();
    resources.verify();
    assert.deepEqual(scene.children, [host, late]);
    assert.equal(scene.fog, oldFog);
    assert.equal(scene.environment, null);
    assert.equal(scene.environmentIntensity, 1);
    assert.equal(renderer.toneMapping, T.NoToneMapping);
    assert.equal(renderer.toneMappingExposure, .67);
  }
  assert.deepEqual(results[0], results[1]);
});

test("packed relief is deterministic with distinct slope, roughness and seam channels", () => {
  const maps = [surfaceMap(35, true), surfaceMap(35, true), surfaceMap(35)];
  assert.deepEqual(maps[0].image.data, maps[1].image.data);
  const { data, width, height } = maps[0].image;
  assert.equal(width * height, 128 * 128);
  for (let i = 0; i < 4; i++) assert.ok(new Set(data.filter((_, j) => j % 4 === i)).size > 32);
  assert.ok(maps[2].image.data.every((n, j) => j % 4 !== 3 || n === 0));
  maps.forEach(map => map.dispose());
});

test("single-world bundles leave room for artwork, optics, credits and the offline shell", async () => {
  const models = {};
  for (const name of ["iris", "iris-six"]) models[name] = (await read("public/models/" + name + ".glb")).toString("base64");
  const credits = (await read("LICENSE")).length + (await read("THIRD_PARTY.md")).length;
  for (const id of ids) {
    // soloBundle also checks that exactly one game's entry was included.
    const { js, css } = await soloBundle(id, models);
    const poster = (await read("public/covers/" + id + ".webp")).toString("base64");
    const payload = Buffer.byteLength(js) + Buffer.byteLength(css) + poster.length + credits;
    assert.ok(payload + 8192 < 2_500_000, id + " exceeds the offline budget");
  }
});
