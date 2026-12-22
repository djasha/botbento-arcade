// World-space frames for the race line. Rendering only: the simulation knows
// distance along the road and offset from its middle, nothing else.
import * as THREE from "three";
import { LENGTH, curvature, grade } from "./sim.js";

export const BEFORE = 420, AFTER = 1500;   // Road drawn past the start and finish.
const STEP = 2;
const COUNT = (LENGTH + BEFORE + AFTER) / STEP + 1;
const px = new Float32Array(COUNT), py = new Float32Array(COUNT), pz = new Float32Array(COUNT);
const yaw = new Float32Array(COUNT), climb = new Float32Array(COUNT), tilt = new Float32Array(COUNT);

{
  const bend = d => d <= 0 || d >= LENGTH ? 0 : curvature(d);
  const rise = d => d <= 0 || d >= LENGTH ? 0 : grade(d);
  const start = BEFORE / STEP;
  for (const dir of [1, -1]) {
    let x = 0, y = 0, z = 0, a = 0;
    for (let i = start; i >= 0 && i < COUNT; i += dir) {
      const d = i * STEP - BEFORE;
      px[i] = x; py[i] = y; pz[i] = z; yaw[i] = a;
      climb[i] = rise(d);
      tilt[i] = Math.max(-.105, Math.min(.105, bend(d) * 21));
      const mid = d + dir * STEP / 2;
      const half = a + bend(mid) * dir * STEP / 2;
      x += Math.sin(half) * STEP * dir;
      z -= Math.cos(half) * STEP * dir;
      y += rise(mid) * STEP * dir;
      a += bend(mid) * STEP * dir;
    }
  }
}

const read = (list, at) => {
  const i = Math.max(0, Math.min(COUNT - 2, Math.floor(at)));
  return list[i] + (list[i + 1] - list[i]) * Math.max(0, Math.min(1, at - i));
};
const slot = d => (d + BEFORE) / STEP;
export const heading = d => read(yaw, slot(d));
export const altitude = d => read(py, slot(d));
export const banking = d => read(tilt, slot(d));

const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();

// Writes a point `side` metres right of the road's middle and `h` above the deck.
export function place(d, side, h, out, banked = true) {
  const at = slot(d), a = read(yaw, at), roll = banked ? read(tilt, at) : 0;
  const c = Math.cos(a), s = Math.sin(a);
  const along = side * Math.cos(roll) + h * Math.sin(roll);
  out.set(read(px, at) + c * along, read(py, at) - side * Math.sin(roll) + h * Math.cos(roll), read(pz, at) + s * along);
  return out;
}

// Local axes: x right, y up out of the deck, z backwards along the road.
export function orient(d, out, banked = true) {
  const at = slot(d), a = read(yaw, at), slope = read(climb, at), roll = banked ? read(tilt, at) : 0;
  const n = 1 / Math.hypot(1, slope);
  back.set(-Math.sin(a) * n, -slope * n, Math.cos(a) * n);
  right.set(Math.cos(a), 0, Math.sin(a));
  up.crossVectors(back, right);
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll), x = right.x, y = right.y, z = right.z;
    right.set(x * c - up.x * s, y * c - up.y * s, z * c - up.z * s);
    up.set(up.x * c + x * s, up.y * c + y * s, up.z * c + z * s);
  }
  return out.makeBasis(right, up, back);
}

export function frame(d, side, h, out, banked = true) {
  orient(d, out, banked);
  const v = place(d, side, h, point, banked);
  return out.setPosition(v);
}
const point = new THREE.Vector3();

// The road never turns past 65 degrees, so every z has one road x.
export const Z_NEAR = pz[0], Z_FAR = pz[COUNT - 1];
let cursor = 0;
export function atZ(z) {
  let i = Math.max(0, Math.min(COUNT - 2, cursor));
  while (i > 0 && pz[i] < z) i--;
  while (i < COUNT - 2 && pz[i + 1] > z) i++;
  cursor = i;
  const t = Math.max(0, Math.min(1, (pz[i] - z) / Math.max(1e-6, pz[i] - pz[i + 1])));
  return { x: px[i] + (px[i + 1] - px[i]) * t, y: py[i] + (py[i + 1] - py[i]) * t, cos: Math.cos(yaw[i]), d: (i + t) * STEP - BEFORE };
}
