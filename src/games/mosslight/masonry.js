// Turns the simulation's plain boxes and discs into dressed stone. Everything
// lands in a Batch, which bakes to a handful of meshes with one shared material.
import * as THREE from "three";
import { KIND, kit } from "./assets.js";

const { sin, cos, min, max, abs, sqrt, floor, round, PI } = Math, TAU = PI * 2;
export const srgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export function random(seed) {
  let s = seed >>> 0 || 1;
  return (a = 0, b = 1) => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1757159915 >>> 0; return a + (b - a) * ((s ^ s >>> 13) >>> 0) / 4294967296; };
}
const lattice = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y) {
  const i = floor(x), j = floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = lattice(i, j), b = lattice(i + 1, j), c = lattice(i, j + 1), d = lattice(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y) => noise(x, y) * .53 + noise(x * 2.1 + 5, y * 2.1) * .27 + noise(x * 4.3, y * 4.3 + 9) * .14 + noise(x * 9, y * 9) * .06;

const v = new THREE.Vector3(), nm = new THREE.Matrix3();
export class Batch {
  /** Pieces are `span` long and split at x = ±`side`, so what is off screen is left out. */
  constructor(span = 26, side = 0, pillars = null) { this.pillars = pillars; this.span = span; this.side = side; this.chunks = new Map(); }
  chunk(x, z) {
    const row = this.span ? round(z / this.span) : 0, key = row * 3 + (this.side ? (x > this.side) - (x < -this.side) : 0);
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, c = { row, pos: [], nor: [], tint: [], aux: [], idx: [] });
    return c;
  }
  /** Adds one kit piece. `o`: kind, moss 0..1, seed, tint multiplier, shade(y). */
  kit(name, matrix, o = {}) {
    if (this.pillars && /^(archway|column|vault)/.test(name)) return this.pillars.kit(name, matrix, o);
    const p = typeof name === "string" ? kit()[name] : name;
    if (!p) return;
    const c = this.chunk(matrix.elements[12], matrix.elements[14]), base = c.pos.length / 3, kind = o.kind ?? KIND[p.kind], t = o.tint ?? [1, 1, 1], seed = o.seed ?? 0, moss = o.moss ?? 0, thin = o.thin ?? (/^(post|column|memory|emitter|mirror)/.test(p.name) ? 1 : 0);
    nm.getNormalMatrix(matrix);
    const flip = matrix.determinant() < 0;
    for (let i = 0; i < p.pos.length; i += 3) {
      v.set(p.pos[i], p.pos[i + 1], p.pos[i + 2]).applyMatrix4(matrix); c.pos.push(v.x, v.y, v.z);
      v.set(p.nor[i], p.nor[i + 1], p.nor[i + 2]).applyMatrix3(nm).normalize(); c.nor.push(v.x, v.y, v.z);
      c.tint.push(p.col[i] * t[0], p.col[i + 1] * t[1], p.col[i + 2] * t[2]);
      c.aux.push(kind, moss * 255, seed * 255, thin);
    }
    const q = p.index;
    if (flip) for (let i = 0; i < q.length; i += 3) c.idx.push(base + q[i], base + q[i + 2], base + q[i + 1]);
    else for (let i = 0; i < q.length; i++) c.idx.push(base + q[i]);
  }
  /**
   * One worn block. (x, y, z) is the centre of its top face. Normals are shared
   * across the chamfer, so 22 triangles read as a rounded, hand-cut edge.
   */
  block(x, y, z, w, h, d, o) {
    const c = this.chunk(x, z), base = c.pos.length / 3, b = min(o.bevel ?? .06, w * .3, d * .3, h * .4), r = o.random, yaw = o.yaw ?? 0, cy = cos(yaw), sy = sin(yaw);
    const wob = o.wobble ?? .018, tiltX = r(-wob, wob) * .5, tiltZ = r(-wob, wob) * .5, shade = 1 + r(-.09, .07), warm = r(-.025, .025), seed = floor(r() * 255), kind = o.kind ?? 0, moss = (o.moss ?? 0) * 255;
    const T = o.tint, low = o.low ?? .5;
    const put = (px, py, pz, nx, ny, nz, k) => {
      const X = px * cy + pz * sy, Z = pz * cy - px * sy, l = sqrt(nx * nx + ny * ny + nz * nz);
      c.pos.push(x + X, y + py + (py > -b * 1.5 ? px * tiltX + pz * tiltZ : 0), z + Z);
      c.nor.push((nx * cy + nz * sy) / l, ny / l, (nz * cy - nx * sy) / l);
      const s = shade * k;
      c.tint.push(min(1, (T[0] + warm) * s), min(1, T[1] * s), min(1, (T[2] - warm) * s));
      c.aux.push(kind, moss, seed, o.thin ?? 0);
    };
    const hw = w / 2, hd = d / 2, jig = () => r(-wob, wob);
    const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, e]) => [a * hw + jig(), e * hd + jig(), a, e]);
    for (const [px, pz, a, e] of corner) put(px - a * b, 0, pz - e * b, a * .22, 1, e * .22, 1);
    // Four sides, each with its own pair of top and bottom corners.
    const sides = [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]];
    for (const [i, j, nx, nz] of sides) for (const k of [i, j]) {
      const [px, pz, a, e] = corner[k];
      put(px - (nx ? 0 : a * b * .5), -b, pz - (nz ? 0 : e * b * .5), nx + a * .2, .28, nz + e * .2, .96);
      put(px - (nx ? 0 : a * b * .5), -h, pz - (nz ? 0 : e * b * .5), nx + a * .2, 0, nz + e * .2, low);
    }
    const q = (a, e, f, g) => c.idx.push(base + a, base + e, base + f, base + a, base + f, base + g);
    q(0, 3, 2, 1);
    sides.forEach(([i, j], s) => { if (o.face != null && o.face !== s) return; const m = 4 + s * 4; q(i, j, m + 2, m); q(m, m + 2, m + 3, m + 1); });
    if (o.face != null) return;
    if (o.under) { // seen from below too: most blocks rest on something and skip this
      const m = c.pos.length / 3;
      for (const [px, pz, a, e] of corner) put(px - (a * b) * .25, -h, pz - (e * b) * .25, a * .12, -1, e * .12, o.under);
      c.idx.push(m, m + 1, m + 2, m, m + 2, m + 3);
    }
    for (let s = 0; s < 4; s++) { // close the four corner slits
      const m = 4 + s * 4, n = 4 + (s + 1) % 4 * 4, top = sides[s][1];
      c.idx.push(base + top, base + n, base + m + 2); q(m + 2, n, n + 1, m + 3);
    }
  }
  /** A grid surface: fn(i, j) returns { p, n?, t, moss }. */
  sheet(nu, nv, fn, kind, moss = 0, flip = false) {
    const pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv));
    const at = (i, j) => pts[max(0, min(nv, j)) * (nu + 1) + max(0, min(nu, i))].p, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let j0 = 0; j0 < nv; j0 += 8) for (let i0 = 0; i0 < nu; i0 += 26) {
      const j1 = min(nv, j0 + 8), i1 = min(nu, i0 + 26), mid = at((i0 + i1) >> 1, (j0 + j1) >> 1), c = this.chunk(mid[0], mid[2]), base = c.pos.length / 3, row = i1 - i0 + 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = pts[j * (nu + 1) + i], l = at(i - 1, j), r = at(i + 1, j), u = at(i, j - 1), d = at(i, j + 1);
        a.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]); b.set(d[0] - u[0], d[1] - u[1], d[2] - u[2]); a.cross(b).normalize();
        if (flip) a.negate();
        c.pos.push(...q.p); c.nor.push(a.x, a.y, a.z); c.tint.push(...q.t); c.aux.push(q.kind ?? kind, (q.moss ?? moss) * 255, 0, 0);
      }
      for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < i1 - i0; i++) {
        const k = base + j * row + i;
        if (flip) c.idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row); else c.idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
      }
    }
  }
  bake(material, { cast = true } = {}) {
    const group = new THREE.Group();
    for (const c of this.chunks.values()) {
      if (!c.idx.length) continue;
      wind(c);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute("normal", new THREE.Int8BufferAttribute(Int8Array.from(c.nor, n => round(n * 127)), 3, true));
      g.setAttribute("tint", new THREE.Uint8BufferAttribute(Uint8Array.from(c.tint, n => max(0, min(255, round(sqrt(toLinear(n)) * 255)))), 3, true));
      g.setAttribute("aux", new THREE.Uint8BufferAttribute(c.aux, 4));
      g.setIndex(c.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(c.idx, 1) : new THREE.Uint16BufferAttribute(c.idx, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material);
      m.userData.depth = c.row * this.span; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false;
      group.add(m);
    }
    return group;
  }
}
// Every triangle turns its front to where its normals point.
function wind({ pos, nor, idx }) {
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    const f = (uy * wz - uz * wy) * (nor[a] + nor[b] + nor[c]) + (uz * wx - ux * wz) * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + (ux * wy - uy * wx) * (nor[a + 2] + nor[b + 2] + nor[c + 2]);
    if (f < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
}
const toLinear = c => c <= .04045 ? max(0, c) / 12.92 : ((c + .055) / 1.055) ** 2.4;

/** A piece of the kit as its own mesh geometry, for things that move. */
export function piece(...entries) {
  const b = new Batch(0), m = new THREE.Matrix4();
  for (const e of entries) { const [name, o = {}] = Array.isArray(e) ? e : [e]; b.kit(name, o.at ?? m.identity(), o); }
  return b;
}

// -- buildings ---------------------------------------------------------------
const LOOKS = {
  stone: { tint: srgb("#c9bfa6"), dark: srgb("#9b937d"), kind: 0, slab: 1.25 },
  marble: { tint: srgb("#f1e9dc"), dark: srgb("#d5cabb"), kind: 2, slab: 1.7 },
  aqueduct: { tint: srgb("#d6c7a5"), dark: srgb("#c3ae86"), kind: 0, slab: 1.5 },
};
function rowOf(length, size, r) {
  const n = max(1, round(length / size)), cuts = Array.from({ length: n }, () => 1 + r(-.24, .24)), sum = cuts.reduce((a, b) => a + b, 0), out = [];
  let at = -length / 2;
  for (const c of cuts) { const w = c / sum * length; out.push([at + w / 2, w]); at += w; }
  return out;
}
/** A paved terrace with ashlar sides. */
export function terrace(batch, s, { look = "stone", moss = .8, seed = 1, bottom = -3.4, keep = () => true } = {}) {
  const L = LOOKS[look], r = random(seed), { x, z, w, d, y } = s, h = s.h, gap = .035, rows = rowOf(d, L.slab, r);
  for (const [dz, rd] of rows) for (const [dx, cw] of rowOf(w, L.slab * 1.15, r)) {
    const edge = abs(dx) + cw / 2 > w / 2 - .01 || abs(dz) + rd / 2 > d / 2 - .01;
    if (!keep(x + dx, z + dz)) continue;
    const grow = edge ? .05 : 0;
    batch.block(x + dx, y + r(-.02, .012), z + dz, cw - gap + grow, .42, rd - gap + grow, { random: r, tint: L.tint, kind: L.kind, moss: moss * (edge ? 1 : .42 + .4 * min(1, abs(dx) / 3.6)), bevel: .075, wobble: .014, low: .6 });
  }
  ashlar(batch, s, { L, r, top: y - .36, bottom: max(bottom, y - h - .4), moss: moss * .7, inset: .12 });
}
/** Courses of blocks around a rectangle. */
export function ashlar(batch, { x, z, w, d }, { L, r, top, bottom, moss, inset = 0, course = .62, depth = .7 }) {
  const W = w - inset * 2, D = d - inset * 2;
  let y = top, k = 0;
  while (y > bottom + .05) {
    const h = min(course * r(.86, 1.16), y - bottom), fade = max(.42, 1 - max(0, top - y) * .055), t = L.dark.map(c => c * fade), o = { random: r, tint: t, kind: L.kind, moss, bevel: .06, low: .74 };
    for (const side of [-1, 1]) {
      o.face = side < 0 ? 0 : 2;
      for (const [a, len] of rowOf(W, 1.35, r)) batch.block(x + a, y, z + side * (D / 2 - depth / 2) + r(-.03, .03), len - .035, h - .03, depth, o);
      o.face = side < 0 ? 3 : 1;
      for (const [a, len] of rowOf(D - depth * 1.2, 1.35, r)) batch.block(x + side * (W / 2 - depth / 2) + r(-.03, .03), y, z + a, depth, h - .03, len - .035, o);
    }
    y -= h; k++;
  }
}
/** A free-standing wall with a broken crown. */
export function rampart(batch, s, { look = "stone", moss = .7, seed = 1, crown = true } = {}) {
  const L = LOOKS[look], r = random(seed), base = s.y - s.h;
  let y = base;
  while (y < s.y - .05) {
    const h = min(.66 * r(.88, 1.14), s.y - y), last = y + h > s.y - .1, t = L.tint.map(c => c * (.72 + .28 * min(1, (y - base) / 2.4 + .25)));
    const long = s.w >= s.d;
    for (const [a, len] of rowOf(long ? s.w : s.d, 1.3, r)) {
      const lift = last && crown ? r(-.3, .16) : 0;
      if (last && crown && r() < .16) continue;
      batch.block(s.x + (long ? a : 0), y + h + lift, s.z + (long ? 0 : a), (long ? len : s.w) - .03 + r(-.02, .05), h + lift - .02, (long ? s.d : len) - .03 + r(-.03, .06), { random: r, tint: t, kind: L.kind, moss: moss * (.35 + .65 * (y - base) / s.h), bevel: .07, low: .84 });
    }
    y += h;
  }
}
// Carved trim is shaped once, about the kit's vault: a half ring from radius 1
// to 1.36 that springs from y = 0 and reaches half a unit forward.
const trims = {};
const trim = (name, kind, make) => trims[name] ??= (() => {
  const p = { name, kind, pos: [], nor: [], col: [], index: [] }, a = new THREE.Vector3(), b = new THREE.Vector3();
  make((quad, tint, away) => { // four corners, turned to face the way they point
    const at = p.pos.length / 3; a.subVectors(quad[2], quad[0]); b.subVectors(quad[3], quad[1]); a.cross(b).normalize();
    if (a.dot(away) < 0) a.negate();
    for (const q of quad) { p.pos.push(q.x, q.y, q.z); p.nor.push(a.x, a.y, a.z); p.col.push(...tint); }
    p.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  });
  return p;
})();
const vec = (x, y, z) => new THREE.Vector3(x, y, z), OUT = vec(0, 0, 1), PALE = srgb("#d9cfb8"), CARVED = srgb("#c4b99f");
/** A box with a sloped front face: `s` is how much the face draws in. */
function boss(face, tint, x0, x1, y0, y1, z0, z1, s, flare = 0, under = false) { // under: a ledge hides the top
  const back = [vec(x0, y0, z0), vec(x1, y0, z0), vec(x1 + flare, y1, z0), vec(x0 - flare, y1, z0)], front = [vec(x0 + s, y0 + s, z1), vec(x1 - s, y0 + s, z1), vec(x1 + flare - s, y1 - s, z1), vec(x0 - flare + s, y1 - s, z1)];
  face(front, tint, OUT);
  for (const [i, j, away] of [[0, 1, vec(0, -1, .2)], [1, 2, vec(1, 0, .2)], [2, 3, vec(0, 1, .2)], [3, 0, vec(-1, 0, .2)]]) if (!under || i !== 2) face([back[i], back[j], front[j], front[i]], tint.map(c => c * .92), away);
}
/** Rounded moulding over an arch, stone by stone. */
const hood = () => trim("hood", "stone", face => {
  const n = 11, line = [[1.3, .49], [1.345, .635], [1.45, .62], [1.49, .46]], r = random(23), p = (a, [q, z]) => vec(-Math.cos(a) * q, sin(a) * q, z);
  for (let i = 0; i < n; i++) {
    const a = i / n * PI, b = (i + 1) / n * PI, m = (a + b) / 2, k = r(.84, 1.08), c = CARVED.map(v => v * k);
    for (let j = 0; j < line.length - 1; j++) face([p(a, line[j]), p(b, line[j]), p(b, line[j + 1]), p(a, line[j + 1])], c, vec(-Math.cos(m) * (j - 1), sin(m) * (j - 1), j === 1 ? 2 : .4));
  }
});
/** The proud middle stone, and a corbel under each end of the moulding. */
const keystone = () => trim("keystone", "stone", face => { boss(face, PALE, -.13, .13, .97, 1.56, .48, .74, .035, .055); boss(face, PALE, -.23, .23, 1.51, 1.62, .44, .79, .02);
  for (const x of [-1.395, 1.395]) { boss(face, PALE, x - .15, x + .15, -.13, .02, .44, .7, .03); boss(face, CARVED, x - .09, x + .09, -.27, -.13, .44, .6, .025, .03); }
});
const inlay = () => trim("inlay", "gold", face => {
  const c = srgb("#f0b850"), tip = vec(0, 1.3, .79), ring = [vec(0, 1.13, .735), vec(.085, 1.3, .735), vec(0, 1.47, .735), vec(-.085, 1.3, .735)];
  ring.forEach((q, i) => { const e = ring[(i + 1) % 4]; face([q, e, tip, tip], c, vec(q.x + e.x, q.y + e.y - 2.6, .12)); });
});
/** Hood, corbels and a keystone with a gold seed for one arch of the kit. */
export function archTrim(batch, matrix, { moss = .5, key = true, tint, kind } = {}) {
  batch.kit(hood(), matrix, { moss, tint, kind });
  if (key) { batch.kit(keystone(), matrix, { moss: moss * .5, tint, kind }); batch.kit(inlay(), matrix); }
}
/** A run of small teeth under a ledge, one unit long, facing +z. */
const teeth = () => trim("teeth", "stone", face => { for (let i = 0; i < 9; i++) { const x = (i + .5) / 9 - .5; boss(face, i % 2 ? PALE : CARVED, x - .034, x + .034, -1, 0, 0, 1, .012, 0, true); } });
export const dentils = (batch, matrix, o) => batch.kit(teeth(), matrix, o);

/** Round paving in rings. */
export function rotunda(batch, s, { look = "stone", moss = .7, seed = 1, depth = .5, slab } = {}) {
  const L = LOOKS[look], r = random(seed), size = slab ?? L.slab, rings = max(1, round(s.r / size)), step = s.r / rings;
  for (let k = 0; k < rings; k++) {
    const r0 = k * step, r1 = r0 + step, n = k ? round(TAU * (r0 + step / 2) / (size * 1.15)) : 1, off = r(0, TAU);
    if (!k) { wedge(batch, s, 0, r1 - .03, 0, TAU, s.y, depth, L.tint, L.kind, moss * .6, r, 12); continue; }
    for (let i = 0; i < n; i++) {
      const a = off + i * TAU / n, g = .035 / (r0 + .3);
      wedge(batch, s, r0 + .02, r1 - (k === rings - 1 ? -r(0, .06) : .02), a + g, a + TAU / n - g, s.y + r(-.018, .012), depth, L.tint, L.kind, moss * (k === rings - 1 ? 1 : .65), r, max(2, round(TAU / n / .22)));
    }
  }
}
function wedge(batch, s, r0, r1, a0, a1, y, h, T, kind, moss, r, seg) {
  const c = batch.chunk(s.x, s.z), base = c.pos.length / 3, shade = 1 + r(-.08, .07), seed = floor(r() * 255), b = .06, tilt = r(-.012, .012);
  const put = (rad, a, yy, nr, ny, k) => {
    const l = sqrt(nr * nr + ny * ny);
    c.pos.push(s.x + sin(a) * rad, yy + (yy > y - .1 ? tilt * (a - a0) * rad : 0), s.z + cos(a) * rad); c.nor.push(sin(a) * nr / l, ny / l, cos(a) * nr / l);
    c.tint.push(min(1, T[0] * shade * k), min(1, T[1] * shade * k), min(1, T[2] * shade * k)); c.aux.push(kind, moss * 255, seed, 0);
  };
  for (let i = 0; i <= seg; i++) {
    const a = a0 + (a1 - a0) * i / seg, e = a1 - a0 > TAU - .01 ? 0 : i === 0 ? b / max(r1, .5) : i === seg ? -b / max(r1, .5) : 0;
    put(max(0, r0 - b * 0), a, y - b * .9, -.4, .8, .8); put(r0 + (r0 ? b : 0), a + (r0 ? e : 0), y, -.12, 1, 1); put(r1 - b, a + e, y, .15, 1, 1); put(r1, a, y - b, 1, .35, .95); put(r1, a, y - h, 1, 0, .55);
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < 4; k++) { const p = base + i * 5 + k; c.idx.push(p, p + 1, p + 5, p + 1, p + 6, p + 5); }
  // End caps, so the joints read as cut stone.
  if (a1 - a0 < TAU - .01) for (const [i, f] of [[0, 1], [seg, 0]]) { const p = base + i * 5; const q = f ? [p, p + 1, p + 2, p, p + 2, p + 3, p, p + 3, p + 4] : [p, p + 2, p + 1, p, p + 3, p + 2, p, p + 4, p + 3]; c.idx.push(...q.reverse()); }
}
/** The ragged rock an island hangs from. rx, rz: radii at the top. */
export function underside(batch, x, y, z, rx, rz, depth, seed = 1, tint = srgb("#a99c8d"), square = 0) {
  batch.sheet(26, 9, (u, t) => {
    const a = u * TAU, wrap = u * 26 % 26, n = fbm(cos(a) * 1.7 + seed * 3.1 + 9, sin(a) * 1.7 + t * 3.4 + 9), n2 = noise(cos(a) * 4 + seed + 20, sin(a) * 4 + t * 9 + 20), k = (1 - t) ** .72 * (.82 + n * .42) + .02 * (1 - t);
    let cx = sin(a), cz = cos(a);
    if (square) { const m = max(abs(cx), abs(cz)); cx = cx * (1 - square) + cx / m * square; cz = cz * (1 - square) + cz / m * square; }
    const g = 1 - t * .62, first = t === 0 ? .985 : k;
    return { p: [x + cx * rx * first, y - depth * (t * (.75 + n * .5)) - n2 * .5 * t, z + cz * rz * first], t: tint.map(c => c * (g + n2 * .12)), moss: max(0, .75 - t * 1.6), wrap };
  }, KIND.rock, 0, true);
}
export { KIND, LOOKS };
