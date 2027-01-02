import * as T from "three";
import { PI, turn, MILK, YELLOW } from "./craft.js";
import { randomSequence } from "./surfaces.js";
import { prop, plant } from "./props.js";
import { berry, frond, ivy } from "./botany.js";
import { grid, steps, ring } from "./toys-shape.js";

// Cereal loops and fractured chunks of shortbread. Their sizes vary from
// specks to the height of a wheel. Leave the driving surface free.
function crumbs(k, seed, amount) {
  const rand = randomSequence(321 * seed);
  const c = ["#ed9a2c", "#f3ad50", "#be4216", "#de3a47", "#51b09a", "#ecc83b", "#5a2e26"];
  for (let i = 0; i < amount; i++) {
    const x = (rand() - 0.5) * 2.1,
      z = (rand() - 0.5) * 4.5;
    const g = k.group(x, 0.013, z, rand() * turn, 0.47 + rand() * 0.63);
    const col = c[Math.floor(rand() * c.length)];
    if (i % 7 === 0) {
      const r = 0.175 + rand() * 0.11;
      g.ring(col, 0, 0.096, 0, r, 0.097, [PI / 2 - 0.16 * rand(), 0.22, 0.31], "sugar", 13);
      g.shadow(0, 0, 0, 1.3, 1, 0.77);
    } else {
      const r = 0.038 + rand() * 0.11;
      g.oval(col, 0, r * 0.53, 0, r, r * 0.79, r * 0.78, [rand(), -0.2, rand()], "sugar", 5);
      g.shadow(0, 0, 0, r * 4, r * 3.4, 0.74);
    }
  }
}

function orange(k, seed) {
  const skin = grid(
    steps(0.01, PI - 0.01, 21),
    ring(38),
    (u, v) => {
      const lobe = 1 + 0.016 * Math.cos(9 * v + seed);
      const R = Math.sin(u) * 2.09 * lobe;
      return [R * Math.cos(v), 1.81 + 1.93 * Math.cos(u) - 0.22 * Math.cos(u) ** 17, R * Math.sin(v)];
    },
    { wrap: true, out: (x, y, z) => [x, y - 1.81, z] },
  );
  const base = new T.Color("#a4350c"),
    top = new T.Color("#ff9a17"),
    t = new T.Color();
  k.add(skin, (p, i) => t.copy(base).lerp(top, 0.18 + 0.21 * p.getY(i)), null, null, 1, "peel");
  k.shadow(0, 0, 0, 6.1, 5.21, 0.93);
  k.cyl("#535723", 0, 3.55, 0, 0.12, 0.43, 0.14, "paint", 8);
  frond(k.group(0, 3.63, 0, [0.1, seed * 2.7, 0.03]), seed, 2.38, 0.67, 0.95, 1.46);
}

function spoon(k) {
  k.shadow(0, 0.01, 0, 2.32, 8.7, 0.62);
  // Pressed metal bowl, rolled edge and a broad handle with a stamped ridge.
  const bowl = grid(
    steps(0.002, 1, 7),
    ring(32),
    (u, v) => [1.16 * u * Math.cos(v), 0.12 + 0.39 * u * u, 1.73 * u * Math.sin(v) - 2.01],
    { wrap: true, out: () => [0, 1, 0] },
  );
  k.add(bowl, "#efe3c9", null, null, 1, "chrome");
  k.box("#b6b9bf", 0, 0.44, 1.86, 0.42, 0.13, 4.52, 0.059, [0.01, 0, 0], "chrome");
  k.oval("#d7cebe", 0, 0.43, 4, 0.34, 0.074, 1.36, 0, "chrome");
  k.box("#fff4d2", 0, 0.511, 2.34, 0.097, 0.023, 4.24, 0, 0, "chrome");
}

function cloth(k) {
  const ivory = "#f8eaca";
  k.box(ivory, 0, 0.047, 0, 10.8, 0.12, 16, 0.059, 0, "felt");
  const thread = "#ae2835";
  for (let j = 0; j < 2; j++) {
    const side = k.group(0, 0.108 + j * 0.004, 0, 0.5 * PI * j);
    const n = j ? 23 : 15;
    for (let i = -n; i <= n; i++) {
      const w = i % 4 === 0 ? 0.139 : 0.027;
      side.box(
        i % 4 === 0 ? thread : "#de8973",
        i * 0.332,
        0.001,
        0,
        w,
        0.006,
        j ? 10.7 : 15.92,
        0,
        0,
        "felt",
      );
    }
  }
  for (const s of [-1, 1])
    k.line(
      "#b44442",
      [
        [s * 5.22, 0.14, -7.95],
        [s * 5.22, 0.14, 7.97],
      ],
      0.052,
      "felt",
      2,
    );
}

function jar(k, colour, cap) {
  k.shadow(0, 0.01, 0, 7.2, 6.8, 0.87);
  k.pot(
    colour,
    0,
    0,
    0,
    [
      [0.02, 0.04],
      [2.12, 0.025],
      [2.38, 0.19],
      [2.43, 0.44],
      [2.4, 4.18],
      [2.18, 4.59],
      [2, 4.73],
      [2, 5.49],
    ],
    "syrup",
  );
  k.cyl("#f9e4b7", 0, 2.41, 0, 2.438, 2.48, 2.44, "paint", 42);
  for (const y of [1.32, 3.51]) k.ring(colour, 0, y, 0, 2.44, 0.038, undefined, "satin");
  for (let i = 0; i < 8; i++) {
    const g = k.group(0, 0, 0, (i * turn) / 8);
    g.oval(colour, 0, 2.37, 2.45, 0.52, 0.57, 0.047, 0.07, "satin", 12);
    g.oval("#345934", 0.15, 3.01, 2.465, 0.347, 0.131, 0.043, [0, 0, 0.49], "paint", 8);
  }
  k.cyl(cap, 0, 5.26, 0, 2.23, 0.51, 2.26, "metal", 48);
  for (let i = 0; i < 64; i++) {
    const a = (turn * i) / 64;
    k.box(cap, 2.25 * Math.sin(a), 5.24, 2.25 * Math.cos(a), 0.101, 0.39, 0.066, 0, a, "metal");
  }
}

function porcelain(k, seed) {
  const c = seed % 2 ? "#f9dfba" : "#1c6565",
    glaze = seed % 2 ? "#1a4c55" : "#f2cd72";
  k.shadow(0, 0, 0, 10.7, 9.7, 0.88);
  k.pot(
    c,
    0,
    0.035,
    0,
    [
      [0.005, 0],
      [1.84, 0.01],
      [2.29, 0.19],
      [3.27, 1.41],
      [3.84, 2.66],
      [3.94, 3.07],
      [3.9, 3.15],
      [3.69, 3.13],
      [3.59, 2.62],
      [3.27, 1.86],
      [2.08, 0.44],
      [0.001, 0.31],
    ],
    "glaze",
    44,
  );
  for (const [h, r] of [
    [0.45, 2.52],
    [0.57, 2.63],
    [2.76, 3.856],
    [3.1, 3.91],
  ])
    k.ring(glaze, 0, h, 0, r, 0.048, undefined, "glaze");
  for (let i = 0; i < 16; i++) {
    const stem = k.group(0, 0, 0, (i * turn) / 16);
    const g = stem.group(0, 1.77, 3.46, [0.44, 0, 0]);
    g.oval(i % 2 ? "#bb3a26" : glaze, 0, 0, 0.02, 0.192, 0.69, 0.072, [0, 0, 0.42], "paint", 10);
    g.oval(glaze, 0.47, -0.25, 0.04, 0.108, 0.41, 0.057, [0, 0, -0.55], "paint", 9);
    g.oval(glaze, 0.47, 0.51, 0.008, 0.102, 0.107, 0.049, 0, "satin", 8);
  }
  const rand = randomSequence(seed);
  for (let i = 0; i < 12; i++) {
    const angle = i * 2.4,
      r = 2.2 * Math.sqrt(1 - i / 12);
    const g = k.group(Math.cos(angle) * r, 2.17 + i * 0.125, Math.sin(angle) * r, angle, 0.51);
    if (i % 4 === 0) orange(g, 5 + i);
    else g.oval(i % 2 ? "#273351" : "#8c1d38", 0, 0.51, 0, 1.38, 1.34, 1.46, 0, "satin", 10);
  }
}

// The breakfast setting wraps the grid: two cups, fruit, cutlery and spilled
// cereal. Tall greenery breaks up the view down the first straight.
export function breakfast(k, high) {
  cloth(k.group(-12.9, -0.08, -7.55, 0.09));
  porcelain(k.group(-11.86, 0.044, -8.56, 0.19, 1.35), 1);
  prop(k.group(-9.92, -0.06, -18.96, -0.41, 1.44), "coffee", "#2b8b93", high);
  jar(k.group(-17.03, -0.076, -16.82, 0.1, 1.44), "#973433", "#bd8b38");
  spoon(k.group(-6.48, -0.076, -13.1, 0.08, 0.74));
  plant(k.group(-15.51, -0.08, -29, 0.2, 2.83), "#cb7840");
  prop(k.group(-6.93, -0.079, -32, 0.04, 1.28), "pancakes", null, high);
  plant(k.group(-5, -0.08, -53, 0.38, 3.28), "#984c30");
  plant(k.group(8.82, -0.08, -61, -0.58, 3.82), "#466253");
  ivy(k.group(1.6, 11.3, -53, 0, 1.8), 31, 14, 18);
  const fruit = k.group(10.47, -0.08, -11.65, -0.28, 1.17);
  orange(fruit, 3);
  orange(fruit.group(3.1, 0, -1.96, 0.14, 1.14), 5);
  prop(fruit.group(0.45, 0, 2.3, 0.52, 0.71), "citrus");
  prop(k.group(9.14, -0.024, -4.29, 0.1, 1.17), "blueberries", null, high);
  jar(k.group(17.1, -0.078, -9.6, 0.39, 1.65), "#91342c", "#205252");
  berry(k.group(-7.67, 0.022, -4.28, -0.38, 1.12), high);
  berry(k.group(-7.15, 0.083, -7.22, -0.27, 0.85), high);
  berry(k.group(-9.92, 0.1, -3.85, 0.09, 0.79), high);
  const rand = randomSequence(771);
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? -1 : 1;
    const g = k.group(side * (5.89 + rand() * 1.23), -0.047, -(1.3 + i * 1.35), rand() * turn);
    if (i % 3 === 0) prop(g.group(0, 0, 0, 0.1, 0.51), "blueberries", null, high);
    else crumbs(g, i + 12, high ? 19 : 12);
  }
  // An old sugar bowl on a bread board, beyond the next sweeper.
  porcelain(k.group(42, -0.07, -23, 0.3, 1.62), 2);
  plant(k.group(59, -0.068, -15, 1.2, 2.43), "#bf6336");
  plant(k.group(38, -0.068, 17, 0.6, 3.21), "#8a603e");
  for (const [x, z, r] of [
    [32, 4, 0.28],
    [51, -26, 0.6],
    [10, 19, -1.6],
  ]) {
    const group = k.group(x, -0.084, z, r, 1.2);
    jar(group, "#b54823", "#c8924d");
    spoon(group.group(-3.29, 0, 1.73, 0.12));
    berry(group.group(3.41, 0, 0.86, 0, 1.22), false);
  }
}
