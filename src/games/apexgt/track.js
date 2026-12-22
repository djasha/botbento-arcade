// Porto Vela Grand Prix circuit: a 5.4 km clockwise loop around a harbour.
// Only + - * / and sqrt are used here, so every engine derives the same track.
export const LENGTH = 5400;
export const STEP = 2;
export const COUNT = LENGTH / STEP;
export const HALF = 7.4;      // Painted track edge.
export const KERB = 1.5;      // Apex kerb beyond the edge.
export const LIMIT = 10.1;    // Barrier face, measured to the car's centre.

// x east, z south, y above sea level. The harbour is on the driver's right.
const PLAN = [
  [560, 640, 5], [380, 642, 5], [190, 640, 5], [0, 636, 5], [-190, 634, 5.5], [-350, 636, 7],
  [-470, 634, 9], [-560, 590, 11], [-580, 500, 13], [-576, 380, 16], [-590, 230, 18.5], [-600, 80, 19.5], [-600, -70, 19.5],
  [-590, -220, 18.5], [-555, -350, 17], [-580, -470, 18], [-660, -560, 20], [-650, -690, 24], [-530, -765, 28],
  [-390, -720, 32], [-290, -600, 35], [-160, -550, 37], [-30, -610, 38.5], [40, -740, 39], [170, -815, 38],
  [310, -780, 35], [380, -660, 31], [350, -550, 28], [265, -505, 26], [185, -490, 24.5], [140, -440, 23], [160, -380, 21.5], [230, -355, 20], [350, -375, 18],
  [490, -420, 16], [620, -385, 14], [690, -260, 12], [710, -110, 10], [712, 50, 8], [704, 190, 7],
  [680, 290, 6], [625, 360, 5], [640, 430, 5], [725, 480, 5], [785, 545, 5], [785, 620, 5], [720, 658, 5], [640, 645, 5],
];

function build() {
  const n = PLAN.length, sub = 48, raw = [];
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2, 3].map(j => PLAN[(i + j) % n]);
    for (let q = 0; q < sub; q++) {
      const t = q / sub, a = 1 - t;
      const w = [a * a * a, 3 * t * t * t - 6 * t * t + 4, -3 * t * t * t + 3 * t * t + 3 * t + 1, t * t * t];
      raw.push([0, 1, 2].map(c => (w[0] * p[0][c] + w[1] * p[1][c] + w[2] * p[2][c] + w[3] * p[3][c]) / 6));
    }
  }
  const at = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length], dx = b[0] - a[0], dz = b[1] - a[1];
    at.push(at[i - 1] + Math.sqrt(dx * dx + dz * dz));
  }
  const size = LENGTH / at[raw.length];
  const px = new Float64Array(COUNT), py = new Float64Array(COUNT), pz = new Float64Array(COUNT);
  for (let i = 0, j = 0; i < COUNT; i++) {
    const d = i * STEP / size;
    while (at[j + 1] <= d) j++;
    const t = (d - at[j]) / (at[j + 1] - at[j]), a = raw[j], b = raw[(j + 1) % raw.length];
    px[i] = (a[0] + (b[0] - a[0]) * t) * size;
    pz[i] = (a[1] + (b[1] - a[1]) * t) * size;
    py[i] = a[2] + (b[2] - a[2]) * t;
  }
  const w = i => (i + COUNT) % COUNT;
  const tx = new Float64Array(COUNT), tz = new Float64Array(COUNT), k = new Float64Array(COUNT), bend = new Float64Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const dx = px[w(i + 1)] - px[w(i - 1)], dz = pz[w(i + 1)] - pz[w(i - 1)], l = Math.sqrt(dx * dx + dz * dz);
    tx[i] = dx / l; tz[i] = dz / l;
  }
  for (let i = 0; i < COUNT; i++) {
    const a = w(i - 2), b = w(i + 2);
    bend[i] = (tx[a] * tz[b] - tz[a] * tx[b]) / (4 * STEP);
  }
  for (let i = 0; i < COUNT; i++) {
    let sum = 0;
    for (let j = -5; j <= 5; j++) sum += bend[w(i + j)];
    k[i] = sum / 11;
  }
  return { px, py, pz, tx, tz, k };
}
export const track = build();

// Linear lookup. Positive curvature turns right, toward the harbour.
export function sample(list, d) {
  const u = d / STEP, i = Math.floor(u), t = u - i;
  const a = ((i % COUNT) + COUNT) % COUNT, b = (a + 1) % COUNT;
  return list[a] + (list[b] - list[a]) * t;
}
