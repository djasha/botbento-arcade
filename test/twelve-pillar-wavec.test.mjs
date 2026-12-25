import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { landscape } from "../src/lantern/scene.js";
import { opening, start, spin, lit, hint } from "../src/lantern/board.js";
import { createLanternReplay, recordLanternAction, replayOpening } from "../src/lantern/replay.js";

// Collect the textures hidden in shader hooks too. The Mosslight array
// textures belong to its shared asset cache, not to an individual chapter.
function watch(root) {
  const resources = new Map(), shaders = new Map();
  function track(item) {
    if (!item || resources.has(item)) return;
    resources.set(item, 0);
    item.addEventListener("dispose", () => resources.set(item, resources.get(item) + 1));
  }
  root.traverse(o => {
    if (o.isInstancedMesh || o.isBatchedMesh) track(o);
    track(o.geometry);
    for (const m of [o.material].flat()) {
      if (!m || shaders.has(m)) continue;
      track(m);
      const lib = m.isMeshStandardMaterial ? T.ShaderLib.standard : m.isMeshLambertMaterial ? T.ShaderLib.lambert : T.ShaderLib.basic;
      const shader = m.isShaderMaterial ? m : { ...lib, uniforms: {} };
      if (!m.isShaderMaterial) m.onBeforeCompile(shader);
      shaders.set(m, shader);
      for (const t of [...Object.values(m), ...Object.values(shader.uniforms).map(u => u.value)]) {
        if (t?.isTexture && !t.isDataArrayTexture) track(t.isRenderTargetTexture ? t.renderTarget : t);
      }
    }
  });
  return {
    track, shaders,
    shader: name => shaders.get(root.getObjectByName(name).material),
    verify() {
      for (const [item, count] of resources) assert.equal(count, 1, item.name || item.type || item.constructor.name);
    },
  };
}

function device(high) {
  let target = null;
  return {
    isWebGLRenderer: true, domElement: { width: 720, height: 480 }, shadowMap: { enabled: high, autoUpdate: true },
    toneMapping: T.NoToneMapping, toneMappingExposure: .72, info: { autoReset: true, reset() {} },
    getPixelRatio: () => 1, getSize: v => v.set(720, 480), getDrawingBufferSize: v => v.set(720, 480),
    getRenderTarget: () => target, setRenderTarget(t) { target = t; },
    clear() {}, getContext() {}, setViewport() {}, setScissor() {}, setScissorTest() {}, compile() {}, render() {},
  };
}

for (const id of ["pawsfury", "mosslight", "starlight"]) test(id + " preserves two-player replay across quality changes and frees the scene", async t => {
  const { createGame } = await import("../src/games/" + id + "/index.js");
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(56, 1.5, .08, 1800), host = new T.Group();
  const fog = new T.Fog(0x332211, 1, 90), background = new T.Color(0x182839);
  scene.add(host);
  Object.assign(scene, { fog, background, environmentIntensity: .61 });
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  const runs = [];
  for (const high of [true, false]) {
    const renderer = device(high);
    let draw;
    const game = createGame({ scene, camera, renderer, seed: 73, options: { coopMode: "local2p" },
      quality: high ? "high" : "low", reducedMotion: !high,
      setDraw(fn) { if (fn !== draw) draw?.dispose?.(); draw = fn; },
    });
    const initial = structuredClone(game.inspect());
    game.render(1 / 60, "ready");
    assert.deepEqual(game.inspect(), initial);
    assert.equal(renderer.toneMapping, T.ACESFilmicToneMapping);
    if (id !== "pawsfury") {
      draw.resize?.(720, 480, 1);
      draw(); draw();
    }
    const art = watch(scene);
    const uniforms = [...art.shaders.values()].map(s => s.uniforms);
    assert.equal(uniforms.some(u => u.uMirror), high && id !== "pawsfury");
    if (id === "pawsfury") {
      assert.equal(Boolean(draw?.bloom), high);
      if (high) art.track(draw.bloom.renderTargetBright);
      const fighters = scene.getObjectsByProperty("isSkinnedMesh", true).filter(o => o.geometry.attributes.brass);
      assert.equal(fighters.length, 4);
      for (const fighter of fighters) {
        assert.equal(fighter.castShadow, high);
        assert.ok(art.shaders.get(fighter.material).uniforms.uRimSun);
        assert.equal(new Set(fighter.geometry.attributes.brass.array).size, 2);
      }
      assert.ok(art.shader("Horizon").uniforms.uSssSun);
    } else if (id === "mosslight") {
      assert.equal(art.shader("Foliage").uniforms.uWind.value, high ? 1 : .3);
      assert.equal(art.shader("Sprites").uniforms.uRims.value.length, 2);
      const lake = [...art.shaders.values()].find(s => s.uniforms.uShore);
      assert.equal(lake.fragmentShader.includes("craftCaustics("), high);
      if (high) assert.equal(lake.uniforms.uMirrorOn.value, 1);
    } else {
      assert.equal(Boolean(draw.u), high);
      assert.ok(art.shader("Velvet curtains").uniforms.uSssSun);
      assert.ok(art.shader("body").uniforms.uRimSun);
      if (high) assert.equal(art.shader("Mirror catwalk").uniforms.uMirrorOn.value, 1);
    }
    const replay = [];
    for (let i = 0; i < 240; i++) {
      game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
      if (i % (high ? 3 : 11) === 0) game.render(1 / 60, "play", .5);
      if (i % 60 === 59) replay.push(structuredClone(game.inspect()));
    }
    runs.push(replay);
    game.render(0, "paused");
    assert.deepEqual(game.inspect(), replay.at(-1));
    game.reset();
    assert.deepEqual(game.inspect(), initial);
    game.dispose(); game.dispose();
    art.verify();
    assert.deepEqual(scene.children, [host]);
    assert.equal(scene.background, background);
    assert.equal(scene.fog, fog);
    assert.equal(scene.environmentIntensity, .61);
    assert.equal(renderer.toneMapping, T.NoToneMapping);
    assert.equal(renderer.toneMappingExposure, .72);
    assert.ok(!draw);
  }
  assert.deepEqual(runs[0], runs[1]);
});

test("Lantern Atlas can reload the garden and replay a solved board in both quality modes", async t => {
  const glb = await readFile(new URL("../public/models/iris-six.glb", import.meta.url));
  globalThis.__LANTERN_LENS__ = glb.subarray(28 + glb.readUInt32LE(12)).toString("base64");
  t.after(() => { delete globalThis.__LANTERN_LENS__; });
  const root = new T.Group(), runs = [];
  for (const high of [true, false]) {
    const view = landscape(root, opening, high, !high), art = watch(root);
    const paper = art.shader("lamp-glow");
    assert.ok(paper.uniforms.uSssSun && paper.uniforms.uRimSun && paper.uniforms.uDetail);
    assert.match(paper.fragmentShader, /totalEmissiveRadiance/);
    assert.equal(art.shader("lantern-sea-surface").uniforms.uHigh.value, +high);
    const replay = createLanternReplay();
    let state = start(opening);
    while (true) {
      const before = structuredClone(state);
      view.update(state.positions, lit(opening, state.positions), high);
      view.tick(1 / 60, state.moves / 60, lit(opening, state.positions).size / state.positions.length);
      assert.deepEqual(state, before);
      const action = hint(opening, state);
      if (action < 0) break;
      recordLanternAction(replay, action);
      state = spin(opening, state, action);
    }
    assert.equal(lit(opening, state.positions).size, opening.solved.length);
    assert.deepEqual(replayOpening(replay).state, state);
    runs.push(replay);
    view.dispose(); view.dispose();
    art.verify();
    assert.equal(root.children.length, 0);
  }
  assert.deepEqual(runs[0], runs[1]);
});
