import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { addVista, createWorldView, lightRig, VISTAS } from "../src/games/blockzero/world.js";
import { art, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave34a/", import.meta.url);
const capture = process.env.BZ_WAVE34A_CAPTURE === "1";
// Set to a commit to draw its world.js instead, which is how `calls` was filled.
const ref = process.env.BZ_WAVE34A_REF;
const ids = maps().map(m => m.id);

// Second frame after streaming, [High, Low] draws of origin/main at 8edcbaa.
const scenes = {
  spiredistrict: { proof: "spiredistrict-horizon-mie", view: [0, 19, 22, 18, 23.2, -15, 82], calls: [46, 28] },
  depot: { proof: "depot-vista-atmosphere", view: [-16, 13, 17, 0, 5.6, 0, 70], calls: [47, 25] },
  testsite: { proof: "testsite-vista-atmosphere", view: [-14.5, 9.5, -16, 10, 9, 16, 75], calls: [73, 42] },
  skydeck: { view: [-20, 7, -16, 40, 11, 6, 58], calls: [46, 24] },
  froststation: { view: [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76], calls: [64, 41] },
  canyonoutpost: { calls: [63, 39] }, coastalmeridian: { calls: [56, 28] }, neonquay: { calls: [56, 27] },
  chromehelix: { calls: [49, 25] }, neorebirth: { calls: [61, 35] }, citadelruins: { calls: [46, 25] },
  verdantnexus: { calls: [66, 48] },
};

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
async function model(path) {
  const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync(new URL(path, art))).buffer, "");
  scene.updateMatrixWorld(true);
  return scene;
}
const samplers = source => (source.match(/uniform\s+(?:highp\s+|lowp\s+)?sampler\w+\s+[^;]+;/g) ?? [])
  .reduce((n, line) => n + line.split(",").length, 0);
function sound(source, label) {
  assert.doesNotMatch(source, /\b(?:undefined|NaN)\b|\[object /, label);
  for (const [open, close] of ["()", "{}"]) assert.equal(source.split(open).length, source.split(close).length, label + " " + open + close);
}
function compile(m) {
  if (m.isShaderMaterial) return m;
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  m.onBeforeCompile(shader);
  return shader;
}
async function assets(id) {
  const { manifest } = mapWorld(id);
  const light = manifest.files.light ? new THREE.Texture() : null;
  if (light) light.channel = 1;
  return { id, light, scene: await model("maps/" + id + "/world.glb"), props: await model("tex/" + id + ".glb"),
    sky: new THREE.Texture(), shade: manifest.files.shade ? new THREE.Texture() : null };
}
async function vista(id) {
  const source = await model("tex/outskirts.glb"), group = new THREE.Group(), clock = { value: 0 };
  const { manifest } = mapWorld(id), sun = new THREE.Vector3(...manifest.sun.dir).normalize();
  const release = addVista(source, group, manifest, sun, [0, 1, 2].map(() => new THREE.Texture()), clock);
  const meshes = [];
  group.traverse(o => { if (o.isMesh && o.name !== "City") meshes.push(o); });
  const buildings = meshes.find(o => o.name === id), ridges = meshes.filter(o => o !== buildings);
  return { source, group, sun, clock, release, buildings, ridges };
}

// Run the shader's own functions, so the numbers below are the ones drawn.
function scalar(source, name) {
  const [, args, body] = source.match(new RegExp("float " + name + "\\(([^)]*)\\)\\{([\\s\\S]+?)\\n  \\}"));
  const js = body.replaceAll("float ", "let ").replace(/\b(abs|exp|max|sqrt)\(/g, "Math.$1(").replace(/(\d)\.(?!\d)/g, "$1");
  return new Function("clamp", ...args.split(",").map(a => a.trim().split(" ")[1]), js)
    .bind(null, (x, a, b) => Math.min(b, Math.max(a, x)));
}

test("Depot, Testsite and Skydeck keep their vista draws and gain depth, bounce, rim and warning lights", async () => {
  assert.deepEqual(Object.keys(VISTAS).sort(), ["depot", "skydeck", "testsite"]);
  const keys = new Set();
  for (const id of Object.keys(VISTAS)) {
    const { source, group, sun, clock, release, buildings, ridges } = await vista(id);
    // One structure batch, three ridges under one material, and Skydeck's towers.
    assert.equal(ridges.length, 3, id);
    assert.equal(group.children.length, id === "skydeck" ? 3 : 2, id);
    assert.equal(new Set(ridges.map(o => o.material)).size, 1);
    assert.equal(buildings.geometry, source.getObjectByName(id).geometry);
    const city = buildings.material, rock = ridges[0].material;
    for (const m of [city, rock]) {
      sound(m.vertexShader, id); sound(m.fragmentShader, id);
      assert.equal(m.uniforms.sunDir.value, sun);
      assert.match(m.fragmentShader, /mieHaze\(.*mu\)/);
      assert.match(m.fragmentShader, /mu=dot\(v,sunDir\)/);
      assert.match(m.fragmentShader, /depth=airMass\(\w+-\d+\.,cameraPosition\.y,p\.y,/);
      assert.match(m.fragmentShader, /recede\(/);
      assert.match(m.fragmentShader, /float rim=pow\(1\.-.*smoothstep\([^)]*,mu\)/);
      assert.match(m.fragmentShader, /vec3 fill=mix\(vec3\([^)]+\),.*\.5\+\.5\*[nN]\.y\)/);
      assert.equal(m.customProgramCacheKey(), m.customProgramCacheKey());
    }
    assert.equal(samplers(city.vertexShader + city.fragmentShader), 0);
    assert.equal(samplers(rock.vertexShader + rock.fragmentShader), 3);
    for (const word of ["panel", "seam", "soot"]) assert.match(city.fragmentShader, new RegExp("float " + word + "="));
    assert.equal(city.uniforms.clock, clock);
    assert.match(city.fragmentShader, /hotCore=exp\(/);
    keys.add(city.customProgramCacheKey()); keys.add(rock.customProgramCacheKey());
    // Every warning light is burnt into a cap that exists, at a local summit.
    const p = buildings.geometry.attributes.position, v = new THREE.Vector3();
    for (const mast of VISTAS[id].masts) {
      const at = new THREE.Vector3(...mast);
      let nearest = Infinity, summit = -Infinity;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(buildings.matrixWorld);
        nearest = Math.min(nearest, v.distanceTo(at));
        if (Math.hypot(v.x - at.x, v.z - at.z) < 2) summit = Math.max(summit, v.y);
      }
      assert.ok(nearest < 1, id + " mast " + mast + " is " + nearest + " m from the model");
      assert.ok(Math.abs(summit - at.y) < .1, id + " mast " + mast + " tops out at " + summit);
    }
    let freed = 0;
    for (const m of [city, rock]) m.addEventListener("dispose", () => freed++);
    release();
    assert.equal(freed, 2);
  }
  assert.deepEqual([...keys].sort(), ["bz:ridge", "bz:vista:depot", "bz:vista:skydeck", "bz:vista:testsite"]);
});

test("the air deepens with distance, thins with height and has no seam", async () => {
  const { buildings, release } = await vista("depot"), f = buildings.material.fragmentShader;
  const mass = scalar(f, "airMass");
  for (const { thin, near, deep } of Object.values(VISTAS)) {
    const veil = (metres, y, k) => 1 - Math.exp(-mass(metres, 6, y, thin) * k);
    assert.equal(mass(-10, 6, 6, thin), 0, "nothing in front of the walls is veiled");
    const ridges = [150, 280, 480].map(r => veil(r - 40, 40, deep));
    assert.ok(ridges[0] > .15 && ridges[1] > ridges[0] + .1 && ridges[2] > ridges[1] + .05 && ridges[2] < .85, ridges.join());
    assert.ok(veil(60 - 24, 10, near) < .2, "structures stay crisp");
    for (const r of [150, 300, 480]) assert.ok(veil(r, 0, deep) > veil(r, 60, deep) && veil(r, 60, deep) > veil(r, 160, deep));
    const edge = 6 + .01 / thin;
    assert.ok(Math.abs(mass(200, 6, edge - 1e-6, thin) / mass(200, 6, edge + 1e-6, thin) - 1) < 1e-4, "no seam at the limit");
  }
  release();
});

test("Spire District's dome and towers share one dusk, amber at the sun and indigo behind", async () => {
  const { manifest } = mapWorld("spiredistrict"), source = await assets("spiredistrict");
  for (const high of [true, false]) {
    const view = createWorldView({ scene: new THREE.Scene(), manifest, art: source, rig: lightRig(), high });
    const dome = view.group.getObjectByName("sky").material, f = dome.fragmentShader;
    sound(f, "dome");
    assert.equal(samplers(f), 2); // map and clouds, as before
    assert.equal(dome.uniforms.sun.value, view.sunDir);
    assert.match(f, /recede\(c,duskAir\(haze,mu\),1\.7\*exp\(-6\.\*lift\)\)/);
    const lobe = scalar(f, "lobe");
    assert.ok(Math.abs(lobe(1, .8) - 1) < 1e-9);
    for (let mu = -1; mu < 1; mu += .01) assert.ok(lobe(mu + .01, .58) > lobe(mu, .58));
    assert.ok(lobe(0, .8) < .03, "the sunward lobe does not wash the far side");
    const towers = new Map();
    view.group.traverse(o => { if (/^tower\d$|^brass$/.test(o.material?.name)) towers.set(o.material.name, o.material); });
    assert.equal(towers.size, 6);
    for (const [name, m] of towers) {
      const { fragmentShader, uniforms } = compile(m);
      sound(fragmentShader, name);
      assert.ok(m.customProgramCacheKey().includes("-dusk"), name);
      assert.equal(uniforms.uSunDir.value, view.sunDir);
      assert.equal(samplers(fragmentShader), samplers(THREE.ShaderLib.standard.fragmentShader), name);
      // Nothing nearer than 46 m changes, which is all of the playable avenue.
      assert.match(fragmentShader, /airMass\(metres-46\.,cameraPosition\.y,place\.y,/);
      assert.match(fragmentShader, /duskAir\(vec3\(\.96,\.66,\.481\),mu\)/);
      if (name === "brass") assert.match(fragmentShader, /hotCore=exp\(/);
      else {
        assert.match(fragmentShader, /float fresnel=\.05\+\.95\*pow\(/);
        assert.match(fragmentShader, /vec3 office=mix\(mix\(/);
      }
    }
    const size = new THREE.Vector3(...manifest.bounds[1]).sub(new THREE.Vector3(...manifest.bounds[0]));
    assert.ok(Math.hypot(size.x, size.z) < 60);
    view.dispose();
  }
});

test("no two programs of the 12 maps share a cache key, and only the three vistas and Spire changed", async t => {
  const programs = new Map();
  assert.equal(ids.length, 12);
  for (const id of ids) {
    const source = await assets(id), { manifest } = mapWorld(id);
    for (const high of [true, false]) {
      const view = createWorldView({ scene: new THREE.Scene(), manifest, art: source, rig: lightRig(), high });
      view.group.traverse(({ material: m }) => {
        if (!m?.userData?.ready && m !== view.group.getObjectByName("sky").material) return;
        const { vertexShader, fragmentShader } = compile(m), key = m.customProgramCacheKey(), all = vertexShader + fragmentShader;
        const label = id + "/" + m.name;
        assert.equal(key, m.customProgramCacheKey(), label);
        assert.ok((programs.get(key) ?? all) === all, "cache collision on " + label + " " + key);
        programs.set(key, all);
        assert.equal(fragmentShader.includes("duskAir("), id === "spiredistrict" && (/^tower\d$|^brass$/.test(m.name) || !!m.isShaderMaterial), label);
      });
      // Testsite's open sand ends in the same air as the ridges behind it.
      if (id === "testsite") view.group.traverse(({ material: m }) => {
        if (m?.name !== "far") return;
        assert.match(m.customProgramCacheKey(), /-vista$/);
        assert.match(compile(m).fragmentShader, /recede\(outgoingLight,mieHaze\(/);
      });
      // Wave 31A: Verdant's road waits for the fleet and the operators.
      if (id === "verdantnexus") view.group.traverse(o => { if (o.material?.name === "road") assert.equal(o.renderOrder, 2); });
      view.dispose();
    }
  }
  t.diagnostic(programs.size + " cache keys with no source collisions");
});

test("world.update allocates 0 B/frame on the vista maps, Spire and Frost Station", async t => {
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc"), count = 100000, camera = new THREE.PerspectiveCamera();
  for (const id of ["spiredistrict", "depot", "testsite", "skydeck", "froststation"]) {
    const view = createWorldView({ scene: new THREE.Scene(), manifest: mapWorld(id).manifest, art: await assets(id), rig: lightRig(), high: true });
    const batch = () => { for (let i = 0; i < count; i++) { camera.position.x = (i % 100) * .01; view.update(1 / 120, camera, 1080); } };
    batch(); batch();
    let least = Infinity;
    for (let i = 0; i < 10 && least >= .5; i++) {
      gc();
      const before = process.memoryUsage().heapUsed;
      batch();
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / count);
    }
    t.diagnostic(id + " " + least.toFixed(3) + " bytes per frame including heap sampling");
    assert.ok(least < .5, id);
    view.dispose();
  }
});

// Link every program of the live stage and count what the driver kept.
const entry = `
import * as T from "three";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
import { createMatch } from "/src/games/blockzero/sim.js";
import { createTheatre } from "/src/games/blockzero/theatre.js";
import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
import * as lighting from "/src/games/blockzero/quality.js";
window.audit = async ({ id, view, graphics, width, capture }) => {
  let seed = 30;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const high = graphics === "high";
  const renderer = new T.WebGLRenderer({ powerPreference: "low-power" }), gl = renderer.getContext();
  const gpu = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
  if (!gpu.includes("SwiftShader")) throw Error(gpu);
  const kinds = new Set(Object.getOwnPropertyNames(WebGL2RenderingContext.prototype)
    .filter(name => /^(?:UNSIGNED_INT_|INT_)?SAMPLER_/.test(name)).map(name => gl[name]));
  let peak = 0, programs = 0;
  const logs = [], link = gl.linkProgram;
  gl.linkProgram = function(program) {
    link.call(this, program);
    for (const s of gl.getAttachedShaders(program)) {
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      logs.push(gl.getShaderInfoLog(s));
    }
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    logs.push(gl.getProgramInfoLog(program));
    let units = 0;
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
      const u = gl.getActiveUniform(program, i);
      if (kinds.has(u.type)) units += u.size;
    }
    peak = Math.max(peak, units);
    programs++;
  };
  renderer.setSize(width, width * 9 / 16);
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  setArtBudget(graphics);
  const world = mapWorld(id), art = await loadMapArt(id, world.manifest);
  const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera(62, 16/9, .05, 900), renderer, setDraw() {} };
  const theatre = createTheatre({ stage, world, art, high, lighting: high ? lighting : undefined,
    settings: { graphics, aa: high ? "smaa" : "off", shadows: true, bloom: high } });
  const match = createMatch({ world, mode: "tdm", size: 2 });
  for (const p of match.list) p.alive = false;
  theatre.attach(match, -1);
  theatre.post.resize();
  await theatre.map.details.start();
  renderer.compile(stage.scene, stage.camera);
  view ??= [...world.manifest.cameras.menu.flat(), 62];
  const options = { mode: "play", place(camera) {
    camera.position.fromArray(view); camera.fov = view[6]; camera.lookAt(...view.slice(3, 6));
  } };
  function frame() {
    theatre.capture();
    theatre.render(.12, options);
    theatre.hands.scene.visible = false;
    theatre.post();
    if (gl.getError() || gl.isContextLost()) throw Error("WebGL failure on " + id);
  }
  frame(); frame();
  const calls = renderer.info.render.calls, image = capture ? renderer.domElement.toDataURL("image/webp", .955) : null;
  theatre.dispose(); theatre.post.dispose(); renderer.dispose();
  return { calls, peak, programs, logs: logs.filter(s => s?.trim()), image };
};`;

test("SwiftShader links all 12 maps on High and Low without a warning, at the draws of origin/main", {
  skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 600000,
}, async t => {
  const { build } = await import("vite");
  const playwright = process.env.BZ_PLAYWRIGHT || "playwright";
  const { chromium } = await import(playwright === "1" ? "playwright" : playwright);
  const { output } = await build({
    configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave34a"' },
    plugins: [{ name: "wave34a", enforce: "pre", resolveId: k => k === "audit" ? "\0audit" : null, load: k => k === "\0audit" ? entry :
      ref && k.endsWith("/blockzero/world.js") ? execFileSync("git", ["show", ref + ":src/games/blockzero/world.js"]).toString() : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022",
      rolldownOptions: { input: "audit", output: { entryFileNames: "audit.js" } } },
  });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  if (capture) mkdirSync(gallery, { recursive: true });
  async function run(id, graphics) {
    const { view, proof } = scenes[id], errors = [], keep = capture && !ref && !!proof && graphics === "high";
    // Separate browsers, because pages of one browser queue for one GPU process.
    const browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
      env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
      args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"],
    });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.on("pageerror", e => errors.push(e.stack));
      page.on("console", m => { if (m.type() === "error" || /THREE|GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text()); });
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
      const { image, ...result } = await page.evaluate(o => window.audit(o), { id, view, graphics, width: keep ? 1920 : 640, capture: keep });
      t.diagnostic([id, graphics, JSON.stringify(result)].join(" "));
      if (keep) writeFileSync(new URL(proof + ".webp", gallery), Buffer.from(image.split(",")[1], "base64"));
      return { id, graphics, errors, ...result };
    } finally { await browser.close(); }
  }
  const jobs = ids.flatMap(id => ["high", "low"].map(graphics => [id, graphics])), results = [];
  await Promise.all(Array.from({ length: 5 }, async () => { while (jobs.length) results.push(await run(...jobs.shift())); }));
  if (ref) return;
  assert.equal(results.length, 24);
  for (const r of results) {
    const label = r.id + " " + r.graphics, high = r.graphics === "high";
    assert.deepEqual(r.errors, [], label);
    assert.deepEqual(r.logs, [], label);
    assert.ok(r.programs > 0 && r.peak > 0 && r.peak <= (high ? 15 : 13), label + " uses " + r.peak + " samplers");
    assert.equal(r.calls, scenes[r.id].calls[high ? 0 : 1], label + " draws");
    if (r.id === "froststation") assert.ok(r.calls <= 65);
  }
});

test("the three inspected proofs are 1920 by 1080 WebP frames", () => {
  for (const { proof } of Object.values(scenes)) if (proof)
    assert.deepEqual(webp(readFileSync(new URL(proof + ".webp", gallery))), [1920, 1080], proof);
});
