import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { detailQueue } from "../src/art.js";
import { harborShip } from "../src/games/blockzero/harbor-ship.js";

const read = path => readFileSync(new URL("../public/blockzero/" + path, import.meta.url));
const gallery = new URL("../docs/performance/blockzero-wave22b/", import.meta.url);
const views = {
  verdantnexus: [-65.35, 2.65, 219.8, -40, 9.05, 289.4, 20.9],
  neorebirth: [18, 1.8, 68.8, 11.2, 5.9, 102, 46],
  coastalmeridian: [-13.5, 1.85, 33.8, -9.7, 8.3, 68, 44],
};

// Use the production decoder. Node lacks ImageBitmap, so check the embedded
// image headers independently and give the loader disposable texture handles.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
async function model(path = "tex/sunny.glb") {
  const { scene } = await loader.parseAsync(new Uint8Array(read(path)).buffer, "");
  scene.updateMatrixWorld(true);
  return scene;
}
function webp(bytes) {
  assert.equal(bytes.toString("ascii", 0, 4) + bytes.toString("ascii", 8, 12), "RIFFWEBP");
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  const format = bytes.toString("ascii", 12, 16);
  if (format === "VP8L") return [0, 14].map(shift => ((bytes.readUInt32LE(21) >>> shift) & 16383) + 1);
  if (format === "VP8X") return [24, 27].map(at => bytes.readUIntLE(at, 3) + 1);
  assert.equal(format, "VP8 ");
  return [26, 28].map(at => bytes.readUInt16LE(at) & 16383);
}

test("the credited, upright Sunny loads with meshopt, WebP, brass and lanterns within budget", async t => {
  const bytes = read("tex/sunny.glb"), end = 20 + bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, end));
  assert.ok(bytes.length <= 450000 && doc.meshes.length <= 3);
  for (const ext of ["EXT_meshopt_compression", "EXT_texture_webp"]) assert.ok(doc.extensionsRequired.includes(ext));
  const { extras } = doc.nodes[doc.scenes[doc.scene ?? 0].nodes[0]];
  assert.equal(extras.license, "CC-BY-4.0");
  assert.match(extras.author, /hobianimasi/);
  assert.equal(extras.source, "https://sketchfab.com/3d-models/thusand-sunny-be2b9a66969a4dc694c7cc1628d64009");
  for (const image of doc.images) {
    const view = doc.bufferViews[image.bufferView], start = end + 8 + (view.byteOffset ?? 0);
    assert.ok(webp(bytes.subarray(start, start + view.byteLength)).every(n => n >= 512 && n <= 1024));
  }
  const root = await model(), meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const faces = meshes.reduce((n, o) => n + o.geometry.index.count / 3, 0);
  assert.ok(faces > 0 && faces <= 18000 && meshes.length <= 3);
  assert.ok(meshes.some(({ material: m }) => m.map && m.roughnessMap && m.metalnessMap));
  assert.ok(meshes.some(({ material: m }) => m.emissive.r > m.emissive.b && m.emissiveIntensity > 1));
  const b = new THREE.Box3().setFromObject(root, true);
  assert.ok(b.min.y < -1 && b.min.y > -4 && b.max.y > 15);
  assert.ok(b.max.z - b.min.z >= 24 && b.max.z - b.min.z <= 28);
  t.diagnostic(`${bytes.length} bytes, ${meshes.length} primitives, ${faces} triangles`);
});

function online(t) {
  globalThis.window = {};
  globalThis.document = { querySelector: () => null };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
}
function stage(id, tier, load = model) {
  const group = new THREE.Group(), details = detailQueue(resolve => resolve());
  const controller = harborShip({ id, tier, group, details, load, sun: { visible: false } });
  return { group, details, controller };
}

// Check triangles, not whole mountain or building batches whose AABBs can
// span the island even when every individual face is far from the mooring.
function clearOf(box, mesh) {
  if (!box.intersectsBox(new THREE.Box3().setFromObject(mesh))) return;
  const { index, attributes } = mesh.geometry, tri = new THREE.Triangle();
  const corners = [tri.a, tri.b, tri.c];
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++)
      corners[j].fromBufferAttribute(attributes.position, index.getX(i+j)).applyMatrix4(mesh.matrixWorld);
    assert.ok(!box.intersectsTriangle(tri), "ship intersects " + mesh.name);
  }
}

for (const [id, view] of Object.entries(views)) test(id + " floats in open water through the full swell", async t => {
  online(t);
  const { controller, group, details } = stage(id, "high");
  await details.start();
  const root = group.getObjectByName("Thousand Sunny"), box = new THREE.Box3();
  const world = await model("maps/" + id + "/world.glb");
  const sea = world.getObjectByName(id === "neorebirth" ? "ocean" : "sea");
  const manifest = JSON.parse(read("maps/" + id + "/manifest.json"));
  assert.equal(root.position.y, sea.position.y);
  for (const pitch of [-.018, 0, .018]) for (const roll of [-.026, 0, .026]) {
    root.rotation.x = pitch;
    root.rotation.z = roll;
    box.expandByObject(root, true);
  }
  box.min.y -= .18;
  box.max.y += .18;
  assert.ok(box.min.z > (manifest.bounds?.[1][2] ?? manifest.size[1]/2), "outside play");
  for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
    assert.ok(ray.intersectObject(sea).length, "water under the entire hull");
  }
  world.add(await model("tex/" + id + ".glb"));
  if (id === "neorebirth") world.add(await model("tex/neorebirth-detail.glb"));
  world.traverse(o => { if (o.isMesh && o !== sea) clearOf(box, o); });

  // The proof cameras must see the ship before hitting any scenery.
  controller.tick(.24);
  const camera = new THREE.PerspectiveCamera(view[6], 16/9, .05, 900);
  camera.position.fromArray(view);
  camera.lookAt(...view.slice(3, 6));
  camera.updateMatrixWorld();
  group.updateMatrixWorld();
  const sight = new THREE.Raycaster();
  for (const y of [-.5, .1]) {
    sight.setFromCamera({ x: 0, y }, camera);
    const hit = sight.intersectObject(root)[0], obstacle = sight.intersectObject(world)[0];
    assert.ok(hit && (!obstacle || hit.distance < obstacle.distance));
  }
  assert.deepEqual(webp(readFileSync(new URL(id + "-sunny-harbor.webp", gallery))), [1920, 1080]);
  controller.dispose();
  assert.equal(group.children.length, 0);
});

test("only the three ocean maps at Medium, High and Ultra stream after first draw", async t => {
  let requests = 0;
  const load = async () => { requests++; return new THREE.Group(); };
  const mount = (id, tier) => stage(id, tier, load);
  assert.equal(mount("neorebirth", "high").controller, null);
  online(t);
  document.querySelector = () => ({ content: "connect-src 'none'" });
  assert.equal(mount("neorebirth", "ultra").controller, null);
  document.querySelector = () => null;
  for (const id of ["depot", "neonquay", "skydeck", "testsite"]) assert.equal(mount(id, "high").controller, null);
  for (const tier of ["auto", "low", "medium", "high", "ultra"]) {
    const { details, group, controller } = mount("coastalmeridian", tier);
    assert.equal(group.children.length, 0);
    const before = requests;
    await details.start();
    assert.equal(requests - before, Number(["medium", "high", "ultra"].includes(tier)));
    controller.configure("low");
    assert.equal(group.children.length, 0);
    controller.dispose();
  }
  assert.equal(requests, 3);
});

test("late and mounted ships release every owned resource exactly once", async t => {
  online(t);
  for (const late of [true, false]) {
    const root = await model(), pending = Promise.withResolvers();
    const { group, details, controller } = stage("neorebirth", "high", () => pending.promise);
    const started = details.start();
    if (late) controller.dispose();
    const counts = new Map();
    function track(resource) {
      if (counts.has(resource)) return;
      counts.set(resource, 0);
      resource.addEventListener("dispose", () => counts.set(resource, counts.get(resource) + 1));
    }
    function watch(o) {
      if (!o.isMesh) return;
      track(o.geometry);
      track(o.material);
      for (const texture of Object.values(o.material)) if (texture?.isTexture) track(texture);
    }
    root.traverse(watch);
    pending.resolve(root);
    await started;
    assert.equal(group.children.includes(root), !late);
    group.traverse(watch);
    controller.dispose();
    controller.dispose();
    assert.equal(group.children.length, 0);
    for (const count of counts.values()) assert.equal(count, 1);
  }
});

test("bobbing stays bounded, honors reduced motion and allocates 0 B/frame", async t => {
  online(t);
  const { group, details, controller } = stage("verdantnexus", "medium");
  await details.start();
  const root = group.getObjectByName("Thousand Sunny"), y = root.position.y, yaw = root.rotation.y;
  let heave = 0, pitch = 0, roll = 0;
  for (let i = 0; i < 6000; i++) {
    controller.tick(i/60, 1);
    heave = Math.max(heave, Math.abs(root.position.y - y));
    pitch = Math.max(pitch, Math.abs(root.rotation.x));
    roll = Math.max(roll, Math.abs(root.rotation.z));
  }
  assert.deepEqual([heave, pitch, roll].map(x => Math.round(x*10000)), [1800, 180, 260]);
  controller.tick(23, 0);
  assert.equal(root.position.y, y);
  assert.deepEqual(root.rotation.toArray().slice(0, 3).map(x => x || 0), [0, yaw, 0]);
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc");
  function batch() { for (let i = 0; i < 100000; i++) controller.tick(i/60, 1); }
  batch();
  let least = Infinity;
  for (let i = 0; i < 8 && least >= .5; i++) {
    gc();
    const before = process.memoryUsage().heapUsed;
    batch();
    least = Math.min(least, (process.memoryUsage().heapUsed - before) / 100000);
  }
  t.diagnostic(least.toFixed(4) + " bytes per tick including heap sampling");
  assert.ok(least >= 0 && least < .5);
  controller.dispose();
});

// Optional proof refresh with workstation Playwright. Serve all resources
// directly from the checkout, including the mesh decoder worker.
if (process.env.BZ_WAVE22B_CAPTURE === "1") test("render all three High harbors in SwiftShader", { timeout: 420000 }, async t => {
  const { homedir } = await import("node:os");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const scratch = homedir() + "/.cache/botbento-scratch/wave22b";
  mkdirSync(scratch, { recursive: true });
  mkdirSync(gallery, { recursive: true });
  process.env.TMPDIR = scratch;
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const { build } = await import("vite");
  const entry = `
    import * as T from "three";
    import { mapWorld } from "/src/games/blockzero/maps/registry.js";
    import { createTheatre } from "/src/games/blockzero/theatre.js";
    import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
    import { createMatch } from "/src/games/blockzero/sim.js";
    import * as lighting from "/src/games/blockzero/quality.js";
    window.capture = async ([id, view]) => {
      const renderer = new T.WebGLRenderer({ powerPreference: "low-power" });
      const gl = renderer.getContext();
      const device = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
      if (!device.includes("SwiftShader")) throw Error(device);
      document.body.appendChild(renderer.domElement);
      renderer.setSize(1920, 1080);
      renderer.shadowMap.type = T.PCFShadowMap;
      setArtBudget("high");
      const world = mapWorld(id), art = await loadMapArt(id, world.manifest);
      const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera(62, 16/9, .05, 900), renderer, setDraw() {} };
      const theatre = createTheatre({ stage, world, art, lighting, high: true,
        settings: { graphics: "high", aa: "smaa", shadows: true, bloom: true } });
      const match = createMatch({ world, mode: "tdm", size: 2 });
      for (const p of match.list) p.alive = false;
      theatre.attach(match, -1);
      theatre.post.resize();
      await theatre.map.details.start();
      const ship = stage.scene.getObjectByName("Thousand Sunny");
      const drawn = new Set();
      ship.traverse(o => { if (o.isMesh) o.onAfterRender = () => drawn.add(o); });
      for (let i = 0; i < 2; i++) {
        theatre.capture();
        theatre.render(.12, { mode: "menu", place(camera) {
          camera.position.fromArray(view);
          camera.fov = view[6];
          camera.lookAt(...view.slice(3, 6));
        } });
        theatre.hands.scene.visible = false;
        theatre.post();
      }
      if (drawn.size !== 2 || gl.getError() !== gl.NO_ERROR) throw Error("Incomplete ship on " + id);
      const frame = renderer.domElement.toDataURL("image/webp", .955);
      theatre.configure({ graphics: "low" });
      if (ship.parent) throw Error("Ship still attached on Low");
      theatre.dispose();
      theatre.post.dispose();
      renderer.dispose();
      return { device, frame };
    };`;
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave22b"' },
    plugins: [{ name: "proof", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.CHROMIUM,
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  for (const [id, view] of Object.entries(views)) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.stack));
    page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID/.test(m.text())) errors.push(m.text()); });
    page.on("requestfailed", r => errors.push(r.url()));
    page.on("response", r => { if (!r.ok()) errors.push(r.status() + " " + r.url()); });
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public" + path });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => typeof window.capture === "function");
    const { device, frame } = await page.evaluate(args => window.capture(args), [id, view]);
    assert.deepEqual(errors, []);
    const bytes = Buffer.from(frame.split(",")[1], "base64");
    assert.deepEqual(webp(bytes), [1920, 1080]);
    writeFileSync(new URL(id + "-sunny-harbor.webp", gallery), bytes);
    t.diagnostic(id + " " + device);
    await page.close();
  }
});
