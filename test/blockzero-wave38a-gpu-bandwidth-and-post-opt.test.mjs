import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { N8AOPostPass } from "n8ao";
import { createPost, msaaSamples } from "../src/games/blockzero/post.js";
import { ambientOcclusion, detailLighting } from "../src/games/blockzero/quality.js";
import { webp } from "./blockzero-map-art.mjs";

// Samples ----------------------------------------------------------------------
test("implicit MSAA takes two samples, MSAA by name four, everything else none", () => {
  for (const graphics of ["auto", "medium", undefined]) for (const aa of ["auto", true, null, undefined]) {
    assert.equal(msaaSamples({ graphics, aa }, true, 8), 2, graphics + " " + aa);
    assert.equal(msaaSamples({ graphics, aa }, true, 4) * 2, msaaSamples({ graphics, aa: "msaa" }, true, 4), "half of four");
  }
  for (const graphics of ["low", "medium", "auto", "high", "ultra"]) for (const high of [true, false]) {
    assert.equal(msaaSamples({ graphics, aa: "msaa" }, high, 8), 4);
    for (const aa of ["smaa", "off", false]) assert.equal(msaaSamples({ graphics, aa }, high, 8), 0, graphics + " " + aa);
  }
  for (const graphics of ["high", "ultra"]) for (const aa of ["auto", true, null, undefined]) assert.equal(msaaSamples({ graphics, aa }, true, 8), 0);
  assert.equal(msaaSamples({ graphics: "low" }, false, 8), 0); assert.equal(msaaSamples({ graphics: "medium" }, false, 8), 0);
  for (const aa of ["auto", "msaa"]) for (const most of [0, 1]) assert.equal(msaaSamples({ graphics: "auto", aa }, true, most), most);
  assert.equal(msaaSamples({ graphics: "auto", aa: "msaa" }, true, 2), 2);
});

// The pipeline without a GPU ---------------------------------------------------
function pipeline(t, settings, { high = true, glass = true } = {}) {
  for (const [key, value] of Object.entries({ window: { devicePixelRatio: 1 }, Image: class {} })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    globalThis[key] = value;
    t.after(() => { if (saved) Object.defineProperty(globalThis, key, saved); else delete globalThis[key]; });
  }
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 16 / 9, .05, 900), hands = new THREE.Scene();
  if (glass) world.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true })));
  const targets = new Set(), materials = new Set(), freed = [], size = [1920, 1080];
  const watch = (set, o) => { if (o && !set.has(o)) { set.add(o); o.addEventListener("dispose", () => freed.push(o)); } };
  const renderer = {
    info: { autoReset: true, reset() {} }, shadowMap: {}, xr: { enabled: false }, capabilities: { maxSamples: 4 }, extensions: { has: () => true },
    domElement: { clientWidth: 1920, clientHeight: 1080 }, getContext() {}, getDrawingBufferSize: v => v.set(...size), compile() {}, watching: true,
    getRenderTarget() { return this.to; }, setRenderTarget(to) { this.to = to; if (this.watching) watch(targets, to); }, clear() {}, clearDepth() {},
    render(scene) { if (this.watching && scene !== world && scene !== hands) watch(materials, scene.material ?? scene.children[0].material); },
  };
  const lighting = settings.graphics === "ultra" ? { ambientOcclusion } : undefined;
  const post = createPost({ renderer, camera, settings, high, lighting, scenes: { world, hands, handsCamera: camera } });
  return { post, renderer, world, camera, targets, materials, freed, size };
}
/** Counts the calls of a method while `run` is at work. */
function counted(owner, name, run) {
  const real = owner[name]; let calls = 0;
  owner[name] = function (...args) { calls++; return real.apply(this, args); };
  try { run(); } finally { owner[name] = real; }
  return calls;
}

const presets = [{ graphics: "auto", aa: "auto", bloom: true }, { graphics: "auto", aa: "auto", bloom: false }, { graphics: "medium", bloom: true }, { graphics: "auto", aa: "msaa", bloom: true }, { graphics: "high", aa: "auto", bloom: true }, { graphics: "ultra", aa: "auto", bloom: true }];
for (const settings of presets) test(["a resize to the same pixels touches nothing, a real one reaches every target:", ...Object.values(settings)].join(" "), t => {
  const { post, targets, materials, freed, size } = pipeline(t, settings), { graphics } = settings, high = graphics === "high", ultra = graphics === "ultra";
  post();
  assert.equal(post.target.samples, settings.aa === "msaa" ? 4 : high || ultra ? 0 : 2);
  assert.equal(post.target.resolveDepthBuffer, false, "the depth samples are never resolved"); assert.equal(post.target.depthBuffer, true);
  const count = targets.size, again = () => { for (let i = 0; i < 50; i++) { post.resize(1920, 1080); post(); } };
  let smaa, ao;
  const sized = counted(THREE.WebGLRenderTarget.prototype, "setSize", () => { smaa = counted(SMAAPass.prototype, "setSize", () => { ao = counted(N8AOPostPass.prototype, "setSize", again); }); });
  assert.deepEqual([sized, smaa, ao, freed.length], [0, 0, 0, 0]); assert.equal(targets.size, count);
  // Another CSS size on the same pixels, as after a move to a display of another density.
  post.resize(1280, 720); assert.deepEqual([post.width, post.height, freed.length], [1280, 720, 0]);
  size[0] = 1280; size[1] = 720;
  smaa = counted(SMAAPass.prototype, "setSize", () => { ao = counted(N8AOPostPass.prototype, "setSize", () => post.resize(1280, 720)); });
  assert.deepEqual([smaa, ao], [high || ultra ? 1 : 0, ultra ? 1 : 0]);
  assert.equal(new Set(freed).size, freed.length, "each freed once"); assert.equal(post.target.width, 1280);
  for (const target of targets) if (target) assert.ok([1280, 640, 320, 160, 80].includes(target.width), "left at " + target.width);
  assert.equal(post.uniforms.uAspect.value, 1280 / 720);
  post(); freed.length = 0;
  post.dispose();
  for (const target of targets) assert.ok(freed.includes(target), "a render target leaked");
  for (const material of materials) assert.ok(freed.includes(material), "a material leaked");
});

const collect = (() => { setFlagsFromString("--expose-gc"); return runInNewContext("gc"); })();
function heap(run) {
  for (let i = 0; i < 20000; i++) run();
  let least = Infinity;
  for (let k = 0; k < 8 && least > 16; k++) { collect(); const before = process.memoryUsage().heapUsed; for (let i = 0; i < 2000; i++) run(); least = Math.min(least, (process.memoryUsage().heapUsed - before) / 2000); }
  return least;
}
// Ultra is left out: N8AO itself copies a few matrices per frame, inside the package.
test("a frame of post and of both shadow cascades leaves nothing for the collector", t => {
  for (const settings of presets.slice(0, 5)) for (const speed of [0, 1]) {
    const { post, renderer } = pipeline(t, settings); renderer.watching = false; post.uniforms.uSpeed.value = speed;
    const bytes = heap(post); assert.ok(bytes < 16, Object.values(settings).join(" ") + " leaves " + bytes.toFixed(1) + " bytes");
    post.dispose();
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 16 / 9, .05, 900), group = new THREE.Group(), sun = new THREE.DirectionalLight();
  sun.castShadow = true; scene.add(group); group.add(sun);
  for (let i = 0; i < 40; i++) scene.add(new THREE.Group().add(new THREE.Mesh()));
  const detail = detailLighting(scene, camera, { group, sun, sunDir: new THREE.Vector3(1, 2, 1).normalize() }, false); t.after(() => detail.dispose());
  camera.updateMatrixWorld();
  const still = heap(() => detail.update()); assert.ok(still < 16, "at rest " + still.toFixed(1) + " bytes");
  const pose = camera.matrixWorld.elements; pose[12] = .05; const walk = heap(() => { pose[12] = -pose[12]; detail.update(); }); assert.ok(walk < 16, "walking " + walk.toFixed(1) + " bytes");
  // A view that moves already needs its shadows. The scene is only searched at rest.
  let asked = 0; Object.defineProperty(scene.children[1], "visible", { get() { asked++; return true; } });
  for (let i = 0; i < 20; i++) { camera.matrixWorld.elements[12] += .05; detail.update(); } assert.equal(asked, 0);
  detail.update(); assert.equal(asked, 1);
});

test("ambient occlusion never searches the scene for glass, whatever was there at the start", t => {
  for (const glass of [true, false]) {
    const { post, world, targets } = pipeline(t, { graphics: "ultra", aa: "auto", bloom: true }, { glass });
    post(); const count = targets.size;
    world.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true })));
    assert.equal(counted(world, "traverse", () => { for (let i = 0; i < 5; i++) post(); }), 0);
    assert.equal(targets.size, count, "no second and third scene for the glass"); post.dispose();
  }
});

// The real stage on SwiftShader --------------------------------------------------
// SwiftShader only knows four samples and rounds a request for two up to them, so its own Auto frame shows
// the picture of 4x. The Auto proof is resolved from two real samples instead: the scene drawn at the two
// standard sample positions of 2x MSAA and averaged in HDR, ahead of the bloom and the grade that ship.
// That also averages the shading inside a surface, which MSAA does not. The errors only count outlines.
const entry = `
import * as T from "three";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
import { createTheatre } from "/src/games/blockzero/theatre.js";
import { createPost } from "/src/games/blockzero/post.js";
import { loadMapArt, setArtBudget, prepareAssets } from "/src/games/blockzero/assets.js";
import { createMatch } from "/src/games/blockzero/sim.js";
import * as lighting from "/src/games/blockzero/quality.js";
const W = 1920, H = 1080;
const PATTERN = { one: [[0, 0]], two: [[.25, .25], [-.25, -.25]], truth: Array.from({ length: 16 }, (_, i) => [(i % 4 + .5) / 4 - .5, ((i >> 2) + .5) / 4 - .5]) };
function device(width, height) {
  const renderer = new T.WebGLRenderer({ powerPreference: "low-power" }), gl = renderer.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("SwiftShader")) throw Error(gpu);
  renderer.setSize(width, height); renderer.shadowMap.type = T.PCFShadowMap;
  return { renderer, gl };
}
window.shoot = async ({ id, view, graphics, compare }) => {
  let seed = 38;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  performance.now = () => 1000;
  const { renderer, gl } = device(W, H), storage = [], blits = new Set();
  const hook = (name, seen) => { const real = gl[name]; gl[name] = function (...a) { seen(a); return real.apply(this, a); }; };
  hook("renderbufferStorageMultisample", ([, samples, format, w, h]) => storage.push([samples, format, w, h]));
  hook("blitFramebuffer", a => blits.add(a[8]));
  const kinds = new Set(Object.getOwnPropertyNames(WebGL2RenderingContext.prototype).filter(n => /^(?:UNSIGNED_INT_|INT_)?SAMPLER_/.test(n)).map(n => gl[n]));
  let peak = 0;
  hook("useProgram", ([p]) => {
    if (!p || p.seen) return; p.seen = true; let units = 0;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const u = gl.getActiveUniform(p, i); if (kinds.has(u.type)) units += u.size; }
    peak = Math.max(peak, units);
  });
  document.body.appendChild(renderer.domElement);
  setArtBudget(graphics);
  const world = mapWorld(id), art = await loadMapArt(id, world.manifest);
  await prepareAssets();
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(view[6], W / H, .05, 900), stage = { scene, camera, renderer, setDraw() {} };
  const theatre = createTheatre({ stage, world, art, lighting: graphics === "high" ? lighting : null, high: true, settings: { graphics, aa: "auto", shadows: true, bloom: true } });
  const match = createMatch({ world, mode: "tdm", size: 2 }), { post } = theatre;
  for (const p of match.list) p.alive = false;
  theatre.attach(match, -1, [0, 1]); post.resize();
  await theatre.map.details.start(); await theatre.warm();
  const place = eye => { eye.position.fromArray(view); eye.lookAt(...view.slice(3, 6)); };
  const check = () => { const e = gl.getError(); if (e) throw Error("WebGL error " + e); };
  const frame = dt => { theatre.capture(); theatre.render(dt, { mode: "play", place }); theatre.hands.scene.visible = false; post(); check(); };
  frame(.12); frame(.12); for (let i = 0; i < 6; i++) frame(1 / 30);
  const calls = renderer.info.render.calls, pixels = () => { const out = new Uint8Array(W * H * 4); post(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out); check(); return out; };
  const picture = () => { post(); return renderer.domElement.toDataURL("image/webp", .955); };
  const held = storage.length, native = pixels();
  for (let i = 0; i < 5; i++) { post.resize(); post(); }
  const out = { calls, peak, samples: post.target.samples, rain: !!scene.getObjectByName("City rain")?.visible, depthBlits: [...blits].filter(m => m & gl.DEPTH_BUFFER_BIT).length, resized: storage.length - held,
    storage: storage.filter(s => s[2] === W && s[3] === H).map(s => s[0]), cascades: scene.getObjectsByProperty("isDirectionalLight", true).filter(l => l.visible && l.shadow.autoUpdate === false && l.shadow.mapSize.x === 1536).length };
  const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  // The picture with the resolved depth of before, which nobody reads.
  post.target.resolveDepthBuffer = true; post.target.dispose(); out.depthIsUnread = same(native, pixels());
  post.target.resolveDepthBuffer = false; post.target.dispose();
  if (!compare) out.image = picture();
  else {
    // Any number of samples per pixel, resolved like MSAA does: an average of linear HDR.
    const sum = new T.WebGLRenderTarget(W, H, { type: T.FloatType, depthBuffer: false }), one = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType });
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "uniform sampler2D t;uniform float k;void main(){gl_FragColor=texelFetch(t,ivec2(gl_FragCoord.xy),0)*k;}" }));
    quad.frustumCulled = false; const flat = new T.Scene().add(quad), eye = new T.Camera(), real = renderer.render;
    const sampled = (at, run) => {
      renderer.render = function (what, cam) {
        if (what !== scene) return real.call(this, what, cam);
        const to = renderer.getRenderTarget(), copy = (from, dest, k) => { quad.material.uniforms.t.value = from.texture; quad.material.uniforms.k.value = k; renderer.setRenderTarget(dest); real.call(this, flat, eye); };
        renderer.setRenderTarget(sum); renderer.clear();
        for (const [x, y] of at) { cam.setViewOffset(W, H, x, y, W, H); renderer.setRenderTarget(one); renderer.clear(); real.call(this, what, cam); copy(one, sum, 1 / at.length); }
        cam.clearViewOffset(); renderer.setRenderTarget(to); renderer.clear(); copy(sum, to, 1);
      };
      try { return run(); } finally { renderer.render = real; }
    };
    const truth = sampled(PATTERN.truth, pixels), none = sampled(PATTERN.one, pixels), two = sampled(PATTERN.two, pixels);
    // Root mean square error against sixteen samples, over the pixels multisampling changes: the outlines.
    const luma = (p, i) => .2126 * p[i] + .7152 * p[i + 1] + .0722 * p[i + 2], edges = [];
    for (let i = 0; i < truth.length; i += 4) if (Math.abs(luma(none, i) - luma(native, i)) > 12) edges.push(i);
    const error = p => Math.sqrt(edges.reduce((s, i) => s + (luma(p, i) - luma(truth, i)) ** 2, 0) / edges.length);
    Object.assign(out, { edges: edges.length, error: { none: error(none), two: error(two), four: error(native) } });
    out.image = sampled(PATTERN.two, picture);
    if (compare === "all") out.others = { none: sampled(PATTERN.one, picture), four: picture(), truth: sampled(PATTERN.truth, picture) };
    sum.dispose(); one.dispose(); quad.geometry.dispose(); quad.material.dispose(); check();
  }
  theatre.dispose(); post.dispose(); renderer.dispose(); renderer.forceContextLoss();
  return out;
};
// What the pipeline alone makes and frees, for every preset in turn on one context.
window.leaks = () => {
  const { renderer, gl } = device(640, 360), alive = new Map();
  for (const kind of ["Texture", "Framebuffer", "Renderbuffer", "Buffer", "VertexArray"]) {
    const make = gl["create" + kind], free = gl["delete" + kind]; alive.set(kind, 0);
    gl["create" + kind] = function () { alive.set(kind, alive.get(kind) + 1); return make.call(this); };
    gl["delete" + kind] = function (o) { if (o) alive.set(kind, alive.get(kind) - 1); return free.call(this, o); };
  }
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 16 / 9, .05, 900), box = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xff8040 }));
  box.position.z = -3; scene.add(box); camera.updateMatrixWorld();
  const state = () => JSON.stringify([...alive, ["Program", renderer.info.programs.length]]), rows = {};
  for (const graphics of ["auto", "high", "ultra"]) {
    const visit = () => {
      const post = createPost({ renderer, camera, high: true, settings: { graphics, aa: "auto", bloom: true }, lighting: graphics === "ultra" ? lighting : undefined, scenes: { world: scene, hands: { visible: false } } });
      post(); renderer.setSize(320, 180); post.resize(); post(); renderer.setSize(640, 360); post.resize(); post();
      const busy = state(); post.dispose(); return busy;
    };
    visit(); const rest = state(), busy = visit(); visit(); rows[graphics] = { rest, busy, after: state() };
  }
  const error = gl.getError(); renderer.dispose(); renderer.forceContextLoss(); return { rows, error };
};`;

const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const gallery = new URL("../docs/performance/blockzero-wave38a/", import.meta.url);
// BZ_WAVE38A_CAPTURE=1 writes the two proofs. A directory also takes the frames they are compared with.
const capture = process.env.BZ_WAVE38A_CAPTURE;

async function browser(t, errors) {
  const { build } = await import("vite");
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave38a"' },
    plugins: [{ name: "wave38a", resolveId: k => k === "proof" ? "\0proof" : null, load: k => k === "\0proof" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022", rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } },
  });
  const files = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><script type="module" src="/proof.js"></script>');
    if (files.has(path)) return res.writeHead(200, { "content-type": "text/javascript" }).end(files.get(path));
    if (path.startsWith("/blockzero/") && existsSync("public" + path)) return res.end(readFileSync("public" + path));
    res.writeHead(404).end();
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const scratch = join(homedir(), ".cache", "botbento-scratch"); mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, "bz-38a-"));
  const child = spawn(chrome, ["--headless=new", "--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan",
    "--no-sandbox", "--disable-dev-shm-usage", "--no-first-run", "--mute-audio", "--disable-background-networking", "--window-size=1920,1080", "--remote-debugging-port=0", "--user-data-dir=" + dir, "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, TMPDIR: dir, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" } });
  let socket, id = 0, stderr = "";
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-1500); });
  const exited = new Promise(done => child.once("exit", done)), pending = new Map();
  const send = (method, params = {}) => { const job = Promise.withResolvers(); pending.set(++id, job); socket.send(JSON.stringify({ id, method, params })); return job.promise; };
  t.after(async () => {
    if (socket?.readyState === WebSocket.OPEN) { send("Browser.close").catch(() => {}); await Promise.race([exited, delay(5000, null, { ref: false })]); }
    if (child.exitCode === null && !child.signalCode) { child.kill(); await exited; }
    socket?.close(); server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  });
  const portFile = join(dir, "DevToolsActivePort");
  for (let i = 0; i < 400 && child.exitCode === null && !child.signalCode && !existsSync(portFile); i++) await delay(75);
  assert.ok(existsSync(portFile), "Chrome failed to start. " + stderr);
  const tabs = await (await fetch("http://127.0.0.1:" + readFileSync(portFile, "utf8").split("\n")[0] + "/json/list")).json();
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data), job = pending.get(m.id), p = m.params;
    if (m.method === "Runtime.exceptionThrown") errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && p.type === "error") errors.push(p.args.map(a => a.value ?? a.description).join(" "));
    if (m.method === "Log.entryAdded" && (p.entry.level === "error" || /GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(p.entry.text))) errors.push(p.entry.text);
    if (m.method === "Network.responseReceived" && p.response.status >= 400) errors.push(p.response.status + " " + p.response.url);
    if (job) { pending.delete(m.id); m.error ? job.reject(Error(m.error.message)) : job.resolve(m.result); }
  };
  await send("Runtime.enable"); await send("Network.enable"); await send("Log.enable");
  async function run(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  let visit = 0;
  /** A fresh page for every picture. */
  return async expression => {
    const url = "http://127.0.0.1:" + server.address().port + "/?visit=" + ++visit;
    await send("Page.navigate", { url });
    for (let i = 0; i < 200; i++) { await delay(50); if (await run(`location.href===${JSON.stringify(url)} && !!window.leaks`).catch(() => false)) break; }
    return run(expression);
  };
}

const street = [-17.84, 1.57, 2.49, -4.16, 4.26, -2.06, 62], frost = [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76];
const scenes = [
  { name: "auto-2x-msaa-neonquay", id: "neonquay", graphics: "auto", view: street, compare: capture && capture !== "1" ? "all" : true },
  { name: "high-smaa-verdantnexus", id: "verdantnexus", graphics: "high", view: [-3.8, 1.26, -2, 0, 2.9, 12, 50] },
  { id: "froststation", graphics: "auto", view: frost },
  { id: "froststation", graphics: "high", view: frost },
];
test("SwiftShader 1080p: Auto asks for two samples, High keeps SMAA and its cascades, and both stay clean", { skip: !chrome, timeout: 900000 }, async t => {
  const errors = [], visit = await browser(t, errors);
  for (const { name, ...scene } of scenes) {
    const label = scene.id + " " + scene.graphics, { image, others, ...result } = await visit(`shoot(${JSON.stringify(scene)})`), auto = scene.graphics === "auto";
    t.diagnostic(label + " " + JSON.stringify(result));
    assert.deepEqual(errors, [], label);
    assert.equal(result.samples, auto ? 2 : 0, label); assert.deepEqual(result.storage, auto ? [2, 2] : [], label + ": colour and depth at full size");
    assert.equal(result.depthBlits, 0, label + ": only colour is resolved"); assert.ok(result.depthIsUnread, label + ": the same bytes with a resolved depth");
    assert.equal(result.resized, 0, label + ": five resizes to the same pixels");
    assert.equal(result.cascades, auto ? 0 : 2, label + ": cascades");
    assert.ok(result.peak > 0 && result.peak <= 15, label + ": " + result.peak + " samplers");
    if (scene.id === "froststation") assert.ok(result.calls > 0 && result.calls <= 65, label + ": " + result.calls + " draws");
    if (result.error) assert.ok(result.edges > 1000 && result.error.two < result.error.none * .65, "two samples calm the outlines: " + JSON.stringify(result.error));
    if (!capture || !name) continue;
    const save = (to, url) => writeFileSync(to, Buffer.from(url.split(",")[1], "base64"));
    mkdirSync(gallery, { recursive: true }); save(new URL(name + ".webp", gallery), image);
    for (const [key, url] of Object.entries(others ?? {})) save(join(capture, key + ".webp"), url);
  }
});

test("SwiftShader: nothing the pipeline puts on the GPU outlives it", { skip: !chrome, timeout: 120000 }, async t => {
  const errors = [], visit = await browser(t, errors), { rows, error } = await visit("leaks()");
  assert.deepEqual(errors, []); assert.equal(error, 0);
  for (const [graphics, { rest, busy, after }] of Object.entries(rows)) { t.diagnostic(graphics + " in use " + busy + ", at rest " + rest); assert.notEqual(busy, rest); assert.equal(after, rest, graphics + " leaks"); }
});

test("both proofs are 1920 by 1080 WebP frames", () => {
  for (const { name } of scenes) if (name) assert.deepEqual(webp(readFileSync(new URL(name + ".webp", gallery))), [1920, 1080], name);
});
