// Where the course lies in the world. Only the renderer reads this: the race
// itself knows a distance along the course and an offset from its middle.
import * as THREE from "three";
import { LENGTH, WASHES, curvature, lift, shallowsAt } from "./sim.js";

export const BEFORE = 380, AFTER = 1150;
const STEP = 2, COUNT = (LENGTH + BEFORE + AFTER) / STEP + 1;
const px = new Float64Array(COUNT), pz = new Float64Array(COUNT), yaw = new Float64Array(COUNT);
{
  const bend = d => d <= 0 || d >= LENGTH ? 0 : curvature(d), start = BEFORE / STEP;
  for (const way of [1, -1]) {
    let x = 0, z = 0, a = 0;
    for (let i = start; i >= 0 && i < COUNT; i += way) {
      px[i] = x; pz[i] = z; yaw[i] = a;
      const k = bend(i * STEP - BEFORE + way * STEP / 2) * way * STEP, half = a + k / 2;
      x += Math.sin(half) * STEP * way;
      z -= Math.cos(half) * STEP * way;
      a += k;
    }
  }
}
const read = (list, d) => { const at = Math.max(0, Math.min(COUNT - 1.001, (d + BEFORE) / STEP)), i = Math.floor(at); return list[i] + (list[i + 1] - list[i]) * (at - i); };
export const heading = d => read(yaw, d);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// Metres outside the nearest wash, negative in the water.
export const shore = d => { let e = 1e9; for (const w of WASHES) e = Math.min(e, Math.max(w.from - d, d - w.to)); return e; };
// All standing water shares one level, y = 0, so a single mirror serves the
// whole course. The land climbs away from it and rolls.
const hill = (d, e = shore(d)) => smooth(0, 210, e) * (6 + 1.5 * Math.sin(d / 97) + 1.0 * Math.sin(d / 43 + 1));
export const flooded = d => smooth(7, -11, shore(d));
export function surface(d, x) {
  const e = shore(d), wet = smooth(7, -11, e);
  const bed = wet ? -.37 + .255 * smooth(3.3, 1.5, Math.abs(x - shallowsAt(d))) : 0;
  return hill(d, e) + .24 * (1 - wet) + bed * wet + lift(d);
}
export const slope = (d, x) => (surface(d + .7, x) - surface(d - .7, x)) / 1.4;

// Near the course an offset runs square to it. Far out it turns toward world x,
// so rows of terrain never cross on the inside of a bend.
export function spread(d, u, out) {
  const a = heading(d), f = 70 * Math.tanh(u / 70);
  out.x = read(px, d) + Math.cos(a) * f + (u - f);
  out.z = read(pz, d) + Math.sin(a) * f;
  return out;
}
export function place(d, x, h, out) {
  spread(d, x, out);
  out.y = surface(d, x) + h;
  return out;
}
const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
// Axes at a point: x right, y out of the ground, z back down the course.
export function orient(d, x, out, flat = false) {
  const a = heading(d), s = flat ? 0 : slope(d, x), n = 1 / Math.hypot(1, s);
  back.set(-Math.sin(a) * n, -s * n, Math.cos(a) * n);
  right.set(Math.cos(a), 0, Math.sin(a));
  up.crossVectors(back, right);
  return out.makeBasis(right, up, back);
}
