import * as THREE from "three";
import { LENGTH } from "./race.js";

// A smooth, deterministic centreline. The camera, longitudinal UVs, curbs,
// traffic and all scenery share the same banked cross-section.
export function road(s) {
  const a = s / 116, b = s / 60, c = s / 33;
  const x = 39 * (1 - Math.cos(a)) + 15 * (1 - Math.cos(b)) + 2.2 * (1 - Math.cos(c));
  const dx = 39 / 116 * Math.sin(a) + 15 / 60 * Math.sin(b) + 2.2 / 33 * Math.sin(c);
  const bend = 39 / 116 ** 2 * Math.cos(a) + 15 / 60 ** 2 * Math.cos(b) + 2.2 / 33 ** 2 * Math.cos(c);
  const y = 2.2 * Math.cos(s / 61) + 1.2 * Math.cos(s / 85) + 1.65 * Math.sin(s / 164) + 1.5 * Math.cos(s / 39 + 0.52);
  const dy = -2.2 / 61 * Math.sin(s / 61) - 1.2 / 85 * Math.sin(s / 85) + 1.65 / 164 * Math.cos(s / 164) - 1.5 / 39 * Math.sin(s / 39 + 0.52);
  const sideX = 1 / Math.sqrt(1 + dx * dx);
  return { s, x, y, sideX, sideZ: dx * sideX, pitch: Math.atan(dy * sideX), yaw: -Math.atan(dx), bank: -bend * 3.1 };
}

export function offset(r, x, y = 0) {
  return [r.x + r.sideX * x, r.y + r.bank * x + y, -r.s + r.sideZ * x];
}

export function roadGeometry() {
  const g = new THREE.BufferGeometry(), points = [], uv = [], indices = [];
  for (let s = -64; s <= LENGTH + 480; s += 2) {
    const count = points.length / 3, r = road(s);
    for (const x of [-6.36, 6.36]) {
      points.push(...offset(r, x));
      uv.push(x, s);
    }
    if (count) indices.push(count - 2, count - 1, count, count, count - 1, count + 1);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return g;
}
