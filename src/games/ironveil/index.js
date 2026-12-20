import * as THREE from "three";
import { ARENA_HALF, MAX_METER, MOVES, createDuel, duelInput } from "./duel.js";
import { FIGHTERS, pickFighter, pickStage } from "./roster.js";
import { buildMortalFighterRig } from "./fighter-mesh.js";
import { buildArenaEnvMap, getCombatMaps } from "./textures.js";

const TAU = Math.PI * 2;
const FLASH_WHITE = new THREE.Color(0xffffff);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function pbr(color, metalness = 0.08, roughness = 0.62, emissive = 0x000000, emissiveIntensity = 0, maps = null) {
  const mat = new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity });
  if (maps?.normalMap) {
    mat.normalMap = maps.normalMap;
    mat.normalScale = new THREE.Vector2(0.8, 0.8);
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
    hy: 0.91 + bob * 0.028,
    trx: 0.16,
    try: -0.46,
    hdy: 0.44,
    hdx: -0.09,
    alx: -1.04 + bob * 0.08,
    aly: 0.24,
    alz: 0.32,
    alex: -1.16,
    arx: -0.64 - bob * 0.08,
    ary: -0.28,
    arz: -0.34,
    arex: -1.36,
    llx: -0.42,
    llkx: 0.54,
    lrx: 0.28,
    lrkx: 0.24,
  };
}

function computePose(f, clock) {
  const bob = Math.sin(clock * 5.8 + f.slot * 2.1);
  if (f.state === "ko") {
    return { hy: 0.26, hrx: -1.48, trx: -0.1, alx: -0.3, alz: 1.1, alex: -0.2, arx: 0.2, arz: -1.0, arex: -0.3, llx: 0.1, llkx: 0.15, lrx: -0.1, lrkx: 0.2 };
  }
  if (f.state === "victory") {
    const wave = Math.sin(clock * 4);
    return { hy: 0.96, trx: -0.12, try: 0.24, hdx: -0.16, alx: -0.32, alz: 0.45, alex: -0.5, arx: -2.65 + wave * 0.12, arz: -0.28, arex: -0.18, llx: -0.18, llkx: 0.18, lrx: 0.18, lrkx: 0.18 };
  }
  if (f.state === "knockdown") {
    return { hy: 0.44, hrx: -1.18, trx: 0.18, alx: -1.2, alz: 0.9, alex: -0.4, arx: -1.0, arz: -0.9, arex: -0.4, llx: -0.8, llkx: 0.6, lrx: -0.6, lrkx: 0.7 };
  }
  if (f.state === "hitstun") {
    return { hy: 0.88, trx: -0.48, try: 0.42, hdx: -0.35, alx: -0.3, alz: 0.85, alex: -0.5, arx: -0.2, arz: -0.85, arex: -0.5, llx: 0.22, llkx: 0.42, lrx: -0.18, lrkx: 0.50 };
  }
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
      case "jab1":
        return { hy: 0.90, trx: 0.24 * s, try: 0.68 * s, hdy: -0.58 * s, alx: -1.62 * s - 0.3, alex: active ? -0.05 : -1.2, arx: -0.35, arex: -1.35, llx: -0.48, llkx: 0.60, lrx: 0.38, lrkx: 0.26 };
      case "jab2":
        return { hy: 0.89, trx: 0.28 * s, try: -0.84 * s, hdy: 0.68 * s, arx: -1.64 * s - 0.3, arex: active ? -0.04 : -1.3, alx: -0.4, alex: -1.25, llx: 0.38, llkx: 0.36, lrx: -0.52, lrkx: 0.58 };
      case "jab3":
      case "heavy":
        return { hy: 0.92, trx: -0.26 * s, try: 1.18 * s, hdy: -0.78 * s, alx: -0.5, alz: 1.1, arx: -0.4, arz: -0.9, llx: -0.2, llkx: 0.28, lrx: active ? -1.62 : -0.4, lrkx: active ? 0.06 : 1.1 };
      case "sweep":
        return { hy: 0.46, trx: -0.34, try: 1.08 * s, alx: -0.3, alz: 0.9, arx: 0.2, arz: -0.8, llx: -1.2, llkx: 1.5, lrx: active ? -1.46 : -0.5, lrkx: active ? 0.06 : 1.2 };
      case "airKick":
        return { hy: 0.90, trx: -0.42, try: 0.58, alx: -0.4, alz: 1.2, arx: -0.6, arz: -1.0, llx: -1.28, llkx: 0.08, lrx: -0.65, lrkx: 1.35 };
      case "special":
      case "super":
        return {
          hy: f.move === "super" ? 0.96 : 0.84,
          trx: active ? 0.38 : -0.25,
          try: 0,
          hdx: active ? -0.22 : 0.12,
          alx: active ? -1.64 : 0.45,
          aly: active ? -0.2 : 0.5,
          alz: active ? 0.08 : 0.45,
          alex: active ? -0.05 : -1.4,
          arx: active ? -1.64 : 0.45,
          ary: active ? 0.2 : -0.5,
          arz: active ? -0.08 : -0.45,
          arex: active ? -0.05 : -1.4,
          llx: -0.62,
          llkx: 0.76,
          lrx: 0.48,
          lrkx: 0.34,
        };
      case "upper":
        return { hy: 0.98, trx: -0.28, try: -0.98 * s, arx: active ? -2.95 : -0.5, arex: active ? -0.06 : -1.5, alx: 0.3, alz: 0.7, llx: -0.95, llkx: 1.15, lrx: 0.40, lrkx: 0.14 };
      case "grab":
        return { hy: 0.88, trx: 0.38, alx: -1.48, aly: -0.35, alex: -0.45, arx: -1.48, ary: 0.35, arex: -0.45, llx: -0.46, llkx: 0.62, lrx: 0.40, lrkx: 0.30 };
    }
  }
  if (f.state === "dash") {
    const fwd = Math.sign(f.vx) === f.facing;
    return { hy: 0.82, trx: fwd ? 0.58 : -0.38, alx: fwd ? 0.85 : -1.1, alex: -0.4, arx: fwd ? 0.65 : -1.1, arex: -0.5, llx: fwd ? -0.78 : 0.45, llkx: 0.72, lrx: fwd ? 0.64 : -0.55, lrkx: 0.52 };
  }
  if (f.state === "jump") {
    return { hy: 0.94, trx: 0.18, alx: -1.1, alz: 0.75, alex: -0.8, arx: -0.9, arz: -0.75, arex: -0.8, llx: -0.88, llkx: 1.25, lrx: -0.32, lrkx: 0.95 };
  }
  if (f.state === "crouch") {
    return { hy: 0.56, trx: 0.34, try: -0.34, alx: -1.18, alex: -1.25, arx: -0.90, arex: -1.35, llx: -1.12, llkx: 1.66, lrx: 0.24, lrkx: 1.44 };
  }
  if (f.state === "walk") {
    const cyc = Math.sin(clock * 11.5);
    return { hy: 0.90 + Math.abs(cyc) * 0.04, trx: 0.18, try: -0.36 + cyc * 0.12, hdy: 0.34, alx: -0.92 + cyc * 0.18, alex: -1.16, arx: -0.66 - cyc * 0.18, arex: -1.28, llx: -0.34 + cyc * 0.54, llkx: 0.50 + Math.max(0, -cyc) * 0.45, lrx: 0.26 - cyc * 0.54, lrkx: 0.34 + Math.max(0, cyc) * 0.45 };
  }
  return heroGuardPose(bob);
}

// Standalone hero asset exported to public/artifacts/ironveil.glb and shown in the gallery studio.
export function createAsset(accent = "#e88a1a") {
  const root = new THREE.Group();
  root.name = "Ember Shinobi Champion";
  const basalt = pbr(0x1b171f, 0.28, 0.64);
  const stone = pbr(0x2f2834, 0.22, 0.66);
  const bronze = pbr(0xa86f2d, 0.86, 0.24, 0xa86f2d, 0.10);
  const glow = pbr(accent, 0.2, 0.24, accent, 1.05);

  // Compact obsidian octagonal dueling plinth so the sculpted hero fills the showcase frame.
  addMesh(root, new THREE.CylinderGeometry(0.76, 0.88, 0.20, 8), basalt, 0, -0.10, 0);
  addMesh(root, new THREE.CylinderGeometry(0.64, 0.72, 0.09, 8), stone, 0, 0.045, 0);
  addMesh(root, new THREE.TorusGeometry(0.74, 0.022, 6, 8), bronze, 0, 0.015, 0, Math.PI / 2, 0, 0);
  addMesh(root, new THREE.TorusGeometry(0.52, 0.014, 6, 32), glow, 0, 0.094, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(root, new THREE.BoxGeometry(0.11, 0.13, 0.11), bronze, Math.cos(a) * 0.73, 0.025, Math.sin(a) * 0.73, 0, a, 0);
  }

  // Export texture-free sculpted GLB (useBrowserMaps: false) so GLTFExporter stays crisp & portable.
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

function buildSkyDome(stage) {
  const geo = new THREE.SphereGeometry(90, 20, 14);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const top = new THREE.Color(stage.skyTop);
  const mid = new THREE.Color(stage.skyMid);
  const bot = new THREE.Color(stage.skyBot);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = clamp(pos.getY(i) / 60, -0.2, 1);
    if (h < 0.22) tmp.copy(bot).lerp(mid, clamp((h + 0.1) / 0.32, 0, 1));
    else tmp.copy(mid).lerp(top, clamp((h - 0.22) / 0.78, 0, 1));
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

function buildArenaStage(scene, stage) {
  scene.background = new THREE.Color(stage.fog);
  scene.fog = new THREE.FogExp2(stage.fog, 0.024);
  if (scene.environment && scene.environment.isTexture) scene.environment.dispose();
  const envMap = buildArenaEnvMap(stage);
  if (envMap) scene.environment = envMap;
  const maps = getCombatMaps();
  scene.add(buildSkyDome(stage));

  // Dramatic eclipsed blood-moon / storm-moon / volcanic sun disc.
  const orb = new THREE.Mesh(
    new THREE.CircleGeometry(7.2, 32),
    new THREE.MeshBasicMaterial({ color: stage.sun, fog: false }),
  );
  orb.position.set(0, 7.8, -42);
  scene.add(orb);

  // Moody Mortal Kombat chiaroscuro lighting: low fill, crisp key, blazing dual rim lights.
  scene.add(new THREE.HemisphereLight(stage.sun, stage.fill, 0.56));
  const key = new THREE.DirectionalLight(stage.sun, 2.55);
  key.position.set(6.5, 11.5, 8.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -2;
  key.shadow.bias = -0.0008;
  scene.add(key);

  const rim = new THREE.DirectionalLight(stage.rim, 2.15);
  rim.position.set(-5.5, 6.2, -8.5);
  scene.add(rim);

  const fillRim = new THREE.DirectionalLight(stage.glow, 1.15);
  fillRim.position.set(7.0, 3.8, -5.5);
  scene.add(fillRim);

  const superLight = new THREE.PointLight(0xffe29a, 0, 18);
  superLight.position.set(0, 3.2, 2.8);
  scene.add(superLight);

  const wetFloor = stage.id === "storm-dojo";
  const floorMat = pbr(stage.floor, wetFloor ? 0.34 : 0.16, wetFloor ? 0.36 : 0.62, 0x000000, 0, maps.stone);
  const floorAlt = pbr(stage.floorAlt, wetFloor ? 0.40 : 0.22, wetFloor ? 0.32 : 0.54, 0x000000, 0, maps.stone);
  const inlayMat = pbr(stage.inlay, 0.86, 0.24, stage.inlay, 0.38);
  const archTrimMat = pbr(stage.inlay, 0.80, 0.30, stage.inlay, 0.12);
  const bannerHex = stage.id === "storm-dojo" ? "#142240" : stage.id === "basalt-crucible" ? "#3b0f14" : "#4f1218";
  const bannerMat = pbr(bannerHex, 0.08, 0.86, 0x000000, 0, maps.cloth);
  const stoneMat = pbr(stage.stone, 0.18, 0.78, 0x000000, 0, maps.stone);
  const stoneLight = pbr(stage.stoneLight, 0.16, 0.72, 0x000000, 0, maps.stone);
  const ironMat = pbr(0x1f222a, 0.86, 0.34, 0x000000, 0, maps.steel);
  const mountainMat = pbr(new THREE.Color(stage.stone).lerp(new THREE.Color(stage.fog), 0.45), 0.04, 0.94);
  const glowMat = pbr(stage.glow, 0.08, 0.18, stage.glow, 1.85);
  const flameOuterMat = new THREE.MeshBasicMaterial({ color: stage.glow, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff2c2, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false });
  const pitMat = new THREE.MeshBasicMaterial({ color: stage.pit });

  // Main raised fighting bridge.
  addMesh(scene, new THREE.BoxGeometry(14.2, 1.1, 6.2), stoneMat, 0, -0.55, -0.4);
  addMesh(scene, new THREE.BoxGeometry(13.2, 0.12, 4.8), floorMat, 0, -0.04, 0);
  // Subtle checkered dueling tiles.
  for (let i = -5; i <= 5; i++) {
    if (i % 2 === 0) addMesh(scene, new THREE.BoxGeometry(1.08, 0.04, 3.2), floorAlt, i * 1.12, 0.005, 0);
  }
  // Inlaid dueling ring & stage-edge markers.
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.92, 40), inlayMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.028;
  scene.add(ring);
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.64, 24), inlayMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.028;
  scene.add(innerRing);
  for (const s of [-1, 1]) {
    addMesh(scene, new THREE.BoxGeometry(0.18, 0.06, 4.2), inlayMat, s * ARENA_HALF, 0.02, 0);
  }

  // Lower pit / molten sea below bridge.
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(140, 100), pitMat);
  pit.rotation.x = -Math.PI / 2;
  pit.position.y = -3.8;
  scene.add(pit);

  // Rear balustrade, flickering iron fire braziers (multi-tongue additive flames), lanterns & gate arch.
  addMesh(scene, new THREE.BoxGeometry(13.8, 0.42, 0.52), stoneLight, 0, 0.21, -2.55);
  const flames = [];
  const brazierLights = [];
  const tongueGeo = new THREE.SphereGeometry(0.14, 8, 8);
  tongueGeo.scale(0.85, 2.4, 0.85);
  for (const bx of [-4.6, -2.35, 2.35, 4.6]) {
    addMesh(scene, new THREE.CylinderGeometry(0.14, 0.24, 0.72, 8), ironMat, bx, 0.36, -2.28);
    addMesh(scene, new THREE.CylinderGeometry(0.36, 0.16, 0.22, 8), ironMat, bx, 0.80, -2.28);
    addMesh(scene, new THREE.TorusGeometry(0.36, 0.025, 6, 12), archTrimMat, bx, 0.91, -2.28, Math.PI / 2, 0, 0);
    addMesh(scene, new THREE.CylinderGeometry(0.29, 0.24, 0.08, 8), glowMat, bx, 0.90, -2.28);
    // 4 overlapping soft additive flame tongues for atmospheric fire (no solid low-poly cones!).
    const group = new THREE.Group();
    group.position.set(bx, 0.95, -2.28);
    const tongues = [];
    for (let t = 0; t < 4; t++) {
      const ang = (t / 4) * TAU;
      const m = new THREE.Mesh(tongueGeo, t === 0 ? flameCoreMat : flameOuterMat);
      m.position.set(t === 0 ? 0 : Math.cos(ang) * 0.10, t === 0 ? 0.20 : 0.24, t === 0 ? 0 : Math.sin(ang) * 0.08);
      m.scale.setScalar(t === 0 ? 0.78 : 0.92 + (t % 2) * 0.16);
      m.rotation.z = t === 0 ? 0 : Math.cos(ang) * 0.18;
      group.add(m);
      tongues.push(m);
    }
    scene.add(group);
    flames.push({ group, tongues, phase: bx * 1.7 });
  }
  for (const lx of [-2.35, 2.35]) {
    const bl = new THREE.PointLight(stage.glow, 4.2, 10.5);
    bl.position.set(lx, 1.75, -1.65);
    scene.add(bl);
    brazierLights.push(bl);
  }
  const lanterns = [];
  for (let i = 0; i < stage.pillars; i++) {
    const t = stage.pillars === 1 ? 0 : i / (stage.pillars - 1) - 0.5;
    const x = t * 11.4;
    const h = Math.abs(t) > 0.3 ? 5.6 : 4.4;
    addMesh(scene, new THREE.BoxGeometry(0.72, h, 0.72), stoneMat, x, h / 2, -3.1);
    addMesh(scene, new THREE.BoxGeometry(1.02, 0.24, 1.02), stoneLight, x, h + 0.12, -3.1);
    addMesh(scene, new THREE.BoxGeometry(0.84, 0.18, 0.84), archTrimMat, x, h + 0.32, -3.1);
    const lamp = addMesh(scene, new THREE.OctahedronGeometry(0.22, 0), glowMat, x, h - 0.42, -2.42);
    lanterns.push(lamp);
    // Crossbar & cloth banner with gold hem trim and diamond emblem.
    const by = h - 1.95;
    addMesh(scene, new THREE.CylinderGeometry(0.035, 0.035, 0.82, 8), archTrimMat, x, by + 1.12, -2.70, 0, 0, Math.PI / 2);
    addMesh(scene, new THREE.BoxGeometry(0.54, 2.12, 0.04), bannerMat, x, by, -2.72);
    addMesh(scene, new THREE.BoxGeometry(0.58, 0.09, 0.055), inlayMat, x, by + 0.98, -2.71);
    addMesh(scene, new THREE.BoxGeometry(0.58, 0.09, 0.055), inlayMat, x, by - 0.98, -2.71);
    const emblem = addMesh(scene, new THREE.OctahedronGeometry(0.14, 0), inlayMat, x, by + 0.12, -2.69);
    emblem.scale.set(0.85, 1.35, 0.2);
  }

  // Grand central silhouette archway framing the sun/moon behind the fighters.
  for (const s of [-1, 1]) {
    addMesh(scene, new THREE.BoxGeometry(1.1, 6.2, 1.2), stoneMat, s * 3.1, 2.6, -7.8);
    addMesh(scene, new THREE.BoxGeometry(1.45, 0.32, 1.5), stoneLight, s * 3.1, 5.8, -7.8);
  }
  addMesh(scene, new THREE.BoxGeometry(8.8, 0.65, 1.4), stoneLight, 0, 6.25, -7.8);
  addMesh(scene, new THREE.BoxGeometry(9.6, 0.28, 1.65), archTrimMat, 0, 6.72, -7.8);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.28, 8, 28, Math.PI), stoneLight);
  arch.position.set(0, 3.2, -7.8);
  scene.add(arch);

  // Distant terraced citadel rooftops with stepped cornices & warm window accents.
  for (let i = -5; i <= 5; i++) {
    const w = 5.4 + ((i * 7) & 3) * 1.3;
    const h = 4.2 + Math.abs(Math.sin(i * 1.3 + 0.5)) * 6.8;
    const bx = i * 6.8;
    const bz = -22 - (Math.abs(i) % 3) * 4;
    const topY = h - 4.2;
    addMesh(scene, new THREE.BoxGeometry(w, h, 4.2), stoneMat, bx, h / 2 - 4.2, bz);
    addMesh(scene, new THREE.BoxGeometry(w + 0.7, 0.28, 4.6), stoneLight, bx, topY + 0.14, bz);
    if (i % 2 !== 0) {
      addMesh(scene, new THREE.BoxGeometry(w * 0.58, 1.25, 3.0), stoneMat, bx, topY + 0.88, bz);
      addMesh(scene, new THREE.BoxGeometry(w * 0.68, 0.22, 3.3), stoneLight, bx, topY + 1.56, bz);
    }
    if (topY > 1.8 && i !== 0) {
      for (const wx of [-w * 0.22, w * 0.22]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.48), glowMat);
        win.position.set(bx + wx, topY - 1.1, bz + 2.13);
        scene.add(win);
      }
    }
  }

  // Flanking mountain peaks behind the skyline, kept low behind the center arch disc.
  const peaks = [
    [-34, 15, 19, -37], [-21, 12, 16, -39], [-11, 9, 10, -40],
    [0, 11, 7.5, -40.5], [11, 9, 10.5, -40], [22, 13, 17, -39], [35, 15, 20, -37],
  ];
  for (const [px, pr, ph, pz] of peaks) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(pr, ph, 6), mountainMat);
    peak.position.set(px, ph / 2 - 4.6, pz);
    peak.rotation.y = px * 0.17;
    scene.add(peak);
  }

  // Drifting ambient embers / rain streaks.
  const moteCount = 44;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = ((i * 19.7) % 16) - 8;
    motePos[i * 3 + 1] = (i * 1.37) % 6.5;
    motePos[i * 3 + 2] = ((i * 11.3) % 8) - 5.5;
  }
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: stage.glow, size: stage.id === "storm-dojo" ? 0.11 : 0.14, transparent: true, opacity: 0.78 }));
  scene.add(motes);

  return { superLight, lanterns, motes, flames, brazierLights, envMap, isRain: stage.id === "storm-dojo" };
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
  // Map shared BotBento Arena archetypes seamlessly when picked in Bot Arena.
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

export function createGame({ scene, camera, seed = 721, options = {}, reducedMotion = false, finish = () => {}, sound = () => {} }) {
  const p1Def = pickFighter(resolveFighterId(options.character), 0);
  // Default standard matchup pairs Kaelen (ember) vs Nadia (tempest cyan) for crisp contrast.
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
  const env = buildArenaStage(scene, stageDef);
  const p1Accent = options.accent && options.accent !== "#ff5a2f" && options.accent !== "#ff5a1f" && options.accent !== "#e88a1a" ? options.accent : p1Def.accent;
  const p2Accent = p2Def.id === p1Def.id ? (MIRROR_ACCENTS[p2Def.id] || "#29d4ff") : p2Def.accent;
  const defs = [p1Def, p2Def];

  const rigs = [buildMortalFighterRig(p1Def, p1Accent), buildMortalFighterRig(p2Def, p2Accent)];
  const shadows = [];
  const auras = [];
  const slashArcs = [];
  const upperPillars = [];
  const accents = [p1Accent, p2Accent];
  const botPrev = [{ action: false, alt: false }, { action: false, alt: false }];

  for (let i = 0; i < 2; i++) {
    scene.add(rigs[i].root);
    const sh = new THREE.Mesh(
      new THREE.CircleGeometry(0.66, 22),
      new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: 0.50, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.032;
    scene.add(sh);
    shadows.push(sh);

    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.70, 28),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.04;
    scene.add(aura);
    auras.push(aura);

    const slash = new THREE.Mesh(
      new THREE.TorusGeometry(0.86, 0.065, 6, 18, Math.PI * 0.92),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    slash.visible = false;
    scene.add(slash);
    slashArcs.push(slash);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.24, 2.8, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: accents[i], transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    pillar.visible = false;
    scene.add(pillar);
    upperPillars.push({ mesh: pillar, life: 0 });
  }

  // Radial EX Super ground shockwave ring (pooled).
  const shockwave = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.05, 32),
    new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
  );
  shockwave.rotation.x = -Math.PI / 2;
  shockwave.position.y = 0.06;
  shockwave.visible = false;
  scene.add(shockwave);
  let shockLife = 0;

  // Pooled energy projectiles (max 4 visible) with signature fighter silhouettes.
  const projPool = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const ember = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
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
    scene.add(g);
    projPool.push({ g, ember, halo, gale, quake, veil, v1 });
  }

  // Pooled hit-sparks / block bursts / dust puffs.
  const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  const sparks = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0 }));
    m.visible = false;
    scene.add(m);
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
  let lastEventTick = -1;

  function reset() {
    sim.reset();
    lastEventTick = -1;
    shockLife = 0;
    shockwave.visible = false;
    botPrev[0] = { action: false, alt: false };
    botPrev[1] = { action: false, alt: false };
    for (const p of projPool) p.g.visible = false;
    for (const sp of sparks) { sp.life = 0; sp.m.visible = false; }
    for (let i = 0; i < 2; i++) {
      slashArcs[i].visible = false;
      upperPillars[i].life = 0;
      upperPillars[i].mesh.visible = false;
      setPose(rigs[i], heroGuardPose(0), 1);
    }
  }

  function render(dt, mode) {
    const step = clamp(dt || 0, 0, 0.067);
    if (mode === "play" || mode === "ready") clock += step;
    const st = sim.state;

    // Drain newly emitted combat VFX events.
    if (st.tick !== lastEventTick) {
      lastEventTick = st.tick;
      for (const ev of st.events) {
        if (ev.type === "hit") spawnBurst(ev.x, ev.y, 0xffd25a, 10, 5.2);
        else if (ev.type === "superhit") spawnBurst(ev.x, ev.y, accents[ev.owner], 20, 7.8);
        else if (ev.type === "block") spawnBurst(ev.x, ev.y, 0x8ef0ff, 8, 3.8);
        else if (ev.type === "super") {
          spawnBurst(ev.x, ev.y, accents[ev.owner], 16, 5.2);
          shockwave.position.x = ev.x;
          shockwave.material.color.set(accents[ev.owner]);
          shockwave.scale.setScalar(0.5);
          shockwave.visible = true;
          shockLife = 0.38;
        } else if (ev.type === "upper") {
          const up = upperPillars[ev.owner];
          up.mesh.position.set(ev.x, 1.35, 0);
          up.mesh.visible = true;
          up.life = 0.28;
          spawnBurst(ev.x, 0.5, accents[ev.owner], 9, 4.0);
        } else if (ev.type === "wave") spawnBurst(ev.x, ev.y, accents[ev.owner], 10, 4.0);
        else if (ev.type === "dust") spawnBurst(ev.x, 0.08, stageDef.stoneLight, 5, 2.2);
      }
    }

    // Update fighters.
    for (let i = 0; i < 2; i++) {
      const f = st.fighters[i];
      const rig = rigs[i];
      const readyOffset = mode === "ready" ? (i === 0 ? -1.06 : 1.06) : f.x;
      rig.root.position.set(readyOffset, f.y, 0);
      const yawBias = mode === "ready" ? 0.34 : 0.18;
      rig.root.rotation.y = f.facing > 0 ? Math.PI / 2 - yawBias : -Math.PI / 2 + yawBias;
      setPose(rig, computePose(f, clock), step > 0 ? clamp(step * 18, 0.18, 0.65) : 1);

      // Dynamic sash & split MK loincloth sway (hangs naturally under gravity, whips when dashing).
      const sway = Math.sin(clock * 5.6 + i * 1.9) * 0.09 + Math.abs(f.vx) * 0.11;
      rig.scarfA.rotation.x = 0.08 + sway;
      rig.scarfB.rotation.x = 0.08 + sway * 1.2;
      rig.scarfA.rotation.z = Math.cos(clock * 4.0 + i) * 0.07;
      const kickLift = f.state === "attack" && (f.move === "heavy" || f.move === "jab3" || f.move === "sweep" || f.move === "airKick") ? 0.34 : 0;
      rig.loinFront.rotation.x = -0.10 - kickLift - Math.abs(f.vx) * 0.04 + Math.sin(clock * 5.2 + i) * 0.04;
      rig.loinBack.rotation.x = 0.14 + Math.abs(f.vx) * 0.06 + Math.cos(clock * 4.8 + i) * 0.05;

      // Hit-flash emissive tint.
      const flashing = f.flash > 0 && (f.flash % 2 === 0);
      for (let k = 0; k < rig.flashMats.length; k++) {
        rig.flashMats[k].emissive.copy(flashing ? FLASH_WHITE : rig.baseEmissive[k]);
        rig.flashMats[k].emissiveIntensity = flashing ? 0.95 : rig.baseEmissiveInt[k];
      }

      // Ground contact shadow & EX-ready aura ring.
      shadows[i].position.x = readyOffset;
      const shScale = clamp(1 - f.y * 0.16, 0.45, 1.08);
      shadows[i].scale.setScalar(shScale);
      auras[i].position.x = readyOffset;
      auras[i].material.opacity = f.meter >= MAX_METER ? 0.52 + 0.28 * Math.sin(clock * 9) : 0;
      auras[i].scale.setScalar(1 + 0.08 * Math.sin(clock * 8));

      // Kinetic strike slash arc on active melee frames.
      const slash = slashArcs[i];
      if (mode === "play" && f.state === "attack" && f.move && f.move !== "special" && f.move !== "grab" && f.move !== "jab1") {
        const m = MOVES[f.move];
        const inActive = f.frame >= m.startup - 1 && f.frame <= m.startup + m.active + 2;
        slash.visible = inActive;
        if (inActive) {
          const frac = clamp((f.frame - (m.startup - 1)) / (m.active + 3), 0, 1);
          const sweepY = f.move === "sweep" ? 0.34 : f.move === "upper" ? 1.45 : 1.05;
          slash.position.set(f.x + f.facing * (0.45 + frac * 0.42), f.y + sweepY, 0.14);
          slash.scale.setScalar(f.move === "super" ? 1.65 : f.move === "heavy" || f.move === "jab3" ? 1.18 : 0.92);
          slash.rotation.set(f.move === "sweep" ? Math.PI * 0.44 : 0.25, 0, f.facing > 0 ? -0.9 + frac * 1.4 : Math.PI + 0.9 - frac * 1.4);
          slash.material.opacity = (1 - frac * 0.72) * 0.85;
        }
      } else {
        slash.visible = false;
      }

      // Uppercut vertical energy pillar decay.
      const up = upperPillars[i];
      if (up.life > 0) {
        up.life -= step;
        if (up.life <= 0) { up.mesh.visible = false; }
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

    // Update signature projectiles per fighter.
    for (let i = 0; i < projPool.length; i++) {
      const slot = projPool[i];
      const p = st.projectiles[i];
      if (!p) { slot.g.visible = false; continue; }
      const kind = defs[p.owner].id;
      slot.g.visible = true;
      slot.g.position.set(p.x, kind === "tariq" ? 0.45 : p.y, 0);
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

    // Super flash pulse, flickering iron fire braziers & drifting embers / rain.
    env.superLight.intensity = st.superFlash > 0 ? (st.superFlash / 18) * 14 : 0;
    for (let i = 0; i < env.flames.length; i++) {
      const fl = env.flames[i];
      for (let t = 0; t < fl.tongues.length; t++) {
        const m = fl.tongues[t];
        const wave = reducedMotion ? 1 : 0.84 + 0.28 * Math.sin(clock * (12 + t * 2.5) + fl.phase + t * 1.4);
        const base = t === 0 ? 0.78 : 0.92 + (t % 2) * 0.16;
        m.scale.set(base * (0.94 + wave * 0.08), base * wave, base * (0.94 + wave * 0.08));
      }
    }
    for (let i = 0; i < env.brazierLights.length; i++) {
      env.brazierLights[i].intensity = reducedMotion ? 4.2 : 3.8 + 0.95 * Math.sin(clock * 14.5 + i * 2.4);
    }
    const mp = env.motes.geometry.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      let y = mp.getY(i) + step * (env.isRain ? -(3.4 + (i % 3) * 0.9) : (0.52 + (i % 3) * 0.20));
      if (y > 6.5) y = 0;
      else if (y < 0) y = 6.5;
      mp.setY(i, y);
    }
    mp.needsUpdate = true;

    // Dynamic 2.5D fighting camera (dramatic closer hero face-off in ready view).
    const portrait = camera.aspect < 1;
    if (mode === "ready") {
      const dist = portrait ? 6.6 : 4.10;
      const sway = reducedMotion ? 0 : Math.sin(clock * 0.65) * 0.28;
      camera.fov = portrait ? 48 : 40;
      camera.position.set(sway, 1.50, dist);
      camera.lookAt(0, 1.14, -0.4);
      camera.updateProjectionMatrix();
      return;
    }
    const [p1, p2] = st.fighters;
    const midX = (p1.x + p2.x) * 0.5;
    const midY = Math.max(p1.y, p2.y) * 0.35 + 1.28;
    const gap = Math.abs(p2.x - p1.x);
    const superZoom = st.superFlash > 0 && !reducedMotion ? (st.superFlash / 18) * 0.65 : 0;
    const targetZ = clamp((portrait ? 7.2 : 5.0) + gap * (portrait ? 0.92 : 0.68) - superZoom, portrait ? 6.8 : 4.8, portrait ? 13.8 : 10.6);
    const targetX = clamp(midX, -3.2, 3.2);
    const shakeAmp = reducedMotion ? 0 : st.shake;
    const sx = shakeAmp ? Math.sin(clock * 95) * shakeAmp : 0;
    const sy = shakeAmp ? Math.cos(clock * 117) * shakeAmp * 0.7 : 0;
    camera.fov = 46;
    const smooth = step > 0 ? clamp(step * 10, 0.12, 0.45) : 1;
    camera.position.set(
      lerp(camera.position.x, targetX, smooth) + sx,
      lerp(camera.position.y, midY + 0.72, smooth) + sy,
      lerp(camera.position.z, targetZ, smooth),
    );
    camera.lookAt(targetX, midY, -0.4);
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
    return {
      round: st.round,
      secs: Math.ceil(st.roundTick / 60),
      wins: [st.wins[0], st.wins[1]],
      p1: { name: p1Def.name.split(" · ")[0].toUpperCase(), title: p1Def.title, accent: p1Accent, hp: f0.hp, meter: f0.meter, combo: f0.combo },
      p2: { name: p2Def.name.split(" · ")[0].toUpperCase(), title: p2Def.title, accent: p2Accent, hp: f1.hp, meter: f1.meter, combo: f1.combo },
    };
  }

  return {
    reset,
    update: (dt, input, input2) => sim.update(dt, input, input2),
    render,
    status: () => sim.status(),
    inspect: () => sim.inspect(),
    inspectSlot: (slot) => sim.inspectSlot(slot),
    botPolicy,
    fightHud,
  };
}
