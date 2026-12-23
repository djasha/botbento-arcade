// Porto Vela Grand Prix: one rolling-start lap against seven GT3 rivals.
// Fixed 60 Hz, no DOM, no clock and no randomness. Inputs alone decide a run.
import { track, sample, LENGTH, COUNT, STEP, HALF, KERB, LIMIT } from "./track.js";

export { LENGTH, HALF, KERB, LIMIT };
export const FIELD = 8;
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const abs = Math.abs, sign = Math.sign, wrap = i => ((i % COUNT) + COUNT) % COUNT;

const GRIP = 25, AERO = .0022, BRAKE = 36, FLOOR = 28;
const levels = {
  relaxed: { apex: 3.4, cruise: 58, top: 79, rival: .9, pull: .016, assist: 1.05, drain: 17, par: 122 },
  standard: { apex: 2.6, cruise: 60, top: 82, rival: .985, pull: .024, assist: 0, drain: 20, par: 106 },
  expert: { apex: 1.9, cruise: 62, top: 84, rival: 1.03, pull: .034, assist: 0, drain: 22, par: 98 },
};

// Fastest speed that still makes every corner ahead, from one backward pass.
export const pace = new Float64Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  const k = abs(track.k[i]);
  pace[i] = k > AERO + .0014 ? Math.min(130, Math.sqrt(GRIP / (k - AERO))) : 130;
}
for (let i = 2 * COUNT - 1; i >= 0; i--) {
  const a = i % COUNT, b = (i + 1) % COUNT;
  pace[a] = Math.min(pace[a], Math.sqrt(pace[b] * pace[b] + 2 * 24 * STEP));
}
// Outside, inside, outside. Used by rivals, the pilot and the rubbered-in line.
export const line = new Float64Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  let near = 0, far = 0;
  for (let j = -12; j <= 12; j++) near += track.k[wrap(i + j)] / 25;
  for (let j = 38; j <= 62; j++) far += (track.k[wrap(i + j)] + track.k[wrap(i - j)]) / 50;
  line[i] = clamp(near * 640 - far * 420, -5.7, 5.7);
}
export const corners = [];
for (let i = 20; i < COUNT - 20; i++) {
  const g = sign(track.k[i]);
  if (abs(track.k[i]) < 1 / 235) continue;
  let best = i, j = i;
  while (j < COUNT && sign(track.k[j]) === g && abs(track.k[j]) >= 1 / 235) {
    if (abs(track.k[j]) > abs(track.k[best])) best = j;
    j++;
  }
  if (j - i > 14) {
    // Double-apex sweepers reward two separate clips.
    const long = j - i > 190, points = long ? [i + ((j - i) >> 2), j - ((j - i) >> 2)] : [best];
    for (const p of points) corners.push({ d: p * STEP, side: g, x: g * (HALF - .7), r: Math.round(1 / abs(track.k[p])) });
  }
  i = j;
}
const NAMES = ["Quay Corner", "Bridge Exit", "Corniche Rise", "Belvedere", "Cliff Gallery", "Lighthouse Bend", "Signal Point", "Old Hairpin", "Tunnel Descent", "Harbour Chicane", "Casino Corner"];
corners.forEach((c, i) => { c.name = NAMES[i] ?? "Corner " + (i + 1); });

const GRID = [[24, 3], [38, -3], [54, 3.2], [70, -2.6], [88, 2.4], [106, -3.2], [126, 1]];
const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const PRIZE = [3200, 2400, 1800, 1300, 900, 600, 300, 0];

export function createRace({ difficulty, finish = () => {}, sound = () => {} } = {}) {
  const level = levels[difficulty] ?? levels.standard;
  const s = {};
  function reset() {
    Object.assign(s, {
      d: 0, x: 0, vx: 0, v: 46, steer: 0, slip: 0, time: 0, energy: 55, boost: false, brake: false, drift: 0, driftTime: 0,
      driftPay: 0, draft: 0, draftTime: 0, chain: 1, chainClock: 0, bonus: 0, rank: FIELD, corner: 0, apexes: 0, passes: 0,
      hits: 0, bump: 0, scrape: 0, kerb: false, trail: 0, heat: 0, best: 1, done: false, callout: "", show: 0, stamp: 0,
      rivals: GRID.map(([d, x], i) => ({ i, d, x, v: 46, passed: false, brake: false, off: (i % 3 - 1) * .9, end: false })),
    });
  }
  reset();
  const score = () => Math.floor(s.d) + Math.floor(s.bonus);
  function say(text, kind, time = 1.15) { s.callout = text; s.show = time; s.stamp++; if (kind) sound(kind); }
  function reward(name, base, kind = "coin") {
    const gain = base * s.chain;
    s.bonus += gain;
    say(name + (s.chain > 1 ? " \u00d7" + s.chain : "") + "  +" + gain, kind);
    s.chain = Math.min(6, s.chain + 1);
    s.best = Math.max(s.best, s.chain);
    s.chainClock = 11;
  }
  function spoil(text, sting) {
    s.chain = 1; s.chainClock = 0; s.bump = .62; s.hits++;
    say(text, sting, .9);
  }
  function endDrift() {
    if (s.driftTime > .55) {
      const gain = Math.round(s.driftTime * 26) * 10;
      s.v += Math.min(5, 2 + s.driftTime * 2);
      reward("Drift", gain, "boost");
    }
    s.drift = s.driftTime = 0;
  }

  function update(dt, input = {}) {
    if (s.done || !(dt > 0)) return;
    const from = s.d;
    s.time += dt;
    for (const key of ["show", "bump", "scrape", "trail"]) s[key] = Math.max(0, s[key] - dt);
    if (s.chain > 1 && (s.chainClock -= dt) <= 0) { s.chain--; s.chainClock = 5; }

    const k = sample(track.k, s.d), g = sign(k), limit = sample(pace, s.d);
    s.steer += ((input.x || 0) - s.steer) * Math.min(1, dt * (s.steer * input.x < 0 ? 13 : 10.5));
    const pedal = !!input.alt || input.y < 0;

    // A tail-out slide begins by turning in on the brakes at speed.
    const turning = abs(k) > 1 / 260 && s.steer * g > .41;
    if (!s.drift && pedal && turning && s.v > 33) { s.drift = 1; s.driftTime = 0; sound("land"); }
    if (s.drift) {
      if (turning && s.v > 27 && abs(s.x) < HALF + KERB) {
        s.driftTime += dt;
        s.energy += 17 * dt;
      } else endDrift();
    }

    // Slipstream: close behind, lined up, and only while the car ahead is moving.
    const tow = s.rivals.some(r => !r.end && r.d - s.d > 5 && r.d - s.d < 36 && abs(r.x - s.x) < 2.1);
    s.draft = clamp(s.draft + dt * (tow ? 3 : -2.5), 0, 1);
    if (tow) {
      s.draftTime += dt; s.energy += 12 * dt; s.bonus += 90 * dt;
      if (s.show < .1 && s.draftTime > .5) { s.callout = "Slipstream  \u00b7  ERS charging"; s.show = .2; }
    } else s.draftTime = Math.max(0, s.draftTime - dt * .8);

    const armed = !!input.action && !pedal && s.energy > (s.boost ? .01 : 6);
    if (armed && !s.boost) sound("boost");
    s.boost = armed;
    s.brake = pedal;
    s.energy = clamp(s.energy + dt * (s.boost ? -level.drain : pedal ? 15 : 1.6), 0, 100);

    // Longitudinal. Neutral input lifts for corners. Full throttle leaves that to you.
    let aim = input.y > 0 ? level.top : level.cruise, rate = .44;
    if (!(input.y > 0)) aim = Math.min(aim, limit * .96);
    else if (level.assist) aim = Math.min(aim, limit * level.assist);
    if (s.boost) { aim = 98; rate = .8; }
    aim += s.draft * 7;
    if (s.drift) s.v -= (pedal ? 7 : 2) * dt;
    else if (pedal) { s.v = Math.max(Math.min(s.v, FLOOR), s.v - BRAKE * dt); s.trail = 1.1; }
    else if (aim < s.v) s.v = Math.max(aim, s.v - 27 * dt);
    else s.v += (aim - s.v) * rate * dt;
    s.heat = clamp(s.heat + dt * (pedal && s.v > 32 ? 1.7 : -.55), 0, 1);
    const slope = (sample(track.py, s.d + 4) - sample(track.py, s.d - 4)) / 8;
    s.v -= 6 * slope * dt;

    // Lateral. Past the grip limit the car washes toward the outside wall.
    const load = s.v * s.v * abs(k), grip = (GRIP + AERO * s.v * s.v) * (s.drift ? 1.3 : 1);
    const over = Math.max(0, load - grip), inward = s.steer * g > 0;
    const authority = 11.5 * (inward ? Math.max(.3, 1 - .45 * Math.min(1, load / grip)) : 1) * (s.drift && inward ? 1.19 : 1);
    s.vx += (s.steer * authority - g * Math.min(15, over * .62) - s.vx) * Math.min(1, dt * 6.5);
    s.v -= Math.min(18, over * .55) * dt;
    s.x += s.vx * dt;
    const lean = s.drift ? g * (.3 + .12 * Math.min(1, s.driftTime)) : s.vx * .011;
    s.slip += (lean - s.slip) * Math.min(1, dt * 5);

    const wide = abs(s.x);
    s.kerb = wide > HALF - .6 && wide < HALF + KERB;
    if (wide > HALF + KERB) s.v -= Math.max(0, s.v - 40) * .5 * dt;
    if (wide > LIMIT) {
      const side = sign(s.x);
      s.x = side * LIMIT;
      s.scrape = .16;
      if (s.vx * side > 0) s.vx = -side * 2.4;
      if (!s.bump) {
        s.v = Math.max(27, s.v * .82);
        if (s.drift) { s.drift = s.driftTime = 0; }
        spoil("Barrier contact", "hit");
      }
      s.v = Math.max(27, s.v - 10 * dt);
    }

    const travel = Math.max(20, s.v) * dt;
    s.d = Math.min(LENGTH, from + travel);

    while (s.corner < corners.length && corners[s.corner].d <= s.d) {
      const c = corners[s.corner++], miss = abs(s.x - c.x);
      if (miss <= level.apex && !s.bump) {
        s.apexes++;
        s.energy = Math.min(100, s.energy + 13);
        const pure = miss < level.apex * .45;
        reward(s.trail > 0 && !s.drift ? "Trail-braked apex" : pure ? "Perfect apex" : "Clean apex", (pure ? 400 : 300) + (s.trail > 0 ? 100 : 0));
      }
    }

    const last = s.d === LENGTH ? (LENGTH - from) / travel : Infinity;
    let ahead = 0;
    for (const r of s.rivals) {
      if (r.end) { ahead++; continue; }
      const skill = level.rival - r.i * .008, tight = sample(pace, r.d);
      const gap = s.d - r.d;
      let goal = Math.min(tight * skill, (level.top - 2) * skill) + clamp(gap * level.pull, -5, 4.5);
      let to = clamp(sample(line, r.d) * .82 + r.off * 1.5, -6.2, 6.2);
      for (const o of s.rivals) {
        const dz = o.d - r.d;
        if (o === r || dz <= 0 || dz > 11 || abs(o.x - r.x) > 2.3) continue;
        goal = Math.min(goal, o.v - .6);
        to = o.x > 0 ? o.x - 3.1 : o.x + 3.1;
      }
      // Give a car alongside racing room.
      if (abs(gap) < 7 && abs(s.x - r.x) < 3.4) to = r.x + (r.x >= s.x ? 1.2 : -1.2);
      r.brake = r.v > goal + 1.2;
      r.v += clamp((goal - r.v) * 1.7, -30, 13) * dt;
      r.x = clamp(r.x + clamp((to - r.x) * 1.4, -4.2, 4.2) * dt, -7.6, 7.6);
      const need = (LENGTH - r.d) / (r.v * dt);
      r.d += r.v * dt;
      if (s.d === LENGTH ? need < last : r.d > s.d) ahead++;
      const dz = s.d - r.d, dx = s.x - r.x;
      if (abs(dz) < 4.5 && abs(dx) < 2.02) {
        const side = dx === 0 ? (r.i % 2 ? 1 : -1) : sign(dx);
        s.x = clamp(r.x + side * 2.04, -LIMIT, LIMIT);
        s.vx = side * 4;
        r.x = clamp(r.x - side * .12, -7.6, 7.6);
        if (!s.bump) { s.v = Math.max(27, dz < 0 ? Math.min(s.v, r.v) * .93 : s.v * .95); s.drift = s.driftTime = 0; spoil("Contact", "hit"); }
      }
      if (dz > 5.5 && !r.passed) {
        r.passed = true; s.passes++;
        if (!s.bump) reward(s.draftTime > .35 ? "Slingshot pass" : "Clean overtake", s.draftTime > .35 ? 500 : 400, "chime");
      }
      if (r.d >= LENGTH) r.end = true;
    }
    s.rank = 1 + ahead;
    if (s.d >= LENGTH) {
      s.time -= (1 - Math.min(1, last)) * dt;
      s.done = true; s.boost = s.brake = false;
      if (s.driftTime > .55) endDrift();
      s.bonus = Math.floor(s.bonus) + PRIZE[s.rank - 1] + Math.max(0, Math.floor((level.par + 24 - s.time) * 90)) + (s.hits ? 0 : 1000);
      s.show = 0;
      sound("win");
      finish({
        score: score(),
        title: s.rank === 1 ? "Victory at Porto Vela" : ORDINAL[s.rank - 1] + " at Porto Vela",
        detail: clock(s.time) + " \u00b7 " + s.apexes + "/" + corners.length + " apexes \u00b7 " + s.passes + " overtakes" + (s.hits ? "" : " \u00b7 clean race"),
      });
    }
  }
  function clock(t) {
    const m = Math.floor(t / 60), r = t - m * 60;
    return m + ":" + (r < 10 ? "0" : "") + r.toFixed(2);
  }
  function status() {
    const c = corners[s.corner], far = c ? Math.ceil((c.d - s.d) / 10) * 10 : 0;
    const hot = c && s.v > sample(pace, s.d + 26) * 1.04;
    const prompt = s.show > 0 ? s.callout : s.drift ? "Drift  \u00b7  hold the slide" : hot ? "Brake  \u00b7  " + c.name :
      c && far <= 260 ? c.name + (c.side > 0 ? " right" : " left") + "  \u00b7  " + far + " m" : c ? "Flat out  \u00b7  chain \u00d7" + s.chain : "Finish line ahead";
    return {
      score: score(), primary: Math.round(s.v * 3.6) + " km/h", secondary: Math.round(s.energy) + "%",
      progress: s.d / LENGTH, hint: "P" + s.rank + "/" + FIELD + "  \u00b7  " + prompt,
    };
  }
  function inspect() {
    const c = corners[s.corner];
    return {
      d: s.d, x: s.x, vx: s.vx, v: s.v, energy: s.energy, boost: s.boost, brake: s.brake, drift: s.drift, driftTime: s.driftTime,
      draft: s.draft, chain: s.chain, rank: s.rank, hits: s.hits, apexes: s.apexes, passes: s.passes, time: s.time, bonus: s.bonus,
      corner: s.corner, apexIn: c ? c.d - s.d : -1, apexX: c?.x ?? 0, apexR: c?.r ?? 0, done: s.done,
      limit: sample(pace, s.d + s.v * .12), ahead: sample(pace, s.d + 60), bend: sample(track.k, s.d + 6),
      line: sample(line, s.d + s.v * .22),
      cars: s.rivals.filter(r => !r.end && r.d > s.d - 8 && r.d < s.d + 70).map(r => ({ gap: r.d - s.d, x: r.x, v: r.v })),
    };
  }
  return { state: s, level, reset, update, inspect, status };
}

// The built-in driver. pace 0 cruises, 1 attacks. reaction is ticks between decisions.
export function botPolicy(s, { skill = 1, reaction = 3 } = {}) {
  const attack = skill > .7, calm = skill < .3;
  const lag = .1 + reaction / 120, dead = .22 + reaction * .055;
  let to = s.line * (calm ? .5 : .95);
  if (s.apexIn > 0 && s.apexIn < s.v * .95 && !calm) to = s.apexX;
  // Take the open side of the nearest car. Sit in its tow until there is a run.
  let near;
  for (const c of s.cars) if (c.gap > -5.5 && c.gap < 11 + Math.max(0, s.v - c.v) * 1.15 && (!near || c.gap < near.gap)) near = c;
  if (near && Math.abs(near.x - to) < 3) {
    const left = near.x - 3.3, right = near.x + 3.3;
    to = right > 6.9 || (left > -6.9 && Math.abs(left - s.x) < Math.abs(right - s.x)) ? left : right;
  } else if (!near && attack) {
    const tow = s.cars.find(c => c.gap > 11 && c.gap < 40);
    if (tow && Math.abs(s.bend) < .003) to = tow.x;
  }
  const error = to - s.x - s.vx * lag;
  const x = Math.abs(error) > dead ? Math.sign(error) : 0;
  const margin = calm ? .93 : attack ? 1.035 : .985;
  const hot = s.v > s.limit * margin;
  const slide = attack && s.apexR && s.apexR < 75 && Math.abs(s.bend) > 1 / 120 && x * s.bend > 0 && s.v > 34;
  const go = !hot && s.ahead > s.v + 7 && Math.abs(s.bend) < .006;
  return {
    x, y: calm ? 0 : 1, alt: !!(hot || slide),
    action: go && !calm && (attack ? s.energy > 9 || s.boost : s.energy > 55 || (s.boost && s.energy > 14)),
  };
}
