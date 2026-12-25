// The Rustfang Nitro Interceptor, sculpted in code. It runs in Node for the GLB,
// in the offline page and in the race. Nose points to -z, tyres sit on y = 0.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bannerGeometry } from "../../pbr-craft.js";
import { Kit, curveTable, pose } from "./kit.js";
import { meta } from "./meta.js";

export const FRONT = { x: .90, y: .42, z: -1.50, r: .42, w: .34 };
export const REAR = { x: .91, y: .485, z: 1.36, r: .485, w: .47 };
// Inner pair first: they light alone, and all four burn on quad nitro.
export const JETS = [[-.20, .66, 2.56], [.20, .66, 2.56], [-.50, .64, 2.53], [.50, .64, 2.53]];
export const ZOOMIES = [[-1.10, .92, -.22], [1.10, .92, -.22]];
export const MAST = [-.70, 2.62, 2.33];
const ARCH = [{ ...FRONT, R: .50, x: .955 }, { ...REAR, R: .565, x: .99 }];

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const hash = (x, y, z) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k);
  const mix = (a, b, t) => a + (b - a) * t, at = (a, b, c) => hash(i + a, j + b, k + c);
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
// Where the paint has gone: low on the body, round the arches and in blots.
export function rusted(x, y, z) {
  let near = 0;
  for (const a of ARCH) near = Math.max(near, 1 - smooth(a.R + .01, a.R + .16, Math.hypot(z - a.z, y - a.y)));
  if (y > .95) near = 0;
  const n = noise3(x * 2.3 + 40, y * 2.6, z * 2.0 + 30) * .55 + noise3(x * 6.5 + 9, y * 7 + 3, z * 5.6 + 50) * .30 + noise3(x * 17, y * 18, z * 15 + 90) * .15;
  return n + near * .16 + (1 - smooth(.40, .62, y)) * .12 > .655;
}

// z, half widths (sill, waist, shoulder), heights (sill, waist, shoulder, crown)
const hull = curveTable([
  [-2.44, .74, .81, .77, .52, .67, .80, .815],
  [-2.26, .82, .90, .855, .43, .67, .885, .915],
  [-1.92, .86, .945, .89, .39, .68, .935, .975],
  [-1.48, .87, .955, .90, .38, .69, .965, 1.015],
  [-.80, .87, .94, .885, .38, .68, .985, 1.03],
  [0, .865, .93, .875, .38, .67, .99, 1.03],
  [.7, .88, .95, .885, .38, .68, 1.02, 1.05],
  [1.36, .91, 1.0, .91, .40, .71, 1.075, 1.095],
  [1.9, .88, .965, .88, .47, .74, 1.075, 1.095],
  [2.34, .82, .90, .82, .58, .77, 1.03, 1.05],
]);
function section(z) {
  const [wS, wM, wT, yS, yM, yT, yC] = hull(z), cowl = .045 * smooth(-2.2, -1.95, z) * (1 - smooth(-.98, -.8, z));
  const rise = t => yT + (yC - yT) * (1 - t * t);
  return [
    [wS - .10, yS], [wS - .012, yS + .010], [wS + .016, yS + .065], [wM - .040, yM - .09], [wM, yM - .012], [wM - .006, yM + .035],
    [wT + .040, yT - .085], [wT + .016, yT - .010], [wT - .040, yT + .008], [wT * .60, rise(.60)], [wT * .46, rise(.46) + cowl], [wT * .22, rise(.22) + cowl], [0, yC + cowl],
  ];
}
function along(points, v) {
  const at = Math.max(0, Math.min(points.length - 1.0001, v * (points.length - 1))), i = Math.floor(at), t = at - i;
  const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
  return [0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
}
const bodyAt = (z, v) => along(section(z), v);

// z, roof height, half width at rail and belt, belt height
const roof = curveTable([
  [-.80, 1.035, .70, .79, 1.0], [-.48, 1.225, .655, .79, .99], [-.14, 1.405, .605, .79, .985], [.16, 1.46, .59, .79, .985],
  [.56, 1.445, .585, .795, .995], [1.05, 1.335, .59, .80, 1.02], [1.55, 1.205, .605, .79, 1.05], [1.98, 1.105, .62, .77, 1.075],
]);
function cabin(z) {
  const [y, rail, belt, low] = roof(z), mid = (low + y - .04) / 2;
  return [[belt, low - .04], [belt - .006, low], [(belt + rail) / 2 + .014, mid], [rail + .016, y - .055], [rail - .012, y - .016], [rail * .7, y], [rail * .35, y + .01], [0, y + .013]];
}
const cabinAt = (z, v) => along(cabin(z), v);

// A right-hand skin over [z] x [v]. Returns kept cells as one geometry, or as
// paint and bare rust when `split` is set.
function skin(at, zs, vs, { keep = () => true, lift = 0, weld = true, split = false, snap } = {}) {
  const pos = [], index = [], bare = [], w = vs.length;
  for (const z of zs) for (const v of vs) {
    let [x, y] = at(z, v);
    if (lift) {
      const [x1, y1] = at(z, Math.min(1, v + .01)), [x0, y0] = at(z, Math.max(0, v - .01)), n = Math.hypot(x1 - x0, y1 - y0) || 1;
      x += (y1 - y0) / n * lift; y -= (x1 - x0) / n * lift;
    }
    const p = [Math.max(0, x), y, z];
    snap?.(p);
    pos.push(...p);
  }
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < w - 1; j++) {
    if (!keep((zs[i] + zs[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue;
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    for (const tri of [[a, b, c], [b, d, c]]) {
      const mid = k => (pos[tri[0] * 3 + k] + pos[tri[1] * 3 + k] + pos[tri[2] * 3 + k]) / 3;
      (split && rusted(mid(0), mid(1), mid(2)) ? bare : index).push(...tri);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...index, ...bare]);
  g.computeVertexNormals();
  if (weld && vs.at(-1) === 1) {
    const n = g.attributes.normal;
    for (let i = 0; i < zs.length; i++) { const k = i * w + w - 1, y = n.getY(k), z = n.getZ(k), l = Math.hypot(y, z) || 1; n.setXYZ(k, 0, y / l, z / l); }
  }
  if (!split) return g;
  const other = g.clone();
  g.setIndex(index); other.setIndex(bare);
  return [g, other];
}
const paint = (k, parts) => { k.add("Livery", parts[0], null, true); k.add("Rust", parts[1], null, true); };

// A widened arch with a rolled lip, bolted on over the body.
function flare({ y, z, x, R }, wide) {
  const profile = [[x - .13, R + .085], [x + .03, R + .078], [x + wide * .72, R + .056], [x + wide, R + .024], [x + wide + .004, R - .006], [x + wide - .035, R - .014], [x - .13, R - .008]];
  const pos = [], index = [], steps = 30, w = profile.length;
  for (let i = 0; i <= steps; i++) { const a = -.12 + (Math.PI + .24) * i / steps; for (const [px, r] of profile) pos.push(px, y + Math.sin(a) * r, z + Math.cos(a) * r); }
  for (let i = 0; i < steps; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const spike = (k, name, from, to, r, mirror = false) => k.rod(name, from, to, r, 7, .002, mirror);
// Lathe a [radius, z] profile about the z axis.
function turned(k, name, profile, sides, x, y, z, mirror = false) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(1e-4, r), h)), sides);
  g.computeVertexNormals();
  k.add(name, g, pose(x, y, z, Math.PI / 2), mirror);
}

function buildBody() {
  const k = new Kit();
  paint(k, skin(bodyAt, span(-2.44, 2.34, 116), span(0, 1, 56), {
    split: true,
    keep(z, v) {
      if (v > .62) return !(z > -.66 && z < 1.05 && v > .70) && !(z > -1.80 && z < -1.02 && v > .84);
      const y = bodyAt(z, v)[1];
      return ARCH.every(a => Math.hypot(z - a.z, y - a.y) > a.R);
    },
    // Pull stragglers onto the arch so the cut is a clean curve.
    snap(p) {
      if (p[0] < .6) return;
      for (const a of ARCH) { const r = Math.hypot(p[2] - a.z, p[1] - a.y); if (r < a.R && r > a.R - .09) { p[2] = a.z + (p[2] - a.z) / r * a.R; p[1] = a.y + (p[1] - a.y) / r * a.R; } }
    },
  }));

  // Roof, pillars, glass and the louvered back share one loft.
  const zs = [...new Set([...span(-.80, 1.96, 60), -.73, -.19, -.42, .34, .44, .92, 1.02, 1.86].map(z => +z.toFixed(4)))].sort((a, b) => a - b);
  const vs = [...new Set([...span(0, 1, 26), .15, .4, .6].map(v => +v.toFixed(4)))].sort((a, b) => a - b);
  const shield = (z, v) => z > -.74 && z < -.19 && v > .6;
  const side = (z, v) => z > -.43 && z < .92 && v > .15 && v < .4 && !(z > .34 && z < .44);
  const back = (z, v) => z > 1.02 && z < 1.86 && v > .60;
  paint(k, skin(cabinAt, zs, vs, { split: true, keep: (z, v) => !shield(z, v) && !side(z, v) && !back(z, v) }));
  k.add("Glass", skin(cabinAt, zs, vs, { keep: shield, lift: -.012 }), null, true);
  k.add("Glass", skin(cabinAt, zs, vs, { keep: (z, v) => side(z, v) && z > .3, lift: -.012 }), null, true);
  k.add("Black", skin(cabinAt, zs, vs, { keep: back, lift: -.085 }), null, true);
  // Rear louvers: nine bent slats over a dark well, on two rails.
  for (let i = 0; i < 9; i++) {
    const z = 1.06 + i * .092, [y] = roof(z);
    k.slab("Livery", .98 - i * .010, .014, .088, 0, y + .012, z, -.02);
    k.box("Black", .96 - i * .010, .030, .008, 0, y - .012, z + .040, .2);
  }
  for (const x of [-.32, 0, .32]) k.tube("Steel", span(1.02, 1.86, 6).map(z => [x, roof(z)[0] + .026, z]), .009, 12, 5);
  // Window bars.
  for (const z of [-.28, -.10, .08, .26]) { const [x0, y0] = cabinAt(z, .13), [x1, y1] = cabinAt(z, .42); k.rod("Steel", [x0 + .025, y0, z], [x1 + .025, y1, z], .009, 6, .009, true); }
  k.tube("Black", [[0, 1.392, -.185], [.34, 1.388, -.19], [.55, 1.372, -.20], [.61, 1.22, -.46], [.665, 1.06, -.725], [.36, 1.066, -.74], [0, 1.068, -.745]], .012, 36, 6, true);

  // Bolted scrap on the doors and quarters.
  const plate = (name, z0, z1, v0, v1, lift = .016) => {
    k.add(name, skin(bodyAt, span(z0, z1, 10), span(v0, v1, 7), { lift, weld: false }), null, true);
    for (const v of [v0, v1]) k.tube(name, span(z0, z1, 7).map(z => { const [x, y] = bodyAt(z, v); return [x + lift * .5, y, z]; }), .010, 12, 5, true);
    for (const z of [z0, z1]) k.tube(name, span(v0, v1, 5).map(v => { const [x, y] = bodyAt(z, v); return [x + lift * .5, y, z]; }), .010, 9, 5, true);
    for (let i = 0; i <= 5; i++) for (const v of [v0 + .02, v1 - .02]) { const z = z0 + .035 + (z1 - z0 - .07) * i / 5, [x, y] = bodyAt(z, v); k.ball("Steel", .013, x + lift + .004, y, z, 6, 4, true); }
  };
  plate("Rust", -.70, .02, .17, .43); plate("Steel", .08, .68, .15, .36); plate("Rust", 1.98, 2.24, .20, .50, .012);
  const seam = (z, v0, v1) => k.tube("Black", span(v0, v1, 12).map(v => { const [x, y] = bodyAt(z, v); return [x + .001, y, z]; }), .006, 20, 4, true);
  seam(-.82, .12, .64); seam(.36, .12, .64);
  k.tube("Black", span(-2.06, -.86, 12).map(z => { const [x, y] = bodyAt(z, .66); return [x, y + .001, z]; }), .006, 22, 4, true);

  for (const [i, a] of ARCH.entries()) {
    const wide = i ? .155 : .125;
    k.add("Rust", flare(a, wide), null, true);
    for (let b = 0; b <= 12; b++) { const t = .06 + (Math.PI - .12) * b / 12; k.ball("Steel", .014, a.x + wide * .36, a.y + Math.sin(t) * (a.R + .072), a.z + Math.cos(t) * (a.R + .072), 6, 4, true); }
    const well = new THREE.CylinderGeometry(a.R + .01, a.R + .01, .64, 22, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).scale(-1, 1, 1);
    k.add("Black", well, pose(a.x - .31, a.y, a.z), true);
    k.add("Black", new THREE.CircleGeometry(a.R + .01, 22, 0, Math.PI).rotateY(Math.PI / 2), pose(a.x - .62, a.y, a.z), true);
  }
  k.box("Black", 1.5, .06, 4.3, 0, .40, 0);
  k.box("Black", 1.2, .46, .9, 0, .62, -.4);
  k.slab("Steel", .11, .09, 1.66, .90, .385, -.05, 0, 0, 0, true);
  // Side steps with a row of studs.
  k.tube("Steel", [[.94, .40, -.86], [1.10, .37, -.74], [1.10, .37, .60], [.94, .40, .72]], .026, 30, 8, true);

  nose(k); engine(k); tail(k); cage(k); cockpit(k); chassis(k);
  return k.bakeAll();
}

// Rustfang's face: a dark mouth, two rows of chrome teeth and a spiked ram.
function nose(k) {
  k.box("Black", 1.46, .25, .12, 0, .70, -2.40);
  for (let i = 0; i < 9; i++) {
    const x = -.52 + i * .13, tall = i % 2 ? .105 : .145;
    for (const [y, dir, h] of [[.815, -1, tall], [.585, 1, tall * .8]]) {
      const tooth = new THREE.ConeGeometry(.050, h, 4, 1).rotateY(Math.PI / 4).scale(1, 1, .5);
      k.add("Chrome", tooth, pose(x + (dir > 0 ? .065 : 0), y + dir * h / 2, -2.475, dir > 0 ? 0 : Math.PI));
    }
  }
  k.slab("Livery", 1.56, .055, .13, 0, .845, -2.40, .1);
  k.slab("Rust", 1.58, .05, .13, 0, .565, -2.415, -.1);
  for (const s of [-1, 1]) {
    turned(k, "Chrome", [[.112, .02], [.116, -.02], [.108, -.036], [.094, -.02], [.03, .035], [0, .04]], 22, s * .665, .705, -2.455);
    const lens = new THREE.SphereGeometry(.096, 16, 8, 0, Math.PI * 2, 0, .72).scale(1, .5, 1).rotateX(-Math.PI / 2);
    k.add("Headlight", lens, pose(s * .665, .705, -2.425));
    for (const o of [-.05, .05]) k.box("Steel", .22, .011, .011, s * .665, .705 + o, -2.50);
  }
  // Ram: a rolled plate, a bent tube above it and nine spikes.
  k.slab("Rust", 1.74, .21, .05, 0, .445, -2.50, -.22);
  k.slab("Steel", 1.70, .035, .06, 0, .545, -2.48, -.22);
  k.tube("Steel", [[.86, .50, -2.30], [.90, .50, -2.46], [.76, .50, -2.62], [0, .50, -2.68], [-.76, .50, -2.62], [-.90, .50, -2.46], [-.86, .50, -2.30]], .040, 40, 10);
  k.tube("Steel", [[.60, .50, -2.65], [.585, .80, -2.60], [.49, .955, -2.48], [0, .98, -2.46], [-.49, .955, -2.48], [-.585, .80, -2.60], [-.60, .50, -2.65]], .028, 40, 9);
  for (let i = -4; i <= 4; i++) spike(k, "Chrome", [i * .195, .50, -2.66 + Math.abs(i) * .012], [i * .215, .475, -2.93 + Math.abs(i) * .035], .034);
  for (let i = -5; i <= 5; i++) k.ball("Steel", .016, i * .15, .43, -2.535, 6, 4);
  for (const s of [-1, 1]) {
    k.disc("Steel", .098, .085, 18, s * .20, .885, -2.545, "z");
    k.disc("Amber", .084, .014, 18, s * .20, .885, -2.592, "z");
    k.slab("Amber", .035, .10, .10, s * .80, .705, -2.34, 0, s * .4);
  }
  // Tow shackle and a hood latch each side.
  for (const s of [-1, 1]) { k.tube("Red", [[s * .36 - .04, .40, -2.56], [s * .36 - .04, .33, -2.60], [s * .36, .305, -2.61], [s * .36 + .04, .33, -2.60], [s * .36 + .04, .40, -2.56]], .016, 12, 6); k.box("Black", .03, .02, .10, s * .56, bodyAt(-2.0, .72)[1] + .012, -2.02); }
}

function engine(k) {
  const y = 1.03, z = -1.41;
  k.box("Black", .64, .03, .82, 0, y - .06, z);
  for (const s of [-1, 1]) k.slab("Steel", .026, .05, .86, s * .325, y + .015, z);
  for (const e of [-1, 1]) k.slab("Steel", .67, .05, .026, 0, y + .010, z + e * .42);
  k.slab("Steel", .42, .18, .64, 0, y - .01, z);
  for (const s of [-1, 1]) {
    k.slab("Rust", .14, .075, .60, s * .215, y + .055, z, 0, 0, s * -.62);
    for (let i = 0; i < 8; i++) k.box("Chrome", .12, .010, .014, s * .235, y + .098, z - .24 + i * .068, 0, 0, s * -.62);
    for (let i = 0; i < 4; i++) { const p = z - .20 + i * .14; k.tube("Red", [[s * .10, y + .13, p + .02], [s * .22, y + .18, p], [s * .30, y + .07, p], [s * .31, y - .01, p]], .008, 10, 5); }
  }
  // Supercharger: ribbed chrome case, twin rotor snouts, toothed belt.
  k.slab("Chrome", .34, .04, .60, 0, y + .10, z);
  k.slab("Chrome", .32, .21, .56, 0, y + .23, z, 0, 0, 0, false, .24);
  for (let i = 0; i < 10; i++) { const p = z - .235 + i * .052; for (const s of [-1, 1]) k.box("Steel", .016, .17, .016, s * .165, y + .23, p); k.box("Chrome", .28, .016, .016, 0, y + .338, p); }
  k.disc("Steel", .062, .17, 18, 0, y + .23, z - .35, "z");
  for (const [py, r] of [[y + .23, .112], [y - .04, .128]]) { k.disc("Chrome", r, .085, 28, 0, py, z - .435, "z"); k.disc("Black", r * .70, .09, 18, 0, py, z - .435, "z"); k.disc("Chrome", .03, .10, 10, 0, py, z - .437, "z"); }
  const belt = span(0, 1, 28).slice(0, -1).map(t => { const a = t * Math.PI * 2, top = Math.sin(a) >= 0; return [Math.cos(a) * (top ? .117 : .133), (top ? y + .23 : y - .04) + Math.sin(a) * (top ? .117 : .133)]; });
  belt.forEach((a, i) => { const b = belt[(i + 1) % belt.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); k.box("Rubber", len + .005, .013, .07, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z - .435, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])); });
  // Twin-throat scoop. The butterflies glow when the jets light.
  const top = y + .345;
  k.slab("Steel", .29, .05, .46, 0, top + .02, z + .02);
  const scoop = new Kit();
  scoop.sweep("x", [[-.185, .02], [.185, .02], [.20, .07], [.18, .165], [-.18, .165], [-.20, .07]], .42);
  k.add("Chrome", scoop.bake("x", false), pose(0, top + .02, z));
  k.slab("Chrome", .37, .15, .035, 0, top + .115, z + .215, .24);
  k.box("Black", .345, .115, .02, 0, top + .118, z - .185);
  k.tube("Chrome", [[-.185, top + .045, z - .212], [.185, top + .045, z - .212], [.20, top + .09, z - .212], [.18, top + .188, z - .212], [-.18, top + .188, z - .212], [-.20, top + .09, z - .212]], .012, 44, 6, false, true);
  for (const x of [-.09, .09]) {
    turned(k, "Chrome", [[.062, -.03], [.068, .0], [.058, .02]], 20, x, top + .118, z - .20);
    k.disc("Intake", .052, .010, 18, x, top + .118, z - .204, "z");
    k.rod("Steel", [x - .055, top + .118, z - .214], [x + .055, top + .118, z - .214], .006, 5);
  }
  for (const s of [-1, 1]) k.tube("Chrome", [[s * .12, top + .02, z + .19], [s * .23, top - .04, z + .23], [s * .24, top - .17, z + .18], [s * .18, top - .24, z + .14]], .012, 12, 6);
  // Zoomie headers: four bare pipes a side, kicked up and back.
  for (let i = 0; i < 4; i++) {
    const p = -1.02 + i * .135;
    k.tube("Pipe", [[.78, .80, p], [.94, .775, p + .015], [1.055, .80, p + .07], [1.10, .865, p + .16], [1.115, .955, p + .28]], .036, 20, 10, true);
    k.tube("Chrome", [[1.113, .93, p + .255], [1.117, .968, p + .298]], .042, 2, 12, true);
    k.disc("Black", .031, .012, 10, 1.1165, .962, p + .291, "y", true);
  }
  k.tube("Steel", [[1.085, .79, -.98], [1.10, .79, -.7], [1.10, .79, -.44]], .012, 8, 6, true);
}

function tail(k) {
  k.box("Black", 1.52, .30, .10, 0, .80, 2.31);
  k.slab("Livery", 1.66, .055, .12, 0, 1.02, 2.31, -.16);
  k.slab("Rust", 1.68, .15, .055, 0, .565, 2.37, .10);
  for (let i = 0; i < 9; i++) k.ball("Steel", .013, -.72 + i * .18, .605, 2.405, 6, 4);
  for (const s of [-1, 1]) {
    k.disc("Chrome", .082, .05, 20, s * .72, .89, 2.355, "z");
    k.disc("Taillight", .068, .02, 20, s * .72, .89, 2.383, "z");
    k.disc("Chrome", .058, .05, 18, s * .74, .735, 2.355, "z");
    k.disc("Taillight", .046, .02, 18, s * .74, .735, 2.383, "z");
  }
  k.slab("Taillight", .64, .030, .02, 0, .955, 2.375);
  k.tube("Steel", [[.84, .54, 2.28], [.86, .52, 2.46], [.70, .50, 2.55], [0, .50, 2.57], [-.70, .50, 2.55], [-.86, .52, 2.46], [-.84, .54, 2.28]], .030, 36, 9);
  for (const [x, y] of JETS) {
    turned(k, "Pipe", [[.080, -.30], [.092, -.14], [.108, 0], [.116, .15], [.107, .155], [.098, .02], [.078, -.12]], 24, x, y, 2.41);
    turned(k, "Chrome", [[.112, .10], [.123, .125], [.121, .165], [.108, .16]], 24, x, y, 2.41);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.box("Steel", .018, .008, .16, x + Math.cos(a) * .110, y + Math.sin(a) * .110, 2.44, 0, 0, a + Math.PI / 2); }
    k.disc("Burner", .076, .012, 18, x, y, 2.34, "z");
  }
  // Two nitrous bottles strapped to the deck, plumbed to the jets.
  for (const s of [-1, 1]) {
    k.disc("Bottle", .090, .50, 20, s * .26, 1.195, 2.10, "x");
    k.ball("Bottle", .090, s * .51, 1.195, 2.10, 14, 8);
    k.disc("Chrome", .024, .07, 10, s * .62, 1.195, 2.10, "x");
    for (const x of [.12, .38]) k.disc("Steel", .095, .024, 20, s * x, 1.195, 2.10, "x");
    k.tube("Chrome", [[s * .645, 1.195, 2.10], [s * .70, 1.16, 2.16], [s * .66, 1.09, 2.30], [s * .54, .95, 2.38], [s * .50, .80, 2.40]], .010, 22, 6);
  }
  k.slab("Steel", 1.04, .03, .20, 0, 1.105, 2.10);
  // Whip aerial on a sprung base. The flag hangs from its top.
  k.disc("Steel", .034, .10, 10, MAST[0], 1.14, 2.08, "y");
  k.tube("Black", [[MAST[0], 1.12, 2.08], [MAST[0], 1.75, 2.11], [MAST[0], 2.25, 2.19], [MAST[0], MAST[1] + .12, MAST[2] + .03]], .0095, 22, 6);
  k.ball("Chrome", .020, MAST[0], MAST[1] + .13, MAST[2] + .035, 8, 6);
}

function cage(k) {
  const c = "Cage", hoop = (z, y, w, foot) => k.tube(c, [[w + .10, foot, z], [w + .085, foot + .20, z], [w - .10, y - .015, z], [w - .22, y + .035, z], [0, y + .045, z], [-(w - .22), y + .035, z], [-(w - .10), y - .015, z], [-(w + .085), foot + .20, z], [-(w + .10), foot, z]], .027, 48, 9);
  hoop(-.10, 1.475, .80, 1.0); hoop(.84, 1.475, .80, 1.04);
  k.rod(c, [.665, 1.49, -.10], [.665, 1.49, .84], .025, 9, .025, true);
  k.tube(c, [[.68, 1.49, .82], [.70, 1.36, 1.25], [.735, 1.17, 1.80], [.74, 1.09, 1.95]], .025, 20, 9, true);
  k.tube(c, [[.68, 1.49, -.08], [.735, 1.26, -.46], [.80, 1.05, -.80], [.80, 1.0, -.92]], .025, 20, 9, true);
  k.rod(c, [-.62, 1.51, -.08], [.62, 1.51, .82], .020, 8);
  for (const [x, z] of [[.665, -.10], [.665, .84], [.69, 1.32]]) k.ball(c, .038, x, z === 1.32 ? 1.355 : 1.49, z, 10, 6, true);
  // Spikes along the rails and a light rack over the windscreen.
  for (let i = 0; i < 4; i++) spike(k, "Chrome", [.675, 1.50, .06 + i * .20], [.79, 1.62, .08 + i * .20], .021, true);
  k.rod("Steel", [-.56, 1.575, -.13], [.56, 1.575, -.13], .016, 8);
  for (const x of [-.52, .52]) k.rod("Steel", [x, 1.50, -.10], [x, 1.58, -.13], .014, 6);
  for (const x of [-.42, -.14, .14, .42]) { k.disc("Black", .088, .075, 18, x, 1.645, -.14, "z"); k.disc("Chrome", .091, .016, 18, x, 1.645, -.178, "z"); k.disc("Amber", .076, .012, 18, x, 1.645, -.184, "z"); }
  // Door mirrors on stalks.
  k.rod("Steel", [.80, 1.06, -.56], [.99, 1.13, -.60], .012, 6, .012, true);
  k.slab("Black", .16, .10, .065, 1.03, 1.15, -.60, 0, .14, 0, true);
  k.slab("Chrome", .138, .08, .006, 1.026, 1.15, -.565, 0, .14, 0, true);
}

function cockpit(k) {
  k.box("Black", 1.42, .30, .10, 0, .96, -.62); k.box("Black", 1.44, .03, 2.0, 0, .60, .2); k.box("Black", 1.3, .5, .06, 0, .95, 1.02, -.5);
  for (const x of [-.36, .36]) { k.slab("Leather", .46, .13, .50, x, .685, .22, -.08); k.slab("Leather", .46, .66, .13, x, .97, .50, .20); k.slab("Leather", .26, .17, .10, x, 1.27, .575, .20); }
  // Driver: padded coat, crimson scarf, dome helmet and round goggles.
  const x = -.36;
  k.add("Leather", new THREE.CapsuleGeometry(.17, .30, 5, 14).scale(1.12, 1, .76), pose(x, .97, .34, .16));
  for (const s of [-1, 1]) {
    k.tube("Leather", [[x + s * .19, 1.12, .34], [x + s * .28, .97, .18], [x + s * .19, .96, -.02], [x + s * .13, 1.02, -.16]], .056, 16, 9);
    k.ball("Black", .052, x + s * .13, 1.025, -.18, 10, 8);
    k.disc("Chrome", .044, .03, 16, x + s * .052, 1.305, .165, "z"); k.disc("Black", .036, .034, 16, x + s * .052, 1.305, .164, "z");
  }
  k.add("Cloth", new THREE.TorusGeometry(.105, .040, 8, 20).rotateX(Math.PI / 2), pose(x, 1.185, .335, .15));
  k.add("Helmet", new THREE.SphereGeometry(.140, 22, 14).scale(.96, 1.04, 1.1), pose(x, 1.29, .315));
  k.add("Black", new THREE.TorusGeometry(.165, .016, 8, 26), pose(x, 1.02, -.19, -.35));
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + .52; k.rod("Steel", [x, 1.015, -.20], [x + Math.cos(a) * .155, 1.015 + Math.sin(a) * .145, -.19 - Math.sin(a) * .05], .010, 6); }
  k.rod("Steel", [x, 1.015, -.20], [x, .92, -.60], .022, 8);
  for (const dx of [-.12, 0, .12]) { k.disc("Chrome", .052, .03, 16, x + dx, 1.10, -.575, "z"); k.disc("Amber", .043, .032, 16, x + dx, 1.10, -.572, "z"); }
}

function chassis(k) {
  for (const s of [-1, 1]) {
    for (const [y, inner, outer] of [[.34, .34, .70], [.55, .42, .68]]) for (const o of [-.18, .18]) k.rod("Steel", [s * inner, y + .04, FRONT.z + o], [s * outer, y - .02, FRONT.z], .020, 8);
    for (const [z, top, low] of [[FRONT.z + .06, .92, .36], [REAR.z - .20, .98, .42]]) {
      k.rod("Steel", [s * .62, low, z], [s * .48, top, z], .024, 9);
      const pts = span(0, 1, 48).map(t => { const a = t * Math.PI * 2 * 6; return [s * (.62 - .14 * t) + Math.cos(a) * .058, low + .06 + t * .40, z + Math.sin(a) * .058]; });
      k.tube("Red", pts, .011, 90, 5);
    }
    k.rod("Steel", [s * .2, .48, REAR.z], [s * .72, .485, REAR.z], .058, 12);
    k.rod("Steel", [s * .52, .42, .45], [s * .62, .42, REAR.z - .05], .028, 8);
  }
  k.ball("Rust", .175, 0, .48, REAR.z, 16, 12);
  k.rod("Steel", [0, .44, -.8], [0, .47, REAR.z], .045, 12);
}

// What each driver bolted on. The hero carries the first load.
function buildLoads() {
  const spare = new Kit(), wing = new Kit(), horns = new Kit();
  // Roof rack: spare tyre, two fuel cans and a rolled crimson tarp.
  for (const x of [-.52, .52]) spare.rod("Steel", [x, 1.545, -.02], [x, 1.545, .80], .013, 6);
  for (let i = 0; i < 5; i++) spare.rod("Steel", [-.54, 1.55, .02 + i * .19], [.54, 1.55, .02 + i * .19], .010, 6);
  const tyre = [[.20, -.10], [.24, -.125], [.33, -.115], [.365, -.08], [.37, 0], [.365, .08], [.33, .115], [.24, .125], [.20, .10]];
  const lathe = new THREE.LatheGeometry(tyre.map(([r, h]) => new THREE.Vector2(r, h)), 40); lathe.computeVertexNormals();
  spare.add("Rubber", lathe, pose(.20, 1.685, .42, 0, 0, .03));
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; spare.add("Tread", new THREE.BoxGeometry(.030, .19, .050), pose(.20 + Math.cos(a) * .37, 1.685, .42 + Math.sin(a) * .37, 0, -a, 0)); }
  spare.disc("Rust", .20, .10, 24, .20, 1.68, .42, "y"); spare.disc("Steel", .07, .16, 14, .20, 1.69, .42, "y");
  for (const z of [.20, .56]) { spare.slab("Can", .13, .34, .25, -.42, 1.735, z); spare.slab("Can", .05, .035, .16, -.42, 1.925, z); spare.box("Steel", .145, .022, .262, -.42, 1.78, z); }
  spare.add("Cloth", new THREE.CapsuleGeometry(.075, .84, 4, 12).rotateZ(Math.PI / 2), pose(0, 1.625, .93));
  for (const x of [-.28, .28]) spare.disc("Leather", .080, .035, 14, x, 1.625, .93);
  // High wing on struts with drums under it.
  const blade = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; blade.push([-.23 + .46 * t, .034 * Math.sin(Math.PI * Math.min(1, t * 1.25 + .02)) + .10 * t * t]); }
  for (let i = 12; i >= 0; i--) { const t = i / 12; blade.push([-.23 + .46 * t, -.018 * Math.sin(Math.PI * t) + .10 * t * t - .004]); }
  const w = new Kit(); w.sweep("w", blade.reverse(), 1.90); wing.add("Rust", w.bake("w", false), pose(0, 1.70, 2.18, 0, -Math.PI / 2, 0));
  for (const s of [-1, 1]) { wing.slab("Livery", .016, .28, .56, s * .955, 1.74, 2.20); wing.rod("Steel", [s * .56, 1.09, 1.98], [s * .58, 1.71, 2.12], .019, 8); wing.rod("Steel", [s * .56, 1.09, 2.22], [s * .58, 1.73, 2.30], .015, 8); wing.disc("Rust", .15, .36, 20, s * .36, 1.60, .46, "z"); wing.disc("Steel", .157, .025, 20, s * .36, 1.60, .52, "z"); }
  // Horned roof: long bent spikes and chains across the shield.
  for (const s of [-1, 1]) {
    horns.tube("Chrome", [[s * .52, 1.50, -.02], [s * .66, 1.66, -.12], [s * .70, 1.86, -.30], [s * .66, 2.0, -.52]], .032, 18, 9);
    for (let i = 0; i < 5; i++) spike(horns, "Steel", [s * .30, 1.49, .10 + i * .17], [s * .36, 1.72 - i * .02, .16 + i * .17], .024);
    for (let i = 0; i < 9; i++) horns.add("Steel", new THREE.TorusGeometry(.026, .008, 5, 9).scale(1, 1.4, 1), pose(s * (.12 + i * .055), 1.415 - i * .006, -.225 - (i % 3) * .006, 0, i % 2 ? Math.PI / 2 : 0, Math.PI / 2));
  }
  horns.slab("Rust", .74, .05, .66, 0, 1.525, .44); horns.disc("Can", .16, .62, 22, 0, 1.70, .44); for (const x of [-.2, .2]) horns.disc("Steel", .167, .03, 22, x, 1.70, .44);
  return [spare, wing, horns].map(k => k.bakeAll());
}

// Ribbed sand tyre on a beadlock rim. Outboard is +x; the left side is turned round.
function buildWheel({ r, w }, rear) {
  const k = new Kit(), h = w / 2, rim = r * .56, at = (radius, t) => [radius, t * h];
  k.spin("Rubber", [at(rim, -.93), at(rim + .02, -1.0), at(r * .80, -1.04), at(r * .93, -.92), at(r * .965, -.72), at(r * .97, 0), at(r * .965, .72), at(r * .93, .92), at(r * .80, 1.04), at(rim + .02, 1.0), at(rim, .93)], 44);
  const count = rear ? 26 : 24, step = Math.PI * 2 / count;
  for (let i = 0; i < count; i++) {
    const a = i * step;
    for (const s of [-1, 1]) {
      // Chevron paddles that wrap over the shoulder.
      const turn = a + (s > 0 ? step * .5 : 0);
      const m = new THREE.Matrix4().makeRotationX(turn).multiply(new THREE.Matrix4().makeTranslation(s * h * .40, r - .010, 0)).multiply(new THREE.Matrix4().makeRotationY(s * .42));
      k.add("Tread", new THREE.BoxGeometry(w * .46, .044, step * r * .36), m);
      const n = new THREE.Matrix4().makeRotationX(turn + s * 0 + .10).multiply(new THREE.Matrix4().makeTranslation(s * h * .93, r - .040, 0)).multiply(new THREE.Matrix4().makeRotationZ(-s * .62));
      k.add("Tread", new THREE.BoxGeometry(w * .20, .044, step * r * .44), n);
      const q = new THREE.Matrix4().makeRotationX(turn + .10).multiply(new THREE.Matrix4().makeTranslation(s * h * 1.03, r * .84, 0));
      k.add("Tread", new THREE.BoxGeometry(.016, r * .13, step * r * .34), q);
    }
  }
  for (const t of [-.30, 0, .30]) k.spin("Rubber", [[r * .965, t * h - .012], [r * .985, t * h - .010], [r * .985, t * h + .010], [r * .965, t * h + .012]], 44);
  k.spin("Rim", [[rim + .014, h * .98], [rim + .020, h * 1.09], [rim - .008, h * 1.105], [rim - .026, h * 1.02], [rim - .034, h * .5], [rim - .05, h * .05], [rim - .05, -h * .9]], 44);
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; k.ball("Steel", .013, h * 1.105, Math.cos(a) * (rim + .004), Math.sin(a) * (rim + .004), 6, 4); }
  // Slotted steel face, a lug ring and one long hub spike.
  k.spin("Rim", [[rim - .03, h * .52], [rim * .74, h * .60], [rim * .44, h * .74], [rim * .30, h * .76], [0, h * .76]], 36);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.add("Black", new THREE.CylinderGeometry(rim * .115, rim * .115, .014, 12).rotateZ(Math.PI / 2), pose(h * .635, Math.cos(a) * rim * .70, Math.sin(a) * rim * .70, 0, 0, -.26 * Math.cos(a))); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.disc("Chrome", .015, .04, 6, h * .80, Math.cos(a) * rim * .30, Math.sin(a) * rim * .30); }
  k.spin("Chrome", [[rim * .20, h * .74], [rim * .21, h * .90], [rim * .15, h * .98], [.030, h * 1.02], [.002, h * 1.02 + .17]], 16);
  k.disc("Disc", rim * .80, .024, 32, -h * .15, 0, 0);
  return k.bakeAll();
}

let parts;
export function vehicleParts() {
  if (parts) return parts;
  const shell = buildBody(), front = buildWheel(FRONT, false), rear = buildWheel(REAR, true);
  // One mesh per finish. The load joins the body that carries it.
  const join = (...sets) => Object.fromEntries([...new Set(sets.flatMap(Object.keys))].map(name => { const list = sets.map(s => s[name]).filter(Boolean); return [name, list.length > 1 ? mergeGeometries(list) : list[0]]; }));
  // Rivals wear the same wheels in three finishes, to save draw calls.
  const plain = w => ({ Rubber: mergeGeometries([w.Rubber, w.Tread]), Rim: mergeGeometries([w.Rim, w.Steel, w.Black, w.Disc]), Chrome: w.Chrome });
  return parts = { bodies: buildLoads().map(load => join(shell, load)), front, rear, plain: { front: plain(front), rear: plain(rear) } };
}

// Bare metal sits near 1 and everything else near 0, so the sky does the work.
export function vehicleMaterials(accent = meta.accent) {
  const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const glow = (color, power) => std(0x140805, 0, .3, { emissive: new THREE.Color(color), emissiveIntensity: power });
  const set = {
    Livery: new THREE.MeshPhysicalMaterial({ color: accent, metalness: .12, roughness: .52, clearcoat: .45, clearcoatRoughness: .32 }),
    Rust: std(0x7a3a1c, .30, .92), Steel: std(0x5d5a56, .92, .42), Chrome: std(0xe9e6e0, 1, .07), Pipe: std(0xb49a86, 1, .20), Cage: std(0x34302d, .75, .42),
    Black: std(0x0c0b0b, .1, .82), Rubber: std(0x141312, 0, .90), Tread: std(0x1d1a18, 0, .97), Rim: std(0x6e6256, .85, .46), Disc: std(0x9b978f, 1, .28),
    Red: std(0xa3200f, .2, .45), Can: std(0x8f2a14, .25, .62), Bottle: std(0x2f7fb5, .55, .30), Leather: std(0x3a281c, 0, .84), Cloth: std(0x8e1b12, 0, .96, { side: THREE.DoubleSide }),
    Helmet: std(0xb9ad97, .1, .50), Glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1112, metalness: 0, roughness: .06, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide, depthWrite: false }),
    Headlight: glow("#ffe9c0", 3.0), Amber: glow("#ff9a2e", 1.9), Taillight: glow("#ff1a08", 1.7), Burner: glow("#ff6a1e", 1.8), Intake: glow("#ff5a14", 1.4),
  };
  for (const [name, m] of Object.entries(set)) m.name = name;
  return set;
}

export const flagShape = () => bannerGeometry({ width: 1.12, height: .58, across: 32, down: 15, tatter: .46, taper: .18, seed: 9 });
// A still flag for the packed model: the same torn cloth, frozen mid-wave.
function stillFlag() {
  const g = flagShape(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, .10 * Math.min(1, x * 2.4) * Math.sin(x * 6.2 + y * 1.6)); p.setY(i, y - .12 * x * x); }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < .5) n.setXYZ(i, 0, 0, 1);
  return g;
}

export function createVehicle(accent = meta.accent, { materials = vehicleMaterials(accent), load = 0, plain = false } = {}) {
  const set = vehicleParts(), turned = plain ? set.plain : set, root = new THREE.Group(), body = new THREE.Group();
  root.name = meta.assetName;
  body.name = "Body";
  root.add(body);
  const mount = (parent, pieces) => {
    for (const [name, g] of Object.entries(pieces)) {
      const mesh = new THREE.Mesh(g, materials[name]);
      mesh.name = name;
      mesh.castShadow = name !== "Glass";
      mesh.receiveShadow = true;
      if (name === "Glass") mesh.renderOrder = 3;
      parent.add(mesh);
    }
  };
  mount(body, set.bodies[load]);
  const wheels = [];
  for (const [spec, turn, label] of [[FRONT, turned.front, "Front"], [REAR, turned.rear, "Rear"]]) for (const side of [-1, 1]) {
    const steer = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
    steer.name = label + (side < 0 ? "Left" : "Right");
    steer.position.set(side * spec.x, spec.y, spec.z);
    flip.rotation.y = side < 0 ? Math.PI : 0;
    mount(spin, turn);
    flip.add(spin); steer.add(flip); root.add(steer);
    wheels.push({ steer, spin, side, spec });
  }
  return { root, body, wheels, materials };
}
export function mountFlag(body, geometry, material) {
  const flag = new THREE.Mesh(geometry, material);
  flag.name = "War flag";
  flag.position.set(MAST[0], MAST[1] - .20, MAST[2] - .02);
  // It streams back and across, so the driver behind can read it.
  flag.rotation.set(0, -.62, -.06);
  flag.castShadow = true;
  body.add(flag);
  return flag;
}

// The packed model carries no textures, so every maker can repaint it.
export function createAsset(accent = meta.accent) {
  const { root, body, materials } = createVehicle(accent);
  mountFlag(body, stillFlag(), materials.Cloth);
  root.updateMatrixWorld(true);
  return root;
}
