import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import * as craft from "../src/pbr-craft.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const near = (a, b, slack = 1e-4) => assert.ok(Math.abs(a - b) <= slack, `${a} is not near ${b}`);

// Runs a material's hooks on three's real shader source, as the renderer would.
function compile(material, type = "standard") {
  const lib = THREE.ShaderLib[type], shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: THREE.UniformsUtils.clone(lib.uniforms) };
  material.onBeforeCompile(shader, null);
  return shader;
}
// Every hook must find its place in the shader. A warning means three moved it.
function quiet(run) {
  const said = [], warn = console.warn;
  console.warn = (...a) => said.push(a.join(" "));
  try { run(); } finally { console.warn = warn; }
  return said;
}

test("noise repeats at its edges, stays in range and never changes between runs", () => {
  const n = 64, a = craft.noiseField(n, { cells: 4, seed: 3 }), b = craft.noiseField(n, { cells: 4, seed: 3 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, craft.noiseField(n, { cells: 4, seed: 4 }));
  assert.ok(a.every(v => v >= 0 && v <= 1));
  // The step over the seam is no larger than the steps inside.
  for (const field of [a, craft.noiseField(n, { cells: [1, 14], octaves: 3 }), craft.crackField(n, { cells: 5 })]) {
    let inside = 0, seam = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const right = Math.abs(field[y * n + x] - field[y * n + (x + 1) % n]), down = Math.abs(field[y * n + x] - field[(y + 1) % n * n + x]);
      if (x === n - 1) seam = Math.max(seam, right); else inside = Math.max(inside, right);
      if (y === n - 1) seam = Math.max(seam, down); else inside = Math.max(inside, down);
    }
    assert.ok(seam <= inside * 1.25, `seam ${seam} against ${inside}`);
  }
});

test("every surface bakes real relief, and roughness is never one flat value", () => {
  for (const kind of craft.CRAFT_KINDS) {
    const b = craft.craftBytes(kind, 64), rough = new Set(), cavity = new Set(); let bent = 0;
    for (let i = 0; i < 64 * 64; i++) {
      const [x, y, z] = [0, 1, 2].map(c => b.normal[i * 4 + c] / 127.5 - 1);
      near(Math.hypot(x, y, z), 1, .03);
      assert.ok(z > 0, kind + " has a normal that points into the surface");
      if (Math.hypot(x, y) > .02) bent++;
      rough.add(b.orm[i * 4 + 1]); cavity.add(b.orm[i * 4]);
      assert.equal(b.detail[i * 4 + 3], b.orm[i * 4 + 1]);
    }
    assert.ok(bent > 200, kind + " is flat");
    assert.ok(rough.size > 4, kind + " has uniform roughness");
    assert.ok(cavity.size > 1 || kind === "steel" || kind === "plaster", kind + " has no hollows");
    assert.equal(craft.craftBytes(kind, 64), b, "bytes are baked once");
  }
  assert.throws(() => craft.craftBytes("jelly"), /Unknown surface/);
});

test("matte and polished surfaces stay apart", () => {
  const mean = kind => { const { orm } = craft.craftBytes(kind, 64); let sum = 0; for (let i = 1; i < orm.length; i += 4) sum += orm[i]; return sum / (orm.length / 4) / 255; };
  for (const dull of ["rock", "sand", "rust", "cloth"]) assert.ok(mean(dull) > .78, dull);
  assert.ok(mean("steel") < .5); assert.ok(mean("water") < .1);
  assert.equal(craft.craftMaps("rock").metalnessMap, undefined);
  assert.ok(craft.craftMaps("steel").metalnessMap);
});

test("map sets share one packed texture and dispose of each texture once", () => {
  const maps = craft.craftMaps("panel", { size: 32, bump: .5, repeat: [2, 3] }); let gone = 0;
  assert.equal(maps.roughnessMap, maps.aoMap); assert.equal(maps.roughnessMap, maps.metalnessMap);
  assert.equal(maps.map.colorSpace, THREE.SRGBColorSpace); assert.equal(maps.normalMap.colorSpace, THREE.NoColorSpace);
  assert.deepEqual(maps.map.repeat.toArray(), [2, 3]); assert.equal(maps.normalScale.x, .5);
  for (const t of new Set([maps.map, maps.normalMap, maps.roughnessMap])) t.addEventListener("dispose", () => gone++);
  new THREE.MeshStandardMaterial({ ...maps }).dispose();
  craft.disposeMaps(maps); assert.equal(gone, 3);
  assert.equal(craft.craftMaps("panel", { size: 32, color: false }).map, undefined);
  craft.craftDetail("rock", { size: 32 }).dispose();
});

test("material hooks fit three's shaders, stack, and keep their uniforms live", () => {
  const sun = { value: new THREE.Vector3(0, .5, -1) }, detail = craft.craftDetail("rock"), said = quiet(() => {
    for (const [type, Material] of [["standard", THREE.MeshStandardMaterial], ["physical", THREE.MeshPhysicalMaterial]]) {
      const m = new Material(); let first = 0;
      m.onBeforeCompile = () => { first++; };
      craft.surfaceDetail(m, { map: detail }); craft.translucent(m, { sun }); craft.hotCore(m, { prism: 6 }); craft.rimLight(m, { sun, strength: .7 }); craft.windBlown(m, { time: 0 });
      const s = compile(m, type);
      assert.equal(first, 1, "the game's own patch still runs");
      assert.equal(s.uniforms.uRimSun, sun); assert.equal(s.uniforms.uSssSun, sun); assert.equal(s.uniforms.uDetail.value, detail); assert.equal(s.uniforms.uRim.value.x, .7);
      for (const name of ["uRimSun", "uSssSun", "uDetail", "vLens"]) assert.match(s.fragmentShader, new RegExp(name));
      for (const src of [s.vertexShader, s.fragmentShader]) assert.equal(src.split("{").length, src.split("}").length);
      m.dispose();
    }
  });
  assert.deepEqual(said, []); detail.dispose();
});

test("cache keys split materials that differ in code and share those that do not", () => {
  const key = (...hooks) => { const m = new THREE.MeshStandardMaterial(); for (const h of hooks) h(m); return m.customProgramCacheKey(); };
  const rim = options => m => craft.rimLight(m, options);
  assert.equal(key(rim({ strength: 1 })), key(rim({ strength: .2, tint: 0xff0000 })));
  assert.notEqual(key(rim({})), key());
  assert.notEqual(key(rim({})), key(rim({ mask: "vColor.r" })));
  assert.notEqual(key(rim({})), key(rim({ shadowed: false })));
  assert.notEqual(key(rim({})), key(rim({}), craft.hotCore));
  assert.notEqual(key(m => craft.hotCore(m, { white: .1 })), key(m => craft.hotCore(m, { white: .9 })));
  const own = m => { m.customProgramCacheKey = () => "mine"; };
  assert.match(key(own, rim({})), /^mine\|rim/);
});

test("a shader without the expected chunk loses one effect and says so once", () => {
  const said = quiet(() => { assert.equal(craft.inject("void main(){}", "#include <nowhere>", "x"), "void main(){}"); craft.inject("", "#include <nowhere>", "x"); });
  assert.equal(said.length, 1); assert.match(said[0], /nowhere/);
  assert.equal(craft.inject("a $& b", "a", "$&$1"), "a\n$&$1 $& b", "GLSL with $ is copied as it stands");
});

test("banners keep a whole hoist, tear at the free edge and flap in their shadow", () => {
  const whole = craft.bannerGeometry({ tatter: 0 }), torn = craft.bannerGeometry({ tatter: .5, seed: 4 });
  assert.ok(torn.index.count < whole.index.count);
  const p = torn.attributes.position, uv = torn.attributes.uv; let hoist = 0, ragged = 0;
  for (let i = 0; i < p.count; i++) { near(uv.getX(i) * 2.4, p.getX(i)); if (i % 19 === 0) { hoist++; assert.equal(p.getX(i), 0); } if (i % 19 === 18 && p.getX(i) < 2.3) ragged++; assert.ok(Number.isFinite(p.getX(i) + p.getY(i))); }
  assert.equal(hoist, 11); assert.ok(ragged > 2);
  const time = { value: 2 }, shadow = craft.windDepth({ time });
  assert.deepEqual(quiet(() => assert.equal(compile(shadow, "depth").uniforms.uFlagTime, time)), []);
  whole.dispose(); torn.dispose(); shadow.dispose();
});

test("contact shadows cover the body and pass their feet to the shader", () => {
  const mesh = craft.createContactShadow({ width: 2, length: 4, soft: .5, feet: [[-1, 1, .1, .2], [1, 1, .1, .2]] });
  mesh.geometry.computeBoundingBox();
  near(mesh.geometry.boundingBox.max.x, 1.5); near(mesh.geometry.boundingBox.max.z, 2.5);
  assert.equal(mesh.material.defines.FEET, 2); assert.equal(mesh.material.depthWrite, false);
  mesh.geometry.dispose(); mesh.material.dispose();
});

test("water takes a painted sky or a mirror", () => {
  const options = { waves: craft.craftDetail("water"), sun: new THREE.Vector3(0, 1, 0), sky: "vec3 craftSky(vec3 d){ return d; }" };
  const plain = craft.createWaterMaterial(options), mirror = { uniforms: { uMirror: { value: null }, uMirrorView: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 } } }, bright = craft.createWaterMaterial({ ...options, mirror });
  assert.doesNotMatch(plain.fragmentShader, /uniform sampler2D uMirror/); assert.match(bright.fragmentShader, /uniform sampler2D uMirror/);
  assert.equal(bright.uniforms.uMirrorOn, mirror.uniforms.uMirrorOn);
  for (const m of [plain, bright]) { assert.match(m.fragmentShader, /craftCaustics/); assert.equal(m.fragmentShader.split("{").length, m.fragmentShader.split("}").length); m.dispose(); }
  options.waves.dispose();
});

// Enough of a renderer to drive the mirror without a GPU.
const stub = draw => ({ isWebGLRenderer: true, shadowMap: { autoUpdate: true }, now: null, getDrawingBufferSize: v => v.set(800, 600), getRenderTarget() { return this.now; }, setRenderTarget(t) { this.now = t; }, clear() {}, render: draw });

test("the mirror sees what still water would show, and leaves the scene as it was", () => {
  const scene = new THREE.Scene(), hide = new THREE.Object3D(), off = new THREE.Object3D(); off.visible = false;
  const camera = new THREE.PerspectiveCamera(60, 4 / 3, .1, 500); camera.position.set(3, 4, 10); camera.lookAt(-2, 1, -20);
  let eye, seen = 0;
  const renderer = stub((s, c) => { seen++; eye = c; assert.equal(hide.visible, false); assert.equal(renderer.shadowMap.autoUpdate, false); });
  const level = .5, mirror = craft.createMirror(renderer, scene, camera, { level, scale: .5, hide: [hide, off, null] });
  assert.equal(mirror.render(), false, "no shadow maps yet"); assert.equal(mirror.render(), true);
  assert.equal(seen, 1); assert.equal(hide.visible, true); assert.equal(off.visible, false); assert.equal(renderer.shadowMap.autoUpdate, true); assert.equal(renderer.now, null);
  assert.deepEqual([mirror.target.width, mirror.target.height], [400, 300]); assert.equal(mirror.uniforms.uMirrorOn.value, 1);
  // A lamp and the point on the water where the viewer sees its image land on one texel.
  const lamp = new THREE.Vector3(-4, 6, -30), image = lamp.clone().setY(level * 2 - lamp.y), spot = camera.position.clone().lerp(image, (camera.position.y - level) / (camera.position.y - image.y));
  near(spot.y, level);
  const at = v => v.clone().applyMatrix4(mirror.uniforms.uMirrorView.value), a = at(lamp), b = at(spot);
  near(a.x, b.x); near(a.y, b.y); assert.ok(a.x > 0 && a.x < 1 && a.y > 0 && a.y < 1);
  // Things under the surface fall in front of the near plane.
  const depth = v => v.clone().applyMatrix4(eye.matrixWorldInverse).applyMatrix4(eye.projectionMatrix).z;
  assert.ok(depth(new THREE.Vector3(-2, level - 1, -12)) < -1); assert.ok(depth(new THREE.Vector3(-2, level + 1, -12)) > -1);
  camera.position.y = .1; assert.equal(mirror.render(), false); assert.equal(mirror.uniforms.uMirrorOn.value, 0);
  mirror.dispose();
});

test("a mirror can skip frames, and puts everything back when a draw fails", () => {
  const camera = new THREE.PerspectiveCamera(); camera.position.y = 5; let seen = 0;
  const lazy = craft.createMirror(stub(() => seen++), new THREE.Scene(), camera, { every: 2 });
  for (let i = 0; i < 10; i++) lazy.render();
  assert.equal(seen, 5); assert.equal(lazy.uniforms.uMirrorOn.value, 1); lazy.dispose();
  const hide = new THREE.Object3D(), renderer = stub(() => { throw new Error("lost"); }), mirror = craft.createMirror(renderer, new THREE.Scene(), camera, { hide: [hide] });
  mirror.render(); assert.throws(() => mirror.render(), /lost/);
  assert.equal(hide.visible, true); assert.equal(renderer.now, null); assert.equal(renderer.shadowMap.autoUpdate, true); assert.equal(mirror.uniforms.uMirrorOn.value, 0);
  mirror.dispose();
});

test("without WebGL the extras step aside", () => {
  assert.equal(craft.createMirror(null, null, null), null); assert.equal(craft.createHdrFinish(null, null, null), null); assert.equal(craft.createHdrFinish({}, null, null), null);
  craft.useFilmic(null)();
  const renderer = { toneMapping: THREE.NoToneMapping, toneMappingExposure: 1 }, restore = craft.useFilmic(renderer, .8);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping); assert.equal(renderer.toneMappingExposure, .8);
  restore(); assert.deepEqual(renderer, { toneMapping: THREE.NoToneMapping, toneMappingExposure: 1 });
});

test("each art style carries a full set of starting values", () => {
  const keys = Object.keys(craft.CRAFT_STYLES.gritty).sort();
  assert.deepEqual(Object.keys(craft.CRAFT_STYLES), ["gritty", "twilight", "storybook"]);
  for (const s of Object.values(craft.CRAFT_STYLES)) { assert.deepEqual(Object.keys(s).sort(), keys); assert.ok(s.rough[0] < s.rough[1]); assert.ok(s.bloom.threshold > 1, "only light brighter than white blooms"); }
});

test("the helper needs only three, fetches nothing, and no import runs in a circle", () => {
  const source = fs.readFileSync(path.join(ROOT, "src/pbr-craft.js"), "utf8");
  for (const [, from] of source.matchAll(/^import .* from "(.+)";$/gm)) assert.match(from, /^three(\/addons\/.+)?$/);
  assert.doesNotMatch(source, /https?:\/\/|fetch\(|Math\.random/);
  const done = new Set(), walk = (file, trail) => {
    assert.ok(!trail.includes(file), "circle: " + [...trail, file].map(f => path.relative(ROOT, f)).join(" > "));
    if (done.has(file)) return;
    for (const [, from] of fs.readFileSync(file, "utf8").matchAll(/^(?:import|export)\s[^;]*?from\s*"(\.[^"?]+\.js)"/gm)) walk(path.resolve(path.dirname(file), from), [...trail, file]);
    done.add(file);
  };
  for (const id of ["ironroad", "wreckforge"]) walk(path.join(ROOT, "src/games", id, "index.js"), []);
  assert.ok(done.has(path.join(ROOT, "src/pbr-craft.js"))); assert.ok(done.size > 12);
});
