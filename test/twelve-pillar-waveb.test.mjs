import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";

const ids = ["skyloom", "afterglow", "ironveil", "starvault", "turbokart", "bentokitchen"];

// Include the packed textures kept in shader hooks, plus the mirror's target.
// A Node renderer can allocate the target without drawing or creating a DOM.
function watchWorld(scene, draw) {
  const resources = new Map(), shaders = new Map(), uniforms = new Set();
  const track = item => {
    if (!item || resources.has(item)) return;
    resources.set(item, 0);
    item.addEventListener("dispose", () => resources.set(item, resources.get(item) + 1));
  };
  if (draw?.bloom) {
    const bloom = draw.bloom;
    track(bloom.materialHighPassFilter);
    track(bloom.renderTargetBright);
    for (const target of [...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) track(target);
  }
  scene.traverse(node => {
    if (node.isInstancedMesh || node.isBatchedMesh) track(node);
    track(node.geometry);
    track(node.customDepthMaterial);
    for (const m of [node.material].flat()) {
      if (!m || shaders.has(m)) continue;
      track(m);
      const lib = m.isMeshStandardMaterial ? T.ShaderLib.standard : m.isMeshLambertMaterial ? T.ShaderLib.lambert : null;
      const shader = lib ? { ...lib, uniforms: {} } : m;
      if (lib) m.onBeforeCompile(shader);
      shaders.set(m, shader);
      for (const key of Object.keys(shader.uniforms || {})) uniforms.add(key);
      for (const t of [...Object.values(m), ...Object.values(shader.uniforms || {}).map(u => u.value)]) {
        if (t?.isTexture) track(t.isRenderTargetTexture ? t.renderTarget : t);
      }
    }
  });
  return { uniforms, shaders, verify() {
    for (const [item, count] of resources) assert.equal(count, 1, item.name || item.type || item.constructor.name);
  } };
}

function checkCraft(id, scene, { uniforms, shaders }, high) {
  const get = name => scene.getObjectByName(name);
  assert.equal(scene.getObjectsByProperty("isDirectionalLight", true).some(l => l.castShadow && l.shadow.radius > 1), high);
  assert.ok(uniforms.has("uDetail") && uniforms.has("uRimSun"));
  assert.equal(uniforms.has("uMirror"), high && (id === "afterglow" || id === "ironveil"));
  if (id !== "turbokart") assert.ok(uniforms.has("uSssSun"));
  switch (id) {
    case "skyloom":
      assert.ok(get("Port wing · Lacquer").material.roughness > get("Keel and pilot · Lacquer").material.roughness);
      assert.ok(get("Garden dirigibles").isInstancedMesh && get("Launch deck").visible);
      break;
    case "afterglow":
      assert.ok(get("Postal pennants").isInstancedMesh);
      assert.equal(shaders.get(get("Standing seam roof").material).fragmentShader.includes("craftCaustics("), high);
      break;
    case "ironveil":
      assert.ok(get("Court silk").isInstancedMesh && uniforms.has("uFlagTime"));
      assert.equal(scene.getObjectsByProperty("name", "Contact shadow").length, 2);
      break;
    case "starvault":
      assert.ok(get("Keel").material.roughness > get("Ceramic cockpit").material.roughness);
      assert.ok(get("Tail lamp").material.emissiveIntensity > 2);
      break;
    case "turbokart": {
      const body = scene.getObjectsByProperty("isBatchedMesh", true).find(m => m.material.name === "Pepper lacquer");
      assert.ok(new Set(body.geometry.attributes.finish.array).size >= 5);
      assert.ok(get("Checkpoint halos").isInstancedMesh);
      break;
    }
    case "bentokitchen":
      assert.ok(get("Noren") && uniforms.has("curtainTime"));
      assert.ok(shaders.get(get("kitchen-food").material).uniforms.uRimSun);
      break;
  }
}

for (const id of ids) test(id + " reloads quality, preserves the input replay and releases its artwork", async t => {
  const { createGame } = await import("../src/games/" + id + "/index.js");
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(56, 1.6, .08, 1800);
  const host = new T.Group(), fog = new T.Fog(0x222233, 1, 50), background = new T.Color(0x114477);
  // Allow the real postprocessing passes to allocate, without needing a GPU.
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  const renderer = { isWebGLRenderer: true, toneMapping: T.NoToneMapping, toneMappingExposure: .64,
    getSize: size => size.set(720, 480), getPixelRatio: () => 1 };
  scene.add(host);
  Object.assign(scene, { fog, background, environmentIntensity: .82 });
  const replays = [];
  for (const quality of ["high", "low"]) {
    const high = quality === "high";
    let draw;
    const game = createGame({ scene, camera, renderer, quality, seed: 729, reducedMotion: !high,
      setDraw(fn) { if (draw !== fn) draw?.dispose?.(); draw = fn; }, sound() {}, finish() {},
      options: { difficulty: "standard", environment: id === "ironveil" ? "storm-dojo" : undefined } });
    const initial = structuredClone(game.inspect());
    game.render(1/60, "ready", 1);
    assert.deepEqual(game.inspect(), initial);
    assert.equal(renderer.toneMapping, T.ACESFilmicToneMapping);
    assert.equal(!!draw?.bloom, id === "ironveil" || (high && id !== "turbokart"));
    const artwork = watchWorld(scene, draw);
    checkCraft(id, scene, artwork, high);
    const replay = [];
    for (let i=0; i<240; i++) {
      game.update(1/60, { x: Math.sin(i*.06), y: 1, action: i%59<9, pressed: i%59===0, alt: i%73<5 });
      if (i%(high ? 4 : 13) === 0) game.render(1/60, "play", .5);
      if (i%60===59) replay.push(structuredClone(game.inspect()));
    }
    replays.push(replay);
    game.render(0, "paused", 1);
    assert.deepEqual(game.inspect(), replay.at(-1));
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    game.reset();
    assert.deepEqual(game.inspect(), initial);
    game.dispose();
    game.dispose();
    artwork.verify();
    assert.ok(!draw);
    assert.deepEqual(scene.children, [host]);
    assert.equal(scene.fog, fog);
    assert.equal(scene.background, background);
    assert.equal(scene.environmentIntensity, .82);
    assert.equal(renderer.toneMapping, T.NoToneMapping);
    assert.equal(renderer.toneMappingExposure, .64);
  }
  assert.deepEqual(replays[0], replays[1]);
});
