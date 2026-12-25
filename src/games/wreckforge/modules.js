// Building members as instanced, multi-material modules. Each is modelled at true
// size around its own centre, so a member can break free without any texture swim.
import * as T from "three";
import { Kit, at, box, drum, lathe, lie, pipe, plate } from "./geo.js";
import { dusk, getAssets, maps, texture, weather } from "./assets.js";
import { BEAM, COLUMN, CRANE_H, DECK_Y, DRUM, PANEL, SILO_H, SILO_LEG, SILO_R, SLAB, STACK_H, TANK } from "./level.js";

const P = Math.PI, YELLOW = 0xd9a11c, RED = 0xa51d12, CREAM = 0xcfc7b2, BLACK = 0x17140f, GREEN = 0x4d6a5c;
export const hash = (a, b = 0, c = 0) => { let n = Math.imul(a + 11, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 3, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

// ---- shared materials -------------------------------------------------------
export function structureMaterials(shared, high = true) {
  const tiled = (set, scale, o, w) => weather(new T.MeshStandardMaterial({ ...maps(set, scale), vertexColors: true, ...o }), shared, { offset: true, ...w });
  const m = {
    concrete: tiled("concrete", .27, { color: 0xf3e9da, roughness: .98 }, { macro: .7, streak: .34, soot: .3 }),
    dirty: tiled("dirty", .3, { color: 0xe9dfcf, roughness: .98 }, { macro: .8, streak: .4, soot: .35 }),
    fracture: tiled("fracture", .5, { color: 0xc9beae, roughness: 1 }, { macro: .6 }),
    brick: tiled("brick", .42, { color: 0xffe9da, roughness: 1 }, { macro: .9, streak: .3, soot: .35, gray: .16 }),
    steel: tiled("steel", .5, { color: 0xd8cfc6, metalness: .55, roughness: .92 }),
    paint: tiled("paint", .5, { color: 0xffffff, metalness: .22, roughness: .95 }),
    sheet: tiled("corrugated", .4, { color: 0xf2ece2, metalness: .5, roughness: .86 }, { macro: .7, streak: .5, soot: .3 }),
    hazard: tiled("hazard", .6, { color: 0xffffff, metalness: .4, roughness: .8 }),
    glass: weather(new T.MeshStandardMaterial({ color: 0x10181b, metalness: .75, roughness: .13, vertexColors: true, envMapIntensity: 1.5 }), shared),
    lit: weather(new T.MeshStandardMaterial({ color: 0x4a2c10, emissive: 0xffa548, emissiveIntensity: 1.7, roughness: .4 }), shared),
  };
  m.paint.normalScale.set(.7, .7);
  if (high) for (const [key, power] of Object.entries({ concrete: .5, dirty: .5, brick: .5, steel: .8, paint: .8, sheet: .7, hazard: .7 })) dusk(m[key], shared, power);
  return m;
}
const SCALE = { concrete: 1, dirty: 1, fracture: 1, brick: 1, steel: 1, paint: 1, sheet: 1, hazard: 1, glass: 1, lit: 1 };

// ---- builders -----------------------------------------------------------------
const flat = 0;
function frameWindow(k, skin, w, h, { glass = "glass", cols = 5, rows = 4, frame = "steel", tint, far = false, seed = 0 } = {}) {
  // Precast surround with a deep reveal, steel mullions and a drip sill.
  const side = .34, top = .46, sill = .82, ow = w - side * 2, oh = h - top - sill, cy = (sill - top) / 2;
  for (const s of [-1, 1]) k.add(skin, box(side, h, .34, .025), at(s * (w - side) / 2, 0, 0), tint);
  k.add(skin, box(ow, top, .3, .02), at(0, (h - top) / 2, -.02), tint);
  k.add(skin, box(ow, sill, .3, .02), at(0, -(h - sill) / 2, -.02), tint);
  if (far) { k.add(glass, box(ow, oh, .04, flat), at(0, cy, -.08)); return; }
  k.add(skin, box(ow + .16, .09, .24, .018), at(0, cy - oh / 2, .15), tint);
  k.add(skin, box(w, .07, .4, .015), at(0, h / 2 - .06, .03), tint);
  // Panes: a few are missing, a few are knocked askew.
  const pw = ow / cols, ph = oh / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const r = hash(i, j, seed);
    if (r < .1) continue;
    k.add(glass, box(pw - .03, ph - .03, .015, flat), at(-ow / 2 + pw * (i + .5), cy - oh / 2 + ph * (j + .5), -.07, (r - .5) * .05, (hash(j, i, seed) - .5) * .06), r > .88 ? 0x8a8f88 : 0xffffff);
  }
  for (let i = 0; i <= cols; i++) k.add(frame, box(i % cols ? .045 : .09, oh, .08, flat), at(-ow / 2 + pw * i, cy, -.05), 0x6b6f68);
  for (let j = 0; j <= rows; j++) k.add(frame, box(ow, j % rows ? .045 : .09, .08, flat), at(0, cy - oh / 2 + ph * j, -.05), 0x6b6f68);
}
const rebar = (k, x, y, z, dir, seed, n = 5, len = .5) => {
  for (let i = 0; i < n; i++) {
    const a = (hash(i, seed) - .5) * .9, b = (hash(seed, i) - .5) * .9, l = len * (.5 + hash(i, i, seed)), dx = (hash(i, 3, seed) - .5) * x[1], dz = (hash(i, 5, seed) - .5) * z[1];
    const p = [x[0] + (dir[0] ? 0 : dx), y[0] + (dir[1] ? 0 : (hash(i, 9, seed) - .5) * y[1]), z[0] + (dir[2] ? 0 : dz)];
    k.rod("steel", p, [p[0] + dir[0] * l + a * .2, p[1] + dir[1] * l + b * .15, p[2] + dir[2] * l + a * .2], .014, 5);
  }
};
const lattice = (k, half, long, name, tint, n, r = .05) => { // Square lattice mast along y.
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.add(name, box(.13, long, .13, .012), at(x * half, 0, z * half), tint);
  const h = long / n;
  for (let i = 0; i < n; i++) {
    const y = -long / 2 + i * h;
    for (const s of [-1, 1]) {
      const f = (i + (s > 0 ? 1 : 0)) % 2 ? 1 : -1;
      k.bar(name, [-half * f, y, s * half], [half * f, y + h, s * half], r, r, flat, tint);
      k.bar(name, [s * half, y, -half * f], [s * half, y + h, half * f], r, r, flat, tint);
      k.add(name, box(half * 2, r * 1.2, r * 1.2, flat), at(0, y, s * half), tint);
      k.add(name, box(r * 1.2, r * 1.2, half * 2, flat), at(s * half, y, 0), tint);
    }
  }
};
// Irregular convex slab fragment.
const shard = (seed, r, sides = 7) => Array.from({ length: sides }, (_, i) => { const a = i / sides * P * 2, q = r * (.72 + hash(i, seed) * .42); return [Math.cos(a) * q, Math.sin(a) * q]; });
const flatShard = (k, name, seed, r, h, m) => k.add(name, plate(shard(seed, r), -h / 2, h / 2, .03), (m ?? at()).clone().multiply(at(0, 0, 0, 0, 0, P / 2)));

const BUILD = {
  // Reinforced concrete ------------------------------------------------------
  cCol(k) { k.add("concrete", box(.72, 3.24, .72, .045)); k.add("concrete", box(.98, .26, .98, .04), at(0, 1.5, 0)); k.add("dirty", box(.76, .12, .76, .02), at(0, -1.52, 0)); },
  cFoot(k) {
    k.add("concrete", box(.78, 3.24, .78, .05)); k.add("concrete", box(1.15, .34, 1.15, .06), at(0, 1.45, 0)); k.add("dirty", box(1.1, .3, 1.1, .05), at(0, -1.5, 0));
    for (let i = 0; i < 5; i++) k.add("paint", box(.8, .19, .8, .012), at(0, -1.18 + i * .19, 0), i % 2 ? 0x2a261e : YELLOW);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.add("steel", box(.09, 1.15, .09, .01), at(x * .37, -.76, z * .37));
  },
  cSlab(k, v) {
    k.add("concrete", box(4.2, .34, 4.2, .03));
    for (const s of [-1, 1]) { k.add("dirty", box(4.2, .34, .42, .025), at(0, -.32, s * 1.9)); k.add("dirty", box(.42, .34, 3.4, .025), at(s * 1.9, -.32, 0)); }
    k.add("steel", box(.24, .2, 4.2, .01), at(.7, -.42, 0)); k.add("sheet", drum(.16, 4.2, 10, .01), lie("z").setPosition(-.7, -.4, 0));
    if (v) { k.add("lit", box(1.3, .05, .16, flat), at(0, -.3, .4)); k.add("lit", box(1.3, .05, .16, flat), at(0, -.3, -1.1)); }
  },
  cPanel(k, v, far) {
    const w = 4.18, h = 3.24;
    if (v === 0 || v === 4) return frameWindow(k, "concrete", w, h, { far, seed: v, glass: v === 4 ? "lit" : "glass" });
    if (v === 1) { // Louvred plant room.
      frameWindow(k, "concrete", w, h, { far: true, glass: "glass" });
      if (!far) for (let i = 0; i < 11; i++) k.add("sheet", box(3.5, .16, .02, flat), at(0, -.72 + i * .175, .02, -.7));
      return;
    }
    // Ribbed blank panel with day joints and lifting sockets.
    k.add("concrete", box(w, h, .24, .03));
    if (far) return;
    for (let i = 0; i < 4; i++) k.add("concrete", box(.3, h - .3, .16, .035), at(-1.5 + i, 0, .16));
    k.add("concrete", box(w, .1, .42, .02), at(0, h / 2 - .1, .03));
    if (v === 3) for (const x of [-1, -.62]) { k.add("steel", drum(.1, h, 10, .01), at(x, 0, .36)); for (const y of [-1, .2, 1.3]) k.add("steel", box(.34, .07, .2, .01), at(x, y, .28)); }
  },
  cCrown(k) { k.add("concrete", box(4.2, .95, .22, .03), at(0, 2.4, -.05)); k.add("concrete", box(4.26, .12, .42, .025), at(0, 2.92, -.05)); for (const x of [-2, 0, 2]) k.rod("steel", [x, 2.9, -.05], [x, 3.75, -.05], .028, 6, YELLOW); for (const y of [3.35, 3.74]) k.add("steel", box(4.2, .04, .04, flat), at(0, y, -.05), YELLOW); },
  cColX(k) {
    k.add("concrete", box(.7, 1.5, .7, .06), at(.02, -.42, 0, 0, .1)); k.add("fracture", box(.62, .5, .6, .16), at(.05, .42, .03, .2, .3, .16)); k.add("fracture", box(.6, .45, .58, .15), at(-.04, -1.2, 0, .12, .5, -.1));
    rebar(k, [0, .5], [.55, 0], [0, .5], [0, 1, 0], 4, 8, 1.1); rebar(k, [0, .5], [-1.3, 0], [0, .5], [0, -1, 0], 9, 7, .7);
  },
  cSlabX(k, v) {
    flatShard(k, "concrete", 3 + v, 1.55, .3); flatShard(k, "fracture", 13 + v, 1.62, .2);
    flatShard(k, "fracture", 23 + v, .8, .3, at(.9, .04, .9, .1, 0, .12));
    for (const [d, x, z] of [[[1, 0, 0], 1.3, 0], [[-1, 0, 0], -1.3, 0], [[0, 0, 1], 0, 1.3]]) rebar(k, [x, 1.8], [0, .12], [z, 1.8], d, 6 + v + x, 7, .95);
  },
  cPanelX(k, v) { // Snapped facade panel, still carrying a piece of frame.
    k.add("concrete", box(1.9, 1.5, .24, .05), at(-.5, .2, 0, 0, 0, .06)); k.add("fracture", box(1.2, .9, .22, .1), at(.8, -.3, .02, 0, .1, -.3)); k.add("fracture", box(.8, .6, .2, .1), at(-.9, -.8, 0, 0, 0, .5));
    rebar(k, [1.2, 0], [0, 1], [0, .1], [1, 0, 0], 3 + v, 6, .7); rebar(k, [0, 1.6], [-1, 0], [0, .1], [0, -1, 0], 5 + v, 5, .6);
  },
  roofPlant(k, v) {
    if (v === 0) {
      k.add("sheet", box(1.9, 1.25, 1.5, .04), at(0, .92, 0)); k.add("steel", box(2.0, .1, 1.6, .02), at(0, .25, 0)); k.add("paint", pipe(.55, .46, .16, 20), at(-.3, 1.6, 0), 0x777a76);
      for (let i = 0; i < 4; i++) k.add("steel", box(.9, .03, .1, flat), at(-.3, 1.58, 0, .3, i * P / 4)); k.add("sheet", box(.6, .5, 2.2, .03), at(.9, .6, .9));
    } else if (v === 1) {
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.bar("steel", [x * 1.05, .1, z * 1.05], [x * .85, 1.7, z * .85], .11);
      for (const s of [-1, 1]) k.bar("steel", [-1 * s, .3, 1], [1 * s, 1.6, .9], .05, .05, flat);
      k.add("sheet", lathe([[0, 1.7], [1.25, 1.7], [1.25, 3.5], [1.32, 3.52], [0, 4.1]], 22)); for (const y of [2.1, 2.7, 3.3]) k.add("steel", pipe(1.28, 1.2, .06, 22), at(0, y, 0));
    } else { k.add("concrete", box(2.6, 1.9, 2.2, .05), at(0, 1.1, 0)); k.add("steel", box(.9, 1.5, .06, .01), at(.4, .95, 1.12), GREEN); k.add("sheet", box(2.8, .1, 2.4, .02), at(0, 2.1, 0)); k.rod("steel", [-1, 2, -.8], [-1, 5.4, -.8], .04); k.add("lit", drum(.09, .16, 8), at(-1, 5.45, -.8)); }
  },
  // Red brick mill --------------------------------------------------------------
  bCol(k) { k.add("brick", box(.68, 3.24, .68, .02)); k.add("concrete", box(.86, .2, .86, .03), at(0, 1.52, 0)); },
  bSlab(k, v) {
    k.add("dirty", box(3.6, .3, 3.6, .02), at(0, .03, 0));
    for (let i = 0; i < 4; i++) k.add("steel", box(.14, .28, 3.6, flat), at(-1.35 + i * .9, -.24, 0));
    if (v) k.add("lit", box(1.1, .05, .14, flat), at(0, -.4, 0));
  },
  bPanel(k, v, far) {
    // Used only without the scanned bays.
    if (v === 1) { k.add("brick", box(3.6, 3.6, .3, .01), at(0, .18, 0)); return; }
    frameWindow(k, "brick", 3.6, 3.6, { far, cols: 4, rows: 4, seed: v + 2, glass: v === 3 ? "lit" : "glass" });
  },
  bPier(k) { k.add("brick", box(.42, 3.6, .3, .015), at(-1.8, .18, .12)); k.add("concrete", box(.5, .12, .38, .015), at(-1.8, 1.9, .12)); k.add("dirty", box(3.6, .16, .3, .02), at(0, 1.92, .02)); },
  bCrown(k) { k.add("dirty", box(3.62, .3, .46, .03), at(0, 2.1, .02)); k.add("brick", box(3.6, .75, .3, .01), at(0, 2.6, -.06)); k.add("concrete", box(3.64, .14, .48, .025), at(0, 3.04, -.03)); for (let i = 0; i < 9; i++) k.add("brick", box(.2, .22, .14, .01), at(-1.6 + i * .4, 1.92, .17)); },
  bPanelX(k, v) {
    k.add("brick", box(1.7, 1.2, .3, .05), at(-.4, .3, 0, 0, 0, .1)); k.add("brick", box(1.0, .8, .3, .05), at(.8, -.3, 0, .1, .1, -.25)); k.add("brick", box(.7, .5, .28, .05), at(-.7, -.7, 0, 0, 0, .4));
    for (let i = 0; i < 12; i++) k.add("brick", box(.24, .08, .12, .01), at((hash(i, v) - .5) * 2.6, (hash(v, i) - .5) * 2, (hash(i, i, v) - .5) * .3, hash(i, 1) * 3, hash(i, 2) * 3));
  },
  bSkylight(k) { k.add("steel", box(2.2, .4, 3, .03), at(0, .35, 0)); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add("glass", box(1.2, .03, .92, flat), at(s * .52, .86, -1 + i, 0, 0, -s * .62)); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.add("steel", box(1.3, .06, .06, flat), at(s * .52, .88, -1.5 + i, 0, 0, -s * .62)); k.add("steel", box(.12, .08, 3.1, flat), at(0, 1.22, 0)); },
  // Steel hall -------------------------------------------------------------------
  sCol(k) { for (const s of [-1, 1]) k.add("steel", box(.42, 3.64, .05, .01), at(0, 0, s * .2)); k.add("steel", box(.05, 3.64, .36, .006)); k.add("steel", box(.62, .06, .62, .012), at(0, -1.79, 0)); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) k.bar("steel", [0, 1.7, s * .2], [0, 1.0, s * .2], .3, .06, .01); },
  sSlab(k, v) {
    k.add("sheet", box(4.2, .08, 4.2, flat), at(0, .14, 0));
    for (let i = 0; i < 4; i++) { const x = -1.8 + i * 1.2; k.add("steel", box(.22, .03, 4.2, flat), at(x, .08, 0)); k.add("steel", box(.03, .3, 4.2, flat), at(x, -.06, 0)); k.add("steel", box(.22, .03, 4.2, flat), at(x, -.2, 0)); }
    for (const s of [-1, 1]) k.add("steel", box(4.2, .42, .06, .01), at(0, -.04, s * 2.05));
    if (v) k.add("lit", drum(.2, .06, 14), at(.6, -.5, 0)), k.rod("steel", [.6, -.5, 0], [.6, 0, 0], .012, 5);
  },
  sPanel(k, v, far) {
    const w = 4.18, h = 3.62;
    if (v === 2 && !far) { for (const s of [-1, 1]) k.bar("steel", [-2 * s, -1.75, 0], [2 * s, 1.75, 0], .1, .08); k.add("steel", box(w, .16, .14, .01), at(0, 0, 0)); return; }
    const low = v === 1 ? 1.5 : h;
    const sheet = (y, tall) => { k.add("sheet", box(w, tall, .04, flat), at(0, y, .1)); if (!far) for (let i = 0; i < 14; i++) k.add("sheet", box(.13, tall, .07, .02), at(-w / 2 + .15 + i * .3, y, .13)); };
    sheet(-h / 2 + low / 2, low);
    if (v === 1) {
      sheet(h / 2 - .3, .6);
      for (let i = 0; i < 5; i++) k.add("glass", box(.76, 1.42, .02, flat), at(-1.65 + i * .825, .47, .08, 0, 0, (hash(i, 4) - .5) * .02));
      if (!far) for (let i = 0; i < 6; i++) k.add("steel", box(.06, 1.5, .08, flat), at(-2.06 + i * .825, .47, .1));
    }
    if (!far) for (const y of [-1.2, 0, 1.4]) k.add("steel", box(w, .14, .08, flat), at(0, y, 0));
  },
  sRoof(k) { for (const s of [-1, 1]) k.add("sheet", box(2.3, .05, 4.24, flat), at(s * 1.05, .95, 0, 0, 0, -s * .36)); for (const z of [-1.9, 0, 1.9]) { for (const s of [-1, 1]) { k.bar("steel", [s * 2.1, .3, z], [0, 1.25, z], .09, .09, flat); k.bar("steel", [s * 1.05, .3, z], [s * 1.05, .8, z], .06, .06, flat); } k.add("steel", box(4.2, .1, .1, flat), at(0, .3, z)); } k.add("sheet", drum(.3, .5, 14), at(0, 1.5, .8)); },
  sPanelX(k, v) { for (let i = 0; i < 5; i++) { k.add("sheet", box(.8, 3.3 - hash(i, v) * .9, .035, flat), at(-1.6 + i * .8, (hash(v, i) - .5) * .4, Math.sin(i * 1.3 + v) * .22, .1 * Math.cos(i), .5 * Math.sin(i * 2 + v))); } k.bar("steel", [-1.9, .9, 0], [1.9, .6, .2], .1); },
  // Chimney -------------------------------------------------------------------------
  stack(k, v) {
    const r = 1.95, h = STACK_H, t = 1.965;
    k.add(v ? "paint" : "brick", lathe([[1.5, -h / 2], [t, -h / 2], [t - .075, h / 2], [1.5, h / 2], [1.5, -h / 2]], 30), at(), v === 1 ? 0xb7382a : v ? 0xe4ddcf : 0xffffff);
    for (const y of [-1.2, .5]) k.add("steel", pipe(r - .01 - y * .02, r - .12, .13, 30, .01), at(0, y, 0));
    for (let i = 0; i < 8; i++) k.add("steel", box(.4, .03, .03, flat), at(0, -1.5 + i * .425, 2.16)); // Ladder rungs.
    for (const s of [-1, 1]) k.add("steel", box(.04, h, .04, flat), at(s * .2, 0, 2.16));
  },
  stackTop(k) { k.add("brick", lathe([[1.9, 1.1], [2.15, 1.2], [2.15, 1.45], [2.3, 1.5], [2.3, 1.75], [1.5, 1.75]], 30)); k.add("steel", pipe(2.75, 1.9, .06, 26, .01), at(0, .9, 0)); for (let i = 0; i < 16; i++) { const a = i / 16 * P * 2; k.rod("steel", [Math.cos(a) * 2.7, .9, Math.sin(a) * 2.7], [Math.cos(a) * 2.7, 1.9, Math.sin(a) * 2.7], .025, 5); } for (const y of [1.45, 1.9]) k.add("steel", pipe(2.73, 2.68, .04, 26, .004), at(0, y, 0)); for (const a of [0, 2.1, 4.2]) k.add("lit", drum(.12, .22, 10), at(Math.cos(a) * 2.5, 2.05, Math.sin(a) * 2.5)); },
  stackX(k) { for (let i = 0; i < 5; i++) { const a = i / 5 * P * 2 + hash(i, 1) * .5; k.add("brick", box(1.5, 1.6 + hash(i, 2) * 1.2, .38, .06), at(Math.sin(a) * 1.4, (hash(i, 4) - .5) * .8, Math.cos(a) * 1.4, 0, a)); } k.add("steel", pipe(1.95, 1.86, .12, 20), at(0, .2, 0)); },
  // Silo battery ---------------------------------------------------------------------
  leg(k) {
    const h = SILO_LEG, a = SILO_R * 1.36 / 2;
    k.add("steel", drum(.24, h, 16, .02)); k.add("concrete", box(.9, .4, .9, .05), at(0, -h / 2 + .15, 0)); k.add("steel", box(.62, .05, .62, .01), at(0, -h / 2 + .4, 0));
    for (let i = 0; i < 4; i++) k.add("paint", drum(.25, .2, 16, .005), at(0, -1.5 + i * .2, 0), i % 2 ? BLACK : YELLOW);
    for (const [x, z] of [[1, 0], [0, 1]]) { k.bar("steel", [0, -1.7, 0], [x * a, 0, z * a], .1, .1, flat); k.bar("steel", [0, 1.9, 0], [x * a, 0, z * a], .1, .1, flat); k.bar("steel", [0, 1.95, 0], [x * a, 1.95, z * a], .2, .24, .01); }
  },
  ring(k, v) {
    const r = SILO_R, h = SILO_H, pts = [], n = 9;
    for (let i = 0; i <= n * 2; i++) pts.push([r - .06 + (i % 2) * .06, -h / 2 + h * i / (n * 2)]);
    k.add("sheet", lathe(pts, 44, true), at(), v === 2 ? 0xffffff : CREAM);
    for (let i = 0; i < 16; i++) { const a = i / 16 * P * 2; k.add("steel", box(.1, h, .1, flat), at(Math.cos(a) * (r + .03), 0, Math.sin(a) * (r + .03), 0, -a)); }
    k.add("steel", pipe(r + .08, r - .1, .12, 44, .01), at(0, -h / 2 + .06, 0));
    if (v === 1) { k.add("paint", lathe([[r + .012, -.75], [r + .012, .75]], 44), at(), RED); }
  },
  hopper(k) { const r = SILO_R, h = SILO_H; k.add("sheet", lathe([[.5, -h / 2 - 1.1], [r, -h / 2 + .9], [r, h / 2]], 44), at(), CREAM); k.add("steel", pipe(r + .16, r - .15, .4, 44, .02), at(0, -h / 2 + 1.0, 0)); k.add("steel", drum(.5, .9, 18, .03), at(0, -h / 2 - 1.4, 0)); for (let i = 0; i < 12; i++) { const a = i / 12 * P * 2; k.add("steel", box(.1, 1.8, .16, flat), at(Math.cos(a) * r, .5, Math.sin(a) * r, 0, -a)); } },
  dome(k) {
    const r = SILO_R, h = SILO_H;
    BUILD.ring(k, 0);
    k.add("sheet", lathe([[r + .15, h / 2], [r + .1, h / 2 + .1], [.7, h / 2 + 1.35], [.7, h / 2 + 1.8], [0, h / 2 + 1.95]], 44), at(), CREAM);
    for (let i = 0; i < 22; i++) { const a = i / 22 * P * 2; k.rod("steel", [Math.cos(a) * r, h / 2, Math.sin(a) * r], [Math.cos(a) * r, h / 2 + 1.05, Math.sin(a) * r], .025, 5, YELLOW); }
    for (const y of [.55, 1.05]) k.add("steel", pipe(r + .03, r - .02, .045, 44, .004), at(0, h / 2 + y, 0), YELLOW);
    k.add("sheet", box(.7, .7, 5.2, .02), at(1.6, h / 2 + 1.4, 0)); k.add("lit", drum(.1, .18, 8), at(0, h / 2 + 2.05, 0));
  },
  // Tower crane --------------------------------------------------------------------------
  mast(k) { lattice(k, .82, CRANE_H, "paint", YELLOW, 2, .075); for (let i = 0; i < 8; i++) k.add("steel", box(.4, .03, .03, flat), at(0, -1.5 + i * .41, .4)); },
  cab(k) {
    k.add("steel", drum(1.25, .4, 26, .04), at(0, -.9, 0)); k.add("paint", box(1.7, 1.3, 1.6, .06), at(0, -.05, 0), YELLOW); k.add("paint", box(1.2, 1.5, 1.3, .06), at(.2, -.3, 1.5), 0xd8d3c4); k.add("glass", box(1.05, .8, .05, .01), at(.2, 0, 2.16)); k.add("glass", box(.05, .8, 1.0, .01), at(.82, 0, 1.5));
    for (const x of [-.6, .6]) for (const z of [-.55, .55]) k.bar("paint", [x, .5, z], [x * .2, 5.2, z * .2], .13, .13, .01, YELLOW); k.add("steel", drum(.24, .5, 14), lie("z").setPosition(0, 5.25, 0)); k.add("lit", drum(.1, .2, 8), at(0, 5.6, 0));
    for (const s of [-1, 1]) for (const z of [-.12, .12]) k.rod("steel", [0, 5.25, z], [s * 14, 1.1, z], .022, 5);
  },
  jib(k) {
    for (const z of [-.62, .62]) k.add("paint", box(3.4, .12, .12, .01), at(0, -.45, z), YELLOW); k.add("paint", box(3.4, .14, .14, .01), at(0, .6, 0), YELLOW);
    for (let i = 0; i < 4; i++) { const x = -1.7 + i * .85, f = i % 2; for (const z of [-.62, .62]) k.bar("paint", [x, f ? .6 : -.45, f ? 0 : z], [x + .85, f ? -.45 : .6, f ? z : 0], .06, .06, flat, YELLOW); k.add("paint", box(.06, .06, 1.24, flat), at(x, -.45, 0), YELLOW); }
    k.add("sheet", box(3.4, .03, .5, flat), at(0, -.42, 0));
  },
  ballast(k) { BUILD.jib(k); for (let i = 0; i < 4; i++) k.add("concrete", box(.62, 2.3, 1.7, .05), at(-1.1 + i * .72, -1.5, 0)); },
  load(k) { for (const x of [-.12, .12]) k.rod("steel", [x, .9, 0], [x, 10.2, 0], .025, 5); k.add("paint", box(.5, .7, .3, .05), at(0, .95, 0), YELLOW); for (const s of [-1, 1]) k.rod("steel", [0, .7, 0], [s * 1.2, -.1, 0], .03, 5); for (let i = 0; i < 3; i++) k.add("steel", pipe(.42, .34, 3.4, 18, .01), lie("x").setPosition(0, -.5 - (i ? .75 : 0), i === 0 ? 0 : i === 1 ? -.45 : .45)); },
  // Girder bridge ------------------------------------------------------------------------
  trestle(k, v) {
    const h = (DECK_Y - .3) / 3, x = v & 1 ? -1 : 1, z = v & 2 ? -1 : 1;
    for (const s of [-1, 1]) k.add("steel", box(.44, h, .06, .01), at(0, 0, s * .2), GREEN); k.add("steel", box(.06, h, .36, .006), at(), GREEN);
    k.bar("steel", [0, -h / 2, 0], [x * 1.5, 0, 0], .12, .1, flat, GREEN); k.bar("steel", [0, h / 2, 0], [x * 1.5, 0, 0], .12, .1, flat, GREEN); k.bar("steel", [0, -h / 2, 0], [0, 0, z * 1.8], .12, .1, flat, GREEN); k.bar("steel", [0, h / 2, 0], [0, 0, z * 1.8], .12, .1, flat, GREEN);
    k.add("steel", box(1.5, .16, .16, .01), at(x * .75, h / 2 - .1, 0), GREEN); k.add("steel", box(.16, .16, 1.8, .01), at(0, h / 2 - .1, z * .9), GREEN); k.add("steel", box(.7, .5, .05, .01), at(x * .2, h / 2 - .25, .23), GREEN);
    if (v & 4) { k.add("concrete", box(1.2, .6, 1.2, .06), at(0, -h / 2 + .2, 0)); for (let i = 0; i < 5; i++) k.add("paint", box(.47, .17, .47, .008), at(0, -h / 2 + .65 + i * .17, 0), i % 2 ? BLACK : YELLOW); }
  },
  girder(k, v, far) {
    const w = 4.3, t = GREEN;
    for (const s of [-1, 1]) {
      const z = s * 2.1;
      k.add("steel", box(w, .3, .3, .015), at(0, 1.2, z), t); k.add("steel", box(w, .4, .34, .015), at(0, -1.15, z), t);
      if (far) { k.bar("steel", [-2.1, -1, z], [2.1, 1.1, z], .2, .16, flat, t); continue; }
      for (let i = 0; i < 3; i++) k.add("steel", box(.18, 2.2, .2, .01), at(-2.05 + i * 2.05, 0, z), t);
      k.bar("steel", [-2.0, 1.1, z], [0, -1, z], .16, .14, .01, t); k.bar("steel", [0, -1, z], [2.0, 1.1, z], .16, .14, .01, t);
      for (const [x, y] of [[0, -1], [-2, 1.05], [2, 1.05]]) { k.add("steel", box(.7, .55, .05, .01), at(x, y, z + s * .13), t); for (let b = 0; b < 6; b++) k.add("steel", drum(.03, .04, 6, .004), lie("z").setPosition(x - .24 + (b % 3) * .24, y - .12 + (b > 2 ? .24 : 0), z + s * .17)); }
      k.add("steel", box(w, .04, .04, flat), at(0, 1.9, z), YELLOW); for (const x of [-1.6, 0, 1.6]) k.add("steel", box(.05, .6, .05, flat), at(x, 1.6, z), YELLOW);
    }
    k.add("sheet", box(w, .08, 4.1, flat), at(0, -.92, 0)); for (let i = 0; i < 4; i++) k.add("steel", box(.18, .34, 4.1, flat), at(-1.6 + i * 1.07, -1.15, 0), t);
    k.add("sheet", drum(.52, w, 18, .01), lie("x").setPosition(0, -.2, -.9)); k.add("steel", drum(.24, w, 12, .01), lie("x").setPosition(0, -.45, .3)); k.add("steel", pipe(.62, .5, .14, 18), lie("x").setPosition(-1.9, -.2, -.9));
  },
  // Fuel -------------------------------------------------------------------------------------
  tank(k) {
    const r = 1.25, l = 5.2;
    k.add("paint", lathe([[0, -l / 2 - .46], [.55, -l / 2 - .4], [.98, -l / 2 - .22], [r, -l / 2], [r, l / 2], [.98, l / 2 + .22], [.55, l / 2 + .4], [0, l / 2 + .46]], 36, true), lie("z"), RED);
    for (const z of [-1.9, 1.9]) { k.add("steel", box(2.2, .9, .4, .04), at(0, -1.25, z)); k.add("paint", pipe(r + .03, r - .02, .22, 36, .008), lie("z").setPosition(0, 0, z), 0xe8e0d0); }
    for (let i = 0; i < 12; i++) k.add("paint", box(.2, .24, .02, flat), at(-1.1 + i * .2, 0, 0).premultiply(at(0, 0, 0, 0, 0, 0)).setPosition(i < 6 ? -r - .004 : r + .004, -.1, -1.0 + (i % 6) * .4).multiply(at(0, 0, 0, 0, P / 2)), i % 2 ? BLACK : YELLOW);
    k.add("steel", drum(.36, .3, 20, .03), at(0, 1.3, 0)); k.add("steel", drum(.44, .06, 20, .01), at(0, 1.46, 0)); k.add("paint", pipe(.2, .15, .05, 16), at(0, 1.62, 0), YELLOW); k.rod("steel", [0, 1.4, 0], [0, 1.64, 0], .03);
    for (const z of [-1.2, 1.2]) { k.rod("steel", [.0, 1.2, z], [0, 1.7, z], .06, 10); k.rod("steel", [0, 1.7, z], [1.1, 1.7, z], .06, 10); k.rod("steel", [1.1, 1.7, z], [1.42, -1.5, z], .06, 10); }
    for (const s of [-1, 1]) { k.rod("steel", [s * .5, 1.18, -2.2], [s * .5, 2.1, -2.2], .022, 5); k.rod("steel", [s * .5, 1.18, 2.2], [s * .5, 2.1, 2.2], .022, 5); k.rod("steel", [s * .5, 2.1, -2.2], [s * .5, 2.1, 2.2], .022, 5); }
    k.add("concrete", box(3.0, .35, 6.4, .05), at(0, -1.62, 0));
  },
  drum(k) { k.add("paint", lathe([[0, -.6], [.36, -.6], [.38, -.57], [.38, -.22], [.4, -.2], [.38, -.18], [.38, .18], [.4, .2], [.38, .22], [.38, .57], [.36, .6], [.34, .56], [0, .56]], 22), at(), RED); },
  barrier(k) { k.add("dirty", plate([[-.42, -.56], [.42, -.56], [.42, -.42], [.2, -.2], [.13, .56], [-.13, .56], [-.2, -.2], [-.42, -.42]], -1.05, 1.05, .02)); k.add("paint", box(1.9, .16, .31, .01), at(0, .32, 0), YELLOW); },
};

// Scanned parts swapped in when the prop pack is present: [prop, scale xyz, offset].
const SCANS = {
  bPanel0: ["bay_window", [1.2, 1.2, 1.2], [1.8, -1.62, .1]], bPanel1: ["bay_wall", [1.2, 1.2, 1.2], [1.8, -1.62, .1]],
  bPanel2: ["bay_tall", [1.2, 1.2, 1.2], [1.8, -1.62, .1]], bPanel3: ["bay_door", [1.2, 1.2, 1.2], [1.8, -1.62, .1]],
  drum0: ["barrel", [1.36, 1.36, 1.36], [0, -.6, 0]], barrier0: ["barrier", [1.34, 1.01, 1.5], [0, -.56, .1]],
};
const FAR = new Set(["cPanel", "bPanel", "sPanel", "girder"]);

export function createModules(shared, materials) {
  const made = new Map(), extra = new Map(), props = getAssets()?.props ?? {};
  const scanned = (source) => {
    if (!extra.has(source)) {
      const m = source.clone();
      for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap"]) if (m[key]) { m[key] = m[key].clone(); m[key].needsUpdate = true; }
      if (/glass/i.test(source.name)) { m.color.set(0x10181b); m.metalness = .75; m.roughness = .13; m.envMapIntensity = 1.5; }
      if (/brick/i.test(source.name)) m.color.set(0xffd9c2);
      extra.set(source, weather(m, shared, { soot: .2 }));
    }
    return extra.get(source);
  };
  // key: builder name + variant digit, optionally ending in "~" for the distant version.
  function get(key) {
    if (made.has(key)) return made.get(key);
    const far = key.endsWith("~"), id = far ? key.slice(0, -1) : key, name = id.slice(0, -1), v = +id.at(-1);
    const parts = [], scan = SCANS[id], source = scan && !(far && name === "bPanel") && props[scan[0]];
    if (source) {
      const m = new T.Matrix4().compose(new T.Vector3(...scan[2]), new T.Quaternion(), new T.Vector3(...scan[1]));
      for (const p of source) parts.push({ geometry: p.geometry.clone().applyMatrix4(m), material: scanned(p.material), far });
    } else {
      const k = new Kit();
      BUILD[name](k, v, far);
      for (const b of k.bins.values()) b.tint = true;
      for (const part of k.bins.keys()) parts.push({ geometry: k.geometry(part, SCALE[part]), material: materials[part], far });
    }
    made.set(key, parts);
    return parts;
  }
  return { get, dispose() { for (const parts of made.values()) for (const p of parts) p.geometry.dispose(); for (const m of extra.values()) { for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap"]) m[key]?.dispose(); m.dispose(); } } };
}

// Which modules draw a member, and how they are turned in its local frame.
// Returns [[key, yaw, scaleX, scaleY, scaleZ]...] for intact and broken states.
export function dress(n, s) {
  const { type, gi = 0, gk = 0, storey: j, side, part } = n, r = hash(n.s, gi * 7 + gk, j), top = j === s.s - 1;
  const yaw = [0, P, P / 2, -P / 2][side];
  const whole = [], broken = [], add = (key, y = 0, x = 1, h = 1, z = x) => whole.push([key, y, x, h, z]);
  const skin = s.skin;
  if (s.kind === "frame") {
    const c = skin === "concrete" ? "c" : skin === "brick" ? "b" : "s";
    if (type === COLUMN) { add(c === "c" && !j ? "cFoot0" : c + "Col0"); broken.push([c === "s" ? "sCol0" : c === "b" ? "bPanelX1" : "cColX0", r * 6, c === "b" ? .6 : 1, 1, c === "b" ? .8 : 1]); }
    else if (type === SLAB) {
      add(c + "Slab" + (r > .72 ? 1 : 0));
      broken.push([c === "s" ? "sSlab0" : "cSlabX" + Math.floor(r * 3), r * 6]);
      if (top) {
        if (c === "s") add("sRoof0");
        else if (c === "b") { if (r > .45) add("bSkylight0"); }
        else if (r > .55) add("roofPlant" + Math.floor(r * 97) % 3, Math.floor(r * 40) * P / 2);
      }
    } else {
      const strip = hash(n.s, (side < 2 ? gi : gk) + side * 9), q = hash(n.s * 3 + j, gi * 5 + gk * 3, side);
      let v;
      if (c === "c") v = strip > .74 ? 2 + (strip > .88) : j % 4 === 3 ? 1 : q > .9 ? 4 : 0;
      else if (c === "b") v = !j && q > .66 ? 3 : strip > .8 ? 1 : strip > .36 ? 0 : 2;
      else v = q > .93 ? 2 : j === 1 || strip > .6 ? 1 : 0;
      add(c + "Panel" + v, yaw);
      if (c === "b") add("bPier0", yaw);
      if (top && c !== "s") add(c + "Crown0", yaw);
      broken.push([c + "PanelX" + Math.floor(q * 3), yaw]);
    }
  } else if (part === "stack") {
    const f = 1 - .0385 * j;
    add("stack" + (j >= s.s - 4 ? 1 + (j % 2) : 0), P, f, 1, f); if (top) add("stackTop0", 0, f, 1, f);
    broken.push(["stackX0", r * 6, f]);
  } else if (part === "leg") { add("leg0", [0, P / 2, -P / 2, P][gi * 2 + gk]); }
  else if (part === "ring") add("ring" + (j === 3 ? 1 : 0), r * 6);
  else if (part === "hopper") add("hopper0"); else if (part === "dome") add("dome0", r * 6);
  else if (part === "mast") add("mast0"); else if (part === "cab") add("cab0", s.x < 0 ? 0 : P);
  else if (part === "jib") add("jib0"); else if (part === "ballast") add("ballast0"); else if (part === "load") add("load0", r * 2);
  else if (part === "trestle") add("trestle" + ((gi % 2) + gk * 2 + (j ? 0 : 4)));
  else if (part === "girder") add("girder0"); else if (part === "tank") add("tank0"); else if (type === DRUM) add("drum0", r * 6);
  else add("barrier0");
  return { whole, broken: broken.length ? broken : whole };
}
export const hasFar = (key) => FAR.has(key.slice(0, -1));
export { BEAM, TANK, PANEL };
