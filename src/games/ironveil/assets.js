// Cached browser asset loader & skeletal combat controller for Ironveil Duel.
// Loads optimized rigged PBR fighters, CC0 Mesh2Motion fighting clips, and
// Poly Haven CC0 environment props, PBR stone/roof textures, and 360° skies.
// Safe no-op in Node (pack.mjs) and single-file offline HTML (connect-src 'none').
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { MOVES } from "./duel.js";

const FIGHTER_IDS = ["kaelen", "nadia", "tariq", "vesper"];
const TEX_FILES = [
  "sky_courtyard", "sky_storm", "sky_crucible",
  "floor_courtyard_diff", "floor_courtyard_nor", "floor_courtyard_rough",
  "floor_storm_diff", "floor_storm_nor", "floor_storm_rough",
  "floor_crucible_diff", "floor_crucible_nor", "floor_crucible_rough",
  "wall_stone_diff", "wall_stone_nor", "wall_stone_rough",
  "roof_tiles_diff", "roof_tiles_nor", "roof_tiles_rough",
];
const SRGB_TEX = new Set([
  "sky_courtyard", "sky_storm", "sky_crucible",
  "floor_courtyard_diff", "floor_storm_diff", "floor_crucible_diff",
  "wall_stone_diff", "roof_tiles_diff",
]);

let cache = null;
let loading = null;

function isOfflineDoc() {
  if (typeof window === "undefined" || typeof document === "undefined") return true;
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") || "";
  return csp.includes("connect-src 'none'");
}

function assetUrl(rel) {
  return new URL("./ironveil/" + rel, document.baseURI).href;
}

function cloneTexture(src, repeatX = 1, repeatY = 1) {
  if (!src) return null;
  const t = src.clone();
  t.needsUpdate = true;
  if (repeatX !== 1 || repeatY !== 1) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
  }
  return t;
}

function cloneMaterialClean(mat) {
  const m = mat.clone();
  for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"]) {
    if (m[key]?.isTexture) m[key] = cloneTexture(m[key]);
  }
  return m;
}

function cloneSubtreeWithFreshMaterials(src) {
  const clone = src.clone(true);
  clone.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.material = Array.isArray(o.material)
      ? o.material.map(cloneMaterialClean)
      : cloneMaterialClean(o.material);
  });
  return clone;
}

export async function prepareIronveilAssets() {
  if (cache) return cache;
  if (isOfflineDoc()) return null;
  if (loading) return loading;

  loading = (async () => {
    try {
      const gltfLoader = new GLTFLoader();
      const texLoader = new THREE.TextureLoader();
      const loadGlb = (rel) => gltfLoader.loadAsync(assetUrl(rel));
      const loadTex = (name) =>
        texLoader.loadAsync(assetUrl(`tex/${name}.jpg`)).then((t) => {
          t.colorSpace = SRGB_TEX.has(name) ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.anisotropy = 4;
          return [name, t];
        }).catch(() => [name, null]);

      const [animsRes, propsGlb, fighterPairs, texPairs] = await Promise.all([
        fetch(assetUrl("anims.json")).then((r) => (r.ok ? r.json() : null)),
        loadGlb("props.glb").catch(() => null),
        Promise.all(FIGHTER_IDS.map((id) => loadGlb(`${id}.glb`).then((g) => [id, g]).catch(() => [id, null]))),
        Promise.all(TEX_FILES.map(loadTex)),
      ]);

      const fighters = Object.fromEntries(fighterPairs.filter(([, g]) => Boolean(g)));
      const textures = Object.fromEntries(texPairs.filter(([, t]) => Boolean(t)));
      const props = {};
      if (propsGlb?.scene) {
        for (const child of propsGlb.scene.children) {
          props[child.name] = child;
        }
      }
      if (!Object.keys(fighters).length) return null;
      cache = { anims: animsRes || {}, fighters, props, textures };
      return cache;
    } catch {
      return null;
    }
  })();

  return loading;
}

export function getIronveilAssets() {
  return cache;
}

export function getClonedProp(name) {
  const src = cache?.props?.[name];
  return src ? cloneSubtreeWithFreshMaterials(src) : null;
}

export function getClonedTex(name, repeatX = 1, repeatY = 1) {
  return cloneTexture(cache?.textures?.[name], repeatX, repeatY);
}

// Build a retargeted AnimationClip bound to a specific fighter's normalized Hips height.
function buildRetargetedClip(key, raw, restHipsY) {
  // hitstun source clip has a +0.62m elevated rest hip; normalize all clips relative to their rest stance.
  const baseHip = key === "hitstun" ? 1.545 : 0.914;
  const hipScale = restHipsY / baseHip;
  const tracks = [];
  for (const t of raw.tracks || []) {
    if (t.type === "quaternion") {
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t.times, t.values));
    } else if (t.type === "vector") {
      const vals = t.name === "Hips.position"
        ? t.values.map((v, idx) => (idx % 3 === 1 ? v * hipScale : 0))
        : t.values;
      tracks.push(new THREE.VectorKeyframeTrack(t.name, t.times, vals));
    }
  }
  return new THREE.AnimationClip(key, raw.duration, tracks);
}

// Pick the right CC0 mocap clip + speed/loop settings for each fighting state.
function resolveAnimForState(f) {
  if (f.state === "ko") return { clip: "ko", loop: false, speed: 1.25, fade: 0.08 };
  if (f.state === "victory") return { clip: "victory", loop: true, speed: 1.0, fade: 0.16 };
  if (f.state === "knockdown") return { clip: "knockdown", loop: false, speed: 1.35, fade: 0.06 };
  if (f.state === "hitstun") return { clip: "hitstun", loop: false, speed: 1.45, fade: 0.05 };
  if (f.state === "blockstun") return { clip: "block", loop: false, speed: 1.5, fade: 0.06 };
  if (f.state === "attack" && f.move) {
    const m = MOVES[f.move];
    const totalSec = Math.max(0.28, (m.startup + m.active + m.recovery) / 60);
    switch (f.move) {
      case "jab1": return { clip: "jab1", loop: false, dur: totalSec, fade: 0.05 };
      case "jab2": return { clip: "jab2", loop: false, dur: totalSec, fade: 0.05 };
      case "jab3":
      case "heavy":
      case "sweep": return { clip: "kick", loop: false, dur: totalSec * 1.15, fade: 0.06 };
      case "airKick": return { clip: "airKick", loop: false, dur: totalSec * 1.6, fade: 0.06 };
      case "upper": return { clip: "heavy", loop: false, dur: totalSec * 1.05, fade: 0.05 };
      case "special": return { clip: "special", loop: false, dur: totalSec * 1.15, fade: 0.06 };
      case "super": return { clip: "super", loop: false, dur: totalSec * 1.35, fade: 0.06 };
      case "grab": return { clip: "heavy", loop: false, dur: totalSec, fade: 0.05 };
    }
  }
  if (f.state === "dash") return { clip: "dash", loop: true, speed: 1.35, fade: 0.07 };
  if (f.state === "jump") return { clip: "jump", loop: false, speed: 1.3, fade: 0.08 };
  if (f.state === "crouch") return { clip: "crouch", loop: true, speed: 1.0, fade: 0.08 };
  if (f.state === "walk") return { clip: "walk", loop: true, speed: 1.35, fade: 0.10 };
  return { clip: "idle", loop: true, speed: 1.0, fade: 0.14 };
}

// Instantiate an animated, shadow-casting, skinned AAA fighter rig from cache.
export function createSkeletalFighter(profile, accentOverride, isMirror = false) {
  const gltf = cache?.fighters?.[profile.id];
  if (!gltf) return null;

  const root = new THREE.Group();
  root.name = profile.name;
  const model = SkeletonUtils.clone(gltf.scene);

  const flashMats = [];
  const baseEmissive = [];
  const baseEmissiveInt = [];
  let hipsBone = null;
  let spine2Bone = null;
  let leftHandBone = null;
  let rightHandBone = null;
  let leftFootBone = null;
  let rightFootBone = null;

  const mirrorColor = isMirror ? new THREE.Color(accentOverride || profile.accent) : null;
  const accentCol = new THREE.Color(accentOverride || profile.accent);

  // Zero out baked Blender root translation offset; we ground accurately from live posed foot bones.
  if (model.children[0]) {
    model.children[0].position.set(0, 0, 0);
  }

  model.traverse((o) => {
    // Strip "mixamorig:" / "mixamorig" (GLTFLoader sanitizes colons away!) so tracks match 1:1.
    if (o.name && /^mixamorig:?/i.test(o.name)) {
      o.name = o.name.replace(/^mixamorig:?/i, "");
    }
    if (o.isBone) {
      if (o.name === "Hips") hipsBone = o;
      else if (o.name === "Spine2") spine2Bone = o;
      else if (o.name === "LeftHand") leftHandBone = o;
      else if (o.name === "RightHand") rightHandBone = o;
      else if (o.name === "LeftToeBase" || o.name === "LeftFoot") leftFootBone = o;
      else if (o.name === "RightToeBase" || o.name === "RightFoot") rightFootBone = o;
    }
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;

    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = mats.map((srcMat) => {
      const m = cloneMaterialClean(srcMat);
      if ("envMapIntensity" in m) m.envMapIntensity = 1.25;
      if ("roughness" in m && m.roughness > 0.82 && !m.roughnessMap) m.roughness = 0.64;
      if (m.emissive) {
        if (mirrorColor) {
          m.emissive.lerp(mirrorColor, 0.22);
          m.emissiveIntensity = Math.max(m.emissiveIntensity || 0, 0.22);
        } else if (m.emissiveMap) {
          m.emissive.copy(accentCol);
          m.emissiveIntensity = 1.45;
        }
        flashMats.push(m);
        baseEmissive.push(m.emissive.clone());
        baseEmissiveInt.push(m.emissiveIntensity || 0);
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });

  // Signature mounted / hand-held weapons anchored cleanly to live skeletal bones!
  const invScale = 1 / Math.max(0.001, model.children[0]?.scale?.y || 1);
  const handAuras = [];

  if (profile.id === "kaelen" && spine2Bone) {
    // Kaelen: sculpted Poly Haven CC0 antique katana seated cleanly behind his back cloak.
    const katana = getClonedProp("prop_katana");
    if (katana) {
      katana.scale.setScalar(0.92 * invScale);
      katana.position.set(0.02 * invScale, -0.08 * invScale, -0.25 * invScale);
      katana.rotation.set(0.02, 0.08, -0.68);
      spine2Bone.add(katana);
    }
  } else if (profile.id === "nadia" && leftHandBone && rightHandBone) {
    // Nadia: twin sleek steel & cryo-edged kunoichi combat daggers held cleanly in both hands!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xbcd0e0, metalness: 0.88, roughness: 0.22 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x18202c, metalness: 0.15, roughness: 0.72 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: accentCol, emissive: accentCol, emissiveIntensity: 1.9, roughness: 0.18 });
    for (const [bone, side] of [[leftHandBone, -1], [rightHandBone, 1]]) {
      const kunai = new THREE.Group();
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.14, 8), gripMat);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.026), steelMat);
      guard.position.y = 0.075;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.34, 4), steelMat);
      blade.scale.set(0.32, 1, 1.15);
      blade.position.y = 0.25;
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.24, 0.014), edgeMat);
      rune.position.set(0, 0.21, 0.014);
      kunai.add(grip, guard, blade, rune);
      kunai.scale.setScalar(invScale);
      kunai.position.set(side * 0.02 * invScale, 0.07 * invScale, 0.02 * invScale);
      kunai.rotation.set(Math.PI * 0.45, 0, side * 0.18);
      bone.add(kunai);
    }
  } else if (profile.id === "tariq" && spine2Bone) {
    // Tariq: massive dark-iron runed double-bladed crescent battleaxe strapped diagonally across his back!
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b3842, metalness: 0.84, roughness: 0.30 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd49d3a, metalness: 0.86, roughness: 0.26 });
    const runeMat = new THREE.MeshStandardMaterial({ color: accentCol, emissive: accentCol, emissiveIntensity: 1.65 });
    const axe = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 1.18, 8), new THREE.MeshStandardMaterial({ color: 0x261a14, roughness: 0.78 }));
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 8), brassMat);
    collar.position.y = 0.36;
    const headShape = new THREE.Shape();
    headShape.moveTo(0, -0.09);
    headShape.quadraticCurveTo(0.18, -0.22, 0.26, -0.14);
    headShape.quadraticCurveTo(0.20, 0, 0.26, 0.14);
    headShape.quadraticCurveTo(0.18, 0.22, 0, 0.09);
    headShape.quadraticCurveTo(-0.18, 0.22, -0.26, 0.14);
    headShape.quadraticCurveTo(-0.20, 0, -0.26, -0.14);
    headShape.quadraticCurveTo(-0.18, -0.22, 0, -0.09);
    const headGeo = new THREE.ExtrudeGeometry(headShape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
    headGeo.translate(0, 0, -0.011);
    const head = new THREE.Mesh(headGeo, ironMat);
    head.position.y = 0.38;
    head.rotation.y = Math.PI * 0.42;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), runeMat);
    core.position.set(0, 0.38, 0);
    core.scale.set(0.75, 1.25, 0.75);
    axe.add(shaft, collar, head, core);
    axe.scale.setScalar(invScale);
    axe.position.set(0.0 * invScale, -0.02 * invScale, -0.24 * invScale);
    axe.rotation.set(0.08, 0.18, -0.78);
    spine2Bone.add(axe);
  } else if (profile.id === "vesper" && leftHandBone && rightHandBone) {
    // Vesper: dark arcane violet shadow-orbs hovering in her palms (bloom brightly on attacks!).
    const orbMat = new THREE.MeshStandardMaterial({ color: 0xe6b8ff, emissive: accentCol, emissiveIntensity: 2.4, roughness: 0.1 });
    for (const bone of [leftHandBone, rightHandBone]) {
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 1), orbMat);
      orb.scale.setScalar(invScale);
      orb.position.set(0, 0.08 * invScale, 0.03 * invScale);
      bone.add(orb);
      handAuras.push(orb);
    }
  }

  root.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const restHipsY = hipsBone ? hipsBone.position.y : 0.96;
  const actions = {};
  for (const [key, raw] of Object.entries(cache.anims || {})) {
    const clip = buildRetargetedClip(key, raw, restHipsY);
    const act = mixer.clipAction(clip);
    actions[key] = { act, dur: clip.duration };
  }

  let currentKey = null;
  let currentMoveTag = "";
  const playKey = (spec, moveTag = "") => {
    const entry = actions[spec.clip] || actions.idle;
    if (!entry) return;
    const isAttackRestart = moveTag && moveTag !== currentMoveTag;
    if (spec.clip === currentKey && !isAttackRestart) {
      return;
    }
    const prev = currentKey ? actions[currentKey]?.act : null;
    const next = entry.act;
    next.reset();
    next.setLoop(spec.loop ? THREE.LoopRepeat : THREE.LoopOnce, spec.loop ? Infinity : 1);
    next.clampWhenFinished = !spec.loop;
    next.timeScale = spec.dur ? Math.max(0.65, Math.min(2.8, entry.dur / spec.dur)) : (spec.speed || 1);
    if (prev && prev !== next) {
      prev.crossFadeTo(next, spec.fade ?? 0.10, false);
    }
    next.play();
    currentKey = spec.clip;
    currentMoveTag = moveTag;
  };

  // Start cleanly in fighting guard stance and seat boots strictly flush with y = 0!
  const groundFeet = () => {
    model.position.y = 0;
    model.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let minFootY = Infinity;
    for (const b of [leftFootBone, rightFootBone]) {
      if (!b) continue;
      b.getWorldPosition(v);
      minFootY = Math.min(minFootY, v.y);
    }
    if (Number.isFinite(minFootY)) {
      // Subtract ankle/toe height (~0.045m sole thickness) so boot soles kiss y = 0 cleanly.
      model.position.y = -(minFootY - 0.045);
    }
  };

  playKey({ clip: "idle", loop: true, speed: 1, fade: 0 });
  mixer.update(0.25);
  groundFeet();

  return {
    isSkeletal: true,
    root,
    model,
    mixer,
    rightHandBone,
    handAuras,
    flashMats,
    baseEmissive,
    baseEmissiveInt,
    resetPose(offset = 0.25) {
      currentKey = null;
      currentMoveTag = "";
      playKey({ clip: "idle", loop: true, speed: 1, fade: 0 });
      mixer.update(offset);
      groundFeet();
    },
    updatePose(f, step, mode) {
      if (mode === "ready") {
        playKey({ clip: "idle", loop: true, speed: 0.92, fade: 0.12 });
      } else {
        const spec = resolveAnimForState(f);
        const tag = f.state === "attack" ? `${f.move}:${f.frame <= 2 ? "start" : currentMoveTag.split(":")[1] || "a"}` : "";
        // Detect new attack start cleanly whenever frame resets to 0..2
        const moveKey = f.state === "attack" ? `${f.move}_${f.frame <= 1 ? "n" : "c"}` : "";
        if (f.state === "attack" && f.frame <= 1) currentMoveTag = "";
        playKey(spec, f.state === "attack" ? `${f.move}` : tag || moveKey);
      }
      if (step > 0) mixer.update(step);
    },
  };
}
