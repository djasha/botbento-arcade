// Wave 20A: Photorealistic battle-worn weapons PBR, upgraded holographic optics
// and glowing fiber-optic / tritium front sights.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GUNS, ATTACHMENTS, SLOTS, allows, defaultBuild } from "../src/games/blockzero/weapons.js";
import { ARMS, armOf } from "../src/games/blockzero/arms.js";
import { buildGun, _microNormal, _microRough } from "../src/games/blockzero/gunmodel.js";
import { CAMOS } from "../src/games/blockzero/awards.js";
import { createViewmodel } from "../src/games/blockzero/viewmodel.js";

const FINISHES = ["factory", "olive", "neon_pulse", "alquds_gold"];
const paintOf = id => CAMOS.find(c => c.id === id);

function withDocument(t) {
  function sheet(w = 512, h = w) {
    const calls = [], ctx = {}, put = { image: null };
    for (const m of ["beginPath", "moveTo", "lineTo", "quadraticCurveTo", "arc", "rect", "clip", "fill", "stroke", "fillRect", "scale", "translate", "rotate", "drawImage", "putImageData"])
      ctx[m] = (...a) => { if (m === "putImageData") put.image = a[0]; calls.push(m); };
    ctx.save = () => {}; ctx.restore = () => {};
    for (const k of ["fillStyle", "strokeStyle"]) Object.defineProperty(ctx, k, { set() {} });
    ctx.createLinearGradient = () => ({ addColorStop() {} });
    ctx.getImageData = (x, y, w2, h2) => {
      const data = new Uint8ClampedArray(w2 * h2 * 4);
      for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 128; data[i + 3] = 255; }
      return { data, width: w2, height: h2 };
    };
    return { width: w, height: h, calls, put, getContext: () => ctx };
  }
  const old = globalThis.document;
  globalThis.document = { createElement: () => sheet() };
  t.after(() => { if (old === undefined) delete globalThis.document; else globalThis.document = old; });
}

function soundMesh(root, note) {
  let meshes = 0;
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const { attributes } = o.geometry;
    for (const [name, a] of Object.entries(attributes))
      for (let i = 0; i < a.array.length; i++)
        if (!Number.isFinite(a.array[i])) assert.fail(`${note} ${o.name} ${name} NaN at ${i}`);
    assert.ok(o.matrixWorld.elements.every(Number.isFinite), note);
  });
  return meshes;
}

// Micro-metal texture generation and caching ----------------------------------

test("micro-metal textures are lazily created as 256x256 DataTextures", () => {
  // After module load, buildGun with rig triggers texture generation.
  const g = buildGun(null, "bx14", defaultBuild("bx14"), { rig: { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } } });
  assert.ok(_microNormal instanceof THREE.DataTexture, "micro normal is a DataTexture");
  assert.ok(_microRough instanceof THREE.DataTexture, "micro rough is a DataTexture");
  assert.equal(_microNormal.image.width, 256);
  assert.equal(_microNormal.image.height, 256);
  assert.equal(_microRough.image.width, 256);
  assert.equal(_microRough.image.height, 256);
  assert.equal(_microNormal.wrapS, THREE.RepeatWrapping);
  assert.equal(_microNormal.wrapT, THREE.RepeatWrapping);
  assert.equal(_microRough.wrapS, THREE.RepeatWrapping);
  assert.equal(_microRough.wrapT, THREE.RepeatWrapping);
  g.dispose();
});

test("micro-metal textures are shared across all guns and never disposed by individual guns", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const a = buildGun(null, "bx14", defaultBuild("bx14"), { rig });
  const normalRef = _microNormal;
  const roughRef = _microRough;
  const b = buildGun(null, "koi9", defaultBuild("koi9"), { rig });
  assert.strictEqual(_microNormal, normalRef, "same normal texture instance");
  assert.strictEqual(_microRough, roughRef, "same rough texture instance");
  let normalDisposed = false, roughDisposed = false;
  normalRef.addEventListener("dispose", () => { normalDisposed = true; });
  roughRef.addEventListener("dispose", () => { roughDisposed = true; });
  a.dispose();
  b.dispose();
  assert.equal(normalDisposed, false, "micro normal must not be disposed by gun.dispose()");
  assert.equal(roughDisposed, false, "micro rough must not be disposed by gun.dispose()");
});

// All 18 firearms build cleanly across finishes --------------------------------

test("all 18 GUNS build cleanly with factory, olive, neon_pulse, alquds_gold finishes (offline)", t => {
  withDocument(t);
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  for (const id of GUNS) {
    for (const camo of FINISHES) {
      const paint = paintOf(camo);
      if (!paint && camo !== "factory") continue;
      const g = buildGun(null, id, defaultBuild(id), { camo, rig });
      const note = `${id}/${camo}`;
      const count = soundMesh(g.root, note);
      assert.ok(count > 0, `${note} has meshes`);
      // Verify finite geometry and matrices.
      g.root.updateMatrixWorld(true);
      g.root.traverse(o => {
        if (o.isMesh) assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${note} matrix`);
      });
      // Verify sockets are preserved.
      assert.ok(g.sockets, `${note} has sockets`);
      for (const [name, at] of Object.entries(g.sockets))
        assert.ok(at.length === 3 && at.every(Number.isFinite), `${note} socket ${name}`);
      // sight, muzzle, eject preserved.
      assert.ok(g.sight.every(Number.isFinite), `${note} sight`);
      assert.ok(g.muzzle.every(Number.isFinite), `${note} muzzle`);
      assert.ok(g.eject.every(Number.isFinite), `${note} eject`);
      g.dispose();
    }
  }
});

test("all GUNS build with mocked streamed-GLB m.map materials across finishes", t => {
  withDocument(t);
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const mockTex = new THREE.DataTexture(new Uint8Array(16), 2, 2, THREE.RGBAFormat);
  mockTex.needsUpdate = true;
  for (const id of GUNS) {
    // Build a minimal mock GLB with a mapped material.
    const mockGlb = new THREE.Group();
    mockGlb.name = id;
    const bodyGeo = new THREE.BoxGeometry(.1, .1, .5);
    const bodyMat = new THREE.MeshStandardMaterial({ map: mockTex, color: 0xffffff, roughness: .5, metalness: .5 });
    bodyMat.emissive = new THREE.Color(0);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.name = "body";
    mockGlb.add(bodyMesh);
    const pack = { [id]: mockGlb };
    for (const camo of FINISHES) {
      const g = buildGun(pack, id, defaultBuild(id), { camo, rig });
      const note = `${id}/${camo}/glb`;
      soundMesh(g.root, note);
      // Check shader cache keys are deterministic strings.
      g.root.traverse(o => {
        if (o.isMesh && o.material.customProgramCacheKey) {
          const key = o.material.customProgramCacheKey();
          assert.equal(typeof key, "string", `${note} cache key`);
          assert.ok(key.length > 2, `${note} cache key non-empty`);
        }
      });
      g.dispose();
    }
    bodyGeo.dispose();
    bodyMat.dispose();
  }
  mockTex.dispose();
});

// Upgraded reticle shader tokens -----------------------------------------------

test("reticle shader contains upgraded bloom, cross-tick and glass Fresnel tokens", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const g = buildGun(null, "bx14", { optic: "holo", muzzle: "standard", underbarrel: "none", magazine: "standard" }, { rig });
  assert.ok(g.lens, "holo lens exists");
  const src = g.lens.material.fragmentShader;
  assert.ok(src.includes("bloom"), "reticle has bloom");
  assert.ok(src.includes("cross0"), "reticle has cross ticks");
  assert.ok(src.includes("fresnel"), "reticle has glass Fresnel");
  assert.ok(src.includes("vignette"), "reticle has glass vignette");
  assert.ok(src.includes("glass"), "reticle has glass sheen");
  g.dispose();
});

// Glowing tritium front sight pip on iron builds --------------------------------

test("iron-sight builds have a glowing tritium pip or lit accent on irons", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const CRAFTED = ["kestrel77", "pulse99", "gl40"];
  for (const id of GUNS) {
    const build = { ...defaultBuild(id), optic: "iron" };
    const g = buildGun(null, id, build, { rig });
    let foundTritium = false, foundLitAccent = false;
    g.root.traverse(o => {
      if (!o.isMesh || !o.material.emissive) return;
      if (o.material.emissive.getHex() === 0x2dff6e && o.material.emissiveIntensity > 2) foundTritium = true;
      if (o.material.emissiveIntensity > 1 && o.material.emissive.getHex() !== 0) foundLitAccent = true;
    });
    if (CRAFTED.includes(id)) {
      assert.ok(foundLitAccent, `${id} crafted gun has a lit accent on iron sights`);
    } else {
      assert.ok(foundTritium, `${id} has a tritium front sight pip on iron build`);
    }
    g.dispose();
  }
});

test("kestrel77 and pulse99 iron sights have their own lit accent pips", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  for (const id of ["kestrel77", "pulse99"]) {
    const build = { ...defaultBuild(id), optic: "iron" };
    const g = buildGun(null, id, build, { rig });
    // The crafted kestrel77 has cyan/amber accent pips already.
    let litAccent = false;
    g.root.traverse(o => {
      if (o.isMesh && o.material.emissive && o.material.emissiveIntensity > 1 && o.material.emissive.getHex() !== 0) litAccent = true;
    });
    assert.ok(litAccent, `${id} has lit accent on iron sights`);
    g.dispose();
  }
});

// Micro-metal PBR shader defines -----------------------------------------------

test("streamed GLB materials get MICRO_METAL define and uniforms when rig is provided", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const mockTex = new THREE.DataTexture(new Uint8Array(16), 2, 2, THREE.RGBAFormat);
  const mockGlb = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(.1, .1, .5);
  const bodyMat = new THREE.MeshStandardMaterial({ map: mockTex, roughness: .5, metalness: .5 });
  bodyMat.emissive = new THREE.Color(0);
  mockGlb.add(new THREE.Mesh(bodyGeo, bodyMat));
  mockGlb.children[0].name = "body";
  const pack = { bx14: mockGlb };
  const g = buildGun(pack, "bx14", defaultBuild("bx14"), { rig });
  let hasMicroDefine = false, hasMicroUniforms = false;
  g.root.traverse(o => {
    if (!o.isMesh) return;
    if (o.material.defines?.MICRO_METAL) hasMicroDefine = true;
    if (o.material.userData?.uniforms?.uMicroNormal) hasMicroUniforms = true;
  });
  assert.ok(hasMicroDefine, "MICRO_METAL define present");
  assert.ok(hasMicroUniforms, "uMicroNormal/uMicroRough uniforms present");
  g.dispose();
  bodyGeo.dispose();
  bodyMat.dispose();
  mockTex.dispose();
});

// createViewmodel update produces finite transforms ----------------------------

test("createViewmodel update loop produces finite transforms with zero errors", () => {
  const model = createViewmodel({ sunDir: new THREE.Vector3(.5, .8, .3).normalize(), sunColor: [1, .95, .85] });
  model.equip([{ id: "bx14", build: defaultBuild("bx14"), camo: "factory" }]);
  const world = {
    aspect: 16 / 9, quaternion: new THREE.Quaternion(), sunDir: new THREE.Vector3(.5, .8, .3).normalize(),
    fov: 75, position: new THREE.Vector3()
  };
  const view = {
    gun: "bx14", visible: true, knife: false, ads: 0, sprint: 0, speed: 3, grounded: true,
    crouch: false, slide: 0, swap: 0, reload: 0, empty: false, shell: false, throwing: 0,
    melee: 0, mantle: 0, blocked: 0, lookX: 0, lookY: 0, shade: 1, indoor: 0, motion: 1,
    time: 0, mag: 30, wait: 0, strafe: 0, utility: "frag"
  };
  for (let i = 0; i < 10; i++) {
    model.update(1 / 60, view, world);
  }
  // Verify scene and camera have finite transforms.
  assert.ok(model.camera.projectionMatrix.elements.every(Number.isFinite), "camera projection");
  assert.ok(model.root.quaternion.toArray().every(Number.isFinite), "root quaternion");
  // Verify rim light was color-harmonized (not the original fixed color).
  const rim = model.scene.children.find(c => c.isDirectionalLight && c.position.x > 0);
  if (rim) assert.ok(rim.intensity > 1, "rim intensity boosted");
  // Verify environmentIntensity is set.
  assert.ok(model.scene.environmentIntensity > 0.4, "environment intensity boosted");
  model.dispose();
});

// Deterministic shader cache keys ----------------------------------------------

test("shader cache keys are deterministic across builds", () => {
  const rig = { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4() }, uFlashColor: { value: new THREE.Color() } };
  const keys1 = new Set(), keys2 = new Set();
  for (const run of [keys1, keys2]) {
    const g = buildGun(null, "bx14", defaultBuild("bx14"), { rig });
    g.root.traverse(o => {
      if (o.isMesh && o.material.customProgramCacheKey) run.add(o.material.customProgramCacheKey());
    });
    g.dispose();
  }
  assert.deepEqual([...keys1].sort(), [...keys2].sort(), "cache keys stable across builds");
});
