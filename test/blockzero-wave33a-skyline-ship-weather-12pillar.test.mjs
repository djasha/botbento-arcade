import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { detailQueue } from "../src/art.js";
import { harborShip } from "../src/games/blockzero/harbor-ship.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { addSkyline } from "../src/games/blockzero/skyline.js";
import { createWeather } from "../src/games/blockzero/weather.js";
import { webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave33a/", import.meta.url);
const capture = process.env.BZ_WAVE33A_CAPTURE === "1";

// `calls` was measured with this same test on e0ce11b, before the wave. The
// generated towers of skyline.js stand on Skydeck alone (world.js, addVista):
// Spire District has its own modelled skyline, so it cannot show this shader.
const scenes = {
  skydeck: { proof: "skyline-skydeck-haze", view: [-20, 7, -16, 40, 11, 6, 58], calls: 40, needs: ["City"] },
  verdantnexus: { proof: "sunny-verdantnexus-sails", view: [-2, 3, 266, -38, 8, 289, 38], calls: 38, medium: 36, needs: ["Thousand Sunny", "City rain"] },
  neonquay: { proof: "rain-neonquay-ripples", view: [-17.84, 1.57, 2.49, -12, .4, .6, 54], calls: 47, needs: ["City rain"] },
  froststation: { view: [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76], calls: 58, needs: [] },
};

const samplers = source => (source.match(/uniform\s+(?:highp\s+|lowp\s+)?sampler\w+\s+[^;]+;/g) ?? [])
  .reduce((n, line) => n + line.split(",").length, 0);
function sound(source, label) {
  assert.doesNotMatch(source, /\b(?:undefined|NaN)\b|\[object /, label);
  for (const [open, close] of ["()", "{}"]) assert.equal(source.split(open).length, source.split(close).length, label + " " + open + close);
}

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc"), count = 100000;
function bytesPerFrame(batch) {
  batch(); batch();
  let least = Infinity;
  for (let i = 0; i < 10 && least >= .5; i++) {
    gc();
    const before = process.memoryUsage().heapUsed;
    batch();
    least = Math.min(least, (process.memoryUsage().heapUsed - before) / count);
  }
  return least;
}

function skyline() {
  const group = new THREE.Group(), sun = new THREE.Vector3(.68, .34, .65).normalize(), clock = { value: 0 };
  const maps = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()];
  const release = addSkyline(group, maps, sun, clock);
  return { group, sun, clock, maps, release, city: group.children[0] };
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
const sunny = readFileSync(new URL("../public/blockzero/tex/sunny.glb", import.meta.url));
const load = async () => (await loader.parseAsync(new Uint8Array(sunny).buffer, "")).scene;
async function moored(t, id, sun) {
  globalThis.window = {};
  globalThis.document = { querySelector: () => null };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const group = new THREE.Group(), details = detailQueue(resolve => resolve());
  const controller = harborShip({ id, tier: "high", group, details, load, sun });
  await details.start();
  const root = group.getObjectByName("Thousand Sunny"), meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  return { controller, group, root, hull: meshes.find(o => o.material.map), lamps: meshes.find(o => !o.material.map) };
}
function arenaSun(id, visible) {
  const { manifest } = mapWorld(id), sun = new THREE.DirectionalLight(new THREE.Color(...manifest.sun.color), manifest.sun.intensity);
  sun.position.set(5, 0, 9).addScaledVector(new THREE.Vector3(...manifest.sun.dir).normalize(), 70);
  sun.target.position.set(5, 0, 9);
  sun.visible = visible;
  return sun;
}
function compile(material) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test("the skyline keeps its one draw and every tower, and gains depth haze, glass and hot beacons", () => {
  const { group, city, sun, clock, maps, release } = skyline(), m = city.material, { vertexShader: v, fragmentShader: f } = m;
  assert.deepEqual(group.children, [city]);
  // The same boxes in the same places as origin/main.
  assert.equal(city.count, 1716);
  assert.equal(createHash("sha1").update(new Uint8Array(city.instanceMatrix.array.buffer)).digest("hex").slice(0, 12), "2e544b3ac8d7");
  sound(v, "skyline vertex"); sound(f, "skyline fragment");
  assert.equal(samplers(v + f), 3);
  assert.equal(m.customProgramCacheKey(), m.customProgramCacheKey());
  // Mie haze: aligned to the live sun, thinner with height, deeper with range.
  assert.match(f, /mieHaze\(mix\(.*p\.y\)\),mu\)/);
  assert.match(f, /float mu=dot\(v,sun\)/);
  assert.match(f, /skylineHaze\(distanceToEye,cameraPosition\.y,p\.y\)/);
  assert.equal(m.uniforms.sun.value, sun);
  assert.equal(m.uniforms.clock, clock);
  assert.deepEqual([m.uniforms.colour.value, m.uniforms.relief.value, m.uniforms.surface.value], maps);
  // Fresnel on glass only, with a temperature for every tenant.
  assert.match(f, /float pane=\(1\.-smoothstep\(\.05,\.32,mask\.r\)\)\*\(1\.-mask\.g\)/);
  assert.match(f, /float fresnel=.*pow\(1\.-clamp\(-dot\(v,tilt\)/);
  assert.match(f, /sky\*fresnel\*pane/);
  assert.match(f, /float kelvin=/);
  assert.match(f, /float hotCore=exp\(/);
  for (const hue of ["vec3(1.,.045,.018)", "vec3(1.,.38,.035)", "vec3(.05,.72,1.)"]) assert.ok(f.includes(hue), hue);
  let freed = 0;
  for (const o of [city, city.geometry, m]) o.addEventListener("dispose", () => freed++);
  release();
  assert.equal(freed, 3);
});

// The shader's own column integral, evaluated here: nearer towers must always
// stand out from the ring behind, and a crown must be clearer than its street.
test("haze grows with every ring and thins towards the crowns", () => {
  const { city, release } = skyline(), f = city.material.fragmentShader;
  const [, body] = f.match(/float skylineHaze\(float metres,float eye,float y\)\{([\s\S]+?)\n  \}/);
  const js = body.replaceAll("float ", "let ").replace(/\b(abs|exp|max)\(/g, "Math.$1(").replace(/(\d)\.(?!\d)/g, "$1");
  const haze = new Function("metres", "eye", "y", js);
  const rings = [45, 81, 137, 195].map(r => haze(r, 5, 10));
  for (let i = 1; i < 4; i++) assert.ok(rings[i] > rings[i-1] + .1, rings.join());
  assert.ok(rings[0] < .1 && rings[3] < .75, rings.join());
  for (const r of [81, 137, 195]) assert.ok(haze(r, 5, -30) > haze(r, 5, 5) && haze(r, 5, 5) > haze(r, 5, 45));
  assert.ok(Math.abs(haze(137, 5, 5.3) - haze(137, 5, 5.4)) < .002, "no seam where the integral switches to its limit");
  assert.equal(haze(10, 5, 5), 0);
  release();
});

test("the Sunny keeps two draws and no extra sampler behind sails, wet planks and lanterns", async t => {
  for (const visible of [false, true]) {
    const sun = arenaSun("verdantnexus", visible), { controller, group, root, hull, lamps } = await moored(t, "verdantnexus", sun);
    assert.equal(group.children.length, 2); // ship and water shadow
    assert.ok(hull && lamps);
    const a = compile(hull.material), b = compile(lamps.material);
    for (const [s, label] of [[a, "hull"], [b, "lanterns"]]) { sound(s.vertexShader, label); sound(s.fragmentShader, label); }
    const added = (s, kind) => samplers(s.fragmentShader) - samplers(THREE.ShaderLib.standard[kind]);
    assert.equal(added(a, "fragmentShader"), 0);
    assert.equal(added(b, "fragmentShader"), 0);
    // The shaded fill uses the weathered colour instead of a fifth atlas slot.
    assert.equal(hull.material.emissiveMap, null);
    assert.match(a.fragmentShader, /totalEmissiveRadiance\*=diffuseColor\.rgb/);
    // Sails: transmission along the arena's real sun, seams and weave.
    const { uShipSun, uShipBeam, uShip } = a.uniforms;
    const dir = new THREE.Vector3(...mapWorld("verdantnexus").manifest.sun.dir).normalize();
    assert.ok(uShipSun.value.distanceTo(dir) < 1e-6);
    assert.ok(Math.abs(uShipBeam.value.r - sun.color.r * sun.intensity) < 1e-6);
    assert.match(a.fragmentShader, /float through=pow\(clamp\(dot\(V,-L\),0\.,1\.\)/);
    assert.match(a.fragmentShader, /uShipBeam\*behind\*.*\*sheet/);
    for (const word of ["seam", "hem", "stitch", "weave", "slub"]) assert.match(a.fragmentShader, new RegExp("float " + word + "="));
    // Hull: the damp darkens and polishes the timber at the load line.
    assert.match(a.fragmentShader, /damp=1\.-smoothstep\(\.95,1\.5,tide\)/);
    assert.match(a.fragmentShader, /roughnessFactor=mix\(roughnessFactor,\.17,damp/);
    assert.match(a.fragmentShader, /float fresnel=pow\(grazing,4\.\)/);
    assert.match(b.fragmentShader, /float hotCore=exp\(/);
    assert.match(b.fragmentShader, /float halo=exp\(/);
    // Two cascades carry full sun each. A single sun must not be halved.
    for (const s of [a, b]) assert.equal(s.fragmentShader.includes("directDiffuse *= .5"), !visible);
    // Load line: the model's own zero, whatever the mooring or the swell.
    const low = new THREE.Vector3(0, -8.963440370559692 / 13.083509922027588, 0).applyMatrix4(uShip.value);
    assert.ok(Math.abs(low.y) < 1e-4);
    const before = uShip.value.toArray();
    controller.tick(3, 1); root.updateMatrixWorld(true);
    assert.deepEqual(uShip.value.toArray(), before);
    controller.dispose();
    assert.equal(group.children.length, 0);
  }
});

test("each of the eight lanterns holds one flame in the middle of its glass", async t => {
  const { controller, lamps } = await moored(t, "coastalmeridian", arenaSun("coastalmeridian", false));
  const { flame, position } = lamps.geometry.attributes, centres = new Set(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const metres = lamps.getWorldScale(new THREE.Vector3()).x;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i); q.fromBufferAttribute(flame, i);
    assert.ok(q.length() * metres < .25 && q.length() * metres > .1);
    centres.add(p.sub(q).toArray().map(x => Math.round(x * 500)).join());
  }
  assert.equal(centres.size, 8);
  controller.dispose();
});

test("only the four wet cities get rain, in one draw with one sampler", () => {
  const scene = new THREE.Scene();
  for (const id of ["froststation", "spiredistrict", "skydeck", "coastalmeridian"])
    for (const tier of ["low", "medium", "high", "ultra"]) assert.equal(createWeather(scene, mapWorld(id), tier), null, id);
  for (const id of ["neonquay", "chromehelix", "neorebirth", "verdantnexus"]) {
    const weather = createWeather(scene, mapWorld(id), "ultra"), { material: m, geometry: g } = weather.mesh;
    const { vertexShader: v, fragmentShader: f } = m;
    assert.deepEqual(scene.children, [weather.mesh]);
    assert.equal(g.instanceCount, 544);
    assert.equal(g.index.count, 6);
    sound(v, id); sound(f, id);
    assert.equal(samplers(v + f), 1);
    assert.match(v, /float along=length\(wind\)\*pace/);
    assert.match(v, /float aim=/);
    assert.match(f, /float tip=smoothstep\(/);
    for (const ring of ["outer", "middle", "inner"]) assert.match(f, new RegExp("float " + ring + "=crest\\("));
    assert.match(f, /rings=outer\+\.68\*middle\+\.42\*inner/);
    assert.match(f, /float rim=pow\(/);
    assert.ok(m.uniforms.uAmber.value + m.uniforms.uNeon.value < 1);
    weather.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test("program keys are distinct and stable", async t => {
  const keys = [], programs = [], scene = new THREE.Scene();
  const add = m => { assert.equal(m.customProgramCacheKey(), m.customProgramCacheKey()); keys.push(m.customProgramCacheKey()); };
  const city = skyline();
  add(city.city.material); city.release();
  const weather = createWeather(scene, mapWorld("neonquay"), "high");
  add(weather.mesh.material); weather.dispose();
  for (const visible of [false, true]) {
    const { controller, hull, lamps } = await moored(t, "neorebirth", arenaSun("neorebirth", visible));
    for (const o of [hull, lamps]) { add(o.material); programs.push(compile(o.material).fragmentShader); }
    controller.dispose();
  }
  assert.equal(new Set(keys).size, 6);
  assert.equal(new Set(programs).size, 4);
});

test("rain, ship and skyline allocate 0 B/frame", async t => {
  const scene = new THREE.Scene(), weather = createWeather(scene, mapWorld("neonquay"), "high"), p = new THREE.Vector3(0, 1.62, 0);
  const { controller, hull } = await moored(t, "verdantnexus", arenaSun("verdantnexus", false));
  const shader = compile(hull.material), held = Object.values(weather.mesh.material.uniforms).map(u => u.value);
  const rain = bytesPerFrame(() => { for (let i = 0; i < count; i++) { p.x = (i % 100) * .01; weather.update(i / 60, p, true, 0); } });
  const ship = bytesPerFrame(() => { for (let i = 0; i < count; i++) controller.tick(i / 60, 1); });
  t.diagnostic("rain " + rain.toFixed(3) + ", ship " + ship.toFixed(3) + " bytes per frame including heap sampling");
  assert.ok(rain < .5 && ship < .5);
  Object.values(weather.mesh.material.uniforms).forEach((u, i) => { if (typeof held[i] === "object") assert.equal(u.value, held[i]); });
  assert.equal(weather.mesh.geometry.attributes.seed.version, 0);
  assert.equal(hull.material.version, 0);
  assert.ok(shader.uniforms.uShipSun.value.isVector3);
  // The towers have no update at all: their beacons read the shared world clock.
  const city = skyline();
  assert.equal(city.city.onBeforeRender, THREE.Object3D.prototype.onBeforeRender);
  assert.equal(city.city.instanceMatrix.usage, THREE.StaticDrawUsage);
  city.release(); weather.dispose(); controller.dispose();
});

// Link every program of the live High stage and count what the driver kept.
const entry = `
import * as T from "three";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
import { createMatch } from "/src/games/blockzero/sim.js";
import { createTheatre } from "/src/games/blockzero/theatre.js";
import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
import * as lighting from "/src/games/blockzero/quality.js";
window.audit = async ({ id, view, graphics, shadows, needs, capture }) => {
  let seed = 30;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const renderer = new T.WebGLRenderer({ powerPreference: "low-power" }), gl = renderer.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("SwiftShader")) throw Error(gpu);
  const kinds = new Set(Object.getOwnPropertyNames(WebGL2RenderingContext.prototype)
    .filter(name => /^(?:UNSIGNED_INT_|INT_)?SAMPLER_/.test(name)).map(name => gl[name]));
  let peak = 0, programs = 0;
  const link = gl.linkProgram;
  gl.linkProgram = function(program) {
    link.call(this, program);
    for (const s of gl.getAttachedShaders(program))
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    let units = 0;
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
      const u = gl.getActiveUniform(program, i);
      if (kinds.has(u.type)) units += u.size;
    }
    peak = Math.max(peak, units);
    programs++;
  };
  renderer.setSize(1920, 1080);
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  setArtBudget(graphics);
  const world = mapWorld(id), art = await loadMapArt(id, world.manifest);
  const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera(62, 16/9, .05, 900), renderer, setDraw() {} };
  const theatre = createTheatre({ stage, world, art, high: true, lighting,
    settings: { graphics, aa: "smaa", shadows, bloom: true } });
  const match = createMatch({ world, mode: "tdm", size: 2 });
  for (const p of match.list) p.alive = false;
  theatre.attach(match, -1);
  theatre.post.resize();
  await theatre.map.details.start();
  const drawn = new Set();
  for (const name of needs) {
    const o = stage.scene.getObjectByName(name);
    if (!o) throw Error("Missing " + name + " on " + id);
    o.traverse(m => { if (m.isMesh) m.onAfterRender = () => drawn.add(name); });
  }
  const options = { mode: "play", place(camera) {
    camera.position.fromArray(view); camera.fov = view[6]; camera.lookAt(...view.slice(3, 6));
  } };
  function frame(dt) {
    theatre.capture();
    theatre.render(dt, options);
    theatre.hands.scene.visible = false;
    theatre.post();
    if (gl.getError() || gl.isContextLost()) throw Error("WebGL failure on " + id);
    return renderer.info.render.calls;
  }
  frame(.12); frame(.12);
  const calls = frame(.12), image = capture ? renderer.domElement.toDataURL("image/webp", .955) : null;
  if (drawn.size !== needs.length) throw Error("Only drew " + [...drawn]);
  const rain = !!theatre.weather?.mesh.visible;
  options.mode = "menu";
  const dry = frame(0);
  theatre.dispose(); theatre.post.dispose(); renderer.dispose();
  return { calls, dry, rain, peak, programs, image };
};`;

test("SwiftShader links every program at 1080p with the draws of origin/main", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 300000,
}, async t => {
  const { build } = await import("vite");
  const playwright = process.env.BZ_PLAYWRIGHT || "playwright";
  const { chromium } = await import(playwright === "1" ? "playwright" : playwright);
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave33a"' },
    plugins: [{ name: "wave33a", resolveId: k => k === "audit" ? "\0audit" : null, load: k => k === "\0audit" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "audit", output: { entryFileNames: "audit.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
  });
  t.after(() => browser.close());
  if (capture) mkdirSync(gallery, { recursive: true });
  async function run(id, graphics, shadows) {
    const { view, needs, proof } = scenes[id], errors = [];
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on("pageerror", e => errors.push(e.stack));
    page.on("console", m => { if (m.type() === "error" || /GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
    page.on("requestfailed", r => errors.push(r.url()));
    page.on("response", r => { if (!r.ok()) errors.push(r.url() + " " + r.status()); });
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html",
        body: '<!doctype html><body style="margin:0"><script type="module" src="/audit.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
      if (path.startsWith("/blockzero/")) return route.fulfill({ path: "public" + path });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => typeof window.audit === "function");
    const keep = capture && !!proof && graphics === "high";
    const { image, ...result } = await page.evaluate(o => window.audit(o), { id, view, needs, graphics, shadows, capture: keep });
    await page.close();
    t.diagnostic([id, graphics, JSON.stringify(result)].join(" "));
    if (keep) writeFileSync(new URL(proof + ".webp", gallery), Buffer.from(image.split(",")[1], "base64"));
    return { id, graphics, errors, ...result };
  }
  // The last one lights the ship with a single uncascaded sun.
  const jobs = [...Object.keys(scenes).map(id => [id, "high", true]), ["verdantnexus", "medium", false]];
  for (const r of await Promise.all(jobs.map(job => run(...job)))) {
    const label = r.id + " " + r.graphics;
    assert.deepEqual(r.errors, [], label);
    assert.ok(r.programs > 0 && r.peak > 0 && r.peak <= 15, label + " uses " + r.peak + " samplers");
    assert.equal(r.calls, scenes[r.id][r.graphics === "high" ? "calls" : "medium"], label + " draws");
    assert.equal(r.rain, scenes[r.id].needs.includes("City rain"), label);
    assert.equal(r.calls, r.dry + Number(r.rain), label + " rain costs one draw");
    if (r.id === "froststation") assert.ok(r.calls <= 65);
  }
});

test("the three inspected proofs are 1920 by 1080 WebP frames", () => {
  for (const { proof } of Object.values(scenes)) if (proof)
    assert.deepEqual(webp(readFileSync(new URL(proof + ".webp", gallery))), [1920, 1080], proof);
});
