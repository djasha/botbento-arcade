// The Thermal Katana: public/blockzero/tex/katana.glb, decoded once and shared.
// scripts/blockzero/katana_objaverse.py builds it from "No Name - Katana" by
// Wawann, CC-BY-4.0. The origin is the middle of the grip, the blade runs along
// -Z and the cutting edge faces -Y.
import { Vector2 } from "three";
import { artPack, offline } from "../../art.js";

/** Where the steel ends, and how far along it a slash starts to smear, in model metres. */
export const KATANA = Object.freeze({ tip: -.8, heel: -.3 });

// Emissive strength over what the file asks for, by node.
const HEAT = { katana_hilt: 1.1, katana_blade: 1.15, katana_edge: 1.25 };

// Slow bands of hotter metal that travel along the steel.
function shimmer(material, time) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uHeat = time;
    shader.fragmentShader = "uniform vec2 uHeat;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      #ifdef USE_EMISSIVEMAP
      totalEmissiveRadiance *= 1. + .24 * sin(vEmissiveMapUv.x * 61. - uHeat.x * 5.3) * sin(vEmissiveMapUv.x * 23. + uHeat.x * 3.1);
      #endif`);
  };
  material.customProgramCacheKey = () => "katana-heat";
}

/** Frees what the GPU holds. The decoded data stays, so a rematch uploads it again without a download. */
function unload(source) {
  source.traverse(({ geometry, material }) => {
    if (!material) return;
    geometry.dispose();
    for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
    material.dispose();
  });
}

/**
 * A separate group over the shared geometry and textures, with its own materials.
 * userData.pulse(seconds, motion) makes the heat breathe without allocating;
 * userData.dispose() may be called more than once.
 */
function forge(source, released) {
  // A Vector2 field is rewritten in place; a bare number in a uniform would allocate every frame.
  const root = source.clone(true), time = { value: new Vector2() }, glowing = [];
  let gone = false;
  root.name = "thermal katana";
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const material = mesh.material = mesh.material.clone();
    mesh.frustumCulled = false;
    glowing.push({ material, base: material.emissiveIntensity * (HEAT[mesh.name] ?? 1), swell: mesh.name === "katana_edge" ? 1 : .45 });
    material.emissiveIntensity = glowing.at(-1).base;
    if (mesh.name !== "katana_hilt") shimmer(material, time);
  });
  root.userData.pulse = (seconds, motion = 1) => {
    time.value.x = seconds * motion;
    const breath = motion * (.09 * Math.sin(seconds * 6.1) + .05 * Math.sin(seconds * 14.3 + 1.7));
    for (let i = 0; i < glowing.length; i++) glowing[i].material.emissiveIntensity = glowing[i].base * (1 + breath * glowing[i].swell);
  };
  root.userData.dispose = () => {
    if (gone) return;
    gone = true;
    root.removeFromParent();
    for (const { material } of glowing) material.dispose();
    released();
  };
  return root;
}

const stream = async () => (await artPack("./blockzero/").model("tex/katana")).scene;

/** One loader keeps one decode. A failed fetch is forgotten, so the next match asks again. */
export function createKatanaLoader(load = stream) {
  let source = null, users = 0;
  return async () => {
    source ??= Promise.resolve().then(load).then(scene => {
      scene.traverse(({ material }) => {
        if (material) for (const value of Object.values(material)) if (value?.isTexture) value.anisotropy = 8;
      });
      return scene;
    }).catch(error => { source = null; throw error; });
    const scene = await source;
    users++;
    return forge(scene, () => { if (!--users) unload(scene); });
  };
}

const shared = createKatanaLoader();

/** A katana to hold, or null where nothing may be fetched: the offline page keeps its knife. */
export function loadKatana() { return offline() ? Promise.resolve(null) : shared(); }
