import { CatmullRomCurve3, Vector3 } from "three";
import { meta } from "./meta.js";

export const LAPS = 3,
  EDGE = 7.8;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const wrap = (d, length) => ((d % length) + length) % length;

// Clockwise, +X to the right of the grid. Metres along the centreline are
// authoritative. Rendering never integrates velocity or feeds poses back.
const courses = [
  [
    [0, 0, 0],
    [0, 1, -65],
    [30, 4, -116],
    [120, 9, -132],
    [145, 5, -86],
    [81, 1, -38],
    [97, 0, 6],
    [190, 2, -5],
    [224, 6, 64],
    [156, 4, 118],
    [51, 0, 112],
    [3, 0, 70],
  ],
  [
    [0, 0, 0],
    [1, 3, -80],
    [43, 15, -130],
    [95, 18, -91],
    [63, 11, -23],
    [113, 1, 4],
    [162, 8, -58],
    [221, 17, -37],
    [226, 10, 40],
    [150, -3, 92],
    [104, 1, 154],
    [30, 7, 138],
    [1, 0, 73],
  ],
  [
    [0, 0, 0],
    [0, 1, -84],
    [64, 12, -145],
    [165, 14, -126],
    [205, 4, -63],
    [166, 0, -18],
    [90, 5, -27],
    [64, 8, 27],
    [132, 1, 60],
    [188, 8, 95],
    [152, 13, 160],
    [56, 6, 156],
    [0, 0, 95],
  ],
];

export function createTrack(id) {
  const index = Math.max(
    0,
    meta.coop.stages.findIndex((s) => s.id === id),
  );
  const curve = new CatmullRomCurve3(
    courses[index].map((p) => new Vector3(...p)),
    true,
  );
  curve.arcLengthDivisions = 2048;
  const length = Math.round(curve.getLength());
  const at = (d, out) => curve.getPointAt(wrap(d, length) / length, out);
  // Quantize the physics lookup once. No transcendentals in the tick loop.
  const bends = Array.from({ length }, (_, i) => {
    const a = at(i)
        .sub(at(i - 5))
        .normalize(),
      b = at(i + 5)
        .sub(at(i))
        .normalize();
    return Math.round(clamp((a.x * b.z - a.z * b.x) * 7, -1, 1) * 1000) / 1000;
  });
  function turn(d) {
    const n = wrap(d, length),
      i = Math.floor(n);
    return bends[i] + (bends[(i + 1) % length] - bends[i]) * (n - i);
  }
  // Rendering asks for a few dozen poses a frame, each worth three searches of
  // the spline. Sample it once per quarter metre and blend between neighbours.
  const cells = length * 4,
    STRIDE = 5;
  let table;
  function sample() {
    const forward = new Vector3(),
      behind = new Vector3(),
      p = new Vector3();
    table = new Float64Array((cells + 1) * STRIDE);
    let yaw = 0;
    for (let i = 0; i <= cells; i++) {
      const d = i / 4;
      at(d, p);
      at(d + 0.3, forward).sub(at(d - 0.3, behind)).normalize();
      const heading = Math.atan2(-forward.x, -forward.z);
      // Keep the angle continuous so a blend never takes the long way round.
      yaw = i ? yaw + Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw)) : heading;
      const n = i * STRIDE;
      table[n] = p.x;
      table[n + 1] = p.y;
      table[n + 2] = p.z;
      table[n + 3] = yaw;
      table[n + 4] = Math.asin(forward.y);
    }
  }
  function pose(d, x = 0, h = 0, out = { p: new Vector3() }) {
    if (!table) sample();
    const u = wrap(d, length) * 4,
      i = Math.min(cells - 1, Math.floor(u)),
      t = u - i,
      a = i * STRIDE,
      b = a + STRIDE,
      mix = 1 - t;
    const yaw = table[a + 3] * mix + table[b + 3] * t,
      bank = -turn(d) * (index === 1 ? 0.31 : 0.105);
    out.p.set(
      table[a] * mix + table[b] * t + Math.cos(yaw) * x,
      table[a + 1] * mix + table[b + 1] * t + Math.tan(bank) * x + h,
      table[a + 2] * mix + table[b + 2] * t - Math.sin(yaw) * x,
    );
    out.yaw = yaw;
    out.bank = bank;
    out.pitch = table[a + 4] * mix + table[b + 4] * t;
    return out;
  }
  const boxes = [23, 0.29 * length, 0.54 * length, 0.79 * length].flatMap((d) =>
    [-6, -3, 0, 3, 6].map((x) => ({ d, x })),
  );
  if (index === 0) boxes.push({ d: length - 12, x: -6 }, { d: length - 12, x: 6 });
  const pads = [
    [60, 0],
    [0.22 * length, 4],
    [0.46 * length, -4],
    [0.71 * length, 3],
    [0.92 * length, -2],
  ].map(([d, x]) => ({ d, x }));
  const ramps = [
    { d: length * 0.16, x: 0 },
    { d: length * 0.63, x: -3 },
  ];
  if (index === 2) ramps.push({ d: length - 24, x: 0, big: true });
  const cave = index === 2 ? [length * 0.256, length * 0.332] : null;
  return { id: meta.coop.stages[index].id, index, length, turn, pose, boxes, pads, ramps, cave };
}
