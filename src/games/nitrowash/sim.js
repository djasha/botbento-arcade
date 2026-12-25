// Nitro Wash, the whole race at a fixed 60 Hz. No DOM, renderer, clock or
// random source. Only + - * / and Math.sqrt/floor/min/max/abs/sign decide the
// result, so browsers, Node and the Worker agree on every bit.

export const LENGTH = 4500;
export const HZ = 60;
export const LANES = [-7.2, -3.6, 0, 3.6, 7.2];
export const CRUISE = 43, THROTTLE = 60, NITRO = 79, OVERDRIVE = 92;

// Flood-wash: water stands on the course between these distances. The grid
// waits in the first pool and the flag flies over the last.
export const WASHES = [[-120, 120], [1540, 2360], [3220, 3500], [4330, 4720]].map(([from, to]) => ({ from, to }));
export const washAt = d => WASHES.find(w => d >= w.from && d <= w.to);

const smooth = t => t * t * (3 - 2 * t);
function knot(list, step, d) {
  const at = Math.max(0, Math.min(list.length - 1.0001, d / step)), i = Math.floor(at);
  return list[i] + (list[i + 1] - list[i]) * smooth(at - i);
}
// Signed curvature (1/km, positive bends right), one knot per 180 m.
const bends = [0, 0, 1.6, 3.0, .4, -2.8, -3.6, -.8, 1.4, 1.8, -1.2, -1.6, 1.4, 2.6, 0, -4.6, -4.2, 1.0, 5.0, 4.2, -1.4, -5.0, -2.4, 3.2, 2.8, 0];
export const curvature = d => knot(bends, 180, d) / 1100;
// How far the car's centre may leave the middle: open flats, then rock.
const room = [12, 13.5, 14, 14, 14, 14, 13, 12.5, 12.5, 12.5, 11, 9.4, 9.2, 9.2, 10, 10, 9.2, 9.2, 10, 10];
export const roomAt = d => knot(room, 250, d);
// Packed ruts end here and soft sand drags at the wheels.
export const EDGE = 9.4;
export const rocky = d => d > 2440 && d < 4420;

// The gravel bar that threads each wash. Shallow water over it skims; anywhere
// else the car ploughs.
const bar = [0, 0, 0, 0, 3.4, -4.2, 5.2, 1.0, -5.6, -2.2, 4.8, 5.4, -3.6, -5.8, 1.6, 6.0, .4, -5.0, 2.6, 5.6, -2.0, -5.4, 3.2, 0, 0, 0];
export const shallowsAt = d => {
  if (d < 130) return 0;
  if (d > 4300) return knot([0, 3.4, -3.2, 2.4, 0, 0], 60, d - 4300);
  if (d > 3000) return knot([0, 0, -3.6, 4.4, -4.6, 3.8, 0, 0], 72, d - 3090);
  return knot(bar, 40, d - 1400);
};
export const BAR = 2.1;

// Dunes the wind has cut into ramps. A slow car rolls over them.
export const JUMPS = [560, 1130, 2660, 3700].map(d => ({ d, crest: d + 32, end: d + 58 }));
export const DUNE = { run: 32, rise: 2.1, lee: 26 };
export function lift(d) {
  for (const j of JUMPS) if (d > j.d && d < j.end) {
    if (d < j.crest) { const t = (d - j.d) / DUNE.run; return DUNE.rise * t * t; }
    const t = 1 - (d - j.crest) / DUNE.lee;
    return DUNE.rise * smooth(t);
  }
  return 0;
}
const lip = 2 * DUNE.rise / DUNE.run;

// 0 is a scrap barricade that shatters, 1 a boulder that does not.
export const OBSTACLES = [
  [250, 3.6, 0], [330, -7.2, 1], [400, 0, 0], [470, 7.2, 1], [790, -3.6, 0], [860, 3.6, 1], [930, -7.2, 0], [1000, 0, 0],
  [1070, 7.2, 1], [1360, -3.6, 0], [1430, 3.6, 0], [1500, -7.2, 1], [1660, 7.2, 1], [1790, -7.2, 1], [1880, 3.6, 1],
  [2010, 0, 1], [2120, -3.6, 1], [2250, 3.6, 1], [2410, -7.2, 0], [2480, 0, 0], [2550, 7.2, 1], [2600, -3.6, 0], [2890, 3.6, 0],
  [2960, -7.2, 1], [3040, 0, 0], [3110, 7.2, 0], [3180, -3.6, 1], [3300, -3.6, 1], [3430, -7.2, 1], [3560, 3.6, 0], [3630, -3.6, 0],
  [3930, 0, 0], [3990, -7.2, 1], [4050, 3.6, 0], [4120, -3.6, 0], [4190, 7.2, 1], [4250, 0, 0], [4410, -7.2, 1],
].map(([d, x, kind], id) => ({ id, d, x, kind, half: kind ? 1.95 : 2.5 }));
const SMASH = 64;                   // Fast enough to go through timber.

const levels = {
  relaxed: { storm: 27, pace: 44, spread: 1.6, bite: .78, par: 112 },
  standard: { storm: 33, pace: 52.5, spread: 2.2, bite: .64, par: 92 },
  expert: { storm: 38, pace: 58, spread: 2.6, bite: .54, par: 80 },
};
// The field is strung out, so there is always one more flag to chase.
const HEADSTART = [13, 44, 118, 235, 390];
const PLACE = [2500, 1800, 1200, 700, 350, 150];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Small integer scramble. Same seed, same rivals.
const pick = (seed, a, b) => {
  let n = (seed ^ Math.imul(a + 17, 0x2f0b4c47) ^ Math.imul(b + 5, 0x6a09e667)) >>> 0;
  n = Math.imul(n ^ (n >>> 14), 0x5bd1e995) >>> 0;
  return (n ^ (n >>> 13)) >>> 0;
};

export function createSimulation({ seed = 721, difficulty = "standard", finish = () => {}, sound = () => {} } = {}) {
  const level = levels[difficulty] ?? levels.standard;
  let s;

  function reset() {
    s = {
      d: 0, x: 0, vx: 0, speed: 18, height: 0, vy: 0, ticks: 0, steer: 0,
      charge: 55, burn: 0, drifting: 0, drift: 0, loose: 0, drafting: false, slip: 0, skim: 0, wading: false, kick: 0,
      scrape: 0, stun: 0, airborne: 0, air: 0, combo: 1, hold: 0, clean: 0,
      bonus: 0, passes: 0, hits: 0, slides: 0, smashes: 0, skims: 0, next: 0, storm: -230, rank: 6, ended: false,
      rivals: Array.from({ length: 5 }, (_, id) => {
        const x = LANES[(id * 3 + 1) % 5];
        return { id, d: HEADSTART[id], x, vx: 0, lane: x, speed: 17, height: 0, vy: 0, burn: 0, bump: 0, passed: 0, ahead: true };
      }),
      events: [], note: "", noteTicks: 0,
    };
  }
  reset();

  const score = () => Math.floor(s.d) + s.bonus;
  const emit = (type, detail) => { s.events.push({ type, ...detail }); };
  const fuel = n => { s.charge = Math.min(100, s.charge + n); };
  function award(points, label) {
    s.bonus += points;
    s.note = label + " +" + points;
    s.noteTicks = 90;
  }
  function chain() { s.combo = Math.min(5, s.combo + 1); s.hold = 8 * HZ; }
  function spoil() { s.combo = 1; s.hold = s.clean = 0; }

  function endDrift() {
    if (s.drift >= 24) {
      award(Math.floor(s.drift * 2.5) * s.combo, "Drift");
      s.slides++;
      // The tyres bite and throw the car out of the corner.
      s.kick = Math.min(70, s.drift);
      chain();
      emit("grip");
      sound("coin");
    }
    s.drift = s.drifting = s.loose = 0;
  }

  // Dunes are the same for everybody. Returns true on the tick a car lands.
  function fly(c, dt, before) {
    const ground = lift(c.d);
    // Below 31 m/s the wheels stay on the sand all the way down the lee side.
    if (c.vy || (c.height > ground + .001 && c.speed > 31)) {
      c.vy -= 13.5 * dt;
      c.height += c.vy * dt;
      if (c.height <= ground) { c.height = ground; c.vy = 0; return true; }
      return false;
    }
    c.height = ground;
    if (c.speed > 31 && JUMPS.some(j => before < j.crest && c.d >= j.crest)) {
      c.height = DUNE.rise;
      c.vy = Math.min(9, c.speed * lip);
      if (c === s) { endDrift(); emit("jump"); sound("jump"); }
    }
    return false;
  }

  function moveRivals(dt) {
    for (const r of s.rivals) {
      const gap = r.d - s.d;
      if (r.burn) r.burn--;
      else if ((s.ticks + r.id * 41) % 150 === 0 && pick(seed, r.id, s.ticks) % 5 < 2 && r.d > 260) r.burn = 96;
      // A light tether keeps the pack in sight without copying the player.
      let want = level.pace + r.id * level.spread + (gap > 430 ? -7 : gap > 260 ? -2 : gap < -260 ? 0 : gap < -14 ? 6 : 0);
      if (r.burn) want += 9;
      want -= Math.abs(curvature(r.d)) * 600;
      if (s.ticks < 240) want = Math.min(want, 33 + r.id * 2);
      if (r.bump) { r.bump--; want -= 7; }
      r.speed += (want - r.speed) * dt * .9;
      if ((s.ticks + r.id * 7) % 24 === 0) {
        const wash = washAt(r.d + 30), bar = shallowsAt(r.d + 34), whim = pick(seed, r.id, Math.floor(s.ticks / 210)) % 5;
        let best = 0, least = 1e9;
        for (let i = 0; i < 5; i++) {
          const lane = LANES[i];
          let cost = Math.abs(lane - r.x) * .4 + (i === whim ? 0 : 3) + (wash ? Math.abs(lane - bar) * 1.1 : 0);
          for (const o of OBSTACLES) if (o.d > r.d - 4 && o.d < r.d + 95 && Math.abs(o.x - lane) < 3.4) cost += 60;
          for (const o of s.rivals) if (o !== r && o.d > r.d - 9 && o.d < r.d + 24 && Math.abs(o.x - lane) < 2.6) cost += 16;
          if (s.d > r.d - 14 && s.d < r.d + 16 && Math.abs(s.x - lane) < 2.8) cost += 13;
          if (cost < least) { least = cost; best = lane; }
        }
        r.lane = best;
      }
      const side = roomAt(r.d);
      r.vx += (clamp((r.lane - r.x) * 1.7, -9, 9) - r.vx) * dt * 5;
      r.x = clamp(r.x + r.vx * dt, -side, side);
      const before = r.d;
      r.d += r.speed * dt;
      fly(r, dt, before);
    }
  }

  function traffic(dt) {
    let rank = 1;
    s.drafting = false;
    for (const r of s.rivals) {
      const gap = r.d - s.d, side = r.x - s.x, level_ = Math.abs(r.height - s.height) < 1.4;
      if (Math.abs(gap) < 4.8 && Math.abs(side) < 2.05 && level_) {
        const push = side >= 0 ? 1 : -1, wall = roomAt(s.d);
        r.x = clamp(r.x + push * .09, -wall, wall);
        s.x = clamp(s.x - push * .09, -wall, wall);
        if (!r.bump) {
          if (gap > 0 && Math.abs(side) < 1.35) {
            const closing = Math.max(0, s.speed - r.speed);
            r.speed += closing * .55;
            s.speed = Math.max(16, s.speed - closing * .6);
          }
          s.vx -= push * 3.2;
          r.vx += push * 4.2;
          r.bump = 42;
          spoil();
          emit("bump", { x: (r.x + s.x) / 2, d: (r.d + s.d) / 2 });
          sound("hit");
        }
      }
      if (gap > 5 && gap < 36 && Math.abs(side) < 2 && !s.airborne) s.drafting = true;
      if (r.ahead && gap < -2.6) {
        r.ahead = false;
        s.passes++;
        if (++r.passed <= 3) {
          const tidy = s.clean > 75;
          award((r.passed > 1 ? 120 : tidy ? 400 : 220) * s.combo, tidy ? "Clean pass" : "Overtake");
          fuel(18);
          if (tidy) chain();
          emit("pass", { id: r.id });
          sound("chime");
        }
      } else if (!r.ahead && gap > 6) r.ahead = true;
      if (gap > 0) rank++;
    }
    s.rank = rank;
    if (s.drafting) {
      s.slip++;
      fuel(14 * dt);
      if (s.slip % 3 === 0) s.bonus += 5;
    }
  }

  function conclude(won) {
    s.ended = true;
    if (won) s.bonus += PLACE[s.rank - 1] + Math.max(0, Math.floor((level.par * HZ - s.ticks) / HZ)) * 50;
    sound(won ? "win" : "lose");
    const place = ["1st", "2nd", "3rd", "4th", "5th", "6th"][s.rank - 1];
    finish({
      score: score(),
      title: !won ? "Swallowed by the storm" : s.rank === 1 ? "King of the wash" : place + " across the line",
      detail: (won ? (s.ticks / HZ).toFixed(1) + " s" : Math.floor(s.d) + " m") + " · " + s.passes + " overtakes · " +
        s.slides + " drifts · " + s.skims + " clean lines · " + s.smashes + " barricades",
    });
  }

  function update(_, input = {}) {
    if (s.ended) return;
    const dt = 1 / HZ;
    s.ticks++;
    s.clean++;
    s.events = [];
    if (s.noteTicks) s.noteTicks--;
    if (s.hold && !--s.hold) s.combo = 1;
    if (s.stun) s.stun--;
    if (s.kick) s.kick--;

    const steer = s.steer = clamp(Number(input.x) || 0, -1, 1), gas = clamp(Number(input.y) || 0, -1, 1);
    const flying = s.height > lift(s.d) + .001 || s.vy > 0, wash = washAt(s.d), bend = curvature(s.d);

    // Stab the brake in a corner and the tail lets go. Holding the wheel keeps
    // it sliding. A short grace lets a half-tilted stick hold a drift too.
    if (!s.drifting && gas < 0 && steer && !flying && s.speed > 27) {
      s.drifting = steer > 0 ? 1 : -1;
      s.loose = 0;
      emit("slide");
    }
    if (s.drifting) {
      s.loose = steer * s.drifting > 0 ? 0 : s.loose + 1;
      if (s.loose > 9 || s.speed < 22 || flying) endDrift();
      else { s.drift++; fuel(17 * dt); }
    }
    const brake = gas < 0 && !s.drifting;

    // One button lights two jets. The other opens all four and burns double.
    const wanted = input.alt ? 2 : input.action ? 1 : 0;
    const lit = wanted && !brake && !s.stun && s.charge > (s.burn ? 0 : 7) ? wanted : 0;
    if (lit > s.burn) { emit("nitro", { jets: lit * 2 }); sound("boost"); }
    s.burn = lit;
    if (lit) s.charge = Math.max(0, s.charge - (lit === 2 ? 44 : 21) * dt);
    else fuel(2.4 * dt);

    // Water: skim the bar or plough through the deep.
    s.wading = false;
    if (wash && !flying) {
      if (Math.abs(s.x - shallowsAt(s.d)) < BAR) {
        s.skim++;
        fuel(15 * dt);
        if (s.skim % 4 === 0) s.bonus += 5;
        if (s.skim % 90 === 0) { s.skims++; award(120 * s.combo, "Clean line"); chain(); sound("coin"); }
      } else { s.skim = 0; s.wading = true; }
    } else s.skim = 0;

    const soft = Math.abs(s.x) > EDGE && !rocky(s.d) && !flying;
    let target = brake ? 16 : lit === 2 ? OVERDRIVE : lit ? NITRO : gas > 0 || s.drifting ? THROTTLE : CRUISE;
    if (s.kick) target = Math.max(target, 70);
    if (s.drafting) target += 6;
    if (s.drifting) target *= .94;
    if (s.wading) target -= 7;
    if (soft) target -= 9;
    const rate = flying ? .10 : target < s.speed ? (brake ? 1.9 : .8) : lit || s.kick ? 1.5 : .85;
    s.speed += (target - s.speed) * dt * rate;

    // A slide swings wide, air barely answers, water makes the front wash out.
    const reach = steer * (s.drifting ? 17 : wash ? 12.6 : 13.6) * Math.min(1, s.speed / 24);
    const counter = steer * s.vx < 0;
    const grip = flying ? 1.0 : s.drifting ? (counter ? 5.4 : 3.8) : (counter ? 8 : 7) * (wash ? .86 : 1);
    s.vx += (reach - s.vx) * dt * grip;
    // Cruising holds the bend by itself. Speed brings it back.
    if (!flying) s.vx -= bend * Math.max(0, s.speed * s.speed - 2100) * (s.drifting ? .28 : .56) * dt;
    s.x += s.vx * dt;
    const side = roomAt(s.d);
    if (Math.abs(s.x) >= side) {
      const force = Math.abs(s.vx), rock = rocky(s.d);
      s.x = clamp(s.x, -side, side);
      if (!s.scrape && force > 5) {
        s.speed *= rock ? .92 : .96;
        s.clean = 0;
        sound("hit");
      }
      s.scrape = 8;
      s.vx *= -.2;
      if (s.speed > 22) s.speed -= (rock ? 8 : 5) * dt;
      emit("scrape", { side: s.x < 0 ? -1 : 1, rock });
    } else if (s.scrape) s.scrape--;

    const before = s.d;
    s.d = Math.min(LENGTH, s.d + s.speed * dt);
    if (flying) {
      s.airborne++;
      s.air++;
      if (s.airborne % 2 === 0) s.bonus += 5;
    }
    const straight = Math.abs(s.vx) < 3;
    if (fly(s, dt, before) && s.airborne > 6) {
      if (straight) { fuel(12); award(150 * s.combo, "Clean landing"); chain(); }
      else s.speed *= .95;
      emit("land", { straight, wet: !!washAt(s.d) });
      sound("land");
    }
    if (s.height <= lift(s.d) + .001 && s.vy <= 0) s.airborne = 0;
    if (!washAt(before) && washAt(s.d) && !s.airborne) emit("splash");

    while (s.next < OBSTACLES.length && s.d >= OBSTACLES[s.next].d - 1.8) {
      const o = OBSTACLES[s.next++], miss = Math.abs(s.x - o.x);
      if (s.height - lift(o.d) > 1.5) continue;
      if (miss < o.half) {
        if (!o.kind && (s.burn || s.speed >= SMASH)) {
          s.smashes++;
          s.speed *= .97;
          fuel(8);
          award(120 * s.combo, "Smash");
          chain();
          emit("smash", { id: o.id, x: o.x });
          sound("hit");
        } else {
          s.speed = Math.max(14, s.speed * (o.kind ? level.bite : level.bite + .14));
          s.hits++;
          s.stun = 20;
          s.drift = s.drifting = 0;
          spoil();
          emit("crash", { id: o.id, x: o.x, kind: o.kind });
          sound("hit");
        }
      } else if (miss < o.half + 1.1) award(40 * s.combo, "Near miss");
    }

    moveRivals(dt);
    traffic(dt);
    // The dust storm that chases the field. It never falls far behind.
    s.storm = Math.max(s.storm + level.storm * dt, s.d - 430);
    if (s.d >= LENGTH) conclude(true);
    else if (s.storm >= s.d) conclude(false);
  }

  function status() {
    const jump = JUMPS.find(j => s.d < j.crest && j.d - s.d < 190), block = OBSTACLES[s.next], gap = Math.floor(s.d - s.storm);
    const near = block && block.d - s.d < 120 && Math.abs(block.x - s.x) < block.half + .6;
    const alert = gap < 90 ? "Storm " + gap + " m behind" :
      near && block.kind ? "Boulder · steer " + (block.x > s.x || (block.x === s.x && block.x > 0) ? "left" : "right") :
      near && s.speed < SMASH ? "Barricade · hit it on nitro" : s.noteTicks ? s.note :
      s.wading ? "Deep water · follow the flags" : s.skim > 20 ? "Clean line · charging" :
      s.drifting && s.drift >= 24 ? "Drift " + (s.drift / HZ).toFixed(1) + " s" : s.drafting ? "Slipstream · charging" :
      jump && jump.d > s.d ? "Dune in " + Math.ceil(jump.d - s.d) + " m · land straight" :
      s.combo > 1 ? s.combo + "× chain" : s.charge > 95 ? "Nitro full" : "";
    return {
      score: score(), progress: s.d / LENGTH,
      primary: s.rank + " / 6", secondary: Math.round(s.speed * 3.6) + " km/h",
      hint: "Nitro " + Math.floor(s.charge) + "%" + (alert ? " · " + alert : ""),
    };
  }

  function inspect() {
    const { events, note, noteTicks, rivals, ...core } = s;
    return { ...core, curve: curvature(s.d), rivals: rivals.map(r => ({ ...r })) };
  }
  return { reset, update, status, inspect, get state() { return s; } };
}

// Shared driver for the pace bot, Bento, Bot Arena and rooms. It reads
// inspect() and the public course tables, which an outside agent has too.
export function pilot(s, { easy = false, fast = false } = {}) {
  const look = s.speed * (fast ? 1.9 : 1.6) + 16, side = roomAt(s.d + look * .6) - .8;
  const wash = washAt(s.d + 12), bar = shallowsAt(s.d + s.speed * .45), smash = !easy && (s.burn || s.speed > SMASH + 1);
  let aim = 0, least = Infinity;
  for (let i = 0; i < 17; i++) {
    const lane = (i - 8) * 1.15;
    if (Math.abs(lane) > side) continue;
    let cost = Math.abs(lane - s.x) * 1.2 + Math.abs(lane) * .2 + (Math.abs(lane) > EDGE - .4 ? 12 : 0);
    if (wash && !easy) cost += Math.min(30, Math.max(0, Math.abs(lane - bar) - .8) * 11);
    for (let n = s.next; n < OBSTACLES.length && OBSTACLES[n].d < s.d + look; n++) {
      const o = OBSTACLES[n], off = Math.abs(o.x - lane);
      if (off < o.half + .7) cost += !o.kind && smash ? -10 : 130 - off * 14;
    }
    for (const r of s.rivals) {
      const gap = r.d - s.d;
      if (gap > -5 && gap < 30 && Math.abs(r.x - lane) < 2.6) cost += s.speed > r.speed - 1 ? 34 - gap * .7 : 5;
    }
    if (cost < least) { least = cost; aim = lane; }
  }
  const push = s.curve * Math.max(0, s.speed * s.speed - 2100) * .08;
  const error = aim + push - s.x - .13 * s.vx, dead = easy ? .9 : fast ? .28 : .6;
  let x = Math.abs(error) > dead ? Math.sign(error) : 0;
  // Hold a slide until it would carry the car off its line.
  if (s.drifting && error * s.drifting > -1) x = s.drifting;
  const slide = fast && !s.drifting && !s.airborne && s.speed > 44 && Math.abs(s.curve) > .002 && Math.abs(error) > 1.3 && x === Math.sign(s.curve);
  const burn = !easy && !s.drifting && (s.burn ? s.charge > (fast ? 1 : 22) : s.charge > (fast ? 15 : 60));
  return {
    x, y: slide ? -1 : easy && Math.abs(s.curve) > .0022 ? 0 : 1,
    action: burn, alt: burn && fast && s.charge > 34 && Math.abs(s.curve) < .0026,
  };
}
