// Paints colour, relief, roughness and material class for the operator charts.
import { AREA, HEAD, BODY, clamp, mix, step, noise, fbm, hash } from "./kit.mjs";
const { abs, max, min, hypot, floor, round, sin, cos } = Math;

// Material classes live in alpha, light in the lowest roughness. See operators.js.
export const CLOTH = 128, HAIR = 105, SKIN = 90, TEAM = 219;
export const rgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v / 255);

export class Sheet {
  constructor(size, base = [.13, .14, .15]) {
    this.size = size; const n = size * size;
    this.c = new Float32Array(n * 3); this.h = new Float32Array(n); this.r = new Float32Array(n).fill(.7); this.a = new Uint8Array(n).fill(CLOTH);
    for (let i = 0; i < n * 3; i++) this.c[i] = base[i % 3];
  }
  /** paint(u, v, px) sets px.c, px.h (mm), px.r and px.a. v runs down the picture. */
  fill([x0, y0, x1, y1], paint) {
    const { size: s, c, h, r, a } = this, px = { c: [0, 0, 0], h: 0, r: .7, a: CLOTH };
    for (let y = floor(y0 * s); y < Math.ceil(y1 * s); y++) for (let x = floor(x0 * s); x < Math.ceil(x1 * s); x++) {
      const i = y * s + x; px.c[0] = c[i * 3]; px.c[1] = c[i * 3 + 1]; px.c[2] = c[i * 3 + 2]; px.h = 0; px.r = .7; px.a = CLOTH;
      paint(((x + .5) / s - x0) / (x1 - x0), ((y + .5) / s - y0) / (y1 - y0), px);
      c[i * 3] = px.c[0]; c[i * 3 + 1] = px.c[1]; c[i * 3 + 2] = px.c[2]; h[i] = px.h; r[i] = px.r; a[i] = px.a;
    }
  }
  /** Average down, then read the slope of the relief. */
  bake(size) {
    const k = this.size / size, n = size * size, c = new Float32Array(n * 3), h = new Float32Array(n), r = new Float32Array(n), a = new Uint8Array(n), q = k * k;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = y * size + x;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = (y * k + j) * this.size + x * k + i; for (let e = 0; e < 3; e++) c[o * 3 + e] += this.c[p * 3 + e] / q; h[o] += this.h[p] / q; r[o] += this.r[p] / q; }
      a[o] = this.a[(y * k + (k >> 1)) * this.size + x * k + (k >> 1)];
    }
    const xy = new Float32Array(n * 2), at = (x, y) => h[clamp(y, 0, size - 1) * size + clamp(x, 0, size - 1)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * .5 * size / 1024, ny = (at(x, y - 1) - at(x, y + 1)) * .5 * size / 1024, l = hypot(nx, ny, 1), o = (y * size + x) * 2;
      xy[o] = clamp(nx / l, -.8, .8); xy[o + 1] = clamp(ny / l, -.8, .8);
    }
    return { size, c, xy, r, a };
  }
}

// Brushes ----------------------------------------------------------------
export const seg = (x, y, a, b, c, d) => { const u = c - a, v = d - b, t = clamp(((x - a) * u + (y - b) * v) / (u * u + v * v || 1)); return hypot(x - a - u * t, y - b - v * t); };
/** 1 inside a line of half width w, feathered over e. */
export const ink = (d, w, e = w * .35) => 1 - step(w - e, w + e, d);
export const box = (x, y, cx, cy, w, h, chamfer = 0) => { const a = abs(x - cx) - w, b = abs(y - cy) - h; return max(a, b, (a + b + chamfer) * .7071); };
export function lay(px, colour, k) { for (let i = 0; i < 3; i++) px.c[i] = mix(px.c[i], colour[i], k); return px; }
export function shade(px, k) { px.c[0] *= k; px.c[1] *= k; px.c[2] *= k; return px; }
/** Emissive paint. The shader reads light from roughness near zero. */
export function glow(px, colour, k) { lay(px, colour, k); px.r = mix(px.r, 0, k); px.h *= 1 - k; }
export function seam(px, d, w, depth = 1.6) { const k = ink(d, w, w * .6); px.h -= depth * k; shade(px, 1 - .55 * k); }
export function cloth(px, colour, x, y, { rough = .72, cloud = .09, crease = .7, seed = 3 } = {}) {
  // x and y in metres. Broad dye clouds, then soft creases a few centimetres apart.
  const n = fbm(x * 9, y * 9, seed), f = sin(y * 96 + 6 * noise(x * 9, y * 11, seed + 7) + 22 * x) * .5 + sin(y * 171 + 7 * noise(x * 12, y * 9, seed + 9) - 31 * x) * .28;
  px.c = colour.map(v => v * (1 + cloud * n + .05 * f * crease)); px.h = f * crease * 1.6; px.r = clamp(rough + .05 * n, .4, .92); px.a = CLOTH; return px;
}
export function hard(px, colour, x, y, { rough = .46, wear = .05, seed = 5 } = {}) {
  const n = fbm(x * 24, y * 24, seed); px.c = colour.map(v => v * (1 + wear * n)); px.h = 0; px.r = clamp(rough + wear * n, .3, .9); px.a = CLOTH; return px;
}
export const weave = (px, x, y, s, tone = .16) => { const i = floor(x * s), j = floor(y * s), u = x * s - i, v = y * s - j, up = (i + j) % 2 === 0, k = up ? sin(Math.PI * u) : sin(Math.PI * v); shade(px, 1 - tone + tone * 2 * k * (up ? 1 : .72)); px.h += k * .5; };
export const hazard = (x, y, s) => step(-.06, .06, abs(((x + y) * s % 1 + 1) % 1 - .5) - .25);
/** Circuit runs: lanes that step sideways at 45 degrees and end in pads. */
export function circuit(x, y, seed, width = .09) {
  const lane = floor(x); let d = 9;
  for (let l = lane - 1; l <= lane + 1; l++) {
    const j = floor(y), turn = r => hash(l, r, seed) < .42 ? (hash(l, r, seed + 5) < .5 ? -.42 : .42) : 0;
    for (let r = j - 1; r <= j + 1; r++) {
      if (hash(l, r, seed + 11) < .16) { d = min(d, abs(hypot(x - l - .5 - turn(r), y - r - .5) - .2)); continue; }
      const a = l + .5 + turn(r), b = l + .5 + turn(r + 1), k = abs(b - a);
      d = min(d, seg(x, y, a, r, a, r + 1 - k), seg(x, y, a, r + 1 - k, b, r + 1));
    }
  }
  return ink(d, width, width * .4);
}

// A stencil drawn with straight cuts only: pairs of x (0-4) and y (0-6), one path per comma.
const FONT = { 0: "10 40 45 36 06 01 10,31 15", 1: "11 20 26,06 46", 2: "00 40 43 03 06 46", 3: "00 40 46 06,13 43", 4: "00 03 43,40 46", 5: "40 00 03 43 46 06", 6: "40 00 06 46 43 03", 7: "00 40 16", 8: "00 40 46 06 00,03 43", 9: "43 03 00 40 46 06",
  A: "06 01 10 40 46,04 44", B: "00 30 41 42 33 44 45 36 06 00,03 33", C: "46 06 01 10 40", D: "00 30 41 45 36 06 00", E: "40 00 06 46,03 33", F: "40 00 06,03 33", G: "40 00 06 46 43 23", H: "00 06,40 46,03 43", I: "20 26", K: "00 06,40 03 46", L: "00 06 46", M: "06 00 23 40 46", N: "06 00 46 40", O: "00 40 46 06 00", P: "06 00 40 43 03", Q: "00 40 46 06 00,24 46", R: "06 00 40 43 03,23 46", S: "40 00 03 43 46 06", T: "00 40,20 26", U: "00 06 46 40", V: "00 26 40", W: "00 06 24 46 40", X: "00 46,40 06", Y: "00 23 40,23 26", Z: "00 40 06 46", "/": "40 06", "-": "13 33", ".": "25 26", " ": "" };
const strokes = Object.fromEntries(Object.entries(FONT).map(([k, v]) => [k, v.split(",").flatMap(path => { const p = path.split(" "); return p.slice(1).map((q, i) => [...p[i], ...q].map(Number)); })]));
/** Distance to a line of text whose cap height is one, starting at the origin. */
export function text(x, y, words) {
  let d = 9; const at = floor(x / .92);
  for (let i = max(0, at - 1); i <= min(words.length - 1, at + 1); i++) for (const [a, b, c, e] of strokes[words[i]] ?? []) d = min(d, seg(x - i * .92, y, a / 6, b / 6, c / 6, e / 6));
  return d;
}
export const textWidth = words => words.length * .92 - .25;
/** Stamps text of cap height s centred on x, y. aspect corrects a stretched chart. */
export const stamp = (x, y, cx, cy, s, words, weight = .085, aspect = 1) => ink(text((x - cx) * aspect / s + textWidth(words) / 2, (y - cy) / s + .5, words), weight, weight * .4);

/** Black and white keffiyeh: fishnet field, olive leaves and the bold trade-route bars. u wraps, v runs to the selvedge. */
export function keffiyeh(px, u, v, { net = 26, border = .8, seed = 1, aspect = 1 } = {}) {
  const a = u * net, b = v * net / aspect, wob = .05 * noise(a * .7, b * .7, seed);
  const near = t => abs(t - round(t)), p = near((a + b) / 2 + wob), q = near((a - b) / 2 - wob), knot = hypot(p, q);
  let k = max(ink(min(p, q), .085, .035), ink(knot, .2, .06));
  const e = v - border;
  if (e > -.075) {
    // Olive leaves in pairs along a stem, held between solid bars.
    const s = u * net * .5, i = s - floor(s) - .5, y = (e + .035) * net / aspect * .5, side = abs(i) - .24;
    const leaf = hypot(side / .2, (y - .55 * side * Math.sign(i)) / .1) - 1, bars = min(abs(e + .068), abs(e - .002)) - .006, bold = abs(e - .028) - .011;
    k = max(ink(leaf, 0, .16), ink(abs(y), .02, .01)); if (min(bars, bold) < .004) k = max(k, ink(min(bars, bold), 0, .0035));
    if (e > .045) k = ink(min(p, q), .085, .035);
  }
  const dirt = fbm(u * 5, v * 5, seed + 4);
  px.c = [.93, .925, .9].map((c, n) => mix(c * (1 + .045 * dirt), [.035, .035, .042][n], k)); px.h = k * .7; px.r = .82; px.a = CLOTH; return k;
}

/** Sixteen flat materials for buckles, soles, buttons and lamps. */
export function palette(sheet, list) {
  list.forEach(([hex, rough = .7, alpha = CLOTH], k) => { const x = k % 8 / 8, y = .88 + (k >> 3) * .06, c = rgb(hex); sheet.fill([x, y, x + .125, y + .06], (u, v, px) => { const n = fbm(u * 5 + k, v * 5, k); px.c = c.map(q => q * (1 + (rough ? .035 : 0) * n)); px.r = rough; px.a = alpha; px.h = 0; }); });
}
export const LIT = 0;
export { AREA, HEAD, BODY };
