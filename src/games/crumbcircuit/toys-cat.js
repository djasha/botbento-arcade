// The giant kitten. Tabletop is y = 0, the cat looks toward +Z.
import * as THREE from "three";
import { TAU, ball, bell, build, clamp, fuse, grid, lerp, place, ring, smooth, steps, tint, tube } from "./toys-shape.js";

const FUR = new THREE.Color("#4b586b"), DUSK = new THREE.Color("#333e50"), MIST = new THREE.Color("#68778c");
const VANILLA = new THREE.Color("#fff0d4"), BUTTER = new THREE.Color("#f3d9b0");
const PINK = new THREE.Color("#f39a9f"), ROSE = new THREE.Color("#e77f8a"), INK = new THREE.Color("#1a1c26");
const HEAD_Y = 4, PAW_X = 3.25, PAW_TIP = 1.3956, REST_Z = 3, REACH_Z = 8;
const SHOULDER = new THREE.Vector3(2.75, 2.1, -2.4);
const EYE = { x: 1.6, y: 0.1, z: 2.2, r: 1.2, depth: 0.74, yaw: 0.3 };
const mix = (a, b, t) => a.clone().lerp(b, clamp(t));

/**
 * Plush: short tapered blades combed along the surface. They borrow the skin's own normal, so thousands of them
 * shade as one soft volume, break up every silhouette and still export as ordinary triangles.
 * sample(i) returns { p, n, flow, color, length, width, lift } or nothing to leave a spot bare.
 */
function pelt(count, sample) {
  const xyz = [], normals = [], colors = [], index = [], d = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = sample(i);
    if (!s) continue;
    const { p, n, flow, length, width, lift = 0.42 } = s, o = xyz.length / 3, tone = 1 + 0.2 * strand(i * 1.7);
    flow.addScaledVector(n, -flow.dot(n)).normalize();
    side.crossVectors(flow, n);
    flow.addScaledVector(side, 0.5 * strand(i * 2.3)).normalize(); side.crossVectors(flow, n).normalize();
    d.copy(flow).addScaledVector(n, lift * (1 + 0.5 * strand(i * 3.1))).normalize();
    const put = (t, w, droop, shade) => {
      v.copy(p).addScaledVector(d, t * length).addScaledVector(n, -0.03 - droop * length).addScaledVector(side, w * width);
      xyz.push(v.x, v.y, v.z);
      v.copy(n).addScaledVector(flow, 0.22).addScaledVector(side, 0.35 * strand(i * 5.3) + w * 0.5).normalize(); normals.push(v.x, v.y, v.z);
      c.copy(s.color).multiplyScalar(tone * shade); colors.push(c.r, c.g, c.b);
    };
    put(0, -0.5, 0, 0.84); put(0, 0.5, 0, 0.84); put(0.55, -0.4, 0.02, 1); put(0.55, 0.4, 0.02, 1); put(1, 0, 0.12, 1.13);
    index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [["position", xyz], ["normal", normals], ["color", colors]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), 3));
  g.setIndex(index);
  return g;
}
const golden = (i, count) => { const y = 1 - 2 * (i + 0.5) / count, a = i * 2.399963; const r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; };

// Repeatable per-strand variation: neighbouring columns get slightly different shade and height.
const strand = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
const brushed = (color, i, k = 0.2) => color.clone().multiplyScalar(1 + k * strand(i));

// Direction on the unit sphere to the sculpted head surface.
function headPoint(x, y, z) {
  const near = (px, py, pz, w) => { const l = Math.hypot(px, py, pz); return Math.exp(-((x - px / l) ** 2 + (y - py / l) ** 2 + (z - pz / l) ** 2) / w); };
  const cheek = 1 + 0.07 * bell(y + 0.3, 0.35) - 0.06 * smooth(0.3, 1, y);
  const puff = near(-0.17, -0.33, 1, 0.05) + near(0.17, -0.33, 1, 0.05), bridge = near(0, -0.08, 1, 0.05), socket = near(-0.44, 0.03, 0.85, 0.06) + near(0.44, 0.03, 0.85, 0.06);
  const chin = near(0, -0.6, 0.85, 0.035);
  return [
    3.72 * x * cheek,
    3.25 * y * (1 - 0.05 * smooth(0.5, 1, y)) - 0.12 * puff,
    2.95 * z + 0.62 * puff + 0.34 * bridge - 0.5 * socket + 0.3 * chin,
  ];
}

// The tuxedo mask: a blaze that narrows between the eyes and floods the muzzle and chin.
function mask(x, y, z) {
  if (z < 0) return 0;
  const half = y > -0.02 ? lerp(0.115, 0.012, smooth(-0.02, 0.62, y)) : lerp(0.115, 0.62, smooth(-0.02, -0.5, y) ** 1.25);
  return smooth(0.022, -0.022, Math.abs(x) - half) * smooth(0.66, 0.6, y);
}
function coat(x, y, z) {
  const c = mix(FUR, DUSK, smooth(0.1, 0.95, y) * 0.55 + smooth(0.2, -0.8, z) * 0.5);
  c.lerp(MIST, 0.5 * bell(y + 0.18, 0.28) * smooth(0.45, 0.9, Math.abs(x)));
  // Soft forehead strokes keep the brow from reading as a plain ball.
  if (z > 0 && y > 0.4) c.lerp(DUSK, 0.75 * smooth(0.035, 0.015, Math.abs(Math.abs(x) - 0.17 - (y - 0.4) * 0.16)) * smooth(0.48, 0.56, y) * smooth(0.92, 0.8, y));
  return c.lerp(y < -0.45 ? mix(VANILLA, BUTTER, smooth(-0.6, -1, y) * 0.6) : VANILLA, mask(x, y, z));
}

// One curved lock of fur, three-sided and pointed.
function lock(from, dir, normal, length, width, color, tip = color) {
  const d = new THREE.Vector3(...dir).normalize(), n = new THREE.Vector3(...normal).normalize(), s = d.clone().cross(n).normalize();
  const o = new THREE.Vector3(...from), points = [], index = [];
  const levels = [[0, 1], [0.38, 0.86], [0.74, 0.46]];
  for (const [t, w] of levels) for (const [a, b] of [[-1, 0], [0, 0.55], [1, 0], [0, -0.3]]) {
    points.push(o.clone().addScaledVector(d, t * length).addScaledVector(n, 0.16 * length * Math.sin(t * 2.2) + b * w * width).addScaledVector(s, a * w * width).toArray());
  }
  points.push(o.clone().addScaledVector(d, length).addScaledVector(n, 0.02 * length).toArray());
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + (j + 1) % 4; index.push(a, b, a + 4, b, b + 4, a + 4); }
  for (let j = 0; j < 4; j++) index.push(8 + j, 8 + (j + 1) % 4, 12);
  const g = build(points, index);
  const a = new THREE.Color(color), b = new THREE.Color(tip);
  return tint(g, (p, i) => i === 12 ? b : a.clone().lerp(b, Math.floor(i / 4) * 0.3));
}

const NOSE = new THREE.Vector3(0, -0.75, 3.5);
function headFrame(x, y, z) {
  const p = new THREE.Vector3(...headPoint(x, y, z)), up = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e = new THREE.Vector3(x, y, z), a = new THREE.Vector3(...up).cross(e).normalize(), b = e.clone().cross(a), probe = (t) => { const q = e.clone().addScaledVector(t, 0.02).normalize(); return new THREE.Vector3(...headPoint(q.x, q.y, q.z)).sub(p); };
  const n = probe(a).cross(probe(b)).normalize();
  return { p, n: n.dot(p) < 0 ? n.negate() : n };
}

function buildHead() {
  const lons = Array.from({ length: 88 }, (_, i) => { const a = -Math.PI + i / 88 * TAU; return a - 0.4 * Math.sin(a); });
  const dir = (lat, lon) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  const lats = steps(Math.PI / 2 - 0.001, -Math.PI / 2 + 0.001, 50); // north to south winds outward
  const skull = grid(lats, lons, (a, b) => headPoint(...dir(a, b)), { wrap: true });
  const dirs = lats.flatMap((a) => lons.map((b) => dir(a, b)));
  const parts = [tint(skull, (_, i) => coat(...dirs[i]).multiplyScalar(0.93))];
  const COUNT = 7000;
  parts.push(pelt(COUNT, (i) => {
    let [x, y, z] = golden(i, COUNT);
    if (z < 0.1 && i % 3) return null; // the back of the head needs less
    const { p, n } = headFrame(x, y, z), eye = Math.hypot((Math.abs(p.x) - EYE.x) / 1.16, (p.y - EYE.y) / 1.2);
    if (z > 0.2 && (eye < 1.0 || Math.hypot(p.x / 0.5, (p.y + 0.62) / 0.34) < 1)) return null;
    const muzzle = z > 0 ? smooth(1.9, 0.9, Math.hypot(p.x * 0.85, p.y + 1.0)) : 0, cheek = smooth(0.5, 0.95, Math.abs(x)) * bell(y + 0.38, 0.42) * smooth(-0.5, 0.15, z);
    if (muzzle > 0.5 && i % 2) return null;
    const flow = p.clone().sub(NOSE); flow.y -= 1.5 * cheek + (y < 0 ? 0.8 : 0); if (z > 0 && y > 0.1) flow.y += 0.8;
    const back = z < 0.1 ? 1.5 : 1, near = smooth(1.35, 1.0, eye);
    return { p, n, flow, color: coat(x, y, z), length: lerp(0.36, 0.17, muzzle) * (1 - 0.35 * near) * back + 0.52 * cheek, width: (lerp(0.15, 0.09, muzzle) + 0.05 * cheek) * back, lift: lerp(0.34, 0.2, muzzle) + 0.3 * cheek };
  }));
  // A windswept crown tuft.
  for (const [x, len, lean] of [[-0.3, 0.55, -0.8], [-0.17, 0.72, -0.4], [-0.03, 0.9, -0.05], [0.1, 0.8, 0.3], [0.22, 0.66, 0.6], [0.34, 0.5, 1]]) parts.push(lock([x, 2.9, 0.6], [lean, 1, 0.45], [0, 0.2, 1], len, 0.13, mix(FUR, DUSK, 0.5), MIST));
  return fuse(parts);
}

function buildEar(side) {
  const H = 2.75, W = 1.42, at = (v, u, thick) => {
    const w = (W * (1 - v ** 1.9) ** 0.8 + 0.05 * (1 - v)) * lerp(0.72, 1, smooth(0, 0.3, v)), cup = 0.5 * (1 - v * 0.55);
    const rim = 1 - u * u;
    return [u * w + side * 0.5 * v * v, v * H, -cup * rim - thick * (0.26 * rim * (1 - v * 0.6) + 0.02) - 0.16 * v * v];
  };
  const vs = [...steps(0, 0.8, 7), 0.88, 0.94, 0.98, 0.999], us = steps(-1, 1, 12);
  const uv = vs.flatMap((v) => us.map((u) => [v, u]));
  const front = grid(vs, us, (v, u) => at(v, u, 0), { out: () => [0, 0, 1] });
  const back = grid(vs, us, (v, u) => at(v, u, 1), { out: () => [0, 0, -1] });
  const inner = (v, u) => smooth(0.8, 0.66, Math.abs(u)) * smooth(0.9, 0.78, v);
  const parts = [
    tint(front, (_, i) => mix(mix(FUR, MIST, 0.5), mix(ROSE, PINK, uv[i][0] * 1.3), inner(...uv[i]))),
    tint(back, (_, i) => mix(FUR, DUSK, 0.35 + uv[i][0] * 0.5)),
  ];
  const rim = [...vs.map((v) => at(v, -1, 0.5)), ...vs.slice().reverse().map((v) => at(v, 1, 0.5))];
  parts.push(tint(tube(rim, 0.085, 26, 5), mix(FUR, MIST, 0.4)));
  // Combed fur on the back and rim, long vanilla fluff spilling from the inner corner.
  parts.push(pelt(210, (i) => {
    const v = 0.02 + 0.9 * ((i * 0.618) % 1), u = i % 3 ? 1.85 * strand(i * 1.3) : Math.sign(strand(i)) * 0.97, p = new THREE.Vector3(...at(v, u, 1)), rimmed = i % 3 === 0;
    return { p, n: new THREE.Vector3(u * 0.7, 0.1, rimmed ? 0.5 : -1).normalize(), flow: new THREE.Vector3(u * 0.35, 1, 0), color: mix(FUR, DUSK, rimmed ? 0 : 0.3 + v * 0.4), length: 0.36, width: 0.15, lift: 0.3 };
  }));
  for (let i = 0; i < 9; i++) {
    const u = -side * (0.86 - i * 0.13), lean = -u * 0.5;
    parts.push(lock(at(0.1 + 0.05 * (i % 2), u, -0.12), [lean + side * 0.1, 1, 0.3], [0, 0, 1], 1.3 - Math.abs(i - 3) * 0.1, 0.11, BUTTER, VANILLA));
  }
  return fuse(parts);
}

function buildEyeball() {
  const rings = [0.001, 0.25, 0.45, 0.55, 0.66, 0.78, 0.9, 1.02, 1.14, 1.25, 1.34, 1.42, 1.5, 1.75, 2.1], around = ring(48);
  const g = grid(rings, around, (a, t) => [Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)], { out: (x, y, z) => [x, y, z], wrap: true });
  const honey = new THREE.Color("#ffbe45"), lime = new THREE.Color("#b6cf5a"), teal = new THREE.Color("#2fa08f"), edge = new THREE.Color("#0f3a44");
  return tint(g, (_, i) => {
    const a = rings[Math.floor(i / 48)], k = i % 48, t = around[k];
    if (a > 1.38) return a > 1.6 ? INK : edge;
    const c = mix(honey, lime, smooth(0.48, 0.84, a)).lerp(teal, smooth(0.82, 1.2, a)).lerp(edge, smooth(1.18, 1.38, a));
    c.lerp(k % 2 ? edge : honey, 0.26 * smooth(0.45, 0.65, a) * smooth(1.38, 1.1, a)); // iris fibres
    return c.multiplyScalar(lerp(0.42, 1.28, smooth(0.95, -0.75, Math.sin(t) * smooth(0, 0.9, a)))); // lit from below, like a real lens
  });
}

function buildLid(upper) {
  // Half shells that swing around X; the rim row is the dark lash line.
  const s = upper ? 1 : -1, lats = [-0.02, 0.05, 0.1, 0.2, 0.42, 0.7, 1.0, 1.3, Math.PI / 2 - 0.001], lons = ring(40);
  const g = grid(lats, lons, (a, b) => { const r = a < 0 ? 1.035 : a < 0.06 ? 1.085 : 1.075; return [r * Math.cos(a) * Math.sin(b), s * r * Math.sin(a), r * Math.cos(a) * Math.cos(b)]; }, { out: (x, y, z) => [x, y, z], wrap: true });
  return tint(g, (_, i) => { const row = Math.floor(i / 40); return row < 2 ? INK : mix(upper ? MIST : FUR, FUR, row / 5); });
}

function buildFace() {
  const parts = [], on = (x, y, lift = 0) => {
    const ny = y / 3.25, nx = x / 3.72, p = headPoint(nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)));
    return [p[0], p[1], p[2] + lift];
  };
  // Nose: a soft rounded triangle with two nostril dimples.
  const nose = ball(1, 24, 16), q = nose.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const y = q.getY(i), w = lerp(0.42, 1, smooth(-1, 0.45, y));
    q.setXYZ(i, q.getX(i) * w * 0.46, y * 0.3, q.getZ(i) * 0.3);
  }
  nose.computeVertexNormals();
  const n = on(0, -0.62);
  parts.push(tint(place(nose, [0, n[1] + 0.02, n[2] + 0.1], [-0.18, 0, 0]), PINK));
  for (const s of [-1, 1]) parts.push(tint(place(ball(0.075, 10, 8), [s * 0.19, n[1] - 0.06, n[2] + 0.34], [0, 0, s * 0.5], [1.15, 0.7, 0.5]), new THREE.Color("#a8485a")));
  const line = mix(INK, ROSE, 0.22);
  parts.push(tint(tube([on(0, -0.84, 0.05), on(0, -1.0, 0.035), on(0, -1.14, 0.035)], 0.042, 8, 6), line));
  for (const s of [-1, 1]) {
    parts.push(tint(tube([on(0, -1.12, 0.03), on(s * 0.2, -1.33, 0.03), on(s * 0.5, -1.38, 0.03), on(s * 0.78, -1.22, 0.03), on(s * 0.9, -1.04, 0.03)], 0.046, 20, 6), line));
    for (const [x, y] of [[0.5, -0.86], [0.74, -0.98], [0.56, -1.1], [0.82, -0.78]]) parts.push(tint(place(ball(0.04, 8, 6), on(s * x, y, 0.005)), mix(BUTTER, INK, 0.45)));
  }
  return fuse(parts);
}

function buildWhiskers() {
  const parts = [], whisker = (from, mid, to, r) => {
    const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to));
    const g = new THREE.TubeGeometry(path, 14, r, 5), p = g.attributes.position, c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { // taper to a fine tip
      const t = Math.floor(i / 6) / 14;
      path.getPointAt(t, c);
      const k = 1 - 0.9 * t;
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    parts.push(tint(g, "#fffaf0"));
  };
  for (const s of [-1, 1]) {
    for (const [y, rise, len] of [[-0.78, 0.75, 4.4], [-0.96, 0.05, 4.7], [-1.1, -0.7, 4.3]]) whisker([s * 0.75, y, 3.05], [s * 2.5, y + rise * 0.7 + 0.28, 4.1], [s * (0.75 + len), y + rise - 0.3, 2.9], 0.042);
    for (const [x, lean] of [[1.35, 0.25], [1.75, 0.75]]) whisker([s * x, 1.5, 2.35], [s * (x + lean * 0.4), 2.3, 3.0], [s * (x + lean * 1.5), 3.0, 2.8], 0.03);
  }
  return fuse(parts);
}

// Paw origin sits on the table below the palm; the toes reach PAW_TIP forward.
function buildPaw() {
  const fur = [], pads = [], toes = [[-0.78, 0.56], [-0.28, 0.9], [0.28, 0.9], [0.78, 0.56]];
  const palm = ball(1, 24, 14), p = palm.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * 1.1, 0.72 + y * (y < 0 ? 0.7 : 0.62), p.getZ(i) * 1.22 - 0.12); }
  palm.computeVertexNormals();
  fur.push(tint(palm, VANILLA));
  for (const [x, z] of toes) {
    fur.push(tint(place(ball(0.42, 14, 10), [x, 0.5, z], [0, 0, 0], [0.88, 1.12, 1.18]), VANILLA));
    // Beans sit low on the toe front, so a little pink shows even at rest.
    pads.push(tint(place(ball(0.21, 12, 8), [x * 1.02, 0.15, z + 0.17], [0.5, 0, 0], [1.05, 0.52, 1.1]), PINK));
  }
  for (const x of [-0.56, 0, 0.56]) {
    const z = 1.14 - Math.abs(x) * 0.42;
    fur.push(tint(tube([[x, 0.34, z + 0.03], [x, 0.66, z + 0.06], [x * 0.94, 0.98, z - 0.14], [x * 0.9, 1.14, z - 0.4]], 0.026, 8, 5), mix(BUTTER, INK, 0.4)));
  }
  for (const [x, z, r] of [[0, 0.05, 0.42], [-0.3, -0.2, 0.3], [0.3, -0.2, 0.3]]) pads.push(tint(place(ball(r, 14, 8), [x, 0.12, z], [0, 0, 0], [1, 0.34, 0.86]), ROSE));
  // Velvet: very short fur over the knuckles, a little longer where the paw meets the leg.
  fur.push(pelt(520, (i) => {
    const toe = i % 5, [x, y, z] = golden(i, 520);
    if (toe < 4) {
      const [tx, tz] = toes[toe];
      if (y < 0.05 || z < -0.35) return null;
      return { p: new THREE.Vector3(tx + x * 0.37, 0.5 + y * 0.47, tz + z * 0.495), n: new THREE.Vector3(x, y, z * 0.8).normalize(), flow: new THREE.Vector3(x * 0.3, -0.3, 1), color: VANILLA, length: 0.24, width: 0.12, lift: 0.2 };
    }
    if (y < -0.1) return null;
    return { p: new THREE.Vector3(x * 1.1, 0.72 + y * 0.62, z * 1.22 - 0.12), n: new THREE.Vector3(x, y * 1.5, z * 0.8).normalize(), flow: new THREE.Vector3(x * 0.4, -0.2, 1), color: VANILLA, length: 0.26, width: 0.13, lift: 0.3 };
  }));
  return [fuse(fur), fuse(pads)].map((g) => { // rest flat on the tabletop, toes never past the tip
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { p.setY(i, Math.max(0.012, p.getY(i))); p.setZ(i, Math.min(PAW_TIP, p.getZ(i))); }
    return g;
  });
}

// Unit-long foreleg along +Z, stretched between shoulder and paw when posed.
function buildArm() {
  const ts = steps(0, 1, 16), around = ring(18), radius = (t) => lerp(1.08, 0.8, smooth(0, 0.85, t)) * Math.sqrt(1 - clamp((t - 0.93) / 0.071) ** 2 * 0.9);
  const shade = (t) => mix(mix(FUR, DUSK, 0.35 * (1 - t)), VANILLA, smooth(0.66, 0.69, t));
  const g = tint(grid(ts, around, (t, a) => [Math.cos(a) * radius(t), Math.sin(a) * radius(t) * 0.94, t], { out: (x, y) => [x, y, 0], wrap: true }), (_, i) => shade(ts[Math.floor(i / 18)]).multiplyScalar(0.94));
  return fuse([g, pelt(620, (i) => {
    const t = 0.05 + 0.87 * ((i * 0.7548777) % 1), a = i * 0.5698403 * TAU, c = Math.cos(a), q = Math.sin(a), rr = radius(t);
    if (q < -0.2) return null;
    // Lengths along the leg are in leg units; it is about four and a half tall at rest.
    return { p: new THREE.Vector3(c * rr, q * rr * 0.94, t), n: new THREE.Vector3(c, q, 0), flow: new THREE.Vector3(0, 0, 1), color: shade(t + 0.05 * strand(i)), length: 0.1, width: 0.17, lift: 0.9 };
  })]);
}

function buildBody() {
  // A round back, and a chest that carries the head forward over the table.
  const parts = [], lumps = [[0, 1.5, -4.1, 4.15, 4.1, 3.5, 48, 20, 1500], [0, 1.7, -1.5, 2.7, 2.5, 2.3, 30, 14, 900]];
  lumps.forEach(([cx, cy, cz, rx, ry, rz, nu, nv, count], k) => {
    const shade = (x, y) => k ? mix(VANILLA, FUR, smooth(1.5, 1.9, Math.abs(x))) : mix(FUR, DUSK, smooth(1, 5, y) * 0.8);
    const g = grid(steps(k ? -0.74 : -0.42, Math.PI / 2 - 0.001, nv), ring(nu), (a, b) => [cx + rx * Math.cos(a) * Math.sin(b), Math.max(0.01, cy + ry * Math.sin(a)), cz + rz * Math.cos(a) * Math.cos(b)], { out: (x, y, z) => [x - cx, y - cy + 0.2, z - cz], wrap: true });
    parts.push(tint(g, (p, i) => shade(p.getX(i), p.getY(i)).multiplyScalar(0.92)));
    parts.push(pelt(count, (i) => {
      const [x, y, z] = golden(i, count), p = new THREE.Vector3(cx + x * rx, cy + y * ry, cz + z * rz);
      if (p.y < (k ? 0.3 : 0.55) || (k ? z < 0 : z < -0.6)) return null;
      return { p, n: new THREE.Vector3(x / rx, y / ry, z / rz).normalize(), flow: new THREE.Vector3(x * 0.6, -0.9, k ? 0.1 : -0.35), color: shade(p.x + strand(i) * 0.3, p.y), length: k ? 0.36 : 0.52, width: k ? 0.25 : 0.24, lift: k ? 0.26 : 0.36 };
    }));
  });
  return fuse(parts);
}

function buildTail() {
  const path = new THREE.CatmullRomCurve3([[0, 0, 0], [-1.3, 0.3, 0.3], [-2.2, 1.9, 0.2], [-2.0, 3.9, -0.1], [-2.5, 5.6, 0], [-3.5, 6.0, 0.3]].map((p) => new THREE.Vector3(...p)));
  const size = (t) => lerp(0.5, 0.78, smooth(0, 0.75, t)) * Math.sqrt(Math.max(0, 1 - smooth(0.86, 1, t) ** 2)), shade = (t) => mix(mix(DUSK, FUR, t), VANILLA, smooth(0.77, 0.8, t));
  const g = new THREE.TubeGeometry(path, 26, 1, 12), p = g.attributes.position, c = new THREE.Vector3(), row = (i) => Math.floor(i / 13) / 26;
  for (let i = 0; i < p.count; i++) {
    const r = size(row(i));
    path.getPointAt(row(i), c);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
  }
  g.computeVertexNormals();
  const along = new THREE.Vector3(), q = new THREE.Vector3(), b = new THREE.Vector3();
  return fuse([tint(g, (_, i) => shade(row(i)).multiplyScalar(0.92)), pelt(760, (i) => {
    const t = 0.03 + 0.94 * ((i * 0.7548777) % 1), a = i * 0.5698403 * TAU;
    path.getPointAt(t, c); path.getTangentAt(t, along);
    q.set(0, 0, 1).addScaledVector(along, -along.z).normalize(); b.crossVectors(along, q);
    const n = q.clone().multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
    return { p: c.clone().addScaledVector(n, size(t)), n, flow: along.clone(), color: shade(t + 0.05 * strand(i)), length: 0.55, width: 0.24, lift: 0.42 };
  })]);
}

export function createCat() {
  const fur = new THREE.MeshPhysicalMaterial({ name: "kitten-fur", vertexColors: true, roughness: 0.9, metalness: 0, sheen: 0.7, sheenRoughness: 0.42, sheenColor: "#9fb0d0" });
  const soft = new THREE.MeshPhysicalMaterial({ name: "kitten-pads", vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const eye = new THREE.MeshPhysicalMaterial({ name: "kitten-eyes", vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });
  const shine = new THREE.MeshBasicMaterial({ name: "kitten-eye-shine", color: "#ffffff" });
  const wire = new THREE.MeshStandardMaterial({ name: "kitten-whiskers", vertexColors: true, roughness: 0.5, emissive: "#6b6357", emissiveIntensity: 0.35 });
  const cat = new THREE.Group(), head = new THREE.Group();
  cat.name = "crumb-kitten"; head.name = "cat-head"; head.position.y = HEAD_Y;
  cat.userData = { tabletop: 0, pawRestZ: REST_Z, pawReachZ: REACH_Z, pawX: PAW_X };
  const mesh = (name, geometry, material, parent, shadow = true) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name; m.castShadow = shadow; m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  cat.add(head);
  mesh("cat-skull", buildHead(), fur, head);
  mesh("cat-face", buildFace(), soft, head, false);
  mesh("cat-whiskers", buildWhiskers(), wire, head, false);
  const eyeball = buildEyeball(), upper = buildLid(true), lower = buildLid(false);
  const pupil = tint(grid([0.001, 0.18, 0.36, 0.54], ring(36), (a, t) => {
    const x = Math.sin(a) * Math.cos(t) * 0.96, y = Math.sin(a) * Math.sin(t) * 1.14;
    return [x, y, Math.sqrt(1.022 ** 2 - x * x - y * y)];
  }, { out: () => [0, 0, 1], wrap: true }), "#07080d");
  for (const s of [-1, 1]) {
    const tag = s < 0 ? "left" : "right", ear = mesh(`cat-ear-${tag}`, buildEar(s), fur, head);
    ear.position.set(s * 1.98, 1.62, 0.05);
    const socket = new THREE.Group();
    socket.name = `cat-socket-${tag}`;
    socket.position.set(s * EYE.x, EYE.y, EYE.z); socket.rotation.y = s * EYE.yaw; socket.scale.set(EYE.r, EYE.r, EYE.r * EYE.depth);
    head.add(socket);
    const look = new THREE.Group();
    look.name = `cat-look-${tag}`; socket.add(look);
    mesh(`cat-eye-${tag}`, eyeball, eye, look, false);
    mesh(`cat-pupil-${tag}`, pupil, eye, look, false);
    mesh(`cat-lid-upper-${tag}`, upper, fur, socket, false);
    mesh(`cat-lid-lower-${tag}`, lower, fur, socket, false);
  }
  // Catchlights stay put while the iris moves, as real reflections do.
  const spark = (s, x, y, r) => {
    const d = new THREE.Vector3(x, y, Math.sqrt(1 - x * x - y * y)), turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    const g = grid([0.001, r * 0.5, r], ring(20), (a, t) => new THREE.Vector3(Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)).multiplyScalar(1.085).applyQuaternion(turn).toArray(), { out: (...p) => p, wrap: true });
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(s * EYE.x, EYE.y, EYE.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * EYE.yaw, 0)), new THREE.Vector3(EYE.r, EYE.r, EYE.r * EYE.depth)));
    return tint(g, "#ffffff");
  };
  mesh("cat-shine", fuse([-1, 1].flatMap((s) => [spark(s, -0.26 - s * 0.12, 0.36, 0.2), spark(s, 0.26 - s * 0.12, -0.3, 0.09)])), shine, head, false);

  mesh("cat-body", buildBody(), fur, cat);
  const tail = mesh("cat-tail", buildTail(), fur, cat);
  tail.position.set(-2.6, 0.75, -6);
  const [pawFur, pawPads] = buildPaw(), arm = buildArm();
  for (const s of [-1, 1]) {
    const tag = s < 0 ? "left" : "right", paw = new THREE.Group();
    paw.name = `cat-paw-${tag}`;
    cat.add(paw);
    mesh(`cat-paw-fur-${tag}`, pawFur, fur, paw);
    mesh(`cat-paw-pads-${tag}`, pawPads, soft, paw, false);
    mesh(`cat-arm-${tag}`, arm, fur, cat);
  }
  return poseCat(cat);
}

const rigs = new WeakMap();
function rigOf(group) {
  let rig = rigs.get(group);
  if (!rig) {
    rig = {};
    group.traverse((node) => { if (node.name.startsWith("cat-")) rig[node.name.slice(4)] = node; });
    rigs.set(group, rig);
  }
  return rig;
}

// 0 outside a window, one smooth bump inside it. Everything is a function of time, nothing accumulates.
const pulse = (time, period, start, length) => {
  const t = ((time % period) + period) % period - start;
  return t > 0 && t < length ? Math.sin((t / length) * Math.PI) : 0;
};
const wrist = new THREE.Vector3(), from = new THREE.Vector3(), FORWARD = new THREE.Vector3(0, 0, 1);

// Small quick glances: holds a target, then jumps to the next one.
const glance = (time) => { const k = Math.floor(time / 1.7), t = smooth(0, 0.09, time / 1.7 - k); return 0.5 * lerp(strand(k), strand(k + 1), t); };

/** Absolute pose. swipe 0..1 extends the +X paw from z = 3 to z = 8, gaze -1..1 looks toward -X..+X. */
export function poseCat(group, { time = 0, swipe = 0, gaze = 0 } = {}) {
  const rig = rigOf(group), s = clamp(swipe), g = clamp(gaze, -1, 1), breath = Math.sin(time * 1.9), lift = Math.sin(Math.PI * s);
  const hunt = smooth(0, 0.35, s), calm = 1 - hunt, dart = glance(time) * calm;
  const blink = Math.max(pulse(time, 4.3, 2.6, 0.2), pulse(time, 11.7, 8.1, 0.2)) ** 0.6;
  const sniff = (pulse(time, 6.7, 4.2, 0.9) > 0 ? Math.sin(time * 27) * pulse(time, 6.7, 4.2, 0.9) : 0) * calm;
  const wiggle = Math.sin(time * 13) * Math.sin(Math.PI * smooth(0, 0.3, s)) * 0.05; // the pounce shimmy
  rig.head.position.set(g * 0.14 + s * 0.12 + wiggle, HEAD_Y + breath * 0.085 - hunt * 0.2, s * 0.3);
  rig.head.rotation.set(0.025 * Math.sin(time * 0.95) + hunt * 0.06 + sniff * 0.008, g * 0.2 + 0.03 * Math.sin(time * 0.53), -g * 0.045 - hunt * 0.06 + 0.035 * Math.sin(time * 0.7));
  rig.shine.visible = blink < 0.25; // lids cover the catchlights
  rig.body.scale.set(1 + breath * 0.011, 1 + breath * 0.02, 1);
  rig.body.position.x = wiggle * 0.8;
  const swish = time * 1.3 + 0.6 * Math.sin(time * 0.43);
  rig.tail.rotation.set(0.05 * Math.sin(swish * 1.7), 0.24 * Math.sin(swish), 0.13 * Math.sin(swish + 0.8) + 0.07 * hunt * Math.sin(time * 9));
  rig.face.scale.set(1 + sniff * 0.012, 1 + sniff * 0.01, 1);
  rig.whiskers.position.set(0, sniff * 0.02, 0.05 * hunt);
  rig.whiskers.rotation.x = 0.018 * Math.sin(time * 2.3) - 0.05 * hunt + sniff * 0.02;
  for (const side of [-1, 1]) {
    const tag = side < 0 ? "left" : "right";
    const flick = side < 0 ? pulse(time, 5.9, 3.5, 0.3) + 0.7 * pulse(time, 5.9, 3.85, 0.22) : pulse(time, 7.3, 1.4, 0.3) + 0.7 * pulse(time, 7.3, 5.2, 0.24);
    rig[`ear-${tag}`].rotation.set(-0.08 + 0.1 * hunt, side * (0.3 + 0.34 * flick - 0.1 * hunt), -side * (0.27 + 0.16 * flick + 0.03 * breath));
    rig[`look-${tag}`].rotation.set(0.1 + 0.05 * hunt, g * 0.13 + dart * 0.26 - side * (EYE.yaw - 0.07), 0);
    const wide = 1.03 + 0.09 * hunt + 0.03 * Math.sin(time * 0.37 + 1);
    rig[`pupil-${tag}`].scale.set(wide, wide, 1);
    rig[`lid-upper-${tag}`].rotation.set(lerp(-1.14 - 0.05 * hunt, 0.3, blink), 0, -side * 0.12 * (1 - blink) * (1 - 1.5 * hunt));
    rig[`lid-lower-${tag}`].rotation.set(lerp(1.02 - 0.08 * hunt, 0.3, blink), 0, -side * 0.05 * (1 - blink));

    const reach = side > 0 ? s : 0, paw = rig[`paw-${tag}`], arm = rig[`arm-${tag}`], up = side > 0 ? lift : 0;
    const knead = side < 0 ? 0.05 * Math.max(0, Math.sin(time * 1.9)) : 0;
    const pitch = -(0.62 * up + knead);
    // PAW_TIP is the exact toe reach, so the tip lands on z = 3 and z = 8.
    paw.position.set(side * PAW_X, up * 1.9 + Math.sin(-pitch) * 1.34, lerp(REST_Z, REACH_Z, reach) - PAW_TIP);
    paw.rotation.set(pitch, 0, 0);
    wrist.set(0, 0.84, -0.2).applyEuler(paw.rotation).add(paw.position);
    from.set(side * SHOULDER.x, SHOULDER.y, SHOULDER.z + reach * 0.9);
    arm.position.copy(from);
    wrist.sub(from);
    const length = wrist.length();
    arm.quaternion.setFromUnitVectors(FORWARD, wrist.divideScalar(length));
    arm.scale.set(1, 1, length);
  }
  return group;
}
