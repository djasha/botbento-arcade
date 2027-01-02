import * as T from "three";
import { INK, MILK, YELLOW, PINK, TEAL, PI, turn, inLane } from "./craft.js";
import { grid, steps, ring } from "./toys-shape.js";
import { randomSequence } from "./surfaces.js";
import { ivy } from "./botany.js";

const cherry = "#df403b",
  jade = "#108177",
  cream = "#ffebbc";
const carnival = [cherry, cream, TEAL, YELLOW, PINK, "#153f63"];
const bulbs = ["#ffb95e", "#ffd586", "#ffe4a8", "#ffbe79"];

// Droop the wire under the weight of the pennants. Its ends are tied to
// props or posts, well above the highest passing driver.
function garland(k, width, sag, n, flags = false, night = false) {
  const pos = (u) => [width * (u - 0.5), -Math.sin(u * PI) * sag, 0.31 * Math.sin(u * turn)];
  k.line(night ? "#a19bd4" : "#775443", steps(0, 1, 18).map(pos), 0.046, "satin", 24);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const g = k.group(...pos(u), [
      0.09 * Math.sin(i),
      Math.sin(i * 3.1) * 0.44,
      -Math.atan((Math.cos(u * PI) * sag * PI) / width),
    ]);
    if (flags && i % 2 === 0) {
      const w = Math.min(0.99, (width / n) * 0.82);
      g.add(
        grid(steps(0, 1, 5), [-1, 0, 1], (x, y) => [
          y * w * (1 - x) + 0.18 * x,
          -1.85 * w * x,
          0.14 * Math.sin(y + 2.1 * x),
        ]),
        carnival[(i / 2) % 6],
        null,
        null,
        1,
        "fabric",
      );
      g.box("#ffdda1", 0, -0.078, 0, w * 1.94, 0.118, 0.074);
    } else {
      g.cyl(INK, 0, -0.13, 0, 0.112, 0.29, 0.118, "metal", 7);
      g.oval(
        night ? ["#87ecff", "#f28dff", "#ffdb69"][i % 3] : bulbs[i % 4],
        0,
        -0.426,
        0,
        0.192,
        0.28,
        0.192,
        0,
        "bulb",
        9,
      );
    }
  }
}

function doughnut(k, high) {
  // A cut doughnut set upright. Its wavy glaze is a separate curved skin.
  const roll = (u, v, puff = 0) => {
    const section = 2.31 + 0.087 * Math.sin(10 * u + v) + 0.018 * Math.sin(u * 23 - v * 3) + puff;
    const r = 9.18 + section * Math.cos(v);
    return [r * Math.cos(u), r * Math.sin(u), section * Math.sin(v) * 0.84];
  };
  const arc = steps(-0.012, PI + 0.012, high > 1 ? 300 : high ? 210 : 88);
  const pastry = grid(arc, ring(26), roll, { wrap: true });
  const toasted = new T.Color("#ae4314"),
    bread = new T.Color("#ffc268"),
    shade = new T.Color();
  k.add(
    pastry,
    (p, i) =>
      shade.lerpColors(toasted, bread, 0.42 + 0.27 * Math.sin(2.5 * p.getZ(i)) + 0.084 * Math.sin(i * 13.8)),
    null,
    null,
    1,
    "sugar",
  );
  const icing = grid(arc, steps(0, 1, 17), (u, t) => {
    const edge = 2.52 + 0.19 * Math.sin(u * 23) + 0.37 * Math.cos(u * 23) ** 4;
    const start = -0.27 + 0.11 * Math.cos(u * 13);
    return roll(u, start + t * (edge - start), 0.12);
  });
  const syrup = new T.Color("#e75872"),
    rose = new T.Color("#ff9da5");
  k.add(
    icing,
    (p, i) => shade.lerpColors(syrup, rose, 0.6 + 0.26 * Math.cos(i / 92)),
    null,
    null,
    1,
    "syrup",
  );
  const rand = randomSequence(910);
  for (let i = 0; i < (high ? 185 : 92); i++) {
    const u = PI * (0.03 + 0.94 * rand()),
      v = 0.5 + rand() * 1.95;
    const g = k.group(...roll(u, v, 0.19), [0, 0, u]);
    g.oval(carnival[i % 6], 0, 0, 0, 0.063, 0.224, 0.066, [0, PI / 2 - v, rand() * PI], "satin", 6);
  }
  for (const s of [-1, 1]) k.shadow(s * 9.1, 0.035, 0, 9, 7, 0.9);
}

function toaster(k) {
  k.shadow(0, 0, 0, 25, 17, 0.92);
  k.box("#372638", 0, 0.43, 0, 15, 0.84, 8, 0.35);
  k.box("#8cdfca", 0, 5.25, 0, 16.3, 9.98, 9.1, 2.1, 0, "satin");
  k.box(jade, 0, 2.05, 0, 16.42, 2.83, 9.14, 1.36, 0, "satin");
  k.box("#efc584", 0, 2.52, 0, 16.5, 0.22, 9.25, 0.1, 0, "metal");
  k.box("#f7dabb", 0, 10.06, 0, 13.13, 0.53, 5.57, 0.25, 0, "chrome");
  for (const side of [-1, 1]) {
    k.box("#32212a", 0, 10.35, side * 1.28, 12.33, 0.16, 1.86, 0.078);
    const toast = k.group(side * 0.16, 10.48, side * 1.28, [0, 0, -side * 0.044], side === 1 ? 0.79 : 0.86);
    for (const j of [0, 1]) {
      const layer = toast.group(0, 0, 0.063 * j, 0, 1 - j * 0.081);
      const c = j ? "#ffd692" : "#9d4021";
      layer.box(c, 0, 1.81, 0, 12.16, 6.11, 1.61, 0.71, 0, "sugar");
      for (const m of [-1, 1]) layer.oval(c, m * 2.52, 4.52, 0, 4.28, 2.36, 0.91, 0, "sugar", 18);
    }
    const rand = randomSequence(7002);
    for (let i = 0; i < 65; i++) {
      const s = 0.049 + rand() * 0.07;
      toast.oval("#d29255", (rand() - 0.5) * 9.41, rand() * 4.21, 0.85, s, s * 0.71, 0.048, 0, "sugar", 6);
    }
  }
  const dial = k.group(3.76, 5.52, 4.52);
  dial.ring("#fff0ad", 0, 0, 0.09, 1.52, 0.194, [0, 0, 0], "metal");
  dial.cyl(cherry, 0, 0, 0.33, 1.25, 0.67, 1.33, "satin", 34, [PI / 2, 0, 0]);
  for (let i = -5; i <= 5; i++) dial.group(0, 0, 0, [0, 0, i * 0.42]).box(INK, 0, 2.06, 0, 0.091, 0.36, 0.13);
  dial.box(MILK, 0.49, 0.59, 0.69, 0.172, 0.72, 0.084, 0, [0, 0, -0.61]);
  for (let j = 0; j < 4; j++) k.box(jade, -2.83, 4.65 + j * 0.48, 4.51, 5.36, 0.235, 0.22, 0.11);
  k.box(INK, 8.17, 5.2, 0, 0.19, 6.11, 0.47);
  k.box("#db3d33", 9.1, 7.44, 0, 2.34, 0.62, 3.54, 0.29, 0, "satin");
}

// Piped cushion with a pinched border and cotton tufts. The same geometry
// supplies the supports of the fort and the pillows by the starting grid.
function cushion(k, c) {
  const round = (x) => Math.sign(x) * Math.abs(x) ** 0.52;
  const shape = (latitude, a) => {
    const u = round(Math.cos(latitude)),
      x = round(Math.cos(a)) * u,
      y = round(Math.sin(a)) * u;
    const puff = 1 - 0.21 * Math.exp(-32 * (x * x + y * y));
    return [x * 4.29, y * 3.82, 1.47 * round(Math.sin(latitude)) * puff];
  };
  const points = grid(steps(-PI / 2, PI / 2, 20), ring(38), shape, {
    wrap: true,
    out: (x, y, z) => [x, y, z],
  });
  k.add(points, c, null, null, 1, "felt");
  k.line(
    "#ffe3a2",
    steps(0, turn, 45).map((a) => shape(0, a)),
    0.076,
    "felt",
    60,
  );
  for (const s of [-1, 1]) {
    k.oval("#f9d880", 0, 0, 1.18 * s, 0.33, 0.32, 0.115, 0, "felt", 10);
    k.oval(c, 0, 0, 1.27 * s, 0.21, 0.21, 0.065, 0, "felt", 10);
  }
}

function fort(k) {
  for (const side of [-1, 1]) {
    const stand = k.group(side * 9.34, 0, 0);
    stand.shadow(0, 0.026, 0, 10, 16, 0.91);
    for (const s of [-1, 1]) {
      cushion(
        stand.group(0, 4.62, s * 3.49, [0, PI / 2, 0.016], 1.21),
        side > 0 ? (s > 0 ? jade : "#f18d23") : s > 0 ? cherry : "#a46197",
      );
      stand.cyl("#b56141", 0, 5.1, s * 5.5, 0.13, 10, 0.12, "paint", 12);
    }
  }
  const top = (u, v) => [
    u * 11,
    9.49 + 3.45 * (1 - Math.abs(u)) + 0.21 * Math.cos(u * 22) - 1.5 * v * (1 - v),
    v * 14 - 7,
  ];
  const colors = [jade, "#f7dfa3", "#db6647", cream];
  for (let i = 0; i < 16; i++) {
    const a = 2 * (i / 16) - 1,
      b = 2 * ((i + 1) / 16) - 1;
    k.add(grid(steps(a, b, 4), steps(0, 1, 8), top), colors[i % 4], null, null, 1, "fabric");
    k.line(cream, [top(a, 1), top((a + b) * 0.5, 1.006), top(b, 1)], 0.057, "felt", 6);
  }
  garland(k.group(0, 9.58, 6.97), 19, 2.28, 17, true);
  garland(k.group(0, 9.25, 1.7), 19, 1.02, 16);
  garland(k.group(0, 9.24, -5.7), 19, 1.28, 13);
}

function planets(k, high) {
  // A mobile made of brass wire and hand-painted wooden spheres.
  k.line(
    "#ffcb77",
    [
      [-13.8, 14.4, 0],
      [0, 16.3, 1.2],
      [15, 14.4, 0],
    ],
    0.13,
    "metal",
  );
  k.line(
    "#9884cc",
    [
      [0, 16.3, 1.2],
      [0, 49, 1.2],
    ],
    0.06,
    "metal",
    3,
  );
  const c = new T.Color(),
    light = new T.Color();
  for (const [x, y, z, r, paint, tilt] of [
    [-12.5, 6.6, 0, 4.87, "#e85b74", -0.24],
    [-4.7, 10.6, 1, 1.65, "#39c4da", 0],
    [2.4, 12.9, 1.1, 2.38, "#ffa133", 0],
    [8.49, 8.65, 0, 1.45, "#825acd", 0],
    [13.17, 10.86, 0, 3.54, "#294eaa", 0.34],
  ]) {
    const base = new T.Color(paint);
    light.copy(base).lerp(new T.Color("#ffdec5"), 0.61);
    k.line(
      "#b9add4",
      [
        [x, y, z],
        [x, 16.35 - 0.01 * x * x, 1.2 - 0.0065 * x * x],
      ],
      0.046,
      "metal",
      2,
    );
    const g = k.group(x, y, z, [0, 0.04 * Math.sin(x), tilt], r);
    g.oval(
      (p, i) => {
        const s = p.getY(i) * 37 + Math.cos(p.getX(i) * 6 + p.getZ(i) * 4);
        const tint = 0.18 + 0.106 * Math.sin(s * 0.42) + 0.074 * Math.cos(s * 1.17);
        return c.lerpColors(base, light, tint);
      },
      0,
      0,
      0,
      1,
      1,
      1,
      0,
      "satin",
      high ? 42 : 25,
    );
    if (tilt)
      for (let j = 0; j < 4; j++)
        g.ring(
          ["#fad293", "#fd8499", "#ceafff", "#ffe4a3"][j],
          0,
          0,
          0,
          1.14 + 0.127 * j,
          j === 1 ? 0.069 : 0.035,
          [-PI / 2 - 0.078, 0, 0],
          j === 3 ? "bulb" : "satin",
          44,
        );
  }
}

function observatory(k, track) {
  for (const [i, d] of [226, 231, 236, 241].entries()) {
    const g = inLane(k, track, d);
    for (const [r, t, c, m] of [
      [7.26, 0.43, "#302155", "metal"],
      [7.06, 0.118, i % 2 ? "#f788dd" : "#55d8fb", "bulb"],
      [7.6, 0.092, "#adbdfd", "satin"],
    ]) {
      g.add(new T.TorusGeometry(r, t, 8, 50, PI), c, [0, 0, m === "bulb" ? 0.39 : 0], undefined, 1, m);
    }
    for (let j = 0; j <= 16; j++) {
      const p = g.group(0, 0, 0.391, [0, 0, (j * PI) / 16]);
      p.box(j % 2 === 0 ? "#ffe086" : "#93bcff", 7.44, 0, 0, 0.18, 0.116, 0.14, 0, 0, "bulb");
    }
    for (const side of [-1, 1]) {
      g.box("#463584", side * 7.44, 0.37, 0, 2.63, 1.44, 2.36, 0.42);
      g.box("#f5b477", side * 7.44, 0.58, 0, 2.72, 0.15, 2.39, 0.07, 0, "light");
    }
  }
}

function lamp(k) {
  k.cyl("#b13e5d", 0, 0.43, 0, 3.31, 0.86, 3.79, "satin");
  k.ring("#e5b264", 0, 0.82, 0, 3.12, 0.15, undefined, "metal");
  k.cyl("#7d474d", 0, 6.14, 0, 0.21, 11.86, 0.46, "metal");
  k.cyl("#fd9464", 0, 11.25, 0, 2.6, 6.3, 5.36, "fabric", 40);
  k.oval("#ffe2a3", 0, 8.1, 0, 5.16, 0.19, 5.16, 0, "bulb", 24);
  for (const [y, r] of [
    [8.11, 5.34],
    [14.4, 2.6],
  ])
    k.ring(cream, 0, y, 0, r, 0.12, undefined, "satin");
  for (let i = 0; i < 32; i++) {
    const a = (turn * i) / 32;
    const g = k.group(0, 0, 0, a);
    g.line(
      "#ffe7a9",
      [
        [0, 8.1, 5.37],
        [0, 14.39, 2.62],
      ],
      0.045,
      "felt",
      2,
    );
    if (i % 2 === 0) g.oval("#ffdc99", 0, 7.81, 5.35, 0.105, 0.28, 0.105, 0, "bulb", 7);
  }
}

export function landmarks(track, art, high, taken) {
  // Reserve the footprint before the loose tabletop items are scattered.
  function reserve(d, x, r) {
    const p = track.sample(d, x);
    taken.push({ x: p.x, z: p.z, r });
  }
  function prop(d, x, r, angle, scale = 1) {
    const p = track.sample(d, x);
    reserve(d, x, r);
    return art.group(p.x, -0.075, p.z, p.yaw + angle, scale);
  }
  function gateway(d, which) {
    for (const side of [-1, 1]) reserve(d, side * 9.6, 5.63);
    which(inLane(art, track, d), high);
  }
  function string(d, night = false) {
    const g = inLane(art, track, d);
    for (const side of [-1, 1]) {
      const pole = g.group(side * 7.5, 0, 0);
      pole.cyl("#a7522a", 0, 5.5, 0, 0.103, 11.63, 0.19, "satin", 10);
      pole.oval(YELLOW, 0, 11.42, 0, 0.29, 0.29, 0.29, 0, "metal", 10);
      for (let j = 0; j < 4; j++)
        pole.cyl(j % 2 ? cherry : MILK, 0, 0.44 + 0.69 * j, 0, 0.36, 0.71, 0.37, "satin", 10);
    }
    garland(g.group(0, 11.08, 0), 15, 2.37, 15, true, night);
  }
  if (track.id === "toast") {
    gateway(95, doughnut);
    toaster(prop(194, -17.1, 9.5, 1.06, 1.08));
    string(249);
    ivy(art.group(-1.7, 15.95, -44, 0.35, 1.92), 11, 21, 23);
    ivy(art.group(8.7, 10.9, -51, -0.39, 1.35), 12, 16, 19);
    garland(art.group(28, 19, -54, -0.22), 47, 4.57, 24, true);
  } else if (track.id === "sofa") {
    gateway(163, fort);
    gateway(270, fort);
    lamp(prop(38, -21.6, 7.6, 0, 1.24));
    lamp(prop(203, 15.7, 7.6, 0, 1.31));
    cushion(prop(36, 16.36, 6.44, -0.33, 1.47).group(0, 3.96, 0, [-0.14, 0, 0.11]), "#29aab3");
    cushion(prop(314, -14.5, 7.44, 0.4, 1.53).group(0, 4.06, 0, [0.18, 0, 0.22]), "#fc9641");
    garland(art.group(0, 17.1, -37, 0.2), 42, 5.23, 23, true);
    string(93);
    string(304);
  } else {
    planets(inLane(art, track, 44), high);
    planets(inLane(art, track, 153), high);
    planets(inLane(art, track, 334), high);
    for (const d of [44, 153, 334]) for (const x of [-12, 12]) reserve(d, x, 5.88);
    for (const d of [226, 236, 241]) for (const x of [-8, 8]) reserve(d, x, 5.6);
    observatory(art, track);
    for (const d of [37, 93, 191, 271, 321, 388]) string(d, true);
    garland(art.group(0, 19, -34, 0.68), 47, 7.7, 23, false, true);
    garland(art.group(4, 14.74, -32, -0.64), 47, 4.18, 22, false, true);
  }
}
