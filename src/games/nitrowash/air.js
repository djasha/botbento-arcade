// Sun, dust and water light. Each material is patched with the same air, so
// cars, cliffs and sky dissolve into the desert at one rate, and anything that
// stands below y = 0 is lit through the flood.
import * as THREE from "three";
import { CAUSTICS, hook, inject } from "../../pbr-craft.js";

const aim = (azimuth, height) => new THREE.Vector3(Math.sin(azimuth) * Math.cos(height), Math.sin(height), -Math.cos(azimuth) * Math.cos(height));
// The race runs toward the sun, a little to its right. The portrait picks its own hour.
export const SUN = aim(-.56, .40), POSED = aim(-1.95, .36);

export function createAir(grain) {
  return {
    uSun: { value: SUN.clone() }, uTime: { value: 0 }, uNoise: { value: grain },
    // low dust per metre, high haze per metre, floor height, storm 0..1
    uHaze: { value: new THREE.Vector4(.0021, .00052, 0, 0) },
    // where the live shadow map is centred, and how much baked shade to use past it
    uShade: { value: new THREE.Vector4(0, 0, 0, 1) },
    uDust: { value: new THREE.Color(.47, .275, .145) },
  };
}

export const HAZE = /* glsl */ `
uniform vec3 uSun; uniform vec4 uHaze, uShade; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uDust;
vec3 hazeLight(vec3 dir){
  float s = max(dot(dir, uSun), 0.), s4 = s*s*s*s, side = .5+.5*dot(normalize(dir.xz+1e-4), normalize(uSun.xz));
  vec3 c = mix(vec3(.335,.245,.235), vec3(.62,.385,.245), side*side);
  c += vec3(.95,.47,.20)*s4*s4*.30 + vec3(1.8,1.0,.46)*pow(s, 40.)*.42;
  return mix(c, vec3(.52,.27,.12), uHaze.w*.75);
}
// Two layers: thick dust that hugs the floor and buries the feet of the mesas,
// and a thin veil above it. Both have a closed form along the ray.
float layer(float h, float dy, float dist, float density, float fall){
  float k = dy*fall, start = density*exp(-clamp(h*fall, -1.5, 9.));
  return start*(abs(k*dist) < 1e-3 ? dist : (1.-exp(-clamp(k*dist, -7., 40.)))/k);
}
float hazeAmount(vec3 from, vec3 dir, float dist){
  float h = from.y-uHaze.z, low = layer(h, dir.y, dist, uHaze.x*(1.+uHaze.w*5.), .058);
  // Banks drift with the wind. They are read in the air along the ray, never on
  // the far surface, or they would hang on it like a curtain.
  vec3 a = from + dir*min(dist, 60.), b = from + dir*min(dist, 210.); vec2 wind = vec2(.024, .010)*uTime;
  float bank = texture2D(uNoise, a.xz*.006 + a.y*vec2(.004,.017) + wind).r*.5 + texture2D(uNoise, b.xz*.0019 + b.y*vec2(.002,.009) + wind*.4).g*.5;
  low *= mix(1., .45+1.15*smoothstep(.36,.64,bank), smoothstep(14., 100., dist));
  return 1.-exp(-low - layer(h, dir.y, dist, uHaze.y*(1.+uHaze.w*3.), .0075));
}
vec3 airOver(vec3 c, vec3 at){ vec3 ray = at-cameraPosition; float len = max(length(ray), 1e-3); ray /= len; return mix(c, hazeLight(ray), clamp(hazeAmount(cameraPosition, ray, len), 0., 1.)); }
`;

// Light under the surface. Red goes first, the bed brightens where ripples
// focus the sun, and the threads soften as the water deepens.
const FLOOD = /* glsl */ `
vec3 throughWater(vec3 c, vec3 at){ if (at.y >= 0.) return c; float path = -at.y*(1.+1./max(normalize(cameraPosition-at).y, .16));
  return c*exp(-path*vec3(.62,.16,.13)) + vec3(.035,.105,.092)*(1.-exp(-path*.55)); }
float netLight(vec3 at){ if (at.y >= -.004) return 1.; float d = -at.y, far = length(at-cameraPosition); vec2 sway = texture2D(uNoise, at.xz*.09 + uTime*.03).rg-.5;
  float net = craftCaustics(at.xz*1.15 + uSun.xz*at.y*1.5 + sway*1.4, uTime*.85); return mix(1., .50 + 3.4*net, smoothstep(0., .07, d)*exp(-d*.55)/(1.+far*far*.00016)); }
`;

// options: dust   sand on upward faces, 0..1
//          grime  streaked rust and soot, 0..1
//          chips  paint broken down to rust and bare steel, 0..1
//          wade   lit through the flood when below it
//          rock   red sandstone read from world space
//          before/after  extra GLSL around the colour stage, named by `key`
export function weathered(material, air, { dust = 0, grime = 0, chips = 0, scale = 1, wade = true, rock = null, key = "", vertex = "", head = "", color = "", light = "", uniforms = {} } = {}) {
  return hook(material, ["wash", dust, grime, chips, scale, wade, Boolean(rock), key].join(), shader => {
    Object.assign(shader.uniforms, air, uniforms, rock ? { uRock: { value: rock } } : {});
    shader.vertexShader = inject(shader.vertexShader, "#include <common>", `varying vec3 vWorld, vUp, vLocal; varying float vSeed; ${vertex.split("//main")[0]}`);
    shader.vertexShader = inject(shader.vertexShader, "#include <project_vertex>", `{ vec4 wp = vec4(transformed, 1.); vec3 wn = objectNormal; vLocal = transformed; vSeed = 0.;
      #ifdef USE_INSTANCING
        wp = instanceMatrix*wp; wn = mat3(instanceMatrix)*wn; vSeed = fract(instanceMatrix[3].x*.371 + instanceMatrix[3].z*.173);
      #endif
      vWorld = (modelMatrix*wp).xyz; vUp = mat3(modelMatrix)*wn; ${vertex.split("//main")[1] ?? ""} }`);
    let f = inject(shader.fragmentShader, "#include <common>", `varying vec3 vWorld, vUp, vLocal; varying float vSeed; float gDust = 0., gRust = 0., gHollow = 1.; ${HAZE} ${wade ? CAUSTICS + FLOOD : ""} ${rock ? ROCK : ""} ${head}`);
    f = inject(f, "#include <color_fragment>", `{ ${rock ? "sandstone(diffuseColor.rgb);" : ""}
      ${dust || grime || chips ? `vec3 bl = abs(normalize(vUp)); vec2 q = (bl.y > .6 ? vLocal.xz : bl.x > .5 ? vLocal.zy : vLocal.xy)*${scale.toFixed(2)};
      vec4 broad = texture2D(uNoise, q*.23+vSeed), fine = texture2D(uNoise, q*1.1);` : ""}
      ${grime ? `{ vec4 run = texture2D(uNoise, vec2(q.x*1.7, q.y*.16)+.37+vSeed); gRust = smoothstep(.56,.70, broad.r*.5+run.g*.32+fine.b*.24+${(grime * .14 - .07).toFixed(3)})*${Math.min(1, grime).toFixed(3)};
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.10,.034,.014), vec3(.29,.115,.040), fine.g), gRust); diffuseColor.rgb *= 1.-.32*${grime.toFixed(3)}*smoothstep(.42,.72,run.r); }` : ""}
      ${chips ? `{ float wear = broad.g*.52 + texture2D(uNoise, q*.62-vSeed).r*.30 + fine.b*.30, edge = ${(.70 - chips * .08).toFixed(3)}, bare = smoothstep(edge, edge+.012, wear), halo = smoothstep(edge-.05, edge, wear);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.95,.78,.62), halo*.8); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.20,.072,.026), vec3(.085,.030,.014), fine.r), bare); gRust = max(gRust, bare);
      // Turquoise chalks in the sun and holds its colour in the folds.
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.25+.012, (1.-bare)*smoothstep(.40,.70,fine.r*.4+broad.a*.6)*.55); }` : ""}
      ${dust ? `gDust = clamp(smoothstep(.2,.95,normalize(vUp).y)*.85+.24, 0., 1.)*smoothstep(.30,.72,broad.g*.62+fine.r*.42)*${dust.toFixed(3)}; diffuseColor.rgb = mix(diffuseColor.rgb, uDust*(.8+.4*fine.b), gDust);` : ""}
      ${color}
      ${wade ? "{ float damp = smoothstep(.34, .02, vWorld.y)*step(vWorld.y, .4); diffuseColor.rgb *= 1.-.42*damp; }" : ""} }`);
    f = inject(f, "#include <roughnessmap_fragment>", `roughnessFactor = mix(roughnessFactor, .95, max(gDust, gRust*.85)); ${wade ? "roughnessFactor = mix(roughnessFactor, .22, .8*smoothstep(.34, .02, vWorld.y)*step(vWorld.y, .4));" : ""}`);
    f = inject(f, "#include <metalnessmap_fragment>", "metalnessFactor *= 1.-max(gDust, gRust*.8);");
    if (material.clearcoat) f = inject(f, "#include <lights_physical_fragment>", "material.clearcoat *= 1.-max(gDust*.9, gRust);");
    f = inject(f, "#include <lights_fragment_end>", `${wade ? "reflectedLight.directDiffuse *= netLight(vWorld); if (vWorld.y < 0.) { reflectedLight.directSpecular *= .04; reflectedLight.indirectSpecular *= .2; }" : ""} ${light}`);
    f = inject(f, "#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= gHollow; reflectedLight.indirectSpecular *= gHollow; reflectedLight.directDiffuse *= mix(1., gHollow, .35);");
    f = f.replace("#include <fog_fragment>", `gl_FragColor.rgb = airOver(${wade ? "throughWater(gl_FragColor.rgb, vWorld)" : "gl_FragColor.rgb"}, vWorld);`);
    if (!f.includes("airOver(")) throw new Error("Haze hook missing");
    shader.fragmentShader = f;
  });
}

// Layered sandstone. Bands follow height, varnish runs down from the ledges.
// `at` is metres along the wall and up it, so one reading suits the terrain
// strip, the arches and loose stones alike.
export const ROCK = /* glsl */ `
uniform sampler2D uRock; vec4 gStone;
vec3 bendBy(vec3 n, vec3 eye, vec2 at, vec2 d){ vec3 q0 = dFdx(eye), q1 = dFdy(eye), a = cross(q1, n), b = cross(n, q0); vec2 s0 = dFdx(at), s1 = dFdy(at);
  vec3 T = a*s0.x+b*s1.x, B = a*s0.y+b*s1.y; float m = max(dot(T,T), dot(B,B)); return m > 0. ? normalize(n+(T*d.x+B*d.y)*inversesqrt(m)) : n; }
vec3 strata(vec2 at, float y, vec4 near, vec4 broad){ float tall = smoothstep(.15,.75,near.a);
  float warp = (broad.r-.5)*7. + (tall-.5)*1.6, h = y + warp;
  float band = texture2D(uNoise, vec2(.13, h*.0105)).r*.6 + texture2D(uNoise, vec2(.61, h*.041)).g*.4, thin = texture2D(uNoise, vec2(.37, h*.13)).b;
  vec3 c = mix(vec3(.235,.052,.026), vec3(.470,.128,.054), smoothstep(.36,.56,band));
  c = mix(c, vec3(.640,.320,.180), smoothstep(.57,.68,band)*.8);
  c *= .78+.44*thin;
  float varnish = smoothstep(.50,.72, texture2D(uNoise, vec2(at.x*.031, y*.0045+.3)).g*.7 + broad.b*.35);
  return mix(c, vec3(.090,.034,.027), varnish*.62)*(.66+.58*tall);
}
vec2 gFace;
void sandstone(inout vec3 c){ vec3 b = abs(normalize(vUp)); gFace = b.y > .75 ? vWorld.xz : b.x > b.z ? vec2(vWorld.z, vWorld.y) : vec2(vWorld.x, vWorld.y);
  gStone = texture2D(uRock, gFace*.13); vec4 broad = texture2D(uNoise, gFace*.017); vec4 fine = texture2D(uRock, gFace*.41+.3);
  c *= strata(gFace, vWorld.y + b.y*2., gStone, broad)*(.82+.36*fine.b); gHollow = gStone.b*mix(1., fine.b, .6);
  float settle = smoothstep(.62,.95,normalize(vUp).y)*smoothstep(.36,.60,broad.g+.12); c = mix(c, uDust*(.9+.3*broad.b), settle*.85); gDust = settle; }
`;
// Relief for `rock` materials. Hook it after weathered().
export const stoneRelief = material => hook(material, "stone", shader => {
  shader.fragmentShader = inject(shader.fragmentShader, "#include <normal_fragment_maps>", `{ vec4 fine = texture2D(uRock, gFace*.41+.3); normal = bendBy(normal, -vViewPosition, gFace, (gStone.xy*2.-1.)*1.25 + (fine.xy*2.-1.)*.7*(1.-gDust)); }`);
});
