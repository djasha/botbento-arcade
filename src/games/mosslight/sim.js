// Mosslight's rules at a fixed 60 Hz. Everything here is plain arithmetic plus
// Math.sqrt, which IEEE 754 rounds identically everywhere, so two devices that
// share an input stream stay bit-exact. Keep sines, powers and clocks out.
import { chapters, chapterIndex } from "./chapters.js";
import { companion } from "./companion.js";

export const STEP = 1 / 60;
export const LINK = 11.6;
export const RADIUS = .38, TALL = 1.15, STEP_UP = .36;
const SPEED = 6.3, GRAVITY = 27, HOP = 10.4, FLUTTER = 7.3, GLIDE = .68, FOOT = .24, LEDGE = .72;
// Two heads side by side, and how high a friend's head stands. A spring off it
// lifts a sprite 4.1 m, a third more than a hop and a flutter, yet still short
// of the terraces the lifts and the seesaw are for.
export const BODY = 1.02, HEAD = 1.4, SPRING = 12.2;
const COYOTE = 8, BUFFER = 8, CAST_RANGE = 3.4, TURN_RANGE = 2.5;
// The arcade's replay log holds 240 s and an online room 300 s. A run always ends inside them.
export const LIMITS = { solo: 14_300, online2p: 17_800, local2p: Infinity };
// A golden relic is worth more than a memory, and has to be touched.
const RELIC = 300, RELIC_RANGE = 1.05;
const BESIDE = [[BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]];
const LEVELS = {
  relaxed: { hold: 1.6, ring: 1.35, push: .7 },
  standard: { hold: 1, ring: 1, push: 1 },
  expert: { hold: .8, ring: .76, push: 1.15 },
};
export const HEROES = ["pip", "lumi"];

const { abs, min, max, sqrt, floor } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = t => t * t * (3 - 2 * t);
const toward = (v, goal, step) => v < goal ? min(goal, v + step) : max(goal, v - step);
const dist = (x, z) => sqrt(x * x + z * z);
export const neutral = () => ({ x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false });

// Mirrors turn an eighth at a time. Two of the four stops bend a beam.
export function reflect(state, [dx, dz]) {
  if (state === 1) return [0 - dz, 0 - dx];
  if (state === 3) return [dz, dx];
  return null;
}

export function overlap(s, x, z, pad) {
  if (s.r !== undefined) { const dx = x - s.x, dz = z - s.z, r = s.r + pad; return r > 0 && dx * dx + dz * dz < r * r; }
  return abs(x - s.x) < s.w / 2 + pad && abs(z - s.z) < s.d / 2 + pad;
}

/** Which mode a run is in, from either name the shell uses. */
export function modeOf(options = {}) {
  const m = options.coopMode ?? options.mode;
  return m === "local2p" || m === "online2p" || m === "botvbot" ? m : m === "pvp" ? "online2p" : "solo";
}

export function firstHero(options) {
  return options.character === "lumi" || (options.character !== "pip" && (options.partner ?? options.opponent) === "pip") ? 1 : 0;
}

export function createSimulation({ options = {}, difficulty = options.difficulty ?? "standard", finish = () => {}, sound = () => {} } = {}) {
  const level = LEVELS[difficulty] ?? LEVELS.standard, mode = modeOf(options);
  const first = chapterIndex(options.stageId ?? options.stage ?? options.environment);
  // One sofa, one sitting: the story runs on through every chapter from the one picked.
  const journey = options.journey ?? mode === "local2p";
  const limit = options.limit ?? LIMITS[mode] ?? LIMITS.solo;
  // Slot 0 may pick either sprite. The partner gets the other one.
  const swap = firstHero(options);
  const s = { mode, difficulty, events: [] };
  let def, solids, devices, byId, dev, brains;

  const emit = (kind, more) => { if (s.events.length < 64) s.events.push({ kind, ...more }); };
  const say = (text, who = "", ticks = 0) => { s.story = { text, who, from: s.tick, until: s.tick + (ticks || 150 + text.length * 3), id: ++s.stories }; };

  function load(index) {
    def = chapters[index];
    s.chapter = index; s.def = def; s.phase = "play"; s.chapterTick = 0; s.beat = 0; s.beatTick = 0; s.outro = 0;
    solids = def.solids.map(d => ({ ...d, bx: d.x, by: d.y, bz: d.z, dx: 0, dy: 0, dz: 0, t: 0, clock: (d.loop?.phase ?? 0) * (d.loop?.period ?? 0), on: !d.when && !(d.move?.from < 0), tall: Boolean(d.until) || d.look === "wall" }));
    devices = def.devices.map(d => ({ ...d, bx: d.x, bz: d.z, v: 0, on: false, timer: 0, lit: false, cool: 0, tilt: -1, clock: 0 }));
    byId = Object.fromEntries(solids.map(o => [o.id, o]));
    dev = Object.fromEntries(devices.map(o => [o.id, o]));
    s.solids = solids; s.devices = devices; s.byId = byId; s.dev = dev;
    s.heroes = HEROES.map((id, hero) => {
      const [x, z] = def.start[hero];
      return {
        id, hero, x, y: 0, z, vx: 0, vy: 0, vz: 0, fx: 0, fz: -1, ground: "", grounded: true, coyote: COYOTE, buffer: 0, flutter: false, gliding: false,
        casting: false, cast: 0, launched: 0, dizzy: 0, down: 0, held: false, safe: { x, y: 0, z, on: "" }, rings: 0, air: 0, push: 0, hop: false, springs: 0,
      };
    });
    s.fireflies = def.fireflies.map(([x, y, z]) => ({ x, y, z, got: 0 }));
    s.memories = def.memories.map(m => ({ ...m, got: false }));
    s.relics = def.relics.map(r => ({ ...r, got: 0 }));
    s.call = { id: "", hero: 0, by: 0, x: 0, y: 0, z: 0, age: 0, rest: 0 };
    s.rings = []; s.ringClock = 0; s.link = { on: false, v: 0 }; s.beams = [];
    brains = [companion(), companion()];
    moveSolids(0); // place loops and raised pieces before the first landing
    for (const o of solids) o.dx = o.dy = o.dz = 0;
    say(def.beats[0].story[0], "", 330);
    s.queue = def.beats[0].story.slice(1);
    emit("chapter", { index });
  }

  function reset() {
    s.tick = 0; s.stories = 0; s.score = 0; s.caught = 0; s.total = 0; s.stumbles = 0; s.lit = 0; s.harmony = 0; s.found = 0; s.gold = 0; s.springs = 0;
    s.finished = false; s.active = swap; s.result = null; s.events.length = 0; s.ringId = 0; s.edge = [-99, -99];
    load(first);
    const last = journey ? chapters.length - 1 : first;
    s.last = last;
    for (let i = first; i <= last; i++) s.total += chapters[i].fireflies.length;
  }

  const award = n => { s.score += n; };

  // --- moving scenery ------------------------------------------------------
  function moveSolids(dt) {
    for (const o of solids) {
      const x = o.x, y = o.y, z = o.z;
      if (o.when || o.until) {
        o.t = toward(o.t, dev[o.when ?? o.until].on ? 1 : 0, (o.rate ?? .8) * dt);
        o.on = o.when ? o.t >= o.solidAt : o.t < o.goneAt;
      }
      if (o.move) {
        const m = o.move;
        o.t = toward(o.t, dev[m.by].on ? 1 : 0, m.rate * dt);
        const k = m.smooth ? smooth(o.t) : 1 - (1 - o.t) * (1 - o.t);
        if (m.from !== undefined) { o.y = o.by + m.from * (1 - k); o.on = o.t > .5; }
        else { o.y = o.by + (m.dy ?? 0) * k; o.z = o.bz + (m.dz ?? 0) * k; }
      }
      if (o.loop) {
        const m = o.loop;
        if (!m.by || dev[m.by].on) o.clock += dt;
        const k = swing(o.clock, m.period);
        o.x = o.bx + (m.dx ?? 0) * k; o.y = o.by + (m.dy ?? 0) * k; o.z = o.bz + (m.dz ?? 0) * k;
      }
      if (o.pan) {
        const see = dev[o.pan[0]], up = o.pan[1] ? 1 - see.tilt : 1 + see.tilt;
        o.y = see.y + see.lift * up / 2;
      }
      o.dx = o.x - x; o.dy = o.y - y; o.dz = o.z - z;
    }
  }
  // Out and back with a rest at both ends.
  function swing(clock, period) {
    const p = clock / period - floor(clock / period), k = p < .5 ? p * 2 : 2 - p * 2;
    return smooth(clamp((k - .14) / .72, 0, 1));
  }

  // --- sprites -------------------------------------------------------------
  function floorAt(x, z, y, pad = -FOOT * .2) {
    let best = null;
    for (const o of solids) if (o.on && o.y <= y && (!best || o.y > best.y) && overlap(o, x, z, pad)) best = o;
    return best;
  }
  const blockedAt = (o, h) => solids.some(p => p !== o && p.on && p.y > o.y + STEP_UP && p.y - p.h < o.y + TALL && overlap(p, h.x + h.fx * .5, h.z + h.fz * .5, RADIUS));
  function pushOut(h, ix, iz) {
    for (const o of solids) {
      // Nothing hops over a wall or a shut door: the far side has no way back.
      if (!o.on || !o.tall && o.y <= h.y + STEP_UP || o.y - o.h >= h.y + TALL - .1 || !overlap(o, h.x, h.z, RADIUS)) continue;
      // Paws on the ledge: a hop that falls a hand short still gets there.
      if (!o.tall && !h.grounded && h.vy < 0 && h.vy > -12 && o.y - h.y < LEDGE && !blockedAt(o, h) && ix * (o.x - h.x) + iz * (o.z - h.z) > 0) { h.vy = 6.4; h.gliding = false; emit("ledge", { hero: h.hero, x: h.x, y: o.y, z: h.z }); }
      if (o.r !== undefined) {
        const dx = h.x - o.x, dz = h.z - o.z, d = dist(dx, dz) || 1, r = o.r + RADIUS;
        h.x = o.x + (d > .001 ? dx / d : 0) * r; h.z = o.z + (d > .001 ? dz / d : 1) * r;
      } else {
        const ex = o.w / 2 + RADIUS - abs(h.x - o.x), ez = o.d / 2 + RADIUS - abs(h.z - o.z);
        if (ex < ez) { h.x += h.x < o.x ? -ex : ex; h.vx = 0; } else { h.z += h.z < o.z ? -ez : ez; h.vz = 0; }
      }
    }
  }

  function land(h, o) {
    const fall = h.vy;
    h.vy = 0; h.y = o.y; h.grounded = true; h.ground = o.id; h.flutter = false; h.gliding = false; h.launched = 0; h.springs = 0;
    if (h.air > 6) emit("land", { hero: h.hero, x: h.x, y: h.y, z: h.z, force: min(1, -fall / 14) });
    h.air = 0;
    if (!o.pan || fall > -2.5) return;
    const see = dev[o.pan[0]], mate = s.heroes[1 - h.hero], other = see.pans[1 - o.pan[1]];
    const high = o.pan[1] ? see.tilt < 0 : see.tilt > 0;
    if (high && mate.grounded && mate.ground === other) {
      mate.vy = see.power; mate.vx = 0; mate.vz = 0; mate.grounded = false; mate.ground = ""; mate.launched = 90; mate.coyote = 0; mate.flutter = false; mate.air = 7;
      emit("launch", { hero: mate.hero, x: mate.x, y: mate.y, z: mate.z });
      sound("boost");
    }
  }

  function walk(h, input, dt) {
    h.push = 0; h.hop = Boolean(input.action);
    if (h.down) {
      if (--h.down === 0) respawn(h);
      return;
    }
    // Ride whatever is underfoot.
    const base = h.grounded ? byId[h.ground] : null;
    if (base?.on) { h.x += base.dx; h.y = base.y; h.z += base.dz; }
    if (h.dizzy) h.dizzy--;
    let ix = clamp(+input.x || 0, -1, 1), iz = -clamp(+input.y || 0, -1, 1);
    const push = h.push = dist(ix, iz);
    if (push > 1) { ix /= push; iz /= push; }
    const was = h.casting;
    h.casting = Boolean(input.alt) && !h.dizzy && !h.launched;
    if (h.casting && !was) { emit("cast", { hero: h.hero, x: h.x, y: h.y, z: h.z }); turnMirror(h); }
    h.cast = toward(h.cast, h.casting ? 1 : 0, dt * 4);
    const speed = SPEED * (h.casting ? .7 : 1);
    if (h.launched) {
      h.launched--;
      h.vx += (ix * 2.6 - h.vx) * dt * 6; h.vz += (dev.seesaw.drift + iz * 1.6 - h.vz) * dt * 6;
    } else if (!h.dizzy) {
      const grip = min(1, dt * (h.grounded ? 15 : 8));
      h.vx += (ix * speed - h.vx) * grip; h.vz += (iz * speed - h.vz) * grip;
    } else { h.vx -= h.vx * dt * 2.5; h.vz -= h.vz * dt * 2.5; }
    if (push > .15) { const d = min(1, push); h.fx += (ix / d - h.fx) * dt * 14; h.fz += (iz / d - h.fz) * dt * 14; }

    if (input.pressed) h.buffer = BUFFER; else if (h.buffer) h.buffer--;
    if (h.grounded) h.coyote = COYOTE; else if (h.coyote) h.coyote--;
    if (h.buffer && !h.launched && !h.dizzy) {
      if (h.coyote) {
        h.vy = HOP; h.grounded = false; h.ground = ""; h.coyote = h.buffer = 0; h.flutter = true; h.air = 1;
        emit("hop", { hero: h.hero, x: h.x, y: h.y, z: h.z }); sound("jump");
      } else if (h.flutter && input.pressed) {
        h.vy = FLUTTER; h.flutter = false; h.gliding = true; h.buffer = 0;
        emit("flutter", { hero: h.hero, x: h.x, y: h.y, z: h.z }); sound("jump");
      }
    }
    h.x += h.vx * dt; h.z += h.vz * dt;
    pushOut(h, ix, iz);
    const old = h.y;
    if (!h.grounded) {
      h.air++;
      h.vy -= GRAVITY * (h.gliding && h.vy < 0 && input.action ? GLIDE : 1) * dt;
      if (h.vy < -19) h.vy = -19;
      h.y += h.vy * dt;
      if (h.vy > 0) for (const o of solids) {
        if (o.on && overlap(o, h.x, h.z, 0) && o.y - o.h > old + TALL - .1 && o.y - o.h < h.y + TALL) { h.y = o.y - o.h - TALL; h.vy = 0; }
      }
    }
    const under = floorAt(h.x, h.z, old + STEP_UP, FOOT);
    if (h.grounded) {
      if (under && old - under.y <= STEP_UP) { h.y = under.y; h.ground = under.id; h.vy = 0; }
      else { h.grounded = false; h.ground = ""; h.flutter = true; h.air = 1; h.vy = 0; }
    } else if (h.vy <= 0 && under && h.y <= under.y) land(h, under);
    if (h.grounded) {
      const o = byId[h.ground];
      if (o.raft) h.safe = { x: h.x - o.x, y: 0, z: h.z - o.z, on: o.id };
      else if (!o.when && !o.until && !o.move && !o.loop && !o.pan && overlap(o, h.x, h.z, -.75)) { h.safe.x = h.x; h.safe.y = o.y; h.safe.z = h.z; h.safe.on = ""; }
    }
    if (h.y < def.floor) {
      h.down = 54; h.casting = false; s.stumbles++;
      emit("splash", { hero: h.hero, x: h.x, y: def.water ?? def.floor, z: h.z, water: def.water !== null }); sound("hit");
    }
  }

  // --- two friends, one path ------------------------------------------------
  /** May this sprite stand here? Never off a ledge, never into a wall. */
  function room(h, x, z) {
    if (h.grounded) { const o = floorAt(x, z, h.y + .1, 0); if (!o || h.y - o.y > STEP_UP) return false; }
    return !solids.some(o => o.on && (o.tall || o.y > h.y + STEP_UP) && o.y > h.y && o.y - o.h < h.y + TALL - .1 && overlap(o, x, z, RADIUS));
  }
  /**
   * Down onto a friend's head from above: up you go, further than any hop.
   * Hold Hop or tap shortly before landing to go again. Otherwise the
   * second landing tumbles off to the side, so nobody is stuck bouncing.
   */
  function spring(h, m) {
    const up = h.y - m.y;
    if (h.grounded || h.vy > -1 || h.vy > m.vy - 1 || up > HEAD || up < HEAD - .55 || dist(h.x - m.x, h.z - m.z) > BODY * .72) return false;
    if (h.springs && !h.hop && !h.buffer) {
      let nx = h.x - m.x, nz = h.z - m.z;
      const d = dist(nx, nz);
      if (d < .05) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
      if (!floorAt(m.x + nx * BODY, m.z + nz * BODY, m.y + STEP_UP, 0)) { nx = -nx; nz = -nz; }
      h.y = m.y + HEAD; h.vy = 4.6; h.vx = m.vx + nx * 4.4; h.vz = m.vz + nz * 4.4; h.dizzy = 24;
      return true;
    }
    h.vy = SPRING; h.y = m.y + HEAD; h.gliding = true; h.flutter = false; h.buffer = h.coyote = 0; h.air = 7; h.springs++; s.springs++;
    if (!m.grounded && m.vy > -2) m.vy = -2;
    emit("spring", { hero: h.hero, mate: m.hero, x: h.x, y: h.y, z: h.z, combo: min(h.springs + m.springs, 6) }); sound("boost");
    return true;
  }
  // Soft bodies: overlap eases out over a few ticks and never adds speed.
  // Whoever walks gives way to a friend who stands still.
  function meet() {
    const [a, b] = s.heroes;
    if (a.down || b.down || a.launched || b.launched || spring(a, b) || spring(b, a)) return;
    let nx = b.x - a.x, nz = b.z - a.z;
    const d = dist(nx, nz), gap = BODY - d;
    if (gap <= 0 || abs(a.y - b.y) >= HEAD) return;
    if (d < .001) { nx = 1; nz = 0; } else { nx /= d; nz /= d; }
    const walkA = a.push > .15, walkB = b.push > .15, share = walkA === walkB ? .5 : walkA ? .85 : .15;
    const vx = a.vx - b.vx, vz = a.vz - b.vz, closing = vx * nx + vz * nz;
    if (closing > 0) {
      a.vx -= nx * closing * share; a.vz -= nz * closing * share;
      b.vx += nx * closing * (1 - share); b.vz += nz * closing * (1 - share);
    }
    // Met head on, each steps to its own right, or they would push for ever.
    const slip = closing > .4 && abs(vz * nx - vx * nz) < closing * .5 ? .035 : 0;
    const shift = (h, k, side) => {
      const x = h.x + nx * k + nz * side, z = h.z + nz * k - nx * side;
      if (room(h, x, z)) { h.x = x; h.z = z; return true; }
      if (side && room(h, h.x + nx * k, h.z + nz * k)) { h.x += nx * k; h.z += nz * k; return true; }
      return false;
    };
    const ease = gap * .5, sideA = walkA ? slip : 0, sideB = walkB ? -slip : 0;
    if (!shift(a, -ease * share, sideA)) shift(b, ease, sideB);
    else if (!shift(b, ease * (1 - share), sideB)) shift(a, -ease * (1 - share), 0);
  }
  function respawn(h, at = h.safe) {
    const o = at.on ? byId[at.on] : null;
    h.x = o ? o.x + clamp(at.x, -1.6, 1.6) : at.x; h.z = o ? o.z + clamp(at.z, -1.6, 1.6) : at.z; h.y = (o ? o.y : at.y) + .02;
    h.vx = h.vy = h.vz = 0; h.grounded = true; h.ground = o?.id ?? floorAt(h.x, h.z, h.y + .3)?.id ?? ""; h.launched = h.dizzy = 0; h.flutter = false; h.air = 0;
    if (!h.ground) h.grounded = false;
    // Come back beside a friend, not inside them.
    const m = s.heroes[1 - h.hero];
    if (h.grounded && !m.down && abs(m.y - h.y) < HEAD && dist(m.x - h.x, m.z - h.z) < BODY)
      for (const [dx, dz] of BESIDE) if (room(h, m.x + dx, m.z + dz)) { h.x = m.x + dx; h.z = m.z + dz; break; }
    emit("bubble", { hero: h.hero, x: h.x, y: h.y, z: h.z });
  }

  // --- puzzles -------------------------------------------------------------
  function turnMirror(h) {
    if (h.hero !== 1) return;
    let best = null, near = TURN_RANGE;
    for (const d of devices) {
      if (d.type !== "mirror" || d.cool || abs(h.y - d.y) > 2) continue;
      const r = dist(h.x - d.x, h.z - d.z);
      if (r < near) { near = r; best = d; }
    }
    if (!best) return;
    best.state = (best.state + 1) % 4; best.cool = 10;
    emit("turn", { id: best.id, x: best.x, y: best.y + 1.6, z: best.z }); sound("chime");
  }
  const reach = (h, d, range) => !h.down && abs(h.y - d.y) < 2.6 && dist(h.x - d.x, h.z - d.z) < range;
  function light(d, quiet) {
    if (d.on) return;
    d.on = true;
    if (!quiet) { emit("light", { id: d.id, type: d.type, x: d.x, y: d.y, z: d.z }); sound(d.type === "gate" || d.type === "seal" ? "win" : "chime"); }
  }
  function charge(d, active, dt) {
    if (active) {
      d.v = min(1, d.v + dt / d.need); d.timer = d.hold === undefined ? 1 : d.hold * level.hold;
      if (d.v >= 1) light(d);
    } else if (d.on) {
      if (d.hold !== undefined && (d.timer -= dt) <= 0) { d.on = false; emit("fade", { id: d.id, x: d.x, y: d.y, z: d.z }); }
    } else d.v = max(0, d.v - dt * .35);
    d.lit = active;
  }
  function linkGap(d) {
    const [a, b] = s.heroes, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = dx * dx + dy * dy + dz * dz || 1;
    const t = clamp(((d.x - a.x) * dx + (d.y - a.y - .6) * dy + (d.z - a.z) * dz) / len, 0, 1);
    const ex = a.x + dx * t - d.x, ey = a.y + .6 + dy * t - d.y, ez = a.z + dz * t - d.z;
    return sqrt(ex * ex + ey * ey * .35 + ez * ez);
  }
  function work(dt) {
    const [pip, lumi] = s.heroes;
    const gap = sqrt((pip.x - lumi.x) * (pip.x - lumi.x) + (pip.y - lumi.y) * (pip.y - lumi.y) + (pip.z - lumi.z) * (pip.z - lumi.z));
    const link = pip.casting && lumi.casting && gap < LINK;
    if (link && !s.link.on) { emit("link", { x: (pip.x + lumi.x) / 2, y: (pip.y + lumi.y) / 2 + 1, z: (pip.z + lumi.z) / 2 }); sound("boost"); }
    s.link.on = link; s.link.gap = gap; s.link.v = toward(s.link.v, link ? 1 : 0, dt * 4);
    if (link) s.harmony++;
    for (const d of devices) {
      if (d.cool) d.cool--;
      switch (d.type) {
        case "plate": {
          const down = s.heroes.some(h => h.grounded && reach(h, d, 1.15));
          if (down && !d.on) { emit("plate", { x: d.x, y: d.y, z: d.z }); sound("land"); }
          d.on = down; d.v = toward(d.v, down ? 1 : 0, dt * 6);
          break;
        }
        case "sun": charge(d, pip.casting && reach(pip, d, CAST_RANGE), dt); break;
        case "tide": charge(d, lumi.casting && reach(lumi, d, CAST_RANGE), dt); break;
        case "either": charge(d, s.heroes.some(h => h.casting && reach(h, d, CAST_RANGE)), dt); break;
        case "seal": charge(d, link && (!d.all || d.all.every(id => dev[id].on)) && reach(pip, d, d.range) && reach(lumi, d, d.range), dt); break;
        case "relay":
          if (d.loop && !d.on) {
            d.clock += dt;
            const k = swing(d.clock, d.loop.period);
            d.x = d.bx + (d.loop.dx ?? 0) * k; d.z = d.bz + (d.loop.dz ?? 0) * k;
          }
          // Dreams in the finale only drift out once the giant's hands are warm.
          d.idle = s.beatOf[d.id] > s.beat;
          if (!d.idle) charge(d, link && linkGap(d) < 1.35, dt);
          break;
        case "gate": {
          const ready = d.all.every(id => dev[id].on);
          if (!d.on) { d.v = ready ? min(1, d.v + dt / d.dwell) : max(0, d.v - dt * 2); if (d.v >= 1) light(d); }
          break;
        }
        case "crew": {
          // The barge leaves with both aboard, and turns back for anyone left ashore.
          const raft = byId[d.solid];
          if (!d.on) { if (s.heroes.every(h => h.grounded && h.ground === d.solid)) light(d, raft.t > 0); }
          else if (raft.t < .9 && s.heroes.some(h => h.grounded && h.ground !== d.solid && h.z > raft.z)) d.on = false;
          break;
        }
        case "seesaw": {
          const a = s.heroes.filter(h => h.grounded && h.ground === d.pans[0]).length, b = s.heroes.filter(h => h.grounded && h.ground === d.pans[1]).length;
          d.goal = a > b ? -1 : b > a ? 1 : d.goal ?? -1;
          d.tilt = toward(d.tilt, d.goal, dt * 9);
          break;
        }
      }
    }
    s.beams.length = 0;
    for (const d of devices) if (d.type === "receiver") d.on = false;
    for (const d of devices) if (d.beam && (d.on || d.lit)) trace(d);
  }
  function trace(d) {
    const points = [[d.x, d.z]];
    let [x, z] = points[0], dir = d.beam, hit = "";
    for (let bounce = 0; bounce < 6; bounce++) {
      let best = null, far = 16;
      for (const t of devices) {
        if (t.type !== "mirror" && t.type !== "receiver") continue;
        const along = (t.x - x) * dir[0] + (t.z - z) * dir[1], off = abs((t.x - x) * dir[1]) + abs((t.z - z) * dir[0]);
        if (off < .3 && along > .3 && along < far) { far = along; best = t; }
      }
      if (!best) { points.push([x + dir[0] * far, z + dir[1] * far]); break; }
      points.push([best.x, best.z]);
      if (best.type === "receiver") { best.on = true; hit = best.id; break; }
      dir = reflect(best.state, dir);
      if (!dir) break;
      x = best.x; z = best.z;
    }
    s.beams.push({ from: d.id, kind: d.type, y: d.y + 1.55, points, hit });
  }

  function ripples(dt) {
    const g = def.guardian?.ring;
    if (!g) return;
    const beat = def.beats[s.beat];
    if (beat && s.phase === "play" && g.beats.includes(beat.id)) {
      s.ringClock += dt;
      if (s.ringClock >= g.every * level.ring) { s.ringClock = 0; s.rings.push({ r: 2, id: ++s.ringId }); emit("snore", { x: g.x, y: 6, z: g.z }); }
    }
    for (const ring of s.rings) {
      ring.r += g.speed * dt;
      for (const h of s.heroes) {
        const dx = h.x - g.x, dz = h.z - g.z, d = dist(dx, dz) || 1;
        if (h.rings === ring.id || h.down || h.y > 6.42 || abs(d - ring.r) > .4) continue;
        h.rings = ring.id; h.dizzy = 26; h.vx = dx / d * 7.5 * level.push; h.vz = dz / d * 7.5 * level.push; h.vy = 5.5; h.grounded = false; h.ground = ""; h.casting = false; h.air = 1; h.coyote = 0;
        s.stumbles++;
        emit("bump", { hero: h.hero, x: h.x, y: h.y, z: h.z }); sound("hit");
      }
    }
    if (s.rings.length && s.rings[0].r > 25) s.rings.shift();
  }

  function collect() {
    for (let i = 0; i < s.fireflies.length; i++) {
      const f = s.fireflies[i];
      if (f.got) continue;
      for (const h of s.heroes) {
        const dx = h.x - f.x, dy = h.y + .7 - f.y, dz = h.z - f.z;
        if (h.down || dx * dx + dy * dy + dz * dz > 1.7) continue;
        f.got = h.hero + 1; s.caught++; award(40);
        emit("firefly", { hero: h.hero, index: i, x: f.x, y: f.y, z: f.z }); sound("coin");
        break;
      }
    }
    for (const m of s.memories) {
      if (m.got || !s.heroes.some(h => reach(h, m, 1.9))) continue;
      m.got = true; s.found++; award(200); say(m.text, "stone");
      emit("memory", { x: m.x, y: m.y, z: m.z }); sound("chime");
    }
  }

  function treasure() {
    for (let i = 0; i < s.relics.length; i++) {
      const r = s.relics[i];
      if (r.got) continue;
      for (const h of s.heroes) {
        const dx = h.x - r.x, dy = h.y + .7 - r.y, dz = h.z - r.z;
        if (h.down || dx * dx + dy * dy + dz * dz > RELIC_RANGE) continue;
        r.got = h.hero + 1; s.gold++; award(RELIC);
        emit("relic", { hero: h.hero, index: i, x: r.x, y: r.y, z: r.z, count: s.relics.filter(o => o.got).length }); sound("win");
        break;
      }
    }
  }

  // --- calling a friend ----------------------------------------------------
  // Each beat lists who may be waiting where, and where that leaves the other
  // one needed. The call is part of the rules, so both devices hear it.
  const spot = id => id === "exit" ? def.exit : dev[id] ?? byId[id];
  const ARRIVED = { plate: 1.15, sun: CAST_RANGE, tide: CAST_RANGE, either: CAST_RANGE, mirror: TURN_RANGE };
  function wanted(c, h, m) {
    if (c.by !== undefined && c.by !== h.hero || h.down) return null;
    const from = spot(c.near), solid = byId[c.near];
    if (solid ? !(h.grounded && h.ground === c.near) : !h.grounded || !reach(h, from, c.range ?? ARRIVED[from.type] ?? CAST_RANGE)) return null;
    if (c.when && !c.when({ on: id => dev[id].on, dev: id => dev[id], solid: id => byId[id], me: h, mate: m })) return null;
    let goal = c.to;
    if (goal === "across") { // the far side of a crystal, seen from the one who waits
      const dx = from.x - h.x, dz = from.z - h.z, d = dist(dx, dz);
      if (d < .6) return null;
      goal = { x: from.x + dx / d * 3, z: from.z + dz / d * 3, y: h.y };
      if (!floorAt(goal.x, goal.z, h.y + STEP_UP, 0)) return null;
    } else if (Array.isArray(goal)) goal = { x: goal[0], z: goal[1], y: goal[2] };
    else goal = spot(goal);
    if (byId[c.to] ? m.ground === c.to : !m.down && abs(m.y - goal.y) < 2.6 && dist(m.x - goal.x, m.z - goal.z) < (c.within ?? c.range ?? ARRIVED[goal.type] ?? 1.7)) return null;
    return goal;
  }
  function beckon() {
    const call = s.call, calls = s.phase === "play" ? def.beats[s.beat].calls ?? [] : [];
    if (call.rest) call.rest--;
    for (let i = 0; i < calls.length; i++) for (const h of s.heroes) {
      const goal = wanted(calls[i], h, s.heroes[1 - h.hero]);
      if (!goal) continue;
      const id = s.beat + ":" + i + ":" + h.hero;
      if (call.id !== id) { call.id = id; call.age = 0; }
      call.age++; call.by = h.hero; call.hero = 1 - h.hero; call.x = goal.x; call.y = goal.y; call.z = goal.z;
      // One chime after a short wait. Glow again to repeat it.
      if (!call.rest && (call.age === 30 || call.age > 30 && s.events.some(e => e.kind === "cast" && e.hero === h.hero))) {
        call.rest = 60;
        emit("ping", { hero: call.hero, by: call.by, x: call.x, y: call.y, z: call.z }); sound("chime");
      }
      return;
    }
    call.id = ""; call.age = 0;
  }

  const passed = (h, d) => h.grounded && h.z < d.past && h.y > (d.above ?? -99);
  function advance() {
    const beat = def.beats[s.beat], d = beat.done;
    s.beatTick++;
    const done = d.on ? dev[d.on].on : d.exit ? s.heroes.every(h => h.grounded && reach(h, def.exit, 3.1)) : s.heroes.every(h => passed(h, d));
    if (!done) return;
    award(500 + max(0, 300 - floor(s.beatTick / 60) * 6)); s.lit++;
    emit("beat", { id: beat.id, index: s.beat });
    s.beat++; s.beatTick = 0;
    const next = def.beats[s.beat];
    if (next) { s.queue = next.story.slice(); return; }
    s.phase = "outro"; s.outro = def.ending ? 560 : 210;
    award(1500 + max(0, 210 - floor(s.chapterTick / 60)) * 10);
    if (def.ending) s.queue = def.ending.slice();
    emit("chapterEnd", { index: s.chapter }); sound("win");
  }
  function close(title, detail) {
    if (s.finished) return;
    s.finished = true; s.phase = "ended";
    award(max(0, 500 - s.stumbles * 40));
    s.result = { score: s.score, title, detail, winner: 0, scores: [s.score, s.score] };
    finish(s.result);
  }
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

  function update(dt = STEP, input1, input2) {
    if (s.finished) return;
    dt = STEP;
    s.events.length = 0;
    s.tick++; s.chapterTick++;
    const inputs = route(input1, input2);
    moveSolids(dt);
    // Think first, then move, so neither sprite reacts to the other's current step.
    const moves = inputs.map((input, hero) => input ?? brains[hero].think(s, hero, inputs[1 - hero] !== null));
    for (let i = 0; i < 2; i++) walk(s.heroes[i], moves[i], dt);
    meet();
    work(dt); ripples(dt); collect(); treasure();
    for (let i = 0; i < 2; i++) if (brains[i].lost) { brains[i].lost = false; rescue(s.heroes[i]); }
    if (s.phase === "play") advance();
    else if (--s.outro <= 0) {
      if (s.chapter < s.last) load(s.chapter + 1);
      else close(s.chapter === 2 ? "The valley glows again" : def.name + " is alight",
        plural(s.caught, "firefly").replace("flys", "flies") + ", " + plural(s.found, "memory").replace("ys", "ies") + ", " + (s.gold ? plural(s.gold, "golden relic") + ", " : "") + (s.stumbles ? plural(s.stumbles, "stumble") : "not one stumble"));
    }
    if (!s.finished) beckon();
    if (s.queue.length && s.tick > s.story.until - 40) say(s.queue.shift());
    if (!s.finished && s.tick >= limit) close("Lanterns at rest", "Dusk came first. " + s.beat + " of " + def.beats.length + " lanterns lit. They will wait for you.");
  }
  // Which hero each device's input drives. A missing partner is played by the companion.
  function route(a, b) {
    const out = [null, null];
    if (mode === "solo") {
      if (a && chord(a)) { s.active = 1 - s.active; emit("swap", { hero: s.active }); sound("chime"); }
      out[s.active] = a ?? null;
      return out;
    }
    out[swap] = a ?? null; out[1 - swap] = b ?? null;
    return out;
  }
  function chord(a) {
    if (a.pressed) s.edge[0] = s.tick;
    if (a.altPressed) s.edge[1] = s.tick;
    if (abs(s.edge[0] - s.edge[1]) > 5 || s.tick - max(s.edge[0], s.edge[1]) > 0) return false;
    s.edge[0] = s.edge[1] = -99;
    return true;
  }
  // The companion never leaves you stuck: after a long stall it floats to your side.
  function rescue(h) {
    const mate = s.heroes[1 - h.hero];
    if (mate.grounded && mate.ground) respawn(h, byId[mate.ground].raft ? mate.safe : { ...mate.safe });
  }

  function progress() {
    const beats = def.beats.length, one = min(1, s.beat / beats), span = s.last - first + 1;
    return min(1, (s.chapter - first + one) / span);
  }
  function hint() {
    if (s.phase !== "play") return "";
    if (s.tick > limit - 1800 && s.tick % 600 < 200) return "Dusk is close. " + Math.ceil((limit - s.tick) / 60) + " seconds of light left.";
    const beat = def.beats[s.beat], view = { on: id => dev[id].on, dev: id => dev[id], pip: s.heroes[0], lumi: s.heroes[1] };
    return beat.hint[beat.hintAt ? min(beat.hint.length - 1, beat.hintAt(view)) : 0] ?? "";
  }
  // Relays wait for their own beat, so nobody spends the finale's crystals early.
  s.beatOf = {};
  for (const c of chapters) c.beats.forEach((b, i) => { if (b.id === "heart") for (const d of c.devices) if (d.loop) s.beatOf[d.id] = i; });

  Object.assign(s, {
    reset, update, floorAt, hint, brains: () => brains,
    /** 8-way buttons for a slot, as a pad would send them. For bot shows and tests. */
    botPolicy(slot) {
      const hero = mode === "solo" ? s.active ^ slot : swap ^ slot;
      return brains[hero].buttons(s, hero);
    },
    status() {
      return { score: s.score, primary: s.caught + " / " + s.total, secondary: min(s.beat, def.beats.length) + " / " + def.beats.length, progress: progress(), hint: hint() };
    },
    inspect() {
      return {
        tick: s.tick, chapter: s.chapter, beat: s.beat, phase: s.phase === "play" ? 0 : s.phase === "outro" ? 1 : 2, score: s.score, caught: s.caught, stumbles: s.stumbles, found: s.found, relics: s.gold, springs: s.springs, call: s.call.id ? s.call.hero + 1 : 0,
        active: s.active, link: s.link.on ? 1 : 0, gap: s.link.gap ?? 0, pip: [s.heroes[0].x, s.heroes[0].y, s.heroes[0].z], lumi: [s.heroes[1].x, s.heroes[1].y, s.heroes[1].z],
      };
    },
    /** Every number that matters, for comparing two devices. */
    digest() {
      return JSON.stringify([s.tick, s.chapter, s.beat, s.phase, s.score, s.stumbles, s.active, s.story.id, s.link, s.rings, s.heroes, s.gold, s.relics.map(r => r.got), s.springs, s.call, solids.map(o => [o.x, o.y, o.z, o.t, o.on]), devices.map(d => [d.x, d.z, d.v, d.on, d.timer, d.tilt, d.state])]);
    },
  });
  reset();
  return s;
}
