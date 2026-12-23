// Porto Vela itself: circuit furniture, tunnel, bridge, cliffs, harbour and city.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { track, sample, LENGTH, COUNT, STEP } from "./track.js";
import { corners, line } from "./sim.js";
import { fbm, noise, SKY_TURN } from "./assets.js";
import { TUNNEL } from "./look.js";

const { abs, min, max, hypot, floor, ceil, sin, cos, PI, sqrt } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = d => ((d % LENGTH) + LENGTH) % LENGTH;
export const WALL = 11.05;
export const BRIDGE = [1024, 1692], TOWERS = [1152, 1564];
const inside = (d, [a, b], pad = 0) => { d = mod(d); return d > a - pad && d < b + pad; };
// Street circuit sections carry fences, boards and lamps. The corniche does not.
const urban = d => { d = mod(d); return d < 1000 || d > 4630; };

export function place(d, x = 0, y = 0, out = new THREE.Vector3()) {
  const tx = sample(track.tx, d), tz = sample(track.tz, d);
  return out.set(sample(track.px, d) - tz * x, sample(track.py, d) + y, sample(track.pz, d) + tx * x);
}
export const heading = d => Math.atan2(-sample(track.tx, d), -sample(track.tz, d));

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// --- Height field ----------------------------------------------------------
const CELL = 40, grid = new Map();
for (let i = 0; i < COUNT; i += 2) {
  const key = floor(track.px[i] / CELL) * 4096 + floor(track.pz[i] / CELL);
  grid.has(key) ? grid.get(key).push(i) : grid.set(key, [i]);
}
export function nearest(x, z, reach = 5) {
  const a = floor(x / CELL), b = floor(z / CELL);
  let best = 1e12, at = -1;
  for (let r = 0; r <= reach; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (max(abs(i), abs(j)) !== r) continue;
      for (const q of grid.get((a + i) * 4096 + b + j) ?? []) {
        const dx = track.px[q] - x, dz = track.pz[q] - z, l = dx * dx + dz * dz;
        if (l < best) { best = l; at = q; }
      }
    }
    if (at >= 0 && sqrt(best) < r * CELL) break;
  }
  if (at < 0) return null;
  const side = (x - track.px[at]) * -track.tz[at] + (z - track.pz[at]) * track.tx[at];
  return { i: at, d: at * STEP, dist: sqrt(best), side, y: track.py[at] };
}
function interior(x, z) {
  let odd = false;
  for (let i = 0, j = COUNT - 6; i < COUNT; j = i, i += 6) {
    const a = track.pz[i], b = track.pz[j];
    if (a > z !== b > z && x < (track.px[j] - track.px[i]) * (z - a) / (b - a) + track.px[i]) odd = !odd;
  }
  return odd;
}
export function ground(x, z) {
  const n = nearest(x, z, 6), inner = interior(x, z), rough = fbm(x * .011 + 40, z * .011 + 40) - .5, fine = fbm(x * .05 + 9, z * .05 + 9) - .5;
  // Open sea lies west of the city and south-west of the cliffs.
  const south = ease(-500, -380, x + rough * 90) * ease(150, 330, z), north = ease(-440, -540, z + rough * 60) * ease(-860, -700, x), east = ease(330, 520, x);
  const coast = max(south, north, east), far = n ? n.dist : 260;
  let out = -10;
  if (!inner && coast > 0) {
    const rise = north > south ? 46 + 150 * ease(20, 520, far) : 5 + 165 * ease(110, 900, far) * (.55 + .9 * fbm(x * .0026 + 3, z * .0026));
    out = mix(-10, (n && n.dist < 220 ? mix(n.y, rise, ease(24, 180, far)) : rise) + rough * 58 * ease(30, 160, far) + fine * 15 * ease(16, 50, far), coast);
  }
  if (!n) return out;
  const d = n.d;
  if (inside(d, BRIDGE)) return inner || far > 60 ? out : min(out, -10 + 14 * ease(26, 0, min(d - BRIDGE[0], BRIDGE[1] - d)));
  if (inside(d, TUNNEL)) {
    const t = min(d - TUNNEL[0], TUNNEL[1] - d), top = n.y + 9.8 + 17 * ease(0, 130, t) + rough * 12;
    return inner ? mix(top, -10, ease(26, 74, far)) : mix(top, max(out, top + 6), ease(20, 120, far));
  }
  const base = n.y - .16, quay = urban(d);
  if (inner) return quay ? mix(base, -10, ease(21, 25, far)) : mix(base, -10, ease(17, 34 + n.y * .8 + rough * 26, far)) + fine * 9 * ease(18, 30, far);
  return mix(base, max(out, coast > .4 ? base : -10), ease(quay ? 30 : 17, quay ? 120 : 62, far));
}

// --- Geometry helpers ------------------------------------------------------
const geometry = (p, ix, extra = {}) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  for (const [name, [array, size]] of Object.entries(extra)) g.setAttribute(name, new THREE.Float32BufferAttribute(array, size));
  g.setIndex(ix);
  return g;
};
// Sweeps a cross-section of [x, y, u] points along the track. Repeat a point for a hard edge.
function sweep(profile, from, to, { step = 3, v = .25, flip = false, info = false } = {}) {
  const p = [], uv = [], tr = [], ix = [], n = max(1, ceil((to - from) / step)), a = new THREE.Vector3();
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const d = from + (to - from) * i / n, shape = typeof profile === "function" ? profile(d, i / n) : profile;
    m = shape.length;
    for (const [x, y, u] of shape) { place(d, x, y, a); p.push(a.x, a.y, a.z); uv.push(u, d * v); if (info) tr.push(x, d, y); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) {
    const s = i * m + j, q = flip ? [s, s + 1, s + m, s + 1, s + m + 1, s + m] : [s, s + m, s + 1, s + 1, s + m, s + m + 1];
    ix.push(...q);
  }
  const g = geometry(p, ix, { uv: [uv, 2], ...(info ? { aTrack: [tr, 3] } : {}) });
  g.computeVertexNormals();
  return g;
}
const hard = points => points.flatMap((p, i) => i && i < points.length - 1 ? [p, p] : [p]);
const bare = g => { for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k); return g; };
const box = (w, h, l, x = 0, y = 0, z = 0) => bare(new THREE.BoxGeometry(w, h, l)).translate(x, y, z);
const join = list => mergeGeometries(list.map(g => bare(g.index ? g.toNonIndexed() : g)));

const terrain = new Map();
export function installTerrain(high, g) { terrain.set(high, g); }
export function landGeometry(high) {
  const N = high ? 330 : 190, xs = [], zs = [], span = (list, lo, hi, step) => {
    const n = N, inner = ceil((hi - lo) / step), outer = floor((n - inner) / 2);
    for (let i = -outer; i <= inner + outer; i++) list.push(i < 0 ? lo + i * step * (1 - i * .10) : i > inner ? hi + (i - inner) * step * (1 + (i - inner) * .10) : lo + (hi - lo) * i / inner);
  };
  const step = high ? 6.4 : 11;
  span(xs, -820, 930, step); span(zs, -960, 830, step);
  const p = [], ix = [], keep = [], w = xs.length;
  for (const z of zs) for (const x of xs) {
    const y = ground(x, z), n = nearest(x, z, 1);
    p.push(x, y, z);
    keep.push(n && n.dist < 15 ? (inside(n.d, TUNNEL) ? 2 : 1) : 0);
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, q = [a, a + 1, a + w, a + w + 1], k = q.map(v => keep[v]);
    // No soil on the road or across a tunnel mouth.
    if (k.every(v => v === 1) || (k.includes(1) && k.includes(2)) || q.every(v => p[v * 3 + 1] < -7)) continue;
    ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  const g = geometry(p, ix);
  g.computeVertexNormals();
  return g;
}

export function createWorld({ scene, look, assets, high, quality, seed = 1 }) {
  const pending = [];
  const root = new THREE.Group(), random = rng(9157), own = [], dynamic = [];
  root.name = "Porto Vela";
  scene.add(root);
  const add = (geo, material, { cast = false, receive = false, layer = 0, name } = {}) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.name = name ?? "";
    if (layer) mesh.layers.set(layer);
    root.add(mesh);
    return mesh;
  };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3();
  const pose = (d, x, y, turn = 0, scale = 1, s2, s3) => {
    place(d, x, y, P);
    return M.compose(P, Q.setFromEuler(E.set(0, heading(d) + turn, 0)), S.set(scale, s2 ?? scale, s3 ?? scale)).clone();
  };
  const many = (geo, material, list, { cast = false, receive = false, attrs = {}, colors, layer = 0 } = {}) => {
    if (!list.length) return null;
    for (const [name, [array, size]] of Object.entries(attrs)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(array), size));
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    colors?.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    if (layer) mesh.layers.set(layer);
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  };

  // --- Racing surface ------------------------------------------------------
  {
    const xs = [-WALL, -8.92, -8.9, -8.2, -7.4, -4.9, -2.4, 0, 2.4, 4.9, 7.4, 8.2, 8.9, 8.92, WALL], p = [], uv = [], tr = [], zone = [], ix = [], n = LENGTH / 3, a = new THREE.Vector3();
    const kerb = (d, side) => {
      let k = 0;
      for (const c of corners) {
        const u = d - c.d;
        if (side === c.side) k = max(k, ease(-46, -40, u) * ease(46, 40, u));
        else k = max(k, ease(34, 40, u) * ease(112, 104, u), ease(-128, -120, u) * ease(-62, -70, u));
      }
      return k;
    };
    for (let i = 0; i <= n; i++) {
      const d = i * 3, L = kerb(d, -1), R = kerb(d, 1), dark = inside(d, TUNNEL, 1) ? 1 : 0, city = urban(d) ? 1 : 0;
      const lamps = dark ? 0 : inside(d, BRIDGE, 10) || city ? 2 : 1;
      for (const x of xs) {
        const k = x < 0 ? L : R, ax = abs(x), h = ax === 8.2 ? .055 * k : ax === 8.9 ? .03 * k : 0;
        place(d, x, h, a);
        p.push(a.x, a.y, a.z); uv.push(x / 4.2, d / 4.2); tr.push(x, d, sample(line, d)); zone.push(city * (inside(d, [780, 1000]) || d > 4660 && d < 5130 ? 1 : 0), lamps, dark, k);
      }
    }
    const m = xs.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const s = i * m + j; ix.push(s, s + m, s + 1, s + 1, s + m, s + m + 1); }
    const g = geometry(p, ix.reverse(), { uv: [uv, 2], aTrack: [tr, 3], aZone: [zone, 4] });
    g.computeVertexNormals();
    if (g.attributes.normal.getY(200) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    add(g, look.road, { receive: true, name: "Circuit" });
  }

  // --- Walls ---------------------------------------------------------------
  const concrete = look.lit("concrete", { envMapIntensity: .9, color: 0xb9bcc2 }), masonry = look.lit("masonry", { envMapIntensity: 1.5, color: new THREE.Color(0xd8c6ae).multiplyScalar(1.55) }), paving = look.lit("paving", { envMapIntensity: 1.2, color: 0x8d8b88 });
  const steel = look.lit("metal", { metalness: .85, roughness: .8, color: 0x9aa3ad }), dark = look.lit(null, { color: 0x14171c, metalness: .6, roughness: .45 }), white = look.lit("plaster", { color: 0xd9dde2, roughness: .55, envMapIntensity: .9 });
  concrete.side = masonry.side = paving.side = THREE.DoubleSide;
  const jersey = s => hard([[s * WALL, 0, 0], [s * (WALL + .02), .09, .05], [s * (WALL + .20), .34, .2], [s * (WALL + .30), 1.06, .55], [s * (WALL + .50), 1.06, .66], [s * (WALL + .62), 0, 1.1]]);
  const parapet = s => hard([[s * WALL, 0, 0], [s * WALL, .92, .3], [s * (WALL - .06), .92, .32], [s * (WALL - .06), 1.06, .37], [s * (WALL + .62), 1.06, .6], [s * (WALL + .62), .92, .64], [s * (WALL + .56), .92, .66], [s * (WALL + .56), -.6, 1.1]]);
  for (const s of [-1, 1]) {
    for (const [a, b] of [[0, BRIDGE[1] + 8], [4634, LENGTH]]) add(sweep(jersey(s), a, b, { flip: s > 0 }), concrete, { cast: true, receive: true });
    add(sweep(parapet(s), BRIDGE[1] + 8, TUNNEL[0], { flip: s > 0 }), masonry, { cast: true, receive: true });
    add(sweep(parapet(s), TUNNEL[1], 4634, { flip: s > 0 }), masonry, { cast: true, receive: true });
  }
  // Pavement behind the city walls, and the quay edge down to the water.
  for (const [a, b] of [[0, 1016], [4640, LENGTH]]) {
    add(sweep([[-11.6, .02, 0], [-31, .02, 4.4]], a, b, { v: .22, flip: false }), paving, { receive: true });
    add(sweep(hard([[11.6, .02, 0], [23.6, .02, 2.7], [23.6, .32, 2.8], [24.5, .32, 3], [24.5, -9, 5]]), a, b, { v: .22 }), paving, { receive: true });
  }
  // Tall stone retaining walls hold back the corniche.
  const high1 = d => (4.2 + 5.2 * noise(d * .012, 3)) * min(ease(1716, 1764, d) * ease(3452, 3400, d) + ease(3716, 3764, d) * ease(TUNNEL[0] + 4, TUNNEL[0] - 60, d), 1);
  for (const [a, b] of [[1716, 3452], [3716, TUNNEL[0] - 1]]) add(sweep(d => {
    const h = high1(d);
    return hard([[-12.7, -.4, 0], [-13.1 - h * .07, h, h * .24], [-12.95 - h * .07, h, h * .24 + .04], [-12.95 - h * .07, h + .35, h * .24 + .12], [-14.2 - h * .07, h + .35, h * .24 + .4], [-17, h - 2.5, h * .24 + 1.4]]);
  }, a, b, { v: .24, flip: false }), masonry, { cast: true, receive: true });

  // Fences on the street sections, with posts every six metres.
  const posts = [], fences = [];
  for (const [a, b, s] of [[0, 1000, -1], [4650, LENGTH, -1], [0, 300, 1], [4700, LENGTH, 1]]) {
    fences.push(sweep([[s * (WALL + .4), 1.06, 0], [s * (WALL + .4), 3.6, 2.5], [s * (WALL - .25), 4.3, 3.3]], a, b, { step: 6, v: 1 }));
    for (let d = a; d < b; d += 6) posts.push(pose(d, s * (WALL + .42), 2.6, 0, 1));
  }
  add(mergeGeometries(fences), look.fence, { layer: 1 });
  many(box(.09, 3.4, .09), steel, posts);

  // --- Light ---------------------------------------------------------------
  const warm = look.glow(0xffc58a, 7), cool = look.glow(0xdcecff, 9), cyan = look.glow(0x26b8ff, 3.6), red = look.glow(0xff1a1a, 5);
  const strips = [];
  for (const s of [-1, 1]) for (const [a, b] of [[0, 1000], [4650, LENGTH]]) strips.push(sweep([[s * (WALL + .215), .84, 0], [s * (WALL + .228), .915, 1]], a, b, { flip: s > 0 }));
  const strip = mergeGeometries(strips);
  add(strip, cyan).material.side = THREE.DoubleSide;
  const mast = [], heads = [], glints = [];
  const addLamp = (d, s) => { mast.push(pose(d, s * 12.6, 0, s > 0 ? PI : 0)); heads.push(pose(d, s * 8.7, 8.34, 0)); place(d, s * 8.7, 8.2, P); glints.push(P.x, P.y, P.z); };
  for (let d = 18; d < LENGTH; d += 36) {
    if (inside(d, TUNNEL, 6)) continue;
    addLamp(d, -1);
    if (urban(d) || inside(d, BRIDGE)) addLamp(d, 1);
  }
  const arm = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; arm.push(new THREE.Vector3(3.9 * t ** 1.4, 5.6 + 2.85 * sin(t * PI / 2), 0)); }
  many(join([new THREE.CylinderGeometry(.065, .12, 5.8, 10).translate(0, 2.9, 0), new THREE.CylinderGeometry(.17, .2, .7, 10).translate(0, .35, 0), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arm), 10, .05, 7), box(.9, .09, .3, 3.9, 8.44, 0)]), dark, mast, { cast: high });
  many(box(.72, .035, .22), warm, heads);

  // --- Tunnel --------------------------------------------------------------
  {
    const arch = [];
    for (let i = 0; i <= 20; i++) { const a = PI * i / 20; arch.push([-cos(a) * 11.05, 3.4 + sin(a) * 4.5, i * .35 + 1]); }
    const lining = [[-11.05, 0, 0], ...arch, [11.05, 0, 9]];
    add(sweep(lining, TUNNEL[0], TUNNEL[1], { v: .22, info: true }), look.tunnel, { name: "Tunnel" });
    // Precast ribs every nine metres break up the vault.
    const rib = (d) => {
      const g = [], inner = lining.map(([x, y, u]) => [x * .965, y > .1 ? 3.4 + (y - 3.4) * .94 : 0, u]);
      g.push(sweep(inner, d, d + .8, { step: 1, info: true }));
      for (const e of [d, d + .8]) {
        const p = [], uv = [], tr = [], ix = [];
        lining.forEach((o, i) => { for (const q of [o, inner[i]]) { place(e, q[0], q[1], P); p.push(P.x, P.y, P.z); uv.push(q[0] * .22, q[1] * .22); tr.push(q[0], e, q[1]); } if (i) { const s = i * 2; ix.push(s - 2, s, s - 1, s - 1, s, s + 1); } });
        const f = geometry(p, ix, { uv: [uv, 2], aTrack: [tr, 3] });
        f.computeVertexNormals();
        g.push(f);
      }
      return g;
    };
    const ribs = [];
    for (let d = TUNNEL[0] + 9; d < TUNNEL[1] - 2; d += 9) ribs.push(...rib(floor(d / 9) * 9 - .4));
    add(mergeGeometries(ribs), look.tunnel);
    const bars = [], cases = [], lane = [];
    for (let d = ceil(TUNNEL[0] / 9) * 9 + 4.5; d < TUNNEL[1] - 3; d += 9) for (const x of [-3.1, 3.1]) { bars.push(pose(d, x, 6.42)); cases.push(pose(d, x, 6.56)); }
    for (let d = TUNNEL[0] + 6; d < TUNNEL[1]; d += 18) for (const x of [-10.6, 10.6]) lane.push(pose(d, x, 1.98));
    many(box(.30, .05, 5.2), cool, bars);
    many(box(.52, .2, 5.6), dark, cases);
    many(box(.1, .1, .7), look.glow(0x26ffb0, 4), lane);
    // Portals: a stone headwall with an illuminated arch.
    for (const [d, face] of [[TUNNEL[0], 1], [TUNNEL[1], -1]]) {
      const shape = new THREE.Shape([[-46, -4], [46, -4], [44, 9], [26, 15], [14, 17.5], [-14, 17.5], [-26, 16], [-46, 12]].map(p => new THREE.Vector2(...p))), hole = new THREE.Path();
      hole.moveTo(-11.05, -.3); hole.lineTo(-11.05, 3.4);
      for (let i = 0; i <= 24; i++) { const a = PI - PI * i / 24; hole.lineTo(cos(a) * 11.05, 3.4 + sin(a) * 4.5); }
      hole.lineTo(11.05, -.3);
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: false });
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * .24, uv.getX(i) * .24);
      const wall = add(g, masonry, { cast: true, receive: true });
      wall.applyMatrix4(pose(d, 0, 0, 0));
      wall.translateZ(face > 0 ? -.4 : -1.2);
      const rim = [];
      for (let i = 0; i <= 28; i++) { const a = PI * i / 28; rim.push(new THREE.Vector3(-cos(a) * 11.4, 3.4 + sin(a) * 4.85, 0)); }
      const ring = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 40, .07, 6), cool);
      ring.applyMatrix4(pose(d - face * .75, 0, 0));
      const cap = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim.map(v => v.clone().multiplyScalar(1.05))), 40, .42, 8), concrete);
      cap.applyMatrix4(pose(d - face * .5, 0, -.1));
    }
  }

  // --- Suspension bridge ---------------------------------------------------
  {
    const [a, b] = BRIDGE, deckEdge = [];
    add(sweep(hard([[-12.6, .02, 0], [-12.6, -.9, .3], [-9, -2.7, 1.2], [9, -2.7, 5], [12.6, -.9, 6], [12.6, .02, 6.4]]), a - 14, b + 14, { flip: true }), concrete, { cast: true });
    for (const s of [-1, 1]) deckEdge.push(sweep([[s * 12.62, -.1, 0], [s * 12.62, -.34, 1]], a - 14, b + 14, { flip: s > 0 }));
    const edge = add(mergeGeometries(deckEdge), look.glow(0xffb070, 2.6));
    edge.material.side = THREE.DoubleSide;
    const TOP = 66, tower = [];
    for (const s of [-1, 1]) tower.push(new THREE.CylinderGeometry(1.35, 2.3, TOP + 26, 4, 1).rotateY(PI / 4).scale(1, 1, 1.35).translate(s * 14.6, (TOP - 26) / 2, 0));
    for (const y of [-4.6, 24, 44, TOP - 3]) tower.push(box(28, y < 0 ? 3.4 : 2.6, 2.6, 0, y, 0));
    for (const [y0, y1] of [[25, 43], [45, TOP - 5]]) for (const s of [-1, 1]) {
      const l = hypot(27, y1 - y0);
      tower.push(box(l, .8, .8).rotateZ(s * Math.atan2(y1 - y0, 27)).translate(0, (y0 + y1) / 2, 0));
    }
    const pier = join(tower), beacon = [], wash = [];
    for (const d of TOWERS) {
      const m = add(pier, white, { cast: true, receive: true });
      m.applyMatrix4(pose(d, 0, 0));
      for (const s of [-1, 1]) { beacon.push(pose(d, s * 14.6, TOP + .7)); for (const y of [8, 16, 24, 34, 44, 54]) wash.push(pose(d - 2.5, s * 14.6, y, 0, 1, 1.4, .5)); }
    }
    many(new THREE.SphereGeometry(.5, 10, 8), red, beacon);
    many(box(.25, 1.6, .25), look.glow(0x7fc8ff, 3), wash);
    // Main cables hang as parabolas between towers and run back to anchors.
    const sag = d => {
      const [t1, t2] = TOWERS;
      if (d < t1) return mix(.6, TOP, ((d - a + 8) / (t1 - a + 8)) ** 1.28);
      if (d > t2) return mix(.6, TOP, ((b + 8 - d) / (b + 8 - t2)) ** 1.28);
      const u = (d - t1) / (t2 - t1) * 2 - 1;
      return 5 + (TOP - 5) * u * u;
    };
    const cables = [], hang = [], bulbs = [];
    for (const s of [-1, 1]) {
      const pts = [];
      for (let d = a - 8; d <= b + 8; d += 8) pts.push(place(d, s * 12.9, sag(d)));
      cables.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 150, .26, 7));
      for (let d = a + 6; d < b; d += 9) {
        const h = sag(d);
        if (h > 2.5) hang.push(pose(d, s * 12.9, h / 2, 0, 1, h, 1));
        bulbs.push(pose(d, s * 12.9, h + .34)); bulbs.push(pose(d + 4.5, s * 12.9, sag(d + 4.5) + .34));
      }
    }
    add(mergeGeometries(cables), white, { cast: true });
    many(bare(new THREE.CylinderGeometry(.045, .045, 1, 5)), white, hang);
    many(new THREE.OctahedronGeometry(.17, 1), look.glow(0xffdfb0, 6), bulbs);
  }

  // --- Land and sea --------------------------------------------------------
  {
    const g = terrain.get(high) ?? landGeometry(high);
    add(g, look.land, { receive: true, name: "Land" });
    const water = add(new THREE.PlaneGeometry(9000, 9000).rotateX(-PI / 2), look.sea, { name: "Sea" });
    water.position.y = -.4;
  }

  // --- City ----------------------------------------------------------------
  {
    const list = [], size = [], style = [], roofs = [], aerial = [];
    const taken = [];
    const build = (x, z, turn, w, h, l, modern, lit) => {
      const r = hypot(w, l) * .5;
      for (const t of taken) if (hypot(t[0] - x, t[1] - z) < (t[2] + r) * .74) return;
      let low = 1e9;
      for (const [u, v] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const a = x + (u * w * cos(turn) + v * l * sin(turn)) / 2, b = z + (-u * w * sin(turn) + v * l * cos(turn)) / 2, n = nearest(a, b, 1);
        if (n && n.dist < 21 || n && inside(n.d, TUNNEL, 14) && n.dist < 34) return;
        low = min(low, ground(a, b));
      }
      if (low < 2.4) return;
      taken.push([x, z, r]);
      const y = low - 1.5, tint = random(), id = random();
      const block = (bw, bh, bl, by) => {
        list.push(new THREE.Matrix4().compose(P.set(x, by, z), Q.setFromEuler(E.set(0, turn, 0)), S.set(bw, bh, bl)));
        size.push(bw, bh, bl); style.push(modern ? 1 : 0, tint, id, lit);
      };
      block(w, h, l, y);
      if (modern && h > 34) { block(w * .7, 5.5, l * .7, y + h); if (h > 60) aerial.push(new THREE.Matrix4().makeTranslation(x, y + h + 7, z)); }
      else if (!modern && random() < .75) roofs.push(new THREE.Matrix4().compose(P.set(x, y + h, z), Q, S.set(w * 1.06, 2.2 + random() * 1.6, l * 1.06)));
    };
    // Rows follow the street, then climb the hill behind it.
    const rows = high ? [35, 62, 92, 126, 164, 206, 254, 310, 376, 450] : [38, 78, 126, 190, 280, 400];
    for (const row of rows) for (const [a, b] of [[4640, LENGTH], [0, 985]]) for (let d = a; d < b;) {
      const near = row < 70, tall = !near && random() < .30 - row * .0003, w = tall ? 17 + random() * 10 : 14 + random() * 15, l = tall ? 16 + random() * 8 : 12 + random() * 8;
      const h = tall ? 38 + random() * 62 : near ? 13 + random() * 14 : 9 + random() * 20;
      const stand = near && row < 40 && (d > 5145 || d < 330);
      if (!stand) { place(d, -(row + random() * 9), 0, P); build(P.x, P.z, heading(d) + PI / 2 + (near ? 0 : (random() - .5) * .3), w, h, l, tall || random() < .22, .26 + random() * .34); }
      d += w + (near ? 1.5 : 5 + random() * 10);
    }
    // Hillside villas along the corniche and above the tunnel.
    for (let i = 0; i < (high ? 520 : 200); i++) {
      const d = random() < .62 ? 1760 + random() * 1700 : 3800 + random() * 860, s = -(30 + random() ** 1.4 * 300);
      place(d, s, 0, P);
      const x = P.x, z = P.z;
      if (interior(x, z)) continue;
      const slope = hypot(ground(x + 6, z) - ground(x - 6, z), ground(x, z + 6) - ground(x, z - 6)) / 12;
      if (slope > .75) continue;
      const tall = random() < .10;
      build(x, z, random() * PI, 10 + random() * 9, tall ? 26 + random() * 30 : 7 + random() * 9, 9 + random() * 7, tall || random() < .25, .22 + random() * .4);
    }
    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
    many(cube, look.city, list, { attrs: { aSize: [size, 3], aLook: [style, 4] }, cast: false, receive: false });
    const hip = bare(new THREE.ConeGeometry(.7072, 1, 4, 1).rotateY(PI / 4).translate(0, .5, 0)).toNonIndexed();
    hip.computeVertexNormals();
    many(hip, look.lit(null, { color: 0x6b3524, roughness: .85, envMapIntensity: .8 }), roofs);
    many(join([box(.2, 14, .2, 0, 5, 0)]), dark, aerial);
    many(bare(new THREE.SphereGeometry(.55, 8, 6).translate(0, 12.3, 0)), red, aerial);
  }

  // --- Grandstands, gantries and boards ------------------------------------
  const boardAtlas = signs();
  {
    const steps = 13, seat = [], frame = [], roof = [], tubes = [];
    for (const [a, b, s] of [[24, 172, -1], [186, 322, -1], [5150, 5262, -1], [5272, 5386, -1], [4792, 4850, -1]]) {
      const prof = [];
      for (let i = 0; i < steps; i++) { const x = s * (14.2 + i * .92), y = 1.9 + i * .56; prof.push([x, y, i], [x, y + .56, i + .7], [x + s * .92, y + .56, i + 1]); }
      const g = sweep(hard(prof), a, b, { step: 6, v: 1 });
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
      seat.push(g);
      const back = s * (14.2 + steps * .92 + .3);
      frame.push(sweep(hard([[s * 14.1, 0, 0], [s * 14.1, 1.95, .5]]), a, b, { step: 6 }), sweep(hard([[back, 0, 0], [back, 14.6, 3.6]]), a, b, { step: 6 }));
      roof.push(sweep(hard([[back + s * .5, 14.4, 0], [s * 13.2, 12.9, 3], [s * 13.2, 12.6, 3.1], [back + s * .5, 14.0, 6]]), a - 2, b + 2, { step: 6 }));
      tubes.push(sweep([[s * 13.7, 12.68, 0], [s * 14.0, 12.72, 1]], a, b, { step: 6 }), sweep([[s * 19, 13.2, 0], [s * 19.3, 13.24, 1]], a, b, { step: 6 }));
    }
    add(mergeGeometries(seat), look.crowd, { receive: true });
    add(mergeGeometries(frame), concrete, { cast: true });
    add(mergeGeometries(roof), white, { cast: true }).material.side = THREE.DoubleSide;
    add(mergeGeometries(tubes), cool).material.side = THREE.DoubleSide;

    const truss = [];
    for (const s of [-1, 1]) {
      for (const [x, z] of [[12.1, -.5], [12.1, .5], [13.1, -.5], [13.1, .5]]) truss.push(box(.13, 8.8, .13, s * x, 4.4, z));
      for (let y = .8; y < 8.6; y += 1) truss.push(box(1.1, .07, .07, s * 12.6, y, -.5), box(1.1, .07, .07, s * 12.6, y, .5), box(.07, .07, 1.1, s * 12.1, y, 0));
    }
    for (const [y, z] of [[7.1, -.5], [7.1, .5], [8.7, -.5], [8.7, .5]]) truss.push(box(26.4, .13, .13, 0, y, z));
    for (let x = -12.5; x < 13; x += 1.25) for (const z of [-.5, .5]) truss.push(box(.07, 1.6, .07, x, 7.9, z), box(2, .06, .06).rotateZ(.9 * (floor(x * .8) % 2 ? 1 : -1)).translate(x + .6, 7.9, z));
    const gantries = [6, 930, 1720, 3420, 4660, 5190];
    many(join(truss), dark, gantries.map(d => pose(d, 0, 0)), { cast: true });
    const lamps = [];
    for (const d of gantries) for (let i = -9; i <= 9; i += 1.5) lamps.push(pose(d + .3, i, 7.02));
    many(box(.34, .06, .34), cool, lamps);
    // Lit boards face the drivers, so they sit on the near side of each truss.
    if (boardAtlas) {
      const faces = [], wide = [], face = (d, x, y, w, h, row, list, turn = 0) => {
        const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
        for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i), 1 - (row + 1 - uv.getY(i)) / 8);
        g.applyMatrix4(pose(d, x, y, turn));
        list.push(g);
      };
      gantries.forEach((d, i) => face(d - .62, 0, 7.9, 15.2, 1.9, i % 2 ? 1 : 0, faces));
      let row = 2;
      for (const [a, b] of [[30, 760], [4690, 5380]]) for (let d = a; d < b; d += 7.2) for (const s of [-1, 1]) {
        // Printed panels follow the curve of the barrier.
        const n = 7, g = sweep([[s * (WALL + .15), .35, 0], [s * (WALL + .222), .82, 1]], d - 3.4, d + 3.4, { step: 6.8 / n, flip: s > 0 }), uv = g.attributes.uv;
        for (let i = 0; i <= n; i++) for (const j of [0, 1]) uv.setXY(i * 2 + j, s > 0 ? 1 - i / n : i / n, 1 - (row + 1 - j) / 8);
        wide.push(g);
        row = 2 + (row - 1) % 6;
      }
      add(mergeGeometries(faces), look.dress(new THREE.MeshBasicMaterial({ map: boardAtlas, color: new THREE.Color(1.9, 1.9, 1.9) }), null, {}, "glow"));
      add(mergeGeometries(wide), look.lit(null, { map: boardAtlas, roughness: .35, emissiveMap: boardAtlas, emissive: 0xffffff, emissiveIntensity: .20 }), { receive: true });
    }
    // Chevron boards guard the outside of tight corners.
    const chevrons = [];
    for (const c of corners) if (c.r < 100) for (let i = -3; i <= 5; i++) chevrons.push(pose(c.d + i * 5.2, -c.side * (WALL + .1), 1.55, c.side > 0 ? PI / 2 : -PI / 2, 1, 1, c.side));
    const arrow = new THREE.Shape([[-.9, -.4], [-.3, -.4], [.3, 0], [-.3, .4], [-.9, .4], [-.3, 0]].map(p => new THREE.Vector2(...p)));
    many(box(2.6, .98, .06, 0, 0, -.05), dark, chevrons);
    const arrows = new THREE.ShapeGeometry(arrow);
    many(bare(arrows), look.glow(0xff3b1a, 2.4, { side: THREE.DoubleSide }), chevrons.map((m, i) => m.clone().multiply(new THREE.Matrix4().makeScale(corners.filter(c => c.r < 100)[floor(i / 9)].side, 1, 1))));
  }

  // --- Harbour life --------------------------------------------------------
  {
    const hull = [], stations = 14;
    for (let i = 0; i <= stations; i++) {
      const t = i / stations, z = -.5 + t, w = .5 * min(1, (t * 3.1) ** .62) * (1 - .18 * t), top = .235 - .10 * ease(0, .8, t);
      hull.push([z, w, top]);
    }
    const hp = [], hi = [];
    for (const [z, w, top] of hull) for (const [x, y] of [[-w * .55, -.06], [-w * .9, .04], [-w, top], [-w * .94, top], [w * .94, top], [w, top], [w * .9, .04], [w * .55, -.06]]) hp.push(x * .24, y, z);
    for (let i = 0; i < stations; i++) for (let j = 0; j < 7; j++) { const s = i * 8 + j; hi.push(s, s + 1, s + 8, s + 1, s + 9, s + 8); }
    const e = stations * 8;
    for (let j = 1; j < 7; j++) hi.push(e, e + j, e + j + 1);
    const hullGeo = geometry(hp, hi).toNonIndexed();
    hullGeo.computeVertexNormals();
    const deck = (w, h, l, y, z) => { const g = new THREE.CylinderGeometry(.5, .56, 1, 18, 1).scale(w, h, l).translate(0, y + h / 2, z); return bare(g); };
    const cabin = join([deck(.185, .075, .60, .13, .13), deck(.150, .070, .42, .205, .15), deck(.105, .05, .24, .275, .17), box(.012, .11, .02, 0, .36, .20), box(.09, .012, .03, 0, .385, .20)]);
    const glassBand = join([deck(.190, .032, .605, .155, .13), deck(.155, .030, .425, .23, .15)]);
    const yachts = [], buoys = [], boat = (x, z, turn, l) => yachts.push(new THREE.Matrix4().compose(P.set(x, .05, z), Q.setFromEuler(E.set(0, turn, 0)), S.set(l, l * .92, l)));
    for (let d = 40; d < 640; d += 10.5 + random() * 3) { const l = 15 + random() * 13; place(d, 26 + l / 2, 0, P); boat(P.x, P.z, heading(d) - PI / 2 + PI, l); }
    for (let d = 5150; d < 5390; d += 12) { const l = 17 + random() * 14; place(d, 27 + l / 2, 0, P); boat(P.x, P.z, heading(d) + PI / 2, l); }
    for (let i = 0; i < (high ? 46 : 18); i++) {
      const x = -380 + random() * 900, z = -250 + random() * 690, n = nearest(x, z, 4);
      if (interior(x, z) && ground(x, z) < -6 && (!n || n.dist > 95)) boat(x, z, random() * 6.3, 24 + random() ** 2 * 46);
    }
    const hulls = yachts.map((_, i) => new THREE.Color().setHSL(.6, .2, i % 5 === 1 ? .05 : i % 5 === 3 ? .12 : .46));
    many(hullGeo, look.lit(null, { roughness: .25, envMapIntensity: .8 }), yachts, { colors: hulls });
    many(cabin, look.lit(null, { color: 0x8f959e, roughness: .35, envMapIntensity: .8 }), yachts);
    many(glassBand, look.glow(0xffc88a, 1.3), yachts);
    // Floating pontoons and mooring lights.
    const light = [];
    for (let d = 40; d < 660; d += 21) light.push(pose(d, 24, 1.05));
    for (let d = 5150; d < 5390; d += 21) light.push(pose(d, 24, 1.05));
    many(join([new THREE.CylinderGeometry(.07, .09, 1.1, 8).translate(0, -.5, 0)]), dark, light);
    many(new THREE.SphereGeometry(.16, 10, 8), warm, light);
    if (assets) {
      for (let i = 0; i < 9; i++) buoys.push(new THREE.Matrix4().compose(P.set(-430 + i * 52, 1.0, 330 - i * 41 + (i % 2) * 40), Q.identity(), S.setScalar(2.1)));
      prop("buoy", buoys);
      many(new THREE.SphereGeometry(.12, 8, 6), red, buoys.map(m => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.55, 0))));
    }
  }

  function prop(name, list, options = {}) {
    pending.push(() => addProp(name, list, options));
  }
  function addProp(name, list, options) {
    const p = assets.props[name];
    if (!p?.geometry) return;
    const maps = { ...p.maps }, cells = new Map(), material = look.dress(new THREE.MeshStandardMaterial({ ...maps, roughness: 1, metalness: name === "boulder" || name === "crag" || name === "bluff" || name === "barrier" || name === "tyre" ? 0 : 1, envMapIntensity: .8, side: name === "crag" || name === "bluff" ? THREE.DoubleSide : THREE.FrontSide, ...options }), null, {}, "lit");
    // One batch per neighbourhood lets every pass cull scans that are out of view.
    for (const m of list) {
      const key = floor(m.elements[12] / 160) + "," + floor(m.elements[14] / 160);
      cells.has(key) ? cells.get(key).push(m) : cells.set(key, [m]);
    }
    for (const batch of cells.values()) many(p.geometry, material, batch, { cast: name !== "bluff", receive: true });
  }

  // --- Scanned props -------------------------------------------------------
  if (assets) {
    const tyres = [], bands = [], blocks = [], barrels = [], lanterns = [], rocks = [], crags = [], bluffs = [], flames = [];
    const stack = (d, x, turn) => {
      for (let i = 0; i < 4; i++) tyres.push(pose(d, x, .09 + i * .165, turn + i * .7).multiply(new THREE.Matrix4().makeRotationX(PI / 2)));
      if (floor(d) % 3) bands.push(pose(d, x, .36));
    };
    for (const c of corners) if (c.r < 100) for (let i = 0; i < 40; i++) for (const o of [0, .63]) stack(c.d - 2 + i * .66, -c.side * (WALL - .42 - o), i);
    for (const [d, x] of [[TUNNEL[0] - 6, 10.2], [TUNNEL[0] - 6, -10.2], [4700, 10.1], [4808, -10.2]]) for (let i = 0; i < 4; i++) { blocks.push(pose(d - i * 1.75, x, 0, PI / 2 + .06 * (i % 2))); }
    for (const [d, x] of [[TUNNEL[0] - 14.5, 10.3], [TUNNEL[0] - 14.5, -10.3], [4692, 10.2], [4640, -10.4], [3480, -10.3]]) for (let i = 0; i < 3; i++) barrels.push(pose(d - i * .8, x + (i % 2) * .2, 0, i));
    for (let d = 1780; d < 4100; d += 24) { if (inside(d, [3440, 3730])) continue; const h = high1(d); if (h > 3) { lanterns.push(pose(d, -12.75, 2.7, PI / 2, 1.35)); flames.push(pose(d, -11.65, 3.02)); } }
    for (let i = 0; i < (high ? 460 : 140); i++) {
      const d = 1720 + random() * 2380, inner = random() < .45, x = inner ? 15 + random() * 46 : -(17 + random() * 60);
      place(d, x, 0, P);
      const y = ground(P.x, P.z);
      if (y < -3 || nearest(P.x, P.z, 1)?.dist < 14.5) continue;
      const s = .7 + random() ** 3 * 4;
      rocks.push(new THREE.Matrix4().compose(P.setY(y - s * .35), Q.setFromEuler(E.set(random() * .6, random() * 6.3, random() * .6)), S.setScalar(s)));
    }
    // Rock faces stacked against the hillside above the retaining walls.
    for (let d = 1740; d < 4110; d += high ? 6.5 : 13) {
      if (inside(d, [3440, 3730])) continue;
      const h = high1(d);
      for (const [k, list, turn] of [[0, crags, PI / 2], [1, bluffs, PI / 2]]) {
        if (random() < .28) continue;
        const s = 2.0 + random() * 1.9, x = -(18.5 + k * 9 + random() * 5 + h * .1);
        place(d + random() * 5, x, 0, P);
        const y = ground(P.x, P.z);
        list.push(new THREE.Matrix4().compose(P.setY(max(y, sample(track.py, d) + h - 1) - s * 1.0), Q.setFromEuler(E.set(-.12, heading(d) + turn + (random() - .5) * .7, (random() - .5) * .3)), S.set(s * 1.1, s, s)));
      }
    }
    // Spray-blackened boulders form the breakwaters under the quay and cliffs.
    for (let i = 0; i < (high ? 420 : 130); i++) {
      const d = random() < .5 ? 660 + random() * 370 : 1700 + random() * 1700, x = d < 1100 ? 27 + random() * 7 : 0;
      if (!x) continue;
      place(d, x, 0, P);
      const s = 1 + random() * 1.7;
      rocks.push(new THREE.Matrix4().compose(P.setY(-.7 + random() * 1.4 - (x - 27) * .2), Q.setFromEuler(E.set(random() * 3, random() * 6.3, random())), S.setScalar(s)));
    }
    prop("tyre", tyres, { color: 0x6c6c70 });
    many(bare(new THREE.CylinderGeometry(.335, .335, .30, 18, 1, true)), look.lit(null, { color: 0xc8ccd2, roughness: .4, side: THREE.DoubleSide }), bands);
    prop("barrier", blocks); prop("barrel", barrels); prop("lantern", lanterns, { color: 0x9a9a9a });
    many(new THREE.SphereGeometry(.10, 8, 6), look.glow(0xffa552, 9), flames);
    prop("boulder", rocks, { color: 0xaaa49c }); prop("crag", crags, { color: 0xb8ada0 }); prop("bluff", bluffs, { color: 0xb8ada0 });
  }

  // --- Planting ------------------------------------------------------------
  {
    if (look.foliage) {
      const card = [], cell = [], quad = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), cross = mergeGeometries([quad, quad.clone().rotateY(PI / 2)]);
      const cells = [[0, .5, 5.4], [.5, .5, 4.8], [0, 0, 11], [.5, 0, 4.2]];
      const plant = (x, y, z, kind, s) => { card.push(new THREE.Matrix4().compose(P.set(x, y - s * .02, z), Q.setFromEuler(E.set(0, random() * PI, 0)), S.set(s * (random() < .5 ? -1 : 1), s, s))); cell.push(cells[kind][0], cells[kind][1]); };
      for (let i = 0; i < (high ? 5200 : 1500); i++) {
        const near = random() < .55, d = near ? 1700 + random() * 2430 : random() * LENGTH, x = near ? (random() < .72 ? -(16.5 + random() ** 1.6 * 130) : 15 + random() * 34) : -(60 + random() * 480);
        place(d, x, 0, P);
        const px = P.x, pz = P.z, n = nearest(px, pz, 1), y = ground(px, pz);
        if (y < 3 || n && n.dist < 16.5 || n && inside(n.d, TUNNEL, 4) && n.dist < 18 || urban(n?.d ?? 0) && n) continue;
        const kind = random() < .35 ? 3 : random() < .5 ? 0 : random() < .6 ? 1 : 2;
        plant(px, y, pz, kind, cells[kind][2] * (.75 + random() * .7));
      }
      // Umbrella-shaped street trees soften the city side.
      for (const [a, b] of [[340, 760], [4860, 5130]]) for (let d = a; d < b; d += 17) { place(d, -26.5, 0, P); plant(P.x, P.y, P.z, 2, 9.5 + random() * 2); }
      many(cross, look.foliage, card, { attrs: { aCell: [cell, 2] }, cast: false, receive: false });
    }
    // Palms are modelled leaf by leaf.
    const trunk = [], tp = [];
    for (let i = 0; i <= 12; i++) tp.push(new THREE.Vector3(.5 * (i / 12) ** 2, i / 12 * 7.6, 0));
    const stem = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tp), 26, .17, 9), sp = stem.attributes.position;
    for (let i = 0; i < sp.count; i++) { const ring = floor(i / 10), k = 1 + (ring % 2 ? .16 : -.05) + .5 * Math.exp(-ring * .5); const c = tp[0].clone().set(.5 * (ring / 26) ** 2, ring / 26 * 7.6, 0); sp.setX(i, c.x + (sp.getX(i) - c.x) * k); sp.setZ(i, sp.getZ(i) * k); }
    stem.computeVertexNormals();
    const leaf = [], li = [], fronds = 34;
    for (let f = 0; f < fronds; f++) {
      const a = f * 2.39996, lift = .95 - f / fronds * 1.35, len = 2.7 + (f % 3) * .4, ca = cos(a), sa = sin(a), n = high ? 15 : 8;
      for (let i = 0; i < n; i++) {
        const t = (i + .5) / n, r = len * t, y = lift * r - .30 * r * r * (1.05 - lift * .3), w = .62 * sin(PI * min(1, t * .92 + .10)) + .05;
        for (const s of [-1, 1]) {
          const at = (rr, side, dy) => [.5 + ca * rr - sa * side, 7.6 + y + dy, sa * rr + ca * side], b = leaf.length / 3;
          leaf.push(...at(r - .10, 0, 0), ...at(r + .13, 0, 0), ...at(r + w * .62, s * w, -w * .34));
          li.push(b, b + 1, b + 2);
        }
      }
    }
    const crown = geometry(leaf, li);
    crown.computeVertexNormals();
    const palms = [];
    for (const [a, b, xs] of [[20, 790, [21.6]], [5140, LENGTH, [21.6]], [4860, 5130, [17]], [330, 780, [-21.5]]]) for (let d = a; d < b; d += 14) for (const x of xs) palms.push(pose(d + random() * 2, x, 0, random() * 6.3, .85 + random() * .4));
    many(bare(stem), look.lit("scrub", { color: 0x8a7a66 }).clone(), palms, { cast: high });
    many(crown, look.lit(null, { color: 0x55803a, roughness: .58, side: THREE.DoubleSide, envMapIntensity: 1.5 }), palms, { cast: high });
    // Uplighters at every palm.
    many(bare(new THREE.CylinderGeometry(.16, .16, .06, 10)), warm, palms.map(m => m.clone().multiply(new THREE.Matrix4().makeTranslation(.55, .08, 0))));
  }

  // --- Sky and lens glow ----------------------------------------------------
  const dome = add(new THREE.SphereGeometry(100, 48, 32), look.sky, { name: "Sky" });
  dome.frustumCulled = false;
  dome.renderOrder = -5;
  const halo = new THREE.BufferGeometry();
  halo.setAttribute("position", new THREE.Float32BufferAttribute(glints, 3));
  const sprite = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 600 } },
    vertexShader: "uniform float uScale;varying float vF;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;float l=-p.z;gl_PointSize=min(160.,uScale*2.3/max(l,1.));vF=smoothstep(3.,14.,l)*exp(-l*.0022);}",
    fragmentShader: "varying float vF;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),3.);gl_FragColor=vec4(vec3(1.,.58,.27)*a*.42*vF,1.);}",
  });
  const halos = new THREE.Points(halo, sprite);
  halos.frustumCulled = false;
  halos.layers.set(1);
  root.add(halos);

  function signs() {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 1024;
    const g = c.getContext?.("2d");
    if (!g) return null;
    const rows = [["#02070d", "#dff4ff", "PORTO VELA GRAND PRIX", 78], ["#120203", "#ffd9c9", "LAP 1/1  \u00b7  TRACK WET  \u00b7  ERS OK", 58], ["#07263d", "#e8f6ff", "BOTBENTO", 104], ["#e9e6df", "#141414", "MERIDIAN TYRES", 88], ["#5c0d12", "#fff1e6", "CORSA NOTTE", 96], ["#0b0d10", "#34c3ff", "APEX GT", 108], ["#d9dde2", "#0b3552", "VELA MARINA", 92], ["#101a12", "#d7f0c8", "OLIVA RACING OIL", 80]];
    rows.forEach(([bg, fg, text, size], i) => {
      g.fillStyle = bg; g.fillRect(0, i * 128, 1024, 128);
      g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = `italic 800 ${size}px "Arial Narrow", Arial, sans-serif`;
      g.fillText(text, 512, i * 128 + 68, 960);
      if (i > 1) { g.fillRect(0, i * 128 + 4, 1024, 5); g.fillRect(0, i * 128 + 119, 1024, 5); }
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  return { dress() { for (const add of pending) add(); pending.length = 0; },
    root, dome,
    update(dt) { look.shared.uTime.value += dt; },
    resize(h) { sprite.uniforms.uScale.value = h; },
  };
}
