// Shared light and air. Every surface is patched with the same dust haze, so
// the deck, the cliffs and the sky dissolve into one another at the same rate.
// Patches are per material: three's global shader chunks are left alone because
// other cabinets in the arcade share them.
import * as THREE from "three";

export const SUN = new THREE.Vector3(Math.sin(.60) * Math.cos(.29), Math.sin(.29), -Math.cos(.60) * Math.cos(.29)).normalize();
// Where the photographed sky keeps its sun, as an angle round the panorama.
export const SKY_SUN = .605;
export const SUN_ANGLE = Math.atan2(SUN.z, SUN.x);
export const SKY_TURN = (SKY_SUN - .5) * Math.PI * 2 - SUN_ANGLE;

export function createAir(noise) {
  return {
    uSun: { value: SUN.clone() }, uTime: { value: 0 }, uNoise: { value: noise },
    // density, 1/falloff height, floor height, wind
    uHaze: { value: new THREE.Vector4(.00125, 1 / 62, 0, 1) },
    uDust: { value: new THREE.Color(.40, .262, .155) },
  };
}

export const HAZE = /* glsl */ `
uniform vec3 uSun; uniform vec4 uHaze; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uDust;
vec3 hazeLight(vec3 dir){
  float s = max(dot(dir, uSun), 0.0);
  float s2 = s*s, s8 = s2*s2*s2*s2;
  vec3 c = mix(vec3(.30,.222,.175), vec3(.60,.375,.215), .5+.5*dot(normalize(dir.xz+1e-4), normalize(uSun.xz)));
  return c + vec3(.95,.50,.20)*s8*.42 + vec3(1.7,.98,.46)*pow(s, 48.0)*.55;
}
float hazeAmount(vec3 from, vec3 dir, float dist){
  float dy = dir.y*uHaze.y, start = uHaze.x*exp(-clamp((from.y-uHaze.z)*uHaze.y, -2.5, 6.0));
  float path = abs(dy) < 1e-5 ? dist : (1.0-exp(-clamp(dy*dist, -6.0, 40.0)))/dy;
  return 1.0-exp(-start*path);
}
// Dust hangs in banks that the wind pushes over the road.
// They are read in the air along the ray. Read on the far surface, they would
// paint vertical curtains down every cliff.
float hazeDrift(vec3 from, vec3 dir, float dist){
  vec3 a = from + dir*min(dist, 55.0), b = from + dir*min(dist, 190.0); vec2 wind = vec2(-.010, .022)*uTime*uHaze.w;
  float bank = texture2D(uNoise, a.xz*.0065 + a.y*vec2(.004,.017) + wind).r*.5 + texture2D(uNoise, b.xz*.0021 + b.y*vec2(.002,.0085) + wind*.4).g*.5;
  return mix(1.0, .62 + .76*smoothstep(.36, .64, bank), smoothstep(12.0, 90.0, dist));
}
`;

// options: dust  sand settling on upward faces, 0..1
//          grime streaked rust and soot, 0..1
//          extra(shader) for one-off injections, with `key` to name them
export function dusty(material, air, { dust = 0, grime = 0, scale = 1, key = "", extra } = {}) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, air);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp; varying vec3 vLocal; varying float vSeed;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0); vec3 wn = objectNormal; vLocal = transformed; vSeed = 0.0;
          #ifdef USE_INSTANCING
            wp = instanceMatrix*wp; wn = mat3(instanceMatrix)*wn; vSeed = float(gl_InstanceID)*.3717;
          #endif
          vWorld = (modelMatrix*wp).xyz; vUp = mat3(modelMatrix)*wn; }`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp; varying vec3 vLocal; varying float vSeed;\nfloat gDust = 0.0, gRust = 0.0;\n" + HAZE)
      .replace("#include <fog_fragment>", `{ vec3 ray = vWorld-cameraPosition; float len = max(length(ray), 1e-3); ray /= len;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeLight(ray), min(1., hazeAmount(cameraPosition, ray, len)*hazeDrift(cameraPosition, ray, len))); }`);
    // The haze needs no fog flag; make sure the hook exists either way.
    if (!shader.fragmentShader.includes("hazeAmount(cameraPosition")) throw new Error("Haze hook missing");
    if (dust || grime) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
        { vec3 up = normalize(vUp);
          vec3 bl = abs(up); vec2 q = bl.y > .6 ? vLocal.xz : bl.x > .5 ? vLocal.zy : vLocal.xy; q *= ${scale.toFixed(2)};
          vec4 broad = texture2D(uNoise, q*.23 + vSeed); vec4 fine = texture2D(uNoise, q*1.1);
          ${grime ? `vec4 run = texture2D(uNoise, vec2(q.x*1.7, q.y*.16) + .37 + vSeed);
          gRust = smoothstep(.56, .70, broad.r*.5 + run.g*.32 + fine.b*.24 + ${(grime * .14 - .07).toFixed(3)})*${Math.min(1, grime).toFixed(3)};
          vec3 rust = mix(vec3(.115,.040,.016), vec3(.30,.125,.045), fine.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, rust, gRust);
          diffuseColor.rgb *= 1.0 - .34*${grime.toFixed(3)}*smoothstep(.42,.72,run.r);` : ""}
          ${dust ? `gDust = clamp(smoothstep(.25,.95,up.y)*.9 + .22, 0., 1.)*smoothstep(.30,.72,broad.g*.62+fine.r*.42)*${dust.toFixed(3)};
          diffuseColor.rgb = mix(diffuseColor.rgb, uDust*(.8+.4*fine.b), gDust);` : ""}
        }`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, max(gDust, gRust*.8));")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max(gDust, gRust*.75);");
      if (material.clearcoat) shader.fragmentShader = shader.fragmentShader
        .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - max(gDust*.9, gRust);");
    }
    extra?.(shader);
  };
  material.customProgramCacheKey = () => ["ironroad", dust, grime, scale, key].join("|");
  return material;
}
