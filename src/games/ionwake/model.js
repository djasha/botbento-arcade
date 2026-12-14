// Ionwake "Saltskimmer 27": an original twin-boom antigravity racing glider.
// Procedural Three.js r187 geometry only. Forward -Z, up +Y, rear +Z.
// One merged, non-indexed geometry per finish (6 draw calls).
import * as THREE from "three";

const PI = Math.PI;
const IVORY = 0xefe6d2;
const IVORY_WARM = 0xe0d3b8;
const DARK = 0x1a1f27;
const GUN = 0x3b434e;
const WHITE = 0xffffff;

// Section keys: [z, halfWidth, halfHeight, centreY]
const HULL = [
  [-3.2, 0.02, 0.015, 0.36], [-2.8, 0.13, 0.06, 0.37], [-2.1, 0.27, 0.12, 0.39],
  [-1.2, 0.4, 0.18, 0.42], [-0.2, 0.47, 0.23, 0.45], [0.8, 0.43, 0.22, 0.47],
  [1.6, 0.28, 0.16, 0.49], [2.0, 0.19, 0.13, 0.5],
];
const BOOM = [
  [-1.9, 0.03, 0.03, 0.34], [-1.5, 0.14, 0.11, 0.35], [-0.6, 0.27, 0.21, 0.37],
  [0.6, 0.31, 0.26, 0.4], [1.6, 0.3, 0.26, 0.42], [2.35, 0.27, 0.25, 0.42],
];
const CANOPY = [
  [-1.75, 0.05, 0.03, 0.5], [-1.3, 0.2, 0.15, 0.54], [-0.6, 0.27, 0.25, 0.57],
  [0.1, 0.25, 0.23, 0.6], [0.75, 0.09, 0.07, 0.62],
];
const BOOM_X = 1.9;
const BELL_Y = 0.42;
const BELL_Z = 2.3;

function section(keys, t) {
  const u = Math.min(Math.max(t, 0), 1) * (keys.length - 1);
  const i = Math.min(Math.floor(u), keys.length - 2);
  const f = u - i;
  const k = (n) => keys[Math.min(Math.max(n, 0), keys.length - 1)];
  const [a, b, c, d] = [k(i - 1), k(i), k(i + 1), k(i + 2)];
  return b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * f
    + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f
    + (3 * b[n] - 3 * c[n] + d[n] - a[n]) * f * f * f));
}

// Superellipse loft along Z with a flattened belly. Partial ranges give
// livery shells and panel seams that follow the parent surface exactly.
function loft(keys, { rings = 22, segs = 24, t0 = 0, t1 = 1, a0 = 0, a1 = 2 * PI, grow = 0, belly = 0.6, e = 2.6, caps = false } = {}) {
  const full = a1 - a0 >= 2 * PI - 1e-6;
  const cols = full ? segs : segs + 1;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= rings; i++) {
    const [z, hw, hh, y] = section(keys, t0 + ((t1 - t0) * i) / rings);
    for (let j = 0; j < cols; j++) {
      const a = a0 + ((a1 - a0) * j) / segs;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const px = Math.sign(c) * Math.abs(c) ** (2 / e) * (hw + grow);
      const py = Math.sign(s) * Math.abs(s) ** (2 / e) * (hh + grow) * (s < 0 ? belly : 1);
      pos.push(px, y + py, z);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * cols + j;
      const b = i * cols + ((j + 1) % cols);
      idx.push(a, b, a + cols, b, b + cols, a + cols);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (!caps || !full) return [g];
  const cap = (ring, front) => {
    const o = ring * cols * 3;
    const p = [0, 0, 0];
    for (let j = 0; j < cols; j++) for (let n = 0; n < 3; n++) p[n] += pos[o + j * 3 + n] / cols;
    const v = [];
    for (let j = 0; j < cols; j++) {
      const q = ((j + 1) % cols) * 3;
      const r1 = [pos[o + j * 3], pos[o + j * 3 + 1], pos[o + j * 3 + 2]];
      const r2 = [pos[o + q], pos[o + q + 1], pos[o + q + 2]];
      v.push(...p, ...(front ? r2 : r1), ...(front ? r1 : r2));
    }
    const c = new THREE.BufferGeometry();
    c.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    c.computeVertexNormals();
    return c;
  };
  return [g, cap(0, true), cap(rings, false)];
}

function extrude(pts, thick, bevel) {
  const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
  return new THREE.ExtrudeGeometry(shape, { depth: thick, steps: 1, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
}
// Horizontal plate from an [x, z] outline; top face at yTop.
function plate(pts, yTop, thick, bevel = 0.012) {
  return extrude(pts, thick - bevel * 2, bevel).rotateX(PI / 2).translate(0, yTop - bevel, 0);
}
// Vertical fin from a [z, y] outline, centred on x = 0.
function fin(pts, thick, bevel = 0.01) {
  return extrude(pts, thick - bevel * 2, bevel).rotateY(-PI / 2).translate(thick / 2 - bevel, 0, 0);
}

class Batches {
  constructor() { this.data = {}; }
  add(name, geoms, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], color = WHITE, mirror = false } = {}) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
    const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
    const d = (this.data[name] ??= { pos: [], nor: [], col: [] });
    const c = new THREE.Color(color);
    for (const src of [].concat(geoms)) {
      for (const mat of mirror ? [m, flip.clone().multiply(m)] : [m]) {
        const g = (src.index ? src.toNonIndexed() : src.clone()).applyMatrix4(mat);
        const P = g.getAttribute("position").array;
        const N = g.getAttribute("normal").array;
        const swap = mat.determinant() < 0;
        for (let t = 0; t < P.length; t += 9) {
          for (const k of swap ? [0, 2, 1] : [0, 1, 2]) {
            const o = t + k * 3;
            d.pos.push(P[o], P[o + 1], P[o + 2]);
            d.nor.push(N[o], N[o + 1], N[o + 2]);
            d.col.push(c.r, c.g, c.b);
          }
        }
        g.dispose();
      }
      src.dispose();
    }
  }
}

function bell() {
  const prof = [[0.24, 0], [0.3, 0.18], [0.4, 0.5], [0.44, 0.62], [0.44, 0.86], [0.41, 0.9], [0.36, 0.9], [0.33, 0.6], [0.22, 0.3], [0.1, 0.28]];
  return new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 32).rotateX(PI / 2);
}

// "27" as slightly uneven brush strokes: [u0, v0, u1, v1] in a 1 x 1.6 cell.
const STROKES = [
  [0.02, 1.56, 1.0, 1.62], [1.0, 1.62, 0.96, 0.92], [0.96, 0.92, 0.0, 0.03], [0.0, 0.03, 1.04, 0.0],
  [1.38, 1.6, 2.4, 1.56], [2.4, 1.56, 1.72, -0.02], [1.66, 0.84, 2.3, 0.8],
];

export function createAsset(accent = "#ff4827") {
  const b = new Batches();
  const X = BOOM_X;

  // Central hull, canopy, spine
  b.add("ivory", loft(HULL, { rings: 34, segs: 28, caps: true }), { color: IVORY });
  b.add("accent", loft(HULL, { rings: 6, segs: 28, t1: 0.13, grow: 0.006 }));
  b.add("accent", loft(HULL, { rings: 26, segs: 6, t0: 0.13, t1: 0.96, a0: 0.6 * PI, a1: 0.93 * PI, grow: 0.006 }));
  b.add("accent", loft(HULL, { rings: 10, segs: 3, t0: 0.5, t1: 0.9, a0: 0.12 * PI, a1: 0.22 * PI, grow: 0.006 }));
  for (const t of [0.3, 0.52, 0.74]) b.add("dark", loft(HULL, { rings: 1, segs: 28, t0: t, t1: t + 0.004, grow: 0.004 }), { color: DARK });
  b.add("canopy", loft(CANOPY, { rings: 18, segs: 20, belly: 1, e: 2.2, caps: true }));
  b.add("dark", loft(CANOPY, { rings: 1, segs: 20, t0: 0.5, t1: 0.52, belly: 1, e: 2.2, grow: 0.008 }), { color: DARK });
  b.add("ivory", fin([[0.5, 0.66], [1.95, 0.58], [1.95, 0.74], [0.95, 0.9]], 0.06), { color: IVORY_WARM });
  b.add("dark", new THREE.BoxGeometry(0.3, 0.08, 2.4), { p: [0, 0.3, -0.4], color: DARK });
  for (let i = 0; i < 5; i++) b.add("dark", new THREE.BoxGeometry(0.2, 0.03, 0.045), { p: [0.2, 0.655 - i * 0.012, 1.0 + i * 0.13], r: [0, 0, -0.5], color: GUN, mirror: true });

  // Twin booms
  b.add("ivory", loft(BOOM, { rings: 24, segs: 22, caps: true }), { p: [X, 0, 0], color: IVORY, mirror: true });
  b.add("accent", loft(BOOM, { rings: 5, segs: 22, t1: 0.16, grow: 0.005 }), { p: [X, 0, 0], mirror: true });
  b.add("accent", loft(BOOM, { rings: 16, segs: 4, t0: 0.16, t1: 0.92, a0: -0.12 * PI, a1: 0.2 * PI, grow: 0.005 }), { p: [X, 0, 0], mirror: true });
  for (const t of [0.36, 0.7]) b.add("dark", loft(BOOM, { rings: 1, segs: 22, t0: t, t1: t + 0.006, grow: 0.004 }), { p: [X, 0, 0], color: DARK, mirror: true });
  for (let i = 0; i < 8; i++) b.add("dark", new THREE.BoxGeometry(0.34, 0.035, 0.05), { p: [X, 0.655, 0.35 + i * 0.16], color: i % 3 ? GUN : DARK, mirror: true });
  b.add("dark", new THREE.BoxGeometry(0.22, 0.1, 2.3), { p: [X, 0.2, 0.4], color: DARK, mirror: true });
  b.add("glow", new THREE.BoxGeometry(0.08, 0.02, 1.9), { p: [X, 0.145, 0.4], mirror: true });

  // Wings, canards, tip vanes
  b.add("ivory", plate([[0.3, -0.9], [1.65, 0.1], [1.65, 1.7], [0.3, 1.3]], 0.45, 0.07), { color: IVORY, mirror: true });
  // Recessed wing roots, cooling slots and an articulated trailing edge.
  b.add("dark", plate([[.35,-.84],[.54,-.66],[.54,1.24],[.35,1.22]], .455, .036, .004), {color:GUN,mirror:true});
  b.add("dark", plate([[.35,1.27],[1.71,1.58],[1.65,1.73],[.35,1.42]], .461, .091, .006), {color:DARK,mirror:true});
  b.add("accent",plate([[.52,1.32],[1.36,1.52],[1.31,1.56],[.53,1.38]], .466, .016,.003),{mirror:true});
  for(let i=0;i<7;i++){
    b.add("dark", new THREE.BoxGeometry(.065,.014,.022),{p:[.5,.46,.12+i*.13],color:DARK,mirror:true});
    b.add("metal", new THREE.BoxGeometry(.028,.016,.022),{p:[1.51-i*.138,.46,1.46-i*.032],mirror:true});
  }
  b.add("accent", plate([[0.36, -0.78], [1.6, 0.14], [1.6, 0.36], [0.36, -0.56]], 0.458, 0.012, 0.003), { mirror: true });
  b.add("ivory", plate([[0.15, -2.35], [0.95, -1.75], [0.95, -1.55], [0.2, -1.9]], 0.4, 0.04, 0.01), { color: IVORY_WARM, mirror: true });
  b.add("ivory", plate([[2.08, 0.5], [2.39, 1.3], [2.39, 1.72], [2.08, 1.6]], 0.42, 0.04, 0.01), { color: IVORY, mirror: true });
  b.add("accent", plate([[2.3, 1.1], [2.4, 1.32], [2.4, 1.74], [2.3, 1.7]], 0.426, 0.052, 0.004), { mirror: true });

  // Canted tail fins with layered vanes
  const finAt = { p: [X, 0.6, 0], r: [0, 0, -0.2], mirror: true };
  b.add("ivory", fin([[0.7, 0], [2.3, 0], [2.85, 0.76], [2.45, 0.76]], 0.05), { ...finAt, color: IVORY });
  b.add("accent", fin([[1.75, 0.45], [2.6, 0.45], [2.87, 0.78], [2.43, 0.78]], 0.066, 0.004), finAt);
  for (let i = 0; i < 3; i++) {
    b.add(i === 2 ? "ivory" : "dark", plate([[0.25, 1.55], [1.62, 1.75], [1.62, 2.1], [0.25, 1.9]], 0.34 + i * 0.1, 0.025, 0.006), { color: i === 2 ? IVORY_WARM : GUN, mirror: true });
    b.add("dark", plate([[0.03, 0], [0.3, 0.1], [0.3, 0.38], [0.03, 0.3]], 0, 0.02, 0.005), { p: [X + 0.1, 0.8 + i * 0.13, 1.55 + i * 0.32], r: [0, 0, -0.2], color: GUN, mirror: true });
  }

  // Engine bells: two mains on the booms, one half-scale on the hull tail
  const engines = [[X, BELL_Y, BELL_Z, 1], [-X, BELL_Y, BELL_Z, 1], [0, 0.5, 1.95, 0.5]];
  const exhaust = [];
  for (const [x, y, z, k] of engines) {
    const at = (dz, extra = {}) => ({ p: [x, y, z + dz * k], s: [k, k, k], ...extra });
    b.add("metal", bell(), at(0));
    for (const [dz, r] of [[0.2, 0.325], [0.34, 0.37], [0.48, 0.412]]) b.add("dark", new THREE.TorusGeometry(r, 0.022, 6, 28), at(dz, { color: GUN }));
    b.add("accent", new THREE.TorusGeometry(0.452, 0.016, 6, 28), at(0.74));
    b.add("glow", new THREE.CircleGeometry(0.31, 24), at(0.46));
    b.add("dark",new THREE.TorusGeometry(.37,.039,7,32),at(.904,{color:DARK}));
    b.add("glow",new THREE.TorusGeometry(.35,.012,6,32),at(.925));
    b.add("dark",new THREE.TorusGeometry(.26,.037,7,32),at(.713,{color:GUN}));
    b.add("glow",new THREE.TorusGeometry(.235,.02,6,32),at(.729));
    for(let i=0;i<12;i++){
      const a=i*PI/6;
      b.add("dark", new THREE.BoxGeometry(.048,.028,.205), {p:[x+.434*k*Math.cos(a),y+.434*k*Math.sin(a),z+.61*k],r:[0,0,a],s:[k,k,k],color:i%3?GUN:DARK});
    }
    b.add("dark", new THREE.ConeGeometry(0.1, 0.42, 12).rotateX(PI / 2), at(0.5, { color: DARK }));
    for (let i = 0; i < 6; i++) b.add("dark", new THREE.BoxGeometry(0.012, 0.2, 0.2), { p: [x + Math.cos((i * PI) / 3) * 0.22 * k, y + Math.sin((i * PI) / 3) * 0.22 * k, z + 0.56 * k], r: [0, 0, (i * PI) / 3], s: [k, k, k], color: GUN });
    exhaust.push([x, y, z + 0.9 * k]);
  }

  // Asymmetric markings: brushed "27" on the right wing, hash bars on the left
  const cell = 0.38;
  for (const [u0, v0, u1, v1] of STROKES) {
    const [x0, z0, x1, z1] = [0.6 + u0 * cell, 1.14 - v0 * cell, 0.6 + u1 * cell, 1.14 - v1 * cell];
    b.add("dark", new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0) + 0.06, 0.008, 0.078), { p: [(x0 + x1) / 2, 0.453, (z0 + z1) / 2], r: [0, Math.atan2(z0 - z1, x1 - x0), 0], color: DARK });
  }
  for (let i = 0; i < 3; i++) b.add("accent", new THREE.BoxGeometry(0.52 - i * 0.1, 0.008, 0.09), { p: [-0.95 - i * 0.05, 0.453, 0.55 + i * 0.2], r: [0, -0.55, 0] });
  for (let i = 0; i < 5; i++) b.add("dark", new THREE.BoxGeometry(0.03, 0.008, 0.16), { p: [-0.6 - i * 0.09, 0.453, 1.22 + i * 0.027], color: DARK });

  const materials = {
    ivory: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }),
    accent: new THREE.MeshStandardMaterial({ color: new THREE.Color(accent), vertexColors: true, roughness: 0.38, metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.6 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xa8b7c1, vertexColors: true, roughness: 0.29, metalness: 0.88, side: THREE.DoubleSide }),
    canopy: new THREE.MeshPhysicalMaterial({ color: 0x0a1c4d, vertexColors: true, roughness: 0.1, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 620 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x06222a, emissive: 0x23dbff, emissiveIntensity: 1.35, vertexColors: true, roughness: 0.4, toneMapped: false }),
  };

  // Centre the bounding box on the origin
  const box = new THREE.Box3();
  for (const d of Object.values(b.data)) for (let i = 0; i < d.pos.length; i += 3) box.expandByPoint(new THREE.Vector3(d.pos[i], d.pos[i + 1], d.pos[i + 2]));
  const c = box.getCenter(new THREE.Vector3());

  const group = new THREE.Group();
  group.name = "ionwake-saltskimmer";
  for (const [name, d] of Object.entries(b.data)) {
    for (let i = 0; i < d.pos.length; i += 3) { d.pos[i] -= c.x; d.pos[i + 1] -= c.y; d.pos[i + 2] -= c.z; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(d.col, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, materials[name]);
    mesh.name = `ionwake-${name}`;
    mesh.castShadow = mesh.receiveShadow = name !== "glow";
    group.add(mesh);
  }
  const r3 = (n) => Math.round(n * 1000) / 1000;
  group.userData.exhaust = exhaust.map(([x, y, z]) => [r3(x - c.x), r3(y - c.y), r3(z - c.z)]);
  // Live handles already belong to the meshes. Serializing them into glTF
  // extras would duplicate every material and also persist random UUIDs.
  Object.defineProperty(group.userData, "materials", { value: materials });
  group.userData.size = box.getSize(new THREE.Vector3()).toArray().map(r3);
  return group;
}

export default createAsset;
