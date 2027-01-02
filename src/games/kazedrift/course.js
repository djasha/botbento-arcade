// The three descents. Everything the simulation reads is plain arithmetic on
// one-metre samples, so both ends of a room and the replay check agree exactly.
// Positions are only used to draw the road.
export const HALF = 4.6; // painted road, centre to shoulder line
export const WALL = 5.25; // guard rail on the sea side, kerb on the hill side
export const LANE = 2.3;
const RUNOFF = 420;

// ["s", metres, grade] is a straight. ["c", degrees, radius, grade] is a bend,
// positive to the right. Headings stay within ±85° so the coast never folds.
const layouts = {
  aozora: {
    seed: 11,
    parts: [
      ["s", 120, 0.045], ["c", 32, 130, 0.05], ["s", 45, 0.055], ["c", -68, 72, 0.05], ["s", 70, 0.06],
      ["c", 84, 58, 0.052], ["s", 105, 0.07], ["c", -96, 54, 0.05], ["s", 130, 0.06], ["c", 62, 92, 0.055],
      ["s", 80, 0.075], ["c", 56, 64, 0.05], ["s", 40, 0.05], ["c", -118, 50, 0.048], ["s", 125, 0.065],
      ["c", 70, 84, 0.055], ["s", 95, 0.06], ["c", -64, 66, 0.05], ["c", 42, 105, 0.045], ["s", 190, 0.035],
    ],
    cones: [[148, -1.9], [322, -2.4], [505, -0.9], [742, -2.2], [975, -1.4], [1195, -2.5], [1420, -0.8], [1655, -2.1], [1805, -1.2]],
    ramps: [[418, -2.1], [836, -1.9], [1290, -2.2], [1745, -1.7]],
  },
  yugure: {
    seed: 29,
    parts: [
      ["s", 105, 0.05], ["c", -44, 96, 0.055], ["s", 60, 0.06], ["c", 88, 60, 0.05], ["s", 55, 0.06],
      ["c", -72, 62, 0.055], ["c", 58, 78, 0.05], ["s", 140, 0.072], ["c", -104, 52, 0.05], ["s", 70, 0.06],
      ["c", 46, 120, 0.055], ["s", 60, 0.055], ["c", 84, 54, 0.048], ["s", 130, 0.068], ["c", -92, 58, 0.05],
      ["s", 65, 0.06], ["c", 66, 70, 0.055], ["s", 110, 0.06], ["c", -60, 88, 0.05], ["s", 180, 0.035],
    ],
    cones: [[128, -1.6], [300, -2.3], [520, -1.1], [690, -2.4], [930, -1.7], [1120, -2.2], [1345, -0.9], [1560, -2.0], [1790, -1.5]],
    ramps: [[600, -2.0], [1030, -1.8], [1450, -2.2], [1725, -1.9]],
  },
  shiozaki: {
    seed: 53,
    parts: [
      ["s", 110, 0.048], ["c", 52, 84, 0.052], ["s", 70, 0.062], ["c", -98, 56, 0.05], ["s", 95, 0.065],
      ["c", 76, 66, 0.052], ["s", 50, 0.055], ["c", 40, 110, 0.05], ["s", 75, 0.06], ["c", -122, 50, 0.048],
      ["s", 135, 0.07], ["c", 64, 76, 0.05], ["c", -50, 82, 0.05], ["s", 85, 0.06], ["c", 90, 56, 0.05],
      ["s", 120, 0.066], ["c", -72, 64, 0.05], ["s", 60, 0.055], ["c", 38, 120, 0.045], ["s", 190, 0.035],
    ],
    cones: [[140, -2.0], [338, -1.3], [560, -2.3], [770, -1.0], [1010, -2.2], [1235, -1.8], [1440, -2.4], [1690, -1.1], [1742, -2.0]],
    ramps: [[450, -1.9], [900, -2.1], [1330, -1.8], [1780, -2.1]],
  },
};
export const courseIds = Object.keys(layouts);

// A small integer hash. The same in every engine, unlike Math.sin.
export function random(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blur(values, radius) {
  const out = new Float64Array(values.length), last = values.length - 1;
  let sum = 0;
  for (let i = -radius; i <= radius; i++) sum += values[Math.min(last, Math.max(0, i))];
  for (let i = 0; i <= last; i++) {
    out[i] = sum / (radius * 2 + 1);
    sum += values[Math.min(last, i + radius + 1)] - values[Math.max(0, i - radius)];
  }
  return out;
}

const built = new Map();
export function course(id) {
  const key = layouts[id] ? id : "aozora";
  if (!built.has(key)) built.set(key, build(key));
  return built.get(key);
}

function build(id) {
  const { parts, cones, ramps, seed } = layouts[id];
  const bends = [], grades = [];
  for (const [kind, a, b, c] of parts) {
    const metres = kind === "s" ? a : Math.round((Math.abs(a) * b * 3.14159265) / 180);
    const bend = kind === "s" ? 0 : Math.sign(a) / b, grade = kind === "s" ? b : c;
    for (let i = 0; i < metres; i++) { bends.push(bend); grades.push(grade); }
  }
  const length = bends.length;
  for (let i = 0; i < RUNOFF; i++) { bends.push(0); grades.push(i < 60 ? 0.02 : 0.004); }
  const bend = blur(blur(bends, 11), 8), grade = blur(blur(grades, 16), 12);
  const size = bend.length;

  // Drawn geometry. The last metres sit just above the water.
  const x = new Float64Array(size), y = new Float64Array(size), z = new Float64Array(size), yaw = new Float64Array(size);
  for (let i = 1; i < size; i++) {
    const h = yaw[i - 1] + bend[i - 1] * 0.5;
    x[i] = x[i - 1] + Math.sin(h);
    z[i] = z[i - 1] - Math.cos(h);
    y[i] = y[i - 1] - grade[i - 1];
    yaw[i] = yaw[i - 1] + bend[i - 1];
  }
  const sea = y[size - 1] - 4.2;
  for (let i = 0; i < size; i++) y[i] -= sea;

  const last = size - 1;
  const at = (array, d) => {
    const s = d < 0 ? 0 : d > last - 0.001 ? last - 0.001 : d, i = Math.floor(s);
    return array[i] + (array[i + 1] - array[i]) * (s - i);
  };
  /** Road surface at `d` metres, `side` metres right of centre. Behind the start it runs straight back. */
  function sample(d, side = 0, out = {}) {
    const h = at(yaw, d), back = d < 0 ? d : 0;
    out.yaw = h;
    out.sin = Math.sin(h);
    out.cos = Math.cos(h);
    out.grade = at(grade, d);
    out.bend = at(bend, d);
    out.x = at(x, d) + out.cos * side + out.sin * back;
    out.y = at(y, d) - out.grade * back;
    out.z = at(z, d) + out.sin * side - out.cos * back;
    return out;
  }

  // Traffic climbs towards you. Starting points are spaced so that a quick
  // run meets a van about every eight seconds.
  const rng = random(seed + 7);
  const vans = Array.from({ length: 13 }, (_, i) => ({
    start: 250 + i * 232 + Math.floor(rng() * 70),
    speed: 9.5 + Math.floor(rng() * 5) * 0.5,
    x: LANE + (rng() - 0.5) * 0.4,
    kind: i % 3 === 1 ? "car" : "van",
    paint: Math.floor(rng() * 5),
  }));
  // Rows of cones and kickers only make sense where the road runs straight.
  const straighten = d => {
    let s = d;
    while (s < length - 90 && (Math.abs(bend[s]) > 0.0035 || Math.abs(bend[s + 22]) > 0.0045)) s++;
    return s;
  };
  const kickers = ramps.map(([d, rx]) => ({ d: straighten(d), x: rx, half: 1.05, kind: "ramp" }));
  const gates = cones.map(([d, cx], i) => ({
    d: straighten(d), x: cx, half: 0.95 + (i % 2) * 0.3, count: 3 + (i % 2), kind: "cones",
  })).filter(g => !kickers.some(r => g.d - r.d > -16 && g.d - r.d < 44))
    .filter((g, i, all) => !i || g.d - all[i - 1].d > 50);
  return {
    id, seed, length, size, sample,
    bend: d => at(bend, d), grade: d => at(grade, d),
    gates, ramps: kickers,
    vans,
    get finish() { return length; },
  };
}
export const RAMP = { length: 3.1, height: 0.72 };
/** Height of a kicker under a wheel, or 0. `d` is the lip. */
export function rampHeight(track, d, x) {
  for (const r of track.ramps) {
    const back = r.d - d;
    if (back >= 0 && back < RAMP.length && Math.abs(x - r.x) < r.half) {
      const t = 1 - back / RAMP.length;
      return RAMP.height * t * t * (1.6 - 0.6 * t);
    }
  }
  return 0;
}
/** Where an oncoming van is at a tick after the start. */
export const vanAt = (van, tick) => van.start - (van.speed * Math.max(0, tick)) / 60;
/** The x position of cone `i` in a gate. */
export const coneX = (gate, i) => gate.x + (gate.count === 1 ? 0 : (i / (gate.count - 1)) * 2 - 1) * gate.half;
