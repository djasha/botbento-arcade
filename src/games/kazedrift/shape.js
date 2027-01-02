import * as T from "three";

// A small clay table. Every model in the game is made from these few shapes and
// merged into one mesh, with colour (or a palette slot) and bone weights per vertex.
export const raw = hex => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), N = new T.Vector3();

export class Clay {
  /** `detail` below 1 builds the same shapes from fewer facets, for what is small, far or only mirrored. */
  constructor(detail = 1) {
    this.detail = detail;
    this.p = []; this.n = []; this.c = []; this.uv = []; this.i = []; this.si = []; this.sw = []; this.f = [];
    this.m = new T.Matrix4(); this.stack = []; this.ink = [1, 1, 1]; this.weights = null; this.flap = 0; this.tex = null;
  }
  get count() { return this.p.length / 3; }
  few(n, least) { return this.detail < 1 ? Math.min(n, Math.max(least, Math.round(n * this.detail))) : n; }
  /** Colour for what follows: "#hex", [r,g,b], or a palette slot number with an optional shade. */
  paint(color, shade = 1) {
    this.ink = typeof color === "number" ? [color, shade, this.noInk ?? 0] : (typeof color === "string" ? raw(color).map(v => Math.min(1, v * shade)) : color.map(v => v * shade));
    return this;
  }
  /** Bone index, or a function of the untransformed point returning [[bone, weight], …]. */
  bone(b) { this.weights = b; return this; }
  cloth(f) { this.flap = f; return this; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    this.stack.push(this.m.clone());
    const sc = Array.isArray(s) ? new T.Vector3(...s) : new T.Vector3(s, s, s);
    this.m.multiply(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, "YXZ")), sc));
    return this;
  }
  pop() { this.m = this.stack.pop(); return this; }
  within(args, make) { this.push(...args); make(this); return this.pop(); }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0, color) {
    A.set(x, y, z).applyMatrix4(this.m);
    this.p.push(A.x, A.y, A.z);
    N.set(nx, ny, nz).transformDirection(this.m);
    this.n.push(N.x, N.y, N.z);
    const k = color ?? this.ink;
    this.c.push(k[0], k[1], k[2]);
    if (this.tex) this.uv.push(this.tex[0], this.tex[1]); else this.uv.push(u, v);
    const w = typeof this.weights === "function" ? this.weights(A) : this.weights == null ? [[0, 1]] : [[this.weights, 1]];
    for (let j = 0; j < 4; j++) { this.si.push(w[j]?.[0] ?? 0); this.sw.push(w[j]?.[1] ?? 0); }
    this.f.push(typeof this.flap === "function" ? this.flap(A) : this.flap);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.i.push(a, b, c); }
  /** Rows of points sharing corners. Normals come from the surface itself. */
  sheet(rows, { wrap = false, caps = false, flip = false, color, flat = false } = {}) {
    const start = this.count, h = rows.length, w = rows[0].length, cols = wrap ? w : w - 1;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const [x, y, z] = rows[r][c];
      this.vert(x, y, z, 0, 1, 0, c / cols, r / Math.max(1, h - 1), color?.(r / Math.max(1, h - 1), c / cols));
    }
    const first = this.i.length;
    const add = (a, b, c) => (flip ? this.tri(a, c, b) : this.tri(a, b, c));
    for (let r = 0; r < h - 1; r++) for (let c = 0; c < cols; c++) {
      const a = start + r * w + c, b = start + r * w + ((c + 1) % w), d = a + w, e = b + w;
      add(a, d, b); add(b, d, e);
    }
    this.smooth(start, first);
    if (caps) for (const r of [0, h - 1]) {
      const mid = [0, 0, 0];
      for (const q of rows[r]) for (let k = 0; k < 3; k++) mid[k] += q[k] / w;
      const s = this.count, t = this.i.length;
      this.vert(...mid, 0, 1, 0, 0, 0, color?.(r ? 1 : 0, 0));
      for (const q of rows[r]) this.vert(...q, 0, 1, 0, 0, 0, color?.(r ? 1 : 0, 0));
      for (let c = 0; c < cols; c++) {
        const a = s + 1 + c, b = s + 1 + ((c + 1) % w);
        if (r) add(s, b, a); else add(s, a, b);
      }
      this.smooth(s, t);
    }
    if (flat) this.facet(first);
    return this;
  }
  /** Average face normals over shared corners from vertex `from` and index `at`. */
  smooth(from, at) {
    const { p, n, i } = this;
    for (let k = from * 3; k < n.length; k++) n[k] = 0;
    for (let k = at; k < i.length; k += 3) {
      A.fromArray(p, i[k] * 3); B.fromArray(p, i[k + 1] * 3).sub(A); C.fromArray(p, i[k + 2] * 3).sub(A);
      N.crossVectors(B, C);
      for (let j = 0; j < 3; j++) { const q = i[k + j] * 3; n[q] += N.x; n[q + 1] += N.y; n[q + 2] += N.z; }
    }
    for (let k = from * 3; k < n.length; k += 3) {
      const l = Math.hypot(n[k], n[k + 1], n[k + 2]);
      if (l > 1e-12) { n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; } else { n[k] = 0; n[k + 1] = 1; n[k + 2] = 0; }
    }
  }
  /** Round or squarish tube through rings of [x, y, z, rx, rz, bend]. */
  loft(rings, { sides = 14, power = 2, caps = true, color, warp, axis = "y" } = {}) {
    sides = this.few(sides, power > 2.1 ? 8 : 5);
    const rows = rings.map((g, r) => Array.from({ length: sides }, (_, s) => {
      const a = (s / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      const e = 2 / (g.power ?? power);
      let u = Math.sign(c) * Math.abs(c) ** e * g[3], v = Math.sign(q) * Math.abs(q) ** e * (g[4] ?? g[3]);
      if (warp) [u, v] = warp(u, v, a, r / (rings.length - 1));
      return axis === "y" ? [g[0] + u, g[1], g[2] + v] : axis === "x" ? [g[0], g[1] + v, g[2] + u] : [g[0] + u, g[1] + v, g[2]];
    }));
    const up = axis === "y" ? rings.at(-1)[1] > rings[0][1] : axis === "x" ? rings.at(-1)[0] > rings[0][0] : rings.at(-1)[2] < rings[0][2];
    return this.sheet(rows, { wrap: true, caps, flip: !up, color });
  }
  /** A tube along points, kept from twisting. `radius` is a number or a function of 0…1 giving [across, thick]. */
  tube(points, radius, { sides = 8, caps = true, color, up = [0, 1, 0], steps } = {}) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), false, "centripetal");
    const count = this.few(steps ?? Math.max(2, points.length * 3), Math.min(points.length - 1, 3)), rows = [];
    sides = this.few(sides, 3);
    const side = new T.Vector3(), top = new T.Vector3(...up), t = new T.Vector3(), q = new T.Vector3();
    for (let r = 0; r <= count; r++) {
      const k = r / count;
      curve.getPoint(k, q); curve.getTangent(k, t);
      side.crossVectors(t, top);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize(); top.crossVectors(side, t).normalize();
      const g = typeof radius === "function" ? radius(k) : radius, a = Array.isArray(g) ? g[0] : g, b = Array.isArray(g) ? g[1] : g;
      rows.push(Array.from({ length: sides }, (_, s) => {
        const an = (s / sides) * Math.PI * 2, c = Math.cos(an) * a, d = Math.sin(an) * b;
        return [q.x + side.x * c + top.x * d, q.y + side.y * c + top.y * d, q.z + side.z * c + top.z * d];
      }));
    }
    return this.sheet(rows, { wrap: true, caps, color });
  }
  /** `part` below 1 leaves out the bottom, for domes. */
  ball(x, y, z, rx, ry = rx, rz = rx, { sides = 16, rows = 10, part = 1, color, warp } = {}) {
    const grid = [];
    sides = this.few(sides, 5); rows = this.few(rows, 3);
    for (let r = 0; r <= rows; r++) {
      const a = (r / rows) * Math.PI * part, s = Math.sin(a), h = Math.cos(a);
      grid.push(Array.from({ length: sides }, (_, k) => {
        const b = (k / sides) * Math.PI * 2;
        const q = [Math.cos(b) * s, h, Math.sin(b) * s], w = warp ? warp(...q) : 1;
        return [x + q[0] * rx * w, y + q[1] * ry * w, z + q[2] * rz * w];
      }));
    }
    return this.sheet(grid, { wrap: true, flip: true, color });
  }
  /** A plain box in 12 triangles, for what is too small or too far for its edges to show. */
  block(x, y, z, w, h, d) {
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const n = [0, 0, 0], half = [w / 2, h / 2, d / 2], u = (a + 1) % 3, v = (a + 2) % 3, from = this.count;
      n[a] = s;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [x, y, z]; q[a] += s * half[a]; q[u] += i * half[u]; q[v] += j * half[v]; this.vert(...q, ...n); }
      if (s > 0) { this.tri(from, from + 1, from + 2); this.tri(from, from + 2, from + 3); } else { this.tri(from, from + 2, from + 1); this.tri(from, from + 3, from + 2); }
    }
    return this;
  }
  /** A box with soft bevelled edges. */
  box(x, y, z, w, h, d, bevel = 0.02) {
    if (this.detail < 1) return this.block(x, y, z, w, h, d);
    const b = Math.min(bevel, w / 2.01, h / 2.01, d / 2.01), s = [w / 2, h / 2, d / 2], id = new Map(), at = [x, y, z];
    for (let k = 0; k < 8; k++) for (let a = 0; a < 3; a++) {
      const g = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], q = g.map((v, j) => at[j] + v * (s[j] - (j === a ? 0 : b))), n = [0, 0, 0];
      n[a] = g[a];
      id.set(k * 3 + a, this.vert(...q, ...n));
    }
    const v = (k, a) => id.get(k * 3 + a), { p } = this, centre = A.set(...at).applyMatrix4(this.m).toArray();
    // Faces wind outwards whatever the mirror.
    const face = (...q) => {
      const o = q.map(i => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
      const e = o[1].map((m, j) => m - o[0][j]), f = o[2].map((m, j) => m - o[0][j]);
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const out = n.reduce((t, m, j) => t + m * (o.reduce((u, r) => u + r[j], 0) / o.length - centre[j]), 0);
      if (out < 0) q.reverse();
      this.tri(q[0], q[1], q[2]);
      if (q[3] !== undefined) this.tri(q[0], q[2], q[3]);
    };
    for (let a = 0; a < 3; a++) {
      const u = 1 << ((a + 1) % 3), w2 = 1 << ((a + 2) % 3), t = 1 << a;
      for (const o of [0, t]) face(v(o, a), v(o | u, a), v(o | u | w2, a), v(o | w2, a));
      const a1 = (a + 1) % 3, a2 = (a + 2) % 3;
      for (const o of [0, u, w2, u | w2]) face(v(o, a1), v(o | t, a1), v(o | t, a2), v(o, a2));
    }
    for (let k = 0; k < 8; k++) face(v(k, 0), v(k, 1), v(k, 2));
    return this;
  }
  /** A round post or wheel. `axis` is where it points. */
  rod(x, y, z, r, length, { sides = 12, axis = "y", r2 = r, bevel = 0, caps = true } = {}) {
    const h = length / 2, b = Math.min(bevel, h * 0.9);
    const ring = (o, q) => (axis === "y" ? [x, y + o, z, q] : axis === "x" ? [x + o, y, z, q] : [x, y, z - o, q]);
    return this.loft(b ? [ring(-h, r - b), ring(-h + b, r), ring(h - b, r2), ring(h, r2 - b)] : [ring(-h, r), ring(h, r2)], { sides, axis, caps });
  }
  /** A flat outline given as [x, y] points, pushed `depth` deep along z. */
  slab(outline, depth, z = 0) {
    const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
    const g = new T.ShapeGeometry(shape), q = g.attributes.position, ix = g.index.array;
    for (const s of [1, -1]) {
      const from = this.count;
      for (let k = 0; k < q.count; k++) this.vert(q.getX(k), q.getY(k), z + (s * depth) / 2, 0, 0, s);
      for (let k = 0; k < ix.length; k += 3) s > 0 ? this.tri(from + ix[k], from + ix[k + 1], from + ix[k + 2]) : this.tri(from + ix[k], from + ix[k + 2], from + ix[k + 1]);
    }
    g.dispose();
    const pts = shape.getPoints(), cw = T.ShapeUtils.isClockWise(pts);
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, s = cw ? -1 : 1;
      if (l < 1e-9) continue;
      const nx = (dy / l) * s, ny = (-dx / l) * s, f = this.count;
      for (const [o, e] of [[a, 1], [b, 1], [b, -1], [a, -1]]) this.vert(o.x, o.y, z + (e * depth) / 2, nx, ny, 0);
      cw ? (this.tri(f, f + 1, f + 2), this.tri(f, f + 2, f + 3)) : (this.tri(f, f + 2, f + 1), this.tri(f, f + 3, f + 2));
    }
    return this;
  }
  facet() {}
  geometry({ skin = false, uv = false, flap = false } = {}) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.c, 3));
    if (uv) g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    if (flap || skin) g.setAttribute("flap", new T.Float32BufferAttribute(this.f, 1));
    if (skin) {
      g.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.si, 4));
      g.setAttribute("skinWeight", new T.Float32BufferAttribute(this.sw, 4));
    }
    g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

/** Pieces of one model in order, as one geometry. `starts[i]` is where piece `i` begins in the index. */
export function join(pieces, options) {
  const whole = new Clay(), starts = new Int32Array(pieces.length + 1);
  const add = (to, from) => { for (let i = 0; i < from.length; i++) to.push(from[i]); };
  pieces.forEach((k, i) => {
    starts[i] = whole.i.length;
    if (!k) return;
    const base = whole.count;
    for (const list of ["p", "n", "c", "uv", "si", "sw", "f"]) add(whole[list], k[list]);
    for (let j = 0; j < k.i.length; j++) whole.i.push(k.i[j] + base);
  });
  starts[pieces.length] = whole.i.length;
  return { geometry: whole.geometry(options), starts };
}
/** The same vertices under a second name, so each mesh can draw its own stretch of them. */
export function share(geometry) {
  const g = new T.BufferGeometry();
  for (const name in geometry.attributes) g.setAttribute(name, geometry.attributes[name]);
  g.setIndex(geometry.index);
  g.boundingSphere = geometry.boundingSphere;
  g.boundingBox = geometry.boundingBox;
  return g;
}
/** Draw a mesh from one stretch of its index in the picture and from another in the shadow map. */
export function shadowRange(mesh, range) {
  let start = 0, count = 0, instances = 0;
  mesh.onBeforeShadow = (_r, _o, _c, _s, geometry) => {
    start = geometry.drawRange.start; count = geometry.drawRange.count; instances = mesh.count;
    geometry.setDrawRange(range.start, range.count);
    if (range.instances !== undefined) mesh.count = Math.min(instances, range.instances);
  };
  mesh.onAfterShadow = (_r, _o, _c, _s, geometry) => { geometry.setDrawRange(start, count); if (range.instances !== undefined) mesh.count = instances; };
  return range;
}
