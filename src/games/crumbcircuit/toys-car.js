// Die-cast miniature racers. Local +Y up, nose toward -Z, tires touch y = 0.
import * as THREE from "three";
import { TAU, ball, bell, block, build, clamp, curve, disc, fuse, grid, lathe, lerp, numeral, place, ring, smooth, steps, tint, tube } from "./toys-shape.js";

const WHEEL = { radius: 0.255, width: 0.25, x: 0.525, arch: 0.3 };
const CREAM = "#fff0d2", INK = "#15171d", RUBBER = "#1b1c21", CHROME = "#f3f6fa", STEEL = "#8d96a3";
const WAIST = 0.4;

// Each variant is a handful of silhouette curves plus its own trim list.
const SPECS = {
  zip: {
    number: "7", axles: [-0.7, 0.68], n: 3.3, sill: 0.16, front: -1.12, rear: 1.1,
    deck: [[-1.12, 0.5], [-0.75, 0.575], [-0.3, 0.63], [0.2, 0.645], [0.75, 0.66], [1.1, 0.67]],
    width: [[-1.12, 0.57], [-0.7, 0.655], [-0.1, 0.592], [0.2, 0.6], [0.68, 0.668], [1.1, 0.61]],
    fender: [0.085, 0.07], nose: [0.3, 0.13, 0.11, 0.08], tail: [0.13, 0.05, 0.05, 0.07],
    cabin: { front: [-0.36, -0.06], rear: [0.96, 0.36], width: [0.5, 0.375], roof: 0.965, n: 4, bow: 0.035,
      windows: [[-0.66, 0.66, 0.14, 0.86], [0.98, 1.98, 0.2, 0.84], [2.5, 3.783, 0.24, 0.85], [-1.98, -0.98, 0.2, 0.84]] },
  },
  bolt: {
    number: "24", axles: [-0.7, 0.68], n: 4.6, sill: 0.19, front: -1.11, rear: 1.08,
    deck: [[-1.11, 0.57], [-0.7, 0.61], [-0.3, 0.635], [0.3, 0.65], [1.08, 0.655]],
    width: [[-1.11, 0.585], [-0.7, 0.645], [-0.15, 0.585], [0.2, 0.585], [0.68, 0.65], [1.08, 0.595]],
    fender: [0.06, 0.06], nose: [0.12, 0.06, 0.05, 0.05], tail: [0.09, 0.035, 0.03, 0.05],
    cabin: { front: [-0.38, -0.13], rear: [0.98, 0.74], width: [0.515, 0.43], roof: 0.985, n: 5.5, bow: 0.02, cream: true,
      windows: [[-0.68, 0.68, 0.16, 0.86], [0.92, 1.56, 0.2, 0.84], [1.66, 2.18, 0.2, 0.84], [2.48, 3.803, 0.22, 0.84], [-1.56, -0.92, 0.2, 0.84], [-2.18, -1.66, 0.2, 0.84]] },
  },
  pop: {
    number: "5", axles: [-0.68, 0.68], n: 4.4, sill: 0.17, front: -1.11, rear: 1.1,
    deck: [[-1.11, 0.57], [-0.9, 0.6], [-0.4, 0.62], [1.1, 0.625]],
    width: [[-1.11, 0.57], [-0.68, 0.655], [0, 0.615], [0.68, 0.66], [1.1, 0.6]],
    fender: [0.03, 0.03], nose: [0.2, 0.09, 0.05, 0.06], tail: [0.1, 0.035, 0.03, 0.05],
    cabin: { front: [-1.0, -0.76], rear: [1.08, 1.0], width: [0.56, 0.49], roof: 1.055, n: 5, bow: 0.025, cream: true,
      windows: [[-0.69, 0.69, 0.14, 0.8], [0.9, 1.32, 0.2, 0.78], [1.4, 1.74, 0.2, 0.78], [1.82, 2.24, 0.2, 0.78], [2.5, 3.783, 0.26, 0.78], [-1.32, -0.9, 0.2, 0.78], [-1.74, -1.4, 0.2, 0.78], [-2.24, -1.82, 0.2, 0.78]] },
  },
  jet: {
    number: "3", axles: [-0.72, 0.68], n: 2.7, sill: 0.15, front: -1.14, rear: 1.1,
    deck: [[-1.14, 0.47], [-0.72, 0.535], [-0.2, 0.57], [0.3, 0.57], [0.68, 0.56], [1.1, 0.5]],
    width: [[-1.14, 0.56], [-0.72, 0.662], [-0.1, 0.545], [0.15, 0.55], [0.68, 0.668], [1.1, 0.5]],
    fender: [0.13, 0.13], nose: [0.34, 0.2, 0.12, 0.1], tail: [0.34, 0.16, 0.08, 0.1],
  },
};
export const VARIANTS = Object.keys(SPECS);

// The body is one continuous loft. Its lower edge rises over each axle, which cuts true wheel arches.
function makeShell(spec) {
  const deck = curve(spec.deck), width = curve(spec.width), { n, axles, front, rear } = spec;
  const round = (d, r) => d < r ? 1 - Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)) : 0;
  const section = (z) => {
    const f = round(z - front, spec.nose[0]), b = round(rear - z, spec.tail[0]);
    return {
      z, a: width(z) - f * spec.nose[1] - b * spec.tail[1],
      top: deck(z) - f * spec.nose[2] - b * spec.tail[2],
      sill: spec.sill + f * spec.nose[3] + b * spec.tail[3],
      swell: spec.fender[0] * bell(z - axles[0], 0.33) + spec.fender[1] * bell(z - axles[1], 0.36),
      door: smooth(axles[0] + 0.3, axles[0] + 0.5, z) * (1 - smooth(axles[1] - 0.5, axles[1] - 0.3, z)),
    };
  };
  // p runs 0 at the spine, 1 at the widest point, 2 at the sill.
  const along = (s, p) => {
    if (p <= 1) {
      const a = (1 - p) * Math.PI / 2, c = Math.cos(a), t = Math.sin(a), r = (c ** n + t ** n) ** (-1 / n);
      const q = r * c, h = r * t;
      return [s.a * q, WAIST + (s.top - WAIST) * h + s.swell * bell(q - 0.74, 0.21) * Math.min(1, h * 1.6)];
    }
    const t = p - 1, y = lerp(WAIST, s.sill, t);
    return [s.a - 0.035 * t * t - 0.02 * s.door * bell(t - 0.62, 0.3), y];
  };
  const archY = (z) => Math.max(...axles.map((c) => Math.abs(z - c) < WHEEL.arch ? WHEEL.radius + Math.sqrt(WHEEL.arch ** 2 - (z - c) ** 2) : 0));
  const edge = (s) => {
    const y = archY(s.z);
    if (y <= s.sill) return 2;
    if (y <= WAIST) return 1 + (WAIST - y) / (WAIST - s.sill);
    let p = 1;
    while (p > 0.1 && along(s, p)[1] < y) p -= 0.004;
    return p;
  };
  const solve = (s, lo, hi, test) => { for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (test(along(s, m))) lo = m; else hi = m; } return along(s, lo); };
  const topY = (x, z) => solve(section(z), 0, 1, ([q]) => q < Math.abs(x))[1];
  const sideX = (y, z) => solve(section(z), 0.45, 2, ([, h]) => h > y)[0];
  const edgePoint = (z) => { const s = section(z); return along(s, edge(s)); };

  const zs = [];
  const fixed = [];
  for (const c of axles) for (const t of steps(0, Math.PI, 16)) fixed.push(c - Math.cos(t) * (WHEEL.arch - 0.0004));
  for (const c of axles) fixed.push(c - WHEEL.arch - 0.0004, c + WHEEL.arch + 0.0004);
  for (const t of steps(0, 1, 7)) fixed.push(front + spec.nose[0] * (1 - Math.cos(t * Math.PI / 2)), rear - spec.tail[0] * (1 - Math.cos(t * Math.PI / 2)));
  zs.push(...fixed.filter((z, i) => fixed.every((o, j) => j >= i || Math.abs(o - z) > 0.0005)));
  for (const z of steps(front, rear, 40)) if (zs.every((o) => Math.abs(o - z) > 0.02)) zs.push(z);
  zs.sort((a, b) => a - b);

  const K = 16, us = steps(-1, 1, K * 2), cache = new Map();
  // Upper columns keep the same parameter on either side of an arch, so the cut never shears the flank.
  const param = (u, e) => { const split = 11 / 16, t = Math.min(1, e * 0.85), v = Math.abs(u); return v <= split ? v / split * t : lerp(t, e, (v - split) / (1 - split)); };
  const at = (z, u) => {
    if (!cache.has(z)) { const s = section(z); cache.set(z, [s, edge(s)]); }
    const [s, e] = cache.get(z), [x, y] = along(s, param(u, e));
    return [Math.sign(u) * x, y, z];
  };
  const skin = grid(zs, us, at); // winding already faces out
  // Exact normals from the loft itself: arch rows are slivers, and averaging them would leave creases.
  zs.forEach((z, i) => us.forEach((u, j) => {
    const [s, e] = cache.get(z), p = param(u, e), sample = (w, q) => along(section(clamp(w, front, rear)), clamp(q, 0, 2));
    const dz = [sample(z - 0.003, p), sample(z + 0.003, p)], dp = [along(s, Math.max(0, p - 0.01)), along(s, Math.min(2, p + 0.01))];
    const a = new THREE.Vector3(dp[1][0] - dp[0][0], dp[1][1] - dp[0][1], 0);
    const b = new THREE.Vector3(dz[1][0] - dz[0][0], dz[1][1] - dz[0][1], clamp(z + 0.003, front, rear) - clamp(z - 0.003, front, rear));
    const n = b.cross(a).normalize();
    skin.attributes.normal.setXYZ(i * us.length + j, u === 0 ? 0 : Math.sign(u) * n.x, n.y, n.z);
  }));
  const parts = [skin];
  for (const side of [-1, 1]) parts.push(grid(zs, [0, 0.06], (z, d) => { const [x, y] = edgePoint(z); return [side * (x - d), y, z]; }, { out: () => [0, -1, 0] }));
  for (const [z, dir] of [[zs[0], -1], [zs.at(-1), 1]]) {
    const rim = us.map((u) => at(z, u)), hub = [0, (rim[0][1] + rim[K][1]) / 2, z], points = [hub, ...rim], index = [];
    for (let i = 1; i <= rim.length; i++) index.push(0, i, i % rim.length + 1);
    parts.push(build(points, index, () => [0, 0, dir]));
  }
  // Where the front or rear face sits at a given half width, so bumpers hug the corners.
  const faceZ = (x, y, dir) => { let z = dir < 0 ? front : rear; while (sideX(y, z) < Math.abs(x) && Math.abs(z) > 0.8) z -= dir * 0.004; return z; };
  return { parts, topY, sideX, edgePoint, section, faceZ };
}

// Cabin surface S(angle, height): angle 0 faces the nose, height 0 meets the deck, 1 meets the roof.
function makeCabin(c, topY) {
  const plan = (a, h) => {
    const dx = Math.sin(a), dz = -Math.cos(a), r = (Math.abs(dx) ** c.n + Math.abs(dz) ** c.n) ** (-1 / c.n), b = Math.sin(Math.PI * clamp(h)) * c.bow;
    const f = lerp(...c.front, h) - b, e = lerp(...c.rear, h) + b, w = lerp(...c.width, h) + b * 0.6;
    return [w * r * dx, (f + e) / 2 + (e - f) / 2 * r * dz];
  };
  const crown = 0.035, eave = c.roof - crown;
  const at = (a, h, lift = 0) => {
    const [x, z] = plan(a, h), [bx, bz] = plan(a, 0), y = lerp(topY(bx, bz) - 0.012, eave, h);
    return [x + lift * Math.sin(a), y + lift * 0.35, z - lift * Math.cos(a)];
  };
  const [f, e] = [c.front[1], c.rear[1]], w = c.width[1], mid = (f + e) / 2, half = (e - f) / 2;
  const roofY = (x, z) => eave + crown * (1 - Math.min(1, (Math.abs(x / w) ** c.n + Math.abs((z - mid) / half) ** c.n) ** (1 / c.n)) ** 2.4);
  const dome = (a, s) => { const [x, z] = plan(a, 1), px = x * s, pz = mid + (z - mid) * s; return [px, roofY(px, pz), pz]; };
  const out = (x, y, z) => [x, (y - 0.7) * 1.2, z - mid];

  const angles = new Set(steps(-Math.PI, Math.PI, 48));
  const marks = c.windows.flatMap(([a, b]) => [a, b]).map((a) => a > Math.PI ? a - TAU : a);
  const as = [...[...angles].filter((a) => marks.every((m) => Math.abs(m - a) > 0.03)), ...marks].sort((a, b) => a - b);
  const hs = [...new Set([0, 0.07, 0.3, 0.42, 0.54, 0.66, 0.74, 0.9, ...c.windows.flatMap(([, , lo, hi]) => [lo, hi])])].sort((a, b) => a - b);
  const inside = (h, a) => c.windows.some(([lo, hi, l, t]) => h > l && h < t && ((a > lo && a < hi) || (a + TAU > lo && a + TAU < hi)));
  const wall = grid(hs, as, (h, a) => at(a, h), { out, skip: inside });
  const roof = grid([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], as, (k, a) => {
    if (k > 5) return dome(a, lerp(0.84, 0.001, (k - 5) / 4));
    const t = k / 5, p = at(a, 0.9), q = at(a, 1), r = dome(a, 0.84);
    return p.map((v, i) => (1 - t) ** 2 * v + 2 * t * (1 - t) * q[i] + t * t * r[i]);
  }, { out });
  const glass = grid([0.05, 0.2, 0.35, 0.5, 0.65, 0.78, 0.9], steps(-Math.PI, Math.PI, 40), (h, a) => at(a, h, -0.016), { out });
  const seals = c.windows.map(([a0, a1, h0, h1]) => grid([0, 1, 2], ring(40), (k, t) => {
    const x = Math.cos(t), y = Math.sin(t), pow = k ? 7 : 400, m = Math.max(Math.abs(x), Math.abs(y));
    const r = k ? ((Math.abs(x / m) ** pow + Math.abs(y / m) ** pow) ** (-1 / pow)) / m : 1 / m;
    const am = k ? (a1 - a0) / 2 - 0.045 : (a1 - a0) / 2 + 0.01, hm = k ? (h1 - h0) / 2 - 0.055 : (h1 - h0) / 2 + 0.012;
    return at((a0 + a1) / 2 + x * r * am, (h0 + h1) / 2 + y * r * hm, k === 2 ? -0.02 : 0.005);
  }, { out, wrap: true }));
  return { wall, roof, glass, seals, roofY, at, base: (c.front[0] + c.rear[0]) / 2 };
}

function makeWheel(mats, accent) {
  const { radius: R, width: W } = WHEEL, h = W / 2, r = 0.158;
  // The lathe axis is Y; outer face is +Y until the wheel is turned onto X.
  const tire = lathe([[r, -h + 0.02], [r + 0.02, -h + 0.002], [R - 0.055, -h], [R - 0.02, -h + 0.018], [R - 0.003, -h + 0.05], [R - 0.003, -0.05], [R - 0.016, -0.046], [R - 0.016, -0.034], [R - 0.003, -0.03],
    [R - 0.003, 0.03], [R - 0.016, 0.034], [R - 0.016, 0.046], [R - 0.003, 0.05], [R - 0.003, h - 0.05], [R - 0.02, h - 0.018], [R - 0.055, h], [r + 0.02, h - 0.002], [r, h - 0.02]], 32);
  const rubber = [tint(tire, RUBBER)];
  for (let i = 0; i < 20; i++) for (const side of [-1, 1]) {
    const a = (i + (side > 0 ? 0.5 : 0)) * TAU / 20;
    rubber.push(tint(place(new THREE.BoxGeometry(0.016, 0.062, 0.04), [Math.cos(a) * (R - 0.0105), side * (h - 0.046), Math.sin(a) * (R - 0.0105)], [0, -a, side * 0.16]), "#24262c"));
  }
  rubber.push(tint(lathe([[R - 0.064, h - 0.002], [R - 0.06, h + 0.004], [R - 0.045, h + 0.004], [R - 0.041, h - 0.002]].reverse(), 32), CREAM));
  const metal = [
    tint(lathe([[0.001, 0.0], [0.13, 0.0], [0.147, 0.05], [0.15, h - 0.03]].reverse(), 28), "#49505c"),
    tint(lathe([[0.15, h - 0.03], [0.158, h + 0.006], [0.167, h + 0.006], [0.17, h - 0.01]].reverse(), 32), CHROME),
    tint(lathe([[0.06, 0.03], [0.062, h - 0.045], [0.05, h - 0.022], [0.03, h - 0.012], [0.001, h - 0.01]], 18), accent),
    tint(lathe([[0.001, -h + 0.03], [0.15, -h + 0.03]], 20), "#3c424c"),
  ];
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    metal.push(tint(place(block(0.125, 0.034, 0.05, 0.011, 2), [Math.cos(a) * 0.098, h - 0.044, Math.sin(a) * 0.098], [0, -a, 0.1]), CHROME));
    metal.push(tint(place(ball(0.011, 8, 6), [Math.cos(a + 0.63) * 0.072, 0.03, Math.sin(a + 0.63) * 0.072]), STEEL));
  }
  const turn = (g) => g.rotateZ(-Math.PI / 2);
  return [new THREE.Mesh(turn(fuse(rubber)), mats.rubber), new THREE.Mesh(turn(fuse(metal)), mats.metal)];
}

export function createToy(accent = "#ff533f", variant = "zip") {
  const key = SPECS[variant] ? variant : "zip", spec = SPECS[key];
  const base = new THREE.Color(accent), deep = base.clone().multiplyScalar(0.42), paintHex = base.clone();
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ name: "candy-enamel", vertexColors: true, roughness: 0.3, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide, shadowSide: THREE.BackSide }),
    metal: new THREE.MeshStandardMaterial({ name: "chrome", vertexColors: true, roughness: 0.17, metalness: 0.88 }),
    trim: new THREE.MeshStandardMaterial({ name: "satin-trim", vertexColors: true, roughness: 0.55, metalness: 0.05 }),
    rubber: new THREE.MeshStandardMaterial({ name: "rubber", vertexColors: true, roughness: 0.82, metalness: 0 }),
    glass: new THREE.MeshPhysicalMaterial({ name: "tinted-glass", color: "#1c4450", roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.4, depthWrite: false }),
    tail: new THREE.MeshPhysicalMaterial({ name: "tail-lamp", vertexColors: true, emissive: "#ff1c12", emissiveIntensity: 0.55, roughness: 0.18, clearcoat: 1 }),
    head: new THREE.MeshPhysicalMaterial({ name: "head-lamp", vertexColors: true, emissive: "#ffdf9a", emissiveIntensity: 0.5, roughness: 0.14, clearcoat: 1 }),
    flame: new THREE.MeshBasicMaterial({ name: "boost-flame", vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false }),
  };
  const bin = { paint: [], metal: [], trim: [], glass: [], tail: [], head: [] };
  const add = (to, geometry, color) => bin[to].push(tint(geometry, color));
  const shell = makeShell(spec), { topY, sideX, edgePoint, faceZ } = shell, { front, rear, axles } = spec;
  // Candy depth: the enamel pools darker toward the sills.
  const candy = (p, i) => paintHex.clone().lerp(deep, 0.5 * smooth(0.42, 0.14, p.getY(i)));
  for (const part of shell.parts) add("paint", part, candy);

  // Underbody: a cast base plate, dark fillers behind the sills, and wheel wells.
  add("metal", place(block(0.6, 0.07, rear - front - 0.16, 0.02), [0, 0.145, (front + rear) / 2]), STEEL);
  add("trim", place(new THREE.BoxGeometry(0.66, 0.24, rear - front - 0.14), [0, 0.28, (front + rear) / 2]), INK);
  const span = [axles[0] + WHEEL.arch, axles[1] - WHEEL.arch];
  add("trim", place(block(1.07, 0.1, span[1] - span[0], 0.015), [0, spec.sill + 0.025, (span[0] + span[1]) / 2]), INK);
  for (const z of axles) for (const side of [-1, 1]) {
    add("trim", grid([0.32, 0.45, 0.58], steps(-0.25, Math.PI + 0.25, 18), (x, a) => [side * x, WHEEL.radius + 0.298 * Math.sin(a), z + 0.298 * Math.cos(a)], { out: (x, y, w) => [0, WHEEL.radius - y, z - w] }), "#0c0d11");
    add("trim", grid([0.001, 0.298], ring(20), (r, a) => [side * 0.335, Math.max(0.13, WHEEL.radius + r * Math.sin(a)), z + r * Math.cos(a)], { wrap: true, out: () => [side, 0, 0] }), "#0c0d11");
    const lip = steps(-0.02, Math.PI + 0.02, 22).map((a) => { const w = z - Math.cos(a) * 0.2992, [x, y] = edgePoint(w); return [side * (x + 0.001), y, w]; });
    add(key === "bolt" ? "trim" : "paint", tube(lip, key === "bolt" ? 0.026 : 0.016, 26, 6), key === "bolt" ? INK : paintHex);
  }

  // Panel gaps: thin dark lines laid on the enamel, so doors and lids read at toy scale.
  const seam = (line) => add("trim", tube(line, 0.0042, line.length + 2, 4), deep.clone().multiplyScalar(0.35));
  const flank = (side, z, lo, hi) => steps(lo, hi, 7).map((y) => [side * sideX(y, z), y, z]);
  const doorTop = key === "jet" ? 0.5 : 0.56;
  for (const side of [-1, 1]) {
    if (key !== "jet") { seam(flank(side, -0.3, spec.sill + 0.03, doorTop)); seam(flank(side, 0.3, spec.sill + 0.03, doorTop)); }
    seam(steps(-0.34, 0.33, 10).map((z) => [side * sideX(spec.sill + 0.045, z), spec.sill + 0.045, z]));
    if (key !== "jet") {
      add("metal", place(block(0.02, 0.022, 0.085, 0.009, 2), [side * (sideX(0.515, 0.2) + 0.008), 0.515, 0.2]), CHROME);
      const [mx, mz] = key === "pop" ? [0.66, -0.64] : [0.585, -0.2];
      add("paint", place(ball(0.055, 14, 10), [side * mx, 0.715, mz], [0, 0, 0], [1, 0.72, 0.62]), paintHex);
      add("metal", place(ball(0.045, 14, 8), [side * mx, 0.715, mz + 0.022], [0, 0, 0], [0.9, 0.68, 0.35]), CHROME);
      add("trim", tube([[side * (mx - 0.02), 0.7, mz], [side * (mx - 0.07), 0.66, mz], [side * (mx - 0.13), 0.62, mz]], 0.012, 6, 6), INK);
    }
  }
  if (key !== "pop") {
    const a = front + spec.nose[0] * 0.75, b = key === "jet" ? -0.38 : spec.cabin.front[0] - 0.06, w = key === "jet" ? 0.26 : 0.4;
    seam([...steps(b, a, 8).map((z) => [-w * lerp(1, 0.86, (z - b) / (a - b)), 0, z]), ...steps(-0.6, 0.6, 4).map((t) => [w * t, 0, a - 0.03 * (1 - t * t)]), ...steps(a, b, 8).map((z) => [w * lerp(1, 0.86, (z - b) / (a - b)), 0, z])].map(([x, , z]) => [x, topY(x, z), z]));
  }

  // Cabin, interior and a little wooden peg driver.
  let cabin = null;
  const person = (x, y, z) => {
    add("trim", place(lathe([[0.001, 0.19], [0.03, 0.185], [0.062, 0.14], [0.085, 0.06], [0.09, 0]].reverse(), 16), [x, y, z]), "#d99a55");
    add("trim", place(ball(0.078, 18, 14), [x, y + 0.215, z]), "#f2c48d");
    add("paint", place(new THREE.SphereGeometry(0.093, 20, 12, 0, TAU, 0, Math.PI * 0.56), [x, y + 0.222, z], [0.16, 0, 0]), CREAM);
    add("paint", grid(steps(-0.9, 0.9, 10), [-0.17, 0.17], (t, d) => { const c = Math.cos(t), r = 0.096; return [x + d * 0.105, y + 0.222 + r * c * Math.sqrt(1 - (d * 0.5) ** 2), z + r * Math.sin(t)]; }, { out: (a, b, c) => [0, b - y - 0.2, c - z] }), paintHex);
    add("trim", grid(steps(-1.0, 1.0, 10), [-0.16, 0.2], (t, v) => [x + Math.sin(t) * 0.097, y + 0.215 + v * 0.16, z - Math.cos(t) * 0.097], { out: (a, b, c) => [a - x, 0, c - z] }), INK);
  };
  const steering = (x, y, z) => {
    add("trim", place(new THREE.TorusGeometry(0.066, 0.011, 8, 22), [x, y, z], [-0.35, 0, 0]), INK);
    add("trim", place(new THREE.BoxGeometry(0.12, 0.014, 0.01), [x, y, z], [-0.35, 0, 0]), STEEL);
  };
  if (spec.cabin) {
    const c = spec.cabin;
    cabin = makeCabin(c, topY);
    add("paint", cabin.wall, paintHex);
    add("paint", cabin.roof, c.cream ? CREAM : paintHex);
    add("glass", cabin.glass, "#ffffff");
    for (const seal of cabin.seals) add("trim", seal, INK);
    const fz = c.front[0] + (key === "pop" ? 0.12 : 0.1), dw = c.width[0] - 0.05;
    add("trim", grid([0.001, 0.35, 0.65, 0.93], ring(40), (k, a) => { const [x, , z] = cabin.at(a, 0), w = cabin.base; return [x * k, topY(x * k, w + (z - w) * k) + 0.006, w + (z - w) * k]; }, { wrap: true, out: () => [0, 1, 0] }), "#262329");
    add("trim", place(block(dw * (key === "zip" ? 1.5 : 1.66), 0.075, 0.13, 0.03), [0, topY(0, fz) + 0.03, fz + 0.06]), "#3a2f31");
    const row = key === "pop" ? [-0.36, 0.14, 0.62] : key === "bolt" ? [0.2, 0.62] : [0.24];
    for (const z of row) for (const x of [-0.19, 0.19]) {
      add("trim", place(block(0.25, 0.22, 0.075, 0.035), [x, topY(0, z) + 0.09, z], [0.16, 0, 0]), "#c98a4f");
      add("trim", place(block(0.13, 0.07, 0.055, 0.025), [x, topY(0, z) + 0.225, z + 0.03]), "#e6b57a");
    }
    person(-0.19, topY(0, row[0]) - 0.07, row[0] - 0.13);
    steering(-0.19, topY(0, row[0]) + 0.075, row[0] - 0.28);
  } else {
    // Speedster: leather-rimmed cockpit, wraparound screen and a headrest that flows into a fin.
    const cz = 0.02, rx = 0.245, rz = 0.27;
    const oval = (s, lift) => (a) => { const x = Math.cos(a) * rx * s, z = cz + Math.sin(a) * rz * s; return [x, topY(x, z) + lift, z]; };
    add("trim", grid([1, 0.6, 0.2, 0.001], ring(32), (s, a) => oval(s, 0.006)(a), { wrap: true, out: () => [0, 1, 0] }), "#17141a");
    add("trim", tube(ring(28).map(oval(1, 0.01)), 0.026, 48, 8, true), "#c07a42");
    person(0, 0.575, 0.06);
    steering(0, 0.655, -0.11);
    const screen = (a, h) => { const x = Math.sin(a) * 0.3 * (1 - h * 0.12), z = cz - 0.02 - Math.cos(a) * 0.32 + h * 0.13; return [x, lerp(topY(x, z) + 0.004, 0.735 - 0.07 * (a / 1.15) ** 2, h), z]; };
    add("glass", grid(steps(-1.15, 1.15, 20), steps(0, 1, 5), screen, { out: (x, y, z) => [x, 0.1, z - cz] }), "#ffffff");
    add("metal", tube(steps(-1.15, 1.15, 16).map((a) => screen(a, 1)), 0.011, 32, 6), CHROME);
    add("metal", tube(steps(-1.15, 1.15, 16).map((a) => screen(a, 0)), 0.009, 32, 6), CHROME);
    const hump = (t) => ({ w: 0.155 * Math.sqrt(Math.max(0, 1 - t ** 2.2)) * (1 - 0.35 * t), h: 0.2 * (1 - t ** 1.8) });
    add("paint", grid(steps(0, 1, 18), steps(0, Math.PI, 16), (t, a) => { const { w, h } = hump(t), z = lerp(0.235, 1.0, t); return [Math.cos(a) * w, topY(0, z) - 0.03 + Math.sin(a) ** 0.8 * (h + 0.03), z]; }, { out: (x, y) => [x, y - 0.5, 0] }), paintHex);
    add("trim", grid([1, 0.5, 0.001], ring(24), (s, a) => [Math.cos(a) * 0.15 * s, 0.635 + Math.sin(a) * 0.115 * s, 0.232 - (1 - s) * 0.025], { wrap: true, out: () => [0, 0, -1] }), "#c07a42");
    const fin = new THREE.Shape();
    fin.moveTo(0.42, 0.68); fin.bezierCurveTo(0.68, 0.74, 0.84, 0.86, 0.98, 0.95); fin.quadraticCurveTo(1.06, 0.97, 1.06, 0.88); fin.bezierCurveTo(1.05, 0.7, 1.02, 0.6, 0.94, 0.46); fin.lineTo(0.5, 0.5);
    add("paint", place(new THREE.ExtrudeGeometry(fin, { depth: 0.022, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 12 }), [0.011, 0, 0], [0, -Math.PI / 2, 0]), paintHex);
    for (const side of [-1, 1]) add("paint", numeral("3", 0.1, 0.011, (u, v) => [side * 0.0245, 0.79 + v, 0.915 - side * u], () => [side, 0, 0]), CREAM);
  }

  // Racing graphics, wrapped to the surface they sit on. Top numbers read from the chase camera.
  const up = () => [0, 1, 0];
  const stripe = (x0, x1, z0, z1, h, color) => add("paint", grid(steps(z0, z1, 24), steps(x0, x1, 4), (z, x) => [x, h(x, z) + 0.0045, z], { out: up }), color);
  const nose = front + spec.nose[0] * 0.12, tail = rear - spec.tail[0] * 0.3;
  if (key === "zip") {
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-0.135, -0.035] : [0.035, 0.135];
      stripe(a, b, nose, -0.35, topY, CREAM);
      stripe(a, b, 0.0, 0.3, cabin.roofY, CREAM);
      stripe(a, b, 0.965, tail, topY, CREAM);
    }
  } else if (key === "bolt") {
    for (const [x0, x1] of [[-0.4, -0.27], [-0.235, -0.195]]) stripe(x0, x1, nose, -0.44, topY, CREAM);
  } else if (key === "jet") {
    stripe(-0.1, 0.1, front + 0.07, -0.31, topY, CREAM);
  }
  const badge = (at, out, r) => {
    add("paint", disc(r, (u, v) => at(u, v, 0.007), out), CREAM);
    add("paint", grid([r * 0.86, r * 0.93], ring(36), (q, a) => at(q * Math.cos(a), q * Math.sin(a), 0.009), { wrap: true, out }), deep);
    add("paint", numeral(spec.number, r * (spec.number.length > 1 ? 0.78 : 1.04), r * (spec.number.length > 1 ? 0.1 : 0.125), (u, v) => at(u, v, 0.013), out), INK);
  };
  for (const side of [-1, 1]) badge((u, v, l) => [side * (sideX(0.365 + v, -side * u) + l), 0.365 + v, -side * u], () => [side, 0, 0], key === "jet" ? 0.125 : 0.145);
  if (cabin) {
    const r = key === "zip" ? 0.135 : key === "bolt" ? 0.2 : 0.235, z0 = key === "zip" ? 0.15 : key === "bolt" ? 0.36 : 0.3;
    badge((u, v, l) => [u, cabin.roofY(u, z0 - v) + l, z0 - v], up, r);
  } else badge((u, v, l) => [u, topY(u, -0.62 - v) + l, -0.62 - v], up, 0.15);
  // Flank pinstripe or two-tone band.
  const lineY = key === "pop" ? 0.545 : 0.235;
  for (const side of [-1, 1]) add("paint", grid(steps(-0.37, 0.35, 12), [-0.012, 0.012], (z, d) => [side * (sideX(lineY + d, z) + 0.004), lineY + d, z], { out: () => [side, 0, 0] }), CREAM);

  // Lamps: chrome bezel, domed lens, bright core. `dir` is the facing along Z.
  const lamp = (to, x, y, z, r, dir, lens, core, sx = 1, sy = 1) => {
    add("metal", place(new THREE.TorusGeometry(r, r * 0.17, 6, 20), [x, y, z], [0, 0, 0], [sx, sy, 1]), CHROME);
    add("trim", place(new THREE.CylinderGeometry(r, r, 0.03, 18), [x, y, z - dir * 0.012], [Math.PI / 2, 0, 0], [sx, 1, sy]), INK);
    add(to, place(ball(r * 0.9, 16, 8), [x, y, z], [0, 0, 0], [sx, sy, 0.34]), lens);
    add(to, place(ball(r * 0.42, 10, 6), [x, y, z + dir * r * 0.27], [0, 0, 0], [sx, sy, 0.3]), core);
  };
  const RED = "#d8140f", HOT = "#ff8a62", AMBER = "#ff9a2e", LENS = "#fff3cf", CORE = "#ffffff";
  const bumper = (y, z, w, dir, r, color = CHROME, to = "metal", gap = r * 0.55) => {
    const line = steps(-1, 1, 18).map((t) => [t * w, 0, Math.min(Math.abs(z) - r, Math.abs(faceZ(t * w, y, dir)) + gap) * dir]);
    add(to, place(tube(line, r, 26, 8), [0, y, 0], [0, 0, 0], [1, 1.35, 1]), color);
    for (const end of [line[0], line.at(-1)]) add(to, place(ball(r, 8, 6), [end[0], y, end[2]], [0, 0, 0], [1, 1.35, 1]), color);
  };
  const panel = (x, y, z, w, h, d = 0.03, color = INK, to = "trim") => add(to, place(block(w, h, d, Math.min(w, h, d) * 0.45), [x, y, z]), color);
  const pipes = [];
  const pipe = (x, y, r, z = 1.15) => {
    add("metal", place(lathe([[r * 0.72, -0.16], [r * 0.74, 0], [r * 0.9, 0.012], [r, 0], [r, -0.2], [r * 0.8, -0.24]].reverse(), 20), [x, y, z - 0.012], [Math.PI / 2, 0, 0]), CHROME);
    add("trim", place(new THREE.CircleGeometry(r * 0.74, 18), [x, y, z - 0.06]), "#08080a");
    pipes.push([x, y, z - 0.03, r]);
  };
  const plate = (y, z) => {
    panel(0, y, z, 0.25, 0.105, 0.016, CREAM, "paint");
    add("paint", numeral(spec.number, 0.068, 0.0085, (u, v) => [u, y + v, z + 0.0105], () => [0, 0, 1]), INK);
  };
  const diffuser = (z, w) => {
    panel(0, 0.19, z - 0.06, w, 0.1, 0.1);
    for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) panel(x * w / 0.62, 0.165, z - 0.015, 0.016, 0.085, 0.09, "#2a2d35");
  };
  const grille = (y, z, w, h, bars) => {
    panel(0, y, z, w, h, 0.05);
    for (let i = 0; i < bars; i++) add("metal", place(new THREE.CapsuleGeometry(0.0075, w * 0.84, 2, 5), [0, y + (i - (bars - 1) / 2) * h / (bars + 0.6), z - 0.024], [0, 0, Math.PI / 2]), CHROME);
  };

  if (key === "zip") {
    panel(0, 0.475, rear, 0.98, 0.185, 0.03);
    for (const s of [-1, 1]) { lamp("tail", s * 0.395, 0.48, rear + 0.022, 0.07, 1, RED, HOT); lamp("tail", s * 0.235, 0.48, rear + 0.022, 0.055, 1, RED, AMBER); lamp("head", s * 0.39, 0.45, front + 0.055, 0.078, -1, LENS, CORE); pipe(s * 0.3, 0.235, 0.044); }
    plate(0.478, rear + 0.022); bumper(0.33, 1.16, 0.55, 1, 0.03); diffuser(1.12, 0.62);
    grille(0.36, front + 0.005, 0.42, 0.11, 3); bumper(0.265, -1.16, 0.5, -1, 0.026);
    // Ducktail: one curled lip that lifts off the rear deck.
    const lip = [[0.9, -0.02, 0], [0.96, 0.004, 0.15], [1.03, 0.024, 0.55], [1.09, 0.04, 0.95], [1.115, 0.046, 1], [1.128, 0.036, 1], [1.122, 0.02, 0.9], [1.09, -0.03, 0.2], [1.05, -0.06, 0]];
    const rows = steps(1, -1, 24), deckAt = topY(0, 0.96);
    add("paint", grid(rows, lip, (t, [z, y, k]) => { // ends melt into the haunches
      const x = t * 0.57, fall = (1 - Math.abs(t) ** 7) ** 0.7, fx = x * 0.96, root = topY(fx, 0.97) - 0.03;
      return [lerp(fx, x, fall), lerp(root, deckAt + y + k * 0.035 + (topY(fx, 0.96) - deckAt) * (1 - k * 0.5), fall), lerp(0.97, z, fall)];
    }), paintHex);
  } else if (key === "bolt") {
    panel(0, 0.5, rear, 0.56, 0.16, 0.03); plate(0.5, rear + 0.022);
    for (const s of [-1, 1]) {
      panel(s * 0.43, 0.475, rear + 0.004, 0.19, 0.27, 0.036);
      lamp("tail", s * 0.43, 0.54, rear + 0.028, 0.062, 1, RED, HOT); lamp("tail", s * 0.43, 0.405, rear + 0.028, 0.046, 1, "#c8400f", AMBER);
      panel(s * 0.415, 0.475, front + 0.002, 0.185, 0.18, 0.04); lamp("head", s * 0.415, 0.48, front - 0.018, 0.078, -1, LENS, CORE);
      lamp("head", s * 0.11, 0.655, front + 0.1, 0.075, -1, LENS, CORE); lamp("head", s * 0.3, 0.65, front + 0.11, 0.068, -1, LENS, CORE);
      panel(s * 0.53, 0.165, 1.0, 0.18, 0.15, 0.014, INK); // mud flaps
      panel(s * 0.34, 1.025, 0.775, 0.024, 0.15, 0.17, INK);
      panel(s * 0.535, 1.09, 0.85, 0.022, 0.12, 0.25, paintHex, "paint");
    }
    pipe(0.24, 0.24, 0.04); pipe(0.34, 0.24, 0.04);
    bumper(0.3, 1.16, 0.56, 1, 0.036, INK, "trim"); diffuser(1.12, 0.5); bumper(0.3, -1.16, 0.55, -1, 0.036, INK, "trim");
    grille(0.475, front, 0.58, 0.13, 3); panel(0, 0.24, front + 0.05, 0.6, 0.06, 0.05, STEEL, "metal");
    panel(0, 0.645, front + 0.15, 0.78, 0.03, 0.05);
    add("paint", place(block(1.07, 0.032, 0.2, 0.014), [0, 1.095, 0.86], [-0.13, 0, 0]), paintHex);
    add("paint", place(block(0.28, 0.065, 0.2, 0.028), [0, 0.99, 0.0], [0.1, 0, 0]), CREAM); panel(0, 0.992, -0.095, 0.21, 0.034, 0.02);
  } else if (key === "pop") {
    for (const s of [-1, 1]) {
      panel(s * 0.475, 0.475, rear + 0.002, 0.14, 0.29, 0.034, CHROME, "metal");
      lamp("tail", s * 0.475, 0.545, rear + 0.022, 0.05, 1, RED, HOT); lamp("tail", s * 0.475, 0.425, rear + 0.022, 0.05, 1, "#ef6c12", "#ffc04a");
      lamp("head", s * 0.385, 0.46, front + 0.006, 0.09, -1, LENS, CORE);
      add("metal", tube([[s * 0.41, 1.035, -0.52], [s * 0.41, 1.085, -0.46], [s * 0.41, 1.095, 0.2], [s * 0.41, 1.085, 0.84], [s * 0.41, 1.035, 0.9]], 0.014, 30, 8), CHROME);
    }
    for (const z of [-0.34, 0.1, 0.72]) add("metal", place(new THREE.CapsuleGeometry(0.011, 0.8, 2, 5), [0, 1.093, z], [0, 0, Math.PI / 2]), CHROME);
    // Twin tailgate doors: seam, hinges and handle.
    seam([[0, 0.24, rear + 0.001], [0, 0.4, rear + 0.001], [0, 0.56, rear + 0.001]]);
    plate(0.385, rear + 0.01); panel(0, 0.505, rear + 0.012, 0.13, 0.026, 0.024, CHROME, "metal");
    for (const s of [-1, 1]) for (const y of [0.34, 0.54]) panel(s * 0.365, y, rear + 0.008, 0.034, 0.022, 0.02, CHROME, "metal");
    bumper(0.262, 1.16, 0.56, 1, 0.036); bumper(0.262, -1.16, 0.55, -1, 0.036); pipe(0.34, 0.185, 0.036);
    grille(0.36, front, 0.4, 0.085, 2);
    add("paint", disc(0.072, (u, v) => [u, 0.49 + v, front - 0.006], () => [0, 0, -1]), CREAM); add("metal", place(new THREE.TorusGeometry(0.074, 0.011, 8, 28), [0, 0.49, front - 0.004]), CHROME);
    add("paint", numeral("5", 0.07, 0.01, (u, v) => [-u, 0.49 + v, front - 0.01], () => [0, 0, -1]), INK);
  } else {
    for (const s of [-1, 1]) {
      lamp("tail", s * 0.245, 0.37, rear + 0.014, 0.074, 1, RED, HOT);
      const hx = s * 0.47, hz = -0.97;
      add("metal", place(new THREE.TorusGeometry(0.068, 0.013, 8, 28), [hx, 0.475, hz], [-0.45, 0, 0]), CHROME);
      add("head", place(ball(0.066, 20, 12), [hx, 0.475, hz + 0.004], [-0.45, 0, 0], [1, 1, 0.45]), LENS);
      add("head", place(ball(0.028, 12, 8), [hx, 0.483, hz - 0.025], [-0.45, 0, 0], [1, 1, 0.4]), CORE);
      pipe(s * 0.11, 0.235, 0.05);
      for (let i = 0; i < 4; i++) add("trim", place(new THREE.CapsuleGeometry(0.009, 0.1, 2, 5), [s * 0.3, topY(0.3, 0.3 + i * 0.045) + 0.002, 0.3 + i * 0.045], [0, 0, Math.PI / 2]), INK); // engine louvres
      // Side pipes run from the engine bay to the sill.
      add("metal", tube([[s * 0.4, 0.3, -0.34], [s * 0.545, 0.24, -0.24], [s * 0.56, 0.2, 0.0], [s * 0.56, 0.2, 0.3]], 0.03, 24, 10), CHROME);
    }
    add("metal", place(new THREE.TorusGeometry(0.1, 0.02, 10, 36), [0, 0.355, front - 0.004], [0, 0, 0], [1.9, 0.82, 1]), CHROME);
    add("trim", place(new THREE.CircleGeometry(0.1, 28), [0, 0.355, front - 0.003], [0, Math.PI, 0], [1.9, 0.82, 1]), "#08080a");
    for (const x of [-0.11, -0.055, 0, 0.055, 0.11]) add("metal", place(new THREE.CapsuleGeometry(0.006, 0.1, 2, 5), [x, 0.355, front - 0.008]), CHROME);
    bumper(0.27, 1.16, 0.42, 1, 0.022); plate(0.37, rear + 0.012);
  }

  const toy = new THREE.Group(), body = new THREE.Group();
  toy.name = `crumb-toy-${key}`; body.name = "toy-body";
  toy.userData = { variant: key, accent: `#${base.getHexString()}`, wheelRadius: WHEEL.radius };
  toy.add(body);
  for (const [name, parts] of Object.entries(bin)) {
    const mesh = new THREE.Mesh(fuse(parts), mats[name]);
    mesh.name = `toy-${name}`;
    mesh.castShadow = name !== "glass"; mesh.receiveShadow = name !== "glass";
    if (name === "glass") mesh.renderOrder = 1;
    body.add(mesh);
  }

  // Boost flames: a hot core inside a tangerine sleeve, rooted in the pipe mouths.
  const fire = [];
  for (const [x, y, z, r] of pipes) for (const [w, l, hue] of [[0.98, 0.42, "#ff8a1f"], [0.62, 0.26, "#fff6c9"]]) {
    fire.push(tint(place(lathe([[0.001, 1], [0.35, 0.72], [0.82, 0.38], [1, 0.16], [0.7, 0]].reverse().map(([q, t]) => [q * r * w, t * l]), 10), [x, y, z - 1.1], [Math.PI / 2, 0, 0]),
      (p, i) => new THREE.Color(hue).lerp(new THREE.Color(w < 0.7 ? "#ffd25a" : "#ff3b1c"), clamp((p.getZ(i) - z + 1.1) / l))));
  }
  const flame = new THREE.Mesh(fuse(fire), mats.flame);
  flame.name = "toy-flame"; flame.position.z = 1.1; flame.visible = false; flame.renderOrder = 2;
  body.add(flame);

  const [tread, rim] = makeWheel(mats, paintHex);
  axles.forEach((z, i) => [-1, 1].forEach((side) => {
    const pivot = new THREE.Group(), spin = new THREE.Group(), tag = `${i ? "rear" : "front"}-${side < 0 ? "left" : "right"}`;
    pivot.name = `toy-pivot-${tag}`; spin.name = `toy-spin-${tag}`;
    pivot.position.set(side * WHEEL.x, WHEEL.radius, z);
    for (const source of [tread, rim]) {
      const mesh = new THREE.Mesh(source.geometry, source.material);
      mesh.name = `${source === tread ? "toy-tire" : "toy-rim"}-${tag}`;
      if (side < 0) mesh.rotation.y = Math.PI;
      mesh.castShadow = mesh.receiveShadow = true;
      spin.add(mesh);
    }
    pivot.add(spin); toy.add(pivot);
  }));
  return toy;
}

// Rigs are found by name once, so clones and reloaded GLBs pose too, and userData stays plain JSON.
const rigs = new WeakMap();
function rigOf(group) {
  let rig = rigs.get(group);
  if (!rig) {
    rig = { fronts: [], spins: [] };
    group.traverse((node) => {
      if (node.name === "toy-body") rig.body = node;
      else if (node.name === "toy-flame") rig.flame = node;
      else if (node.name === "toy-tail") rig.tail = node.material;
      else if (node.name.startsWith("toy-pivot-front")) rig.fronts.push(node);
      else if (node.name.startsWith("toy-spin-")) rig.spins.push(node);
    });
    rigs.set(group, rig);
  }
  return rig;
}

/** Absolute pose. roll > 0 rolls forward (-Z), steer > 0 turns right (+X), boost and brake are 0..1. */
export function poseToy(group, { roll = 0, steer = 0, boost = 0, brake = 0, time = 0 } = {}) {
  const rig = rigOf(group), push = clamp(boost), stop = clamp(brake), turn = clamp(steer, -0.6, 0.6);
  for (const spin of rig.spins) spin.rotation.x = -roll;
  for (const pivot of rig.fronts) pivot.rotation.y = -turn;
  if (rig.body) {
    rig.body.position.y = Math.sin(time * 31) * 0.0016 + Math.sin(time * 47) * 0.002 * push;
    rig.body.rotation.set(push * 0.022 - stop * 0.026, 0, turn * 0.075);
  }
  if (rig.tail) rig.tail.emissiveIntensity = 0.55 + stop * 2.6;
  if (rig.flame) {
    const flicker = 0.88 + 0.12 * Math.sin(time * 53) * Math.cos(time * 37);
    rig.flame.visible = push > 0.01;
    rig.flame.scale.set(1, 1, Math.max(0.05, push * flicker));
  }
  return group;
}
