import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { dressingPlan, dressLevel, instanceDressing } from "../src/games/blockzero/dressing.js";
import { mapLight, palestine, rooftops } from "../src/games/blockzero/flags.js";
import { maps, mapWorld } from "../src/games/blockzero/maps/registry.js";
import { art, captureMaps, webp } from "./blockzero-map-art.mjs";

const gallery = new URL("../docs/performance/blockzero-wave30b/", import.meta.url);
const capture = process.env.BZ_WAVE30B_CAPTURE === "1";
// A "benchmark" view goes first: the shared fixture writes a lobby card from
// the first captured shot, and this wave leaves every card alone.
const views = {
  verdantnexus: {
    benchmark: [7.6, 11.2, -19.6, 4.4, 12.7, -17, 60],
    "woven-flag-backlit": [7.4, 11, -20.4, 3.6, 12.2, -16.4, 62],
  },
  neonquay: {
    benchmark: [6, 6.6, 28, 4, 7.3, 32, 30],
    "night-flag-and-hotcore-lamps": [8.5, 6.9, -3, 5, 7.7, 20, 32],
  },
  froststation: {
    // The parked view from Wave 23A, with the rover in the frustum.
    benchmark: [2, 1.71, -7.7, -1.28, 2.38, 1.2, 76],
    "snow-rocks-and-flag": [24.6, 8.8, -7.4, 27.2, 9.3, -30, 60],
  },
};

// Draw objects at 29b7155: fixtures one by one, fixtures with multi-draw, and
// the flag rig without its sign, which needs a canvas.
const draws = {
  testsite: [3, 2, 2], depot: [3, 1, 2], skydeck: [3, 2, 2], spiredistrict: [3, 1, 2],
  canyonoutpost: [11, 5, 2], coastalmeridian: [11, 5, 2], neonquay: [12, 5, 3], chromehelix: [10, 3, 3],
  neorebirth: [19, 8, 3], froststation: [12, 5, 3], citadelruins: [11, 4, 2], verdantnexus: [5, 3, 2],
};
const ids = Object.keys(draws);
const lamplit = ["neonquay", "chromehelix", "neorebirth", "froststation"];
const scanned = { neonquay: "billboard", chromehelix: "billboard", citadelruins: "cloth",
  canyonoutpost: "cloth", coastalmeridian: "cloth", spiredistrict: "cloth" };

const cache = new Map();
async function model(name) {
  if (cache.has(name)) return cache.get(name);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
  const bytes = readFileSync(new URL("tex/" + name + ".glb", art));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
  cache.set(name, scene);
  return scene;
}
function rig(id, props) {
  const group = new THREE.Group(), owned = [], clock = { value: 0 };
  palestine(group, id, clock, owned, props);
  const get = name => group.getObjectByName(name);
  return { group, owned, clock, cloth: get("Palestinian flags"), poles: get("Roof poles"), lamps: get("Flag uplights"),
    release: () => { for (const o of owned) { o.geometry.dispose(); o.material.dispose(); } } };
}
async function dress(id, { cascades = true, multi = false } = {}) {
  const { manifest } = mapWorld(id), group = new THREE.Group(), handles = [];
  for (const [name, models] of dressingPlan(manifest, "high"))
    handles.push(instanceDressing(group, await model(name), manifest, models, true, cascades, multi));
  return { group, handles };
}
// The source after a material's own patch, before three resolves its chunks.
function compiled(material) {
  const { vertexShader, fragmentShader } = material.isMeshBasicMaterial ? THREE.ShaderLib.basic : THREE.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}
const samplers = source => [...source.matchAll(/uniform\s+(?:highp |lowp |mediump )?sampler\w+/g)].length;
// What a patch adds to the stock shader.
const added = ({ vertexShader, fragmentShader }) => samplers(vertexShader + fragmentShader) -
  samplers(THREE.ShaderLib.standard.vertexShader + THREE.ShaderLib.standard.fragmentShader);

test("all twelve arenas are covered and share one light direction with the map", () => {
  assert.deepEqual(maps().map(m => m.id).sort(), [...ids].sort());
  assert.deepEqual(Object.keys(rooftops).sort(), [...ids].sort());
  for (const id of ids) {
    const { sun, night } = mapWorld(id).manifest, light = mapLight(id);
    assert.ok(light.dir.distanceTo(new THREE.Vector3(...sun.dir).normalize()) < 1e-6, id);
    assert.deepEqual(light.tint.toArray(), sun.color, id);
    assert.equal(light.night, !!night, id);
  }
});

for (const id of ids) test(id + " flies woven, backlit cloth online and offline", async t => {
  const props = await model(id);
  const online = rig(id, props), offline = rig(id, null);
  t.after(() => { online.release(); offline.release(); });
  const { night, dir } = mapLight(id), lit = lamplit.includes(id);
  for (const { cloth, clock, owned, lamps } of [online, offline]) {
    const { vertexShader, fragmentShader, uniforms, side } = cloth.material;
    assert.equal(cloth.material.name, "Woven flag");
    assert.equal(owned.length, draws[id][2]);
    assert.equal(uniforms.clock, clock);
    assert.equal(side, THREE.DoubleSide);
    assert.equal(cloth.geometry.attributes.wind.count, rooftops[id].length * 2 * 33 * 11);
    // The folds bend the normal. The old flat flag had one varying `light`.
    assert.match(vertexShader, /vec3 drape\(vec2 st\)/);
    assert.match(vertexShader, /clothNormal=basis\*normalize\(cross\(du,dv\)\)/);
    assert.doesNotMatch(vertexShader + fragmentShader, /varying float light|float tension/);
    assert.match(fragmentShader, /pow\(clamp\(dot\(V,-L\+n\*\.35\),0\.,1\.\),3\.\)/);
    assert.match(fragmentShader, /float sheer=\(1\.-\.72\*stitch\)\*mix\(\.34,1\.,smoothstep\(\.012,\.021\+px,hem\)\)/);
    // Every transmitted term passes through the seam and hem mask.
    for (const [, term] of fragmentShader.matchAll(/through\+?=([^;]+);/g)) if (!term.startsWith("vec3(0.)")) assert.match(term, /\*sheer$/);
    assert.match(fragmentShader, /peak\)\)\/\(1\.\+\.13\*peak\)/, "bright dye loses hue before it clips");
    assert.ok(uniforms.sunDir.value.distanceTo(dir) < 1e-6);
    assert.equal(fragmentShader.includes("sunTint*(.5*far+1.75*shine"), !night, "warm sun by day");
    assert.equal(fragmentShader.includes("backlight(V,bulb,n)"), lit, "amber uplight at night");
    assert.equal(fragmentShader.includes("sheen*smoothstep(-.25,.7,n.y"), lit, "cool sky rim at night");
    assert.equal(!!lamps, lit);
  }
  const scan = scanned[id] && props.getObjectByName(scanned[id]).material.map;
  assert.equal(online.cloth.material.uniforms.linen.value, scan || undefined);
  assert.equal(samplers(online.cloth.material.fragmentShader), scan ? 1 : 0);
  assert.equal(offline.cloth.material.uniforms.linen.value, undefined);
  assert.equal(samplers(offline.cloth.material.fragmentShader), 0);
  assert.match(offline.cloth.material.fragmentShader, /float thread=weave\(tex,px\);/);
  assert.equal(online.cloth.material.vertexShader, offline.cloth.material.vertexShader);
  if (scan) assert.notEqual(online.cloth.material.customProgramCacheKey(), offline.cloth.material.customProgramCacheKey());
});

test("procedural linen has the mean reflectance of the scanned cloth and settles in the distance", () => {
  // A port of the shader's noise. Only the statistics matter here.
  const fract = v => v - Math.floor(v), step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  const hash = (x, y) => {
    let a = fract(x * .1031), b = fract(y * .1031), c = a;
    const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    a += d; b += d; c += d; return fract((a + b) * c);
  };
  const yarn = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = step(0, 1, x - i), v = step(0, 1, y - j);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const weave = (x, y, px) => .22 + .17 * (yarn(x * 190, y * 9) + yarn(x * 18 + 7, y * 95 + 7) - 1) * (1 - step(.35, 1.1, px * 95))
    + .3 * (Math.abs(Math.sin(x * 420 * 3.14159) * Math.sin(y * 210 * 3.14159)) - .405) * (1 - step(.22, .6, px * 210))
    + .07 * (yarn(x * 7 + 31, y * 3.5 + 31) - .5);
  const spread = [];
  for (const px of [.0004, .004, .03]) {
    const v = Array.from({ length: 20000 }, (_, i) => weave(fract(i * .754877), fract(i * .56984), px));
    const mean = v.reduce((a, b) => a + b) / v.length;
    assert.ok(Math.abs(mean - .22) < .015, "mean " + mean);
    assert.ok(Math.min(...v) > -.12 && Math.max(...v) < .6);
    spread.push(Math.sqrt(v.reduce((n, a) => n + (a - mean) ** 2, 0) / v.length));
  }
  assert.ok(spread[0] > .06 && spread[0] > spread[1] && spread[2] < .02, "contrast " + spread);
});

test("flag lamps burn white in the middle and the poles are brushed metal", () => {
  for (const id of ids) {
    const { poles, lamps, release } = rig(id, null);
    const pole = compiled(poles.material);
    assert.equal(poles.material.customProgramCacheKey(), "flag-pole-brushed");
    assert.match(pole.fragmentShader, /roughnessFactor=clamp\(roughnessFactor\+\.2\*brush/);
    assert.match(pole.vertexShader, /vPole=/);
    assert.equal(added(pole), 0);
    if (lamps) {
      const { fragmentShader } = compiled(lamps.material);
      assert.equal(lamps.material.color.getHexString(), "fff4d8");
      assert.equal(lamps.material.customProgramCacheKey(), "flag-hot-core");
      assert.match(fragmentShader, /mix\(hotCore,diffuseColor\.rgb\*9\.5,1\.-smoothstep/);
    }
    release();
  }
});

test("fixture finishes compile from distinct keys without another texture or draw", async () => {
  const sources = new Map(), seen = new Set();
  for (const id of ids) for (const multi of [false, true]) {
    const { group, handles } = await dress(id, { multi });
    assert.equal(group.children.length, draws[id][+multi], id + (multi ? " multi-draw" : ""));
    group.traverse(o => {
      if (!o.isMesh || o.parent.isBatchedMesh) return;
      const { material } = o, key = material.customProgramCacheKey(), shader = compiled(material), { fragmentShader } = shader;
      assert.equal(sources.get(key) ?? fragmentShader, fragmentShader, "one key, two shaders: " + key);
      sources.set(key, fragmentShader);
      assert.equal(added(shader), 0, "the patch asks for a texture");
      for (const slot of ["normalMap", "roughnessMap", "metalnessMap", "aoMap"]) assert.ok(material[slot], slot);
      const variant = key.split("-").at(-1);
      seen.add(variant);
      const leaf = /canopyMask/.test(fragmentShader), snow = /float powder/.test(fragmentShader), lamp = /hotCore/.test(fragmentShader);
      assert.equal(leaf, ["foliage", "mixed"].includes(variant), key);
      assert.equal(snow, variant === "snow", key);
      assert.equal(lamp, /_l/.test(variant), key);
      assert.equal(!!o.geometry.attributes.finish, variant === "mixed");
      if (/^(desert_trees|shrub)$/.test(o.name)) assert.equal(variant, "foliage");
      if (id === "froststation" && /^(cliff|rock)/.test(o.name)) assert.equal(variant, "snow");
      if (snow) assert.equal(id, "froststation");
    });
    for (const h of handles) h.dispose();
    assert.equal(group.children.length, 0);
  }
  assert.equal(new Set(sources.values()).size, sources.size, "two keys for one shader");
  assert.deepEqual([...seen].sort(), ["flood_light", "foliage", "mixed", "security_light", "snow", "standard", "street_lamp"]);
  const one = pattern => { const hit = [...sources].filter(([k]) => pattern.test(k)); assert.ok(hit.length, pattern); return hit.map(([, s]) => s); };
  for (const s of one(/foliage|mixed/)) assert.match(s, /pow\(clamp\(dot\(wv,-uKeyDir\+wn\*\.4\),0\.,1\.\),3\.\)\*canopyMask/);
  for (const s of one(/snow/)) {
    assert.match(s, /cap=smoothstep\(\.45,\.85,wn\.y\)/);
    assert.match(s, /mix\(cold\*crevice,pack,powder\)/);
    assert.match(s, /glint\*cap/);
  }
  for (const s of one(/standard/)) assert.match(s, /fixEdge\*gloss/);
});

test("street lamps are sodium amber by the water and cyan in the cyberpunk arenas", async () => {
  const glow = {};
  for (const id of ["neonquay", "citadelruins", "neorebirth"]) {
    const { group, handles } = await dress(id);
    const { material } = group.getObjectByName("street_lamp"), { fragmentShader, uniforms } = compiled(material);
    glow[id] = fragmentShader.match(/vec3 glow=mix\(mix\(vec3\(([^)]+)\),vec3\(([^)]+)\)[^;]+,vec3\(([^)]+)\)/).slice(1).map(v => v.split(",").map(Number));
    assert.ok(uniforms.uLampSize.value.y > 0);
    for (const h of handles) h.dispose();
  }
  for (const [id, [rim, mid, hot]] of Object.entries(glow)) {
    const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
    assert.ok(luma(rim) < luma(mid) && luma(mid) < luma(hot) && luma(hot) > 7, id);
    assert.ok(Math.min(...hot) / Math.max(...hot) > .65, id + " core is nearly white");
    assert.equal(rim[2] > rim[0], id === "neorebirth", id);
  }
});

test("batched palms, trees and lanterns carry their finish beside the shared atlas", async () => {
  for (const [id, atlas, kinds] of [
    ["spiredistrict", "spiredistrict", { desert_trees: 1, shrub: 1, street_lamp: 2 }],
    ["coastalmeridian", "coastalmeridian", { palm_date: 1, street_lamp: 2 }],
    ["testsite", "testsite-detail", { palm_date: 1, desert_trees: 1, shrub: 1 }],
  ]) {
    const source = await model(atlas), root = new THREE.Group(), { manifest } = mapWorld(id);
    const release = dressLevel(root, source, id, id === "testsite" ? undefined : manifest.props, id === "testsite");
    assert.equal(root.children.length, 1, "one draw for the whole level");
    const [batch] = root.children, { finish, position } = batch.geometry.attributes;
    assert.equal(finish.count, position.count);
    assert.ok(finish.array instanceof Uint8Array && finish.normalized && finish.itemSize === 4);
    const shader = compiled(batch.material), { fragmentShader, uniforms } = shader;
    assert.equal(batch.material.customProgramCacheKey(), "dressing");
    assert.match(fragmentShader, /canopyMask/);
    assert.match(fragmentShader, /hotCore/);
    assert.equal(added(shader), 0);
    assert.ok(uniforms.uKeyDir.value.distanceTo(new THREE.Vector3(...manifest.sun.dir).normalize()) < 1e-6);
    // Count the vertices of each kind against the source models.
    const found = [0, 0, 0], expected = [0, 0, 0];
    for (let i = 0; i < finish.count; i++) found[finish.array[i * 4 + 3]]++;
    for (const [key, kind] of Object.entries(kinds)) expected[kind] += source.getObjectByName(key).geometry.attributes.position.count;
    assert.deepEqual(found.slice(1), expected.slice(1), id);
    source.traverse(o => assert.ok(!o.geometry?.attributes.finish, "the cached atlas stays as it was"));
    release();
    assert.equal(root.children.length, 0);
  }
});

test("disposal frees every material, geometry and instance buffer this view made", async () => {
  const live = new Set(), watch = r => { if (r && !live.has(r)) { live.add(r); r.addEventListener("dispose", () => live.delete(r)); } };
  for (const id of ids) {
    const flags = rig(id, await model(id));
    for (const o of flags.owned) { watch(o.geometry); watch(o.material); }
    flags.release();
    for (const multi of [false, true]) {
      const { group, handles } = await dress(id, { multi });
      const shared = new Set();
      group.traverse(o => {
        if (!o.isMesh) return;
        watch(o.material);
        if (o.isInstancedMesh) { watch(o); shared.add(o.geometry); } else watch(o.geometry);
      });
      let kept = 0;
      for (const g of shared) g.addEventListener("dispose", () => kept++);
      for (const h of handles) h.dispose();
      assert.equal(kept, 0, "atlas geometry belongs to the map cache");
    }
    assert.deepEqual([...live].map(r => r.type), [], id);
  }
});

test("a settled frame allocates nothing for the dressed fixtures", async t => {
  const { group, handles } = await dress("neonquay");
  const frustum = new THREE.Frustum(), camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 400);
  frustum.setFromProjectionMatrix(camera.projectionMatrix);
  const frame = () => { for (let i = 0; i < 20000; i++) for (const h of handles) h.update(frustum); };
  const versions = () => group.children.map(o => [o.instanceMatrix.version, o.count]);
  frame(); frame();
  const before = versions(), costs = [];
  for (let i = 0; i < 5; i++) { const from = process.memoryUsage().heapUsed; frame(); costs.push(process.memoryUsage().heapUsed - from); }
  const cost = costs.sort((a, b) => a - b)[2] / 20000;
  t.diagnostic(cost.toFixed(2) + " B per frame");
  assert.ok(cost < 4, cost + " B per frame");
  assert.deepEqual(versions(), before, "no buffer is uploaded again");
  for (const h of handles) h.dispose();
});

test("three proofs ship at 1920 × 1080", { skip: capture }, () => {
  for (const [id, shots] of Object.entries(views)) for (const name of Object.keys(shots)) if (name !== "benchmark") {
    const file = new URL(id + "-" + name + ".webp", gallery);
    assert.ok(existsSync(file), file.pathname);
    assert.deepEqual(webp(readFileSync(file)), [1920, 1080]);
  }
});

const browser = capture || process.env.BZ_PLAYWRIGHT;
test("SwiftShader draws the flags and fixtures within the parked budgets", { skip: !browser, timeout: 420000 }, t =>
  captureMaps(t, views, capture ? gallery : null, "wave30b", "wave30b", { froststation: 65, neonquay: 60, verdantnexus: 75 }));

// Every program on every map, with the real atlases and without any. The
// lighting matches a High match: a shadowed sun, an environment and fog.
const entry = `
import * as THREE from "three";
import { loadMapArt, setArtBudget } from "/src/games/blockzero/assets.js";
import { dressingPlan, dressLevel, instanceDressing } from "/src/games/blockzero/dressing.js";
import { palestine } from "/src/games/blockzero/flags.js";
import { mapWorld } from "/src/games/blockzero/maps/registry.js";
const renderer=new THREE.WebGLRenderer(), gl=renderer.getContext();
const device=gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
if(!device.includes("SwiftShader")) throw Error(device);
renderer.setSize(320,180);renderer.shadowMap.enabled=true;
renderer.debug.onShaderError=(gl,program,v,f)=>{throw Error(gl.getShaderInfoLog(v)+gl.getShaderInfoLog(f)+gl.getProgramInfoLog(program))};
setArtBudget("high");
// Three keeps one lookup texture for every standard material until the
// renderer goes. Draw one now, so the counts below start after it.
{
  const scene=new THREE.Scene(), ball=new THREE.Mesh(new THREE.SphereGeometry(),new THREE.MeshStandardMaterial());
  scene.add(ball,new THREE.DirectionalLight());renderer.render(scene,new THREE.PerspectiveCamera());
  ball.geometry.dispose();ball.material.dispose();
}
function samplers({program}) {
  let n=0;
  for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
    const {type,size}=gl.getActiveUniform(program,i);
    if([gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_3D,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_ARRAY_SHADOW,
      gl.SAMPLER_CUBE_SHADOW,gl.INT_SAMPLER_2D,gl.UNSIGNED_INT_SAMPLER_2D].includes(type)) n+=size;
  }
  return n;
}
window.check=async (id,offline)=>{
  const {manifest}=mapWorld(id), art=offline?null:await loadMapArt(id,manifest);
  const start={...renderer.info.memory};
  const scene=new THREE.Scene(), group=new THREE.Group(), owned=[], handles=[], releases=[];
  const sun=new THREE.DirectionalLight(0xffffff,3);sun.position.fromArray(manifest.sun.dir).multiplyScalar(60);sun.castShadow=true;
  scene.add(group,sun,new THREE.HemisphereLight());
  palestine(group,id,{value:1.3},owned,art?.props);
  if(art) {
    const night=!!manifest.night;
    for(const [name,models] of dressingPlan(manifest,"high")) for(const multi of [false,true])
      handles.push(instanceDressing(group,await art.loadDressing(name),manifest,models,true,true,multi));
    if(!night && !manifest.landscape) releases.push(dressLevel(group,art.props,id,manifest.props));
  }
  group.traverse(o=>{o.frustumCulled=false;if(o.isBatchedMesh) o.perObjectFrustumCulled=false;});
  const camera=new THREE.PerspectiveCamera(70,16/9,.1,900);camera.position.set(3,9,3);camera.lookAt(0,8,-20);
  renderer.render(scene,camera);
  const keys=renderer.info.programs.map(p=>p.cacheKey.split(",").find(k=>/^(fixture|woven|flag|dressing)/.test(k))).filter(Boolean);
  const most=Math.max(...renderer.info.programs.map(samplers));
  const error=gl.getError(), calls=renderer.info.render.calls;
  for(const h of handles) h.dispose(); for(const r of releases) r();
  for(const o of owned) {o.geometry.dispose();o.material.map?.dispose();o.material.dispose();}
  // The atlases are the map cache's own. Release them too, then nothing is left.
  sun.shadow.map?.dispose();sun.dispose();
  art?.props?.traverse(free);for(const s of Object.values(art?.dressing??{})) (await s).traverse(free);
  function free(o){o.geometry?.dispose();for(const v of Object.values(o.material??{})) if(v?.isTexture) v.dispose();o.material?.dispose();}
  return {keys,most,error,calls,left:[renderer.info.memory.geometries-start.geometries,renderer.info.memory.textures-start.textures,renderer.info.programs.length]};
};`;
test("SwiftShader links every flag and fixture program on all twelve maps, online and offline", { skip: !browser, timeout: 420000 }, async t => {
  const { build } = await import("vite"), { chromium } = await import(process.env.BZ_PLAYWRIGHT || "playwright");
  const { output } = await build({ configFile: false, logLevel: "error", define: { __ART_VERSION__: '"wave30b"' },
    plugins: [{ name: "wave30b", resolveId: k => k === "check" ? "\0check" : null, load: k => k === "\0check" ? entry : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022", rolldownOptions: { input: "check", output: { entryFileNames: "check.js" } } } });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const chrome = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || process.env.CHROME_BIN,
    env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox"] });
  t.after(() => chrome.close());
  const page = await chrome.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID|GL_INVALID|THREE/.test(m.text())) errors.push(m.text()); });
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><body><script type="module" src="/check.js"></script>' });
    if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) });
    return path.startsWith("/blockzero/") ? route.fulfill({ path: "public" + path }) : route.fulfill({ status: 404 });
  });
  await page.goto("http://localhost/");
  await page.waitForFunction(() => typeof window.check === "function");
  const linked = new Set();
  for (const id of ids) for (const offline of [true, false]) {
    const { keys, most, error, calls, left } = await page.evaluate(([id, offline]) => window.check(id, offline), [id, offline]);
    const tag = id + (offline ? " offline" : " online");
    t.diagnostic(tag + " — " + keys.length + " programs, " + most + " samplers at most, " + calls + " draws");
    assert.deepEqual(errors, [], tag);
    assert.equal(error, 0, tag);
    assert.ok(most <= 15, tag + " " + most + " samplers");
    assert.ok(keys.some(k => k.startsWith("woven-flag-")), tag);
    assert.deepEqual(left, [0, 0, 0], tag + " leaks geometries, textures or programs");
    for (const k of keys) linked.add(k.split("-").at(-1));
  }
  for (const k of ["foliage", "mixed", "snow", "street_lamp", "flood_light", "security_light", "standard", "dressing"]) assert.ok(linked.has(k), k);
});
