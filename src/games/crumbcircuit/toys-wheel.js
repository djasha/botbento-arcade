// Chunky rubber and motorsport rims. Axis along X after `turn`, outer face toward +X.
import * as THREE from "three";
import { TAU, block, fuse, grid, lathe, place, ring, steps, tint } from "./toys-shape.js";

export const FRONT = 0.255, REAR = 0.29, WIDTH = 0.25;
const TREAD = "#34363f", CORE = "#0f1014", CHROME = "#f3f6fa", GUN = "#1b1d23";

// A tread block without its hidden underside: local +X is outward.
function lug(depth, across, along, [x, y, z], angle, skew, color) {
  const g = new THREE.BoxGeometry(depth, across, along);
  g.setIndex([...g.index.array].filter((_, i) => i < 6 || i >= 12)); // drop the -X face
  g.rotateX(skew);
  return tint(place(g, [x, y, z], [0, -angle, 0]), color);
}

export function wheelParts(style, accent, hue) {
  const R = FRONT, h = WIDTH / 2, base = R - 0.022, r = 0.166;
  const rubber = [tint(lathe([[r, -h + 0.03], [r + 0.02, -h + 0.004], [base - 0.026, -h], [base, -h + 0.03], [base, h - 0.03], [base - 0.026, h], [r + 0.02, h - 0.004], [r, h - 0.03]], 28), CORE)];
  const N = 15;
  for (let i = 0; i < N; i++) for (const side of [-1, 1]) {
    const a = (i + (side > 0 ? 0.5 : 0)) * TAU / N, c = Math.cos(a), s = Math.sin(a);
    // Shoulder lugs wrap the edge, paired chevrons bite in the middle.
    rubber.push(lug(0.044, 0.062, 0.066, [c * (R - 0.0265), side * (h - 0.026), s * (R - 0.0265)], a, 0, TREAD));
    rubber.push(lug(0.034, 0.07, 0.036, [c * (R - 0.019), side * 0.04, s * (R - 0.019)], a, side * 0.62, TREAD));
  }
  // Painted sidewall arcs make the spin readable at speed.
  for (const start of [0, Math.PI]) rubber.push(tint(grid([r + 0.014, r + 0.036], steps(start + 0.3, start + Math.PI - 0.3, 12), (q, a) => [q * Math.cos(a), h + 0.0025, q * Math.sin(a)], { out: () => [0, 1, 0] }), hue));

  const metal = [
    tint(lathe([[0.001, -0.02], [0.125, -0.02], [0.15, 0.05]].reverse(), 24), GUN),
    tint(lathe([[0.15, 0.05], [0.152, h - 0.02], [0.158, h + 0.008], [0.168, h + 0.01], [0.174, h - 0.008]].reverse(), 28), style === "steel" ? "#fff6e4" : CHROME),
    tint(lathe([[0.001, -h + 0.03], [0.16, -h + 0.03]], 16), "#23262d"),
    tint(lathe([[0.03, 0.0], [0.088, 0.0]].reverse().map(([q, y]) => [q, y + 0.004]), 20), "#6b727d"), // brake disc
  ];
  const spoke = (len, w, d, mid, y, a, tilt, color, twist = 0) => metal.push(tint(place(new THREE.BoxGeometry(len, d, w), [Math.cos(a) * mid, y, Math.sin(a) * mid], [twist, -a, tilt]), color));
  if (style === "twin") {
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const a = i * TAU / 5 + s * 0.17;
      spoke(0.13, 0.026, 0.03, 0.095, h - 0.036, a, 0.12, CHROME);
    }
  } else if (style === "steel") {
    metal.push(tint(lathe([[0.05, h - 0.03], [0.1, h - 0.022], [0.152, h - 0.045]].reverse(), 28), "#fff6e4"));
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      metal.push(tint(place(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10), [Math.cos(a) * 0.113, h - 0.032, Math.sin(a) * 0.113]), "#14161b"));
    }
  } else if (style === "petal") {
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; metal.push(tint(place(block(0.115, 0.032, 0.07, 0.016, 2), [Math.cos(a) * 0.095, h - 0.04, Math.sin(a) * 0.095], [0, -a, 0.1]), CHROME)); }
  } else {
    for (let i = 0; i < 11; i++) spoke(0.12, 0.05, 0.01, 0.098, h - 0.04, i * TAU / 11, 0.08, CHROME, 0.55);
  }
  // Coloured centre-lock nut.
  metal.push(tint(place(new THREE.CylinderGeometry(0.05, 0.056, 0.035, 20), [0, h - 0.025, 0]), accent));
  metal.push(tint(place(new THREE.CylinderGeometry(0.024, 0.03, 0.04, 6), [0, h + 0.0, 0]), "#ffcf5a"));
  return [rubber, metal].map((parts) => fuse(parts).rotateZ(-Math.PI / 2));
}
