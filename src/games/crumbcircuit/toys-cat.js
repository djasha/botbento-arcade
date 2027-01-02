// The giant kitten. Tabletop is y = 0, the cat looks toward +Z.
import * as THREE from "three";
import { TAU, ball, bell, build, clamp, fuse, grid, lerp, place, ring, smooth, steps, tint, tube } from "./toys-shape.js";

const FUR = new THREE.Color("#5b6a82"), DUSK = new THREE.Color("#3f4b61"), MIST = new THREE.Color("#7d8ea8");
const VANILLA = new THREE.Color("#fff0d4"), BUTTER = new THREE.Color("#f3d9b0");
const PINK = new THREE.Color("#f39a9f"), ROSE = new THREE.Color("#e77f8a"), INK = new THREE.Color("#1a1c26");
const HEAD_Y = 4, PAW_X = 3.25, PAW_TIP = 1.3956, REST_Z = 3, REACH_Z = 8;
const SHOULDER = new THREE.Vector3(2.75, 2.1, -2.4);
const EYE = { x: 1.6, y: 0.1, z: 2.2, r: 1.2, depth: 0.74, yaw: 0.3 };
const mix = (a, b, t) => a.clone().lerp(b, clamp(t));

/**
 * Skins carry their grooming: `fur` is the comb direction (its length is the lean) and the hair length, `root` a
 * rest position for the strand map, `mark` the share of cream and the baked shade. fur.js turns that into a coat;
 * without it the same triangles are a plain painted cat.
 * hair(p, n, i) returns { flow, lean, length, cream, shade }.
 */
function groomed(geometry, hair, stretch = 1) {
  const { position, normal } = geometry.attributes, count = position.count;
  const fur = new Float32Array(count * 4), root = new Float32Array(count * 3), mark = new Float32Array(count * 2);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(position, i); n.fromBufferAttribute(normal, i);
    const { flow, lean = 0.9, length, cream = 0, shade = 1 } = hair(p, n, i);
    v.copy(flow).addScaledVector(n, -flow.dot(n));
    if (v.lengthSq() < 1e-6) v.set(n.z, 0, -n.x);
    v.normalize().multiplyScalar(lean);
    fur.set([v.x, v.y, v.z, length], i * 4); root.set([p.x, p.y, p.z * stretch], i * 3); mark.set([cream, shade], i * 2);
  }
  geometry.setAttribute("fur", new THREE.BufferAttribute(fur, 4));
  geometry.setAttribute("root", new THREE.BufferAttribute(root, 3));
  geometry.setAttribute("mark", new THREE.BufferAttribute(mark, 2));
  return geometry;
}

/** Long loose hairs for cheeks, ears, chest and tail: thin curved ribbons that borrow the skin's normal. */
function wisps(count, sample) {
  const xyz = [], normals = [], colors = [], fur = [], root = [], mark = [], index = [];
  const d = new THREE.Vector3(), side = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Vector3(), SEG = 3;
  for (let i = 0; i < count; i++) {
    const s = sample(i);
    if (!s) continue;
    const { p, n, flow, color, length, width = 0.03, lift = 0.3, curl = 0.25, cream = 0, shade = 1 } = s;
    d.copy(flow).addScaledVector(n, -flow.dot(n)).normalize();
    side.crossVectors(d, n);
    d.addScaledVector(side, 0.55 * strand(i * 2.3)).addScaledVector(n, lift * (1 + 0.6 * strand(i * 3.1))).normalize();
    side.crossVectors(d, n).normalize();
    const o = xyz.length / 3, long = length * (1 + 0.5 * strand(i * 4.7)), bend = curl * (0.6 + strand(i * 6.1));
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG, w = k === SEG ? 0 : width * (1 - t ** 1.6) * (0.55 + 0.45 * Math.min(1, t * 4));
      q.copy(p).addScaledVector(n, -0.03).addScaledVector(d, t * long).addScaledVector(flow, 0.3 * t * t * long).addScaledVector(side, bend * t * t * long);
      for (const e of k === SEG ? [0] : [-1, 1]) {
        v.copy(q).addScaledVector(side, e * w); xyz.push(v.x, v.y, v.z); root.push(v.x, v.y, v.z);
        v.copy(n).addScaledVector(side, e * 0.5 + 0.5 * strand(i * 5.3)).normalize(); normals.push(v.x, v.y, v.z);
        colors.push(color.r, color.g, color.b); fur.push(d.x * 0.9, d.y * 0.9, d.z * 0.9, 0.25 + 0.75 * t); mark.push(cream, shade);
      }
      if (k) { const a = o + (k - 1) * 2; if (k < SEG) index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); else index.push(a, a + 1, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [["position", xyz, 3], ["normal", normals, 3], ["color", colors, 3], ["fur", fur, 4], ["root", root, 3], ["mark", mark, 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size));
  g.setIndex(index);
  return upright(g);
}
// Ribbons have two faces. Wind each one toward the normal it is lit by.
function upright(g) {
  const { index, attributes: { position, normal } } = g, [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let i = 0; i < index.count; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => index.getX(i + k));
    a.fromBufferAttribute(position, x); b.fromBufferAttribute(position, y).sub(a); c.fromBufferAttribute(position, z).sub(a);
    n.fromBufferAttribute(normal, x).add(a.fromBufferAttribute(normal, y)).add(a.fromBufferAttribute(normal, z));
    if (b.cross(c).dot(n) < 0) { index.setX(i + 1, z); index.setX(i + 2, y); }
  }
  return g;
}
// Hairs rest on the table, never in it.
function above(g, y) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(y, p.getY(i)));
  return g;
}
const golden = (i, count) => { const y = 1 - 2 * (i + 0.5) / count, a = i * 2.399963; const r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; };

// Repeatable per-strand variation: neighbouring columns get slightly different shade and height.
const strand = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) - 0.5; };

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
// Pigment without the mask. The cream share travels on its own so single strands can pick a side along the border.
function pigment(x, y, z) {
  const c = mix(FUR, DUSK, smooth(0.1, 0.95, y) * 0.55 + smooth(0.2, -0.8, z) * 0.5);
  c.lerp(MIST, 0.5 * bell(y + 0.18, 0.28) * smooth(0.45, 0.9, Math.abs(x)));
  // Soft forehead strokes keep the brow from reading as a plain ball.
  if (z > 0 && y > 0.4) c.lerp(DUSK, 0.75 * smooth(0.035, 0.015, Math.abs(Math.abs(x) - 0.17 - (y - 0.4) * 0.16)) * smooth(0.48, 0.56, y) * smooth(0.92, 0.8, y));
  return c;
}

const NOSE = new THREE.Vector3(0, -0.75, 3.5);
function headFrame(x, y, z) {
  const p = new THREE.Vector3(...headPoint(x, y, z)), up = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e = new THREE.Vector3(x, y, z), a = new THREE.Vector3(...up).cross(e).normalize(), b = e.clone().cross(a), probe = (t) => { const q = e.clone().addScaledVector(t, 0.02).normalize(); return new THREE.Vector3(...headPoint(q.x, q.y, q.z)).sub(p); };
  const n = probe(a).cross(probe(b)).normalize();
  return { p, n: n.dot(p) < 0 ? n.negate() : n };
}

// Hair parts at the nose, sweeps back over the skull and falls into ruffs on the cheeks.
function headHair(x, y, z, p) {
  const eye = Math.hypot((Math.abs(p.x) - EYE.x) / 1.2, (p.y - EYE.y) / 1.24), front = smooth(-0.1, 0.25, z);
  const muzzle = front * smooth(2.0, 0.9, Math.hypot(p.x * 0.85, p.y + 1.0)), cheek = smooth(0.5, 0.95, Math.abs(x)) * bell(y + 0.38, 0.42) * smooth(-0.5, 0.15, z);
  const flow = p.clone().sub(NOSE);
  flow.y -= 1.5 * cheek + (y < 0 ? 0.8 : 0); if (z > 0 && y > 0.1) flow.y += 0.8;
  const nose = front * smooth(1.25, 0.85, Math.hypot(p.x / 0.5, (p.y + 0.62) / 0.34)), socket = front * smooth(1.22, 0.96, eye);
  const length = (lerp(0.27, 0.11, muzzle) + 0.17 * cheek) * (1 - 0.72 * socket) * (1 - 0.9 * nose);
  // Shade gathers in the eye sockets, beside the nose, along the smile and under the jaw.
  const shade = (1 - 0.34 * front * bell(eye - 0.96, 0.16)) * (1 - 0.34 * bell(Math.hypot(p.x / 0.62, (p.y + 0.66) / 0.42) - 1, 0.3) * front) * (1 - 0.55 * smooth(-0.45, -0.95, y)) * (1 - 0.22 * smooth(0.2, -0.7, z));
  return { flow, length, lean: lerp(0.95, 0.7, muzzle), cream: mask(x, y, z), shade, cheek, muzzle, eye };
}

function buildHead(grain) {
  const wide = Math.round(88 * grain), lons = Array.from({ length: wide }, (_, i) => { const a = -Math.PI + i / wide * TAU; return a - 0.4 * Math.sin(a); });
  const dir = (lat, lon) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  const lats = steps(Math.PI / 2 - 0.001, -Math.PI / 2 + 0.001, Math.round(50 * grain)); // north to south winds outward
  const dirs = lats.flatMap((a) => lons.map((b) => dir(a, b)));
  const skull = tint(grid(lats, lons, (a, b) => headPoint(...dir(a, b)), { wrap: true }), (_, i) => pigment(...dirs[i]));
  return groomed(skull, (p, n, i) => headHair(...dirs[i], p));
}

function buildHeadWisps() {
  const parts = [], around = (count, skip) => wisps(count, (i) => {
    const [x, y, z] = golden(i, count), { p, n } = headFrame(x, y, z), h = headHair(x, y, z, p);
    if (skip(x, y, z, h)) return null;
    return { p, n, flow: h.flow, color: pigment(x, y, z), cream: h.cream, shade: h.shade, length: 0.34 + 0.15 * h.cheek, width: 0.016 + 0.005 * h.cheek, lift: 0.24 + 0.08 * h.cheek, curl: 0.45 };
  });
  parts.push(around(3400, (x, y, z, h) => h.cheek < 0.3), around(620, (x, y, z, h) => z > 0.2 && (h.eye < 1.25 || h.muzzle > 0.05) || h.cheek >= 0.3));
  // A windswept crown tuft.
  const at = new THREE.Vector3();
  parts.push(wisps(90, (i) => {
    const t = (i * 0.618) % 1, { p, n } = headFrame(...at.set(-0.13 + 0.3 * t + 0.04 * strand(i), 1, 0.16 + 0.1 * strand(i + 9)).normalize());
    return { p, n, flow: new THREE.Vector3(1.5 * (t - 0.42), 0.4, 0.5), color: mix(FUR, DUSK, 0.4), length: 0.9 - 0.6 * Math.abs(t - 0.45), width: 0.022, lift: 1.5, curl: 0.5 };
  }));
  return above(fuse(parts), -3.45);
}

function buildEar(side, grain) {
  const H = 2.75, W = 1.42, at = (v, u, thick) => {
    const w = (W * (1 - v ** 1.9) ** 0.8 + 0.05 * (1 - v)) * lerp(0.72, 1, smooth(0, 0.3, v)), cup = 0.62 * (1 - v * 0.55);
    const rim = 1 - u * u;
    return [u * w + side * 0.5 * v * v, v * H, -cup * rim - thick * (0.3 * Math.sqrt(rim) * (1 - v * 0.6) + 0.02) - 0.16 * v * v];
  };
  const vs = [...steps(0, 0.8, Math.round(12 * grain)), 0.86, 0.91, 0.95, 0.98, 0.999], us = steps(-1, 1, 2 * Math.round(11 * grain)).map((u) => Math.sin(u * Math.PI / 2));
  const uv = vs.flatMap((v) => us.map((u) => [v, u]));
  const front = grid(vs, us, (v, u) => at(v, u, 0), { out: () => [0, 0, 1] });
  const back = grid(vs, us, (v, u) => at(v, u, 1), { out: () => [0, 0, -1] });
  const inner = (v, u) => smooth(0.9, 0.6, Math.abs(u)) * smooth(0.94, 0.74, v);
  const up = new THREE.Vector3(0, 1, 0);
  const skin = fuse([
    groomed(tint(front, (_, i) => mix(mix(FUR, MIST, 0.3), mix(ROSE, PINK, uv[i][0] * 1.3).multiplyScalar(1.2), inner(...uv[i]))), (p, n, i) => {
      const [v, u] = uv[i], bare = inner(v, u);
      return { flow: new THREE.Vector3(u * 0.9, 1, 0), length: lerp(0.2, 0.05, bare), lean: 0.8, shade: lerp(1, 0.9 + 0.9 * v, bare) };
    }),
    groomed(tint(back, (_, i) => mix(FUR, DUSK, 0.35 + uv[i][0] * 0.5)), () => ({ flow: up, length: 0.2, lean: 1 })),
  ]);
  // Long cream fluff spills out of the inner corner and a fine fringe softens the rim.
  const fluff = wisps(190, (i) => {
    const t = (i * 0.618) % 1, u = -side * (0.9 - t * 1.05), v = 0.04 + 0.16 * ((i * 0.371) % 1) + 0.16 * t;
    return { p: new THREE.Vector3(...at(v, u, -0.1)), n: new THREE.Vector3(0, 0, 1), flow: new THREE.Vector3(-u * 0.5 + side * 0.25, 1, 0), color: BUTTER, cream: 1, shade: 0.9, length: 1.2 - 0.65 * t, width: 0.02, lift: 0.42, curl: 0.4 };
  });
  const fringe = wisps(190, (i) => {
    const v = 0.03 + 0.95 * ((i * 0.618) % 1), edge = i % 2 ? 1 : -1;
    return { p: new THREE.Vector3(...at(v, edge * 0.97, 0.5)), n: new THREE.Vector3(edge * 0.5, 0.2, 0.8).normalize(), flow: new THREE.Vector3(edge * 0.55, 1, 0), color: mix(FUR, DUSK, 0.2), length: 0.24, width: 0.014, lift: 0.1 };
  });
  return [skin, fuse([fluff, fringe])];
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
  const s = upper ? 1 : -1, lats = [-0.02, 0.022, 0.05, 0.12, 0.42, 0.7, 1.0, 1.3, Math.PI / 2 - 0.001], lons = ring(40);
  const g = grid(lats, lons, (a, b) => { const r = a < 0 ? 1.035 : a < 0.06 ? 1.07 : 1.075; return [r * Math.cos(a) * Math.sin(b), s * r * Math.sin(a), r * Math.cos(a) * Math.cos(b)]; }, { out: (x, y, z) => [x, y, z], wrap: true });
  tint(g, (_, i) => { const row = Math.floor(i / 40); return row < 2 ? INK : mix(upper ? MIST : FUR, FUR, row / 5); });
  return groomed(g, (p, n, i) => ({ flow: new THREE.Vector3(p.x, s * 0.4, -1), length: i < 80 ? 0 : i < 120 ? 0.035 : 0.07, lean: 1, shade: upper ? 0.92 : 0.72 }));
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
  parts.push(tint(tube([on(0, -0.84, 0.07), on(0, -1.0, 0.07), on(0, -1.14, 0.07)], 0.045, 8, 6), line));
  for (const s of [-1, 1]) {
    parts.push(tint(tube([on(0, -1.12, 0.07), on(s * 0.2, -1.33, 0.07), on(s * 0.5, -1.38, 0.07), on(s * 0.78, -1.22, 0.06), on(s * 0.9, -1.04, 0.02)], 0.048, 20, 6), line));
    for (const [x, y] of [[0.5, -0.86], [0.74, -0.98], [0.56, -1.1], [0.82, -0.78]]) parts.push(tint(place(ball(0.04, 8, 6), on(s * x, y, 0.06)), mix(BUTTER, INK, 0.35)));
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
      const k = (1 - 0.92 * t) * lerp(0.6, 1, smooth(0, 0.08, t));
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    parts.push(tint(g, "#fffaf0"));
  };
  for (const s of [-1, 1]) {
    for (const [y, rise, len] of [[-0.78, 0.75, 4.4], [-0.96, 0.05, 4.7], [-1.1, -0.7, 4.3]]) whisker([s * 0.75, y, 3.05], [s * 2.5, y + rise * 0.7 + 0.28, 4.1], [s * (0.75 + len), y + rise - 0.3, 2.9], 0.026);
    for (const [x, lean] of [[1.35, 0.25], [1.75, 0.75]]) whisker([s * x, 1.5, 2.35], [s * (x + lean * 0.4), 2.3, 3.0], [s * (x + lean * 1.5), 3.0, 2.8], 0.02);
  }
  return fuse(parts);
}

// Paw origin sits on the table below the palm; the toes reach PAW_TIP forward.
function buildPaw(grain) {
  const part = (r, n, m) => ball(r, Math.round(n * grain), Math.round(m * grain));
  const fur = [], pads = [], toes = [[-0.78, 0.56], [-0.28, 0.9], [0.28, 0.9], [0.78, 0.56]];
  const palm = part(1, 34, 18), p = palm.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * 1.1, 0.72 + y * (y < 0 ? 0.7 : 0.62), p.getZ(i) * 1.22 - 0.12); }
  palm.computeVertexNormals();
  fur.push(tint(palm, VANILLA));
  for (const [x, z] of toes) {
    fur.push(tint(place(part(0.42, 20, 13), [x, 0.5, z], [0, 0, 0], [0.88, 1.12, 1.18]), VANILLA));
    // Beans sit low on the toe front, so a little pink shows even at rest.
    pads.push(tint(place(ball(0.21, 12, 8), [x * 1.02, 0.15, z + 0.17], [0.5, 0, 0], [1.05, 0.52, 1.1]), PINK));
  }
  for (const [x, z, r] of [[0, 0.05, 0.42], [-0.3, -0.2, 0.3], [0.3, -0.2, 0.3]]) pads.push(tint(place(ball(r, 14, 8), [x, 0.12, z], [0, 0, 0], [1, 0.34, 0.86]), ROSE));
  // Velvet over the knuckles, a little longer where the paw meets the leg. The clefts between the toes fall into shade.
  const clefts = [-0.56, 0, 0.56], coat = fuse(fur), down = new THREE.Vector3();
  groomed(coat, (p) => {
    const cleft = Math.max(...clefts.map((x) => bell(p.x - x, 0.1))) * smooth(0.35, 0.8, p.z) * smooth(1.25, 0.5, p.y);
    return { flow: down.set(p.x * 0.35, -0.35, 1), length: lerp(0.16, 0.1, smooth(0.3, 0.9, p.z)) * smooth(0, 0.22, p.y), lean: 0.8, cream: 1, shade: (1 - 0.62 * cleft) * (0.45 + 0.55 * smooth(0, 0.55, p.y)) };
  });
  return [coat, fuse(pads)].map((g) => { // rest flat on the tabletop, toes never past the tip
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { p.setY(i, Math.max(0.012, p.getY(i))); p.setZ(i, Math.min(PAW_TIP, p.getZ(i))); }
    return g;
  });
}

// Unit-long foreleg along +Z, stretched between shoulder and paw when posed.
function buildArm(grain) {
  const turns = Math.round(30 * grain), ts = steps(0, 1, Math.round(26 * grain)), around = ring(turns), radius = (t) => lerp(1.08, 0.8, smooth(0, 0.85, t)) * Math.sqrt(1 - clamp((t - 0.93) / 0.071) ** 2 * 0.9);
  const g = grid(ts, around, (t, a) => [Math.cos(a) * radius(t), Math.sin(a) * radius(t) * 0.94, t], { out: (x, y) => [x, y, 0], wrap: true });
  const along = new THREE.Vector3(0, 0, 1);
  // The leg is about four and a half units tall at rest, which sets the strand spacing.
  return groomed(tint(g, (p, i) => mix(FUR, DUSK, 0.35 * (1 - ts[Math.floor(i / turns)]))), (p, n, i) => {
    const t = ts[Math.floor(i / turns)];
    return { flow: along, length: 0.24, lean: 0.9, cream: smooth(0.6, 0.76, t), shade: (0.55 + 0.45 * smooth(-0.9, 0.5, p.y)) * (0.6 + 0.4 * smooth(0, 0.35, t)) };
  }, 4.5);
}

// How much of the sky her own head hides from a point on the chest or back.
const underHead = (p, n) => {
  const d = new THREE.Vector3(-p.x, HEAD_Y - p.y, -p.z), l = d.length();
  return 1 - 0.85 * clamp((d.dot(n) / l + 0.35) / 1.35) * clamp((3.5 / l) ** 2);
};
function buildBody(grain) {
  // A round back, and a chest that carries the head forward over the table.
  const parts = [], lumps = [[0, 1.5, -4.1, 4.15, 4.1, 3.5, 64, 30], [0, 1.7, -1.5, 2.7, 2.5, 2.3, 44, 22]];
  lumps.forEach(([cx, cy, cz, rx, ry, rz, nu, nv], k) => {
    const g = grid(steps(k ? -0.74 : -0.42, Math.PI / 2 - 0.001, Math.round(nv * grain)), ring(Math.round(nu * grain)), (a, b) => [cx + rx * Math.cos(a) * Math.sin(b), Math.max(0.01, cy + ry * Math.sin(a)), cz + rz * Math.cos(a) * Math.cos(b)], { out: (x, y, z) => [x - cx, y - cy + 0.2, z - cz], wrap: true });
    const flow = new THREE.Vector3();
    parts.push(groomed(tint(g, (p, i) => k ? FUR : mix(FUR, DUSK, smooth(1, 5, p.getY(i)) * 0.8)), (p, n) => ({
      flow: flow.set((p.x - cx) / rx * 0.6, -0.9, k ? 0.1 : -0.35), length: (k ? 0.34 : 0.38) * smooth(0, 0.5, p.y), lean: 1,
      cream: k ? smooth(2.0, 1.4, Math.abs(p.x)) : 0, shade: underHead(p, n) * (0.4 + 0.6 * smooth(0, 1.4, p.y)),
    })));
  });
  return fuse(parts);
}
function buildRuff() {
  const ruff = fuse([[0, 1.5, -4.1, 4.15, 4.1, 3.5, 900, 0], [0, 1.7, -1.5, 2.7, 2.5, 2.3, 1000, 1]].map(([cx, cy, cz, rx, ry, rz, count, k]) => wisps(count, (i) => {
    const [x, y, z] = golden(i, count), p = new THREE.Vector3(cx + x * rx, cy + y * ry, cz + z * rz);
    if (p.y < 0.5 || (k ? z < 0 : z < -0.6)) return null;
    const n = new THREE.Vector3(x / rx, y / ry, z / rz).normalize();
    return { p, n, flow: new THREE.Vector3(x * 0.6, -0.9, k ? 0.1 : -0.35), color: k ? FUR : mix(FUR, DUSK, smooth(1, 5, p.y) * 0.8), cream: k ? smooth(2.0, 1.4, Math.abs(p.x)) : 0, shade: underHead(p, n), length: k ? 0.55 : 0.42, width: 0.022, lift: 0.26 };
  })));
  return above(ruff, 0.1);
}

function buildTail(grain) {
  const rows = Math.round(40 * grain), sides = Math.round(20 * grain);
  const path = new THREE.CatmullRomCurve3([[0, 0, 0], [-1.3, 0.3, 0.3], [-2.2, 1.9, 0.2], [-2.0, 3.9, -0.1], [-2.5, 5.6, 0], [-3.5, 6.0, 0.3]].map((p) => new THREE.Vector3(...p)));
  const size = (t) => lerp(0.5, 0.78, smooth(0, 0.75, t)) * Math.sqrt(Math.max(0, 1 - smooth(0.86, 1, t) ** 2));
  const g = new THREE.TubeGeometry(path, rows, 1, sides), p = g.attributes.position, c = new THREE.Vector3(), row = (i) => Math.floor(i / (sides + 1)) / rows;
  for (let i = 0; i < p.count; i++) {
    const r = size(row(i));
    path.getPointAt(row(i), c);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
  }
  g.computeVertexNormals();
  const along = new THREE.Vector3(), q = new THREE.Vector3(), b = new THREE.Vector3(), white = (t) => smooth(0.74, 0.83, t);
  const dark = (t) => mix(DUSK, FUR, t);
  groomed(tint(g, (_, i) => dark(row(i))), (p0, n, i) => { path.getTangentAt(clamp(row(i)), along); return { flow: along, length: 0.42, lean: 0.8, cream: white(row(i)) }; });
  return [g, above(wisps(620, (i) => {
    const t = 0.03 + 0.94 * ((i * 0.7548777) % 1), a = i * 0.5698403 * TAU;
    path.getPointAt(t, c); path.getTangentAt(t, along);
    q.set(0, 0, 1).addScaledVector(along, -along.z).normalize(); b.crossVectors(along, q);
    const n = q.clone().multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
    return { p: c.clone().addScaledVector(n, size(t)), n, flow: along.clone(), color: dark(t), cream: white(t), length: 0.66, width: 0.022, lift: 0.42 };
  }), -0.25)];
}

/** `grain` scales how finely the skins are cut. The coat repeats them once per layer. */
export function createCat(grain = 1) {
  const fur = new THREE.MeshPhysicalMaterial({ name: "kitten-fur", vertexColors: true, roughness: 0.9, metalness: 0, sheen: 0.7, sheenRoughness: 0.42, sheenColor: "#9fb0d0" });
  const soft = new THREE.MeshPhysicalMaterial({ name: "kitten-pads", vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const eye = new THREE.MeshPhysicalMaterial({ name: "kitten-eyes", vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });
  const shine = new THREE.MeshBasicMaterial({ name: "kitten-eye-shine", color: "#ffffff", vertexColors: true, transparent: true, depthWrite: false });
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
  mesh("cat-skull", buildHead(grain), fur, head);
  mesh("cat-wisps-head", buildHeadWisps(), fur, head, false);
  mesh("cat-face", buildFace(), soft, head, false);
  mesh("cat-whiskers", buildWhiskers(), wire, head, false);
  const eyeball = buildEyeball(), upper = buildLid(true), lower = buildLid(false);
  const pupil = tint(grid([0.001, 0.18, 0.36, 0.54], ring(36), (a, t) => {
    const x = Math.sin(a) * Math.cos(t) * 0.96, y = Math.sin(a) * Math.sin(t) * 1.14;
    return [x, y, Math.sqrt(1.022 ** 2 - x * x - y * y)];
  }, { out: () => [0, 0, 1], wrap: true }), "#07080d");
  for (const s of [-1, 1]) {
    const tag = s < 0 ? "left" : "right", [skin, fluff] = buildEar(s, grain), ear = mesh(`cat-ear-${tag}`, skin, fur, head);
    ear.position.set(s * 1.98, 1.62, 0.05);
    mesh(`cat-wisps-ear-${tag}`, fluff, fur, ear, false);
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
    const g = grid([0.001, r * 0.86, r * 1.12], ring(28), (a, t) => {
      const k = a / (Math.abs(Math.cos(t)) ** 3 + Math.abs(Math.sin(t)) ** 3) ** (1 / 3); // a window, rounded by the lens
      return new THREE.Vector3(Math.sin(k) * Math.cos(t), Math.sin(k) * Math.sin(t), Math.cos(k)).multiplyScalar(1.085).applyQuaternion(turn).toArray();
    }, { out: (...p) => p, wrap: true });
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(s * EYE.x, EYE.y, EYE.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * EYE.yaw, 0)), new THREE.Vector3(EYE.r, EYE.r, EYE.r * EYE.depth)));
    const fade = new Float32Array(g.attributes.position.count * 4).fill(1);
    for (let i = 56; i < 84; i++) fade[i * 4 + 3] = 0;
    return g.setAttribute("color", new THREE.BufferAttribute(fade, 4));
  };
  mesh("cat-shine", fuse([-1, 1].flatMap((s) => [spark(s, -0.24 - s * 0.12, 0.36, 0.165), spark(s, 0.26 - s * 0.12, -0.32, 0.07)])), shine, head, false);

  mesh("cat-wisps-body", buildRuff(), fur, mesh("cat-body", buildBody(grain), fur, cat), false);
  const [tailSkin, tailHair] = buildTail(grain), tail = mesh("cat-tail", tailSkin, fur, cat);
  mesh("cat-wisps-tail", tailHair, fur, tail, false);
  tail.position.set(-2.6, 0.75, -6);
  const [pawFur, pawPads] = buildPaw(grain), arm = buildArm(grain);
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
