import * as T from 'three';
import { rimLight, translucent } from '../pbr-craft.js';
import { detailPalette } from '../world-craft.js';
import { paper, sky, sun as SUN } from './light.js';
import { random } from './board.js';

// The garden around the Lantern Atlas board: landscaped islets, flowering
// trees, pagoda roofs, lantern garlands, koi, boats and drifting petals.
// It is authored for a 5x5 board and scaled about the water line, so every
// board size gets the same picture. Nothing may cover a tile from the fixed
// camera at (1.5, 16, 8): clear() projects each placement along the view ray.

const TAU = Math.PI * 2, WATER = -0.55, HALF = 2.5, TOP = 0.84, TILE = 0.03;
const VIEW = new T.Vector3(1.5, 16, 8).normalize();
const KX = 1.5 / 16, KZ = 8 / 16;            // ground shift per unit of height, along the view ray
const SX = 0.4, SZ = -0.3;                   // painted shadow shift per unit of height
const YAW = Math.atan2(1.5, 8), CY = Math.cos(YAW), SY = Math.sin(YAW);

const PAL = [
  { // Midnight Jade Sea
    night: 1, gain: 0.86, flat: 0.56,
    rock: ['#0d1730', '#22365c', '#4f7199'], sand: '#3c5c75',
    grass: ['#0a3536', '#146b5c', '#43c296'], trunk: ['#17142b', '#3d3563'],
    bloom: [['#0f5a58', '#3cc19b', '#b9f7df'], ['#8a5a10', '#eab336', '#fff2b4'], ['#07263a', '#11546a', '#37a09a']],
    roof: ['#0a1430', '#1b3577', '#4670c6'], trim: '#e9ba50', wall: ['#7396a0', '#c9e5dc'],
    lacquer: '#11846e', wood: '#231e3c', stone: ['#192846', '#456585', '#98b8c8'],
    paper: ['#ff9a36', '#ffe9a8'], glow: '#ffc45c', tassel: '#e9ba50',
    lily: ['#0c4642', '#289c7a'], lotus: ['#74dfc0', '#f2fff8'], heart: '#ffd76a',
    petals: ['#8ef0cd', '#f6d26f', '#eafff7'], fish: ['#ffd166', '#fff6dc', '#ff9a3d'], boat: '#e9f3ec',
  },
  { // Blushbloom Garden
    night: 0, gain: 0.68, flat: 0.66,
    rock: ['#877d72', '#cbbfad', '#f4ecdc'], sand: '#efe0c2',
    grass: ['#2a8a79', '#63b98a', '#c0e6a0'], trunk: ['#472c31', '#8a5e55'],
    bloom: [['#b23266', '#f27fa9', '#ffe2ed'], ['#e38793', '#ffd0cc', '#fffaf3'], ['#0e595f', '#208d88', '#7acdb0']],
    roof: ['#0c5a68', '#1c9f9d', '#7adccb'], trim: '#dca83f', wall: ['#c9baa0', '#faf3e2'],
    lacquer: '#d4456b', wood: '#573733', stone: ['#988d7e', '#dacfbb', '#faf4e6'],
    paper: ['#ff8c66', '#fff0c8'], glow: '#ffcf8f', tassel: '#d4456b',
    lily: ['#1d866f', '#70cb96'], lotus: ['#f48bb1', '#fff0f5'], heart: '#ffd45e',
    petals: ['#ff9fc0', '#ffd9e6', '#ffffff'], fish: ['#ffb42e', '#fff3e0', '#ff7a3c'], boat: '#fffaf0',
  },
  { // Copper Dawn
    night: 0, gain: 0.76, flat: 0.5,
    rock: ['#592e21', '#ab6446', '#ecb586'], sand: '#eec594',
    grass: ['#66752b', '#afa23d', '#efd471'], trunk: ['#38201e', '#794836'],
    bloom: [['#a2331f', '#ef7233', '#ffd288'], ['#1a566c', '#44a3b1', '#c6efe9'], ['#123a52', '#277889', '#82c8c0']],
    roof: ['#783217', '#cc6a30', '#ffae6c'], trim: '#52c2ae', wall: ['#c5a079', '#fae4c3'],
    lacquer: '#1b7281', wood: '#482820', stone: ['#79503d', '#c59675', '#f6dab7'],
    paper: ['#ff773a', '#ffe3a0'], glow: '#ffb65c', tassel: '#1b7281',
    lily: ['#4c7737', '#a5b54b'], lotus: ['#ff9c76', '#fff0dc'], heart: '#ffcf5a',
    petals: ['#ff9a52', '#ffd37a', '#fff1dc'], fish: ['#ff8a2a', '#fff0d8', '#e85d2a'], boat: '#fff4e0',
  },
];

const lerp = (a, b, t) => a + (b - a) * t;
const sat = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t) => t * t * (3 - 2 * t);
const V = (x, y, z) => new T.Vector3(x, y, z);
const ramp = (hexes) => {
  const cs = hexes.map((h) => new T.Color(h)), n = cs.length - 1;
  return (t, out) => { const f = sat(t) * n, i = Math.min(n - 1, f | 0); return out.copy(cs[i]).lerp(cs[i + 1], f - i); };
};

const hash = (x, y, z) => {
  let n = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi);
  const a = (i, j, k) => hash(xi + i, yi + j, zi + k);
  return lerp(
    lerp(lerp(a(0, 0, 0), a(1, 0, 0), u), lerp(a(0, 1, 0), a(1, 1, 0), u), v),
    lerp(lerp(a(0, 0, 1), a(1, 0, 1), u), lerp(a(0, 1, 1), a(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => noise(x, y, z) * 0.65 + noise(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 5) * 0.35;

// One merged buffer per material. paint(color, position, normal, localPosition).
const A = V(), B = V(), L = V(), CC = new T.Color(), NM = new T.Matrix3();
class Batch {
  constructor(sway) { this.p = []; this.n = []; this.c = []; this.i = []; this.w = sway ? [] : null; }
  add(g, mat, paint, sway = 0) {
    const pos = g.attributes.position, nor = g.attributes.normal, gc = g.attributes.color, ix = g.index, base = this.p.length / 3;
    if (mat) NM.getNormalMatrix(mat);
    for (let i = 0; i < pos.count; i++) {
      L.fromBufferAttribute(pos, i); A.copy(L); B.fromBufferAttribute(nor, i);
      if (mat) { A.applyMatrix4(mat); B.applyMatrix3(NM).normalize(); }
      if (paint) paint(CC, A, B, L); else CC.fromBufferAttribute(gc, i);
      this.p.push(A.x, A.y, A.z); this.n.push(B.x, B.y, B.z); this.c.push(CC.r, CC.g, CC.b);
      if (this.w) this.w.push(typeof sway === 'function' ? sway(A) : sway);
    }
    if (ix) for (let i = 0; i < ix.count; i++) this.i.push(base + ix.getX(i));
    else for (let i = 0; i < pos.count; i++) this.i.push(base + i);
  }
  // A flat triangle that always faces up.
  tri(a, b, c, ca, cb, cc, sway = 0) {
    A.subVectors(b, a); B.subVectors(c, a); A.cross(B).normalize();
    const flip = A.y < 0, base = this.p.length / 3;
    if (flip) A.negate();
    for (const [v, col] of [[a, ca], [flip ? c : b, flip ? cc : cb], [flip ? b : c, flip ? cb : cc]]) {
      this.p.push(v.x, v.y, v.z); this.n.push(A.x * 0.5, 0.5 + A.y * 0.5, A.z * 0.5); this.c.push(col.r, col.g, col.b);
      if (this.w) this.w.push(sway);
    }
    this.i.push(base, base + 1, base + 2);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    if (this.w) g.setAttribute('sway', new T.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

function raw(pos, idx, col) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// A tapered tube along a smooth curve.
function tube(pts, r0, r1, sides, segs) {
  const curve = new T.CatmullRomCurve3(pts), fr = curve.computeFrenetFrames(segs, false);
  const pos = [], nor = [], idx = [], p = V();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, r = lerp(r0, r1, t), N = fr.normals[i], Bn = fr.binormals[i];
    curve.getPointAt(t, p);
    for (let j = 0; j < sides; j++) {
      const a = j / sides * TAU, c = Math.cos(a), s = Math.sin(a);
      const nx = N.x * c + Bn.x * s, ny = N.y * c + Bn.y * s, nz = N.z * c + Bn.z * s;
      pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r); nor.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// A noise-sculpted ball: soft normals for blossom, facets for rock.
function blob(detail, amp, freq, seed, soft = true) {
  const g = new T.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal, v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const d = 1 + amp * (fbm(v.x * freq + seed, v.y * freq + seed * 1.7, v.z * freq - seed) - 0.5) * 2;
    p.setXYZ(i, v.x * d, v.y * d, v.z * d); n.setXYZ(i, v.x, v.y, v.z);
  }
  if (!soft) g.computeVertexNormals();
  return g;
}

const prism = (n, rt, rb, h) => {
  const g = new T.CylinderGeometry(rt, rb, h, n, 1).toNonIndexed();
  g.rotateY(Math.PI / n); g.computeVertexNormals();
  return g;
};

// A point on a sweeping n-sided roof: u runs along the eave, t from ridge to eave.
function roofPoint(o, side, u, t, out) {
  const ph = side * TAU / o.n, cs = Math.cos(ph), sn = Math.sin(ph), au = Math.abs(u), a = lerp(o.a0, o.a1, t);
  const f = 1 + o.flare * t * au * au * au, lx = u * a * Math.tan(Math.PI / o.n) * f, lz = a * f;
  return out.set(lx * cs + lz * sn, o.h * (1 - t) * (1 - t) + o.lift * t * t * au * au * au, -lx * sn + lz * cs);
}
function roof(o, tiles, trim) {
  const U = o.u, Vn = o.v, pos = [], col = [], idx = [], p = V(), c = new T.Color(), rows = Vn + 2;
  for (let s = 0; s < o.n; s++) {
    const base = pos.length / 3;
    for (let v = 0; v < rows; v++) for (let u = 0; u <= U; u++) {
      const t = Math.min(1, v / Vn);
      roofPoint(o, s, u / U * 2 - 1, t, p);
      if (v > Vn) p.y -= o.th;
      pos.push(p.x, p.y, p.z);
      if (v >= Vn) c.copy(trim).multiplyScalar(v > Vn ? 0.55 : 1);
      else tiles(0.16 + 0.6 * t + (u % 2 ? 0.13 : -0.1) + (v % 2 ? 0.05 : 0), c);
      col.push(c.r, c.g, c.b);
    }
    for (let v = 0; v < rows - 1; v++) for (let u = 0; u < U; u++) {
      const a = base + v * (U + 1) + u, b = a + 1, d = a + U + 1;
      idx.push(a, d, b, b, d, d + 1);
    }
  }
  return raw(pos, idx, col);
}

function discGeo() {
  const rings = [[0.4, 0.3], [1, 0]], n = 14, pos = [0, 0, 0], col = [1, 1, 1], idx = [];
  for (const [r, k] of rings) for (let j = 0; j < n; j++) { const a = j / n * TAU; pos.push(Math.cos(a) * r, Math.sin(a) * r, 0); col.push(k, k, k); }
  for (let j = 0; j < n; j++) {
    const j1 = (j + 1) % n;
    idx.push(0, 1 + j, 1 + j1);
    idx.push(1 + j, 1 + n + j, 1 + j1, 1 + j1, 1 + n + j, 1 + n + j1);
  }
  return raw(pos, idx, col);
}

function lanternGeo(P) {
  const pts = [[0.004, 0.07], [0.004, 0], [0.034, -0.006], [0.075, -0.05], [0.086, -0.09], [0.072, -0.135], [0.034, -0.174],
    [0.012, -0.19], [0.004, -0.27]].map(([x, y]) => new T.Vector2(x, y));
  const g = new T.LatheGeometry(pts, 6), p = g.attributes.position, col = [], c = new T.Color();
  const paper = ramp(P.paper), dark = new T.Color(P.wood).multiplyScalar(0.7), tassel = new T.Color(P.tassel);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > -0.012 || (y < -0.17 && y > -0.185)) c.copy(dark);
    else if (y <= -0.185) c.copy(tassel);
    else paper(1 - Math.abs(y + 0.09) / 0.085 * 0.75, c);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  return g;
}

function fishGeo() {
  const b = new Batch(), g = new T.SphereGeometry(1, 8, 5), p = g.attributes.position, patch = new T.Color(1, 0.42, 0.16), white = new T.Color(1, 1, 1), fin = new T.Color(1, 0.86, 0.7);
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = z < 0 ? 1 + z * 0.75 : 1 - z * z * 0.35; p.setXYZ(i, p.getX(i) * 0.3 * k, p.getY(i) * 0.24 * k, z); }
  g.computeVertexNormals();
  b.add(g, null, (c, q) => c.copy(noise(q.x * 5 + 3, q.y * 5, q.z * 2.4) > 0.52 ? patch : white));
  const t = (a, bb, c) => b.tri(V(...a), V(...bb), V(...c), white, fin, fin);
  t([0, 0, -0.85], [-0.34, 0.02, -1.5], [0, 0, -1.28]); t([0, 0, -0.85], [0, 0, -1.28], [0.34, 0.02, -1.5]);
  t([0.24, 0, 0.3], [0.62, 0, -0.02], [0.2, 0, -0.1]); t([-0.24, 0, 0.3], [-0.2, 0, -0.1], [-0.62, 0, -0.02]);
  return b.build().scale(0.12, 0.12, 0.12);
}

function boatGeo() {
  const bow = [0, 0.05, 0.17], stern = [0, 0.05, -0.17], keel = [0, -0.035, 0], l = [-0.065, 0.035, 0], r = [0.065, 0.035, 0];
  const f = [bow, keel, l, l, keel, stern, bow, r, keel, r, stern, keel, [0, 0.03, 0.075], [0, 0.12, 0], [0.012, 0.03, -0.075], [0, 0.03, 0.075], [-0.012, 0.03, -0.075], [0, 0.12, 0]];
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(f.flat(), 3)); g.computeVertexNormals();
  return g.scale(1.5, 1.5, 1.5);
}

function petalGeo() {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.5, -0.32, 0.08, 0, 0.32, 0.08, 0, -0.32, 0.08, 0, 0, 0, 0.5, 0.32, 0.08, 0], 3));
  g.computeVertexNormals();
  return g;
}

export function garden(root, { size = 5, world = 1, reduced = false, high = false, palette } = {}) {
  const detail = palette ?? detailPalette(high);
  const P = PAL[world] ?? PAL[1], scale = size / 5;
  const rnd = random(0x51a7e + (world | 0) * 7919), rr = (a, b) => a + (b - a) * rnd();
  const col = (h) => new T.Color(h);
  const R = {
    rock: ramp(P.rock), grass: ramp(P.grass), trunk: ramp(P.trunk), bloom: P.bloom.map(ramp), roof: ramp(P.roof),
    wall: ramp(P.wall), stone: ramp(P.stone), paper: ramp(P.paper), lily: ramp(P.lily), lotus: ramp(P.lotus),
  };
  const K = { sand: col(P.sand), trim: col(P.trim), lacquer: col(P.lacquer), wood: col(P.wood), glow: col(P.glow), heart: col(P.heart), white: col('#ffffff') };
  const land = new Batch(), timber = new Batch(), leaf = new Batch(true), gloss = new Batch(), lum = new Batch();
  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = V(), tc = new T.Color(), tc2 = new T.Color();
  const at = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) => m.compose(v.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), V(sx, sy, sz));

  // ---- where things may stand
  const gap = (x, z) => Math.max(Math.abs(x), Math.abs(z)) - HALF;
  const clear = (x, z, r, h = 0, margin = 0.4) => {
    if (gap(x, z) < r + margin) return false;
    const d = Math.max(0, h - TILE);
    for (let i = 1; i <= 3; i++) if (gap(x - KX * d * i / 3, z - KZ * d * i / 3) < r + margin - 0.1) return false;
    return true;
  };
  const uw = (u, w) => [u * CY + w * SY, -u * SY + w * CY];   // screen right and screen down, on the ground
  const isles = [], lights = [], shades = [], solid = [], sources = [], hung = [];
  const spot = (I, th, s) => { const lx = Math.cos(th) * s * I.rx, lz = Math.sin(th) * s * I.rz; return [I.x + lx * I.c + lz * I.s, I.z - lx * I.s + lz * I.c]; };
  const lobe = (I, th) => { const f = ((th / TAU) % 1 + 1) % 1 * I.tab.length, i = f | 0; return lerp(I.tab[i], I.tab[(i + 1) % I.tab.length], f - i); };
  const isle = (x, z, rx, rz, top, rot = 0) => {
    const I = { x, z, rx, rz, top, c: Math.cos(rot), s: Math.sin(rot), tab: new Float32Array(72) };
    const ph = [rr(0, TAU), rr(0, TAU), rr(0, TAU)], am = [rr(0.08, 0.16), rr(0.04, 0.1), rr(0.02, 0.06)];
    for (let i = 0; i < 72; i++) {
      const th = i / 72 * TAU;
      let f = 1 + am[0] * Math.sin(2 * th + ph[0]) + am[1] * Math.sin(3 * th + ph[1]) + am[2] * Math.sin(5 * th + ph[2]);
      for (let n = 0; n < 40 && gap(...spot(I, th, f * 1.13)) < 0.46; n++) f *= 0.95;
      I.tab[i] = f;
    }
    isles.push(I);
    return I;
  };
  const polar = (I, x, z) => { const dx = x - I.x, dz = z - I.z, lx = (dx * I.c - dz * I.s) / I.rx, lz = (dx * I.s + dz * I.c) / I.rz, th = Math.atan2(lz, lx); return Math.hypot(lx, lz) / lobe(I, th); };
  const ground = (x, z, pad = 1) => {
    let y = null;
    for (const I of isles) { const k = polar(I, x, z) / TOP; if (k < pad) y = Math.max(y ?? -9, I.top + 0.1 * (1 - Math.min(1, k * k))); }
    return y;
  };
  const open = (x, z, r = 0) => gap(x, z) > r + 0.42 && isles.every((I) => polar(I, x, z) > 1.14 + r / Math.min(I.rx, I.rz));
  const free = (x, z, r) => solid.every((s) => Math.hypot(s.x - x, s.z - z) > s.r + r);
  const light = (x, y, z, r, baked = 0.5) => lights.push({ x, y, z, r, baked, ph: rr(0, TAU) });
  const shade = (x, z, h, r, k = 0.34) => shades.push({ x: x + SX * h, z: z + SZ * h, r, k });

  // ---- painters
  const lit = (n) => 0.5 + 0.5 * n.dot(SUN);
  const toned = (rf, lo = 0.12, hi = 0.95, grain = 0.2, f = 5) => (c, p, n) => rf(lerp(lo, hi, lit(n)) + (noise(p.x * f, p.y * f, p.z * f) - 0.5) * grain, c);
  const solidCol = (base, grain = 0.1) => (c, p, n) => c.copy(base).multiplyScalar(0.72 + 0.3 * lit(n) + (noise(p.x * 7, p.y * 7, p.z * 7) - 0.5) * grain);
  const bark = (c, p, n) => R.trunk(0.15 + 0.7 * lit(n) + (noise(p.x * 9, p.y * 3, p.z * 9) - 0.5) * 0.5, c);
  const glowing = (lo = 0.35, hi = 1) => (c, p, n) => R.paper(lerp(lo, hi, 0.5 + 0.5 * n.y), c);

  // ---- small things
  const rock = (x, y, z, r, tall = 1, moss = 0) => {
    at(x, y, z, rr(0, TAU), r * rr(0.8, 1.25), r * tall * rr(0.75, 1.1), r * rr(0.8, 1.25));
    land.add(blob(r > 0.17 && high ? 1 : 0, 0.3, 1.3, rnd() * 50, false), m, (c, p, n) => {
      R.rock(0.12 + 0.5 * lit(n) + 0.25 * n.y + (noise(p.x * 4, p.y * 7, p.z * 4) - 0.5) * 0.4, c);
      if (moss && n.y > 0.5) c.lerp(R.grass(0.35 + 0.6 * noise(p.x * 3, 1, p.z * 3), tc), moss * smooth(sat((n.y - 0.5) * 3)));
    });
  };
  const stone = (x, y, z, r, h = 0.08) => {
    at(x, y, z, rr(0, TAU), rr(0.85, 1.2), 1, rr(0.85, 1.2));
    const tint = rr(-0.12, 0.12);
    land.add(prism(7, r * 0.82, r, h), m,
      (c, p, n) => R.stone((n.y > 0.5 ? 0.78 : 0.2 + 0.3 * lit(n)) + tint + (noise(p.x * 9, 0, p.z * 9) - 0.5) * 0.2, c));
  };
  const tet = new T.TetrahedronGeometry(1), oct = new T.OctahedronGeometry(1);
  // One blossom cloud: a sculpted pad, smaller buds on its crown and a dusting of flowers.
  const pad = (c, r, kind, flat, base, s, detail, specks, buds = 0) => {
    const rf = R.bloom[kind], rx = r * rr(1, 1.3), ry = r * flat, rz = r * rr(1, 1.3), off = rr(-0.1, 0.1);
    const sway = (p) => sat((p.y - base) / s) * 0.9 + 0.1;
    const paint = (cy, h, o) => (cc, p, n) => rf(0.14 + o + 0.46 * n.y + 0.18 * (lit(n) - 0.5) + 0.16 * sat((p.y - cy) / h)
      + (fbm(p.x * 5, p.y * 5, p.z * 5) - 0.5) * 0.36, cc);
    m.compose(c, q.setFromEuler(e.set(rr(-0.15, 0.15), rr(0, TAU), rr(-0.15, 0.15))), v.set(rx, ry, rz));
    leaf.add(blob(detail, 0.24, 1.7, rnd() * 40), m, paint(c.y, ry, off), sway);
    for (let i = 0; i < buds; i++) {
      const a = rr(0, TAU), b = rr(0.35, 1.2), k = r * rr(0.36, 0.5), by = c.y + Math.cos(b) * ry * 0.8;
      m.compose(v.set(c.x + Math.cos(a) * Math.sin(b) * rx * 0.85, by, c.z + Math.sin(a) * Math.sin(b) * rz * 0.85), q.setFromEuler(e.set(0, rr(0, TAU), 0)), V(k, k * (flat + 0.12), k));
      leaf.add(blob(1, 0.22, 1.9, rnd() * 40), m, paint(by, k * flat, off + 0.1), sway(v));
    }
    for (let i = 0; i < specks; i++) {
      const a = rr(0, TAU), b = rr(0, 1.25), sb = Math.sin(b), k = r * rr(0.04, 0.075);
      m.compose(v.set(c.x + Math.cos(a) * sb * rx * 0.98, c.y + Math.cos(b) * ry * 0.98, c.z + Math.sin(a) * sb * rz * 0.98), q.setFromEuler(e.set(rr(0, 3), rr(0, 3), 0)), V(k, k, k));
      rf(rr(0.85, 1), tc2).lerp(K.white, kind === 2 ? 0.05 : 0.3);
      leaf.add(tet, m, (cc) => cc.copy(tc2), sway(v));
    }
    sources.push(c);
  };
  // A twisting trunk with blossom pads at the branch tips.
  const tree = (x, z, s, kind = 0, lod = 0) => {
    const gy = ground(x, z);
    if (gy === null || !free(x, z, 0.12)) return false;
    const H = s * rr(0.95, 1.25), spread = s * (kind === 2 ? 0.55 : 0.78), flat = kind === 2 ? 0.42 : P.flat;
    if (!clear(x, z, spread + s * 0.55, gy + H + s * 0.4)) return false;
    const near = lod === 0, y0 = gy - 0.05, detail = near && high ? 2 : 1, specks = near ? (high ? 14 : 5) : high && lod === 1 ? 4 : 0;
    let a = rr(0, TAU);
    const pts = [V(x, y0, z)];
    for (let i = 1; i <= 4; i++) { a += rr(-1.4, 1.4); const d = s * 0.22 * (i / 4) * rr(0.5, 1.5); pts.push(V(x + Math.cos(a) * d, y0 + H * i / 4, z + Math.sin(a) * d)); }
    const trunk = new T.CatmullRomCurve3(pts);
    timber.add(tube(pts, 0.09 * s, 0.035 * s, near ? 6 : 5, near ? 8 : 5), null, bark);
    const pads = [[pts[4].clone().setY(pts[4].y + s * 0.06), s * rr(0.36, 0.46), 1]];
    const nb = lod === 2 || (lod && !high) ? 2 : lod ? 3 : (kind === 2 ? 3 : 4) + (rnd() < 0.6 ? 1 : 0);
    let ba = rr(0, TAU);
    for (let b = 0; b < nb; b++) {
      const t0 = 0.4 + 0.5 * b / nb, o = trunk.getPoint(t0), len = spread * rr(0.7, 1.05) * (1.15 - 0.45 * t0), tw = rr(-0.8, 0.8), up = len * rr(0.22, 0.5);
      ba += 2.4 + rr(-0.4, 0.4);
      const bp = [o, ...[[0.38, 0.6, 0.4], [0.75, 0.95, 0.8], [1, 1, 1]].map(([f, uf, tf]) => V(o.x + Math.cos(ba + tw * tf) * len * f, o.y + up * uf, o.z + Math.sin(ba + tw * tf) * len * f))];
      timber.add(tube(bp, 0.045 * s * (1.2 - t0 * 0.5), 0.012 * s, near ? 5 : 4, near ? 5 : 3), null, bark);
      pads.push([bp[3], s * rr(0.28, 0.4), 1]);
      if (near && (high || b % 2 === 0)) pads.push([bp[2].clone().add(V(rr(-0.1, 0.1) * s, s * 0.1, rr(-0.1, 0.1) * s)), s * rr(0.17, 0.25)]);
    }
    for (const [c, r, main] of pads) { pad(c, r, kind, flat, y0, H + s * 0.4, main ? detail : 1, specks, main && near ? (high ? 2 : s > 1.1 ? 1 : 0) : 0); shade(c.x, c.z, c.y - gy, r * 1.5, 0.2); }
    solid.push({ x, z, r: 0.14 * s });
    return true;
  };
  const shrub = (x, z, r, kind, fine) => {
    const gy = ground(x, z);
    if (gy === null || !clear(x, z, r, gy + r * 1.3) || !free(x, z, r * 0.6)) return;
    const flowers = kind < 2 || rnd() < 0.3;
    pad(V(x, gy + r * 0.45, z), r, kind, 0.8, gy, 1.2, fine ? 1 : 0, flowers ? (fine ? 6 : 2) : 0);
    sources.pop(); shade(x, z, r * 0.3, r * 1.3, 0.22);
  };
  const blades = (x, y, z, n, h, spread, lo, hi) => {
    for (let i = 0; i < n; i++) {
      const a = rr(0, TAU), d = rr(0, spread), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d, hh = h * rr(0.55, 1.1), la = rr(0, TAU), w = hh * 0.09 + 0.008;
      const px = Math.cos(la + 1.57) * w, pz = Math.sin(la + 1.57) * w;
      leaf.tri(V(bx - px, y, bz - pz), V(bx + px, y, bz + pz), V(bx + Math.cos(la) * hh * 0.35, y + hh, bz + Math.sin(la) * hh * 0.35),
        R.grass(lo, tc), R.grass(lo, tc), R.grass(hi, tc2), 0.5);
    }
  };
  const lotus = (x, y, z, r) => {
    const c = V(x, y, z);
    for (let ring = 0; ring < 2; ring++) {
      const n = ring ? 5 : 8, out = ring ? 0.55 : 1, rise = ring ? 0.75 : 0.32, a0 = rr(0, TAU);
      for (let i = 0; i < n; i++) {
        const a = a0 + i / n * TAU, w = 0.42 / (ring + 1), p = (aa, d, h) => V(x + Math.cos(aa) * r * d, y + r * h, z + Math.sin(aa) * r * d);
        const tip = p(a, out, rise), l = p(a - w, out * 0.6, rise * 0.45), rgt = p(a + w, out * 0.6, rise * 0.45);
        leaf.tri(c, l, tip, R.lotus(0.1, tc).clone(), R.lotus(0.55, tc).clone(), R.lotus(1, tc2));
        leaf.tri(c, tip, rgt, R.lotus(0.1, tc).clone(), R.lotus(1, tc2), R.lotus(0.55, tc).clone());
      }
    }
    at(x, y + r * 0.3, z, 0, r * 0.2);
    lum.add(oct, m, (cc) => cc.copy(K.heart));
  };
  const lilies = (x, z, n, spread) => {
    for (let i = 0; i < n; i++) {
      const px = x + rr(-1, 1) * spread, pz = z + rr(-1, 1) * spread * 0.8, r = rr(0.07, 0.17);
      if (!open(px, pz, r * 0.5)) continue;
      const y = WATER + 0.012 + i * 0.0015, tint = rr(0, 0.5);
      const g = new T.CircleGeometry(r, 9, rr(0, TAU), TAU - 0.55).rotateX(-Math.PI / 2);
      at(px, y, pz, rr(0, TAU));
      leaf.add(g, m, (c, p, n, l) => R.lily(tint + 0.5 * (1 - Math.hypot(l.x, l.z) / r), c));
      if (rnd() < 0.24 && r > 0.1) { lotus(px, y + 0.01, pz, r * 0.62); if (rnd() < 0.5) light(px, y + 0.06, pz, 0.2, 0); }
    }
  };
  const reeds = (x, z, n) => { if (gap(x, z) > 0.6 && clear(x, z, 0.12, WATER + 0.5)) blades(x, WATER - 0.02, z, n, rr(0.3, 0.5), 0.09, 0.25, 0.9); };

  // ---- built things
  const finial = (x, y, z, s) => {
    const pts = [[0.05, 0], [0.075, 0.03], [0.03, 0.065], [0.058, 0.1], [0.02, 0.14], [0.042, 0.18], [0.012, 0.24], [0.03, 0.29], [0.001, 0.36]].map(([r, h]) => new T.Vector2(r * s, h * s));
    at(x, y, z);
    gloss.add(new T.LatheGeometry(pts, 8), m, solidCol(K.trim, 0.04));
  };
  const tierRoof = (M, o, y) => {
    const mm = M.clone().multiply(new T.Matrix4().makeTranslation(0, y, 0));
    gloss.add(roof(o, R.roof, K.trim), mm);
    for (let s = 0; s < o.n; s++) {
      const pts = [0, 0.3, 0.62, 0.9, 1].map((t) => roofPoint(o, s, 1, t, V()).add(V(0, o.a1 * 0.035, 0)));
      const tip = pts[4], dir = V(tip.x, 0, tip.z).normalize();
      pts.push(tip.clone().addScaledVector(dir, o.a1 * 0.09).add(V(0, o.a1 * 0.1, 0)));
      gloss.add(tube(pts, o.a1 * 0.042, o.a1 * 0.016, 4, o.v), mm, solidCol(K.trim, 0.04));
    }
  };
  const pagoda = (x, z, s, tiers, n = 4, fine = high) => {
    const gy = ground(x, z);
    if (gy === null || !clear(x, z, s * 1.15, gy + s * 0.6) || !clear(x, z, s * 0.6, gy + s * (0.6 + tiers * 0.6))) return false;
    const M = new T.Matrix4().makeRotationY(rr(-0.25, 0.25)).setPosition(x, gy, z), cosn = Math.cos(Math.PI / n);
    const put = (b, g, y, paint, extra) => b.add(g, M.clone().multiply(extra ?? new T.Matrix4().makeTranslation(0, y, 0)), paint);
    put(land, prism(n, s * 0.82, s * 0.92, s * 0.14), s * 0.05, toned(R.stone, 0.25, 0.95, 0.12));
    let y = s * 0.12;
    for (let t = 0; t < tiers; t++) {
      const last = t === tiers - 1, br = s * (0.52 - 0.1 * t), bh = s * (t ? 0.32 : 0.46), ap = br * cosn;
      put(land, prism(n, br, br, bh), y + bh / 2, (c, p, nn) => R.wall(0.15 + 0.55 * lit(nn) + 0.3 * sat(1 - (p.y - gy - y) / bh), c));
      for (let i = 0; i < n; i++) {
        const ph = i * TAU / n, face = new T.Matrix4().makeRotationY(ph);
        put(lum, new T.PlaneGeometry(br * 0.62, bh * 0.44), 0, glowing(0.5, 1), face.clone().multiply(new T.Matrix4().makeTranslation(0, y + bh * 0.5, ap + 0.006)));
        put(gloss, new T.BoxGeometry(br * 0.11, bh, br * 0.11), 0, solidCol(K.lacquer), face.clone().multiply(new T.Matrix4().makeTranslation(br * Math.sin(Math.PI / n), y + bh / 2, ap)));
      }
      y += bh;
      const o = { n, a0: last ? 0.01 : s * (0.52 - 0.1 * (t + 1)) * cosn * 0.9, a1: ap * (n === 4 ? 1.95 : 1.7), h: s * (last ? 0.46 : 0.2), lift: s * 0.1, flare: 0.2, th: s * 0.03, u: fine ? 10 : 6, v: fine ? 6 : 4 };
      tierRoof(M, o, y);
      y += last ? o.h : o.h * 0.72;
    }
    finial(x, gy + y - s * 0.03, z, s * 1.25);
    at(x, gy + y + s * 0.47, z, 0, s * 0.055);
    lum.add(oct, m, glowing(0.8, 1));
    light(x, gy + y + s * 0.47, z, s * 0.4, 0);
    light(x, gy + s * 0.5, z, s * 1.25, 0.6);
    shade(x, z, s * 0.9, s * 1.05, 0.4); solid.push({ x, z, r: s * 0.85 });
    return true;
  };
  // An open six-post tea house with a lamp inside.
  const pavilion = (x, z, s, fine = high) => {
    const gy = ground(x, z);
    if (gy === null || !clear(x, z, s * 0.95, gy + s * 1.25)) return false;
    const M = new T.Matrix4().makeRotationY(rr(0, 1)).setPosition(x, gy, z), put = (b, g, tx, ty, tz, paint) => b.add(g, M.clone().multiply(new T.Matrix4().makeTranslation(tx, ty, tz)), paint);
    put(land, prism(6, s * 0.62, s * 0.7, s * 0.12), 0, s * 0.04, 0, toned(R.stone, 0.25, 0.95, 0.12));
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + Math.PI / 6, cx = Math.sin(a) * s * 0.5, cz = Math.cos(a) * s * 0.5;
      put(gloss, new T.CylinderGeometry(s * 0.035, s * 0.04, s * 0.5, 6), cx, s * 0.35, cz, solidCol(K.lacquer));
    }
    put(lum, new T.SphereGeometry(s * 0.1, 8, 6), 0, s * 0.4, 0, glowing(0.6, 1));
    tierRoof(M, { n: 6, a0: 0.01, a1: s * 0.5 * Math.cos(Math.PI / 6) * 1.75, h: s * 0.48, lift: s * 0.09, flare: 0.14, th: s * 0.03, u: fine ? 8 : 4, v: fine ? 6 : 4 }, s * 0.6);
    finial(x, gy + s * 1.05, z, s);
    light(x, gy + s * 0.4, z, s * 0.95, 0.7);
    shade(x, z, s * 0.6, s * 0.85, 0.36); solid.push({ x, z, r: s * 0.7 });
    return true;
  };
  const toro = (x, z, s = 1) => {
    const gy = ground(x, z);
    if (gy === null || !clear(x, z, 0.2 * s, gy + 0.66 * s) || !free(x, z, 0.2 * s)) return false;
    const st = toned(R.stone, 0.2, 1, 0.14, 9), part = (g, y, b = land, paint = st) => { at(x, gy + y * s, z, 0.4, s); b.add(g, m, paint); };
    part(prism(6, 0.085, 0.115, 0.06), 0.03);
    part(new T.CylinderGeometry(0.032, 0.042, 0.26, 6), 0.19);
    part(prism(6, 0.11, 0.07, 0.045), 0.34);
    part(new T.BoxGeometry(0.105, 0.11, 0.105), 0.415, lum, glowing(0.55, 1));
    at(x, gy + 0.465 * s, z, 0.4, s);
    land.add(roof({ n: 4, a0: 0.005, a1: 0.135, h: 0.1, lift: 0.035, flare: 0.16, th: 0.018, u: 4, v: 3 }, (t, c) => R.stone(0.12 + t * 0.5, c), R.stone(0.9, tc).clone()), m);
    part(oct.clone().scale(0.03, 0.045, 0.03), 0.585);
    light(x, gy + 0.415 * s, z, 0.5 * s, 0.8);
    shade(x, z, 0.3 * s, 0.22 * s, 0.3); solid.push({ x, z, r: 0.16 * s });
    return true;
  };
  const bridge = (x0, z0, x1, z1, wd = 0.34, arch = 0.3) => {
    const n = high ? 12 : 8, y0 = ground(x0, z0) ?? WATER + 0.1, y1 = ground(x1, z1) ?? WATER + 0.1, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), px = -dz / len, pz = dx / len, yaw = Math.atan2(dx, dz);
    const pt = (t, side, lift) => V(lerp(x0, x1, t) + px * side, lerp(y0, y1, t) + arch * Math.sin(Math.PI * t) + lift, lerp(z0, z1, t) + pz * side);
    const plank = col(P.wood).lerp(K.sand, 0.45);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, c = pt(t, 0, 0), tone = i % 2 ? 0.86 : 1.08;
      m.compose(c, q.setFromEuler(e.set(-Math.atan(arch * Math.PI * Math.cos(Math.PI * t) / len), yaw, 0, 'YXZ')), V(1, 1, 1));
      timber.add(new T.BoxGeometry(wd, 0.045, len / n * 1.04), m, (cc, p, nn) => cc.copy(plank).multiplyScalar(tone * (0.7 + 0.35 * lit(nn))));
    }
    for (const side of [-wd / 2, wd / 2]) {
      gloss.add(tube([0, 0.25, 0.5, 0.75, 1].map((t) => pt(t, side, 0.19)), 0.02, 0.02, 4, n), null, solidCol(K.lacquer));
      for (let i = 0; i <= 4; i++) {
        const c = pt(i / 4, side, 0.1), end = i % 4 === 0;
        at(c.x, c.y + (end ? 0.05 : 0), c.z, yaw, 1);
        gloss.add(new T.BoxGeometry(0.04, end ? 0.34 : 0.22, 0.04), m, solidCol(K.lacquer));
        if (end) { at(c.x, c.y + 0.25, c.z, 0, 0.035); lum.add(oct, m, glowing(0.7, 1)); light(c.x, c.y + 0.25, c.z, 0.26, 0.3); }
      }
    }
  };
  const post = (x, z, h) => {
    const gy = ground(x, z) ?? WATER - 0.05;
    at(x, gy + h / 2, z);
    gloss.add(new T.CylinderGeometry(0.02, 0.032, h, 6), m, solidCol(K.lacquer));
    at(x, gy + h + 0.03, z, 0, 0.04, 0.055, 0.04);
    gloss.add(oct, m, solidCol(K.trim, 0.04));
    solid.push({ x, z, r: 0.1 });
    return V(x, gy + h, z);
  };
  // A sagging rope of paper lanterns between two post tops.
  const garland = (a, b, n, sag) => {
    const pt = (t) => V(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), lerp(a.z, b.z, t));
    gloss.add(tube([0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map(pt), 0.009, 0.009, 3, high ? 14 : 8), null, (c) => c.copy(K.wood).multiplyScalar(0.8));
    const d = V().subVectors(b, a).setY(0).normalize();
    for (let i = 0; i < n; i++) {
      const p = pt((i + 0.5) / n);
      if (!clear(p.x, p.z, 0.13, p.y)) continue;
      hung.push({ p, s: rr(0.9, 1.25), ph: rr(0, TAU), ax: V(d.x * 0.8 + d.z * 0.3, 0, d.z * 0.8 - d.x * 0.3).normalize(), yaw: rr(0, TAU) });
      lights.push({ x: p.x, z: p.z, r: 0.6, baked: 0.16, skip: 1 });
    }
  };
  const spire = (x, z, r, tall) => {
    const gy = ground(x, z) ?? WATER - 0.1, h = r * tall;
    if (!clear(x, z, r * 1.1, gy + h * 1.7)) return false;
    rock(x, gy + h * 0.7, z, r, tall, 0.9);
    rock(x + r * 0.7, gy + h * 0.3, z + r * 0.3, r * 0.6, tall * 0.7, 0.7);
    pad(V(x - r * 0.1, gy + h * 1.55, z), r * 0.75, 2, 0.5, gy + h, 1, high ? 1 : 0, high ? 4 : 0);
    sources.pop(); shade(x, z, h, r * 1.3, 0.3); solid.push({ x, z, r: r * 1.2 });
    return true;
  };
  const stones = (x0, z0, x1, z1, bend = 0) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 0.36)), px = -(z1 - z0) / len, pz = (x1 - x0) / len;
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = Math.sin(Math.PI * t) * bend, x = lerp(x0, x1, t) + px * k + rr(-0.04, 0.04), z = lerp(z0, z1, t) + pz * k + rr(-0.04, 0.04), r = rr(0.11, 0.16);
      if (ground(x, z, 1.28) !== null || !clear(x, z, r, WATER + 0.06, 0.34)) continue;
      stone(x, WATER + 0.012, z, r);
    }
  };

  // ---- the plan: four garden isles hug the board, four lantern islets sit on its corners
  const Wi = isle(-4.75, 0.3, 1.5, 2.45, 0.12, rr(-0.05, 0.05)), Ei = isle(4.95, -1.05, 1.55, 2.15, 0.16, rr(-0.05, 0.05));
  const Ni = isle(0.4, -4.65, 2.7, 1.3, 0.2), Si = isle(-0.5, 4.85, 2.6, 1.08, -0.2);
  const corners = [isle(-3.5, -3.45, 0.62, 0.62, 0.02), isle(3.55, -3.5, 0.66, 0.66, 0.06), isle(3.35, 3.4, 0.56, 0.56, -0.16), isle(-3.45, 3.5, 0.58, 0.58, -0.14)];
  const SWm = isle(-5.55, 4.55, 1.3, 0.82, -0.04), SEm = isle(5.65, 2.65, 1.12, 0.78, 0.02);
  const hero = isles.length;
  // further isles carry the picture out to wide and tall screens
  for (const [u, w, ru, rw, top] of [[-7.9, -1.5, 1.3, 1.9, 0.1], [-7.6, 2.6, 1.15, 1.2, 0.0], [8.0, 0.2, 1.25, 1.8, 0.12], [7.5, -3.3, 1.1, 1.1, 0.05],
    [-2.7, -7.3, 1.35, 1.2, 0.1], [2.6, -7.8, 1.25, 1.15, 0.14], [2.7, 7.3, 1.25, 1.05, -0.05], [-3.0, 7.9, 1.1, 1.0, 0.0],
    [-10.6, 0.9, 1.4, 1.5, 0.08], [10.7, -1.6, 1.4, 1.4, 0.1], [0.3, -10.2, 1.5, 1.2, 0.1], [-0.2, 10.3, 1.4, 1.1, 0.0]]) {
    isle(...uw(u, w), ru, rw, top, YAW + rr(-0.3, 0.3));
  }
  for (let i = 0, made = 0; i < 400 && made < (high ? 11 : 5); i++) {
    const [x, z] = uw(rr(-13, 13), rr(-11.5, 11.5)), r = rr(0.6, 1.1);
    if (gap(x, z) < r + 2.2 || isles.some((I) => Math.hypot(I.x - x, I.z - z) < Math.max(I.rx, I.rz) + r + 0.7)) continue;
    isle(x, z, r * rr(0.85, 1.2), r * rr(0.85, 1.2), rr(-0.1, 0.16), rr(0, TAU)); made++;
  }

  // west isle: the great blossom tree and the tea house
  tree(-5.15, -0.75, 1.5, 0); tree(-5.45, 1.35, 0.95, 1);
  pavilion(-4.45, 1.15, 0.8);
  toro(-3.72, -0.25, 1.05);
  // east isle: the pagoda
  pagoda(5.3, -1.6, 1, 3, 4); tree(4.75, 0.25, 1.15, 0); tree(5.9, -0.2, 0.8, 2);
  toro(3.95, -0.85, 1.05);
  // north isle: a shrine between two trees, lanterns at the water steps
  pagoda(0.45, -5.15, 0.72, 2, 4); tree(-1.55, -4.75, 1.25, 0); tree(2.4, -4.85, 1.1, 1); tree(-0.75, -5.4, 0.7, 2);
  toro(-0.7, -3.72); toro(1.55, -3.78);
  // south isle stays low so the board is never hidden
  tree(-2.0, 5.25, 0.85, 0); tree(1.2, 5.45, 0.7, 1);
  toro(-0.95, 4.2, 0.9); toro(0.7, 4.3, 0.9);
  tree(3.62, -3.62, 0.62, 2);
  tree(-5.9, 4.75, 1.05, 0); toro(-5.0, 4.3, 0.95);
  tree(6.05, 2.75, 0.95, 1); toro(5.2, 2.7, 0.95);
  bridge(-4.95, 2.0, -5.35, 4.05); bridge(5.2, 0.5, 5.55, 2.15);

  // the lantern ring: posts on the corner islets, garlands along all four sides
  const cp = [[-3.52, -3.42], [3.42, -3.42], [3.3, 3.38], [-3.42, 3.46]].map(([x, z]) => post(x, z, 1.02));
  const mid = [post(0.35, -3.6, 0.95), post(3.72, -0.1, 0.95), post(-0.1, 4.05, 0.92), post(-3.6, 0.55, 0.98)];
  for (let i = 0; i < 4; i++) { garland(cp[i], mid[i], 5, 0.3); garland(mid[i], cp[(i + 1) % 4], 5, 0.3); }
  for (const [x, z] of [[-3.85, -3.6], [3.3, 3.75], [-3.75, 3.7]]) toro(x, z, 0.85);

  // stepping stones close the circuit between isles
  for (const [a, b, c, d, bend] of [[-3.9, -2.2, -3.6, -2.95, 0.1], [-3.0, -3.6, -2.2, -4.0, 0.1], [2.95, -3.75, 2.5, -4.2, -0.1], [3.8, -3.0, 4.1, -2.6, 0],
    [3.3, 2.9, 4.6, 2.5, 0.2], [2.8, 3.6, 1.9, 4.3, 0.1], [-2.9, 3.75, -2.4, 4.3, 0], [-3.9, 3.7, -4.5, 4.2, 0.1], [-3.75, 2.95, -4.1, 2.4, -0.1]]) stones(a, b, c, d, bend);

  // the rest grows itself
  isles.forEach((I, n) => {
    const area = I.rx * I.rz, far = Math.hypot(I.x, I.z), near = far < 7.2, lod = near ? 0 : far < 10 ? 1 : 2, pick = (a, b) => { const th = rr(0, TAU); return spot(I, th, rr(a, b) * TOP * lobe(I, th)); };
    if (n >= hero) {
      const big = area > 1.25 && rnd() < 0.5 && (rnd() < 0.5 ? pagoda(I.x, I.z, rr(0.6, 0.78), 2, rnd() < 0.5 ? 4 : 6, false) : pavilion(I.x, I.z, rr(0.7, 0.85), false));
      if (!big && rnd() < 0.3) spire(...pick(0, 0.3), rr(0.24, 0.34), rr(2, 2.9));
      for (let i = 0, k = area > 1.3 ? 3 : area > 0.6 ? 2 : 1; i < k; i++) tree(...pick(0.15, 0.62), rr(0.75, 1.2) * Math.min(1, Math.sqrt(area) * 0.8 + 0.25), rnd() < 0.5 ? 0 : rnd() < 0.6 ? 1 : 2, n < hero + 2 ? 0 : Math.max(1, lod));
      if (rnd() < 0.6) toro(...pick(0.5, 0.8));
    }
    for (let i = 0, k = Math.round(area * (high ? 5 : 3)) + 1; i < k; i++) shrub(...pick(0.25, 0.9), rr(0.11, 0.24), rnd() < 0.45 ? 0 : rnd() < 0.5 ? 1 : 2, near);
    for (let i = 0, k = Math.round((4 + area * 3.5) * (high ? 1 : 0.6)); i < k; i++) {
      const th = rr(0, TAU), [x, z] = spot(I, th, lobe(I, th) * rr(0.9, 1.06)), r = rr(0.07, 0.19);
      if (clear(x, z, r, WATER + r * 2)) rock(x, WATER + rr(0, 0.08), z, r, rr(0.7, 1.2), rnd() < 0.5 ? 0.7 : 0);
    }
    for (let i = 0, k = Math.round(area * (high ? 12 : 6)); i < k; i++) {
      const [x, z] = pick(0.1, 0.95), gy = ground(x, z);
      if (gy !== null && clear(x, z, 0.08, gy + 0.2) && free(x, z, 0.05)) blades(x, gy - 0.01, z, 4, rr(0.09, 0.17), 0.05, 0.3, 1);
    }
    // little drifts of flowers and a few path stones
    for (let i = 0, k = Math.round(area * (high ? 2.4 : 1.2)); i < k; i++) {
      const [cx, cz] = pick(0.2, 0.85), kind = rnd() < 0.6 ? 0 : 1;
      for (let j = 0; j < 7; j++) {
        const x = cx + rr(-0.16, 0.16), z = cz + rr(-0.16, 0.16), gy = ground(x, z), s = rr(0.018, 0.034);
        if (gy === null || !clear(x, z, 0.05, gy + 0.1)) continue;
        m.compose(v.set(x, gy + 0.035, z), q.setFromEuler(e.set(rr(0, 3), rr(0, 3), 0)), V(s, s, s));
        R.bloom[kind](rr(0.75, 1), tc2);
        leaf.add(tet, m, (c) => c.copy(tc2), 0.3);
      }
    }
    for (let i = 0, k = near ? 2 + Math.round(area * 1.5) : 1; i < k; i++) { const [x, z] = pick(0.2, 0.9), gy = ground(x, z); if (gy !== null && free(x, z, 0.14)) stone(x, gy + 0.005, z, rr(0.07, 0.12), 0.05); }
    for (let i = 0, k = 2 + Math.round(area * 1.6); i < k; i++) { const th = rr(0, TAU); reeds(...spot(I, th, lobe(I, th) * 1.12), high ? 7 : 4); }
    if (near || rnd() < 0.5) { const th = rr(0, TAU), [x, z] = spot(I, th, lobe(I, th) * 1.35); lilies(x, z, high ? 7 : 4, 0.4); }
  });
  // lily rafts in the moat and lone rocks out at sea
  for (const [x, z] of [[-3.05, -1.9], [3.05, 1.6], [1.6, -3.1], [-1.3, 3.15], [3.1, -2.3], [-3.1, 2.1]]) lilies(x, z, high ? 6 : 4, 0.3);
  for (let i = 0, made = 0; i < 300 && made < (high ? 16 : 9); i++) {
    const [x, z] = uw(rr(-12.5, 12.5), rr(-11, 11)), r = rr(0.12, 0.3);
    if (!open(x, z, r + 0.3) || !clear(x, z, r + 0.2, WATER + r * 3, 0.9)) continue;
    rock(x, WATER + 0.03, z, r, rr(0.8, 2.2), 0.6); rock(x + r * 1.1, WATER, z + r * 0.5, r * 0.55, 1, 0); made++;
  }

  // ---- the ground itself, painted last so shade and lantern light can be worked in
  const paintGround = (c, x, z) => {
    let d = 0, w = 0;
    for (const s of shades) { const k = 1 - ((x - s.x) ** 2 + (z - s.z) ** 2) / (s.r * s.r); if (k > 0) d += s.k * k; }
    for (const l of lights) { if (!l.baked) continue; const k = 1 - ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.r * l.r * 1.5); if (k > 0) w += l.baked * k * k; }
    c.multiplyScalar(1 - Math.min(0.5, d));
    if (w > 0) c.lerp(K.glow, Math.min(0.3, w * (P.night ? 0.5 : 0.28)));
  };
  for (const I of isles) {
    const big = I.rx + I.rz, S = Math.round((big > 3 ? 48 : big > 1.7 ? 32 : 22) * (high ? 1 : 0.62) * (Math.hypot(I.x, I.z) < 7.2 ? 1 : 0.7)), mid = lerp(WATER + 0.06, I.top - 0.07, 0.5);
    const rings = [[0.8, WATER - 0.4, 0], [1.08, WATER - 0.05, 1], [1.055, WATER + 0.025, 2], [1.0, WATER + 0.06, 3], [0.955, mid, 4], [0.95, I.top - 0.07, 5], [TOP * 1.07, I.top - 0.012, 6],
      [TOP, 0, 7], [TOP * 0.8, 0, 8], [TOP * 0.6, 0, 8], [TOP * 0.4, 0, 8], [TOP * 0.2, 0, 8]];
    const pos = [], cols = [], idx = [], c = new T.Color();
    rings.forEach(([s, y, zone], ri) => {
      for (let j = 0; j < S; j++) {
        const th = j / S * TAU, jag = zone === 4 || zone === 5 ? 1 + (noise(Math.cos(th) * 3 + I.x, ri * 1.7, Math.sin(th) * 3 + I.z) - 0.5) * 0.09 : 1;
        const [x, z] = spot(I, th, s * lobe(I, th) * jag), k = s / TOP, n1 = noise(x * 3, y * 9 + ri, z * 3), n2 = fbm(x * 1.3, 0.5, z * 1.3);
        const yy = zone >= 7 ? I.top + 0.1 * (1 - k * k) + (zone === 8 ? (noise(x * 2.3, 2, z * 2.3) - 0.5) * 0.035 : 0) : y;
        pos.push(x, yy, z);
        if (zone === 0) R.rock(0.05, c).multiplyScalar(0.7);
        else if (zone === 1) c.copy(K.sand).multiplyScalar(0.72);
        else if (zone === 2) c.copy(K.sand).multiplyScalar(0.94 + n1 * 0.1);
        else if (zone === 3) c.copy(K.sand).lerp(R.rock(0.35, tc), 0.55);
        else if (zone === 4) R.rock(0.2 + n1 * 0.45, c);
        else if (zone === 5) R.rock(0.5 + n1 * 0.5, c);
        else if (zone === 6) R.rock(0.85, c).lerp(R.grass(0.3, tc), 0.5);
        else { R.grass(zone === 7 ? 0.2 + n2 * 0.35 : 0.3 + n2 * 0.75, c); paintGround(c, x, z); }
        cols.push(c.r, c.g, c.b);
      }
    });
    pos.push(I.x, I.top + 0.1, I.z); R.grass(0.6, c); paintGround(c, I.x, I.z); cols.push(c.r, c.g, c.b);
    const center = rings.length * S;
    for (let r = 0; r < rings.length; r++) for (let j = 0; j < S; j++) {
      const a = r * S + j, b = r * S + (j + 1) % S;
      if (r === rings.length - 1) idx.push(a, center, b); else idx.push(a, a + S, b, b, a + S, b + S);
    }
    land.add(raw(pos, idx, cols));
  }

  // ---- meshes
  const group = new T.Group();
  group.name = 'lantern-garden'; group.scale.setScalar(scale); group.position.y = WATER * (1 - scale);
  const uTime = { value: 0 };
  const project = 'position.xz + position.y * vec2(.36,.78)';
  const finish = (kind, roughness, bump, extra = {}) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness, ...extra });
    m.color.setScalar(P.gain);
    return detail(m, kind, { project, bump, cavity: .38, scale: 1.6, rough: .55 });
  };
  const landMat = finish('plaster', .78, .36), glossMat = finish('wood', .34, .12, { metalness: .12 });
  const woodMat = finish('wood', .59, .28), leafMat = finish('snow', .72, .22, { side: T.DoubleSide });
  if (high) rimLight(landMat, { sun: SUN, strength: .17, tint: P.paper[1], shadowed: false });
  if (!reduced) {
    leafMat.onBeforeCompile = (s) => {
      s.uniforms.uTime = uTime;
      s.vertexShader = 'attribute float sway;\nuniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float gust = uTime * 1.25 + position.x * 0.9 + position.z * 0.7;
        transformed.x += sway * (sin(gust) * 0.034 + sin(gust * 2.3 + 1.7) * 0.012);
        transformed.z += sway * cos(gust * 0.8) * 0.027;
        transformed.y += sway * sin(gust * 1.7) * 0.008;`);
    };
    leafMat.customProgramCacheKey = () => 'lantern-garden-sway';
  }
  translucent(leafMat, { sun: sky, tint: P.paper[1], thin: .31 });
  const lumMat = new T.MeshBasicMaterial({ vertexColors: true }), lanternMat = paper(detail, true);
  const glowMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  const smallMat = new T.MeshLambertMaterial({ side: T.DoubleSide }), fishMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: col(P.fish[0]).multiplyScalar(0.18) });
  translucent(smallMat, { sun: sky, tint: P.paper[1], thin: .26 });
  smallMat.color.setScalar(P.gain); fishMat.color.setScalar(P.gain);
  const made = [];
  const mesh = (geo, mat, count) => {
    const o = count === undefined ? new T.Mesh(geo, mat) : new T.InstancedMesh(geo, mat, count);
    if (count !== undefined) o.frustumCulled = false;
    group.add(o); made.push(o);
    return o;
  };
  mesh(land.build(), landMat).receiveShadow = true;
  mesh(timber.build(), woodMat).receiveShadow = true;
  mesh(gloss.build(), glossMat).receiveShadow = true;
  mesh(leaf.build(), leafMat);
  mesh(lum.build(), lumMat);

  // ---- things that move
  const petals = [], fishes = [], boats = [], flies = [];
  const nPetal = high ? 210 : 110;
  for (let i = 0, tries = 0; petals.length < nPetal && tries < 6000; tries++) {
    if (sources.length && petals.length < nPetal * 0.3) {
      const s = sources[rnd() * sources.length | 0], x1 = s.x + rr(-0.5, 0.5), z1 = s.z + rr(-0.5, 0.5);
      if (!clear(x1, z1, 0.3, s.y) || !clear(s.x, s.z, 0.3, s.y)) continue;
      petals.push({ fall: 1, x: s.x, z: s.z, y0: s.y, x1, z1, y1: (ground(x1, z1) ?? WATER) + 0.02, sp: rr(0.07, 0.13), ph: rnd(), k: rr(1, 3), s: rr(0.06, 0.09) });
    } else {
      const near = rnd() < 0.55, [x, z] = near ? [rr(-4.6, 4.6), rr(-4.4, 4.4)] : uw(rr(-11, 11), rr(-9.5, 9.5));
      if (!open(x, z, 0.2)) continue;
      petals.push({ x, z, ph: rr(0, TAU), k: rr(0.6, 1.6), s: rr(0.06, 0.1) });
    }
    i++;
  }
  const pool = (r, wide) => {
    for (let t = 0; t < 400; t++) {
      const [x, z] = t < 200 && !wide ? [rr(-6.5, 6.5), rr(-4.6, 4.6)] : uw(rr(-11, 11), rr(-9, 9));
      if (open(x, z, r + 0.1) && [...fishes, ...boats].every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r)) return [x, z];
    }
    return null;
  };
  for (let i = 0; i < (high ? 13 : 8); i++) { const r = rr(0.28, 0.55), at2 = pool(r); if (at2) fishes.push({ x: at2[0], z: at2[1], r, rz: r * rr(0.6, 1), sp: rr(0.35, 0.7) * (rnd() < 0.5 ? 1 : -1), ph: rr(0, TAU), s: rr(0.8, 1.25) }); }
  for (let i = 0; i < (high ? 5 : 3); i++) { const r = rr(0.5, 0.9), at2 = pool(r, i > 1); if (at2) boats.push({ x: at2[0], z: at2[1], r, rz: r * rr(0.5, 0.9), sp: rr(0.05, 0.1) * (rnd() < 0.5 ? 1 : -1), ph: rr(0, TAU), s: rr(0.9, 1.2) }); }
  for (let t = 0; flies.length < (high ? 44 : 22) && t < 3000; t++) {
    const near = rnd() < 0.7, [x, z] = near ? [rr(-6.5, 6.5), rr(-5.5, 5.5)] : uw(rr(-11, 11), rr(-9, 9)), r = rr(0.2, 0.55), y = (ground(x, z) ?? WATER) + rr(0.25, 1.1);
    if (clear(x, z, r + 0.15, y + 0.3)) flies.push({ x, y, z, r, h: rr(0.08, 0.25), sp: rr(0.25, 0.7), ph: rr(0, TAU), tw: rr(1, 3), s: rr(0.07, 0.12), th: rr(0, 0.9) - (P.night ? 0.3 : 0.06) });
  }
  const still = lights.filter((l) => !l.skip);
  const lanterns = mesh(lanternGeo(P), lanternMat, Math.max(1, hung.length));
  const petalMesh = mesh(petalGeo(), smallMat, Math.max(1, petals.length));
  const fishMesh = mesh(fishGeo(), fishMat, Math.max(1, fishes.length));
  const boatMesh = mesh(boatGeo(), smallMat, Math.max(1, boats.length));
  const glow = mesh(discGeo(), glowMat, still.length + hung.length + flies.length + boats.length);
  lanterns.count = hung.length; petalMesh.count = petals.length; fishMesh.count = fishes.length; boatMesh.count = boats.length;
  glow.renderOrder = 2;
  const pc = P.petals.map(col), fc = P.fish.map(col), bc = col(P.boat);
  hung.forEach((h, i) => lanterns.setColorAt(i, tc.setScalar(rr(0.86, 1.05))));
  petals.forEach((p, i) => petalMesh.setColorAt(i, tc.copy(pc[rnd() * pc.length | 0]).multiplyScalar(rr(0.85, 1.05))));
  fishes.forEach((f, i) => fishMesh.setColorAt(i, fc[rnd() * fc.length | 0]));
  boats.forEach((b, i) => boatMesh.setColorAt(i, tc.copy(bc).lerp(pc[i % pc.length], i % 2 ? 0.35 : 0)));
  for (let i = 0; i < glow.count; i++) glow.setColorAt(i, tc.setScalar(i < still.length ? 0.8 : i < still.length + hung.length ? 0.9 : 1));
  root.add(group);

  const face = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), VIEW), q2 = new T.Quaternion(), UP = V(0, 1, 0), one = V(), p = V();
  const halo = (i, x, y, z, r) => glow.setMatrixAt(i, m.compose(p.set(x + VIEW.x * 0.14, y + VIEW.y * 0.14, z + VIEW.z * 0.14), face, one.setScalar(r)));
  let c = 0, last = -1, drawn = -1;
  const animate = (t) => {
    let g = 0;
    for (const l of still) halo(g++, l.x, l.y, l.z, l.r * (0.92 + 0.08 * Math.sin(t * 2.1 + l.ph)));
    hung.forEach((h, i) => {
      const a = 0.1 * Math.sin(t * 1.15 + h.ph) + 0.04 * Math.sin(t * 2.6 + h.ph * 3);
      q.setFromAxisAngle(h.ax, a).multiply(q2.setFromAxisAngle(UP, h.yaw));
      lanterns.setMatrixAt(i, m.compose(h.p, q, one.setScalar(h.s)));
      v.set(0, -0.09 * h.s, 0).applyQuaternion(q).add(h.p);
      halo(g++, v.x, v.y, v.z, 0.36 * h.s * (0.93 + 0.07 * Math.sin(t * 2.4 + h.ph)));
    });
    for (const f of flies) {
      const vis = smooth(sat((c - f.th) / 0.12)), a = t * f.sp + f.ph;
      halo(g++, f.x + Math.cos(a) * f.r, f.y + Math.sin(a * 1.3) * f.h, f.z + Math.sin(a * 0.8 + f.ph) * f.r, f.s * vis * (0.55 + 0.45 * Math.sin(t * f.tw + f.ph)));
    }
    boats.forEach((b, i) => {
      const a = b.ph + t * b.sp, x = b.x + Math.cos(a) * b.r, z = b.z + Math.sin(a) * b.rz, y = WATER + 0.03 + 0.006 * Math.sin(t * 1.4 + b.ph);
      q.setFromEuler(e.set(0.05 * Math.sin(t * 1.1 + b.ph), Math.atan2(-Math.sin(a) * b.r * b.sp, Math.cos(a) * b.rz * b.sp), 0.07 * Math.sin(t * 0.9 + b.ph), 'YXZ'));
      boatMesh.setMatrixAt(i, m.compose(p.set(x, y, z), q, one.setScalar(b.s)));
      halo(g++, x, y + 0.1, z, 0.24);
    });
    fishes.forEach((f, i) => {
      const a = f.ph + t * f.sp, yaw = Math.atan2(-Math.sin(a) * f.r * f.sp, Math.cos(a) * f.rz * f.sp) + 0.24 * Math.sin(t * 5 + f.ph);
      q.setFromAxisAngle(UP, yaw);
      fishMesh.setMatrixAt(i, m.compose(p.set(f.x + Math.cos(a) * f.r, WATER + 0.004 + 0.008 * Math.sin(t * 0.9 + f.ph), f.z + Math.sin(a) * f.rz), q, one.setScalar(f.s)));
    });
    petals.forEach((pt, i) => {
      if (pt.fall) {
        const u = ((t * pt.sp + pt.ph) % 1 + 1) % 1, drift = Math.sin(u * TAU * pt.k + pt.ph * 9) * 0.12 * (1 - u);
        q.setFromEuler(e.set(u * 9 * pt.k, u * 5 + pt.ph * 6, u * 7));
        petalMesh.setMatrixAt(i, m.compose(p.set(lerp(pt.x, pt.x1, u) + drift, lerp(pt.y0, pt.y1, u * (0.5 + 0.5 * u)), lerp(pt.z, pt.z1, u) + drift), q, one.setScalar(pt.s * Math.min(1, u * 9, (1 - u) * 9))));
      } else {
        q.setFromAxisAngle(UP, pt.ph + t * 0.12 * pt.k);
        petalMesh.setMatrixAt(i, m.compose(p.set(pt.x + 0.13 * Math.sin(t * 0.2 * pt.k + pt.ph), WATER + 0.016 + 0.004 * Math.sin(t * 1.3 + pt.ph), pt.z + 0.13 * Math.cos(t * 0.16 * pt.k + pt.ph * 1.7)), q, one.setScalar(pt.s)));
      }
    });
    for (const o of [lanterns, petalMesh, fishMesh, boatMesh, glow]) o.instanceMatrix.needsUpdate = true;
  };

  // Lanterns warm up as more of the board is lit.
  function tick(time = 0, completion = 0) {
    const t = Number.isFinite(time) ? time : 0, goal = sat(Number.isFinite(completion) ? completion : 0);
    c = last < 0 ? goal : c + (goal - c) * Math.min(1, Math.max(0, t - last) * 2.5);
    last = t;
    const breath = reduced ? 1 : 1 + 0.05 * Math.sin(t * 1.6);
    glowMat.color.copy(K.glow).multiplyScalar(lerp(P.night ? .62 : .4, P.night ? 1.45 : 1.12, c) * breath);
    lumMat.color.setScalar(lerp(0.6, 1.1, c));
    lanternMat.emissiveIntensity = lerp(2.1, 3.7, c) * breath;
    uTime.value = t;
    if (!reduced || Math.abs(c - drawn) > 0.004) { animate(reduced ? 0 : t); drawn = c; }
  }
  tick.dispose = () => {
    root.remove(group);
    for (const o of made) { if (o.isInstancedMesh) o.dispose(); o.geometry.dispose(); }
    for (const mat of new Set(made.map(o => o.material))) mat.dispose();
    if (!palette) detail.dispose();
  };
  tick(0, 0);
  return tick;
}
