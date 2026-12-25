// Browser preloader for the bundled Poly Haven files (CC0). Node and the
// offline page cannot fetch, so they get noise-built stand-ins with the same
// names and the rest of the game never has to ask which it received.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, copyTexture, offline } from "../../art.js";
import { prepareGeometry } from "../../geometry.js";
import { installVehicle } from "./vehicle-mesh.js";
import { installCanyon } from "./canyon.js";
import { craftDetail } from "../../pbr-craft.js";

const SETS = ["asphalt", "cliff", "sand", "concrete", "steel", "container", "paint", "rust", "plate"];
let cache = null, loading = null;

export async function prepareIronroadAssets() {
  if (cache || offline()) return cache;
  return loading ??= load().catch(() => null).finally(() => { loading = null; });
}

async function load() {
  const pack = artPack("./ironroad/");
  const gap = matchMedia("(pointer: coarse), (max-width: 760px)").matches ? 1.9 : 1;
  const [props, sky, dome] = await Promise.all([
    pack.model("props"), new HDRLoader().loadAsync(pack.url("tex/sky.hdr")), pack.image("tex/sky"),
    pack.surfaces(SETS.flatMap(s => [s + "_diff", s + "_nor", s + "_rough"]), ["asphalt_diff", "cliff_diff"]),
    prepareGeometry("ironroad", installVehicle),
    prepareGeometry(gap === 1 ? "canyon" : "canyonLow", chunks => installCanyon(gap, chunks)),
  ]);
  dome.wrapT = sky.wrapT = THREE.ClampToEdgeWrapping;
  dome.generateMipmaps = false;
  dome.minFilter = THREE.LinearFilter;
  pack.textures.sky = dome;
  pack.details.add(async () => {
    const detail = await pack.model("detail");
    return () => props.scene.add(...detail.scene.children);
  });
  return cache = { ...pack, sky, props: props.scene };
}

// --- Stand-ins -------------------------------------------------------------

const hash = (x, y, s) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
// Tileable value noise: `cells` lattice points across the image.
function noise(u, v, cells, seed) {
  const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (a, b) => hash(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, seed);
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * sx, low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
  return top + (low - top) * sy;
}
const fbm = (u, v, cells, seed, octaves = 5) => {
  let sum = 0, total = 0;
  for (let o = 0, a = 1; o < octaves; o++, a *= .55) { sum += noise(u, v, cells << o, seed + o) * a; total += a; }
  return sum / total;
};
const look = {
  asphalt: { a: [62, 58, 54], b: [104, 97, 88], cells: 40, bump: .16, rough: [.76, .95] },
  cliff: { a: [104, 52, 30], b: [196, 124, 80], cells: 5, bump: 4.5, rough: [.8, .98], strata: 1 },
  sand: { a: [150, 100, 62], b: [205, 158, 108], cells: 6, bump: 1.4, rough: [.88, 1] },
  concrete: { a: [118, 108, 96], b: [172, 162, 146], cells: 6, bump: 1.2, rough: [.75, .95] },
  steel: { a: [70, 44, 30], b: [138, 92, 62], cells: 7, bump: 1.5, rough: [.45, .9] },
  container: { a: [128, 128, 128], b: [215, 215, 215], cells: 5, bump: 1, rough: [.45, .8], ribs: 8 },
  paint: { a: [120, 110, 98], b: [190, 176, 156], cells: 6, bump: 1, rough: [.4, .85] },
  rust: { a: [82, 36, 18], b: [158, 84, 42], cells: 8, bump: 2, rough: [.75, 1] },
  plate: { a: [92, 86, 80], b: [142, 134, 124], cells: 9, bump: 1, rough: [.35, .7] },
};
const size = typeof document === "undefined" ? 16 : 256;
const built = new Map();
function raster(name) {
  if (built.has(name)) return built.get(name);
  const s = look[name], height = new Float32Array(size * size), diff = new Uint8Array(size * size * 4), nor = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let h = fbm(u, v, s.cells, 11);
    if (s.strata) h = h * .55 + .45 * noise(.5, v + (h - .5) * .06, 32, 5);
    if (s.ribs) h = h * .25 + .75 * Math.min(1, Math.max(0, .5 + 1.6 * Math.cos(u * s.ribs * Math.PI * 2)));
    height[y * size + x] = h;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4, h = height[i];
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * s.bump * 5;
    const dy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * s.bump * 5;
    const l = 1 / Math.hypot(dx, dy, 1), grain = hash(x, y, 3) * .12 - .06;
    for (let c = 0; c < 3; c++) {
      const t = Math.max(0, Math.min(1, (s.ribs ? fbm(u01(x), u01(y), 6, 40) : h) * 1.25 - .12 + grain));
      diff[k + c] = s.a[c] + (s.b[c] - s.a[c]) * t;
      rough[k + c] = 255 * (s.rough[0] + (s.rough[1] - s.rough[0]) * h);
    }
    nor[k] = 127.5 - dx * l * 127; nor[k + 1] = 127.5 - dy * l * 127; nor[k + 2] = 127.5 + l * 127;
    diff[k + 3] = nor[k + 3] = rough[k + 3] = 255;
  }
  const out = { diff, nor, rough };
  built.set(name, out);
  return out;
}
const u01 = n => n / size;
function data(bytes, w, h, color) {
  const t = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// One game's private copies. The stage disposes textures it finds in a scene,
// so nothing cached is ever handed out directly.
export function createSurfaces(anisotropy = 8) {
  const made = new Map();
  const get = name => {
    if (made.has(name)) return made.get(name);
    let t = cache?.textures[name];
    if (t) {
      t = copyTexture(t);
      t.needsUpdate = true;
    } else {
      const [set, kind] = name.split("_");
      if (!look[set]) return null;
      t = data(raster(set)[kind], size, size, kind === "diff");
    }
    t.anisotropy = anisotropy;
    made.set(name, t);
    return t;
  };
  const maps = (set, normal = 1) => ({
    map: get(set + "_diff"), normalMap: get(set + "_nor"), roughnessMap: get(set + "_rough"),
    normalScale: new THREE.Vector2(normal, normal),
  });
  // Packed close-up relief, made in code on every platform.
  const detail = kind => {
    if (!made.has("craft-" + kind)) made.set("craft-" + kind, craftDetail(kind, { anisotropy }));
    return made.get("craft-" + kind);
  };
  // Soft tileable noise: r and g broad, b fine, a puffy smoke.
  const grain = () => {
    if (made.has("noise")) return made.get("noise");
    const n = typeof document === "undefined" ? 16 : 128;
    const key = "noise-bytes";
    if (!built.has(key)) {
      const bytes = new Uint8Array(n * n * 4);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n, v = y / n, k = (y * n + x) * 4;
        bytes[k] = 255 * fbm(u, v, 4, 71, 5);
        bytes[k + 1] = 255 * fbm(u, v, 8, 91, 5);
        bytes[k + 2] = 255 * fbm(u, v, 32, 21, 3);
        bytes[k + 3] = 255 * Math.min(1, Math.max(0, fbm(u, v, 5, 131, 5) * 1.5 - .25));
      }
      built.set(key, bytes);
    }
    const t = data(built.get(key), n, n, false);
    made.set("noise", t);
    return t;
  };
  return {
    get, maps, grain, detail, details: cache?.details, real: Boolean(cache),
    prop: name => cache?.props.getObjectByName(name) ?? null,
    sky: () => cache?.sky ?? null,
    dispose() { for (const t of made.values()) t.dispose(); made.clear(); },
  };
}
