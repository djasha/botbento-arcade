// Loads the bundled CC0 texture, sky and prop pack once per page.
// Node and the single-file offline edition get small procedural stand-ins.
import * as THREE from "three";
import { artPack, offline } from "../../art.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const COLOR = ["road_diff", "macro_diff", "tunnel_diff", "concrete_diff", "cliff_diff", "masonry_diff", "plaster_diff", "scrub_diff", "paving_diff", "metal_diff"];
const DATA = ["road_nor", "road_rough", "tunnel_nor", "tunnel_rough", "concrete_nor", "concrete_rough", "cliff_nor", "masonry_nor", "masonry_rough", "paving_nor", "paving_rough", "metal_nor", "metal_rough"];
export const PROPS = ["barrier", "tyre", "lantern", "boulder", "crag", "bluff", "buoy", "barrel"];
// Turns the photographed sunset until it sits just right of the main straight.
export const SKY_TURN = .636;

let cache = null, loading = null;

function turned(hdr) {
  const { data, width: w, height: h } = hdr.image, out = new data.constructor(data.length), shift = Math.round(SKY_TURN * w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * w + x) * 4, b = (y * w + (x + shift) % w) * 4;
    for (let c = 0; c < 4; c++) out[a + c] = data[b + c];
  }
  hdr.image.data = out;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  hdr.needsUpdate = true;
  return hdr;
}

// Synchronous access for createGame, after the shell has awaited prepare().
export const apexgtAssets = () => cache;

export function prepareApexgtAssets() {
  if (cache || offline()) return Promise.resolve(cache);
  return loading ??= load().catch(() => null).finally(() => { loading = null; });
}

async function load() {
  const pack = artPack("./apexgt/"), tex = pack.textures;
  const names = [...COLOR, ...DATA, "trees", ...PROPS.flatMap(n => [n + "_diff", n + "_nor", n + "_arm"])];
  const [sky, hdr] = await Promise.all([
    pack.image("tex/sky", false), new HDRLoader().loadAsync(pack.url("tex/twilight.hdr")),
    pack.surfaces(names, ["road_diff", "road_rough", "macro_diff"]),
  ]);
  sky.wrapT = tex.trees.wrapS = tex.trees.wrapT = THREE.ClampToEdgeWrapping;
  sky.generateMipmaps = false;
  sky.minFilter = THREE.LinearFilter;
  pack.details.add(async () => {
    const model = await pack.model("props");
    return () => model.scene.traverse(node => {
      if (!node.isMesh) return;
      const n = node.name, map = tex[n + "_diff"], normalMap = tex[n + "_nor"], arm = tex[n + "_arm"];
      map.flipY = normalMap.flipY = arm.flipY = false;
      pack.props[n] = { geometry: node.geometry, maps: { map, normalMap, roughnessMap: arm, metalnessMap: arm } };
    });
  });
  return cache = { ...pack, tex, sky, trees: tex.trees, hdr: turned(hdr) };
}

// --- Procedural stand-ins --------------------------------------------------
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
export function noise(x, y, wrap = 1e9) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const h = (a, b) => hash(((a % wrap) + wrap) % wrap, ((b % wrap) + wrap) % wrap);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}
export const fbm = (x, y, wrap = 1e9) => noise(x, y, wrap) * .53 + noise(x * 2, y * 2, wrap * 2) * .27 + noise(x * 4, y * 4, wrap * 4) * .13 + noise(x * 8, y * 8, wrap * 8) * .07;

export function dataTexture(n, m, fill, { srgb = false, mips = true } = {}) {
  const data = new Uint8Array(n * m * 4);
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    const c = fill(x, y);
    for (let i = 0; i < 4; i++) data[(y * n + x) * 4 + i] = Math.max(0, Math.min(255, Math.round((c[i] ?? 1) * 255)));
  }
  const t = new THREE.DataTexture(data, n, m);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = mips ? 8 : 1;
  t.needsUpdate = true;
  return t;
}

const TINTS = { road: [.23, .23, .24], macro: [.5, .5, .5], tunnel: [.52, .51, .49], concrete: [.55, .54, .52], cliff: [.50, .46, .41], masonry: [.52, .48, .42], plaster: [.8, .77, .72], scrub: [.27, .29, .18], paving: [.50, .48, .45], metal: [.45, .46, .48] };
export function standIns() {
  const n = 128, tex = {}, f = (x, y) => fbm(x / n * 8, y / n * 8, 8);
  for (const [name, c] of Object.entries(TINTS)) tex[name + "_diff"] = dataTexture(n, n, (x, y) => { const v = .72 + .56 * f(x, y) + .14 * (hash(x, y) - .5); return c.map(k => k * v); }, { srgb: true });
  const nor = dataTexture(n, n, (x, y) => {
    const a = f(x - 1, y) - f(x + 1, y), b = f(x, y - 1) - f(x, y + 1), l = Math.hypot(a * 3, b * 3, 1);
    return [a * 1.5 / l + .5, b * 1.5 / l + .5, .5 / l + .5];
  }), rough = dataTexture(n, n, (x, y) => { const v = .62 + .35 * f(x, y); return [v, v, v]; });
  for (const name of DATA) tex[name] = name.endsWith("nor") ? nor : rough;
  // Same encoding as sky.jpg: more rows near the horizon, compressed radiance.
  const sky = dataTexture(256, 128, (x, y) => {
    const el = 90 * (y / 128) ** 1.35, u = x / 256, d = Math.min(Math.abs(u - .675), 1 - Math.abs(u - .675));
    const low = Math.exp(-el / 9), warm = Math.exp(-d * d * 46), cloud = Math.max(0, fbm(u * 12, el * .22 + 3, 12) - .42) * Math.exp(-el / 40);
    const rgb = [.085 + low * (.34 + 1.5 * warm) + cloud * (.7 + warm * 2), .125 + low * (.20 + .66 * warm) + cloud * (.34 + warm * .8), .30 + low * (.12 + .16 * warm) + cloud * (.36 + warm * .15)];
    return rgb.map(v => { v *= 1.6; return (v / (1 + v)) ** (1 / 2.2); });
  }, { mips: false });
  sky.wrapT = THREE.ClampToEdgeWrapping;
  return { tex, sky };
}
