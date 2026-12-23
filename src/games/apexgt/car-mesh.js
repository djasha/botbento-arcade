// The Apex GT hypercar, sculpted in code. No textures, images or downloads.
// The body is one smooth implicit surface. It is meshed with surface nets, then
// cut along exact curves into paint, glass, carbon, lamps and shut lines.
// Units are metres. Forward is -z, up is y and the tyres rest on y = 0.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { meta } from "./meta.js";

const { abs, min, max, sqrt, hypot, sin, cos, PI } = Math;
export const AXLES = [[.845, -1.38, .285], [.835, 1.34, .325]]; // x, z, tyre width
export const RADIUS = .345;

const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * h * k / 6; };
const smax = (a, b, k) => -smin(-a, -b, k);

// Hand-placed profile points, blurred into a curvature-continuous table.
const T0 = -2.8, DT = .02, TN = 281;
function curve(points, soft = 4) {
  let t = new Float64Array(TN);
  for (let i = 0; i < TN; i++) {
    const z = T0 + i * DT;
    let j = 0;
    while (j < points.length - 2 && points[j + 1][0] < z) j++;
    const [a, u] = points[j], [b, v] = points[j + 1];
    t[i] = u + (v - u) * min(1, max(0, (z - a) / (b - a)));
  }
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float64Array(TN);
    for (let i = 0; i < TN; i++) {
      for (let q = -soft; q <= soft; q++) o[i] += t[min(TN - 1, max(0, i + q))];
      o[i] /= 2 * soft + 1;
    }
    t = o;
  }
  return z => {
    const u = min(TN - 2.6, max(1, (z - T0) / DT)), i = Math.floor(u + .5), f = u - i;
    return t[i - 1] * .5 * (.5 - f) * (.5 - f) + t[i] * (.75 - f * f) + t[i + 1] * .5 * (.5 + f) * (.5 + f);
  };
}
const HOOD = curve([[-2.4, .37], [-2.2, .465], [-1.9, .545], [-1.5, .625], [-1.1, .70], [-.7, .745], [0, .74], [.7, .74], [1.3, .745], [1.8, .80], [2.15, .885], [2.4, .915]]);
const WIDE = curve([[-2.5, .84], [-2.1, .945], [-1.7, .995], [-1.2, .998], [-.75, .955], [-.2, .895], [.3, .89], [.75, .955], [1.15, 1.018], [1.6, 1.02], [2.0, .985], [2.4, .93]]);
const FRONT = curve([[-2.5, .30], [-2.25, .47], [-2.0, .64], [-1.7, .775], [-1.42, .825], [-1.15, .81], [-.85, .75], [-.5, .655], [-.1, .54], [.2, .4]]);
const REAR = curve([[.0, .42], [.35, .60], [.7, .745], [1.0, .84], [1.35, .885], [1.7, .885], [2.05, .875], [2.4, .87]]);
const ROOF = curve([[-1.35, .52], [-1.0, .69], [-.7, .875], [-.4, 1.025], [-.1, 1.115], [.2, 1.14], [.5, 1.125], [.8, 1.07], [1.2, .96], [1.6, .855], [2.0, .77]]);
const CABIN = curve([[-1.3, .30], [-1.0, .52], [-.6, .69], [-.2, .745], [.2, .745], [.6, .68], [1.0, .54], [1.4, .37], [1.8, .22], [2.2, .14]]);
const BELLY = curve([[-2.4, .115], [-1.8, .09], [1.6, .09], [2.0, .19], [2.4, .36]], 3);

const flank = (y, z) => {
  const up = max(0, y - .54), low = max(0, .40 - y);
  return WIDE(z) - .62 * up * up - .85 * low * low;
};
const hoodSkin = (x, y, z) => y - HOOD(z) + .085 * x * x;
const cabinSkin = (x, y, z) => smax(y - ROOF(z) + .20 * x * x, x - CABIN(z) + .60 * (y - .72), .16);
const arch = (x, y, z, i) => smax(hypot(y - RADIUS - .012, z - AXLES[i][1]) - .392, .62 + .5 * max(0, y - .55) - x, .03);
const sideDuct = (x, y, z) => smax(smax(abs(y - .555 - .10 * (z - .6)) - .085, .52 - z, .03), smax(.70 - x, z - 1.0, .03), .03);
const mouth = (x, y, z) => smax(smax(abs(y - .245) - .072 + .035 * x * x, x - .60, .05), z + 1.98, .03);
const cornerDuct = (x, y, z) => smax(smax(abs(y - .30 - .22 * (x - .8)) - .095, abs(x - .795) - .095, .05), z + 1.94, .03);
const hoodVent = (x, y, z) => smax(smax(abs(z + 1.60 - .22 * x * x) - .085, x - .43 , .04), HOOD(z) - .115 - y, .03);
const tailWell = (x, y, z) => smax(smax(abs(y - .545) - .135, x - .80 + .3 * abs(y - .545), .06), 2.02 - z, .03);
const scoop = (x, y, z) => smax(hypot(x * .82, (y - 1.195) * 1.25) - .068, z - .46, .03);

function body(x, y, z) {
  x = abs(x);
  const side = x - flank(y, z);
  let f = smax(hoodSkin(x, y, z), side, .12);
  const a = x - .815, wide = smax(y - FRONT(z) + 1.15 * a * a, side, .13);
  f = smin(f, smax(wide, .55 - x + .30 * (y - .6), .11), .10);
  const b = x - .80;
  f = smin(f, smax(smax(y - REAR(z) + .75 * b * b, side, .13), .47 - x + .25 * (y - .7), .12), .13);
  f = smin(f, cabinSkin(x, y, z), .075);
  // Roof intake.
  const s = z - .55;
  f = smin(f, smax(smax(hypot(x * .86, (y - 1.185 + .17 * max(0, s) * max(0, s)) * 1.12) - .106, .24 + .5 * (1.2 - y) - z, .035), z - 1.7, .1), .07);
  // Nose and tail close the volume in plan and in profile.
  f = smax(f, -2.33 + .30 * x * x + .16 * x * x * x * x + .55 * max(0, y - .30) * max(0, y - .30) - z, .075);
  f = smax(f, z - 2.27 + .12 * x * x + .35 * max(0, .80 - y) * max(0, .80 - y), .045);
  f = smax(f, BELLY(z) - y, .045);
  // A deep scallop feeds the side ducts.
  const p = (x - 1.07) / .20, q = (y - .545) / .17, r = (z - .16) / .62;

  return smax(f, -(sqrt(p * p + q * q + r * r) - 1) * .17, .10);
}
// Everything the skin opens onto: wheel wells, ducts, vents and the tail recess.
const cavity = (x, y, z) => {
  x = abs(x);
  return min(arch(x, y, z, 0), arch(x, y, z, 1), sideDuct(x, y, z), mouth(x, y, z), cornerDuct(x, y, z), hoodVent(x, y, z), tailWell(x, y, z), scoop(x, y, z));
};

// Regions are intersections of half-spaces, cut in order. First match wins.
const pillar = y => -.63 + (y - .74) * 1.72;
const box = (u, v, a, b, r) => smax(abs(u) - a, abs(v) - b, r);
const lens = (x, z) => z + 2.035 - .80 * (x - .64);
const door = (y, z) => smax(box(z + .06 - .25 * (y - .5), y - .52, .50, .27, .16), y - .775, .01);
const loop = (y, z, at, r) => box(z + .30, y - at, r, r * .94, .075);
const swoosh = (y, z) => .20 + .17 * (z + 1) - y;
const thin = (f, w) => [(x, y, z) => f(x, y, z) - w, (x, y, z) => -f(x, y, z) - w];
const REGIONS = [
  ["hidden", [(x, y, z) => y - BELLY(z) - .03, (x, y, z) => z - 1.8]],
  ["hidden", [cavity]],
  ["black", [(x, y, z) => cavity(x, y, z) - .007]],
  ["glass", [(x, y, z) => .024 - hoodSkin(x, y, z), (x, y, z) => cabinSkin(x, y, z) - .03, (x, y, z) => -1.16 - z, (x, y, z) => z - pillar(y) + .012, (x, y, z) => y - 1.075 + .10 * x * x]],
  ["glass", [(x, y, z) => smax(smax(pillar(y) + .052 - z, .805 - y, .05), smax(y - 1.045 + .06 * (z - .1) * (z - .1), z - .70 + .95 * (y - .8), .06), .03), x => .3 - x, (x, y, z) => z - .235]],
  ["glass", [(x, y, z) => smax(smax(pillar(y) + .052 - z, .805 - y, .05), smax(y - 1.045 + .06 * (z - .1) * (z - .1), z - .70 + .95 * (y - .8), .06), .03), x => .3 - x, (x, y, z) => .262 - z]],
  // Lamps. A swept lens with a light blade above three projectors.
  ["drl", [...thin((x, y, z) => lens(x, z) - .040, .0085), x => .655 - x, x => x - .925, (x, y) => .42 - y]],
  ["drl", [(x, y, z) => min(hypot(x - .715, lens(x, z) + .012), hypot(x - .785, lens(x, z) + .012), hypot(x - .855, lens(x, z) + .012)) - .0165, (x, y) => .42 - y]],
  ["lens", [(x, y, z) => smax(abs(lens(x, z)) - .062, abs(x - .79) - .155, .04), (x, y) => .40 - y, (x, y, z) => z + 1.6]],
  ["tail", [...thin((x, y) => y - .775 - .02 * x * x, .0125), x => x - .868, (x, y, z) => 1.96 - z]],
  ["tail", [...thin(x => x - .852, .0125), (x, y) => .60 - y, (x, y) => y - .78, (x, y, z) => 1.96 - z]],
  ["black", [...thin((x, y) => y - .775 - .02 * x * x, .034), x => x - .89, (x, y, z) => 2.0 - z]],
  // Shut lines.
  ["black", [...thin((x, y, z) => door(y, z), .0032), x => .55 - x]],
  ["black", [...thin((x, y, z) => z + 1.02 - .30 * x * x, .0032), x => x - .60, (x, y) => .5 - y]],
  ["black", [...thin((x, y, z) => x - .60 - .05 * (z + 1), .0032), (x, y, z) => z + 1.02 - .30 * x * x, (x, y, z) => -1.86 - z, (x, y) => .45 - y]],
  ["black", [...thin((x, y, z) => z - .93 + .22 * x, .0032), (x, y) => .66 - y]],
  // Exposed carbon, then the livery.
  ["carbon", [(x, y, z) => y - .205 - .02 * z]],
  ["carbon", [(x, y, z) => x - .235 + .07 * (z - .9), (x, y, z) => .945 - .22 * x - z, (x, y) => .5 - y, (x, y, z) => z - 2.02]],
  ["carbon", [(x, y, z) => 2.05 - z, (x, y) => y - .765]],
  ["white", [...thin((x, y, z) => loop(y, z, .628, .047), .0135), x => .6 - x]],
  ["white", [...thin((x, y, z) => loop(y, z, .524, .056), .0135), x => .6 - x]],
  ["white", [...thin((x, y, z) => swoosh(y, z), .010), x => .56 - x, (x, y) => y - .80]],
  ["dark", [(x, y, z) => -swoosh(y, z), x => .56 - x, (x, y) => y - .80, (x, y, z) => -1.0 - z]],
  ["white", [x => .105 - x, x => x - .150, (x, y) => .35 - y, (x, y, z) => z + .2]],
  ["white", [x => .105 - x, x => x - .150, (x, y) => 1.02 - y]],
];

function sculpt(body, h) {
  const nx = Math.ceil(1.10 / h) + 2, ny = Math.ceil(1.24 / h) + 2, nz = Math.ceil(4.86 / h) + 2;
  const y0 = .035, z0 = -2.45, field = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
  const n = 6, reach = h * n * .5 * sqrt(3) * 1.35 + h;
  for (let k = 0; k < nz; k += n) for (let j = 0; j < ny; j += n) for (let i = 0; i < nx; i += n) {
    const mid = body((i + n / 2 - .5) * h, y0 + (j + n / 2) * h, z0 + (k + n / 2) * h), far = abs(mid) > reach;
    for (let c = k; c < min(nz, k + n); c++) for (let b = j; b < min(ny, j + n); b++) for (let a = i; a < min(nx, i + n); a++)
      field[at(a, b, c)] = far ? mid : body((a - .5) * h, y0 + b * h, z0 + c * h);
  }
  const P = [], N = [], cell = new Int32Array(nx * ny * nz).fill(-1), g = [0, 0, 0], e = h * .22;
  const slope = (x, y, z) => {
    g[0] = body(x + e, y, z) - body(x - e, y, z); g[1] = body(x, y + e, z) - body(x, y - e, z); g[2] = body(x, y, z + e) - body(x, y, z - e);
    return hypot(...g) || 1;
  };
  const v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let q = 0; q < 8; q++) if ((v[q] = field[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]) < 0) mask |= 1 << q;
    if (!mask || mask === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (let q = 0; q < 8; q++) for (let b = 1; b < 8; b <<= 1) {
      const w = q | b;
      if (w === q || (v[q] < 0) === (v[w] < 0)) continue;
      const t = v[q] / (v[q] - v[w]);
      x += (q & 1) + (b === 1 ? t : 0); y += (q >> 1 & 1) + (b === 2 ? t : 0); z += (q >> 2) + (b === 4 ? t : 0); m++;
    }
    x = (i + x / m - .5) * h; y = y0 + (j + y / m) * h; z = z0 + (k + z / m) * h;
    for (let q = 0; q < 3; q++) {
      const l = slope(x, y, z), f = max(-h * .6, min(h * .6, body(x, y, z) * 2 * e / l)) / l;
      x -= g[0] * f; y -= g[1] * f; z -= g[2] * f;
    }
    if (i === 0) x = 0;
    const l = slope(x, y, z);
    if (i === 0) g[0] = 0;
    cell[at(i, j, k)] = P.length / 3;
    P.push(x, y, z);
    N.push(g[0] / l, g[1] / l, g[2] / l);
  }
  const I = [];
  function quad(a, b, c, d, flip) {
    if (min(a, b, c, d) < 0) return;

    // Split along the shorter diagonal to follow the curvature.
    const len = (p, q) => hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2]);
    const r = len(a, c) <= len(b, d) ? [a, b, c, a, c, d] : [b, c, d, b, d, a];
    if (flip) r.reverse();
    I.push(...r);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const f = field[at(i, j, k)] < 0, c = (a, b, d) => cell[at(a, b, d)];
    if ((field[at(i + 1, j, k)] < 0) !== f) quad(c(i, j - 1, k - 1), c(i, j, k - 1), c(i, j, k), c(i, j - 1, k), !f);
    if (!i) continue;
    if ((field[at(i, j + 1, k)] < 0) !== f) quad(c(i - 1, j, k - 1), c(i - 1, j, k), c(i, j, k), c(i, j, k - 1), !f);
    if ((field[at(i, j, k + 1)] < 0) !== f) quad(c(i - 1, j - 1, k), c(i, j - 1, k), c(i, j, k), c(i - 1, j, k), !f);
  }
  return { P, N, I };
}

function cut({ P, N, I }, regions, other) {
  const out = {};
  let open = [];
  for (let i = 0; i < I.length; i += 3) open.push([I[i], I[i + 1], I[i + 2]]);
  for (const [name, planes] of regions) {
    const values = planes.map(() => new Map()), split = planes.map(() => new Map());
    const val = (p, v) => {
      let f = values[p].get(v);
      if (f === undefined) values[p].set(v, f = planes[p](P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) || 1e-9);
      return f;
    };
    const between = (p, a, b) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      let v = split[p].get(key);
      if (v !== undefined) return v;
      let lo = val(p, a), hi = val(p, b), t = lo / (lo - hi);
      const q = [0, 1, 2].map(c => P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * t);
      const m = [0, 1, 2].map(c => N[a * 3 + c] + (N[b * 3 + c] - N[a * 3 + c]) * t), l = hypot(...m) || 1;
      v = P.length / 3;
      P.push(...q); N.push(m[0] / l, m[1] / l, m[2] / l);
      split[p].set(key, v); values[p].set(v, 0);
      return v;
    };
    const rest = [], bin = out[name] ??= [];
    for (const tri of open) {
      let miss = false;
      for (let p = 0; p < planes.length && !miss; p++) miss = val(p, tri[0]) >= 0 && val(p, tri[1]) >= 0 && val(p, tri[2]) >= 0;
      if (miss) { rest.push(tri); continue; }
      let inside = [tri];
      for (let p = 0; p < planes.length; p++) {
        const keep = [];
        for (const t of inside) {
          const s = t.map(v => val(p, v)), neg = s.filter(f => f < 0).length, pos = s.filter(f => f > 0).length;
          if (!pos) keep.push(t);
          else if (!neg) rest.push(t);
          else {
            const poly = [[], []];
            for (let q = 0; q < 3; q++) {
              const a = t[q], b = t[(q + 1) % 3], fa = s[q], fb = s[(q + 1) % 3];
              if (fa <= 0) poly[0].push(a);
              if (fa >= 0) poly[1].push(a);
              if (fa * fb < 0) { const m = between(p, a, b); poly[0].push(m); poly[1].push(m); }
            }
            poly.forEach((l, side) => { for (let q = 2; q < l.length; q++) (side ? rest : keep).push([l[0], l[q - 1], l[q]]); });
          }
        }
        inside = keep;
      }
      bin.push(...inside);
    }
    open = rest;
  }
  out[other] = open;
  delete out.hidden;
  return Object.fromEntries(Object.entries(out).filter(([, list]) => list.length).map(([name, list]) => {
    const map = new Map(), p = [], n = [], ix = [];

    for (const side of [1, -1]) for (const t of list) {
      const [a, b, c] = t, area = (d, e) => (P[b * 3 + d] - P[a * 3 + d]) * (P[c * 3 + e] - P[a * 3 + e]) - (P[b * 3 + e] - P[a * 3 + e]) * (P[c * 3 + d] - P[a * 3 + d]);
      const nx = area(1, 2), ny = area(2, 0), nz = area(0, 1);
      if (nx * nx + ny * ny + nz * nz < 1e-18) continue;
      
      const r = t.map(v => {
        const key = v * 2 + (side < 0 ? 1 : 0);
        let q = map.get(key);
        if (q === undefined) {
          map.set(key, q = p.length / 3);
          p.push(P[v * 3] * side, P[v * 3 + 1], P[v * 3 + 2]);
          n.push(N[v * 3] * side, N[v * 3 + 1], N[v * 3 + 2]);
        }
        return q;
      });
      if (side < 0) r.reverse();
      ix.push(...r);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    geo.setIndex(ix);
    return [name, geo];
  }));
}

// --- Bolted-on parts -------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const plain = geo => { geo.deleteAttribute("uv"); return geo; };
function flat(geo) { const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals(); return indexed(plain(g)); }
function indexed(geo) { if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]); return geo; }
function mirror(geo) {
  const g = geo.clone(), i = g.index.array;
  g.scale(-1, 1, 1);
  for (let q = 0; q < i.length; q += 3) { const t = i[q]; i[q] = i[q + 2]; i[q + 2] = t; }
  return g;
}
// A thin slab between two curves. Used for every aero blade.
function blade(a, b, n, t) {
  const p = [], ix = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, l = a(u), r = b(u);
    for (const [q, s] of [[l, t], [r, t * .5], [r, -t * .5], [l, -t]]) p.push(q[0], q[1] + s / 2, q[2]);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) {
    const q = i * 4 + j, w = i * 4 + (j + 1) % 4;
    ix.push(q, q + 4, w, w, q + 4, w + 4);
  }
  const e = n * 4;
  ix.push(0, 1, 2, 0, 2, 3, e, e + 2, e + 1, e, e + 3, e + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(ix);
  return flat(geo);
}
const plate = (points, depth, bevel = .003) => {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p))), {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 6,
  });
  return indexed(plain(geo));
};
const tube = (points, r, n = 20, m = 7) => plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p))), n, r, m));
const ball = (x, y, z, sx, sy, sz, a = 18, b = 12) => plain(new THREE.SphereGeometry(1, a, b)).scale(sx, sy, sz).translate(x, y, z);
// Profiles are [axial, radius]. The axle runs along x.
const spun = (profile, seg) => plain(new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(r, a)), seg)).rotateZ(-PI / 2);

function fittings(add, fine) {
  const both = (name, geo) => { add(name, geo); add(name, mirror(geo)); };
  // Splitter, with an upturned lip and end fences.
  const edge = [];
  for (let i = 0; i <= 20; i++) { const x = -.985 + i * .0985; edge.push([x, 2.445 - .27 * x * x - .13 * x ** 4]); }
  add("carbon", plate([[-.93, 1.72], ...edge, [.93, 1.72]], .014).rotateX(-PI / 2).translate(0, .072, 0));
  both("carbon", plate([[2.02, .08], [2.20, .08], [2.17, .20], [1.86, .24], [1.80, .08]], .010).rotateY(PI / 2).scale(1, 1, 1).translate(.972, 0, 0));
  for (const x of [.18, .42]) both("carbon", plate([[2.0, .15], [2.33, .15], [2.31, .33], [2.0, .33]], .008, .002).rotateY(PI / 2).translate(x, 0, 0));
  for (const y of [.205, .245, .285]) add("carbon", new THREE.BoxGeometry(1.16, .007, .05).deleteAttribute("uv").translate(0, y, -2.13));
  // Dive planes.
  for (const [y, w, z] of [[.40, .085, -2.02], [.53, .070, -1.90]]) both("carbon", blade(
    u => [.905 + .062 * u, y - .055 + .11 * u * u, z + .31 * u - .06],
    u => [.915 + .062 * u + w * sin(min(1, u * 1.5 + .25) * PI * .5), y - .045 + .13 * u * u, z + .31 * u - .02], 12, .011));
  // Skirts.
  both("carbon", blade(u => [.80, .088, -.98 + 1.92 * u], u => [.955 + .05 * u, .082, -.98 + 1.92 * u], 10, .018));
  both("carbon", plate([[-.93, .08], [-.62, .08], [-.62, .11], [-.93, .23]], .010).rotateY(PI / 2).translate(1.0, 0, 0));
  // Venturi diffuser and strakes.
  add("carbon", blade(u => [-.86, .08 + .27 * u ** 1.5, 1.70 + .58 * u], u => [.86, .08 + .27 * u ** 1.5, 1.70 + .58 * u], 12, .02));
  for (const x of [.16, .37, .58, .79]) both("black", plate([[-1.76, .10], [-2.26, .19], [-2.33, .27], [-2.31, .39], [-2.15, .34], [-1.95, .18]], .009).rotateY(PI / 2).translate(x, 0, 0));
  // Swan-neck wing. The mounts hang the plane from above, so its underside stays clean.
  const foil = [];
  for (let i = 0; i <= 26; i++) {
    const a = i / 26 * 2 * PI, u = .5 + .5 * cos(a), t = .60 * .13 * (.2969 * sqrt(u) - .126 * u - .3516 * u * u + .2843 * u ** 3 - .1015 * u ** 4) * 5;
    foil.push([u, (a < PI ? 1 : -1) * t - .11 * 4 * u * (1 - u)]);
  }
  foil.pop();
  const wing = (chord, z, y, tilt, span) => {
    const p = [], ix = [], m = foil.length, n = 18;
    for (let i = 0; i <= n; i++) {
      const x = (i / n * 2 - 1) * span, c = chord * (1 - .06 * (x / span) ** 2), dip = -.030 * (1 - (x / span) ** 2);
      for (const [u, v] of foil) {
        const a = (u - .5) * c, b = v * c;
        p.push(x, y + dip + b * cos(tilt) + a * sin(tilt), z + a * cos(tilt) - b * sin(tilt));
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const a = i * m + j, b = i * m + (j + 1) % m;
      ix.push(a, a + m, b, b, a + m, b + m);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    return geo;
  };
  add("carbon", wing(.34, 2.12, 1.185, .13, .94));
  add("carbon", wing(.11, 2.325, 1.235, .42, .94));
  both("paint", plate([[-1.90, 1.09], [-2.40, 1.06], [-2.42, 1.30], [-2.30, 1.315], [-1.94, 1.235]], .010).rotateY(PI / 2).translate(.94, 0, 0));
  both("carbon", plate([[-1.66, .84], [-1.90, .84], [-1.93, 1.02], [-1.99, 1.17], [-2.10, 1.205], [-2.16, 1.185], [-2.165, 1.215], [-2.09, 1.255], [-1.95, 1.235], [-1.85, 1.13], [-1.77, .98]], .013).rotateY(PI / 2).translate(.36, 0, 0));
  // Quad titanium exhausts.
  for (const x of [.085, .215]) {
    const pipe = spun([[0, .040], [.20, .040], [.21, .046], [.21, .051], [.19, .053], [0, .050]], fine ? 28 : 12).rotateY(-PI / 2).translate(x, .565, 2.115);
    both("metal", pipe);
    both("black", plain(new THREE.CircleGeometry(.040, 16)).translate(x, .565, 2.15));
  }
  for (let i = -5; i <= 5; i++) add("carbon", new THREE.BoxGeometry(.007, .25, .04).deleteAttribute("uv").translate(i * .135, .55, 2.05));
  add("tail", new THREE.BoxGeometry(.13, .045, .02).deleteAttribute("uv").translate(0, .385, 2.27));
  // Mirrors.
  both("paint", ball(.985, .845, -.50, .095, .050, .060));
  both("metal", plain(new THREE.CircleGeometry(.05, 20)).scale(1.65, .82, 1).translate(.985, .846, -.436));
  both("carbon", tube([[.80, .715, -.50], [.88, .79, -.52], [.96, .825, -.51]], .011, 6, 6));
  add("carbon", tube([[.0, 1.12, .95], [0, 1.23, 1.0]], .006, 3, 5));
  if (!fine) return;
  // Hood pins, tow hooks and a wiper.
  both("metal", ball(.47, .598, -1.86, .018, .010, .018, 10, 6));
  both("accent", plain(new THREE.TorusGeometry(.030, .008, 6, 16)).translate(.52, .155, -2.285));
  add("black", tube([[.05, .755, -.93], [.10, .87, -.735], [.13, .985, -.52]], .008, 10, 5));
  // Cockpit: tub, cage, seat, driver and wheel.
  const tub = plain(new THREE.BoxGeometry(1.16, .32, 1.55)).translate(0, .57, 0);
  tub.index.array.reverse();
  tub.attributes.normal.array.forEach((v, i, a) => { a[i] = -v; });
  add("black", tub);
  add("black", plain(new THREE.PlaneGeometry(1.0, .34)).translate(0, .90, .74));
  // A dark headliner, so the glass never shows sky through the roof.
  const liner = plain(new THREE.PlaneGeometry(.94, 1.12, 8, 12)).rotateX(PI / 2).translate(0, 0, .42), lp = liner.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setY(i, ROOF(lp.getZ(i)) - .018 - .30 * lp.getX(i) ** 2);
  add("black", liner);
  both("white", tube([[.60, .5, .30], [.555, .86, .30], [.44, 1.025, .30], [.2, 1.06, .30], [0, 1.063, .30]], .019, 24));
  both("white", tube([[.60, .55, -.78], [.575, .78, -.55], [.50, .955, -.22], [.44, 1.02, .02], [.42, 1.025, .30]], .017, 24));
  both("white", tube([[.42, 1.02, .30], [.34, .90, .72], [.28, .78, 1.0]], .016, 10));
  add("white", tube([[-.46, 1.0, -.04], [0, 1.045, -.06], [.46, 1.0, -.04]], .015, 14));
  add("white", tube([[-.55, .86, .30], [.42, 1.0, .30]], .014, 4));
  const seat = plate([[-.30, .50], [.06, .46], [.17, .56], [.30, .93], [.25, .99], [.16, .97], [.06, .66], [-.28, .60]], .40, .03).rotateY(-PI / 2).translate(-.10, 0, 0);
  add("dark", seat);
  both("black", plate([[.05, .82], [.24, .80], [.27, .96], [.10, .95]], .03, .012).rotateY(-PI / 2).translate(.155 - .30 + .30, 0, 0));
  add("dark", ball(-.30, .70, -.0, .19, .20, .125));
  both("dark", tube([[.12, .78, .02], [.17, .68, -.16], [.12, .74, -.36]], .042, 8).translate(0, 0, 0).translate(0, 0, 0));
  add("paint", ball(-.30, .955, -.02, .118, .132, .142, 24, 18));
  add("lens", ball(-.30, .962, -.055, .104, .058, .118, 20, 12));
  add("carbon", plate([[.55, .60], [.92, .60], [.86, .725], [.62, .765]], 1.08, .01).rotateY(PI / 2).translate(-.54, 0, 0));
  add("dark", plain(new THREE.TorusGeometry(.125, .014, 8, 26)).rotateX(-.35).translate(-.30, .765, -.45));
  add("drl", plain(new THREE.PlaneGeometry(.15, .07)).rotateX(-.3).translate(-.30, .795, -.575));
}

function wheel(width, fine) {
  const out = {}, add = (name, geo) => (out[name] ??= []).push(geo), w = width / 2, R = RADIUS, seg = fine ? 60 : 28;
  const tread = [];
  if (fine) for (const c of [-.62, -.21, .21, .62]) tread.push([c * w - .008, R], [c * w - .005, R - .009], [c * w + .005, R - .009], [c * w + .008, R]);
  add("tyre", spun([[-w * .80, .238], [-w * .98, .262], [-w * 1.03, .295], [-w * .98, .325], [-w * .86, .341], ...tread, [w * .86, .341], [w * .98, .325], [w * 1.03, .295], [w * .98, .262], [w * .80, .238]], seg));
  // Barrel and lip.
  add("rim", spun([[-w * .84, .244], [-w * .82, .232], [-w * .5, .222], [w * .35, .218], [w * .70, .230], [w * .80, .236], [w * .86, .242], [w * .87, .247], [w * .80, .249]], seg));
  add("accent", spun([[w * 1.012, .280], [w * 1.036, .283], [w * 1.036, .292], [w * 1.024, .295]], seg));
  const spokes = fine ? 10 : 8;
  for (let i = 0; i < spokes; i++) for (const s of [-1, 1]) {
    // Each forged arm splits in two and dishes in toward the hub.
    const p = [], ix = [], n = fine ? 7 : 3;
    for (let q = 0; q <= n; q++) {
      const u = q / n, r = .045 + .188 * u, spread = s * (.006 + .034 * u * u) , half = .0105 - .0025 * u, face = w * (.36 + .50 * u ** 1.7), deep = .042 - .016 * u;
      for (const [a, b] of [[-half, -deep], [-half, -.006], [-half * .45, 0], [half * .45, 0], [half, -.006], [half, -deep]]) p.push(face + b, r, spread + a);
    }
    for (let q = 0; q < n; q++) for (let j = 0; j < 5; j++) { const a = q * 6 + j; ix.push(a, a + 6, a + 1, a + 1, a + 6, a + 7); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    geo.setIndex(ix);
    add("rim", flat(geo).rotateX(i / spokes * 2 * PI));
  }
  add("rim", spun([[w * .10, .062], [w * .40, .060], [w * .46, .050], [w * .47, 0]], fine ? 30 : 14));
  add("accent", flat(new THREE.CylinderGeometry(.030, .034, .034, 6)).rotateZ(-PI / 2).translate(w * .52, 0, 0));
  // Drilled rotor.
  if (fine) {
    const ring = new THREE.Shape().absarc(0, 0, .190, 0, 2 * PI, false);
    ring.holes.push(new THREE.Path().absarc(0, 0, .105, 0, 2 * PI, true));
    for (let i = 0; i < 48; i++) {
      const a = (i + (i % 3) * .25) / 48 * 2 * PI, r = .125 + (i % 3) * .024;
      ring.holes.push(new THREE.Path().absarc(cos(a) * r, sin(a) * r, .0052, 0, 2 * PI, true));
    }
    const face = plain(new THREE.ShapeGeometry(ring, 5)).rotateY(PI / 2).translate(w * .02, 0, 0);
    add("disc", face);
    add("disc", spun([[-w * .02 - .02, .105], [-w * .02 - .02, .190], [w * .02, .190]], 40));
  } else add("disc", spun([[-.02, .19], [0, .19], [0, .10]], 20));
  const still = {};
  const pad = [];
  for (let i = 0; i <= 10; i++) { const a = -.62 + i * .124; pad.push([cos(a) * .212, sin(a) * .212]); }
  for (let i = 10; i >= 0; i--) { const a = -.56 + i * .112; pad.push([cos(a) * .128, sin(a) * .128]); }
  still.accent = [plate(pad, .072, .007).rotateY(PI / 2).translate(-.058, 0, 0)];
  const join = bag => Object.fromEntries(Object.entries(bag).map(([k, list]) => [k, mergeGeometries(list)]));
  return { spin: join(out), still: join(still) };
}

const built = new Map();
export function installCars([low, high]) { built.set(false, low); built.set(true, high); }
// Geometry is shared by every car of one detail level and is never disposed by a run.
export function carGeometry(fine = true) {
  if (built.has(fine)) return built.get(fine);
  const parts = Object.fromEntries(Object.entries(cut(sculpt(body, fine ? .029 : .058), REGIONS, "paint")).map(([k, g]) => [k, [g]]));
  parts.black.push(cut(sculpt((x, y, z) => .003 - cavity(x, y, z), fine ? .045 : .07), [["hidden", [(x, y, z) => -.002 - body(x, y, z)]]], "black").black);
  fittings((name, geo) => (parts[name] ??= []).push(geo), fine);
  const shell = Object.fromEntries(Object.entries(parts).map(([name, list]) => {
    const geo = mergeGeometries(list);
    geo.computeBoundingSphere();
    return [name, geo];
  }));
  const result = { shell, wheels: AXLES.map(a => wheel(a[2], fine)) };
  built.set(fine, result);
  return result;
}

export function carMaterials(accent = meta.accent) {
  const physical = o => new THREE.MeshPhysicalMaterial(o), standard = o => new THREE.MeshStandardMaterial(o);
  const coat = { clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.05 };
  return {
    paint: physical({ color: accent, metalness: .5, roughness: .32, ...coat, envMapIntensity: .72 }),
    dark: physical({ color: 0x0b0e14, metalness: .55, roughness: .34, ...coat }),
    white: physical({ color: 0xe9edf2, metalness: .12, roughness: .34, ...coat }),
    accent: physical({ color: 0xff4a1c, metalness: .35, roughness: .32, clearcoat: .8, clearcoatRoughness: .12 }),
    carbon: physical({ color: 0x0d0e11, metalness: .15, roughness: .55, clearcoat: .22, clearcoatRoughness: .2, envMapIntensity: .3 }),
    black: standard({ color: 0x060709, metalness: .1, roughness: .82 }),
    lens: physical({ color: 0x07090d, metalness: .2, roughness: .12, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.6 }),
    glass: physical({ color: 0x0b1016, metalness: .1, roughness: .04, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.7, transparent: true, opacity: .52, depthWrite: false }),
    drl: standard({ color: 0xf2f8ff, emissive: 0xcfe6ff, emissiveIntensity: 5 }),
    tail: standard({ color: 0x5a0508, emissive: 0xff0214, emissiveIntensity: .8, roughness: .3 }),
    metal: standard({ color: 0x8d8078, metalness: 1, roughness: .34, envMapIntensity: .8 }),
    tyre: standard({ color: 0x101113, metalness: 0, roughness: .72 }),
    rim: physical({ color: 0x3b3f48, metalness: .95, roughness: .26, clearcoat: .6, clearcoatRoughness: .1, envMapIntensity: 1.5 }),
    disc: standard({ color: 0x4c4a49, metalness: .75, roughness: .42, emissive: 0xff4a10, emissiveIntensity: 0 }),
  };
}

// Builds a posable car. userData is left empty so exported models stay clean.
export function buildCar(accent = meta.accent, { fine = true, materials = carMaterials(accent) } = {}) {
  const geo = carGeometry(fine), root = new THREE.Group(), shell = new THREE.Group(), wheels = [];
  root.name = "Apex GT";
  shell.name = "Bodywork";
  root.add(shell);
  const place = (parent, name, g) => {
    const mesh = new THREE.Mesh(g, materials[name]);
    mesh.name = name[0].toUpperCase() + name.slice(1);
    mesh.castShadow = name !== "glass";
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  for (const [name, g] of Object.entries(geo.shell)) place(shell, name, g);
  AXLES.forEach(([x, z], i) => {
    for (const side of [1, -1]) {
      const hub = new THREE.Group(), turn = new THREE.Group();
      hub.name = (i ? "Rear " : "Front ") + (side > 0 ? "right" : "left") + " wheel";
      hub.position.set(x * side, RADIUS, z);
      hub.rotation.y = side > 0 ? 0 : PI;
      for (const [name, g] of Object.entries(geo.wheels[i].spin)) place(turn, name, g);
      for (const [name, g] of Object.entries(geo.wheels[i].still)) place(hub, name, g);
      hub.add(turn);
      root.add(hub);
      wheels.push({ hub, turn, side, front: !i });
    }
  });
  return { root, shell, wheels, materials };
}

export function createAsset(accent = meta.accent) {
  const { root, wheels } = buildCar(accent);
  for (const w of wheels) if (w.front) w.hub.rotation.y -= .22;
  // An export owns its own buffers, so releasing it never breaks a live race.
  const copies = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    if (!copies.has(node.geometry)) copies.set(node.geometry, node.geometry.clone());
    node.geometry = copies.get(node.geometry);
  });
  return root;
}
