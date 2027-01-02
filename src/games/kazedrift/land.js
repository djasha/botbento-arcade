import * as T from "three";
import { HALF, random } from "./course.js";
import { raw } from "./shape.js";

// The coast around the road. One height function gives the hill, the slope to
// the sea and the sea bed, so grass, trees, surf and houses all agree.
const STEP = 4, NEAR = 14, CELL = 6;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function createNoise(seed) {
  const rng = random(seed), table = new Float32Array(4096).map(() => rng());
  const at = (x, y) => table[((x & 63) + (y & 63) * 64)];
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

export function createLand(track, mood) {
  const noise = createNoise(track.seed + 3), from = -80, count = Math.floor((track.size - 2 - from) / STEP);
  const road = new Float32Array(count * 6), s = {};
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const d = from + i * STEP;
    track.sample(d, 0, s);
    road.set([s.x, s.y, s.z, s.cos, s.sin, d], i * 6);
    x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z);
  }
  const wall = d => { const k = noise(d * 0.011 + 5, 2.5); return d > 24 && d < track.length - 60 && k > 0.6; };
  /** Height at a signed distance from the road. Positive is the sea side. */
  function profile(side, roadY, d, x, z) {
    const broad = noise(x * 0.017, z * 0.017), fine = noise(x * 0.06 + 9, z * 0.06);
    if (side >= 0) {
      const t = side - 6.3;
      if (t < 0) return roadY - 0.05;
      const drop = (0.78 * t - 0.5 * 7 * (1 - Math.exp(-t / 7))) * (0.82 + 0.42 * broad) + (fine - 0.5) * Math.min(5, t * 0.16);
      let h = roadY - drop;
      if (h < 2.4) h = 2.4 - (2.4 - h) * 0.34;
      return Math.max(-14, h);
    }
    const t = -side - 6.1;
    if (t < 0) return roadY - 0.04 + (wall(d) ? 0 : Math.max(0, -side - 5.4) * 0.1);
    const cap = 10 + 46 * ease(0.3, 0.8, noise(d * 0.0065 + 3, 7.5)) * ease(track.length + 90, track.length - 120, d);
    const rise = (wall(d) ? 1.55 : 0) + 0.66 * t - 0.45 * 5 * (1 - Math.exp(-t / 5));
    return roadY + cap * (1 - Math.exp(-rise / cap)) * (0.8 + 0.45 * broad) + (fine - 0.5) * Math.min(3.4, t * 0.2);
  }
  const near = { h: 0, side: 0, away: 0, d: 0, y: 0 };
  /** Ground anywhere on the map, with the distance to the closest stretch of road. */
  function ground(x, z, out = near) {
    let w = 0, y = 0, side = 0, d = 0, best = Infinity;
    for (let i = 0; i < road.length; i += 6) {
      const dx = x - road[i], dz = z - road[i + 2], q = dx * dx + dz * dz;
      if (q > best * 3 + 260) continue;
      if (q < best) best = q;
      const a = 1 / (q + 5), k = a * a * a * a;
      w += k; y += k * road[i + 1]; d += k * road[i + 5];
      side += k * (dx * road[i + 3] + dz * road[i + 4]);
    }
    const away = Math.sqrt(best), sign = side < 0 ? -1 : 1;
    out.away = away; out.y = y / w; out.d = d / w;
    // Inside a bend the two slopes meet. Keep the true distance, not their mean.
    out.side = sign * Math.max(Math.abs(side / w), away * 0.98);
    out.h = profile(out.side, out.y, out.d, x, z);
    return out;
  }

  const tone = { grass: mood.grass.map(raw), earth: raw(mood.earth), rock: mood.rock.map(raw), sand: mood.night > 0.9 ? [0.42, 0.45, 0.66] : mood.night ? [0.98, 0.78, 0.6] : [0.97, 0.91, 0.74] };
  const mixed = [0, 0, 0], blend = (a, b, t) => { for (let i = 0; i < 3; i++) mixed[i] = a[i] + (b[i] - a[i]) * t; return mixed; };
  function colour(x, y, z, ny, away) {
    const n = noise(x * 0.035 + 20, z * 0.035), m = noise(x * 0.13, z * 0.13 + 30);
    blend(tone.grass[0], tone.grass[1], ease(0.3, 0.62, n * 0.7 + m * 0.3));
    blend(mixed, tone.grass[2], ease(0.52, 0.85, m * 0.6 + n * 0.4) * 0.75);
    const bare = ease(0.8, 0.66, ny + (m - 0.5) * 0.16);
    if (bare > 0) { const rock = tone.rock[0].map((v, i) => v + (tone.rock[1][i] - v) * ease(0.35, 0.65, m)); blend(mixed, rock, bare); }
    if (away < 7.2) blend(mixed, tone.earth, ease(7.1, 6.0, away + (m - 0.5) * 0.9) * 0.5);
    blend(mixed, tone.sand, ease(2.9, 1.9, y + (m - 0.5) * 0.8));
    return mixed;
  }

  // Two meshes in one: a fine ribbon beside the road and a wide grid beyond it.
  const pad = 190, west = x0 - pad, east = x1 + pad, north = z0 - 150, south = z1 + 110;
  const cols = Math.ceil((east - west) / CELL), rows = Math.ceil((south - north) / CELL), heights = new Float32Array((cols + 1) * (rows + 1)), aside = new Float32Array(heights.length);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const g = ground(west + c * CELL, north + r * CELL), k = r * (cols + 1) + c;
    aside[k] = g.away;
    heights[k] = g.h;
  }
  const chunks = [], bandRows = 72;
  for (let band = 0; band * bandRows < rows; band++) {
    const a = band * bandRows, b = Math.min(rows, a + bandRows), p = [], c = [], n = [], ix = [], map = new Int32Array((b - a + 1) * (cols + 1)).fill(-1);
    const H = (r, q) => heights[clamp(r, 0, rows) * (cols + 1) + clamp(q, 0, cols)];
    const vertex = (r, q) => {
      const slot = (r - a) * (cols + 1) + q;
      if (map[slot] >= 0) return map[slot];
      const i = r * (cols + 1) + q, x = west + q * CELL, z = north + r * CELL;
      const nx = H(r, q - 1) - H(r, q + 1), nz = H(r - 1, q) - H(r + 1, q), l = Math.hypot(nx, 2 * CELL, nz);
      const y = heights[i] - 2.6 * ease(NEAR + 1.5, NEAR - 4, aside[i]);
      p.push(x, y, z); n.push(nx / l, (2 * CELL) / l, nz / l); c.push(...colour(x, heights[i], z, (2 * CELL) / l, aside[i]));
      return (map[slot] = p.length / 3 - 1);
    };
    for (let r = a; r < b; r++) for (let q = 0; q < cols; q++) {
      const i = r * (cols + 1) + q;
      if (Math.max(heights[i], heights[i + 1], heights[i + cols + 1], heights[i + cols + 2]) < -1.2) continue;
      if (Math.max(aside[i], aside[i + 1], aside[i + cols + 1], aside[i + cols + 2]) < NEAR - 5) continue;
      const e = vertex(r, q), f = vertex(r, q + 1), g = vertex(r + 1, q), h = vertex(r + 1, q + 1);
      ix.push(e, g, f, f, g, h);
    }
    chunks.push({ p, c, n, ix, a: north + a * CELL, b: north + b * CELL });
  }
  const across = [HALF + 0.35, 5.5, 6.15, 7.1, 8.6, 10.6, NEAR, NEAR + 1.6], e = {}, f = {};
  for (const sign of [-1, 1]) for (let i = 0; i < count - 1; i++) {
    track.sample(from + i * STEP + STEP, 0, e);
    const chunk = chunks[clamp(Math.floor((e.z - north) / (CELL * bandRows)), 0, chunks.length - 1)];
    const base = chunk.p.length / 3, sub = 2;
    for (let j = 0; j <= sub; j++) {
      const d = from + i * STEP + (j / sub) * STEP;
      track.sample(d, 0, e);
      for (let k = 0; k < across.length; k++) {
        const o = across[k] * sign, x = e.x + e.cos * o, z = e.z + e.sin * o, last = k === across.length - 1;
        const at = q => profile(q, e.y, d, e.x + e.cos * q, e.z + e.sin * q);
        let y = k < 5 ? at(o) : ground(x, z, f).h;
        if (last) y -= 1.9;
        const rise = (at(o + 0.5) - at(o - 0.5)), nl = Math.hypot(rise, 1);
        chunk.p.push(x, y, z);
        chunk.n.push((-rise * e.cos) / nl, 1 / nl, (-rise * e.sin) / nl);
        chunk.c.push(...colour(x, y, z, 1 / nl, across[k]));
      }
    }
    const w = across.length;
    for (let j = 0; j < sub; j++) for (let k = 0; k < w - 1; k++) {
      const q = base + j * w + k, r = q + 1, t = q + w, u = t + 1;
      if (sign > 0) chunk.ix.push(q, r, t, r, u, t); else chunk.ix.push(q, t, r, r, t, u);
    }
  }
  const geometries = chunks.filter(c => c.ix.length).map(c => {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(c.p, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(c.n, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(c.c, 3));
    g.setIndex(c.ix);
    g.computeBoundingSphere();
    return g;
  });

  // Sea bed heights for the water shader.
  const size = Math.max(east - west, south - north), N = 384, bed = new Uint16Array(N * N);
  const read = (x, z) => {
    const u = clamp((x - west) / CELL, 0, cols - 0.001), v = clamp((z - north) / CELL, 0, rows - 0.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (cols + 1) + i;
    return (heights[k] * (1 - a) + heights[k + 1] * a) * (1 - b) + (heights[k + cols + 1] * (1 - a) + heights[k + cols + 2] * a) * b;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = west + ((i + 0.5) / N) * size, z = north + ((j + 0.5) / N) * size;
    bed[j * N + i] = T.DataUtils.toHalfFloat(x > east || z > south ? -14 : read(x, z));
  }
  const depths = new T.DataTexture(bed, N, N, T.RedFormat, T.HalfFloatType);
  depths.minFilter = depths.magFilter = T.LinearFilter;
  depths.needsUpdate = true;
  return { geometries, ground, profile, wall, noise, read, colour, depths: { texture: depths, x: west, z: north, size }, bounds: { west, east, north, south }, dispose() { depths.dispose(); geometries.forEach(g => g.dispose()); } };
}
