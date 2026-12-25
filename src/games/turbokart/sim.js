import { createTrack, clamp, EDGE, LAPS, wrap } from "./tracks.js";
import { boost, useItem, hazards } from "./items.js";

// One light every 600 ms. Inputs belong to the light shown before the step.
export const BEAT = 36, GRID = 3 * BEAT, STALL = 21, ROCKET = 72;
export const tier = (charge) => (charge >= 105 ? 3 : charge >= 62 ? 2 : charge >= 27 ? 1 : 0);
export const ordinal = (n) => n + (["th", "st", "nd", "rd"][n] ?? "th");
const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
const delay = (k, key) => {
  if (k[key] > 0) k[key]--;
};
const score = (k) => Math.floor(k.best) + (k.done ? (9 - k.rank) * 250 : 0);
const TURBO = [0, 38, 75, 123];
const TIMERS = ["spin", "boost", "rocket", "magnet", "shield", "wall", "roulette", "hop", "grace"];

// The pack chases or waits for the leading human. A rival within the slack
// drives at its own pace. Values are metres and metres per second.
//          pace  slack behind / ahead  chase per metre / most  ease per metre / most
const BANDS = {
  relaxed: [0.24, 30, 4, 0.13, 13, 0.42, 14],
  standard: [0.62, 9, 9, 0.24, 16, 0.3, 9],
  expert: [0.95, 2, 24, 0.34, 18.5, 0.16, 5],
};

function kart(id) {
  const d = -3 - 4.8 * (id >> 1),
    x = id % 2 ? 2.1 : -2.1;
  return {
    id,
    d,
    x,
    h: 0,
    prevD: d,
    prevX: x,
    prevH: 0,
    rank: id + 1,
    best: 0,
    done: 0,
    speed: 0,
    vx: 0,
    vy: 0,
    steer: 0,
    drift: 0,
    charge: 0,
    boost: 0,
    rev: 0,
    stall: 0,
    rocket: 0,
    spin: 0,
    spinTicks: 0,
    shield: 0,
    magnet: 0,
    item: -1,
    roulette: 0,
    wall: 0,
    hop: 0,
    grace: 0,
    air: false,
    alt: false,
    action: false,
    lap: 1,
    lapAt: GRID,
    bestLap: 0,
    respawns: 0,
  };
}

function pickup(s, k, d) {
  const { track } = s;
  // Intersect the forward interval once, including the last ramp before wrap.
  const crossed = (obj) => d < obj.d && d + k.d - k.prevD >= obj.d;
  if (k.item < 0 && k.h < 2.5) {
    const i = track.boxes.findIndex((b, i) => s.boxes[i] <= s.tick && crossed(b) && Math.abs(k.x - b.x) < 1.48);
    if (i !== -1) {
      s.boxes[i] = s.tick + 145;
      s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
      k.item = (s.rng >>> 8) % (s.coop && k.id < 2 ? 6 : 5);
      k.roulette = 18;
      s.event(k, "coin", k.item);
    }
  }
  for (const pad of track.pads) if (crossed(pad) && Math.abs(k.x - pad.x) < 2.45 && k.h < 1) boost(s, k, 65);
  for (const r of track.ramps)
    if (crossed(r) && (r.big || Math.abs(k.x - r.x) < 3.4) && k.h < 1) {
      k.vy = r.big ? 17 : 11;
      k.h = 1.05;
      k.air = true;
      boost(s, k, r.big ? 92 : 45);
      s.event(k, "jump", k.vy);
    }
}

function drive(s, k, input) {
  if (k.done) {
    k.prevD = k.d;
    k.prevH = k.h;
    k.prevX = k.x;
    return;
  }
  if (!Number.isFinite(k.d + k.h + k.x + k.speed + k.vx + k.vy + k.steer) || k.h < -2 || Math.abs(k.x) > EDGE + 5) {
    const { id, best, respawns, lap, lapAt, bestLap } = k;
    Object.assign(k, kart(id), { best, d: best, x: 0, respawns: respawns + 1, lap, lapAt, bestLap, shield: 90 });
  }
  k.prevD = k.d;
  k.prevX = k.x;
  k.prevH = k.h;
  if (k.stall) {
    k.stall--;
    return;
  }
  for (const key of TIMERS) delay(k, key);
  const d = wrap(k.d, s.track.length),
    turn = s.track.turn(d);
  const steer = axis(input.x),
    y = axis(input.y);
  const hop = input.altPressed || (input.alt && !k.alt);
  k.alt = !!input.alt;
  if ((input.pressed || (input.action && !k.action)) && !k.spin && k.item >= 0) useItem(s, k);
  k.action = !!input.action;
  k.steer += (steer - k.steer) * 0.18;
  // A press just before touchdown still counts.
  if (hop) k.hop = 7;
  if (k.hop && !k.spin && k.h === 0) {
    k.hop = 0;
    k.vy = 5.4;
    s.event(k, "hop");
  }
  if (k.alt && k.speed > 9 && !k.spin) {
    if (!k.drift && Math.abs(steer) > 0.22) k.drift = Math.sign(steer);
    if (k.drift && Math.abs(steer) > 0.12) {
      const before = tier(k.charge);
      k.charge = Math.min(120, k.charge + 1);
      if (before !== tier(k.charge)) s.event(k, "chime", tier(k.charge));
    }
  } else {
    if (!k.alt && tier(k.charge)) boost(s, k, TURBO[tier(k.charge)]);
    k.drift = k.charge = 0;
  }
  const human = k.id === 0 || (k.id === 1 && !s.solo);
  const throttle = y < 0 ? -9 : 24 + 11 * (s.auto && human ? 1 : y);
  let target = k.spin ? 8 : y < 0 ? throttle : k.boost ? 50 : throttle;
  if (!human && !k.spin && y >= 0) target += k.boost ? s.chase(k) * 0.4 : s.chase(k);
  if (k.magnet && y >= 0) {
    let lead = null;
    for (const a of s.karts) if (!a.done && a.d > k.d && a.d - k.d < 65 && (!lead || a.d < lead.d)) lead = a;
    if (lead) {
      k.vx += (lead.x - k.x) * 0.065;
      target += 9;
    }
  }
  k.speed += clamp(target - k.speed, y < 0 ? 0.56 * y : -0.32, k.boost ? 0.91 : 0.29);
  const slip = k.drift ? steer * 0.63 + k.drift * 0.53 : k.steer;
  const grip = Math.min(1, Math.abs(k.speed) / 16);
  const force = turn * (s.easy ? 4.6 : 9) * Math.min(1.2, grip * grip);
  k.vx += ((k.spin ? 0 : slip * 13 * grip) - force - k.vx) * (k.drift ? 0.095 : 0.16);
  k.x += k.vx / 60;
  if (Math.abs(k.x) > EDGE) {
    // Glance off the rail. Only the first touch costs real speed, and a kart
    // that keeps leaning on it slides along instead of catching.
    const side = Math.sign(k.x),
      impact = Math.max(0, k.vx * side);
    k.x = side * EDGE;
    k.vx = -side * Math.min(4.4, 1.2 + impact * 0.3);
    if (k.speed > 18) {
      k.speed = Math.max(18, k.speed * (k.wall ? 0.997 : 1 - Math.min(0.12, 0.02 + impact * 0.008)));
      if (!k.wall) s.event(k, "wall", impact);
    }
    k.wall = 24;
  }
  // Ramps hang for a moment at the top. Hops stay crisp.
  k.vy -= (k.air && Math.abs(k.vy) < 4 ? 15 : 24) / 60;
  k.h += k.vy / 60;
  if (k.h <= 0) {
    if (k.vy < -2) s.event(k, k.vy < -7 ? "land" : "touch", -k.vy);
    k.h = k.vy = 0;
    k.air = false;
  }
  const cave = s.track.cave;
  const shortcut = cave && d > cave[0] && d < cave[1] && k.x > 3;
  k.d = Math.max(-28, k.d + (k.speed / 60) * (shortcut ? 1.48 : 1 + turn * k.x * 0.012));
  k.best = Math.max(k.best, k.d);
  if (k.d > k.prevD) pickup(s, k, d);
  if (k.d >= k.lap * s.track.length) {
    const split = s.tick - k.lapAt;
    k.bestLap = k.bestLap ? Math.min(k.bestLap, split) : split;
    k.lapAt = s.tick;
  }
  if (k.d >= s.goal) {
    k.d = k.best = s.goal;
    k.done = s.tick;
    k.boost = k.spin = k.charge = k.drift = k.h = k.vy = k.shield = k.magnet = 0;
    k.speed = 0;
    k.air = false;
    s.event(k, "finish");
  } else if (k.d >= k.lap * s.track.length) {
    k.lap++;
    s.event(k, k.lap === LAPS ? "final" : "lap", k.lap);
  }
}

function contact(s) {
  const { karts } = s;
  for (const k of karts)
    for (let i = k.id + 1; i < 8; i++) {
      const b = karts[i];
      if (k.done || b.done || Math.abs(k.d - b.d) > 2.6 || Math.abs(k.h - b.h) > 1.2) continue;
      const dx = b.x - k.x,
        push = (2.16 - Math.abs(dx)) * 0.5;
      if (push <= 0) continue;
      const n = dx < 0 ? -1 : 1;
      k.x = clamp(k.x - n * push, -EDGE, EDGE);
      b.x = clamp(b.x + n * push, -EDGE, EDGE);
      k.vx -= n * 0.54;
      b.vx += n * 0.54;
    }
  const [a, b] = karts;
  if (!s.coop || a.done || b.done) {
    s.link = s.sync = 0;
    return;
  }
  delay(s, "sync");
  const gap = Math.abs(a.d - b.d),
    lateral = Math.abs(a.x - b.x);
  const draft = gap >= 2.5 && gap < 17 && lateral < 2.7 && Math.min(a.speed, b.speed) > 12;
  s.link = clamp(s.link + (draft ? 2 : -0.35), 0, 100);
  if (draft) {
    const trailing = a.d < b.d ? a : b;
    trailing.speed = Math.min(52, trailing.speed + 0.14 + s.link * 0.005);
  }
  const pass = (a.d - b.d) * (a.prevD - b.prevD) <= 0 && a.prevD !== b.prevD && lateral < 4.2;
  if (!s.sync && (s.link >= 100 || (pass && Math.min(a.speed, b.speed) > 14))) {
    s.sync = 165;
    s.syncs++;
    s.link = 0;
    boost(s, a, 73);
    boost(s, b, 73);
    s.event(a, "sync");
    s.event(b, "sync");
  }
}

export function createRace({ seed = 721, options = {}, finish = () => {}, event = () => {} } = {}) {
  const track = createTrack(options.stageId ?? options.stage ?? options.environment);
  const solo = (options.coopMode ?? options.mode ?? "solo") === "solo";
  const easy = options.difficulty === "relaxed";
  const s = {
    track,
    solo,
    goal: track.length * LAPS,
    coop: options.subMode !== "versus",
    easy,
    auto: options.autoAccelerate ?? easy,
    event,
    chase,
  };
  const [pace, behind, ahead, gain, most, ease, least] = BANDS[options.difficulty] ?? BANDS.standard;
  const order = [],
    policies = Array.from({ length: 8 }, () => ({}));
  let front = 0;
  // Target speed adjustment for a kart without a driver.
  function chase(k) {
    const gap = front - k.d;
    if (k.id === 0) return 0;
    // The team pilot stays within drafting range of the player.
    if (k.id === 1 && s.coop) return clamp((gap - 9) * 0.3, -8, 16);
    const slack = behind + (k.id - 2) * 3.2;
    return gap > slack ? Math.min(most, (gap - slack) * gain) : gap < -ahead ? Math.max(-least, (gap + ahead) * ease) : 0;
  }
  // Finishers by time, then distance, then seat.
  const before = (a, b) => (a.done || Infinity) - (b.done || Infinity) || b.d - a.d || a.id - b.id;
  function standings() {
    // Two unfinished karts give Infinity - Infinity, which is NaN and falls through.
    for (let i = 1; i < 8; i++) {
      const k = order[i];
      let j = i;
      for (; j > 0 && before(k, order[j - 1]) < 0; j--) order[j] = order[j - 1];
      order[j] = k;
    }
    for (let i = 0; i < 8; i++) order[i].rank = i + 1;
  }
  function reset() {
    Object.assign(s, {
      karts: Array.from({ length: 8 }, (_, i) => kart(i)),
      rng: seed >>> 0,
      boxes: track.boxes.map(() => 0),
      hazards: [],
      tick: 0,
      sync: 0,
      syncs: 0,
      link: 0,
      score: 0,
      stars: 0,
      ended: false,
    });
    for (let i = 0; i < 8; i++) order[i] = s.karts[i];
  }
  reset();
  function botPolicy(id) {
    const k = s.karts[id],
      t = track.turn(k.d + 5);
    const partner = id === 1 && s.coop && !s.karts[0].done;
    const lane = partner ? s.karts[0].x : (((id * 7 + Math.floor(k.d / 81)) % 5) - 2) * 1.52;
    const x = clamp((lane - k.x) * 0.22 + t * 0.69 - k.vx * 0.025, -1, 1);
    const alt = Math.abs(t) > 0.42 && k.speed > 17 && k.charge < 82;
    const y = partner
      ? clamp(0.93 + (s.karts[0].d - k.d - 6) * 0.014, 0, 1)
      : clamp(pace + (id % 4) * 0.045, 0, 1);
    // A window rather than one tick, so a quick driver gets items away sooner.
    const action = k.item >= 0 && !k.roulette && (s.tick + id * 17) % 53 < 20;
    // Borrowed until this seat is asked again, like the shell's input samples.
    const out = policies[id];
    out.x = x;
    out.y = s.tick < GRID ? Number(s.tick >= BEAT) : y;
    out.alt = alt;
    out.action = out.pressed = action;
    out.altPressed = alt && !k.alt;
    return out;
  }
  // Only an unbroken manual hold that began on 2 earns a launch. Releasing
  // cancels an early start. Auto-accelerate and missing seats coast off normally.
  function grid(k, input) {
    k.rev = axis(input?.y) > 0.25 ? k.rev + 1 : 0;
    if (s.tick !== GRID) return;
    if (k.rev > BEAT * 2) {
      k.stall = STALL;
      event(k, "stall");
    } else if (k.rev > BEAT) {
      k.rocket = k.boost = ROCKET;
      k.speed = 23;
      event(k, "rocket");
    }
    k.rev = 0;
  }
  function step(a = {}, b = {}) {
    if (s.ended) return;
    s.tick++;
    if (s.tick <= GRID) {
      grid(s.karts[0], a);
      if (!solo) grid(s.karts[1], b);
      return;
    }
    front = solo ? s.karts[0].d : Math.max(s.karts[0].d, s.karts[1].d);
    for (const k of s.karts) {
      const input = k.id === 0 ? a : k.id === 1 && !solo ? b : null;
      drive(s, k, input ?? botPolicy(k.id));
    }
    hazards(s);
    contact(s);
    standings();
    const [p, q] = s.karts;
    s.score = s.coop ? score(p) + score(q) + 100 * s.syncs : solo ? score(p) : Math.max(score(p), score(q));
    if ((p.done && (q.done || (solo && !s.coop))) || s.tick >= (solo ? 14400 : 18000)) {
      s.ended = true;
      const total = p.rank + q.rank;
      s.stars = !s.coop || !p.done || !q.done ? 0 : total <= 4 ? 3 : total <= 7 ? 2 : total <= 11 ? 1 : 0;
      const title = s.coop
        ? ["Team Cup", "Bronze Team Cup", "Silver Team Cup", "Gold Team Cup"][s.stars]
        : solo
          ? p.rank === 1
            ? "Race won!"
            : ordinal(p.rank) + " place"
          : (p.rank < q.rank ? "P1" : "P2") + " wins!";
      finish({
        score: s.score,
        title,
        ...(s.coop ? {} : { winner: p.rank < q.rank ? 0 : 1 }),
        detail:
          "P1 " +
          ordinal(p.rank) +
          " · P2 " +
          ordinal(q.rank) +
          (s.coop ? " · " + s.syncs + " syncs " + "★".repeat(s.stars) : ""),
      });
    }
  }
  function inspect() {
    const { track, event, chase, ...data } = s;
    return structuredClone({ ...data, stageId: track.id, length: track.length });
  }
  function status() {
    const k = s.karts[options.localSlot === 1 ? 1 : 0];
    const distance = s.coop ? (s.karts[0].best + s.karts[1].best) / 2 : k.best;
    return { score: s.score, progress: s.ended ? 1 : Math.max(s.tick / 18000, distance / s.goal) };
  }
  return { s, reset, step, inspect, botPolicy, status, update: (_, a, b) => step(a, b) };
}

// Freeze the classification at the same tick as the race score. Rivals still
// on track keep their distance order. A timeout cannot award a championship.
export function classification(s) {
  if (!s.ended || !s.karts[0].done || (!s.solo && !s.karts[1].done)) return null;
  return {
    stageId: s.track.id,
    ranks: s.karts.map((k) => k.rank),
    laps: s.karts.slice(0, s.solo ? 1 : 2).map((k) => k.bestLap),
  };
}
