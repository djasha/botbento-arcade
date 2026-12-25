// Everything that grows. Crowns, bushes and ivy are shaped here, so the online
// game and the offline file show the same leaves. A Meadow bakes every plant of
// a chapter into cells that share one buffer, one material and one draw call.
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { kit } from "./assets.js";
import { gather } from "./batches.js";
import { random, srgb } from "./masonry.js";
import { REACH, TONE } from "./shaders.js";

const { sin, cos, min, max, sqrt, round, PI } = Math, TAU = PI * 2;
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const linear = hex => srgb(hex).map(lin);

// A sprig: positions, normals, linear colours, and per vertex how bright it
// glows, how far the wind moves it, its height above the root for passing feet,
// and how much it shades like one soft volume instead of a single leaf.
const sprig = () => ({ pos: [], nor: [], col: [], ext: [], idx: [] });
function put(g, p, n, c, glow = 0, sway = 0, foot = 0, soft = 0) {
  const l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
  g.pos.push(...p); g.nor.push(n[0] / l, n[1] / l, n[2] / l); g.col.push(...c); g.ext.push(glow, sway, foot, soft);
  return g.pos.length / 3 - 1;
}

const SHADE = linear("#4f8a34"), LIGHT = linear("#c4e27a");
/**
 * A cloud of leaves about one unit across: overlapping lobes with smooth
 * normals, and small folded leaves that break up the outline.
 */
function puff(seed, detail, leaves, lo, hi) {
  const g = sprig(), r = random(seed), lobes = [[0, -.05, 0, .66]];
  for (const [n, y, q, size] of [[6, -.16, .5, .4], [4, .3, .36, .4], [1, .55, .05, .38]]) for (let i = 0; i < n; i++) { const a = (i + y) / n * TAU + r(-.3, .3), k = q * r(.85, 1.15); lobes.push([sin(a) * k, y + r(-.1, .1), cos(a) * k, size * r(.85, 1.2)]); }
  const radius = (x, y, z) => { // where a ray from the middle leaves the last lobe
    let far = 0;
    for (const [a, b, c, q] of lobes) { const along = x * a + y * b + z * c, h = along * along - a * a - b * b - c * c + q * q; if (h > 0) far = max(far, along + sqrt(h)); }
    return far;
  };
  const place = (x, y, z, k) => [x * k, y * k * (y < 0 ? .72 : 1), z * k];
  const color = (y, k) => mix(SHADE, LIGHT, max(0, min(1, .46 + y * .42 + (k - .82) * 1.5)));
  let ball = new THREE.IcosahedronGeometry(1, detail);
  ball.deleteAttribute("uv"); ball.deleteAttribute("normal"); ball = mergeVertices(ball);
  const dir = ball.attributes.position, shape = ball.clone();
  for (let i = 0; i < dir.count; i++) shape.attributes.position.setXYZ(i, ...place(dir.getX(i), dir.getY(i), dir.getZ(i), radius(dir.getX(i), dir.getY(i), dir.getZ(i))));
  shape.computeVertexNormals();
  const p = shape.attributes.position, n = shape.attributes.normal;
  for (let i = 0; i < dir.count; i++) {
    const x = dir.getX(i), y = dir.getY(i), z = dir.getZ(i);
    put(g, [p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i) + x * .7, n.getY(i) + y * .7, n.getZ(i) + z * .7], color(y, radius(x, y, z)), 0, .22, 0, 1);
  }
  g.idx.push(...ball.index.array);
  const d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < leaves; i++) {
    // Even spacing over the ball, with a little scatter.
    const y = 1 - (i + .5) / leaves * 1.8, a = i * 2.39996 + r(-.4, .4), q = sqrt(1 - y * y);
    d.set(sin(a) * q, y, cos(a) * q); side.set(r(-1, 1), r(-1, 1), r(-1, 1)).cross(d).normalize(); up.crossVectors(side, d).addScaledVector(d, r(.3, 1.1)).normalize();
    const k = radius(d.x, d.y, d.z), m = place(d.x, d.y, d.z, k * r(.88, 1)), s = r(lo, hi), c = mix(color(d.y, k), r() < .35 ? SHADE : LIGHT, r(0, .42)), at = g.pos.length / 3;
    for (const [u, w, f] of [[-.9, 0, 0], [0, .42, .08], [1.15, 0, -.18], [0, -.42, .08]]) put(g, [0, 1, 2].map(j => m[j] + up.getComponent(j) * u * s + side.getComponent(j) * w * s + d.getComponent(j) * f * s), [d.x, d.y, d.z], c, 0, .3, 0, .8);
    g.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  ball.dispose(); shape.dispose();
  return g;
}

const VINE = linear("#5d6b35"), OLD = linear("#3f7a35"), YOUNG = linear("#a6d25c"), PETALS = ["#fff0c2", "#c9fff0", "#ffd9ec"].map(linear), HEART = linear("#ffd36a");
// Half a lobed ivy leaf: across, down, forward. The other half mirrors it.
const LOBES = [[.34, .1, .1], [.6, .34, .02], [.3, .62, .1]];
/**
 * One trailing stem of ivy, `len` units long, hanging from the origin and
 * facing +z: a leafy knot at the lip, then leaves that shrink towards the tip
 * and a few small blossoms that glow.
 */
export function ivy(r, len, tint = [1, 1, 1]) {
  const g = sprig(), wave = r(0, TAU), bow = r(.04, .12), lean = r(-.1, .1) * len;
  const stem = t => [sin(wave + t * len * 2.1) * bow * t + lean * t * t, -t * len, .05 + .05 * sin(wave * 2 + t * len * 1.7) - .03 * t];
  const sway = t => .42 * t * len, steps = max(3, round(len * 2.4)), dye = c => c.map((v, i) => v * tint[i]);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, [x, y, z] = stem(t), w = .017 * (1 - t * .75);
    const a = put(g, [x - w, y, z], [-.5, 0, 1], VINE, 0, sway(t)); put(g, [x + w, y, z], [.5, 0, 1], VINE, 0, sway(t));
    if (i) g.idx.push(a - 2, a, a - 1, a - 1, a, a + 1);
  }
  function leaf(t, dx, dy, dz, size, turn, color) {
    const [x, y, z] = stem(t), ca = cos(turn), sa = sin(turn), at = g.pos.length / 3, s = sway(t);
    const point = (u, v, f) => [x + dx + (u * ca + v * sa) * size, y + dy + (u * sa - v * ca) * size, z + dz + f * size];
    put(g, point(0, 0, 0), [0, .5, 1], color.map(v => v * .8), 0, s);
    put(g, point(0, 1, -.12), [0, .1, 1], color, 0, s);
    for (const k of [-1, 1]) {
      LOBES.forEach(([u, v, f], i) => put(g, point(u * k, v, f), [k * .55, .45 - i * .12, 1], color.map(c => c * (1.12 - i * .08)), 0, s));
      const b = at + (k < 0 ? 2 : 5), fan = [[at, b, b + 1], [at, b + 1, b + 2], [at, b + 2, at + 1]];
      for (const [p, q, w] of fan) g.idx.push(...(k < 0 ? [p, q, w] : [p, w, q]));
    }
  }
  const knot = round(4 + len * .8);
  for (let i = 0; i < knot; i++) leaf(r(0, .12), r(-.2, .2), r(-.02, .14), r(.02, .16), r(.17, .25), r(-.7, .7), dye(mix(OLD, YOUNG, r(.05, .55))));
  const count = round(len * 8);
  for (let i = 0; i < count; i++) {
    const t = (i + .6) / count, a = i * 2.4 + wave, size = (.205 - .125 * t) * r(.82, 1.18);
    leaf(t, sin(a) * .075 * (1 - t * .5), r(-.03, .03), .02 + .05 * max(0, cos(a)), size, sin(a) * .75 + r(-.25, .25), dye(mix(OLD, YOUNG, max(0, min(1, .22 + t * .6 + r(-.2, .2))))));
  }
  const blooms = round(len * .5 + r(0, .9));
  for (let i = 0; i < blooms; i++) {
    const t = min(.97, (i + r(.35, .9)) / blooms), [x, y, z] = stem(t), color = PETALS[Math.floor(r(0, 2.99))], size = r(.038, .056), a = r(0, TAU), at = g.pos.length / 3, dx = r(-.07, .07), s = sway(t);
    put(g, [x + dx, y, z + .15], [0, .2, 1], HEART, 1, s);
    for (let k = 0; k < 10; k++) { const q = a + k / 10 * TAU, w = size * (k % 2 ? .62 : 1); put(g, [x + dx + sin(q) * w, y + cos(q) * w, z + .13 + (k % 2 ? 0 : .02)], [sin(q) * .3, .2, 1], color, k % 2 ? .5 : .3, s); g.idx.push(at, at + 1 + (k + 1) % 10, at + 1 + k); }
  }
  return g;
}

/** Grass, reeds and ferns come from the kit. Its painted colours are sRGB. */
function blade(name) {
  const p = kit()[name], g = sprig();
  for (let i = 0; i < p.pos.length; i += 3) { const h = p.pos[i + 1]; put(g, [p.pos[i], h, p.pos[i + 2]], [p.nor[i], p.nor[i + 1], p.nor[i + 2]], [lin(p.col[i]), lin(p.col[i + 1]), lin(p.col[i + 2])], 0, h * h * 1.3, max(0, h)); }
  g.idx.push(...p.index);
  return g;
}
// How far off each kind is still worth drawing, its shapes, and lighter shapes
// for a patch whose middle is more than SWAP away.
const SWAP = 19, KINDS = {
  tuft: [25, () => [blade("tuft")]], reed: [25, () => [blade("reed")]], fern: [25, () => [blade("fern")]],
  leafball: [40, () => [5, 17, 29].map(s => puff(s, 2, 54, .14, .24)), () => [5, 17, 29].map(s => puff(s, 1, 26, .18, .29))], leaffar: [150, () => [6, 18, 31].map(s => puff(s, 1, 20, .21, .33))],
};
const VINES = 32;

const phase = t => t - Math.floor(t);
const v = new THREE.Vector3(), nm = new THREE.Matrix3(), WHITE = new THREE.Color(1, 1, 1);
export class Meadow {
  constructor() { this.cells = new Map(); this.nests = new Map(); this.shapes = {}; this.sown = 0; }
  /** One plant of a kind. Give a parent to let it ride on something that moves. */
  sow(kind, matrix, color, parent) {
    const [range, make, light] = KINDS[kind], { full, thin } = this.shapes[kind] ??= { full: make(), thin: light?.() };
    const i = this.sown++ % full.length, dye = color ?? WHITE, swaps = thin && !parent;
    this.grow(full[i], range, matrix, dye, parent, swaps ? 1 : 0);
    if (swaps) this.grow(thin[i], range, matrix, dye, parent, 2);
  }
  trail(sprig, matrix, color) { this.grow(sprig, VINES, matrix, color); }
  grow(g, range, matrix, color, parent, level = 0) {
    const { elements: e } = matrix, home = parent ? this.nests : this.cells, row = round(e[14] / 7), file = round(e[12] / 11), key = parent ?? [range, row, file, level].join();
    let c = home.get(key);
    if (!c) home.set(key, c = { range, parent, level, x: file * 11, z: row * 7, depth: parent ? -1e3 : row, pos: [], nor: [], tone: [], leaf: [], idx: [] });
    const base = c.pos.length / 3, tall = sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), dye = [color.r, color.g, color.b];
    nm.getNormalMatrix(matrix);
    for (let i = 0, k = 0; i < g.pos.length; i += 3, k += 4) {
      v.fromArray(g.pos, i).applyMatrix4(matrix); c.pos.push(v.x, v.y, v.z);
      v.fromArray(g.nor, i).applyMatrix3(nm).normalize(); c.nor.push(v.x * 127, v.y * 127, v.z * 127, 0);
      for (let j = 0; j < 3; j++) c.tone.push(min(255, sqrt(g.col[i + j] * dye[j] / TONE) * 255));
      c.tone.push(g.ext[k] * 255);
      c.leaf.push(min(255, g.ext[k + 1] / REACH * 255), min(255, g.ext[k + 2] * tall / REACH * 255), g.ext[k + 3] * 255, phase((e[12] + e[14]) * .37 + (g.pos[i] + g.pos[i + 2]) * 6 / TAU) * 255);
    }
    const turned = matrix.determinant() < 0;
    for (let i = 0; i < g.idx.length; i += 3) c.idx.push(base + g.idx[i], base + g.idx[i + (turned ? 2 : 1)], base + g.idx[i + (turned ? 1 : 2)]);
  }
  /** Front to back, so near leaves hide the far ones before they are shaded. */
  bake(root, material) {
    const items = [...this.cells.values(), ...this.nests.values()].sort((a, b) => b.depth - a.depth).map(c => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute("normal", new THREE.Int8BufferAttribute(c.nor, 4, true));
      g.setAttribute("tone", new THREE.Uint8BufferAttribute(c.tone, 4, true)); g.setAttribute("leaf", new THREE.Uint8BufferAttribute(c.leaf, 4, true));
      g.setIndex(c.idx); g.computeBoundingSphere(); g.boundingSphere.radius += .4;
      const close = eye => (eye.x - c.x) ** 2 + (eye.z - c.z) ** 2 < SWAP * SWAP;
      return { geometry: g, source: c.parent, reach: c.range, near: c.level && (c.level === 1 ? close : eye => !close(eye)) };
    });
    this.cells.clear(); this.nests.clear();
    return items.length ? gather(root, "Foliage", material, items) : null;
  }
}
