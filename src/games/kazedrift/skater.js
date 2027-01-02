import * as T from "three";
import { Clay, join, raw, shadowRange, share } from "./shape.js";
import { item, preset } from "./look.js";
import { toon } from "./toon.js";

// Aoi, Ren, Hana and Kai share one sculpt. Hair is swapped as a whole, colours
// are palette slots, so a new outfit is a uniform write and never a rebuild.
// The model faces +z and stands on y = 0. The board points along -z.
export const S = { skin: 0, hair: 1, hairDark: 2, hoodie: 3, hoodieTrim: 4, pants: 5, pantsTrim: 6, shoe: 7, sole: 8, white: 9, line: 10, iris: 11, irisLow: 12, blush: 13,
  grip: 14, ply: 15, deckA: 16, deckB: 17, deckC: 18, metal: 19, wheel: 20, core: 21, glove: 22, sock: 23 };
const SLOTS = 24;
const names = ["hips", "spine", "chest", "neck", "head", "tail1", "tail2", "armL", "foreL", "handL", "armR", "foreR", "handR", "legL", "shinL", "footL", "legR", "shinR", "footR",
  "board", "truckF", "truckR", "axleF", "axleR"];
export const B = Object.fromEntries(names.map((n, i) => [n, i]));
// Joints of the standing figure, in metres.
const J = {
  hips: [0, 0.86, 0], spine: [0, 0.97, 0], chest: [0, 1.11, 0], neck: [0, 1.315, -0.012], head: [0, 1.368, 0.004], tail1: [0, 1.579, -0.138], tail2: [0, 1.455, -0.285],
  armL: [0.148, 1.275, -0.004], foreL: [0.385, 1.275, -0.004], handL: [0.6, 1.275, -0.004], armR: [-0.148, 1.275, -0.004], foreR: [-0.385, 1.275, -0.004], handR: [-0.6, 1.275, -0.004],
  legL: [0.088, 0.85, 0], shinL: [0.094, 0.47, 0.012], footL: [0.096, 0.09, -0.01], legR: [-0.088, 0.85, 0], shinR: [-0.094, 0.47, 0.012], footR: [-0.096, 0.09, -0.01],
  board: [0, 0, 0], truckF: [0, 0.085, -0.335], truckR: [0, 0.085, 0.335], axleF: [0, 0.046, -0.335], axleR: [0, 0.046, 0.335],
};
const UPPER_ARM = 0.237, FOREARM = 0.215, THIGH = Math.hypot(0.006, 0.38, 0.012), SHIN = Math.hypot(0.002, 0.38, 0.022);
export const DECK = 0.132;

const step = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const split = (a, b, t) => (t <= 0 ? [[a, 1]] : t >= 1 ? [[b, 1]] : [[a, 1 - t], [b, t]]);
const lerp = (a, b, t) => a + (b - a) * t;
function curve(table, t) {
  for (let i = 1; i < table.length; i++) if (t <= table[i][0]) {
    const k = (t - table[i - 1][0]) / (table[i][0] - table[i - 1][0]);
    return table[i].map((v, j) => lerp(table[i - 1][j], v, k));
  }
  return table.at(-1);
}

// Skull, by height above the chin: [y, half width, front, back].
const SKULL = [[-0.004, 0.006, 0.083, 0.062], [0.006, 0.026, 0.094, 0.03], [0.024, 0.053, 0.1, -0.02], [0.046, 0.076, 0.103, -0.062], [0.072, 0.092, 0.1045, -0.09], [0.1, 0.101, 0.105, -0.108],
  [0.13, 0.106, 0.1055, -0.12], [0.16, 0.107, 0.103, -0.125], [0.19, 0.102, 0.095, -0.12], [0.215, 0.09, 0.079, -0.104], [0.236, 0.068, 0.054, -0.076], [0.25, 0.04, 0.026, -0.044], [0.256, 0.012, 0, -0.016]];
const skull = y => curve(SKULL, y);
/** The face surface in front of (x, y), a hair's breadth out. */
function face(x, y, lift = 0.0015) {
  const [, w, front, back] = skull(y), mid = (front + back) / 2 + 0.02, k = Math.min(0.999, Math.abs(x) / w);
  return [x, y, mid + (front - mid) * (1 - k ** 2.35) ** (1 / 2.35) + lift];
}
const headAt = J.head[1] - 0.012, HEAD = 1.09;

function decal(k, outline, lift, colour) {
  const mid = outline.reduce((m, q) => [m[0] + q[0] / outline.length, m[1] + q[1] / outline.length], [0, 0]);
  const from = k.count;
  const put = ([x, y], c) => { const q = face(x, y, lift), e = 0.004, a = face(x + e, y, lift), b = face(x, y + e, lift);
    const u = [a[0] - q[0], a[1] - q[1], a[2] - q[2]], v = [b[0] - q[0], b[1] - q[1], b[2] - q[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    k.vert(...q, n[0] / l, n[1] / l, n[2] / l, 0, 0, c); };
  put(mid, colour(mid[0], mid[1]));
  const rings = k.detail < 1 ? [1] : [0.55, 1];
  for (const ring of rings) for (const [x, y] of outline) { const q = [lerp(mid[0], x, ring), lerp(mid[1], y, ring)]; put(q, colour(...q)); }
  const n = outline.length, area = outline.reduce((s, [x, y], i) => s + x * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * y, 0);
  for (let i = 0; i < n; i++) {
    const a = from + 1 + i, b = from + 1 + ((i + 1) % n), c = a + n, d = b + n;
    for (const t of rings.length > 1 ? [[from, a, b], [a, c, b], [b, c, d]] : [[from, a, b]]) area > 0 ? k.tri(...t) : k.tri(t[0], t[2], t[1]);
  }
}
const oval = (x, y, rx, ry, sides = 20, tilt = 0) => Array.from({ length: sides }, (_, i) => {
  const a = (i / sides) * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
  return [x + u * Math.cos(tilt) - v * Math.sin(tilt), y + u * Math.sin(tilt) + v * Math.cos(tilt)];
});
/** A brush stroke across the face through [x, y, half width] points. */
function stroke(k, pts, lift, slot, shade = 1) {
  const top = [], low = [];
  pts.forEach(([x, y, w], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    top.push([x - (dy / l) * w, y + (dx / l) * w]); low.push([x + (dy / l) * w, y - (dx / l) * w]);
  });
  const c = [slot, shade, 1];
  for (let i = 0; i < pts.length - 1; i++) decal(k, [low[i], low[i + 1], top[i + 1], top[i]], lift, () => c);
}

function buildHead(k) {
  k.push(0, headAt, J.head[2], 0, 0, 0, HEAD).bone(B.head).cloth(0);
  const at = (s, c = 1) => [s, c, 1];
  // Skin with a soft shadow under the jaw.
  const rows = [], high = k.few(22, 9), round = k.few(30, 14), fine = k.detail === 1;
  for (let r = 0; r <= high; r++) {
    const y = lerp(-0.004, 0.256, (r / high) ** 0.92), [, w, front, back] = skull(y), mid = (front + back) / 2 + 0.02;
    rows.push(Array.from({ length: round }, (_, s) => {
      const a = (s / round) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 2 / 2.35;
      const u = Math.sign(c) * Math.abs(c) ** e * w, d = Math.sign(q) * Math.abs(q) ** e;
      return [u, y, mid + d * (q > 0 ? front - mid : mid - back)];
    }));
  }
  const from = k.count;
  k.paint(S.skin).sheet(rows, { wrap: true, caps: true });
  // Light the face like a simple egg, so the cel shadow falls in one clean shape.
  for (let i = from; i < k.count; i++) {
    const q = [0, 1, 2].map(j => k.p[i * 3 + j]), d = [q[0] * 1.05, (q[1] - headAt - 0.14) * 0.72, q[2] + 0.018], l = Math.hypot(...d), m = [0, 1, 2].map(j => k.n[i * 3 + j] * 0.25 + (d[j] / l) * 0.75), e = Math.hypot(...m);
    for (let j = 0; j < 3; j++) k.n[i * 3 + j] = m[j] / e;
  }
  k.noInk = 1;
  k.paint(S.skin, 0.97).ball(0, 0.063, 0.1045, 0.0055, 0.0075, 0.0085, { sides: 8, rows: 6 });
  for (const s of [-1, 1]) {
    k.noInk = 0;
    k.paint(S.skin).ball(s * 0.104, 0.088, -0.012, 0.012, 0.028, 0.019, { sides: 10, rows: 8 });
    k.noInk = 1;
    const x = s * 0.0435, y = 0.094;
    decal(k, oval(x, y, 0.0225, 0.0265, 22, -s * 0.05), 0.0014, () => at(S.white));
    decal(k, oval(x - s * 0.001, y - 0.001, 0.0172, 0.0238), 0.0024, (_, v) => (v > y + 0.006 ? at(S.line, 1.25) : v > y - 0.008 ? at(S.iris) : at(S.irisLow)));
    decal(k, oval(x - s * 0.001, y + 0.001, 0.0078, 0.0118, 14), 0.0032, () => at(S.line));
    stroke(k, fine ? [[x - s * 0.0215, y + 0.0165, 0.0016], [x - s * 0.012, y + 0.0245, 0.0034], [x + s * 0.004, y + 0.0268, 0.0042], [x + s * 0.0175, y + 0.0205, 0.0043], [x + s * 0.0262, y + 0.0095, 0.0024], [x + s * 0.0305, y + 0.0115, 0.0006]] : [[x - s * 0.0215, y + 0.0165, 0.002], [x + s * 0.004, y + 0.0268, 0.0046], [x + s * 0.0305, y + 0.0115, 0.002]], 0.0044, S.line);
    if (!fine) continue; // from here on it is an eyelash wide
    decal(k, oval(x - 0.0062, y + 0.0105, 0.0062, 0.0072, 12), 0.004, () => at(S.white));
    decal(k, oval(x + 0.0065, y - 0.0115, 0.0031, 0.0036, 10), 0.004, () => at(S.white));
    stroke(k, [[x + s * 0.0195, y - 0.0165, 0.0011], [x + s * 0.008, y - 0.0245, 0.001], [x - s * 0.004, y - 0.026, 0.0005]], 0.003, S.line, 1.5);
    stroke(k, [[x - s * 0.019, y + 0.046, 0.0015], [x - s * 0.002, y + 0.0525, 0.003], [x + s * 0.0215, y + 0.045, 0.0009]], 0.004, S.hairDark);
    decal(k, oval(s * 0.062, 0.058, 0.0135, 0.0062, 14), 0.0012, () => at(S.blush));
  }
  stroke(k, [[-0.0145, 0.0345, 0.0005], [-0.006, 0.0318, 0.0013], [0.004, 0.0315, 0.0014], [0.0155, 0.0362, 0.0005]], 0.0016, S.line, 1.6);
  k.noInk = 0;
  k.pop();
}

/** One pointed lock of hair, flat against the head and folded along its spine. */
function lock(k, points, wide, thick = 0.4, tip = 0.02) {
  k.tube(points, t => { const w = wide * (0.62 + 0.55 * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI * 0.62)) * Math.max(tip, 1 - step(0.45, 1, t) ** 1.15); return [w, w * thick]; },
    { sides: 7, steps: 9, up: [0, 0, 1] });
}
/** A stiff spike: widest at the scalp and straight to a point. */
function spike(k, points, wide) {
  k.tube(points, t => { const w = wide * Math.max(0.02, (1 - t) ** 0.82 * Math.min(1, 0.8 + t)); return [w, w * 0.62]; }, { sides: 6, steps: 7, up: [0, 0, 1] });
}
function shell(k, lift, low, front) {
  // The scalp: a slightly larger skull, cut along the hairline.
  const rows = [], high = k.few(14, 5), round = k.few(28, 12);
  for (let r = 0; r <= high; r++) rows.push(Array.from({ length: round }, (_, s) => {
    const a = (s / round) * Math.PI * 2, q = Math.sin(a), edge = q > 0.2 ? lerp(low, front, step(0.2, 0.75, q)) : low;
    const y = lerp(edge, 0.252, (r / high) ** 0.8), [, w, f, b] = skull(y), mid = (f + b) / 2;
    const c = Math.cos(a), e = 2 / 2.25, top = 1 + step(0.17, 0.25, y) * 0.05;
    return [Math.sign(c) * Math.abs(c) ** e * (w + lift) * top, y + lift * step(0.1, 0.25, y), mid + Math.sign(q) * Math.abs(q) ** e * ((f - b) / 2 + lift) * top];
  }));
  k.paint(S.hair).sheet(rows, { wrap: true, caps: true });
}
function bangs(k, list, length = 1) {
  for (const [x, drop, lean, w] of list) {
    const top = face(x * 0.42, 0.226, 0.016), mid = face(x * 0.86 + lean * 0.3, 0.178, 0.021), end = face(Math.max(-0.098, Math.min(0.098, x + lean)), 0.166 - drop * length, 0.0125);
    lock(k, [[top[0], 0.248, top[2] - 0.05], [top[0] * 1.2, 0.232, top[2]], mid, end], w, 0.34);
  }
}
const fringe = [[-0.088, 0.058, -0.006, 0.019], [-0.064, 0.036, 0.008, 0.022], [-0.034, 0.05, -0.004, 0.023], [-0.004, 0.032, 0.014, 0.024], [0.03, 0.053, 0.002, 0.024], [0.06, 0.034, -0.006, 0.022], [0.088, 0.06, 0.006, 0.019]];

function buildHair(k, style) {
  k.push(0, headAt, J.head[2], 0, 0, 0, HEAD).bone(B.head).cloth(0);
  // Hair is fixed at the scalp and loosens on the way to its tips.
  const hang = most => q => step(0.19, -0.03, (q.y - headAt) / HEAD) * most, stand = most => q => step(0.15, 0.32, Math.hypot(q.x, q.y - headAt - 0.14, q.z)) * most;
  const back = (a, y0, out, y1, w, flick = 0) => {
    // A lock starting on the crown at angle `a` (0 is straight back) and falling outside the skull.
    const s = Math.sin(a), c = -Math.cos(a), [, sw, f, b] = skull(0.16), r = [s * (sw + 0.014), (f + b) / 2 + c * ((f - b) / 2 + 0.014)];
    k.cloth(q => step(0.15, -0.05, q.y - headAt) * 1.05);
    lock(k, [[s * 0.03, y0, -0.02 + c * 0.03], [r[0] * 0.86, y0 - 0.045, r[1] * 0.9], [r[0] * (1 + out * 0.5), lerp(y0, y1, 0.62), r[1] * (1 + out * 0.5)], [r[0] * (1 + out + flick), y1, r[1] * (1 + out + flick)]], w, 0.36, 0.05);
  };
  k.paint(S.hair);
  if (style === "bob") {
    shell(k, 0.013, 0.05, 0.172);
    for (let i = 0; i < 13; i++) { const a = -2.06 + (i / 12) * 4.12; k.paint(i % 2 ? S.hair : S.hairDark, i % 2 ? 1 : 1.12); back(a, 0.262, 0.1 + (i % 3) * 0.03, -0.018 - (i % 2) * 0.018, 0.037, -0.13); }
    for (const s of [-1, 1]) { k.paint(S.hair).cloth(hang(0.9)); lock(k, [[s * 0.05, 0.25, 0.02], [s * 0.104, 0.2, 0.052], [s * 0.121, 0.11, 0.06], [s * 0.106, 0.004, 0.066]], 0.026, 0.45); }
  } else if (style === "ponytail") {
    shell(k, 0.009, 0.035, 0.18);
    for (let i = 0; i < 9; i++) { const a = -1.9 + (i / 8) * 3.8, s = Math.sin(a), c = -Math.cos(a); k.paint(i % 2 ? S.hair : S.hairDark, 1.06).cloth(0);
      lock(k, [[s * 0.108, 0.075 + Math.abs(a) * 0.03, c * 0.11 - 0.012], [s * 0.1, 0.15, c * 0.113 - 0.014], [s * 0.05, 0.2, -0.108], [0, 0.208, -0.132]], 0.03, 0.3, 0.5); }
    for (const s of [-1, 1]) { k.paint(S.hair).cloth(hang(1.2)); lock(k, [[s * 0.06, 0.24, 0.03], [s * 0.108, 0.19, 0.05], [s * 0.117, 0.1, 0.064], [s * 0.1, 0.012, 0.074]], 0.017, 0.5); }
    k.paint(S.hoodieTrim).ball(0, 0.207, -0.138, 0.024, 0.024, 0.016, { sides: 12, rows: 6 });
    k.pop().bone(q => split(B.tail1, B.tail2, step(-0.19, -0.33, q.z)));
    const [, y, z] = J.tail1; // already in figure space
    [[0, 0, 0.044, S.hair, 0], [-0.03, 0.012, 0.03, S.hairDark, 0.03], [0.032, 0.008, 0.031, S.hair, -0.02], [0.006, -0.022, 0.032, S.hairDark, 0.05]].forEach(([dx, dy, w, slot, e]) => {
      k.paint(slot, slot === S.hairDark ? 1.15 : 1).cloth(q => step(-0.2, -0.46, q.z) * 1.5);
      lock(k, [[dx * 0.2, y, z], [dx * 0.8, y + 0.012 + dy, z - 0.075], [dx * 1.1, y - 0.075 + dy, z - 0.17], [dx * 0.9, y - 0.2 + dy, z - 0.25], [dx * 0.4, y - 0.335 + e, z - 0.285]], w, 0.66, 0.02);
    });
    k.push(0, headAt, J.head[2], 0, 0, 0, HEAD).bone(B.head).cloth(0);
  } else if (style === "spiky") {
    shell(k, 0.012, 0.06, 0.176);
    // Short layers close to the head first, then spikes swept up and back out of them.
    for (let i = 0; i < 11; i++) {
      const a = -1.95 + (i / 10) * 3.9, s = Math.sin(a), c = -Math.cos(a), [, sw, f, b] = skull(0.14), x = s * (sw + 0.012), z = (f + b) / 2 + c * ((f - b) / 2 + 0.012), low = 0.02 - (i % 2) * 0.03;
      k.paint(i % 2 ? S.hairDark : S.hair, i % 2 ? 1.15 : 1).cloth(stand(0.5));
      lock(k, [[x * 0.62, 0.225, z * 0.62], [x * 1.02, 0.165, z * 1.03], [x * 1.1, 0.09, z * 1.13], [x * 1.3, low, z * 1.38 - 0.01]], 0.041, 0.42, 0.02);
    }
    for (let i = 0; i < 9; i++) {
      const a = -1.9 + (i / 8) * 3.8, s = Math.sin(a), c = -Math.cos(a), [, sw, f, b] = skull(0.19), x = s * sw, z = (f + b) / 2 + c * (f - b) / 2, up = 0.06 + (i % 2) * 0.05;
      k.paint(i % 2 ? S.hair : S.hairDark, i % 2 ? 1 : 1.12).cloth(stand(0.7));
      spike(k, [[x * 0.66, 0.2, z * 0.66], [x * 1.06, 0.205, z * 1.07], [x * 1.3, 0.215 + up * 0.5, z * 1.33 - 0.012], [x * 1.5, 0.215 + up * 1.2, z * 1.58 - 0.035]], 0.05);
    }
    for (const [x, z, h, l, w] of [[-0.07, 0.035, 0.075, -0.075, 0.034], [-0.035, 0.05, 0.1, -0.035, 0.036], [0.004, 0.058, 0.115, 0.014, 0.038], [0.042, 0.048, 0.098, 0.05, 0.036], [0.074, 0.03, 0.072, 0.082, 0.033], [-0.05, -0.02, 0.1, -0.06, 0.038], [0, -0.012, 0.125, -0.008, 0.04], [0.05, -0.022, 0.104, 0.062, 0.038], [-0.03, -0.075, 0.092, -0.03, 0.038], [0.034, -0.078, 0.096, 0.04, 0.038]]) {
      k.paint(w > 0.037 ? S.hair : S.hairDark, w > 0.037 ? 1 : 1.13).cloth(stand(0.7));
      spike(k, [[x * 0.7, 0.215, z], [x, 0.255, z - 0.004], [x + l * 0.5, 0.25 + h * 0.5, z - 0.022], [x + l, 0.248 + h, z - 0.062]], w);
    }
    for (const s of [-1, 1]) { k.paint(S.hair).cloth(hang(0.6)); lock(k, [[s * 0.07, 0.235, 0.03], [s * 0.112, 0.18, 0.048], [s * 0.12, 0.12, 0.05], [s * 0.112, 0.058, 0.054]], 0.021, 0.5); }
  } else {
    shell(k, 0.01, 0.04, 0.178);
    for (let i = 0; i < 9; i++) { const a = -1.9 + (i / 8) * 3.8; k.paint(i % 2 ? S.hair : S.hairDark, i % 2 ? 1 : 1.1).cloth(0);
      const s = Math.sin(a), c = -Math.cos(a); lock(k, [[s * 0.104, 0.05 + Math.abs(a) * 0.03, c * 0.104 - 0.012], [s * 0.112, 0.13, c * 0.117 - 0.012], [s * 0.1, 0.2, c * 0.09 - 0.016], [Math.sign(s || 1) * 0.06, 0.25, -0.03]], 0.031, 0.3, 0.5); }
    for (const s of [-1, 1]) {
      const x = s * 0.083, y = 0.262, z = -0.035;
      k.paint(S.hair).cloth(0).ball(x, y, z, 0.05, 0.048, 0.05, { sides: 16, rows: 10 });
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; k.paint(i % 2 ? S.hairDark : S.hair, 1.1);
        lock(k, [[x + Math.cos(a) * 0.046, y - 0.026, z + Math.sin(a) * 0.046], [x + Math.cos(a + 0.5) * 0.049, y + 0.014, z + Math.sin(a + 0.5) * 0.049], [x + Math.cos(a + 1.1) * 0.03, y + 0.043, z + Math.sin(a + 1.1) * 0.03], [x, y + 0.05, z]], 0.019, 0.45, 0.3); }
      k.paint(S.hoodieTrim).push(x, y - 0.03, z, 0, 0, s * 0.35).loft([[0, -0.01, 0, 0.041], [0, 0, 0, 0.046], [0, 0.011, 0, 0.041]], { sides: 16 }).pop();
      k.paint(S.hair).cloth(hang(1.25));
      lock(k, [[s * 0.06, 0.24, 0.03], [s * 0.109, 0.19, 0.05], [s * 0.12, 0.09, 0.062], [s * 0.112, -0.03, 0.07]], 0.02, 0.5);
    }
  }
  k.paint(S.hair).cloth(q => step(0.19, 0.1, (q.y - headAt) / HEAD) * 0.42);
  const own = style === "spiky" ? fringe.map(([x, d, l, w]) => [x, d * 0.92, l + 0.012, w * 1.1]) : style === "buns" ? fringe.map(([x, d, , w]) => [x, d * 0.82, x * 0.05, w * 1.05]) : fringe;
  bangs(k, own.filter((_, i) => i % 2 === 0));
  k.paint(S.hair, 1.07);
  bangs(k, own.filter((_, i) => i % 2));
  k.pop();
}

function buildBody(k) {
  const torso = q => {
    const y = q.y;
    return y < 1.04 ? split(B.hips, B.spine, step(0.84, 1.03, y)) : split(B.spine, B.chest, step(1.04, 1.18, y));
  };
  // Neck.
  k.paint(S.skin, 0.96).bone(q => split(B.neck, B.head, step(1.335, 1.385, q.y))).cloth(0);
  k.loft([[0, 1.26, -0.012, 0.05, 0.048], [0, 1.325, -0.008, 0.042, 0.043], [0, 1.4, 0.0, 0.043, 0.046]], { sides: 14, caps: false });
  // Hoodie: boxy, dropped shoulders, gathered at a ribbed hem.
  const folds = (u, v, a, t) => { const w = 1 + 0.022 * Math.sin(a * 5 + t * 9) * step(0.02, 0.3, t) + 0.018 * Math.sin(a * 3 - t * 14); return [u * w, v * w]; };
  k.paint(S.hoodie).bone(torso).cloth(q => step(1.0, 0.82, q.y) * 0.55);
  k.loft([[0, 0.845, -0.002, 0.146, 0.112], [0, 0.862, -0.002, 0.168, 0.13], [0, 0.9, 0, 0.178, 0.138], [0, 0.97, 0.002, 0.172, 0.133], [0, 1.05, 0.003, 0.167, 0.128], [0, 1.13, 0.002, 0.17, 0.127],
    [0, 1.2, -0.002, 0.172, 0.121], [0, 1.255, -0.005, 0.164, 0.112], [0, 1.296, -0.01, 0.132, 0.096], [0, 1.322, -0.014, 0.084, 0.074], [0, 1.336, -0.015, 0.05, 0.052]], { sides: 30, power: 2.35, warp: folds });
  k.paint(S.hoodieTrim).cloth(0.45).loft([[0, 0.806, -0.002, 0.139, 0.106], [0, 0.812, -0.002, 0.146, 0.113], [0, 0.846, -0.002, 0.149, 0.116], [0, 0.852, -0.002, 0.143, 0.11]], { sides: 30, power: 2.3 });
  // Kangaroo pocket, drawstrings and a stripe over the chest.
  const front = (x, y, lift) => { const r = curve([[0.845, 0.168, 0.13], [0.9, 0.178, 0.138], [0.97, 0.172, 0.133], [1.05, 0.167, 0.128], [1.13, 0.17, 0.127], [1.2, 0.172, 0.121], [1.255, 0.164, 0.112], [1.3, 0.13, 0.095]], y);
    return [x, y, r[2] * (1 - Math.min(0.99, Math.abs(x) / r[1]) ** 2.35) ** (1 / 2.35) + lift]; };
  k.paint(S.hoodie, 0.93).cloth(0.25);
  const pocket = [];
  for (let r = 0; r <= 6; r++) { const y = lerp(0.875, 1.0, r / 6), w = lerp(0.108, 0.066, step(0.25, 1, r / 6)); pocket.push(Array.from({ length: 13 }, (_, s) => { const u = (s / 12) * 2 - 1, edge = Math.abs(u) > 0.95 || r === 0 || r === 6; return front(u * w, y, edge ? 0.002 : 0.014); })); }
  k.sheet(pocket, { flip: true });
  k.paint(S.hoodieTrim).cloth(0);
  for (const s of [-1, 1]) { k.cloth(q => step(1.27, 1.12, q.y) * 1.6); k.tube([front(s * 0.03, 1.285, 0.02), front(s * 0.036, 1.22, 0.014), front(s * 0.04, 1.15, 0.012)], 0.0052, { sides: 6, steps: 7 }); k.ball(...front(s * 0.04, 1.142, 0.012), 0.0085, 0.013, 0.0085, { sides: 8, rows: 6 }); }
  // The hood lies open on the back: a thick rolled collar that droops behind.
  k.paint(S.hoodie, 1.02).bone(q => split(B.chest, B.neck, 0.18)).cloth(q => step(-0.06, -0.17, q.z) * 0.35);
  const hood = [];
  const turns = k.few(26, 10), ring12 = k.few(12, 5);
  for (let r = 0; r <= turns; r++) {
    const a = (r / turns) * Math.PI * 2, back = step(-0.1, 0.95, -Math.sin(a)), c = Math.cos(a), s = Math.sin(a);
    const cx = c * 0.085, cz = s * (s > 0 ? 0.07 : 0.088) - 0.014, cy = 1.315 + back * 0.012 - (1 - back) * 0.016 * (s > 0 ? 1.5 : 1);
    const fat = lerp(0.025, 0.05, back), tall = lerp(0.026, 0.062, back);
    hood.push(Array.from({ length: ring12 }, (_, q) => { const b = (q / ring12) * Math.PI * 2, o = Math.cos(b) * fat + back * 0.02, h = Math.sin(b) * tall - back * (Math.cos(b) > 0 ? 0.03 : -0.01); return [cx + c * o, cy + h, cz + s * o]; }));
  }
  k.sheet(hood, { wrap: true, flip: true });
  k.cloth(0.25).ball(0, 1.245, -0.118, 0.098, 0.082, 0.05, { sides: 16, rows: 9, warp: (x, y, z) => 1 + 0.06 * Math.sin(x * 7) * (y < 0 ? 1 : 0) });
  // Sleeves.
  for (const s of [1, -1]) {
    const [arm, fore, hand] = s > 0 ? [B.armL, B.foreL, B.handL] : [B.armR, B.foreR, B.handR], y = J.armL[1], z = J.armL[2];
    k.bone(q => { const x = Math.abs(q.x); return x < 0.27 ? split(B.chest, arm, step(0.095, 0.19, x)) : split(arm, fore, step(0.345, 0.425, x)); });
    k.paint(S.hoodie).cloth(q => 0.35 * step(0.15, 0.5, Math.abs(q.x)));
    const ring = (x, r, d = 0) => [s * x, y + d, z, r, r * 1.02];
    k.loft([ring(0.085, 0.085, -0.03), ring(0.13, 0.088, -0.014), ring(0.18, 0.078, -0.003), ring(0.25, 0.068), ring(0.32, 0.066), ring(0.37, 0.07, -0.004), ring(0.41, 0.068, -0.004), ring(0.46, 0.069, -0.008), ring(0.505, 0.072, -0.01), ring(0.535, 0.066, -0.006), ring(0.55, 0.046)],
      { sides: 16, axis: "x", warp: (u, v, a, t) => { const w = 1 + 0.045 * Math.sin(a * 3 + t * 21) * step(0.15, 0.4, t); return [u * w, v * w]; } });
    k.paint(S.hoodieTrim).cloth(0).bone(fore).loft([ring(0.543, 0.04), ring(0.549, 0.044), ring(0.58, 0.042), ring(0.586, 0.037)], { sides: 14, axis: "x" });
    // Slide gloves, with a puck in the palm for touching the road.
    k.bone(hand).paint(S.glove);
    k.loft([ring(0.575, 0.03), ring(0.598, 0.032), [s * 0.63, y, z, 0.041, 0.021], [s * 0.668, y - 0.002, z, 0.042, 0.019], [s * 0.684, y - 0.003, z, 0.037, 0.015]], { sides: 12, axis: "x", power: 2.5 });
    for (let f = 0; f < 4; f++) { const o = (f - 1.5) * 0.0185, l = [0.05, 0.062, 0.058, 0.044][f]; k.paint(f % 2 ? S.glove : S.glove, 1.05);
      k.tube([[s * 0.672, y - 0.002, z + o], [s * (0.672 + l * 0.6), y - 0.006, z + o * 1.08], [s * (0.672 + l), y - 0.019, z + o * 1.1]], t => 0.0098 * (1 - 0.3 * t ** 3), { sides: 7, steps: 5 }); }
    k.tube([[s * 0.612, y - 0.004, z + 0.03], [s * 0.64, y - 0.011, z + 0.056], [s * 0.668, y - 0.016, z + 0.066]], t => 0.0115 * (1 - 0.25 * t ** 3), { sides: 7, steps: 5 });
    k.paint(S.hoodieTrim).rod(s * 0.645, y - 0.024, z, 0.027, 0.014, { sides: 14, bevel: 0.004 });
  }
  // Cropped cargo trousers.
  k.paint(S.pants).bone(B.hips).cloth(0).loft([[0, 0.79, -0.002, 0.118, 0.1], [0, 0.83, -0.002, 0.136, 0.108], [0, 0.88, 0, 0.13, 0.102]], { sides: 22, power: 2.3 });
  for (const s of [1, -1]) {
    const [leg, shin, foot] = s > 0 ? [B.legL, B.shinL, B.footL] : [B.legR, B.shinR, B.footR], x = s * 0.09;
    k.bone(q => (q.y > 0.66 ? split(B.hips, leg, step(0.87, 0.76, q.y)) : split(leg, shin, step(0.53, 0.42, q.y)))).cloth(q => step(0.5, 0.2, q.y) * 0.4);
    k.paint(S.pants).loft([[x * 0.7, 0.872, 0, 0.082, 0.098], [x * 0.92, 0.8, 0.002, 0.089, 0.1], [x, 0.7, 0.004, 0.082, 0.092], [x, 0.6, 0.006, 0.077, 0.085], [x, 0.5, 0.012, 0.077, 0.084], [x, 0.42, 0.008, 0.078, 0.084], [x, 0.33, 0.002, 0.08, 0.085], [x, 0.26, -0.002, 0.08, 0.084], [x, 0.235, -0.003, 0.066, 0.07]],
      { sides: 18, power: 2.2, warp: (u, v, a, t) => { const w = 1 + 0.04 * Math.sin(a * 3 + t * 17 + s) * step(0.2, 0.5, t); return [u * w, v * w]; } });
    k.paint(S.pantsTrim).loft([[x, 0.252, -0.003, 0.078, 0.082], [x, 0.247, -0.003, 0.084, 0.088], [x, 0.216, -0.004, 0.084, 0.088], [x, 0.211, -0.004, 0.076, 0.08]], { sides: 18, power: 2.2 });
    k.paint(S.pants, 0.9).bone(leg).within([x + s * 0.082, 0.615, 0.006, 0, 0, s * 0.03], q => q.box(0, 0, 0, 0.026, 0.135, 0.108, 0.01).paint(S.pantsTrim).box(s * 0.006, 0.05, 0, 0.026, 0.038, 0.114, 0.008));
    k.paint(S.skin).bone(shin).cloth(0).loft([[x, 0.29, -0.004, 0.044, 0.048], [x, 0.2, -0.012, 0.036, 0.04], [x, 0.15, -0.012, 0.033, 0.037]], { sides: 12, caps: false });
    k.paint(S.sock).bone(q => split(shin, foot, step(0.13, 0.09, q.y))).loft([[x, 0.185, -0.012, 0.04, 0.044], [x, 0.18, -0.012, 0.043, 0.047], [x, 0.155, -0.012, 0.041, 0.045], [x, 0.13, -0.012, 0.039, 0.045], [x, 0.09, -0.008, 0.042, 0.05]], { sides: 14 });
    // Chunky skate shoes.
    k.bone(foot).push(x, 0, -0.012, 0, s * 0.07, 0);
    const shoe = (y, w, back, toe, pw = 2.5) => [0, y, (toe + back) / 2, w, (toe - back) / 2, pw];
    k.paint(S.sole).loft([shoe(0, 0.044, -0.068, 0.158), shoe(0.005, 0.05, -0.075, 0.167), shoe(0.026, 0.051, -0.076, 0.168), shoe(0.032, 0.047, -0.071, 0.163)], { sides: 26, power: 2.6 });
    k.paint(S.shoe).loft([shoe(0.029, 0.046, -0.07, 0.16), shoe(0.046, 0.047, -0.071, 0.156), shoe(0.064, 0.0445, -0.069, 0.126), shoe(0.083, 0.041, -0.067, 0.078), shoe(0.104, 0.0405, -0.066, 0.046), shoe(0.122, 0.042, -0.068, 0.04), shoe(0.128, 0.037, -0.062, 0.034)], { sides: 26, power: 2.35 });
    k.paint(S.sole, 0.98).ball(0, 0.043, 0.122, 0.042, 0.02, 0.04, { sides: 14, rows: 7 });
    if (k.detail === 1) k.paint(S.white);
    if (k.detail === 1) for (let i = 0; i < 4; i++) k.within([0, 0.078 + i * 0.0125, 0.104 - i * 0.0185, -0.72, 0, 0], q => q.box(0, 0, 0, 0.05 - i * 0.003, 0.0055, 0.009, 0.002));
    k.paint(S.hoodieTrim).box(s * 0.045, 0.063, 0.01, 0.006, 0.02, 0.066, 0.002).box(0, 0.105, -0.069, 0.026, 0.034, 0.008, 0.003);
    k.pop();
  }
}

// Deck outline by distance along the board: a long, slightly tapered cruiser.
const LONG = 0.52;
const outline = t => 0.126 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 5.2)) * (1 - 0.1 * step(0.2, 1, t) - 0.05 * step(0.3, 1, -t));
const rocker = t => 0.118 + 0.034 * step(0.62, 1, Math.abs(t)) - 0.006 * (1 - t * t);
function buildBoard(k) {
  k.bone(B.board).cloth(0);
  const n = k.few(36, 14), side = k.few(8, 4), deck = (lift, inset, pick) => {
    const rows = [];
    for (let r = 0; r <= n; r++) { const t = Math.sin(((r / n) * 2 - 1) * Math.PI * 0.5), w = Math.max(0.002, outline(t) - inset);
      rows.push(Array.from({ length: side + 1 }, (_, s) => { const u = (s / side) * 2 - 1; return [u * w, rocker(t) + lift + 0.011 * u * u, t * LONG]; })); }
    return [rows, pick];
  };
  const [top] = deck(0.0125, 0.001), [low] = deck(0, 0.003);
  const art = (v, u) => { const z = v * 2 - 1, x = u * 2 - 1, wave = z + 0.16 * Math.sin(x * 2.6 + 0.6);
    if (x * x * 0.1 + (z + 0.12) ** 2 * 3.4 < 0.1) return [S.deckB, 1, 0];
    return wave > 0.5 || (wave > 0.28 && wave < 0.38) ? [S.deckC, 1, 0] : wave > 0.16 && wave < 0.28 ? [S.deckB, 1, 0] : wave < -0.56 ? [S.deckC, 1, 0] : [S.deckA, 1, 0]; };
  k.paint(S.grip).sheet(top, { flip: false, color: (v, u) => (Math.abs(u - 0.5) < 0.1 && Math.abs(v - 0.5) < 0.36 ? [S.deckA, 1, 0] : v < 0.1 || v > 0.9 ? [S.deckB, 0.96, 0] : [S.grip, 1, 0]) });
  k.sheet(low, { flip: true, color: art });
  const rim = [low, top].map(rows => [...rows.map(r => r.at(-1)), ...rows.map(r => r[0]).reverse()]);
  k.paint(S.ply).sheet(rim, { wrap: true, flip: true });
  for (const [z, truck, axle] of [[-0.335, B.truckF, B.axleF], [0.335, B.truckR, B.axleR]]) {
    k.bone(B.board).paint(S.metal, 0.8).box(0, 0.11, z, 0.058, 0.014, 0.1, 0.004);
    k.paint(S.grip, 1.5); if (k.detail === 1) for (const a of [-1, 1]) for (const b of [-1, 1]) k.rod(a * 0.02, rocker(z / LONG) + 0.0135, z + b * 0.036, 0.0052, 0.004, { sides: 8 });
    k.bone(truck).paint(S.metal).loft([[-0.096, 0.046, z, 0.0095, 0.0095], [-0.05, 0.05, z, 0.014, 0.0155], [0, 0.064, z, 0.02, 0.026], [0.05, 0.05, z, 0.014, 0.0155], [0.096, 0.046, z, 0.0095, 0.0095]], { sides: 10, axis: "x" });
    k.paint(S.deckB).rod(0, 0.088, z, 0.0155, 0.03, { sides: 12, bevel: 0.004 });
    k.bone(axle);
    for (const s of [-1, 1]) {
      k.paint(S.wheel).loft([[s * 0.084, 0.046, z, 0.031, 0.031], [s * 0.089, 0.046, z, 0.041, 0.041], [s * 0.101, 0.046, z, 0.046, 0.046], [s * 0.131, 0.046, z, 0.046, 0.046], [s * 0.142, 0.046, z, 0.041, 0.041], [s * 0.145, 0.046, z, 0.03, 0.03]], { sides: 22, axis: "x" });
      k.paint(S.core).rod(s * 0.1435, 0.046, z, 0.022, 0.007, { sides: 12, axis: "x" });
      if (k.detail === 1) for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; k.paint(S.wheel, 0.72).box(s * 0.1465, 0.046 + Math.sin(a) * 0.033, z + Math.cos(a) * 0.033, 0.003, 0.009, 0.009, 0.001); }
      if (k.detail === 1) k.paint(S.metal).rod(s * 0.15, 0.046, z, 0.008, 0.014, { sides: 8, axis: "x" });
    }
  }
}

const cache = new Map();
/** Put the triangles that carry an ink line first. Eyes, lips and deck art have none. */
function inkFirst(k) {
  const lined = [], plain = [];
  for (let i = 0; i < k.i.length; i += 3) (k.c[k.i[i] * 3 + 2] + k.c[k.i[i + 1] * 3 + 2] + k.c[k.i[i + 2] * 3 + 2] > 2.9 ? plain : lined).push(k.i[i], k.i[i + 1], k.i[i + 2]);
  k.i = lined.concat(plain);
  return lined.length;
}
/**
 * The whole figure and board as one skinned geometry per hair style. It holds two models: `full`,
 * and a `lite` one for puddles, shadows and riders further off. `vertices` counts the full one.
 */
export function skaterGeometry(hair) {
  const key = item("hair", hair).id;
  if (!cache.has(key)) {
    const pieces = [1, 0.4].map(detail => { const k = new Clay(detail); buildBoard(k); buildBody(k); buildHead(k); buildHair(k, key); return k; }), lines = pieces.map(inkFirst);
    const { geometry: g, starts } = join(pieces, { skin: true, uv: true });
    g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.8, 0), 1.6);
    g.userData = { full: { start: 0, count: starts[1] }, fullInk: { start: 0, count: lines[0] }, lite: { start: starts[1], count: starts[2] - starts[1] }, liteInk: { start: starts[1], count: lines[1] }, vertices: pieces[0].count };
    g.addEventListener("dispose", () => cache.delete(key));
    cache.set(key, g);
  }
  return cache.get(key);
}

const eyes = { ink: ["#3a5fc8", "#8fc7ff"], chestnut: ["#8a5a2b", "#f0b56c"], honey: ["#2f8f6b", "#93e0b0"], silver: ["#3f6fb5", "#a9dcff"], sakura: ["#b4447c", "#ffb0cf"], aqua: ["#1f7f96", "#8ff0ee"], ember: ["#a8641c", "#ffd479"], violet: ["#6a4bc4", "#cbb4ff"] };
const trousers = { navy: ["#d9c7a3", "#b79f78"], sakura: ["#4a5578", "#353f60"], mint: ["#f1e6cf", "#c9b893"], sunset: ["#36436b", "#27314f"], cream: ["#5d7a63", "#46604c"], obsidian: ["#a89b86", "#857961"] };
const trims = { navy: "#f5f1e6", sakura: "#fff4f6", mint: "#f7f4e4", sunset: "#fff0d2", cream: "#e8734a", obsidian: "#ffb347" };
export function paintPalette(list, look) {
  const c = (field, i = 0) => item(field, look[field]).colors[i];
  const set = (slot, hex, k = 1) => { const [r, g, b] = raw(hex); list[slot].set(Math.min(1, r * k), Math.min(1, g * k), Math.min(1, b * k)); };
  const [iris, low] = eyes[look.tint] ?? eyes.ink, [pants, cuff] = trousers[look.hoodie] ?? trousers.navy, trim = trims[look.hoodie] ?? "#ffffff";
  set(S.skin, "#ffdcc4"); set(S.hair, c("tint")); set(S.hairDark, c("tint"), 0.84); set(S.hoodie, c("hoodie")); set(S.hoodieTrim, trim); set(S.pants, pants); set(S.pantsTrim, cuff);
  set(S.shoe, look.hoodie === "obsidian" ? "#e8553f" : "#f4f1ea"); set(S.sole, "#fffdf6"); set(S.white, "#ffffff"); set(S.line, "#2a2038"); set(S.iris, iris); set(S.irisLow, low); set(S.blush, "#ffb7a4");
  set(S.grip, "#3a3d4d"); set(S.ply, "#e6b87e"); set(S.deckA, c("deck", 0)); set(S.deckB, c("deck", 1)); set(S.deckC, c("deck", 2)); set(S.metal, "#c9d2e2"); set(S.wheel, c("wheels")); set(S.core, "#fdfdff"); set(S.glove, "#3d4258"); set(S.sock, "#fdf8ee");
  return list;
}

// ---- Poses -----------------------------------------------------------------
// A pose is a short list of targets in board space: where the hips, hands and
// feet are and which way the trunk points. Limbs are solved from there, so any
// two poses blend cleanly and the shoes never leave the grip tape.
// Turns are measured from straight back, so 1.57 is side-on and 3.14 would face uphill.
const pose = o => {
  const p = blank(o);
  for (const k of ["hipTurn", "turn", "look", "yawL", "yawR"]) p[k] = Math.PI - p[k];
  for (const k of ["hipRoll", "roll", "tilt"]) p[k] = -p[k];
  return p;
};
const blank = (o = {}) => ({
  hips: [0.02, 0.8, 0.03], hipTurn: 1.05, hipPitch: 0.1, hipRoll: 0, turn: 0.95, pitch: 0.2, roll: 0, look: 0.28, nod: 0.02, tilt: 0,
  left: [0.5, 1.02, -0.42], right: [0.02, 0.86, 0.6], elbow: -0.35, footL: [0.005, 0, -0.23], footR: [0.005, 0, 0.25], yawL: 0.95, yawR: 1.35, liftL: 0, liftR: 0, ...o,
});
export const poses = {
  ride: pose(),
  stand: pose({ hips: [0, 0.855, 0.02], hipTurn: 0.75, hipPitch: 0.02, turn: 0.55, pitch: 0.03, look: 0.1, nod: 0, left: [0.34, 0.83, -0.24], right: [-0.16, 0.82, 0.34], elbow: -0.2, yawL: 0.7, yawR: 1.15 }),
  // Stopped across the slope, hands in the hoodie pocket, or one thrown up in a wave.
  idle: pose({ hips: [-0.015, 0.852, 0.015], hipTurn: 1.5, hipPitch: -0.03, hipRoll: 0.03, turn: 1.42, pitch: 0.05, look: 1.3, nod: 0.03, tilt: 0.05, left: [0.17, 0.9, -0.1], right: [0.17, 0.9, 0.12], elbow: -0.1, footL: [0.005, 0, -0.2], footR: [0.005, 0, 0.19], yawL: 1.2, yawR: 1.75 }),
  wave: pose({ hips: [-0.01, 0.855, -0.01], hipTurn: 1.5, hipPitch: -0.03, hipRoll: -0.03, turn: 1.36, pitch: -0.02, look: 1.25, nod: 0.05, tilt: -0.09, left: [0.2, 1.62, -0.36], right: [0.17, 0.9, 0.12], elbow: 0.25, footL: [0.005, 0, -0.2], footR: [0.005, 0, 0.19], yawL: 1.2, yawR: 1.75 }),
  tuck: pose({ hips: [-0.05, 0.56, 0.14], hipTurn: 0.62, hipPitch: 0.75, turn: 0.42, pitch: 1.12, look: 0.12, nod: -0.06, left: [0.13, 0.66, -0.3], right: [-0.14, 0.72, 0.38], elbow: -0.5, yawL: 0.5, yawR: 0.95, footL: [0, 0, -0.18], footR: [-0.02, 0, 0.26] }),
  toe: pose({ hips: [0.13, 0.7, 0.03], hipTurn: 1.1, hipPitch: 0.2, hipRoll: 0.06, turn: 0.95, pitch: 0.42, roll: 0.1, look: 0.15, left: [0.62, 0.86, -0.46], right: [0.16, 0.95, 0.66], tilt: 0.06 }),
  heel: pose({ hips: [-0.16, 0.7, 0.05], hipTurn: 1.15, hipPitch: -0.02, hipRoll: -0.05, turn: 1.0, pitch: 0.12, roll: -0.1, look: 0.2, left: [0.44, 1.12, -0.5], right: [-0.2, 0.96, 0.62], tilt: -0.06 }),
  // Powerslides: the board swings across the road, one glove near the ground.
  slideR: pose({ hips: [0.17, 0.5, 0.1], hipTurn: 1.25, hipPitch: 0.34, hipRoll: 0.14, turn: 1.0, pitch: 0.55, roll: 0.3, look: 0.02, nod: 0.05, tilt: 0.12, left: [0.72, 0.3, -0.34], right: [-0.1, 1.2, 0.68], elbow: 0.1, footL: [0.005, 0, -0.27], footR: [0, 0, 0.27] }),
  slideL: pose({ hips: [-0.3, 0.47, 0.06], hipTurn: 1.35, hipPitch: -0.26, hipRoll: -0.14, turn: 1.2, pitch: 0.02, roll: -0.24, look: 0.1, nod: 0.12, tilt: -0.1, left: [0.34, 1.02, -0.66], right: [-0.62, 0.22, 0.42], elbow: 0.15, footL: [0.005, 0, -0.27], footR: [0, 0, 0.27] }),
  crouch: pose({ hips: [-0.02, 0.56, 0.06], hipPitch: 0.5, pitch: 0.72, look: 0.25, left: [0.46, 0.62, -0.34], right: [-0.1, 0.62, 0.62] }),
  air: pose({ hips: [0.0, 0.68, 0.06], hipTurn: 0.95, hipPitch: 0.32, turn: 0.75, pitch: 0.38, look: 0.1, left: [0.46, 1.28, -0.5], right: [-0.18, 1.3, 0.66], elbow: -0.1 }),
  // Knees up, one glove on the rail and the other thrown at the sky.
  grab: pose({ hips: [-0.13, 0.46, 0.04], hipTurn: 1.2, hipPitch: 0.52, hipRoll: -0.06, turn: 0.95, pitch: 0.66, roll: 0.16, look: 0.02, nod: -0.1, tilt: 0.1, left: [-0.74, 1.16, 0.16], right: [0.17, 0.08, 0.06], elbow: 0.35, footL: [0.01, 0, -0.28], footR: [0, 0, 0.29], yawL: 0.8, yawR: 1.6 }),
  // Wound up like a top: one arm leads high, the other trails low and wide.
  spin: pose({ hips: [0, 0.57, 0.02], hipTurn: 1.1, hipPitch: 0.34, turn: 0.35, pitch: 0.3, roll: -0.18, look: -0.5, nod: 0.04, tilt: -0.12, left: [0.5, 1.5, -0.44], right: [-0.52, 0.86, 0.46], elbow: 0.1, footL: [0.005, 0, -0.27], footR: [0, 0, 0.28] }),
  cheer: pose({ hips: [0.01, 0.845, 0.02], hipTurn: 0.55, hipPitch: -0.03, hipRoll: 0.04, turn: 0.12, pitch: -0.09, look: -0.42, nod: -0.08, tilt: -0.1, left: [0.4, 0.98, -0.16], right: [-0.3, 1.86, -0.04], elbow: 0.2, yawL: 0.6, yawR: 1.1 }),
  // Both arms up in a wide V, chest to the sky.
  victory: pose({ hips: [0.03, 0.83, 0.01], hipTurn: 0.5, hipPitch: -0.1, hipRoll: -0.05, turn: 0.1, pitch: -0.2, roll: 0.04, look: -0.36, nod: -0.2, tilt: 0.1, left: [-0.42, 1.8, -0.2], right: [0.46, 1.84, -0.12], elbow: 0.5, footL: [0.005, 0, -0.25], footR: [0.005, 0, 0.24], yawL: 0.6, yawR: 1.1 }),
  tumble: pose({ hips: [0.05, 0.7, 0.04], hipPitch: 0.35, pitch: 0.5, roll: 0.24, look: 0.3, left: [0.62, 1.25, -0.5], right: [-0.3, 1.3, 0.62], elbow: 0 }),
  push: pose({ hips: [-0.02, 0.76, -0.06], hipTurn: 0.35, hipPitch: 0.3, turn: 0.25, pitch: 0.48, look: 0.05, left: [0.16, 0.86, 0.1], right: [-0.3, 0.9, -0.16], elbow: -0.3, footL: [0.01, 0, -0.18], yawL: 0.25, footR: [-0.19, -DECK, 0.05], yawR: 0.15 }),
};
// While skating a pose is one flat row of numbers, so blending dozens of them a frame costs no memory.
const fields = ["hipTurn", "hipPitch", "hipRoll", "turn", "pitch", "roll", "look", "nod", "tilt", "elbow", "yawL", "yawR", "liftL", "liftR"], targets = ["hips", "left", "right", "footL", "footR"];
const I = Object.fromEntries([...fields.map((name, i) => [name, i]), ...targets.map((name, i) => [name, fields.length + i * 3])]), SIZE = fields.length + targets.length * 3;
const rows = Object.fromEntries(Object.entries(poses).map(([name, p]) => [name, Float64Array.from([...fields.map(f => p[f]), ...targets.flatMap(t => p[t])])]));
const addPose = (to, from, w) => { for (let i = 0; i < SIZE; i++) to[i] += (from[i] - to[i]) * w; };

const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), R = new T.Vector3(), K = new T.Vector3(), H = new T.Vector3(), D = new T.Vector3();
const down = new T.Vector3(0, -1, 0);
/** Point a bone whose rest direction is `rest` along `to`, keeping its front towards `front`. */
function aim(bone, rest, to, front, restFront) {
  // Build matching frames for rest and target, then rotate one onto the other.
  Z.crossVectors(rest, restFront).normalize(); X.crossVectors(rest, Z).normalize();
  M.makeBasis(X, rest, Z); Q.setFromRotationMatrix(M).invert();
  Z.crossVectors(to, front).normalize(); X.crossVectors(to, Z).normalize();
  M.makeBasis(X, to, Z);
  bone.quaternion.setFromRotationMatrix(M).multiply(Q);
}
const V = (...a) => new T.Vector3(...a);
const LEFT = V(1, 0, 0), RIGHT = V(-1, 0, 0), FRONT = V(0, 0, 1), BACK = V(0, 0, -1), UP = V(0, 1, 0);
const sides = Object.fromEntries(["L", "R"].map(s => [s, { arm: B["arm" + s], fore: B["fore" + s], hand: B["hand" + s], leg: B["leg" + s], shin: B["shin" + s], foot: B["foot" + s] }]));
const thighRest = { L: V(0.006, -0.38, 0.012).normalize(), R: V(-0.006, -0.38, 0.012).normalize() }, shinRest = { L: V(0.002, -0.38, -0.022).normalize(), R: V(-0.002, -0.38, -0.022).normalize() };

export function createSkater(shared, look = preset("aoi"), { ink = true } = {}) {
  const palette = { value: Array.from({ length: SLOTS }, () => new T.Vector3(1, 1, 1)) };
  paintPalette(palette.value, look);
  const group = new T.Group();
  group.name = "Skater";
  const bones = names.map(n => { const b = new T.Bone(); b.name = n; b.position.set(...J[n]); group.add(b); return b; });
  group.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  const skin = toon(shared, { palette, rim: 0.42, blur: 0.035, name: "skater" });
  // Each rig has its own name for the shared vertices, so it can pick its own model in every pass.
  const shapes = new Map(), shade = { start: 0, count: 0 };
  let ranges = null, line = null;
  const shape = hair => {
    const g = skaterGeometry(hair);
    if (!shapes.has(g)) shapes.set(g, [share(g), share(g)]);
    ranges = g.userData;
    Object.assign(shade, ranges.lite);
    return shapes.get(g);
  };
  const use = (g, r) => g.setDrawRange(r.start, r.count);
  const mesh = new T.SkinnedMesh(shape(look.hair)[0], skin);
  shadowRange(mesh, shade);
  mesh.name = "Skater and longboard";
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  // Its own shadow material: one shared with vans and trees would be set up again for each kind, every frame.
  mesh.customDepthMaterial = new T.MeshDepthMaterial();
  mesh.bind(skeleton, new T.Matrix4());
  group.add(mesh);
  let outlineMesh = null;
  if (ink) {
    line = shape(look.hair)[1];
    outlineMesh = new T.SkinnedMesh(line, toon(shared, { palette, ink: 0.0046, name: "ink" }));
    for (const name of ["uGust", "uLift", "uDrag"]) outlineMesh.material.uniforms[name] = skin.uniforms[name];
    outlineMesh.name = "Ink line";
    outlineMesh.frustumCulled = false;
    outlineMesh.layers.set(1);
    outlineMesh.bind(skeleton, new T.Matrix4());
    group.add(outlineMesh);
  }
  const now = rows.stand.slice(), want = rows.stand.slice();
  const tail = { a: V(0, -0.5, -1).normalize(), b: V(0, -1, -0.4).normalize() };
  let wheel = 0, clock = 0;
  const body = new T.Quaternion(), chest = new T.Quaternion(), head = new T.Quaternion();
  const from = V(), to = V(), pole = V(), hip = V(), ankle = V(), knee = V(), keep = new T.Quaternion();
  const trucks = [{ truck: B.truckF, axle: B.axleF, sign: 1, at: V(...J[names[B.truckF]]) }, { truck: B.truckR, axle: B.axleR, sign: -1, at: V(...J[names[B.truckR]]) }];
  const turnTo = (q, yaw, pitch, roll) => q.setFromEuler(E.set(pitch, yaw, roll, "YXZ"));

  function limb(upper, lower, tip, from, to, l1, l2, pole, rest1, rest2, restFront) {
    D.subVectors(to, from);
    const reach = Math.min(D.length(), (l1 + l2) * 0.998), far = Math.max(reach, Math.abs(l1 - l2) + 0.01);
    D.normalize();
    const c = (l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), s = Math.sqrt(Math.max(0, 1 - c * c));
    K.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
    P.copy(from).addScaledVector(D, c * l1).addScaledVector(K, s * l1); // the knee or elbow
    upper.position.copy(from);
    R.subVectors(P, from).normalize();
    aim(upper, rest1, R, K, restFront);
    lower.position.copy(P);
    H.copy(from).addScaledVector(D, far);
    R.subVectors(H, P).normalize();
    aim(lower, rest2, R, K, restFront);
    tip.position.copy(H);
  }

  function solve(twist) {
    const b = bones, q = now;
    turnTo(body, q[I.hipTurn], q[I.hipPitch], q[I.hipRoll]);
    turnTo(chest, q[I.turn] + twist * 0.42, q[I.pitch], q[I.roll]);
    b[B.hips].position.set(q[I.hips], q[I.hips + 1] + DECK, q[I.hips + 2]);
    b[B.hips].quaternion.copy(body);
    b[B.spine].position.copy(P.set(0, 0.11, 0).applyQuaternion(body).add(b[B.hips].position));
    b[B.spine].quaternion.copy(body).slerp(chest, 0.5);
    b[B.chest].position.copy(P.set(0, 0.14, 0).applyQuaternion(b[B.spine].quaternion).add(b[B.spine].position));
    b[B.chest].quaternion.copy(chest);
    const c = b[B.chest];
    turnTo(head, q[I.look] + twist * 0.92, q[I.nod], q[I.tilt]);
    b[B.neck].position.copy(P.set(0, 0.205, -0.012).applyQuaternion(chest).add(c.position));
    b[B.neck].quaternion.copy(chest).slerp(head, 0.55);
    b[B.head].position.copy(P.set(0, 0.053, 0.016).applyQuaternion(b[B.neck].quaternion).add(b[B.neck].position));
    b[B.head].quaternion.copy(head);
    for (let i = 0; i < 2; i++) {
      const l = i === 0, s = l ? 1 : -1, arm = l ? sides.L : sides.R;
      // Arms. Hands are given in board space, elbows fall down and back.
      const t = l ? I.left : I.right;
      from.set(s * 0.148, 0.165, -0.004).applyQuaternion(chest).add(c.position);
      to.set(q[t], q[t + 1] + DECK, q[t + 2]);
      pole.set(s * 0.35, -0.8 + q[I.elbow] * -0.6, -0.55).applyQuaternion(chest);
      limb(b[arm.arm], b[arm.fore], b[arm.hand], from, to, UPPER_ARM, FOREARM, pole, l ? LEFT : RIGHT, l ? LEFT : RIGHT, BACK);
      b[arm.hand].quaternion.copy(b[arm.fore].quaternion);
      // Legs. Ankles sit above shoes that stay flat on the deck.
      const f = l ? I.footL : I.footR, yaw = q[l ? I.yawL : I.yawR], lift = q[l ? I.liftL : I.liftR], foot = b[arm.foot];
      hip.set(s * 0.088, -0.01, 0).applyQuaternion(body).add(b[B.hips].position);
      turnTo(foot.quaternion, yaw, lift, 0);
      ankle.set(0, 0.09, 0).applyQuaternion(foot.quaternion).add(R.set(q[f] - Math.sin(yaw) * 0.045, q[f + 1] + DECK, q[f + 2] - Math.cos(yaw) * 0.045));
      knee.set(Math.sin(yaw), 0.12, Math.cos(yaw)).lerp(R.set(0, 0, 1).applyQuaternion(body), 0.4);
      keep.copy(foot.quaternion);
      limb(b[arm.leg], b[arm.shin], foot, hip, ankle, THIGH, SHIN, knee, l ? thighRest.L : thighRest.R, l ? shinRest.L : shinRest.R, FRONT);
      foot.quaternion.copy(keep);
    }
  }

  const rig = {
    group, mesh, bones, palette, look,
    dress(next) {
      rig.look = next;
      paintPalette(palette.value, next);
      [mesh.geometry, line] = shape(next.hair);
      if (outlineMesh) outlineMesh.geometry = line;
      rig.detail(true);
    },
    /** Pick the model for the pass that comes next. */
    detail(full) { use(mesh.geometry, full ? ranges.full : ranges.lite); if (outlineMesh) use(line, full ? ranges.fullInk : ranges.liteInk); },
    /** Start from a pose, then `mix` others in. */
    begin(name) { want.set(rows[name]); return rig; },
    mix(name, w) { if (w > 0.001) addPose(want, rows[name], Math.min(1, w)); return rig; },
    /** Ease towards the wanted pose and place every bone. */
    settle(dt, { rate = 12, roll = 0, steer = 0, boardYaw = 0, boardPitch = 0, boardRoll = 0, rise = 0, gust = 0.4, lift = 0, twist = 0, drag = FRONT } = {}) {
      addPose(now, want, dt <= 0 ? 1 : 1 - Math.exp(-rate * dt));
      solve(twist);
      const board = bones[B.board];
      board.position.set(0, rise, 0);
      board.quaternion.setFromEuler(E.set(boardPitch, boardYaw, boardRoll, "YXZ"));
      wheel = (wheel + roll) % (Math.PI * 2);
      for (let i = 0; i < 2; i++) {
        const t = bones[trucks[i].truck], a = bones[trucks[i].axle], s = trucks[i].sign;
        t.position.copy(trucks[i].at).applyQuaternion(board.quaternion).add(board.position);
        t.quaternion.copy(board.quaternion).multiply(Q.setFromAxisAngle(UP, steer * 0.22 * s));
        a.position.set(0, -0.039, 0).applyQuaternion(t.quaternion).add(t.position);
        a.quaternion.copy(t.quaternion).multiply(Q.setFromAxisAngle(LEFT, -wheel));
      }
      // The ponytail trails in the wind, a beat behind the head.
      const h = bones[B.head], k = dt <= 0 ? 1 : 1 - Math.exp(-dt * 9), k2 = dt <= 0 ? 1 : 1 - Math.exp(-dt * 6);
      clock += dt;
      const flow = X.copy(drag).multiplyScalar(0.35 + gust * 1.25).add(down).addScaledVector(UP, lift * 1.5 + gust * 0.22 * (1 + Math.sin(clock * (7 + gust * 5)))).addScaledVector(Y.set(0, 0, -0.55).applyQuaternion(h.quaternion), 1).normalize();
      tail.a.lerp(flow, k).normalize();
      // The tip whips from side to side, more as the wind rises.
      R.set(drag.z, 0, -drag.x).multiplyScalar(Math.sin(clock * (8.5 + gust * 6) - 1.2) * gust * 0.3);
      tail.b.lerp(flow.add(R), k2).normalize();
      bones[B.tail1].position.copy(P.set(0, J.tail1[1] - J.head[1], J.tail1[2] - J.head[2]).applyQuaternion(h.quaternion).add(h.position));
      const r1 = R.set(0, J.tail2[1] - J.tail1[1], J.tail2[2] - J.tail1[2]), len = r1.length();
      const a = Y.copy(tail.a);
      bones[B.tail1].quaternion.setFromUnitVectors(r1.normalize(), a);
      bones[B.tail2].position.copy(a).multiplyScalar(len).add(bones[B.tail1].position);
      bones[B.tail2].quaternion.setFromUnitVectors(r1, tail.b);
      const u = skin.uniforms;
      u.uGust.value = gust; u.uLift.value = lift; u.uDrag.value.copy(drag);
    },
    dispose() { skeleton.dispose(); skin.dispose(); mesh.customDepthMaterial.dispose(); outlineMesh?.material.dispose(); for (const [g, pair] of shapes) { for (const q of pair) q.dispose(); g.dispose(); } },
  };
  rig.detail(true);
  rig.begin("stand").settle(0);
  return rig;
}

/** The posed figure as plain meshes with vertex colours, for the 3D library. */
export function bakeSkater(look, name = "tuck", setup) {
  const rig = createSkater({ uTime: { value: 0 } }, look, { ink: false });
  rig.begin(name);
  setup?.(rig);
  rig.settle(0);
  rig.group.updateMatrixWorld(true);
  rig.mesh.skeleton.update();
  const source = skaterGeometry(look.hair), { vertices: count, full } = source.userData, out = new T.BufferGeometry();
  const position = new Float32Array(count * 3), color = new Float32Array(count * 3), normal = new Float32Array(count * 3), p = new T.Vector3(), n = new T.Vector3(), m = new T.Matrix4(), t = new T.Matrix4(), c = new T.Color();
  const { skinIndex, skinWeight, color: slot } = source.attributes, { bones, boneInverses } = rig.mesh.skeleton;
  const mats = bones.map((b, i) => new T.Matrix4().multiplyMatrices(b.matrixWorld, boneInverses[i]));
  for (let i = 0; i < count; i++) {
    m.elements.fill(0);
    for (let j = 0; j < 4; j++) { const w = skinWeight.getComponent(i, j); if (!w) continue; t.copy(mats[skinIndex.getComponent(i, j)]); for (let e = 0; e < 16; e++) m.elements[e] += t.elements[e] * w; }
    p.fromBufferAttribute(source.attributes.position, i).applyMatrix4(m).toArray(position, i * 3);
    n.fromBufferAttribute(source.attributes.normal, i).transformDirection(m).toArray(normal, i * 3);
    const q = rig.palette.value[Math.round(slot.getX(i))], k = slot.getY(i);
    c.setRGB(Math.min(1, q.x * k), Math.min(1, q.y * k), Math.min(1, q.z * k), T.SRGBColorSpace).toArray(color, i * 3);
  }
  out.setAttribute("position", new T.BufferAttribute(position, 3));
  out.setAttribute("normal", new T.BufferAttribute(normal, 3));
  out.setAttribute("color", new T.BufferAttribute(color, 3));
  out.setIndex(Array.from(source.index.array.subarray(full.start, full.start + full.count)));
  rig.dispose();
  return out;
}
