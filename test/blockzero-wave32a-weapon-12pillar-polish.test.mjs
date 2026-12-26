// Wave 32A: rim, crevice shade and grain on every first-person gun, white-hot
// optics and tritium, and the molten Thermal Katana. Drawing only.
//   BZ_PLAYWRIGHT=<module>   also compile and measure everything in SwiftShader
//   BZ_WAVE32A_CAPTURE=1     and write the three proofs as well
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buildGun, creviceShade, steelRim, _microNormal, _microRough } from "../src/games/blockzero/gunmodel.js";
import { createKatanaLoader } from "../src/games/blockzero/katana-model.js";
import { createPreview } from "../src/games/blockzero/preview.js";
import { createViewmodel, shellCases } from "../src/games/blockzero/viewmodel.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { cleanBuild, GUNS } from "../src/games/blockzero/weapons.js";

const OUTFIT = { optic: "holo", muzzle: "suppressor", underbarrel: "foregrip", magazine: "extended" };
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(setImmediate); };
const meshes = root => { const out = []; root.traverse(o => o.isMesh && out.push(o)); return out; };
const materials = root => new Set(meshes(root).map(m => m.material));

/** What three would hand the driver, before its own chunks are pasted in. */
function compile(m) {
  if (m.isShaderMaterial) return { vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, uniforms: m.uniforms };
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { vertexShader, fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader);
  return shader;
}
const samplers = code => { let n = 0; for (const [, names] of code.matchAll(/uniform\s+sampler\w+\s+([^;]+);/g)) n += names.split(",").length; return n; };
function sound({ vertexShader, fragmentShader }, note) {
  for (const code of [vertexShader, fragmentShader]) {
    for (const [a, b] of ["{}", "()"]) assert.equal(code.split(a).length, code.split(b).length, note + " " + a + b);
    assert.doesNotMatch(code, /undefined|NaN|\[object/, note);
  }
}

/** A streamed gun as the loader delivers it: one textured body. */
function streamed(options = {}) {
  const map = new THREE.Texture(), root = new THREE.Group(), body = new THREE.Group(); body.name = "body"; root.add(body);
  const material = new THREE.MeshStandardMaterial({ map, normalMap: map, roughnessMap: map, metalnessMap: map, aoMap: map });
  body.add(new THREE.Mesh(new THREE.BoxGeometry(.05, .1, .4), material));
  return buildGun({ bx14: root }, "bx14", cleanBuild("bx14"), { rig: lightRig(), ...options });
}

const bytes = readFileSync(new URL("../public/blockzero/tex/katana.glb", import.meta.url));
async function model() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: "EXT_texture_webp", loadTexture: async () => new THREE.Texture() }));
  return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "")).scene;
}

// Weapons --------------------------------------------------------------------

test("every gun, streamed or offline, gets the rim, the crevice shade and two kinds of surface", () => {
  const check = (gun, note) => {
    let lit = 0;
    for (const m of materials(gun.root)) {
      const shader = compile(m); sound(shader, note);
      if (!m.defines?.TACTILE) continue;
      lit++;
      const f = shader.fragmentShader, v = shader.vertexShader;
      // Pillar 9: grazing edges on the side of the light, before the colour is written.
      assert.match(f, /smoothstep\(-\.12,\.62,toLight\)/, note);
      assert.match(f, /directionalLights\[0\]\.direction/, note);
      assert.ok(f.indexOf("outgoingLight+=tint*dye*rim") < f.indexOf("#include <opaque_fragment>"), note + " rim lands before output");
      assert.match(f, /uGild/, note + " gold holds back");
      // Pillar 4: measured against the gun's own up, and only ever darker.
      assert.match(v, /vCrown=normalize\(mat3\(modelViewMatrix\)\*vec3\(0\.,1\.,0\.\)\)/, note);
      assert.ok(f.indexOf("float hollow=") > f.indexOf("#include <aomap_fragment>"), note + " after the baked occlusion");
      // Pillars 1 and 3.
      assert.match(f, /polymer=1\.-smoothstep\(\.16,\.52,metalnessFactor\)/, note);
      assert.equal(f.includes("vGrain"), !m.defines.MICRO_METAL || f.includes("#else"), note);
    }
    assert.ok(lit > 0, note);
  };
  for (const id of GUNS) for (const build of [{ optic: "iron" }, OUTFIT]) {
    const gun = buildGun(null, id, cleanBuild(id, build), { rig: lightRig() }); check(gun, id + " offline"); gun.dispose();
  }
  const gun = streamed(); check(gun, "streamed"); gun.dispose();
});

test("the look costs no sampler, no extra texture read and no uniform of its own", () => {
  const gun = streamed(), [m] = [...materials(gun.root)].filter(m => m.defines?.MICRO_METAL), { fragmentShader: f, uniforms } = compile(m);
  assert.equal(samplers(f) - samplers(THREE.ShaderLib.standard.fragmentShader), samplers("uniform sampler2D uMicroNormal, uMicroRough;uniform sampler2D uSkins, uSurface;uniform sampler2D uNeon;"));
  assert.equal(uniforms.uMicroNormal.value, _microNormal); assert.equal(uniforms.uMicroRough.value, _microRough);
  // The grain used to be read twice in one place. The second read is now the polymer's stipple.
  assert.equal(f.match(/texture2D\(uMicroRough/g).length, 2); assert.equal(f.match(/texture2D\(uMicroNormal/g).length, 1);
  assert.deepEqual(Object.keys(uniforms).sort(), ["uAmbient", "uCamo", "uFlash", "uFlashColor", "uGild", "uMicroNormal", "uMicroRough", "uSheen"]);
  for (const code of [steelRim(1), creviceShade("vCrown")]) assert.doesNotMatch(code, /texture|uniform|sampler/);
  gun.dispose();
  // Exported models are built without a rig and keep the plain shader.
  const plain = streamed({ rig: undefined }); for (const m of materials(plain.root)) assert.equal(m.defines?.TACTILE, undefined); plain.dispose();
});

test("each program key names exactly one shader", async () => {
  const seen = new Map(), add = m => {
    const { vertexShader, fragmentShader } = compile(m), key = m.type + "|" + (m.isShaderMaterial ? m.fragmentShader : m.customProgramCacheKey()) + "|" + JSON.stringify(m.defines ?? {}) + "|" + ["map", "normalMap", "aoMap", "emissiveMap"].map(k => Number(Boolean(m[k])));
    const code = vertexShader + fragmentShader; if (seen.has(key)) assert.equal(seen.get(key), code, key.slice(0, 80)); else seen.set(key, code);
  };
  const guns = [streamed(), streamed({ rig: undefined, camo: "olive" })];
  for (const id of GUNS) for (const build of [{ optic: "iron" }, OUTFIT]) guns.push(buildGun(null, id, cleanBuild(id, build), { rig: lightRig() }));
  for (const g of guns) for (const m of materials(g.root)) add(m);
  const blade = await createKatanaLoader(model)(); for (const m of materials(blade)) add(m);
  const custom = [...materials(blade), ...guns.flatMap(g => [...materials(g.root)])].filter(m => m.isMeshStandardMaterial && Object.hasOwn(m, "customProgramCacheKey"));
  const keys = new Set(custom.map(m => m.customProgramCacheKey()));
  for (const name of ["bz:tritium-core", "bz:katana_edge", "bz:katana_blade", "bz:katana_hilt"]) assert.ok(keys.has(name), name);
  for (const m of custom) assert.match(m.customProgramCacheKey(), /^bz:/);
  // Two different sources never share a key, and the untextured guns still share one program.
  assert.equal([...keys].filter(k => k.startsWith("bz:gunblock")).length, 1);
  guns.forEach(g => g.dispose()); blade.userData.dispose();
});

// Meshes per gun on iron sights and fully outfitted, counted at 71b777e.
const DRAWS = { bx14: [9, 15], koi9: [8, 14], breach12: [6, 14], longbow: [8, 14], m9: [9, 10], vectors: [8, 14], sunbird: [10, 16], scout: [10, 16], magnum: [6, 11], tern: [10, 16],
  osprey: [9, 15], wasp: [11, 17], nightjar: [9, 14], gale12: [9, 17], heron: [11, 17], gl40: [25, 30], kestrel77: [14, 21], pulse99: [15, 22] };
test("no gun gained a draw call", () => {
  for (const id of GUNS) for (const [i, build] of [{ optic: "iron" }, OUTFIT].entries()) {
    const gun = buildGun(null, id, cleanBuild(id, build), { rig: lightRig() }); assert.equal(meshes(gun.root).length, DRAWS[id][i], id); gun.dispose();
  }
});

// Optics and tritium ---------------------------------------------------------

test("the collimated reticle has a white-hot heart, a red halo, four arcs and coated glass", () => {
  for (const optic of ["holo", "reflex", "acog"]) {
    const gun = buildGun(null, "bx14", cleanBuild("bx14", { optic }), { rig: lightRig() }), m = gun.lens?.material;
    if (!m) { gun.dispose(); continue; }
    const f = m.fragmentShader; sound(compile(m), optic);
    assert.match(f, /c=mix\(c,vec3\(1\.,\.97,\.90\)\*11\.,hotCore\)\*uOn/); assert.match(f, /vec3 c=vec3\(1\.,\.030,\.018\)/);
    for (const word of ["halo", "gap", "cross0", "bloom", "fresnel", "slant"]) assert.ok(f.includes(word), word);
    assert.equal(samplers(f), 0); assert.equal(m.toneMapped, false); assert.deepEqual(Object.keys(m.uniforms).sort(), ["uEye", "uHalf", "uKind", "uOn"]);
    gun.dispose();
  }
});

test("every iron sight carries one tritium bead with a hot core, and the crafted guns gained theirs in place", () => {
  for (const id of GUNS.filter(id => id !== "gl40")) {
    const gun = buildGun(null, id, cleanBuild(id, { optic: "iron" }), { rig: lightRig() });
    const beads = meshes(gun.root).filter(m => m.material.customProgramCacheKey() === "bz:tritium-core"); assert.ok(beads.length > 0, id);
    for (const { geometry, material: m } of beads) {
      assert.equal(m.emissive.getHex(), 0x2dff6e, id); assert.ok(m.emissiveIntensity > 2); assert.equal(m.toneMapped, false);
      const f = compile(m).fragmentShader; assert.match(f, /hotCore=smoothstep\(\.80,\.95,face\)/); assert.match(f, /mix\(totalEmissiveRadiance\*\(\.38\+\.72\*face\),vec3\(1\.,\.97,\.90\)/);
      // The core follows the normal, so the bead has to be round. It is a pip, not a lamp.
      geometry.computeBoundingSphere(); assert.ok(geometry.boundingSphere.radius < .0024, id + " " + geometry.boundingSphere.radius);
    }
    gun.dispose();
  }
});

// Thermal Katana -------------------------------------------------------------

test("the edge burns white, then orange, then crimson; steel and cord get their own finish", async () => {
  const root = await createKatanaLoader(model)(), of = name => compile(root.getObjectByName(name).material);
  const edge = of("katana_edge"), blade = of("katana_blade"), hilt = of("katana_hilt");
  for (const [name, shader] of Object.entries({ edge, blade, hilt })) { sound(shader, name); assert.equal(samplers(shader.fragmentShader), samplers(THREE.ShaderLib.standard.fragmentShader), name); }
  assert.match(edge.fragmentShader, /float hotCore=smoothstep\(/); assert.match(edge.fragmentShader, /sin\(vEmissiveMapUv\.x\*61\.-uHeat\.x\*5\.3\)/, "heat travels along the blade");
  // Hue at each stop: hotter means greener and bluer on top of the same red.
  const stops = [...edge.fragmentShader.matchAll(/vec3\((\d*\.\d*),(\d*\.\d*),(\d*\.\d*)\)/g)].map(m => m.slice(1).map(Number));
  const [crimson, scarlet, orange, white] = stops; assert.equal(stops.length, 4);
  assert.ok(crimson[0] < scarlet[0] && scarlet[0] < orange[0] && orange[0] < white[0]); assert.ok(scarlet[1] / scarlet[0] < .1 && orange[1] / orange[0] < .25 && white[1] / white[0] > .8 && white[2] / white[0] > .4);
  assert.match(blade.fragmentShader, /float forged=/); assert.match(blade.fragmentShader, /rim=power\*pow\(graze/); assert.doesNotMatch(edge.fragmentShader, /rim=power/, "a lamp has no rim");
  assert.match(hilt.fragmentShader, /float cord=/); assert.match(hilt.fragmentShader, /float hollow=/); assert.match(hilt.vertexShader, /vCrown=/);
  root.userData.dispose();
});

test("the hot band sits on the real cutting edge of the model", async () => {
  // The shader reads height off the atlas. If the blade is ever laid out again this must move with it.
  const root = await createKatanaLoader(model)(), mesh = root.getObjectByName("katana_edge"), { position, uv } = mesh.geometry.attributes, p = new THREE.Vector3(); mesh.updateWorldMatrix(true, false);
  const [, low, span] = compile(mesh.material).fragmentShader.match(/vEmissiveMapUv\.y-([\d.]+)\)\/([\d.]+)/).map(Number); let keen = 0, dull = 0;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld); if (p.z > -.17 || p.z < -.75) continue;
    const bevel = (uv.getY(i) - low) / span; if (p.y < -.0140) { keen++; assert.ok(bevel > .95, "keen " + bevel); } if (p.y > -.0030) { dull++; assert.ok(bevel < .06, "hamon " + bevel); }
  }
  assert.ok(keen > 10 && dull > 10, keen + " " + dull); root.userData.dispose();
});

test("the slash leaves a white thread in an orange sheath, within the light it had", () => {
  const view = createViewmodel({ sunDir: new THREE.Vector3(0, 1, 0), sunColor: [1, 1, 1], katana: async () => null }), m = view.root.getObjectByName("slash trail").material;
  sound(compile(m), "trail"); assert.match(m.fragmentShader, /float hotCore=.*young\)/); assert.match(m.fragmentShader, /mix\(sheath,vec3\(11\.,10\.2,8\.2\),hotCore\)\*rim\*young/); assert.equal(samplers(m.fragmentShader), 0); view.dispose();
});

// Frame cost and lifetime ----------------------------------------------------

async function armed(t) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9); camera.sunDir = new THREE.Vector3(0, 1, 0);
  const hands = createViewmodel({ sunDir: camera.sunDir, sunColor: [1, 1, 1], katana: createKatanaLoader(model) }); await settle();
  let gone = false; const dispose = () => { if (!gone) { gone = true; hands.dispose(); } }; t.after(dispose);
  hands.equip([{ id: "bx14", build: cleanBuild("bx14", OUTFIT) }, { id: "kestrel77", build: cleanBuild("kestrel77", { optic: "iron" }) }]);
  const view = { gun: "bx14", knife: false, visible: true, grounded: true, ads: 0, sprint: 0, speed: 3, slide: 0, throwing: 0, melee: 0, mantle: 0, blocked: 0, lookX: 0, lookY: 0, shade: 1, indoor: 0, strafe: 0, time: 0, reload: 0, swap: 0, mag: 20, motion: 1 };
  return { hands, dispose, step(n, change = {}) { Object.assign(view, change); for (let i = 0; i < n; i++) { view.time += 1 / 60; hands.update(1 / 60, view, camera); } } };
}

test("the spent cases and the blade's heat still allocate nothing", async t => {
  setFlagsFromString("--expose-gc"); const gc = runInNewContext("gc"), pool = shellCases(), at = new THREE.Vector3(0, 0, -.4), turn = new THREE.Quaternion(), root = await createKatanaLoader(model)();
  assert.equal(pool.mesh.count, 12); for (let i = 0; i < 12; i++) pool.eject(at, at, turn, 1);
  for (const [name, work] of [["cases", () => pool.step(0)], ["heat", i => root.userData.pulse(i / 60)]]) {
    const N = 60000, batch = () => { for (let i = 0; i < N; i++) work(i); }; batch(); batch(); let least = Infinity;
    for (let i = 0; i < 10 && least >= .5; i++) { gc(); const before = process.memoryUsage().heapUsed; batch(); least = Math.min(least, (process.memoryUsage().heapUsed - before) / N); }
    t.diagnostic(name + " " + least.toFixed(3) + " bytes a frame"); assert.ok(least < .5, name + " " + least);
  }
  pool.dispose(); root.userData.dispose();
});

test("fighting, aiming, slashing and inspecting add no object, buffer, material or uniform", async t => {
  const { hands, step } = await armed(t); assert.ok(hands.katana); step(5);
  const census = () => { const out = new Set(); hands.scene.traverse(o => { out.add(o); if (o.geometry) { out.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) out.add(a.array ?? a.data.array); }
    for (const m of [o.material].flat()) if (m) { out.add(m); for (const u of Object.values(m.uniforms ?? m.userData.uniforms ?? {})) { out.add(u); if (u.value && typeof u.value === "object") out.add(u.value); } } }); return out; };
  const before = census(), versions = [...before].filter(o => o.isMaterial).map(m => m.version);
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 60; i++) { if (i % 5 === 0) hands.fire(); step(1, { ads: i > 30 ? 1 : 0, knife: false, melee: 0 }); }
    step(30, { knife: true, ads: 0 }); for (let i = 37; i >= 0; i--) step(1, { melee: i / 37 });
    hands.inspect({ alive: true, knife: true, slot: -1 }, { slot: -1, buttons: 0, inspect: true }); assert.equal(hands.inspecting, true); step(160);
  }
  const after = census(); assert.equal(after.size, before.size); for (const o of after) assert.ok(before.has(o));
  assert.deepEqual([...before].filter(o => o.isMaterial).map(m => m.version), versions, "nothing asks for a recompile");
});

test("every material and buffer of a gun, a bead and the blade is freed once; the shared grain is kept", async t => {
  const count = new Map(), watch = o => { count.set(o, 0); o.addEventListener("dispose", () => count.set(o, count.get(o) + 1)); };
  const gun = buildGun(null, "bx14", cleanBuild("bx14", { ...OUTFIT, optic: "iron" }), { rig: lightRig() }); for (const m of meshes(gun.root)) { watch(m.geometry); watch(m.material); } gun.dispose();
  for (const [o, n] of count) assert.ok(n >= 1, o.type);
  let shared = 0; for (const x of [_microNormal, _microRough]) x.addEventListener("dispose", () => shared++);
  const { hands, dispose } = await armed(t), seen = new Map(); const blade = meshes(hands.katana).map(m => m.material);
  for (const m of [...blade, hands.root.getObjectByName("slash trail").material]) { seen.set(m, 0); m.addEventListener("dispose", () => seen.set(m, seen.get(m) + 1)); }
  // The crafted guns share one source. Their beads must not be the shared copy's.
  const bead = meshes(hands.guns.get("kestrel77").root).find(m => m.material.customProgramCacheKey() === "bz:tritium-core"); let freed = 0; bead.material.addEventListener("dispose", () => freed++);
  dispose(); assert.ok([...seen.values()].every(n => n === 1)); assert.equal(freed, 1); assert.equal(shared, 0);
});

test("the MELEE turntable shows the forged blade under the studio lamps and frees it", async t => {
  const old = [globalThis.addEventListener, globalThis.removeEventListener], rect = { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 }; globalThis.addEventListener = globalThis.removeEventListener = () => {};
  t.after(() => { [globalThis.addEventListener, globalThis.removeEventListener] = old; });
  const preview = createPreview({ theatre: { map: {}, post: { overlay: null }, renderer: null }, canvas: { getBoundingClientRect: () => rect }, katana: createKatanaLoader(model), portraits: { get: async () => null } });
  preview.show({ melee: true, rect }); await settle(); for (let i = 0; i < 30; i++) preview.update(1 / 60);
  const blade = preview.scene.getObjectByName("thermal katana"); assert.deepEqual([...materials(blade)].map(m => m.customProgramCacheKey()).sort(), ["bz:katana_blade", "bz:katana_edge", "bz:katana_hilt"]);
  const edge = blade.getObjectByName("katana_edge").material, clock = compile(edge).uniforms.uHeat.value; assert.ok(clock.x > .4, "the heat runs");
  let freed = 0; for (const m of materials(blade)) m.addEventListener("dispose", () => freed++);
  preview.show({ weapon: "bx14", build: cleanBuild("bx14", OUTFIT), camo: "factory", rect }); preview.update(1 / 60); assert.equal(freed, 3); assert.equal(preview.scene.getObjectByName("thermal katana"), undefined);
  // The weapon rim takes its direction from light 0, which has to stay the key.
  const [key] = preview.scene.children.filter(o => o.isDirectionalLight); assert.ok(key.position.y > 0 && key.color.r > key.color.b); preview.dispose();
});

// The real thing in SwiftShader ----------------------------------------------

const gallery = new URL("../docs/performance/blockzero-wave32a/", import.meta.url), capture = process.env.BZ_WAVE32A_CAPTURE === "1";
const street = { map: "neonquay", at: [-17.84, 2.49], to: [-4.16, 2.4, -2.06], gun: "bx14" };
// draws and samplers are what 71b777e needed for the same frame.
const PROOFS = {
  "fp-weapon-holo-hotcore-night": { kind: "hands", ...street, build: OUTFIT, ads: 1, draws: 11, samplers: { "bz:gunM-tactile": 9 } },
  "fp-thermal-katana-hotcore": { kind: "hands", ...street, build: {}, knife: true, inspect: 62, draws: 7, samplers: { "bz:katana_edge": 7, "bz:katana_blade": 7, "bz:katana_hilt": 7 } },
  "gunsmith-turntable-12pillar": { kind: "studio", show: { weapon: "bx14", camo: "factory", build: OUTFIT }, stick: [-.44, -.34], draws: 23, samplers: { "bz:gunM-tactile": 9 } },
};
const ENTRY = `
  import * as T from "three";
  import { mapWorld } from "/src/games/blockzero/maps/registry.js";
  import { createTheatre } from "/src/games/blockzero/theatre.js";
  import { createPost } from "/src/games/blockzero/post.js";
  import { createPreview } from "/src/games/blockzero/preview.js";
  import { buildGun } from "/src/games/blockzero/gunmodel.js";
  import { lightRig } from "/src/games/blockzero/world.js";
  import { CAMOS } from "/src/games/blockzero/awards.js";
  import { loadMapArt, setArtBudget, prepareAssets, gunModel } from "/src/games/blockzero/assets.js";
  import { createMatch } from "/src/games/blockzero/sim.js";
  import { cleanBuild, GUNS } from "/src/games/blockzero/weapons.js";
  import * as lighting from "/src/games/blockzero/quality.js";
  const settings = { graphics: "high", aa: "smaa", shadows: true, bloom: true }, wait = ms => new Promise(r => setTimeout(r, ms));
  let renderer, gl;
  function open() {
    renderer = new T.WebGLRenderer({ powerPreference: "low-power" }); gl = renderer.getContext();
    const device = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL); if (!device.includes("SwiftShader")) throw Error(device);
    renderer.setSize(1920, 1080); renderer.shadowMap.type = T.PCFShadowMap; document.body.appendChild(renderer.domElement); setArtBudget("high");
  }
  /** Samplers the driver kept, by the first word of each program key. */
  function units(scene) {
    const out = {};
    scene.traverse(o => { for (const m of [o.material].flat()) { const p = m && renderer.properties.get(m).currentProgram; if (!p) continue; let n = 0;
      for (let i = 0; i < gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p.program, i); if ([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW].includes(u.type)) n += u.size; }
      const key = m.customProgramCacheKey().split(":").slice(0, 2).join(":"); out[key] = Math.max(out[key] ?? 0, n); } });
    return out;
  }
  const done = extra => { const e = gl.getError(); if (e) throw Error("GL error " + e); return extra; };
  window.draw = async v => {
    open(); let calls, scene;
    if (v.kind === "hands") {
      const world = mapWorld(v.map), loadout = { primary: v.gun, secondary: "m9", builds: { [v.gun]: cleanBuild(v.gun, v.build) } };
      const [art, pack] = await Promise.all([loadMapArt(v.map, world.manifest), prepareAssets(loadout)]);
      const stage = { scene: new T.Scene(), camera: new T.PerspectiveCamera(60, 16 / 9, .05, 900), renderer, setDraw() {} };
      const theatre = createTheatre({ stage, world, art, pack, lighting, high: true, settings }), match = createMatch({ world, mode: "tdm", size: 2, player: { loadout } });
      for (const p of match.list) p.alive = false; const p = match.list[0], [x, z] = v.at, [tx, ty, tz] = v.to;
      Object.assign(p, { alive: true, x, y: 0, z, shield: 0, gun: 0, swap: 0, ads: v.ads ?? 0, knife: !!v.knife, grounded: true, vx: 0, vz: 0, yaw: Math.atan2(x - tx, z - tz), pitch: Math.atan2(ty - 1.6, Math.hypot(x - tx, z - tz)) });
      theatre.attach(match, 0, [0, 1]); theatre.post.resize(); await theatre.map.details.start?.();
      for (let i = 0; i < 100 && v.knife && !theatre.hands.katana; i++) await wait(100);
      const step = () => { theatre.capture(); theatre.capture(); theatre.render(1 / 60, { mode: "play" }); }; for (let i = 0; i < 90; i++) step();
      if (v.inspect) { theatre.hands.inspect({ alive: true, knife: true }, { slot: -1, buttons: 0, inspect: true }); for (let i = 0; i < v.inspect; i++) step(); }
      for (let i = 0; i < 2; i++) { step(); theatre.post(); }
      scene = theatre.hands.scene; const image = renderer.domElement.toDataURL("image/webp", .955);
      renderer.info.reset(); renderer.setRenderTarget(theatre.post.target); renderer.render(scene, theatre.hands.camera); calls = renderer.info.render.calls;
      const out = done({ calls, image, samplers: units(scene) }); theatre.dispose(); theatre.post.dispose(); return out;
    }
    const pack = await prepareAssets(); await gunModel(v.show.weapon); const camera = new T.PerspectiveCamera(60, 16 / 9, .05, 900), hands = new T.Scene(); hands.visible = false;
    const post = createPost({ renderer, lighting, camera, scenes: { world: new T.Scene(), hands, handsCamera: camera }, high: true, settings }); post.resize();
    const preview = createPreview({ theatre: { map: {}, post, renderer }, pack, canvas: renderer.domElement }), rect = { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 };
    preview.show({ ...v.show, build: cleanBuild(v.show.weapon, v.show.build), rect }); preview.stick(...v.stick); for (let i = 0; i < 150; i++) preview.update(1 / 60); for (let i = 0; i < 2; i++) { preview.update(1 / 60); post(); }
    const out = done({ calls: renderer.info.render.calls, image: renderer.domElement.toDataURL("image/webp", .955), samplers: units(preview.scene) });
    // On to the melee slot and back again: nothing may stay on the GPU.
    const held = [], swap = async next => { preview.show({ ...next, rect }); await wait(300); for (let i = 0; i < 5; i++) preview.update(1 / 60); post(); held.push(renderer.info.memory.geometries + "/" + renderer.info.memory.textures); };
    const gun = { ...v.show, build: cleanBuild(v.show.weapon, v.show.build) }; for (let i = 0; i < 3; i++) { await swap({ melee: true }); await swap(gun); }
    preview.dispose(); return done({ ...out, held });
  };
  /** Every offline gun, optic, part and kind of finish through the real compiler. */
  window.offline = async () => {
    open(); const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 16 / 9, .01, 10), rig = lightRig(); camera.position.z = 1; scene.add(new T.HemisphereLight(0xffffff, 0x445566, 2)); for (let i = 0; i < 3; i++) scene.add(new T.DirectionalLight(0xffffff, 2));
    const metals = [undefined, "olive", CAMOS.find(c => c.metal)?.id], builds = [{ optic: "iron", magazine: "fast" }, { optic: "holo", muzzle: "suppressor", underbarrel: "foregrip" }, { optic: "acog", muzzle: "brake", underbarrel: "angled" }, { optic: "scope", muzzle: "compensator", underbarrel: "laser" }, { optic: "reflex" }], left = []; let guns = 0;
    const draw = (id, camo, build) => { const g = buildGun(null, id, cleanBuild(id, build), { rig, camo }); scene.add(g.root); renderer.render(scene, camera); g.dispose(); guns++; };
    for (const id of GUNS) for (const camo of metals) for (const build of builds) draw(id, camo, build);
    // The three guns modelled in code keep one shared source for the session. A second round must add nothing to it.
    left.push(renderer.info.memory.geometries + "/" + renderer.info.memory.textures); for (const id of GUNS) for (const build of builds) draw(id, metals[2], build); left.push(renderer.info.memory.geometries + "/" + renderer.info.memory.textures);
    const shared = new Set(); for (const id of ["gl40", "kestrel77", "pulse99"]) { const g = buildGun(null, id, cleanBuild(id, builds[0]), { rig }); g.root.traverse(o => { if (o.isMesh && o.material.customProgramCacheKey) shared.add(o.geometry); }); g.dispose(); }
    return done({ guns, left, shared: shared.size });
  };`;

async function studio(t) {
  const { build } = await import("vite"), name = process.env.BZ_PLAYWRIGHT || "playwright", loaded = await import(name === "1" ? "playwright" : name), { chromium } = loaded.default ?? loaded;
  const { output } = await build({ configFile: false, logLevel: "error", define: { __ART_VERSION__: JSON.stringify("wave32a") }, plugins: [{ name: "wave32a", resolveId: id => id === "proof" ? "\0proof" : null, load: id => id === "\0proof" ? ENTRY : null }],
    build: { write: false, copyPublicDir: false, minify: false, target: "es2022", rolldownOptions: { input: "proof", output: { entryFileNames: "proof.js" } } } });
  const bundle = new Map(output.map(f => ["/" + f.fileName, f.code ?? f.source]));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome", env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" },
    args: ["--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking"] });
  t.after(() => browser.close());
  return async (errors, call, arg) => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.on("pageerror", e => errors.push(e.stack)); page.on("response", r => { if (!r.ok()) errors.push(r.status() + " " + r.url()); });
    page.on("console", m => { if (m.type() === "error" || /INVALID|OUT_OF_MEMORY|THREE\.WebGLProgram/.test(m.text())) errors.push(m.text()); });
    await page.route("**/*", route => { const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><script type="module" src="/proof.js"></script>' });
      if (bundle.has(path)) return route.fulfill({ contentType: "text/javascript", body: bundle.get(path) }); return path.startsWith("/blockzero/") ? route.fulfill({ path: "public" + path }) : route.fulfill({ status: 404 }); });
    await page.goto("http://localhost/"); await page.waitForFunction(() => window.draw);
    try { return await page.evaluate(([call, arg]) => window[call](arg), [call, arg]); } finally { await page.close(); }
  };
}

test("1080p SwiftShader | no extra draw or sampler, no error, and nothing left behind", { skip: !capture && !process.env.BZ_PLAYWRIGHT, timeout: 480000 }, async t => {
  const run = await studio(t); if (capture) mkdirSync(gallery, { recursive: true });
  await Promise.all([...Object.entries(PROOFS).map(async ([name, proof]) => {
    const errors = [], { image, calls, samplers: used, held } = await run(errors, "draw", proof); t.diagnostic(name + " " + JSON.stringify({ calls, used, held }));
    assert.deepEqual(errors, [], name); assert.equal(calls, proof.draws, name); for (const [key, n] of Object.entries(proof.samplers)) assert.equal(used[key], n, name + " " + key);
    if (held) { assert.equal(held[4], held[2], "the blade is freed"); assert.equal(held[5], held[3], "the gun is freed"); }
    if (capture) writeFileSync(new URL(name + ".webp", gallery), Buffer.from(image.split(",")[1], "base64"));
  }), (async () => {
    const errors = [], result = await run(errors, "offline"); t.diagnostic("offline " + JSON.stringify(result)); assert.deepEqual(errors, []); assert.equal(result.guns, GUNS.length * 20); assert.equal(result.left[0], result.left[1], "a gun leaves nothing behind"); assert.ok(parseInt(result.left[0]) <= result.shared, "only the shared sources stay: " + JSON.stringify(result));
  })()]);
});

test("the three proofs ship at full HD", () => {
  for (const name of Object.keys(PROOFS)) {
    const file = readFileSync(new URL(name + ".webp", gallery)); assert.equal(file.toString("ascii", 0, 4) + file.toString("ascii", 8, 12), "RIFFWEBP");
    const kind = file.toString("ascii", 12, 16), size = kind === "VP8X" ? [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1] : kind === "VP8L" ? [(file.readUInt32LE(21) & 0x3fff) + 1, (file.readUInt32LE(21) >>> 14 & 0x3fff) + 1] : [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
    assert.deepEqual(size, [1920, 1080], name);
  }
});
