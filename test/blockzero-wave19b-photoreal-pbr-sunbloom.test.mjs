import test from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { serveSite } from "../worker/site.js";
import { detailQueue } from "../src/art.js";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { setTextureTier } from "../src/games/blockzero/assets.js";
import { createWorldView, lightRig, patchMaterial, sunGlow, surfaceScans } from "../src/games/blockzero/world.js";
import { bloomLevels, createPost } from "../src/games/blockzero/post.js";

const collect = (() => { setFlagsFromString("--expose-gc"); return runInNewContext("gc"); })();
const root = new URL("../public/blockzero/", import.meta.url);
const SCANS = ["detail_concrete_nor", "detail_concrete_rough", "detail_masonry_nor", "detail_masonry_rough"];

// ---- Files.
test("the four scans are real 1024 px WebP files inside their budget, and the site serves them", async () => {
  let total = 0;
  for (const name of SCANS) {
    const b = readFileSync(new URL("tex/" + name + ".webp", root)); total += b.length;
    assert.equal(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 16), "RIFFWEBPVP8 ", name);
    assert.equal(b.readUInt32LE(4) + 8, b.length, name + " is truncated");
    assert.deepEqual([...b.subarray(23, 26)], [0x9d, 0x01, 0x2a], name + " has no key frame");
    assert.deepEqual([26, 28].map(i => b.readUInt16LE(i) & 16383), [1024, 1024], name);
    assert.ok(b.length > 30_000, name + " is too small to hold a scan");
    const asked = [], url = "https://arcade.botbento.com/blockzero/tex/" + name + ".webp?v=0123456789abcdef";
    const answer = await serveSite(new Request(url), new Set(["blockzero"]), async at => { asked.push(at); return new Response(b, { headers: { "Content-Type": "image/webp" } }); });
    assert.equal(answer.status, 200); assert.equal(answer.headers.get("Content-Type"), "image/webp");
    assert.equal(asked.length, 1); assert.equal((await answer.arrayBuffer()).byteLength, b.length);
  }
  assert.ok(total < 420_000, `the scans take ${total} bytes`);
});

// ---- Surfaces.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Node has no WebP decoder. Geometry, material slots and matrices are the shipped ones.
loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => pixels() }));
function pixels() { const t = new THREE.DataTexture(new Uint8Array(64), 4, 4); t.needsUpdate = true; return t; }
const model = async path => (await loader.parseAsync(new Uint8Array(readFileSync(new URL(path, root))).buffer, "")).scene;
async function artOf(id) {
  const { files } = mapWorld(id).manifest, light = files.light ? pixels() : null;
  if (light) light.channel = 1;
  return { id, scene: await model(`maps/${id}/world.glb`), props: await model(`tex/${id}.glb`), light, sky: pixels(), hdr: null, shade: files.shade ? pixels() : null };
}
function compile(m) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  m.onBeforeCompile(shader); return shader;
}
const surfaces = map => { const out = new Map(); map.group.traverse(o => { const m = o.material; if (m?.isMeshStandardMaterial && m.name && m.userData.ready) out.set(m.name, m); }); return out; };
const balanced = code => { let depth = 0; for (const c of code) { depth += c === "{" ? 1 : c === "}" ? -1 : 0; if (depth < 0) return false; } return depth === 0; };

// What each map gets. Snow has neither, metal and wood never do.
const EXPECT = {
  testsite: { concrete: ["asphalt", "concrete", "patio", "paving"], masonry: ["print", "sand", "siding", "stucco"] },
  depot: { concrete: ["asphalt", "concrete"], masonry: ["print"] }, skydeck: { concrete: ["concrete", "paving"], masonry: ["print"] },
  spiredistrict: { concrete: ["brick", "limestone", "pavers"], masonry: [] }, canyonoutpost: { concrete: ["stone"], masonry: [] },
  coastalmeridian: { concrete: ["road", "stone"], masonry: ["wall"] }, citadelruins: { concrete: ["road", "stone"], masonry: [] },
  neonquay: { concrete: ["wet"], masonry: [] }, chromehelix: { concrete: ["wet"], masonry: [] }, neorebirth: { concrete: ["wet"], masonry: [] }, froststation: { concrete: [], masonry: [] },
  verdantnexus: { concrete: ["road", "stone"], masonry: [] },
};
for (const { id } of maps()) test(id + " puts the scans on the right materials, with one stable program each", async () => {
  const { manifest } = mapWorld(id), scene = new THREE.Scene(), map = createWorldView({ scene, manifest, art: await artOf(id), rig: lightRig(), high: true });
  const found = { concrete: [], masonry: [] }, keys = new Map();
  for (const [name, m] of surfaces(map)) {
    const { fragmentShader: f, uniforms: u } = compile(m); keys.set(name, m.customProgramCacheKey());
    assert.ok(balanced(f), name + " has unbalanced braces"); assert.ok(!/undefined|NaN|\[object/.test(f), name + " has a hole in its source: " + /.*(undefined|NaN|\[object).*/.exec(f)?.[0]);
    const family = f.includes("uConcreteNor") ? "concrete" : f.includes("uMasonryNor") ? "masonry" : null;
    assert.equal(keys.get(name).includes("-scan"), Boolean(family), name + " says so in its program key");
    if (!family) continue;
    found[family].push(name);
    const tag = family === "concrete" ? "uConcrete" : "uMasonry";
    // One normal and one roughness read, both inside the distance test and both behind the uniform.
    for (const half of ["Nor", "Arm"]) assert.equal(f.split(`textureGrad(${tag}${half},`).length, 2, name);
    assert.match(f, family === "concrete" ? /if\(uScanMix\.x>0\.\)/ : /if\(uScanMix\.y>0\.\)/);
    assert.ok(f.indexOf("if(uScanMix") < f.indexOf("if(scanFade>") && f.indexOf("if(scanFade>") < f.indexOf(`textureGrad(${tag}Nor`));
    assert.ok(f.indexOf("vec3 scanDx=dFdx") < f.indexOf("if(scanFade>"), "derivatives are taken before the branch");
    // The normal bends before lighting, the joints darken after it.
    assert.ok(f.lastIndexOf("scanSlope") < f.indexOf("#include <lights_physical_fragment>"), name);
    assert.ok(f.indexOf("#include <lights_fragment_end>") < f.indexOf("reflectedLight.directDiffuse*=scanLit"), name);
    assert.equal(/masonry/.test(family), /smoothstep\(\.4,\.7,scanAxis\.y\)/.test(f), "courses stay off floors");
    assert.equal(u.uScanMix.value.lengthSq(), 0, "nothing is shown before it has loaded");
    assert.equal(u[tag + "Nor"].value, null);
    if (!manifest.night) assert.match(f, /viewMatrix\*vec4\(uSunDir,0\.\)/);
  }
  found.concrete.sort(); found.masonry.sort();
  assert.deepEqual(found, EXPECT[id]);
  map.group.traverse(o => { if (!o.isLight && o !== map.group) assert.equal(o.matrixAutoUpdate, false, o.name); });
  // A rematch asks for the very same programs, Low keeps its short ones.
  const twin = createWorldView({ scene: new THREE.Scene(), manifest, art: await artOf(id), rig: lightRig(), high: true });
  for (const [name, m] of surfaces(twin)) assert.equal(m.customProgramCacheKey(), keys.get(name), name);
  const low = createWorldView({ scene: new THREE.Scene(), manifest, art: await artOf(id), rig: lightRig(), high: false });
  for (const [name, m] of surfaces(low)) assert.doesNotMatch(compile(m).fragmentShader + m.customProgramCacheKey(), /uScan|scanOpen|-scan/, name);
  for (const view of [map, twin, low]) view.dispose();
  assert.equal(scene.userData.sunScatter, undefined);
});

test("without art the block version of a map needs no scan at all", () => {
  for (const { id } of maps()) {
    const map = createWorldView({ scene: new THREE.Scene(), manifest: mapWorld(id).manifest, rig: lightRig(), high: true });
    assert.equal(map.details, null);
    map.group.traverse(o => { if (o.material?.isMeshStandardMaterial) assert.doesNotMatch(compile(o.material).fragmentShader, /[uU]Scan|uConcrete|uMasonry/); });
    map.dispose();
  }
});

test("walls gather damp, a dark footing and dust, with or without a scan", () => {
  const code = (key, options) => compile(patchMaterial(new THREE.MeshStandardMaterial({ normalMap: new THREE.Texture() }), lightRig(), { key, detail: true, atmosphere: true, ...options })).fragmentShader;
  for (const scan of [true, false]) {
    for (const key of ["stucco", "concrete", "siding"]) assert.match(code(key, { kit: true, scan }), /float rising=.*\.9,/, key);
    for (const key of ["wall", "stone", "brick", "limestone"]) assert.match(code(key, { scan }), /float footing=/, key);
  }
  assert.doesNotMatch(code("asphalt", { kit: true, scan: true, wear: true }), /float rising/);
  // Water fills the pores of a road.
  assert.match(code("road", { scan: true, coast: true }), /scanSlope\*=1\.-\.92\*puddle/);
  assert.match(code("asphalt", { kit: true, scan: true, wear: true }), /scanSlope\*\(1\.-wet\*\.87\)/);
});

const ticks = async () => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); };
/** Files that arrive when the test says so. */
function shelf() {
  const jobs = new Map();
  return { jobs, load: name => new Promise((resolve, reject) => jobs.set(name, { resolve: () => resolve(new THREE.Texture({ width: 1024, height: 1024 })), reject })) };
}
test("scans stream one upload a frame and ease in only when a pair is complete", async () => {
  const frames = [], uploads = [], { jobs, load } = shelf(), queue = detailQueue(run => frames.push(run));
  const renderer = { capabilities: { getMaxAnisotropy: () => 16 }, initTexture: t => uploads.push(t) };
  const scans = surfaceScans(renderer, load), u = scans.uniforms, mix = u.uScanMix.value;
  setTextureTier(renderer, "high");
  scans.request(["concrete", "masonry"], (get, apply) => queue.add(async () => { const data = await get(); return () => apply(data); }));
  await ticks(); assert.equal(jobs.size, 0, "nothing is fetched before the first frame");
  queue.start(); await ticks(); assert.equal(jobs.size, 3, "downloads are bounded");
  scans.update(1); assert.equal(mix.lengthSq(), 0);

  jobs.get(SCANS[0]).resolve(); await ticks(); assert.equal(uploads.length, 0, "uploads wait for a frame");
  frames.shift()(); await ticks(); assert.equal(uploads.length, 1);
  scans.update(1); assert.equal(mix.x, 0, "half a surface is never shown");
  jobs.get(SCANS[1]).resolve(); await ticks(); frames.shift()(); await ticks();
  let last = 0, steps = 0;
  while (mix.x < 1 && steps < 200) { scans.update(1 / 120); assert.ok(mix.x > last && mix.x - last < .02); last = mix.x; steps++; }
  assert.equal(mix.x, 1); assert.ok(steps > 60); assert.equal(mix.y, 0);

  // One of the brick files is missing. Everything else goes on.
  jobs.get(SCANS[2]).reject(new Error("404")); await ticks(); jobs.get(SCANS[3]).resolve(); await ticks(); frames.shift()(); await queue.start();
  scans.update(1); assert.deepEqual([mix.x, mix.y], [1, 0]);
  assert.equal(uploads.length, 3);
  for (const t of uploads) {
    assert.deepEqual([t.wrapS, t.wrapT, t.colorSpace, t.flipY, t.anisotropy, t.minFilter, t.generateMipmaps], [THREE.RepeatWrapping, THREE.RepeatWrapping, THREE.NoColorSpace, false, 8, THREE.LinearMipmapLinearFilter, true]);
    assert.ok(t.version > 0);
  }
  const freed = new Set(); for (const t of uploads) t.addEventListener("dispose", () => freed.add(t));
  scans.dispose(); assert.equal(freed.size, 3); assert.equal(mix.lengthSq(), 0); assert.equal(u.uConcreteNor.value, null);
});

test("anisotropy follows the preset", async () => {
  for (const [tier, wanted] of [["medium", 4], ["high", 8], ["ultra", 8]]) {
    const renderer = { capabilities: { getMaxAnisotropy: () => 16 } }, jobs = []; setTextureTier(renderer, tier);
    const scans = surfaceScans(renderer, async () => new THREE.Texture()); scans.request(["masonry"], (get, apply) => jobs.push(get().then(apply)));
    await Promise.all(jobs); assert.equal(scans.uniforms.uMasonryNor.value.anisotropy, wanted, tier); scans.dispose();
  }
});

// Three's own renderer over a context that only takes notes, so the sources are the ones a browser compiles.
function notebook() {
  const programs = [], names = {}, calls = {}; let next = 0x9000;
  const own = {
    canvas: {}, drawingBufferWidth: 64, drawingBufferHeight: 64, getContextAttributes: () => ({}), getSupportedExtensions: () => [], isContextLost: () => false,
    getExtension: name => /^(EXT_color_buffer|OES_texture_float|EXT_texture_filter)/.test(name) ? {} : null, getShaderPrecisionFormat: () => ({ precision: 23 }),
    getParameter: p => p === names.VERSION ? "WebGL 2.0" : p === names.SCISSOR_BOX || p === names.VIEWPORT ? [0, 0, 64, 64] : p === names.MAX_SAMPLES ? 4 : 4096,
    createShader: type => ({ type }), shaderSource: (s, code) => { s.code = code; }, attachShader: (p, s) => { if (s.type === names.FRAGMENT_SHADER) p.code = s.code; }, linkProgram: p => programs.push(p.code),
    getProgramParameter: (p, q) => q === names.LINK_STATUS || 0, getShaderParameter: () => true, getProgramInfoLog: () => "", getShaderInfoLog: () => "",
    checkFramebufferStatus: () => names.FRAMEBUFFER_COMPLETE, getUniformLocation: () => null, getAttribLocation: () => -1, getError: () => 0,
  };
  const gl = new Proxy(own, { get: (t, k) => k in t || typeof k !== "string" ? t[k] : /^[A-Z][A-Z0-9_]*$/.test(k) ? names[k] ??= next++ : calls[k] ??= /^create|^fence/.test(k) ? () => ({}) : () => {} });
  return { gl, programs };
}
test("in a live view the swap compiles nothing and a map switch frees every scan", async t => {
  const before = Object.fromEntries(["window", "document", "requestAnimationFrame", "__ART_VERSION__"].map(k => [k, globalThis[k]]));
  const { loadAsync } = THREE.TextureLoader.prototype, loadModel = GLTFLoader.prototype.loadAsync, asked = [], models = [], warn = console.warn; console.warn = () => {};
  t.after(() => { console.warn = warn; THREE.TextureLoader.prototype.loadAsync = loadAsync; GLTFLoader.prototype.loadAsync = loadModel; for (const k in before) if (before[k] === undefined) delete globalThis[k]; else globalThis[k] = before[k]; });
  Object.assign(globalThis, { window: { devicePixelRatio: 1 }, document: { baseURI: "https://arcade.botbento.com/", querySelector: () => null, createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => new Proxy({}, { get: (o, k) => o[k] ?? (() => ({ addColorStop() {}, width: 1 })) }) }) }, requestAnimationFrame: run => setImmediate(run), __ART_VERSION__: "test" });
  THREE.TextureLoader.prototype.loadAsync = async url => { asked.push(url); const t = pixels(); t.image.decode = async () => {}; return t; };
  // This harbor also streams its ship, which has tests of its own. A missing file must not hold up the scans.
  GLTFLoader.prototype.loadAsync = async url => { models.push(url); throw new Error("no ship"); };

  const { manifest } = mapWorld("coastalmeridian"), seen = [];
  for (let round = 0; round < 2; round++) {
    const { gl, programs } = notebook(), canvas = { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {} };
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, .05, 900);
    renderer.shadowMap.enabled = true;
    const map = createWorldView({ scene, renderer, manifest, art: await artOf("coastalmeridian"), rig: lightRig(), high: true, tier: "high" });
    renderer.compile(scene, camera);
    const scanned = programs.filter(code => code.includes("scanOpen")), count = programs.length;
    assert.equal(scanned.length, 3);
    for (const code of scanned) assert.ok(!code.includes("#include"), "every chunk was found");
    const { uniforms } = compile(surfaces(map).get("wall")), mix = uniforms.uScanMix.value;
    assert.equal(asked.length, round ? 4 : 0, "the first frame waits for no file");
    await map.details.start();
    assert.equal(asked.length, 4, "decoded files are kept for a rematch");
    assert.equal(models.length, round + 1, "the ship was asked for beside them");
    for (const name of SCANS) assert.ok(asked.some(url => url.includes(`/blockzero/tex/${name}.webp?v=test`)), name);
    for (let i = 0; i < 90; i++) map.update(1 / 60, camera, 900);
    assert.deepEqual([mix.x, mix.y], [1, 1]);
    renderer.compile(scene, camera); assert.equal(programs.length, count, "the swap is a uniform, not a new program");
    const textures = ["uConcreteNor", "uConcreteArm", "uMasonryNor", "uMasonryArm"].map(k => uniforms[k].value), freed = new Set();
    for (const t of textures) { assert.ok(!seen.includes(t)); seen.push(t); t.addEventListener("dispose", () => freed.add(t)); }
    map.dispose(); assert.equal(freed.size, 4);
    assert.equal(uniforms.uMasonryNor.value, null);
  }
});

// ---- Sun halo.
test("only maps with a daytime or sunset sun scatter light, and only in the open", () => {
  for (const { id } of maps()) {
    const { manifest } = mapWorld(id), glow = sunGlow(manifest), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    if (manifest.night) assert.equal(glow, 0, id); else assert.ok(glow > .1 && glow <= 1, id + " " + glow);
    const map = createWorldView({ scene, manifest, rig: lightRig(), high: true }), sun = scene.userData.sunScatter;
    assert.equal(sun.strength, glow); assert.equal(sun.dir, map.sunDir);
    if (glow) {
      const settle = () => { for (let i = 0; i < 240; i++) map.update(1 / 60, camera, 900); return sun.open; };
      camera.position.set(0, 500, 0); assert.ok(settle() > .999, id);
      const room = manifest.indoor.find(([a, , c, d, , f]) => d - a > 3.4 && f - c > 3.4);
      if (room) { camera.position.set((room[0] + room[3]) / 2, (room[1] + room[4]) / 2, (room[2] + room[5]) / 2); assert.ok(settle() < .001, id + " indoors"); camera.position.y = 500; assert.ok(settle() > .999); }
    }
    map.dispose(); assert.equal(scene.userData.sunScatter, undefined);
  }
  assert.ok(sunGlow(mapWorld("testsite").manifest) > sunGlow(mapWorld("coastalmeridian").manifest), "a low golden sun scatters more than a high white one");
});

function screen(width = 1280, height = 720) {
  const targets = new Set(), freed = new Set();
  // Kept apart from the call below, which would allocate a closure's context every time.
  const follow = to => { targets.add(to); to.addEventListener("dispose", () => freed.add(to)); };
  const renderer = {
    getContext() {}, info: { reset() {}, autoReset: true }, autoClear: true, toneMapping: 0, capabilities: { maxSamples: 8 }, domElement: { clientWidth: width, clientHeight: height },
    getDrawingBufferSize: v => v.set(width, height), shadowMap: {}, clear() {}, clearDepth() {},
    setRenderTarget(to) { this.to = to; if (to && !targets.has(to)) follow(to); },
    render(scene) { this.log?.(scene, this.to); },
  };
  return { renderer, targets, freed };
}
function stageOf(t, settings, sun = { dir: new THREE.Vector3(.6, .4, -.7).normalize(), strength: .8, open: 1 }) {
  globalThis.window = { devicePixelRatio: 1 }; globalThis.Image = class {};
  t.after(() => { delete globalThis.window; delete globalThis.Image; });
  const camera = new THREE.PerspectiveCamera(64, 16 / 9, .05, 900), world = { userData: { sunScatter: sun } }, gear = screen();
  const look = (dir, roll = 0) => { camera.position.set(12, 3, -8); camera.up.set(Math.sin(roll), Math.cos(roll), 0); camera.lookAt(camera.position.clone().add(dir)); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); };
  const post = createPost({ renderer: gear.renderer, camera, scenes: { world, hands: { visible: false }, handsCamera: {} }, settings, high: settings.graphics !== "low" });
  return { ...gear, camera, world, sun, look, post, at: post.uniforms.uSunScreen.value };
}
test("the halo sits where the sun is and leaves with it", t => {
  const { camera, world, sun, look, post, at } = stageOf(t, { graphics: "high", aa: "off" }), p = new THREE.Vector3();
  for (const [offset, roll] of [[[0, 0, 0], 0], [[.2, -.1, .1], .3], [[-.3, .1, 0], -.2]]) {
    look(sun.dir.clone().add(p.set(...offset)), roll); post();
    p.copy(camera.position).addScaledVector(sun.dir, 1e5).project(camera);
    assert.ok(Math.abs(at.x - (p.x * .5 + .5)) < 1e-3 && Math.abs(at.y - (p.y * .5 + .5)) < 1e-3);
    assert.ok(at.z > .99 && Math.abs(at.w - .8) < 1e-9);
  }
  // It fades as the sun leaves the picture instead of switching off.
  let last = 1, between = 0;
  for (let turn = 0; turn <= 180; turn++) {
    look(sun.dir.clone().applyAxisAngle(p.set(0, 1, 0), turn * Math.PI / 180)); post();
    assert.ok(at.z <= last + 1e-9 && last - at.z < .12, "turned by " + turn); if (at.z > 0 && at.z < 1) between++; last = at.z;
  }
  assert.ok(between > 5); assert.deepEqual(at.toArray(), [0, 0, 0, 0], "facing away");
  const none = why => { post(); assert.deepEqual(at.toArray(), [0, 0, 0, 0], why); };
  look(sun.dir); post(); assert.ok(at.w > 0);
  sun.open = 0; none("indoors"); sun.open = .5; post(); assert.ok(Math.abs(at.w - .4) < 1e-9); sun.open = 1;
  sun.strength = 0; none("at night"); sun.strength = .8;
  post.overlay = { scene: {}, camera: {}, x: 0, y: 0, width: 10, height: 10 }; none("under a menu"); post.overlay = null;
  delete world.userData.sunScatter; none("no map"); post.dispose();
});

test("the halo adds no pass, no target and no allocation on any preset", t => {
  for (const graphics of ["low", "medium", "auto", "high", "ultra"]) for (const bloom of [true, false]) {
    const settings = { graphics, bloom, aa: "msaa" }, { renderer, targets, freed, look, sun, post, at } = stageOf(t, settings), high = graphics !== "low";
    look(sun.dir); let passes = 0; renderer.log = () => passes++; post();
    const levels = bloomLevels(settings, high); assert.equal(levels, !high || !bloom ? 0 : ["high", "ultra"].includes(graphics) ? 4 : 3);
    assert.equal(at.w > 0, levels > 0, graphics + " " + bloom);
    assert.equal(passes, 2 + (levels ? levels * 2 - 1 : 0)); renderer.log = null;
    for (let i = 0; i < 20000; i++) post();
    let least = Infinity;
    for (let k = 0; k < 8 && least > 20; k++) { collect(); const before = process.memoryUsage().heapUsed; for (let i = 0; i < 20000; i++) post(); least = Math.min(least, (process.memoryUsage().heapUsed - before) / 20000); }
    assert.ok(least < 20, graphics + " leaves " + least.toFixed(0) + " bytes per frame");
    post.dispose(); for (const target of targets) assert.ok(freed.has(target), "a render target leaked");
  }
});

test("the grade measures the disc in its four corners and keeps shapes and corners readable", t => {
  const { renderer, look, sun, post } = stageOf(t, { graphics: "high", aa: "off" }); let grade;
  renderer.log = scene => { const m = scene.children?.[0]?.material; if (m?.uniforms.uSunScreen) grade = m; };
  look(sun.dir); post(); post.dispose();
  assert.match(grade.vertexShader, /if\(uSunScreen\.w>0\.\)/); assert.match(grade.vertexShader, /textureLod\(t,/);
  assert.match(grade.fragmentShader, /if\(uSunScreen\.w>0\.\)\{/);
  assert.ok(grade.fragmentShader.indexOf("uSunScreen.w>0.") < grade.fragmentShader.indexOf("c=film(c)"), "scattered in linear light");
  const halo = grade.fragmentShader.split("if(uSunScreen.w>0.){")[1].split("c*=uExposure")[0];
  assert.doesNotMatch(halo, /texture/, "no extra read per pixel");
  assert.ok(balanced(grade.fragmentShader) && balanced(grade.vertexShader));

  // The tone step on the CPU: it never inverts, deepens the middle and lets go of the dark end.
  assert.match(grade.fragmentShader, /c=mix\(c,c\*c\*\(3\.-2\.\*c\),\.35\*smoothstep\(\.0,\.16,l\)\);/);
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const s = x => x * x * (3 - 2 * x), now = x => x + (s(x) - x) * .35 * smooth(0, .16, x), was = x => x + (s(x) - x) * .28;
  for (let x = .001; x < 1; x += .001) assert.ok(now(x + .001) > now(x), "monotonic at " + x);
  for (const x of [.01, .03, .06]) assert.ok(now(x) > was(x), "dark corners open up at " + x);
  for (const x of [.2, .3, .4]) assert.ok(now(x) < was(x)); for (const x of [.6, .8]) assert.ok(now(x) > was(x));
});
