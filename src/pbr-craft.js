// Shared material craft for the arcade's 3D cabinets: procedural maps, shader
// hooks, water, a planar mirror, cloth and an HDR finish. It needs three and
// nothing else, fetches nothing, and runs in Node and in the offline pages.
// The reasoning and per-style recipes live in docs/AAA-12-PILLAR-VISUAL-STANDARD.md.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

// Starting points, not rules. A game reads the family nearest its art and tunes
// from there. Rim is [strength, exponent]; threshold and ceiling are linear HDR.
export const CRAFT_STYLES = {
  gritty: { bump: 1.15, cavity: 1, rough: [.42, .97], rim: [1.1, 3.2], rimTint: 0xffb070, bloom: { strength: .30, radius: .58, threshold: 1.25, knee: .5, ceiling: 4 }, exposure: .8 },
  twilight: { bump: .9, cavity: .85, rough: [.12, .8], rim: [1.4, 3.6], rimTint: 0x9fc4ff, bloom: { strength: .36, radius: .66, threshold: 1.05, knee: .35, ceiling: 6 }, exposure: 1 },
  storybook: { bump: .4, cavity: .55, rough: [.55, .95], rim: [.7, 2.4], rimTint: 0xffe2c0, bloom: { strength: .20, radius: .75, threshold: 1.35, knee: .6, ceiling: 3 }, exposure: 1.05 },
};

// --- Pillars 1-4: tileable noise, normal, roughness and cavity maps ----------

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};

// Fractal value noise in 0..1 that repeats at the edges. `cells` may be a pair,
// which stretches the grain: [2, 24] gives horizontal strata.
export function noiseField(size, { cells = 4, octaves = 5, gain = .55, seed = 1 } = {}) {
  const [cx, cy] = [cells].flat().length > 1 ? cells : [cells, cells];
  const out = new Float32Array(size * size);
  let total = 0;
  for (let o = 0, amp = 1; o < octaves; o++, amp *= gain) {
    const w = cx << o, h = cy << o;
    // Finer than the pixels is only static, so it would alias.
    if (o && Math.max(w, h) > size / 2) break;
    total += amp;
    const lattice = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) lattice[j * w + i] = hash(i, j, seed + o * 17);
    for (let y = 0; y < size; y++) {
      const v = y / size * h, j = v | 0, fy = v - j, sy = fy * fy * (3 - 2 * fy), top = j * w, low = (j + 1) % h * w;
      for (let x = 0; x < size; x++) {
        const u = x / size * w, i = u | 0, fx = u - i, sx = fx * fx * (3 - 2 * fx), n = (i + 1) % w;
        const a = lattice[top + i] + (lattice[top + n] - lattice[top + i]) * sx, b = lattice[low + i] + (lattice[low + n] - lattice[low + i]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Distance to the nearest cell wall, 0 on the wall: cracks, mud plates, gravel.
export function crackField(size, { cells = 5, seed = 1, warp } = {}) {
  const out = new Float32Array(size * size), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { px[j * cells + i] = hash(i, j, seed); py[j * cells + i] = hash(i, j, seed + 5); }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, bend = warp ? (warp[k] - .5) * 1.5 : 0;
    const u = (x / size * cells + bend + cells) % cells, v = (y / size * cells - bend + cells) % cells, i = u | 0, j = v | 0;
    let first = 9, second = 9;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const c = (j + b + cells) % cells * cells + (i + a + cells) % cells, d = Math.hypot(i + a + px[c] - u, j + b + py[c] - v);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    out[k] = clamp(second - first);
  }
  return out;
}

// Each recipe returns a height function plus how the surface answers light.
// rough runs from the hollows to the peaks; metal fades where `worn` is high.
const RECIPES = {
  rock(n) {
    const body = noiseField(n, { cells: 4, seed: 11 }), bed = noiseField(n, { cells: [1, 14], octaves: 3, seed: 23 });
    const crack = crackField(n, { cells: 5, seed: 7, warp: body }), fine = noiseField(n, { cells: 28, octaves: 3, seed: 5 });
    return { bump: 5, rough: [.98, .78], tone: [0x6e3a22, 0xc58a5c], at: k => body[k] * .46 + bed[k] * .34 + fine[k] * .20 - .34 * (1 - smooth(0, .09, crack[k])) };
  },
  sand(n) {
    const body = noiseField(n, { cells: 3, seed: 31 }), fine = noiseField(n, { cells: 40, octaves: 3, seed: 3 });
    return { bump: 2.4, rough: [.99, .90], tone: [0x9a693f, 0xd8ab78], at: (k, u, v) => .5 + .20 * Math.sin((v * 11 + (body[k] - .5) * 3) * TAU) * smooth(.3, .6, body[k]) + (body[k] - .5) * .5 + (fine[k] - .5) * .34 };
  },
  asphalt(n) {
    const stone = crackField(n, { cells: Math.min(48, n >> 2), seed: 9 }), body = noiseField(n, { cells: 6, seed: 13 }), crack = crackField(n, { cells: 3, seed: 2, warp: body });
    return { bump: 2.2, rough: [.98, .72], tone: [0x2c2927, 0x6d665e], at: k => .30 + .42 * smooth(0, .5, stone[k]) + (body[k] - .5) * .4 - .5 * (1 - smooth(0, .018, crack[k])) };
  },
  // Rolled steel: long scratches over a faint grain, so highlights streak.
  steel(n) {
    const brush = noiseField(n, { cells: [2, Math.min(96, n >> 2)], octaves: 2, seed: 17 }), body = noiseField(n, { cells: 5, seed: 19 });
    return { bump: .8, metal: 1, rough: [.52, .20], tone: [0x77736d, 0xb9b4ac], at: k => .5 + (brush[k] - .5) * .5 + (body[k] - .5) * .4 };
  },
  // Pressed plate: seams, a rivet every quarter panel, dents and scuffs.
  panel(n) {
    const brush = noiseField(n, { cells: [3, Math.min(64, n >> 2)], octaves: 2, seed: 27 }), dent = noiseField(n, { cells: 4, octaves: 3, seed: 29 });
    return {
      bump: 2, metal: 1, rough: [.62, .30], tone: [0x6c6862, 0xaaa59c],
      at(k, u, v) {
        const edge = Math.min(Math.abs(u - .5), .5 - Math.abs(u - .5), Math.abs(v - .5), .5 - Math.abs(v - .5));
        const fold = t => Math.abs((t * 8 + .5) % 1 - .5) / 8, nail = Math.min(Math.hypot(fold(u), Math.abs(Math.abs(v - .5) - .04)), Math.hypot(fold(v), Math.abs(Math.abs(u - .5) - .04)));
        return .5 + (dent[k] - .5) * .5 + (brush[k] - .5) * .14 - .42 * (1 - smooth(.004, .012, edge)) + .26 * (1 - smooth(.006, .013, nail));
      },
    };
  },
  rust(n) {
    const scale = noiseField(n, { cells: 7, seed: 37 }), pit = noiseField(n, { cells: 22, octaves: 3, seed: 41 });
    return { bump: 3, metal: .5, rough: [1, .70], tone: [0x4a1f0f, 0xa85a2b], at: k => scale[k] * .7 + .3 * pit[k] - .4 * smooth(.56, .74, pit[k]) };
  },
  // Plain weave over loose folds.
  cloth(n) {
    const fold = noiseField(n, { cells: [3, 2], octaves: 3, seed: 43 }), slub = noiseField(n, { cells: [40, 6], octaves: 2, seed: 47 }), threads = Math.max(8, n >> 3);
    return { bump: 1.6, rough: [1, .84], tone: [0x8f8a82, 0xd9d3c8], at: (k, u, v) => .5 + (fold[k] - .5) * .9 + .11 * Math.sin(u * threads * TAU) * Math.sin(v * threads * TAU) + (slub[k] - .5) * .18 };
  },
  wood(n) {
    const grain = noiseField(n, { cells: [2, 20], octaves: 4, seed: 53 }), body = noiseField(n, { cells: 3, seed: 59 });
    return { bump: 1.6, rough: [.92, .62], tone: [0x5a3a22, 0xb98a5a], at: (k, u, v) => { const plank = v * 4 % 1; return grain[k] * .6 + .2 + .2 * Math.sin((v * 5 + (body[k] - .5) * 1.6) * TAU) - .5 * (1 - smooth(.016, .056, Math.min(plank, 1 - plank))); } };
  },
  // Broad trowel strokes for painted, storybook walls.
  plaster(n) {
    const stroke = noiseField(n, { cells: [3, 6], octaves: 3, seed: 61 }), body = noiseField(n, { cells: 3, octaves: 3, seed: 67 });
    return { bump: 1, rough: [.95, .80], tone: [0xcabfae, 0xf2eadb], at: k => stroke[k] * .55 + body[k] * .45 };
  },
  snow(n) {
    const drift = noiseField(n, { cells: 2, octaves: 4, seed: 71 }), grain = noiseField(n, { cells: Math.min(64, n >> 2), octaves: 1, seed: 73 });
    return { bump: 1.4, rough: [.94, .56], tone: [0xb9cbe0, 0xf7fbff], at: k => drift[k] * .85 + grain[k] * .15 };
  },
  // Wind chop for moving water. Two copies slide over each other.
  water(n) {
    const swell = noiseField(n, { cells: 5, octaves: 4, gain: .62, seed: 79 });
    return { bump: 3.2, rough: [.08, .02], tone: [0x1e4a4a, 0x5f8f88], at: k => 1 - Math.abs(swell[k] * 2 - 1) };
  },
};
export const CRAFT_KINDS = Object.keys(RECIPES);

const baked = new Map(), node = typeof document === "undefined";

// Bytes are kept for the session; textures belong to whoever asked for them.
export function craftBytes(kind, size = node ? 32 : 256) {
  const key = kind + size;
  if (baked.has(key)) return baked.get(key);
  if (!RECIPES[kind]) throw new Error(`Unknown surface "${kind}". Use one of: ${CRAFT_KINDS.join(", ")}`);
  const recipe = RECIPES[kind](size), height = new Float32Array(size * size), count = size * size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = clamp(recipe.at(y * size + x, x / size, y / size));
  // A hollow is lower than its neighbourhood. A wrapped box blur finds that.
  const reach = Math.max(1, size >> 5), blur = new Float32Array(count), pass = new Float32Array(count);
  for (const [from, to, stepX, stepY] of [[height, pass, 1, 0], [pass, blur, 0, 1]]) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let q = -reach; q <= reach; q++) sum += from[(y + q * stepY + size) % size * size + (x + q * stepX + size) % size];
    to[y * size + x] = sum / (reach * 2 + 1);
  }
  const color = new Uint8Array(count * 4), normal = new Uint8Array(count * 4), orm = new Uint8Array(count * 4), detail = new Uint8Array(count * 4);
  const rgb = recipe.tone.map(c => [c >> 16, c >> 8 & 255, c & 255]), slope = recipe.bump * size / 128;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4, h = height[i];
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * slope;
    const dy = (height[(y + 1) % size * size + x] - height[(y + size - 1) % size * size + x]) * slope;
    const l = 1 / Math.hypot(dx, dy, 1), cavity = clamp(1 - Math.max(0, blur[i] - h) * 3.4, .25), rough = recipe.rough[0] + (recipe.rough[1] - recipe.rough[0]) * h;
    normal[k] = detail[k] = 127.5 - dx * l * 127;
    normal[k + 1] = detail[k + 1] = 127.5 - dy * l * 127;
    normal[k + 2] = 127.5 + l * 127;
    // glTF order: occlusion, roughness, metalness.
    orm[k] = detail[k + 2] = cavity * 255;
    orm[k + 1] = detail[k + 3] = rough * 255;
    orm[k + 2] = (recipe.metal ?? 0) * 255 * (recipe.metal < 1 ? smooth(.35, .7, h) : 1);
    for (let c = 0; c < 3; c++) color[k + c] = (rgb[0][c] + (rgb[1][c] - rgb[0][c]) * h) * (.72 + .28 * cavity);
    color[k + 3] = normal[k + 3] = orm[k + 3] = 255;
  }
  const out = { size, metal: recipe.metal ?? 0, height, color, normal, orm, detail };
  baked.set(key, out);
  return out;
}

function texture(bytes, size, srgb, { repeat = 1, anisotropy = 4 }) {
  const t = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.repeat.set(...[repeat, repeat].flat().slice(0, 2));
  t.needsUpdate = true;
  return t;
}

// A full PBR set to spread into a MeshStandardMaterial. Occlusion, roughness
// and metalness share one texture. Pass `color: false` to keep a flat tint, and
// metalness: 1 with steel, panel and rust, whose map says where metal shows.
export function craftMaps(kind, { size, bump = 1, color = true, ...options } = {}) {
  const b = craftBytes(kind, size), orm = texture(b.orm, b.size, false, options);
  return {
    ...(color ? { map: texture(b.color, b.size, true, options) } : {}),
    normalMap: texture(b.normal, b.size, false, options), normalScale: new THREE.Vector2(bump, bump),
    roughnessMap: orm, aoMap: orm, ...(b.metal ? { metalnessMap: orm } : {}),
  };
}
// One fetch for close-up detail: normal.xy, cavity, roughness.
export const craftDetail = (kind, { size, ...options } = {}) => { const b = craftBytes(kind, size); return texture(b.detail, b.size, false, options); };
export function disposeMaps(maps) { for (const t of new Set(Object.values(maps))) if (t?.isTexture) t.dispose(); }

// --- Shader hooks ------------------------------------------------------------
// Hooks stack. Each one keeps the patch and the cache key that came before it.
// Material.clone() drops them, so clone first and hook second.

const warned = new Set();
export function inject(source, token, code, before = false) {
  if (source.includes(token)) return source.replace(token, () => before ? code + "\n" + token : token + "\n" + code);
  if (!warned.has(token)) { warned.add(token); console.warn(`pbr-craft: this shader has no ${token}, so one effect is off.`); }
  return source;
}
export function hook(material, key, patch) {
  const first = material.onBeforeCompile, own = Object.hasOwn(material, "customProgramCacheKey") ? material.customProgramCacheKey : null, base = own ? null : first.toString();
  material.onBeforeCompile = function (shader, renderer) { first.call(this, shader, renderer); patch(shader); };
  material.customProgramCacheKey = function () { return (own ? own.call(this) : base) + "|" + key; };
  return material;
}
const vec3 = c => c?.isColor || c?.isVector3 ? c : new THREE.Color(c);
const uniform = v => v && typeof v === "object" && "value" in v ? v : { value: v };
// How much of the last directional light reaches this pixel, shadows included.
const LIT = `float craftLit = 1.;
  #if NUM_DIR_LIGHTS > 0
    craftLit = saturate(dot(directLight.color, vec3(1.))/max(dot(directionalLights[NUM_DIR_LIGHTS-1].color, vec3(1.)), 1e-4));
  #endif`;

// Pillar 9. A thin bright edge on the side that faces the sun, in shadow or not
// as the shadow map says. `mask` is GLSL for baked light, `cool` the far side.
// Set `shadowed: false` when `sun` is a sky glow and not the shadow-casting light.
export function rimLight(material, { sun, tint = 0xffc890, cool = 0x000000, strength = 1, power = 3, mask = "1.", shadowed = true } = {}) {
  const uniforms = { uRimSun: uniform(sun ?? new THREE.Vector3(0, 1, 0)), uRimTint: uniform(vec3(tint)), uRimCool: uniform(vec3(cool)), uRim: uniform(new THREE.Vector2(strength, power)) };
  return hook(material, "rim" + mask + shadowed, shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = inject(inject(shader.fragmentShader, "#include <common>", "uniform vec3 uRimSun, uRimTint, uRimCool; uniform vec2 uRim;"), "#include <opaque_fragment>", `{ ${shadowed ? LIT : "float craftLit = 1.;"}
      float edge = pow(1.-saturate(dot(normal, normalize(vViewPosition))), uRim.y);
      float toSun = dot(normal, normalize((viewMatrix*vec4(uRimSun, 0.)).xyz));
      vec3 glow = uRimTint*smoothstep(-.12, .55, toSun)*(.15+.85*craftLit) + uRimCool*smoothstep(.25, -.6, toSun);
      outgoingLight += glow*edge*uRim.x*(.30+.70*sqrt(max(diffuseColor.rgb, 0.)))*(${mask}); }`, true);
  });
}

// Pillar 6. Thin things lit from behind: cloth, leaves, paper, snow lips, wax.
// `thin` is how much passes through, `mask` can thicken seams and poles.
export function translucent(material, { sun, tint = 0xff6a3a, thin = .6, spread = 6, mask = "1." } = {}) {
  const uniforms = { uSssSun: uniform(sun ?? new THREE.Vector3(0, 1, 0)), uSssTint: uniform(vec3(tint)), uSss: uniform(new THREE.Vector2(thin, spread)) };
  return hook(material, "sss" + mask, shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = inject(inject(shader.fragmentShader, "#include <common>", "uniform vec3 uSssSun, uSssTint; uniform vec2 uSss;"), "#include <lights_fragment_end>", `{ vec3 L = normalize((viewMatrix*vec4(uSssSun, 0.)).xyz), V = normalize(vViewPosition);
      // The shadow map calls the far side of a sheet dark, so it has no say here.
      float behind = smoothstep(-.25, 1., -dot(normal, L)), through = pow(saturate(dot(-V, normalize(L + normal*.25))), uSss.y);
      vec3 beam = vec3(3.);
      #if NUM_DIR_LIGHTS > 0
        beam = directionalLights[NUM_DIR_LIGHTS-1].color;
      #endif
      reflectedLight.directDiffuse += beam*RECIPROCAL_PI*uSssTint*sqrt(max(diffuseColor.rgb, 0.))*(behind*.75 + through*1.6)*uSss.x*(${mask}); }`);
  });
}

// Pillar 11. A lamp is never one flat colour. The part that faces you runs hot
// and white, the edge keeps its hue, and `prism` cuts the lens into cells.
export function hotCore(material, { white = .35, prism = 0 } = {}) {
  return hook(material, "core" + [white, prism], shader => {
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>", "varying vec2 vLens;"), "#include <begin_vertex>", "vLens = uv;");
    shader.fragmentShader = inject(inject(shader.fragmentShader, "#include <common>", "varying vec2 vLens;"), "#include <emissivemap_fragment>", `{ float face = saturate(dot(normal, normalize(vViewPosition)));
      ${prism ? `vec2 cell = fract(vLens*${prism.toFixed(1)})-.5; float glass = 1.-smoothstep(.10, .55, length(cell)), fine = saturate(1.-fwidth(vLens.x*${prism.toFixed(1)})*1.4); face *= mix(.72, .35+.9*glass, fine);` : ""}
      float peak = max(totalEmissiveRadiance.r, max(totalEmissiveRadiance.g, totalEmissiveRadiance.b));
      totalEmissiveRadiance = totalEmissiveRadiance*(.30+.95*face*face) + peak*${white.toFixed(2)}*pow(face, 5.)*vec3(1., .82, .62); }`);
  });
}

// Pillars 2-4 up close: one packed fetch bends the normal, breaks up roughness
// and darkens hollows. `project` supplies vertex coordinates for UV-less
// batches and `uv` can reshape the interpolated coordinates per fragment.
export function surfaceDetail(material, { map, scale = 1, bump = 1, cavity = 1, rough = 1, uv = "vCraftUv", offset = "", project = "uv" } = {}) {
  const uniforms = { uDetail: uniform(map), uDetailMix: uniform(new THREE.Vector4(scale, bump, cavity, rough)) };
  return hook(material, "detail" + uv + offset + project, shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>", "varying vec2 vCraftUv;"), "#include <begin_vertex>", "vCraftUv = " + project + ";");
    let f = inject(shader.fragmentShader, "#include <common>", `varying vec2 vCraftUv; uniform sampler2D uDetail; uniform vec4 uDetailMix; vec4 gDetail; vec2 gDetailUv;
      vec3 craftBend(vec3 n, vec3 eye, vec2 at, vec2 d){ vec3 q0 = dFdx(eye), q1 = dFdy(eye), a = cross(q1, n), b = cross(n, q0); vec2 s0 = dFdx(at), s1 = dFdy(at);
        vec3 T = a*s0.x + b*s1.x, B = a*s0.y + b*s1.y; float m = max(dot(T,T), dot(B,B)); return m > 0. ? normalize(n + (T*d.x + B*d.y)*inversesqrt(m)) : n; }`);
    f = inject(f, "#include <clipping_planes_fragment>", `gDetailUv = (${uv})*uDetailMix.x${offset}; gDetail = texture2D(uDetail, gDetailUv);`);
    f = inject(f, "#include <roughnessmap_fragment>", "roughnessFactor = clamp(roughnessFactor*mix(1., .45+.95*gDetail.a, uDetailMix.w), .035, 1.);");
    f = inject(f, "#include <normal_fragment_maps>", "normal = craftBend(normal, -vViewPosition, gDetailUv, (gDetail.xy*2.-1.)*uDetailMix.y*(gl_FrontFacing ? 1. : -1.));");
    shader.fragmentShader = inject(f, "#include <aomap_fragment>", "{ float hollow = mix(1., gDetail.b, uDetailMix.z); reflectedLight.indirectDiffuse *= hollow; reflectedLight.indirectSpecular *= hollow; reflectedLight.directDiffuse *= mix(1., hollow, .35); }");
  });
}

// --- Cloth -------------------------------------------------------------------

// A flag in the xy plane. The hoist is x = 0 and the ragged edge is x = width.
// Holes and tatters are cut from the mesh, so shadows show them too.
export function bannerGeometry({ width = 2.4, height = 1.2, across = 18, down = 10, tatter = .3, taper = 0, seed = 1 } = {}) {
  const pos = [], uv = [], normal = [], index = [];
  for (let j = 0; j <= down; j++) {
    const v = j / down, torn = 1 - tatter * (.25 * hash(j >> 1, 3, seed) + .75 * hash(j, 7, seed) ** 2);
    for (let i = 0; i <= across; i++) {
      const u = i / across, x = u * (u > .5 ? 1 + (torn - 1) * (u - .5) * 2 : 1);
      pos.push(x * width, (v - .5) * height * (1 - taper * x), 0); uv.push(x, v); normal.push(0, 0, 1);
    }
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const u = i / across, k = j * (across + 1) + i;
    if (tatter && u > .35 && hash(i, j, seed + 91) < tatter * .22 * u) continue;
    index.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  // Waves reach past the flat sheet, and culling must know.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(width / 2, 0, 0), Math.hypot(width, height) * .5 + width * .3);
  return g;
}
// Runs a travelling wave down the sheet and bends its normals to match.
export function windBlown(material, { time, amount = .2, length = 1.6, speed = 6 } = {}) {
  const uniforms = { uFlagTime: uniform(time ?? 0), uFlag: uniform(new THREE.Vector3(amount, length, speed)) };
  return hook(material, "wind", shader => {
    Object.assign(shader.uniforms, uniforms);
    const wave = `float phase = 0.;
      #ifdef USE_INSTANCING
        phase = instanceMatrix[3].x*.7 + instanceMatrix[3].z*1.3;
      #endif
      float k = 6.2832/uFlag.y, t = uFlagTime*uFlag.z, a = position.x*k - t + phase + position.y*.9, b = position.x*k*2.3 - t*1.7 + phase*2. - position.y*1.7, hold = smoothstep(0., .6, uv.x);`;
    let v = inject(shader.vertexShader, "#include <common>", "uniform float uFlagTime; uniform vec3 uFlag;");
    if (v.includes("#include <beginnormal_vertex>") && !v.includes("vHighPrecisionZW")) v = inject(v, "#include <beginnormal_vertex>", `{ ${wave} float dx = uFlag.x*hold*k*(cos(a) + .7*cos(b)), dy = uFlag.x*hold*(.9*cos(a) - .5*cos(b)); objectNormal = normalize(vec3(-dx, -dy, 1.)); }`);
    shader.vertexShader = inject(v, "#include <begin_vertex>", `{ ${wave} transformed.z += uFlag.x*hold*(sin(a) + .3*sin(b)); transformed.y -= uFlag.x*.6*uv.x*uv.x*(1.+.4*sin(t*.31+phase)); }`);
  });
}
// The shadow has to flap with the cloth. Hang this on mesh.customDepthMaterial.
export const windDepth = options => windBlown(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), options);

// --- Pillar 5: contact ---------------------------------------------------------

// The dark a low sun cannot make: a soft patch under the body and a tight one
// under every point that touches the ground. `feet` are [x, z, half x, half z].
export function createContactShadow({ width, length, soft = .8, strength = .8, feet = [], grip = .9, color = 0x040303, lift = 0 } = {}) {
  const at = feet.slice(0, 8).map(f => new THREE.Vector4(...f));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, defines: { FEET: at.length },
    uniforms: { uBody: { value: new THREE.Vector4(width / 2, length / 2, soft, strength) }, uFeet: { value: at }, uGrip: { value: grip }, uTone: { value: new THREE.Color(color) }, uLift: { value: lift } },
    // `lift` metres towards the eye keeps the sheet above cambered ground without moving it on screen.
    vertexShader: "varying vec2 v; uniform float uLift; void main(){ v = position.xz; vec4 p = modelViewMatrix*vec4(position, 1.); p.xyz *= 1.-uLift/max(length(p.xyz), uLift*2.+.01); gl_Position = projectionMatrix*p; }",
    fragmentShader: `varying vec2 v; uniform vec4 uBody; uniform float uGrip; uniform vec3 uTone;
      #if FEET > 0
        uniform vec4 uFeet[FEET];
      #endif
      void main(){ float a = 1.-smoothstep(0., uBody.z, length(max(abs(v)-uBody.xy+uBody.z*.35, 0.))); a *= a*uBody.w; float open = 1.-a;
        #if FEET > 0
          for (int i = 0; i < FEET; i++) { float d = length(max(abs(v-uFeet[i].xy)-uFeet[i].zw, 0.)); open *= 1.-uGrip*exp(-d*d*42.); }
        #endif
        gl_FragColor = vec4(uTone, 1.-open); }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width + soft * 2, length + soft * 2).rotateX(-Math.PI / 2), material);
  mesh.name = "Contact shadow";
  mesh.renderOrder = 1;
  return mesh;
}

// --- Pillars 7 and 8: water, caustics and a mirror ------------------------------

// Bright threads of focused light, about 0 to 1. `p` is in metres.
export const CAUSTICS = /* glsl */ `
float craftCaustics(vec2 p, float t){
  vec2 q = mod(p*.9, 6.2831853) - 250., i = q; float c = 1.;
  for (int n = 1; n < 5; n++) { float s = t*(1. - 3.5/float(n));
    i = q + vec2(cos(s-i.x) + sin(s+i.y), sin(s-i.y) + cos(s+i.x));
    c += 1./length(vec2(q.x*.005/sin(i.x+s), q.y*.005/cos(i.y+s))); }
  c = 1.17 - pow(c/5., 1.4); return min(pow(abs(c), 8.), 1.6);
}`;

// Clear shallow water over a lit bed. Geometry carries `depth` in metres.
// `sky` is GLSL that defines `vec3 craftSky(vec3 dir)`; `air` defines
// `vec3 craftAir(vec3 color, vec3 at)` and may be left out.
export function createWaterMaterial({ uniforms = {}, waves, sky, air = "vec3 craftAir(vec3 c, vec3 at){ return c; }", sun, time, light = 0xffe0b8, bed = 0x9a6a44, deep = 0x1d4a48, clarity = .9, chop = .35, scale = .11, gloss = 1, flow = [.05, .02], mirror } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, defines: mirror ? { MIRROR: 1 } : {},
    uniforms: {
      ...uniforms, uWaves: uniform(waves), uWaterSun: uniform(sun), uWaterTime: uniform(time ?? 0), uLight: uniform(vec3(light)), uBed: uniform(vec3(bed)), uDeep: uniform(vec3(deep)),
      uWater: uniform(new THREE.Vector4(clarity, chop, scale, gloss)), uFlow: uniform(new THREE.Vector2(...flow)), ...(mirror ? mirror.uniforms : {}),
    },
    vertexShader: "attribute float depth; varying float vDepth; varying vec3 vAt; void main(){ vDepth = depth; vec4 w = modelMatrix*vec4(position, 1.); vAt = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }",
    fragmentShader: /* glsl */ `varying float vDepth; varying vec3 vAt; uniform sampler2D uWaves; uniform vec3 uWaterSun, uLight, uBed, uDeep; uniform vec4 uWater; uniform vec2 uFlow; uniform float uWaterTime;
      ${mirror ? MIRROR : ""} ${CAUSTICS} ${sky} ${air}
      void main(){ if (vDepth <= 0.) discard;
        float t = uWaterTime; vec3 ray = vAt-cameraPosition; float far = length(ray); vec3 V = -ray/far;
        vec2 a = texture2D(uWaves, vAt.xz*uWater.z + uFlow*t).xy, b = texture2D(uWaves, vAt.zx*uWater.z*.43 - uFlow.yx*t*.8).xy;
        // Chop fades with distance, where it is smaller than a pixel.
        vec3 n = normalize(vec3((a+b-1.)*uWater.y/(1.+far*.006), 1.).xzy);
        // Unresolved chop tips some facets toward the eye, so far water shines more.
        float fresnel = min(1., (.02 + .98*pow(1.-max(dot(n, V), 0.), 5.))*uWater.w);
        float slant = vDepth/max(V.y, .18); vec3 pass = exp(-slant*vec3(1.05, .42, .36)/uWater.x);
        float net = craftCaustics(vAt.xz + n.xz*.6, t*.7)*exp(-vDepth*.5)/(1.+far*.004);
        vec3 body = mix(uDeep, uBed*(.75+.5*a.x), pass)*uLight*(.55 + 1.5*net);
        vec3 R = reflect(-V, n); R.y = abs(R.y);
        vec3 sheen = craftSky(R);
        #ifdef MIRROR
          vec4 seen = craftMirror(vAt, n.xz*.05); sheen = mix(sheen, seen.rgb, seen.a);
        #endif
        vec3 c = mix(body, sheen, fresnel) + uLight*(pow(max(dot(R, uWaterSun), 0.), 700.)*26. + pow(max(dot(R, uWaterSun), 0.), 60.)*.5);
        c += uLight*.35*smoothstep(.22, .05, vDepth + (b.x-.5)*.25);
        gl_FragColor = vec4(craftAir(c, vAt), smoothstep(0., .16, vDepth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// Samples the mirror. Alpha is 0 off the edge of the picture and before the
// first frame, so callers can always mix over an analytic sky.
export const MIRROR = /* glsl */ `
uniform sampler2D uMirror; uniform mat4 uMirrorView; uniform float uMirrorOn;
vec4 craftMirror(vec3 at, vec2 bend){
  vec4 p = uMirrorView*vec4(at, 1.); vec2 u = p.xy/p.w + bend; vec2 e = smoothstep(vec2(0.), vec2(.04), u)*smoothstep(vec2(0.), vec2(.04), 1.-u);
  return vec4(max(texture2D(uMirror, clamp(u, .001, .999)).rgb, 0.), uMirrorOn*e.x*e.y);
}`;

// Draws the scene again from under a level surface. It costs a second pass, so
// keep `scale` low, hide what nobody will miss, and offer it on high quality only.
export function createMirror(renderer, scene, camera, { level = 0, scale = .4, hide = [], bias = .02, every = 1 } = {}) {
  if (!renderer?.isWebGLRenderer) return null;
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType });
  const eye = new THREE.PerspectiveCamera(), flip = new THREE.Matrix4(), left = new THREE.Matrix4().makeScale(-1, 1, 1), size = new THREE.Vector2();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), hidden = [];
  const uniforms = { uMirror: { value: target.texture }, uMirrorView: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 } };
  eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
  let frames = 0;
  const mirror = {
    uniforms, target, level,
    render() {
      // Shadow maps exist only after the first real frame. A skipped frame keeps
      // the last image and the view it was drawn from, so still things stay put.
      if (!frames++ || frames % every) return false;
      renderer.getDrawingBufferSize(size).multiplyScalar(scale).floor().max(q.set(1, 1, 0, 0));
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      camera.updateMatrixWorld();
      if (camera.matrixWorld.elements[13] <= mirror.level + bias) { uniforms.uMirrorOn.value = 0; return false; }
      flip.makeScale(1, -1, 1).setPosition(0, mirror.level * 2, 0);
      eye.matrixWorld.multiplyMatrices(flip, camera.matrixWorld).multiply(left);
      eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      eye.near = camera.near; eye.far = camera.far;
      const e = eye.projectionMatrix.copy(camera.projectionMatrix).elements;
      e[8] *= -1; e[12] *= -1;
      uniforms.uMirrorView.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      // Tilt the near plane onto the surface (Lengyel) so nothing below shows.
      plane.normal.set(0, 1, 0); plane.constant = -mirror.level + bias;
      plane.applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      for (const o of hide) if (o?.visible) { o.visible = false; hidden.push(o); }
      const previous = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      uniforms.uMirrorOn.value = 0;
      try { renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye); uniforms.uMirrorOn.value = 1; }
      finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.autoUpdate = shadows;
        for (const o of hidden) o.visible = true;
        hidden.length = 0;
      }
      return true;
    },
    dispose() { target.dispose(); uniforms.uMirrorOn.value = 0; },
  };
  return mirror;
}

// --- Pillars 11 and 12: HDR bloom and ACES ---------------------------------------

// Film response for the whole canvas. Call the result to put things back.
export function useFilmic(renderer, exposure = 1) {
  if (!renderer) return () => {};
  const { toneMapping, toneMappingExposure } = renderer;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  return () => Object.assign(renderer, { toneMapping, toneMappingExposure });
}

export const SCREEN = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

// MSAA scene -> `before` passes -> bloom on true HDR light only -> `grade` ->
// ACES. `prepare` runs first each frame, which is the place to draw a mirror.
// Returns null without WebGL, and the caller draws the scene directly.
export function createHdrFinish(renderer, scene, camera, { high = true, samples = 2, strength = .3, radius = .6, threshold = 1.1, knee = .3, ceiling = 4, scale = .6, prepare, before = [], grade } = {}) {
  if (!renderer?.isWebGLRenderer || typeof window === "undefined") return null;
  let composer, target, bloom;
  function dispose() {
    for (const pass of composer?.passes ?? before) pass.dispose?.();
    // UnrealBloomPass releases its blur and blend materials but omits the threshold shader.
    bloom?.materialHighPassFilter.dispose();
    if (composer) composer.dispose(); // Owns both the supplied target and its twin.
    else target?.dispose();
  }
  try {
    const size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
    target = new THREE.WebGLRenderTarget(Math.max(1, size.x * ratio | 0), Math.max(1, size.y * ratio | 0), { type: THREE.HalfFloatType, samples: high ? samples : 0 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    for (const pass of before) composer.addPass(pass);
    bloom = new UnrealBloomPass(size.clone(), strength, radius, threshold);
    bloom.highPassUniforms.smoothWidth.value = knee;
    // One bad pixel, or a mirror glint a thousand times white, must not fog the frame.
    bloom.materialHighPassFilter.fragmentShader = inject(bloom.materialHighPassFilter.fragmentShader, "vec4 texel = texture2D( tDiffuse, vUv );",
      `{ float peak = max(texel.r, max(texel.g, texel.b)); texel.rgb = peak >= 0. && peak < 1e6 ? max(texel.rgb, 0.)*min(1., ${ceiling.toFixed(2)}/max(peak, 1e-4)) : vec3(0.); }`);
    composer.addPass(bloom);
    const film = grade ? new ShaderPass(grade) : null;
    if (film) composer.addPass(film);
    composer.addPass(new OutputPass());
    const draw = () => { prepare?.(); composer.render(); };
    draw.bloom = bloom;
    draw.uniforms = film?.uniforms;
    draw.resize = (w, h, dpr) => {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      bloom.setSize(w * dpr * scale, h * dpr * scale);
      if (film?.uniforms.uAspect) film.uniforms.uAspect.value = w / h;
    };
    draw.dispose = dispose;
    draw.resize(size.x, size.y, ratio);
    return draw;
  } catch (error) {
    console.info("Drawing without the film finish.", error?.message ?? "");
    dispose();
    return null;
  }
}
