// The six cyberpunk operators as geometry. Heights and radii are in metres in
// the shared bind pose: arms out along X, face towards +Z.
import { Model, column, level, track, chart, area, tile, swatch, spine, onHead, onSkirt, onArm, onLeg, step, mix, clamp, fbm, PI, TAU, HEAD, BODY, AREA } from "./kit.mjs";
const { sin, cos, abs, max, min } = Math;

const TORSO = [[.903, .153, .122, -.025], [.928, .178, .134, -.025], [.985, .186, .142, -.019], [1.06, .175, .134, -.013], [1.13, .165, .13, -.011], [1.21, .17, .138, -.013], [1.3, .19, .153, -.02], [1.385, .213, .149, -.032], [1.447, .214, .122, -.043], [1.487, .14, .1, -.043], [1.512, .085, .081, -.033]];
const ARM = [[.097, .045], [.165, .077], [.219, .089], [.29, .08], [.356, .072], [.433, .07], [.498, .072], [.562, .064], [.634, .057], [.667, .045]];
const LEG = [[.102, .054, -.045], [.142, .066, -.041], [.215, .061, -.032], [.369, .064, -.017], [.48, .072, .009], [.528, .073, .018], [.607, .079, .009], [.745, .09, -.003], [.835, .095, -.016], [.93, .082, -.03]];
const SHOE = [[.001, .055, .142, .024], [.019, .062, .148, .022], [.041, .062, .146, .022], [.059, .058, .14, .023], [.076, .057, .132, .016], [.093, .055, .099, -.003], [.132, .053, .073, -.026], [.16, .047, .062, -.031], [.19, .042, .055, -.033]];

// Chart coordinates follow the body, so armour picks up the paint beneath it.
export const uvTorso = (u, t, [, y]) => area(BODY, "torso")(u, (y - .9) / .62);
export const uvSkirt = (u, t, [, y]) => area(BODY, "skirt")(u, (y - .4) / .55);
export const uvArm = s => (u, t, [x]) => area(BODY, s > 0 ? "left" : "right")((abs(x) - .097) / .57, u);
export const uvLeg = s => (u, t, [, y]) => area(BODY, "leg")((y - .1) / .83, s > 0 ? u : 1 - u);
export const uvShell = (u, t, [, y]) => area(HEAD, "shell")(u, (y - 1.48) / .36);
export const uvCollar = area(HEAD, "collar");
/** Part of the detailed front chart, as fractions of it from the top left. */
export const front = (x0, y0, x1, y1) => { const [a, b, c, d] = AREA.front; return chart(HEAD, mix(a, c, x0), mix(b, d, y0), mix(a, c, x1), mix(b, d, y1)); };
const VISOR = front(0, 0, 1, .5), MASK = front(0, .5, 1, 1);
/** Kade keeps a photographed face, so the gear uses the free corner of that chart. */
export const FREE = { mask: [.37, .72, 1, .86], hair: [.37, .865, .8, .94], ear: [.81, .865, 1, .94], rib: [.37, .945, 1, 1] };
const KADE = Object.fromEntries(Object.entries(FREE).map(([k, r]) => [k, chart(HEAD, ...r)]));
const spread = (uv, a0, a1) => (u, t, p) => uv(mix(a0, a1, u) / TAU + .5, t, p);

function suit(m, { slim = 1, waist = 0, puff = 0, limb = 0, thigh = 0, folds = .0034, sleeve = .006, square = 1, warp } = {}) {
  const rows = TORSO.map(([y, x, z, c]) => { const k = slim * (1 - waist * Math.exp(-(((y - 1.1) / .085) ** 2))); return [y, x * k, z * k, c]; }), torso = column(rows, { square, folds, warp }), base = column(rows);
  const T = y => level(base, y), S = (a, t, off = 0) => torso(a, t, off + puff);
  const arms = {}, legs = {}, chest = (x, y) => spine(y);
  m.grid(46, 25, (u, t) => S((u - .5) * TAU, t), chest, uvTorso, { out: q => [q[0], 0, q[2] + .02] });
  m.grid(24, 5, (u, t) => { const a = (u - .5) * TAU, k = min(1, .3 + t * 1.9) ** .7; return [.166 * slim * k * sin(a), mix(.79, .965, t), -.019 + .12 * k * cos(a)]; }, 0, (u, t) => area(BODY, "leg")(.9 + .1 * t, u), { out: q => [q[0], 0, q[2]] });
  for (const s of [1, -1]) {
    const row = track(ARM), fold = (a, x) => sleeve * (.8 * sin(76 * x + 2 * cos(3 * a + 9 * x)) + .5 * cos(121 * x + 3 * a)) * step(.12, .2, x) * step(.66, .6, x);
    const A = (a, t, off = 0) => { const [x, r] = row(t), k = r + limb + off + fold(a, x); return [s * x, 1.442 + cos(a) * k, -.065 + sin(a) * k * 1.08]; };
    const at = x => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const c = (lo + hi) / 2; if (row(c)[0] < x) lo = c; else hi = c; } return lo; };
    arms[s] = { S: A, at, bone: onArm(s), uv: uvArm(s) };
    m.grid(18, 28, (u, t) => A((u - .5) * TAU, t), arms[s].bone, arms[s].uv, { out: q => [0, q[1] - 1.442, q[2] + .065] });
    const wrist = track([[.623, .05], [.65, .047], [.69, .036], [.723, .035], [.755, .028]]);
    m.grid(14, 4, (u, t) => { const a = u * TAU, [x, r] = wrist(t); return [s * x, 1.44 + r * cos(a), -.068 + r * sin(a)]; }, s > 0 ? 8 : 16, swatch(1), { out: q => [0, q[1] - 1.44, q[2] + .068] });

    const lrow = track(LEG), L = (a, t, off = 0) => { const [y, r, z] = lrow(t), k = r + thigh + off + sleeve * .7 * (sin(38 * y * 2 + 2 * a) + .8 * sin(29 * y * 2 + 2 * cos(3 * a + 5 * y))) * step(.94, .8, y); return [.089 * s + k * sin(a), y, z + 1.19 * k * cos(a)]; };
    const LT = y => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const c = (lo + hi) / 2; if (lrow(c)[0] < y) lo = c; else hi = c; } return lo; };
    legs[s] = { S: L, at: LT, bone: onLeg(s), uv: uvLeg(s) };
    m.grid(18, 26, (u, t) => L((u - .5) * TAU, t), legs[s].bone, legs[s].uv, { out: q => [q[0] - .089 * s, 0, q[2]] });
    const shoe = track(SHOE), foot = s > 0 ? 12 : 20, round = v => Math.sign(v) * abs(v) ** .7;
    const F = (u, t, off = 0) => { const a = u * TAU, [h, w, d, z] = shoe(t); return [s * .089 + (w + off) * round(sin(a)), h, z + (d + off) * round(cos(a))]; };
    for (const [a, b, k, n] of [[0, .25, 2, 2], [.25, .56, 10, 3], [.56, 1, 11, 4]]) m.grid(22, n, (u, t) => F(u, mix(a, b, t)), foot, swatch(k), { out: q => [q[0] - s * .089, 0, q[2] - .01] });
    m.grid(12, 6, (u, t) => { const r = sin(t * PI / 2); return [s * .089 + .057 * r * sin(u * TAU), .004, .022 + .142 * r * cos(u * TAU)]; }, foot, swatch(2), { out: () => [0, -1, 0], fine: true });
    for (let j = 0; j < 4; j++) m.block([s * .089, .094 + j * .017, .113 - j * .024], [.078, .008, .02], foot, swatch(1), { fine: true, n: 8, m: 4 });
  }
  const kit = { torso: S, T, chest, arms, legs };

  return kit;
}

/** Raised pieces named by where they sit. Angles in radians, heights and reaches in metres. */
function gear(m, k) {
  const out = {
    ring(S, t0, t1, h, uv, bone, n = 26, open) { m.grid(n, 3, (u, t) => S((u - .5) * TAU, mix(t0, t1, t), t === 0 || t === 1 ? -.002 : h), bone, uv, { ts: [0, .12, .88, 1], out: open }); },
    chest: (a, y, o = {}) => m.patch(k.torso, { a, t: [k.T(y[0]), k.T(y[1])], bone: k.chest, uv: o.uv ?? spread(uvTorso, ...a), ...o }),
    belt(y0, y1, h, uv) { out.ring(k.torso, k.T(y0), k.T(y1), h, uv, k.chest, 30, q => [q[0], 0, q[2] + .02]); },
    arm(s, a, x, o = {}) { const r = k.arms[s]; m.patch(r.S, { a, t: x.map(r.at), bone: r.bone, uv: o.uv ?? spread(r.uv, ...a), ...o }); },
    cuff(s, x0, x1, h, uv) { const r = k.arms[s]; out.ring(r.S, r.at(x0), r.at(x1), h, uv ?? r.uv, r.bone, 20, q => [0, q[1] - 1.442, q[2] + .065]); },
    leg(s, a, y, o = {}) { const r = k.legs[s], b = s > 0 ? a : [-a[1], -a[0]]; m.patch(r.S, { a: b, t: y.map(r.at), bone: r.bone, uv: o.uv ?? spread(r.uv, ...b), ...o }); },
    garter(s, y0, y1, h, uv) { const r = k.legs[s]; out.ring(r.S, r.at(y0), r.at(y1), h, uv ?? r.uv, r.bone, 20, q => [q[0] - .089 * s, 0, q[2]]); },
    strap: (path, w, uv, o) => m.ribbon(k.torso, s => { const [a, y] = path(s); return [a, k.T(y)]; }, w, uv, { bone: k.chest, ...o }),
  };
  return out;
}

/** A hollow sheet such as a collar, a coat tail or a hood rim. */
function sheet(m, n, r, point, bone, uv, lining, { fold = .004, out = q => [q[0], 0, q[2] + .02] } = {}) {
  m.grid(n, r, (u, t) => point(u, t, 0), bone, uv, { out });
  m.grid(m.far ? n >> 1 : n, m.far ? r >> 1 : r, (u, t) => point(u, t, -fold), bone, lining, { out, flip: true });
}
const line = (...p) => s => { const x = s * (p.length - 1), i = min(p.length - 2, Math.floor(x)), f = x - i; return p[i].map((v, k) => mix(v, p[i + 1][k], f)); };
/** A hollow shell closing on the crown, painted on the shell chart. */
function shell(m, S, n = 48, r = 28, bone = onHead, a = PI) { m.grid(n, r, (u, t) => S((u - .5) * 2 * a, t), bone, (u, t, p) => uvShell((u - .5) * a / PI + .5, t, p), { out: q => [q[0], q[1] - 1.66, q[2] - .02] }); }
const plate = (m, S, T, a, y, o) => m.patch(S, { a, t: y.map(T), bone: 5, ...o });

const FACE = [[1.53, .044, .07, .044], [1.56, .067, .096, .035], [1.59, .081, .108, .032], [1.62, .09, .115, .03], [1.65, .095, .123, .03], [1.68, .096, .121, .027], [1.71, .094, .112, .022], [1.74, .088, .104, .016], [1.775, .07, .086, .008], [1.8, .042, .052, .002], [1.811, .001, .001, 0]];

const cast = {
  // Zara, Netrunner: long coat, circuit collar, bobbed hair, a strip of light for eyes.
  8(m) {
    const k = suit(m, { slim: .93, waist: .11, limb: -.009, thigh: -.01, folds: .0026, sleeve: .0042 }), g = gear(m, k);
    const face = column(FACE.map(([y, x, z, c]) => [y < 1.6 ? y + .012 : y, x * .92, z * .93, c + .004])), F = y => level(face, y);
    m.grid(34, 20, (u, t) => face((u - .5) * TAU, t), 5, tile(HEAD, 1), { out: q => [q[0], q[1] - 1.66, q[2] - .02] });
    plate(m, face, F, [-1.45, 1.45], [1.655, 1.715], { h: .015, n: 18, m: 4, cut: .1, bevel: .05, uv: VISOR });
    plate(m, (a, t, o) => { const p = face(a, t, o); p[2] += .012 * Math.exp(-(a * a) * 9) * step(1.6, 1.652, p[1]); return p; }, F, [-1.38, 1.38], [1.553, 1.65], { h: .008, n: 16, m: 7, cut: .24, bevel: .03, uv: MASK });
    for (const s of [1, -1]) m.block([s * .096, 1.683, .024], [.016, .05, .05], 5, tile(HEAD, 0), { n: 14, round: .5 });
    // Two layers of sharply cut bob, with a heavier fringe.
    const hair = column([[1.545, .101, .1, -.004], [1.57, .11, .112, -.004], [1.62, .112, .117, 0], [1.68, .109, .121, .006], [1.735, .103, .118, .009], [1.775, .087, .101, .006], [1.806, .056, .066, .002], [1.827, .001, .001, 0]], { warp: (a, t) => .0032 * sin(17 * a) * (1 - t) + .0016 * sin(41 * a) * (1 - t) });
    const lock = (a, t) => mix(.62, 0, step(.55, .98, t)), wave = (u, t) => { const o = lock(0, t); return o + u * (TAU - 2 * o); };
    sheet(m, 46, 15, (u, t, d) => { const p = hair(wave(u, t), t, d); if (t < .2) p[1] += (.2 - t) * .15 * step(.2, 1, abs(2 * u - 1)) * -1; return p; }, 5, (u, t, p) => uvShell(wave(u, t) / TAU, t, p), swatch(6), { out: q => [q[0], (q[1] - 1.7) * .5, q[2] - .01] });
    for (let i = 0; i < 9; i++) { const a = (i - 4) * .155, l = 1.708 + .02 * abs(i - 5) / 4 + (i % 2) * .007; m.grid(3, 6, (u, t) => { const y = mix(l, 1.8, t), q = hair(0, level(hair, max(1.546, y)))[1], h = level(hair, q); return hair(a * mix(1, .7, t) + (u - .5) * mix(.09, .2, step(0, .4, t)), h, .007 + .004 * sin(u * PI) + .003 * (i % 2)); }, 5, (u, t, p) => uvShell([.08, .3, .36, .42, .48, .54, .14, .66, .72][i] + (u - .5) * .045, t, p), { out: q => [q[0], .1, 1] }); }
    // High collar, open at the throat, with light running in its seams.
    const cx = (u, t, d) => { const a = .5 + u * (TAU - 1), back = (1 - cos(a)) / 2, r = .104 + .014 * t + d; return [r * 1.1 * sin(a), 1.462 + t * (.028 + .078 * back ** .8), -.03 + r * 1.06 * cos(a)]; };
    sheet(m, 40, 6, cx, 3, uvCollar, swatch(7));
    // Coat tails, split at the front, swinging with the thighs.
    const tail = (u, t, d) => { const a = .16 + .16 * t + u * (TAU - .32 - .32 * t), y = mix(.965, .43 + .03 * cos(a), t), f = t * (.012 * sin(9 * a) + .007 * sin(17 * a + 5 * t)); return [(.17 + .095 * t + f + d) * sin(a), y, -.022 + (.132 + .085 * t + f + d) * cos(a)]; };
    sheet(m, 52, 14, tail, onSkirt, uvSkirt, swatch(7), { fold: .005 });
    g.belt(.952, .992, .012, (u, t) => swatch(5)(u * 6 % 1, t));
    g.chest([-.22, .22], [.945, 1.0], { h: .022, n: 5, cut: .2, uv: tile(BODY, 0) });
    for (const s of [1, -1]) g.strap(line([s * .62, .985], [s * .5, 1.18], [s * .58, 1.36], [s * .85, 1.462]), .026, tile(BODY, 5), { segments: 20 });
    for (const s of [1, -1]) g.strap(line([PI + s * .3, .985], [PI + s * .35, 1.2], [PI + s * .72, 1.462]), .026, tile(BODY, 5), { segments: 14 });
    g.strap(line([-.52, 1.24], [0, 1.225], [.52, 1.24]), .02, tile(BODY, 5), { segments: 10 });
    g.chest([.26, .72], [1.255, 1.345], { h: .017, n: 6, cut: .16, uv: tile(BODY, 3) });
    g.chest([PI - .5, PI + .5], [1.12, 1.36], { h: .04, n: 9, m: 7, cut: .14, dome: .2, uv: tile(BODY, 2) });
    for (const s of [1, -1]) { g.arm(s, [-1.0, 1.0], [.16, .27], { h: .012, n: 8, m: 5, cut: .3, dome: .3 }); g.cuff(s, .57, .655, .011); g.garter(s, .19, .235, .012, swatch(5)); g.leg(s, [-.7, .7], [.45, .56], { h: .014, n: 6, m: 5, cut: .35, dome: .3 }); }
    g.arm(1, [-.75, .75], [.45, .575], { h: .02, n: 6, m: 5, cut: .12, uv: tile(BODY, 4) });
    g.garter(-1, .70, .728, .009, swatch(5)); g.leg(-1, [1.0, 2.0], [.62, .73], { h: .034, n: 5, m: 4, uv: tile(BODY, 0) });
  },
  // Kade, Neon Ronin: oni half-mask, bomber jacket, lamellar shoulders, sheathed blade.
  9(m, { head }) {
    const k = suit(m, { puff: .014, limb: .008, folds: .0056, sleeve: .0095 }), g = gear(m, k);
    m.parts.push(head(m.far));
    const face = column(FACE), F = y => level(face, y);
    const oni = (a, t, o) => { const p = face(a, t, o), n = Math.exp(-(a * a) * 14); p[2] += .014 * n * step(1.6, 1.66, p[1]) + .006 * Math.exp(-((abs(a) - .5) ** 2) * 30) * step(1.67, 1.62, p[1]); p[1] += .018 * n * step(1.62, 1.665, p[1]) - .012 * step(.6, 1.3, abs(a)) * step(1.6, 1.66, p[1]); return p; };
    plate(m, oni, F, [-1.42, 1.42], [1.548, 1.667], { h: .011, n: 24, m: 10, cut: .2, bevel: .025, uv: KADE.mask });
    for (const s of [1, -1]) {
      const at = oni(s * .36, F(1.592), .012), up = oni(s * .47, F(1.632), .03);
      m.tube(q => at.map((v, i) => mix(v, up[i], q) + (i === 2 ? .012 * sin(q * PI) : 0)), q => .0075 * (1 - q) ** .7 + .0004, 5, swatch(8), { segments: 7, sides: 8 });
      m.block([s * .099, 1.646, .012], [.02, .05, .056], 5, KADE.ear, { n: 14, round: .55 });
      m.tube(q => [s * mix(.093, .112, q), mix(1.664, 1.727, q), mix(-.006, -.062, q)], q => .009 * (1 - q) + .001, 5, swatch(5), { segments: 5, sides: 6 });
    }
    // Hair pulled back into a knot.
    const scalp = column([[1.69, .097, .11, -.002], [1.735, .096, .113, .002], [1.775, .083, .1, .001], [1.806, .054, .068, -.002], [1.823, .001, .001, -.003]]);
    m.grid(34, 9, (u, t) => { const a = (u - .5) * TAU, lift = .068 * step(1.5, .85, abs(a)), y = 1.69 + lift; const lo = level(scalp, min(1.79, y)); return scalp(a, mix(lo, 1, t)); }, 5, KADE.hair, { out: q => [q[0], q[1] - 1.7, q[2]] });
    for (let i = 0; i < 40; i++) {
      const a = (i / 39 - .5) * 3.7, lo = 1.686 + .07 * step(1.5, .85, abs(a)), from = scalp(a, level(scalp, max(1.691, lo)), -.001);
      const to = [.012 * sin(i * 2.4), 1.796 + .01 * cos(i * 2.4), -.102], over = [from[0] * .72, 1.832 - abs(a) * .012 + .004 * sin(i * 7), .5 * from[2] - .02];
      m.tube(q => from.map((v, j) => (1 - q) ** 2 * v + 2 * q * (1 - q) * over[j] + q * q * to[j]), q => .0095 * sin(PI * (.03 + .87 * q)) ** .75, 5, chart(HEAD, .375 + .34 * (i % 7) / 7, .867, .43 + .34 * (i % 7) / 7, .938), { segments: 8, sides: 5, fine: i % 2 > 0 });
    }
    m.block([0, 1.812, -.118], [.052, .05, .05], 5, KADE.hair, { round: .9, n: 12, m: 8 });
    m.block([0, 1.8, -.1], [.036, .034, .014], 5, swatch(9), { turn: [.5, 0, 0], round: .6 });
    for (let i = 0; i < 7; i++) { const b = (i - 3) / 3; m.tube(q => [.016 * b + .022 * b * q, 1.818 + .02 * sin(q * 2.6) - .1 * q * q + .006 * (i % 2), -.138 - .04 * sin(q * 1.9) - .006 * (i % 2)], q => .0135 * (1 - q) ** .55 + .0004, 5, KADE.hair, { segments: 8, sides: 6 }); }
    // Ribbed collar, hem and cuffs.
    sheet(m, 34, 5, (u, t, d) => { const a = .3 + u * (TAU - .6), r = .098 + .02 * sin(t * PI) + .008 * t + d; return [r * 1.1 * sin(a), 1.472 + t * (.034 + .022 * (1 - cos(a)) / 2), -.032 + r * cos(a)]; }, 3, KADE.rib, swatch(7));
    g.belt(.905, .965, .012, (u, t, p) => KADE.rib(u, t));
    for (const s of [1, -1]) {
      for (let j = 0; j < 4; j++) g.arm(s, [-1.2 + .05 * j, 1.2 - .05 * j], [.135 + j * .047, .2 + j * .047], { h: .034 - j * .004, n: 14, m: 4, cut: .16, bevel: .05, dome: .2, taper: -.15, uv: tile(BODY, 1) });
      g.cuff(s, .605, .662, .008); g.arm(s, [-.95, .95], [.46, .59], { h: .016, n: 9, m: 6, cut: .3, dome: .2, uv: tile(BODY, 2) });
      g.garter(s, .20, .245, .011, swatch(5)); g.leg(s, [-.85, .85], [.44, .57], { h: .018, n: 8, m: 6, cut: .3, dome: .2, uv: tile(BODY, 2) }); g.garter(s, .468, .49, .006, swatch(5));
      g.leg(s, [-.75, .75], [.25, .41], { h: .014, n: 7, m: 5, cut: .3, uv: tile(BODY, 2) });
    }
    g.strap(line([-1.0, 1.455], [-.35, 1.33], [.3, 1.16], [.95, 1.0]), .034, tile(BODY, 7), { segments: 18, h: .008 });
    g.strap(line([PI + 1, 1.455], [PI + .3, 1.33], [PI - .3, 1.16], [PI - .9, 1.0]), .034, tile(BODY, 7), { segments: 14, h: .008 });
    g.chest([-.05, .27], [1.19, 1.27], { h: .022, n: 5, cut: .2, uv: tile(BODY, 3) });
    // Straight blade in a lacquered sheath across the back, hilt over the right shoulder.
    const blade = q => [mix(.2, -.235, q), mix(.94, 1.6, q), -.205 - .012 * sin(q * PI)];
    m.tube(q => blade(q * .74), q => .0185 + .002 * step(.96, 1, q), 3, chart(BODY, .505, .79, .74, .87), { segments: 14, sides: 10 });
    m.block(blade(.755), [.058, .012, .05], 3, swatch(9), { turn: [0, 0, .58], round: .4 });
    m.tube(q => blade(.77 + q * .23), q => .0145, 3, tile(BODY, 6), { segments: 8, sides: 10 }); m.block(blade(1.0), [.034, .022, .034], 3, swatch(9), { turn: [0, 0, .58], round: .5 });
    for (const q of [.2, .52]) m.tube(r => blade(q + r * .03), () => .0215, 3, swatch(9), { segments: 2, sides: 10, fine: true });
    g.leg(1, [1.0, 2.1], [.61, .74], { h: .032, n: 5, m: 4, uv: tile(BODY, 0) }); g.garter(1, .69, .712, .01, swatch(5));
  },
  // Nyx, Ghost Synth: seamless white helmet over a carbon exosuit.
  10(m) {
    const k = suit(m, { slim: .945, waist: .13, limb: -.011, thigh: -.009, folds: .0008, sleeve: .0012 }), g = gear(m, k);
    const hull = column([[1.532, .05, .07, .04], [1.552, .08, .106, .035], [1.59, .1, .128, .03], [1.64, .112, .138, .024], [1.69, .117, .141, .017], [1.74, .114, .136, .008], [1.785, .096, .116, 0], [1.818, .063, .077, -.008], [1.834, .001, .001, -.01]], { square: .93 }), H = y => level(hull, y);
    shell(m, hull, 50, 30);
    plate(m, hull, H, [-1.42, 1.42], [1.622, 1.722], { h: .006, n: 24, m: 7, cut: .24, bevel: .03, uv: VISOR });
    plate(m, hull, H, [-1.62, 1.62], [1.726, 1.746], { h: .007, n: 22, m: 3, cut: .1, uv: spread(uvShell, -1.62, 1.62) });
    plate(m, hull, H, [-.52, .52], [1.55, 1.618], { h: .014, n: 9, m: 5, cut: .42, dome: .25, uv: MASK });
    for (const s of [1, -1]) {
      plate(m, hull, H, s > 0 ? [.62, 1.7] : [-1.7, -.62], [1.562, 1.622], { h: .012, n: 9, m: 4, cut: .3, uv: spread(uvShell, ...(s > 0 ? [.62, 1.7] : [-1.7, -.62])) });
      m.grid(20, 5, (u, t) => { const r = .034 * (1 - t) ** .6, a = u * TAU; return [s * (.114 + .013 * step(0, .35, t)), 1.662 + r * sin(a), -.004 + r * cos(a)]; }, 5, (u, t) => tile(HEAD, 1)(.5 + .5 * (1 - t) * cos(u * TAU), .5 + .5 * (1 - t) * sin(u * TAU)), { out: () => [s, 0, 0] });
      m.tube(q => [s * .121, 1.69 + .085 * q, -.026 - .062 * q], q => .0055 * (1 - q * .7), 5, swatch(5), { segments: 4, sides: 6 });
      m.patch(hull, { a: s > 0 ? [.1, .3] : [-.3, -.1], t: [H(1.752), .965], h: .009, n: 3, m: 9, cut: .3, bone: 5, uv: spread(uvShell, ...(s > 0 ? [.1, .3] : [-.3, -.1])) });
      m.patch(hull, { a: s > 0 ? [PI - .42, PI - .14] : [PI + .14, PI + .42], t: [H(1.6), .94], h: .01, n: 3, m: 12, cut: .3, bone: 5, uv: (u, t, p) => uvShell(.5 + s * .44, t, p) });
    }
    for (let j = 0; j < 4; j++) m.grid(24, 3, (u, t) => { const a = u * TAU, r = .078 + .009 * sin(t * PI) - j * .002; return [r * sin(a), 1.472 + j * .017 + .017 * t, -.028 + j * .008 + r * cos(a)]; }, (x, y) => onHead(x, y - .006), swatch(j % 2 ? 1 : 3), { out: q => [q[0], 0, q[2] + .02], fine: j % 2 > 0 });
    for (const s of [1, -1]) {
      const r = (a, b) => s > 0 ? [a, b] : [-b, -a];
      g.chest(r(.05, .92), [1.26, 1.425], { h: .02, n: 10, m: 7, cut: .2, dome: .35 });
      for (let j = 0; j < 3; j++) g.chest(r(.035, .44 + .04 * j), [1.055 + j * .064, 1.112 + j * .064], { h: .011, n: 5, m: 3, cut: .2 });
      g.chest(r(.62, 1.3), [1.03, 1.215], { h: .012, n: 6, m: 6, cut: .3 });
      g.chest(r(PI - .92, PI - .14), [1.2, 1.42], { h: .018, n: 8, m: 6, cut: .24, dome: .3 });
      g.chest(r(.45, 1.35), [.925, 1.005], { h: .016, n: 7, m: 4, cut: .3 });
      g.arm(s, [-1.35, 1.35], [.13, .29], { h: .024, n: 15, m: 9, cut: .42, bevel: .04, dome: .55 }); g.arm(s, [-1.0, 1.0], [.3, .355], { h: .012, n: 9, m: 3, cut: .3 });
      g.arm(s, [-1.1, 1.1], [.45, .625], { h: .016, n: 10, m: 7, cut: .32, dome: .3 }); g.cuff(s, .628, .66, .013); g.cuff(s, .405, .435, .009, swatch(3));
      g.leg(s, [-1.0, 1.1], [.6, .82], { h: .015, n: 11, m: 8, cut: .3, dome: .25 }); g.leg(s, [-.8, .8], [.465, .575], { h: .024, n: 8, m: 6, cut: .45, dome: .6 }); g.leg(s, [-1.05, 1.05], [.2, .43], { h: .014, n: 10, m: 8, cut: .3, dome: .2 });
      g.garter(s, .582, .598, .008, swatch(3));
    }
    for (let j = 0; j < 7; j++) g.chest([PI - .115, PI + .115], [1.015 + j * .061, 1.066 + j * .061], { h: .025, n: 4, m: 3, cut: .3, uv: tile(BODY, 2) });
    g.belt(1.0, 1.03, .008, (u, t) => swatch(3)(u * 5 % 1, t)); g.chest([-.18, .18], [1.36, 1.43], { h: .028, n: 6, m: 4, cut: .5, uv: tile(BODY, 3) });
  },
  // Riot, Cyber Enforcer: full visor and the heaviest plates on the roster.
  11(m) {
    const k = suit(m, { slim: 1.03, puff: .006, limb: .007, thigh: .005, folds: .0036, sleeve: .006 }), g = gear(m, k);
    const hull = column([[1.525, .064, .08, .02], [1.55, .096, .114, .022], [1.59, .115, .134, .02], [1.64, .125, .144, .016], [1.69, .128, .147, .01], [1.745, .124, .142, .004], [1.795, .104, .121, -.004], [1.832, .066, .08, -.01], [1.848, .001, .001, -.012]], { square: .86 }), H = y => level(hull, y);
    shell(m, hull, 48, 28);
    plate(m, hull, H, [-1.24, 1.24], [1.545, 1.762], { h: .02, n: 26, m: 14, cut: .13, bevel: .025, dome: .25, uv: front(0, 0, 1, 1) });
    plate(m, hull, H, [-1.36, 1.36], [1.764, 1.79], { h: .021, n: 22, m: 3, cut: .08, uv: spread(uvShell, -1.36, 1.36) });
    m.patch(hull, { a: [-.2, .2], t: [H(1.795), .985], h: .016, n: 4, m: 8, cut: .2, bone: 5, uv: spread(uvShell, -.2, .2) });
    m.patch(hull, { a: [PI - .24, PI + .24], t: [H(1.6), .97], h: .016, n: 4, m: 12, cut: .2, bone: 5, uv: (u, t, p) => uvShell(.02 + u * .05, t, p) });
    for (const s of [1, -1]) {
      m.block([s * .136, 1.672, -.004], [.034, .1, .082], 5, tile(HEAD, 0), { n: 18, round: .4 }); m.block([s * .15, 1.672, .004], [.02, .05, .046], 5, tile(HEAD, 1), { n: 14, round: .3 });
      plate(m, hull, H, s > 0 ? [1.28, 2.2] : [-2.2, -1.28], [1.555, 1.625], { h: .014, n: 7, m: 4, cut: .2, uv: spread(uvShell, ...(s > 0 ? [1.28, 2.2] : [-2.2, -1.28])) });
    }
    m.tube(q => [.14, 1.7 + .19 * q, -.035 - .03 * q], q => .0035 * (1 - .6 * q), 5, swatch(5), { segments: 3, sides: 5 }); m.block([.14, 1.722, -.038], [.013, .032, .013], 5, swatch(3), { fine: true });
    // Padded gorget and a two-part vest.
    sheet(m, 40, 6, (u, t, d) => { const a = u * TAU, r = .116 + .014 * sin(t * PI) + .012 * t + d; return [r * 1.12 * sin(a), 1.462 + t * (.062 + .02 * (1 - cos(a)) / 2), -.026 + r * 1.02 * cos(a)]; }, 3, uvCollar, swatch(7));
    g.chest([-1.02, 1.02], [1.05, 1.44], { h: .034, n: 20, m: 14, cut: .12, bevel: .03, dome: .2 }); g.chest([-.62, .62], [1.245, 1.405], { h: .052, n: 12, m: 7, cut: .2, bevel: .05, dome: .1 });
    g.chest([PI - 1.02, PI + 1.02], [1.05, 1.44], { h: .036, n: 16, m: 10, cut: .12, bevel: .03 }); g.chest([PI - .5, PI + .5], [1.12, 1.37], { h: .084, n: 9, m: 7, cut: .16, bevel: .06, uv: tile(BODY, 2) });
    for (const s of [1, -1]) {
      const r = (a, b) => s > 0 ? [a, b] : [-b, -a];
      g.chest(r(1.1, 2.02), [1.05, 1.24], { h: .026, n: 7, m: 6, cut: .15 });
      g.strap(line([s * .62, 1.42], [s * .74, 1.455], [s * 1.0, 1.478]), .062, swatch(5), { h: .034, segments: 6 }); g.strap(line([PI + s * .62, 1.42], [PI + s * .74, 1.455], [PI + s * 1.0, 1.478]), .062, swatch(5), { h: .034, segments: 6 });
      g.arm(s, [-1.5, 1.5], [.125, .25], { h: .042, n: 18, m: 8, cut: .18, bevel: .035, dome: .35 }); g.arm(s, [-1.3, 1.3], [.245, .335], { h: .026, n: 14, m: 5, cut: .2, bevel: .05 });
      g.arm(s, [-1.0, 1.0], [.395, .475], { h: .022, n: 9, m: 5, cut: .4, dome: .6 }); g.arm(s, [-1.25, 1.25], [.49, .63], { h: .022, n: 12, m: 6, cut: .2 }); g.cuff(s, .63, .662, .012, swatch(5));
      g.leg(s, [-.75, 1.35], [.62, .84], { h: .026, n: 11, m: 8, cut: .18 }); g.leg(s, [-.9, .9], [.455, .59], { h: .036, n: 10, m: 7, cut: .35, dome: .5 }); g.leg(s, [-1.15, 1.15], [.19, .43], { h: .024, n: 12, m: 8, cut: .2, dome: .1 });
      g.garter(s, .7, .725, .007, swatch(5)); g.garter(s, .3, .32, .007, swatch(5));
    }
    for (let j = 0; j < 4; j++) g.chest([-.66 + j * .34, -.36 + j * .34], [1.045, 1.17], { h: .058, n: 5, m: 5, cut: .05, dome: .1, uv: tile(BODY, j % 2 ? 0 : 1) });
    g.belt(.945, .995, .013, (u, t) => swatch(5)(u * 6 % 1, t)); g.chest([-.27, .27], [.915, 1.005], { h: .032, n: 6, m: 5, cut: .3, taper: .4, uv: tile(BODY, 3) }); for (const s of [1, -1]) g.chest(s > 0 ? [.95, 1.55] : [-1.55, -.95], [.92, 1.01], { h: .04, n: 5, m: 4, uv: tile(BODY, 0) });
  },
  // Tariq, Cyber Sentinel: keffiyeh over olive plates, amber glass.
  12(m) {
    const k = suit(m, { puff: .004, limb: .003, thigh: .002, folds: .0044, sleeve: .0074 }), g = gear(m, k);
    const wind = (a, t) => .0052 * sin(9 * t * PI + 2.2 * sin(a + .6) + a) + .0024 * sin(23 * t + 5 * a) + .0036 * sin(4 * a + 17 * t);
    const wrap = column([[1.5, .083, .092, -.012], [1.535, .096, .116, .014], [1.57, .099, .128, .024], [1.61, .106, .133, .024], [1.65, .111, .134, .02], [1.7, .114, .132, .013], [1.745, .112, .128, .004], [1.788, .095, .11, -.004], [1.822, .06, .073, -.01], [1.838, .001, .001, -.012]], { warp: wind }), W = y => level(wrap, y);
    shell(m, wrap, 54, 34);
    // The scarf crosses the brow and closes under the goggles.
    for (const [y0, y1, tilt, h] of [[1.722, 1.768, .012, .012], [1.592, 1.655, -.01, .012]]) m.grid(46, 6, (u, t) => { const a = (u - .5) * TAU, y = mix(y0, y1, t) + tilt * sin(a) + .008 * cos(2 * a); return wrap(a, W(y), t === 0 || t === 1 ? -.004 : h * (.75 + .4 * sin(t * PI)) + .002 * sin(t * 15 + 3 * a)); }, 5, uvShell, { out: q => [q[0], 0, q[2]] });
    const lens = column([[1.62, .098, .124, .026], [1.66, .102, .126, .024], [1.7, .104, .126, .02], [1.74, .103, .122, .014]]), N = y => level(lens, y);
    plate(m, lens, N, [-1.02, 1.02], [1.648, 1.733], { h: .024, n: 20, m: 6, cut: .2, bevel: .05, uv: VISOR });
    for (const s of [1, -1]) {
      const c = lens(s * .39, N(1.69), .024), R = .0335; // Round optics in turned housings.
      const at = (r, a, d) => [c[0] + cos(s * .3) * r * cos(a) + d * sin(s * .3), c[1] + r * sin(a), c[2] - sin(s * .3) * r * cos(a) + d * cos(s * .3)];
      m.grid(24, 5, (u, t) => at(R * [1, 1.08, 1.04, .86, .8][Math.round(t * (m.far ? 2 : 4)) * (m.far ? 2 : 1)] ?? R, u * TAU, [-.004, .008, .015, .016, .009][Math.round(t * (m.far ? 2 : 4)) * (m.far ? 2 : 1)] ?? 0), 5, swatch(3), { ts: m.far ? [0, .5, 1] : [0, .25, .5, .75, 1], out: q => [q[0] - c[0] + sin(s * .3) * .01, q[1] - c[1], q[2] - c[2] + .02] });
      m.grid(20, 3, (u, t) => at(R * .82 * (1 - t), u * TAU, .009 + .006 * sin(t * PI / 2)), 5, (u, t) => tile(HEAD, 0)(.5 + .49 * (1 - t) * cos(u * TAU), .5 + .49 * (1 - t) * sin(u * TAU)), { out: () => [0, 0, 1] });
      m.block([s * .108, 1.69, .03], [.014, .026, .05], 5, swatch(3), { n: 10, round: .4 });
    }
    m.grid(34, 2, (u, t) => { const a = .95 + u * (TAU - 1.9); return wrap(a, W(1.677 + .026 * t), .0165); }, 5, swatch(5), { out: q => [q[0], 0, q[2]] });
    // Loose cowl of folds around the neck, then the long point across the chest.
    const cowl = (u, t, d) => { const a = (u - .5) * TAU, f = (1 + cos(a)) / 2, r = .088 + .046 * sin(t * PI) ** .8 + .007 * sin(t * 13 + 2 * a) + .005 * sin(5 * a + 8 * t) + d; return [r * 1.16 * sin(a), 1.446 - .032 * f + t * (.092 + .012 * sin(a + 1)), -.03 + .008 * f + r * 1.05 * cos(a)]; };
    sheet(m, 50, 13, cowl, (x, y) => blendUp(y), uvCollar, swatch(7));
    const hang = [[-1.12, 1.462], [1.12, 1.462]], drape = (u, t, d) => { const c = mix(0, .16, t), w = mix(1.16, .035, t ** .92), a = c + (u * 2 - 1) * w, y = mix(1.468 - .018 * cos(a * 2), 1.085, t) + .02 * abs(u * 2 - 1) * (1 - t); return k.torso(a, k.T(clamp(y, .91, 1.49)), .044 - .008 * t + .0065 * sin(u * 19 + 4 * t) * (1 - .4 * t) + .004 * sin(u * 41 + 9 * t) + d); };
    sheet(m, 34, 20, drape, k.chest, chart(BODY, .505, .685, .745, .875), swatch(7), { fold: .006 });
    for (let i = 0; i < 22; i++) { const e = i / 21, side = e < .5 ? 0 : 1, t = side ? 2 - 2 * e : 2 * e, p = drape(side, .12 + .87 * t, .001); m.tube(q => [p[0], p[1] - .036 * q, p[2] + .003 * sin(q * 3 + i)], q => .0026 * (1 - .3 * q), k.chest, swatch(8), { segments: 2, sides: 4, fine: true }); }
    const tail = (u, t, d) => { const a = PI - .62 + (u - .5) * mix(.62, .5, t); return k.torso(a, k.T(mix(1.47, 1.06, t)), .05 + .006 * sin(u * 15 + 5 * t) + d); };
    sheet(m, 10, 16, tail, k.chest, chart(BODY, .505, .685, .745, .875), swatch(7), { fold: .006, out: q => [q[0], 0, q[2]] });
    g.chest([-.86, .86], [1.05, 1.4], { h: .027, n: 16, m: 12, cut: .14, bevel: .03 }); g.chest([PI - .86, PI + .86], [1.05, 1.42], { h: .03, n: 14, m: 10, cut: .14, bevel: .03 });
    for (let j = 0; j < 3; j++) g.chest([-.56 + j * .38, -.21 + j * .38], [1.02, 1.145], { h: .055, n: 5, m: 5, cut: .04, dome: .1, uv: tile(BODY, 2) });
    for (const s of [1, -1]) {
      g.chest(s > 0 ? [.94, 1.9] : [-1.9, -.94], [1.05, 1.2], { h: .02, n: 7, m: 5 }); g.strap(line([s * .56, 1.38], [s * .68, 1.45], [s * .95, 1.476]), .054, swatch(5), { h: .024, segments: 6 }); g.strap(line([PI + s * .56, 1.38], [PI + s * .68, 1.45], [PI + s * .95, 1.476]), .054, swatch(5), { h: .024, segments: 6 });
      g.arm(s, [-1.2, 1.2], [.15, .275], { h: .024, n: 14, m: 8, cut: .3, bevel: .04, dome: .4 }); g.arm(s, [-.85, .85], [.4, .485], { h: .02, n: 8, m: 5, cut: .42, dome: .6 }); g.cuff(s, .6, .66, .009);
      g.leg(s, [-.85, .85], [.455, .58], { h: .027, n: 9, m: 7, cut: .4, dome: .5 }); g.garter(s, .52, .54, .01, swatch(5)); g.leg(s, [.95, 2.1], [.62, .755], { h: .03, n: 6, m: 5, uv: tile(BODY, 3) }); g.garter(s, .2, .245, .01, swatch(5));
    }
    g.arm(1, [-.7, .7], [.51, .59], { h: .018, n: 6, m: 4, cut: .15, uv: tile(BODY, 7) });
    g.belt(.94, .992, .013, (u, t) => swatch(5)(u * 6 % 1, t)); g.chest([-.19, .19], [.935, 1.0], { h: .024, n: 5, cut: .2, uv: tile(BODY, 6) }); for (const s of [1, -1]) g.chest(s > 0 ? [.85, 1.4] : [-1.4, -.85], [.915, 1.005], { h: .042, n: 5, m: 4, uv: tile(BODY, 3) });
  },
  // Valk, Exo Recon: quilted arctic parka, hood up, a warm pack on the chest.
  13(m) {
    const quilt = (a, t) => { const y = t * 7.2; return .0075 * abs(sin(y * PI)) ** .6 * step(0, .06, t) * step(.96, .88, t); };
    const k = suit(m, { slim: .99, puff: .013, limb: .006, thigh: 0, folds: .002, sleeve: .007, warp: quilt }), g = gear(m, k);
    const face = column(FACE), F = y => level(face, y); m.grid(30, 16, (u, t) => face((u - .5) * 3.4, t * .9, .006), 5, swatch(6), { out: q => [q[0], 0, q[2]] });
    plate(m, face, F, [-1.3, 1.3], [1.645, 1.72], { h: .024, n: 22, m: 6, cut: .16, bevel: .05, dome: .1, uv: VISOR });
    plate(m, face, F, [-.62, .62], [1.565, 1.638], { h: .022, n: 10, m: 6, cut: .35, dome: .2, uv: front(.2, .75, .8, 1) });
    for (const s of [1, -1]) m.block([s * .062, 1.592, .112], [.03, .034, .03], 5, tile(HEAD, 0), { round: .6, turn: [0, s * .55, 0] });
    const hood = column([[1.468, .108, .098, -.028], [1.51, .121, .119, -.02], [1.56, .125, .136, -.008], [1.62, .132, .146, -.004], [1.68, .136, .148, -.004], [1.735, .131, .143, -.008], [1.785, .111, .124, -.016], [1.825, .074, .083, -.022], [1.848, .001, .001, -.024]], { warp: (a, t) => .0035 * sin(26 * t + 2 * cos(a)) * abs(sin(a)) + .003 * sin(5 * a) * (1 - t) });
    // Face opening: narrow at the throat, widest at the eyes, closing at the brow.
    const gap = t => .98 * Math.sqrt(max(0, 1 - ((t - .47) / .375) ** 2)) ** .9, round = (u, t) => { const o = gap(t); return o + u * (TAU - 2 * o); };
    sheet(m, 50, 32, (u, t, d) => hood(round(u, t), t, d), onHead, (u, t, p) => uvShell(round(u, t) / TAU, t, p), swatch(7), { fold: .01, out: q => [q[0], q[1] - 1.66, q[2] + .01] });
    const rim = q => { const t = .47 - .375 * cos(q * TAU); return hood((q < .5 ? 1 : -1) * gap(t), t, .003); };
    m.tube(rim, () => .0135, 5, area(HEAD, "collar"), { segments: 60, sides: 8 });
    g.chest([-.34, .34], [1.41, 1.485], { h: .03, n: 8, m: 5, cut: .2 });
    // Skirt of the parka, with a drawcord.
    sheet(m, 46, 7, (u, t, d) => { const a = .05 + u * (TAU - .1), y = mix(.975, .765 + .018 * cos(a), t), r = .017 * sin(PI * min(1, t * 1.15)) + (.038 + .034 * max(0, cos(a))) * t + .004 * sin(12 * a) * t + d + .008; return [(.182 + r) * sin(a), y, -.021 + (.139 + r) * cos(a)]; }, onSkirt, uvSkirt, swatch(7));
    g.belt(.952, .99, .012, (u, t) => swatch(5)(u * 6 % 1, t)); g.chest([-.17, .17], [.945, 1.0], { h: .024, n: 5, cut: .3, uv: tile(BODY, 6) });
    g.chest([-.74, .74], [1.1, 1.34], { h: .02, n: 14, m: 8, cut: .16, bevel: .04 }); g.chest([-.36, .36], [1.13, 1.315], { h: .046, n: 10, m: 8, cut: .26, bevel: .05, dome: .15, uv: tile(BODY, 0) });
    for (const s of [1, -1]) {
      g.chest(s > 0 ? [.42, .7] : [-.7, -.42], [1.13, 1.3], { h: .042, n: 4, m: 6, cut: .2, uv: tile(BODY, 1) });
      g.strap(line([s * .56, 1.32], [s * .66, 1.44], [s * .95, 1.474]), .04, swatch(5), { h: .012, segments: 10 }); g.strap(line([PI + s * .56, 1.05], [PI + s * .56, 1.32], [PI + s * .9, 1.474]), .04, swatch(5), { h: .012, segments: 12 }); g.strap(line([s * .74, 1.2], [s * 1.6, 1.19], [s * 2.4, 1.2]), .034, swatch(5), { h: .009, segments: 14 });
      m.tube(q => { const p = k.torso(s * mix(.34, 1.45, q), k.T(mix(1.18, 1.1, q)), .03 - .012 * abs(2 * q - 1)); return p; }, () => .0075, k.chest, swatch(9), { segments: 12, sides: 7 });
      g.arm(s, [-1.15, 1.15], [.155, .285], { h: .021, n: 14, m: 8, cut: .35, bevel: .04, dome: .45 }); g.arm(s, [-.9, .9], [.4, .485], { h: .018, n: 8, m: 5, cut: .4, dome: .5 }); g.arm(s, [-1.05, 1.05], [.5, .6], { h: .016, n: 9, m: 5, cut: .25 }); g.cuff(s, .612, .662, .012);
      g.leg(s, [-.9, .9], [.45, .58], { h: .027, n: 9, m: 7, cut: .4, dome: .5 }); g.leg(s, [-1.05, 1.05], [.2, .42], { h: .02, n: 10, m: 7, cut: .25 }); g.garter(s, .3, .322, .009, swatch(5));
    }
    g.chest([PI - .62, PI + .62], [1.08, 1.4], { h: .066, n: 12, m: 9, cut: .16, bevel: .05, dome: .15, uv: tile(BODY, 2) });
    for (const s of [1, -1]) m.tube(q => k.torso(PI + s * .8, k.T(mix(1.09, 1.37, q)), .034), () => .021, k.chest, swatch(9), { segments: 5, sides: 10 });
    g.leg(-1, [1.0, 2.0], [.6, .72], { h: .03, n: 5, m: 4, uv: tile(BODY, 5) }); g.garter(-1, .66, .682, .01, swatch(5));
  },
};
/** The cowl rides on the shoulders and lets the head turn inside it. */
const blendUp = y => { const k = step(1.47, 1.55, y) * .45; return k ? [[3, 1 - k], [4, k]] : [[3, 1]]; };

export function figure(look, far, parts = {}) { const m = new Model(far); cast[look](m, parts); return m; }
