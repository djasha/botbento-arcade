// A small part bin for sculpting in code. Parts are added by material name and
// leave as one merged, indexed geometry per material, with UVs in metres.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const euler = new THREE.Euler(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
const Y = new THREE.Vector3(0, 1, 0);
export const pose = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), one);

function flip(g) {
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const t = index[i];
    index[i] = index[i + 1];
    index[i + 1] = t;
  }
  return g;
}

export class Kit {
  constructor() { this.bins = new Map(); }

  add(name, geometry, matrix = null, mirror = false) {
    const g = geometry.clone();
    for (const key of Object.keys(g.attributes)) if (key !== "position" && key !== "normal") g.deleteAttribute(key);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    if (matrix) {
      g.applyMatrix4(matrix);
      if (matrix.determinant() < 0) flip(g);
    }
    if (!this.bins.has(name)) this.bins.set(name, []);
    this.bins.get(name).push(g);
    if (mirror) this.bins.get(name).push(flip(g.clone().scale(-1, 1, 1)));
    return this;
  }
  box(name, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, mirror = false) {
    return this.add(name, new THREE.BoxGeometry(w, h, d), pose(x, y, z, rx, ry, rz), mirror);
  }
  // Softened edges catch a highlight, which is most of what sells real metal.
  slab(name, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, mirror = false, soft = .16) {
    const radius = Math.min(w, h, d) * soft;
    return this.add(name, new RoundedBoxGeometry(w, h, d, 1, radius), pose(x, y, z, rx, ry, rz), mirror);
  }
  rod(name, a, b, r, sides = 8, r2 = r, mirror = false) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
    const length = dir.length();
    const g = new THREE.CylinderGeometry(r2, r, length, sides, 1);
    const m = new THREE.Matrix4().compose(from.add(to).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()), one);
    return this.add(name, g, m, mirror);
  }
  tube(name, points, r, segments = 16, sides = 8, mirror = false, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed, "centripetal");
    return this.add(name, new THREE.TubeGeometry(curve, segments, r, sides, closed), null, mirror);
  }
  // Profile is [radius, x] pairs spun around the x axle.
  spin(name, profile, sides = 32, x = 0, y = 0, z = 0, mirror = false) {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(1e-4, r), h)), sides);
    g.computeVertexNormals();
    return this.add(name, g, pose(x, y, z, 0, 0, -Math.PI / 2), mirror);
  }
  disc(name, r, w, sides, x, y, z, axis = "x", mirror = false) {
    const turn = axis === "x" ? [0, 0, Math.PI / 2] : axis === "z" ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return this.add(name, new THREE.CylinderGeometry(r, r, w, sides), pose(x, y, z, ...turn), mirror);
  }
  ball(name, r, x, y, z, w = 8, h = 6, mirror = false) {
    return this.add(name, new THREE.SphereGeometry(r, w, h), pose(x, y, z), mirror);
  }
  // Open or closed outline [x, y] swept along z.
  sweep(name, outline, length, x = 0, y = 0, z = 0, closed = true) {
    const pos = [], normal = [], index = [];
    const n = closed ? outline.length : outline.length - 1;
    for (let i = 0; i < n; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len, at = pos.length / 3;
      for (const [p, q] of [[a, 0], [b, 0], [b, 1], [a, 1]]) {
        pos.push(p[0], p[1], (q - .5) * length);
        normal.push(nx, ny, 0);
      }
      index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    g.setIndex(index);
    return this.add(name, g, pose(x, y, z));
  }

  bake(name, uv = true) {
    const parts = this.bins.get(name);
    if (!parts?.length) return null;
    const merged = mergeGeometries(parts.map(p => p.toNonIndexed()));
    for (const p of parts) p.dispose();
    const clean = uv ? metres(merged) : merged;
    const out = mergeVertices(clean, 1e-4);
    tidy(out);
    out.computeBoundingSphere();
    out.name = name;
    return out;
  }
  bakeAll(uv = true) {
    return Object.fromEntries([...this.bins.keys()].map(k => [k, this.bake(k, uv)]));
  }
}

// Unit normals, and no slivers that would leave one undefined.
function tidy(g) {
  const p = g.attributes.position, n = g.attributes.normal, idx = g.index.array, keep = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(p, idx[i]);
    b.fromBufferAttribute(p, idx[i + 1]).sub(a);
    c.fromBufferAttribute(p, idx[i + 2]).sub(a);
    if (b.cross(c).lengthSq() > 1e-16) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  g.setIndex(keep);
  for (let i = 0; i < n.count; i++) {
    a.fromBufferAttribute(n, i);
    if (a.lengthSq() < 1e-8 || !Number.isFinite(a.x)) a.set(0, 1, 0);
    a.normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
}

export function metres(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i);
    const vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i);
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      if (nx >= ny && nx >= nz) { uv[j * 2] = z; uv[j * 2 + 1] = y; }
      else if (ny >= nz) { uv[j * 2] = x; uv[j * 2 + 1] = z; }
      else { uv[j * 2] = x; uv[j * 2 + 1] = y; }
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

// Smooth curve through [at, value...] rows.
export function curveTable(rows) {
  return at => {
    let i = 0;
    while (i < rows.length - 2 && at > rows[i + 1][0]) i++;
    const a = rows[i], b = rows[i + 1], p = rows[i - 1] ?? a, q = rows[i + 2] ?? b;
    const span = b[0] - a[0], t = Math.max(0, Math.min(1, (at - a[0]) / span));
    const out = [];
    for (let k = 1; k < a.length; k++) {
      const ma = b[0] === p[0] ? 0 : (b[k] - p[k]) / (b[0] - p[0]) * span;
      const mb = q[0] === a[0] ? 0 : (q[k] - a[k]) / (q[0] - a[0]) * span;
      const t2 = t * t, t3 = t2 * t;
      out.push((2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * mb);
    }
    return out;
  };
}
