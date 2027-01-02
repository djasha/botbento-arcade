import * as T from "three";
import { raw } from "./shape.js";

// Everything is painted in display colours, the way a background artist mixes
// them, and written straight to the screen. No tone mapping and no lights to
// balance: one sun direction, a shade tint and the air.
export const v3 = hex => new T.Vector3(...raw(hex));

export const noise = /* glsl */`
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }
`;
/** Lamps the road can mirror as streaks. The first twelve also light what stands around them. */
export const LAMPS = 16;
// Street lamps and lanterns near the rider, in world space with their strength.
export const lamps = /* glsl */`
#ifdef LAMPS
uniform vec4 uLamps[${LAMPS}]; uniform float uLampHue[${LAMPS}]; uniform vec3 uLampTint, uLampRose;
vec3 lamplight(vec3 p, vec3 n){
  float s = 1e-4; vec3 c = vec3(0.);
  for (int i = 0; i < 12; i++) { vec3 d = uLamps[i].xyz - p; float q = dot(d, d), w = uLamps[i].w; w *= (.4 + .6 * max(0., dot(n, d) / sqrt(q))) * smoothstep(0., 1., 62. * w * w / (q + 20. * w)); s += w; c += w * mix(uLampTint, uLampRose, uLampHue[i]); }
  return c * min(1., 1.02 / s);
}
#endif
`;
// Air between the lens and the scene, warmer where it crosses the sun.
export const air = /* glsl */`
uniform vec3 uSun, uLight, uShade, uRim, uFog, uGlow; uniform float uHaze, uTime;
vec3 breathe(vec3 c, vec3 world){
  vec3 ray = world - cameraPosition; float d = length(ray); ray /= d;
  float f = 1. - exp(-pow(d * uHaze, 1.35));
  float s = pow(max(0., dot(ray, uSun)), 5.);
  return mix(c, mix(uFog, uGlow, s * .75), clamp(f, 0., 1.));
}
`;
const shadows = /* glsl */`
#include <shadowmap_pars_fragment>
float sunlight(){
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow s = directionalLightShadows[0];
    vec4 q = vDirectionalShadowCoord[0]; vec2 e = abs(q.xy - .5);
    float edge = 1. - smoothstep(.42, .5, max(e.x, e.y));
    return mix(1., getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, q), edge);
  #else
    return 1.;
  #endif
}
`;
export const shadowGlsl = { vertexHead: "#include <shadowmap_pars_vertex>", fragmentHead: shadows };

/** Uniforms every surface shares. Change a value once and the whole scene follows. */
export function createAir() {
  return {
    uSun: { value: new T.Vector3(0.4, 0.6, -0.7).normalize() }, uLight: { value: v3("#ffffff") }, uShade: { value: v3("#8fa0d8") },
    uRim: { value: v3("#fff4d8") }, uFog: { value: v3("#bfe3f7") }, uGlow: { value: v3("#fff0cf") }, uHaze: { value: 0.0022 },
    uTime: { value: 0 }, uWind: { value: 0.5 }, uNight: { value: 0 }, uMoon: { value: new T.Vector3(0, 1, 0) },
    uLamps: { value: Array.from({ length: LAMPS }, () => new T.Vector4(0, -99, 0, 0)) }, uLampHue: { value: new Float32Array(LAMPS) }, uLampTint: { value: v3("#ffa047") }, uLampRose: { value: v3("#ff5b4a") }, uShown: { value: 1 },
  };
}

const vertex = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
${shadowGlsl.vertexHead}
uniform float uTime, uWind;
varying vec3 vWorld, vNormal, vTone; varying vec2 vUv2;
#ifdef SKIN
  attribute float flap; uniform vec3 uPalette[PALETTE]; varying float vSlot; uniform float uGust, uLift; uniform vec3 uDrag;
#endif
#ifdef INK
  uniform float uInk;
#endif
void main(){
  vec3 objectNormal = normal, transformed = position;
  vUv2 = uv;
  #ifdef SKIN
    int slot = int(color.r + .5); vSlot = color.r;
    vTone = uPalette[slot] * color.g;
    #ifdef INK
      vTone = mix(vTone * vec3(.34, .28, .42), vec3(.13, .11, .22), .55);
    #endif
  #else
    vTone = color;
    #ifdef USE_INSTANCING_COLOR
      // Grey parts take the instance colour. Everything mixed keeps its own paint.
      vTone = mix(vTone, vTone * instanceColor, step(abs(color.r - color.g) + abs(color.g - color.b), .004));
    #endif
  #endif
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  #ifdef SKIN
    // Cloth and hair stream with the wind. A wave runs from root to tip, quicker the faster it blows.
    if (flap > 0.) {
      float beat = uTime * (10. + uGust * 8.) - flap * 4. + position.y * 11. + position.x * 7.;
      vec3 wind = uDrag * uGust + vec3(0., .22 * uGust + uLift, 0.);
      #ifdef USE_SKINNING
        // What hangs in front is blown past the body and never through it.
        vec3 front = normalize((skinMatrix * vec4(0., 0., 1., 0.)).xyz);
        wind += front * step(.03, position.z) * (max(0., -dot(wind, front)) + .12 * uGust);
      #endif
      transformed += (wind * (.62 + .38 * sin(beat)) + vec3(uDrag.z, 0., -uDrag.x) * uGust * .5 * sin(beat * .73 + 1.3)) * flap * .062;
    }
  #endif
  vec4 worldPosition = vec4(transformed, 1.);
  vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    worldPosition = instanceMatrix * worldPosition;
    wn = mat3(instanceMatrix) * wn;
  #endif
  #ifdef SWAY
    float bend = max(0., transformed.y) * SWAY;
    worldPosition.xz += vec2(.8, .5) * bend * bend * uWind * (sin(uTime * 1.7 + worldPosition.x * .21 + worldPosition.z * .17) + .5 * sin(uTime * 4.3 + worldPosition.x * .9));
  #endif
  worldPosition = modelMatrix * worldPosition;
  wn = normalize(mat3(modelMatrix) * wn);
  vNormal = wn;
  #ifdef INK
    float far = length(worldPosition.xyz - cameraPosition);
    worldPosition.xyz += wn * uInk * mix(clamp(.42 + far * .17, .5, 5.), -1., color.b);
  #endif
  vWorld = worldPosition.xyz;
  vec4 mvPosition = viewMatrix * worldPosition;
  vec3 transformedNormal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
}`;

const fragment = /* glsl */`
#include <common>
${air}
${shadows}
${noise}
uniform float uNight;
${lamps}
varying vec3 vWorld, vNormal, vTone; varying vec2 vUv2;
#ifdef SKIN
  varying float vSlot;
#endif
#ifdef LEAF
  uniform sampler2D uLeaf;
#endif
void main(){
  vec3 c = vTone;
  #ifdef GROUND
    // The open sea is painted behind the land, so cut the land at the waterline.
    if (vWorld.y < .18 + sin(uTime * .7 + vWorld.x * .05) * .14) discard;
  #endif
  #ifdef INK
    gl_FragColor = vec4(breathe(c, vWorld), 1.); return;
  #endif
  #ifdef LEAF
    float leaf = texture2D(uLeaf, vUv2).r;
    if (leaf < .42) discard;
    vec3 n = normalize(vNormal);
  #else
    vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
  #endif
  vec3 v = normalize(cameraPosition - vWorld);
  float l = dot(n, uSun);
  #ifdef GROUND
    // Dabs of a flat brush, broad first and then fine.
    vec2 g = vWorld.xz; float far = length(cameraPosition - vWorld);
    float dab = vnoise(g * .11 + vWorld.y * .07) * .55 + vnoise(g * mat2(.8, .6, -.6, .8) * .43) * .45;
    c *= 1. + .16 * (smoothstep(.5, .56, dab) - .5);
    float blade = vnoise(vec2(g.x * 2.6 + g.y * 1.1, vWorld.y * 1.4 + g.y * 2.1));
    c *= 1. + .13 * (smoothstep(.52, .6, blade) - .45) * exp(-far * .018);
    l += (dab - .5) * .22;
  #endif
  #ifdef EMIT
    float pane = step(1.9, c.b);
    c.b -= pane * 2.;
    float burn = step(1.001, max(c.r, max(c.g, c.b)));
  #endif
  #ifdef LEAF
    // Broad painted masses. The far side glows a little where sun comes through.
    l += (leaf - .7) * .5;
    float shadow = mix(1., sunlight(), .7);
    float a = smoothstep(-.06, .12, l) * shadow, b = smoothstep(.42, .6, l) * shadow;
    vec3 shade = c * uShade * mix(.8, 1., smoothstep(-.75, -.2, l));
    c = mix(shade, c * uLight, a);
    c = mix(c, c * uLight * vec3(1.16, 1.14, .92) + .03, b);
    c += vec3(.20, .22, .02) * (1. - a) * pow(max(0., dot(-v, uSun)), 3.) * uLight;
  #else
    float a = smoothstep(.0, BLUR, l - .03) * sunlight();
    vec3 tone = uShade;
    #ifdef SKIN
      tone = mix(uShade, vec3(.9, .68, .76) * (1. - .45 * uNight), .42); // cloth keeps its colour in the shade
      // Faces stay clean: a hint of cast shadow, and a warm one.
      if (vSlot < .5 || vSlot > 8.5 && vSlot < 9.5 || vSlot > 10.5 && vSlot < 13.5) { a = max(a, .86 * smoothstep(-.7, .0, l)); tone = mix(uShade, vec3(.98, .76, .78) * (1. - .45 * uNight), .55); }
    #endif
    float b = smoothstep(.55, .55 + BLUR, l) * a, d = smoothstep(-.52, -.44, l);
    vec3 shade = c * tone * mix(.84, 1., d);
    vec3 lit = c * uLight;
    c = mix(shade, mix(lit * .965, lit * 1.05 + .012, b), a);
    float edge = 1. - max(0., dot(n, v));
    #ifdef SKIN
      // The bright ring anime hair always carries.
      if (vSlot > .5 && vSlot < 2.5) {
        float ring = dot(n, normalize(vec3(0., 1., 0.) + v * .55 + uSun * .35));
        c += (c * .5 + .1) * smoothstep(.835, .85, ring) * (1. - smoothstep(.915, .93, ring)) * (.35 + .65 * a);
      }
    #endif
    c += uRim * smoothstep(.62, .78, edge) * smoothstep(-.25, .5, l) * RIM;
  #endif
  #ifdef LAMPS
    vec3 glow = lamplight(vWorld, n);
    c = c * (1. - mix(.4, .66, uNight) * min(1., glow.r)) + (mix(vec3(dot(vTone, vec3(.34))), vTone, .6) * mix(1.25, .98, uNight) + .05) * glow;
  #endif
  #ifdef EMIT
    c = mix(c, vTone, burn);
    if (pane > .5) {
      // Glass: sky above, a line of treetops below it, and two slanted streaks.
      vec3 r = reflect(-v, n); float turn = atan(r.x, r.z), h = r.y + .035 * sin(turn * 9.) + .02 * sin(turn * 21.);
      vec3 up = mix(uFog, uFog * vec3(.42, .66, .98), smoothstep(.12, .75, r.y)), base = vec3(.17, .27, .42) * mix(uShade * 1.25, uLight, .5);
      float slash = fract(vWorld.y * 1.05 + dot(v, vec3(.9, 0., .5)) * 1.3);
      c = mix(base, mix(base * .8, up, smoothstep(.1, .14, h)), .34 + .5 * pow(1. - max(0., dot(n, v)), 2.));
      c += uFog * .2 * smoothstep(.1, .5, r.y) * (step(.3, slash) * step(slash, .48) + step(.54, slash) * step(slash, .58));
    }
  #endif
  gl_FragColor = vec4(breathe(c, vWorld), 1.);
}`;

/** One shading model for cloth, paint, timber and leaves. */
export function toon(shared, { rim = 0.3, blur = 0.05, sway, leaf, palette, ink, emit, ground, lit, side = T.FrontSide, name = "toon" } = {}) {
  const defines = { RIM: rim.toFixed(3), BLUR: blur.toFixed(3) };
  if (sway) defines.SWAY = sway.toFixed(4);
  if (leaf) defines.LEAF = "";
  if (emit) defines.EMIT = "";
  if (palette) { defines.SKIN = ""; defines.PALETTE = palette.value.length; }
  if (ink) defines.INK = "";
  if (ground) defines.GROUND = "";
  if (lit && !ink) defines.LAMPS = "";
  const material = new T.ShaderMaterial({
    name, defines, side: ink ? T.BackSide : side, lights: true, vertexColors: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights), ...shared,
      ...(palette && { uPalette: palette, uGust: { value: 0.4 }, uLift: { value: 0 }, uDrag: { value: new T.Vector3(0, 0, 1) } }), ...(ink && { uInk: { value: ink } }), ...(leaf && { uLeaf: { value: leaf } }),
    },
    vertexShader: vertex, fragmentShader: fragment,
  });
  return material;
}

// A cluster of pointed leaves, as coverage. Made once in code, so there is no
// image to load and the tests can build a tree without a browser.
let leafMap;
export function leafTexture() {
  if (leafMap) return leafMap;
  const size = 128, data = new Uint8Array(size * size * 2);
  let s = 7;
  const r = () => ((s = Math.imul(s ^ (s >>> 13), 1274126177) + 9001) >>> 0) / 4294967296;
  const leaves = Array.from({ length: 30 }, (_, i) => {
    const a = i * 2.39996, d = 0.06 + 0.32 * Math.sqrt(i / 30);
    return { x: 0.5 + Math.cos(a) * d, y: 0.5 + Math.sin(a) * d, a: a + (r() - 0.5) * 1.3, l: 0.1 + r() * 0.05, w: 0.046 + r() * 0.02, t: 0.55 + r() * 0.45 };
  });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let best = 0;
    for (const q of leaves) {
      const dx = x / size - q.x, dy = y / size - q.y, u = (dx * Math.cos(q.a) + dy * Math.sin(q.a)) / q.l, v = (-dx * Math.sin(q.a) + dy * Math.cos(q.a)) / q.w;
      if (Math.abs(u) < 1 && Math.abs(v) < (1 - u * u) * (1 - 0.3 * u)) best = Math.max(best, q.t);
    }
    data[(y * size + x) * 2] = data[(y * size + x) * 2 + 1] = best * 255;
  }
  leafMap = new T.DataTexture(data, size, size, T.RGFormat);
  leafMap.minFilter = T.LinearMipmapLinearFilter;
  leafMap.magFilter = T.LinearFilter;
  leafMap.generateMipmaps = true;
  leafMap.needsUpdate = true;
  leafMap.addEventListener("dispose", () => { leafMap = null; });
  return leafMap;
}
