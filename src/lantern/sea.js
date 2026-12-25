import * as T from "three";

const PALETTES = [
  // 0: Midnight Jade Sea — sapphire to deep ink with jade caustics and antique gold
  {
    deep: 0x040b18,
    mid: 0x092444,
    shallow: 0x0e545a,
    caustic: 0x4ae8c4,
    streak: 0x267d9e,
    foam: 0xa9ebe0,
    sparkle: 0xffd584,
    accent: 0xf7b955,
    petal: 0xffd584,
    lightDir: [-0.42, 0.74, -0.52],
    petalWeight: 0.0,
    dawnWeight: 0.0,
    causticBoost: 1.05,
    lanternGlow: 0.85,
  },
  // 1: Blushbloom Garden (hero) — turquoise lagoon to deep blue with soft pink reflected petals
  {
    deep: 0x0b2a58,
    mid: 0x0f6e8e,
    shallow: 0x16b6b8,
    caustic: 0xbafff6,
    streak: 0x8ce8ec,
    foam: 0xf6fbfd,
    sparkle: 0xfff0c8,
    accent: 0xffb3cc,
    petal: 0xffb8d0,
    lightDir: [0.4, 0.78, -0.48],
    petalWeight: 0.55,
    dawnWeight: 0.0,
    causticBoost: 1.15,
    lanternGlow: 0.65,
  },
  // 2: Copper Dawn — glowing sunrise over a dusky teal bay with copper light
  {
    deep: 0x0b1f29,
    mid: 0x1b4653,
    shallow: 0x3a6f72,
    caustic: 0xf2b179,
    streak: 0xe98952,
    foam: 0xf8d9c0,
    sparkle: 0xffc478,
    accent: 0xff9254,
    petal: 0xffa66b,
    lightDir: [0.54, 0.56, -0.63],
    petalWeight: 0.0,
    dawnWeight: 1.0,
    causticBoost: 1.0,
    lanternGlow: 0.9,
  },
];

const WATER_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
uniform float uReduced;

varying vec3 vWorldPos;
varying vec3 vViewDir;

float sdRoundBox2D(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  float halfSize = uSize * 0.5;
  float edgeDist = max(sdRoundBox2D(worldPos.xz, vec2(halfSize + 0.2), 0.35), 0.0);

  // Subtle vertical swell away from the island perimeter so shoreline never clips
  float swellMask = smoothstep(0.4, 3.2, edgeDist) * mix(1.0, 0.15, uReduced);
  float t = uTime * 0.75;
  float heave =
    sin(worldPos.x * 0.42 + worldPos.z * 0.24 + t) * 0.018 +
    cos(worldPos.x * 0.26 - worldPos.z * 0.46 - t * 0.82) * 0.014;
  worldPos.y += heave * swellMask;

  vWorldPos = worldPos.xyz;

  // Orthographic camera ray (+Z axis of view space in world coordinates),
  // blended slightly with world-space angle for painterly glint sweep.
  vec3 orthoView = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
  vec3 localView = normalize(cameraPosition - worldPos.xyz);
  vViewDir = normalize(mix(orthoView, localView, 0.22));

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uCompletion;
uniform float uSize;
uniform float uHigh;
uniform float uReduced;
uniform float uPetalWeight;
uniform float uDawnWeight;
uniform float uCausticBoost;
uniform float uLanternGlow;

uniform vec3 uDeepColor;
uniform vec3 uMidColor;
uniform vec3 uShallowColor;
uniform vec3 uCausticColor;
uniform vec3 uStreakColor;
uniform vec3 uFoamColor;
uniform vec3 uSparkleColor;
uniform vec3 uAccentColor;
uniform vec3 uLightDir;

varying vec3 vWorldPos;
varying vec3 vViewDir;

// Sin-free hash for artifact-free mobile GPU noise
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = vnoise(p) * 0.62;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  v += vnoise(m * p * 2.07 + vec2(1.7, 3.1)) * 0.38;
  return v;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// Handmade 3-octave trigonometric interference caustic network (bounded, zero loops)
float causticNet(vec2 p, float t) {
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  vec2 uv = p;
  float acc = 0.0;

  uv = rot * uv * 1.12 + vec2(t * 0.21, -t * 0.15);
  acc += abs(sin(uv.x + cos(uv.y * 1.05 + t * 0.18)));

  uv = rot * uv * 1.24 + vec2(-t * 0.17, t * 0.23);
  acc += abs(sin(uv.x - sin(uv.y * 0.96 - t * 0.21)));

  uv = rot * uv * 1.21 + vec2(t * 0.14, t * 0.19);
  acc += abs(sin(uv.x + cos(uv.y * 1.08 + t * 0.12)));

  float ridge = clamp(1.0 - acc * 0.3333, 0.0, 1.0);
  return ridge * ridge * ridge;
}

// Analytical multi-wave ripple normal + crest height
vec3 waveSurface(vec2 p, float t, out float crest) {
  vec2 d = vec2(0.0);
  float h = 0.0;

  // Wave 1: primary gentle swell
  vec2 k1 = vec2(0.62, 0.34);
  float ph1 = dot(p, k1) + t * 0.95;
  h += sin(ph1) * 0.045;
  d += k1 * cos(ph1) * 0.045;

  // Wave 2: cross-swell
  vec2 k2 = vec2(-0.44, 0.72);
  float ph2 = dot(p, k2) - t * 0.78;
  h += sin(ph2) * 0.036;
  d += k2 * cos(ph2) * 0.036;

  // Wave 3: medium tactile ripples
  vec2 k3 = vec2(1.28, -0.92);
  float ph3 = dot(p, k3) + t * 1.32;
  h += sin(ph3) * 0.022;
  d += k3 * cos(ph3) * 0.022;

  // Wave 4: fine capillary ripples (scaled by quality)
  vec2 k4 = vec2(-1.85, -1.42);
  float ph4 = dot(p, k4) + t * 1.75;
  float a4 = mix(0.008, 0.015, uHigh);
  h += sin(ph4) * a4;
  d += k4 * cos(ph4) * a4;

  // Gentle organic warp from low-freq noise
  float w = (vnoise(p * 0.45 + vec2(t * 0.08, -t * 0.06)) - 0.5) * 0.06;
  d += vec2(w, -w * 0.8);

  crest = h;
  return normalize(vec3(-d.x, 1.0, -d.y));
}

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;
  float halfSize = uSize * 0.5;
  float radialDist = length(p);

  // Organic square-island shoreline SDF (board is [-size/2, size/2])
  float shoreWobble =
    0.065 * sin(p.x * 2.0 + p.y * 1.35) +
    0.042 * cos(p.x * 3.1 - p.y * 2.6) +
    (vnoise(p * 1.6) - 0.5) * 0.08;
  float rawDist = sdRoundBox(p, vec2(halfSize + 0.16), 0.36) + shoreWobble;
  float shoreDist = max(rawDist, 0.0);

  // Depth zones: luminous shallow shelf -> vibrant mid lagoon -> deep velvety sea
  float shallow = exp(-shoreDist * 0.50);
  float midLagoon = exp(-shoreDist * 0.135);
  float farVignette = 1.0 - smoothstep(11.0, 38.0, radialDist);

  // Subtle bathymetry ripple on the shallow shelf floor
  float shelfFloor = fbm2(p * 0.48 + vec2(0.4, -0.7));
  vec3 waterCol = mix(uDeepColor, uMidColor, midLagoon * (0.72 + 0.28 * farVignette));
  waterCol = mix(waterCol, uShallowColor, pow(shallow, 1.12) * (0.82 + 0.24 * shelfFloor));

  // Analytical wave normal & crest
  float crest = 0.0;
  vec3 N = waveSurface(p, t, crest);
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);
  vec3 H = normalize(L + V);

  // Handmade dual-layer refracted caustics
  vec2 refracted = p + N.xz * (0.85 + 0.35 * shallow);
  float cA = causticNet(refracted * 0.78, t * 0.58);
  float cB = causticNet(refracted * 1.18 + vec2(4.3, -2.7), -t * 0.44);
  float caustics = (cA * 0.58 + cB * 0.42 + cA * cB * 1.35);
  float causticMask = (0.16 + 0.92 * shallow) * (0.35 + 0.65 * farVignette);
  float completionLift = 1.0 + 0.28 * uCompletion;
  waterCol += uCausticColor * caustics * causticMask * 0.46 * uCausticBoost * completionLift;

  // Subtle rippled light modulation across wave crests
  float ndotl = max(dot(N, L), 0.0);
  float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 3.6);
  waterCol *= 0.88 + 0.20 * ndotl + crest * 0.9;
  waterCol += uStreakColor * fresnel * (0.28 + 0.22 * midLagoon);

  // Luminous water streaks aligned with primary light axis
  vec2 lAxis = normalize(L.xz + vec2(0.0001));
  vec2 lPerp = vec2(-lAxis.y, lAxis.x);
  vec2 streakUV = vec2(dot(p, lPerp) * 0.95, dot(p, lAxis) * 0.22);
  float streakNoise = fbm2(streakUV + N.xz * 1.4 + vec2(0.0, -t * 0.22));
  float streakBands = smoothstep(0.56, 0.86, streakNoise) * (0.45 + 0.55 * max(dot(N, H), 0.0));
  waterCol += uStreakColor * streakBands * (0.18 + 0.24 * farVignette);

  // Copper Dawn: glowing sunrise reflection path across the dusky teal bay
  if (uDawnWeight > 0.01) {
    float sunCorridor = exp(-abs(dot(p, lPerp) - 0.6) * 0.16) * smoothstep(-10.0, 14.0, dot(p, lAxis));
    float dawnShimmer = smoothstep(0.32, 0.88, fbm2(vec2(dot(p, lPerp) * 1.6, dot(p, lAxis) * 0.55 - t * 0.35) + N.xz * 2.2));
    float dawnGlow = sunCorridor * (0.35 + 0.65 * dawnShimmer) * (0.75 + 0.35 * uCompletion);
    waterCol += mix(uStreakColor, uAccentColor, 0.62) * dawnGlow * 0.52 * uDawnWeight;
  }

  // Blushbloom Garden: soft pink reflected blossom canopy & petals on the turquoise lagoon
  if (uPetalWeight > 0.01) {
    float canopyBand = exp(-abs(shoreDist - 1.55) * 0.52) * smoothstep(0.05, 0.45, shoreDist);
    vec2 petalUV = p * 0.92 + N.xz * 1.25 + vec2(t * 0.09, -t * 0.06);
    float petalDapple = smoothstep(0.54, 0.84, fbm2(petalUV));
    float petalGlint = smoothstep(0.68, 0.92, vnoise(p * 2.9 + N.xz * 2.1 - vec2(t * 0.16, t * 0.11)));
    float blossomMix = (canopyBand * (0.28 + 0.72 * petalDapple) * 0.42 + petalGlint * midLagoon * 0.22) * uPetalWeight;
    waterCol = mix(waterCol, uAccentColor, clamp(blossomMix, 0.0, 0.48));
  }

  // Warm lantern light pools shimmering around the four board edges & corners
  float edgeGlowBand = exp(-shoreDist * 0.95) * smoothstep(0.0, 0.25, shoreDist);
  vec2 radDir = p / max(radialDist, 0.0001);
  float cos2a = radDir.x * radDir.x - radDir.y * radDir.y;
  float cornerPulse = 0.55 - 0.45 * (2.0 * cos2a * cos2a - 1.0);
  float lanternRipple = 0.55 + 0.45 * sin(dot(p + N.xz * 1.8, vec2(2.4, -2.1)) + t * 1.1);
  float lanternStrength = edgeGlowBand * (0.55 + 0.45 * cornerPulse) * lanternRipple;
  waterCol += uAccentColor * lanternStrength * uLanternGlow * (0.22 + 0.34 * uCompletion);

  // Subtle ambient-occlusion contact shadow hugging the island rim
  float shadowSide = 0.75 + 0.25 * clamp(-dot(normalize(p + vec2(0.0001)), lAxis), -1.0, 1.0);
  float contactShadow = 1.0 - 0.40 * exp(-shoreDist * 4.2) * shadowSide;
  waterCol *= contactShadow;

  // Handmade edge foam & concentric shoreline ripples around the central square island
  float foamNoise = fbm2(p * 2.5 + vec2(t * 0.16, -t * 0.12));
  float foamLace = vnoise(p * 6.4 - vec2(t * 0.24, t * 0.18) + N.xz * 1.5);
  float collar = 1.0 - smoothstep(0.02, 0.36, shoreDist - (foamNoise - 0.42) * 0.24);
  collar *= smoothstep(0.22, 0.68, foamNoise * 0.65 + foamLace * 0.55);

  // Delicate expanding shore wavelets
  float wavePhase = fract(shoreDist * 0.72 - t * 0.24);
  float waveRing = smoothstep(0.0, 0.14, wavePhase) * (1.0 - smoothstep(0.14, 0.34, wavePhase));
  float ringFade = exp(-shoreDist * 0.78) * smoothstep(0.08, 0.34, shoreDist);
  float ringBreak = smoothstep(0.30, 0.76, foamNoise);
  float shoreRipples = waveRing * ringFade * ringBreak * 0.58;

  float totalFoam = clamp(collar * 0.88 + shoreRipples, 0.0, 0.92);
  waterCol = mix(waterCol, uFoamColor, totalFoam);

  // Golden light reflections & crisp anti-aliased sparkles
  float ndoth = max(dot(N, H), 0.0001);
  float specBroad = pow(ndoth, 38.0);
  waterCol += uSparkleColor * specBroad * (0.065 + 0.095 * uCompletion) * (0.45 + 0.55 * farVignette);

  // Micro-facet sparkling glints on ripple crests (faded at far range for clean mobile AA)
  float specSharp = pow(ndoth, 110.0);
  float twinkleRate = mix(1.0, 0.12, uReduced);
  float g1 = vnoise(p * 5.2 + N.xz * 4.5 + vec2(t * 0.45 * twinkleRate, -t * 0.32 * twinkleRate));
  float g2 = vnoise(p * 8.4 - N.xz * 3.8 - vec2(t * 0.38 * twinkleRate, t * 0.51 * twinkleRate));
  float sparkleMask = smoothstep(0.76, 0.96, g1 * 0.55 + g2 * 0.55);
  float sparkleRange = (1.0 - smoothstep(5.5, 22.0, radialDist)) * smoothstep(0.12, 0.6, shoreDist);
  float sparkleBoost = mix(0.65, 1.0, uHigh) * (0.75 + 0.45 * uCompletion);
  float glint = (specSharp * 1.45 + sparkleMask * (0.28 + specBroad * 1.8)) * sparkleRange * sparkleBoost;
  waterCol *= vec3(0.59,0.83,0.91);
  waterCol += uSparkleColor * glint * 0.46;
  // Concentrate refracted light on the shallow shelf. The far lagoon
  // picks up the colour of the sky behind the garden.
  waterCol += uCausticColor * (cA * cB) * shallow * 0.52 * uHigh;
  float haze = smoothstep(0.48, 1.8, -p.y / uSize);
  waterCol = mix(waterCol, mix(uMidColor, uAccentColor, 0.23), haze * 0.26);

  gl_FragColor = vec4(waterCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const GLINT_VERTEX = /* glsl */ `
attribute vec3 aSeed;
attribute float aSize;
attribute float aKind;

uniform float uTime;
uniform float uCompletion;
uniform float uSize;
uniform float uReduced;

varying float vAlpha;
varying float vKind;
varying float vRot;

void main() {
  float motion = mix(1.0, 0.08, uReduced);
  float t = uTime * motion;

  vec3 pos = position;
  // Gentle orbital/current drift on the water surface
  float phase = aSeed.x * 6.2831853;
  pos.x += sin(t * (0.28 + aSeed.y * 0.22) + phase) * (0.22 + aSeed.z * 0.25);
  pos.z += cos(t * (0.24 + aSeed.z * 0.20) + phase * 1.3) * (0.22 + aSeed.y * 0.25);

  // Keep strictly outside the central island footprint
  float minEdge = uSize * 0.5 + 0.55;
  if (abs(pos.x) < minEdge && abs(pos.z) < minEdge) {
    vec2 dir = normalize(pos.xz + vec2(0.001, 0.002));
    pos.xz = dir * (minEdge * 1.38);
  }

  float twinkle = 0.5 + 0.5 * sin(t * (1.6 + aSeed.y * 2.1) + phase * 2.0);
  float sparkleAlpha = pow(max(twinkle, 0.0001), 2.2) * (0.55 + 0.45 * uCompletion);
  float petalAlpha = 0.62 + 0.28 * twinkle;

  vAlpha = mix(sparkleAlpha, petalAlpha, aKind);
  vKind = aKind;
  vRot = phase + t * (0.25 + aSeed.z * 0.35);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  gl_PointSize = aSize * mix(0.85 + 0.35 * twinkle, 1.0, aKind);
}
`;

const GLINT_FRAGMENT = /* glsl */ `
uniform vec3 uSparkleColor;
uniform vec3 uPetalColor;

varying float vAlpha;
varying float vKind;
varying float vRot;

void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vRot);
  float s = sin(vRot);
  vec2 p = mat2(c, -s, s, c) * uv;

  // Kind 0: crisp 4-point golden water sparkle
  float core = exp(-dot(p, p) * 7.5);
  float rayX = exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
  float rayY = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6);
  float star = clamp(core + (rayX + rayY) * 0.65, 0.0, 1.0);

  // Kind 1: soft reflected blush petal silhouette
  vec2 pp = p * vec2(1.05, 1.45);
  pp.y += 0.12 * pp.x * pp.x;
  float petalDist = length(pp);
  float petal = 1.0 - smoothstep(0.28, 0.82, petalDist);
  float petalCore = 1.0 - smoothstep(0.0, 0.55, petalDist);

  float shape = mix(star, petal, vKind);
  if (shape < 0.02) discard;

  vec3 col = mix(uSparkleColor * 1.15, mix(uPetalColor, vec3(1.0, 0.94, 0.96), petalCore * 0.45), vKind);
  gl_FragColor = vec4(col, shape * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sea(root, options = {}) {
  const { size = 5, world = 0, reduced = false, high = true } = options;

  const boardSize = Number.isFinite(size) ? size : 5;
  const worldIdx =
    ((Math.floor(Number(world) || 0) % PALETTES.length) + PALETTES.length) %
    PALETTES.length;
  const pal = PALETTES[worldIdx];
  const isReduced = Boolean(reduced);
  const isHigh = Boolean(high);

  const seaGroup = new T.Group();
  seaGroup.name = "lantern-sea";

  // Primary water plane: y = -0.55, extends +/- 40 (80x80)
  const segments = isHigh ? 32 : 16;
  const planeGeo = new T.PlaneGeometry(80, 80, segments, segments);
  planeGeo.rotateX(-Math.PI / 2);

  const lightVec = new T.Vector3(...pal.lightDir).normalize();

  const waterUniforms = {
    uTime: { value: 0 },
    uCompletion: { value: 0 },
    uSize: { value: boardSize },
    uHigh: { value: isHigh ? 1.0 : 0.0 },
    uReduced: { value: isReduced ? 1.0 : 0.0 },
    uPetalWeight: { value: pal.petalWeight },
    uDawnWeight: { value: pal.dawnWeight },
    uCausticBoost: { value: pal.causticBoost },
    uLanternGlow: { value: pal.lanternGlow },
    uDeepColor: { value: new T.Color(pal.deep) },
    uMidColor: { value: new T.Color(pal.mid) },
    uShallowColor: { value: new T.Color(pal.shallow) },
    uCausticColor: { value: new T.Color(pal.caustic) },
    uStreakColor: { value: new T.Color(pal.streak) },
    uFoamColor: { value: new T.Color(pal.foam) },
    uSparkleColor: { value: new T.Color(pal.sparkle) },
    uAccentColor: { value: new T.Color(pal.accent) },
    uLightDir: { value: lightVec },
  };

  const waterMat = new T.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: waterUniforms,
    depthWrite: true,
    depthTest: true,
  });

  const waterMesh = new T.Mesh(planeGeo, waterMat);
  waterMesh.name = "lantern-sea-surface";
  waterMesh.position.y = -0.55;
  waterMesh.frustumCulled = false;
  seaGroup.add(waterMesh);

  // Surface glints & world-specific reflected petal motes outside the island
  const glintCount = isHigh ? 88 : 44;
  const positions = new Float32Array(glintCount * 3);
  const seeds = new Float32Array(glintCount * 3);
  const sizes = new Float32Array(glintCount);
  const kinds = new Float32Array(glintCount);

  const rand = mulberry32(1337 + worldIdx * 97 + Math.round(boardSize * 13));
  const half = boardSize * 0.5;
  const minClearance = half + 0.68;

  for (let i = 0; i < glintCount; i++) {
    let x = 0;
    let z = 0;
    for (let attempt = 0; attempt < 16; attempt++) {
      const angle = rand() * Math.PI * 2;
      // Bias density closer to the island lagoon where the camera frames the diorama
      const radius = minClearance + Math.pow(rand(), 1.45) * 11.5;
      x = Math.cos(angle) * radius;
      z = Math.sin(angle) * radius;
      if (Math.abs(x) > minClearance || Math.abs(z) > minClearance) break;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = -0.525;
    positions[i * 3 + 2] = z;

    seeds[i * 3] = rand();
    seeds[i * 3 + 1] = rand();
    seeds[i * 3 + 2] = rand();

    const isPetal = pal.petalWeight > 0.5 && rand() < 0.46;
    kinds[i] = isPetal ? 1.0 : 0.0;
    sizes[i] = isPetal
      ? isHigh
        ? 9.0 + rand() * 7.5
        : 7.5 + rand() * 5.5
      : isHigh
        ? 7.5 + rand() * 8.5
        : 6.5 + rand() * 6.5;
  }

  const glintGeo = new T.BufferGeometry();
  glintGeo.setAttribute("position", new T.BufferAttribute(positions, 3));
  glintGeo.setAttribute("aSeed", new T.BufferAttribute(seeds, 3));
  glintGeo.setAttribute("aSize", new T.BufferAttribute(sizes, 1));
  glintGeo.setAttribute("aKind", new T.BufferAttribute(kinds, 1));

  const glintUniforms = {
    uTime: { value: 0 },
    uCompletion: { value: 0 },
    uSize: { value: boardSize },
    uReduced: { value: isReduced ? 1.0 : 0.0 },
    uSparkleColor: { value: new T.Color(pal.sparkle) },
    uPetalColor: { value: new T.Color(pal.petal) },
  };

  const glintMat = new T.ShaderMaterial({
    vertexShader: GLINT_VERTEX,
    fragmentShader: GLINT_FRAGMENT,
    uniforms: glintUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });

  const glintPoints = new T.Points(glintGeo, glintMat);
  glintPoints.name = "lantern-sea-glints";
  glintPoints.frustumCulled = false;
  seaGroup.add(glintPoints);

  if (root && typeof root.add === "function") {
    root.add(seaGroup);
  }

  return function tick(timeInSeconds, completion0to1) {
    const safeTime = Number.isFinite(timeInSeconds) ? timeInSeconds : 0;
    const safeComp = Number.isFinite(completion0to1)
      ? Math.min(1, Math.max(0, completion0to1))
      : 0;

    const animTime = isReduced ? safeTime * 0.06 : safeTime;
    waterUniforms.uTime.value = animTime;
    waterUniforms.uCompletion.value = safeComp;
    glintUniforms.uTime.value = safeTime;
    glintUniforms.uCompletion.value = safeComp;
  };
}
