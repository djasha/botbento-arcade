// Ironroad's fixed 60 Hz race. No DOM, renderer, clock or random source here.
// Only + - * / and Math.sqrt/floor/min/max/abs run in the race, because those
// give the same bits in every engine. Trigonometry lives in route.js, which
// draws the road but never decides a score.

export const LENGTH = 4800;
export const LIMIT = 7.1;          // Furthest the car's centre can go from the middle.
export const LANES = [-5.4, -1.8, 1.8, 5.4];
export const CHECKPOINTS = [800, 1600, 2400, 3200, 4000];
const KNOT = 200;
const HZ = 60;

// Signed curvature (1/m, positive bends right) and climb, one knot per 200 m.
const bends = [0, 0, 2.2, 3.4, 0, -3.6, -4.6, -1.5, 2.8, 4.8, 1.2, -2.4, -5.2, -2, 0, 3.2, 4.6, 0, -4.2, -3, 1.6, 4.2, 0, -1.2, 0].map(k => k / 1000);
const climbs = [0, 1, 3, 1, 0, -3.5, -2, 2, 4, 1, -3, -4, 0, 2, 0, 3, -2, -3, 1, 4, 1, -3, 0, 1, 0].map(k => k / 100);

function knot(list, d) {
  const at = Math.max(0, Math.min(LENGTH, d)) / KNOT;
  const i = Math.min(list.length - 2, Math.floor(at));
  const t = at - i;
  return list[i] + (list[i + 1] - list[i]) * t * t * (3 - 2 * t);
}
export const curvature = d => knot(bends, d);
export const grade = d => knot(climbs, d);

// Three collapsed spans. Every car leaves the steel ramp and clears the gap at
// cruising speed. Crawling off the lip drops the car, and a winch brings it back.
export const JUMPS = [800, 2800, 4380].map(d => ({ d, lip: d + 26, land: d + 46 }));
export const RAMP = { run: 26, rise: 1.55 };
export function lift(d) {
  for (const j of JUMPS) {
    if (d >= j.d && d < j.lip) {
      const t = (d - j.d) / RAMP.run;
      return RAMP.rise * t * t;
    }
  }
  return 0;
}
const overGap = d => JUMPS.find(j => d >= j.lip && d < j.land);
const lipSlope = 2 * RAMP.rise / RAMP.run;

export const STRIPS = [
  [240, 1.8], [470, -1.8], [700, 1.8], [1010, -5.4], [1290, 1.8], [1480, 5.4], [1730, -1.8], [1960, -5.4],
  [2200, 1.8], [2520, 5.4], [2700, -1.8], [3040, 1.8], [3300, -5.4], [3530, 1.8], [3790, 5.4], [4080, -1.8],
  [4290, 1.8], [4560, -1.8],
].map(([d, x]) => ({ d, x }));

export const BLOCKS = [
  [330, -5.4], [560, 5.4], [640, -1.8], [930, 1.8], [1080, 5.4], [1190, -1.8], [1390, -5.4], [1560, 1.8],
  [1660, 5.4], [1850, 1.8], [2050, 5.4], [2130, -5.4], [2320, -1.8], [2440, 1.8], [2610, 1.8], [2960, -5.4],
  [3130, 5.4], [3220, -1.8], [3420, 5.4], [3620, -1.8], [3710, 1.8], [3890, -5.4], [4170, 5.4], [4230, -1.8],
  [4500, 5.4], [4650, 1.8],
].map(([d, x], id) => ({ id, d, x, kind: id % 3 }));

const levels = {
  relaxed: { clock: 62, extra: 30, pace: 40, spread: 1.6, bite: .8 },
  standard: { clock: 46, extra: 25, pace: 46.5, spread: 2.1, bite: .66 },
  expert: { clock: 42, extra: 23, pace: 52, spread: 2.5, bite: .55 },
};
const PLACE = [2500, 1800, 1200, 700, 350, 150];
export const CRUISE = 40, THROTTLE = 58, NITRO = 78;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Small integer scramble for rival lane changes. Same seed, same traffic.
const pick = (seed, a, b) => {
  let n = (seed ^ Math.imul(a + 11, 0x45d9f3b) ^ Math.imul(b + 7, 0x119de1f3)) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d) >>> 0;
  return (n ^ (n >>> 12)) >>> 0;
};

export function createSimulation({ seed = 721, difficulty = "standard", finish = () => {}, sound = () => {} } = {}) {
  const level = levels[difficulty] ?? levels.standard;
  let s;

  function reset() {
    s = {
      d: 0, x: 0, vx: 0, speed: 24, height: 0, vy: 0, ticks: 0,
      charge: 60, boosting: false, drifting: false, drift: 0, slip: 0, drafting: false,
      surge: 0, scrape: 0, stun: 0, fall: 0, airborne: 0, air: 0,
      combo: 1, hold: 0, clean: 0, bonus: 0, passes: 0, hits: 0, slides: 0,
      strip: 0, block: 0, gate: 0, clock: level.clock * HZ, rank: 6, ended: false,
      rivals: Array.from({ length: 5 }, (_, i) => ({
        id: i, d: 26 + i * 34 + i * i * 9, x: LANES[(i * 3 + 1) % 4], vx: 0, lane: LANES[(i * 3 + 1) % 4],
        speed: 22, height: 0, vy: 0, passed: 0, ahead: true, bump: 0,
      })),
      events: [], note: "", noteTicks: 0,
    };
  }
  reset();

  const score = () => Math.floor(s.d) + s.bonus;
  function emit(type, detail = {}) { s.events.push({ type, ...detail }); }
  function say(text) { s.note = text; s.noteTicks = 96; }
  function award(points, label) {
    s.bonus += points;
    say(label + " +" + points);
  }
  function raise() {
    s.combo = Math.min(5, s.combo + 1);
    s.hold = 9 * HZ;
  }
  function shock(factor, type, detail) {
    s.speed = Math.max(14, s.speed * factor);
    s.combo = 1;
    s.hold = 0;
    s.clean = 0;
    s.hits++;
    s.stun = 18;
    s.drift = 0;
    emit(type, detail);
    sound("hit");
  }
  function endDrift() {
    if (s.drift >= 24) {
      const points = Math.floor(s.drift * 2.5) * s.combo;
      s.slides++;
      award(points, "Drift");
      raise();
      sound("coin");
    }
    s.drift = 0;
  }

  function moveRivals(dt) {
    for (const r of s.rivals) {
      const gap = r.d - s.d;
      // A light tether keeps the pack in view without ever copying the player.
      let want = level.pace + r.id * level.spread + (gap > 220 ? -5 : gap > 120 ? -2.5 : gap < -90 ? 4 : 0);
      want -= Math.abs(curvature(r.d)) * 700;
      if (r.d < 260) want = Math.min(want, 34 + r.id * 2);
      if (r.bump) { r.bump--; want -= 6; }
      r.speed += (want - r.speed) * dt * .9;
      // Look for a clear lane twice a second, plus an occasional change of mind.
      if ((s.ticks + r.id * 7) % 30 === 0) {
        const danger = lane => {
          let cost = Math.abs(lane - r.x) * .4;
          for (const b of BLOCKS) if (b.d > r.d - 4 && b.d < r.d + 85 && Math.abs(b.x - lane) < 2.6) cost += 60;
          for (const o of s.rivals) if (o !== r && o.d > r.d - 9 && o.d < r.d + 22 && Math.abs(o.x - lane) < 2.4) cost += 16;
          if (s.d > r.d - 14 && s.d < r.d + 16 && Math.abs(s.x - lane) < 2.6) cost += 14;
          return cost;
        };
        const urge = pick(seed, r.id, Math.floor(s.ticks / 240));
        let best = LANES[urge % 4], cost = danger(best);
        for (const lane of LANES) {
          const c = danger(lane) + (lane === LANES[urge % 4] ? 0 : 3);
          if (c < cost) { cost = c; best = lane; }
        }
        r.lane = best;
      }
      r.vx += (clamp((r.lane - r.x) * 1.7, -7.5, 7.5) - r.vx) * dt * 5;
      r.x = clamp(r.x + r.vx * dt, -LIMIT, LIMIT);
      const before = r.d;
      r.d += r.speed * dt;
      if (r.height > 0 || r.vy > 0) {
        r.vy -= 14 * dt;
        r.height = r.height + r.vy * dt;
        // Rivals always reach the far deck.
        if (overGap(r.d)) r.height = Math.max(.25, r.height);
        if (r.height <= 0) { r.height = 0; r.vy = 0; }
      } else {
        const jump = JUMPS.find(j => before < j.lip && r.d >= j.lip);
        if (jump) { r.height = RAMP.rise; r.vy = r.speed * lipSlope; }
      }
    }
  }

  function traffic() {
    let rank = 1;
    s.drafting = false;
    for (const r of s.rivals) {
      const gap = r.d - s.d, side = r.x - s.x;
      if (Math.abs(gap) < 4.7 && Math.abs(side) < 1.95 && Math.abs(r.height - s.height) < 1.3 && !s.fall) {
        const push = side >= 0 ? 1 : -1;
        r.x = clamp(r.x + push * .09, -LIMIT, LIMIT);
        s.x = clamp(s.x - push * .09, -LIMIT, LIMIT);
        if (!r.bump) {
          if (gap > 0 && Math.abs(side) < 1.3) {
            // Nose to tail: trade speed, keep moving.
            const closing = Math.max(0, s.speed - r.speed);
            r.speed += closing * .55;
            s.speed = Math.max(16, s.speed - closing * .62);
          }
          s.vx -= push * 3.2;
          r.vx += push * 4;
          r.bump = 42;
          s.clean = 0;
          s.combo = 1;
          s.hold = 0;
          emit("bump", { x: (r.x + s.x) / 2, d: (r.d + s.d) / 2 });
          sound("hit");
        }
      }
      if (gap > 5 && gap < 34 && Math.abs(side) < 1.9 && !s.height) s.drafting = true;
      if (r.ahead && gap < -2.5) {
        r.ahead = false;
        s.passes++;
        r.passed++;
        const tidy = s.clean > 75;
        if (r.passed <= 3) {
          const points = (r.passed > 1 ? 120 : tidy ? 400 : 220) * s.combo;
          award(points, tidy ? "Clean pass" : "Overtake");
          s.charge = Math.min(100, s.charge + 22);
          if (tidy) raise();
          emit("pass", { id: r.id });
          sound("chime");
        }
      } else if (!r.ahead && gap > 6) r.ahead = true;
      if (gap > 0) rank++;
    }
    s.rank = rank;
  }

  function conclude(won) {
    s.ended = true;
    if (won) s.bonus += PLACE[s.rank - 1] + Math.floor(s.clock / HZ) * 40;
    sound(won ? "win" : "lose");
    const place = ["1st", "2nd", "3rd", "4th", "5th", "6th"][s.rank - 1];
    finish({
      score: score(),
      title: !won ? "Out of time" : s.rank === 1 ? "You own the Ironroad" : place + " across the line",
      detail: (won ? (s.ticks / HZ).toFixed(1) + " s" : Math.floor(s.d) + " m") + " · " + s.passes + " overtakes · " +
        s.slides + " drifts · " + (s.air / HZ).toFixed(1) + " s in the air",
    });
  }

  function update(_, input = {}) {
    if (s.ended) return;
    const dt = 1 / HZ;
    s.ticks++;
    s.clock--;
    s.clean++;
    s.events = [];
    if (s.noteTicks) s.noteTicks--;
    if (s.hold && !--s.hold) s.combo = 1;
    if (s.stun) s.stun--;
    if (s.surge) s.surge--;

    // The winch: short, never fatal, and it costs the combo.
    if (s.fall) {
      s.fall++;
      s.height -= .22 + s.fall * .012;
      if (s.fall > 66) {
        const jump = JUMPS.find(j => s.d < j.land + 1 && s.d >= j.d - 1);
        s.d = (jump?.land ?? s.d) + 8;
        s.x = s.vx = s.height = s.vy = s.fall = s.airborne = 0;
        s.speed = 24;
        say("Winched back");
        emit("recover");
        sound("land");
      }
      moveRivals(dt);
      traffic();
      if (s.clock <= 0) conclude(false);
      return;
    }

    const steer = clamp(Number(input.x) || 0, -1, 1);
    const gas = clamp(Number(input.y) || 0, -1, 1);
    const flying = s.height > lift(s.d) + .001 || s.vy > 0;
    const brake = gas < 0;
    const k = curvature(s.d);

    // Handbrake: with steering it slides, without it scrubs speed.
    const sliding = !!input.alt && !flying && steer !== 0 && s.speed > 20;
    if (sliding) {
      if (!s.drifting) emit("slide");
      s.drift++;
      s.charge = Math.min(100, s.charge + 15 * dt);
    } else if (s.drifting && !flying) endDrift();
    s.drifting = sliding;

    const boost = !!input.action && s.charge > (s.boosting ? 0 : 6) && !brake && !s.stun;
    if (boost && !s.boosting) { sound("boost"); emit("nitro"); }
    s.boosting = boost;
    if (boost) s.charge = Math.max(0, s.charge - 23 * dt);
    else s.charge = Math.min(100, s.charge + 2.2 * dt);
    if (s.drafting) {
      s.slip++;
      s.charge = Math.min(100, s.charge + 13 * dt);
      if (s.slip % 3 === 0) s.bonus += 5;
    }

    let target = brake ? 17 : gas > 0 ? THROTTLE : CRUISE;
    if (boost) target = NITRO;
    if (s.surge) target = Math.max(target, 66);
    if (s.drafting) target += 6;
    if (sliding) target *= .93;
    else if (input.alt && !flying) target = Math.min(target, 22);
    target -= grade(s.d) * 55;
    const rate = flying ? .12 : target < s.speed ? (brake || input.alt ? 1.9 : .75) : boost || s.surge ? 1.5 : .85;
    s.speed += (target - s.speed) * dt * rate;

    // Steering has weight. Drifting swings wider, and air barely responds.
    const reach = steer * (sliding ? 16 : 12.5) * Math.min(1, s.speed / 24);
    const counter = steer * s.vx < 0;
    const grip = flying ? 1.1 : sliding ? (counter ? 5.2 : 3.8) : counter ? 8 : 7;
    s.vx += (reach - s.vx) * dt * grip;
    // Lane assist holds the line at cruising pace. Speed brings the bend back.
    if (!flying) s.vx -= k * Math.max(0, s.speed * s.speed - 2116) * (sliding ? .3 : .62) * dt;
    s.x += s.vx * dt;
    if (Math.abs(s.x) >= LIMIT) {
      const force = Math.abs(s.vx);
      s.x = clamp(s.x, -LIMIT, LIMIT);
      if (!s.scrape && force > 5) {
        s.speed *= .93;
        s.clean = 0;
        sound("hit");
      }
      s.scrape = 8;
      s.vx *= -.18;
      s.speed = Math.max(Math.min(s.speed, 20), s.speed - 7 * dt);
      emit("scrape", { side: s.x < 0 ? -1 : 1 });
    } else if (s.scrape) s.scrape--;

    const before = s.d;
    s.d = Math.min(LENGTH, s.d + s.speed * dt);

    // Ramps, collapsed spans and landings.
    if (flying) {
      s.airborne++;
      s.air++;
      if (s.airborne % 2 === 0) s.bonus += 5;
      s.vy -= 14 * dt;
      s.height += s.vy * dt;
      if (s.height <= 0) {
        if (overGap(s.d)) {
          s.fall = 1;
          s.combo = 1;
          s.hold = 0;
          s.boosting = s.drifting = false;
          emit("fall");
          sound("lose");
        } else {
          const steady = !!input.alt;
          s.height = 0;
          s.vy = 0;
          if (steady) { s.charge = Math.min(100, s.charge + 14); award(150 * s.combo, "Clean landing"); raise(); }
          else s.speed *= .965;
          emit("land", { steady });
          s.airborne = 0;
          sound("land");
        }
      }
    } else {
      s.height = lift(s.d);
      const jump = JUMPS.find(j => before < j.lip && s.d >= j.lip);
      if (jump) {
        s.height = RAMP.rise;
        s.vy = s.speed * lipSlope;
        endDrift();
        emit("jump");
        sound("jump");
      }
    }

    while (s.strip < STRIPS.length && s.d >= STRIPS[s.strip].d) {
      const strip = STRIPS[s.strip++];
      if (Math.abs(s.x - strip.x) < 1.9 && s.height < .5) {
        s.surge = 75;
        s.speed += 6;
        s.charge = Math.min(100, s.charge + 16);
        award(60 * s.combo, "Booster");
        emit("strip", { x: strip.x });
        sound("boost");
      }
    }
    while (s.block < BLOCKS.length && s.d >= BLOCKS[s.block].d - 1.6) {
      const b = BLOCKS[s.block++];
      const miss = Math.abs(s.x - b.x);
      if (miss < 2.15 && s.height < 1.2) shock(level.bite, "crash", { id: b.id, x: b.x });
      else if (miss < 3.1) award(40 * s.combo, "Near miss");
    }
    while (s.gate < CHECKPOINTS.length && s.d >= CHECKPOINTS[s.gate]) {
      s.gate++;
      const spare = Math.floor(s.clock / HZ);
      s.clock += level.extra * HZ;
      award(100 + spare * 5, "Checkpoint");
      emit("checkpoint", { gate: s.gate });
      sound("chime");
    }

    moveRivals(dt);
    traffic();
    if (s.d >= LENGTH) conclude(true);
    else if (s.clock <= 0) conclude(false);
  }

  function status() {
    const gap = JUMPS.find(j => s.d < j.lip && j.d - s.d < 210);
    const hazard = BLOCKS[s.block];
    const alert = s.fall ? "Winching back" :
      gap && gap.d > s.d ? "Jump in " + Math.ceil(gap.d - s.d) + " m · Keep speed" :
      hazard && hazard.d > s.d && hazard.d - s.d < 110 && Math.abs(hazard.x - s.x) < 2.8
        ? "Barrier · steer " + (hazard.x > 0 ? "left" : "right") : s.noteTicks ? s.note :
      s.drafting ? "Slipstream" : s.drifting && s.drift >= 24 ? "Drift " + (s.drift / HZ).toFixed(1) + " s" :
      s.combo > 1 ? s.combo + "× chain" : s.charge > 95 ? "Nitro full" : "";
    return {
      score: score(), progress: s.d / LENGTH,
      primary: s.rank + " / 6", secondary: Math.round(s.speed * 3.6) + " km/h",
      hint: Math.ceil(Math.max(0, s.clock) / HZ) + "s · Nitro " + Math.floor(s.charge) + "%" + (alert ? " · " + alert : ""),
    };
  }

  function inspect() {
    const { events, note, noteTicks, rivals, ...core } = s;
    return { ...core, curve: curvature(s.d), rivals: rivals.map(r => ({ ...r })) };
  }
  return { reset, update, status, inspect, get state() { return s; } };
}

// Shared driver for the pace bot, Bento, Bot Arena and rooms. Reads inspect()
// only, so an outside agent has the same information.
export function pilot(s, { easy = false, fast = false } = {}) {
  const look = s.speed * (fast ? 1.9 : 1.6) + 14;
  let aim = 0, least = Infinity;
  for (const lane of [0, -1.8, 1.8, -3.6, 3.6, -5.4, 5.4]) {
    let cost = Math.abs(lane - s.x) * 1.3 + Math.abs(lane) * .15;
    for (let i = s.block; i < BLOCKS.length && BLOCKS[i].d < s.d + look; i++) {
      const off = Math.abs(BLOCKS[i].x - lane);
      if (off < 2.55) cost += 120 - off * 12;
    }
    for (const r of s.rivals) {
      const gap = r.d - s.d;
      if (gap > -5 && gap < 30 && Math.abs(r.x - lane) < 2.5) cost += s.speed > r.speed - 1 ? 34 - gap * .7 : 6;
    }
    for (let i = s.strip; i < STRIPS.length && STRIPS[i].d < s.d + look; i++)
      if (!easy && Math.abs(STRIPS[i].x - lane) < 1.2) cost -= 14;
    if (cost < least) { least = cost; aim = lane; }
  }
  // Lead the bend slightly so a fast car does not wash into the barrier.
  const push = s.curve * Math.max(0, s.speed * s.speed - 2116) * .09;
  const error = aim + push - s.x - .13 * s.vx;
  const dead = easy ? .9 : fast ? .28 : .6;
  const x = Math.abs(error) > dead ? Math.sign(error) : 0;
  const flying = s.airborne > 0;
  const bend = Math.abs(s.curve) > .0022 && x !== 0 && Math.sign(s.curve) === x;
  return {
    x, y: easy ? 0 : 1,
    action: !easy && (s.boosting ? s.charge > (fast ? 1 : 24) : s.charge > (fast ? 16 : 62)),
    alt: flying ? !easy : fast && (bend || (s.drifting && x !== 0)),
  };
}
