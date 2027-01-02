import * as T from "three";
import { HALF, random } from "./course.js";
import { Clay, join, raw } from "./shape.js";

// The coast around the road. One height function gives the hill, the slope to
// the sea and the sea bed, so grass, trees, surf and houses all agree.
const STEP = 4, NEAR = 14, CELL = 6, ROWS = 8;
export const FAR = 240;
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
  const here = { h: 0, side: 0, away: 0, d: 0, y: 0 };
  /** Ground anywhere on the map, with the distance to the closest stretch of road. */
  function ground(x, z, out = here) {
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

  // Two surfaces in one: a fine ribbon beside the road and a wide grid beyond it. The
  // grid keeps its 6 m cells where the ground is close or broken and joins them into
  // 12, 24 and 48 m ones where a rider could not tell. Both come twice, the second
  // time for stretches more than `FAR` metres ahead.
  const pad = 190, west = x0 - pad, east = x1 + pad, north = z0 - 150, south = z1 + 110;
  const cols = Math.ceil((east - west) / CELL / 8) * 8, rows = Math.ceil((south - north) / CELL / ROWS) * ROWS, wide = cols + 1, heights = new Float32Array(wide * (rows + 1)), aside = new Float32Array(heights.length), level = new Float32Array(heights.length);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const g = ground(west + c * CELL, north + r * CELL), k = r * wide + c;
    aside[k] = g.away;
    heights[k] = g.h;
    level[k] = g.h - 2.6 * ease(NEAR + 1.5, NEAR - 4, g.away); // tucked under the ribbon
  }
  const bands = rows / ROWS, H = (r, q) => heights[clamp(r, 0, rows) * wide + clamp(q, 0, cols)];
  const shown = (r, q) => { const i = r * wide + q; return Math.max(heights[i], heights[i + 1], heights[i + wide], heights[i + wide + 1]) >= -1.2 && Math.max(aside[i], aside[i + 1], aside[i + wide], aside[i + wide + 1]) >= NEAR - 5; };
  /** Would one flat square of `n` cells pass for the ground it covers? */
  function smooth(r, q, n, back) {
    let close = Infinity;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) close = Math.min(close, aside[(r + j) * wide + q + i]);
    if (close < (back ? 26 : 34)) return false;
    const seen = Math.hypot(close, back), slack = 0.05 + seen * 0.0052, a = level[r * wide + q], b = level[r * wide + q + n], c = level[(r + n) * wide + q], d = level[(r + n) * wide + q + n];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = i / n, v = j / n, y = level[(r + j) * wide + q + i];
      if (y < -3 && a < -2 && b < -2 && c < -2 && d < -2) continue; // the sea covers it
      if (Math.abs((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v - y) > slack) return false;
    }
    return true;
  }
  function surface(back) {
    const corner = new Uint8Array(heights.length), leaves = Array.from({ length: bands }, () => []);
    const cut = (r, q, n, band) => {
      if (n > 1 && !smooth(r, q, n, back)) { const h = n / 2; cut(r, q, h, band); cut(r, q + h, h, band); cut(r + h, q, h, band); cut(r + h, q + h, h, band); return; }
      let any = false;
      for (let j = 0; j < n && !any; j++) for (let i = 0; i < n && !any; i++) any = shown(r + j, q + i);
      if (!any) return;
      leaves[band].push([r, q, n]);
      for (const k of [r * wide + q, r * wide + q + n, (r + n) * wide + q, (r + n) * wide + q + n]) corner[k] = Math.max(corner[k], n);
    };
    const big = back ? 8 : 4;
    for (let r = 0; r < rows; r += big) for (let q = 0; q < cols; q += big) cut(r, q, big, Math.floor(r / ROWS));
    return leaves.map(list => {
      const k = new Clay(), map = new Map();
      const vertex = (r, q) => {
        const i = r * wide + q;
        if (map.has(i)) return map.get(i);
        const x = west + q * CELL, z = north + r * CELL, nx = H(r, q - 1) - H(r, q + 1), nz = H(r - 1, q) - H(r + 1, q), l = Math.hypot(nx, 2 * CELL, nz), ny = (2 * CELL) / l;
        // A corner of a large square stands for all the colours around it.
        const sum = [0, 0, 0], reach = corner[i] > 1 ? corner[i] * CELL * 0.4 : 0, spots = reach ? [[0, 0], [1, 0.3], [-0.3, 1], [-1, -0.3], [0.3, -1]] : [[0, 0]];
        for (const [u, v] of spots) { const c = colour(x + u * reach, heights[i], z + v * reach, ny, aside[i]); for (let j = 0; j < 3; j++) sum[j] += c[j] / spots.length; }
        const at = k.vert(x, level[i], z, nx / l, ny, nz / l, 0, 0, sum);
        map.set(i, at);
        return at;
      };
      for (const [r, q, n] of list) {
        // Walk the edge. Where a neighbour is cut finer, its corners join this one's, so no gap can open.
        const ring = [];
        for (let i = 0; i < n; i++) if (!i || corner[r * wide + q + i]) ring.push([r, q + i]);
        for (let i = 0; i < n; i++) if (!i || corner[(r + i) * wide + q + n]) ring.push([r + i, q + n]);
        for (let i = 0; i < n; i++) if (!i || corner[(r + n) * wide + q + n - i]) ring.push([r + n, q + n - i]);
        for (let i = 0; i < n; i++) if (!i || corner[(r + n - i) * wide + q]) ring.push([r + n - i, q]);
        if (ring.length === 4) {
          const [e, f, h, g] = ring.map(([a, b]) => vertex(a, b));
          k.tri(e, g, f); k.tri(f, g, h);
          continue;
        }
        const mid = vertex(r + n / 2, q + n / 2), edge = ring.map(([a, b]) => vertex(a, b));
        for (let i = 0; i < edge.length; i++) k.tri(mid, edge[(i + 1) % edge.length], edge[i]);
      }
      return k;
    });
  }
  const e = {}, f = {};
  /** The strip along each side of the road, every `pace` metres. */
  function ribbon(pieces, across, pace) {
    for (const sign of [-1, 1]) for (let d = from; d < from + (count - 1) * STEP; d += pace) {
      track.sample(d + pace / 2, 0, e);
      const k = pieces[clamp(Math.floor((e.z - north) / (CELL * ROWS)), 0, bands - 1)], base = k.count, w = across.length;
      for (let j = 0; j <= 1; j++) {
        const at = d + j * pace;
        track.sample(at, 0, e);
        for (let i = 0; i < w; i++) {
          const o = across[i] * sign, x = e.x + e.cos * o, z = e.z + e.sin * o, height = q => profile(q, e.y, at, e.x + e.cos * q, e.z + e.sin * q);
          let y = across[i] < NEAR - 2 ? height(o) : ground(x, z, f).h;
          if (i === w - 1) y -= 1.9;
          const rise = height(o + 0.5) - height(o - 0.5), nl = Math.hypot(rise, 1);
          k.vert(x, y, z, (-rise * e.cos) / nl, 1 / nl, (-rise * e.sin) / nl, 0, 0, [...colour(x, y, z, 1 / nl, across[i])]);
        }
      }
      for (let i = 0; i < w - 1; i++) { const q = base + i, r = q + 1, t = q + w, u = t + 1; if (sign > 0) { k.tri(q, r, t); k.tri(r, u, t); } else { k.tri(q, t, r); k.tri(r, t, u); } }
    }
    return pieces;
  }
  const near = join(ribbon(surface(0), [HALF + 0.35, 5.5, 6.15, 7.1, 8.6, 10.6, NEAR, NEAR + 1.6], 2)), far = join(ribbon(surface(FAR), [HALF + 0.35, 6.15, 8.6, NEAR, NEAR + 1.6], 8));
  /** The band of pieces that holds a place on the map. The first band is the furthest down the road. */
  const band = z => clamp(Math.floor((z - north) / (CELL * ROWS)), 0, bands - 1);

  // Sea bed heights for the water shader.
  const size = Math.max(east - west, south - north), N = 384, bed = new Uint16Array(N * N);
  const read = (x, z) => {
    const u = clamp((x - west) / CELL, 0, cols - 0.001), v = clamp((z - north) / CELL, 0, rows - 0.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * wide + i;
    return (heights[k] * (1 - a) + heights[k + 1] * a) * (1 - b) + (heights[k + cols + 1] * (1 - a) + heights[k + cols + 2] * a) * b;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = west + ((i + 0.5) / N) * size, z = north + ((j + 0.5) / N) * size;
    bed[j * N + i] = T.DataUtils.toHalfFloat(x > east || z > south ? -14 : read(x, z));
  }
  const depths = new T.DataTexture(bed, N, N, T.RedFormat, T.HalfFloatType);
  depths.minFilter = depths.magFilter = T.LinearFilter;
  depths.needsUpdate = true;
  return { near, far, band, ground, profile, wall, noise, read, colour, depths: { texture: depths, x: west, z: north, size }, bounds: { west, east, north, south }, dispose() { depths.dispose(); near.geometry.dispose(); far.geometry.dispose(); } };
}
