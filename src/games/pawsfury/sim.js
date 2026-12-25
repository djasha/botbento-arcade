// Fixed ticks only. Never sample a renderer, a clock or the local network seat here.
import { styles, stages, pads, tiles, halfWidth as W, halfDepth as D, rushLock, rushRadius, rushSpeed, rushTicks, shockPeriod, tileRadius } from "./roster.js";

export const styleRanks = ["", "B", "A", "S", "SS!"];
const styleBonus = [0, 50, 125, 250, 500];
const grade = (hits) => hits >= 12 ? 4 : hits >= 8 ? 3 : hits >= 5 ? 2 : hits >= 2 ? 1 : 0;
function combo() {
  return { hits: 0, left: 0, rank: 0, best: 0, bonus: 0 };
}
const clamp = (x, n) => Math.max(-n, Math.min(x, n));
const length = (x, z) => Math.sqrt(x * x + z * z);
const dist = (a, b) => length(b.x - a.x, b.z - a.z);
const quantize = (x) => Math.round(x * 100000) / 100000;
const alive = (a) => a.hp > 0 && !a.respawn;
// Sideways or backward input turns Special into a dodge, whatever the meter says.
const evading = (a, x, z) => length(x, z) > 0.32 && x * a.dx + z * a.dz < 0.65 * length(x, z);
const cancels = new Set(["light", "aerial", "throw", "lift"]);
const timers = ["inv", "stun", "skill", "pad", "cooldown", "chain", "pose", "volley", "flash", "tired", "guard"];
function move(a, x, z, speed) {
  a.running = length(x, z) > 0.15;
  a.x = clamp(a.x + x * speed, W - 0.36);
  a.z = clamp(a.z + z * speed, D - 0.36);
}
// A shallow approach can skim a rail before it hits. Project the same
// clamped steps for the floor marker, using a scratch body owned by the view.
function rushStep(a) {
  const { x, z, rushSpeed } = a;
  move(a, a.dx, a.dz, rushSpeed);
  return length(a.x - x, a.z - z) < rushSpeed * 0.8;
}
// Triangle wave avoids platform-dependent transcendental functions in lockstep.
const deckTilt = (time) => (Math.abs(((time + 90) % 360) - 180) - 90) / 1200;
function drift(a) {
  a.x += a.vx;
  a.z += a.vz;
  a.vx = quantize(a.vx * 0.87);
  a.vz = quantize(a.vz * 0.87);
  if (a.kind === "tanuki" || a.anim === "roll" || (a.anim === "special" && !a.stun)) {
    a.x = clamp(a.x, W - 0.42);
    a.z = clamp(a.z, D - 0.42);
  }
}
export function predictRush(a, s, body, path) {
  body.kind = "tanuki";
  body.x = a.x;
  body.z = a.z;
  body.vx = a.vx;
  body.vz = a.vz;
  body.dx = a.dx;
  body.dz = a.dz;
  body.rushSpeed = a.rushSpeed;
  const wind = Math.ceil(a.wind);
  let count = 0;
  for (let tick = 1; tick <= wind + rushTicks; tick++) {
    drift(body);
    if (s.arena === "sky-galleon") body.x -= deckTilt(s.time + tick) * 0.2;
    body.x = quantize(body.x);
    body.z = quantize(body.z);
    if (tick < wind) continue;
    const stopped = tick > wind && rushStep(body);
    if (stopped || (tick - wind) % 4 === 0) {
      path[count++] = body.x;
      path[count++] = body.z;
    }
    if (stopped) break;
  }
  return count;
}
// Compact a list without replacing it, so a quiet tick leaves nothing to collect.
function retain(list, keep) {
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (keep(item)) list[n++] = item;
  }
  list.length = n;
}
function nearest(a, list) {
  let best,
    range = Infinity;
  for (const b of list)
    if (alive(b) && dist(a, b) < range) {
      range = dist(a, b);
      best = b;
    }
  return best;
}
function actor(id, kind, x, z, hp) {
  return {
    id,
    kind,
    x,
    z,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    dx: x < 0 ? 1 : -1,
    dz: 0,
    hp,
    max: hp,
    stocks: 3,
    fury: 0,
    streak: 0,
    chain: 0,
    cooldown: 0,
    inv: 0,
    stun: 0,
    skill: 0,
    anim: "",
    pose: 0,
    pad: 0,
    revive: 0,
    respawn: 0,
    carry: "",
    wind: 0,
    windup: 0,
    move: "",
    rush: 0,
    guard: 0,
    rally: 0,
    call: 0,
    lunge: 0,
    tired: 0,
    flash: 0,
    last: -1,
    volley: 0,
    buffer: 0,
    alt: 0,
    altX: 0,
    altZ: 0,
    held: false,
    altHeld: false,
    running: false,
  };
}

export function createSimulation({ seed = 1, options = {}, finish = () => {}, event = () => {} } = {}) {
  const versus = options.subMode === "versus";
  const solo = (options.coopMode ?? options.mode) === "solo" && options.mode !== "botvbot";
  const strikes = [],
    all = [],
    inputs = [];
  const arena = stages.find((a) => a.id === (options.stageId ?? options.stage ?? options.environment))?.id ?? stages[0].id;
  // Health, damage and speed scale up. Warnings get longer or shorter to match.
  const difficulty = { relaxed: 0.75, expert: 1.3 }[options.difficulty] ?? 1;
  const warning = { relaxed: 1.3, expert: 0.82 }[options.difficulty] ?? 1;
  const state = {};
  const emit = (type, a, extra = {}) => event({ type, x: a.x, z: a.z, y: a.y || 0, id: a.id, ...extra });
  const foes = (a) => (versus ? [state.players[1 - a.id]] : state.enemies);
  const charge = (a, n) => {
    const before = a.fury;
    a.fury = Math.min(100, before + n);
    if (before < 100 && a.fury === 100) emit("full", a);
  };
  const gain = (a, points) => {
    if (a && a.id < 2) state.points[a.id] += points;
  };
  const score = () => (versus ? Math.max(...state.points) : state.points[0] + state.points[1]);

  function connect(a) {
    if (solo && !versus && a.id === 1) return;
    const c = state.combos[versus ? a.id : 0];
    c.left = 48;
    c.rank = grade(++c.hits);
    c.best = Math.max(c.best, c.rank);
  }
  function awardStyle() {
    for (const [i, c] of state.combos.entries()) {
      c.bonus = styleBonus[c.best];
      if (!c.bonus) continue;
      gain(state.players[i], c.bonus);
      state.stylePoints += c.bonus;
      emit("style", state.players[i], { rank: c.best });
    }
  }
  function stockArena() {
    state.props = [
      [-4.4, 2.7],
      [4.4, -2.7],
      [0, -3.9],
      [0, 3.9],
    ].map(([x, z], i) => ({ x, z, kind: i === 3 ? "bomb" : arena === "sky-galleon" && i === 2 ? "chest" : "crate" }));
  }
  function spawn() {
    state.wave++;
    const boss = state.wave === 5;
    for (let i = 0; i < (boss ? 1 : state.wave + 2); i++) {
      const pos = [
        [0, -3],
        [6, -1],
        [-6, 1],
        [1, 3],
        [-3, -3],
        [4, 3],
      ][(i + state.offset) % 6];
      const mob = actor(
        state.next++,
        boss ? "tanuki" : "gear",
        boss ? 0 : pos[0],
        boss ? -2 : pos[1],
        Math.round((boss ? 1100 : 52 + state.wave * 14) * difficulty),
      );
      mob.cooldown = 40 + i * 5;
      state.enemies.push(mob);
    }
    if (state.wave > 1) {
      state.combos[0] = combo();
      stockArena();
      for (const a of state.players) if (alive(a)) a.hp = Math.min(a.max, a.hp + 23);
      emit(boss ? "boss" : "wave", state.enemies[0]);
    }
  }
  function reset() {
    strikes.length = 0;
    const picks = options.characters ?? [options.character, options.partner ?? options.opponent ?? options.character2];
    const players = ["bao", "shiba"].map((fallback, i) => {
      const kind = Object.hasOwn(styles, picks[i]) ? picks[i] : fallback;
      return actor(i, kind, i ? 2 : -2, 0, styles[kind].hp);
    });
    Object.assign(state, {
      arena,
      versus,
      players,
      wave: 0,
      tick: 0,
      time: 0,
      freeze: 0,
      combos: versus ? [combo(), combo()] : [combo()],
      stylePoints: 0,
      finisher: null,
      points: [0, 0],
      waveWait: 0,
      next: 2,
      offset: (seed >>> 0) % 6,
      volleys: 0,
      volleyNotice: 0,
      rally: 0,
      team: 0,
      enemies: [],
      shots: [],
      drops: [],
      winner: -1,
      ended: false,
      tilt: 0,
    });
    stockArena();
    if (!versus) spawn();
  }
  function end(winner, timeout = false) {
    if (versus) awardStyle();
    state.winner = winner;
    state.ended = true;
    if (winner >= 0) {
      if (versus) gain(state.players[winner], 500 * state.players[winner].stocks);
      else for (const a of state.players) gain(a, a.hp * 5);
    }
    finish({
      ...(versus ? { winner, scores: [...state.points] } : {}),
      score: score(),
      title: timeout && winner < 0 ? (versus ? "Draw" : "Time up") : versus
        ? winner < 0
          ? "Double KO"
          : "P" + (winner + 1) + " wins!"
        : winner >= 0
          ? "Mecha-Tanuki defeated!"
          : "Team knocked out",
      detail: versus
        ? state.players.map((a) => {
            const bonus = state.combos[a.id].bonus;
            return "P" + (a.id + 1) + " × " + a.stocks + (bonus ? " Style +" + bonus : "");
          }).join("  ·  ")
        : state.wave + " / 5 rounds · " + state.volleys + " team volleys" + (state.stylePoints ? " · Style +" + state.stylePoints : ""),
    });
  }
  function ko(b, source, ring = false) {
    b.hp = 0;
    b.carry = b.anim = b.move = "";
    b.vx = b.vz = b.y = b.vy = b.wind = b.rush = b.call = b.lunge = b.pose = b.cooldown = b.flash = 0;
    // A ring-out has no contact to hold on.
    if (!ring) state.freeze = Math.max(state.freeze, b.id < 2 || b.kind === "tanuki" ? 12 : 5);
    // The renderer stretches this impact. Replays still end on the original KO tick.
    const final = versus ? b.stocks === 1 : b.kind === "tanuki" || (b.id < 2 && !state.players.some(alive));
    if (final) state.finisher = { id: b.id, x: b.x, z: b.z, tick: state.tick };
    emit("ko", b, { ring, kind: b.kind, final });
    if (versus) {
      gain(state.players[1 - b.id], 350);
      if (--b.stocks > 0) b.respawn = 60;
    } else if (b.id < 2) {
      b.x = clamp(b.x, W - 1.2);
      b.z = clamp(b.z, D - 1.2);
    } else gain(source, 120);
  }
  function hit(a, b, damage, force, launch = 0) {
    if (!alive(b) || b.inv) return;
    const boss = b.kind === "tanuki";
    const volley = b.id >= 2 && a?.id < 2 && b.volley > 0 && b.last !== a.id;
    if (volley) {
      // Each unbroken swap is worth more, for both partners.
      b.rally = Math.min(4, b.rally + 1);
      state.volleys++;
      state.rally = b.rally;
      state.volleyNotice = 50;
      damage += 4 + 2 * b.rally;
      launch = Math.max(launch, 0.15);
      gain(a, 50 + 25 * b.rally);
      if (a.anim !== "ultimate" && a.anim !== "twin") charge(state.players[1 - a.id], 4);
      emit("volley", b, { owner: a.id, count: b.rally });
      if (boss && b.rally >= 3 && !b.guard) stagger(b, 54);
    } else if (!b.volley) b.rally = 0;
    if (a?.id < 2) {
      connect(a);
      b.last = a.id;
      b.volley = 40;
      gain(a, Math.min(damage, b.hp) * 5);
      if (a.anim !== "ultimate" && a.anim !== "twin") charge(a, volley ? 13 : 7);
    }
    const x = b.x - (a?.x ?? 0),
      z = b.z - (a?.z ?? -1);
    const d = length(x, z) || 1;
    // Worn-down fighters fly further. Duels lean on it, so the rim finishes a stock.
    const growth = versus ? 1 : 0.6;
    const impulse = force * (boss ? 0.12 : (1 + growth * (1 - Math.max(0, b.hp) / b.max)) * (b.kind === "mochi" ? 0.86 : 1));
    b.vx = (x / d) * impulse;
    b.vz = (z / d) * impulse;
    if (!boss) {
      b.stun = launch ? (versus ? Math.min(28, 14 + Math.round(impulse * 16)) : 16) : 8;
      b.vy = Math.max(b.vy, launch);
      b.wind = 0;
      b.move = "";
    }
    if (b.id < 2) {
      b.inv = versus ? 7 : 35;
      charge(b, Math.ceil(damage / 2));
    }
    b.hp -= damage;
    b.flash = 6;
    // Heavier blows hold the frame longer. A jab stays at three ticks.
    state.freeze = Math.max(state.freeze, force < 0.1 ? 3 : force < 0.25 ? 4 : force < 0.4 ? 6 : 9);
    emit("hit", b, { owner: a?.id, dx: x / d, dz: z / d, force, damage, volley });
    if (b.hp <= 0) ko(b, a);
  }
  function stagger(b, ticks) {
    b.stun = ticks;
    b.guard = 420;
    b.wind = b.rush = b.pose = 0;
    b.move = b.anim = "";
    emit("stagger", b);
  }
  function loot(p) {
    if (p.kind !== "bomb")
      state.drops.push({
        x: p.x,
        z: p.z,
        life: 540,
        kind: p.kind === "chest" || (state.next++ + state.offset) % 2 ? "star" : "dumpling",
      });
    emit("break", p, { kind: p.kind });
  }
  // Resolve both players' moves before either is stunned by the other.
  function strike(...move) {
    if (versus) strikes.push(move);
    else resolveStrike(...move);
  }
  function resolveStrike(a, radius, damage, force, launch, sweep = false) {
    const inside = (b) =>
      dist(a, b) < radius + (b.kind === "tanuki" ? 1 : 0) && (sweep || (b.x - a.x) * a.dx + (b.z - a.z) * a.dz >= -0.45);
    for (const b of foes(a)) if (inside(b)) hit(a, b, damage, force, launch);
    retain(state.props, (p) => {
      if (!inside(p)) return true;
      loot(p);
      if (p.kind === "bomb") for (const b of foes(a)) if (dist(p, b) < 3) hit(a, b, 22, 0.35, 0.18);
      return false;
    });
  }
  function shoot(a, kind, skew = 0) {
    state.shots.push({
      x: a.x,
      z: a.z,
      owner: a.id,
      kind,
      life: 37,
      vx: (a.dx - skew * a.dz) * 0.31,
      vz: (a.dz + skew * a.dx) * 0.31,
    });
  }
  function pose(a, anim, ticks) {
    a.anim = anim;
    a.pose = a.cooldown = ticks;
    emit(anim, a, { dx: a.dx, dz: a.dz, kind: a.kind, streak: a.streak });
  }
  function light(a, fresh, foe) {
    const s = styles[a.kind];
    if (a.carry) {
      if (fresh) {
        shoot(a, a.carry);
        a.carry = "";
        pose(a, "throw", 16);
      }
      return;
    }
    // A rival within reach always comes before a crate underfoot.
    const near = foe && dist(a, foe) < s.reach;
    const grab = fresh && !near ? state.props.findIndex((p) => p.kind !== "chest" && dist(a, p) < 1.37) : -1;
    if (grab >= 0) {
      a.carry = state.props.splice(grab, 1)[0].kind;
      pose(a, "lift", 10);
      return;
    }
    a.streak = a.chain ? (a.streak % 3) + 1 : 1;
    a.chain = 43;
    const heavy = a.streak === 3,
      air = a.y > 0.18;
    if (foe && dist(a, foe) < s.reach + 0.9) a.lunge = 5;
    pose(a, air ? "aerial" : "light", heavy ? 24 : 14);
    strike(
      a,
      s.reach + (air ? 0.6 : 0),
      s.power * (heavy ? 2 : 1) + (air ? 5 : 0),
      heavy ? 0.31 : 0.052,
      heavy ? 0.22 : 0,
      heavy || air || a.kind === "kitsune",
    );
  }
  function special(a, x, z) {
    if (evading(a, x, z)) {
      pose(a, "roll", 20);
      const speed = 0.33 / Math.max(1, length(x, z));
      a.vx = x * speed;
      a.vz = z * speed;
      // Back-to-back rolls leave a gap to punish.
      a.inv = Math.max(a.inv, a.tired ? 8 : 17);
      a.tired = 46;
      a.lunge = 0;
    } else if (a.fury === 100) {
      a.fury = 0;
      a.inv = 44;
      pose(a, "ultimate", 35);
      strike(a, 5.6, 64, 0.55, 0.27, true);
    } else if (!a.skill) {
      a.skill = 78;
      a.inv = 15;
      pose(a, "special", 26);
      if (a.kind === "kitsune") {
        for (const skew of [-0.3, 0, 0.3]) shoot(a, "fire", skew);
        a.vy = 0.21;
      } else if (a.kind === "shiba") {
        a.vx = 0.26 * a.dx;
        a.vz = 0.26 * a.dz;
        shoot(a, "disc");
        strike(a, 3, 18, 0.19, 0.23);
      } else if (a.kind === "mochi") {
        a.vy = 0.2;
        strike(a, 3.65, 34, 0.4, 0.2, true);
      } else strike(a, 3.85, 28, 0.28, 0.17, true);
    }
  }
  function botPolicy(slot = 1) {
    const a = state.players[slot],
      friend = state.players[1 - slot];
    if (!alive(a)) return {};
    const rescue = !versus && !alive(friend);
    const target = rescue ? friend : nearest(a, foes(a));
    if (!target) return {};
    const d = dist(a, target) || 0.001;
    const x = (target.x - a.x) / d,
      z = (target.z - a.z) / d;
    const approach = d > (rescue ? 0.65 : 1.47);
    if (rescue) return { x: approach ? x : 0, y: approach ? -z : 0 };
    // Step out of a charge lane instead of backing down it.
    if (target.rush || (target.move === "rush" && target.wind < 16)) {
      const side = a.x * target.dz - a.z * target.dx > 0 ? -1 : 1;
      return { x: side * target.dz, y: side * target.dx, altPressed: target.rush > 0 && d < 2.6 && !a.cooldown };
    }
    // Difficulty sets how often a solo rival commits, and whether it reads heavy swings.
    const cpu = versus && solo && slot === 1;
    const swing = cpu && options.difficulty === "expert" && target.chain && target.streak === 2 && target.cooldown < 4 && d < 2.5;
    const danger = (target.wind > 0 && target.wind < 9 && d < 3.6) || (swing && !a.tired);
    const rest = !cpu || options.difficulty === "expert" ? 0 : options.difficulty === "relaxed" ? 32 : 13;
    const ready = !a.cooldown && !a.stun && state.time % 48 >= rest;
    const team = !versus && friend.fury === 100 && a.fury === 100 && alive(friend);
    const cast =
      ready && (!team || friend.call || slot === 0) && (a.fury === 100 ? d < 4.8 : !a.skill && d < (a.kind === "kitsune" ? 6 : 3.2));
    return {
      x: danger && !cast ? -x : approach ? x : 0,
      y: danger && !cast ? z : approach ? -z : 0,
      pressed: ready && (a.carry !== "" || d < styles[a.kind].reach) && !cast,
      altPressed: !!cast || (ready && danger),
    };
  }
  function act(a, input) {
    if (!alive(a) || a.stun) return;
    const b = nearest(a, foes(a));
    if (a.lunge && a.lunge-- && b && dist(a, b) > 1.3) move(a, a.dx, a.dz, 0.075);
    if (b && dist(a, b) > 0.01 && a.pose < 10) {
      const d = dist(a, b);
      a.dx = quantize((b.x - a.x) / d);
      a.dz = quantize((b.z - a.z) / d);
    }
    const x = input.x || 0,
      z = -input.y || 0;
    const speed = styles[a.kind].speed / Math.max(1, length(x, z));
    move(a, x, z, speed * (a.carry ? 0.68 : a.anim === "light" ? 0.7 : 1));
    // Recovery cancels into a dodge as soon as the blow has landed.
    const slip = a.alt && evading(a, a.altX, a.altZ) && cancels.has(a.anim) && a.cooldown < (a.streak === 3 ? 20 : 11);
    if (a.cooldown && !slip) {
      if (a.call > 1) a.call--;
      return;
    }
    if (a.alt) {
      a.alt = a.call = 0;
      special(a, a.altX, a.altZ);
    } else if (a.call) {
      // No answer from the partner, so spend this meter alone.
      if (!--a.call) special(a, 0, 0);
    } else if (a.buffer || input.action) {
      light(a, a.buffer > 0, b);
      a.buffer = 0;
    }
  }
  // The first Special of a full pair waits half a second for the second.
  function twin(first, second) {
    const team = state.players;
    if (versus || !team.every((a) => alive(a) && a.fury === 100)) {
      for (const a of team)
        if (a.call) {
          a.call = 0;
          if (a.fury === 100) { a.alt = 10; a.altX = a.altZ = 0; }
        }
      return;
    }
    for (const a of team) {
      if (!a.alt || a.call || (!team[1 - a.id].call && evading(a, a.altX, a.altZ))) continue;
      a.alt = 0;
      a.call = 30;
      if (!team[1 - a.id].call) emit("call", a);
    }
    if (second == null && team[0].call) team[1].call = 30;
    if (first == null && team[1].call) team[0].call = 30;
    if (!team[0].call || !team[1].call) return;
    state.team = 64;
    for (const a of team) {
      a.fury = a.alt = a.call = a.stun = 0;
      a.inv = 75;
      pose(a, "twin", 44);
    }
    strike(team[0], 22, 175, 0.48, 0.35, true);
  }
  function enemy(a) {
    if (!alive(a) || a.stun) return;
    const b = nearest(a, state.players);
    if (!b) return;
    const boss = a.kind === "tanuki",
      d = dist(a, b) || 0.001;
    const radius = boss ? 3.45 : 1.85;
    if (a.rush) {
      a.rush--;
      const stopped = rushStep(a);
      for (const p of state.players)
        if (dist(a, p) < rushRadius && p.y < 1.1) hit(a, p, Math.round(18 * difficulty), 0.24, 0.18);
      // Bait it into the rail for a long opening.
      if (stopped) stagger(a, 70);
      else if (!a.rush) a.cooldown = 46;
      return;
    }
    if (a.wind) {
      if (a.move && a.wind > rushLock) {
        a.dx = quantize((b.x - a.x) / d);
        a.dz = quantize((b.z - a.z) / d);
      }
      if (!--a.wind) {
        if (a.move) {
          a.move = "";
          a.rush = rushTicks;
          pose(a, "rush", rushTicks);
          return;
        }
        pose(a, "pound", boss ? 38 : 52);
        for (const p of state.players)
          if (dist(a, p) < radius && p.y < 1.1) hit(a, p, Math.round((boss ? 23 : 10) * difficulty), boss ? 0.37 : 0.19, 0.14);
      }
      return;
    }
    a.dx = quantize((b.x - a.x) / d);
    a.dz = quantize((b.z - a.z) / d);
    // Below 60% health the boss adds a charge from range.
    const charging = boss && a.hp < a.max * 0.6 && !a.skill && d > 2.5;
    if (!a.cooldown && (charging || d < radius - 0.48)) {
      a.move = charging ? "rush" : "";
      if (charging) {
        a.skill = 260;
        a.rushSpeed = rushSpeed(difficulty);
      }
      a.wind = a.windup = Math.round((charging ? 44 : boss ? 34 : 20) * warning);
      emit("windup", a, { kind: a.kind, move: a.move });
    } else if (d > radius - 0.7) move(a, a.dx, a.dz, (boss ? 0.068 : 0.036 + 0.004 * state.wave) * difficulty);
  }
  function physics(a) {
    a.running = false;
    if (a.respawn && !--a.respawn) {
      const stocks = a.stocks;
      Object.assign(a, actor(a.id, a.kind, a.id ? 2 : -2, 0, a.max), { stocks, inv: 75, y: 3 });
      emit("respawn", a);
    }
    if (!alive(a)) return;
    for (const k of timers) if (a[k]) a[k]--;
    if (!a.pose) a.anim = "";
    drift(a);
    a.y = Math.max(0, quantize(a.y + a.vy));
    a.vy = a.y ? quantize(a.vy - 0.021) : 0;
    if (Math.abs(a.x) > W || Math.abs(a.z) > D) {
      ko(a, state.players[a.last], true);
      return;
    }
    if (arena === "sky-galleon" && !a.y) a.x = clamp(a.x - state.tilt * 0.2, W);
    if (
      arena === "neon-dojo" &&
      state.time % shockPeriod === 0 &&
      a.y < 0.3 &&
      tiles.some(([x, z]) => Math.abs(a.x - x) < tileRadius && Math.abs(a.z - z) < tileRadius)
    )
      hit(null, a, 14, 0.21, 0.19);
    if (!a.pad && !a.y && a.kind !== "tanuki")
      for (const [x, z] of pads) {
        if (length(a.x - x, a.z - z) > 0.98) continue;
        a.pad = 65;
        a.vy = arena === "tea-pagoda" ? 0.32 : 0.2;
        a.vx = -Math.sign(x) * (arena === "sky-galleon" ? 0.64 : 0.32);
        a.vz = -Math.sign(z) * 0.18;
        emit("bounce", a);
      }
    a.x = quantize(a.x);
    a.z = quantize(a.z);
  }
  function objects() {
    retain(state.shots, (p) => {
      p.x = quantize(p.x + p.vx);
      p.z = quantize(p.z + p.vz);
      const a = state.players[p.owner],
        list = foes(a);
      const b = nearest(p, list),
        bomb = p.kind === "bomb",
        crate = p.kind === "crate";
      if (--p.life && Math.abs(p.x) < W && Math.abs(p.z) < D && (!b || dist(p, b) > (b.kind === "tanuki" ? 1.6 : 0.86)))
        return true;
      if (bomb || crate) loot(p);
      else emit("spark", p);
      for (const target of list) if (dist(target, p) < (bomb ? 3.4 : 1.7)) hit(a, target, bomb ? 38 : crate ? 24 : 14, 0.23, 0.15);
      return false;
    });
    for (const a of state.players)
      if (alive(a)) {
        retain(state.props, (p) => {
          if (p.kind !== "chest" || dist(a, p) > 1.15) return true;
          loot(p);
          return false;
        });
        retain(state.drops, (p) => {
          if (p.life > 528 || dist(a, p) > 1.15) return true;
          if (p.kind === "star") charge(a, 45);
          else a.hp = Math.min(a.max, a.hp + 32);
          emit("eat", a, { kind: p.kind });
          return false;
        });
      }
    retain(state.drops, (p) => --p.life > 0);
  }
  function resolve() {
    const team = state.players;
    if (versus) {
      if (team.some((a) => !a.stocks)) end(team.findIndex((a) => a.stocks));
      else if (state.time % 720 === 0) stockArena();
      return;
    }
    if (!team.some(alive)) return end(-1);
    for (const a of team)
      if (!alive(a)) {
        const other = team[1 - a.id];
        a.revive = dist(a, other) < 1.95 ? a.revive + 1 : 0;
        if (a.revive >= 60) {
          a.hp = Math.ceil(a.max * 0.55);
          a.inv = 115;
          a.revive = a.stun = 0;
          gain(other, 200);
          charge(a, 25);
          charge(other, 25);
          emit("revive", a, { owner: other.id });
          // The clap clears some room to breathe.
          for (const foe of state.enemies) if (alive(foe) && dist(foe, a) < 3.2) hit(other, foe, 8, 0.3, 0.14);
        }
      }
    retain(state.enemies, alive);
    if (!state.enemies.length) {
      if (!state.waveWait) {
        awardStyle();
        gain(team[0], 300);
        if (state.wave === 5) return end(0);
        state.waveWait = 112;
      } else if (!--state.waveWait) spawn();
    }
  }
  function update(dt, first, second) {
    if (state.ended) return;
    state.tick++;
    // End inside the solo replay budget or the final synchronized room tick.
    if (state.tick >= (solo ? 14400 : 18000)) {
      const [a, b] = state.players;
      const lead = a.stocks - b.stocks || a.hp - b.hp || state.points[0] - state.points[1];
      return end(versus && lead ? (lead > 0 ? 0 : 1) : -1, true);
    }
    const team = state.players;
    if (solo) second = undefined;
    inputs[0] = first ?? botPolicy(0);
    inputs[1] = second ?? botPolicy(1);
    for (const a of team) {
      const i = inputs[a.id];
      if (i.pressed || (i.action && !a.held)) a.buffer = 14;
      // Store the stick with the tap. Releasing during hitstop or recovery
      // must not spend Fury instead of rolling away.
      if (i.altPressed || (i.alt && !a.altHeld)) {
        a.alt = 10;
        a.altX = i.x || 0;
        a.altZ = -i.y || 0;
      }
      a.held = !!i.action;
      a.altHeld = !!i.alt;
    }
    if (state.freeze) {
      state.freeze--;
      return;
    }
    state.time++;
    for (const c of state.combos) if (c.left && !--c.left) c.hits = c.rank = 0;
    if (state.team) state.team--;
    if (state.volleyNotice) state.volleyNotice--;
    if (arena === "sky-galleon") state.tilt = deckTilt(state.time);
    all.length = 0;
    for (const a of team) all.push(a);
    for (const a of state.enemies) all.push(a);
    for (const a of all) physics(a);
    twin(first, second);
    for (const a of team) {
      act(a, inputs[a.id]);
      if (a.buffer) a.buffer--;
      if (a.alt) a.alt--;
    }
    for (const move of strikes) resolveStrike(...move);
    strikes.length = 0;
    for (const a of state.enemies) enemy(a);
    // Separate fighters, keeping downed allies reachable.
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i],
          b = all[j],
          d = dist(a, b);
        const gap = b.kind === "tanuki" ? 1.59 : 0.98;
        if (d >= gap || !alive(a) || !alive(b) || Math.abs(a.y - b.y) > 1) continue;
        const k = (gap - d) * 0.5,
          x = d ? (b.x - a.x) / d : 1,
          z = d ? (b.z - a.z) / d : 0;
        a.x = clamp(a.x - x * k, W);
        a.z = clamp(a.z - z * k, D);
        b.x = clamp(b.x + x * k, W);
        b.z = clamp(b.z + z * k, D);
      }
    objects();
    resolve();
  }
  function hint(local) {
    const [a, b] = state.players,
      partner = state.players[1 - local.id],
      boss = state.wave === 5 ? state.enemies[0] : undefined;
    if (boss?.wind && boss.move) return "Charge! Step aside";
    if (!versus && !(alive(a) && alive(b))) return alive(local) ? "Stay close for a high-five!" : "Partner on the way!";
    if (state.team) return "Twin Dragon!";
    if (partner.call) return "Partner is ready · Special now!";
    if (local.call) return "Calling your partner…";
    if (boss?.wind) return "Slam! Back off";
    if (boss?.stun) return "Stunned! Pile on";
    if (local.carry) return "Strike again to throw";
    if (!versus && a.fury === 100 && b.fury === 100) return "Twin Dragon · Special together!";
    if (local.fury === 100) return "Full Fury · Special!";
    if (state.waveWait && state.combos[0].bonus) return "Style bonus +" + state.combos[0].bonus;
    if (local.anim === "special") return styles[local.kind].skill;
    if (state.time < 260) return "Hold Strike to combo · Special while backing off to dodge";
    return "";
  }
  function status() {
    const [a, b] = state.players;
    const local = state.players[options.localSlot === 1 ? 1 : 0];
    return {
      score: score(),
      primary: versus ? a.stocks + " : " + b.stocks : state.wave === 5 ? "Boss" : state.wave + " / 4",
      secondary: a.fury + "% · " + b.fury + "%",
      progress: state.ended ? 1 : Math.max(state.tick / 18000, versus
        ? (3 - Math.min(a.stocks, b.stocks)) / 3
        : (state.wave -
            1 +
            (state.wave === 5 ? 1 - (state.enemies[0]?.hp ?? 0) / Math.round(1100 * difficulty) : state.waveWait ? 1 : 0)) /
          5),
      hint: hint(local),
    };
  }
  reset();
  return { state, reset, update, status, botPolicy, inspect: () => structuredClone(state) };
}
