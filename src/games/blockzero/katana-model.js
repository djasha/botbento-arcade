// The Thermal Katana: public/blockzero/tex/katana.glb, decoded once and shared.
// scripts/blockzero/katana_objaverse.py builds it from "No Name - Katana" by
// Wawann, CC-BY-4.0. The origin is the middle of the grip, the blade runs along
// -Z and the cutting edge faces -Y.
import { Vector2 } from "three";
import { artPack, offline } from "../../art.js";
import { creviceShade, steelRim } from "./gunmodel.js";

/** Where the steel ends, and how far along it a slash starts to smear, in model metres. */
export const KATANA = Object.freeze({ tip: -.8, heel: -.3 });

// Emissive strength over what the file asks for, by node.
const HEAT = { katana_hilt: 1.1, katana_blade: 1.15, katana_edge: 1.25 };

// The atlas lays the blade out flat: u runs from collar to tip and v from spine to cutting
// edge, so both are read straight off the texture coordinate. These v bracket the hot bevel.
const HAMON = .139, KEEN = .1887;

// Slow bands of hotter metal that travel along the steel. uHeat.x is the clock.
const bands = "(1.+.24*sin(vEmissiveMapUv.x*61.-uHeat.x*5.3)*sin(vEmissiveMapUv.x*23.+uHeat.x*3.1))";
const SKIN = {
  // Pillar 11: white-yellow along the very edge, then orange, then crimson at the hamon.
  katana_edge: {
    emissive: `
      float bevel=saturate((vEmissiveMapUv.y-${HAMON})/${(KEEN - HAMON).toFixed(4)}), wave=${bands};
      // The collar end is cold in the texture. Everything past it is molten.
      float molten=smoothstep(.03,.22,max(emissiveColor.r,emissiveColor.g));
      float lick=.045*sin(vEmissiveMapUv.x*97.-uHeat.x*4.3)+.03*sin(vEmissiveMapUv.x*211.+uHeat.x*2.7);
      float front=bevel+lick, px=fwidth(bevel);
      float hotCore=smoothstep(.84-px*.5,.95,front);
      vec3 ramp=mix(vec3(.13,.001,.004),vec3(.46,.016,.003),smoothstep(.0,.40,front));
      ramp=mix(ramp,vec3(.98,.150,.008),smoothstep(.34,.80,front));
      vec3 metal=mix(ramp,vec3(1.75,1.50,.92),hotCore);
      totalEmissiveRadiance=mix(totalEmissiveRadiance,emissive*metal,molten)*wave;`,
  },
  // Forged steel: grain drawn along the blade and a rim on the side of the light.
  katana_blade: {
    emissive: `totalEmissiveRadiance*=${bands};`,
    metal: `
      { vec2 at=vec2(vEmissiveMapUv.x*64.,vEmissiveMapUv.y*2300.), cell=floor(at), f=fract(at); f*=f*(3.-2.*f);
        vec4 h=fract(sin(vec4(dot(cell,vec2(127.1,311.7)),dot(cell+vec2(1.,0.),vec2(127.1,311.7)),dot(cell+vec2(0.,1.),vec2(127.1,311.7)),dot(cell+1.,vec2(127.1,311.7))))*43758.5453);
        float forged=(mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5)*(1.-smoothstep(.45,1.2,fwidth(at.y)));
        diffuseColor.rgb*=1.+.34*forged;
        roughnessFactor=clamp(roughnessFactor*.92+.24*forged,.08,1.); }`,
    rim: steelRim(1.7),
  },
  // Dark, dry cord. Its folds and the underside of the grip fall into shade.
  katana_hilt: {
    metal: `
      { float cord=1.-smoothstep(.2,.6,metalnessFactor);
        float luma=dot(diffuseColor.rgb,vec3(.3,.6,.1));
        // Pale ray skin is left alone, so the diamonds stand out from the wrap.
        diffuseColor.rgb*=mix(1.,.66,cord*(1.-smoothstep(.06,.26,luma)));
        roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor*1.18+.10,.0,.95),cord); }`,
    shade: creviceShade("normalize(vCrown)", 1.25),
    rim: steelRim(.8),
  },
};

function finish(material, name, time) {
  const { emissive, metal, shade, rim } = SKIN[name];
  material.onBeforeCompile = shader => {
    shader.uniforms.uHeat = time;
    if (shade) shader.vertexShader = "varying vec3 vCrown;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCrown=normalize(mat3(modelViewMatrix)*vec3(0.,1.,0.));");
    let f = (shade ? "varying vec3 vCrown;\n" : "") + (emissive ? "uniform vec2 uHeat;\n" : "") + shader.fragmentShader;
    const after = (chunk, code) => { if (code) f = f.replace(chunk, chunk + "\n" + code); };
    after("#include <emissivemap_fragment>", emissive && "#ifdef USE_EMISSIVEMAP\n" + emissive + "\n#endif");
    // Later than both factors, so either can be read and changed.
    after("#include <metalnessmap_fragment>", metal && "#ifdef USE_EMISSIVEMAP\n" + metal + "\n#endif");
    after("#include <aomap_fragment>", shade);
    if (rim) f = f.replace("#include <opaque_fragment>", rim + "\n#include <opaque_fragment>");
    shader.fragmentShader = f;
  };
  // One key for each part: they share a material type but not a shader.
  material.customProgramCacheKey = () => "bz:" + name;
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
    if (SKIN[mesh.name]) finish(material, mesh.name, time);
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
