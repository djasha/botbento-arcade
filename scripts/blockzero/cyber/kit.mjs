// Parametric cloth and hard goods in the operator bind pose, in metres.
// Everything conforms to a few named surfaces, so gear never floats or sinks.
import { Vector3, Matrix4, Ray, BufferGeometry, BufferAttribute, DoubleSide } from "three";
import { MeshBVH } from "three-mesh-bvh";

export const PI = Math.PI, TAU = PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const { sin, cos, abs, max, min, hypot, floor, round } = Math;

export const hash = (x, y = 0, s = 0) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483629); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, s = 0) {
  const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), a), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b) * 2 - 1;
}
export const fbm = (x, y, s = 0) => noise(x, y, s) * .56 + noise(x * 2.1, y * 2.1, s + 1) * .29 + noise(x * 4.3, y * 4.3, s + 2) * .15;

/** Smooth curve through evenly spaced rows. */
export const track = rows => t => {
  const x = clamp(t) * (rows.length - 1), i = min(rows.length - 2, floor(x)), f = x - i;
  const p = rows[max(0, i - 1)], a = rows[i], b = rows[i + 1], q = rows[min(rows.length - 1, i + 2)];
  return a.map((v, k) => { const m = (b[k] - p[k]) / 2, n = (q[k] - v) / 2; return ((2 * v - 2 * b[k] + m + n) * f + (3 * b[k] - 3 * v - 2 * m - n)) * f * f + m * f + v; });
};
const power = (v, e) => Math.sign(v) * abs(v) ** e;
/** A closed tube of cross-sections [y, half width, half depth, centre z]. Angle 0 faces forward, positive to the wearer's left. */
export function column(rows, { square = 1, folds = 0, warp } = {}) {
  const at = track(rows);
  return (a, t, off = 0) => {
    const [y, rx, rz, z] = at(t), f = folds && folds * (sin(PI * t) ** .5) * (.55 * sin(43 * t + 3 * a) + .45 * cos(61 * t + 4 * sin(2 * a)) + .5 * sin(5 * a + 9 * t));
    const w = warp?.(a, t) ?? 0, r = off + f + w;
    return [(rx + r) * power(sin(a), square), y, z + (rz + r) * power(cos(a), square)];
  };
}
/** t at which a column passes a height. */
export function level(surface, y) { let a = 0, b = 1; const up = surface(0, 1)[1] > surface(0, 0)[1]; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if ((surface(0, m)[1] < y) === up) a = m; else b = m; } return (a + b) / 2; }

export const blend = (a, b, t) => { t = clamp(t); return t === 0 ? [[a, 1]] : t === 1 ? [[b, 1]] : [[a, 1 - t], [b, t]]; };
export const spine = y => y < .95 ? [[0, 1]] : y < 1.02 ? blend(0, 1, (y - .95) / .07) : y < 1.14 ? blend(1, 2, (y - 1.02) / .12) : blend(2, 3, (y - 1.14) / .14);
export const onHead = (x, y) => blend(3, 5, (y - 1.484) / .066);
/** A coat's skirt follows the hips first and each thigh a little. */
export const onSkirt = (x, y) => { const side = step(.94, .66, y) * .96 * step(0, .055, Math.abs(x)); return y > .95 ? spine(y) : [[0, 1 - side], [x > 0 ? 10 : 18, side]]; };
export const onArm = s => { const b = s > 0 ? 7 : 15; return x => abs(x) < .2 ? blend(3, b, (abs(x) - .10) / .10) : blend(b, b + 1, (abs(x) - .416) / .104); };
export const onLeg = s => { const b = s > 0 ? 10 : 18; return (x, y) => blend(b + 1, b, (y - .46) / .136); };

/** Places in the two square charts of one operator. */
export const HEAD = 0, BODY = 1;
export const chart = (sheet, x0, y0, x1, y1, down = true) => (u, t) => [sheet, mix(x0, x1, clamp(u, .004, .996)), mix(y0, y1, clamp(down ? 1 - t : t, .004, .996))];
export const swatch = k => (u, t) => [BODY, (k % 8 + .14 + .72 * u) / 8, .88 + ((k >> 3) + .14 + .72 * (1 - t)) * .06];
export const AREA = { torso: [0, 0, 1, .34], skirt: [0, .34, 1, .5], left: [0, .5, .5, .68], right: [.5, .5, 1, .68], leg: [0, .68, .5, .88], gear: [.5, .68, 1, .88],
  shell: [0, 0, 1, .5], front: [0, .5, .6, .76], tiles: [.6, .5, 1, .76], collar: [0, .76, 1, 1] };
export const area = (sheet, name) => chart(sheet, ...AREA[name]);
/** One of the small emblem plates: eight on the body chart, four on the head chart. */
export const tile = (sheet, k) => {
  const [x, y, r, b] = AREA[sheet ? "gear" : "tiles"], n = sheet ? 4 : 2, i = k % n, j = floor(k / n), w = (r - x) / n, h = (b - y) / 2;
  return chart(sheet, x + w * (i + .02), y + h * (j + .02), x + w * (i + .98), y + h * (j + .98));
};

export class Model {
  constructor(far = false) { this.far = far; this.parts = []; this.expression = null; }
  q(n, low = 3) { return this.far ? max(min(low, n), round(n * .42)) : n; }
  /** point(u,t) over a regular grid. out: a point the faces look away from, or a direction function. */
  grid(n, m, point, bone, uv, { out, flip = false, us, ts, fine = false } = {}) {
    if (fine && this.far) return;
    if (!us) n = this.q(n); if (!ts) m = this.q(m, 1);
    us ??= Array.from({ length: n + 1 }, (_, i) => i / n); ts ??= Array.from({ length: m + 1 }, (_, i) => i / m);
    n = us.length - 1; m = ts.length - 1;
    const v = [], c = [], w = [], f = [];
    for (const t of ts) for (const u of us) { const p = point(u, t); v.push(p); c.push(uv(u, t, p)); w.push(typeof bone === "function" ? bone(...p) : typeof bone === "number" ? [[bone, 1]] : bone); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; f.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
    let facing = 0; const mid = [0, 1, 2].map(k => v.reduce((s, p) => s + p[k], 0) / v.length);
    const X = new Vector3(), Y = new Vector3(), O = new Vector3();
    for (const [a, b, d] of f) {
      X.fromArray(v[b]).sub(O.fromArray(v[a])); Y.fromArray(v[d]).sub(O); X.cross(Y);
      const q = [0, 1, 2].map(k => (v[a][k] + v[b][k] + v[d][k]) / 3), dir = typeof out === "function" ? out(q) : q.map((s, k) => s - (out ?? mid)[k]);
      facing += X.x * dir[0] + X.y * dir[1] + X.z * dir[2];
    }
    if ((facing < 0) !== flip) for (const t of f) [t[1], t[2]] = [t[2], t[1]];
    this.parts.push({ v, c, w, f });
  }
  /** A raised, bevelled panel lying on a surface. cut chamfers the ends into a hexagon. */
  patch(S, { a: [a0, a1], t: [t0, t1], h = .012, n = 6, m = 4, cut = 0, bevel = .07, dome = 0, lift = 0, bone, uv, fine, taper = 0 }) {
    const list = k => [0, bevel, ...Array.from({ length: max(0, k - 1) }, (_, i) => mix(bevel, 1 - bevel, (i + 1) / k)), 1 - bevel, 1], centre = (a0 + a1) / 2;
    const point = (u, t) => {
      const k = max(0, abs(2 * t - 1) - .45) / .55, w = (1 - cut * k) * (1 + taper * (t - .5)), edge = u === 0 || u === 1 || t === 0 || t === 1;
      return S(centre + (u - .5) * (a1 - a0) * w, mix(t0, t1, t), lift + (edge ? -.003 : h * (1 + dome * sin(PI * u) * sin(PI * t))));
    };
    const base = S(centre, (t0 + t1) / 2, 0), top = S(centre, (t0 + t1) / 2, .02), n0 = top.map((v, i) => v - base[i]);
    // Wide panels wrap around the body, so face each triangle off the axis.
    const axis = q => { const g = S(centre + PI, (t0 + t1) / 2, 0), c = base.map((v, i) => (v + g[i]) / 2); return abs(a1 - a0) > 1.2 ? [q[0] - c[0], 0, q[2] - c[2]] : n0; };
    this.grid(0, 0, point, bone, uv, { us: list(this.q(n, 2)), ts: list(this.q(m, 2)), out: axis, fine });
  }
  /** Webbing along a path of [angle, t], width in metres. */
  ribbon(S, path, width, uv, { h = .004, segments = 14, bone, fine } = {}) {
    const e = .004, at = s => {
      const [a, t] = path(s), [b, r] = path(min(1, s + e)), [c, q] = path(max(0, s - e)), o = S(a, t), len = (p, r) => hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]);
      const ga = len(S(a + e, t), o) / e, gt = len(S(a, clamp(t + e)), S(a, clamp(t - e))) / (clamp(t + e) - clamp(t - e)), dx = (b - c) * ga, dy = (r - q) * gt, d = hypot(dx, dy) || 1;
      return [a, t, -dy / d / ga, dx / d / gt];
    };
    const p0 = S(...path(.5), 0), p1 = S(...path(.5), .02), g = S(path(.5)[0] + PI, path(.5)[1]), c = p0.map((v, i) => (v + g[i]) / 2);
    this.grid(0, 0, (u, s) => { const [a, t, x, y] = at(s), k = (u - .5) * width; return S(a + x * k, clamp(t + y * k), u === 0 || u === 1 ? 0 : h); }, bone, uv,
      { us: this.far ? [0, .5, 1] : [0, .1, .9, 1], ts: Array.from({ length: this.q(segments, 4) + 1 }, (_, i) => i / this.q(segments, 4)), out: q => abs(path(1)[0] - path(0)[0]) > 1 ? [q[0] - c[0], 0, q[2] - c[2]] : p1.map((v, i) => v - p0[i]), fine });
  }
  /** Rounded box, or a ball at round=1. Rotation in radians. */
  block([x, y, z], [w, h, d], bone, uv, { turn = [0, 0, 0], round: r = .3, n = 12, m = 6, fine } = {}) {
    const R = new Matrix4().makeRotationFromEuler({ isEuler: true, x: turn[0], y: turn[1], z: turn[2], order: "XYZ", _x: turn[0], _y: turn[1], _z: turn[2], _order: "XYZ" }), p = new Vector3();
    this.grid(n, m, (u, t) => {
      const a = (u + (r < .6 ? .5 / 4 : 0)) * TAU, b = (t - .5) * PI, k = power(cos(b), r);
      p.set(power(sin(a), r) * k * w / 2, power(sin(b), r) * h / 2, power(cos(a), r) * k * d / 2).applyMatrix4(R); return [x + p.x, y + p.y, z + p.z];
    }, bone, uv, { fine });
  }
  /** Round tube along points. radius may vary with s. */
  tube(path, radius, bone, uv, { segments = 12, sides = 6, fine } = {}) {
    const T = new Vector3(), A = new Vector3(), C = new Vector3(), e = .002;
    const frame = s => { const p = path(s); T.fromArray(path(min(1, s + e))).sub(C.fromArray(path(max(0, s - e)))).normalize(); A.set(0, 1, 0); if (abs(T.y) > .9) A.set(0, 0, 1); A.cross(T).normalize(); C.crossVectors(T, A); return [p, A, C]; };
    this.grid(sides, segments, (u, s) => { const [p, a, c] = frame(s), r = typeof radius === "function" ? radius(s) : radius, x = cos(u * TAU) * r, y = sin(u * TAU) * r; return p.map((v, i) => v + a.getComponent(i) * x + c.getComponent(i) * y); }, bone, uv,
      { fine, out: q => { let best = 9, o; for (let i = 0; i <= 24; i++) { const p = path(i / 24), d = hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (d < best) { best = d; o = p; } } return q.map((v, i) => v - o[i]); } });
  }

  /** One indexed mesh: welded normals per part, two weights per vertex as the shader reads, charts moved into the shared atlas. */
  finish(slot, simplifier) {
    const out = { position: [], normal: [], uv: [], joints: [], weights: [], detail: [], index: [] };
    for (const { v, c, w, f, blink } of this.parts) {
      const at = out.position.length / 3, sum = new Map(), key = p => p.map(x => round(x * 2e4)).join();
      const X = new Vector3(), Y = new Vector3(), O = new Vector3();
      for (const t of f) {
        X.fromArray(v[t[1]]).sub(O.fromArray(v[t[0]])); Y.fromArray(v[t[2]]).sub(O); X.cross(Y); if (X.lengthSq() < 1e-16) continue;
        for (const i of t) { const k = key(v[i]), s = sum.get(k); if (s) s.add(X); else sum.set(k, X.clone()); }
        out.index.push(...t.map(i => i + at));
      }
      for (const s of sum.values()) s.normalize();
      v.forEach((p, i) => {
        const n = sum.get(key(p)) ?? O.set(0, 1, 0), [sheet, u, t] = c[i], best = [...w[i]].sort((a, b) => b[1] - a[1]).slice(0, 2), total = best.reduce((s, b) => s + b[1], 0);
        out.position.push(...p); out.normal.push(n.x, n.y, n.z); out.uv.push((slot % 2 + (sheet + clamp(u, .001, .999)) / 2) / 2, ((slot >> 1) + clamp(t, .001, .999)) / 3);
        for (let k = 0; k < 4; k++) { out.joints.push(best[k]?.[0] ?? 0); out.weights.push((best[k]?.[1] ?? 0) / total); }
        out.detail.push(1, ...(blink?.[i] ?? [.50196, 0]));
      });
    }
    return simplifier ? simplifier(out) : out;
  }
}

/** Soft contact shading by casting short rays inside the finished figure. */
export function occlude(mesh, reach = .115) {
  const g = new BufferGeometry().setIndex(Array.from(mesh.index)); g.setAttribute("position", new BufferAttribute(Float32Array.from(mesh.position), 3));
  const tree = new MeshBVH(g), ray = new Ray(), n = new Vector3(), rays = Array.from({ length: 36 }, (_, j) => { const y = (j + .5) / 18 - 1, r = Math.sqrt(1 - y * y); return new Vector3(r * sin(j * 2.4), y, r * cos(j * 2.4)); }), seen = new Map();
  for (let i = 0; i < mesh.position.length / 3; i++) {
    const k = mesh.position.slice(i * 3, i * 3 + 3).concat(mesh.normal.slice(i * 3, i * 3 + 3)).map(v => round(v * 1e3)).join(); let s = seen.get(k);
    if (s === undefined) {
      n.fromArray(mesh.normal, i * 3); s = 0;
      for (const d of rays) { const c = d.dot(n); if (c <= 0) continue; ray.origin.fromArray(mesh.position, i * 3).addScaledVector(n, .002); ray.direction.copy(d); const hit = tree.raycastFirst(ray, DoubleSide, 0, reach); if (hit) s += c * (1 - hit.distance / reach); }
      seen.set(k, s = max(.42, 1 - s * .081));
    }
    mesh.detail[i * 3] = s;
  }
}
