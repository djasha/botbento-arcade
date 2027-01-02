// Small geometry kit shared by the Crumb Circuit toys. Pure math, no DOM.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bell = (x, w) => Math.exp(-(x * x) / (w * w));

// Monotone cubic through [x, y] keys, so silhouettes never overshoot.
export function curve(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]);
    else if (i === n - 1) m.push(d[n - 2]);
    else m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  }
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

// Every part carries position, normal and color only, and is indexed, so any two parts can merge.
export function tint(geometry, color) {
  const count = geometry.attributes.position.count, data = new Float32Array(count * 3), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    c.set(typeof color === "function" ? color(geometry.attributes.position, i) : color);
    c.toArray(data, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(data, 3));
  for (const name of Object.keys(geometry.attributes)) {
    if (!["position", "normal", "color"].includes(name)) geometry.deleteAttribute(name);
  }
  if (!geometry.index) geometry.setIndex([...Array(count).keys()]);
  return geometry;
}

export function place(geometry, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0], scale = 1) {
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  return geometry.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...s)));
}

// positions plus index to a smooth geometry. `out(x, y, z)` gives a direction each face must look toward.
export function build(points, index, out) {
  const faces = index.slice();
  if (out) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < faces.length; i += 3) {
      a.fromArray(points[faces[i]]); b.fromArray(points[faces[i + 1]]); c.fromArray(points[faces[i + 2]]);
      const mid = a.clone().add(b).add(c).divideScalar(3);
      const normal = b.sub(a).cross(c.sub(a));
      const [x, y, z] = out(mid.x, mid.y, mid.z);
      if (normal.x * x + normal.y * y + normal.z * z < 0) [faces[i + 1], faces[i + 2]] = [faces[i + 2], faces[i + 1]];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points.flat()), 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// A grid over explicit parameter lists; `skip(u, v)` removes cells, tested at the cell centre.
export function grid(us, vs, at, { out, skip, wrap } = {}) {
  const points = [], index = [], w = vs.length;
  for (const u of us) for (const v of vs) points.push(at(u, v));
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < w - (wrap ? 0 : 1); j++) {
    const k = (j + 1) % w;
    if (skip?.((us[i] + us[i + 1]) / 2, (vs[j] + vs[k]) / 2)) continue;
    const a = i * w + j, b = i * w + k, c = a + w, d = b + w;
    index.push(a, c, b, b, c, d);
  }
  return build(points, index, out);
}

export const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
export const ring = (n) => Array.from({ length: n }, (_, i) => (i / n) * TAU);

export function tube(points, radius, segments = 24, sides = 8, closed = false) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  return new THREE.TubeGeometry(path, segments, radius, sides, closed);
}

export const ball = (radius, w = 16, h = 12) => new THREE.SphereGeometry(radius, w, h);
export const lathe = (profile, n = 24) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), n);

// A box with softened edges: a subdivided cube pushed onto a rounded core.
// Above three cuts the extra rows all go into the bend, so large cushions stay round.
export function block(w, h, d, r = 0.02, n = 3) {
  const geometry = new THREE.BoxGeometry(w, h, d, n, n, n), p = geometry.attributes.position, q = geometry.attributes.normal;
  const core = new THREE.Vector3(Math.max(0, w / 2 - r), Math.max(0, h / 2 - r), Math.max(0, d / 2 - r)), bend = (n - 1) / 2;
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Snap the inner cuts onto the core so flats stay flat and only the rim bends.
    for (const k of ["x", "y", "z"]) {
      const half = { x: w, y: h, z: d }[k] / 2;
      const cut = (1 - Math.abs(v[k]) / half) * n / 2; // rows in from the rim
      if (cut > 1e-4) v[k] = Math.sign(v[k]) * (core[k] + (cut < bend - 1e-4 ? r * Math.tan((1 - cut / bend) * Math.PI / 4) : 0));
    }
    c.copy(v).clamp(core.clone().negate(), core);
    v.sub(c).normalize();
    q.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return geometry;
}

export function fuse(parts) {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  return merged;
}

const arc = (cx, cy, rx, ry, a, b, n = 13) => steps(a, b, n).map((t) => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
const PI = Math.PI;
// One pen stroke list per digit, drawn in a unit-high box.
const DIGITS = {
  2: [[...arc(0, 0.21, 0.29, 0.29, PI * 0.95, -PI * 0.22), [-0.3, -0.5], [0.32, -0.5]]],
  3: [[...arc(0, 0.24, 0.27, 0.26, PI * 0.9, -PI * 0.5), ...arc(0, -0.24, 0.31, 0.27, PI * 0.5, -PI * 0.9)]],
  4: [[[0.16, -0.5], [0.16, 0.5], [-0.34, -0.2], [0.36, -0.2]]],
  5: [[[0.27, 0.5], [-0.23, 0.5], [-0.27, 0.06], ...arc(0, -0.18, 0.32, 0.32, PI * 0.72, -PI * 0.85)]],
  7: [[[-0.32, 0.5], [0.32, 0.5], [-0.1, -0.5]]],
};

// A bold number mapped onto any surface by `at(u, v)`, no font or canvas needed.
export function numeral(text, size, pen, at, out) {
  const points = [], index = [], gap = 0.86 * size;
  [...text].forEach((digit, k) => {
    const shift = (k - (text.length - 1) / 2) * gap;
    for (const stroke of DIGITS[digit]) {
      const line = [];
      stroke.forEach((p, i) => { // subdivide so long strokes follow the curved body
        if (i && Math.hypot(p[0] - stroke[i - 1][0], p[1] - stroke[i - 1][1]) > 0.2) for (const t of [0.25, 0.5, 0.75]) line.push([lerp(stroke[i - 1][0], p[0], t), lerp(stroke[i - 1][1], p[1], t)]);
        line.push(p);
      });
      // Mitred ribbon, with round joints only at the ends and at real corners.
      const at2 = ([x, y]) => [x * size + shift, y * size], rows = line.map(at2), base = points.length;
      const turn = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      rows.forEach((p, i) => {
        const a = i ? turn(rows[i - 1], p) : turn(p, rows[1]), b = i < rows.length - 1 ? turn(p, rows[i + 1]) : a;
        const dot = a[0] * b[0] + a[1] * b[1], corner = dot < 0.8, m = corner ? 1 : 1 / (1 + dot);
        const nx = corner ? a[0] : (a[0] + b[0]) * m, ny = corner ? a[1] : (a[1] + b[1]) * m;
        // Two edge pairs per point, so a sharp corner can switch direction.
        points.push(at(p[0] + nx * pen, p[1] + ny * pen), at(p[0] - nx * pen, p[1] - ny * pen));
        const ox = corner ? b[0] : nx, oy = corner ? b[1] : ny;
        points.push(at(p[0] + ox * pen, p[1] + oy * pen), at(p[0] - ox * pen, p[1] - oy * pen));
        if (i) { const q = base + i * 4; index.push(q - 2, q - 1, q, q, q - 1, q + 1); }
      });
      const joints = rows.filter((p, i) => !i || i === rows.length - 1 || (() => { const a = turn(rows[i - 1], p), b = turn(p, rows[i + 1]); return a[0] * b[0] + a[1] * b[1] < 0.8; })());
      for (const [px, py] of joints) {
        const hub = points.length;
        points.push(at(px, py));
        for (let j = 0; j < 12; j++) { points.push(at(px + pen * Math.cos(j * TAU / 12), py + pen * Math.sin(j * TAU / 12))); index.push(hub, hub + 1 + j, hub + 1 + (j + 1) % 12); }
      }
    }
  });
  return build(points, index, out);
}

export const disc = (radius, at, out, rings = 3, n = 28) =>
  grid(steps(0.001, radius, rings), ring(n), (r, a) => at(r * Math.cos(a), r * Math.sin(a)), { out, wrap: true });
