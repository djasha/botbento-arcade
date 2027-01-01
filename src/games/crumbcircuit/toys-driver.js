// Four original vinyl racers. The head group pivots at the neck (origin) and looks toward -Z.
import * as THREE from "three";
import { TAU, ball, clamp, fuse, grid, lerp, place, smooth, steps, tint, tube } from "./toys-shape.js";

const INK = "#1a1620", CREAM = "#fff3df";
const CAST = {
  rabbit: { fur: "#fbf3ea", face: "#ffffff", inner: "#ff9fae", nose: "#f0788c", cheek: "#ffc2c9", lens: "#ffd35c" },
  fox: { fur: "#f2792b", face: "#fff3e2", inner: "#4b2a22", nose: INK, cheek: "#ffb27a", lens: "#7ce8ff" },
  panda: { fur: "#ffffff", face: "#ffffff", inner: INK, nose: INK, cheek: "#ffc6c6", lens: "#ffa63d" },
  frog: { fur: "#62c94b", face: "#d8f2a0", inner: "#3f9c37", nose: "#3f9c37", cheek: "#ff9d8a", lens: "#ffe14d" },
};
const H = 0.135; // head centre above the neck

export function driverHead(kind, helmet, stripe) {
  const c = CAST[kind], parts = [], add = (g, color) => parts.push(tint(g, color));
  add(place(ball(0.13, 20, 14), [0, H, -0.006], [0, 0, 0], [1.06, 0.96, 1]), c.fur);
  // Open-face helmet, tipped back so the whole rear of the head is glossy shell.
  const tip = new THREE.Matrix4().makeRotationX(0.8), dir = new THREE.Vector3();
  const shell = (r, a, t) => { dir.set(Math.sin(a) * Math.sin(t), Math.cos(a), Math.sin(a) * Math.cos(t)).applyMatrix4(tip); return [dir.x * r * 1.05, H + dir.y * r, dir.z * r]; };
  const out = (x, y, z) => [x, y - H, z], turns = steps(0, TAU, 26);
  const edge = Math.PI * 0.6;
  add(grid(steps(0.001, edge, 9), turns, (a, t) => shell(0.149, a, t), { out }), helmet);
  add(tube(turns.slice(0, -1).map((t) => shell(0.146, edge, t)), 0.011, 26, 6, true), stripe);
  // Racing stripes run front to back over the crown and down the nape.
  for (const [lo, hi] of [[-0.036, -0.009], [0.009, 0.036]]) add(grid(steps(-0.72, 2.45, 16), [lo, hi], (a, x) => { const r = 0.1515, k = Math.sqrt(1 - (x / r) ** 2); return [x, H + Math.cos(a) * r * k, Math.sin(a) * r * k]; }, { out }), stripe);

  // Goggles live on the brow, with the strap and its buckle on show from behind.
  const strap = (t) => { const a = t, y = H + 0.052 - 0.035 * Math.cos(t); const q = Math.sqrt(Math.max(0, 1 - ((y - H) / 0.154) ** 2)); return [Math.sin(a) * 0.154 * 1.05 * q, y, Math.cos(a) * 0.154 * q]; };
  add(grid(steps(-2.45, 2.45, 26), [-0.013, 0.013], (t, v) => { const p = strap(t); return [p[0], p[1] + v, p[2]]; }, { out }), INK);
  const clasp = strap(0);
  add(place(new THREE.BoxGeometry(0.042, 0.036, 0.012), [0, clasp[1], clasp[2] + 0.004]), "#ffcf5a");
  if (kind !== "frog") for (const s of [-1, 1]) {
    const at = [s * 0.052, H + 0.108, -0.113], lean = [0.68, -s * 0.3, 0];
    add(place(new THREE.TorusGeometry(0.04, 0.011, 6, 18), at, lean), "#e9edf3");
    add(place(ball(0.037, 14, 8), at, lean, [1, 1, 0.42]), c.lens);
  }

  // Face.
  const eyeY = H + 0.004, eye = (s, x, y, z, r) => {
    add(place(ball(r, 12, 10), [s * x, y, z], [0, 0, 0], [0.86, 1.1, 0.6]), INK);
    add(place(ball(r * 0.34, 8, 6), [s * x - r * 0.28, y + r * 0.42, z - r * 0.5]), "#ffffff");
  };
  if (kind === "fox") {
    add(place(ball(0.072, 14, 10), [0, H - 0.045, -0.1], [0, 0, 0], [1.35, 0.72, 1]), c.face);
    add(place(ball(0.018, 10, 8), [0, H - 0.026, -0.172], [0, 0, 0], [1.3, 0.9, 0.9]), c.nose);
  } else if (kind === "frog") {
    add(place(ball(0.1, 16, 10), [0, H - 0.045, -0.055], [0, 0, 0], [1.22, 0.62, 0.95]), c.face);
    add(tube(steps(-1, 1, 8).map((t) => [t * 0.085, H - 0.034 + t * t * 0.022, -0.153 + t * t * 0.035]), 0.0055, 12, 5), "#2f6b2b");
  } else {
    for (const s of [-1, 1]) add(place(ball(0.042, 12, 8), [s * 0.026, H - 0.045, -0.115], [0, 0, 0], [1, 0.82, 0.8]), c.face);
    add(place(ball(0.017, 10, 8), [0, H - 0.02, -0.146], [0, 0, 0], [1.25, 0.85, 0.8]), c.nose);
  }
  if (kind !== "frog") for (const s of [-1, 1]) {
    if (kind === "panda") add(place(ball(0.038, 12, 10), [s * 0.057, eyeY - 0.002, -0.107], [0, 0, s * 0.5], [0.95, 1.25, 0.5]), INK);
    eye(s, 0.056, eyeY, -0.117, 0.024);
    if (kind === "panda") add(place(ball(0.011, 8, 6), [s * 0.054, eyeY + 0.004, -0.132]), "#ffffff");
    add(place(ball(0.02, 8, 6), [s * 0.094, H - 0.032, -0.09], [0, 0, 0], [1, 0.7, 0.5]), c.cheek);
  }

  // Ears poke through the shell, so each driver has a silhouette from the chase camera.
  for (const s of [-1, 1]) {
    if (kind === "rabbit") {
      const lean = [0.2, 0, -s * 0.36], at = [s * 0.092, H + 0.212, 0.03];
      add(place(ball(1, 14, 12), at, lean, [0.042, 0.135, 0.024]), (p, i) => new THREE.Color(c.fur).lerp(new THREE.Color("#e9cdbf"), smooth(H + 0.25, H + 0.35, p.getY(i)) * 0.6));
      add(place(ball(1, 12, 10), [at[0], at[1] - 0.004, at[2] - 0.0165], lean, [0.026, 0.108, 0.013]), c.inner);
    } else if (kind === "fox") {
      const lean = [-0.06, s * 0.25, -s * 0.34], at = [s * 0.093, H + 0.17, 0.0];
      add(place(new THREE.ConeGeometry(0.068, 0.17, 12, 5), at, lean, [1, 1, 0.5]), (p, i) => p.getY(i) > H + 0.19 ? c.inner : c.fur);
      add(place(new THREE.ConeGeometry(0.043, 0.115, 10), [at[0] - s * 0.002, at[1] - 0.012, at[2] - 0.022], lean, [1, 1, 0.4]), c.face);
    } else if (kind === "panda") {
      add(place(ball(0.056, 16, 12), [s * 0.108, H + 0.118, 0.012], [0, s * 0.3, 0], [1, 1, 0.62]), INK);
      add(place(ball(0.034, 12, 8), [s * 0.109, H + 0.116, -0.018], [0, s * 0.3, 0], [1, 1, 0.4]), "#4a4150");
    } else {
      const at = [s * 0.074, H + 0.135, -0.02];
      add(place(ball(0.06, 16, 12), at), c.fur);
      add(place(new THREE.TorusGeometry(0.05, 0.012, 6, 20), [at[0], at[1], at[2] - 0.034], [0.05, 0, 0]), "#e9edf3");
      add(place(ball(0.046, 14, 10), [at[0], at[1], at[2] - 0.034], [0, 0, 0], [1, 1, 0.55]), c.lens);
      add(place(ball(0.023, 12, 8), [at[0], at[1], at[2] - 0.056], [0, 0, 0], [1.35, 0.9, 0.42]), INK);
      add(place(ball(0.009, 8, 6), [at[0] - 0.012, at[1] + 0.014, at[2] - 0.067]), "#ffffff");
    }
  }
  return fuse(parts);
}

// Racing suit, sleeves on the wheel and the scarf's knot. Returned loose to join the static trim batch.
export function driverBody(kind, suit, scarf) {
  const c = CAST[kind], parts = [];
  parts.push(tint(place(ball(1, 16, 12), [0, -0.12, 0.005], [0, 0, 0], [0.135, 0.15, 0.105]), suit));
  parts.push(tint(grid(steps(-0.9, 0.55, 6), [-0.022, 0.022], (a, x) => [x, -0.12 - Math.sin(a) * 0.1, -0.1 * Math.cos(a) - 0.012], { out: () => [0, 0, -1] }), CREAM));
  parts.push(tint(place(new THREE.TorusGeometry(0.076, 0.032, 8, 20), [0, 0.0, 0.004], [Math.PI / 2, 0, 0], [1.08, 1, 1]), scarf));
  for (const s of [-1, 1]) {
    parts.push(tint(tube([[s * 0.105, -0.06, 0], [s * 0.155, -0.1, -0.07], [s * 0.09, -0.085, -0.19]], 0.034, 8, 7), suit));
    parts.push(tint(place(ball(0.036, 10, 8), [s * 0.085, -0.08, -0.2]), kind === "panda" ? INK : c.fur));
  }
  return parts;
}

// Two flying tails, origin at the knot, streaming toward +Z.
export function scarfTails(main, band) {
  const a = new THREE.Color(main), b = new THREE.Color(band), parts = [];
  const rows = [0, 0.1, 0.2, 0.3, 0.42, 0.54, 0.66, 0.72, 0.721, 0.8, 0.801, 0.86, 0.861, 0.94, 0.941, 1];
  for (const [s, len, lift] of [[-1, 0.46, 0.05], [1, 0.38, 0.0]]) {
    const at = (t, v) => {
      const w = lerp(0.026, 0.056, smooth(0, 0.5, t));
      return [s * (0.03 + t * 0.075) + v * w, lift * t + 0.03 * Math.sin(t * 7.5 + s) * t + 0.012 * v * v, 0.07 + t * len];
    };
    for (const up of [1, -1]) {
      const g = grid(rows, [-1, 0, 1], (t, v) => { const p = at(t, v); return [p[0], p[1] + up * 0.005, p[2]]; }, { out: () => [0, up, 0] });
      parts.push(tint(g, (_, i) => { const t = rows[Math.floor(i / 3)]; return (t > 0.7205 && t < 0.8005) || (t > 0.8605 && t < 0.9405) ? b : a; }));
    }
  }
  return fuse(parts);
}
export const KINDS = Object.keys(CAST);
