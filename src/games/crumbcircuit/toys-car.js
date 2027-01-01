// Die-cast pocket racers. Local +Y up, nose toward -Z, tires touch y = 0.
import * as THREE from "three";
import { bell, build, clamp, curve, fuse, grid, lathe, lerp, place, ring, smooth, steps, tint, tube, TAU } from "./toys-shape.js";
import { FRONT, REAR, wheelParts } from "./toys-wheel.js";
import { driverBody, driverHead, scarfTails } from "./toys-driver.js";
import { CREAM, INK, STEEL, makeKit } from "./toys-kit.js";
import { DRESS } from "./toys-dress.js";

const RADII = [FRONT, REAR], ARCH = [0.3, 0.335], TRACK = [0.525, 0.53], WAIST = 0.4;
const IDLE_BRAKE = 0.75, IDLE_GLOW = 0.92;

// Silhouette curves, livery colours (spares avoid clashing with the paint) and crew.
const SPECS = {
  zip: {
    number: "7", axles: [-0.7, 0.66], n: 3.3, sill: 0.15, kick: 0.2, front: -1.12, rear: 1.05, rim: "twin",
    deck: [[-1.12, 0.45], [-0.75, 0.55], [-0.3, 0.605], [0.2, 0.625], [0.7, 0.655], [1.05, 0.69]],
    width: [[-1.12, 0.585], [-0.7, 0.662], [-0.1, 0.555], [0.2, 0.565], [0.66, 0.676], [1.05, 0.6]],
    fender: [0.095, 0.1], nose: [0.3, 0.13, 0.11, 0.06], tail: [0.1, 0.04, 0.045, 0.03],
    cockpit: { z: 0.03, rx: 0.225, rz: 0.245 }, screen: 0.13, neck: [0.7, 0.05],
    hues: [[CREAM, "#ffe27a"], ["#1d2b52", "#7c1830"]], crew: ["rabbit", "#23386e", 2], scarf: "#ffc838",
  },
  bolt: {
    number: "24", axles: [-0.7, 0.66], n: 4.2, sill: 0.2, kick: 0.16, front: -1.1, rear: 1.05, rim: "steel",
    deck: [[-1.1, 0.55], [-0.7, 0.605], [-0.3, 0.63], [0.3, 0.61], [0.6, 0.6], [1.05, 0.605]],
    width: [[-1.1, 0.57], [-0.7, 0.65], [-0.15, 0.55], [0.2, 0.55], [0.66, 0.662], [1.05, 0.585]],
    fender: [0.085, 0.09], nose: [0.12, 0.06, 0.05, 0.05], tail: [0.08, 0.035, 0.03, 0.03],
    cockpit: { z: 0.04, rx: 0.27, rz: 0.27 }, screen: 0.1, neck: [0.7, 0.05],
    hues: [["#ff7a1c", "#2f6bff"], ["#ffe14d", "#ffffff"]], crew: ["fox", "#fff3dc", 1], scarf: "#e8402f",
  },
  pop: {
    number: "5", axles: [-0.69, 0.66], n: 4.4, sill: 0.16, kick: 0.2, front: -1.11, rear: 1.06, rim: "petal",
    deck: [[-1.11, 0.57], [-0.85, 0.61], [-0.4, 0.635], [1.06, 0.66]],
    width: [[-1.11, 0.57], [-0.69, 0.66], [0, 0.585], [0.66, 0.672], [1.06, 0.6]],
    fender: [0.05, 0.05], nose: [0.2, 0.09, 0.05, 0.05], tail: [0.09, 0.035, 0.03, 0.03],
    neck: [0.855, -0.06], sunroof: { z: -0.06, r: 0.205 },
    cabin: { front: [-0.84, -0.56], rear: [1.04, 0.95], width: [0.545, 0.455], roof: 0.9, n: 5, bow: 0.02,
      windows: [[-0.7, 0.7, 0.16, 0.84], [0.9, 1.5, 0.2, 0.82], [1.6, 2.24, 0.2, 0.82], [2.5, 3.783, 0.24, 0.82], [-1.5, -0.9, 0.2, 0.82], [-2.24, -1.6, 0.2, 0.82]] },
    hues: [["#e8402f", "#ffe27a"], ["#2747a8", "#14806f"]], crew: ["panda", "#e8402f", 2], scarf: "#2f62d9",
  },
  jet: {
    number: "3", axles: [-0.72, 0.66], n: 2.7, sill: 0.14, kick: 0.2, front: -1.13, rear: 1.05, rim: "turbine",
    deck: [[-1.13, 0.46], [-0.72, 0.53], [-0.2, 0.575], [0.3, 0.575], [0.66, 0.56], [1.05, 0.53]],
    width: [[-1.13, 0.56], [-0.72, 0.662], [-0.1, 0.55], [0.15, 0.555], [0.66, 0.674], [1.05, 0.585]],
    fender: [0.125, 0.11], nose: [0.34, 0.2, 0.12, 0.08], tail: [0.12, 0.04, 0.05, 0.03],
    cockpit: { z: -0.02, rx: 0.235, rz: 0.26 }, screen: 0.14, neck: [0.68, 0.01],
    hues: [["#45eab0", "#ff5f9e"], ["#ffc838", "#ffffff"]], crew: ["frog", "#ffc838", 3], scarf: "#ff5f9e",
  },
};
export const VARIANTS = Object.keys(SPECS);

// First livery colour that stands clear of the paint.
function contrast(list, base) {
  const c = new THREE.Color(), far = (hex) => { c.set(hex); return Math.hypot(c.r - base.r, c.g - base.g, c.b - base.b); };
  return list.find((hex) => far(hex) > 0.42) ?? list.at(-1);
}

// The body is one continuous loft. Its lower edge rises over each axle, which cuts true wheel arches.
function makeShell(spec) {
  const deck = curve(spec.deck), width = curve(spec.width), { n, axles, front, rear } = spec;
  const round = (d, r) => d < r ? 1 - Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)) : 0;
  const section = (z) => {
    const f = round(z - front, spec.nose[0]), b = round(rear - z, spec.tail[0]);
    return {
      z, a: width(z) - f * spec.nose[1] - b * spec.tail[1],
      top: deck(z) - f * spec.nose[2] - b * spec.tail[2],
      sill: spec.sill + f * spec.nose[3] + b * spec.tail[3] + spec.kick * smooth(0.93, 1.03, z),
      swell: spec.fender[0] * bell(z - axles[0], 0.33) + spec.fender[1] * bell(z - axles[1], 0.38),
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
  const archY = (z) => Math.max(...axles.map((c, i) => Math.abs(z - c) < ARCH[i] ? RADII[i] + Math.sqrt(ARCH[i] ** 2 - (z - c) ** 2) : 0));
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
  axles.forEach((c, i) => { for (const t of steps(0, Math.PI, 16)) fixed.push(c - Math.cos(t) * (ARCH[i] - 0.0004)); });
  axles.forEach((c, i) => fixed.push(c - ARCH[i] - 0.0004, c + ARCH[i] + 0.0004));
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
  const at2 = (z, u) => { const s = section(z); return along(s, param(u, edge(s)))[0]; };
  const skin = grid(zs, us, at, { skip: (z, u) => { // bore the cockpit; its apron covers the cut
    const pit = spec.cockpit;
    return pit && Math.abs(u) < 0.6 && (at2(z, u) / pit.rx) ** 2 + ((z - pit.z) / pit.rz) ** 2 < 1.1;
  } }); // winding already faces out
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
  return { parts, topY, sideX, edgePoint, section, along, edge, faceZ };
}

// Cabin surface S(angle, height): angle 0 faces the nose, height 0 meets the deck, 1 meets the roof.
function makeCabin(c, topY) {
  const plan = (a, h) => {
    const dx = Math.sin(a), dz = -Math.cos(a), r = (Math.abs(dx) ** c.n + Math.abs(dz) ** c.n) ** (-1 / c.n), b = Math.sin(Math.PI * clamp(h)) * c.bow;
    const f = lerp(...c.front, h) - b, e = lerp(...c.rear, h) + b, w = lerp(...c.width, h) + b * 0.6;
    return [w * r * dx, (f + e) / 2 + (e - f) / 2 * r * dz];
  };
  const crown = 0.03, eave = c.roof - crown;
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

export function createToy(accent = "#ff533f", variant = "zip") {
  const key = SPECS[variant] ? variant : "zip", spec = SPECS[key];
  const paint = new THREE.Color(accent), deep = paint.clone().multiplyScalar(0.42), hues = spec.hues.map((list) => contrast(list, paint));
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ name: "candy-enamel", vertexColors: true, roughness: 0.27, metalness: 0.14, clearcoat: 1, clearcoatRoughness: 0.045 }),
    metal: new THREE.MeshStandardMaterial({ name: "chrome", vertexColors: true, roughness: 0.19, metalness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ name: "satin-trim", vertexColors: true, roughness: 0.52, metalness: 0.06 }),
    rubber: new THREE.MeshStandardMaterial({ name: "rubber", vertexColors: true, roughness: 0.84, metalness: 0 }),
    vinyl: new THREE.MeshPhysicalMaterial({ name: "driver-vinyl", vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.16 }),
    glass: new THREE.MeshPhysicalMaterial({ name: "tinted-glass", color: "#2a5866", roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.38, depthWrite: false }),
    tail: new THREE.MeshPhysicalMaterial({ name: "tail-lamp", vertexColors: true, emissive: "#ff1c12", emissiveIntensity: IDLE_BRAKE, roughness: 0.18, clearcoat: 1 }),
    head: new THREE.MeshPhysicalMaterial({ name: "head-lamp", vertexColors: true, emissive: "#ffdf9a", emissiveIntensity: 0.5, roughness: 0.14, clearcoat: 1 }),
    glow: new THREE.MeshBasicMaterial({ name: "turbo-glow", vertexColors: true }),
    flame: new THREE.MeshBasicMaterial({ name: "boost-flame", vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
  };
  const shell = makeShell(spec), { edgePoint } = shell, { front, rear, axles } = spec;
  const cabin = spec.cabin ? makeCabin(spec.cabin, shell.topY) : null;
  const kit = makeKit({ ...shell, cabin }, spec, paint, hues), { bin, flames, add, both, slab } = kit;
  // Candy depth: the enamel pools darker toward the sills.
  for (const part of shell.parts) add("paint", part, (p, i) => paint.clone().lerp(deep, 0.55 * smooth(0.42, 0.14, p.getY(i))));

  // Underbody: a cast base plate, dark fillers and true wheel wells.
  add("metal", place(new THREE.BoxGeometry(0.6, 0.06, rear - front - 0.2), [0, 0.14, (front + rear) / 2]), STEEL);
  add("trim", place(new THREE.BoxGeometry(0.62, 0.2, rear - front - 0.14), [0, 0.27, (front + rear) / 2]), INK);
  const span = [axles[0] + ARCH[0], axles[1] - ARCH[1]];
  add("trim", place(new THREE.BoxGeometry(0.98, 0.1, span[1] - span[0]), [0, spec.sill + 0.025, (span[0] + span[1]) / 2]), INK);
  axles.forEach((z, i) => both((side) => {
    const r = ARCH[i] - 0.002, y0 = RADII[i];
    add("trim", grid([0.31, 0.45, 0.57], steps(-0.25, Math.PI + 0.25, 16), (x, a) => [side * x, y0 + r * Math.sin(a), z + r * Math.cos(a)], { out: (x, y, w) => [0, y0 - y, z - w] }), "#0c0d11");
    add("trim", grid([0.001, r], ring(18), (q, a) => [side * 0.325, Math.max(0.13, y0 + q * Math.sin(a)), z + q * Math.cos(a)], { wrap: true, out: () => [side, 0, 0] }), "#0c0d11");
    const lip = steps(-0.02, Math.PI + 0.02, 18).map((a) => { const w = z - Math.cos(a) * (ARCH[i] - 0.0008), [x, y] = edgePoint(w); return [side * (x + 0.001), y, w]; });
    const rolled = key !== "bolt";
    add(rolled ? "paint" : "trim", tube(lip, rolled ? 0.018 : 0.03, 24, 6), rolled ? paint : INK);
    if (!rolled) for (const t of [3, 6, 9, 12, 15]) add("metal", place(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 6), [lip[t][0] + side * 0.028, lip[t][1], lip[t][2]], [0, 0, Math.PI / 2]), STEEL);
  }));

  const [neckY, neckZ] = spec.neck, [kind, helmet, line] = spec.crew, scarfHue = spec.scarf;
  if (cabin) {
    const c = spec.cabin, { z: hz, r } = spec.sunroof, deck = (z) => shell.topY(0, z);
    mats.paint.side = THREE.DoubleSide; mats.paint.shadowSide = THREE.BackSide; // pillars are seen from inside
    add("paint", cabin.wall, paint); add("paint", cabin.roof, CREAM); add("glass", cabin.glass, "#ffffff");
    for (const seal of cabin.seals) add("trim", seal, INK);
    add("trim", grid([0.001, 0.35, 0.65, 0.93], ring(32), (k, a) => { const [x, , z] = cabin.at(a, 0), w = cabin.base; return [x * k, shell.topY(x * k, w + (z - w) * k) + 0.006, w + (z - w) * k]; }, { wrap: true, out: () => [0, 1, 0] }), "#262329");
    for (const [x, z] of [[-0.2, 0.42], [0.2, 0.42]]) slab("trim", [0.26, 0.17, 0.08], [x, deck(z) + 0.08, z], hues[0], [0.16, 0, 0], 0.03);
    // Sunroof: padded ring, dark opening and a flipped-back hatch.
    const rim = (q, lift) => (a) => { const x = Math.cos(a) * q, z = hz + Math.sin(a) * q; return [x, cabin.roofY(x, z) + lift, z]; };
    add("trim", grid([r, 0.001], ring(28), (q, a) => rim(q, 0.006)(a), { wrap: true, out: () => [0, 1, 0] }), "#17131a");
    add("trim", tube(ring(24).map(rim(r, 0.014)), 0.024, 34, 7, true), hues[0]);
  } else {
    kit.cockpit(spec.cockpit, hues[key === "zip" ? 1 : 0] === hues[0] ? "#c07a42" : key === "zip" ? "#c98a4f" : key === "jet" ? "#f2e3c6" : "#3a2f38");
    kit.windscreen(spec.cockpit, spec.screen);
  }
  // Shut lines and a polished handle on the flanks.
  both((side) => {
    for (const z of [-0.3, 0.27]) add("trim", tube(steps(spec.sill + 0.04, key === "pop" ? 0.58 : 0.5, 6).map((y) => [side * shell.sideX(y, z), y, z]), 0.0045, 8, 4), deep.clone().multiplyScalar(0.3));
    slab("metal", [0.02, 0.022, 0.085], [side * (shell.sideX(0.5, 0.19) + 0.008), 0.5, 0.19], "#f3f6fa");
  });
  DRESS[key]({ ...kit, accent: paint, hues, bin });
  for (const part of driverBody(kind, hues[1], scarfHue)) bin.trim.push(place(part, [0, neckY, neckZ]));

  const toy = new THREE.Group(), body = new THREE.Group();
  toy.name = `crumb-toy-${key}`; body.name = "toy-body";
  toy.userData = { variant: key, accent: `#${paint.getHexString()}`, wheelRadius: FRONT, driver: kind };
  toy.add(body);
  const mount = (name, geometry, material, at, parent = body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.castShadow = mesh.receiveShadow = !["glass", "glow", "flame"].includes(name.slice(4));
    if (at) { mesh.geometry.translate(-at[0], -at[1], -at[2]); mesh.position.set(...at); }
    parent.add(mesh);
    return mesh;
  };
  const wingParts = bin.wing; delete bin.wing;
  for (const [name, parts] of Object.entries(bin)) if (parts.length) mount(`toy-${name}`, fuse(parts), mats[name]);
  const pane = body.getObjectByName("toy-glass");
  if (pane) pane.renderOrder = 1;
  if (wingParts.length) { // hinged on its own centre line
    const wing = fuse(wingParts), box = new THREE.Box3().setFromBufferAttribute(wing.attributes.position);
    mount("toy-wing", wing, mats.paint, [0, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2]).receiveShadow = false; // too thin to self-shadow cleanly
  }
  // The driver's head and scarf are separate so they can look, lean and flutter.
  const stripe = [hues[1], hues[0], CREAM, "#7b2fe0"][line];
  mount("toy-driver", driverHead(kind, helmet, stripe), mats.vinyl).position.set(0, neckY, neckZ);
  const scarf = mount("toy-scarf", scarfTails(scarfHue, CREAM), mats.vinyl);
  scarf.position.set(0, neckY + 0.005, neckZ);

  // Boost plumes: saturated sleeve, bright heart and a string of shock diamonds.
  const fire = [], white = new THREE.Color("#ffffff");
  for (const [x, y, z, r, hue] of flames) {
    const c = new THREE.Color(hue), jetOf = (profile, n, from, to) => fire.push(tint(place(lathe(profile.map(([q, t]) => [q * r, t]), n), [x, y, 0], [Math.PI / 2, 0, 0]), (p, i) => from.clone().lerp(to, clamp(p.getZ(i) / profile.at(-1)[1]))));
    jetOf([[0.72, 0], [0.92, 0.06], [0.82, 0.17], [0.46, 0.33], [0.001, 0.52]], 12, c.clone().lerp(white, 0.12), c);
    jetOf([[0.34, 0], [0.38, 0.05], [0.27, 0.14], [0.001, 0.3]], 10, white, c.clone().lerp(white, 0.3));
    for (const t of [0.1, 0.2, 0.29]) fire.push(tint(place(new THREE.OctahedronGeometry(1), [x, y, t], [0, 0, 0], [r * 0.3 * (1 - t * 2), r * 0.3 * (1 - t * 2), 0.045]), white));
  }
  const flame = mount("toy-flame", fuse(fire), mats.flame);
  flame.userData.ports = flames;
  flame.position.z = flames[0][2]; flame.visible = false; flame.renderOrder = 2;

  const [tread, rim] = wheelParts(spec.rim, paint, hues[key === "zip" ? 0 : key === "pop" ? 0 : 1]);
  axles.forEach((z, i) => [-1, 1].forEach((side) => {
    const pivot = new THREE.Group(), spin = new THREE.Group(), tag = `${i ? "rear" : "front"}-${side < 0 ? "left" : "right"}`;
    pivot.name = `toy-pivot-${tag}`; spin.name = `toy-spin-${tag}`;
    pivot.position.set(side * TRACK[i], RADII[i], z);
    for (const [geometry, material, name] of [[tread, mats.rubber, "toy-tire"], [rim, mats.metal, "toy-rim"]]) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `${name}-${tag}`;
      if (side < 0) mesh.rotation.y = Math.PI;
      mesh.scale.setScalar(RADII[i] / FRONT); // staggered fitment: fatter, taller rears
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
      if (node.name.startsWith("toy-pivot-front")) rig.fronts.push(node);
      else if (node.name.startsWith("toy-spin-")) rig.spins.push(node);
      else if (["toy-body", "toy-flame", "toy-wing", "toy-driver", "toy-scarf"].includes(node.name)) rig[node.name.slice(4)] = node;
      else if (["toy-tail", "toy-glow"].includes(node.name)) rig[node.name.slice(4)] = node.material;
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
  if (rig.body) { // squat under boost, dive under braking, lean out of the bend
    rig.body.position.y = Math.sin(time * 31) * 0.0016 + Math.sin(time * 47) * 0.0024 * push;
    rig.body.rotation.set(push * 0.03 - stop * 0.034, 0, turn * 0.085);
  }
  if (rig.wing) rig.wing.rotation.x = -0.05 + stop * 0.5 - push * 0.08; // airbrake up, low drag on boost
  if (rig.driver) { // looks into the corner, is pressed back by boost and nods under braking
    rig.driver.rotation.set(push * 0.13 - stop * 0.15 + Math.sin(time * 5.1) * 0.012, -turn * 0.95, -turn * 0.24 + Math.sin(time * 3.3) * 0.012);
  }
  if (rig.scarf) {
    const gust = Math.sin(time * 9.2) + 0.5 * Math.sin(time * 14.7 + 1);
    rig.scarf.rotation.set(-0.1 - push * 0.1 + gust * (0.05 + push * 0.03), turn * 0.5 + 0.07 * Math.sin(time * 7.1), gust * 0.05);
    rig.scarf.scale.set(1, 1, 1 + push * 0.18);
  }
  if (rig.tail) rig.tail.emissiveIntensity = IDLE_BRAKE + stop * 2.8;
  if (rig.glow) rig.glow.color.setScalar(IDLE_GLOW + push * 1.4 + 0.06 * Math.sin(time * 6.3));
  if (rig.flame) {
    const flicker = 0.88 + 0.12 * Math.sin(time * 53) * Math.cos(time * 37);
    rig.flame.visible = push > 0.01;
    rig.flame.scale.set(1, 1, Math.max(0.05, push * flicker));
  }
  return group;
}
