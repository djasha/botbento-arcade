// The Riviera arch garland: roses, bougainvillea and olive leaves grown from curved petals.
// Everything is plain merged geometry with painted vertices, so it joins the venue's
// vertex-lit trim batch and adds no draw call, texture or shader.
import * as T from "three";

const TAU = Math.PI * 2, mix = T.MathUtils.lerp;
const ROSES = [
  ["#6d0420", "#cf1238"], // crimson
  ["#a3182f", "#ff7468"], // sunset coral
  ["#c23f62", "#ffb0b4"], // coral pink
  ["#dc8f3a", "#fff4d6"], // cream gold
].map(pair => pair.map(c => new T.Color(c)));
const BRACTS = [["#a00b46", "#e8306a"], ["#c22c50", "#ff7f86"], ["#d8608a", "#ffc0c4"]].map(pair => pair.map(c => new T.Color(c)));
const LEAVES = [["#1f3d22", "#5f8a4c"], ["#174234", "#3f8a64"], ["#3a4a26", "#93a65e"]].map(pair => pair.map(c => new T.Color(c)));
const CREAM = new T.Color("#fff3cf");

/** A small seeded sequence: every client grows the same garland. */
function sequence(seed) { return () => (seed = seed * 16807 % 2147483647) / 2147483647; }

/** Collects shaded patches. `shade` runs from 0 (deep in the bloom) to 1 (the lit petal edge). */
class Patch {
  constructor() { this.p = []; this.n = []; this.s = []; this.i = []; }
  /** Adds a grid of points; `at(u, v)` returns [x, y, z, shade], u in -1..1 and v in 0..1. */
  grid(nu, nv, at) {
    const base = this.p.length / 3, pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(at(i / nu * 2 - 1, j / nv));
    const at3 = (i, j) => pts[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at3(i, j), a = at3(i - 1, j), b = at3(i + 1, j), c = at3(i, j - 1), d = at3(i, j + 1);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      let l = Math.hypot(x, y, z) || 1; if (y < 0) l = -l;
      x /= l; y /= l; z /= l;
      // Lean each normal towards the round of the whole bloom, which reads as soft, thick petals.
      const r = Math.hypot(p[0], p[1] + .35, p[2]) || 1;
      x += p[0] / r; y += (p[1] + .35) / r; z += p[2] / r;
      const k = Math.hypot(x, y, z) || 1;
      this.p.push(p[0], p[1], p[2]); this.n.push(x / k, y / k, z / k); this.s.push(p[3]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
    return this;
  }
}

/** One cupped petal that rises from the heart and rolls outwards at its lip. */
function petal(patch, turn, { length, half, from, to, base = .06, lift = 0, dark = 0 }, nu, nv) {
  const spine = [[base, lift]];
  for (let j = 1; j <= 8; j++) { const v = j / 8, a = mix(from, to, v * v), last = spine[j - 1]; spine.push([last[0] + Math.sin(a) * length / 8, last[1] + Math.cos(a) * length / 8]); }
  patch.grid(nu, nv, (u, v) => {
    // The lip is round: its corners sit lower than its middle.
    const w = v * (1 - .22 * u * u * v), k = Math.min(7.999, w * 8), i = Math.floor(k), f = k - i;
    const r = mix(spine[i][0], spine[i + 1][0], f), h = mix(spine[i][1], spine[i + 1][1], f);
    const a = turn + u * half * (1 - .30 * v * v), edge = 1 + .05 * u * u;
    return [Math.cos(a) * r * edge, h, Math.sin(a) * r * edge, Math.max(0, (.10 + .90 * v ** 1.25) * (1 - dark))];
  });
}

/** An open garden rose of three petal rings around a closed heart, one unit across its radius. */
function rose(rnd, high) {
  const patch = new Patch(), spin = rnd() * TAU, open = .85 + rnd() * .3;
  const ring = (n, offset, shape, nu = 2) => { for (let i = 0; i < n; i++) petal(patch, spin + offset + (i + (rnd() - .5) * .18) * TAU / n, { ...shape, length: shape.length * (.94 + rnd() * .12) }, nu, 2); };
  ring(5, 0, { length: .98, half: .82, from: .75 * open, to: 1.95 * open, base: .10, lift: 0 }, high ? 3 : 2); // only the outer ring shows its rim
  ring(4, .6, { length: .78, half: .92, from: .34 * open, to: 1.35 * open, base: .08, lift: .08, dark: .10 });
  ring(3, .2, { length: .60, half: 1.15, from: .10, to: .72 * open, base: .07, lift: .14, dark: .22 });
  // The furled heart.
  patch.grid(5, 1, (u, v) => { const a = u * Math.PI * 1.35, r = mix(.15, .055 + .07 * Math.abs(u), v); return [Math.cos(a + spin) * r, .20 + v * (.40 + .05 * u), Math.sin(a + spin) * r, .12 + .42 * v]; });
  return patch;
}

/** A dome of bougainvillea: papery three-bract florets, each with a tiny cream flower. */
function bougainvillea(rnd, high) {
  const patch = new Patch(), count = high ? 6 : 5, q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), dir = new T.Vector3(), v3 = new T.Vector3();
  for (let f = 0; f < count; f++) {
    const a = f * 2.399 + rnd() * .3, tip = f ? .55 + .5 * Math.sqrt(f / count) : 0, size = .56 + rnd() * .12, spin = rnd() * TAU;
    dir.set(Math.cos(a) * Math.sin(tip), Math.cos(tip), Math.sin(a) * Math.sin(tip)); q.setFromUnitVectors(up, dir);
    const put = (x, y, z, s) => { v3.set(x, y, z).multiplyScalar(size).applyQuaternion(q).addScaledVector(dir, .42).setY(v3.y - .12); return [v3.x, v3.y, v3.z, s]; };
    for (let i = 0; i < 3; i++) {
      const turn = spin + i * TAU / 3, c = Math.cos(turn), s = Math.sin(turn);
      patch.grid(2, 2, (u, v) => {
        // An ovate bract, folded along its midrib and cupped around the flower.
        const w = Math.sin(Math.PI * Math.min(1, .10 + v * .90) ** .72) * .46 * u, r = .05 + v * .92, y = .10 + Math.sin(v * 1.9) * .42 + Math.abs(w) * .34;
        return put(c * r - s * w, y, s * r + c * w, .18 + .74 * v + .08 * Math.abs(u));
      });
    }
    patch.grid(3, 1, (u, v) => { const t = u * Math.PI; return put(Math.cos(t) * .10 * v, .52 - .10 * v, Math.sin(t) * .10 * v, 2); });
  }
  return patch;
}

/** A pointed olive leaf with a folded midrib, lying along +x. */
function leaf(rnd) {
  const curl = .2 + rnd() * .35;
  return new Patch().grid(2, 2, (u, v) => { const w = Math.sin(Math.PI * Math.min(1, .06 + v * .94) ** .85) * .19 * u; return [v, Math.sin(v * 2.4) * curl * .5 + Math.abs(w) * .55, w, .15 + .7 * v * (1 - .35 * Math.abs(u)) + (u ? 0 : .12)]; });
}

class Bed {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.q = new T.Quaternion(); this.spin = new T.Quaternion(); this.v = new T.Vector3(); this.k = new T.Color(); }
  /** Stamps a patch at `at`, its +y turned to `axis`. */
  plant(patch, at, axis, spin, size, [deep, light], tone = 1) {
    const { p, n, c, i, q, v, k } = this, base = p.length / 3;
    q.setFromUnitVectors(UP, axis).multiply(this.spin.setFromAxisAngle(UP, spin));
    for (let j = 0; j < patch.s.length; j++) {
      v.fromArray(patch.p, j * 3).multiplyScalar(size).applyQuaternion(q).add(at); p.push(v.x, v.y, v.z);
      v.fromArray(patch.n, j * 3).applyQuaternion(q); n.push(v.x, v.y, v.z);
      if (patch.s[j] > 1) k.copy(CREAM); else k.copy(deep).lerp(light, patch.s[j]).multiplyScalar(tone * (.62 + .38 * patch.s[j]));
      c.push(k.r, k.g, k.b);
    }
    for (const j of patch.i) i.push(base + j);
  }
  build() {
    const g = new T.BufferGeometry();
    for (const [name, list] of [["position", this.p], ["normal", this.n], ["color", this.c]]) g.setAttribute(name, new T.Float32BufferAttribute(list, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(this.p.length / 3 * 2), 2));
    return g.setIndex(this.i);
  }
}
const UP = new T.Vector3(0, 1, 0);

/**
 * A garland along the face of an arch whose opening springs at height `rise`.
 * Returns `petals` and `leaves` geometry and the positions of its fairy lights.
 */
export function garland({ high = true, radius = 3.62, rise = 2.65, foot = .25, z = 0 } = {}) {
  const rnd = sequence(90210), petals = new Bed(), leaves = new Bed(), lights = [];
  const leg = rise - foot, bow = Math.PI * radius, total = bow + leg * 2;
  const at = new T.Vector3(), out = new T.Vector3(), axis = new T.Vector3(), centre = new T.Vector3();
  /** Centre line at distance s, with `out` pointing away from the opening. Returns the swag's half width there. */
  const path = (s) => {
    if (s < leg) { centre.set(-radius, foot + s, z); out.set(-1, 0, 0); }
    else if (s > leg + bow) { centre.set(radius, rise - (s - leg - bow), z); out.set(1, 0, 0); }
    else { const a = Math.PI - (s - leg) / radius; out.set(Math.cos(a), Math.sin(a), 0); centre.set(out.x * radius, rise + out.y * radius, z); }
    // Full at the shoulders, gathered between swags, and thinning to a trail at the floor.
    const end = Math.min(1, Math.min(s, total - s) / 1.7);
    return (.245 + .05 * Math.sin(s * 2.3 + .6) + .03 * Math.sin(s * 5.1)) * mix(.62, 1, end);
  };
  const seat = (s, tilt, depth) => { const w = path(s), c = Math.cos(tilt), k = Math.sin(tilt); axis.copy(out).multiplyScalar(k); axis.z = c; at.copy(centre).addScaledVector(axis, w * depth); return w; };
  const lean = (amount) => { axis.x += (rnd() - .5) * amount; axis.y += (rnd() - .5) * amount + amount * .12; axis.z += (rnd() - .5) * amount * .5; axis.normalize(); };

  // Foliage first: a dark bed that hides the wall between blooms, then sprigs breaking the outline.
  const foliage = [leaf(rnd), leaf(rnd), leaf(rnd)], bed = high ? 560 : 330;
  for (let i = 0; i < bed; i++) {
    const s = (i + rnd()) / bed * total, edge = i % 3 === 0, tilt = (edge ? (rnd() < .5 ? -1 : 1) * (1.05 + rnd() * .5) : (rnd() - .5) * 2.4);
    seat(s, tilt, edge ? 1.18 : .74); lean(1.1);
    leaves.plant(foliage[i % 3], at, axis, rnd() * TAU, (edge ? .23 : .19) * (.8 + rnd() * .5) * (high ? 1 : 1.2), LEAVES[Math.floor(rnd() * 3)], .75 + rnd() * .5);
  }
  // Blooms in overlapping drifts of one colour, never a repeating stripe.
  const roses = Array.from({ length: 5 }, () => rose(rnd, high)), clusters = Array.from({ length: 3 }, () => bougainvillea(rnd, high)), count = high ? 196 : 130;
  for (let i = 0; i < count; i++) {
    const s = (i + .5 + (rnd() - .5) * .8) / count * total, tilt = ((i * .618034) % 1 - .5) * 2.75;
    const drift = Math.sin(s * 1.15 + .8) + .55 * Math.sin(s * 2.9 + 2) + (rnd() - .5) * 1.1, wild = i % 7 === 2 || i % 7 === 5;
    const w = seat(s, tilt, wild ? .98 : .86); lean(.55);
    const size = (wild ? .175 : .145 + .06 * rnd() ** 1.5) * (.75 + w) * (high ? 1.07 : 1.28), tone = .88 + rnd() * .24;
    if (wild) petals.plant(clusters[i % 3], at, axis, rnd() * TAU, size, BRACTS[drift > .5 ? 0 : drift > -.5 ? 1 : 2], tone);
    else petals.plant(roses[i % 5], at, axis, rnd() * TAU, size, ROSES[drift > .75 ? 0 : drift > -.05 ? 1 : drift > -.75 ? 2 : 3], tone);
  }
  const pins = high ? 64 : 36;
  for (let i = 0; i < pins; i++) { const w = seat((i + rnd()) / pins * total, (rnd() - .5) * 2.3, 1); at.addScaledVector(axis, .07 + w * .12); lights.push([at.x, at.y, at.z]); }
  return { petals: petals.build(), leaves: leaves.build(), lights };
}
