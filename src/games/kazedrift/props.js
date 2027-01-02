import { coneX, HALF, RAMP, random } from "./course.js";
import { Clay, join, raw } from "./shape.js";

// Everything built by people: vans, cones, the guard rail, poles and wires,
// signs, the harbour town. Grey paint takes an instance colour; values above 1
// glow by themselves.
const DARK = "#2b3149", GLASS = "#31517f", SHINE = "#9fd0f2", STEEL = "#c3cad8", TIRE = "#2a2d3c";
// Panes add 2 to blue: the shader paints the sky and the trees into them.
const PANE = [0.17, 0.27, 2.42];
const LIGHT = [1.3, 1.22, 1.02], TAIL = "#d8434a", TAIL_LIT = [1.5, 0.2, 0.24];
const grey = v => [v, v, v];

/** A body from levels [y, half width, front z, back z]. Front is -z. Anything stuck on it follows its curve. */
function shell(k, levels, { power = 7, sides = 56, color } = {}) {
  sides = k.few(sides, 16);
  const e = 2 / power;
  k.sheet(levels.map(([y, w, f, b]) => Array.from({ length: sides }, (_, s) => {
    const a = (s / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
    return [Math.sign(c) * Math.abs(c) ** e * w, y, (f + b) / 2 + (Math.sign(q) * Math.abs(q) ** e * (b - f)) / 2];
  })), { wrap: true, caps: true, color, flip: false });
  const at = (y, pick) => {
    for (let i = 1; i < levels.length; i++) if (y <= levels[i][0]) { const a = levels[i - 1], b = levels[i], t = Math.max(0, (y - a[0]) / (b[0] - a[0])); return a[pick] + (b[pick] - a[pick]) * t; }
    return levels.at(-1)[pick];
  };
  /** A point `u` across one face at height y, `lift` off the paint. Sides are measured along z. */
  const on = (face, u, y, lift = 0) => {
    const w = at(y, 1), f = at(y, 2), b = at(y, 3), m = (f + b) / 2, d = (b - f) / 2, end = face === "front" ? -1 : 1;
    let x, z;
    if (face === "front" || face === "back") { x = Math.max(-w, Math.min(w, u)); z = end * (1 - Math.abs(x / w) ** power) ** (1 / power); x /= w; }
    else { z = Math.max(-1, Math.min(1, (u - m) / d)); x = (face === "left" ? -1 : 1) * (1 - Math.abs(z) ** power) ** (1 / power); }
    const nx = (Math.sign(x) * Math.abs(x) ** (power - 1)) / w, nz = (Math.sign(z) * Math.abs(z) ** (power - 1)) / d, l = Math.hypot(nx, nz) || 1;
    return [x * w + (nx / l) * lift, y, m + z * d + (nz / l) * lift];
  };
  return { on, breaks: levels.map(l => l[0]), width: y => at(y, 1) };
}
/** Rows across a face, wound to look outwards. */
const outward = face => face === "front" || face === "right";
/** A painted panel on a shell. Corners are [across, height]: bottom start, bottom end, top end, top start. */
function panel(k, body, face, [a, b, c, d], paint, lift = 0.008, { across = 6, up = 2, color } = {}) {
  across = k.few(across, 1); up = k.few(up, 1);
  k.paint(paint);
  const y0 = Math.min(a[1], b[1]), y1 = Math.max(c[1], d[1]), ts = [];
  for (let i = 0; i <= up; i++) ts.push(i / up);
  // Bend where the body bends, so the paint never shows through.
  for (const y of body.breaks) { const t = (y - y0) / (y1 - y0); if (t > 0.02 && t < 0.98) ts.push(t); }
  ts.sort((p, q) => p - q);
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  k.sheet(ts.map(t => { const l = mix(a, d, t), r = mix(b, c, t); return Array.from({ length: across + 1 }, (_, i) => { const q = mix(l, r, i / across); return body.on(face, q[0], q[1], lift); }); }), { flip: !outward(face), color });
}
/** A round patch on a shell: lamps, wheel arches, a badge. `dome` swells its middle. */
function disc(k, body, face, x, y, r, paint, lift = 0.01, { dome = 0, inner = 0, sides = 20, rows = 3, tall = 1, cut } = {}) {
  sides = k.few(sides, 8); rows = k.few(rows, 1);
  k.paint(paint);
  const grid = [];
  for (let j = 0; j <= rows; j++) { const t = inner + (1 - inner) * (1 - j / rows); grid.push(Array.from({ length: sides }, (_, s) => { const a = (s / sides) * Math.PI * 2; return body.on(face, x + Math.cos(a) * r * t, Math.max(cut ?? -9, y + Math.sin(a) * r * t * tall), lift + dome * (1 - t * t)); })); }
  k.sheet(grid, { wrap: true, flip: !outward(face) });
}
/** A bar bent around the front or back: bumpers and chrome. Its profile is a list of [height, lift]. */
function bar(k, body, face, reach, profile, paint, across = 20) {
  across = k.few(across, 6);
  k.paint(paint);
  const rows = profile.map(([y, lift]) => Array.from({ length: across + 1 }, (_, i) => body.on(face, Math.sin((i / across - 0.5) * Math.PI) * reach * body.width(y), y, lift)));
  k.sheet(rows, { flip: !outward(face) });
  for (const i of [0, across]) { const end = rows.map(r => r[i]), f = k.count; end.forEach(q => k.vert(...q, (i ? 1 : -1), 0, 0)); for (let j = 1; j < end.length - 1; j++) (i ? face === "front" : face !== "front") ? k.tri(f, f + j + 1, f + j) : k.tri(f, f + j, f + j + 1); }
}
function wheel(k, x, y, z, r, w, hub = "#e6eaf2") {
  const s = Math.sign(x), o = x + (s * w) / 2;
  if (k.detail < 1) { k.paint(TIRE).rod(x, y, z, r, w, { axis: "x", sides: 24 }); k.paint(hub).rod(o + s * 0.008, y, z, r * 0.58, 0.016, { axis: "x", sides: 20 }); return; }
  k.paint(TIRE).rod(x, y, z, r, w, { axis: "x", sides: 24, bevel: 0.035 });
  k.paint("#8c95aa").rod(o, y, z, r * 0.66, 0.016, { axis: "x", sides: 20 });
  k.paint(hub).rod(o + s * 0.008, y, z, r * 0.58, 0.016, { axis: "x", sides: 20 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.paint("#6b748c").rod(o + s * 0.014, y + Math.cos(a) * r * 0.4, z + Math.sin(a) * r * 0.4, r * 0.085, 0.014, { axis: "x", sides: 8 }); }
  k.paint(hub).rod(o + s * 0.016, y, z, r * 0.2, 0.03, { axis: "x", sides: 12, bevel: 0.008 });
}
/** Two round eyes: a chrome ring, a glass lens, and light in the middle of it. */
function eyes(k, body, { y, x, r, night }) {
  for (const s of [-1, 1]) {
    disc(k, body, "front", s * x, y, r * 1.24, "#eef1f7", 0.012, { dome: 0.045, inner: 0.74, rows: 3 });
    if (k.detail === 1) disc(k, body, "front", s * x, y, r, "#58648a", 0.03, { rows: 2 });
    disc(k, body, "front", s * x, y, r * 0.92, night ? [1.36, 1.24, 1.02] : "#d4e3f3", 0.034, { dome: 0.03 });
    if (!night) disc(k, body, "front", s * x, y + r * 0.06, r * 0.56, LIGHT, 0.056, { dome: 0.014 });
  }
}
const plate = (k, body, face, y) => { panel(k, body, face, [[-0.17, y - 0.08], [0.17, y - 0.08], [0.17, y + 0.08], [-0.17, y + 0.08]], "#ffd23e", 0.062, { across: 2, up: 1 }); if (k.detail === 1) for (const [a, b] of [[-0.12, -0.05], [-0.03, 0.04], [0.06, 0.12]]) panel(k, body, face, [[a, y - 0.035], [b, y - 0.035], [b, y + 0.03], [a, y + 0.03]], DARK, 0.067, { across: 1, up: 1 }); };
/** Side panels for both flanks from one list. Points run front to back. */
const flank = (k, body, [a, b, c, d], paint, lift, more) => { panel(k, body, "left", [[a[0], a[1]], [b[0], b[1]], [c[0], c[1]], [d[0], d[1]]], paint, lift, more); panel(k, body, "right", [[a[0], a[1]], [b[0], b[1]], [c[0], c[1]], [d[0], d[1]]], paint, lift, more); };
function mirrors(k, x, y, z) {
  for (const s of [-1, 1]) {
    k.paint(DARK).box(s * (x - 0.05), y - 0.03, z + 0.01, 0.12, 0.03, 0.03, 0.01);
    k.paint(grey(1)).loft([[s * x, y, z - 0.06, 0.05, 0.04], [s * x, y, z - 0.045, 0.085, 0.07], [s * x, y, z + 0.01, 0.095, 0.08], [s * x, y, z + 0.03, 0.095, 0.08]], { axis: "z", sides: 14, power: 3 });
  }
}

/** A kei van, 3.4 m long, grinning. */
export function vanGeometry(night = false, detail = 1) {
  const k = new Clay(detail), fine = detail === 1, white = raw("#fbfaf4"), levels = [[0.24, 0.62, -1.56, 1.6], [0.31, 0.715, -1.68, 1.68], [0.84, 0.74, -1.71, 1.7], [0.975, 0.738, -1.695, 1.7], [0.9755, 0.738, -1.695, 1.7], [1.06, 0.73, -1.64, 1.69], [1.62, 0.675, -1.2, 1.62], [1.8, 0.63, -1.02, 1.54], [1.87, 0.53, -0.86, 1.4]];
  const body = shell(k, levels, { color: t => (t * (levels.length - 1) < 3.5 ? grey(1) : white) });
  panel(k, body, "front", [[-0.655, 1.07], [0.655, 1.07], [0.6, 1.66], [-0.6, 1.66]], DARK, 0.012, { across: 18, up: 3 });
  panel(k, body, "front", [[-0.62, 1.1], [0.62, 1.1], [0.57, 1.63], [-0.57, 1.63]], PANE, 0.022, { across: 18, up: 3 });
  if (fine) for (const [a, b] of [[-0.5, -0.06], [0.06, 0.5]]) panel(k, body, "front", [[a, 1.1], [b, 1.15], [b, 1.17], [a, 1.12]], DARK, 0.026, { up: 1 });
  bar(k, body, "front", 0.985, [[0.955, 0.004], [0.96, 0.02], [0.99, 0.02], [0.995, 0.004]], "#eef1f7");
  flank(k, body, [[-1.32, 1.1], [-0.56, 1.1], [-0.56, 1.58], [-0.98, 1.58]], PANE, 0.01);
  flank(k, body, [[-0.48, 1.1], [0.42, 1.1], [0.42, 1.58], [-0.48, 1.58]], PANE, 0.01);
  flank(k, body, [[0.5, 1.1], [1.42, 1.1], [1.36, 1.58], [0.5, 1.58]], PANE, 0.01);
  if (fine) for (const z of [-0.52, 0.46]) flank(k, body, [[z - 0.009, 0.36], [z + 0.009, 0.36], [z + 0.009, 1.62], [z - 0.009, 1.62]], DARK, 0.005, { across: 1 });
  if (fine) for (const z of [-0.68, 0.3]) flank(k, body, [[z, 0.9], [z + 0.12, 0.9], [z + 0.12, 0.93], [z, 0.93]], "#eef1f7", 0.024, { across: 2, up: 1 });
  flank(k, body, [[-0.72, 0.62], [0.74, 0.62], [0.74, 0.67], [-0.72, 0.67]], white, 0.008, { across: 10, up: 1 });
  panel(k, body, "back", [[-0.58, 1.12], [0.58, 1.12], [0.54, 1.6], [-0.54, 1.6]], PANE, 0.01);
  eyes(k, body, { y: 0.72, x: 0.5, r: 0.12, night });
  panel(k, body, "front", [[-0.3, 0.66], [0.3, 0.66], [0.33, 0.79], [-0.33, 0.79]], DARK, 0.012);
  if (fine) for (const y of [0.692, 0.738]) panel(k, body, "front", [[-0.29, y], [0.29, y], [0.3, y + 0.018], [-0.3, y + 0.018]], "#cdd4e2", 0.02, { up: 1 });
  plate(k, body, "front", 0.47); plate(k, body, "back", 0.62);
  for (const s of [-1, 1]) {
    panel(k, body, "front", [[s * 0.54 - 0.085, 0.5], [s * 0.54 + 0.085, 0.5], [s * 0.54 + 0.085, 0.555], [s * 0.54 - 0.085, 0.555]], "#ff9d3b", 0.02, { up: 1 });
    panel(k, body, "back", [[s * 0.6 - 0.05, 0.72], [s * 0.6 + 0.05, 0.72], [s * 0.6 + 0.05, 1.0], [s * 0.6 - 0.05, 1.0]], night ? TAIL_LIT : TAIL, 0.02);
  }
  for (const z of [-1.1, 1.12]) for (const side of ["left", "right"]) disc(k, body, side, z, 0.31, 0.345, "#262c45", 0.012, { cut: 0.25, rows: fine ? 3 : 1, sides: 24 });
  for (const z of [-1.1, 1.12]) for (const s of [-1, 1]) wheel(k, s * 0.655, 0.28, z, 0.28, 0.2);
  for (const f of ["front", "back"]) bar(k, body, f, 0.94, [[0.27, 0.01], [0.28, 0.06], [0.38, 0.065], [0.395, 0.01]], "#f3f4f8");
  mirrors(k, 0.84, 1.16, -1.24);
  // A roof rack with a surfboard: it is that kind of coast.
  for (const z of [-0.5, 0.95]) { k.paint(STEEL).block(0, 1.96, z, 1.1, 0.035, 0.05); if (fine) for (const s of [-1, 1]) k.block(s * 0.48, 1.9, z, 0.05, 0.14, 0.05); }
  k.paint("#fff6e0").loft([[0.1, 2.0, 1.5, 0.03, 0.02], [0.1, 2.005, 1.15, 0.2, 0.028], [0.1, 2.0, 0.2, 0.26, 0.032], [0.1, 2.01, -0.9, 0.2, 0.03], [0.1, 2.06, -1.3, 0.03, 0.02]], { axis: "z", sides: 14 });
  k.paint("#ff7a59").box(0.1, 2.032, 0.2, 0.05, 0.012, 2.2, 0.004);
  return k.geometry();
}

/** A round little hatchback with a cream roof. */
export function carGeometry(night = false, detail = 1) {
  const k = new Clay(detail), fine = detail === 1, cream = raw("#fdf7ea"), levels = [[0.2, 0.58, -1.46, 1.48], [0.28, 0.69, -1.6, 1.6], [0.55, 0.735, -1.67, 1.65], [0.72, 0.73, -1.62, 1.63], [0.84, 0.705, -1.42, 1.58], [0.9, 0.685, -1.04, 1.52], [1.1, 0.645, -0.76, 1.38], [1.3, 0.59, -0.47, 1.18], [1.3005, 0.59, -0.47, 1.18], [1.385, 0.52, -0.28, 1.0], [1.425, 0.38, -0.08, 0.8]];
  const body = shell(k, levels, { power: 4.2, color: t => (t * (levels.length - 1) > 7.5 ? cream : grey(1)) });
  panel(k, body, "front", [[-0.6, 0.905], [0.6, 0.905], [0.525, 1.29], [-0.525, 1.29]], DARK, 0.012, { across: 18, up: 3 });
  panel(k, body, "front", [[-0.56, 0.925], [0.56, 0.925], [0.49, 1.272], [-0.49, 1.272]], PANE, 0.022, { across: 18, up: 3 });
  if (fine) for (const [a, b] of [[-0.44, -0.05], [0.07, 0.46]]) panel(k, body, "front", [[a, 0.92], [b, 0.955], [b, 0.972], [a, 0.937]], DARK, 0.028, { up: 1 });
  flank(k, body, [[-0.68, 0.94], [0.16, 0.94], [0.16, 1.27], [-0.3, 1.27]], PANE, 0.01);
  flank(k, body, [[0.24, 0.94], [1.1, 0.94], [0.9, 1.27], [0.24, 1.27]], PANE, 0.01);
  if (fine) flank(k, body, [[0.191, 0.33], [0.209, 0.33], [0.209, 1.28], [0.191, 1.28]], DARK, 0.005, { across: 1 });
  if (fine) flank(k, body, [[0.02, 0.76], [0.14, 0.76], [0.14, 0.79], [0.02, 0.79]], "#eef1f7", 0.026, { across: 2, up: 1 });
  flank(k, body, [[-0.66, 0.5], [0.68, 0.5], [0.68, 0.535], [-0.66, 0.535]], cream, 0.01, { across: 10, up: 1 });
  panel(k, body, "back", [[-0.5, 0.95], [0.5, 0.95], [0.44, 1.26], [-0.44, 1.26]], PANE, 0.012);
  eyes(k, body, { y: 0.62, x: 0.47, r: 0.118, night });
  panel(k, body, "front", [[-0.24, 0.56], [0.24, 0.56], [0.27, 0.67], [-0.27, 0.67]], DARK, 0.012);
  if (fine) for (const y of [0.583, 0.625]) panel(k, body, "front", [[-0.24, y], [0.24, y], [0.25, y + 0.018], [-0.25, y + 0.018]], "#cdd4e2", 0.02, { up: 1 });
  if (fine) disc(k, body, "front", 0, 0.745, 0.042, "#eef1f7", 0.014, { dome: 0.012, sides: 14, rows: 2 });
  plate(k, body, "front", 0.43); plate(k, body, "back", 0.56);
  for (const s of [-1, 1]) {
    disc(k, body, "front", s * 0.47, 0.43, 0.045, "#ff9d3b", 0.014, { dome: 0.02, sides: 14, rows: 2 });
    disc(k, body, "back", s * 0.5, 0.68, 0.095, "#eef1f7", 0.008, { dome: 0.02, rows: 2 });
    disc(k, body, "back", s * 0.5, 0.68, 0.075, night ? TAIL_LIT : TAIL, 0.02, { dome: 0.02, rows: 2 });
  }
  for (const z of [-1.02, 1.04]) for (const side of ["left", "right"]) disc(k, body, side, z, 0.3, 0.335, "#262c45", 0.014, { cut: 0.21, rows: fine ? 3 : 1, sides: 24 });
  for (const z of [-1.02, 1.04]) for (const s of [-1, 1]) wheel(k, s * 0.64, 0.27, z, 0.27, 0.19, "#fdf7ea");
  for (const f of ["front", "back"]) bar(k, body, f, 0.86, [[0.25, 0.01], [0.26, 0.055], [0.33, 0.065], [0.345, 0.01]], "#e9edf5");
  mirrors(k, 0.77, 0.99, -0.66);
  return k.geometry();
}
export const paints = ["#7fd0c0", "#ff8f74", "#f7c948", "#8fb8f0", "#f4f1e8"].map(raw);

export function coneGeometry() {
  const k = new Clay(), orange = "#ff6a2b", white = "#fff8ee";
  k.paint("#e2541d").box(0, 0.022, 0, 0.4, 0.044, 0.4, 0.016);
  const r = y => 0.155 - (y / 0.66) * 0.123;
  for (const [a, b, c] of [[0.04, 0.2, orange], [0.2, 0.3, white], [0.3, 0.42, orange], [0.42, 0.52, white], [0.52, 0.66, orange]]) k.paint(c).loft([[0, a, 0, r(a)], [0, b, 0, r(b)]], { sides: 14, caps: false });
  k.paint(orange).loft([[0, 0.66, 0, r(0.66)], [0, 0.668, 0, 0.006]], { sides: 14, caps: false });
  return k.geometry();
}

function ramp(k, track, at) {
  const rows = [], s = {}, n = 10, w = at.half;
  const tall = t => RAMP.height * t * t * (1.6 - 0.6 * t);
  for (let i = 0; i <= n; i++) {
    const t = i / n, d = at.d - RAMP.length * (1 - t);
    rows.push([-w, w].map(o => { track.sample(d, at.x + o, s); return [s.x, s.y + tall(t) + 0.02, s.z]; }));
  }
  k.paint("#f3c98b").sheet(rows, { flip: true });
  // Painted arrows up the slope.
  for (const a of [0.3, 0.56, 0.8]) for (const q of [-1, 1]) {
    const line = [];
    for (let i = 0; i <= 4; i++) { const u = i / 4, row = []; for (const e of [0, 0.1]) { const t = a + e - u * 0.12, d = at.d - RAMP.length * (1 - t); track.sample(d, at.x + q * u * w * 0.7, s); row.push([s.x, s.y + tall(t) + 0.035, s.z]); } line.push(row); }
    k.paint("#ff6f4d").sheet(line, { flip: q > 0 });
  }
  for (const q of [-1, 1]) {
    const side = rows.map((r, i) => { const p = q < 0 ? r[0] : r[1], t = i / n; return [p, [p[0], p[1] - tall(t) - 0.03, p[2]]]; });
    k.paint("#b9804f").sheet(side, { flip: q > 0 });
  }
  const lip = rows[n], foot = lip.map(p => [p[0], p[1] - RAMP.height - 0.04, p[2]]);
  k.paint("#8d5d3d").sheet([lip, foot], { flip: true });
}

/** Push a frame on the road: x right, y up, -z along the road. */
function onRoad(k, track, d, side, y, make, turn = 0) {
  const s = track.sample(d, side, {});
  k.push(s.x, y ?? s.y, s.z, 0, -s.yaw + turn, 0);
  make(s);
  k.pop();
}
/** A flat rectangle facing ±z. The paint shows from both sides. */
const pane = (k, x, y, z, w, h) => { const n = Math.sign(z) || 1, f = k.count; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.vert(x + (i * w) / 2, y + (j * h) / 2, z, 0, 0, n); k.tri(f, f + 1, f + 2); k.tri(f, f + 2, f + 3); };
/** An open post: round enough for its size, and nothing at the ends nobody sees. */
const post = (k, x, y, z, r, length, sides = 6, r2 = r) => k.loft([[x, y - length / 2, z, r], [x, y + length / 2, z, r2]], { sides, caps: false });

function house(k, rng, night, fine, w = 7, h = 3, d = 6) {
  const wall = ["#f4ead6", "#e9dccb", "#dfe6ea", "#f0d9c0"][Math.floor(rng() * 4)], tile = ["#4b5b86", "#5a6a8f", "#8a4f4a", "#3f5f6e"][Math.floor(rng() * 4)], two = rng() < 0.55, top = two ? h * 1.9 : h;
  const glow = night > 0.1 ? [1.28, 0.85, 0.5] : raw("#4a6a96");
  k.paint("#a8a3a0").block(0, -1.1, 0, w + 0.3, 2.6, d + 0.3);
  k.paint(wall).block(0, 0.2 + top / 2, 0, w, top, d);
  const roof = (y, rw, rd, rise) => {
    const a = rw / 2 + 0.55, b = rd / 2 + 0.6;
    for (const s of [-1, 1]) k.paint(tile).sheet([[[-a, y - 0.1, s * b], [a, y - 0.1, s * b]], [[-a, y + rise, 0], [a, y + rise, 0]]], { flip: s < 0 });
    for (const s of [-1, 1]) k.paint("#54607f").sheet([[[-a, y - 0.24, s * b], [a, y - 0.24, s * b]], [[-a, y - 0.1, s * b], [a, y - 0.1, s * b]]], { flip: s < 0 });
    for (const s of [-1, 1]) { const f = k.count; k.paint(wall); k.vert(s * (rw / 2), y - 0.1, rd / 2, s, 0, 0); k.vert(s * (rw / 2), y - 0.1, -rd / 2, s, 0, 0); k.vert(s * (rw / 2), y + rise - 0.15, 0, s, 0, 0); s > 0 ? k.tri(f, f + 1, f + 2) : k.tri(f, f + 2, f + 1); }
    k.paint("#3b4766").block(0, y + rise, 0, rw + 1.2, 0.2, 0.3);
  };
  roof(0.3 + top, w, d, 1.7);
  if (two) for (const s of [-1, 1]) k.paint(tile).sheet([[[-w / 2 - 0.4, h + 0.05, s * (d / 2 + 1)], [w / 2 + 0.4, h + 0.05, s * (d / 2 + 1)]], [[-w / 2 - 0.4, h + 0.5, s * (d / 2)], [w / 2 + 0.4, h + 0.5, s * (d / 2)]]], { flip: s < 0 });
  for (const s of [-1, 1]) for (let f = 0; f < (two ? 2 : 1); f++) for (const x of [-w * 0.27, w * 0.27]) {
    const y = 1.55 + f * h * 0.92, on = rng() < 0.75;
    if (fine) k.paint("#6b5a52").block(x, y, s * (d / 2 + 0.02), 1.7, 1.2, 0.1);
    k.paint(on ? glow : raw("#33486f")); pane(k, x, y, s * (d / 2 + 0.09), 1.5, 1);
    if (fine) { k.paint("#6b5a52"); pane(k, x, y, s * (d / 2 + 0.11), 0.06, 1); }
  }
}
function vending(k, fine) {
  for (const [x, c] of [[-0.56, "#e8484f"], [0.56, "#3f86d8"]]) {
    k.paint(c); if (fine) k.box(x, 0.95, 0, 1.0, 1.85, 0.72, 0.03); else k.block(x, 0.95, 0, 1.0, 1.85, 0.72);
    k.paint([1.22, 1.24, 1.2]); pane(k, x, 1.28, 0.38, 0.84, 0.9);
    if (!fine) continue;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) { k.paint(["#ff6a4d", "#2f9e6e", "#3a78d0", "#f2b93b", "#a663c9"][(i * 2 + r) % 5]); pane(k, x - 0.32 + i * 0.16, 1.02 + r * 0.28, 0.41, 0.085, 0.17); }
    k.paint(DARK).block(x, 0.42, 0.36, 0.6, 0.2, 0.03);
  }
}
function busStop(k, fine) {
  k.paint("#b9a489");
  for (const x of [-1.5, 1.5]) for (const z of [-0.5, 0.5]) k.block(x, 1.1, z, 0.1, 2.4, 0.1);
  k.paint("#cf6a4e"); if (fine) k.box(0, 2.4, 0.1, 3.7, 0.12, 1.9, 0.04); else k.block(0, 2.4, 0.1, 3.7, 0.12, 1.9);
  k.paint("#d9c6a6").block(0, 1.1, -0.52, 3, 1.7, 0.06);
  k.paint("#8fbf9f").block(0, 1.45, -0.47, 1.1, 0.7, 0.04);
  k.paint("#9a7b5e").block(0, 0.45, -0.2, 2.6, 0.08, 0.45);
  k.paint(STEEL); post(k, 2.3, 1.15, 0.5, 0.035, 2.3, 5);
  const sides = fine ? 20 : 8;
  k.paint("#ff8a5c").rod(2.3, 2.35, 0.5, 0.32, 0.05, { axis: "z", sides });
  k.paint("#ffffff").rod(2.3, 2.35, 0.53, 0.24, 0.04, { axis: "z", sides });
}
function torii(k, s = 1, fine = true) {
  k.push(0, 0, 0, 0, 0, 0, s);
  const red = "#e0472f", sides = fine ? 10 : 5;
  for (const x of [-1.7, 1.7]) { k.paint(red).loft([[x * 1.05, -1, 0, 0.2], [x, 3.7, 0, 0.16]], { sides, caps: false }); k.paint("#33384f").rod(x * 1.045, 0.1, 0, 0.25, 0.5, { sides }); }
  k.paint(red).block(0, 2.85, 0, 4.3, 0.24, 0.2).block(0, 3.3, 0, 0.3, 0.7, 0.12);
  const n = fine ? 8 : 4, beam = (y, h, d, c, l) => { const rows = []; for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, e = u * u * 0.22; rows.push([[u * l, y + e, d], [u * l, y + h + e, d], [u * l, y + h + e, -d], [u * l, y + e, -d]]); } k.paint(c).sheet(rows, { wrap: true, caps: true, flip: false }); };
  beam(3.62, 0.24, 0.16, red, 2.5);
  beam(3.86, 0.16, 0.24, "#33384f", 2.72);
  k.pop();
}
function lighthouse(k, night) {
  k.paint("#8d93a8").loft([[0, -3, 0, 2.6], [0, 0.4, 0, 2.2]], { sides: 12, caps: false });
  const r = t => 1.7 - t * 0.75;
  for (const [a, b, c] of [[0, 0.3, "#fbfbf6"], [0.3, 0.45, "#e5524a"], [0.45, 0.72, "#fbfbf6"], [0.72, 0.85, "#e5524a"], [0.85, 1, "#fbfbf6"]]) k.paint(c).loft([[0, 0.4 + a * 11, 0, r(a)], [0, 0.4 + b * 11, 0, r(b)]], { sides: 14, caps: false });
  k.paint("#e8ebf2").rod(0, 11.5, 0, 1.45, 0.22, { sides: 14 });
  k.paint(night > 0.1 ? [1.4, 1.25, 0.85] : raw("#cfe9f5")).rod(0, 12.3, 0, 0.72, 1.4, { sides: 10, caps: false });
  k.paint("#e5524a").loft([[0, 13, 0, 1], [0, 13.5, 0, 0.66], [0, 13.95, 0, 0.1]], { sides: 12 });
}
function boat(k, colour) {
  const rows = [], n = 6;
  for (let i = 0; i <= n; i++) { const t = i / n, w = 1.15 * Math.sqrt(Math.sin(Math.min(1, t * 1.15 + 0.1) * 1.5708)), z = -3.6 + t * 7, lift = 0.7 * (1 - t) ** 2; rows.push([[-w, 0.95 + lift, z], [-w * 0.72, 0, z + 0.3 * (1 - t)], [w * 0.72, 0, z + 0.3 * (1 - t)], [w, 0.95 + lift, z]]); }
  k.paint(colour).sheet(rows, { flip: false });
  const deck = rows.map(r => [[r[0][0] * 0.96, r[0][1] - 0.18, r[0][2]], [r[3][0] * 0.96, r[3][1] - 0.18, r[3][2]]]);
  k.paint("#e8d3ae").sheet(deck, { flip: false });
  k.paint("#fdfdf8").block(0, 1.55, 1.3, 1.3, 1.5, 1.6);
  k.paint(GLASS); pane(k, 0, 1.8, 0.47, 1.05, 0.5);
  k.paint(STEEL); post(k, 0, 2.9, 1.2, 0.05, 2.2, 3);
}

/** The mouth of the tunnel the run starts from, under its own green hill. */
function tunnel(k, grass) {
  const hole = [], out = [], n = 16, W = 9.4, H = 8.2;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI, c = Math.cos(a), q = Math.sin(a), s = Math.min(W / Math.max(1e-3, Math.abs(c)), H / Math.max(1e-3, q)); hole.push([c * 6.5, q * 5.9, 0]); out.push([c * s, q * s, 0]); }
  const ring = (d, k2) => hole.map(([x, y]) => [x * k2, y * k2, d]);
  k.paint("#b7bfcf").sheet([ring(-0.02, 1), out.map(([x, y]) => [x, y, -0.02])], { flip: true });
  k.paint("#dfe4ee").sheet([ring(-0.3, 1), ring(-0.3, 1.09)], { flip: true }).sheet([ring(-0.3, 1.09), ring(0, 1.09)], { flip: true });
  k.paint("#3b4260").sheet([ring(-0.3, 1), ring(0.35, 1)], { flip: false });
  k.sheet([ring(0.35, 1), ring(0.35, 0.72), ring(0.35, 0.01)], { flip: true, color: r => raw(r < 0.3 ? "#2a3156" : "#141931") });
  k.paint("#cfd6e2").block(0, H + 0.05, 0, W * 2 + 0.5, 0.45, 0.8).block(0, 7.1, -0.1, 4.2, 0.9, 0.12);
  k.ball(0, -3, 17, 46, 17.5, 16.5, { sides: 24, rows: 7, part: 0.58, color: u => (u < 0.5 ? grass[2] : u < 0.72 ? grass[1] : grass[0]) });
}

/**
 * All fixed structures, built twice along the road in pieces of 20 m: with every bolt for
 * what is close, and with the big shapes only for what is far. Landmarks at sea stand alone.
 */
export const PIECE = 20;
export function buildStructures({ track, land, mood }) {
  const rng = random(track.seed + 19), pieces = [[], []], s = {}, t = {}, lampAt = [], lanterns = [], taken = [], last = Math.ceil((track.size + 20) / PIECE);
  const index = d => Math.max(0, Math.min(last, Math.floor((d + 60) / PIECE)));
  for (let i = 0; i <= last; i++) for (const list of pieces) list.push(new Clay());
  const both = (d, make) => { for (const lod of [0, 1]) make(pieces[lod][index(d)], lod === 0); };
  const put = (d, side, y, make, turn) => both(d, (k, fine) => onRoad(k, track, d, side, y, () => make(k, fine), turn));
  const night = mood.night, lamps = mood.lamps > 0, festival = night > 0.9;
  /** Hang a paper lantern in the frame `k` is in. `hue` runs from amber to red. */
  const hang = (k, d, x, y, z, size, hue) => { const m = k.m.elements; lanterns.push({ d, x: m[0] * x + m[4] * y + m[8] * z + m[12], y: m[1] * x + m[5] * y + m[9] * z + m[13], z: m[2] * x + m[6] * y + m[10] * z + m[14], yaw: Math.atan2(m[8], m[0]), size, hue }); };

  // W-section rail along the sea side.
  const section = [[0.03, 0.42], [-0.05, 0.47], [-0.05, 0.53], [0.02, 0.58], [-0.05, 0.63], [-0.05, 0.69], [0.03, 0.74], [0.06, 0.74], [0.06, 0.42]], plain = [[-0.05, 0.42], [-0.02, 0.58], [-0.05, 0.74], [0.06, 0.74]];
  const along = (a, offsets, steps) => Array.from({ length: steps + 1 }, (_, i) => { track.sample(a + (i * 20) / steps, 0, s); return offsets.map(([o, y]) => [s.x + s.cos * o, s.y + y, s.z + s.sin * o]); });
  for (let a = -56; a < track.size - 44; a += 20) {
    both(a, (k, fine) => k.paint("#dfe5ee").sheet(along(a, (fine ? section : plain).map(([o, y]) => [5.72 + o, y]), fine ? 10 : 5), { flip: true }));
    for (let i = 0; i < 5; i++) put(a + i * 4, 5.84, null, (k, fine) => {
      k.paint("#b6bfd0"); post(k, 0, 0.3, 0, 0.055, 0.98, fine ? 7 : 3);
      if (i % 2) return;
      if (fine) k.paint("#ffffff").rod(0, 0.84, 0, 0.05, 0.1, { sides: 7 });
      k.paint(night > 0.5 ? [1.3, 0.72, 0.3] : raw("#ff8a3d")); if (fine) k.block(0, 0.86, 0.045, 0.075, 0.08, 0.02); else pane(k, 0, 0.86, 0.06, 0.09, 0.1);
    });
    // Kerb on the hill side.
    both(a, (k, fine) => k.paint("#ccd2de").sheet(along(a, [[-HALF - 0.42, -0.02], [-HALF - 0.42, 0.13], ...(fine ? [[-HALF - 0.45, 0.15]] : []), [-HALF - 0.63, 0.15], [-HALF - 0.66, 0]], fine ? 10 : 5)));
  }
  // Retaining wall.
  for (let d = -50; d < track.size - 60; d += 2) if (land.wall(d) || land.wall(d + 2)) {
    const h = q => (land.wall(q) ? 1.95 : 0.1), long = land.wall(d) && land.wall(d + 2);
    both(d, (k, fine) => {
      const rows = [], tone = n => raw((Math.floor(d / 4) + n) % 2 ? "#aeb7ca" : "#b9c1d1");
      for (const q of [d, d + 2]) { track.sample(q, 0, s); const y = h(q); rows.push((fine ? [[5.5, -0.1], [5.62, y * 0.5], [5.74, y], [5.72, y + 0.1], [6.5, y + 0.12], [6.9, y - 0.5]] : [[5.5, -0.1], [5.73, y + 0.1], [6.9, y - 0.3]]).map(([o, e]) => [s.x - s.cos * o, s.y + e, s.z - s.sin * o])); }
      k.sheet(rows, { color: fine ? (r, c) => (c > 0.7 ? raw(mood.grass[1]) : c > 0.5 ? raw("#cfd5df") : tone(c > 0.15 ? 1 : 0)) : (r, c) => (c > 0.7 ? raw(mood.grass[1]) : tone(c > 0.2 ? 1 : 0)) });
      if (!fine) return;
      if (long) for (const y of [0.55, 1.1]) { const line = []; for (const q of [d, d + 2]) { track.sample(q, 0, s); line.push([[5.6 + y * 0.06 - 0.012, y], [5.6 + y * 0.06 - 0.008, y + 0.035]].map(([o, e]) => [s.x - s.cos * (o - 0.03), s.y + e, s.z - s.sin * (o - 0.03)])); } k.paint("#8f99b0").sheet(line); }
      if (d % 6 === 0 && land.wall(d)) onRoad(k, track, d, -5.58, null, () => k.paint("#67718c").rod(0, 0.34, 0, 0.055, 0.14, { axis: "x", sides: 8 }));
    });
  }
  // Poles with arms, a lamp each, and wires that sag between them.
  const GAP = 42, poles = [], lines = [[-0.95, 8.55], [0, 8.85], [0.95, 8.55], [-0.5, 7.35], [0.45, 7.2]];
  for (let d = -40; d < track.size - 40; d += GAP) {
    const side = 6.95, q = track.sample(d, side, {}), y = q.y - 0.3;
    poles.push({ d, q, y });
    put(d, side, y, (k, fine) => {
      k.paint("#a9adbb"); post(k, 0, 3.45, 0, 0.17, 11.7, fine ? 10 : 5, 0.11);
      k.paint("#6e7488").block(0, 8.4, 0, 2.3, 0.1, 0.1).block(0, 7.15, 0, 1.4, 0.08, 0.08);
      if (fine) for (const [x, h] of lines) k.paint("#f3f5fa").rod(x, h - 0.08, 0, 0.055, 0.16, { sides: 6 });
      if (Math.round(d / GAP) % 3 === 1) { k.paint("#8c93a8"); if (fine) { k.rod(0.38, 6.4, 0, 0.27, 0.8, { sides: 12, bevel: 0.05 }); k.paint("#6e7488").block(0.18, 6.4, 0, 0.3, 0.08, 0.3); } else k.rod(0.38, 6.4, 0, 0.27, 0.8, { sides: 6 }); }
      k.paint("#ffd23e"); post(k, 0, 1.25, 0, 0.158, 0.5, fine ? 10 : 5);
      k.paint(DARK); post(k, 0, 1.25, 0, 0.162, 0.14, fine ? 10 : 5);
      // The street lamp reaches over the lane.
      k.paint("#8c93a8").tube([[0, 6.1, 0], [-0.9, 6.65, 0], [-2, 6.75, 0]], 0.04, { sides: fine ? 5 : 3, steps: fine ? 6 : 2, caps: false });
      k.paint("#8c93a8"); if (fine) k.box(-2.3, 6.78, 0, 0.75, 0.1, 0.24, 0.03); else k.block(-2.3, 6.78, 0, 0.75, 0.1, 0.24);
      k.paint(lamps ? [1.38, 0.96, 0.66] : raw("#f4f6fb")).block(-2.3, 6.71, 0, 0.62, 0.06, 0.18);
    });
    const head = track.sample(d, side - 2.3, {});
    lampAt.push({ d, x: head.x, y: y + 6.7, z: head.z, power: 1, halo: 1, hue: 0 });
  }
  // On festival night a row of paper lanterns runs along the top of every wall. Between the walls stands a lamp every few paces.
  if (festival) for (let d = -36, n = 0; d < track.size - 60; d += 14, n++) {
    const wall = land.wall(d), side = wall ? -6.1 : -5.75, q = track.sample(d, side, {}), wood = "#5d4650";
    if (wall) {
      const top = 1.72, y = q.y + 2.02, go = land.wall(d + 14) && land.wall(d + 7);
      put(d, side, y, k => { k.paint(wood).block(0, top / 2, 0, 0.09, top, 0.09).block(0, top + 0.02, 0, 0.17, 0.05, 0.17); });
      if (!go) { lampAt.push({ d, x: q.x, y: y + 1, z: q.z, power: 0.4, halo: 0, hue: 0.5 }); put(d, side, y, (k, fine) => { k.paint(wood).block(0.19, top - 0.1, 0, 0.42, 0.05, 0.05); if (fine) hang(k, d, 0.34, top - 0.14, 0, 1, n % 2); }); continue; }
      const sag = u => top - 0.06 - 4 * u * (1 - u) * 0.3, at = (u, drop = 0) => { track.sample(d + u * 14, side, t); return [t.x, t.y + 2.02 + sag(u) - drop, t.z]; };
      both(d + 7, (k, fine) => k.paint("#3a2f3c").tube(Array.from({ length: 5 }, (_, i) => at(i / 4)), 0.014, { sides: 3, caps: false, steps: fine ? 8 : 4 }));
      for (let i = 0; i < 4; i++) { const u = (i + 0.5) / 4, [x, h, z] = at(u); lanterns.push({ d: d + u * 14, x, y: h, z, yaw: -t.yaw - Math.PI / 2, size: 1, hue: (i + n) % 2 }); }
      track.sample(d + 7, side + 0.3, t);
      lampAt.push({ d: d + 7, x: t.x, y: t.y + 2.02 + 1.1, z: t.z, power: 0.5, halo: 0, hue: 0.2 });
      continue;
    }
    const y = q.y + 0.02, high = 1.02;
    if (n % 2) {
      // A bent pole with one large lantern.
      put(d, side, y, (k, fine) => { k.paint(wood); post(k, 0, 1.15, 0, 0.05, 2.3, fine ? 6 : 3); k.block(0.2, 2.28, 0, 0.5, 0.05, 0.05); if (fine) hang(k, d, 0.38, 2.25, 0, 1.35, 1); });
      lampAt.push({ d, x: q.x + q.cos * 0.38, y: y + 1.9, z: q.z + q.sin * 0.38, power: 0.52, halo: 0, hue: 0.8 });
    } else {
      put(d, side, y, (k, fine) => {
        k.paint(wood).block(0, high / 2, 0, 0.1, high, 0.1);
        if (fine) k.box(0, high + 0.02, 0, 0.36, 0.05, 0.36, 0.01).box(0, high + 0.5, 0, 0.44, 0.06, 0.44, 0.02).block(0, high + 0.56, 0, 0.26, 0.06, 0.26); else k.block(0, high + 0.52, 0, 0.44, 0.09, 0.44);
        k.paint([1.42, 0.87, 0.46]); if (fine) k.box(0, high + 0.26, 0, 0.28, 0.43, 0.28, 0.02); else k.block(0, high + 0.26, 0, 0.3, 0.43, 0.3);
        if (fine) { k.paint(wood); for (const a of [-0.15, 0.15]) for (const b of [-0.15, 0.15]) k.block(a, high + 0.26, b, 0.03, 0.45, 0.03); }
      });
      lampAt.push({ d, x: q.x, y: y + high + 0.26, z: q.z, power: 0.52, halo: 0.42, hue: 0 });
    }
  }
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1];
    for (const [o, h] of lines) for (let part = 0; part < 4; part++) both(a.d + (part + 0.5) * GAP / 4, k => {
      const row = [];
      for (let j = part * 2; j <= part * 2 + 2; j++) {
        const u = j / 8, x = (a.q.x + a.q.cos * o) * (1 - u) + (b.q.x + b.q.cos * o) * u, z = (a.q.z + a.q.sin * o) * (1 - u) + (b.q.z + b.q.sin * o) * u, y = (a.y + h) * (1 - u) + (b.y + h) * u - 4 * u * (1 - u) * 0.95;
        row.push([x, y, z]);
      }
      k.paint("#39415f").tube(row, h > 8 ? 0.022 : 0.032, { sides: 3, caps: false, steps: 2 });
    });
  }
  // Chevrons on the outside of every real bend.
  for (let d = 40, was = -99; d < track.length - 20; d++) {
    const bend = track.bend(d);
    if (Math.abs(bend) < 0.0095 || d - was < 13) continue;
    was = d;
    const out = bend > 0 ? -1 : 1, side = out * (out > 0 ? 6.35 : land.wall(d) ? 7.2 : 6.6), y = out > 0 ? null : track.sample(d, side, {}).y + (land.wall(d) ? 1.3 : 0.1);
    put(d, side, y, (k, fine) => {
      k.paint("#9aa3b8"); for (const x of [-0.42, 0.42]) post(k, x, 0.6, -0.04, 0.035, 1.6, fine ? 6 : 3);
      k.paint("#ffd02e"); if (fine) k.box(0, 1.25, 0, 1.5, 0.56, 0.045, 0.02); else k.block(0, 1.25, 0, 1.5, 0.56, 0.045);
      k.paint("#262b42");
      for (const q of [-0.48, 0, 0.48]) for (const e of [-1, 1]) {
        const m = -out, p = [[q - 0.16, 0.24 * e], [q + 0.02, 0.24 * e], [q + 0.18, 0], [q, 0]].map(([x, v]) => [x * m, 1.25 + v]);
        const f = k.count; for (const [x, v] of p) k.vert(x, v, fine ? 0.03 : 0.045, 0, 0, 1);
        const turn = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) > 0;
        turn ? (k.tri(f, f + 1, f + 2), k.tri(f, f + 2, f + 3)) : (k.tri(f, f + 2, f + 1), k.tri(f, f + 3, f + 2));
      }
    }, out * -0.34);
  }
  for (const r of track.ramps) both(r.d, k => ramp(k, track, r));
  put(-48, 0, null, k => tunnel(k, mood.grass.map(raw)));

  // Small places along the way.
  const spot = (d, side, size, make, turn = 0) => {
    track.sample(d, side, t);
    const y = land.ground(t.x, t.z).h;
    if (y < 0.6) return false;
    taken.push([t.x, t.z, size]);
    put(d, side, y, make, turn);
    return true;
  };
  const clear = d => { let q = d; while (land.wall(q) || land.wall(q + 4) || land.wall(q - 4)) q++; return q; };
  for (const d of [66, 690, 1290]) spot(clear(d), -7.6, 3.2, vending, Math.PI / 2);
  for (const d of [26, 980]) spot(clear(d), -7.9, 4.2, busStop, Math.PI / 2);
  for (const d of [470, 1480]) spot(clear(d), -13, 5, (k, fine) => torii(k, 1.1, fine), Math.PI / 2);
  // Both versions of a house must roll the same dice, so the first one writes them down.
  const home = (d, side, turn, size) => {
    const dice = [];
    spot(d, side, 8, (k, fine) => {
      let at = 0;
      const roll = fine ? () => { const v = rng(); dice.push(v); return v; } : () => dice[at++], [w, h, deep] = size(roll);
      house(k, roll, night, fine, w, h, deep);
      // Lanterns under the eaves on the side that faces the road.
      if (fine && lamps) { const z = -Math.sign(side) * (deep / 2 + 0.72); for (let i = 0; i < 4; i++) hang(k, d, (i - 1.5) * w * 0.27, h + 0.1, z, 1.15, (i + Math.floor(d)) % 2); }
    }, turn);
  };
  for (let i = 0; i < 26; i++) {
    const d = track.length - 330 + i * 24, left = i % 3 !== 2;
    home(d, left ? -(15 + rng() * 5) : 15 + rng() * 4, Math.PI / 2 + (rng() - 0.5) * 0.3, roll => [6 + roll() * 2.5, 2.9, 5.5 + roll()]);
    if (left && rng() < 0.7) home(d + 6, -(31 + rng() * 7), Math.PI / 2 + (rng() - 0.5) * 0.6, () => [6.5, 3, 6]);
  }
  // Paper lanterns strung over the road at the festival end and here and there before it.
  const strings = festival ? 34 : night ? 12 : 6;
  for (let i = 0; i < strings; i++) {
    const d = track.length + 28 - i * (festival ? 21 : 15);
    if (festival && i > 14 && i % 4 > 1) continue;
    for (const side of [-6.25, 6.25]) put(d, side, null, (k, fine) => { k.paint("#7b6152"); post(k, 0, 2.9, 0, 0.06, 6.2, fine ? 6 : 3); });
    const a = track.sample(d, -6.25, {}), b = track.sample(d, 6.25, {}), row = [], n = 9;
    for (let j = 0; j <= 8; j++) { const u = j / 8; row.push([a.x + (b.x - a.x) * u, a.y + 5.9 - 4 * u * (1 - u), a.z + (b.z - a.z) * u]); }
    both(d, (k, fine) => k.paint("#4a3a44").tube(row, 0.016, { sides: 3, caps: false, steps: fine ? 12 : 6 }));
    for (let j = 1; j <= n; j++) { const u = j / (n + 1); lanterns.push({ d, x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + 5.9 - 4 * u * (1 - u), yaw: -a.yaw, size: 1, hue: (i + j) % 2 }); }
    if (lamps) { track.sample(d, -1, t); lampAt.push({ d, x: t.x, y: t.y + 4.5, z: t.z, power: 0.62, halo: 0, hue: 0.28 }); }
  }
  lampAt.sort((a, b) => a.d - b.d);
  // Start and finish arches.
  for (const [d, c, e] of [[6, "#ff7a59", "#fff7e6"], [track.length, "#ff5f6d", "#fff7e6"]]) put(d, 0, null, (k, fine) => {
    for (const x of [-5.75, 5.9]) { k.paint("#f5f7fb"); post(k, x, 2.6, 0, 0.13, 5.4, fine ? 12 : 5); k.paint(c); post(k, x, 0.5, 0, 0.19, 1, fine ? 12 : 5); }
    k.paint(c); if (fine) k.box(0.07, 5, 0, 12, 0.95, 0.16, 0.04); else k.block(0.07, 5, 0, 12, 0.95, 0.16);
    for (let i = 0; i < 30; i++) for (const y of [0, 1]) if ((i + y) % 2) for (const z of [-0.09, 0.1]) { k.paint(e); pane(k, -5.6 + i * 0.39, 5.38 - y * 0.76 + 0.05 * (y ? -1 : 1), z, 0.39, 0.13); }
    // Three rolling waves stand for the name of the race.
    for (let i = -2; i <= 2; i++) { const wave = []; for (let j = 0; j <= 10; j++) { const a = j / 10 * Math.PI * 1.45 - 0.5; wave.push([i * 1.45 + Math.cos(a) * 0.24 * (1 - j * 0.045) - 0.1, 4.99 + Math.sin(a) * 0.19 * (1 - j * 0.03), 0.1]); } k.paint(e).tube(wave, u => [0.05 * (1 - u * 0.6), 0.02], { sides: fine ? 4 : 3, steps: fine ? 14 : 7, up: [0, 0, 1], caps: false }); }
  });
  // A rock in the bay with a gate, the light on its headland, and boats at anchor.
  const sea = new Clay();
  const bay = (d, side, make, deep = true) => {
    for (let o = side; o < side + 220; o += 10) { track.sample(d, o, t); const g = land.ground(t.x, t.z); if (g.away > 60 && (deep ? g.h < -4 : g.h < -1 && g.h > -6)) { const k = sea; k.push(t.x, 0, t.z, 0, rng() * 1.2 - 0.6, 0); make(k); k.pop(); return; } }
  };
  const rock = (k, r, h) => { k.ball(0, -0.4, 0, r, h, r * 0.8, { sides: 14, rows: 6, part: 0.6, warp: (x, y, z) => 1 + 0.22 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 + y * 2), color: u => (u < 0.4 ? raw(mood.grass[1]) : raw(mood.rock[u < 0.67 ? 1 : 0])) }); };
  bay(track.length * 0.34, 120, k => { rock(k, 9, 6); k.push(0, 5.1, 0); torii(k, 1.25, false); k.pop(); });
  bay(track.length * 0.62, 120, k => { rock(k, 15, 7.5); k.push(0, 6.5, 0); lighthouse(k, night); k.pop(); });
  bay(track.length + 120, 70, k => { rock(k, 12, 6.2); k.push(0, 5.2, 0); lighthouse(k, night); k.pop(); });
  for (let i = 0; i < 9; i++) bay(track.length - 240 + i * 52, 52 + (i % 3) * 26, k => { k.push(0, -0.1, 0, 0, rng() * 3, 0); boat(k, ["#3f86d8", "#f4f6fa", "#e0574a", "#38a58c"][i % 4]); k.pop(); });
  for (let i = 0; i < 6; i++) bay(200 + i * 260, 190 + (i % 3) * 70, k => { k.push(0, -0.1, 0, 0, rng() * 3, 0); boat(k, ["#f4f6fa", "#3f86d8", "#e0574a"][i % 3]); k.pop(); });

  return { near: join(pieces[0]), far: join(pieces[1]), piece: index, sea: sea.geometry(), lamps: lampAt, lanterns, taken };
}
/** Where each cone stands. */
export function conePlaces(track) {
  const out = [], s = {};
  track.gates.forEach((gate, g) => { for (let i = 0; i < gate.count; i++) { track.sample(gate.d, coneX(gate, i), s); out.push({ gate: g, i, d: gate.d, side: coneX(gate, i), x: s.x, y: s.y, z: s.z, yaw: s.yaw }); } });
  return out;
}
