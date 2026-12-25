import * as T from "three";
import { group, mesh, box, disc, ball, hoop, line } from "./assets.js";

// The harbor beyond the bistro: mossy islets with coastal pines and cherries,
// a vermilion gate standing in the shallows, buoys and one small sail. All of
// it is painted per vertex and joins the backdrop's single draw. Whatever
// floats carries a `drift` attribute, so the swell moves it on the GPU.
const SEA = -1.0115;
const C = (hex) => new T.Color(hex);
const wet = C(0x6b4a45), rock = C(0xc08a62), sand = C(0xf2cf94), moss = C(0x5fae5a), sunny = C(0xb9dc63),
  shade = C(0x1f6a5c), needle = C(0x3f9a68), tip = C(0x9fd66c),
  rose = C(0xd05a92), blush = C(0xff9fc4), petal = C(0xfff0ea);
const vermilion = 0xf0492c, coral = 0xd8402c, bark = 0x6d4335, ink = 0x3a2a3c, foam = 0xe9fff6, timber = 0xb06a3c;
const out = new T.Color(), turf = new T.Color(), at = new T.Vector3(), up = new T.Vector3();
const smooth = (a, b, v) => {
  const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Paint a shape from each vertex's place and slope. */
function paint(m, color) {
  const { position, normal } = m.geometry.attributes, colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    color(at.fromBufferAttribute(position, i), up.fromBufferAttribute(normal, i)).toArray(colors, i * 3);
  m.geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  return m;
}

// [reach, height] from below the waterline to the crown. The ledge halfway up
// gives the rock two storeys, with the moss spilling over the upper one.
const PROFILE = [[1.12, -0.35], [1.04, 0], [0.99, 0.2], [0.86, 0.3], [0.8, 0.62], [0.7, 0.86], [0.48, 1], [0.22, 1.07], [0, 1.09]];
/** The top of a mound `r` of the way out from its middle. */
const crown = (tall, r) => SEA + tall * (r < 0.48 ? 1.09 - 0.19 * r : 1 - (r - 0.48) * 0.64);

function mound(g, x, z, w, tall, seed, n = 15) {
  const points = PROFILE.map(([r, y]) => new T.Vector2(r, y));
  const geo = new T.LatheGeometry(points, n);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    const a = Math.atan2(at.x, at.z), r = Math.hypot(at.x, at.z);
    // Whole-number waves meet themselves at the seam.
    const k = 1 + r * (0.12 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 3 - seed * 2.1) + 0.055 * Math.sin(a * 5 + seed * 3.7));
    p.setXYZ(i, at.x * k * w, at.y * tall * (1 + 0.1 * r * Math.sin(a * 3 + seed)), at.z * k * w * 0.8);
  }
  geo.computeVertexNormals();
  // The first and last columns share a place, so they share a normal too.
  const { normal } = geo.attributes, last = n * PROFILE.length;
  for (let j = 0; j < PROFILE.length; j++) {
    at.fromBufferAttribute(normal, j).add(up.fromBufferAttribute(normal, last + j)).normalize();
    normal.setXYZ(j, at.x, at.y, at.z);
    normal.setXYZ(last + j, at.x, at.y, at.z);
  }
  const m = paint(mesh(g, geo, 0xffffff, x, SEA, z), (v, n) => {
    const h = v.y / tall;
    out.copy(wet).lerp(rock, smooth(0.02, 0.24, h)).lerp(sand, 0.55 * smooth(0.55, 0.95, n.y) * (1 - smooth(0.4, 0.6, h)));
    const grass = smooth(0.42, 0.72, h + 0.09 * Math.sin(v.x * 5 + seed) + 0.07 * Math.sin(v.z * 7));
    return out.lerp(turf.copy(moss).lerp(sunny, smooth(0.55, 1, n.y) * (0.45 + 0.4 * smooth(-w, w, -v.x))), grass);
  });
  surf(g, x, z, w * 1.12, w * 0.9, seed);
  return m;
}
/** A broken line of foam that breathes with the swell. */
function surf(g, x, z, w, d, seed) {
  const n = 22, positions = [], index = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + 0.12 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 3 - seed * 2.1) + 0.05 * Math.sin(a * 5 + seed * 3.7);
    const thick = 0.07 + 0.075 * (0.5 + 0.5 * Math.sin(a * 4 + seed * 5));
    positions.push(Math.sin(a) * k * w, 0, Math.cos(a) * k * d, Math.sin(a) * (k * w + thick), 0, Math.cos(a) * (k * d + thick));
    // Whole-number waves meet themselves at the seam here too.
    if (i < n && i % 7 !== 6) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((n + 1) * 4), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  float(mesh(g, geo, foam, x, SEA + 0.03, z), x, z, seed, -1);
}

/** Mark a shape or group to ride the swell. Below 0 it only breathes, above 1 it sails. */
function float(root, x, z, phase, kind = 1) {
  root.traverse((m) => {
    if (!m.isMesh) return;
    const n = m.geometry.attributes.position.count, d = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) d.set([x, z, phase, kind], i * 4);
    m.geometry.setAttribute("drift", new T.BufferAttribute(d, 4));
  });
}

/** One soft cloud of leaves, flat underneath, lit from above. */
function pad(g, low, mid, high, x, y, z, w, h, seed, n = 9) {
  const m = mesh(g, new T.SphereGeometry(1, n, 6), 0xffffff, x, y, z);
  const p = m.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i);
    const k = 1 + 0.1 * Math.sin(3 * Math.atan2(at.x, at.z) + seed);
    p.setXYZ(i, at.x * k, at.y < 0 ? at.y * 0.45 : at.y, at.z * k);
  }
  m.geometry.computeVertexNormals();
  m.scale.set(w, h, w * 0.86);
  return paint(m, (v) => out.copy(low).lerp(mid, smooth(-0.45, 0.2, v.y)).lerp(high, smooth(0.25, 1, v.y - v.x * 0.25)));
}
/** A wind-swept coastal pine: a leaning trunk under layered shelves. */
function pine(g, x, y, z, size, lean, seed) {
  const t = group(g, x, y, z);
  t.scale.setScalar(size);
  t.rotation.y = seed;
  line(t, bark, [[0, -0.15, 0], [lean * 0.24, 0.5, 0.05], [lean * 0.1, 1, 0], [lean * 0.48, 1.55, 0]], 0.085);
  line(t, bark, [[lean * 0.16, 0.8, 0], [-lean * 0.4, 1.04, 0.08]], 0.05);
  for (const [dx, dy, dz, w, h] of [[-0.52, 1.06, 0.1, 0.48, 0.24], [0.5, 1.22, -0.12, 0.6, 0.27], [0.02, 1.5, 0.1, 0.6, 0.3], [0.52, 1.83, 0, 0.42, 0.28]])
    pad(t, shade, needle, tip, dx * lean, dy, dz, w, h, seed + dx * 5);
}
/** A small cherry in bloom, a cousin of the night market's great trees. */
function cherry(g, x, y, z, size, seed) {
  const t = group(g, x, y, z);
  t.scale.setScalar(size);
  t.rotation.y = seed;
  line(t, bark, [[0, -0.15, 0], [0.1, 0.42, 0], [-0.04, 0.85, 0.03]], 0.1);
  line(t, bark, [[0.06, 0.5, 0], [0.42, 0.95, 0.05]], 0.055);
  for (const [dx, dy, dz, w] of [[0, 1.28, 0, 0.62], [-0.52, 1.06, 0.12, 0.42], [0.55, 1.1, 0.06, 0.45], [0.06, 1.02, 0.46, 0.4], [-0.1, 1.08, -0.44, 0.42], [0.18, 1.66, 0, 0.42]])
    pad(t, rose, blush, petal, dx, dy, dz, w, w * 0.84, seed + dx * 7, 8);
}
function stones(g, from, to, n) {
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, x = from[0] + (to[0] - from[0]) * u, z = from[1] + (to[1] - from[1]) * u + 0.13 * Math.sin(i * 2.9);
    disc(g, i % 2 ? 0xd9c3a4 : 0xc4a98f, x, SEA + 0.04, z, 0.2 + 0.04 * (i % 3), 0.2, 0.25, 8);
  }
}
/** A gate standing in the shallows. The top beam sweeps up at its ends. */
function torii(g, x, z, size, turn) {
  const t = group(g, x, SEA, z);
  t.scale.setScalar(size);
  t.rotation.y = turn;
  for (const i of [-1, 1]) {
    const post = disc(t, vermilion, i * 0.82, 1.02, 0, 0.1, 2.3, 0.13, 10);
    post.rotation.z = i * 0.055;
    disc(t, ink, i * 0.88, 0.1, 0, 0.17, 0.34, 0.19, 10);
    for (const j of [-1, 1]) {
      disc(t, vermilion, i * 0.86, 0.36, j * 0.36, 0.055, 1.1, 0.065, 7);
      disc(t, ink, i * 0.86, 0.93, j * 0.36, 0.075, 0.06, 0.075, 7);
    }
    box(t, coral, i * 0.86, 0.55, 0, 0.09, 0.09, 0.86);
  }
  box(t, coral, 0, 1.66, 0, 2.12, 0.15, 0.14);
  box(t, 0xffc765, 0, 1.9, 0.02, 0.24, 0.36, 0.1);
  for (const [c, y, h, d, w] of [[vermilion, 2.13, 0.17, 0.24, 2.62], [ink, 2.27, 0.11, 0.36, 2.86]]) {
    const beam = mesh(t, new T.BoxGeometry(w, h, d, 8, 1, 1), c, 0, y, 0), p = beam.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.13 * (p.getX(i) / (w / 2)) ** 2);
    beam.geometry.computeVertexNormals();
  }
  surf(g, x - 0.86 * size * Math.cos(turn), z + 0.86 * size * Math.sin(turn), 0.25 * size, 0.5 * size, 1);
  surf(g, x + 0.86 * size * Math.cos(turn), z - 0.86 * size * Math.sin(turn), 0.25 * size, 0.5 * size, 4);
}
function buoy(g, x, z, phase) {
  const b = group(g, x, SEA, z);
  ball(b, coral, 0, 0.06, 0, 0.34, 0.24, 0.34, 10);
  disc(b, foam, 0, 0.27, 0, 0.24, 0.17, 0.29, 10);
  disc(b, vermilion, 0, 0.45, 0, 0.18, 0.2, 0.235, 10);
  disc(b, foam, 0, 0.62, 0, 0.1, 0.16, 0.17, 10);
  ball(b, 0xffd25a, 0, 0.76, 0, 0.095, 0.095, 0.095, 7);
  hoop(b, foam, 0, 0.01, 0, 0.42, 0.028);
  float(b, x, z, phase);
}
/** Cloth as one curved sheet with two sides. */
function sail(g, c, points, belly) {
  const [a, b, d] = points.map((v) => new T.Vector3(...v)), positions = [], index = [], n = 5;
  for (const side of [0.012, -0.012])
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n;
        at.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(d, v);
        positions.push(at.x + side + belly * 9 * u * v * (1 - u - v) + belly * 1.6 * (1 - u - v) * (u + v), at.y, at.z);
      }
  const row = (i) => i * (n + 1) - (i * (i - 1)) / 2, half = positions.length / 6;
  for (const back of [0, 1])
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        const p = row(i) + j + back * half, q = row(i + 1) + j + back * half;
        for (const t of j < n - i - 1 ? [[p, q, p + 1], [q, q + 1, p + 1]] : [[p, q, p + 1]]) index.push(...(back ? t.reverse() : t));
      }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return mesh(g, geo, c, 0, 0, 0);
}
function sailboat(g, x, z, size, turn) {
  const pivot = group(g, x, SEA, z), b = group(pivot);
  b.rotation.y = turn;
  b.scale.setScalar(size);
  const hull = (c, y, w, l, h) => {
    const m = mesh(b, new T.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c, 0, y, 0);
    m.scale.set(w, h, l);
  };
  hull(timber, 0.3, 0.42, 1.06, 0.44);
  hull(0x7c4530, 0.18, 0.4, 1.02, 0.34);
  disc(b, 0xe8b070, 0, 0.3, 0, 1, 0.05, 1, 14).scale.set(0.43, 1, 1.08);
  disc(b, 0x8a5136, 0, 0.33, 0, 1, 0.02, 1, 14).scale.set(0.33, 1, 0.94);
  for (const i of [-0.4, 0.45]) box(b, 0xe8b070, 0, 0.36, i, 0.66, 0.05, 0.16);
  disc(b, bark, 0, 1.24, 0.12, 0.026, 1.86, 0.04, 6);
  line(b, bark, [[0, 0.56, 0.14], [0.05, 0.53, -0.4], [0, 0.56, -0.96]], 0.022);
  sail(b, 0xfff3dc, [[0, 2.1, 0.1], [0, 0.6, 0.06], [0, 0.62, -0.94]], 0.2);
  sail(b, 0xf4694a, [[0, 1.9, 0.17], [0, 0.56, 0.98], [0, 0.6, 0.24]], 0.16);
  box(b, 0xffc765, 0, 2.2, 0.03, 0.02, 0.12, 0.24);
  float(pivot, x, z, 2.1, 2);
}
/** A fisher's hut on short legs, one lamp in the window. */
function hut(g, x, y, z, turn) {
  const h = group(g, x, y, z);
  h.rotation.y = turn;
  box(h, 0xf4dcb2, 0, 0.24, 0, 0.6, 0.44, 0.5);
  box(h, 0xffc04a, 0.12, 0.26, 0.255, 0.16, 0.17, 0.02);
  box(h, bark, -0.14, 0.18, 0.255, 0.16, 0.32, 0.02);
  for (const i of [-1, 1]) {
    const side = box(h, 0x35607a, 0, 0.56, i * 0.17, 0.82, 0.06, 0.46);
    side.rotation.x = i * 0.62;
  }
  box(h, coral, 0, 0.7, 0, 0.86, 0.06, 0.1);
}

/** Where the gate stands. The sea lays its sunlight in front of it. */
export const GATE = [-12.75, -6.95];
/** Lay out the harbor. `grand` leaves room for the terrace and the VIP wing. */
export function islets(g, grand, low) {
  // Left: the gate, with stones leading to a cherry islet at the window's edge.
  torii(g, ...GATE, 0.94, 0.24);
  mound(g, -14.5, -3.7, 1.5, 0.85, 1.3);
  cherry(g, -14.05, crown(0.85, 0.2), -3.7, 1.02, 0.7);
  pine(g, -15.2, crown(0.85, 0.4), -3.9, 0.95, -1, 0.3);
  stones(g, [-13.8, -5.1], [-13.2, -6.2], 3);
  // Behind the pavilion: a long pine ridge, a cherry knoll and a fisher's hut.
  mound(g, -6.9, -12, 2.5, 0.95, 4.2, 18);
  pine(g, -8.2, crown(0.95, 0.45), -11.8, 0.98, 1, 0.2);
  pine(g, -5.6, crown(0.95, 0.5), -12.1, 0.8, 1, 0.9);
  cherry(g, -6.9, crown(0.95, 0.1), -11.7, 0.9, 2);
  mound(g, -0.2, -13, 1.9, 0.75, 2.6);
  cherry(g, -0.9, crown(0.75, 0.3), -12.9, 0.86, 4);
  pine(g, 0.7, crown(0.75, 0.4), -13, 0.84, -1, 0.1);
  mound(g, 6.6, -12.1, 2.3, 0.85, 5.9, 18);
  hut(g, 6.1, crown(0.85, 0.2), -11.7, 0.25);
  pine(g, 7.7, crown(0.85, 0.45), -12.1, 0.95, 1, 0.5);
  cherry(g, 5, crown(0.85, 0.6), -12.1, 0.72, 1);
  stones(g, [8.9, -11.5], [10.5, -10.7], 4);
  // Right: open water for the sail, then a wind-bent pine on its own rock.
  sailboat(g, 12.9, -7.7, 1.12, 1.2);
  mound(g, 14.4, -3.4, 1.42, 0.85, 3.4);
  pine(g, 13.9, crown(0.85, 0.2), -3.3, 1.04, -1, 0.2);
  cherry(g, 14.9, crown(0.85, 0.4), -3.6, 0.78, 3);
  const buoys = [[-12.7, -0.9], [11.8, -5.2], [-10.3, -6.6], [12.9, 1.7]];
  if (!grand) {
    // The first stall floats alone, so the near water has room for two more.
    mound(g, -10.9, -4.4, 1.2, 0.6, 0.4);
    pine(g, -10.8, crown(0.6, 0.1), -4.5, 0.86, 1, 0.4);
    mound(g, 10.6, -5, 1.25, 0.6, 2.2);
    cherry(g, 10.6, crown(0.6, 0.1), -5, 0.9, 1.6);
    buoys.push([-11.2, 1.8], [9.7, -1.8]);
  }
  buoys.forEach(([x, z], i) => buoy(g, x, z, i * 1.7));
  if (low) return;
  // Far across the bay, seen only from the opening shot.
  for (const [x, z, w, tall, seed] of [[-13, -17.5, 2.6, 1.3, 1], [-3.6, -19, 3, 1.1, 2], [4.6, -18.4, 2.2, 0.9, 3], [12.6, -16.8, 2.8, 1.4, 4]]) {
    mound(g, x, z, w, tall, seed);
    pine(g, x - w * 0.3, crown(tall, 0.3), z, 1.25, 1, seed);
    cherry(g, x + w * 0.35, crown(tall, 0.35), z, 1.05, seed);
  }
}

/**
 * The backdrop's material. Shapes without a mooring stay put, and the clock
 * stops with reduced motion.
 */
export function tide(scenery, animated) {
  scenery.traverse((m) => {
    if (m.isMesh && !m.geometry.attributes.drift)
      m.geometry.setAttribute("drift", new T.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 4), 4));
  });
  const time = { value: 0 }, material = new T.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = time;
    shader.vertexShader = "attribute vec4 drift;\nuniform float time;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      if (drift.w != 0.) {
        vec3 q = transformed - vec3(drift.x, ${SEA}, drift.y);
        float beat = time * 1.25 + drift.z;
        if (drift.w < 0.) q.xz *= 1. + .035 * sin(beat);
        else {
          vec2 roll = vec2(.1, .07) * sin(vec2(beat, beat * .81 + 1.)) / drift.w;
          q.x -= roll.x * q.y;
          q.z += roll.y * q.y;
          q.y += roll.x * q.x + .055 * sin(beat * 1.3);
          if (drift.w > 1.) q += vec3(1.05, 0., -.55) * sin(time * .13);
        }
        transformed = vec3(drift.x, ${SEA}, drift.y) + q;
      }`);
  };
  animated.push((t) => (time.value = t));
  return material;
}
