import * as T from "three";
import { grid, steps, ring } from "./toys-shape.js";
import { PI, turn } from "./craft.js";
import { randomSequence } from "./surfaces.js";

// Ribbed, asymmetrical leaves curve out of the stalk and fold along the midrib.
// Positions, normals and pigment are baked once with the rest of the set.
export function frond(g, seed, length, width, rise, fall, plum = false) {
  const phase = seed * 3.23;
  const point = (u, t) => {
    const lobe = Math.pow(Math.sin(PI * Math.pow(u, 0.74)), 0.8);
    const spread = width * lobe * (1 + 0.07 * Math.sin(u * 19 + phase));
    const ribs = Math.cos(u * 34 - 2.65 * Math.abs(t));
    return [
      length * (u + 0.092 * t * t * lobe),
      rise * u -
        fall * u * u +
        spread * (0.4 * Math.abs(t) - 0.31 * t * t + 0.36 * t * Math.sin(phase + u * 1.5) + 0.055 * ribs),
      t * spread + width * 0.24 * Math.sin(u * 5 + phase) * u,
    ];
  };
  const n = 14,
    cols = 8;
  const leaf = grid(steps(0.002, 0.999, n), steps(-1, 1, cols), point);
  const c = new T.Color(),
    base = new T.Color(plum ? "#823545" : ["#245c27", "#17654d", "#4e7624", "#1b7347", "#435c29"][seed % 5]);
  const bright = new T.Color(plum ? "#f99062" : ["#92cc39", "#76be69", "#c1d651", "#aad753"][seed % 4]);
  g.add(
    leaf,
    (_, i) => {
      const u = Math.floor(i / (cols + 1)) / n,
        v = i % (cols + 1);
      const rib = 0.085 * Math.cos(32 * u - 3 * Math.abs(v / 4 - 1));
      return c
        .copy(base)
        .lerp(bright, Math.min(0.94, Math.max(0.03, (v === 4 ? 0.37 : 0.0) + 0.44 * u + rib + 0.037 * v)));
    },
    null,
    null,
    1,
    "leaf",
  );
  g.line(
    plum ? "#ebad73" : "#91ab4b",
    [point(0.002, 0), point(0.3, 0), point(0.65, 0), point(0.93, 0)],
    Math.max(0.009, width * 0.018),
    "leaf",
    7,
  );
}
export function foliage(k, seed = 3, amount = 19) {
  const rand = randomSequence(271 + seed * 79);
  for (let i = 0; i < amount; i++) {
    const a = turn * 0.381966 * i;
    const ring = i / amount;
    const g = k.group(0, 0, 0, a);
    const d = 0.27 + rand() * 1.14,
      h = 0.21 + (3.5 + rand() * 1.21) * ring;
    g.line(
      "#48602d",
      [
        [0, -0.2, 0],
        [d * 0.31, h * 0.68, 0],
        [d, h, 0],
      ],
      0.04,
      "leaf",
      5,
    );
    frond(
      g.group(d, h, 0, [rand() * 0.84 - 0.42, rand() * 0.45, 0]),
      i + seed,
      1.81 + 1.8 * rand() - 0.93 * ring,
      0.45 + rand() * 0.49,
      0.96 + 2.68 * ring + rand(),
      1.72 - rand() * 0.75,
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
  const points = [];
  for (let i = 0; i <= leaves; i++) {
    const u = i / leaves;
    const x = span * (u - 0.5),
      y = -span * 0.2 * Math.sin(u * PI),
      z = 0.5 * Math.sin(u * 6);
    points.push([x, y, z]);
    if (i === leaves) continue;
    const root = k.group(
      x,
      y,
      z,
      [rand() * 0.5 + 0.6, i % 2 ? -0.95 : -2.06, rand() - 0.45],
      0.52 + rand() * 0.75,
    );
    frond(root, seed + i, 1.8, 0.77, 0.53, 1.44);
  }
  k.line("#57772d", points, 0.052, "leaf", leaves * 2);
}
