import { createContactShadow, createMirror, hook, hotCore, inject, MIRROR, useFilmic } from "../../pbr-craft.js";
import { detailPalette } from "../../world-craft.js";
import { fighterFinish, silkBanners } from "./silk.js";
import { motion } from "../../motion.js";
import * as THREE from "three";
import { ARENA_HALF, MAX_METER, MOVES, createDuel, duelInput } from "./duel.js";
import { FIGHTERS, pickFighter, pickStage } from "./roster.js";
import { buildMortalFighterRig } from "./fighter-mesh.js";
import { buildArenaEnvMap, getCombatMaps } from "./textures.js";
import { createIronveilComposer } from "./post.js";
import {
  createSkeletalFighter,
  getClonedProp,
  getClonedTex,
  getIronveilAssets,
  prepareIronveilAssets,
} from "./assets.js";

const TAU = Math.PI * 2;
const FLASH_WHITE = new THREE.Color(0xffffff);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export async function prepare() {
  return prepareIronveilAssets();
}

function pbr(color, metalness = 0.08, roughness = 0.62, emissive = 0x000000, emissiveIntensity = 0, maps = null) {
  const mat = new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity });
  if (maps?.map) mat.map = maps.map;
  if (maps?.normalMap) {
    mat.normalMap = maps.normalMap;
    mat.normalScale = new THREE.Vector2(maps.normalScale ?? 0.9, maps.normalScale ?? 0.9);
  }
  if (maps?.roughnessMap) mat.roughnessMap = maps.roughnessMap;
  return mat;
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Soft procedural radial sprite texture for volumetric sun/moon halo & drifting ground mist.
function makeSoftGlowTex(innerRgba, outerRgba) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, outerRgba);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Procedural fallback pose driver (used only in Node GLB export & single-file offline HTML).
function setPose(rig, p, t) {
  const s = clamp(t, 0, 1);
  rig.hips.position.y = lerp(rig.hips.position.y, p.hy ?? 0.92, s);
  rig.hips.rotation.x = lerp(rig.hips.rotation.x, p.hrx ?? 0, s);
  rig.hips.rotation.z = lerp(rig.hips.rotation.z, p.hrz ?? 0, s);
  rig.torso.rotation.x = lerp(rig.torso.rotation.x, p.trx ?? 0, s);
  rig.torso.rotation.y = lerp(rig.torso.rotation.y, p.try ?? 0, s);
  rig.head.rotation.x = lerp(rig.head.rotation.x, p.hdx ?? 0, s);
  rig.head.rotation.y = lerp(rig.head.rotation.y, p.hdy ?? 0, s);
  rig.armL.sh.rotation.set(
    lerp(rig.armL.sh.rotation.x, p.alx ?? -0.4, s),
    lerp(rig.armL.sh.rotation.y, p.aly ?? 0.2, s),
    lerp(rig.armL.sh.rotation.z, p.alz ?? 0.35, s),
  );
  rig.armL.elbow.rotation.x = lerp(rig.armL.elbow.rotation.x, p.alex ?? -0.95, s);
  rig.armR.sh.rotation.set(
    lerp(rig.armR.sh.rotation.x, p.arx ?? -0.75, s),
    lerp(rig.armR.sh.rotation.y, p.ary ?? -0.2, s),
    lerp(rig.armR.sh.rotation.z, p.arz ?? -0.25, s),
  );
  rig.armR.elbow.rotation.x = lerp(rig.armR.elbow.rotation.x, p.arex ?? -1.15, s);
  rig.legL.hip.rotation.x = lerp(rig.legL.hip.rotation.x, p.llx ?? -0.36, s);
  rig.legL.knee.rotation.x = lerp(rig.legL.knee.rotation.x, p.llkx ?? 0.50, s);
  rig.legR.hip.rotation.x = lerp(rig.legR.hip.rotation.x, p.lrx ?? 0.28, s);
  rig.legR.knee.rotation.x = lerp(rig.legR.knee.rotation.x, p.lrkx ?? 0.24, s);
}

function heroGuardPose(bob = 0) {
  return {
    hy: 0.91 + bob * 0.028, trx: 0.16, try: -0.46, hdy: 0.44, hdx: -0.09,
    alx: -1.04 + bob * 0.08, aly: 0.24, alz: 0.32, alex: -1.16,
    arx: -0.64 - bob * 0.08, ary: -0.28, arz: -0.34, arex: -1.36,
    llx: -0.42, llkx: 0.54, lrx: 0.28, lrkx: 0.24,
  };
}

function computePose(f, clock) {
  const bob = Math.sin(clock * 5.8 + f.slot * 2.1);
  if (f.state === "ko") return { hy: 0.26, hrx: -1.48, trx: -0.1, alx: -0.3, alz: 1.1, alex: -0.2, arx: 0.2, arz: -1.0, arex: -0.3, llx: 0.1, llkx: 0.15, lrx: -0.1, lrkx: 0.2 };
  if (f.state === "victory") return { hy: 0.96, trx: -0.12, try: 0.24, hdx: -0.16, alx: -0.32, alz: 0.45, alex: -0.5, arx: -2.65 + Math.sin(clock * 4) * 0.12, arz: -0.28, arex: -0.18, llx: -0.18, llkx: 0.18, lrx: 0.18, lrkx: 0.18 };
  if (f.state === "knockdown") return { hy: 0.44, hrx: -1.18, trx: 0.18, alx: -1.2, alz: 0.9, alex: -0.4, arx: -1.0, arz: -0.9, arex: -0.4, llx: -0.8, llkx: 0.6, lrx: -0.6, lrkx: 0.7 };
  if (f.state === "hitstun") return { hy: 0.88, trx: -0.48, try: 0.42, hdx: -0.35, alx: -0.3, alz: 0.85, alex: -0.5, arx: -0.2, arz: -0.85, arex: -0.5, llx: 0.22, llkx: 0.42, lrx: -0.18, lrkx: 0.50 };
  if (f.state === "blockstun") {
    const cr = f.crouching;
    return { hy: cr ? 0.60 : 0.84, trx: cr ? 0.34 : 0.10, try: -0.24, alx: -1.44, aly: -0.45, alz: -0.1, alex: -1.55, arx: -1.44, ary: 0.45, arz: 0.1, arex: -1.55, llx: cr ? -0.95 : -0.46, llkx: cr ? 1.45 : 0.64, lrx: cr ? 0.35 : 0.36, lrkx: cr ? 1.2 : 0.34 };
  }
  if (f.state === "attack" && f.move) {
    const m = MOVES[f.move];
    const active = f.frame >= m.startup && f.frame < m.startup + m.active + 3;
    const wind = f.frame < m.startup;
    const s = active ? 1 : wind ? -0.45 : 0.35;
    switch (f.move) {
      case "jab1": return { hy: 0.90, trx: 0.24 * s, try: 0.68 * s, hdy: -0.58 * s, alx: -1.62 * s - 0.3, alex: active ? -0.05 : -1.2, arx: -0.35, arex: -1.35, llx: -0.48, llkx: 0.60, lrx: 0.38, lrkx: 0.26 };
      case "jab2": return { hy: 0.89, trx: 0.28 * s, try: -0.84 * s, hdy: 0.68 * s, arx: -1.64 * s - 0.3, arex: active ? -0.04 : -1.3, alx: -0.4, alex: -1.25, llx: 0.38, llkx: 0.36, lrx: -0.52, lrkx: 0.58 };
      case "jab3":
      case "heavy": return { hy: 0.92, trx: -0.26 * s, try: 1.18 * s, hdy: -0.78 * s, alx: -0.5, alz: 1.1, arx: -0.4, arz: -0.9, llx: -0.2, llkx: 0.28, lrx: active ? -1.62 : -0.4, lrkx: active ? 0.06 : 1.1 };
      case "sweep": return { hy: 0.46, trx: -0.34, try: 1.08 * s, alx: -0.3, alz: 0.9, arx: 0.2, arz: -0.8, llx: -1.2, llkx: 1.5, lrx: active ? -1.46 : -0.5, lrkx: active ? 0.06 : 1.2 };
      case "airKick": return { hy: 0.90, trx: -0.42, try: 0.58, alx: -0.4, alz: 1.2, arx: -0.6, arz: -1.0, llx: -1.28, llkx: 0.08, lrx: -0.65, lrkx: 1.35 };
      case "special":
      case "super": return { hy: f.move === "super" ? 0.96 : 0.84, trx: active ? 0.38 : -0.25, try: 0, hdx: active ? -0.22 : 0.12, alx: active ? -1.64 : 0.45, aly: active ? -0.2 : 0.5, alz: active ? 0.08 : 0.45, alex: active ? -0.05 : -1.4, arx: active ? -1.64 : 0.45, ary: active ? 0.2 : -0.5, arz: active ? -0.08 : -0.45, arex: active ? -0.05 : -1.4, llx: -0.62, llkx: 0.76, lrx: 0.48, lrkx: 0.34 };
      case "upper": return { hy: 0.98, trx: -0.28, try: -0.98 * s, arx: active ? -2.95 : -0.5, arex: active ? -0.06 : -1.5, alx: 0.3, alz: 0.7, llx: -0.95, llkx: 1.15, lrx: 0.40, lrkx: 0.14 };
      case "grab": return { hy: 0.88, trx: 0.38, alx: -1.48, aly: -0.35, alex: -0.45, arx: -1.48, ary: 0.35, arex: -0.45, llx: -0.46, llkx: 0.62, lrx: 0.40, lrkx: 0.30 };
    }
  }
  if (f.state === "dash") {
    const fwd = Math.sign(f.vx) === f.facing;
    return { hy: 0.82, trx: fwd ? 0.58 : -0.38, alx: fwd ? 0.85 : -1.1, alex: -0.4, arx: fwd ? 0.65 : -1.1, arex: -0.5, llx: fwd ? -0.78 : 0.45, llkx: 0.72, lrx: fwd ? 0.64 : -0.55, lrkx: 0.52 };
  }
  if (f.state === "jump") return { hy: 0.94, trx: 0.18, alx: -1.1, alz: 0.75, alex: -0.8, arx: -0.9, arz: -0.75, arex: -0.8, llx: -0.88, llkx: 1.25, lrx: -0.32, lrkx: 0.95 };
  if (f.state === "crouch") return { hy: 0.56, trx: 0.34, try: -0.34, alx: -1.18, alex: -1.25, arx: -0.90, arex: -1.35, llx: -1.12, llkx: 1.66, lrx: 0.24, lrkx: 1.44 };
  if (f.state === "walk") {
    const cyc = Math.sin(clock * 11.5);
    return { hy: 0.90 + Math.abs(cyc) * 0.04, trx: 0.18, try: -0.36 + cyc * 0.12, hdy: 0.34, alx: -0.92 + cyc * 0.18, alex: -1.16, arx: -0.66 - cyc * 0.18, arex: -1.28, llx: -0.34 + cyc * 0.54, llkx: 0.50 + Math.max(0, -cyc) * 0.45, lrx: 0.26 - cyc * 0.54, lrkx: 0.34 + Math.max(0, cyc) * 0.45 };
  }
  return heroGuardPose(bob);
}

function buildPedestal(accent, useTex = false) {
  const root = new THREE.Group();
  const stoneMaps = useTex ? {
    map: getClonedTex("floor_courtyard_diff", 1, 1),
    normalMap: getClonedTex("floor_courtyard_nor", 1, 1),
    roughnessMap: getClonedTex("floor_courtyard_rough", 1, 1),
  } : null;
  const basalt = pbr(0x1b171f, 0.28, 0.64);
  const stone = pbr(useTex ? 0x9e918a : 0x2f2834, 0.18, 0.72, 0x000000, 0, stoneMaps);
  const bronze = pbr(0xb47934, 0.86, 0.26, 0xb47934, 0.10);
  const glow = pbr(accent, 0.2, 0.24, accent, 1.15);

  addMesh(root, new THREE.CylinderGeometry(0.76, 0.88, 0.20, 8), basalt, 0, -0.10, 0);
  addMesh(root, new THREE.CylinderGeometry(0.64, 0.72, 0.09, 8), stone, 0, 0.045, 0);
  addMesh(root, new THREE.TorusGeometry(0.74, 0.022, 6, 8), bronze, 0, 0.015, 0, Math.PI / 2, 0, 0);
  addMesh(root, new THREE.TorusGeometry(0.52, 0.014, 6, 32), glow, 0, 0.094, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(root, new THREE.BoxGeometry(0.11, 0.13, 0.11), bronze, Math.cos(a) * 0.73, 0.025, Math.sin(a) * 0.73, 0, a, 0);
  }
  return root;
}

// Synchronous texture-free GLB export for pack.mjs / verify.mjs (public/artifacts/ironveil.glb).
export function createAsset(accent = "#e88a1a") {
  const root = buildPedestal(accent, false);
  root.name = "Ember Shinobi Champion";
  const rig = buildMortalFighterRig(FIGHTERS[0], accent, { useBrowserMaps: false });
  setPose(rig, {
    hy: 0.91, trx: 0.14, try: -0.44, hdy: 0.42, hdx: -0.08,
    alx: -1.14, aly: 0.18, alz: 0.28, alex: -0.96,
    arx: -0.58, ary: -0.32, arz: -0.36, arex: -1.34,
    llx: -0.42, llkx: 0.54, lrx: 0.28, lrkx: 0.24,
  }, 1);
  rig.scarfA.rotation.set(0.14, 0.14, 0.12);
  rig.scarfB.rotation.set(0.14, 0.10, 0.12);
  rig.loinFront.rotation.x = -0.10;
  rig.loinBack.rotation.x = 0.16;
  rig.root.position.set(0, 0.09, 0);
  rig.root.rotation.y = 0.22;
  root.add(rig.root);
  return root;
}

// High-detail browser showcase asset for studio.html (renders public/covers/ironveil-model.webp).
export async function createShowcaseAsset(accent = "#e88a1a") {
  await prepareIronveilAssets();
  const skel = createSkeletalFighter(FIGHTERS[0], accent, false);
  if (!skel) return createAsset(accent);
  const root = buildPedestal(accent, true);
  root.name = "Ember Shinobi Champion";
  skel.resetPose(0.55);
  skel.root.position.set(0, 0.09, 0);
  skel.root.rotation.y = -0.32;
  root.add(skel.root);
  return root;
}

function buildFallbackSkyDome(stage) {
  const geo = new THREE.SphereGeometry(95, 24, 16);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const top = new THREE.Color(stage.skyTop);
  const mid = new THREE.Color(stage.skyMid);
  const bot = new THREE.Color(stage.skyBot);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = clamp(pos.getY(i) / 62, -0.2, 1);
    if (h < 0.22) tmp.copy(bot).lerp(mid, clamp((h + 0.1) / 0.32, 0, 1));
    else tmp.copy(mid).lerp(top, clamp((h - 0.22) / 0.78, 0, 1));
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

function buildPagodaRoof(w, d, h, roofMat, trimMat) {
  const g = new THREE.Group();
  // Gently flared pagoda eaves built from angled tiled slopes + dark ridge beam.
  const slopeW = w * 1.12;
  const slopeD = d * 1.18;
  addMesh(g, new THREE.BoxGeometry(slopeW, 0.14, slopeD * 0.56), roofMat, 0, h * 0.42, slopeD * 0.25, 0.30, 0, 0);
  addMesh(g, new THREE.BoxGeometry(slopeW, 0.14, slopeD * 0.56), roofMat, 0, h * 0.42, -slopeD * 0.25, -0.30, 0, 0);
  addMesh(g, new THREE.BoxGeometry(slopeW + 0.25, 0.20, 0.24), trimMat, 0, h * 0.72, 0);
  // Upturned golden corner eaves ornaments.
  for (const sx of [-1, 1]) {
    addMesh(g, new THREE.ConeGeometry(0.14, 0.52, 5), trimMat, sx * (slopeW * 0.52), h * 0.80, 0, 0, 0, sx * -0.58);
  }
  return g;
}

// Glowing volcanic magma river shader for Basalt Crucible chasm (blooms cleanly via UnrealBloomPass!).
function buildLavaChasm() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = vUv * vec2(10.0, 8.0);
        float flow = fbm(uv + vec2(uTime * 0.14, uTime * 0.08));
        float veins = fbm(uv * 1.9 + vec2(flow * 1.6, -uTime * 0.12));
        float hot = smoothstep(0.42, 0.78, veins);
        vec3 crust = vec3(0.07, 0.02, 0.015);
        vec3 magma = mix(vec3(1.1, 0.24, 0.03), vec3(2.1, 0.95, 0.22), smoothstep(0.55, 0.92, veins));
        vec3 col = mix(crust, magma, hot);
        // Distance fade cleanly into fog horizon.
        float edge = smoothstep(0.52, 0.08, length(vUv - 0.5));
        gl_FragColor = vec4(col * (0.35 + edge * 0.85), 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 100), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -3.8;
  return { mesh, mat };
}

// Grand crimson-lacquered Torii sanctuary gate spanning the Lantern Courtyard chasm.
function buildToriiGate(timberMat, roofMat, trimMat, glowMat) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.CylinderGeometry(0.28, 0.34, 7.6, 10), timberMat, s * 3.8, 3.8, 0);
    addMesh(g, new THREE.CylinderGeometry(0.46, 0.52, 0.9, 10), roofMat, s * 3.8, 0.45, 0);
  }
  // Curved kasagi top lintel + nuki tie beam.
  addMesh(g, new THREE.BoxGeometry(10.8, 0.48, 0.82), timberMat, 0, 7.55, 0);
  addMesh(g, new THREE.BoxGeometry(11.4, 0.22, 0.96), roofMat, 0, 7.90, 0);
  for (const s of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(1.5, 0.36, 0.88), roofMat, s * 5.65, 8.05, 0, 0, 0, s * 0.28);
  }
  addMesh(g, new THREE.BoxGeometry(9.2, 0.34, 0.52), timberMat, 0, 6.25, 0);
  addMesh(g, new THREE.BoxGeometry(0.82, 1.12, 0.28), timberMat, 0, 6.90, 0.14);
  addMesh(g, new THREE.BoxGeometry(0.62, 0.86, 0.08), trimMat, 0, 6.90, 0.28);
  return g;
}

function buildArenaStage(scene, host, stage, high, detail, afterDraw) {
  const hasReal = Boolean(getIronveilAssets());
  const stageKey = stage.id === "storm-dojo" ? "storm" : stage.id === "basalt-crucible" ? "crucible" : "courtyard";

  host.background = new THREE.Color(stage.fog);
  host.fog = new THREE.FogExp2(stage.fog, stageKey === "storm" ? 0.020 : 0.018);

  // Real Poly Haven CC0 360° sky dome + PMREM metallic/armor reflection probe!
  host.environment = null;
  const skyTex = hasReal ? getClonedTex(`sky_${stageKey}`) : null;
  if (skyTex) {
    skyTex.mapping = THREE.EquirectangularReflectionMapping;
    host.environment = skyTex;
    host.environmentIntensity = stageKey === "storm" ? 0.85 : 0.72;
    const skyTint = stageKey === "storm" ? 0x6280ad : stageKey === "crucible" ? 0xc24830 : 0xd98a5f;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(96, 32, 20),
      new THREE.MeshBasicMaterial({ map: skyTex, color: skyTint, side: THREE.BackSide, fog: false }),
    );
    dome.rotation.y = stageKey === "courtyard" ? 1.9 : stageKey === "storm" ? 0.8 : 2.6;
    scene.add(dome);
  } else {
    const envMap = buildArenaEnvMap(stage);
    if (envMap) host.environment = envMap;
    scene.add(buildFallbackSkyDome(stage));
  }

  // Soft volumetric celestial sun/moon atmospheric glow (no hard-edged cartoon circle!).
  const orbY = stageKey === "storm" ? 8.2 : 6.8;
  const coreTex = makeSoftGlowTex(
    stageKey === "storm" ? "rgba(225,242,255,0.95)" : stageKey === "crucible" ? "rgba(255,195,120,0.95)" : "rgba(255,235,180,0.95)",
    stageKey === "storm" ? "rgba(110,185,255,0.42)" : stageKey === "crucible" ? "rgba(255,95,35,0.45)" : "rgba(255,145,70,0.42)",
  );
  if (coreTex) {
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: coreTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
    }));
    core.position.set(0, orbY, -43.5);
    core.scale.set(stageKey === "storm" ? 13 : 16, stageKey === "storm" ? 13 : 16, 1);
    scene.add(core);
  }
  const haloTex = makeSoftGlowTex(
    stageKey === "storm" ? "rgba(120,190,255,0.45)" : "rgba(255,175,95,0.52)",
    stageKey === "storm" ? "rgba(45,105,210,0.12)" : "rgba(225,75,28,0.14)",
  );
  if (haloTex) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: haloTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
    }));
    halo.position.set(0, orbY, -44.0);
    halo.scale.set(42, 42, 1);
    scene.add(halo);
  }

  // Cinematic 3-point + dramatic dual rim lighting tuned for realistic PBR fighters.
  scene.add(new THREE.HemisphereLight(stage.sun, stage.fill, stageKey === "storm" ? 0.62 : 0.56));
  const key = new THREE.DirectionalLight(stage.sun, stageKey === "storm" ? 2.4 : 2.75);
  key.position.set(5.5, 11.5, 9.5);
  key.castShadow = high;
  key.shadow.radius = 2;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -8.5;
  key.shadow.camera.right = 8.5;
  key.shadow.camera.top = 7.5;
  key.shadow.camera.bottom = -2.5;
  key.shadow.bias = -0.0005;
  scene.add(key);

  // Back-left & back-right rim lights trace character silhouettes & metallic armor edges cleanly.
  const rim = new THREE.DirectionalLight(stage.rim, 2.35);
  rim.position.set(-5.8, 5.5, -8.0);
  scene.add(rim);
  const fillRim = new THREE.DirectionalLight(stage.glow, 1.35);
  fillRim.position.set(6.8, 3.6, -5.8);
  scene.add(fillRim);
  // Subtle front bounce so faces, hoods & chest armor never crush into unreadable shadow.
  const frontFill = new THREE.DirectionalLight(stageKey === "storm" ? 0x8bb6e8 : 0xffd2a8, 0.72);
  frontFill.position.set(0, 2.4, 9.0);
  scene.add(frontFill);

  const superLight = new THREE.PointLight(0xffe29a, 0, 18);
  superLight.position.set(0, 3.2, 2.8);
  scene.add(superLight);

  const lightningLight = stageKey === "storm" ? new THREE.DirectionalLight(0xcfe8ff, 0) : null;
  if (lightningLight) {
    lightningLight.position.set(2, 16, -12);
    scene.add(lightningLight);
  }

  const hitLight = new THREE.PointLight(0xffd25a, 0, 8.5);
  hitLight.position.set(0, 1.3, 0.9);
  scene.add(hitLight);

  // Photogrammetry PBR materials (Poly Haven CC0 when online, procedural fallback offline).
  const fallbackMaps = getCombatMaps();
  const wetFloor = stageKey === "storm";
  const floorMaps = hasReal ? {
    map: getClonedTex(`floor_${stageKey}_diff`, 6, 2.5),
    normalMap: getClonedTex(`floor_${stageKey}_nor`, 6, 2.5),
    roughnessMap: getClonedTex(`floor_${stageKey}_rough`, 6, 2.5),
    normalScale: 1.15,
  } : fallbackMaps.stone;
  const wallMaps = hasReal ? {
    map: getClonedTex("wall_stone_diff", 2, 2),
    normalMap: getClonedTex("wall_stone_nor", 2, 2),
    roughnessMap: getClonedTex("wall_stone_rough", 2, 2),
    normalScale: 1.1,
  } : fallbackMaps.stone;
  const curbMaps = hasReal ? {
    map: getClonedTex("wall_stone_diff", 7, 0.35),
    normalMap: getClonedTex("wall_stone_nor", 7, 0.35),
    roughnessMap: getClonedTex("wall_stone_rough", 7, 0.35),
    normalScale: 1.0,
  } : fallbackMaps.stone;
  const roofMaps = hasReal ? {
    map: getClonedTex("roof_tiles_diff", 4, 1.5),
    normalMap: getClonedTex("roof_tiles_nor", 4, 1.5),
    roughnessMap: getClonedTex("roof_tiles_rough", 4, 1.5),
    normalScale: 1.0,
  } : fallbackMaps.stone;

  const floorTint = stageKey === "storm" ? 0x8aa2be : stageKey === "crucible" ? 0xb58672 : 0xb59b8a;
  const floorMat = pbr(hasReal ? floorTint : stage.floor, wetFloor ? 0.32 : 0.12, wetFloor ? 0.30 : 0.74, 0x000000, 0, floorMaps);
  const stoneMat = pbr(hasReal ? (stageKey === "storm" ? 0x627086 : 0x7b6a64) : stage.stone, 0.12, 0.82, 0x000000, 0, wallMaps);
  const stoneTrim = pbr(hasReal ? (stageKey === "storm" ? 0x455269 : 0x5c4b44) : stage.stoneLight, 0.16, 0.74, 0x000000, 0, curbMaps);
  const roofMat = pbr(hasReal ? (stageKey === "storm" ? 0x475c7a : 0x6e433a) : stage.stoneLight, 0.14, 0.68, 0x000000, 0, roofMaps);
  const timberMat = pbr(stageKey === "storm" ? 0x1b2438 : 0x4b1512, 0.10, 0.62);
  const inlayMat = new THREE.MeshStandardMaterial({
    color: stage.inlay, metalness: 0.90, roughness: 0.36, emissive: stage.inlay, emissiveIntensity: 0.20,
    transparent: true, opacity: 0.78,
  });
  const grooveMat = new THREE.MeshStandardMaterial({ color: 0x0c0b0e, roughness: 0.95, transparent: true, opacity: 0.45 });
  const archTrimMat = pbr(stage.inlay, 0.82, 0.28, stage.inlay, 0.12);
  const glowMat = pbr(stage.glow, 0.08, 0.18, stage.glow, 3.5);
  const sun = rim.position.clone().normalize();
  const silkTime = silkBanners(scene, stage, sun, detail);
  detail(timberMat, "wood", { scale: 2, bump: .7 });
  detail(stoneMat, "rock", { scale: 2.1, bump: .37, cavity: .6 });
  detail(floorMat, "rock", { uv: "vCraftUv*vec2(5.,2.)", bump: wetFloor ? .12 : .29, rough: .42 });
  hotCore(glowMat, { white: .38 });
  const pitMat = new THREE.MeshBasicMaterial({ color: stage.pit });

  // Grand Raised Stone Temple Dueling Bridge with carved baluster parapet (zero stretched box walls!).
  addMesh(scene, new THREE.BoxGeometry(15.6, 1.3, 6.8), stoneMat, 0, -0.68, -0.45);
  const floor = addMesh(scene, new THREE.BoxGeometry(14.2, 0.14, 5.2), floorMat, 0, -0.05, 0);
  // Front stone curb.
  addMesh(scene, new THREE.BoxGeometry(14.8, 0.24, 0.42), stoneTrim, 0, 0.04, 2.56);
  // Open carved stone baluster parapet along rear bridge edge (lets glowing chasm/sunset shine through!).
  addMesh(scene, new THREE.BoxGeometry(14.8, 0.16, 0.46), stoneTrim, 0, 0.08, -2.58);
  addMesh(scene, new THREE.BoxGeometry(14.8, 0.12, 0.48), stoneTrim, 0, 0.54, -2.58);
  const balusterGeo = new THREE.CylinderGeometry(0.068, 0.088, 0.38, 8);
  for (let bx = -6.8; bx <= 6.81; bx += 0.85) {
    // Skip spaces occupied by the 4 brazier pedestals.
    if (Math.abs(Math.abs(bx) - 2.55) < 0.42 || Math.abs(Math.abs(bx) - 4.8) < 0.42) continue;
    addMesh(scene, balusterGeo, stoneMat, bx, 0.33, -2.58);
  }
  // Stepped masonry bridge piers descending into the chasm.
  for (const sx of [-5.8, -2.0, 2.0, 5.8]) {
    addMesh(scene, new THREE.BoxGeometry(1.15, 4.4, 1.25), stoneMat, sx, -2.9, 2.1);
  }
  // Weathered inlaid antique-bronze dueling circle with dark recessed stone groove.
  const groove = new THREE.Mesh(new THREE.RingGeometry(1.80, 2.08, 48), grooveMat);
  groove.rotation.x = -Math.PI / 2;
  groove.position.y = 0.023;
  scene.add(groove);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.87, 2.00, 48), inlayMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.026;
  scene.add(ring);
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.60, 0.67, 32), inlayMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.026;
  scene.add(innerRing);
  for (const s of [-1, 1]) {
    addMesh(scene, new THREE.BoxGeometry(0.14, 0.04, 4.4), inlayMat, s * ARENA_HALF, 0.022, 0);
  }

  // Deep chasm floor: animated blooming lava river on Basalt Crucible, moody pit elsewhere!
  let lavaMat = null;
  if (stageKey === "crucible") {
    const lava = buildLavaChasm();
    scene.add(lava.mesh);
    lavaMat = lava.mat;
    const lavaBounce = new THREE.PointLight(0xff4a14, 7.5, 22);
    lavaBounce.position.set(0, -1.6, -5.5);
    scene.add(lavaBounce);
  } else {
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), pitMat);
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = -4.2;
    scene.add(pit);
  }

  // Iconic distant Torii Sanctuary Gate on Lantern Courtyard spanning the misty gorge!
  if (stageKey === "courtyard") {
    const torii = buildToriiGate(timberMat, roofMat, archTrimMat, glowMat);
    torii.position.set(0, -1.2, -16.5);
    scene.add(torii);
  }

  // 4 Carved Stone Braziers seated cleanly along the rear parapet with soft firelight & ember glow!
  const flames = [];
  const brazierLights = [];
  const fireTex = makeSoftGlowTex(
    stageKey === "storm" ? "rgba(220,248,255,0.95)" : "rgba(255,244,195,0.95)",
    stageKey === "storm" ? "rgba(45,175,255,0.45)" : "rgba(255,95,20,0.48)",
  );
  const coalMat = pbr(stageKey === "storm" ? 0x194d78 : 0x6e1f08, 0.1, 0.85, stage.glow, 3.25);
  hotCore(coalMat);
  for (const bx of [-4.8, -2.55, 2.55, 4.8]) {
    addMesh(scene, new THREE.BoxGeometry(0.76, 0.72, 0.76), stoneMat, bx, 0.36, -2.68);
    addMesh(scene, new THREE.BoxGeometry(0.86, 0.10, 0.86), stoneTrim, bx, 0.75, -2.68);
    const pitProp = getClonedProp("prop_fire_pit");
    if (pitProp) {
      pitProp.position.set(bx, 0.76, -2.68);
      pitProp.rotation.y = bx * 0.7;
      pitProp.scale.multiplyScalar(0.24);
      scene.add(pitProp);
    }
    const coalY = 0.84;
    addMesh(scene, new THREE.CylinderGeometry(0.21, 0.16, 0.05, 10), coalMat, bx, coalY, -2.68);
    const group = new THREE.Group();
    group.position.set(bx, coalY + 0.06, -2.68);
    const tongues = [];
    if (fireTex) {
      for (let t = 0; t < 3; t++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({
          map: fireTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: t === 0 ? 0.92 : 0.65,
        }));
        const s = t === 0 ? 0.56 : 0.44 + t * 0.08;
        sp.position.set((t - 1) * 0.08, 0.22 + t * 0.09, (t % 2) * 0.04);
        sp.scale.set(s * 0.85, s * 1.45, 1);
        group.add(sp);
        tongues.push({ m: sp, sx: s * 0.85, sy: s * 1.45 });
      }
    }
    scene.add(group);
    flames.push({ group, tongues, phase: bx * 1.7 });
  }
  for (const lx of [-2.55, 2.55]) {
    const bl = new THREE.PointLight(stage.glow, 5.4, 12.0);
    bl.position.set(lx, 1.85, -1.95);
    scene.add(bl);
    brazierLights.push(bl);
  }

  // 2 Towering Weathered Poly Haven CC0 Guardian Statues framing the fighters cleanly inside the 16:9 shot!
  for (const s of [-1, 1]) {
    addMesh(scene, new THREE.BoxGeometry(1.38, 0.92, 1.38), stoneMat, s * 3.85, 0.44, -3.95);
    addMesh(scene, new THREE.BoxGeometry(1.52, 0.14, 1.52), stoneTrim, s * 3.85, 0.95, -3.95);

  }

  // Outer carved temple pillars & hanging Poly Haven CC0 wooden lanterns (clean center sightline!).
  const lanterns = [];
  for (const [x, h] of [[-5.9, 5.8], [-2.55, 4.9], [2.55, 4.9], [5.9, 5.8]]) {
    const z = Math.abs(x) > 4 ? -3.45 : -5.65;
    addMesh(scene, new THREE.BoxGeometry(0.84, 0.48, 0.84), stoneTrim, x, 0.24, z);
    addMesh(scene, new THREE.CylinderGeometry(0.24, 0.29, h, 10), timberMat, x, h / 2 + 0.35, z);
    addMesh(scene, new THREE.BoxGeometry(1.04, 0.24, 1.04), stoneTrim, x, h + 0.40, z);
    addMesh(scene, new THREE.BoxGeometry(0.92, 0.14, 0.92), archTrimMat, x, h + 0.56, z);
    // Curved timber lantern arm + hanging sculpted Poly Haven CC0 wooden lantern!
    addMesh(scene, new THREE.BoxGeometry(0.10, 0.10, 0.82), timberMat, x, h - 0.18, z + 0.44);
    const lProp = getClonedProp("prop_lantern");
    if (lProp) {
      lProp.position.set(x, h - 0.96, z + 0.78);
      scene.add(lProp);
      const core = addMesh(scene, new THREE.SphereGeometry(0.12, 8, 8), glowMat, x, h - 0.62, z + 0.78);
      lanterns.push(core);
    } else {
      lanterns.push(addMesh(scene, new THREE.OctahedronGeometry(0.18, 0), glowMat, x, h - 0.48, z + 0.78));
    }
  }

  // Grand Twin-Tier Pagoda Gate Archway framing the sun/moon behind the fighters!
  for (const s of [-1, 1]) {
    addMesh(scene, new THREE.BoxGeometry(1.18, 6.4, 1.3), stoneMat, s * 3.35, 2.6, -8.2);
    addMesh(scene, new THREE.BoxGeometry(1.52, 0.34, 1.62), stoneTrim, s * 3.35, 5.9, -8.2);
  }
  addMesh(scene, new THREE.BoxGeometry(9.4, 0.66, 1.5), timberMat, 0, 6.32, -8.2);
  const mainRoof = buildPagodaRoof(10.8, 2.5, 1.45, roofMat, archTrimMat);
  mainRoof.position.set(0, 6.62, -8.2);
  scene.add(mainRoof);
  // Upper pagoda tier pavilion.
  addMesh(scene, new THREE.BoxGeometry(5.6, 1.4, 1.4), stoneMat, 0, 8.15, -8.2);
  const topRoof = buildPagodaRoof(6.8, 2.0, 1.1, roofMat, archTrimMat);
  topRoof.position.set(0, 8.82, -8.2);
  scene.add(topRoof);

  // Flanking tiered temple pavilions with tiled roofs & warm illuminated windows.
  for (const [bx, bz, w, h] of [
    [-12.5, -15, 6.8, 7.6], [12.5, -15, 6.8, 7.6],
    [-21, -21, 8.2, 10.2], [21, -21, 8.2, 10.2],
  ]) {
    addMesh(scene, new THREE.BoxGeometry(w, h, 4.4), stoneMat, bx, h / 2 - 4.0, bz);
    const pr = buildPagodaRoof(w + 1.2, 4.8, 1.25, roofMat, archTrimMat);
    pr.position.set(bx, h - 4.0, bz);
    scene.add(pr);
    for (const wx of [-w * 0.22, w * 0.22]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.72), glowMat);
      win.position.set(bx + wx, h - 5.6, bz + 2.24);
      scene.add(win);
    }
  }

  // Sculpted Poly Haven CC0 Cliff Rock Outcrops framing the chasm & breaking the distant horizon line!
  const cliffCoords = [
    [-15, -2.6, -12, 1.35, 0.5], [15, -2.6, -12, 1.35, -0.7],
    [-8.5, -3.2, -23, 1.65, 0.8], [8.5, -3.2, -23, 1.65, -0.9],
    [-24, -3.4, -24, 2.4, 1.1], [24, -3.4, -24, 2.4, -1.2],
    [0, -4.4, -33, 1.85, 1.6],
  ];
  function dress() {
    if (!scene.parent) return;
    for (const s of [-1, 1]) {
      const statue = getClonedProp("prop_statue");
      if (statue) {
        statue.position.set(s * 3.85, 1.02, -3.95);
        statue.rotation.y = s > 0 ? -0.45 : 0.45;
        scene.add(statue);
      }
    }
    for (const [cx, cy, cz, cs, cry] of cliffCoords) {
      const rock = getClonedProp("prop_rock_face");
      if (rock) {
        rock.position.set(cx, cy, cz);
        rock.rotation.y = cry;
        rock.scale.multiplyScalar(cs);
        scene.add(rock);
      }
    }
  }

  afterDraw?.(getIronveilAssets()?.details, dress);

  // Drifting atmospheric ground-mist sprites behind the dueling bridge for crisp figure-ground depth!
  const mists = [];
  const mistTex = makeSoftGlowTex(
    stageKey === "storm" ? "rgba(110,165,220,0.22)" : stageKey === "crucible" ? "rgba(235,105,45,0.20)" : "rgba(225,145,95,0.20)",
    stageKey === "storm" ? "rgba(45,80,130,0.08)" : "rgba(120,45,25,0.06)",
  );
  if (mistTex) {
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: mistTex, transparent: true, depthWrite: false, opacity: 0.75,
      }));
      const sx = -10 + i * 4.0;
      sp.position.set(sx, 0.8 + (i % 2) * 0.55, -5.2 - (i % 3) * 1.6);
      sp.scale.set(9.5, 4.2, 1);
      scene.add(sp);
      mists.push({ sp, baseX: sx, speed: 0.22 + (i % 3) * 0.08 });
    }
  }


  // Drifting ambient embers (Courtyard/Crucible) OR real 3D slanted falling rain streaks (Storm Dojo)!
  let motes = null;
  let rain = null;
  if (stageKey === "storm") {
    const drops = 150;
    const rainPos = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const rx = ((i * 19.7) % 18) - 9;
      const ry = (i * 1.37) % 7.5;
      const rz = ((i * 11.3) % 9) - 5.2;
      rainPos[i * 6] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
      rainPos[i * 6 + 3] = rx - 0.14; rainPos[i * 6 + 4] = ry - 0.52; rainPos[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
    rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9fd2ff, transparent: true, opacity: 0.38 }));
    scene.add(rain);
  } else {
    const moteCount = 56;
    const moteGeo = new THREE.BufferGeometry();
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = ((i * 19.7) % 16) - 8;
      motePos[i * 3 + 1] = (i * 1.37) % 6.5;
      motePos[i * 3 + 2] = ((i * 11.3) % 8) - 5.2;
    }
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
      color: stage.glow, size: 0.12, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(motes);
  }

  return { floor, sun, silkTime, superLight, hitLight, lightningLight, lavaMat, lanterns, motes, rain, flames, brazierLights, mists, stageKey };
}

const MIRROR_ACCENTS = { kaelen: "#29d4ff", nadia: "#ff5a1f", tariq: "#c96bff", vesper: "#e8a838" };
const BOT_STYLE = {
  tactician: { agg: 0.68, smart: true },
  trailblazer: { agg: 0.88, smart: false },
  guardian: { agg: 0.34, smart: true },
  trickster: { agg: 0.78, smart: true },
  chronicler: { agg: 0.52, smart: false },
  scholar: { agg: 0.58, smart: true },
};

function resolveFighterId(opt) {
  if (!opt) return "kaelen";
  const direct = FIGHTERS.find((f) => f.id === opt);
  if (direct) return direct.id;
  const map = { archivist: "kaelen", merchant: "tariq", scout: "nadia", trickster: "vesper" };
  return map[opt] ?? "kaelen";
}

function resolveStageId(opt) {
  if (!opt) return "lantern-courtyard";
  const map = {
    "lantern-courtyard": "lantern-courtyard",
    "storm-dojo": "storm-dojo",
    "basalt-crucible": "basalt-crucible",
    "golden-bazaar": "lantern-courtyard",
    "starlight-observatory": "storm-dojo",
    "mistwood-harbor": "storm-dojo",
    "alpine-glacier": "storm-dojo",
    "orbital-ring": "basalt-crucible",
  };
  return map[opt] ?? "lantern-courtyard";
}

export function createGame({ afterDraw, renderer, scene, camera, setDraw, quality = "high", seed = 721, options = {}, reducedMotion = false, finish = () => {}, sound = () => {} }) {
  const p1Def = pickFighter(resolveFighterId(options.character), 0);
  const p2Index = (FIGHTERS.indexOf(p1Def) + 1 + (options.difficulty === "expert" ? 2 : options.difficulty === "relaxed" ? 1 : 0)) % FIGHTERS.length;
  const p2Def = options.opponent ? pickFighter(resolveFighterId(options.opponent), p2Index) : FIGHTERS[p2Index];
  const sim = createDuel({
    seed,
    difficulty: options.difficulty ?? "standard",
    mode: options.mode ?? "solo",
    localSlot: options.localSlot ?? 0,
    fighters: [p1Def, p2Def],
    finish,
    sound,
  });
  const stageDef = pickStage(resolveStageId(options.environment));
  const high = quality !== "low", detail = detailPalette(high);
  const { background, fog, environment, environmentIntensity } = scene;
  const fov = camera.fov;
  const root = new THREE.Group();
  root.name = "Ironveil";
  scene.add(root);
  const env = buildArenaStage(root, scene, stageDef, high, detail, afterDraw);
  const storm = env.stageKey === "storm";
  const restore = useFilmic(renderer, storm ? 1.12 : env.stageKey === "crucible" ? 1.06 : 1.08);
  const mirror = high && storm && setDraw ? createMirror(renderer, scene, camera,
    { level: .02, scale: .32, every: 3, hide: [env.floor] }) : null;
  if (mirror) hook(env.floor.material, "storm reflection", shader => {
    Object.assign(shader.uniforms, mirror.uniforms);
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>", "varying vec3 bridgeAt;"),
      "#include <begin_vertex>", "bridgeAt=(modelMatrix*vec4(position,1.)).xyz;");
    shader.fragmentShader = inject(inject(shader.fragmentShader, "#include <common>",
      "varying vec3 bridgeAt;"+MIRROR), "#include <opaque_fragment>", `
      vec4 rain = craftMirror(bridgeAt,(gDetail.xy-.5)*.027);
      outgoingLight = mix(outgoingLight,rain.rgb,.23*rain.a*(1.-roughnessFactor));`, true);
  });
  const composer = setDraw && createIronveilComposer(renderer, scene, camera, env.stageKey, high, mirror);
  setDraw?.(composer);
  const p1Accent = options.accent && options.accent !== "#ff5a2f" && options.accent !== "#ff5a1f" && options.accent !== "#e88a1a" ? options.accent : p1Def.accent;
  const isMirror = p2Def.id === p1Def.id;
  const p2Accent = isMirror ? (MIRROR_ACCENTS[p2Def.id] || "#29d4ff") : p2Def.accent;
  const defs = [p1Def, p2Def];

  const makeRig = (def, acc, mirror) => createSkeletalFighter(def, acc, mirror) || buildMortalFighterRig(def, acc);
  const rigs = [makeRig(p1Def, p1Accent, false), makeRig(p2Def, p2Accent, isMirror)];
  const shadows = [];
  const auras = [];
  const slashArcs = [];
  const upperPillars = [];
  const accents = [p1Accent, p2Accent];
  const botPrev = [{ action: false, alt: false }, { action: false, alt: false }];
  for (let i = 0; i < 2; i++) {
    fighterFinish(rigs[i].root, stageDef, env.sun, detail);
    root.add(rigs[i].root);
    const sh = createContactShadow({ width: .79, length: .45, soft: .52, strength: .72,
      color: 0x090716, feet: [[-.22,0,.076,.13],[.22,0,.076,.13]], grip: .51 });
    sh.position.y = 0.028;
    root.add(sh);
    shadows.push(sh);

    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.72, 28),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.036;
    root.add(aura);
    auras.push(aura);

    const slash = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.065, 6, 20, Math.PI * 0.92),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    slash.visible = false;
    root.add(slash);
    slashArcs.push(slash);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.24, 2.8, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    pillar.visible = false;
    root.add(pillar);
    upperPillars.push({ mesh: pillar, life: 0 });
  }

  // Radial EX Super ground shockwave ring (pooled).
  const shockwave = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.05, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  shockwave.rotation.x = -Math.PI / 2;
  shockwave.position.y = 0.055;
  shockwave.visible = false;
  root.add(shockwave);
  let shockLife = 0;

  // Pooled signature energy projectiles (max 4 visible).
  const projPool = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const ember = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), hotCore(pbr(0xffe9a0, .05, .26, 0xff8b35, 4.8)));
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 8, 18), new THREE.MeshBasicMaterial({ color: 0xff5a2f }));
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 14), new THREE.MeshBasicMaterial({ color: 0xffe07d }));
    halo2.rotation.x = Math.PI / 2;
    ember.add(core, halo, halo2);

    const gale = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.065, 6, 18, Math.PI * 1.15),
      new THREE.MeshBasicMaterial({ color: 0x29d4ff, side: THREE.DoubleSide }),
    );
    gale.rotation.x = Math.PI / 2;

    const quake = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.72, 5),
      new THREE.MeshBasicMaterial({ color: 0xf4b63f }),
    );
    quake.rotation.z = -Math.PI / 2;

    const veil = new THREE.Group();
    const v1 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: 0xc96bff }));
    const v2 = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: 0xf0a6ca }));
    v2.rotation.z = Math.PI;
    veil.add(v1, v2);

    g.add(ember, gale, quake, veil);
    g.visible = false;
    root.add(g);
    projPool.push({ g, ember, halo, gale, quake, veil, v1 });
  }

  // Pooled hit-sparks / block bursts / dust puffs.
  const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  const sparks = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false;
    root.add(m);
    sparks.push({ m, vx: 0, vy: 0, vz: 0, life: 0, max: 1 });
  }
  let sparkCursor = 0;
  function spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const sp = sparks[sparkCursor++ % sparks.length];
      const a = (i / count) * TAU + (sparkCursor % 7) * 0.23;
      const spd = speed * (0.55 + ((i * 37) % 10) * 0.08);
      sp.m.position.set(x, y, 0.15);
      sp.m.material.color.set(color);
      sp.m.material.opacity = 1;
      sp.m.scale.setScalar(1);
      sp.m.visible = true;
      sp.vx = Math.cos(a) * spd;
      sp.vy = Math.sin(a) * spd + 1.4;
      sp.vz = (((i * 13) % 7) - 3) * 0.35;
      sp.life = sp.max = 0.26 + ((i * 17) % 5) * 0.05;
    }
  }

  let clock = 0;
  const poses = [motion("x", "y"), motion("x", "y")];
  const shots = [motion("x"), motion("x")];
  const cameraBase = new THREE.Vector3();
  let punch = 0, tracking = false;
  function capture() {
    for (let i = 0; i < 2; i++) poses[i].capture(sim.state.fighters[i]);
    for (const p of sim.state.projectiles) shots[p.owner].capture(p);
  }
  let hitLightLife = 0;

  function reset() {
    sim.reset();
    punch = 0; tracking = false;
    capture();
    shockLife = 0;
    hitLightLife = 0;
    env.hitLight.intensity = 0;
    composer?.setFlash?.(0);
    shockwave.visible = false;
    botPrev[0] = { action: false, alt: false };
    botPrev[1] = { action: false, alt: false };
    for (const p of projPool) p.g.visible = false;
    for (const sp of sparks) { sp.life = 0; sp.m.visible = false; }
    for (let i = 0; i < 2; i++) {
      slashArcs[i].visible = false;
      upperPillars[i].life = 0;
      upperPillars[i].mesh.visible = false;
      if (rigs[i].isSkeletal) rigs[i].resetPose(0.25 + i * 0.55);
      else setPose(rigs[i], heroGuardPose(0), 1);
    }
  }

  function update(dt, input, input2) {
    capture();
    sim.update(dt, input, input2);
    const st = sim.state;
    // Drain each simulated tick, including those between two slow renders.
    for (const ev of st.events) {
      if (ev.type === "hit") {
        punch = st.fighters[ev.owner].facing * .13;
        spawnBurst(ev.x, ev.y, 0xffd25a, 21, 6.3);
        env.hitLight.color.set(0xffcf56);
        env.hitLight.position.set(ev.x, ev.y, 0.9);
        hitLightLife = 0.14;
      } else if (ev.type === "superhit") {
        punch = st.fighters[ev.owner].facing * .25;
        spawnBurst(ev.x, ev.y, accents[ev.owner], 36, 9.2);
        env.hitLight.color.set(accents[ev.owner]);
        env.hitLight.position.set(ev.x, ev.y, 1.0);
        hitLightLife = 0.24;
      } else if (ev.type === "block") {
        spawnBurst(ev.x, ev.y, 0x8ef0ff, 11, 4.0);
        env.hitLight.color.set(0x7be8ff);
        env.hitLight.position.set(ev.x, ev.y, 0.9);
        hitLightLife = 0.12;
      } else if (ev.type === "super") {
        spawnBurst(ev.x, ev.y, accents[ev.owner], 20, 5.6);
        shockwave.position.x = ev.x;
        shockwave.material.color.set(accents[ev.owner]).multiplyScalar(4.8);
        shockwave.scale.setScalar(0.5);
        shockwave.visible = true;
        shockLife = 0.38;
      } else if (ev.type === "upper") {
        const up = upperPillars[ev.owner];
        up.mesh.position.set(ev.x, 1.35, 0);
        up.mesh.visible = true;
        up.life = 0.28;
        spawnBurst(ev.x, 0.5, accents[ev.owner], 10, 4.2);
      } else if (ev.type === "wave") spawnBurst(ev.x, ev.y, accents[ev.owner], 10, 4.0);
      else if (ev.type === "dust") spawnBurst(ev.x, 0.08, stageDef.stoneLight, 6, 2.4);
    }
  }

  function render(dt, mode, alpha) {
    const step = clamp(dt || 0, 0, 0.067);
    if (mode === "play" || mode === "ready") clock += step;
    const st = sim.state;
    env.silkTime.value = reducedMotion ? 0 : clock;
    const p1 = poses[0].sample(st.fighters[0], alpha);
    const p2 = poses[1].sample(st.fighters[1], alpha);
    if (hitLightLife > 0) {
      hitLightLife = Math.max(0, hitLightLife - step);
      env.hitLight.intensity = (hitLightLife / 0.14) * 11.5;
    } else {
      env.hitLight.intensity = 0;
    }

    // Update fighters (real CC0 skeletal animation when online, procedural fallback offline).
    for (let i = 0; i < 2; i++) {
      const f = i ? p2 : p1;
      const rig = rigs[i];
      const readyOffset = mode === "ready" ? (i === 0 ? -1.16 : 1.16) : f.x;
      rig.root.position.set(readyOffset, f.y, 0);
      const yawBias = mode === "ready" ? 0.42 : 0.22;
      rig.root.rotation.y = f.facing > 0 ? Math.PI / 2 - yawBias : -Math.PI / 2 + yawBias;

      if (rig.isSkeletal) {
        rig.updatePose(f, st.hitstop ? 0 : step, mode);
        if (rig.handAuras?.length) {
          const boost = f.state === "attack" && (f.move === "special" || f.move === "super") ? 1.85 : 1.0;
          for (const orb of rig.handAuras) {
            orb.rotation.y += step * 5.2;
            orb.rotation.x += step * 3.1;
            const sBase = 1 / Math.max(0.001, rig.model.children[0]?.scale?.y || 1);
            orb.scale.setScalar(sBase * boost * (0.92 + 0.14 * Math.sin(clock * 8)));
          }
        }
      } else {
        setPose(rig, computePose(f, clock), step > 0 ? clamp(step * 18, 0.18, 0.65) : 1);
        const sway = Math.sin(clock * 5.6 + i * 1.9) * 0.09 + Math.abs(f.vx) * 0.11;
        rig.scarfA.rotation.x = 0.08 + sway;
        rig.scarfB.rotation.x = 0.08 + sway * 1.2;
        rig.scarfA.rotation.z = Math.cos(clock * 4.0 + i) * 0.07;
        const kickLift = f.state === "attack" && (f.move === "heavy" || f.move === "jab3" || f.move === "sweep" || f.move === "airKick") ? 0.34 : 0;
        rig.loinFront.rotation.x = -0.10 - kickLift - Math.abs(f.vx) * 0.04 + Math.sin(clock * 5.2 + i) * 0.04;
        rig.loinBack.rotation.x = 0.14 + Math.abs(f.vx) * 0.06 + Math.cos(clock * 4.8 + i) * 0.05;
      }

      // Hit-flash emissive tint.
      const flashing = f.flash > 0 && (f.flash % 2 === 0);
      for (let k = 0; k < rig.flashMats.length; k++) {
        rig.flashMats[k].emissive.copy(flashing ? FLASH_WHITE : rig.baseEmissive[k]);
        rig.flashMats[k].emissiveIntensity = flashing ? 0.90 : rig.baseEmissiveInt[k];
      }

      shadows[i].position.x = readyOffset;
      shadows[i].scale.setScalar(clamp(1 - f.y * 0.16, 0.45, 1.12));
      auras[i].position.x = readyOffset;
      const windup = f.state === "attack" && f.frame < MOVES[f.move].startup;
      auras[i].material.opacity = windup ? .35 + .6 * f.frame / MOVES[f.move].startup
        : f.meter >= MAX_METER ? 0.54 + 0.28 * Math.sin(clock * 9) : 0;
      auras[i].scale.setScalar(1 + 0.08 * Math.sin(clock * 8));

      const slash = slashArcs[i];
      if (mode === "play" && f.state === "attack" && f.move && f.move !== "special" && f.move !== "grab" && f.move !== "jab1") {
        const m = MOVES[f.move];
        const inActive = f.frame >= m.startup - 1 && f.frame <= m.startup + m.active + 2;
        slash.visible = inActive;
        if (inActive) {
          const frac = clamp((f.frame - (m.startup - 1)) / (m.active + 3), 0, 1);
          const sweepY = f.move === "sweep" ? 0.34 : f.move === "upper" ? 1.45 : 1.08;
          slash.position.set(f.x + f.facing * (0.48 + frac * 0.42), f.y + sweepY, 0.16);
          slash.scale.setScalar(f.move === "super" ? 1.65 : f.move === "heavy" || f.move === "jab3" ? 1.18 : 0.92);
          slash.rotation.set(f.move === "sweep" ? Math.PI * 0.44 : 0.25, 0, f.facing > 0 ? -0.9 + frac * 1.4 : Math.PI + 0.9 - frac * 1.4);
          slash.material.color.set(accents[i]).multiplyScalar(f.move === "super" ? 5 : 1.35);
          slash.material.opacity = (1 - frac * 0.72) * 0.85;
        }
      } else {
        slash.visible = false;
      }

      const up = upperPillars[i];
      if (up.life > 0) {
        up.life -= step;
        if (up.life <= 0) up.mesh.visible = false;
        else {
          const u = up.life / 0.28;
          up.mesh.material.opacity = u * 0.55;
          up.mesh.scale.set(1 + (1 - u) * 0.5, 0.7 + u * 0.6, 1 + (1 - u) * 0.5);
          up.mesh.rotation.y += step * 8;
        }
      }
    }

    // EX Super shockwave expansion.
    if (shockLife > 0) {
      shockLife -= step;
      if (shockLife <= 0) shockwave.visible = false;
      else {
        const u = shockLife / 0.38;
        shockwave.scale.setScalar(0.7 + (1 - u) * 4.2);
        shockwave.material.opacity = u * 0.75;
      }
    }

    // Update signature projectiles.
    for (let i = 0; i < projPool.length; i++) {
      const slot = projPool[i];
      const p = st.projectiles[i];
      if (!p) { slot.g.visible = false; continue; }
      const kind = defs[p.owner].id;
      slot.g.visible = true;
      slot.g.position.set(shots[p.owner].sample(p, alpha).x, kind === "tariq" ? 0.45 : p.y, 0);
      slot.ember.visible = kind === "kaelen";
      slot.gale.visible = kind === "nadia";
      slot.quake.visible = kind === "tariq";
      slot.veil.visible = kind === "vesper";
      if (kind === "kaelen") {
        slot.halo.material.color.set(accents[p.owner]);
        slot.ember.rotation.z += step * 14;
        slot.halo.rotation.y += step * 10;
      } else if (kind === "nadia") {
        slot.gale.material.color.set(accents[p.owner]);
        slot.gale.rotation.z += step * (p.vx >= 0 ? -16 : 16);
      } else if (kind === "tariq") {
        slot.quake.material.color.set(accents[p.owner]);
        slot.quake.rotation.z = p.vx >= 0 ? -Math.PI / 2 : Math.PI / 2;
        slot.quake.rotation.x += step * 10;
      } else {
        slot.v1.material.color.set(accents[p.owner]);
        slot.veil.rotation.z += step * 18;
      }
    }

    // Update VFX sparks.
    for (const sp of sparks) {
      if (sp.life <= 0) continue;
      sp.life -= step;
      if (sp.life <= 0) { sp.m.visible = false; continue; }
      sp.m.position.x += sp.vx * step;
      sp.m.position.y += sp.vy * step;
      sp.m.position.z += sp.vz * step;
      sp.vy -= 14 * step;
      const u = sp.life / sp.max;
      sp.m.material.opacity = u;
      sp.m.scale.setScalar(0.35 + u * 0.9);
    }

    // Super flash, storm lightning, animated lava chasm, braziers, mist & rain/embers.
    const superFrac = st.superFlash > 0 ? st.superFlash / 18 : 0;
    env.superLight.intensity = superFrac * 15;
    let lightningFrac = 0;
    if (env.lightningLight && !reducedMotion) {
      // Dramatic double-pulse lightning flash every 7.5 seconds on Storm Roof Dojo.
      const cyc = (clock + 1.8) % 7.5;
      if (cyc < 0.09) lightningFrac = 1.0;
      else if (cyc > 0.16 && cyc < 0.24) lightningFrac = 0.65;
      env.lightningLight.intensity = lightningFrac * 7.5;
    }
    composer?.setFlash?.(Math.max(superFrac * 0.65, lightningFrac * 0.45));
    if (env.lavaMat) env.lavaMat.uniforms.uTime.value = clock;

    for (let i = 0; i < env.flames.length; i++) {
      const fl = env.flames[i];
      for (let t = 0; t < fl.tongues.length; t++) {
        const item = fl.tongues[t];
        const wave = reducedMotion ? 1 : 0.86 + 0.24 * Math.sin(clock * (11 + t * 2.7) + fl.phase + t * 1.4);
        item.m.scale.set(item.sx * (0.94 + wave * 0.08), item.sy * wave, 1);
      }
    }
    for (let i = 0; i < env.brazierLights.length; i++) {
      env.brazierLights[i].intensity = reducedMotion ? 5.4 : 4.6 + 1.15 * Math.sin(clock * 14.5 + i * 2.4);
    }
    for (const ms of env.mists) {
      if (!reducedMotion) ms.sp.position.x = ms.baseX + Math.sin(clock * ms.speed + ms.baseX) * 1.6;
    }
    if (env.rain) {
      const rp = env.rain.geometry.attributes.position;
      const dx = -2.2 * step, dy = -8.6 * step;
      for (let i = 0; i < rp.count; i += 2) {
        let x0 = rp.getX(i) + dx;
        let y0 = rp.getY(i) + dy;
        if (y0 < 0.0) { y0 += 7.5; x0 = ((i * 9.85) % 18) - 9; }
        rp.setXY(i, x0, y0);
        rp.setXY(i + 1, x0 - 0.14, y0 - 0.52);
      }
      rp.needsUpdate = true;
    } else if (env.motes) {
      const mp = env.motes.geometry.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let y = mp.getY(i) + step * (0.55 + (i % 3) * 0.20);
        if (y > 6.5) y = 0;
        mp.setY(i, y);
      }
      mp.needsUpdate = true;
    }

    // Dynamic 2.5D fighting camera (cinematic heroic angle framing full bodies & statues).
    const portrait = camera.aspect < 1;
    if (mode === "ready") {
      const dist = portrait ? 6.5 : 4.20;
      const sway = reducedMotion ? 0 : Math.sin(clock * 0.65) * 0.26;
      camera.fov = portrait ? 48 : 40;
      camera.position.set(sway, 1.44, dist);
      camera.lookAt(0, 1.06, -0.35);
      camera.updateProjectionMatrix();
      return;
    }
    const midX = (p1.x + p2.x) * 0.5;
    const midY = Math.max(p1.y, p2.y) * 0.35 + 1.18;
    const gap = Math.abs(p2.x - p1.x);
    const superZoom = st.superFlash > 0 && !reducedMotion ? (st.superFlash / 18) * 0.72 : 0;
    const targetZ = clamp((portrait ? 7.0 : 4.8) + gap * (portrait ? 0.90 : 0.65) - superZoom, portrait ? 6.6 : 4.5, portrait ? 13.4 : 10.2);
    const targetX = clamp(midX, -3.2, 3.2);
    const shakeAmp = reducedMotion ? 0 : st.shake;
    const sx = shakeAmp ? Math.sin(clock * 95) * shakeAmp : 0;
    const sy = shakeAmp ? Math.cos(clock * 117) * shakeAmp * 0.7 : 0;
    camera.fov = 44;
    const smooth = tracking && step > 0 ? 1 - Math.exp(-step * 10) : 1;
    tracking = true;
    cameraBase.set(lerp(cameraBase.x, targetX, smooth), lerp(cameraBase.y, midY + .46, smooth), lerp(cameraBase.z, targetZ, smooth));
    punch *= Math.exp(-step * 18);
    camera.position.set(
      cameraBase.x + sx + (reducedMotion ? 0 : punch),
      cameraBase.y + sy,
      cameraBase.z - (reducedMotion ? 0 : Math.abs(punch)),
    );
    camera.lookAt(targetX, midY, -0.35);
    camera.updateProjectionMatrix();
  }

  function botPolicy(slot, personality = "tactician") {
    const i = slot === 1 ? 1 : 0;
    const cfg = BOT_STYLE[personality] ?? BOT_STYLE.tactician;
    const raw = duelInput(sim.inspectSlot(i), cfg.agg, cfg.smart);
    const prev = botPrev[i];
    const move = {
      x: raw.x || 0,
      y: raw.y || 0,
      action: Boolean(raw.action),
      alt: Boolean(raw.alt),
      pressed: Boolean(raw.action) && !prev.action,
      altPressed: Boolean(raw.alt) && !prev.alt,
    };
    botPrev[i] = { action: move.action, alt: move.alt };
    return move;
  }

  function fightHud() {
    const st = sim.state;
    const [f0, f1] = st.fighters;
    let banner = "";
    if (f0.hp <= 0 || f1.hp <= 0) banner = "K.O.!";
    else if (st.superFlash > 0) banner = "EX SUPER!";
    else if (st.roundTick >= 45 * 60 - 70) banner = `ROUND ${st.round} · FIGHT!`;
    return {
      round: st.round,
      secs: Math.ceil(st.roundTick / 60),
      wins: [st.wins[0], st.wins[1]],
      banner,
      p1: { name: p1Def.name.split(" · ")[0].toUpperCase(), title: p1Def.title, accent: p1Accent, hp: f0.hp, meter: f0.meter, combo: f0.combo },
      p2: { name: p2Def.name.split(" · ")[0].toUpperCase(), title: p2Def.title, accent: p2Accent, hp: f1.hp, meter: f1.meter, combo: f1.combo },
    };
  }

  function dispose() {
    if (!root.parent) return;
    root.removeFromParent();
    setDraw?.(null);
    mirror?.dispose();
    detail.dispose();
    restore();
    const owned = new Set();
    if (scene.environment) owned.add(scene.environment);
    root.traverse(node => {
      for (const resource of [node.geometry, node.shadow, node.skeleton]) if (resource) owned.add(resource);
      if (node.isInstancedMesh) owned.add(node);
      for (const mat of [node.material].flat()) {
        if (!mat) continue;
        owned.add(mat);
        for (const value of Object.values(mat)) if (value?.isTexture) owned.add(value);
      }
    });
    for (const resource of owned) resource.dispose();
    Object.assign(scene, { background, fog, environment, environmentIntensity });
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  return {
    dispose,
    reset,
    update,
    render,
    status: () => sim.status(),
    inspect: () => sim.inspect(),
    inspectSlot: (slot) => sim.inspectSlot(slot),
    botPolicy,
    fightHud,
  };
}
