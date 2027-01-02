import * as T from "three";
import { foliage, berry } from "./botany.js";
import { INK, MILK, YELLOW, PINK, TEAL, LEAF, PI, turn } from "./craft.js";
import { grid, steps, ring, lerp, smooth, bell } from "./toys-shape.js";
import { randomSequence } from "./surfaces.js";

const CREAM = "#fff3df",
  DARK = "#513049",
  ORANGE = "#f38328",
  SKY = "#57bceb";
const colors = [TEAL, PINK, YELLOW, "#7164b7", "#ec553b", SKY];
const tile = (k, c, x, y, z, w, h, d) => k.box(c, x, y, z, w, h, d, Math.min(w, h, d) * 0.13);

export function plant(k, c = TEAL, high = k.high) {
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
  foliage(k.group(0, 2.94), c === TEAL ? 1 : 7, high);
}

// Two glazes that met in the kiln: a pale lip, a speckled belly and a darker
// foot where the colour pooled.
function glaze(colour) {
  const c = new T.Color(colour),
    pale = c.clone().offsetHSL(0.012, 0, 0.13),
    deep = c.clone().multiplyScalar(0.55),
    clay = new T.Color("#d9a878"),
    out = new T.Color();
  return (p, i) => {
    const x = p.getX(i),
      y = p.getY(i),
      a = Math.atan2(p.getZ(i), x);
    const wave = 0.17 * Math.sin(a * 5) + 0.1 * Math.sin(a * 11 + 1.7);
    out.copy(c).lerp(deep, smooth(1.5, 0.25, y + wave));
    out.lerp(pale, smooth(3.7, 4.6, y + wave));
    return out.lerp(clay, smooth(0.17, 0.1, y));
  };
}

function coffee(k, c = TEAL, high) {
  const cream = new T.Color(CREAM),
    shade = new T.Color("#d9b9a0"),
    tone = new T.Color();
  k.shadow(0.18, 0.004, 0, 10, 9, 0.86);
  k.shadow(0.1, 0.008, 0, 7.4, 7.1, 0.62);
  // The saucer dips around the foot of the cup and turns up at the rim.
  k.pot(
    (p, i) => tone.copy(cream).lerp(shade, smooth(3.1, 2.1, Math.hypot(p.getX(i), p.getZ(i))) * 0.8),
    0,
    0,
    0,
    [
      [0, 0.03],
      [2.35, 0.04],
      [2.5, 0.13],
      [3.5, 0.27],
      [3.8, 0.43],
      [3.77, 0.52],
      [3.45, 0.45],
      [2.55, 0.29],
      [2.4, 0.33],
      [0, 0.25],
    ],
    "glaze",
  );
  for (const [r, t] of [
    [3.63, 0.045],
    [3.4, 0.022],
  ])
    k.ring(c, 0, 0.11 + r * 0.108, 0, r, t, undefined, "glaze");
  const body = glaze(c);
  k.pot(
    body,
    0,
    0.28,
    0,
    [
      [0, 0.02],
      [1.82, 0],
      [1.92, 0.08],
      [1.93, 0.17],
      ...steps(0, 1, high > 1 ? 22 : 10).map((t) => [
        2.06 + 0.5 * smooth(-0.12, 0.42, t) + 0.07 * Math.sin(t * PI),
        0.26 + 4.62 * t,
      ]),
      [2.67, 5.04],
      [2.64, 5.15],
      [2.53, 5.17],
      [2.42, 5.05],
      [2.33, 4.4],
    ],
    "glaze",
  );
  // A worn enamel edge, with the clay showing through.
  k.ring("#fbe7bf", 0, 5.425, 0, 2.585, 0.062, undefined, "glaze");
  const crema = new T.Color("#8a4a22"),
    foam = new T.Color("#f4d3a4"),
    dark = new T.Color("#3b170d");
  k.add(
    grid(steps(0.001, 2.42, high > 1 ? 20 : high ? 14 : 8), ring(k.around(2.4, 24)), (r, a) => [
      r * Math.cos(a),
      5.03 + 0.07 * smooth(2.25, 2.42, r),
      r * Math.sin(a),
    ], { wrap: true, out: () => [0, 1, 0] }),
    (p, i) => {
      const x = p.getX(i) * 0.5,
        y = p.getZ(i) * 0.5,
        r = Math.hypot(x, y);
      // A poured leaf, folded into the crema.
      const leaf = bell(Math.hypot(x, y * 0.8) - 0.18, 0.14) + bell(Math.hypot(x, y * 0.8) - 0.56, 0.1);
      return tone
        .copy(dark)
        .lerp(crema, 0.55 + 0.45 * smooth(0.7, 1.15, r))
        .lerp(foam, 0.9 * Math.min(1, leaf) * smooth(1, 0.7, r));
    },
    null,
    null,
    1,
    "syrup",
  );
  // The handle is pulled from one strap of clay and flares where it joins.
  const spine = new T.CatmullRomCurve3(
    [
      [2.3, 4.25, 0],
      [3.0, 4.52, 0],
      [3.83, 4.42, 0],
      [4.24, 3.62, 0],
      [4.06, 2.62, 0],
      [3.3, 1.86, 0],
      [2.1, 1.5, 0],
    ].map((v) => new T.Vector3(...v)),
  );
  const q = new T.Vector3(),
    d = new T.Vector3(),
    path = spine.getSpacedPoints(40);
  k.add(
    grid(steps(0, 1, high > 1 ? 44 : high ? 28 : 16), ring(high > 1 ? 20 : high ? 14 : 8), (t, a) => {
      spine.getPointAt(t, q);
      spine.getTangentAt(t, d);
      const flare = 1 + 0.75 * smooth(0.16, 0, t) + 0.75 * smooth(0.86, 1, t);
      const u = 0.25 * flare * Math.cos(a),
        w = 0.42 * flare * Math.sin(a);
      return [q.x - d.y * u, q.y + d.x * u, w];
    }, { wrap: true, out: (x, y, z) => {
      const near = path.reduce((a, b) => (Math.hypot(x - b.x, y - b.y) < Math.hypot(x - a.x, y - a.y) ? b : a));
      return [x - near.x, y - near.y, z];
    } }),
    c,
    [0, 0, 0],
    undefined,
    1,
    "glaze",
  );
  for (let i = 0; i < 9; i++) {
    const g = k.group(0, 0, 0, (turn * i) / 9);
    for (let j = 0; j < 5; j++) {
      const a = (j * turn) / 5;
      g.oval(
        MILK,
        0.282 * Math.sin(a),
        2.95 + 0.282 * Math.cos(a),
        2.665 - 0.03 * Math.abs(Math.sin(a)),
        0.151,
        0.219,
        0.043,
        [0, 0, -a],
        "glaze",
        high > 1 ? 12 : 8,
      );
    }
    g.oval(ORANGE, 0, 2.95, 2.7, 0.163, 0.163, 0.045, 0, "glaze");
  }
}

// Skin with a powdery bloom on top, and the little star left by the flower.
function blueberries(k, c, high) {
  const bloom = new T.Color("#8c9cd0"),
    tone = new T.Color();
  for (let i = 0; i < 5; i++) {
    const x = Math.cos(2.4 * i) * i * 0.63,
      z = Math.sin(2.4 * i) * i * 0.45,
      r = 0.59 + 0.092 * Math.cos(i),
      skin = new T.Color(i % 2 ? "#4b3c92" : "#2c2d63");
    k.shadow(x, 0.03, z, 2.48, 2.16);
    const g = k.group(x, r * 0.95, z, [0.34 * Math.sin(i * 2.2), i, 0.3 * Math.cos(i * 1.7)]);
    g.oval(
      (p, n) => {
        const u = p.getX(n) / r,
          v = p.getY(n) / r,
          w = p.getZ(n) / r;
        const wiped = 0.5 + 0.5 * Math.sin(u * 4.1 + i) * Math.cos(w * 3.3 - v * 2);
        return tone.copy(skin).lerp(bloom, smooth(-0.5, 0.9, v) * 0.52 * wiped);
      },
      0,
      0,
      0,
      r,
      r * 0.92,
      r,
      0,
      "satin",
    );
    g.oval("#1b1a3c", 0, r * 0.9, 0, 0.13, 0.025, 0.13, 0, "felt", 8);
    for (let j = 0; j < (high ? 5 : 3); j++)
      g.group(0, r * 0.91, 0, (turn * j) / (high ? 5 : 3)).oval(
        "#3a3b78",
        0,
        0.02,
        0.16,
        0.085,
        0.03,
        0.09,
        [-0.55, 0, 0],
        "satin",
        7,
      );
  }
}

// The sheet of syrup follows the top, rolls over the edge and runs down in
// heavy drips. Thickness and colour come from one height field.
function syrupSheet(k, top, radius, high) {
  const drips = [
    [0.02, 1.75, 0.085],
    [0.34, 0.6, 0.07],
    [0.74, 2.3, 0.1],
    [1.2, 1.05, 0.08],
    [1.53, 0.45, 0.06],
    [1.96, 1.6, 0.09],
    [2.42, 0.75, 0.07],
    [2.86, 2.1, 0.1],
    [3.34, 0.95, 0.08],
    [3.72, 1.5, 0.085],
    [4.2, 0.55, 0.07],
    [4.62, 1.85, 0.095],
    [5.06, 0.8, 0.075],
    [5.42, 1.35, 0.085],
    [5.84, 0.5, 0.065],
  ];
  const bend = 0.3,
    arc = (bend * PI) / 2;
  const reach = (a) => {
    let l = 0.1 + 0.07 * Math.sin(a * 7 + 1);
    for (const [at, length, w] of drips) {
      const d = Math.atan2(Math.sin(a - at), Math.cos(a - at));
      l += length * Math.exp(-((Math.abs(d) / w) ** 4)) + 0.1 * bell(d, w * 2.1);
    }
    return radius - bend + arc + l;
  };
  const along = [...steps(0.001, 0.72, 5), ...steps(0.76, 1, high > 1 ? 22 : high ? 13 : 7)];
  const angles = ring(high > 1 ? 300 : high ? 168 : 84);
  const thick = new T.Color("#9c3f0c"),
    thin = new T.Color("#f0a035"),
    tone = new T.Color(),
    depth = [];
  const sheet = grid(along, angles, (t, a) => {
    const end = reach(a),
      far = smooth(0.3, 1.6, end - radius),
      l = t * end,
      left = end - l;
    // Rounded rim, with a heavy bead at the tip of every long drip.
    const body = 0.085 * Math.sqrt(Math.min(1, left / 0.13)) + 0.11 * far * bell(left - 0.2, 0.17);
    depth.push(body);
    const flat = Math.min(l, radius - bend),
      round = Math.min(Math.max(0, l - (radius - bend)) / bend, PI / 2),
      down = Math.max(0, l - (radius - bend) - arc);
    const r = flat + (bend + body) * Math.sin(round),
      y = top - bend + (bend + body) * Math.cos(round) - down;
    return [r * Math.cos(a), y, r * Math.sin(a)];
  }, { wrap: true, out: (x, y, z) => [x * 0.4, 1, z * 0.4] });
  k.add(
    sheet,
    (p, i) => tone.copy(thin).lerp(thick, smooth(0.03, 0.12, depth[i])),
    null,
    null,
    1,
    "syrup",
  );
}

function pancakes(k, c, high) {
  const rng = randomSequence(65);
  const brown = new T.Color("#a24e17"),
    gold = new T.Color("#f0b45c"),
    rim = new T.Color("#c8702a"),
    tone = new T.Color();
  k.shadow(0, 0.012, 0, 13, 12);
  k.shadow(0, 0.016, 0, 10, 9.6, 0.6);
  k.pot(
    "#57c4c6",
    0,
    0,
    0,
    [
      [0, 0.02],
      [3.55, 0.02],
      [3.7, 0.1],
      [5.16, 0.33],
      [5.26, 0.5],
      [5.12, 0.58],
      [3.7, 0.26],
      [3.5, 0.2],
      [0, 0.2],
    ],
    "glaze",
  );
  k.ring("#e9fbf0", 0, 0.505, 0, 4.86, 0.035, undefined, "glaze");
  const section = high > 1 ? 20 : high ? 12 : 7;
  for (let j = 0; j < 6; j++) {
    const x = rng() * 0.29 - 0.1,
      z = rng() * 0.3 - 0.1,
      y = 0.5 + j * 0.51,
      phase = rng() * turn;
    // Browned faces, a pale soft side, and an edge that is never quite round.
    const face = [];
    const cake = grid(steps(0, 1, section), ring(k.around(3.8, 36)), (t, a) => {
      const wobble = 1 + 0.012 * Math.sin(3 * a + phase) + 0.007 * Math.sin(7 * a + phase * 2);
      const bow = lerp(-PI / 2, PI / 2, smooth(0.06, 0.94, t));
      const r = t < 0.06 || t > 0.94 ? 0.01 : (3.55 + 0.33 * Math.cos(bow) ** 0.75) * wobble;
      const puff = 0.245 + 0.018 * Math.sin(5 * a + phase + j);
      face.push(Math.sin(bow) + 0.14 * Math.sin(a * 9 + phase) + 0.1 * Math.sin(a * 21 - phase));
      return [r * Math.cos(a), puff * Math.sign(Math.sin(bow)) * Math.abs(Math.sin(bow)) ** 0.8, r * Math.sin(a)];
    }, { wrap: true, out: (px, py, pz) => [px * 0.2, py * 6, pz * 0.2] });
    k.add(
      cake,
      (p, i) => {
        const f = Math.abs(face[i]);
        return tone
          .copy(gold)
          .lerp(rim, smooth(0.34, 0.68, f) * 0.85)
          .lerp(brown, smooth(0.6, 0.95, f));
      },
      [x, y, z],
      undefined,
      1,
      "sugar",
    );
  }
  syrupSheet(k.group(0.05, 0, 0.05), 3.43, 4.07, high);
  // Butter, just starting to slide.
  k.oval("#f7bf3f", 0.12, 3.5, 0.1, 1.55, 0.07, 1.4, 0.3, "syrup");
  k.box("#ffe173", 0, 3.76, 0, 1.87, 0.46, 1.65, 0.19, [0.05, 0.26, -0.04], "glaze");
  const berries = k.group(1.5, 3.47, 1.5, -0.44, 0.55);
  blueberries(berries, null, high);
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

function macaron(k, c, high) {
  k.shadow(0, 0.012, 0, 7.2, 6.6);
  const tone = new T.Color();
  for (let j = 0; j < 3; j++) {
    const a = k.group(0.32 * Math.sin(j * 3), j * 1.64, 0.1 * Math.cos(j));
    const color = new T.Color([c, "#fc8c97", "#ffbd49"][j]),
      crumb = color.clone().lerp(new T.Color("#fff3df"), 0.35);
    a.pot(CREAM, 0, 0.8, 0, steps(-1, 1, 8).map((t) => [2.0 + 0.07 * Math.sqrt(1 - t * t), 0.21 * t]), "satin");
    for (const i of [-1, 1]) {
      // A smooth domed shell over the crackled foot that rises in the oven.
      const dome = steps(0, 1, high > 1 ? 12 : high ? 8 : 5).map((t) => {
        const v = (t * PI) / 2;
        return [2.15 * Math.cos(v) ** 0.62, i * (0.36 + 0.47 * Math.sin(v) ** 0.9)];
      });
      a.pot(color, 0, 0.8, 0, i > 0 ? dome : dome.reverse(), "paint");
      a.add(
        grid(
          steps(-1, 1, high > 1 ? 6 : high ? 4 : 3),
          ring(k.around(2, 40)),
          (t, v) => {
            const frill = 0.5 * Math.sin(v * 37 + j + t * 3) + 0.4 * Math.sin(v * 61 - t * 5);
            const r = 2.03 + (0.15 + 0.045 * frill) * Math.sqrt(1 - t * t * 0.9);
            return [r * Math.cos(v), 0.8 + i * (0.29 + t * 0.11), r * Math.sin(v)];
          },
          { wrap: true, out: (x, y, z) => [x, 0, z] },
        ),
        (p, n) => tone.copy(color).lerp(crumb, 0.35 + 0.4 * Math.sin(n * 12.9)),
        null,
        null,
        1,
        "sugar",
      );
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
      if (q < 2) {
        face.lerp(dark, smooth(1.02, 0.72, q) * (0.22 + 0.24 * q));
        face.lerp(milk, 0.8 * bell(q - 1.16, 0.3));
      }
    }
    return face;
  };
  k.oval(lamp, 0, 5, 0, 4.74, 4.73, 4.74, 0, "light", high > 1 ? 180 : high ? 72 : 48);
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
