import * as T from "three";
import { foliage, berry } from "./botany.js";
import { INK, MILK, YELLOW, PINK, TEAL, LEAF, PI, turn } from "./craft.js";
import { randomSequence } from "./surfaces.js";

const CREAM = "#fff3df",
  DARK = "#513049",
  ORANGE = "#f38328",
  SKY = "#57bceb";
const colors = [TEAL, PINK, YELLOW, "#7164b7", "#ec553b", SKY];
const tile = (k, c, x, y, z, w, h, d) => k.box(c, x, y, z, w, h, d, Math.min(w, h, d) * 0.13);

export function plant(k, c = TEAL) {
  k.shadow(0, 0, 0, 8.7, 7.9);
  k.pot(
    c,
    0,
    0,
    0,
    [
      [0.1, 0],
      [1.32, 0],
      [1.57, 0.14],
      [1.95, 2.7],
      [2.12, 2.76],
      [2.15, 3.05],
      [2.08, 3.16],
      [1.87, 3.14],
      [1.73, 2.76],
    ],
    "satin",
  );
  k.cyl("#654436", 0, 2.85, 0, 1.81, 0.16);
  k.ring(MILK, 0, 2.41, 0, 1.92, 0.048);
  foliage(k.group(0, 2.94), c === TEAL ? 1 : 7);
}

function coffee(k, c = TEAL) {
  k.shadow(0.18, 0.004, 0, 10, 9, 0.86);
  k.pot(
    CREAM,
    0,
    0,
    0,
    [
      [0, 0.03],
      [2.5, 0.04],
      [3.6, 0.24],
      [3.78, 0.41],
      [3.73, 0.5],
      [3.45, 0.49],
      [2.5, 0.33],
      [0, 0.25],
    ],
    "satin",
  );
  k.ring(c, 0, 0.452, 0, 3.48, 0.055);
  k.pot(
    c,
    0,
    0.28,
    0,
    [
      [0, 0],
      [1.88, 0],
      [2.16, 0.22],
      [2.47, 1.17],
      [2.59, 4.92],
      [2.56, 5.08],
      [2.4, 5.12],
      [2.31, 4.94],
      [2.32, 4.4],
    ],
    "satin",
  );
  k.ring(CREAM, 0, 5.37, 0, 2.49, 0.114);
  k.ring(YELLOW, 0, 4.86, 0, 2.6, 0.065);
  k.cyl("#5c281c", 0, 5.07, 0, 2.4, 0.08, 2.4, "syrup");
  k.ring("#e8b27d", 0, 5.13, 0, 2.24, 0.052);
  k.line(
    c,
    [
      [2.34, 4.39, 0],
      [3.55, 4.42, 0],
      [4.12, 3.41, 0],
      [3.72, 2.12, 0],
      [2.29, 1.43, 0],
    ],
    0.327,
    "satin",
    26,
  );
  for (let i = 0; i < 9; i++) {
    const g = k.group(0, 0, 0, (turn * i) / 9);
    for (let j = 0; j < 5; j++) {
      const a = (j * turn) / 5;
      g.oval(
        MILK,
        0.282 * Math.sin(a),
        2.95 + 0.282 * Math.cos(a),
        2.567,
        0.151,
        0.219,
        0.043,
        [0, 0, -a],
        "paint",
        8,
      );
    }
    g.oval(ORANGE, 0, 2.95, 2.616, 0.163, 0.163, 0.035);
  }
}

function blueberries(k) {
  for (let i = 0; i < 5; i++) {
    const x = Math.cos(2.4 * i) * i * 0.63,
      z = Math.sin(2.4 * i) * i * 0.45,
      r = 0.59 + 0.092 * Math.cos(i);
    k.shadow(x, 0.03, z, 2.48, 2.16);
    k.oval(i % 2 ? "#574896" : "#373365", x, r, z, r, r * 0.94, r);
    k.ring("#222343", x, r * 1.9, z, 0.185, 0.049, undefined, "paint", 9);
    k.oval("#96a1ca", x - r * 0.29, r * 1.61, z + r * 0.61, 0.071, 0.068, 0.071, 0, "light", 7);
  }
}

function pancakes(k) {
  const rng = randomSequence(65);
  k.shadow(0, 0.012, 0, 13, 12);
  k.pot(
    "#57c4c6",
    0,
    0,
    0,
    [
      [0, 0.02],
      [3.7, 0.02],
      [5.16, 0.29],
      [5.24, 0.51],
      [5.1, 0.59],
      [3.6, 0.21],
      [0, 0.2],
    ],
    "satin",
  );
  for (let j = 0; j < 6; j++) {
    const x = rng() * 0.29,
      z = rng() * 0.3,
      y = 0.44 + j * 0.51;
    k.pot("#dc8036", x, y, z, [
      [0, -0.2],
      [3.43, -0.23],
      [3.82, -0.12],
      [3.85, 0.13],
      [3.5, 0.33],
      [0, 0.35],
    ]);
    k.ring("#ffbc59", x, y + 0.027, z, 3.73, 0.133);
  }
  k.oval("#b24a1f", 0.13, 3.38, 0.35, 3.46, 0.125, 3.56, 0, "syrup");
  for (let i = 0; i < 11; i++) {
    const s = k.group(0.15, 3.44, 0.15, (turn * i) / 11 + 0.13);
    const h = 0.55 + 1.44 * rng();
    s.line(
      "#b64619",
      [
        [2.22, 0, 0],
        [3.39, -0.06, 0],
        [3.88, -0.29, 0],
        [3.91, -h, 0],
      ],
      0.12 + 0.128 * rng(),
      "syrup",
      8,
    );
  }
  k.box("#ffda4b", 0, 3.67, 0, 1.87, 0.42, 1.65, 0.16, 0.26, "satin");
  const berries = k.group(1.24, 3.43, 1.46, -0.44, 0.55);
  blueberries(berries);
}

function citrus(k) {
  k.shadow(0, 0, 0, 6.6, 4.7);
  const a = k.group(0, 2.16, 0, [1.28, 0, 0.37]);
  a.cyl("#ed6e22", 0, 0, 0, 2.18, 0.79, 2.14, "peel", 44);
  a.cyl("#fff0bc", 0, 0.402, 0, 2.07, 0.028);
  for (let j = 0; j < 10; j++) {
    const shape = new T.CylinderGeometry(
      1.94,
      1.94,
      0.033,
      6,
      1,
      false,
      (j * turn) / 10 + 0.025,
      turn / 10 - 0.054,
    );
    a.add(shape, j % 2 ? "#ff971a" : "#ffac21", [0, 0.439, 0], undefined, 1, "peel");
    // Tapered juice sacs catch the light independently of the rind.
    for (let i = 0; i < 15; i++) {
      const t = (i * 0.618 + j * 0.29) % 1,
        u = (i * 17.39 + j * 0.68) % 1;
      const p = a.group(0, 0, 0, ((j + 0.096 + 0.81 * t) * turn) / 10);
      p.oval(
        (i + j) % 3 ? "#ffae22" : "#ffcb42",
        0,
        0.461,
        0.38 + 1.35 * u,
        0.038 + 0.06 * u,
        0.021,
        0.12 + 0.098 * u,
        (t - 0.5) * 0.49,
        "peel",
        6,
      );
    }
  }
  a.cyl(MILK, 0, 0.476, 0, 0.17, 0.04);
}

function macaron(k, c) {
  k.shadow(0, 0.012, 0, 7.2, 6.6);
  for (let j = 0; j < 3; j++) {
    const a = k.group(0.32 * Math.sin(j * 3), j * 1.64, 0.1 * Math.cos(j));
    const color = [c, "#fc8c97", "#ffbd49"][j];
    a.cyl(CREAM, 0, 0.79, 0, 2.04, 0.46);
    for (let i of [-1, 1]) {
      a.oval(color, 0, 0.8 + i * 0.35, 0, 2.15, 0.473, 2.15, 0, "paint", 22);
      a.ring(color, 0, 0.8 + i * 0.23, 0, 2.01, 0.133);
    }
  }
}

export function books(k, count = 4) {
  k.shadow(0, 0.009, 0, 12, 10);
  for (let i = 0; i < count; i++) {
    const b = k.group(0, i * 1.12, 0, 0.14 * Math.cos(i * 2));
    b.box(CREAM, 0, 0.57, 0, 6.73, 0.75, 4.88, 0.08);
    for (const y of [0.48, 0.67]) b.box("#c6ae8f", 0, y, 2.443, 6.66, 0.018, 0.02);
    for (const y of [0.126, 0.995]) b.box(colors[i % 6], 0, y, 0, 7.16, 0.213, 5.16, 0.076);
    b.box(colors[i % 6], -3.44, 0.56, 0, 0.32, 1.037, 5.15, 0.149);
    for (const z of [-1.67, 1.65]) b.box(YELLOW, -3.608, 0.55, z, 0.014, 0.85, 0.155);
    b.box(i % 2 ? PINK : LEAF, 1.23, 0.7, 2.73, 0.64, 0.04, 0.68, 0, 0.05);
  }
}

function brick(k, color) {
  tile(k, color, 0, 0.75, 0, 4.38, 1.5, 2.27);
  for (const x of [-1.56, -0.52, 0.52, 1.56])
    for (const z of [-0.54, 0.54]) k.cyl(color, x, 1.62, z, 0.34, 0.31, 0.34, "satin", 12);
}

function bricks(k, c) {
  k.shadow(0, 0.008, 0, 9.3, 8.7);
  for (let i = 0; i < 4; i++)
    brick(k.group((i % 2) * 0.48, i * 1.52, 0, ((i % 2) * PI) / 2), [c, YELLOW, "#39a888", "#e94740"][i]);
}

function yarn(k, c) {
  k.shadow(0, 0.013, 0, 9, 7);
  k.oval(c, 0, 2.21, 0, 2.26, 2.24, 2.26, 0, "felt", 18);
  for (let i = 0; i < 16; i++)
    k.ring(
      i % 2 ? "#ffab64" : "#ff8368",
      0,
      2.21,
      0,
      2.213,
      0.059,
      [Math.cos(i * 0.32) * 1.32, i * 0.47, 0.65],
      "felt",
      18,
    );
  k.line(
    c,
    [
      [0.83, 1.69, 1.87],
      [1.45, 0.15, 1.18],
      [1.87, 0.11, 2.6],
      [2.3, 0.093, 2.8],
      [3.14, 0.085, 1.4],
    ],
    0.09,
  );
}

function bear(k, c) {
  const tan = "#bd7345",
    pale = "#ffcc84";
  k.shadow(0, 0.02, 0, 12, 9);
  k.oval(tan, 0, 2.98, 0, 2.33, 2.73, 1.83, 0, "felt", 21);
  k.oval(pale, 0, 2.92, 1.48, 1.46, 1.85, 0.45, 0, "felt");
  k.oval(tan, 0, 6.53, 0, 3.06, 2.72, 2.59, 0, "felt", 25);
  for (const s of [-1, 1]) {
    k.oval(tan, s * 2.15, 8.6, 0, 1.05, 1.11, 0.76, 0, "felt");
    k.oval(pale, s * 2.15, 8.64, 0.62, 0.74, 0.72, 0.24);
    k.oval(INK, s * 0.99, 6.89, 2.39, 0.31, 0.37, 0.22, 0, "satin");
    k.oval(CREAM, s * 0.99 - 0.061, 7.03, 2.61, 0.083, 0.083, 0.043, 0, "light", 7);
    k.oval(tan, s * 1.77, 1.28, 1.24, 1.18, 1.26, 1.67, 0, "felt");
    k.oval(pale, s * 1.77, 1.32, 2.69, 0.86, 0.89, 0.28, 0, "felt");
    k.oval(tan, s * 2.27, 3.56, 0.33, 0.79, 1.79, 0.81, [0.12, 0, s * 0.51], "felt");
    k.oval(c, s * 0.57, 4.53, 2.06, 0.81, 0.45, 0.22, [0, 0, s * 0.26]);
  }
  k.oval(c, 0, 4.46, 2.19, 0.47, 0.4, 0.32);
  k.oval(pale, 0, 5.94, 2.35, 1.21, 0.85, 0.54, 0, "felt");
  k.oval("#4a2d37", 0, 6.31, 2.89, 0.51, 0.31, 0.19, 0, "satin");
  k.line(
    DARK,
    [
      [-0.56, 5.94, 2.85],
      [-0.29, 5.75, 2.86],
      [0, 5.89, 2.9],
      [0.29, 5.75, 2.86],
      [0.56, 5.94, 2.85],
    ],
    0.05,
  );
}

function pencil(k, c) {
  k.shadow(0, 0, 0, 4.5, 4);
  k.cyl(c, 0, 2.3, 0, 0.83, 4.65, 0.83, "paint", 6);
  k.cyl("#efb875", 0, 5.28, 0, 0.205, 1.36, 0.837, "paint", 6);
  k.cyl(INK, 0, 6.26, 0, 0.031, 0.67, 0.205, "paint", 6);
  k.cyl("#ccc0ac", 0, 0.78, 0, 0.884, 0.6, 0.884, "metal");
  k.cyl(PINK, 0, 0.24, 0, 0.865, 0.5);
}
function cup(k) {
  k.shadow(0, 0.02, 0, 8, 7);
  k.cyl("#4a9fbf", 0, 1.63, 0, 1.89, 3.26, 1.66, "satin");
  k.ring(MILK, 0, 3.29, 0, 1.82, 0.12);
  for (let j = 0; j < 6; j++) {
    const a = (turn * j) / 6;
    pencil(
      k.group(
        0.65 * Math.sin(a),
        1.25 + 0.4 * Math.sin(j * 1.88),
        0.65 * Math.cos(a),
        [-0.22 * Math.cos(a), a, -0.25],
        0.89,
      ),
      colors[j],
    );
  }
}
function rocket(k, c) {
  k.shadow(0, 0.005, 0, 9, 8);
  k.pot(
    CREAM,
    0,
    0,
    0,
    [
      [0.5, 0.4],
      [1.24, 1.23],
      [1.95, 3.4],
      [2.03, 5.26],
      [1.66, 6.63],
      [0.42, 8.74],
      [0, 8.88],
    ],
    "satin",
  );
  k.pot(
    c,
    0,
    0,
    0,
    [
      [1.91, 6],
      [1.72, 6.62],
      [0.5, 8.76],
      [0, 8.97],
    ],
    "satin",
  );
  k.cyl(INK, 0, 0.776, 0, 1.02, 1.52, 1.34, "metal");
  k.oval(SKY, 0, 4.59, 2, 0.807, 0.807, 0.21, 0, "satin");
  k.ring(YELLOW, 0, 4.59, 2, 0.86, 0.16, [0, 0, 0], "metal");
  for (let i = 0; i < 3; i++)
    k.group(0, 0, 0, (turn * i) / 3 + 0.4).oval(c, 1.72, 1.92, 0, 0.82, 2.11, 0.33, [0, 0, -0.41]);
}
function planet(k, c) {
  k.shadow(0, 0.02, 0, 8, 7);
  k.cyl(INK, 0, 0.35, 0, 2.14, 0.73, 2.27, "satin");
  k.cyl(YELLOW, 0, 0.68, 0, 2.18, 0.12, 2.18, "metal");
  const shell = new T.Color(c),
    light = new T.Color("#ffe2b7"),
    shade = new T.Color("#441b54");
  const bands = (p, i) => {
    const y = p.getY(i) + 0.08 * Math.sin(p.getX(i) * 3 + 2 * p.getZ(i));
    const wave = Math.sin(y * 18) + 0.6 * Math.cos(y * 33);
    return shell.clone().lerp(wave > 0 ? light : shade, Math.min(0.78, Math.abs(wave) * 0.47));
  };
  k.oval(bands, 0, 3.49, 0, 2.84, 2.84, 2.84, [0.12, 0.15, -0.39], "satin", 42);
  for (let i = 0; i < 3; i++)
    k.ring([PINK, YELLOW, CREAM][i], 0, 3.49, 0, 3.79 + 0.29 * i, 0.14, [PI * 0.59, 0, 0.59], "light", 48);
}
function moon(k, c, high) {
  k.shadow(0, 0.01, 0, 12, 10);
  k.cyl("#734758", 0, 0.45, 0, 3.16, 0.88, 3.47);
  k.cyl("#e99447", 0, 0.83, 0, 3.21, 0.2, 3.26, "metal");
  k.cyl("#ffcd65", 0, 0.98, 0, 3.08, 0.12, 3.08, "light");
  // Bake the craters into the curved shade so they wrap around the lamp
  // on the back straight as well as on the approach.
  const dark = new T.Color("#dc732f"),
    milk = new T.Color("#fffbd7"),
    gold = new T.Color("#ffca61");
  const craters = Array.from({ length: 27 }, (_, i) => {
    const y = (i + 0.5) / 13.5 - 1,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    return [r * Math.cos(a), y, r * Math.sin(a), (0.081 + ((i * 11) % 7) * 0.033) ** 2];
  });
  const lamp = (p, i) => {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const v = 0.51 + 0.4 * y + 0.18 * x - 0.1 * z;
    const face = gold
      .clone()
      .lerp(milk, Math.min(1, Math.max(0, v + 0.035 * Math.sin((x + y * 2 + z) * 14))));
    for (const [a, b, d, r2] of craters) {
      const q = ((x - a) ** 2 + (y - b) ** 2 + (z - d) ** 2) / r2;
      if (q < 1.46) return q < 0.95 ? face.lerp(dark, 0.25 + 0.25 * q) : face.lerp(milk, 0.82);
    }
    return face;
  };
  k.oval(lamp, 0, 5, 0, 4.74, 4.73, 4.74, 0, "light", high ? 74 : 48);
}

const draw = {
  plant,
  coffee,
  berries: (k, c, hi) => berry(k, hi),
  blueberries,
  pancakes,
  citrus,
  macaron,
  books: (k) => books(k),
  bricks,
  yarn,
  bear,
  cup,
  rocket,
  planet,
  moon,
};
export function prop(k, name, color, high) {
  draw[name](k, color, high);
}
