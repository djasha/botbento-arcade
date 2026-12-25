// Every texture in the race, made in code. Node gets tiny ones, so the tests
// and the offline page never touch the network.
import * as THREE from "three";
import { craftDetail, crackField, noiseField } from "../../pbr-craft.js";

const node = typeof document === "undefined", kept = new Map();
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// r and g drift slowly, b is grain, a is puffy smoke.
function grainBytes(n) {
  const r = noiseField(n, { cells: 4, seed: 71 }), g = noiseField(n, { cells: 8, seed: 91 }), b = noiseField(n, { cells: node ? 8 : 32, octaves: 3, seed: 21 }), a = noiseField(n, { cells: 5, seed: 131 });
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { out[i * 4] = r[i] * 255; out[i * 4 + 1] = g[i] * 255; out[i * 4 + 2] = b[i] * 255; out[i * 4 + 3] = clamp(a[i] * 1.6 - .3) * 255; }
  return out;
}
// Packed like craftDetail: normal.xy, cavity, height. Flood mud dries into
// curled plates, and the bed of the wash is a layer of rounded pebbles.
function reliefBytes(n, bump, at) {
  const h = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
  for (let i = 0; i < h.length; i++) h[i] = clamp(at(i));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * bump, dy = (h[(y + 1) % n * n + x] - h[(y + n - 1) % n * n + x]) * bump, l = 1 / Math.hypot(dx, dy, 1);
    out[i * 4] = 127.5 - dx * l * 127; out[i * 4 + 1] = 127.5 - dy * l * 127; out[i * 4 + 2] = 255 * (.35 + .65 * smooth(.05, .45, h[i])); out[i * 4 + 3] = 255 * h[i];
  }
  return out;
}
const recipes = {
  grain: [128, n => grainBytes(n)],
  mud: [256, n => {
    const body = noiseField(n, { cells: 4, seed: 5 }), big = crackField(n, { cells: 6, seed: 3, warp: body }), small = crackField(n, { cells: 15, seed: 8, warp: body }), fine = noiseField(n, { cells: node ? 8 : 30, octaves: 2, seed: 4 });
    return reliefBytes(n, 3.2 * n / 256, i => .62 * smooth(0, .10, big[i]) + .16 * smooth(0, .12, small[i]) + .12 * body[i] + .10 * fine[i] + .10 * smooth(.3, .05, big[i]));
  }],
  // Bedded sandstone: uneven courses, upright joints that come and go, flaking.
  cliff: [256, n => {
    const body = noiseField(n, { cells: 4, seed: 11 }), fine = noiseField(n, { cells: node ? 8 : 26, octaves: 3, seed: 5 }), sway = noiseField(n, { cells: 3, octaves: 3, seed: 19 }), fade = noiseField(n, { cells: 6, octaves: 2, seed: 29 }), lamina = noiseField(n, { cells: [2, node ? 8 : 44], octaves: 2, seed: 37 });
    const beds = [0, .09, .15, .27, .33, .47, .54, .60, .74, .83, .89, 1], joint = (b, q) => { const x = Math.imul(b * 73 + q * 151 + 7, 0x45d9f3b); return ((x ^ (x >>> 15)) >>> 0) % 1000 / 1000; };
    return reliefBytes(n, 5.5 * n / 256, i => {
      const u = i % n / n, v = ((i / n | 0) / n + (sway[i] - .5) * .075 + 1) % 1, b = beds.findIndex((_, k) => v < beds[k + 1]), low = v - beds[b], high = beds[b + 1] - v, tall = beds[b + 1] - beds[b], count = 2 + b % 3;
      let split = 1;
      for (let q = 0; q < count; q++) { const x = (q + joint(b, q) * .8) / count, gap = Math.abs(((u - x + (sway[i] - .5) * .16 + (body[i] - .5) * .14) % 1 + 1.5) % 1 - .5); if (joint(b, q + 20) > .45) split = Math.min(split, smooth(0, .008 + .02 * joint(b, q + 9), gap)); }
      const shelf = smooth(0, .22 * tall, low) * smooth(0, .10 * tall, high), lost = smooth(.48, .62, fade[i]), step = joint(b, 40);
      return .30 + .24 * step + .42 * (body[i] - .35) + .22 * (fine[i] - .5) + .18 * (lamina[i] - .5) + .20 * shelf * (.4 + .8 * body[i]) - .30 * (1 - split) * lost;
    });
  }],
  pebble: [256, n => {
    const big = crackField(n, { cells: 9, seed: 21 }), small = crackField(n, { cells: 23, seed: 33 }), tone = noiseField(n, { cells: 9, octaves: 3, seed: 12 });
    return reliefBytes(n, 4.5 * n / 256, i => { const b = Math.sqrt(smooth(.02, .75, big[i])) * (tone[i] > .47 ? 1 : .35); return Math.max(b, Math.sqrt(smooth(.02, .8, small[i])) * .5) * (.8 + .4 * tone[i]); });
  }],
};

export function createSurfaces(anisotropy = 8) {
  const made = new Map();
  const keep = (key, build) => { if (!made.has(key)) made.set(key, build()); return made.get(key); };
  const own = name => keep(name, () => {
    const n = node ? 16 : recipes[name][0];
    if (!kept.has(name)) kept.set(name, recipes[name][1](n));
    const t = new THREE.DataTexture(kept.get(name), n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  });
  return {
    grain: () => own("grain"), mud: () => own("mud"), pebble: () => own("pebble"), cliff: () => own("cliff"),
    detail: kind => keep("craft-" + kind, () => craftDetail(kind, { anisotropy })),
    dispose() { for (const t of made.values()) t.dispose(); made.clear(); },
  };
}
