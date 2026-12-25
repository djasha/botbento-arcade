import { group, box, disc, ball, hoop, food, wine, red, gold, cream, teal } from "./assets.js";
import { bins } from "./bistro.js";
import { STOOL, TABLE } from "./dining.js";

export const dark = 0x392538,
  wood = 0x9d4625,
  light = 0xffbd65,
  navy = 0x143950;
// Counters that look the same in every bistro, whatever it owns.
export const SET = ["nori", "fish", "pass", "garnish", "shelf", "a", "b"];
// Each hangs on both sides of the kitchen: x, z, y.
export const LANTERNS = [
  [5.953, -3.189, 2.136],
  [2.96, -6.225, 2.213],
  [6.023, 2.958, 1.97],
];
export function counter(unit, s, tint, steel) {
  const side = Math.abs(s.x) > 5 && Math.abs(s.z) < 2.5;
  const w = side ? 1.378 : 1.49,
    d = side ? 1.382 : 1.38;
  box(unit, wine, 0, 0.369, 0, w - 0.021, 0.714, d - 0.012, 0.069);
  box(unit, tint, 0, 0.394, 0, w - 0.096, 0.526, d + 0.017, 0.065);
  box(unit, 0x0d4251, 0, 0.396, d * 0.5 + 0.023, w - 0.261, 0.303, 0.042, 0.037);
  box(unit, gold, 0, 0.479, d * 0.5 + 0.057, 0.314, 0.053, 0.069, 0.012);
  box(unit, light, 0, 0.702, 0, w, 0.078, d, 0.031);
  box(unit, wood, 0, 0.784, 0, w - 0.01, 0.15, d, 0.038);
  if (steel && ["wok", "pot"].includes(s.key)) box(steel, cream, s.x, 0.875, s.z, w - 0.03, 0.104, d - 0.02, 0.037);
  else box(unit, 0xffcf80, 0, 0.87, 0, w - 0.033, 0.102, d - 0.039, 0.045);
}
/** A round table and a cushioned stool. The origin is on the floor. */
export function nook(p, side) {
  const top = TABLE.y;
  disc(p, wine, 0, 0.1, 0, 0.27, 0.09, 0.31);
  disc(p, wood, 0, top / 2, 0, 0.09, top - 0.12, 0.13, 9);
  disc(p, wood, 0, top - 0.075, 0, 0.55, 0.05, 0.47, 20);
  disc(p, 0xffc67c, 0, top - 0.028, 0, 0.56, 0.05, 0.56, 20);
  hoop(p, gold, 0, top - 0.029, 0, 0.56, 0.021);
  disc(p, cream, 0, top, 0, 0.4, 0.008, 0.4, 20);
  hoop(p, red, 0, top + 0.003, 0, 0.36, 0.012);
  // Tea for one.
  disc(p, teal, -side * 0.31, top + 0.055, 0.23, 0.082, 0.11, 0.06, 10);
  disc(p, 0xb7d86a, -side * 0.31, top + 0.112, 0.23, 0.066, 0.006, 0.066, 10);
  const stool = group(p, side * (STOOL.x - TABLE.x), 0, STOOL.z - TABLE.z);
  for (let i = 0; i < 4; i++) {
    const a = 0.785 + i * 1.571;
    disc(stool, wood, Math.sin(a) * 0.23, 0.17, Math.cos(a) * 0.23, 0.04, 0.28, 0.052, 6);
  }
  hoop(stool, wood, 0, 0.17, 0, 0.23, 0.022);
  disc(stool, light, 0, 0.32, 0, 0.36, 0.06, 0.33, 16);
  ball(stool, red, 0, 0.36, 0, 0.35, 0.07, 0.35, 14);
  hoop(stool, gold, 0, 0.357, 0, 0.345, 0.014);
}
/** Where the little lantern stands on each table, and how small it is. */
export const CANDLE = { x: TABLE.x - 0.27, y: TABLE.y + 0.17, z: TABLE.z - 0.27, size: 0.37 };
export function range(p, key) {
  const pot = key === "pot";
  box(p, navy, 0, 0.079, 0, 1.13, 0.152, 1.048, 0.078);
  disc(p, 0xff5423, 0, 0.165, 0, 0.406, 0.133);
  hoop(p, 0xffce26, 0, 0.231, 0, 0.394, 0.051);
  disc(p, pot ? 0x9dbac6 : 0x292433, 0, 0.367, 0, 0.523, pot ? 0.384 : 0.254, pot ? 0.49 : 0.31);
  const rim = pot ? 0.56 : 0.498;
  hoop(p, 0xe6e1ce, 0, rim, 0, 0.521, 0.025);
  disc(p, pot ? 0xe58737 : 0x873721, 0, rim, 0, 0.469, 0.015);
  for (const s of [-1, 1]) box(p, dark, s * 0.555, 0.43, 0, 0.216, 0.09, 0.141, 0.036);
  for (let j = 0; j < 8; j++)
    ball(
      p,
      [0x82be4e, cream, 0xff5a18][j % 3],
      0.309 * Math.sin(j * 2.4),
      rim + 0.021,
      0.28 * Math.cos(j * 2.4),
      0.078,
      0.048,
      0.062,
    );
}
export function station(p, s) {
  if (bins.includes(s.key)) {
    if (s.key === "rice") {
      disc(p, navy, 0, 0.123, 0, 0.53, 0.218, 0.434);
      for (let i = 0; i < 3; i++) hoop(p, light, 0, 0.132 + i * 0.074, 0, 0.486, 0.052);
      food(p, s.key, 0, 0.224, 0).scale.setScalar(1.4);
    } else {
      box(p, wine, 0, 0.079, 0, 1.105, 0.152, 1.019, 0.07);
      box(p, 0xc15d32, 0, 0.153, 0, 1.003, 0.036, 0.916, 0.04);
      for (let j = 0; j < 3; j++) {
        const g = food(p, s.key, (j - 1) * 0.226, 0.169 + (j === 1 ? 0.103 : 0), ((j % 2) - 0.5) * 0.215);
        g.rotation.y = 0.347 + j * 0.36;
        g.scale.setScalar(s.key === "stock" ? 0.831 : 0.922);
      }
    }
  } else if (s.key === "pot" || s.key === "wok") range(p, s.key);
  else if (s.key === "board") {
    box(p, wood, 0, 0.048, 0, 1.244, 0.095, 1.017, 0.07);
    box(p, light, 0, 0.112, 0, 1.244, 0.062, 1.017, 0.063);
    for (const i of [-1, 1]) box(p, wood, 0.49 * i, 0.145, 0, 0.037, 0.005, 0.91);
    const knife = group(p);
    knife.rotation.y = 0.646;
    box(knife, navy, 0, 0.177, 0.282, 0.103, 0.085, 0.365, 0.027);
    box(knife, 0xd1e5eb, 0, 0.18, -0.183, 0.237, 0.063, 0.555, 0.033);
    box(knife, 0xffffff, 0.105, 0.213, -0.18, 0.035, 0.008, 0.478);
  } else if (s.key === "pass") {
    box(p, teal, 0, 0.03, 0, 1.328, 0.062, 1.054, 0.047);
    for (let j = 0; j < 4; j++) box(p, 0x125568, 0, 0.071, (j - 1.5) * 0.25, 1.204, 0.018, 0.037);
    for (const i of [-1, 1]) box(p, gold, 0.681 * i, 0.069, 0, 0.039, 0.057, 1.16);
    disc(p, gold, 0, 0.172, -0.331, 0.162, 0.156, 0.239);
    ball(p, 0xffeb76, 0, 0.29, -0.331, 0.062);
  } else {
    const tray = s.key === "a" || s.key === "b";
    box(p, tray ? (s.key === "a" ? red : teal) : wood, 0, 0.055, 0, 1.292, 0.118, 1.155, 0.075);
    if (tray) {
      disc(p, cream, 0, 0.154, 0, 0.523, 0.091, 0.448);
      hoop(p, 0xe4a163, 0, 0.203, 0, 0.45, 0.021);
    }
  }
}
