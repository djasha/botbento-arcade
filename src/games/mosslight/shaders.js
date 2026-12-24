// Every material in Mosslight. They share one block of uniforms, so the sun, the
// haze and the four moving lights agree on stone, leaves, water and sprites.
import * as THREE from "three";
import { means, surfaces } from "./assets.js";

export const GLOWS = 4;
export function createUniforms(high = true) {
  const { diff, normal } = surfaces();
  return {
    uTime: { value: 0 }, uSun: { value: new THREE.Vector3(.4, .7, -.5).normalize() }, uSunColor: { value: new THREE.Color("#ffe2b0") },
    uHazeColor: { value: new THREE.Color("#cfe3d0") }, uHazeSun: { value: new THREE.Color("#ffe6b8") }, uHaze: { value: new THREE.Vector4(.012, 0, .1, .95) },
    uGlow: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, -99, 0, 1)) }, uGlowColor: { value: Array.from({ length: GLOWS }, () => new THREE.Color(0)) },
    uWaterLine: { value: -1.5 }, uMoss: { value: new THREE.Color("#6f9a3c") }, uMoss2: { value: new THREE.Color("#a7bf4e") },
    uDiff: { value: diff }, uNormal: { value: normal }, uMeans: { value: means().map(m => new THREE.Vector3(...m)) },
    uFeet: { value: [new THREE.Vector4(0, -99, 0, 0), new THREE.Vector4(0, -99, 0, 0)] }, uWind: { value: 1 }, uPeek: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uAwake: { value: 0 },
    // Without the HDR picture, added light lands on finished pixels: use less.
    uAdd: { value: high ? 1 : .42 },
  };
}

const SHARED = /* glsl */`
uniform float uTime; uniform vec3 uSun; uniform vec3 uSunColor; uniform vec3 uHazeColor; uniform vec3 uHazeSun; uniform vec4 uHaze;
uniform vec4 uGlow[${GLOWS}]; uniform vec3 uGlowColor[${GLOWS}]; uniform vec4 uPeek[2]; uniform float uAdd;
// Whatever stands between the camera and a sprite dissolves: a soft circle in
// low walls, and the whole of an arch or gate once the sprite has walked through.
void peek(vec3 p, float whole) {
  if (p.z < min(uPeek[0].z, uPeek[1].z) - 2.) return;
  float dither = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
  for (int i = 0; i < 2; i++) {
    float r = uPeek[i].w; if (r <= 0.) continue;
    vec3 h = uPeek[i].xyz, d = h - cameraPosition; float l = length(d); d /= l;
    vec3 q = p - cameraPosition; float t = dot(q, d);
    float gone = t > l - 1. || p.y < h.y - .2 ? 0. : smoothstep(r, r * .55, length(q - d * t));
    float past = (p.z - h.z) - max(0., p.y - h.y - 5.) * .25;
    gone = max(gone, smoothstep(.9, 1.3, past) * smoothstep(.35, .6, p.y - h.y) * smoothstep(9.6, 9., abs(p.x - h.x)) * whole);
    if (gone > dither) discard;
  }
}
vec3 haze(vec3 c, vec3 p) {
  vec3 d = p - cameraPosition; float l = length(d); d /= l;
  float f = 1. - exp(-l * uHaze.x - pow(l * uHaze.x * .7, 2.));
  f *= .5 + .7 * exp(-max(p.y - uHaze.y, 0.) * uHaze.z);
  return mix(c, mix(uHazeColor, uHazeSun, pow(max(dot(d, uSun) * .5 + .5, 0.), 5.)), clamp(f, 0., uHaze.w));
}
vec3 glows(vec3 p, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < ${GLOWS}; i++) {
    vec3 d = uGlow[i].xyz - p; float q = dot(d, d), r = uGlow[i].w;
    if (q >= r * r) continue;
    float a = 1. - q / (r * r);
    sum += uGlowColor[i] * a * a / (1. + q * .55) * (.35 + .65 * max(0., dot(n, d / sqrt(q + .001))));
  }
  return sum * (.5 + .5 * uAdd);
}
`;
export const NOISE = /* glsl */`
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.03 + 7.1) * .27 + noise(p * 4.1 + 3.7) * .15 + noise(p * 8.3) * .08; }
`;
const pick = (U, ...names) => Object.fromEntries(names.map(n => [n, U[n]]));
const COMMON = ["uAdd", "uPeek", "uTime", "uSun", "uSunColor", "uHazeColor", "uHazeSun", "uHaze", "uGlow", "uGlowColor"];

function hook(material, key, U, names, edit) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, pick(U, ...COMMON, ...names));
    edit(shader);
  };
  material.customProgramCacheKey = () => "mosslight-" + key;
  return material;
}
const HAZE = "gl_FragColor.rgb = haze(gl_FragColor.rgb, vWorld);\n#include <tonemapping_fragment>";
const GLOW = "outgoingLight += glows(vWorld, inverseTransformDirection(normal, viewMatrix)) * diffuseColor.rgb;\n#include <opaque_fragment>";

/** Stone, rock, marble, bark, wood and metal in one draw call. */
export function terra(U) {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, metalness: 1 });
  return hook(m, "terra", U, ["uWaterLine", "uMoss", "uMoss2", "uDiff", "uNormal", "uMeans"], shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 tint; attribute vec4 aux; varying vec3 vTint, vPlace, vFacing, vWorld; varying vec4 vAux;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvTint = tint * tint; vAux = aux; vPlace = position; vFacing = normal; vWorld = cameraPosition + mvPosition.xyz * mat3(viewMatrix);\n#if defined(USE_INSTANCING) || defined(USE_BATCHING)\nvFacing = transformedNormal * mat3(viewMatrix); vPlace = vWorld;\n#endif");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uDiff, uNormal; uniform vec3 uMeans[5]; uniform vec3 uMoss, uMoss2; uniform float uWaterLine; uniform mat3 normalMatrix;
varying vec3 vTint, vPlace, vFacing, vWorld; varying vec4 vAux;
${SHARED}
vec3 kitNormal; float kitRough, kitMetal; vec3 kitGlow;`)
      .replace("#include <map_fragment>", `
{
  peek(vWorld, 1. - vAux.w);
  int kind = int(vAux.x + .5);
  float moss = vAux.y / 255., seed = vAux.z / 255.;
  int layer = kind < 5 ? kind : kind == 5 ? 4 : kind == 7 || kind == 8 ? 1 : 0;
  float scale = kind == 0 ? .4 : kind == 1 ? .26 : kind == 2 ? .3 : kind == 3 ? .3 : .55;
  float contrast = kind < 2 ? .8 : kind == 2 ? .62 : kind < 5 ? .85 : kind == 5 ? .5 : .16;
  float bump = kind < 5 ? 1. : kind == 5 ? .6 : .25;
  kitMetal = kind == 7 ? .92 : kind == 8 ? .8 : 0.;
  vec3 n = normalize(vFacing), w = n * n; w *= w * w; w /= w.x + w.y + w.z;
  vec3 p = vPlace * scale + vec3(seed * 7.3, seed * 3.1, seed * 5.7), dx = dFdx(p), dy = dFdy(p);
  vec3 tex = vec3(0.), dn = vec3(0.); float rough = 0.;
  float l = float(layer);
  if (w.x > .04) { vec4 b = textureGrad(uNormal, vec3(p.zy, l), dx.zy, dy.zy); vec2 t = b.rg * 2. - 1.; dn += w.x * vec3(0., -t.y, t.x); rough += w.x * b.b; tex += w.x * textureGrad(uDiff, vec3(p.zy, l), dx.zy, dy.zy).rgb; }
  if (w.y > .04) { vec4 b = textureGrad(uNormal, vec3(p.xz, l), dx.xz, dy.xz); vec2 t = b.rg * 2. - 1.; dn += w.y * vec3(t.x, 0., -t.y); rough += w.y * b.b; tex += w.y * textureGrad(uDiff, vec3(p.xz, l), dx.xz, dy.xz).rgb; }
  if (w.z > .04) { vec4 b = textureGrad(uNormal, vec3(p.xy, l), dx.xy, dy.xy); vec2 t = b.rg * 2. - 1.; dn += w.z * vec3(t.x, -t.y, 0.); rough += w.z * b.b; tex += w.z * textureGrad(uDiff, vec3(p.xy, l), dx.xy, dy.xy).rgb; }
  vec3 detail = tex / uMeans[layer];
  // Keep the scan's light and dark, and most of the hue the kit was painted with.
  float lum = dot(detail, vec3(.3, .5, .2));
  detail = mix(vec3(lum), detail, .45);
  vec3 albedo = vTint * mix(vec3(1.), min(detail, vec3(2.4)), contrast);
  kitRough = kind == 7 ? .24 + rough * .25 : kind == 8 ? .34 + rough * .25 : kind == 2 ? .35 + rough * .5 : kind == 5 || kind == 6 ? .72 : clamp(rough * 1.05, .3, 1.);
  if (moss > .01) {
    vec2 flat2 = w.y > .5 ? vPlace.xz : w.x > w.z ? vPlace.zy : vPlace.xy;
    float big = texture(uDiff, vec3(flat2 * .037 + vPlace.zx * .011, 1.)).g * 3.2, fine = texture(uDiff, vec3(flat2 * .45, 3.)).g * 2.6;
    float cover = smoothstep(.66, .92, n.y * .42 + big * .52 + (1. - min(lum, 1.4)) * .3 + moss * .42 - .2) * smoothstep(0., .3, moss);
    cover *= smoothstep(-.35, .35, n.y + big * .35);
    vec3 green = mix(uMoss, uMoss2, clamp(big * .9 - .25 + fine * .25, 0., 1.)) * (.45 + fine * .75) * (.45 + .55 * dot(vTint, vec3(.5)));
    albedo = mix(albedo, green, cover * .94); kitRough = mix(kitRough, .97, cover); kitMetal *= 1. - cover; dn *= 1. + cover * .3;
  }
  float wet = 1. - smoothstep(uWaterLine + .1, uWaterLine + .75, vWorld.y + lum * .12);
  albedo *= 1. - .5 * wet; kitRough = mix(kitRough, .22, wet * .8);
  if (kind == 7) albedo *= 1.45;
  diffuseColor.rgb = albedo;
  kitNormal = normalize(n + dn * bump * .9);
  kitGlow = kind == 9 ? vTint * vec3(1.5, 1.18, .7) : vec3(0.);
}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = kitRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = kitMetal;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normalMatrix * kitNormal);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += kitGlow;")
      .replace("#include <opaque_fragment>", GLOW).replace("#include <tonemapping_fragment>", HAZE);
  });
}

/** Instanced leaves and grass: wind, light through the blade, room for feet. */
export function foliage(U, mode = "grass") {
  const m = new THREE.MeshLambertMaterial({ color: "#ffffff", vertexColors: true, side: THREE.DoubleSide });
  const sway = mode === "grass" ? "h * h * 1.3" : mode === "ivy" ? "-h * .35" : ".22";
  return hook(m, "foliage-" + mode, U, ["uFeet", "uWind"], shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime, uWind; uniform vec4 uFeet[2]; varying vec3 vWorld;")
      .replace("#include <project_vertex>", `
vec4 wp = vec4(transformed, 1.);
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
#endif
wp = modelMatrix * wp;
float h = position.y;
float gust = sin(wp.x * .21 + wp.z * .17 + uTime * 1.1) * .5 + sin(wp.x * .9 - wp.z * .7 + uTime * 2.7) * .22 + sin((position.x + position.z) * 6. + uTime * 4.) * .1;
wp.xz += vec2(.75, .35) * gust * uWind * .17 * (${sway});
${mode === "grass" ? `for (int i = 0; i < 2; i++) {
  vec3 d = wp.xyz - uFeet[i].xyz; float q = length(d.xz);
  float k = smoothstep(1.15, .1, q) * smoothstep(1.2, .2, abs(d.y - h * .4));
  wp.xz += d.xz / (q + .05) * k * h * .75; wp.y -= k * h * .5;
}` : ""}
vWorld = wp.xyz;
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;\n" + SHARED)
      // One soft volume rather than two-sided cards.
      .replace("#include <normal_fragment_begin>", "peek(vWorld, 1.); vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
      .replace("#include <opaque_fragment>", `
float through = pow(max(dot(normalize(vWorld - cameraPosition), uSun), 0.), 3.);
outgoingLight += diffuseColor.rgb * uSunColor * (through * .55 + .05);
${GLOW}`).replace("#include <tonemapping_fragment>", HAZE);
  });
}

/** Adds the shared light, haze and a coloured rim to a sprite material. */
export function dress(material, U, rim = "#ffffff", strength = .5) {
  const r = { value: new THREE.Color(rim).multiplyScalar(strength) }, before = material.customProgramCacheKey?.();
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, pick(U, ...COMMON), { uRim: r });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld; uniform vec3 uRim;\n" + SHARED)
      .replace("#include <opaque_fragment>", `
float edge = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.);
outgoingLight += uRim * edge * (.55 + .45 * inverseTransformDirection(normal, viewMatrix).y);
outgoingLight += glows(vWorld, inverseTransformDirection(normal, viewMatrix)) * diffuseColor.rgb * .35;
#include <opaque_fragment>`).replace("#include <tonemapping_fragment>", HAZE);
  };
  material.customProgramCacheKey = () => "mosslight-sprite" + (before && before !== "undefined" ? "" : "");
  return material;
}

const flat = (U, o) => new THREE.ShaderMaterial({ forceSinglePass: true, ...o, uniforms: { ...pick(U, ...COMMON), ...o.uniforms }, fragmentShader: SHARED + NOISE + (o.blending === THREE.AdditiveBlending ? o.fragmentShader.replace("#include <tonemapping_fragment>", "gl_FragColor.rgb *= uAdd;\n#include <tonemapping_fragment>") : o.fragmentShader) });
const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const WORLD = "vec4 wp = modelMatrix * vec4(position, 1.); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp;";

/** Crystals, lamps and eyes: a hot core with a coloured edge. power 0..1 */
export const gem = (U, color, idle = .22) => flat(U, {
  uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 0 }, uIdle: { value: idle } },
  vertexShader: `varying vec3 vWorld, vN, lampColor; varying vec2 energy;
#ifdef USE_INSTANCING
  attribute vec2 heat;
#else
  uniform vec3 uColor; uniform float uPower, uIdle;
#endif
void main() {
  mat4 transform = modelMatrix;
#ifdef USE_INSTANCING
  transform *= instanceMatrix; lampColor = instanceColor; energy = heat;
#else
  lampColor = uColor; energy = vec2(uIdle, uPower);
#endif
  vN = normalize(mat3(transform) * normal);
  vec4 wp = transform * vec4(position, 1.); vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
  fragmentShader: `varying vec3 vWorld, vN, lampColor; varying vec2 energy;
#define uColor lampColor
#define uIdle energy.x
#define uPower energy.y
void main() {
  peek(vWorld, 1.);
  vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld);
  float face = max(dot(n, v), 0.), edge = pow(1. - face, 2.5), sun = max(dot(n, uSun), 0.);
  float pulse = .92 + .08 * sin(uTime * 3. + vWorld.x);
  vec3 cold = uColor * (.22 + .5 * sun + edge * .55) + pow(max(dot(reflect(-v, n), uSun), 0.), 40.) * .9;
  vec3 hot = uColor * (1. + edge * .8) + mix(uColor, vec3(1., .95, .85), .55) * pow(face, 4.) * .6;
  vec3 c = mix(cold, hot * (1. + uPower * .55) * pulse, clamp(uIdle + uPower, 0., 1.));
  gl_FragColor = vec4(haze(c, vWorld), 1.);${OUT}}`,
});

export const water = (U, o) => {
  const m = flat(U, {
    transparent: true,
    uniforms: {
      uShore: { value: o.shore }, uArea: { value: o.area }, uSky: { value: o.sky }, uSkyOn: { value: o.sky ? 1 : 0 }, uSkyTurn: { value: o.turn ?? 0 }, uDeep: { value: new THREE.Color(o.deep) }, uShallow: { value: new THREE.Color(o.shallow) },
      uFlow: { value: new THREE.Vector2(...(o.flow ?? [0, 1])) }, uRipples: { value: o.ripples }, uTop: { value: new THREE.Color(o.top ?? "#7fb4d8") },
    },
    vertexShader: "varying vec3 vWorld; void main() { " + WORLD + " }",
    fragmentShader: `varying vec3 vWorld; uniform sampler2D uShore, uSky; uniform float uSkyOn, uSkyTurn; uniform vec4 uArea; uniform vec3 uDeep, uShallow, uTop; uniform vec2 uFlow; uniform vec4 uRipples[8];
float swell(vec2 p) { vec2 f = uFlow * uTime; return noise(p * .55 - f * .5) * .6 + noise(p * 1.3 + vec2(3.1, 1.7) - f * 1.05 + uTime * .1) * .3 + noise(p * 3.1 - f * 1.7 - uTime * .14) * .16; }
void main() {
  vec2 p = vWorld.xz;
  vec4 shore = texture2D(uShore, (p - uArea.xy) / uArea.zw);
  float near = shore.r * 6., deep = shore.g;
  vec3 v = normalize(vWorld - cameraPosition); float dist = length(vWorld - cameraPosition);
  float calm = 1. / (1. + dist * .035), e = .09 + dist * .004;
  float h = swell(p), hx = swell(p + vec2(e, 0.)), hz = swell(p + vec2(0., e));
  vec3 n = normalize(vec3((h - hx) / e * .34 * calm, 1., (h - hz) / e * .34 * calm));
  float ring = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 r = uRipples[i]; if (r.w <= 0.) continue;
    float d = distance(p, r.xy), age = 1. - r.w, front = age * 4.6 * r.z;
    float k = exp(-pow((d - front) * 3.2, 2.)) + .5 * exp(-pow((d - front * .62) * 4., 2.));
    ring += k * r.w * r.w; n.xz += (p - r.xy) / (d + .1) * k * r.w * .5;
  }
  n = normalize(n);
  float fres = .03 + .97 * pow(1. - max(dot(-v, n), 0.), 5.);
  vec3 r = reflect(v, n); r.y = abs(r.y);
  vec3 sky = mix(uHazeColor, uTop, clamp(r.y * 1.6, 0., 1.));
  if (uSkyOn > .5) sky = mix(sky, texture2D(uSky, vec2(atan(r.z, r.x) / 6.2832 + .5 + uSkyTurn, .077 + (asin(clamp(r.y, 0., 1.)) / 1.5708) * .923)).rgb, .75);
  vec3 body = mix(uShallow, uDeep, smoothstep(.02, .6, deep) * .8 + smoothstep(.3, 5., near) * .2);
  // Light wobbling on the bed, then foam where water meets stone.
  float net = 1. - abs(noise(p * 1.5 + h * 1.4 - uFlow * uTime * .3) * 2. - 1.); net = pow(net, 7.) * (1. - smoothstep(.0, .75, deep));
  body += uShallow * net * .6;
  body *= .72 + .28 * smoothstep(0., 1.6, near);
  float lap = sin(near * 5.5 - uTime * 1.7 + noise(p * 1.1) * 5.) * .5 + .5, froth = noise(p * 3.4 - uFlow * uTime * .9) * .65 + noise(p * 8.) * .35;
  float foam = smoothstep(.5, .05, near + froth * .7 - .12) * .75 + smoothstep(1.9, .3, near) * smoothstep(.78, 1.06, lap * .6 + froth * .62) * .55;
  foam = clamp(foam + ring * .5, 0., 1.);
  float spark = pow(max(dot(r, uSun), 0.), 260.) * 5. + pow(max(dot(r, uSun), 0.), 26.) * .22;
  vec3 c = mix(body, sky, clamp(fres, 0., .9)) + uSunColor * spark * (1. - foam);
  vec3 lit = uSunColor * .3 + uHazeColor * .5 + uShallow * .18;
  c = mix(c, lit, foam * .82) + glows(vWorld, n) * (.12 + body * .7);
  gl_FragColor = vec4(haze(c, vWorld), clamp(mix(.72, .97, smoothstep(0., .4, deep)) + foam * .3 + fres, 0., 1.));${OUT}}`,
  });
  m.depthWrite = true;
  return m;
};

/** Falling water and running channels, on any strip with uv.y along the fall. */
export const cascade = (U, o = {}) => flat(U, {
  transparent: true, forceSinglePass: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uSpeed: { value: o.speed ?? 1.5 }, uAmount: { value: o.amount ?? 1 }, uTint: { value: new THREE.Color(o.tint ?? "#8fd6de") }, uScale: { value: new THREE.Vector2(...(o.scale ?? [6, 2])) }, uSolid: { value: o.solid ?? 0 } },
  vertexShader: `varying vec3 vWorld; varying vec2 vUv, vScale;
#ifdef MERGED_FALL
  attribute vec2 waterScale;
#else
  uniform vec2 uScale;
#endif
void main() {
#ifdef MERGED_FALL
  vScale = waterScale;
#else
  vScale = uScale;
#endif
  vUv = uv; ${WORLD}
}`,
  fragmentShader: `varying vec3 vWorld; varying vec2 vUv, vScale; uniform float uSpeed, uAmount, uSolid; uniform vec3 uTint;
void main() {
  if (uAmount < .01) discard;
  vec2 p = vec2(vUv.x * vScale.x, vUv.y * vScale.y + uTime * uSpeed);
  float a = noise(p * vec2(2.2, 1.)), b = noise(p * vec2(5.5, 1.9) + vec2(4., uTime * uSpeed * .5)), c = noise(p * vec2(13., 3.) + vec2(1., uTime * uSpeed * .9));
  float streak = a * .5 + b * .32 + c * .22;
  float side = smoothstep(0., .1, vUv.x) * smoothstep(1., .9, vUv.x);
  float white = smoothstep(.42, .8, streak + (1. - vUv.y) * .1);
  vec3 col = mix(uTint, mix(uSunColor * .45 + uHazeColor * .65, uTint * .7 + .45, .6), white * .85 + .1) + glows(vWorld, vec3(0., 1., 0.)) * .5;
  float reveal = smoothstep(0., .06, uAmount * 1.08 - (1. - vUv.y));
  float alpha = mix(smoothstep(.3, .62, streak) * .85 + .16, .9, uSolid) * mix(side, 1., uSolid) * reveal;
  gl_FragColor = vec4(haze(col, vWorld), alpha);${OUT}}`,
});

export const sky = (U, o) => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: true,
  uniforms: { ...pick(U, ...COMMON), uSky: { value: o.sky }, uOn: { value: o.sky ? 1 : 0 }, uTurn: { value: o.turn ?? 0 }, uTop: { value: new THREE.Color(o.top) }, uMid: { value: new THREE.Color(o.mid) }, uGrade: { value: new THREE.Color(o.grade ?? "#ffffff") }, uLift: { value: o.lift ?? .1 }, uGain: { value: o.gain ?? 1 }, uSoft: { value: o.soft ?? .82 } },
  vertexShader: "varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }",
  fragmentShader: SHARED + NOISE + `varying vec3 vDir; uniform sampler2D uSky; uniform float uOn, uTurn, uLift, uGain, uSoft; uniform vec3 uTop, uMid, uGrade;
void main() {
  vec3 d = normalize(vDir); float y = max(d.y, 0.);
  vec3 c = mix(uMid, uTop, pow(y, .55));
  if (uOn > .5) {
    vec2 uv = vec2(atan(d.z, d.x) / 6.2832 + .5 + uTurn, .077 + asin(clamp(y, 0., 1.)) / 1.5708 * .923);
    vec3 s = textureGrad(uSky, uv, vec2(dFdx(d.x) * .2, 0.), vec2(0., dFdy(d.y) * .6)).rgb;
    c = mix(c, s * uGain * uGrade, uSoft);
  }
  float sun = max(dot(d, uSun), 0.);
  c += uSunColor * (pow(sun, 900.) * 9. + pow(sun, 60.) * .55 + pow(sun, 8.) * .22);
  c = mix(mix(uHazeColor, uHazeSun, pow(sun * .5 + .5, 5.)), c, smoothstep(-.02, uLift, d.y));
  gl_FragColor = vec4(c, 1.);${OUT}}`,
});

/** The soft sea of cloud below the Sky Sanctuary. */
export const clouds = (U, o) => flat(U, {
  transparent: true, depthWrite: false,
  uniforms: { uLight: { value: new THREE.Color(o.light) }, uDark: { value: new THREE.Color(o.dark) }, uCut: { value: o.cut ?? .3 } },
  vertexShader: "varying vec3 vWorld; void main() { " + WORLD + " }",
  fragmentShader: `varying vec3 vWorld; uniform vec3 uLight, uDark; uniform float uCut;
void main() {
  vec2 p = vWorld.xz * .028 + vec2(uTime * .006, uTime * .004);
  float a = fbm(p), b = fbm(p + uSun.xz * .22 + a * .3);
  float body = smoothstep(uCut, uCut + .28, a);
  vec3 c = mix(uDark, uLight, clamp(.5 + (a - b) * 2.6 + a * .35, 0., 1.));
  float d = length(vWorld.xz - cameraPosition.xz);
  gl_FragColor = vec4(haze(c, vWorld), body * smoothstep(260., 120., d) * .96);${OUT}}`,
});

/** Shafts of sun through the leaves. Fades when you walk into one. */
export const shafts = (U, strength = .15) => flat(U, {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uStrength: { value: strength } },
  vertexShader: "attribute float seed; varying float vSeed; varying vec3 vWorld; varying vec2 vUv; void main() { vUv = uv; vSeed = seed; " + WORLD + " }",
  fragmentShader: `varying vec3 vWorld; varying vec2 vUv; varying float vSeed; uniform float uStrength;
void main() {
  float x = abs(vUv.x * 2. - 1.), beam = pow(max(0., 1. - x), 1.6);
  float streak = .55 + .45 * noise(vec2(vUv.x * 7. + vSeed * 30., uTime * .12 + vSeed * 9.));
  float a = beam * streak * smoothstep(0., .3, vUv.y) * smoothstep(1., .72, vUv.y) * (.6 + .4 * sin(uTime * .35 + vSeed * 20.));
  a *= smoothstep(3., 11., distance(vWorld, cameraPosition));
  gl_FragColor = vec4(uSunColor * vec3(1., .86, .6) * a * uStrength, 1.);${OUT}}`,
});

/** Camera-facing glows. Attribute spot = position + size, hue = colour + twinkle. */
export const halos = (U, scale = 1) => flat(U, {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uScale: { value: scale } },
  vertexShader: `attribute vec4 spot; attribute vec4 hue; varying vec2 vUv; varying vec4 vHue; varying float vFog, vCore; uniform float uTime, uScale; uniform vec4 uHaze;
void main() {
  vUv = position.xy; vHue = hue; vCore = 1.5 * smoothstep(.95, .3, spot.w);
  vec4 mv = viewMatrix * vec4(spot.xyz, 1.); vFog = exp(mv.z * uHaze.x * .8);
  float beat = 1. + .16 * sin(uTime * (2. + hue.a * 3.) + hue.a * 40.);
  mv.xy += position.xy * spot.w * uScale * beat;
  gl_Position = spot.w > 0. ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
}`,
  fragmentShader: `varying vec2 vUv; varying vec4 vHue; varying float vFog, vCore;
void main() {
  float r = length(vUv) ; if (r > 1.) discard;
  float core = smoothstep(.2, .02, r), glow = pow(1. - r, 2.6);
  gl_FragColor = vec4((vHue.rgb * glow * .5 + mix(vHue.rgb, vec3(1.), .22) * core * vCore) * vFog, 1.);${OUT}}`,
});

/** Drifting pollen and dust, all motion in the vertex shader. */
export const motes = (U, color) => flat(U, {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uColor: { value: new THREE.Color(color) }, uPixel: { value: 900 }, uMid: { value: new THREE.Vector3() }, uSpan: { value: new THREE.Vector3(34, 11, 40) } },
  vertexShader: `uniform float uTime, uPixel; uniform vec3 uMid, uSpan; varying float vA;
void main() {
  vec3 p = position * uSpan + vec3(sin(uTime * .21 + position.y * 40.) * 1.4 + uTime * .22, sin(uTime * .3 + position.x * 50.) * .7 + uTime * .08, cos(uTime * .17 + position.x * 30.) * 1.4);
  p = mod(p - uMid + uSpan * .5, uSpan) + uMid - uSpan * .5;
  vec4 mv = viewMatrix * vec4(p, 1.);
  vA = (.45 + .55 * sin(uTime * (1. + position.x * 2.) + position.z * 60.)) * smoothstep(1.5, 6., -mv.z) * smoothstep(38., 18., -mv.z);
  gl_PointSize = uPixel * (.02 + .035 * fract(position.x * 91.)) / -mv.z; gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: `varying float vA; uniform vec3 uColor; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uColor * vA * pow(max(0., 1. - r), 1.8), 1.);${OUT}}`,
});

/** Glowing strip for the Harmony Link and the mirror beams. uv.x along, uv.y across. */
export const ribbon = (U, a, b) => flat(U, {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uPower: { value: 1 }, uTwist: { value: 1 }, uLength: { value: 8 } },
  vertexShader: `varying vec2 vUv, vSegment; uniform float uLength;
#ifdef USE_INSTANCING
  attribute vec2 segment;
#endif
void main() {
  vUv = uv; vec4 p = vec4(position, 1.);
#ifdef USE_INSTANCING
  p = instanceMatrix * p; vSegment = segment;
#else
  vSegment = vec2(uLength, 0.);
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`,
  fragmentShader: `varying vec2 vUv, vSegment; uniform vec3 uA, uB; uniform float uPower, uTwist;
void main() {
  float y = vUv.y * 2. - 1., x = vUv.x * vSegment.x, t = uTime * 3.;
  vec3 start = mix(uA, vec3(.028, .716, .578), vSegment.y), end = mix(uB, vec3(.48, 1., .88), vSegment.y);
  float s1 = y - .42 * uTwist * sin(x * 1.7 - t), s2 = y + .42 * uTwist * sin(x * 1.7 - t);
  float g = exp(-s1 * s1 * 26.), h = exp(-s2 * s2 * 26.), body = exp(-y * y * 5.) * .32;
  float spark = pow(noise(vec2(x * 3. - t * 2.2, y * 3.)), 5.) * 2.2 * exp(-y * y * 4.);
  vec3 c = (start * g + end * h) * .8 + mix(start, end, vUv.x) * (body + g * h * .5) + vec3(1.) * (g * h * .35 + spark * .4);
  c *= smoothstep(0., .03, vUv.x) * smoothstep(1., .97, vUv.x);
  gl_FragColor = vec4(c * uPower * 1.5, 1.);${OUT}}`,
});

/** Carved runes and ripples drawn on the ground. */
export const decal = (U, kind, color) => flat(U, {
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color(color) }, uColor2: { value: new THREE.Color("#7ff5e2") }, uPower: { value: .2 }, uFill: { value: 0 } },
  vertexShader: `varying vec2 vUv; varying vec3 vWorld; varying vec3 ringTint; uniform vec3 uColor; uniform float uPower;
void main() {
  vUv = uv * 2. - 1.;
#ifdef USE_INSTANCING
  ringTint = instanceColor;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.);
  vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp;
#else
  ringTint = uColor * uPower;
  ${WORLD}
#endif
}`,
  fragmentShader: `varying vec2 vUv; varying vec3 vWorld; varying vec3 ringTint; uniform vec3 uColor, uColor2; uniform float uPower, uFill;
float line(float d, float w) { return smoothstep(w, w * .25, abs(d)) + .35 * smoothstep(w * 5., 0., abs(d)); }
void main() {
  float r = length(vUv), a = atan(vUv.x, vUv.y); if (r > 1.) discard;
  ${kind === "seal" ? `
  float g = line(r - .93, .012) + line(r - .84, .008) + line(r - .36, .012);
  float n = 16., k = abs(fract(a / 6.2832 * n + uTime * .01) - .5) * 2.; g += line(r - .885 + k * .02, .01) * step(.55, k);
  float petals = abs(cos(a * 4. + uTime * .06)) * .4 + .42; g += line(r - petals, .012) * step(.38, r);
  g += line(length(vUv - vec2(-.14, 0.)) - .12, .012) + line(length(vUv - vec2(.14, 0.)) - .12, .012);
  float sweep = smoothstep(.02, 0., fract(a / 6.2832 + .5) - uFill); vec3 c = mix(uColor, uColor2, smoothstep(-.35, .35, vUv.x));
  c = c * c * g * (uPower + uFill * .7) + c * c * sweep * smoothstep(.98, .8, r) * smoothstep(.7, .86, r) * uFill * .6;` : kind === "ring" ? `
  float delta = (r - .93) * 34.; float g = exp(-delta * delta) + .3 * smoothstep(.55, .93, r) * step(r, .93); vec3 c = ringTint * g;
` : `
  float g = pow(1. - r, 2.); vec3 c = ringTint * g;
`}
  gl_FragColor = vec4(c, 1.);${OUT}}`,
});

/** A dark, soft contact shadow under each sprite. */
export const contact = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  vertexShader: "attribute float power; varying float vPower; varying vec2 vUv; void main() { vPower = power; vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }",
  fragmentShader: "varying vec2 vUv; varying float vPower; void main() { float r = length(vUv); gl_FragColor = vec4(.03, .05, .07, vPower * pow(max(0., 1. - r), 1.5)); }",
});

/** A bridge made of light: dawn colours running across it, edges like silk. */
export const lightway = U => flat(U, {
  transparent: true, forceSinglePass: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uGrow: { value: 0 }, uLength: { value: 18 } },
  vertexShader: "varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; " + WORLD + " }",
  fragmentShader: `varying vec2 vUv; varying vec3 vWorld; uniform float uGrow, uLength;
void main() {
  float x = vUv.x * 2. - 1., y = vUv.y * uLength; if (vUv.y > uGrow) discard;
  float tile = smoothstep(.0, .07, abs(fract(y * .5) - .5) * 2. * .5), edge = smoothstep(.72, 1., abs(x)), flow = noise(vec2(x * 3., y * .8 - uTime * 1.6));
  vec3 c = mix(vec3(1., .62, .3), vec3(.35, .95, .88), .5 + .5 * sin(y * .35 - uTime * .7 + x));
  c = c * (.42 + flow * .4 + edge * 1.5) + vec3(1., .95, .85) * smoothstep(.12, .0, uGrow - vUv.y) * step(uGrow, .995) * 2.;
  gl_FragColor = vec4(haze(c, vWorld), (.42 + flow * .22 + edge * .5) * (.72 + .28 * tile));${OUT}}`,
});
