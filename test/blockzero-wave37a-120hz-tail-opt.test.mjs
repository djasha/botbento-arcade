import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { loadavg } from "node:os";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createWorldView, lightRig } from "../src/games/blockzero/world.js";
import { art, webp } from "./blockzero-map-art.mjs";

// Use the shipped hierarchy and materials. Only image decoding needs a DOM.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name:"EXT_texture_webp", loadTexture:async () => new THREE.Texture() }));
async function model(id) {
  async function load(path) {
    const bytes = readFileSync(new URL(path, art));
    return (await loader.parseAsync(Uint8Array.from(bytes).buffer, "")).scene;
  }
  return { scene:await load("maps/" + id + "/world.glb"), props:await load("tex/" + id + ".glb"), sky:new THREE.Texture() };
}

for (const id of ["verdantnexus", "neorebirth"]) {
  test(id + " submits once in the opaque pass, never in a cascade or a lower tier", async () => {
    const { manifest } = mapWorld(id), source = await model(id), scene = new THREE.Scene();
    const lamps = source.scene.getObjectByName("glow");
    const original = lamps.onAfterRender;
    const camera = new THREE.PerspectiveCamera();
    let sent = 0;
    const gl = { flush() { sent++; } }, renderer = { getContext:() => gl };
    for (const tier of ["high", "ultra", "high"]) {
      const view = createWorldView({ scene, manifest, art:source, rig:lightRig(), high:true, tier });
      try {
        assert.ok(lamps.visible && !lamps.material.transparent && !lamps.frustumCulled);
        assert.equal(lamps.matrixAutoUpdate, false);
        const proxy = view.group.getObjectByName("shadow");
        assert.ok(view.sun.castShadow && proxy.castShadow);
        const matrix = lamps.matrixWorld.clone(), material = lamps.material, version = material.version;
        const before = view.glow.value;
        sent = 0;
        for (let i = 0; i < 120; i++) {
          view.update(1/120, camera, 1080);
          scene.updateMatrixWorld();
          for (let cascade = 0; cascade < 2; cascade++) {
            proxy.onAfterShadow(renderer);
            lamps.onAfterShadow(renderer);
          }
          assert.equal(sent, i);
          lamps.onAfterRender(renderer);
          assert.equal(sent, i + 1);
        }
        assert.notEqual(view.glow.value, before);
        assert.ok(matrix.equals(lamps.matrixWorld));
        assert.equal(lamps.material, material);
        assert.equal(material.version, version);
        assert.ok(lamps.visible && proxy.castShadow);
        for (const next of ["medium", "low", "auto"]) {
          view.setTier(next);
          assert.equal(lamps.onAfterRender, original);
        }
        view.setTier(tier);
        view.setTier(tier);
        lamps.onAfterRender(renderer);
        assert.equal(sent, 121);
      } finally { view.dispose(); }
      assert.equal(lamps.onAfterRender, original);
      assert.equal(Object.hasOwn(lamps, "onAfterRender"), false);
      assert.equal(source.scene.parent, null);
      assert.equal(view.group.parent, null);
    }
  });
}

test("other maps and callbacks owned by other code survive configuration and teardown", async () => {
  for (const id of ["spiredistrict", "verdantnexus", "neorebirth"]) {
    const source = await model(id), lamps = source.scene.getObjectByName("glow");
    if (id === "verdantnexus") lamps.onAfterRender = () => {};
    const original = lamps.onAfterRender;
    const view = createWorldView({ scene:new THREE.Scene(), manifest:mapWorld(id).manifest,
      art:source, rig:lightRig(), high:true });
    assert.equal(lamps.onAfterRender === original, id !== "neorebirth");
    view.setTier("ultra");
    assert.equal(lamps.onAfterRender === original, id !== "neorebirth");
    const replacement = lamps.onAfterRender = () => {};
    view.setTier("low");
    view.setTier("high");
    view.dispose();
    assert.equal(lamps.onAfterRender, replacement);
  }
});

test("all three Ultra proofs retain the native 1080p buffer", () => {
  const gallery = new URL("../docs/performance/blockzero-wave37a/", import.meta.url);
  for (const id of ["verdantnexus", "neorebirth", "spiredistrict"]) {
    const bytes = readFileSync(new URL("rtx5050-" + id + "-ultra.webp", gallery));
    assert.deepEqual(webp(bytes), [1920,1080], id);
  }
});

// Compare raw pixels before WebP encoding. Both submissions use the same
// simulation tick, operators, rain, wind, film grain and streamed assets.
async function compare({ map, view }) {
  const live = document.querySelector(".stage").blockzero;
  Object.defineProperty(live, "playing", { get:() => false });
  await live.start({ map, mode:"resurgence" });
  const t = live.theatre, r = t.renderer, gl = r.getContext(), frame = live.frame;
  const device = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!device.includes("RTX 5050") || t.world.id !== map || live.match.list.length !== 48) throw Error(device);
  live.frame = () => frame(0);
  const render = t.render;
  t.render = (dt, options) => render(dt, { ...options, place(camera) {
    camera.position.fromArray(view);
    camera.lookAt(view[3], view[4], view[5]);
    camera.fov = view[6];
  } });
  await t.map.details.start();
  await new Promise(resolve => setTimeout(resolve, 950));
  if (gl.drawingBufferWidth !== 1920 || gl.drawingBufferHeight !== 1080 || !r.shadowMap.enabled ||
      !t.weather.mesh.visible || t.post.levels !== 4) throw Error("Unexpected rendering configuration");
  const lamps = t.map.group.getObjectByName("glow"), submit = lamps.onAfterRender;
  if (!Object.hasOwn(lamps, "onAfterRender")) throw Error("Missing early submission");
  const flush = gl.flush;
  let submissions = 0;
  gl.flush = function() { submissions++; flush.call(this); };
  const a = new Uint8Array(1920*1080*4), b = new Uint8Array(a.length);
  function read(bytes) {
    submissions = 0;
    t.post();
    gl.readPixels(0, 0, 1920, 1080, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    if (gl.isContextLost() || gl.getError()) throw Error("WebGL failure");
    return [r.info.memory.geometries, r.info.memory.textures, r.info.programs.length];
  }
  const samples = [];
  for (let tick = 1; tick <= 120; tick++) {
    frame(1/120);
    if (tick % 40) continue;
    const current = read(a);
    const count = submissions;
    delete lamps.onAfterRender;
    let reference;
    try { reference = read(b); } finally { lamps.onAfterRender = submit; }
    let pixels = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3]) pixels++;
    }
    samples.push({ tick, pixels, extraFlushes:count - submissions, current, reference });
  }
  return samples;
}

const site = process.env.BZ_WAVE37A_SITE;
test("RTX 5050 keeps identical 1080p Resurgence frames and residency with early submission", {
  skip: !site, timeout:180000,
}, async t => {
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const views = {
    verdantnexus:[-3.8,1.26,-2, 0,2.9,12, 50],
    neorebirth:[-30.3,10.68,59, -16,6.4,29, 64],
  };
  for (const graphics of ["high", "ultra"]) for (const [map, view] of Object.entries(views)) {
    const device = execFileSync("nvidia-smi", ["--query-gpu=name,driver_version","--format=csv,noheader"], { encoding:"utf8" });
    assert.match(device, /RTX 5050/);
    const browser = await chromium.launch({
      executablePath:process.env.CHROME_BIN,
      args:["--enable-gpu","--ignore-gpu-blocklist","--disable-software-rasterizer","--disable-frame-rate-limit",
        "--disable-gpu-vsync","--use-gl=angle","--use-angle=gl-egl"],
      env:{ ...process.env, __NV_PRIME_RENDER_OFFLOAD:"1", __GLX_VENDOR_LIBRARY_NAME:"nvidia",
        __EGL_VENDOR_LIBRARY_FILENAMES:"/usr/share/glvnd/egl_vendor.d/10_nvidia.json" },
    });
    try {
      const load = loadavg();
      const page = await browser.newPage({ viewport:{ width:1920, height:1080 }, deviceScaleFactor:1 });
      await page.addInitScript(graphics => {
        let seed = 271;
        Math.random = () => ((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
        localStorage.setItem("blockzero.profile.v1", JSON.stringify({ name:"Wave 37", stats:{ matches:72 },
          settings:{ graphics, scale:1, aa:"smaa", motion:true, shadows:true, bloom:true, master:0 } }));
      }, graphics);
      await page.goto(new URL("?game=blockzero", site).href);
      await page.waitForFunction(() => {
        const stage = document.querySelector(".stage");
        return stage?.dataset.live === "lobby" && !stage.dataset.hero;
      });
      const samples = await page.evaluate(compare, { map, view });
      t.diagnostic(JSON.stringify({ map, graphics, device:device.trim(), load, samples }));
      assert.equal(samples.length, 3);
      for (const sample of samples) {
        assert.equal(sample.extraFlushes, 1);
        assert.equal(sample.pixels, 0);
        assert.deepEqual(sample.current, sample.reference);
      }
    } finally { await browser.close(); }
  }
});
