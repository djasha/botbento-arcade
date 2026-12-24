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
  const forward = new Vector3(), behind = new Vector3();
  function pose(d, x = 0, h = 0, out = { p: new Vector3() }) {
    const p = at(d, out.p),
      f = at(d + 0.3, forward)
        .sub(at(d - 0.3, behind))
        .normalize();
    const yaw = Math.atan2(-f.x, -f.z),
      bank = -turn(d) * (index === 1 ? 0.31 : 0.105);
    p.x += Math.cos(yaw) * x;
    p.z -= Math.sin(yaw) * x;
    p.y += Math.tan(bank) * x + h;
    out.yaw = yaw;
    out.bank = bank;
    out.pitch = Math.asin(f.y);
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
