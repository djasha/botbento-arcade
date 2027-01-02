import * as T from "three";
import { INK, MILK, YELLOW, PINK, TEAL, PI, turn } from "./craft.js";
import { melt } from "./bath-foam.js";
import { grid, steps, ball, fuse, tint, place } from "./toys-shape.js";

const CREAM = "#fff6e2",
  CORAL = "#ff7f68",
  MINT = "#9fe0cf",
  LILAC = "#b79bf0";

// One moulded piece of vinyl: body, tail and head blend into each other. It
// looks down +z and floats with its waterline at y = 0.
export function duckBody(high) {
  return melt(
    [
      { c: [0, 0.34, -0.05], r: [0.98, 0.78, 1.16], n: high ? 26 : 16 },
      { c: [0, 0.46, 0.5], r: [0.74, 0.68, 0.66], n: high ? 20 : 14 },
      { c: [0, 0.72, -1.02], r: [0.34, 0.34, 0.46], n: high ? 14 : 10 },
      { c: [0, 1.06, -1.36], r: [0.13, 0.2, 0.2], n: 8 },
      { c: [0, 1.5, 0.56], r: [0.66, 0.64, 0.66], n: high ? 24 : 16 },
      { c: [0, 2.15, 0.42], r: [0.1, 0.17, 0.13], n: 8 },
      { c: [-0.9, 0.56, -0.16], r: [0.2, 0.36, 0.68], n: high ? 16 : 10 },
      { c: [0.9, 0.56, -0.16], r: [0.2, 0.36, 0.68], n: high ? 16 : 10 },
      { c: [-0.94, 0.86, -0.72], r: [0.12, 0.17, 0.26], n: 8 },
      { c: [0.94, 0.86, -0.72], r: [0.12, 0.17, 0.26], n: 8 },
    ],
    0.3,
    14,
    ([, y], open) => {
      const c = new T.Color("#e7e0d8").lerp(new T.Color("#ffffff"), Math.min(1, 0.25 + open));
      return c.multiplyScalar(0.82 + 0.18 * Math.min(1, Math.max(0, y * 0.8 + 0.5)));
    },
  );
}

export function duckFace(high) {
  const parts = [],
    n = high ? 14 : 9;
  const add = (c, p, r, turnBy = [0, 0, 0], detail = n) =>
    parts.push(tint(place(ball(1, detail, Math.round(detail * 0.7)), p, turnBy, r), c));
  parts.push(
    melt(
      [
        { c: [0, 1.46, 1.24], r: [0.37, 0.1, 0.34], n },
        { c: [0, 1.55, 1.12], r: [0.25, 0.13, 0.22], n },
        { c: [0, 1.35, 1.17], r: [0.27, 0.07, 0.24], n },
      ],
      0.06,
      n,
      (_, open) => new T.Color("#d4511a").lerp(new T.Color("#ff9330"), Math.min(1, open * 1.3)),
    ),
  );
  for (const s of [-1, 1]) {
    add("#fffdf6", [0.3 * s, 1.72, 1.06], [0.155, 0.2, 0.09], [-0.28, 0.42 * s, 0]);
    add("#1b2340", [0.305 * s, 1.715, 1.105], [0.108, 0.148, 0.074], [-0.28, 0.42 * s, 0]);
    add("#ffffff", [0.325 * s - 0.03, 1.775, 1.17], [0.036, 0.044, 0.02], [-0.28, 0.42 * s, 0], 7);
    add("#ff9db4", [0.5 * s, 1.47, 0.98], [0.11, 0.075, 0.06], [0, 0.86 * s, 0], 8);
  }
  return fuse(parts);
}

// A captain's cap, a knitted bobble hat or a bow. Sits on any duck's head.
export function duckHat(k, kind) {
  const h = k.group(0, 2.02, 0.5, [0.06, 0, kind === "bow" ? -0.3 : 0.1]);
  if (kind === "captain") {
    h.cyl("#1f3a66", 0, 0.03, 0, 0.58, 0.19, 0.55, "satin");
    h.ring("#ffce55", 0, 0.05, 0, 0.575, 0.034, undefined, "metal");
    h.oval("#fffdf3", 0, 0.24, 0, 0.76, 0.21, 0.74);
    h.oval("#142444", 0, -0.02, 0.47, 0.46, 0.05, 0.3, [0.28, 0, 0], "satin");
    h.oval("#ffce55", 0, 0.16, 0.66, 0.13, 0.13, 0.05, 0, "metal");
  } else if (kind === "bow") {
    for (const s of [-1, 1]) h.oval(PINK, 0.34 * s, 0.12, 0, 0.31, 0.22, 0.13, [0, 0, 0.35 * s], "satin");
    h.oval("#ffd8e2", 0, 0.12, 0.03, 0.13, 0.14, 0.13, 0, "satin");
  } else {
    h.oval(TEAL, 0, 0.1, 0, 0.6, 0.46, 0.6, 0, "felt");
    h.ring(CREAM, 0, 0.0, 0, 0.56, 0.11, undefined, "felt");
    h.oval(CREAM, 0, 0.62, 0, 0.2, 0.2, 0.2, 0, "felt");
  }
}

export function sponge(k, color = "#ffd257", seed = 1) {
  // Press the pores into the faces instead of painting them on.
  const wave = (a, b) => Math.sin(a * 12.9 + b * 78.2 + seed) * 43758.5;
  const pores = Array.from({ length: 34 }, (_, i) => {
    const u = wave(i, 1),
      v = wave(i, 2),
      r = wave(i, 3);
    return [u - Math.floor(u), v - Math.floor(v), 0.1 + 0.16 * (r - Math.floor(r)), i % 5];
  });
  k.box(color, 0, 0.62, 0, 3.9, 1.5, 2.6, 0.42, 0, "sugar");
  k.box("#4fc08d", 0, 1.5, 0, 3.94, 0.42, 2.64, 0.16, 0, "felt");
  const dark = new T.Color(color).multiplyScalar(0.62);
  for (const [u, v, r, face] of pores) {
    const y = 0.2 + v * 0.95;
    if (face < 2) k.oval(dark, (u - 0.5) * 3.2, y, face ? 1.3 : -1.3, r, r * 0.8, 0.035, 0, "sugar", 8);
    else k.oval(dark, face % 2 ? 1.95 : -1.95, y, (u - 0.5) * 2, 0.035, r * 0.8, r, 0, "sugar", 8);
  }
}

export function soap(k, color = "#ffb9cd") {
  const light = new T.Color(color).lerp(new T.Color("#ffffff"), 0.35);
  k.box(color, 0, 0.5, 0, 3.5, 1.1, 2.3, 0.5, 0, "satin");
  k.box(light, 0, 1.04, 0, 2.86, 0.12, 1.68, 0.06, 0, "satin");
  // Pepper's paw is pressed into every bar.
  k.oval(color, 0, 1.11, 0.22, 0.44, 0.06, 0.34, 0, "satin", 12);
  for (const [x, z] of [
    [-0.52, -0.16],
    [-0.19, -0.4],
    [0.19, -0.4],
    [0.52, -0.16],
  ])
    k.oval(color, x, 1.11, z, 0.17, 0.05, 0.2, 0, "satin", 9);
}

const silhouettes = {
  round: [
    [0, 0],
    [1.5, 0],
    [1.72, 0.2],
    [1.76, 3.7],
    [1.55, 4.5],
    [0.84, 4.98],
    [0.72, 5.4],
    [0, 5.4],
  ],
  slim: [
    [0, 0],
    [1.05, 0],
    [1.24, 0.24],
    [1.08, 2.4],
    [1.26, 4.9],
    [1.02, 5.72],
    [0.58, 6.1],
    [0.56, 6.5],
    [0, 6.5],
  ],
};
export function bottle(k, color = TEAL, kind = "round", cap = CREAM) {
  const shape = silhouettes[kind],
    top = shape[shape.length - 1][1];
  k.pot(color, 0, 0, 0, shape, "syrup");
  const wide = kind === "round" ? 1.79 : 1.2;
  // A wraparound label with a wave and three bubbles.
  k.add(
    grid(steps(-0.98, 0.98, 14), [0, 1], (a, t) => [
      Math.sin(a) * wide,
      1.05 + 2.05 * t,
      Math.cos(a) * wide,
    ], { out: (x, _, z) => [x, 0, z] }),
    "#fffaf0",
    null,
    null,
    1,
    "satin",
  );
  for (let i = 0; i < 7; i++) {
    const a = -0.84 + i * 0.28;
    k.oval(color, Math.sin(a) * wide, 1.62 + 0.1 * (i % 2), Math.cos(a) * wide, 0.27, 0.19, 0.045, a, "satin", 9);
  }
  for (const [a, y, r] of [
    [-0.34, 2.4, 0.24],
    [0.08, 2.66, 0.15],
    [0.4, 2.3, 0.19],
  ])
    k.oval(CORAL, Math.sin(a) * wide, y, Math.cos(a) * wide, r, r, 0.05, a, "satin", 10);
  if (kind === "round") {
    k.cyl(cap, 0, top + 0.18, 0, 0.84, 0.66, 0.88, "satin");
    k.cyl("#e7eef2", 0, top + 0.85, 0, 0.2, 0.86, 0.2, "chrome", 12);
    k.box(cap, 0, top + 1.36, 0.36, 0.72, 0.36, 1.5, 0.17, 0, "satin");
  } else {
    k.cyl(cap, 0, top + 0.42, 0, 0.66, 1.04, 0.72, "satin");
    for (let i = 0; i < 12; i++) {
      const a = (i * turn) / 12;
      k.oval(cap, Math.sin(a) * 0.69, top + 0.42, Math.cos(a) * 0.69, 0.06, 0.44, 0.06, 0, "satin", 6);
    }
  }
}

export function bomb(k, a = LILAC, b = "#ffe08a") {
  // A fizzing bath bomb with a speckled, sugary shell.
  const top = new T.Color(a),
    low = new T.Color(b),
    out = new T.Color();
  k.add(
    ball(1.5, 24, 18),
    (p, i) => {
      const y = p.getY(i) + 0.22 * Math.sin(p.getX(i) * 4 + p.getZ(i) * 3);
      out.copy(y > 0.1 ? top : low);
      return Math.sin(i * 91.7) > 0.86 ? out.lerp(new T.Color("#ffffff"), 0.7) : out;
    },
    [0, 0.72, 0],
    [0.24, 0.3, 0.17],
    1,
    "sugar",
  );
  k.ring(CREAM, 0, 0.79, 0, 1.5, 0.07, [-PI / 2 + 0.2, 0.1, 0], "sugar");
}

export function sailboat(k, sail = CORAL, hull = "#f9fdff") {
  const shell = grid(
    steps(0, 1, 16),
    steps(-1, 1, 12),
    (u, v) => {
      const w = 1.32 * Math.sin(Math.min(1, u * 1.18 + 0.1) * PI * 0.92) ** 0.72;
      const keel = (1 - Math.abs(v) ** 2.3) * 1.18 * Math.sin((0.12 + 0.82 * u) * PI) ** 0.5;
      return [v * w, 0.92 + 0.34 * (2 * u - 1) ** 2 - keel, (u - 0.5) * 6.2];
    },
    { out: (x, y) => [x, y - 0.95, 0] },
  );
  k.add(shell, hull, null, null, 1, "satin");
  const rim = (s) =>
    steps(0, 1, 12).map((u) => [
      s * 1.32 * Math.sin(Math.min(1, u * 1.18 + 0.1) * PI * 0.92) ** 0.72,
      0.95 + 0.34 * (2 * u - 1) ** 2,
      (u - 0.5) * 6.2,
    ]);
  for (const s of [-1, 1]) k.line(TEAL, rim(s), 0.1, "satin", 22);
  k.box("#e3a765", 0, 0.9, 0, 1.9, 0.14, 4.6, 0.06);
  k.cyl("#c98348", 0, 4.3, -0.25, 0.1, 7, 0.14, "satin", 10);
  k.oval(YELLOW, 0, 7.9, -0.25, 0.2, 0.2, 0.2, 0, "metal", 10);
  // Cloth bellied out by a breeze.
  const cloth = (rise, run, belly, z, c) =>
    k.add(
      grid(steps(0, 1, 9), steps(0, 1, 7), (v, u) => [
        belly * Math.sin(PI * u * 0.9) * Math.sin(PI * (0.12 + v * 0.8)),
        1.5 + v * rise,
        z + Math.sign(run) * 0.12 + run * u * (1 - v * 0.94),
      ]),
      (p, i) => {
        const band = Math.floor((p.getY(i) - 1.5) / (rise / 4.6)) % 2;
        return band ? MILK : c;
      },
      null,
      null,
      1,
      "fabric",
    );
  cloth(6, 2.9, 0.62, -0.25, sail);
  cloth(4.7, -2.4, 0.5, -0.25, TEAL);
}

export function tug(k) {
  k.box("#e6493f", 0, 0.42, 0, 2.5, 1.26, 5.2, 0.6, 0, "satin");
  k.box("#fff7e6", 0, 1.06, 0, 2.64, 0.2, 5.3, 0.1, 0, "satin");
  k.box("#33a6c9", 0, 1.84, 0.34, 1.78, 1.42, 2.3, 0.28, 0, "satin");
  k.box("#fff7e6", 0, 2.66, 0.34, 2.06, 0.24, 2.6, 0.12, 0, "satin");
  for (const s of [-1, 1]) for (const z of [-0.28, 0.9]) k.ring("#ffd257", s * 0.9, 1.92, z, 0.28, 0.07, [0, PI / 2, 0], "metal", 18);
  for (const s of [-0.42, 0.42]) k.oval("#c9f3ff", s, 1.98, 1.51, 0.27, 0.27, 0.05, 0, "syrup", 12);
  k.cyl("#ffc94b", 0, 3.4, -0.1, 0.45, 1.4, 0.5, "satin");
  k.cyl("#e6493f", 0, 3.83, -0.1, 0.48, 0.3, 0.48, "satin");
  k.ring("#ffffff", 0, 0.86, 2.55, 0.5, 0.17, [0.1, 0, 0], "satin", 22);
}

// Chrome gooseneck from the tub's shelf, over the far straight and out above
// the big jump. Returns the lip of the spout.
export function tap(k, base, lip) {
  const [x0, y0, z0] = base,
    [x1, y1, z1] = lip,
    chrome = "#eef4f8";
  k.pot(chrome, x0, y0, z0, [
    [0, 0],
    [5.1, 0],
    [5.2, 0.5],
    [4.5, 1.1],
    [3.3, 1.7],
    [2.9, 3.3],
    [3.1, 3.7],
    [2.9, 4.2],
    [2.5, 5],
    [0, 5],
  ], "chrome", 44);
  const reach = z1 - z0;
  k.line(chrome, [
    [x0, y0 + 2, z0],
    [x0, y0 + 9, z0],
    [x0, y0 + 15.4, z0 + reach * 0.12],
    [x0 + (x1 - x0) * 0.3, y0 + 19.6, z0 + reach * 0.4],
    [x0 + (x1 - x0) * 0.7, y0 + 18.4, z0 + reach * 0.74],
    [x1, y0 + 12.6, z0 + reach * 0.96],
    [x1, y1 + 2, z1],
  ], 2.15, "chrome", 90);
  k.cyl(chrome, x1, y1 + 1.7, z1, 2.35, 1.1, 2.35, "chrome", 36);
  k.cyl(chrome, x1, y1 + 0.6, z1, 2.5, 1.4, 2.42, "chrome", 36);
  for (let i = 0; i < 26; i++) {
    const a = (turn * i) / 26;
    k.box(chrome, x1 + Math.sin(a) * 2.47, y1 + 0.6, z1 + Math.cos(a) * 2.47, 0.2, 1.2, 0.2, 0.06, a, "chrome");
  }
  k.cyl("#2a4654", x1, y1 - 0.12, z1, 2.05, 0.1, 2.05, "satin", 30);
  for (const s of [-1, 1]) {
    const h = k.group(x0 + 12.5 * s, y0, z0, 0, 1.5);
    h.pot(chrome, 0, 0, 0, [
      [0, 0],
      [2.2, 0],
      [2.25, 0.35],
      [1.5, 0.8],
      [1.05, 1.5],
      [1.1, 2.9],
      [1.4, 3.3],
      [0, 3.4],
    ], "chrome", 30);
    for (let i = 0; i < 4; i++) {
      const arm = h.group(0, 3.9, 0, (i * PI) / 2 + 0.4 * s);
      arm.line(chrome, [[0.3, 0, 0], [1.5, 0.08, 0], [2.35, 0, 0]], 0.33, "chrome", 10);
      arm.oval("#fffaf0", 2.6, 0, 0, 0.5, 0.5, 0.5, 0, "satin", 14);
    }
    h.oval(chrome, 0, 3.9, 0, 0.95, 0.8, 0.95, 0, "chrome", 20);
    h.cyl("#fffaf0", 0, 4.66, 0, 0.72, 0.24, 0.8, "satin", 26);
    h.cyl(s < 0 ? "#f0483f" : "#2f8ff0", 0, 4.8, 0, 0.46, 0.07, 0.46, "satin", 22);
  }
}

// The frame of the giant bubble wand. The road runs straight through it.
export function wand(k, radius, color, side) {
  const front = [0, 0, 0];
  k.ring(color, 0, 0, 0, radius + 0.24, 0.3, front, "satin", 84);
  k.ring(CREAM, 0, 0, 0.27, radius + 0.24, 0.1, front, "satin", 84);
  k.ring(CREAM, 0, 0, -0.27, radius + 0.24, 0.1, front, "satin", 84);
  // Ridges that hold the soap.
  for (let i = 0; i < 46; i++) {
    const a = (i * turn) / 46;
    k.group(0, 0, 0, [0, 0, a]).box(color, 0, radius + 0.24, 0, 0.17, 0.78, 0.66, 0.08, 0, "satin");
  }
  const arm = k.group(0, 0, 0, [0, 0, -side * 2.02]);
  arm.cyl(color, 0, radius + 1.5, 0, 0.55, 2.4, 0.42, "satin");
  arm.oval(CREAM, 0, radius + 2.9, 0, 0.85, 0.5, 0.85, 0, "satin");
  for (let i = 0; i < 6; i++)
    arm.cyl(i % 2 ? CREAM : color, 0, radius + 3.8 + i * 1.12, 0, 0.62, 1.14, 0.62, "satin");
}

// Pepper's wooden bath tray, moored against the road.
export function caddy(k) {
  const pale = ["#e8b57c", "#dfa66c", "#edbf8a", "#e2ab73"];
  for (let i = 0; i < 9; i++)
    k.box(pale[i % 4], -6.8 + i * 1.7, -0.2, -0.2, 1.6, 0.42, 14.2, 0.14, 0, "satin");
  for (const z of [-5.4, 5]) k.box("#c68950", 0, -0.45, z, 15.4, 0.34, 1.3, 0.12, 0, "satin");
  // Rope handles on the two sides away from the road.
  for (const [side, angle] of [[1, 0], [0, PI / 2]]) {
    const rope = k.group(side * 7.4, 0, side ? 0 : -7, angle);
    rope.line(CREAM, [[0, 0, -4], [1, 0.34, -2.1], [1.1, 0.36, 1.7], [0, 0, 4]], 0.2, "felt", 20);
    for (const z of [-4, 4]) rope.oval(CREAM, -0.1, 0.14, z, 0.34, 0.3, 0.34, 0, "felt", 10);
  }
}

export function candle(k, color = "#ffe3d2") {
  k.cyl("#fff8ea", 0, 0.16, 0, 1.3, 0.3, 1.4, "satin");
  k.cyl(color, 0, 1.3, 0, 0.92, 2.1, 0.96, "syrup");
  k.oval("#fff3da", 0, 2.34, 0, 0.82, 0.12, 0.82, 0, "syrup");
  k.cyl(INK, 0, 2.6, 0, 0.05, 0.4, 0.05, "felt", 6);
  k.oval("#ffb33d", 0, 3.03, 0, 0.17, 0.4, 0.17, 0, "bulb", 9);
  k.oval("#fff2b0", 0, 2.94, 0.02, 0.1, 0.24, 0.12, 0, "bulb", 8);
}

export function towels(k, colors = [PINK, CREAM, MINT]) {
  colors.forEach((c, i) => {
    const t = k.group(0, 0.62 + i * 1.22, 0, 0.05 * Math.sin(i * 5));
    t.box(c, 0, 0, 0, 7.4, 1.12, 4.6, 0.54, 0, "felt");
    t.box(c, 0, 0.02, 0.12, 7.44, 0.5, 4.7, 0.24, 0, "felt");
    t.box(new T.Color(c).multiplyScalar(0.84), 2.5, 0, 0.02, 0.42, 1.15, 4.66, 0.1, 0, "felt");
  });
}

export function shell(k, color = "#ffc9b8") {
  const light = new T.Color("#fff6ee"),
    tone = new T.Color(color),
    c = new T.Color();
  k.add(
    grid(steps(-1.2, 1.2, 30), steps(0.06, 1, 10), (a, r) => {
      const rib = 0.1 * Math.cos(a * 22) * r;
      return [Math.sin(a) * r * 2, 0.16 + 0.98 * Math.sin(r * PI * 0.72) + rib, Math.cos(a) * r * 2 - 0.9];
    }, { out: () => [0, 1, 0] }),
    (p, i) => c.lerpColors(tone, light, 0.5 + 0.5 * Math.sin((p.getZ(i) + 0.9) * 5)),
    null,
    null,
    1,
    "satin",
  );
}

export { CREAM, CORAL, MINT, LILAC };
