import * as T from "three";
import { group, mesh } from "./assets.js";

// A cherry tree in full bloom. The canopy is a heap of soft lobed clouds whose
// normals lean away from the heart of the tree, so many puffs shade as one
// smooth crown. All of its light is painted: cream where the moon lands, blush
// through the middle, rose in the folds and lantern amber on the undersides.
// Every tree joins the backdrop's single draw.
const petal = new T.Color(0xfff3e6),
  blush = new T.Color(0xff9cc0),
  rose = new T.Color(0xb8387c),
  amber = new T.Color(0xff8a3c),
  bark = new T.Color(0x4a2836),
  tint = new T.Color(),
  center = new T.Color(),
  glow = new T.Vector3(),
  view = new T.Vector3(),
  spot = new T.Vector3(),
  out = new T.Vector3();
const smooth = (a, b, v) => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const FLAT = 0.84;
// [x, y, z, radius] around the crown's heart: a skirt, a waist, a cap and
// loose sprays that soften the outline and hang below.
function crown(turn) {
  const puffs = [[0, 0.1, 0, 1.12]];
  for (const [n, y, reach, r, twist] of [[11, -0.4, 1.46, 0.47, 0], [11, 0.06, 1.42, 0.5, 0.3], [9, 0.5, 1.08, 0.5, 0.7], [6, 0.86, 0.62, 0.48, 0.2], [1, 1.08, 0, 0.5, 0]])
    for (let i = 0; i < n; i++) {
      const a = turn + twist + (i / n) * Math.PI * 2 + 0.23 * Math.sin(i * 5.1);
      const k = 1 + 0.15 * Math.sin(i * 2.4 + y * 9 + turn);
      puffs.push([Math.sin(a) * reach * k * 1.14, y + 0.15 * Math.sin(i * 3.7), Math.cos(a) * reach * k * 0.92, r * (0.9 + 0.2 * Math.sin(i * 4.3 + 1))]);
    }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4 + turn, low = i % 3 === 0;
    const reach = low ? 1.62 : 1.98 - (i % 4) * 0.16;
    puffs.push([Math.sin(a) * reach, low ? -0.7 : -0.22 + (i % 5) * 0.3, Math.cos(a) * reach * 0.82, 0.25 + (i % 3) * 0.06]);
  }
  return puffs;
}
/** How far a point is outside every other cloud. Negative means buried. */
function clearance(puffs, self, x, y, z) {
  let near = 9;
  for (let i = 0; i < puffs.length; i++) {
    if (i === self) continue;
    const [a, b, c, r] = puffs[i];
    near = Math.min(near, Math.hypot(x - a, (y - b) / FLAT, z - c) - r);
  }
  return near;
}

function cloud(parent, puffs, self, turn, buds) {
  const [x, y, z, r] = puffs[self], seed = self * 1.9 + turn;
  const small = r < 0.4;
  const geo = new T.SphereGeometry(1, small ? 8 : 12, small ? 6 : 8);
  const { position, normal } = geo.attributes;
  const paint = new Float32Array(position.count * 3), open = [], sight = [];
  for (let i = 0; i < position.count; i++) {
    out.fromBufferAttribute(position, i);
    // Low waves in space, not in angle, so the seam and the poles stay closed.
    const lobes = 1 + 0.09 * Math.sin(out.x * 5.2 + seed) * Math.cos(out.z * 4.6 - seed) + 0.06 * Math.sin(out.y * 5.8 + seed * 2);
    spot.copy(out).multiplyScalar(r * lobes);
    spot.y *= FLAT;
    position.setXYZ(i, spot.x, spot.y, spot.z);
    spot.set(spot.x + x, spot.y + y, spot.z + z);
    const free = (open[i] = clearance(puffs, self, spot.x, spot.y, spot.z));
    const { y: up } = out;
    sight[i] = out.dot(view);
    // Cream on the shoulders, rose where two clouds meet, amber from below.
    const light = 0.5 * smooth(-0.75, 0.9, up) + 0.3 * smooth(-0.9, 1.3, spot.y) + 0.2 * smooth(-0.2, 0.9, out.z);
    const fold = smooth(-0.03, 0.26, free);
    tint.copy(rose).lerp(blush, smooth(0.1, 0.5, light) * (0.3 + 0.7 * fold)).lerp(petal, 0.92 * smooth(0.55, 0.93, light) * fold);
    const lit = 0.8 * (out.x * glow.x + out.z * glow.z) - 0.5 * up;
    tint.lerp(amber, 0.72 * smooth(0.18, 0.88, lit) * smooth(1.1, -0.4, spot.y) * (0.25 + 0.75 * fold));
    tint.toArray(paint, i * 3);
    if (buds && free > 0.09 && up > -0.2 && (i * 7 + self * 5) % 5 === 0 && sight[i] > 0) buds.push([spot.clone(), out.clone(), i + self]);
    spot.set(spot.x / 2, spot.y / 1.35 + 0.1, spot.z / 1.7).normalize();
    out.multiplyScalar(0.72).addScaledVector(spot, 0.45).normalize();
    normal.setXYZ(i, out.x, out.y, out.z);
  }
  // The camera always looks down from the front. Nothing inside the heap, or
  // on the far side of it, is ever seen, so none of it is drawn.
  const seen = [], index = geo.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    if (Math.max(open[a], open[b], open[c]) > -0.04 && Math.max(sight[a], sight[b], sight[c]) > -0.45) seen.push(a, b, c);
  }
  if (!seen.length) return geo.dispose();
  // Keep only the vertices those faces use.
  const kept = [...new Set(seen)], where = new Map(kept.map((v, i) => [v, i]));
  for (const [name, list] of [["position", position.array], ["normal", normal.array], ["uv", geo.attributes.uv.array]]) {
    const n = name === "uv" ? 2 : 3;
    geo.setAttribute(name, new T.Float32BufferAttribute(kept.flatMap((v) => [...list.subarray(v * n, v * n + n)]), n));
  }
  geo.setIndex(seen.map((v) => where.get(v)));
  geo.setAttribute("color", new T.Float32BufferAttribute(kept.flatMap((v) => [...paint.subarray(v * 3, v * 3 + 3)]), 3));
  mesh(parent, geo, 0xffffff, x, y, z);
}

/** Open five-petal blossoms scattered over the crown, in one geometry. */
function blossoms(parent, buds) {
  const place = [], face = [], paint = [], index = [];
  const across = new T.Vector3(), along = new T.Vector3();
  for (const [at, normal, n] of buds) {
    across.set(normal.z, 0, -normal.x + 0.01).normalize();
    along.crossVectors(normal, across);
    const size = 0.09 + (n % 3) * 0.022, pale = n % 4;
    const put = (r, a, lift, color) => {
      spot.copy(at).addScaledVector(normal, lift).addScaledVector(across, Math.sin(a) * r).addScaledVector(along, Math.cos(a) * r);
      place.push(spot.x, spot.y, spot.z);
      face.push(normal.x, normal.y, normal.z);
      paint.push(color.r, color.g, color.b);
      return place.length / 3 - 1;
    };
    tint.copy(petal).lerp(blush, pale * 0.13);
    center.copy(tint).lerp(rose, 0.42);
    for (let j = 0; j < 5; j++) {
      const a = n + j * 1.2566;
      const heart = put(0, 0, 0.02, center),
        left = put(size * 0.78, a - 0.5, 0.05, tint),
        tip = put(size, a, 0.035, tint),
        right = put(size * 0.78, a + 0.5, 0.05, tint);
      index.push(heart, right, tip, heart, tip, left);
    }
  }
  const geo = new T.BufferGeometry();
  for (const [name, list] of [["position", place], ["normal", face], ["color", paint]]) geo.setAttribute(name, new T.Float32BufferAttribute(list, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((place.length / 3) * 2), 2));
  geo.setIndex(index);
  mesh(parent, geo, 0xffffff, 0, 0, 0);
}

/** A curved limb that tapers, warm on the side the lanterns light. */
function limb(parent, points, from, to) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const rings = points.length * 3, sides = 7;
  const geo = new T.TubeGeometry(path, rings, 1, sides);
  const { position, normal } = geo.attributes;
  const paint = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const u = Math.floor(i / (sides + 1)) / rings;
    path.getPointAt(u, spot);
    const r = from + (to - from) * Math.sqrt(u);
    out.fromBufferAttribute(position, i).sub(spot).multiplyScalar(r).add(spot);
    position.setXYZ(i, out.x, out.y, out.z);
    tint.copy(bark).lerp(amber, 0.3 * smooth(0.2, 0.9, normal.getZ(i)) + 0.1 * Math.max(0, -normal.getY(i)));
    tint.toArray(paint, i * 3);
  }
  geo.setAttribute("color", new T.BufferAttribute(paint, 3));
  mesh(parent, geo, 0xffffff, 0, 0, 0);
}

/** `turn` gives each tree its own lean and bloom. */
export function sakura(parent, x, z, turn) {
  const g = group(parent, x, -0.88, z);
  g.rotation.y = turn * 1.3;
  view.set(0, 0.74, 0.67).applyAxisAngle(T.Object3D.DEFAULT_UP, -g.rotation.y);
  // The lanterns hang between the trees and the kitchen.
  glow.set(-Math.sign(x), 0, -0.25).normalize().applyAxisAngle(T.Object3D.DEFAULT_UP, -g.rotation.y);
  // Roots flare, the trunk sways twice, and three arms hold up the crown.
  const wood = group(g);
  wood.scale.y = 1.14;
  limb(wood, [[0.1, 0, 0.06], [0.3, 0.8, 0.04], [0.04, 1.7, 0.16], [-0.22, 2.4, 0.04], [-0.08, 3.3, 0]], 0.33, 0.12);
  limb(wood, [[-0.03, 1.72, 0.14], [0.46, 2.2, 0.42], [1.08, 2.5, 0.56], [1.36, 3, 0.5]], 0.17, 0.06);
  limb(wood, [[-0.14, 2.05, 0.1], [-0.64, 2.36, 0.4], [-1.24, 2.56, 0.4], [-1.46, 3.05, 0.2]], 0.15, 0.06);
  limb(wood, [[-0.18, 2.3, 0], [-0.1, 2.6, -0.45], [0.2, 3, -0.9]], 0.12, 0.05);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.5;
    limb(wood, [[0.1, 0.24, 0.06], [0.1 + Math.sin(a) * 0.3, 0.08, 0.06 + Math.cos(a) * 0.3], [0.1 + Math.sin(a) * 0.52, -0.04, 0.06 + Math.cos(a) * 0.52]], 0.13, 0.05);
  }
  const bloom = group(g, 0, 4.05, 0),
    puffs = crown(turn),
    buds = [];
  puffs.forEach((_, i) => cloud(bloom, puffs, i, turn, buds));
  blossoms(bloom, buds);
}
