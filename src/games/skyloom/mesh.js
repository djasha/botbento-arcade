import * as T from "three";

export const V = (x, y, z) => new T.Vector3(x, y, z);
export const PI = Math.PI;
export const TAU = PI * 2;
export const mixColor = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
export const fromY = direction => new T.Quaternion().setFromUnitVectors(V(0, 1, 0), direction.clone().normalize());

// Parametric sheets are shared by the wings, ribbon tails and garden canopies.
export function sheet(n, m, surface, tint) {
  const p = [], c = [], indices = [];
  for (let j = 0; j <= m; j++) {
    for (let i = 0; i <= n; i++) {
      const u = i / n, v = j / m;
      const point = surface(u, v);
      p.push(point.x, point.y, point.z);
      if (tint) {
        const col = tint(u, v);
        c.push(col.r, col.g, col.b);
      }
      if (i < n && j < m) {
        const k = i + j * (n + 1);
        indices.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  if (tint) g.setAttribute("color", new T.Float32BufferAttribute(c, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Bake coloured parts into one indexed mesh per finish. There is no texture,
// skinning plug-in or environment map dependency in the exported model.
export class Sculpt {
  constructor() {
    this.parts = new Map();
    this.sphere = new T.SphereGeometry(1, 14, 9);
    this.cube = new T.BoxGeometry(1, 1, 1);
    this.jewel = new T.OctahedronGeometry(1);
    this.cylinder = new T.CylinderGeometry(1, 1, 1, 8);
  }
  add(geometry, color, at = V(0, 0, 0), scale = [1, 1, 1], rotation = [0, 0, 0], finish = "Lacquer") {
    if (!this.parts.has(finish)) this.parts.set(finish, { p: [], n: [], c: [], i: [] });
    const batch = this.parts.get(finish);
    const q = rotation.isQuaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...rotation));
    const matrix = new T.Matrix4().compose(at, q, V(...scale));
    const normal = new T.Matrix3().getNormalMatrix(matrix);
    const offset = batch.p.length / 3;
    const v = V(0, 0, 0), base = new T.Color(color);
    const {position: p, normal: n, color: c} = geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      batch.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(normal).normalize();
      batch.n.push(v.x, v.y, v.z);
      if (c) batch.c.push(c.getX(i) * base.r, c.getY(i) * base.g, c.getZ(i) * base.b);
      else batch.c.push(base.r, base.g, base.b);
    }
    if (geometry.index) for (const index of geometry.index.array) batch.i.push(index + offset);
    else for (let i = 0; i < p.count; i++) batch.i.push(i + offset);
  }
  ball(color, at, scale, rotation, finish) {
    this.add(this.sphere, color, at, scale, rotation, finish);
  }
  rod(color, a, b, radius, finish) {
    const direction = b.clone().sub(a);
    this.add(this.cylinder, color, a.clone().lerp(b, .5),
      [radius, direction.length(), radius], fromY(direction), finish);
  }
  thread(color, points, radius, finish = "Brass", sides = 5) {
    const curve = new T.CatmullRomCurve3(points);
    this.add(new T.TubeGeometry(curve, Math.max(7, points.length * 2), radius, sides, false),
      color, undefined, undefined, undefined, finish);
  }
  group(name, finishes) {
    const group = new T.Group();
    group.name = name;
    for (const [finish, {p, n, c, i}] of this.parts) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(n, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(c, 3));
      g.setIndex(i);
      const mesh = new T.Mesh(g, finishes[finish]);
      mesh.name = name + " · " + finish;
      group.add(mesh);
    }
    return group;
  }
}

export function disposeTree(root) {
  const materials = new Set(), geometries = new Set(), textures = new Set();
  root.traverse(obj => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach(m => materials.add(m));
      else materials.add(obj.material);
    }
  });
  for (const m of materials) {
    if (m.map) textures.add(m.map);
    for (const uniform of Object.values(m.uniforms || {})) {
      if (uniform.value?.isTexture) textures.add(uniform.value);
    }
    m.dispose();
  }
  for (const g of geometries) g.dispose();
  for (const t of textures) t.dispose();
}
