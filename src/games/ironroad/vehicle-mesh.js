// The Ironroad Interceptor, sculpted in code. Runs in Node for the GLB pack, in
// the offline page and in the game. Nose points to -z and the tyres sit on y=0.
import * as THREE from "three";
import { Kit, curveTable, pose } from "./kit.js";

export const FRONT = { x: .84, y: .385, z: -1.42, r: .385, w: .29 };
export const REAR = { x: .86, y: .43, z: 1.36, r: .43, w: .39 };
export const BURNERS = [[-.27, .53, 2.5], [.27, .53, 2.5]];
export const PIPES = [[-1.08, .5, .98], [1.08, .5, .98]];
const ARCH = [{ ...FRONT, R: .445, x: .95 }, { ...REAR, R: .492, x: .995 }];

// z, half widths (sill, waist, shoulder), heights (sill, waist, shoulder, centre)
const hull = curveTable([
  [-2.38, .70, .78, .72, .40, .55, .70, .725],
  [-2.26, .79, .87, .79, .31, .55, .765, .795],
  [-1.95, .86, .925, .835, .27, .56, .82, .86],
  [-1.42, .89, .95, .86, .25, .57, .865, .915],
  [-.80, .89, .93, .85, .23, .56, .885, .945],
  [0, .885, .925, .845, .23, .555, .895, .94],
  [.7, .90, .945, .85, .23, .565, .93, .96],
  [1.36, .93, .99, .885, .25, .60, .985, 1.01],
  [1.92, .895, .965, .86, .36, .635, .99, 1.015],
  [2.30, .83, .905, .81, .47, .66, .965, .985],
]);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function section(z) {
  const [wS, wM, wT, yS, yM, yT, yC] = hull(z);
  const bulge = .038 * smooth(-2.2, -1.9, z) * (1 - smooth(-.95, -.78, z));
  const rise = t => yT + (yC - yT) * (1 - t * t);
  return [
    [wS - .09, yS], [wS - .015, yS + .012], [wS + .02, yS + .07], [wM - .022, yM - .10], [wM, yM - .015], [wM - .004, yM + .03],
    [wT + .055, yT - .075], [wT + .012, yT - .012], [wT - .045, yT + .006], [wT * .56, rise(.56)], [wT * .44, rise(.44) + bulge],
    [wT * .2, rise(.2) + bulge], [0, yC + bulge],
  ];
}
function through(points, v) {
  const at = Math.max(0, Math.min(points.length - 1.0001, v * (points.length - 1))), i = Math.floor(at), t = at - i;
  const a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
  return [0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
}
const bodyAt = (z, v) => through(section(z), v);

const roof = curveTable([
  [-.84, .952, .72, .80, .925], [-.5, 1.14, .655, .80, .915], [-.14, 1.312, .60, .80, .905], [.14, 1.36, .585, .80, .91],
  [.52, 1.342, .58, .805, .925], [1.05, 1.215, .59, .815, .955], [1.5, 1.09, .61, .80, .985], [1.84, 1.012, .63, .78, .99],
]);
function cabin(z) {
  const [y, rail, belt, low] = roof(z);
  const mid = (low + y - .04) / 2;
  return [
    [belt, low - .04], [belt - .008, low], [(belt + rail) / 2 + .018, mid], [rail + .018, y - .05], [rail - .01, y - .016],
    [rail * .7, y - .001], [rail * .35, y + .008], [0, y + .011],
  ];
}
const cabinAt = (z, v) => through(cabin(z), v);

// A right-hand skin over [z] x [v], with quads kept or dropped by `keep`.
function skin(at, zs, vs, { keep = () => true, lift = 0, weld = true } = {}) {
  const pos = [], index = [], w = vs.length;
  for (const z of zs) for (const v of vs) {
    let [x, y] = at(z, v);
    if (lift) {
      const [x1, y1] = at(z, Math.min(1, v + .01)), [x0, y0] = at(z, Math.max(0, v - .01));
      const n = Math.hypot(x1 - x0, y1 - y0) || 1;
      x += (y1 - y0) / n * lift;
      y -= (x1 - x0) / n * lift;
    }
    pos.push(Math.max(0, x), y, z);
  }
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < w - 1; j++) {
    if (!keep((zs[i] + zs[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue;
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  if (weld && vs.at(-1) === 1) {
    // The centre line meets its mirror image without a crease.
    const n = g.attributes.normal;
    for (let i = 0; i < zs.length; i++) {
      const k = i * w + w - 1, y = n.getY(k), z = n.getZ(k), l = Math.hypot(y, z) || 1;
      n.setXYZ(k, 0, y / l, z / l);
    }
  }
  return g;
}
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

function hullSkin() {
  const zs = span(-2.38, 2.30, 104), vs = span(0, 1, 52);
  const g = skin(bodyAt, zs, vs, {
    keep(z, v) {
      if (v > .62) return !(z > -.68 && z < 1.0 && v > .68);
      const y = bodyAt(z, v)[1];
      return ARCH.every(a => Math.hypot(z - a.z, y - a.y) > a.R);
    },
  });
  // Pull stragglers onto the arch so the cut is a clean curve.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (x < .6) continue;
    for (const a of ARCH) {
      const r = Math.hypot(z - a.z, y - a.y);
      if (r < a.R && r > a.R - .09 && y < a.y + a.R) p.setXYZ(i, x, a.y + (y - a.y) / r * a.R, a.z + (z - a.z) / r * a.R);
    }
  }
  return g;
}

// Swept arch with a rolled lip.
function flare({ y, z, x, R }, wide) {
  const profile = [[x - .13, R + .078], [x + .03, R + .07], [x + wide * .7, R + .05], [x + wide, R + .022], [x + wide + .004, R - .004], [x + wide - .03, R - .012], [x - .13, R - .006]];
  const pos = [], index = [], steps = 34;
  for (let i = 0; i <= steps; i++) {
    const a = -.16 + (Math.PI + .32) * i / steps;
    for (const [px, r] of profile) pos.push(px, y + Math.sin(a) * r, z + Math.cos(a) * r);
  }
  const w = profile.length;
  for (let i = 0; i < steps; i++) for (let j = 0; j < w - 1; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function buildBody() {
  const k = new Kit();
  k.add("Livery", hullSkin(), null, true);

  // Roof, pillars and glass share one loft. Each cell belongs to exactly one.
  const zs = [...new Set([...span(-.84, 1.84, 54), -.76, -.17, -.44, .33, .42, .90, 1.0].map(z => +z.toFixed(4)))].sort((a, b) => a - b);
  const vs = [...new Set([...span(0, 1, 26), .15, .4, .6].map(v => +v.toFixed(4)))].sort((a, b) => a - b);
  const shield = (z, v) => z > -.77 && z < -.17 && v > .6;
  const side = (z, v) => z > -.46 && z < .90 && v > .15 && v < .4 && !(z > .33 && z < .42);
  const back = (z, v) => z > 1.0 && z < 1.72 && v > .62;
  k.add("Livery", skin(cabinAt, zs, vs, { keep: (z, v) => !shield(z, v) && !side(z, v) && !back(z, v) }), null, true);
  k.add("Glass", skin(cabinAt, zs, vs, { keep: shield, lift: -.012 }), null, true);
  k.add("Glass", skin(cabinAt, zs, vs, { keep: (z, v) => side(z, v) && z > .3, lift: -.012 }), null, true);
  k.add("Black", skin(cabinAt, zs, vs, { keep: back, lift: -.03 }), null, true);
  for (let i = 0; i < 6; i++) {
    const z = 1.05 + i * .115, [y] = roof(z);
    k.slab("Steel", 1.0 - i * .012, .012, .105, 0, y + .022, z, -.18);
  }
  // Gasket around the windscreen and door openings.
  k.tube("Rubber", [[0, 1.302, -.165], [.32, 1.299, -.168], [.545, 1.287, -.175], [.60, 1.14, -.48], [.665, .985, -.755], [.35, .992, -.772], [0, .994, -.775]], .011, 40, 6, true);
  k.tube("Rubber", span(-.44, .9, 10).map(z => { const [x, y] = cabinAt(z, .4); return [x + .004, y, z]; }), .009, 20, 5, true);
  k.tube("Rubber", span(-.44, .9, 10).map(z => { const [x, y] = cabinAt(z, .15); return [x + .004, y, z]; }), .009, 20, 5, true);

  // Twin stripe, laid over the skin.
  const band = span(.80, .955, 10);
  const hoodStripe = skin(bodyAt, span(-2.33, -1.80, 24), band, { lift: .006, weld: false });
  k.add("Stripe", hoodStripe, null, true);
  k.add("Stripe", skin(bodyAt, span(1.86, 2.27, 18), band, { lift: .006, weld: false }), null, true);
  k.add("Stripe", skin(cabinAt, span(-.10, .94, 32), span(.74, .94, 10), { lift: .006, weld: false }), null, true);

  // Bolted armour on the doors and quarters, with a rolled edge.
  const plate = (z0, z1, v0, v1) => {
    k.add("Plate", skin(bodyAt, span(z0, z1, 14), span(v0, v1, 8), { lift: .014, weld: false }), null, true);
    for (const v of [v0, v1]) k.tube("Plate", span(z0, z1, 8).map(z => { const [x, y] = bodyAt(z, v); return [x + .007, y, z]; }), .009, 14, 5, true);
    for (const z of [z0, z1]) k.tube("Plate", span(v0, v1, 6).map(v => { const [x, y] = bodyAt(z, v); return [x + .007, y, z]; }), .009, 10, 5, true);
    for (let i = 0; i <= 6; i++) for (const v of [v0 + .018, v1 - .018]) {
      const z = z0 + .035 + (z1 - z0 - .07) * i / 6, [x, y] = bodyAt(z, v);
      k.ball("Bolt", .0105, x + .017, y, z, 6, 4, true);
    }
  };
  plate(-.72, .30, .19, .42);
  plate(.36, .76, .19, .42);

  // Shut lines.
  const seam = (z, v0, v1) => k.tube("Black", span(v0, v1, 12).map(v => { const [x, y] = bodyAt(z, v); return [x + .0005, y, z]; }), .0055, 24, 4, true);
  seam(-.84, .12, .64); seam(.33, .12, .64);
  k.tube("Black", span(-2.05, -.86, 12).map(z => { const [x, y] = bodyAt(z, .66); return [x, y + .001, z]; }), .0055, 24, 4, true);
  k.tube("Black", span(0, 1, 10).map(t => { const [x, y] = bodyAt(-2.05, .66 + .34 * t); return [x, y + .001, -2.05]; }), .005, 20, 4, true);
  k.tube("Black", span(0, 1, 10).map(t => { const [x, y] = bodyAt(1.9, .66 + .34 * t); return [x, y + .001, 1.9]; }), .005, 20, 4, true);
  k.slab("Chrome", .018, .028, .15, .938, .73, .12, 0, 0, 0, true);

  // Fender flares with a bolt circle, and the wells behind them.
  for (const [i, a] of ARCH.entries()) {
    const wide = i ? .125 : .10;
    k.add("Flare", flare(a, wide), null, true);
    for (let b = 0; b <= 14; b++) {
      const t = .02 + (Math.PI - .04) * b / 14;
      k.ball("Bolt", .0125, a.x + wide * .36, a.y + Math.sin(t) * (a.R + .064), a.z + Math.cos(t) * (a.R + .064), 6, 4, true);
    }
    const well = new THREE.CylinderGeometry(a.R + .01, a.R + .01, .62, 24, 1, true, 0, Math.PI);
    well.rotateZ(Math.PI / 2);
    well.scale(-1, 1, 1);
    k.add("Black", well, pose(a.x - .30, a.y, a.z), true);
    k.add("Black", new THREE.CircleGeometry(a.R + .01, 24, 0, Math.PI).rotateY(Math.PI / 2), pose(a.x - .6, a.y, a.z), true);
  }

  // Undertray, sills and splitter.
  k.box("Black", 1.5, .05, 4.2, 0, .27, 0);
  k.box("Black", 1.2, .42, .9, 0, .48, -.4);
  k.slab("Steel", .10, .085, 1.62, .895, .245, -.03, 0, 0, 0, true);
  k.slab("Black", 1.72, .022, .34, 0, .245, -2.34, .02);
  k.slab("Steel", 1.5, .012, .16, 0, .262, -2.47, .02);
  for (const x of [-.5, .5]) k.rod("Chrome", [x, .26, -2.48], [x, .42, -2.4], .008, 6);

  // Face: recessed grille, round lamps, plate bumper and a tube bull bar.
  k.box("Black", 1.40, .27, .10, 0, .565, -2.36);
  for (let i = 0; i < 6; i++) k.slab("Steel", .74, .011, .03, 0, .465 + i * .041, -2.415);
  for (let i = -4; i <= 4; i++) k.box("Steel", .007, .235, .02, i * .082, .565, -2.407);
  k.slab("Livery", 1.52, .05, .11, 0, .715, -2.365, .12);
  for (const x of [.455, .635]) {
    k.spin("Chrome", [[.098, -.02], [.101, .02], [.094, .035], [.082, .022], [.03, -.035], [0, -.04]].map(p => [p[0], p[1]]), 24, 0, 0, 0);
    const last = k.bins.get("Chrome").pop();
    last.rotateY(Math.PI / 2);
    last.translate(x, .575, -2.415);
    k.add("Chrome", last, null, true);
    const lens = new THREE.SphereGeometry(.083, 18, 8, 0, Math.PI * 2, 0, .72).scale(1, .5, 1);
    lens.rotateX(-Math.PI / 2);
    k.add("Headlight", lens, pose(x, .575, -2.40), true);
    k.box("Steel", .19, .01, .01, x, .60, -2.462, 0, 0, 0, true);
    k.box("Steel", .19, .01, .01, x, .55, -2.462, 0, 0, 0, true);
  }
  k.slab("Amber", .035, .17, .03, .752, .57, -2.365, 0, -.32, 0, true);
  k.slab("Plate", 1.60, .17, .055, 0, .39, -2.425, -.12);
  for (let i = 0; i < 9; i++) k.ball("Bolt", .012, -.72 + i * .18, .445, -2.455, 6, 4);
  k.tube("Steel", [[.80, .33, -2.38], [.79, .35, -2.52], [.62, .355, -2.60], [0, .355, -2.63], [-.62, .355, -2.60], [-.79, .35, -2.52], [-.80, .33, -2.38]], .031, 44, 10);
  k.tube("Steel", [[.52, .34, -2.58], [.50, .60, -2.56], [.41, .725, -2.50], [0, .74, -2.50], [-.41, .725, -2.50], [-.50, .60, -2.56], [-.52, .34, -2.58]], .026, 44, 10);
  for (const x of [-.22, .22]) k.rod("Steel", [x, .355, -2.61], [x, .735, -2.50], .019, 8);
  for (const x of [-.13, .13]) {
    k.disc("Steel", .088, .075, 18, x, .66, -2.545, "z");
    k.disc("Amberlamp", .073, .012, 18, x, .66, -2.586, "z");
  }
  for (const x of [-.36, .36]) k.tube("Red", [[x - .035, .33, -2.65], [x - .035, .27, -2.69], [x, .245, -2.70], [x + .035, .27, -2.69], [x + .035, .33, -2.65]], .014, 14, 6);

  engine(k);
  tail(k);
  cockpit(k);
  chassis(k);

  // Roof light bar on its own rack.
  k.rod("Steel", [-.56, 1.375, -.05], [.56, 1.375, -.05], .014, 8);
  for (const x of [-.5, .5]) k.rod("Steel", [x, 1.31, .02], [x, 1.42, -.05], .012, 6);
  k.slab("Black", 1.02, .07, .055, 0, 1.425, -.05);
  for (let i = 0; i < 8; i++) k.slab("Amberlamp", .108, .044, .012, -.434 + i * .124, 1.426, -.082);
  k.tube("Black", [[.42, 1.40, -.02], [.5, 1.36, .2], [.56, 1.28, .6], [.6, 1.1, 1.3]], .008, 16, 5);
  // Whip aerial and mirrors.
  k.tube("Black", [[-.70, 1.0, 1.62], [-.72, 1.5, 1.72], [-.735, 1.95, 1.93]], .005, 14, 5);
  k.rod("Steel", [.78, .99, -.52], [.95, 1.05, -.56], .011, 6, .011, true);
  k.slab("Black", .15, .095, .06, .985, 1.07, -.56, 0, .14, 0, true);
  k.slab("Chrome", .128, .074, .006, .982, 1.07, -.528, 0, .14, 0, true);
  return k.bakeAll();
}

function engine(k) {
  // Hood cut-out with a folded lip, then the motor standing through it.
  const at = bodyAt(-1.36, 1)[1];
  k.box("Black", .60, .03, .74, 0, at - .012, -1.37, .035);
  for (const s of [-1, 1]) k.slab("Steel", .022, .034, .78, s * .305, at + .004, -1.37, .035);
  for (const z of [-1.755, -.985]) k.slab("Steel", .63, .034, .022, 0, bodyAt(z, 1)[1] + .006, z);
  k.slab("Iron", .40, .16, .60, 0, at + .02, -1.37);
  for (const s of [-1, 1]) {
    // Finned valve covers, plug leads and header stubs.
    k.slab("Livery", .125, .07, .56, s * .205, at + .075, -1.37, 0, 0, s * -.62);
    for (let i = 0; i < 9; i++) k.box("Chrome", .108, .009, .012, s * .223, at + .115, -1.61 + i * .06, 0, 0, s * -.62);
    for (let i = 0; i < 4; i++) {
      const z = -1.58 + i * .14;
      k.tube("Red", [[s * .10, at + .14, z + .02], [s * .2, at + .19, z], [s * .285, at + .09, z], [s * .295, at + .02, z]], .0075, 12, 5);
    }
  }
  // Roots blower: ribbed case, drive snout, belt and pulleys.
  k.slab("Chrome", .30, .035, .54, 0, at + .115, -1.36);
  k.slab("Alloy", .275, .185, .50, 0, at + .225, -1.36, 0, 0, 0, false, .24);
  for (let i = 0; i < 11; i++) {
    const z = -1.585 + i * .045;
    for (const s of [-1, 1]) k.box("Alloy", .014, .15, .012, s * .142, at + .225, z);
    k.box("Alloy", .24, .012, .012, 0, at + .321, z);
  }
  k.disc("Alloy", .052, .15, 18, 0, at + .225, -1.68, "z");
  for (const [y, r] of [[at + .225, .098], [at - .02, .112]]) {
    k.disc("Chrome", r, .075, 28, 0, y, -1.755, "z");
    k.disc("Black", r * .72, .079, 20, 0, y, -1.755, "z");
    k.disc("Chrome", .026, .09, 10, 0, y, -1.757, "z");
  }
  k.disc("Chrome", .038, .07, 14, .125, at + .10, -1.755, "z");
  const belt = [];
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2, top = Math.sin(a) >= 0;
    belt.push([Math.cos(a) * (top ? .103 : .117), (top ? at + .225 : at - .02) + Math.sin(a) * (top ? .103 : .117), -1.755]);
  }
  for (let i = 0; i < belt.length; i++) {
    const a = belt[i], b = belt[(i + 1) % belt.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    k.box("Rubber", len + .004, .011, .062, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -1.755, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  // Bug-catcher scoop with three red butterflies.
  const y = at + .325;
  k.slab("Alloy", .25, .045, .40, 0, y + .02, -1.35);
  const scoop = new Kit();
  scoop.sweep("x", [[-.155, .02], [.155, .02], [.165, .06], [.15, .135], [-.15, .135], [-.165, .06]], .36);
  k.add("Chrome", scoop.bake("x", false), pose(0, y + .02, -1.37));
  k.slab("Chrome", .305, .12, .03, 0, y + .095, -1.185, .22);
  k.box("Black", .285, .092, .02, 0, y + .098, -1.53);
  k.tube("Chrome", [[-.155, y + .045, -1.553], [.155, y + .045, -1.553], [.165, y + .08, -1.553], [.15, y + .158, -1.553], [-.15, y + .158, -1.553], [-.165, y + .08, -1.553]], .010, 48, 6, false, true);
  for (const x of [-.095, 0, .095]) {
    k.disc("Red", .040, .008, 18, x, y + .10, -1.548, "z");
    k.rod("Chrome", [x, y + .056, -1.555], [x, y + .144, -1.555], .0045, 6);
  }
  for (const s of [-1, 1]) {
    k.tube("Chrome", [[s * .10, y + .03, -1.20], [s * .19, y - .02, -1.16], [s * .2, y - .14, -1.2], [s * .16, y - .20, -1.24]], .010, 14, 6);
    k.disc("Chrome", .027, .06, 12, s * .165, y + .03, -1.28, "z");
  }
  // Four header primaries a side, sweeping into a heat-blued side pipe.
  for (let i = 0; i < 4; i++) {
    const z = -1.0 + i * .085;
    k.tube("Pipe", [[.80, .70, z], [.925, .69, z + .02], [1.0, .60, z + .10], [1.035, .515, z + .30 - i * .02], [1.045, .50, -.38 + i * .02]], .030, 22, 9, true);
  }
  k.tube("Pipe", [[1.045, .50, -.52], [1.05, .50, -.2], [1.05, .50, .30], [1.058, .50, .62]], .060, 26, 14, true);
  for (let i = 0; i < 6; i++) k.slab("Steel", .010, .034, .11, 1.112, .50, -.30 + i * .155, 0, 0, 0, true);
  k.spin("Chrome", [[.070, -.07], [.074, .07], [.066, .08], [.054, .06], [.05, -.06]], 18, 0, 0, 0);
  const tip = k.bins.get("Chrome").pop();
  tip.rotateY(-Math.PI / 2);
  tip.translate(1.06, .50, .68);
  k.add("Chrome", tip, null, true);
  k.disc("Black", .052, .02, 14, 1.06, .50, .69, "z", true);
  for (const z of [-.12, .42]) k.rod("Steel", [.90, .36, z], [1.05, .47, z], .011, 6, .011, true);
}

function tail(k) {
  k.box("Black", 1.46, .30, .08, 0, .74, 2.265);
  // Full-width tail bar plus two round amber turn lamps.
  k.slab("Taillight", 1.30, .036, .03, 0, .835, 2.318);
  for (const x of [.50, .63]) {
    k.disc("Chrome", .067, .04, 20, x, .725, 2.305, "z", true);
    k.disc("Taillight", .053, .02, 20, x, .725, 2.325, "z", true);
  }
  k.slab("Livery", 1.60, .05, .10, 0, .925, 2.275, -.18);
  k.slab("Plate", 1.62, .13, .05, 0, .52, 2.34, .10);
  for (let i = 0; i < 10; i++) k.ball("Bolt", .011, -.73 + i * .162, .565, 2.37, 6, 4);
  k.tube("Steel", [[.78, .46, 2.28], [.78, .44, 2.42], [.62, .43, 2.47], [0, .43, 2.47], [-.62, .43, 2.47], [-.78, .44, 2.42], [-.78, .46, 2.28]], .025, 40, 9);
  for (let i = -3; i <= 3; i++) k.slab("Black", .014, .15, .42, i * .19, .345, 2.18, .20);
  k.box("Black", 1.3, .02, .5, 0, .34, 2.12, .22);
  // Twin nitro burners: petal nozzle, glowing throat, braided feed.
  for (const x of [-.27, .27]) {
    k.spin("Pipe", [[.105, -.32], [.118, -.16], [.128, 0], [.118, .13], [.110, .135], [.112, .02], [.09, -.12]], 28, 0, 0, 0);
    const n = k.bins.get("Pipe").pop();
    n.rotateY(-Math.PI / 2);
    n.translate(x, .53, 2.40);
    k.add("Pipe", n);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      k.box("Steel", .022, .007, .15, x + Math.cos(a) * .125, .53 + Math.sin(a) * .125, 2.46, 0, 0, a + Math.PI / 2);
    }
    k.disc("Burner", .088, .012, 20, x, .53, 2.31, "z");
    for (const r of [.03, .06]) k.tube("Steel", span(0, 1, 9).slice(0, -1).map(t => [x + Math.cos(t * 6.283) * r, .53 + Math.sin(t * 6.283) * r, 2.34]), .005, 20, 5, false, true);
  }
  // Fuel cell, bottles and straps on the open deck.
  k.disc("Drum", .165, .62, 26, 0, 1.17, 1.93);
  for (const x of [-.22, .22]) {
    k.disc("Steel", .170, .024, 26, x, 1.17, 1.93);
    k.rod("Steel", [x, 1.0, 1.78], [x, 1.0, 2.08], .013, 6);
  }
  for (const x of [-.31, .31]) k.disc("Steel", .169, .016, 26, x, 1.17, 1.93);
  for (const s of [-1, 1]) {
    k.disc("Nitro", .068, .40, 18, s * .50, 1.075, 1.93, "z");
    k.ball("Nitro", .068, s * .50, 1.075, 1.73, 14, 8);
    k.disc("Chrome", .020, .06, 10, s * .50, 1.075, 1.645, "z");
    for (const z of [1.82, 2.05]) k.disc("Steel", .072, .020, 18, s * .50, 1.075, z, "z");
    k.tube("Chrome", [[s * .50, 1.075, 1.62], [s * .44, 1.05, 1.56], [s * .3, 1.04, 1.6], [s * .28, 1.03, 2.0], [s * .27, 1.0, 2.14], [s * .27, .9, 2.17]], .009, 28, 6);
  }
  // Rear wing: cambered blade, gurney, end plates, swan-neck posts.
  const blade = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; blade.push([-.19 + .38 * t, .030 * Math.sin(Math.PI * Math.min(1, t * 1.25 + .02)) + .09 * t * t]); }
  for (let i = 14; i >= 0; i--) { const t = i / 14; blade.push([-.19 + .38 * t, -.016 * Math.sin(Math.PI * t) + .09 * t * t - .004]); }
  const wing = new Kit();
  wing.sweep("w", blade.reverse(), 1.76);
  k.add("Black", wing.bake("w", false), pose(0, 1.425, 2.22, 0, -Math.PI / 2, 0));
  k.slab("Livery", 1.76, .040, .010, 0, 1.533, 2.405, .1);
  for (const s of [-1, 1]) {
    k.slab("Livery", .014, .24, .46, s * .885, 1.455, 2.22);
    k.slab("Stripe", .017, .035, .40, s * .885, 1.535, 2.22);
    k.tube("Steel", [[s * .56, .985, 2.05], [s * .565, 1.15, 2.09], [s * .57, 1.34, 2.16], [s * .57, 1.43, 2.24]], .017, 16, 8);
    k.rod("Steel", [s * .56, .985, 2.22], [s * .57, 1.42, 2.27], .011, 6);
  }
}

function cockpit(k) {
  k.box("Black", 1.42, .30, .10, 0, .86, -.66);
  k.box("Black", 1.44, .03, 2.0, 0, .50, .2);
  k.box("Black", 1.3, .5, .06, 0, .85, 1.02, -.5);
  for (const x of [-.36, .36]) {
    k.slab("Cloth", .46, .13, .50, x, .585, .22, -.08);
    k.slab("Cloth", .46, .66, .13, x, .87, .50, .20);
    k.slab("Cloth", .26, .17, .10, x, 1.18, .575, .20);
    for (const s of [-1, 1]) k.slab("Cloth", .07, .44, .20, x + s * .21, .84, .44, .20);
  }
  // Driver, left seat: suit, harness, full-face helmet and gloves on the wheel.
  const x = -.36;
  k.add("Suit", new THREE.CapsuleGeometry(.165, .30, 5, 14).scale(1.12, 1, .74), pose(x, .87, .34, .16));
  for (const s of [-1, 1]) {
    k.tube("Suit", [[x + s * .19, 1.02, .34], [x + s * .27, .87, .18], [x + s * .19, .86, -.02], [x + s * .13, .925, -.16]], .052, 18, 10);
    k.ball("Black", .052, x + s * .13, .93, -.18, 10, 8);
    k.tube("Red", [[x + s * .10, 1.06, .33], [x + s * .085, .98, .195], [x + s * .05, .82, .175], [x + s * .02, .70, .19]], .017, 14, 5);
    k.tube("Suit", [[x + s * .09, .66, .28], [x + s * .12, .72, -.05], [x + s * .11, .56, -.38]], .072, 14, 9);
  }
  k.disc("Suit", .058, .10, 12, x, 1.10, .345, "y");
  k.add("Helmet", new THREE.SphereGeometry(.142, 26, 18).scale(.95, 1.04, 1.1), pose(x, 1.195, .315));
  k.slab("Helmet", .16, .10, .12, x, 1.13, .215, .1, 0, 0, false, .3);
  k.add("Visor", new THREE.SphereGeometry(.146, 22, 10, Math.PI * 1.17, Math.PI * .66, 1.15, .62).scale(.95, 1.04, 1.1), pose(x, 1.195, .315));
  k.add("Black", new THREE.TorusGeometry(.165, .016, 8, 30), pose(x, .925, -.19, -.35));
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + .52; k.rod("Steel", [x, .92, -.20], [x + Math.cos(a) * .155, .92 + Math.sin(a) * .145, -.19 - Math.sin(a) * .05], .010, 6); }
  k.rod("Steel", [x, .92, -.20], [x, .82, -.62], .022, 8);
  for (const [dx, r] of [[-.12, .052], [0, .062], [.12, .052], [.40, .046], [.52, .046]]) {
    k.disc("Chrome", r, .03, 18, x + dx, 1.0, -.615, "z");
    k.disc("Gauge", r * .84, .032, 18, x + dx, 1.0, -.613, "z");
  }
  k.rod("Steel", [0, .52, -.05], [.02, .86, -.08], .012, 6);
  k.ball("Red", .030, .02, .88, -.08, 10, 8);
  // Welded cage: main hoop, A-pillar bars, diagonals, harness bar.
  const c = "Cage";
  k.tube(c, [[.66, .50, .66], [.665, .92, .66], [.55, 1.25, .64], [.42, 1.295, .64], [-.42, 1.295, .64], [-.55, 1.25, .64], [-.665, .92, .66], [-.66, .50, .66]], .022, 48, 9);
  k.tube(c, [[.55, 1.262, .62], [.55, 1.285, .20], [.555, 1.255, -.10], [.62, 1.07, -.48], [.68, .90, -.72]], .020, 28, 8, true);
  k.rod(c, [-.63, .52, .68], [.52, 1.25, .66], .018, 8);
  k.rod(c, [-.64, .98, .64], [.64, .98, .64], .018, 8);
  k.rod(c, [.5, 1.26, .68], [.60, .92, 1.45], .018, 8, .018, true);
  k.rod(c, [.665, .60, .62], [.68, .80, -.68], .018, 8, .018, true);
  k.rod(c, [.55, 1.268, -.06], [-.55, 1.268, -.06], .018, 8);
}

function chassis(k) {
  // Double wishbones, coilovers, anti-roll bar, rear axle and drive shaft.
  for (const s of [-1, 1]) {
    for (const [y, inner, outer] of [[.27, .34, .70], [.47, .42, .67]]) {
      k.rod("Steel", [s * inner, y, FRONT.z - .17], [s * outer, y - .01, FRONT.z], .018, 8);
      k.rod("Steel", [s * inner, y, FRONT.z + .17], [s * outer, y - .01, FRONT.z], .018, 8);
    }
    k.rod("Steel", [s * .60, .29, FRONT.z + .05], [s * .47, .76, FRONT.z + .05], .024, 10);
    k.rod("Steel", [s * .60, .31, REAR.z - .20], [s * .50, .86, REAR.z - .16], .026, 10);
    for (const [z, top, bottom, lo] of [[FRONT.z + .05, .47, .60, .33], [REAR.z - .18, .50, .60, .38]]) {
      const pts = [];
      for (let i = 0; i <= 56; i++) {
        const t = i / 56, a = t * Math.PI * 2 * 7;
        pts.push([s * (bottom + (top - bottom) * t) + Math.cos(a) * .052, lo + t * .36, z + Math.sin(a) * .052]);
      }
      k.tube("Red", pts, .0095, 110, 5);
    }
    k.rod("Steel", [s * .2, .40, REAR.z], [s * .70, .43, REAR.z], .052, 12);
    k.rod("Steel", [s * .52, .30, .45], [s * .60, .36, REAR.z - .05], .026, 8);
  }
  k.ball("Iron", .155, 0, .40, REAR.z, 16, 12);
  k.rod("Steel", [0, .34, -.8], [0, .38, REAR.z], .042, 12);
  k.rod("Steel", [-.55, .24, FRONT.z - .26], [.55, .24, FRONT.z - .26], .014, 8);
}

// Outboard side is +x. The left pair is the same wheel turned around.
function buildWheel({ r, w }, rear) {
  const k = new Kit(), h = w / 2, rim = r * .60;
  const at = (radius, t) => [radius, t * h];
  k.spin("Rubber", [at(rim, -.93), at(rim + .02, -1.0), at(r * .82, -1.02), at(r * .945, -.90), at(r * .972, -.72), at(r * .975, 0), at(r * .972, .72), at(r * .945, .90), at(r * .82, 1.02), at(rim + .02, 1.0), at(rim, .93)], 48);
  // Staggered blocks across the tread, plus shoulder lugs down the sidewall.
  const count = rear ? 30 : 27, wide = w * .19;
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2, step = Math.PI * 2 / count;
    const block = (t, turn, lx, lz, skew, radius = r - .008) => {
      const m = new THREE.Matrix4().makeRotationX(turn);
      m.multiply(new THREE.Matrix4().makeTranslation(t * h, radius, 0));
      m.multiply(new THREE.Matrix4().makeRotationY(skew));
      k.add("Tread", new THREE.BoxGeometry(lx, .034, lz), m);
    };
    const lz = step * r * .62;
    block(-.44, a, wide, lz, .32); block(.44, a + step * .5, wide, lz, -.32);
    block(0, a + step * .25, wide * .92, lz * 1.05, i % 2 ? .2 : -.2);
    for (const s of [-1, 1]) {
      const turn = a + (s > 0 ? step * .1 : step * .6);
      const m = new THREE.Matrix4().makeRotationX(turn).multiply(new THREE.Matrix4().makeTranslation(s * h * .86, r - .022, 0)).multiply(new THREE.Matrix4().makeRotationZ(-s * .42));
      k.add("Tread", new THREE.BoxGeometry(w * .23, .036, lz * 1.12), m);
      const n = new THREE.Matrix4().makeRotationX(turn).multiply(new THREE.Matrix4().makeTranslation(s * h * 1.01, r * .875, 0));
      k.add("Tread", new THREE.BoxGeometry(.012, r * .10, lz * .55), n);
    }
  }
  // Raised sidewall ring where the lettering would be.
  k.spin("Chalk", [[r * .775, h * 1.022], [r * .80, h * 1.028], [r * .80, h * 1.0]], 48);
  // Deep dish, beadlock ring, spokes, hub.
  k.spin("Rim", [[rim + .012, h * .98], [rim + .016, h * 1.06], [rim - .006, h * 1.075], [rim - .022, h * 1.02], [rim - .03, h * .55], [rim - .045, h * .12], [rim - .045, -h * .9]], 48);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; k.ball("Chrome", .0105, h * 1.075, Math.cos(a) * (rim + .003), Math.sin(a) * (rim + .003), 6, 4); }
  const spokes = rear ? 6 : 5;
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * Math.PI * 2;
    for (const off of [-.11, .11]) {
      const m = new THREE.Matrix4().makeRotationX(a + off).multiply(new THREE.Matrix4().makeTranslation(h * .62, (rim - .02 + .05) / 2, 0)).multiply(new THREE.Matrix4().makeRotationZ(-.14)).multiply(new THREE.Matrix4().makeRotationX(-off * 1.3));
      const g = new Kit().slab("s", .042, rim - .05, .046).bake("s", false);
      k.add("Rim", g, m);
    }
  }
  k.spin("Rim", [[.086, h * .30], [.088, h * .70], [.070, h * .82], [.045, h * .84]], 24);
  k.spin("Chrome", [[.045, h * .78], [.046, h * .98], [.032, h * 1.06], [0, h * 1.07]], 18);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3; k.disc("Chrome", .0095, .03, 6, h * .82, Math.cos(a) * .064, Math.sin(a) * .064); }
  // Drilled disc turns with the wheel.
  k.disc("Disc", rim * .83, .022, 40, -h * .10, 0, 0);
  k.disc("Iron", rim * .42, .05, 24, h * .0, 0, 0);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, q = rim * (i % 2 ? .72 : .58); k.disc("Black", .008, .0235, 7, -h * .10, Math.cos(a) * q, Math.sin(a) * q); }
  return k.bakeAll();
}
function buildHub({ r, w }) {
  const k = new Kit(), rim = r * .60, h = w / 2;
  // Six-pot caliper clamped over the back of the disc.
  for (let i = 0; i < 5; i++) {
    const a = -.42 + i * .21;
    k.slab("Red", .092, .066, rim * .27, -h * .10, Math.sin(a) * rim * .70, Math.cos(a) * rim * .70, -a);
  }
  k.disc("Iron", .062, w * .8, 16, -h * .45, 0, 0);
  return k.bakeAll();
}

let parts;
export function installVehicle(partsFromWorker) { parts ??= partsFromWorker; }
export function vehicleParts() {
  return parts ??= { body: buildBody(), front: buildWheel(FRONT, false), rear: buildWheel(REAR, true), hubFront: buildHub(FRONT), hubRear: buildHub(REAR) };
}

// Metals stay near 1 and dielectrics near 0, so the sky does the lighting.
export function vehicleMaterials(accent = "#e86a17", { stripe = "#e9dfcb", night = 1 } = {}) {
  const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const glow = (color, power) => std(0x120a06, 0, .3, { emissive: new THREE.Color(color), emissiveIntensity: power * night });
  const set = {
    Livery: new THREE.MeshPhysicalMaterial({ color: accent, metalness: .34, roughness: .44, clearcoat: 1, clearcoatRoughness: .09 }),
    Stripe: new THREE.MeshPhysicalMaterial({ color: stripe, metalness: .1, roughness: .42, clearcoat: .8, clearcoatRoughness: .14 }),
    Plate: std(0x4a4744, .92, .46), Flare: std(0x1d1c1c, .35, .52), Steel: std(0x55524e, .95, .36), Iron: std(0x35322f, .85, .55),
    Alloy: std(0xb9b7b2, 1, .27), Chrome: std(0xe6e3dd, 1, .09), Pipe: std(0x8a6a55, 1, .26), Cage: std(0x2a2928, .7, .34),
    Rubber: std(0x121212, 0, .82), Tread: std(0x191715, 0, .94), Chalk: std(0xb9ae98, 0, .8), Black: std(0x0b0b0c, .15, .68),
    Rim: std(0x6b665e, 1, .30), Disc: std(0x9b978f, 1, .24), Red: std(0xb3180d, .3, .34), Drum: std(0x7c1f12, .45, .48),
    Nitro: std(0x1f5e6e, .55, .32), Bolt: std(0x8d8780, 1, .34), Cloth: std(0x211d1a, 0, .92), Suit: std(0x3b3029, 0, .88), Helmet: new THREE.MeshPhysicalMaterial({ color: 0x2b2a29, roughness: .32, clearcoat: 1, clearcoatRoughness: .06 }),
    Visor: std(0xb8641a, 1, .10), Glass: new THREE.MeshPhysicalMaterial({ color: 0x0c0f10, metalness: 0, roughness: .05, transparent: true, opacity: .38, clearcoat: 1, clearcoatRoughness: .03, side: THREE.DoubleSide, depthWrite: false }),
    Headlight: glow("#ffedc8", 3.4), Amber: glow("#ff7a12", 1.8), Amberlamp: glow("#ffa63a", 2.4), Taillight: glow("#ff1406", 1.7), Burner: glow("#ff6a1e", 2.2), Gauge: glow("#ffd7a0", .8),
  };
  for (const [name, m] of Object.entries(set)) m.name = name;
  return set;
}

export function createVehicle(accent, options = {}) {
  const geometry = vehicleParts(), materials = options.materials ?? vehicleMaterials(accent, options);
  const root = new THREE.Group(), body = new THREE.Group();
  root.name = "Ironroad Interceptor";
  body.name = "Body";
  root.add(body);
  const mount = (parent, set, skip = []) => {
    for (const [name, g] of Object.entries(set)) {
      if (skip.includes(name)) continue;
      const mesh = new THREE.Mesh(g, materials[name]);
      mesh.name = name;
      mesh.castShadow = name !== "Glass" && !options.flat;
      mesh.receiveShadow = !options.flat;
      if (name === "Glass") mesh.renderOrder = 3;
      parent.add(mesh);
    }
  };
  mount(body, geometry.body, options.skip);
  const wheels = [];
  for (const [spec, turn, hub, label] of [[FRONT, geometry.front, geometry.hubFront, "Front"], [REAR, geometry.rear, geometry.hubRear, "Rear"]]) {
    for (const side of [-1, 1]) {
      const steer = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
      steer.name = label + (side < 0 ? "Left" : "Right");
      steer.position.set(side * spec.x, spec.y, spec.z);
      flip.rotation.y = side < 0 ? Math.PI : 0;
      mount(spin, turn);
      mount(flip, hub);
      flip.add(spin);
      steer.add(flip);
      root.add(steer);
      wheels.push({ steer, spin, side, spec });
    }
  }
  return { root, body, wheels, materials };
}

// The packed model carries no textures, so every maker can repaint it.
export function createAsset(accent = "#e86a17") {
  const { root } = createVehicle(accent);
  root.updateMatrixWorld(true);
  return root;
}
