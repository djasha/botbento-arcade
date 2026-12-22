// Small hard-surface modelling kit. Every part is indexed, bevelled, carries unit
// normals and box-projected UVs in metres, so scanned textures keep their scale.
import { BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from "three";

const up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
export const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => {
  const m = new Matrix4().makeRotationX(rx);
  if (ry) m.premultiply(new Matrix4().makeRotationY(ry));
  if (rz) m.premultiply(new Matrix4().makeRotationZ(rz));
  if (s !== 1) m.scale(new Vector3(s, s, s));
  return m.setPosition(x, y, z);
};

// A box whose edges are chamfered. Face normals run to the chamfer, so shading
// rolls over the edge and catches highlights like a real machined part.
export function box(w, h, d, bevel = .02) {
  const s = [w / 2, h / 2, d / 2], b = Math.min(bevel, w * .49, h * .49, d * .49);
  const p = [], n = [], i = [], id = {};
  for (let axis = 0; axis < 3; axis++) for (const f of [-1, 1]) for (const a of [-1, 1]) for (const c of [-1, 1]) {
    const v = [0, 0, 0], q = [0, 0, 0], A = (axis + 1) % 3, C = (axis + 2) % 3;
    v[axis] = f * s[axis]; v[A] = a * (s[A] - b); v[C] = c * (s[C] - b); q[axis] = f;
    const signs = [0, 0, 0]; signs[axis] = f; signs[A] = a; signs[C] = c;
    id[axis + signs.join()] = p.length / 3;
    p.push(...v); n.push(...q);
  }
  const V = (axis, x, y, z) => id[axis + [x, y, z].join()];
  const quad = (a, b2, c, d2) => i.push(a, b2, c, a, c, d2);
  const pick = (axis, f, a, c) => { const g = [0, 0, 0]; g[axis] = f; g[(axis + 1) % 3] = a; g[(axis + 2) % 3] = c; return V(axis, ...g); };
  for (let axis = 0; axis < 3; axis++) {
    quad(pick(axis, 1, -1, -1), pick(axis, 1, 1, -1), pick(axis, 1, 1, 1), pick(axis, 1, -1, 1));
    quad(pick(axis, -1, -1, -1), pick(axis, -1, -1, 1), pick(axis, -1, 1, 1), pick(axis, -1, 1, -1));
  }
  if (b > 0) {
    // Edges run along `axis` between the two neighbouring faces.
    for (let axis = 0; axis < 3; axis++) {
      const A = (axis + 1) % 3, C = (axis + 2) % 3;
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        const g = (face, e) => { const t = [0, 0, 0]; t[axis] = e; t[A] = a; t[C] = c; return V(face, ...t); };
        const q = [g(A, -1), g(A, 1), g(C, 1), g(C, -1)];
        if (a * c > 0) quad(q[0], q[3], q[2], q[1]); else quad(...q);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1])
      i.push(...(x * y * z > 0 ? [V(0, x, y, z), V(1, x, y, z), V(2, x, y, z)] : [V(0, x, y, z), V(2, x, y, z), V(1, x, y, z)]));
  }
  return { p, n, i };
}

// Convex [z, y] outline swept across x, with chamfered rims.
export function plate(outline, x0, x1, bevel = .02) {
  const c = outline.length, p = [], n = [], i = [];
  let area = 0;
  outline.forEach(([a, b], k) => { const [e, f] = outline[(k + 1) % c]; area += a * f - e * b; });
  const pts = area > 0 ? outline : [...outline].reverse();
  const normal = (k) => { const [a, b] = pts[k], [e, f] = pts[(k + 1) % c], l = Math.hypot(e - a, f - b); return [(f - b) / l, -(e - a) / l]; };
  const inset = pts.map((v, k) => {
    const a = normal((k + c - 1) % c), b = normal(k), t = bevel / Math.max(.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [v[0] - (a[0] + b[0]) * t, v[1] - (a[1] + b[1]) * t];
  });
  // +x cap looks down -x, where the z axis points left, so winding flips.
  for (const [x, sign] of [[x0, -1], [x1, 1]]) {
    const o = p.length / 3;
    for (const [z, y] of inset) { p.push(x, y, z); n.push(sign, 0, 0); }
    for (let k = 1; k < c - 1; k++) i.push(o, ...(sign > 0 ? [o + k + 1, o + k] : [o + k, o + k + 1]));
  }
  for (let k = 0; k < c; k++) {
    const m = normal(k), a = pts[k], b = pts[(k + 1) % c], o = p.length / 3;
    for (const [q, x] of [[a, x0 + bevel], [b, x0 + bevel], [b, x1 - bevel], [a, x1 - bevel]]) { p.push(x, q[1], q[0]); n.push(0, m[1], m[0]); }
    i.push(o, o + 2, o + 1, o, o + 3, o + 2);
    const k1 = (k + 1) % c;
    i.push(k, o, o + 1, k, o + 1, k1, c + k, c + k1, o + 2, c + k, o + 2, o + 3);
    // Tiny triangles close the corners between chamfers.
    const o1 = 2 * c + k1 * 4;
    i.push(k1, o + 1, o1, c + k1, o1 + 3, o + 2);
  }
  // Ensure every triangle faces along its own normals.
  return orient({ p, n, i });
}
function orient(g) {
  const { p, n, i } = g, P = (k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [P(i[t]), P(i[t + 1]), P(i[t + 2])];
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    let d = 0;
    for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) d += f[k] * n[i[t + e] * 3 + k];
    if (d < 0) [i[t + 1], i[t + 2]] = [i[t + 2], i[t + 1]];
  }
  return g;
}

// Revolve [radius, y] points about y. Each profile segment keeps a hard edge.
export function lathe(profile, seg = 20, smooth = false) {
  const p = [], n = [], i = [], u = [];
  let run = 0;
  for (let k = 0; k < profile.length - 1; k++) {
    const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, o = p.length / 3;
    const slope = (a, b) => { const m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / m, -(b[0] - a[0]) / m]; };
    let na = slope(profile[k], profile[k + 1]), nb = na;
    if (smooth) {
      const mix = (a, b) => { const m = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / m, (a[1] + b[1]) / m]; };
      if (k) na = mix(na, slope(profile[k - 1], profile[k]));
      if (k < profile.length - 2) nb = mix(nb, slope(profile[k + 1], profile[k + 2]));
    }
    const R = Math.max(r0, r1);
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      p.push(r0 * c, y0, r0 * q, r1 * c, y1, r1 * q);
      n.push(na[0] * c, na[1], na[0] * q, nb[0] * c, nb[1], nb[0] * q);
      u.push(a * R, run, a * R, run + l);
    }
    run += l;
    for (let s = 0; s < seg; s++) {
      const a = o + s * 2;
      if (r0 > 1e-6) i.push(a, a + 1, a + 2);
      if (r1 > 1e-6) i.push(a + 1, a + 3, a + 2);
    }
  }
  return orient({ p, n, i, u });
}
// Solid cylinder centred on the origin with bevelled rims.
export const drum = (r, h, seg = 18, bevel = Math.min(r, h) * .08) =>
  lathe([[0, -h / 2], [r - bevel, -h / 2], [r, -h / 2 + bevel], [r, h / 2 - bevel], [r - bevel, h / 2], [0, h / 2]], seg);
export const pipe = (r, inner, h, seg = 18, bevel = .012) =>
  lathe([[inner, -h / 2], [r - bevel, -h / 2], [r, -h / 2 + bevel], [r, h / 2 - bevel], [r - bevel, h / 2], [inner, h / 2], [inner, -h / 2]], seg);
export const ball = (r, seg = 12, rows = 7) =>
  lathe(Array.from({ length: rows + 1 }, (_, k) => { const a = Math.PI * (k / rows - .5); return [Math.abs(Math.cos(a)) < 1e-9 ? 0 : r * Math.cos(a), r * Math.sin(a)]; }), seg, true);

export const lie = (axis) => axis === "x" ? at(0, 0, 0, 0, 0, Math.PI / 2) : axis === "z" ? at(0, 0, 0, Math.PI / 2) : at();

// Collects parts per material and merges them into one mesh each.
export class Kit {
  constructor() { this.bins = new Map(); }
  add(name, g, matrix, color) {
    let b = this.bins.get(name);
    if (!b) this.bins.set(name, b = { p: [], n: [], i: [], u: [], c: [], tint: false });
    const v = new Vector3(), w = new Vector3(), o = b.p.length / 3;
    const c = color === undefined ? null : new Color(color);
    if (c) b.tint = true;
    for (let k = 0; k < g.p.length; k += 3) {
      v.set(g.p[k], g.p[k + 1], g.p[k + 2]); w.set(g.n[k], g.n[k + 1], g.n[k + 2]);
      if (matrix) { v.applyMatrix4(matrix); w.transformDirection(matrix); }
      b.p.push(v.x, v.y, v.z); b.n.push(w.x, w.y, w.z);
      if (g.u) b.u.push(g.u[k / 3 * 2], g.u[k / 3 * 2 + 1]);
      else {
        const x = Math.abs(w.x), y = Math.abs(w.y), z = Math.abs(w.z);
        if (y >= x && y >= z) b.u.push(v.x, -v.z * Math.sign(w.y || 1));
        else if (x >= z) b.u.push(-v.z * Math.sign(w.x), v.y);
        else b.u.push(v.x * Math.sign(w.z), v.y);
      }
      b.c.push(c ? c.r : 1, c ? c.g : 1, c ? c.b : 1);
    }
    for (const k of g.i) b.i.push(k + o);
    return this;
  }
  rod(name, a, b, r, seg = 8, color) {
    const from = new Vector3(...a), to = new Vector3(...b), d = to.clone().sub(from), l = d.length();
    const m = new Matrix4().compose(from.add(to).multiplyScalar(.5), new Quaternion().setFromUnitVectors(up, d.normalize()), one);
    return this.add(name, drum(r, l, seg, Math.min(r * .25, .01)), m, color);
  }
  // A square-section strut between two points.
  bar(name, a, b, w, t = w, bevel = .012, color) {
    const from = new Vector3(...a), to = new Vector3(...b), d = to.clone().sub(from), l = d.length();
    const m = new Matrix4().compose(from.add(to).multiplyScalar(.5), new Quaternion().setFromUnitVectors(up, d.normalize()), one);
    return this.add(name, box(w, l, t, bevel), m, color);
  }
  geometry(name, uvScale = 1) {
    const b = this.bins.get(name);
    if (!b) return null;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(b.p), 3));
    const n = new Float32Array(b.n);
    for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
    g.setAttribute("normal", new BufferAttribute(n, 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(b.u).map((v) => v * uvScale), 2));
    if (b.tint) g.setAttribute("color", new BufferAttribute(new Float32Array(b.c), 3));
    g.setIndex(new BufferAttribute(b.p.length / 3 > 65535 ? new Uint32Array(b.i) : new Uint16Array(b.i), 1));
    return g;
  }
}
