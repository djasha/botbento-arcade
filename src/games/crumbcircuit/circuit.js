// Distance down the ribbon is the common coordinate for physics, scenery and replays.
// The server can evaluate this file without WebGL, a clock or a random number source.
export const WIDTH = 5.55;
export const LAPS = 3;
export const PAW = 20;
export const KNOCK_UP = 63;
export const KICKER = { height: 0.76, run: 4.12, halfWidth: 1.8 };
// The standard kick, and the one that clears the running tap in Bubble Bay.
export const KICK = 6.5,
  LEAP = 9.3;
export const SUDS = { halfWidth: 2.35, run: 9.5 };
export const COURSES = {
  toast: {
    path: [
      [0, 0],
      [0, -21],
      [6, -37],
      [23, -44],
      [44, -38],
      [60, -43],
      [78, -36],
      [83, -16],
      [71, -3],
      [56, 4],
      [57, 19],
      [70, 32],
      [63, 48],
      [42, 50],
      [29, 38],
      [10, 36],
      [-1, 22],
    ],
    hills: [
      [0.22, 0.051, 2.45],
      [0.48, 0.054, 2.8],
      [0.74, 0.065, 3.5],
    ],
    jumps: [
      [0.218, -2.5],
      [0.735, 2.4],
    ],
    pads: [
      [0.122, 2.65],
      [0.352, -2.25],
      [0.575, 2.7],
      [0.877, -2.55],
    ],
    mess: [
      [0.162, -2.2],
      [0.288, 2.1],
      [0.4, 0.1],
      [0.515, -2.75],
      [0.668, 2.7],
      [0.804, -1.7],
      [0.927, 1.9],
    ],
  },
  sofa: {
    path: [
      [0, 0],
      [0, -20],
      [7, -35],
      [26, -38],
      [39, -27],
      [54, -33],
      [60, -52],
      [78, -54],
      [88, -34],
      [86, -11],
      [65, 2],
      [60, 16],
      [77, 32],
      [65, 48],
      [46, 46],
      [35, 28],
      [20, 25],
      [7, 34],
      [-4, 22],
    ],
    hills: [
      [0.16, 0.042, 3.8],
      [0.34, 0.073, 5.6],
      [0.655, 0.054, 3.8],
      [0.821, 0.043, 2.5],
    ],
    jumps: [
      [0.16, 2.6],
      [0.344, -2.5],
      [0.65, 0.3],
    ],
    pads: [
      [0.096, -1.75],
      [0.281, 2.4],
      [0.51, -2.4],
      [0.738, 2.6],
      [0.883, 1.9],
    ],
    mess: [
      [0.123, -2.9],
      [0.231, 2.4],
      [0.408, -1.8],
      [0.475, 2.75],
      [0.573, 0],
      [0.707, -2.5],
      [0.8, 2.1],
      [0.94, -2.2],
    ],
  },
  moon: {
    path: [
      [0, 0],
      [0, -22],
      [10, -40],
      [34, -47],
      [58, -44],
      [78, -52],
      [95, -39],
      [93, -18],
      [76, -12],
      [56, -21],
      [39, -13],
      [45, 3],
      [72, 10],
      [89, 24],
      [84, 44],
      [61, 54],
      [36, 49],
      [25, 32],
      [4, 32],
      [-7, 19],
    ],
    hills: [
      [0.135, 0.045, 2.6],
      [0.276, 0.062, 4.6],
      [0.493, 0.063, 5.8],
      [0.716, 0.072, 4.5],
      [0.89, 0.038, 2.2],
    ],
    jumps: [
      [0.135, -2.6],
      [0.276, 2.25],
      [0.495, 0],
      [0.718, -2.2],
    ],
    pads: [
      [0.085, 2.3],
      [0.205, -1.8],
      [0.381, 2.25],
      [0.56, -2.7],
      [0.679, 2.7],
      [0.85, -1.75],
    ],
    mess: [
      [0.114, 1.9],
      [0.18, -0.3],
      [0.246, -2.5],
      [0.354, 0.23],
      [0.433, 2.7],
      [0.538, 2.25],
      [0.622, -2.25],
      [0.78, 1.9],
      [0.832, 2.4],
      [0.93, -1.9],
    ],
  },
  // A lap of a full bathtub: chicanes past the duck pond, a straight run
  // through three carpets of foam, then a leap past the running tap.
  bath: {
    path: [
      [0, 0],
      [0, -22],
      [7, -38],
      [23, -45],
      [38, -37],
      [51, -25],
      [67, -31],
      [79, -46],
      [95, -42],
      [99, -25],
      [87, -10],
      [66, -5],
      [44, -4],
      [26, 2],
      [21, 15],
      [33, 26],
      [54, 25],
      [76, 23],
      [92, 32],
      [91, 48],
      [73, 55],
      [50, 53],
      [30, 49],
      [10, 47],
      [-4, 37],
      [-3, 19],
    ],
    hills: [
      [0.118, 0.04, 2.2],
      [0.585, 0.078, 5.4],
      [0.84, 0.05, 2.6],
    ],
    jumps: [
      [0.118, 2.3],
      [0.584, 0, LEAP],
      [0.842, -2.4],
    ],
    pads: [
      [0.19, -2.3],
      [0.315, 2.5],
      [0.535, 0],
      [0.735, -2.5],
      [0.92, 2.4],
    ],
    mess: [
      [0.088, -2.4],
      [0.17, 2.4],
      [0.265, -0.2],
      [0.515, 2.4],
      [0.69, 2.4],
      [0.745, 2.2],
      [0.885, -2.2],
    ],
    suds: [
      [0.357, -1.7],
      [0.399, 1.7],
      [0.441, -1.2],
      [0.81, 0.9],
    ],
  },
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (d, n) => d - Math.floor(d / n) * n;
export const delta = (d, n) => wrap(d + n / 2, n) - n / 2;
const mix = (a, b, t) => a + (b - a) * t;
const cubic = (a, b, c, d, t) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

// Resample a closed Catmull-Rom curve at equal intervals. Lookup costs the same
// at a tight hairpin as on the straight, even when two cameras are racing.
function ribbon({ path, hills }) {
  const dense = [];
  const n = path.length;
  for (let i = 0; i < n * 96; i++) {
    const k = Math.floor(i / 96),
      t = (i % 96) / 96;
    const axis = (j) =>
      cubic(path[(k + n - 1) % n][j], path[k % n][j], path[(k + 1) % n][j], path[(k + 2) % n][j], t);
    dense.push({ x: axis(0), z: axis(1) });
  }
  // Round the joins before measuring distances. The inside kerb must never
  // double back on itself, even at the tightest corner of the sofa circuit.
  for (let pass = 0; pass < 3; pass++) {
    const blurred = [];
    for (let i = 0; i < dense.length; i++) {
      let x = 0,
        z = 0;
      for (let j = -33; j <= 33; j++) {
        const p = dense[wrap(i + j, dense.length)];
        x += p.x;
        z += p.z;
      }
      blurred.push({ x: x / 67, z: z / 67 });
    }
    dense.splice(0, dense.length, ...blurred);
  }
  dense.push({ ...dense[0] });
  let length = 0;
  for (let i = 0; i < dense.length; i++) {
    const p = dense[i],
      prev = dense[i - 1];
    if (i) length += Math.hypot(p.x - prev.x, p.z - prev.z);
    p.d = length;
  }
  const count = Math.ceil(length * 3);
  const step = length / count;
  const at = [];
  let k = 1;
  for (let i = 0; i < count; i++) {
    const d = step * i;
    while (dense[k].d < d) k++;
    const a = dense[k - 1],
      b = dense[k],
      t = (d - a.d) / (b.d - a.d);
    let y = 0;
    for (const [center, radius, h] of hills) {
      const u = (i / count - center) / radius;
      if (Math.abs(u) < 1) y += h * (1 + Math.cos(u * Math.PI)) * 0.5;
    }
    at.push({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), y });
  }
  const around = (i) => at[wrap(i, count)];
  for (let i = 0; i < count; i++) {
    const a = around(i - 2),
      b = around(i + 2),
      l = Math.hypot(b.x - a.x, b.z - a.z);
    Object.assign(at[i], { dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, slope: (b.y - a.y) / l });
  }
  for (let i = 0; i < count; i++) {
    const a = around(i - 12),
      b = around(i + 12);
    at[i].bend = clamp((a.dx * b.dz - a.dz * b.dx) * 1.95, -1, 1);
  }
  function sample(d, x = 0, h = 0) {
    const f = wrap(d, length) / step;
    const i = Math.floor(f),
      t = f - i;
    const a = around(i),
      b = around(i + 1);
    const dx = mix(a.dx, b.dx, t),
      dz = mix(a.dz, b.dz, t);
    return {
      x: mix(a.x, b.x, t) - dz * x,
      y: mix(a.y, b.y, t) + h,
      z: mix(a.z, b.z, t) + dx * x,
      dx,
      dz,
      yaw: Math.atan2(-dx, -dz),
      slope: mix(a.slope, b.slope, t),
      bend: mix(a.bend, b.bend, t),
    };
  }
  const bend = (d) => at[Math.floor(wrap(d, length) / step) % count].bend;
  return { length, sample, bend };
}

const courses = new Map();
export function course(stage = "toast") {
  const id = Object.hasOwn(COURSES, stage) ? stage : "toast";
  if (courses.has(id)) return courses.get(id);
  const spec = COURSES[id];
  const { length, sample, bend } = ribbon(spec);
  const items = [];
  const add = (kind, d, x, r, more) => items.push({ kind, d, x, r, ...more });
  for (const [d, x] of spec.pads) add("pad", d * length, x, 1.73);
  for (const [d, x, kick] of spec.jumps)
    add("ramp", d * length, x, KICKER.halfWidth, kick && { kick });
  for (const [d, x] of spec.mess) add("spill", d * length, x, 1.46);
  add("paw", PAW, 3.4, 1.94);
  // Three buttons trace a line into each boost or jump. The fourth, on a ramp,
  // floats above the landing strip and pays out only to an airborne car.
  for (const [kind, list] of [
    ["pad", spec.pads],
    ["ramp", spec.jumps],
  ]) {
    for (const [d, x, kick] of list) {
      for (let i = 3; i > 0; i--) add("button", d * length - i * 3.18, x * (1 - 0.12 * (i - 1)), 1.28);
      if (kind === "ramp") add("sky", d * length + 8.65, x, 1.85, kick && { lift: 1.25 });
      // A long leap threads a second hoop on the way back down.
      if (kick) add("sky", d * length + 16.6, x, 1.85, { lift: 1.1 });
    }
  }
  // The left lane opens with a jump. Cutting right instead sets up the first pad.
  for (const d of [6.9, 10, 13.1]) add("button", d, -2.48, 1.3);
  add("ramp", 16.65, -2.48, KICKER.halfWidth);
  add("sky", 25.3, -2.48, 1.85);
  const crossings = { toast: [140, 191], sofa: [155, 292], moon: [135, 244, 372], bath: [106, 234, 375] };
  for (const d of crossings[id]) add("roller", d, 0, 1.54);
  items.sort((a, b) => a.d - b.d);
  const ramps = items.filter((o) => o.kind === "ramp");
  const suds = (spec.suds ?? []).map(([d, x]) => ({ d: d * length, x }));
  // True while the tyres are in the foam. Dry courses never look anything up.
  function slick(d, x) {
    for (const patch of suds)
      if (Math.abs(delta(d - patch.d, length)) < SUDS.run / 2 && Math.abs(x - patch.x) < SUDS.halfWidth)
        return true;
    return false;
  }
  function rampHeight(d, x) {
    for (const ramp of ramps) {
      const ahead = delta(ramp.d - d, length);
      if (ahead >= 0 && ahead < KICKER.run && Math.abs(ramp.x - x) <= ramp.r)
        return KICKER.height * (1 - ahead / KICKER.run);
    }
    return 0;
  }
  const track = { id, length, sample, bend, items, suds, slick, rampHeight, goal: length * LAPS };
  courses.set(id, track);
  return track;
}

// The art, bot steering and contact test all sample the same race clock.
export function rollerAt(item, tick) {
  const phase = (((tick + item.d * 17) % 216) * Math.PI) / 108;
  return Math.round(3920 * Math.sin(phase)) / 1000;
}

export function rollerHeight(age) {
  if (age < 0 || age >= KNOCK_UP) return 0;
  const u = age / KNOCK_UP;
  return 26 * u * (1 - u);
}

// A telegraph, a brisk reach and a slower recovery. Both clients use race ticks.
export function pawAt(tick) {
  const t = wrap(tick + 24, 246);
  const swipe = t < 76 ? 0 : t < 92 ? (t - 76) / 16 : t < 146 ? 1 : Math.max(0, 1 - (t - 146) / 34);
  return { swipe, warning: t >= 25 && t < 92, hit: swipe > 0.95 };
}
