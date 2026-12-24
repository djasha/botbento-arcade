import { createTrack, clamp, EDGE, LAPS, wrap } from "./tracks.js";
import { boost, useItem, hazards } from "./items.js";

export const tier = (charge) => (charge >= 105 ? 3 : charge >= 62 ? 2 : charge >= 27 ? 1 : 0);
export const ordinal = (n) => n + (["th", "st", "nd", "rd"][n] ?? "th");
const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
const delay = (k, key) => {
  if (k[key] > 0) k[key]--;
};
const score = (k) => Math.floor(k.best) + (k.done ? (9 - k.rank) * 250 : 0);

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
    spin: 0,
    shield: 0,
    magnet: 0,
    item: -1,
    roulette: 0,
    wall: 0,
    alt: false,
    action: false,
    lap: 1,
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
      s.event(k, "coin");
    }
  }
  for (const pad of track.pads) if (crossed(pad) && Math.abs(k.x - pad.x) < 2.45 && k.h < 1) boost(s, k, 65);
  for (const r of track.ramps)
    if (crossed(r) && (r.big || Math.abs(k.x - r.x) < 3.4) && k.h < 1) {
      k.vy = r.big ? 17 : 11;
      k.h = 1.05;
      boost(s, k, r.big ? 92 : 45);
      s.event(k, "jump");
    }
}

function drive(s, k, input) {
  if (k.done) {
    k.prevD = k.d;
    k.prevH = k.h;
    k.prevX = k.x;
    return;
  }
  if (![k.d, k.h, k.x, k.speed, k.vx, k.vy, k.steer].every(Number.isFinite) || k.h < -2 || Math.abs(k.x) > EDGE + 5) {
    const { id, best, respawns, lap } = k;
    Object.assign(k, kart(id), { best, d: best, x: 0, respawns: respawns + 1, lap, shield: 90 });
  }
  k.prevD = k.d;
  k.prevX = k.x;
  k.prevH = k.h;
  for (const key of ["spin", "boost", "magnet", "shield", "wall", "roulette"]) delay(k, key);
  const d = wrap(k.d, s.track.length),
    turn = s.track.turn(d);
  const steer = axis(input.x),
    y = axis(input.y);
  const hop = input.altPressed || (input.alt && !k.alt);
  k.alt = !!input.alt;
  if ((input.pressed || (input.action && !k.action)) && !k.spin && k.item >= 0) useItem(s, k);
  k.action = !!input.action;
  k.steer += (steer - k.steer) * 0.18;
  if (hop && !k.spin && k.h === 0) {
    k.vy = 5.4;
    s.event(k, "jump");
  }
  if (k.alt && k.speed > 9 && !k.spin) {
    if (!k.drift && Math.abs(steer) > 0.22) k.drift = Math.sign(steer);
    if (k.drift && Math.abs(steer) > 0.12) {
      const before = tier(k.charge);
      k.charge = Math.min(120, k.charge + 1);
      if (before !== tier(k.charge)) s.event(k, "chime");
    }
  } else {
    if (!k.alt && tier(k.charge)) boost(s, k, [0, 38, 75, 123][tier(k.charge)]);
    k.drift = k.charge = 0;
  }
  const human = k.id === 0 || (k.id === 1 && !s.solo);
  const throttle = y < 0 ? -9 : 24 + 11 * (s.auto && human ? 1 : y);
  let target = k.spin ? 8 : y < 0 ? throttle : k.boost ? 50 : throttle;
  if (k.magnet && y >= 0) {
    const lead = s.karts.filter((a) => !a.done && a.d > k.d && a.d - k.d < 65).sort((a, b) => a.d - b.d)[0];
    if (lead) {
      k.vx += (lead.x - k.x) * 0.065;
      target += 9;
    }
  }
  k.speed += clamp(target - k.speed, -(y < 0 ? 0.56 : 0.32), k.boost ? 0.91 : 0.29);
  const slip = k.drift ? steer * 0.63 + k.drift * 0.53 : k.steer;
  const grip = Math.min(1, Math.abs(k.speed) / 16);
  const force = turn * (s.easy ? 4.6 : 9) * Math.min(1.2, grip * grip);
  k.vx += ((k.spin ? 0 : slip * 13 * grip) - force - k.vx) * (k.drift ? 0.095 : 0.16);
  k.x += k.vx / 60;
  if (Math.abs(k.x) > EDGE) {
    k.x = Math.sign(k.x) * EDGE;
    k.vx = -Math.sign(k.x) * 5;
    if (!k.wall && k.speed > 10) {
      k.speed *= 0.76;
      k.wall = 40;
      s.event(k, "hit");
    }
  }
  k.vy -= 24 / 60;
  k.h += k.vy / 60;
  if (k.h <= 0) {
    if (k.vy < -7) s.event(k, "land");
    k.h = k.vy = 0;
  }
  const cave = s.track.cave;
  const shortcut = cave && d > cave[0] && d < cave[1] && k.x > 3;
  k.d = Math.max(-28, k.d + (k.speed / 60) * (shortcut ? 1.48 : 1 + turn * k.x * 0.012));
  k.best = Math.max(k.best, k.d);
  if (k.d > k.prevD) pickup(s, k, d);
  if (k.d >= s.goal) {
    k.d = k.best = s.goal;
    k.done = s.tick;
    k.boost = k.spin = k.charge = k.drift = k.h = k.vy = 0;
    k.speed = 0;
    s.event(k, "win");
  } else if (k.d >= k.lap * s.track.length) {
    k.lap++;
    s.event(k, "win");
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
  }
}

export function createRace({ seed = 721, options = {}, finish = () => {}, event = () => {} } = {}) {
  const track = createTrack(options.stageId ?? options.stage ?? options.environment);
  const solo = (options.coopMode ?? options.mode ?? "solo") === "solo";
  const easy = options.difficulty === "relaxed",
    expert = options.difficulty === "expert";
  const s = {
    track,
    solo,
    goal: track.length * LAPS,
    coop: options.subMode !== "versus",
    easy,
    auto: options.autoAccelerate ?? easy,
    event,
  };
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
      : clamp((easy ? 0.28 : expert ? 0.95 : 0.71) + (id % 4) * 0.045, 0, 1);
    const action = k.item >= 0 && (s.tick + id * 17) % 53 === 0;
    return { x, y, alt, action, pressed: action, altPressed: alt && !k.alt };
  }
  function step(a = {}, b = {}) {
    if (s.ended) return;
    s.tick++;
    for (const k of s.karts) {
      const input = k.id === 0 ? a : k.id === 1 && !solo ? b : null;
      drive(s, k, input ?? botPolicy(k.id));
    }
    hazards(s);
    contact(s);
    [...s.karts]
      .sort((a, b) => (a.done || Infinity) - (b.done || Infinity) || b.d - a.d || a.id - b.id)
      .forEach((k, i) => (k.rank = i + 1));
    const [p, q] = s.karts;
    s.score = s.coop ? score(p) + score(q) + 100 * s.syncs : solo ? score(p) : Math.max(score(p), score(q));
    if ((p.done && (q.done || (solo && !s.coop))) || s.tick >= (solo ? 14400 : 18000)) {
      s.ended = true;
      const total = p.rank + q.rank;
      s.stars = !s.coop || !p.done || !q.done ? 0 : total <= 4 ? 3 : total <= 7 ? 2 : total <= 11 ? 1 : 0;
      const title = s.coop
        ? ["Team Cup", "Bronze Team Cup", "Silver Team Cup", "Gold Team Cup"][s.stars]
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
    const { track, event, ...data } = s;
    return structuredClone({ ...data, stageId: track.id, length: track.length });
  }
  function status() {
    const k = s.karts[options.localSlot === 1 ? 1 : 0];
    const distance = s.coop ? (s.karts[0].best + s.karts[1].best) / 2 : k.best;
    return { score: s.score, progress: s.ended ? 1 : Math.max(s.tick / 18000, distance / s.goal) };
  }
  return { s, reset, step, inspect, botPolicy, status, update: (_, a, b) => step(a, b) };
}
