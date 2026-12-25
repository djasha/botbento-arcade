import * as T from "three";
import { halfDepth as D, halfWidth as W } from "./roster.js";

// The Floating Toy-Ship. Everything here lands in the deck's one draw and tilts with it.
// The bow points right and the stern left, both a step below the fighting deck.
const gold = 0xffb436,
  brass = 0xffcf6a,
  navy = 0x272140,
  teal = 0x147486,
  coral = 0xe4472f,
  cream = 0xfff1d2,
  planks = [0xb8703f, 0xa9622f, 0xc27d49, 0xb06a38];
const sides = [-1, 1],
  BOW = 12.1,
  STERN = -11.6,
  LOW = -0.62;
const smooth = (x) => T.MathUtils.smoothstep(x, 0, 1);

/** Half the hull's width, and the height of its rail, at a point along the ship. */
function beam(x) {
  if (x > W) return (D + 0.16) * Math.sqrt(Math.max(0, 1 - ((x - W) / (BOW - W)) ** 1.8));
  if (x < -W) return (D + 0.16) * (1 - 0.34 * ((-W - x) / (-W - STERN)) ** 1.7);
  return D + 0.16;
}
const sheer = (x) => (x > W ? 1.05 * smooth((x - W) / (BOW - W)) : x < -W ? 0.62 * smooth((-W - x) / (-W - STERN)) : 0) - 0.34;

/** One plank run of the hull, from the sternpost round the front of the bow. `u` runs down from the rail to the keel. */
function strake(from, to, out = 0) {
  const pos = [],
    index = [],
    n = 44;
  for (let i = 0; i <= n; i++) {
    const x = STERN + (BOW - STERN) * (1 - (1 - i / n) ** 1.5),
      top = sheer(x);
    for (const u of [from, to]) {
      const belly = 1 + 0.045 * Math.sin(Math.PI * Math.min(1, u * 1.6)),
        z = beam(x) * belly * Math.sqrt(1 - (u * 0.94) ** 2.6) + out;
      // The stem and transom rake inwards on their way down.
      pos.push(x - (x > W ? 1.9 : x < -W ? -1.1 : 0) * u * Math.min(1, (Math.abs(x) - W) / 3), top - u * 4.6, z);
    }
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** A round spar or rope between two points. */
function spar(f, color, a, b, r, end = r) {
  const from = new T.Vector3(...a),
    along = new T.Vector3(...b).sub(from);
  const g = new T.CylinderGeometry(end, r, along.length(), r > 0.06 ? 10 : 4, 1, r <= 0.06);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along.clone().normalize()));
  f.add(g, color, from.x + along.x / 2, from.y + along.y / 2, from.z + along.z / 2);
}
function tube(f, color, points, r, sides = 6) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  f.add(new T.TubeGeometry(curve, points.length + 9, r, sides), color);
}
/** Painted canvas, full of wind. The belly swings furthest, the yard not at all. */
function sail(f, x, y, z, w, h, stripes, belly) {
  const pos = [],
    rgb = [],
    sway = [],
    index = [],
    rows = [0, 0.06, 0.06, 0.17, 0.29, 0.4, 0.51, 0.62, 0.72, 0.82, 0.91, 0.91, 1];
  const c = new T.Color(),
    warm = new T.Color(0xffc56e);
  // Each stripe is its own strip of cloth, which keeps the painted edges sharp.
  for (let band = 0; band < stripes; band++)
    rows.forEach((v, j) => {
      for (let i = 0; i <= 3; i++) {
        const across = (2 * (band + i / 3)) / stripes - 1,
          full = Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.8)) * (1 - across ** 4 * 0.75),
          hem = j < 2 || j > 10;
        // The foot arches up between its two corners, and the sides draw in.
        pos.push(x + (across * w * (1 - 0.09 * Math.sin(Math.PI * v))) / 2, y - v * h + 0.62 * v ** 3 * (1 - across * across), z + belly * full);
        sway.push(v * (1.1 - 0.55 * Math.abs(across)));
        c.set(hem ? gold : band % 2 ? coral : cream);
        // Sun soaks through the thin middle of the cloth. Seams stay darker.
        c.lerp(warm, 0.22 * full * (band % 2 || hem ? 0 : 1)).multiplyScalar(0.94 + 0.34 * full - (i % 3 ? 0 : 0.05));
        rgb.push(c.r, c.g, c.b);
        if (i === 3 || j === rows.length - 1 || v === rows[j + 1]) continue;
        const a = pos.length / 3 - 1;
        index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
      }
    });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setAttribute("sway", new T.Float32BufferAttribute(sway, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  // Light passes through canvas, so its underside never falls into the blue bounce from below.
  const normal = g.attributes.normal,
    n = new T.Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    n.set(n.x, n.y * 0.45 + 0.42, n.z + 0.25).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  f.add(g, null);
  // The clan's paw, painted in brass on the belly of the sail.
  const at = (dx, dy, r, k) => f.add("orb", gold, x + dx, y - h * 0.62 + dy, z + belly * 0.95 + 0.02, r, r * k, 0.05, 0, 0, 0, 0.62);
  at(0, -0.12, 0.44, 0.76);
  for (const [dx, dy] of [[-0.5, 0.2], [-0.19, 0.46], [0.19, 0.46], [0.5, 0.2]]) at(dx, dy, 0.15, 1.3);
}
function pennant(f, color, x, y, z, size) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([-size * 0.5, 0, 0, 0, -size * 1.25, 0, size * 0.5, 0, 0], 3));
  g.setAttribute("sway", new T.Float32BufferAttribute([0, 0.7, 0], 1));
  g.computeVertexNormals();
  f.add(g, color, x, y, z);
}

export function galleon(f) {
  // Hull: warm planks, a painted band and two brass wales.
  for (let j = 0; j < 9; j++) f.add(strake(j / 9, (j + 1) / 9), j === 1 ? teal : j > 6 ? 0x4c2b3c : planks[j % 4]);
  for (const [u, w] of [[0.004, 0.03], [0.105, 0.018], [0.228, 0.018], [0.56, 0.016]]) f.add(strake(u, u + w, 0.07), gold);
  // Cannon ports, brass lipped, just under the fighting deck.
  for (let j = 0; j < 6; j++) {
    const x = -6.25 + j * 2.5,
      z = D + 0.24;
    f.add("cube", navy, x, -1.16, z, 1.02, 0.74, 0.1);
    f.add("cube", gold, x, -0.76, z + 0.05, 1.16, 0.08, 0.16);
    f.add("drum", 0x3a3354, x, -1.14, z + 0.36, 0.25, 0.86, 0.25, Math.PI / 2 - 0.1);
    f.add("drum", brass, x, -1.1, z + 0.78, 0.31, 0.16, 0.31, Math.PI / 2 - 0.1);
  }

  // Lower decks fore and aft, planked to the curve of the hull.
  for (const way of sides) {
    // Planks run fore and aft and are cut to the curve of the hull.
    const reach = (z) => {
      let x = W;
      while (x < (way > 0 ? BOW : -STERN) && beam(way * x) > Math.abs(z)) x += 0.05;
      return way * x;
    };
    for (let j = 0; j < 17; j++) {
      const [z0, z1] = [j, j + 1].map((k) => (k / 17 - 0.5) * 2 * (D + 0.12)),
        g = new T.BufferGeometry(),
        ring = [[way * W, z0], [way * W, z1], [reach(z1), z1], [reach((z0 + z1) / 2), (z0 + z1) / 2], [reach(z0), z0]];
      g.setAttribute("position", new T.Float32BufferAttribute(ring.flatMap(([x, z]) => [x, LOW, z]), 3));
      g.setIndex(way > 0 ? [0, 1, 2, 0, 2, 3, 0, 3, 4] : [0, 2, 1, 0, 3, 2, 0, 4, 3]);
      g.computeVertexNormals();
      f.add(g, planks[(j * 7 + (way > 0 ? 0 : 2)) % 4]);
    }
    f.add("cube", 0x5b2f33, way * (W + 1.7), LOW - 0.06, 0, 3.4, 0.08, D * 1.5);
    // The step up to the fighting deck: a dark gap, then a brass nosing.
    f.add("cube", 0x5b2f33, way * (W + 0.16), LOW + 0.07, 0, 0.36, 0.06, D * 2);
    // A curved rail on turned posts.
    const line = [];
    for (let i = 0; i <= 26; i++) {
      const k = i / 26,
        a = (k * 2 - 1) * (way > 0 ? 1 : 0.86),
        // Even steps round the curve, from the back rail to the front.
        x = way > 0 ? W + (BOW - W) * Math.cos((a * Math.PI) / 2) ** 0.9 : Math.max(STERN, -W - (-W - STERN) * 1.6 * Math.cos((a * Math.PI) / 2)),
        z = (way < 0 && x === STERN ? a / 0.5 : Math.sign(a)) * (way < 0 && x === STERN ? Math.min(beam(x), Math.abs(beam(x))) : beam(x));
      line.push([x, sheer(x), way < 0 ? T.MathUtils.clamp(z, -beam(x), beam(x)) : z]);
    }
    tube(f, gold, line.map(([x, y, z]) => [x, y + 0.03, z]), 0.085);
    tube(f, teal, line.map(([x, y, z]) => [x, y + 0.6, z]), 0.095);
    line.forEach(([x, y, z], i) => {
      if (i % 2) return;
      f.add("hex", teal, x, y + 0.3, z, 0.075, 0.6, 0.075);
      f.add("puff", brass, x, y + 0.73, z, 0.12, 0.12, 0.12);
    });
  }

  // Figurehead: a crowned golden phoenix leaning out over the clouds.
  const nose = sheer(BOW) + 0.35;
  spar(f, 0x8a4a2c, [BOW - 1.9, nose - 0.35, 0], [BOW + 3.6, nose + 1.75, 0], 0.17, 0.07);
  for (const k of [0.36, 0.52, 0.72]) f.add("orb", gold, BOW - 1.9 + 5.5 * k, nose - 0.35 + 2.1 * k, 0, 0.21, 0.13, 0.21);
  f.add("orb", gold, BOW + 0.2, nose - 0.35, 0, 0.62, 0.72, 0.5, 0, 0, -0.5);
  f.add("orb", brass, BOW + 0.72, nose + 0.36, 0, 0.42, 0.4, 0.38);
  f.add("spike", coral, BOW + 1.24, nose + 0.3, 0, 0.15, 0.52, 0.15, 0, 0, -Math.PI / 2 - 0.2);
  for (const i of sides) {
    f.add("orb", navy, BOW + 0.98, nose + 0.45, i * 0.25, 0.08, 0.1, 0.06);
    for (let j = 0; j < 5; j++)
      f.add("gem", j % 2 ? brass : gold, BOW - 0.35 - j * 0.42, nose - 0.02 + j * 0.13, i * (0.5 + j * 0.27), 0.62 - j * 0.05, 0.16, 0.2, i * 0.3, i * (0.5 + j * 0.05), 0.42);
  }
  for (let j = -2; j <= 2; j++) f.add("spike", j ? gold : coral, BOW + 0.55 - Math.abs(j) * 0.12, nose + 0.9 - Math.abs(j) * 0.1, j * 0.17, 0.1, 0.72 - Math.abs(j) * 0.12, 0.1, j * 0.34, 0, 0.3);

  // Stern lantern posts, a ship's wheel, and cargo to fill the lower decks.
  for (const i of sides) {
    const z = i * (beam(STERN) - 0.1),
      y = sheer(STERN);
    spar(f, 0x6b3a2c, [STERN, y, z], [STERN - 0.2, y + 1.9, z], 0.1, 0.07);
    f.add("hex", new T.Color(0xffc65a).multiplyScalar(1.8), STERN - 0.2, y + 2.15, z, 0.25, 0.46, 0.25);
    f.add("spike", gold, STERN - 0.2, y + 2.55, z, 0.36, 0.38, 0.36);
    f.add("hex", gold, STERN - 0.2, y + 1.9, z, 0.31, 0.08, 0.31);
  }
  f.add("hex", 0x7a4630, -9.55, LOW + 0.42, -0.9, 0.2, 0.84, 0.3);
  f.add("hoop", brass, -9.4, LOW + 1.05, -0.9, 0.58, 0.58, 1.6, 0, Math.PI / 2 - 0.5);
  for (let j = 0; j < 4; j++) f.add("cube", 0x8c4c2e, -9.4, LOW + 1.05, -0.9, 0.05, 1.5, 0.05, 0, Math.PI / 2 - 0.5, (j * Math.PI) / 4);
  f.add("orb", gold, -9.36, LOW + 1.05, -0.88, 0.13, 0.13, 0.13);
  for (const [x, z, r] of [[8.75, -3, 0.42], [9.5, -2.35, 0.36], [-8.9, 2.9, 0.42], [-9.75, 3.05, 0.36]]) {
    f.add("drum", 0x98552f, x, LOW + r, z, r, r * 2, r);
    for (const k of [0.45, 1.55]) f.add("drum", gold, x, LOW + r * k, z, r * 1.06, 0.09, r * 1.06);
    f.add("drum", 0xc98a52, x, LOW + r * 2.01, z, r * 0.84, 0.04, r * 0.84);
  }
  for (const [x, z] of [[9.1, 2.3], [-9.2, -3.2]])
    for (let j = 0; j < 3; j++) f.add(new T.TorusGeometry(0.42 - j * 0.06, 0.085, 6, 20), 0xe2bd83, x, LOW + 0.1 + j * 0.13, z, 1, 1, 1, Math.PI / 2);

  // Two masts frame the fight. Their sails stop above the lanterns' heads.
  for (const i of sides) {
    const x = i * 6.1,
      z = -D - 0.75;
    spar(f, 0x7d4630, [x, -1, z], [x, 9.4, z], 0.23, 0.15);
    for (const y of [0.3, 1.5, 3.1]) f.add("drum", gold, x, y, z, 0.25, 0.13, 0.25);
    f.add("drum", 0x6b3a2c, x, 0.02, z, 0.42, 0.22, 0.42);
    spar(f, 0x8a4a2c, [x - 3.1, 7.05, z + 0.1], [x + 3.1, 7.05, z + 0.1], 0.12);
    sail(f, x, 7, z + 0.16, 5.9, 4.6, 7, 1.02);
    for (const k of sides) {
      // Sheets from the clews, and a shroud with rungs down to the lower deck.
      spar(f, 0xd9b483, [x + k * 2.75, 2.45, z + 0.4], [x + k * 1.5, 0.1, z + 0.3], 0.022);
    }
    const foot = [i * 9.7, LOW + 0.5, -beam(9.7) + 0.2];
    for (const k of [0, 0.75]) spar(f, 0xb98c5c, [x + i * 0.12, 6.7, z], [foot[0] + i * k, foot[1], foot[2] + k * 0.7], 0.03);
    for (let j = 1; j < 9; j++) {
      const k = j / 10,
        px = x + (foot[0] - x) * k,
        py = 6.7 + (foot[1] - 6.7) * k,
        pz = z + (foot[2] - z) * k;
      spar(f, 0xb98c5c, [px, py, pz], [px + i * 0.75 * k, py, pz + 0.52 * k], 0.02);
    }
  }
  // Signal flags run from the foremast to the bowsprit, and aft to the stern lantern.
  for (const [a, b] of [
    [[6.1, 6.4, -D - 0.75], [BOW + 2.6, nose + 1.3, 0]],
    [[-6.1, 6.4, -D - 0.75], [STERN - 0.2, 2.4, -beam(STERN)]],
  ]) {
    spar(f, 0xb98c5c, a, b, 0.022);
    for (let j = 1; j < 12; j++) {
      const k = j / 12;
      pennant(f, [coral, brass, 0x35b7c4, cream][j % 4], a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k + 0.02, 0.36);
    }
  }
}
