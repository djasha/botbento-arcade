import * as T from "three";
import { grid, steps, ring } from "./toys-shape.js";
import { PI, turn } from "./craft.js";
import { randomSequence } from "./surfaces.js";

const greens = ["#1f5a2a", "#17614b", "#3f6a22", "#1b6b42", "#35591f"],
  tips = ["#8cc63c", "#6fb765", "#b4c94a", "#a0d04e"];

// Broad leaves arch out of the stalk and fold along the midrib. The outline is
// geometry and the veins are drawn by the leaf material from `vein`.
export function frond(g, seed, length, width, rise, fall, plum = false, shade = 1) {
  const phase = seed * 3.23,
    small = length < 1.2;
  const point = (u, t) => {
    const lobe = Math.sin(PI * u ** 0.72) ** 0.72 * (1 - 0.18 * u * u);
    const spread = width * lobe * (1 + 0.035 * Math.sin(u * 9 + phase + (t > 0 ? 1.7 : 0)));
    const side = Math.abs(t);
    return [
      length * (u - 0.05 * side * lobe * (1 - u)),
      rise * u -
        fall * u * u +
        spread * (0.52 * side - 0.3 * t * t + 0.2 * t * Math.sin(phase + u * 1.5)) +
        width * 0.07 * Math.sin(u * 13 + phase + t * 1.4) * t * t,
      t * spread + width * 0.24 * Math.sin(u * 3.4 + phase) * u,
    ];
  };
  const n = small ? 9 : g.high > 1 ? 26 : g.high ? 13 : 9,
    cols = small ? 4 : g.high > 1 ? 10 : 6;
  const leaf = grid(steps(0.002, 0.999, n), steps(-1, 1, cols), point);
  const vein = new Float32Array((n + 1) * (cols + 1) * 3);
  const at = (i) => [Math.floor(i / (cols + 1)) / n, (2 * (i % (cols + 1))) / cols - 1];
  for (let i = 0; i < vein.length / 3; i++) vein.set([...at(i), 0.5], i * 3);
  leaf.setAttribute("vein", new T.BufferAttribute(vein, 3));
  const c = new T.Color(),
    base = new T.Color(plum ? "#823545" : greens[seed % 5]),
    bright = new T.Color(plum ? "#f99062" : tips[seed % 4]);
  g.add(
    leaf,
    (_, i) => {
      const [u, t] = at(i);
      return c
        .copy(base)
        .lerp(bright, 0.16 + 0.46 * u + 0.16 * t * t + 0.06 * Math.sin(phase + t * 2))
        .multiplyScalar(shade * (0.5 + 0.5 * Math.min(1, u * 5)));
    },
    null,
    null,
    1,
    "leaf",
  );
  if (!small)
    g.line(
      plum ? "#ebad73" : "#93b052",
      [0.002, 0.25, 0.5, 0.75].map((u) => point(u, 0).map((v, axis) => v - (axis === 1 ? width * 0.012 : 0))),
      Math.max(0.009, width * 0.022),
      "leaf",
      7,
    );
}

// Five soft lobes around a heart-shaped base, as on real ivy.
const LOBES = [
  [0, 1, 0.5],
  [0.98, 0.76, 0.42],
  [-0.98, 0.76, 0.42],
  [1.98, 0.5, 0.5],
  [-1.98, 0.5, 0.5],
];
function ivyLeaf(g, seed, size, shade) {
  const rows = g.high > 1 ? 7 : g.high ? 4 : 2,
    n = g.high > 1 ? 72 : g.high ? 32 : 20;
  const edge = (a) => {
    let r = 0.3;
    for (const [at, length, w] of LOBES) {
      const d = Math.atan2(Math.sin(a - at), Math.cos(a - at));
      r = Math.max(r, 0.3 + (length - 0.3) * Math.exp(-((Math.abs(d) / w) ** 1.5)));
    }
    return r * (1 - 0.35 * Math.max(0, -Math.cos(a) - 0.72) * 3);
  };
  const flat = [];
  const leaf = grid(
    [0.002, ...steps(0, 1, rows).slice(1)],
    ring(n),
    (r, a) => {
      const l = r * edge(a),
        x = Math.sin(a) * l,
        y = Math.cos(a) * l;
      flat.push(x, y, 2.5);
      const curl = 0.24 * Math.abs(x) - 0.34 * l * l + 0.05 * Math.sin(a * 3 + seed) * l;
      return [x * size, -y * size, curl * size];
    },
    { wrap: true, out: () => [0, 0, 1] },
  );
  leaf.setAttribute("vein", new T.BufferAttribute(new Float32Array(flat), 3));
  const c = new T.Color(),
    base = new T.Color(greens[(seed * 3) % 5]),
    bright = new T.Color(tips[seed % 4]);
  g.add(
    leaf,
    (_, i) => {
      const l = Math.hypot(flat[i * 3], flat[i * 3 + 1]);
      return c
        .copy(base)
        .lerp(bright, 0.2 + 0.5 * l)
        .multiplyScalar(shade * (0.62 + 0.38 * Math.min(1, l * 3)));
    },
    null,
    null,
    1,
    "leaf",
  );
}

export function foliage(k, seed = 3, high = k.high) {
  const rand = randomSequence(271 + seed * 79),
    amount = high > 1 ? 30 : high ? 21 : 17;
  for (let i = 0; i < amount; i++) {
    const a = turn * 0.381966 * i;
    const level = i / amount;
    const g = k.group(0, 0, 0, a);
    const d = 0.27 + rand() * 1.14,
      h = 0.21 + (3.5 + rand() * 1.21) * level;
    g.line(
      "#55702f",
      [
        [0, -0.2, 0],
        [d * 0.31, h * 0.68, 0],
        [d, h, 0],
      ],
      0.05,
      "leaf",
      6,
    );
    // Lower leaves sit in the shade of the crown.
    frond(
      g.group(d, h, 0, [rand() * 0.84 - 0.42, rand() * 0.45, 0]),
      i + seed,
      1.95 + 1.8 * rand() - 0.93 * level,
      0.5 + rand() * 0.42,
      0.96 + 2.68 * level + rand(),
      1.72 - rand() * 0.75,
      false,
      0.6 + 0.4 * Math.min(1, level * 1.6),
    );
  }
}

// A calyx, dimpled skin and inset pips, including the back of the fruit.
export function berry(k, high) {
  const n = high ? 48 : 32,
    m = high ? 33 : 22;
  const point = (u, v) => {
    const y = 1.44 + 1.42 * Math.cos(u * PI);
    const r = (0.69 + 0.67 * (1 - u)) * Math.sin(u * PI) ** 0.87;
    const d = Math.cos(v * 14 + Math.cos(u * PI * 8) * 1.59) * 0.5 + 0.5;
    const dent = 0.045 * d ** 3 * Math.max(0, Math.cos(u * PI * 16)) ** 2;
    const radius = r * (1 + 0.041 * Math.cos(v * 4 + u * 2) - dent);
    return [Math.sin(v) * radius, y - 0.25 * Math.exp(-62 * u * u), Math.cos(v) * radius];
  };
  k.shadow(0, 0, 0, 4.7, 3.8, 0.89);
  const g = k.group(-0.25, 0.04, 0, [0.18, 0.19, -0.22], 1.05);
  const body = grid(steps(0.001, 0.998, m), ring(n), point, {
    wrap: true,
    out: (x, y, z) => [x, y - 1.6, z],
  });
  const dark = new T.Color("#6f0b22"),
    light = new T.Color("#fb3424"),
    c = new T.Color();
  g.add(
    body,
    (p, i) => c.copy(dark).lerp(light, 0.25 + 0.225 * p.getY(i) + 0.074 * Math.sin(i * 0.72)),
    null,
    null,
    1,
    "berry",
  );
  for (let j = 2; j <= 6; j++) {
    const u = j / 8;
    for (let i = 0; i < 14; i++) {
      const v = (turn * i - Math.cos(u * 8 * PI) * 1.59) / 14;
      const [x, y, z] = point(u, v);
      g.oval(
        "#ecb16b",
        x * 1.032,
        y,
        z * 1.032,
        0.029,
        0.065,
        0.028,
        [1.27 * (0.45 - u), v, -0.12],
        "satin",
        5,
      );
    }
  }
  for (let i = 0; i < 8; i++) {
    const leaf = g.group(0, 2.77, 0, (i * turn) / 8);
    frond(leaf, 3 + i, 0.69 + 0.31 * Math.cos(i * 13.7), 0.23, 0.3 + 0.2 * Math.sin(i * 68), 0.54);
  }
  g.line(
    "#497128",
    [
      [0, 2.59, 0],
      [0.01, 2.92, -0.06],
      [0.24, 3.03, -0.12],
    ],
    0.063,
    "leaf",
    4,
  );
}

export function ivy(k, seed, span, leaves = 14) {
  const rand = randomSequence(seed + 168);
  const at = (u) => [span * (u - 0.5), -span * 0.2 * Math.sin(u * PI), 0.5 * Math.sin(u * 6)];
  const count = Math.round(leaves * (k.high > 1 ? 3.4 : k.high ? 2 : 1.2));
  const tiles = [];
  for (let i = 0; i < count; i++) {
    const u = (i + 0.3 + 0.5 * rand()) / count,
      [x, y, z] = at(u),
      side = i % 3 ? (i % 2 ? 1 : -1) : 0;
    const drop = 0.25 + rand() * (side ? 0.4 : 0.9),
      dx = side * (0.25 + rand() * 0.4),
      dz = 0.28 + rand() * 0.4;
    k.line(
      "#6f8c3c",
      [
        [x, y, z],
        [x + dx * 0.6, y - drop * 0.35, z + dz * 0.8],
        [x + dx, y - drop, z + dz],
      ],
      0.022,
      "leaf",
      4,
    );
    // They overlap like tiles and turn a little toward the window.
    tiles.push([
      k.group(x + dx, y - drop, z + dz, [-0.45 + rand() * 0.5, side * 0.35 + rand() * 0.5 - 0.25, side * 0.5 + rand() * 0.5 - 0.25]),
      seed + i,
      0.72 + rand() * 0.62,
      0.78 + 0.22 * rand(),
      z + dz,
    ]);
  }
  // Nearest first, so the ones behind are skipped where they are covered.
  for (const tile of tiles.sort((a, b) => b[4] - a[4])) ivyLeaf(...tile);
  k.line("#6d7a3a", steps(0, 1, leaves).map(at), 0.06, "leaf", leaves * 2);
}
