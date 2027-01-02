import * as T from "three";
import { random } from "./course.js";
import { raw } from "./shape.js";
import { air, noise, v3 } from "./toon.js";

// The sky is painted once per course into a wide panorama: thousands of round
// billows give the relief, a second pass lights them like gouache. The dome then
// draws that picture, the sun, the stars and the open sea in a single call.
const WIDE = 240, LOW = -1, TOP = 58; // degrees of azimuth and elevation covered
const DEG = Math.PI / 180;

/** Round billows on round billows, in degrees across the sky. */
function billows(seed, kind) {
  const rng = random(seed), balls = [];
  const between = (a, b) => a + (b - a) * rng();
  const add = (x, y, z, r, nx, ny, nz, cloud, tier) => {
    balls.push(x, y, z, r, nx, ny, nz, Math.min(1, Math.max(0, (y - cloud.y) / cloud.h)), cloud.haze, cloud.y, tier);
  };
  const grow = (x, y, z, r, mx, my, mz, cloud, tier) => {
    add(x, y, z, r, mx, my, mz, cloud, tier);
    if (r < 0.34 || tier > 2) return;
    const count = tier ? 6 : 9;
    for (let i = 0; i < count; i++) {
      const a = between(-0.35, Math.PI + 0.35), lean = between(0.05, 0.95), q = Math.sqrt(1 - lean * lean * 0.75);
      const dx = Math.cos(a) * q, dy = Math.sin(a) * q, dz = lean * 0.72, s = r * between(0.34, 0.56);
      grow(x + dx * r * 0.82, y + dy * r * 0.82, z + dz * r * 0.82, s, mx * 0.55 + dx * 0.6, my * 0.55 + dy * 0.6, mz * 0.55 + dz * 0.6, cloud, tier + 1);
    }
  };
  function cumulus(x, y, w, h, depth, haze, turrets = 2) {
    const cloud = { y, h, haze }, peaks = Array.from({ length: turrets }, (_, i) => ({
      u: turrets === 1 ? between(-0.2, 0.2) : -0.62 + (i / (turrets - 1)) * 1.24 + between(-0.14, 0.14), w: between(0.34, 0.6), h: i === 0 ? 1 : between(0.45, 0.92),
    }));
    if (turrets > 1) { const k = Math.floor(rng() * turrets); [peaks[0].h, peaks[k].h] = [peaks[k].h, peaks[0].h]; }
    const top = u => Math.max(0.16 * (1 - u * u), ...peaks.map(p => p.h * Math.max(0, 1 - Math.abs((u - p.u) / p.w) ** 2.1))) * (1 - 0.3 * u * u);
    const size = Math.min(w * 0.14, h * 0.3), columns = Math.ceil((w / size) * 1.35);
    for (let i = 0; i <= columns; i++) {
      const u = (i / columns) * 2 - 1, tall = top(u) * h;
      for (let at = size * 0.2; at < Math.max(size * 0.5, tall); at += size * between(0.5, 0.85)) {
        const k = at / h, r = size * between(0.62, 1.15) * (1 - 0.3 * k) * (0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - u * u)));
        const out = u * 0.9;
        // A plain body behind the billows, so no gap shows blue through the middle.
        if (at < tall - size * 1.1) add(x + u * w * 0.5, y + at, depth - size * 0.7, size * 0.95, out, 0.25 + k * 0.6, 0.5, cloud, 3);
        grow(x + u * w * 0.5 + between(-0.3, 0.3) * size, y + Math.min(at, Math.max(size * 0.3, tall - r * 0.5)), depth + between(-0.4, 0.5) * size, r, out, 0.25 + k * 0.6, 0.6 * (1 - Math.abs(u) * 0.5), cloud, 0);
      }
    }
  }
  const tall = kind === "aozora", dusk = kind === "yugure", night = !tall && !dusk;
  /** Keep a window open around the moon at 25 degrees, so clouds frame it. */
  const aside = (x, room) => (night && Math.abs(x - 25) < room ? 25 + (x < 23 ? -room : room) : x);
  // A bank far out over the water, then the middle distance, then the giants.
  for (let i = 0; i < 17; i++) cumulus(-116 + i * 14.4 + between(-4, 4), between(0.1, 0.9), between(13, 24), between(2.2, 5.4) * (dusk ? 0.7 : 1), 0, 0.72, 2 + Math.floor(rng() * 3));
  const giants = tall ? [[34, 1.2, 50, 33, 3], [-46, 2.2, 42, 23, 3], [92, 1, 46, 27, 3], [-98, 2, 40, 20, 3], [-6, 1.4, 26, 11, 2]]
    : dusk ? [[-32, 2.5, 46, 15, 3], [64, 2, 44, 17, 3], [-92, 2, 42, 14, 3], [106, 3, 34, 11, 2]] : [[62, 1.5, 50, 19, 3], [-24, 1.4, 50, 15, 3], [22, 0.6, 34, 6.4, 3], [108, 1, 38, 13, 2], [-84, 2, 42, 13, 2]];
  for (const [x, y, w, h, n] of giants) {
    cumulus(x + between(-5, 5), y, w, h, 20, 0.22, n);
    cumulus(x + w * 0.34, y - 0.4, w * 0.5, h * 0.36, 34, 0.1, 2);
    cumulus(x - w * 0.36, y - 0.2, w * 0.46, h * 0.3, 32, 0.14, 2);
  }
  for (let i = 0; i < 9; i++) cumulus(aside(-112 + i * 27 + between(-7, 7), 20), between(17, 33), between(7, 15), between(2, 3.8), 9, 0.05, 1 + Math.floor(rng() * 2));
  for (let i = 0; i < 14; i++) cumulus(aside(-116 + i * 17 + between(-6, 6), 11), between(9, 40), between(2.5, 6), between(0.8, 1.7), 6, 0.12, 1);
  return balls;
}

const ballVertex = /* glsl */`
in vec4 ball; in vec4 mass; in vec3 more;
out vec2 vAt; out vec4 vMass; out vec3 vMore; flat out float vR; out vec2 vSky; flat out float vZ;
void main(){
  vAt = position.xy * 1.16; vMass = mass; vMore = more; vR = ball.w; vZ = ball.z; vSky = ball.xy + vAt * ball.w;
  gl_Position = vec4(vSky.x / ${WIDE / 2}., (vSky.y - ${LOW}.) / ${TOP - LOW}. * 2. - 1., 0., 1.);
}`;
const ballFragment = /* glsl */`
precision highp float;
${noise}
in vec2 vAt; in vec4 vMass; in vec3 vMore; flat in float vR; in vec2 vSky; flat in float vZ;
layout(location = 0) out vec4 relief; layout(location = 1) out vec4 facts;
void main(){
  float r = length(vAt) * (1. + (vnoise(vSky * 2.1 / max(.25, vR)) - .5) * .3);
  if (r > 1.) discard;
  float z = sqrt(1. - r * r);
  vec3 n = normalize(vec3(vAt, z) * .8 + vMass.xyz * .75);
  relief = vec4(n * .5 + .5, 1.);
  facts = vec4(vMass.w, vMore.x, clamp((vSky.y - vMore.y) / 3., 0., 1.), z);
  gl_FragDepth = 1. - (vZ + z * vR + 20.) / 120.;
}`;

const flat = /* glsl */`out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const paintFragment = /* glsl */`
precision highp float;
${noise}
uniform sampler2D uRelief, uFacts; uniform vec3 uHot, uLit, uMid, uDim, uDeep, uMist, uEdge; uniform vec2 uStep, uToward; uniform vec3 uMoonAt; uniform float uCirrus, uDusk;
in vec2 vUv; layout(location = 0) out vec4 paint;
void main(){
  vec2 deg = vec2((vUv.x - .5) * ${WIDE}., ${LOW}. + vUv.y * ${TOP - LOW}.);
  // Brush wobble, then a small soft kernel so billows melt into each other.
  vec2 wob = (vec2(fbm(deg * 1.3), fbm(deg * 1.3 + 40.)) - .47) * .55 + (vec2(vnoise(deg * 7.), vnoise(deg * 7. + 9.)) - .5) * .12;
  vec2 at = vUv + wob / vec2(${WIDE}., ${TOP - LOW}.);
  vec4 a = vec4(0.), b = vec4(0.), c = vec4(0.); float soft = 0.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 o = vec2(x, y); float w = exp(-dot(o, o) * .28);
    vec2 p = at + o * uStep;
    vec4 q = texture(uRelief, p), f = texture(uFacts, p);
    a += vec4(q.xyz * q.a, q.a) * w; b += f * q.a * w; soft += w;
    vec2 p2 = at + o * uStep * 5.;
    vec4 q2 = texture(uRelief, p2); c += vec4(q2.xyz * q2.a, q2.a) * w;
  }
  float cover = a.a / soft; vec3 col = vec3(0.); float alpha = 0.;
  // The moon is close enough to light every cloud from its own side.
  vec2 toMoon = uMoonAt.xy - deg; float reach = exp(-length(toMoon) * .045) * uMoonAt.z;
  vec2 toward = normalize(mix(uToward, toMoon / max(1., length(toMoon)) + vec2(0., .25), uMoonAt.z));
  if (cover > .01) {
    b /= max(a.a, 1e-4);
    vec3 fine = normalize(a.xyz / a.a * 2. - 1.), wide = normalize(c.xyz / max(c.a, 1e-4) * 2. - 1.);
    vec3 n = normalize(fine * .8 + wide * .5);
    float l = dot(n, normalize(vec3(toward, .42)));
    float h = b.x, grain = (fbm(deg * 2.3 + 3.) - .47) * .34;
    l += (h - .6) * .52 + grain - .06;
    float under = smoothstep(0., .5, b.z);
    col = mix(uDeep, uDim, smoothstep(-.42, -.02, l + under * .22));
    col = mix(col, uMid, smoothstep(.02, .34, l));
    col = mix(col, uLit, smoothstep(.34, .56, l));
    col = mix(col, uHot, smoothstep(.66, .92, l));
    // Light caught on the side nearest the sun.
    vec2 sunward = toward * uStep * 7.;
    float open = 1. - texture(uRelief, at + sunward).a, open2 = 1. - texture(uRelief, at + sunward * 2.2).a;
    col = mix(col, uEdge, clamp(open * .75 + open2 * .25, 0., 1.) * (.55 + .45 * max(uDusk, reach)) * smoothstep(.0, .35, h + .1));
    float mist = clamp(b.y + (1. - under) * .5 + .28 * smoothstep(8., 0., deg.y), 0., .94);
    col = mix(col, uMist, mist);
    col += uEdge * vec3(.30, .34, .40) * reach * reach * (1. - smoothstep(.5, 1., cover * b.w)) * .8;
    alpha = smoothstep(.18, .7, cover) * mix(smoothstep(.15, .75, b.z + fbm(deg * vec2(.9, 2.2)) * .9 - .25), 1., smoothstep(.35, .8, b.z));
  }
  // Ice high up, drawn out by the wind.
  vec2 s = vec2(deg.x * .035 + deg.y * .02, deg.y * .13 - deg.x * .018);
  s += (vec2(fbm(s * 2.), fbm(s * 2. + 5.)) - .5) * .9;
  float strand = fbm(s * vec2(2., 9.)) * .6 + fbm(s * vec2(5., 26.)) * .4, patchy = smoothstep(.46, .72, fbm(s * 1.3 + 11.));
  float ice = smoothstep(.42, .74, strand) * patchy * smoothstep(9., 24., deg.y) * uCirrus * .85;
  vec3 iceCol = mix(uLit, uHot, .5);
  float total = alpha + ice * (1. - alpha);
  vec3 sum = col * alpha + iceCol * ice * (1. - alpha);
  float crown = 1. - smoothstep(${TOP - 9}., ${TOP - 1}., deg.y);
  paint = vec4(sum, total) * crown;
}`;

const landFragment = /* glsl */`
precision highp float;
${noise}
uniform vec3 uFar, uMid, uNear, uLit, uMist; uniform float uSide, uSeed;
in vec2 vUv; layout(location = 0) out vec4 paint;
float ridge(float x, float seed){ float s = 0., a = .5, f = 1.; for (int i = 0; i < 6; i++) { float n = vnoise(vec2(x * f + seed * 7.1, seed * 3.7)); s += a * (i < 2 ? n : 1. - abs(n * 2. - 1.)); a *= .47; f *= 2.13; } return s; }
void main(){
  float x = (vUv.x - .5) * ${WIDE}., y = vUv.y * 13. - .2; vec4 sum = vec4(0.);
  for (int i = 0; i < 4; i++) {
    float k = float(i) / 3., seed = uSeed + float(i) * 3.3;
    // Higher towards the hill side, sinking into the sea on the other.
    float shore = mix(smoothstep(74., -34., x), smoothstep(26. - k * 18., -66., x), k);
    if (i == 0) shore = max(shore, .62 * smoothstep(60., 84., x) * smoothstep(118., 100., x));
    float high = (mix(11.5, 6.4, k) * ridge(x * mix(.05, .09, k), seed) - .9) * shore;
    float d = high - y; float px = ${WIDE}. / 4096.;
    float on = smoothstep(-px * .8, px * .8, d);
    if (on <= 0.) continue;
    float e = .35, slope = (ridge((x + e) * mix(.05, .09, k), seed) - ridge((x - e) * mix(.05, .09, k), seed)) * uSide;
    float spur = vnoise(vec2(x * 1.15 + d * .9 * uSide, d * .5 + seed)) - .5 + .5 * (vnoise(vec2(x * 3.4 - d * 1.4, d * 1.1 + seed)) - .5);
    float lit = smoothstep(-.04, .1, spur * .55 - slope * 1.5);
    vec3 body = k < .5 ? mix(uFar, uMid, k * 2.) : mix(uMid, uNear, k * 2. - 1.);
    vec3 col = mix(body, mix(body, uLit, .55 - .1 * k), lit * .8);
    col *= 1. - .1 * k * (vnoise(vec2(x * 14., y * 20.)) - .2);
    col = mix(col, uMist, clamp(smoothstep(mix(3.4, 1.7, k), 0., y) * .9 + (1. - k) * .22, 0., 1.));
    sum = mix(sum, vec4(col, 1.), on);
  }
  paint = sum;
}`;

const domeVertex = /* glsl */`
out vec3 vRay;
void main(){ vRay = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`;
const domeFragment = /* glsl */`
precision highp float;
${air}
${noise}
uniform sampler2D uClouds, uLand, uDepths;
uniform vec3 uZenith, uHigh, uMidSky, uLow, uHalo, uDeepSea, uMidSea, uShore, uFoam, uGlint, uSeaSky, uBounds; uniform float uNight, uDisc, uDrift, uFine;
in vec3 vRay; out vec4 colour;
const float DEG = 57.29578;
vec3 heaven(vec3 ray, float el){
  float y = max(0., ray.y);
  vec3 c = mix(uLow, uMidSky, smoothstep(0., .17, y));
  c = mix(c, uHigh, smoothstep(.1, .42, y));
  c = mix(c, uZenith, smoothstep(.34, .95, y));
  float s = max(0., dot(ray, uSun));
  if (uDisc > .5 && uDisc < 1.5) {
    c = mix(c, uHalo, .5 * pow(s, 9.)); c = mix(c, uHalo, .55 * pow(s, 90.));
    c = mix(c, vec3(1., .97, .86), smoothstep(.99885, .99925, s));
    c += vec3(1., .75, .4) * .35 * pow(s, 700.);
  }
  return c;
}
// One layer of stars on a loose grid. Returns brightness and a hue.
vec2 speckle(vec2 g, float least, float most, float keep){
  vec2 id = floor(g), f = fract(g), r = hash2(id); float m = hash(id + 7.); vec2 q = f - .14 - r * .72; float d = length(q);
  float size = mix(least, most, m * m * m * m), tw = .72 + .28 * sin(uTime * (1.3 + 3. * r.x) + 40. * r.y);
  // The few brightest ones carry a fine cross of light.
  float cross4 = step(.93, m) * (exp(-abs(q.x) * 90.) * exp(-abs(q.y) * 9.) + exp(-abs(q.y) * 90.) * exp(-abs(q.x) * 9.)) * .75;
  return vec2((smoothstep(size, size * .25, d) * mix(.45, 1., m) + cross4) * tw * step(keep, hash(id + 31.)), r.y);
}
uniform vec3 uMoon;
vec3 stars(vec3 ray, vec3 c, float el, float az){
  vec2 flatSky = vec2(az * cos(el / DEG), el); float high = smoothstep(1., 16., el);
  float band = exp(-pow((el - 34. + az * .32) / 12., 2.)), dusty = fbm(vec2(az - el, el + az * .4) * .11);
  vec2 q = vec2(dot(ray, normalize(cross(uMoon, vec3(0., 1., 0.)))), dot(ray, cross(normalize(cross(uMoon, vec3(0., 1., 0.))), uMoon))) * 15.6;
  float r = length(q) + 9. * step(dot(ray, uMoon), 0.), calm = smoothstep(1., 4.2, r); // the moon outshines what stands near it
  vec2 big = speckle(flatSky * .55, .022, .085, .25), small = speckle(flatSky * 1.7 + 30., .035, .10, .3 - .3 * band), dust = speckle(flatSky * 3.9 + 70., .05, .14, .62 - .5 * band);
  c += vec3(.10, .13, .30) * band * (.25 + .9 * dusty * dusty * 1.6) * high;
  c += mix(vec3(.74, .85, 1.), vec3(1., .88, .74), smoothstep(.55, .95, big.y)) * big.x * high * calm;
  c += mix(vec3(.66, .78, 1.), vec3(1., .92, .84), small.y) * (small.x * .62 + dust.x * .36) * high * calm;
  // Halo: a wide veil, a tight glow and one thin ring, as through sea air.
  c += vec3(.34, .46, .84) * exp(-r * .42) * .72 + vec3(.55, .66, .95) * exp(-r * 1.5) * .9 * step(1., r);
  c += vec3(.30, .38, .62) * exp(-pow((r - 3.1) * 2.1, 2.)) * .22;
  // The face of a full moon: bright limb, soft grey seas and a few pale rays.
  float seas = smoothstep(.46, .66, fbm(q * 1.55 + 3.7) * .8 + .32 * exp(-dot(q - vec2(-.3, .28), q - vec2(-.3, .28)) * 5.) - .12 * length(q)), fine = vnoise(q * 11.);
  vec3 face = mix(vec3(1., .985, .93), vec3(.78, .83, .95), seas * .62 + .06 * fine); face = mix(face, vec3(1., .97, .88), smoothstep(.72, 1., r) * .6);
  return mix(c, face, smoothstep(1.012, .988, r));
}
// The painting covers 240 degrees. Behind the rider it starts over from the other
// edge. Each join follows a ragged brush line, so no cloud mirrors or stops short.
vec4 around(sampler2D map, float az, float shift, float y, vec2 dx, vec2 dy){
  float far = abs(az), side = sign(az), one = az, two = az, w = 0.;
  if (far > 97.) { two = az - side * 210.; w = smoothstep(97., 113., far); }
  // Both halves meet behind the rider, so they must cut the clouds along the same line.
  if (far > 148.) { two = abs(two); one = -two; w = .5 * smoothstep(148., 180., far); if (side < 0.) w = 1. - w; }
  if (w > 0.) w = smoothstep(.487, .513, w + (fbm(vec2(far * .16, y * 9.)) - .47) * (far > 148. ? .5 : .95) * (1. - abs(w * 2. - 1.)));
  vec4 q = textureGrad(map, vec2((one + shift) / ${WIDE}. + .5, y), dx, dy);
  return w > 0. ? mix(q, textureGrad(map, vec2((two + shift) / ${WIDE}. + .5, y), dx, dy), w) : q;
}
void main(){
  vec3 ray = normalize(vRay);
  float el = asin(clamp(ray.y, -1., 1.)) * DEG, az = atan(ray.x, -ray.z) * DEG;
  vec3 c = heaven(ray, el);
  if (uNight > .9 && el > 0.) c = stars(ray, c, el, az);
  vec2 at = vec2((az + uDrift) / ${WIDE}. + .5, (el - ${LOW}.) / ${TOP - LOW}.);
  vec2 dx = dFdx(at), dy = dFdy(at); if (abs(dx.x) > .5) dx.x = 0.; if (abs(dy.x) > .5) dy.x = 0.;
  if (el > ${LOW}. && el < ${TOP}.) { vec4 q = around(uClouds, az, uDrift, at.y, dx, dy); c = c * (1. - q.a) + q.rgb; }
  if (el > -.2 && el < 12.5) { vec4 q = around(uLand, az, 0., (el + .2) / 13., dx, dy * vec2(1., 4.)); c = c * (1. - q.a) + q.rgb; }
  float level = cameraPosition.y;
  if (ray.y < .0008 && level > 0.) {
    float t = level / max(1e-5, -ray.y); vec2 p = cameraPosition.xz + ray.xz * t;
    vec3 sea = uMidSea; float fine = exp(-t * .0016);
    vec2 m = (p - uBounds.xy) / uBounds.z; float ground = -30.;
    if (m.x > 0. && m.y > 0. && m.x < 1. && m.y < 1.) ground = textureLod(uDepths, m, 0.).r;
    // Water colour follows the bed near the coast and the distance further out.
    float shelf = exp(min(0., ground + .8) * .085);
    sea = mix(mix(uDeepSea, uMidSea, smoothstep(900., 9000., t) * .7 + .3 * fbm(p * .006 + 3.)), uShore, shelf);
    // Long swells in flat painted bands.
    vec2 w = p * mat2(.82, .57, -.57, .82);
    float swell = vnoise(vec2(w.x * .026, w.y * .07) + vec2(0., uTime * .11)) * .6 + vnoise(vec2(w.x * .09, w.y * .2) + vec2(uTime * .06, uTime * .27)) * .4;
    sea = mix(sea, mix(sea, uSeaSky, .5), smoothstep(.52, .6, swell) * (.35 + .4 * fine));
    sea *= 1. - .13 * smoothstep(.44, .36, swell) * fine;
    // Sky and cloud light smeared down the water.
    float graze = pow(1. - clamp(-ray.y, 0., 1.), 7.);
    vec4 q = textureLod(uClouds, vec2((az + uDrift + (swell - .5) * 5.) / ${WIDE}. + .5, (min(46., 2.5 - el * 2.4 + (swell - .5) * 8.) - ${LOW}.) / ${TOP - LOW}.), 4.);
    vec3 above = mix(uSeaSky, uLow, .3) * (1. - q.a) + q.rgb;
    sea = mix(sea, above, graze * .5);
    // Sparkles. Broad under the sun, a few everywhere.
    vec2 flatSun = normalize(uMoon.xz + 1e-4); float along = max(0., dot(normalize(ray.xz), flatSun));
    float path = uDisc > .5 ? pow(along, 60.) : .17 + .34 * pow(along, 4.);
    vec2 g = p * .62 / (1. + t * .0045); float spark = vnoise(g * 1.9 + vec2(uTime * .5, -uTime * .6)) * vnoise(g * 2.7 - vec2(uTime * .3, uTime * .8));
    sea = mix(sea, uGlint, smoothstep(.62 - .34 * path, .7 - .3 * path, spark) * clamp(path * 1.5, .0, .95));
    if (uDisc > .5) sea = mix(sea, uHalo, .42 * pow(along, 26.) * smoothstep(.5, 0., -ray.y));
    // Surf rolling in over the shelf.
    if (ground > -9.) {
      float n = fbm(p * .16 + uTime * .05) * 2.6, roll = fract(ground * .17 - uTime * .085 + n * .22);
      float line = smoothstep(.0, .05, roll) * smoothstep(.34, .06, roll) * smoothstep(.3, .62, vnoise(p * .9 + uTime * .2) + .3);
      float wash = smoothstep(-.95, -.15, ground + sin(uTime * .7 + n) * .4 + (vnoise(p * 1.1) - .5) * .8);
      sea = mix(sea, uFoam, clamp(line * smoothstep(-8., -1.2, ground) * .9 + wash, 0., 1.) * .93);
    }
    float mist = smoothstep(700., 22000., t); sea = mix(sea, mix(uLow, uFog, .35), mist * .85);
    c = mix(c, sea, smoothstep(.0008, -.0008, ray.y));
  }
  colour = vec4(c, 1.);
}`;

function pass(renderer, target, fragment, uniforms) {
  const material = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: "precision highp float; in vec3 position; " + flat, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false });
  const mesh = new T.Mesh(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), material);
  mesh.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(mesh, new T.Camera());
  renderer.setRenderTarget(before);
  mesh.geometry.dispose();
  material.dispose();
}

const colours = (map, from) => Object.fromEntries(Object.entries(map).map(([k, hex]) => [k, { value: v3(from[hex]) }]));

/** Paint the clouds and the far coast. Returns two textures. */
function bake(renderer, id, mood, seed, width) {
  const height = Math.round(width / 6), step = new T.Vector2(1 / width, 1 / height);
  const balls = billows(seed, id), count = balls.length / 11, quad = new T.InstancedBufferGeometry();
  quad.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(count * 4), b = new Float32Array(count * 4), c = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = i * 11;
    a.set([balls[o], balls[o + 1], balls[o + 2], balls[o + 3]], i * 4);
    b.set([balls[o + 4], balls[o + 5], balls[o + 6], balls[o + 7]], i * 4);
    c.set([balls[o + 8], balls[o + 9], balls[o + 10]], i * 3);
  }
  quad.setAttribute("ball", new T.InstancedBufferAttribute(a, 4));
  quad.setAttribute("mass", new T.InstancedBufferAttribute(b, 4));
  quad.setAttribute("more", new T.InstancedBufferAttribute(c, 3));
  quad.instanceCount = count;
  const shape = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: "precision highp float; in vec3 position; " + ballVertex, fragmentShader: ballFragment });
  const mesh = new T.Mesh(quad, shape);
  mesh.frustumCulled = false;
  const relief = new T.WebGLRenderTarget(width, height, { count: 2, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
  const was = renderer.getRenderTarget(), auto = renderer.autoClear, colour = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(relief);
  renderer.clear();
  renderer.render(mesh, new T.Camera());
  const options = { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, depthBuffer: false, wrapS: T.MirroredRepeatWrapping };
  const clouds = new T.WebGLRenderTarget(width, height, options);
  const q = mood.cloud;
  pass(renderer, clouds, paintFragment, {
    uRelief: { value: relief.textures[0] }, uFacts: { value: relief.textures[1] }, uStep: { value: step }, uToward: { value: new T.Vector2(q.side, q.lift + 0.25).normalize() }, uMoonAt: { value: new T.Vector3(...(mood.moon ?? [0, 0]), mood.moon ? 1 : 0) },
    uCirrus: { value: mood.cirrus }, uDusk: { value: mood.disc === 1 ? 1 : 0 }, ...colours({ uHot: "hot", uLit: "lit", uMid: "mid", uDim: "shade", uDeep: "deep", uMist: "haze", uEdge: "rim" }, q),
  });
  const land = new T.WebGLRenderTarget(Math.min(4096, width), 256, options);
  pass(renderer, land, landFragment, { uSide: { value: Math.sign(q.side) || 1 }, uSeed: { value: seed * 0.37 }, ...colours({ uFar: "far", uMid: "mid", uNear: "near", uLit: "lit", uMist: "mist" }, mood.land) });
  for (const t of [clouds, land]) t.texture.anisotropy = 4;
  renderer.setRenderTarget(was);
  renderer.setClearColor(colour, alpha);
  renderer.autoClear = auto;
  relief.dispose(); quad.dispose(); shape.dispose();
  return { clouds, land };
}

/** The dome. `depths` is the height of the sea bed, so surf follows the coast. */
export function createSky({ renderer, shared, id, mood, seed, width, depths }) {
  const { clouds, land } = bake(renderer, id, mood, seed, width);
  const s = mood.sea;
  const uniforms = {
    ...shared, uClouds: { value: clouds.texture }, uLand: { value: land.texture }, uDepths: { value: depths.texture }, uBounds: { value: new T.Vector3(depths.x, depths.z, depths.size) },
    uDisc: { value: mood.disc }, uDrift: { value: 0 }, uFine: { value: 1 },
    ...colours({ uZenith: "zenith", uHigh: "high", uMidSky: "mid", uLow: "low", uHalo: "halo" }, mood),
    ...colours({ uDeepSea: "deep", uMidSea: "mid", uShore: "shore", uFoam: "foam", uGlint: "glint", uSeaSky: "sky" }, s),
  };
  const material = new T.ShaderMaterial({ name: "sky and sea", glslVersion: T.GLSL3, vertexShader: domeVertex, fragmentShader: domeFragment, uniforms, side: T.BackSide, depthWrite: false });
  const mesh = new T.Mesh(new T.BoxGeometry(2, 2, 2), material);
  mesh.name = "Sky and sea";
  mesh.frustumCulled = false;
  mesh.renderOrder = 50; // after everything solid, so only the open sky is paid for
  return {
    mesh, uniforms, clouds: clouds.texture,
    update(time) { uniforms.uDrift.value = Math.sin(time * 0.011) * 5; },
    dispose() { clouds.dispose(); land.dispose(); mesh.geometry.dispose(); material.dispose(); },
  };
}
