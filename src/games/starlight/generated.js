// Figures, garments and guests drawn from code. The single-file offline edition, Node and the
// exported model use these where the online game loads the baked set. Everything is lofted from
// rings and skinned to the shared skeleton, with the same names and vertex layout as the bake.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BONE, REST, SKIN } from "./models.js";

const PI = Math.PI, TAU = PI * 2, clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp, soft = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const V = (x, y, z) => new T.Vector3(x, y, z), joint = (name) => V(...REST[BONE[name]].at);
let detail = 1; // Guests use fewer segments than the cast.
const segs = (n) => Math.max(5, Math.round(n * detail));

// ---- lofting -----------------------------------------------------------------------
/** Skins rows of points into a surface. `look` returns [shade, trim, sway, sparkle], `hold` the bone weights. */
function sheet(rows, { closed = true, hold = { hips: 1 }, look = [.85, 0, 0, 0], color = null, tag = [0, 0], keep = null } = {}) {
  const n = rows[0].length, count = rows.length * n, at = new Float32Array(count * 3), uv = new Float32Array(count * 2), paint = new Uint8Array(count * 4), tint = new Float32Array(count * 3), bones = new Uint8Array(count * 4), weights = new Float32Array(count * 4), index = [];
  rows.forEach((row, r) => row.forEach((p, i) => {
    const k = r * n + i; p.toArray(at, k * 3); uv[k * 2] = tag[0] / 16; uv[k * 2 + 1] = tag[1] / 16;
    const [shade, trim, sway, sparkle] = typeof look === "function" ? look(p, r / (rows.length - 1), i / n) : look; paint.set([shade * 217, trim * 255, sway * 191, sparkle * 255].map((v) => clamp(v, 0, 255)), k * 4);
    (typeof color === "function" ? color(p) : color ?? [1, 1, 1]).forEach((v, c) => { tint[k * 3 + c] = v; });
    const list = Object.entries(typeof hold === "function" ? hold(p, r / (rows.length - 1)) : hold).filter(([, w]) => w > .004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = list.reduce((s, [, w]) => s + w, 0); list.forEach(([b, w], c) => { bones[k * 4 + c] = BONE[b]; weights[k * 4 + c] = w / sum; });
  }));
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < (closed ? n : n - 1); i++) { const a = r * n + i, b = r * n + (i + 1) % n, c = a + n, d = b + n; if (keep && ![a, b, c, d].every((k) => keep(rows[Math.floor(k / n)][k % n]))) continue; index.push(a, b, c, b, d, c); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(at, 3)); g.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.setAttribute("paint", new T.BufferAttribute(paint, 4, true)); g.setAttribute("color", new T.BufferAttribute(tint, 3)); g.setAttribute("skinIndex", new T.BufferAttribute(bones, 4)); g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4)); g.setIndex(index); g.computeVertexNormals(); return g;
}
const curve = (list, t) => { // Catmull-Rom through rows of numbers.
  const f = t * (list.length - 1), i = Math.min(Math.floor(f), list.length - 2), u = f - i, at = (k) => list[clamp(k, 0, list.length - 1)];
  return list[0].map((_, c) => { const a = at(i - 1)[c], b = at(i)[c], d = at(i + 1)[c], e = at(i + 2)[c]; return .5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u); });
};
/** Stacked ellipses from top to bottom: [y, rx, rz, z]. `shape` may move each point. */
function shell(profile, { n = 48, steps = 4, shape = null, from = 0, to = TAU, closed = true, ...rest } = {}) {
  const rows = [], count = (profile.length - 1) * Math.max(2, Math.round(steps * detail)), N = segs(n);
  for (let r = 0; r <= count; r++) { const [y, rx, rz, z] = curve(profile, r / count), row = []; for (let i = 0; i < N; i++) { const a = from + (to - from) * i / (closed ? N : N - 1), p = V(Math.sin(a) * rx, y, z + Math.cos(a) * rz); shape?.(p, a, r / count); row.push(p); } rows.push(row); }
  return sheet(rows, { closed, ...rest });
}
/** A tube along points with a radius at each, optionally flattened. */
function tube(points, radii, { n = 12, steps = 4, flat = 1, up = V(0, 0, 1), caps = true, ...rest } = {}) {
  const list = points.map((p, i) => [p.x, p.y, p.z, Array.isArray(radii) ? radii[i] : radii]), count = (points.length - 1) * Math.max(1, Math.round(steps * detail)), N = segs(n), rows = [];
  for (let r = 0; r <= count; r++) {
    const t = r / count, [x, y, z, k] = curve(list, t), a = curve(list, Math.max(0, t - .01)), b = curve(list, Math.min(1, t + .01)), dir = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), side = up.clone().cross(dir); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); const out = dir.clone().cross(side), c = V(x, y, z);
    const ring = (s) => Array.from({ length: N }, (_, i) => { const q = i / N * TAU; return c.clone().addScaledVector(side, Math.cos(q) * k * s).addScaledVector(out, Math.sin(q) * k * s * flat); });
    if (caps && r === 0) rows.push(ring(.02).map((p) => p.addScaledVector(dir, -k * .5))); rows.push(ring(1)); if (caps && r === count) rows.push(ring(.02).map((p) => p.addScaledVector(dir, k * .5)));
  }
  return sheet(rows, rest);
}
function ball(x, y, z, r, { sx = 1, sy = 1, sz = 1, n = 14, m = 9, shape = null, ...rest } = {}) {
  const N = segs(n), M = segs(m), rows = [];
  for (let j = 0; j <= M; j++) { const t = .0001 + (PI - .0002) * j / M; rows.push(Array.from({ length: N }, (_, i) => { const a = i / N * TAU, d = V(Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a)), p = V(x + d.x * r * sx, y + d.y * r * sy, z + d.z * r * sz); shape?.(p, d); return p; })); }
  return sheet(rows, rest);
}
const join = (...parts) => mergeGeometries(parts.flat(9).filter(Boolean));
const both = (make) => [make("L", 1), make("R", -1)];
const ring = (y, rx, rz, z, r, rest = {}) => { const N = segs(40), pts = Array.from({ length: N + 1 }, (_, i) => { const a = i / N * TAU, p = V(Math.sin(a) * rx, y, z + Math.cos(a) * rz); rest.shape?.(p, a); return p; }); return tube(pts, r, { n: 6, steps: 1, caps: false, up: V(0, 1, 0), ...rest, shape: undefined }); };

// ---- the body ------------------------------------------------------------------------
// Neck to hips: [y, half width, half depth, centre z]. A long neck, square shoulders, a narrow waist and full hips.
const TORSO = [[2.02, .044, .047, .024], [1.96, .044, .045, .012], [1.905, .060, .050, .002], [1.868, .128, .058, -.002], [1.825, .172, .074, .002], [1.76, .152, .094, .012], [1.70, .146, .102, .018], [1.64, .133, .092, .012], [1.56, .115, .080, .003], [1.50, .110, .076, -.002], [1.42, .136, .090, -.010], [1.34, .164, .108, -.022], [1.27, .172, .112, -.026], [1.20, .155, .098, -.022]];
const torsoAt = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (curve(TORSO, m)[0] > y) lo = m; else hi = m; } return curve(TORSO, lo); };
const bust = (p, a, amount = 1) => { const f = Math.max(0, Math.cos(a)); p.z += amount * .030 * f * Math.exp(-(((Math.abs(p.x) - .062) / .046) ** 2) - ((p.y - 1.695) / .050) ** 2); p.z -= amount * .012 * Math.max(0, -Math.cos(a)) * Math.exp(-((p.x / .03) ** 2)) * soft(1.40, 1.55, p.y); };
const spine = (p) => { const y = p.y, hips = 1 - soft(1.33, 1.44, y), chest = soft(1.46, 1.60, y), neck = soft(1.86, 1.95, y), head = soft(1.97, 2.04, y); return { hips, spine: Math.max(0, 1 - hips - chest), chest: chest * (1 - neck), neck: neck * (1 - head), head }; };
/** Any close-fitting layer: the torso between two heights, `off` metres from the skin. */
function fitted(top, low, off, rest = {}) {
  const steps = Math.max(4, Math.round((top - low) / .035)), rows = Array.from({ length: steps + 1 }, (_, i) => { const y = mix(top, low, i / steps), [, rx, rz, z] = torsoAt(y); return [y, rx + off, rz + off, z]; });
  const shape = rest.shape; return shell(rows, { steps: 1, hold: spine, ...rest, shape: (p, a, t) => { bust(p, a); shape?.(p, a, t); } });
}
const limb = (names, side, t) => { const n = names.length, f = t * (n - 1), out = {}; names.forEach((name, i) => { out[name + side] = clamp(1 - Math.max(0, Math.abs(f - i - .5) - .32) / .36, 0, 1); }); return out; };
function sleeve(S, k, from, to, radii, rest = {}) {
  const a = joint("arm" + S), b = joint("fore" + S), c = joint("hand" + S), path = (t) => t < 0 ? a.clone().add(V(k * t * .62, -t * .02, 0)) : t < .5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, t * 2 - 1), count = radii.length, ts = radii.map((_, i) => mix(from, to, i / (count - 1)));
  return tube(ts.map(path), radii, { n: 16, steps: 3, up: V(0, 0, 1), hold: (_, t) => { const u = mix(from, to, t), root = 1 - soft(-.13, .12, u), fore = soft(.42, .58, u); return { ["fore" + S]: fore, ["arm" + S]: (1 - fore) * (1 - root), ["clav" + S]: root }; }, ...rest });
}
function leg(S, from, to, radii, rest = {}) {
  const a = joint("thigh" + S), b = joint("shin" + S), c = joint("foot" + S), path = (t) => t < .5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, t * 2 - 1), count = radii.length, ts = radii.map((_, i) => mix(from, to, i / (count - 1)));
  return tube(ts.map((t) => { const p = path(t); p.z -= .016 * Math.exp(-(((t - .66) / .12) ** 2)); return p; }), radii, { n: 18, steps: 3, up: V(0, 0, 1), hold: (_, t) => { const u = mix(from, to, t); return { ["shin" + S]: soft(.43, .57, u), ["thigh" + S]: 1 - soft(.43, .57, u), hips: .6 * (1 - soft(-.04, .07, u)) }; }, ...rest });
}
const ARM = [.040, .047, .044, .039, .034, .031, .034, .032, .028, .023, .0195], LEG = [.088, .094, .088, .077, .064, .054, .050, .054, .052, .043, .034, .028, .0265];
const span = (list, a, b, off = 0) => Array.from({ length: 7 }, (_, i) => curve(list.map((r) => [r]), mix(a, b, i / 6))[0] + off);
function hand(S, k, rest, off = 0) {
  const w = joint("hand" + S), e = joint("fore" + S), d = w.clone().sub(e).normalize(), wide = V(0, 1, 0).cross(d).normalize(), palm = w.clone().addScaledVector(d, .045), hold = { ["hand" + S]: 1 }, out = [tube([w, palm, w.clone().addScaledVector(d, .085)], [.019, .026, .022].map((r) => r + off), { n: 10, steps: 2, flat: .55, up: V(0, 1, 0), hold, ...rest })];
  for (let i = 0; i < 4; i++) { const at = palm.clone().addScaledVector(d, .034).addScaledVector(wide, (i - 1.5) * .0135), len = [.062, .074, .070, .054][i]; out.push(tube([at, at.clone().addScaledVector(d, len * .55).add(V(0, -.006, 0)), at.clone().addScaledVector(d, len).add(V(0, -.020, 0))], [.0078, .0072, .0052].map((r) => r + off), { n: 6, steps: 2, hold, ...rest })); }
  const thumb = w.clone().addScaledVector(d, .022).addScaledVector(wide, -k * .020); out.push(tube([thumb, thumb.clone().addScaledVector(d, .028).addScaledVector(wide, -k * .018), thumb.clone().addScaledVector(d, .054).addScaledVector(wide, -k * .022)], [.0095, .0085, .0060].map((r) => r + off), { n: 6, steps: 2, hold, ...rest })); return out;
}
const foot = (S, off, rest) => { const a = joint("foot" + S), t = joint("toe" + S); return tube([a.clone().add(V(0, .02, -.004)), a.clone().add(V(0, -.050, -.012)), a.clone().lerp(t, .55).add(V(0, .004, .008)), t.clone().add(V(0, .006, .004)), t.clone().add(V(0, -.006, .062))], [.030 + off, .036 + off, .034 + off, .034 + off, .012 + off], { n: 14, steps: 3, flat: .74, up: V(1, 0, 0), hold: { ["foot" + S]: 1 }, ...rest }); };

// ---- the head --------------------------------------------------------------------------
const HEAD = [0, 2.098, .040], R = [.083, .126, .100];
function sculpt(p, d, grow = 1) { // Skull, tapered jaw, chin, cheekbones, brow and nose.
  const down = Math.max(0, -d.y), front = Math.max(0, d.z); p.x = HEAD[0] + (p.x - HEAD[0]) * (1 - .30 * soft(.30, 1, down)); p.z = HEAD[2] + (p.z - HEAD[2]) * (1 - .12 * soft(.45, 1, down));
  const ax = Math.abs(d.x), g = (x, y, sx, sy) => Math.exp(-(((ax - x) / sx) ** 2) - ((d.y - y) / sy) ** 2) * front * grow;
  p.z += .012 * g(0, -.80, .34, .17) + .005 * g(.44, -.20, .20, .16) + .004 * g(.34, .34, .30, .09) - .011 * g(.38, .12, .17, .12) + .004 * g(0, -.52, .22, .12);
  p.z += .026 * grow * front * Math.exp(-((d.x / .115) ** 2)) * soft(.30, -.20, d.y) * soft(-.36, -.24, d.y);
}
const face = (x, y) => { const d = V(x / R[0], (y - HEAD[1]) / R[1], 0); d.z = Math.sqrt(Math.max(0, 1 - d.x * d.x - d.y * d.y)); const p = V(HEAD[0] + d.x * R[0], y, HEAD[2] + d.z * R[2]); sculpt(p, d); return p; };
const linear = (c) => c.map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const MAKEUP = { celine: { lip: [.80, .14, .26], iris: [.22, .46, .62], lid: [.80, .46, .48], brow: [.50, .34, .20] }, sora: { lip: [.86, .28, .48], iris: [.42, .30, .62], lid: [.62, .40, .70], brow: [.20, .13, .22] }, amara: { lip: [.62, .14, .22], iris: [.36, .20, .10], lid: [.62, .36, .16], brow: [.07, .04, .03] }, ren: { lip: [.72, .38, .36], iris: [.20, .36, .30], lid: [.52, .36, .30], brow: [.08, .08, .09] } };
function headOf(who) {
  const skin = linear(SKIN[who]), m = MAKEUP[who], hold = { head: 1 }, lid = linear(m.lid), lip = linear(m.lip), blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const shade = (p) => { const x = Math.abs(p.x), front = p.z > HEAD[2] + .03 ? 1 : 0, blush = front * Math.exp(-(((x - .050) / .020) ** 2) - ((p.y - 2.066) / .020) ** 2), eye = front * Math.exp(-(((x - .034) / .021) ** 2) - ((p.y - 2.124) / .010) ** 2); return blend(blend(skin, blend(skin, [.75, .12, .14], .5), blush * .55), lid, eye * .75); };
  const out = [ball(...HEAD, 1, { sx: R[0], sy: R[1], sz: R[2], n: 44, m: 34, hold, color: shade, shape: (p, d) => sculpt(p, d) }), shell(TORSO.slice(0, 4).map((r) => [...r]), { n: 28, steps: 3, hold: spine, color: skin })];
  for (const k of [-1, 1]) {
    const e = face(k * .034, 2.108), c = V(e.x, e.y, e.z - .0095), white = [.82, .82, .84], iris = linear(m.iris);
    out.push(ball(c.x, c.y, c.z, .0185, { sx: 1.14, sy: .58, sz: .92, hold, color: white }), ball(c.x + k * -.0006, c.y, c.z + .0122, .0092, { sy: .96, sz: .55, hold, color: iris }), ball(c.x + k * -.0006, c.y, c.z + .0158, .0042, { sz: .5, n: 8, m: 5, hold, color: [.004, .004, .006] }), ball(c.x + .0032, c.y + .0036, c.z + .0178, .0019, { n: 6, m: 4, hold, color: [3, 3, 3] }));
    const arc = (dy, h, w, dz, tilt = 0) => [-1, -.5, 0, .5, 1].map((t) => { const x = k * (.034 + t * w), y = 2.108 + dy + h * (1 - t * t) + (t > 0 ? t * t * .004 : 0) + t * tilt, q = face(x, y); return V(x, y, q.z + dz); });
    out.push(tube(arc(.0010, .0098, .0222, .0030), [.0008, .0020, .0027, .0028, .0016], { n: 6, steps: 3, hold, color: [.010, .006, .008] }), tube(arc(-.0036, -.0050, .0190, .0016), .0007, { n: 5, steps: 3, hold, color: blend(skin, [.05, .02, .02], .6) }));
    out.push(tube(arc(.0255, .0062, .0235, .0010, .0042), [.0010, .0023, .0024, .0017, .0006], { n: 6, steps: 3, flat: .6, hold, color: linear(m.brow) }));
    out.push(tube([V(k * .080, 2.122, .030), V(k * .090, 2.112, .022), V(k * .088, 2.088, .026), V(k * .079, 2.074, .034)], [.006, .011, .009, .004], { n: 8, steps: 3, flat: .5, hold, color: skin }));
  }
  const mouth = (up) => tube([-1, -.62, -.22, 0, .22, .62, 1].map((t) => { const x = t * .0238, y = 2.0320 + (up ? .0040 * (1 - t * t) - (Math.abs(t) < .1 ? .0014 : 0) : -.0052 * (1 - t * t)), q = face(x, y); return V(x, y, q.z + .0012); }), up ? [.0008, .0040, .0056, .0046, .0056, .0040, .0008] : [.0008, .0044, .0066, .0070, .0066, .0044, .0008], { n: 8, steps: 3, flat: .8, up: V(0, 1, 0), hold, color: lip });
  return join(out, mouth(true), mouth(false));
}

// ---- hair --------------------------------------------------------------------------------
/** Hair over the skull, with a hairline that rises from the nape to the forehead. */
const cap = (off, line, rest = {}) => ball(...HEAD, 1, { sx: R[0] + off, sy: R[1] + off, sz: R[2] + off, n: 44, m: 30, hold: { head: 1 }, shape: (p, d) => { sculpt(p, d, .3); const a = Math.atan2(d.x, d.z), y = Math.asin(clamp(d.y, -1, 1)); p.addScaledVector(d, .0016 * Math.sin(a * 46 + y * 5)); const over = p.y - HEAD[1] - R[1] * line((p.z - HEAD[2]) / R[2], p.x / R[0]); p.addScaledVector(d, (soft(-.012, .010, over) - 1) * (off + .012)); }, // Below the hairline it sinks under the scalp.
  look: (p) => [.72 + .22 * soft(2.10, 2.22, p.y), 0, 0, 0], ...rest });
/** A curtain of hair hanging from the crown and open at the face. */
const curtain = (rows, open, wave, rest = {}) => shell(rows, { n: 64, steps: 4, closed: false, from: open, to: TAU - open, hold: (p) => { const k = soft(2.00, 1.86, p.y); return { head: 1 - .8 * k, chest: .8 * k }; }, look: (p) => [.62 + .34 * soft(1.75, 2.16, p.y), 0, .35 * soft(1.98, 1.72, p.y), 0], shape: (p, a) => { const k = 1 + wave * Math.sin(a * 5 + p.y * 42) * soft(2.17, 2.02, p.y) + .010 * Math.sin(a * 48); p.x *= k; p.z = HEAD[2] + (p.z - HEAD[2]) * k; }, ...rest });
const WAVES = [[2.232, .030, .045, .030], [2.212, .078, .090, .034], [2.150, .104, .118, .032], [2.06, .115, .112, .022], [1.97, .120, .096, .008], [1.88, .134, .088, -.012], [1.79, .126, .070, -.036], [1.72, .070, .034, -.056]];
const BOB = [[2.234, .030, .045, .034], [2.214, .080, .094, .038], [2.150, .106, .124, .038], [2.07, .114, .122, .034], [2.00, .114, .112, .030], [1.965, .098, .094, .028]];
const STYLES = {
  celine: () => [cap(.012, (z) => .02 + .50 * z), curtain(WAVES, .80, .045)],
  sora() { // A sculpted high ponytail held by a gold cuff.
    const tail = [-1, 0, 1].map((k) => tube([V(0, 2.215, -.045), V(k * .012, 2.262, -.100), V(k * .030, 2.215, -.165), V(k * .036, 2.05, -.185), V(k * .030, 1.88, -.165), V(k * .010, 1.72, -.180)], [.020, .034, .042, .040, .032, .004], { n: 14, steps: 5, hold: (p) => { const s = soft(2.05, 1.80, p.y) * .6; return { head: 1 - s, chest: s }; }, look: (p) => [.66 + .3 * soft(1.9, 2.25, p.y), 0, .7 * soft(2.1, 1.75, p.y), 0] }));
    return [cap(.009, (z) => .02 + .50 * z), tail, tube([V(0, 2.212, -.040), V(0, 2.240, -.070)], .025, { n: 14, steps: 2, hold: { head: 1 }, look: [.9, 1, 0, 0] })];
  },
  amara() { // A thick plait laid around the head as a crown: leaves crossing over and under.
    const at = (a, y, r) => V(Math.sin(a) * (.092 + r), 2.176 - .020 * Math.cos(a) * -1 + y, HEAD[2] - .006 + Math.cos(a) * (.106 + r)), leaves = Array.from({ length: 34 }, (_, i) => { const a = i / 34 * TAU, k = i % 2 ? 1 : -1; return tube([at(a - .24, k * .022, .000), at(a - .02, k * .010, .016), at(a + .20, k * -.010, .006)], [.005, .0165, .005], { n: 8, steps: 4, up: V(0, 1, 0), hold: { head: 1 }, look: (p, t) => [.60 + .40 * Math.sin(t * PI), 0, 0, 0] }); });
    return [cap(.012, (z) => .02 + .47 * z), leaves, ball(0, 2.05, -.078, .042, { sx: 1.2, hold: { head: 1 }, look: [.7, 0, 0, 0] })];
  },
  ren: () => [cap(.012, (z, x) => .02 + (.52 + .10 * x) * z), curtain(BOB, .92, .006), tube([V(-.030, 2.216, .108), V(.030, 2.196, .150), V(.070, 2.150, .134), V(.094, 2.09, .090), V(.096, 2.02, .070)], [.020, .034, .034, .024, .004], { n: 14, steps: 5, flat: .30, up: V(0, 1, 0), hold: { head: 1 }, look: [.9, 0, 0, 0] })],
};

/** Everything `Figure` needs for one person, under the names the baked set uses. */
export function generated(who) {
  const skin = linear(SKIN[who]), dressed = { color: skin }, low = (g) => g;
  return {
    [who + "_head"]: headOf(who), [who + "_hair"]: join(STYLES[who]()),
    body_shoulders: join(shell(TORSO.slice(2, 8), { steps: 5, n: 48, shape: bust, hold: spine, ...dressed })), body_bodice: fitted(1.66, 1.22, -.003, dressed), body_torso: join(fitted(1.765, 1.21, .006, { look: (p) => [.84, soft(1.752, 1.762, p.y), 0, 0], shape: (p, a) => { if (p.y > 1.72) p.y += .020 * Math.cos(a * 2) * Math.max(0, Math.cos(a)); } }), both((S) => leg(S, .02, .22, span(LEG, .02, .22, .008), { look: [.8, 0, 0, 0] }))),
    body_upperarms: join(both((S, k) => sleeve(S, k, -.24, .56, [.020, .036, .0445, .0455, .043, .039, .035, .0315, .033], { ...dressed, n: 20 }))), body_forearms: join(both((S, k) => sleeve(S, k, .54, 1, span(ARM, .54, 1), dressed))), body_hands: join(both((S, k) => hand(S, k, dressed))),
    body_thighs: join(both((S) => leg(S, -.02, .56, span(LEG, 0, .56), dressed))), body_shins: join(both((S) => leg(S, .54, 1, span(LEG, .54, 1), dressed))), body_feet: join(both((S) => foot(S, 0, dressed))),
  };
}

// ---- garments ----------------------------------------------------------------------------
/** Skirts follow the hips at the top and share each thigh and shin below. */
const stride = (p) => { const l = soft(-.13, .13, p.x), k = soft(1.33, 1.10, p.y) * .90, s = soft(.86, .62, p.y) * k; return { hips: 1 - k, thighL: l * (k - s), thighR: (1 - l) * (k - s), shinL: l * s, shinR: (1 - l) * s }; };
/** A skirt whose hem ripples: `folds` waves reach `depth` at the bottom edge. */
const flare = (rows, { folds = 12, depth = .05, sharp = false, sway = .7, hem = 1, sparkle = .3, n = 120, hold = stride, ...rest } = {}) => shell(rows, { n, hold, shape: (p, a, t) => { const w = sharp ? Math.asin(Math.sin(a * folds)) * .64 : Math.sin(a * folds) + .4 * Math.sin(a * folds * 1.62 + 1), k = 1 + depth * w * soft(0, 1, t); p.x *= k; p.z *= k; }, look: (p, t, a) => { const w = Math.cos(a * TAU * folds); return [.80 + .16 * w * t, hem && t > .955 ? 1 : 0, sway * t, sparkle]; }, ...rest });
const sweetheart = (p, a, t) => { if (t < .2) p.y += (.026 * Math.cos(clamp(Math.abs(p.x) / .065 - 1, -1, 1) * PI) - .012) * Math.max(0, Math.cos(a)) * (1 - t / .2); };
const corset = (sparkle, low = 1.44) => [fitted(1.765, low, .010, { n: 60, shape: sweetheart, look: (p, t) => [.92, t < .03 ? 1 : 0, 0, sparkle] }), [-.075, 0, .075].map((x) => tube([1.72, 1.64, 1.56, 1.47].map((y) => { const [, rx, rz, z] = torsoAt(y), a = Math.asin(clamp(x / rx, -1, 1)), p = V(x, y, z + Math.cos(a) * (rz + .010)); bust(p, a); p.z += .002; return p; }), .0026, { n: 5, steps: 3, hold: spine, look: [.9, 1, 0, 0] }))];
const belt = (y = 1.485, wide = .020) => { const [, rx, rz, z] = torsoAt(y), out = [shell([[y + wide, rx + .013, rz + .013, z], [y + wide * .8, rx + .018, rz + .018, z], [y - wide * .8, rx + .018, rz + .018, z], [y - wide, rx + .013, rz + .013, z]], { n: 44, steps: 1, hold: spine, look: [1, 1, 0, 0] })]; for (let i = -3; i <= 3; i++) { const a = i * .26; out.push(ball(Math.sin(a) * (rx + .020), y, z + Math.cos(a) * (rz + .020), i ? .010 : .019, { sz: .6, n: 8, m: 5, hold: spine, look: [1, i ? 0 : .3, 0, 1] })); } return out; };
/** A tailored jacket with a deep V, shaped shoulders, full sleeves and rolled lapels. */
function jacket({ low, off = .018, peak = 0, sparkle = 0, cuff = .034 }) {
  const vee = (y) => Math.max(.004, Math.min(.066, (y - 1.50) * .34));
  const shape = (p) => { const s = Math.exp(-(((Math.abs(p.x) - .185) / .050) ** 2) - ((p.y - 1.845) / .050) ** 2); p.y += s * (.014 + peak); p.x += Math.sign(p.x) * s * (.010 + peak * .5); if (p.y < 1.40) { const f = (1.40 - p.y) * .28; p.x *= 1 + f; p.z *= 1 + f; } };
  const front = (x, y) => { const [, rx, rz, z] = torsoAt(y), a = Math.asin(clamp(x / (rx + off), -1, 1)), p = V(x, y, z + Math.cos(a) * (rz + off)); bust(p, a); return p; };
  // The seam runs down the front, so both edges can follow the V exactly.
  const open = (p, a, t) => { shape(p); const v = vee(p.y); if (p.y > 1.50 && a !== 0 && p.z > .01 && Math.abs(p.x) < v) { const q = front((a < PI ? 1 : -1) * v, p.y); p.x = q.x; p.z = Math.max(q.z, .02); } };
  const lapel = (k) => sheet(Array.from({ length: 15 }, (_, i) => { const t = i / 14, y = mix(1.500, 1.865, t), w = (.014 + .074 * Math.sin(Math.min(1, t * 1.22) * PI * .56)) * (t > .70 && t < .76 ? .72 : 1); return [0, .25, .5, .75, 1].map((u) => { const x = vee(y) + w * u, q = front(k * Math.min(x, .165), y + u * w * .28); q.z += .006 + .010 * Math.sin(Math.min(1, u * 1.1) * PI); return q; }); }), { closed: false, hold: spine, look: (p, t, u) => [.98, u > .7 ? 1 : 0, 0, sparkle + .25] });
  return [fitted(1.880, low, off, { n: 84, closed: false, from: .0001, to: TAU - .0001, shape: open, look: (p, t) => [.90, t > .975 ? 1 : 0, 0, sparkle] }), both((S, k) => sleeve(S, k, -.15, 1.0, [.040, .056 + peak * .30, .062 + peak * .24, .055, .050, .046, .042, .037, cuff], { n: 20, look: (p, t) => [.88, t > .97 ? 1 : 0, 0, sparkle * .6] })), both((S, k) => lapel(k)), ball(...Object.values(front(0, 1.492)), .013, { sz: .6, n: 10, m: 6, hold: spine, look: [1, 1, 0, 0] })];
}
const camisole = (sparkle = .9) => fitted(1.700, 1.44, .006, { look: (p, t) => [.9, t < .04 ? 1 : 0, 0, sparkle], keep: (p) => p.z > 0 });
const trousers = (flareOut, rest = {}) => [fitted(1.47, 1.20, .012, rest), both((S) => leg(S, 0, .985, LEG.map((r, i) => r + .010 + flareOut * soft(6, 12, i)), { n: 22, caps: false, ...rest }))];
const boot = (S, k, top, look = [.9, 0, 0, 0]) => { const a = joint("foot" + S), hold = { ["foot" + S]: 1 }; return [leg(S, top, 1.0, span(LEG, top, 1, .009), { caps: false, look: (p, t) => [.9, t < .03 ? 1 : 0, 0, 0] }), foot(S, .008, { look }), tube([a.clone().add(V(0, -.075, -.020)), V(a.x, .004, a.z - .030)], [.019, .0065], { n: 8, steps: 2, hold, look: [1, 1, 0, 0] }), tube([joint("toe" + S).add(V(0, -.024, -.03)), joint("toe" + S).add(V(0, -.022, .058))], [.030, .014], { n: 10, steps: 2, flat: .22, up: V(1, 0, 0), hold, look: [.5, 0, 0, 0] })]; };
/** One butterfly wing: a membrane inside its outline, veins, a jewelled edge. */
function wing(k, outline, root, tilt) {
  const hold = { chest: 1 }, N = 40, edge = Array.from({ length: N + 1 }, (_, i) => { const [x, y] = curve(outline, i / N); return V(k * x, y, -.115 - Math.abs(x) * tilt); }), hub = V(k * root[0], root[1], -.115), at = (i, s) => hub.clone().lerp(edge[i], s).add(V(0, 0, -.022 * Math.sin(s * PI)));
  const veins = [5, 11, 17, 23, 29, 35].map((i) => tube([0, .35, .7, .97].map((s) => at(i, s)), [.0065, .0045, .0034, .0022], { n: 5, steps: 3, hold, look: (p, t) => [1, .85, .3 * t, .4] })), dots = [8, 14, 20, 26, 32].map((i) => { const p = at(i, .84); return ball(p.x, p.y, p.z, .011, { n: 7, m: 4, hold, look: [1, 0, .25, 1] }); });
  return [sheet([.03, .25, .5, .75, 1].map((s) => edge.map((_, i) => at(i, s))), { closed: false, hold, look: (p, t) => [.92, 0, .3 * t, .35 + .5 * soft(.6, 1, t)] }), tube(edge, .0055, { n: 6, steps: 1, hold, look: [1, .85, .3, .5] }), veins, dots];
}
const UPPER = [[.02, 1.74], [.16, 1.98], [.42, 2.24], [.68, 2.30], [.76, 2.16], [.68, 1.95], [.50, 1.76], [.28, 1.66], [.02, 1.68]], LOWER = [[.02, 1.68], [.24, 1.64], [.44, 1.56], [.52, 1.40], [.46, 1.22], [.34, 1.12], [.22, 1.22], [.12, 1.42], [.02, 1.62]];
const tiers = (list, rest) => list.map(([y, r, y2, r2], i) => flare([[y, r, r * .86, -.012], [mix(y, y2, .45), mix(r, r2, .34), mix(r, r2, .34) * .9, -.012], [y2, r2, r2 * .95, -.012]], { sway: .5 + i * .12, ...rest }));
const MAKE = {
  gown: () => [corset(.9), belt(), flare([[1.475, .118, .086, -.004], [1.38, .164, .110, -.018], [1.27, .188, .128, -.024], [1.10, .176, .132, -.012], [.90, .158, .130, .004], [.70, .164, .146, .012], [.62, .186, .172, .012]], { folds: 7, depth: .012, sway: .25, hem: 0, sparkle: .5 }), tiers([[.68, .166, .42, .310], [.50, .215, .22, .400], [.32, .270, .03, .500]], { folds: 13, depth: .075, sparkle: .22 }), both((S, k) => [sleeve(S, k, .40, 1.0, span(ARM, .40, 1, .0085).map((r, i) => r + [.004, .006, .006, .004, .002, 0, 0][i]), { caps: false, look: (p, t) => [.95, t < .04 ? 1 : 0, 0, .15] }), hand(S, k, {}, .0022)]), [0, 1, 2].map((i) => tube([V(-.150, 1.455 - i * .030, .035), V(-.05, 1.425 - i * .040, .098), V(.07, 1.375 - i * .046, .100), V(.165, 1.335 - i * .050, .030)], [.010, .017, .017, .010], { n: 8, steps: 4, flat: .6, hold: spine, look: [1, 0, 0, .1] })), ball(.166, 1.315, .030, .020, { sz: .6, n: 10, m: 6, hold: spine, look: [1, 1, 0, .6] })],
  suit: () => [jacket({ low: 1.24 }), camisole(), trousers(.050, { look: (p) => [.86, 0, .2 * soft(.5, .1, p.y), 0] }), [1.43, 1.36].flatMap((y) => [-1, 1].map((k) => ball(k * .042, y, torsoAt(y)[3] + torsoAt(y)[2] + .024, .010, { n: 8, m: 5, sz: .5, hold: spine, look: [1, 1, 0, 0] })))],
  cyber: () => [jacket({ low: 1.500, peak: .040, sparkle: .35, cuff: .046 }), camisole(1), belt(1.475, .017), flare([[1.485, .120, .088, -.004], [1.38, .184, .134, -.014], [1.24, .244, .196, -.014], [1.06, .300, .262, -.010]], { folds: 26, depth: .055, sharp: true, sway: .45, sparkle: .4, n: 156 }), flare([[1.46, .126, .094, -.004], [1.28, .19, .15, -.014], [1.10, .235, .20, -.010]], { folds: 9, depth: .03, hem: 0, sway: .35, sparkle: 0, n: 60, look: [.45, 0, .2, 0] })],
  mini: () => [corset(.6), belt(1.48, .013), tiers([[1.475, .122, 1.30, .250], [1.36, .176, 1.17, .300], [1.24, .205, 1.03, .345]], { folds: 15, depth: .07 }), both((S, k) => sleeve(S, k, -.04, .28, [.050, .092, .104, .086, .045], { n: 28, hold: { ["arm" + S]: .85, ["clav" + S]: .15 }, look: (p, t) => [.92, t > .93 ? 1 : 0, 0, .1] }))],
  cape: () => shell([[1.900, .078, .066, -.004], [1.865, .150, .082, -.012], [1.80, .212, .112, -.028], [1.55, .250, .165, -.052], [1.0, .330, .260, -.110], [.45, .430, .370, -.180], [.07, .520, .470, -.240]], { n: 110, closed: false, from: .84, to: TAU - .84, hold: (p) => { const k = soft(1.5, .6, p.y) * .35; return { chest: 1 - k, hips: k }; }, shape: (p, a, t) => { const k = 1 + .055 * soft(.1, 1, t) * (Math.sin(a * 13) + .4 * Math.sin(a * 21)); p.x *= k; p.z *= k; }, look: (p, t, i) => [.92, t > .985 || t < .02 || i < .006 || i > .985 ? 1 : 0, t * .95, .30] }),
  wings: () => [both((S, k) => [wing(k, UPPER, [.02, 1.71], .24), wing(k, LOWER, [.02, 1.66], .20)]), ball(0, 1.69, -.118, .026, { sy: 1.6, sz: .6, hold: { chest: 1 }, look: [1, .5, 0, 1] })],
  hat: () => { const tip = (p) => { const y = p.y - 2.19, x = p.x; p.y += x * .10 - (p.z - .04) * .14; p.x -= y * .1; }, hold = { head: 1 }; return [shell([[2.306, .012, .012, .036], [2.302, .070, .078, .036], [2.284, .098, .110, .036], [2.24, .102, .114, .038], [2.186, .106, .118, .040], [2.182, .170, .186, .040], [2.176, .235, .256, .040], [2.158, .290, .314, .040], [2.150, .294, .318, .040]], { n: 64, steps: 3, hold, shape: (p, a, t) => { p.y += .024 * Math.sin(a * 2 + .7) * soft(.5, 1, t); tip(p); }, look: (p, t) => [.95, t > .97 ? .6 : 0, 0, 0] }), shell([[2.224, .108, .120, .039], [2.190, .110, .122, .040]], { n: 48, steps: 1, hold, shape: tip, look: [1, 1, 0, 0] })]; },
  tiara: () => { const hold = { head: 1 }, at = (a, y, r = 0) => V(Math.sin(a) * (.092 + r), y, .046 + Math.cos(a) * (.108 + r)), arc = Array.from({ length: 21 }, (_, i) => (i / 20 - .5) * 3.4); return [tube(arc.map((a) => at(a, 2.196)), .0042, { n: 6, steps: 1, hold, look: [1, 1, 0, 0] }), [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => { const h = .026 + .036 * (1 - Math.abs(i) / 4.6), a = i * .30; return [tube([at(a - .13, 2.198), at(a, 2.198 + h * .72, .004), at(a + .13, 2.198)], .0024, { n: 5, steps: 3, hold, look: [1, 1, 0, 0] }), ball(...at(a, 2.198 + h, .005).toArray(), .0088 - Math.abs(i) * .0007, { sy: 1.4, n: 6, m: 4, hold, look: [1, 0, 0, 1] })]; })]; },
  pearls: () => { const row = (y, rx, rz, z, dip, r, hold) => { const n = Math.floor(TAU * (rx + rz) / 2 / (r * 2)); return Array.from({ length: n }, (_, i) => { const a = i / n * TAU, f = Math.max(0, Math.cos(a)); return ball(Math.sin(a) * rx, y - dip * f, z + Math.cos(a) * rz + dip * f * .42, r, { n: 8, m: 6, hold, look: [1, 0, 0, .2] }); }); }; return [row(1.968, .052, .053, .014, .006, .0088, { neck: 1 }), row(1.949, .055, .055, .010, .009, .0092, { neck: 1 }), row(1.929, .062, .058, .006, .013, .0098, { neck: .7, chest: .3 }), row(1.900, .084, .062, .000, .085, .0090, { neck: .2, chest: .8 }), ball(0, 1.788, .108, .016, { sy: 1.5, sz: .7, n: 8, m: 5, hold: { chest: 1 }, look: [1, 1, 0, .4] })]; },
  shades: () => { const hold = { head: 1 }; return [both((S, k) => { const c = face(k * .035, 2.108), rim = Array.from({ length: 21 }, (_, i) => { const a = i / 20 * TAU, x = .031 * Math.cos(a) + .008 * Math.max(0, Math.cos(a)) * Math.max(0, Math.sin(a)), y = .024 * Math.sin(a) + .012 * Math.max(0, Math.cos(a) * Math.sin(a)); return V(k * (.036 + x), 2.108 + y, c.z + .014 - Math.max(0, x) * .55); }); return [tube(rim, .0034, { n: 6, steps: 1, caps: false, hold, look: [1, 1, 0, 0] }), sheet([rim.map((p) => p.clone().lerp(V(k * .036, 2.108, c.z + .018), .98)), rim], { closed: false, hold, look: [.14, 0, 0, .3] }), tube([rim[0], V(k * .084, 2.118, .090), V(k * .088, 2.114, .030)], .0030, { n: 5, steps: 3, hold, look: [1, 1, 0, 0] })]; }), tube([V(-.008, 2.116, .150), V(0, 2.120, .152), V(.008, 2.116, .150)], .0028, { n: 5, steps: 2, hold, look: [1, 1, 0, 0] })]; },
  heels: () => both((S, k) => { const a = joint("foot" + S), hold = { ["foot" + S]: 1 }; return [foot(S, .006, { keep: (p) => p.y < .060 + Math.max(0, .02 - p.z) * .9, look: [.95, 0, 0, .3] }), tube([a.clone().add(V(0, -.080, -.022)), V(a.x, .003, a.z - .032)], [.017, .0050], { n: 8, steps: 2, hold, look: [1, 1, 0, 0] }), ring(a.y - .012, .034, .036, a.z - .004, .0035, { hold, look: [1, 1, 0, 0], shape: (p) => { p.x += a.x; } })]; }),
  boots: () => both((S, k) => boot(S, k, .56)), booties: () => both((S, k) => boot(S, k, .88)),
  studio_b: () => [fitted(1.955, 1.40, .010, { n: 56, look: (p, t) => [.92, t < .03 ? 1 : 0, 0, 0] }), both((S, k) => sleeve(S, k, -.15, .985, [.046, .056, .055, .050, .045, .041, .043, .040, .035, .029], { look: (p, t) => [.88, t > .93 ? 1 : 0, 0, 0] })), belt(1.47, .012), trousers(.022, { look: [.66, 0, 0, 0] })],
  studio_a: () => [MAKE.studio_b(), flare([[1.47, .134, .102, -.002], [1.30, .196, .136, -.018], [1.12, .216, .160, -.010], [.96, .232, .180, -.006]], { folds: 5, depth: .03, sway: .4, sparkle: 0, look: (p, t) => [.95, 1, .35 * t, 0] })],
};
/** One garment in the rest pose. */
export const garment = (kind) => join((MAKE[kind] ?? MAKE.studio_b)());

// ---- seated guests -------------------------------------------------------------------------
/** A front-row guest with every hairstyle, hat, pair of sunglasses and phone, tagged like guests.py. */
export function generatedGuest(kind) {
  detail = .42;
  try {
    const [SKIN_, HAIR, CLOTH, SHIRT, ACCENT, SHOE, LENS, LIPS, SCREEN, PHONE] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], as = (k, option = 0) => ({ tag: [k, option] }), hold = { head: 1 }, dress = kind === "a", out = [];
    out.push(ball(...HEAD, 1, { sx: R[0], sy: R[1], sz: R[2], n: 26, m: 22, hold, shape: (p, d) => sculpt(p, d), ...as(SKIN_) }), shell(TORSO.slice(0, dress ? 6 : 4), { n: 26, steps: 5, hold: spine, ...as(SKIN_) }));
    out.push(dress ? [fitted(1.765, 1.22, .008, { n: 30, ...as(CLOTH) }), both((S) => leg(S, 0, .62, span(LEG, 0, .62, .020), { n: 16, ...as(CLOTH) })), both((S) => leg(S, .55, 1, span(LEG, .55, 1), { n: 14, ...as(SKIN_) }))] : [fitted(1.89, 1.22, .020, { n: 34, keep: (p) => p.z < .02 || Math.abs(p.x) > Math.min(.055, (p.y - 1.50) * .30), ...as(CLOTH) }), fitted(1.89, 1.46, .006, { n: 24, ...as(SHIRT) }), both((S) => leg(S, 0, .98, span(LEG, 0, .98, .018), { n: 16, ...as(CLOTH) }))]);
    out.push(both((S, k) => [sleeve(S, k, -.14, 1, [.036, .045, .046, .042, .036, .033, .034, .030, .025, .020].map((r) => r + (dress ? 0 : .013)), { n: 14, ...as(dress ? SKIN_ : CLOTH) }), hand(S, k, as(SKIN_)), foot(S, .006, as(SHOE))]));
    const short = cap(.012, (z) => .02 + .50 * z, as(HAIR)); out.push(short, curtain(BOB, .84, .012, as(HAIR, 1)), curtain(WAVES, .86, .045, as(HAIR, 2)), ball(0, 2.215, -.040, .056, { hold, ...as(HAIR, 3) }), ball(0, 2.150, .005, .152, { sy: .96, n: 26, m: 18, hold, shape: (p, d) => { p.addScaledVector(d, .010 * Math.sin(d.x * 11) * Math.sin(d.y * 11 + 1) * Math.sin(d.z * 11)); }, keep: (p) => p.z < .045 || p.y > 2.165, ...as(HAIR, 5) }));
    out.push(shell([[2.300, .014, .014, .036], [2.292, .086, .096, .036], [2.186, .106, .118, .040], [2.178, .190, .206, .040], [2.150, .300, .322, .040]], { n: 40, steps: 3, hold, shape: (p, a, t) => { p.y += .024 * Math.sin(a * 2 + .7) * soft(.5, 1, t) + p.x * .12; }, ...as(ACCENT, 4) }), shell([[2.222, .108, .120, .039], [2.190, .110, .122, .040]], { n: 30, steps: 2, hold, shape: (p) => { p.y += p.x * .12; }, ...as(SHOE, 4) }));
    out.push(tube([V(-.019, 2.038, face(-.019, 2.038).z), V(0, 2.037, face(0, 2.037).z + .002), V(.019, 2.038, face(.019, 2.038).z)], [.001, .007, .001], { n: 12, steps: 4, hold, ...as(LIPS) }));
    for (const k of [-1, 1]) { const e = face(k * .034, 2.108); out.push(ball(e.x, e.y, e.z, .015, { sx: 1.1, sy: .45, sz: .28, n: 14, m: 10, hold, ...as(SHOE) }), ball(e.x, e.y, e.z + .006, .032, { sy: .78, sz: .34, n: 18, m: 12, hold, ...as(LENS, 6) })); }
    // The handset sits in the right hand along the forearm, screen towards its owner.
    const w = joint("handR"), up = w.clone().sub(joint("foreR")).normalize(), wide = V(0, 1, 0).cross(up).normalize(), thick = up.clone().cross(wide), grip = { handR: 1 }, at = (u, v, d) => w.clone().addScaledVector(up, .135 + v * .080).addScaledVector(wide, u * .040).addScaledVector(thick, .030 + d);
    const slab = (d, s, flip, o) => sheet((flip ? [1, -1] : [-1, 1]).map((v) => [-1, 1].map((u) => at(u * s, v * s, d))), { closed: false, hold: grip, ...o }); out.push(slab(.006, 1, false, as(PHONE, 7)), slab(-.006, 1, true, as(PHONE, 7)), slab(-.0075, .92, true, as(SCREEN, 7)), slab(.0075, .92, false, as(SCREEN, 7)));
    return join(out);
  } finally { detail = 1; }
}
