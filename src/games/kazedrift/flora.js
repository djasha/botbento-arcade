import * as T from "three";
import { random } from "./course.js";
import { Clay, raw } from "./shape.js";
import { leafTexture, toon } from "./toon.js";

// Trees are clouds of leaf cards. Each card borrows the normal of the round
// mass it belongs to, so a crown shades as two or three big painted shapes.
const SOLID = [0.56, 0.5]; // a covered spot on the leaf picture, for trunks
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function puff(k, rng, x, y, z, rx, ry, rz, cards, size, crown, { low = -0.45, shade = 0.72, up = 0 } = {}) {
  const u = new T.Vector3(), v = new T.Vector3(), n = new T.Vector3(), m = new T.Vector3();
  for (let i = 0; i < cards; i++) {
    const h = low + (1 - low) * ((i + 0.5) / cards), a = i * 2.39996 + rng() * 0.7, q = Math.sqrt(Math.max(0, 1 - h * h)), deep = 0.72 + rng() * 0.3;
    n.set(Math.cos(a) * q, h, Math.sin(a) * q);
    const px = x + n.x * rx * deep, py = y + n.y * ry * deep, pz = z + n.z * rz * deep;
    m.set((px - crown[0]) / crown[3], (py - crown[1]) / crown[4], (pz - crown[2]) / crown[3]).multiplyScalar(0.8).addScaledVector(n, 0.55);
    m.y += up;
    m.normalize();
    // The card faces outwards with some disorder.
    u.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(1.1).add(n).normalize();
    v.set(-u.z, 0.15 * (rng() - 0.5), u.x).normalize();
    const w = new T.Vector3().crossVectors(u, v).normalize(), turn = rng() * 6.283, c = Math.cos(turn) * size * (0.8 + rng() * 0.45), s = Math.sin(turn) * size * (0.8 + rng() * 0.45);
    const t = clamp((py - (crown[1] - crown[4])) / (crown[4] * 2), 0, 1), tone = shade + (1.04 - shade) * t + (rng() - 0.5) * 0.06, ink = [tone, tone, tone];
    const base = k.count;
    for (const [i2, j2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const e = (i2 * c - j2 * s) / 2, f = (i2 * s + j2 * c) / 2;
      k.vert(px + v.x * e + w.x * f, py + v.y * e + w.y * f, pz + v.z * e + w.z * f, m.x, m.y, m.z, (i2 + 1) / 2, (j2 + 1) / 2, ink);
    }
    k.tri(base, base + 1, base + 2); k.tri(base, base + 2, base + 3);
  }
}
const trunk = (k, points, r0, r1, colour) => { k.tex = SOLID; k.paint(colour).tube(points, t => r0 + (r1 - r0) * t, { sides: 6, caps: false, steps: points.length * 2 }); k.tex = null; };

const kinds = {
  pine(k, rng) {
    trunk(k, [[0, -1, 0], [0.16, 1.4, 0.06], [-0.18, 3, 0.1], [0.24, 4.8, -0.1], [0.05, 6.6, 0]], 0.25, 0.09, "#6b4a43");
    const pads = [[1.35, 2.9, 0.5, 1.5], [-1.5, 3.7, -0.3, 1.7], [1.25, 4.7, -0.8, 1.55], [-0.9, 5.3, 0.9, 1.4], [0.35, 6.3, 0.1, 1.7], [-0.2, 7.2, -0.1, 1.1]];
    for (const [x, y, z, r] of pads) {
      trunk(k, [[0, y - 0.9, 0], [x * 0.6, y - 0.4, z * 0.6], [x, y - 0.1, z]], 0.08, 0.04, "#6b4a43");
      puff(k, rng, x, y, z, r, r * 0.42, r, 17, 1.15, [x * 0.5, y - 0.35, z * 0.5, r * 1.5, 0.9], { low: -0.25, shade: 0.66, up: 0.25 });
    }
  },
  broad(k, rng) {
    trunk(k, [[0, -1, 0], [0.1, 1.2, 0], [-0.05, 2.6, 0.1], [0.1, 4, 0]], 0.27, 0.14, "#6e5348");
    trunk(k, [[0, 1.8, 0], [0.8, 2.8, 0.3], [1.4, 3.6, 0.4]], 0.11, 0.06, "#6e5348");
    trunk(k, [[0, 2, 0], [-0.8, 3, -0.3], [-1.3, 3.8, -0.5]], 0.11, 0.06, "#6e5348");
    for (const [x, y, z, r] of [[0, 5.5, 0, 1.75], [1.5, 4.3, 0.5, 1.45], [-1.5, 4.4, -0.4, 1.5], [0.2, 4.2, 1.45, 1.4], [-0.3, 4.1, -1.5, 1.4], [0.8, 5.2, -0.9, 1.3], [-0.9, 5.3, 0.9, 1.25]])
      puff(k, rng, x, y, z, r, r * 0.86, r, 15, 1.3, [0, 4.5, 0, 2.7, 2.2], { shade: 0.64 });
  },
  cedar(k, rng) {
    trunk(k, [[0, -1, 0], [0, 4, 0], [0.05, 10.5, 0]], 0.26, 0.05, "#54413f");
    for (let i = 0; i < 9; i++) { const t = i / 8, r = 1.95 * (1 - t * 0.86); puff(k, rng, (rng() - 0.5) * 0.25, 2.1 + t * 8.6, (rng() - 0.5) * 0.25, r, 0.9 - t * 0.2, r, 19 - i, 1.7 - t * 0.6, [0, 5.4 + t * 2, 0, 2.3, 5.6], { low: -0.2, shade: 0.6 }); }
  },
  // Three big masses for the far hillside. Scaled tall it reads as a cedar.
  far(k, rng) {
    trunk(k, [[0, -1, 0], [0, 3.2, 0]], 0.2, 0.14, "#64504f");
    for (const [x, y, z, r] of [[0, 5.2, 0, 1.9], [1, 3.9, 0.4, 1.7], [-1, 3.8, -0.4, 1.7]]) puff(k, rng, x, y, z, r, r, r, 8, 2.6, [0, 4.3, 0, 2.5, 2.5], { shade: 0.66 });
  },
  bush(k, rng) {
    for (const [x, y, z, r] of [[0, 0.5, 0, 0.72], [0.62, 0.36, 0.2, 0.52], [-0.6, 0.38, -0.12, 0.55]]) puff(k, rng, x, y, z, r, r * 0.82, r, 11, 0.62, [0, 0.3, 0, 1, 0.8], { low: -0.2, shade: 0.68, up: 0.2 });
  },
};

function plantGeometry(kind, mood) {
  const k = new Clay(), rng = random(kind.length * 91 + kind.charCodeAt(0));
  kinds[kind](k, rng);
  if (kind === "bush") {
    // Hydrangea heads: small domes of petals.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.2 + 0.62 * Math.sqrt(i / 9), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.8, y = 1.02 - r * 0.5;
      k.tex = SOLID;
      const c = raw(mood.leaves.bloom).map((v, j) => v * (0.94 + 0.1 * ((i + j) % 2)));
      k.paint(c).ball(x, y, z, 0.135, 0.125, 0.135, { sides: 7, rows: 5 });
      k.tex = null;
    }
  }
  return k.geometry({ uv: true });
}

function tuftGeometry() {
  const k = new Clay(), rng = random(77);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + rng(), r = 0.05 + rng() * 0.17, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.26 + rng() * 0.26, w = 0.026 + rng() * 0.014, t = rng() * 3.14, lean = 0.1 + rng() * 0.14;
    const c = Math.cos(t) * w, s = Math.sin(t) * w, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean, b = k.count;
    const at = (q, side, tone) => k.vert(x + c * side * (1 - q * 0.55) + lx * q * q, h * q, z + s * side * (1 - q * 0.55) + lz * q * q, 0, 1, 0, 0, 0, [tone, tone, tone]);
    at(0, -1, 0.72); at(0, 1, 0.72); at(0.55, -1, 0.95); at(0.55, 1, 0.95); at(1, 0, 1.18);
    k.tri(b, b + 1, b + 2); k.tri(b + 1, b + 3, b + 2); k.tri(b + 2, b + 3, b + 4);
  }
  return k.geometry();
}

/** Instances in order of distance along the road, with a window that follows the riders. */
function belt(name, geometry, material, list, capacity, { ahead, behind, cast, depth } = {}) {
  list.sort((a, b) => a[0] - b[0]);
  const n = list.length, along = new Float32Array(n), matrices = new Float32Array(n * 16), colours = new Float32Array(n * 3);
  const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), s = new T.Vector3(), e = new T.Euler();
  list.forEach(([d, x, y, z, yaw, sx, sy, tint, lean = 0], i) => {
    along[i] = d;
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(lean, yaw, 0, "YXZ")), s.set(sx, sy, sx)).toArray(matrices, i * 16);
    colours.set(tint, i * 3);
  });
  const mesh = new T.InstancedMesh(geometry, material, Math.min(n, capacity) || 1);
  mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.castShadow = !!cast;
  if (depth) mesh.customDepthMaterial = depth;
  mesh.count = 0;
  let first = -1, last = -1;
  const find = d => { let a = 0, b = n; while (a < b) { const c = (a + b) >> 1; if (along[c] < d) a = c + 1; else b = c; } return a; };
  return {
    mesh, total: n,
    /** Show what stands between two distances. Copies only when that set changes. */
    show(from, to) {
      const a = find(from - behind), b = Math.min(find(to + ahead), a + mesh.instanceMatrix.count);
      if (a === first && b === last) return;
      first = a; last = b;
      const am = mesh.instanceMatrix.array, ac = mesh.instanceColor.array;
      for (let i = a * 16, j = 0; i < b * 16; i++, j++) am[j] = matrices[i];
      for (let i = a * 3, j = 0; i < b * 3; i++, j++) ac[j] = colours[i];
      mesh.count = b - a;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
  };
}

/** Plant one course. `dense` is 0…1 and follows the quality setting. */
export function createFlora({ track, land, mood, shared, dense = 1, reach = 640, keep = () => true }) {
  const rng = random(track.seed + 41), s = {}, g = { h: 0, side: 0, away: 0, d: 0, y: 0 };
  const near = { pine: [], broad: [], cedar: [] }, far = [], bushes = [], tufts = [];
  const shadeOf = (pair, t) => { const a = raw(pair[0]), b = raw(pair[1]); return a.map((v, i) => (v + (b[i] - v) * t) * (0.94 + rng() * 0.14)); };
  const plant = (d, side, tall = 1) => {
    track.sample(d, side, s);
    const x = s.x, z = s.z;
    land.ground(x, z, g);
    if (g.h < 1.6 || g.away < 8.4 || Math.abs(g.away - Math.abs(side)) > 9 || !keep(x, z, d, side)) return;
    const grove = land.noise(x * 0.016 + 40, z * 0.016), pick = rng();
    const kind = g.h < 9 || side > 0 ? (pick < 0.68 ? "pine" : "broad") : grove > 0.56 ? (pick < 0.8 ? "cedar" : "broad") : pick < 0.62 ? "broad" : pick < 0.84 ? "pine" : "cedar";
    const size = (0.78 + rng() * 0.5) * tall, yaw = rng() * 6.283, tint = shadeOf(mood.leaves[kind], rng());
    near[kind].push([d, x, g.h - 0.15, z, yaw, size, size * (0.92 + rng() * 0.2), tint, (rng() - 0.5) * 0.1]);
    const wide = kind === "cedar" ? size * 0.86 : kind === "pine" ? size * 1.12 : size * 1.12, high = kind === "cedar" ? size * 1.62 : kind === "pine" ? size * 1.08 : size;
    far.push([d, x, g.h - 0.3, z, yaw, wide, high, tint]);
  };
  for (let d = -46; d < track.size - 30; d += 2.5) {
    const wood = land.noise(d * 0.013 + 11, 3.3), open = land.noise(d * 0.021 + 60, 8.8);
    // The hill side: a loose front row, then the wood proper.
    if (rng() < 0.3 + wood * 0.35) plant(d, -(9.2 + rng() * 5), 0.82);
    for (let i = 0; i < 4; i++) if (rng() < 0.45 + wood * 0.5) plant(d + rng() * 2.5, -(14 + rng() * 26 + i * 15), 1.08);
    if (rng() < 0.5) plant(d, -(70 + rng() * 60), 1.25);
    // The sea side: kept open, with trees down the slope and a few by the rail.
    if (open > 0.62 && rng() < 0.34) plant(d, 9.5 + rng() * 5, 0.74);
    for (let i = 0; i < 2; i++) if (rng() < 0.2 + 0.42 * (1 - open)) plant(d, 19 + rng() * 22 + i * 24, 0.95);
  }
  for (let d = -40; d < track.size - 40; d += 1.3) {
    const bed = land.noise(d * 0.03 + 90, 1.7);
    for (const side of [-1, 1]) {
      if (rng() > (side < 0 ? 0.1 + 0.55 * (bed > 0.52) : 0.05 + 0.4 * (bed < 0.36))) continue;
      const o = side * (side < 0 ? (land.wall(d) ? 7 : 6.9) + rng() * 1.9 : 6.7 + rng() * 1.5);
      track.sample(d, o, s);
      if (!keep(s.x, s.z, d, o)) continue;
      const size = 0.72 + rng() * 0.55;
      bushes.push([d, s.x, land.profile(o, s.y, d, s.x, s.z) - 0.1, s.z, rng() * 6.28, size, size * (0.85 + rng() * 0.3), shadeOf(mood.leaves.bush, rng())]);
    }
  }
  const per = Math.round(15 * dense);
  for (let d = -30; d < track.size - 40; d += 1) for (let i = 0; i < per; i++) for (const side of [-1, 1]) {
    const o = side * (5.45 + rng() ** 1.7 * (side < 0 ? 8.2 : 6.4)), at = d + rng();
    if (side < 0 && -o < 6.5 && land.wall(at)) continue;
    track.sample(at, o, s);
    const y = land.profile(o, s.y, at, s.x, s.z);
    if (y < 2.4) continue;
    const size = 0.75 + rng() * 0.75, c = land.colour(s.x, y, s.z, 1, 99), k = 1.02 + rng() * 0.22;
    tufts.push([at, s.x, y - 0.03, s.z, rng() * 6.28, size, size * (0.8 + rng() * 0.5), [c[0] * k, c[1] * k, c[2] * k * 0.96]]);
  }

  const leaf = leafTexture(), lit = mood.lamps > 0;
  const tree = toon(shared, { leaf, side: T.DoubleSide, sway: 0.021, lit, name: "leaves" });
  const grass = toon(shared, { side: T.DoubleSide, sway: 0.62, rim: 0, lit, name: "grass" });
  const depth = new T.MeshDepthMaterial({ alphaMap: leaf, alphaTest: 0.42, side: T.DoubleSide });
  const geometries = {}, belts = {};
  for (const kind of ["pine", "broad", "cedar"]) belts[kind] = belt("Trees: " + kind, (geometries[kind] = plantGeometry(kind, mood)), tree, near[kind], 260, { ahead: 112, behind: 16, cast: true, depth });
  belts.far = belt("Trees: far", (geometries.far = plantGeometry("far", mood)), tree, far, 2600, { ahead: reach, behind: 0 });
  belts.bush = belt("Hydrangeas", (geometries.bush = plantGeometry("bush", mood)), tree, bushes, 420, { ahead: 190, behind: 10 });
  belts.tuft = belt("Grass", (geometries.tuft = tuftGeometry()), grass, tufts, Math.round(4200 * dense) + 200, { ahead: 62, behind: 7 });
  belts.tuft.mesh.receiveShadow = true;
  const group = new T.Group();
  group.name = "Planting";
  for (const b of Object.values(belts)) group.add(b.mesh);
  belts.tuft.mesh.layers.set(1);
  return {
    group, belts,
    /** Riders between `from` and `to` metres. Far trees start where the detailed ones stop. */
    show(from, to) {
      for (const k of ["pine", "broad", "cedar", "bush", "tuft"]) belts[k].show(from, to);
      belts.far.show(to + 112, to);
    },
    dispose() { Object.values(geometries).forEach(q => q.dispose()); for (const b of Object.values(belts)) b.mesh.dispose(); tree.dispose(); grass.dispose(); depth.dispose(); leaf.dispose(); },
  };
}
export { belt };
