// Deterministic 60 Hz 2.5D martial-arts duel simulation.
// Independent of rendering, fighter visuals, and wall-clock time so replays and
// Worker leaderboard submissions verify identically across machines.

export const ARENA_HALF = 5.2;
export const START_DIST = 2.05;
export const MAX_HP = 100;
export const MAX_METER = 100;
export const WINS_NEEDED = 2;
export const INTRO_TICKS = 26;
export const ROUND_TICKS = 45 * 60;
export const KO_TICKS = 44;
const MAX_MATCH_TICKS = 3 * (INTRO_TICKS + ROUND_TICKS + KO_TICKS);

const GRAVITY = -34;
const JUMP_VY = 13.6;
const WALK_FWD = 4.95;
const WALK_BACK = 3.85;
const BODY_RADIUS = 0.56;
const DOUBLE_TAP_WINDOW = 13;

export const MOVES = {
  jab1: { startup: 4, active: 3, recovery: 8, dmg: 7, chip: 1, hitstun: 14, blockstun: 8, push: 0.48, launch: 0, range: 1.38, hit: "mid", meter: 8, stop: 3, lunge: 0.14 },
  jab2: { startup: 5, active: 3, recovery: 10, dmg: 9, chip: 1, hitstun: 16, blockstun: 9, push: 0.68, launch: 0, range: 1.50, hit: "mid", meter: 10, stop: 4, lunge: 0.22 },
  jab3: { startup: 7, active: 4, recovery: 14, dmg: 13, chip: 2, hitstun: 24, blockstun: 12, push: 1.35, launch: 4.4, range: 1.66, hit: "mid", meter: 14, stop: 6, lunge: 0.32 },
  sweep: { startup: 6, active: 4, recovery: 16, dmg: 11, chip: 1, hitstun: 28, blockstun: 12, push: 1.05, launch: 3.1, range: 1.72, hit: "low", meter: 12, stop: 5, lunge: 0.18 },
  airKick: { startup: 5, active: 10, recovery: 10, dmg: 11, chip: 1, hitstun: 18, blockstun: 10, push: 0.85, launch: 0, range: 1.55, hit: "high", meter: 11, stop: 5, lunge: 0 },
  heavy: { startup: 9, active: 5, recovery: 17, dmg: 16, chip: 3, hitstun: 24, blockstun: 13, push: 1.55, launch: 3.4, range: 1.78, hit: "mid", meter: 16, stop: 6, lunge: 0.28 },
  special: { startup: 11, active: 4, recovery: 20, dmg: 13, chip: 2, hitstun: 20, blockstun: 11, push: 1.05, launch: 0, range: 0, hit: "mid", meter: 12, stop: 5, lunge: 0.10, proj: true },
  upper: { startup: 5, active: 7, recovery: 23, dmg: 18, chip: 3, hitstun: 30, blockstun: 14, push: 1.25, launch: 8.4, range: 1.50, hit: "mid", meter: 17, stop: 6, lunge: 0.30, invuln: 8, rise: 10.2 },
  grab: { startup: 6, active: 3, recovery: 17, dmg: 14, chip: 0, hitstun: 32, blockstun: 0, push: 1.85, launch: 5.4, range: 1.12, hit: "throw", meter: 12, stop: 6, lunge: 0.16 },
  super: { startup: 7, active: 9, recovery: 20, dmg: 30, chip: 6, hitstun: 36, blockstun: 16, push: 2.35, launch: 7.4, range: 2.95, hit: "mid", meter: 0, stop: 6, lunge: 1.15, invuln: 12, cost: MAX_METER },
};

const AI_TUNING = {
  relaxed: { think: 16, block: 0.12, antiAir: 0.08, special: 0.10, attack: 0.56, superUse: 0.20, approach: 0.78 },
  standard: { think: 10, block: 0.30, antiAir: 0.26, special: 0.22, attack: 0.68, superUse: 0.55, approach: 0.84 },
  expert: { think: 5, block: 0.54, antiAir: 0.52, special: 0.34, attack: 0.78, superUse: 0.88, approach: 0.90 },
};

function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeFighter(slot, x, facing) {
  return {
    slot,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing,
    hp: MAX_HP,
    meter: 20,
    state: "idle",
    move: null,
    frame: 0,
    timer: 0,
    hitDone: false,
    connected: false,
    crouching: false,
    invuln: 0,
    flash: 0,
    combo: 0,
    maxCombo: 0,
    lastX: 0,
    tapDir: 0,
    tapAge: 99,
    command: null,
    expires: 0,
  };
}

export function createDuel({ seed = 721, difficulty = "standard", mode = "solo", localSlot = 0, fighters = null, finish = () => {}, sound = () => {} } = {}) {
  const level = AI_TUNING[difficulty] ? difficulty : "standard";
  const ai = AI_TUNING[level];
  const mySlot = localSlot === 1 ? 1 : 0;
  const fighterMeta = Array.isArray(fighters) && fighters.length === 2 ? fighters : null;
  let rng = makeRng(seed ^ (level === "expert" ? 0x51a3 : level === "relaxed" ? 0x19f1 : 0));
  let state;

  function blankStats() {
    return { hits: 0, blocks: 0, counters: 0, supers: 0, perfects: 0, maxCombo: 0, ko: 0 };
  }

  function resetRound(round, wins0, wins1, scores, progress, tick, slotStats) {
    state = {
      tick,
      round,
      mode,
      localSlot: mySlot,
      phase: "intro",
      phaseTick: INTRO_TICKS,
      roundTick: ROUND_TICKS,
      hitstop: 0,
      shake: 0,
      superFlash: 0,
      superOwner: -1,
      wins: [wins0, wins1],
      scores: [scores[0], scores[1]],
      score: scores[mySlot],
      progress,
      finished: false,
      result: null,
      hint: `ROUND ${round}`,
      hintTick: INTRO_TICKS + 24,
      fighters: [makeFighter(0, -START_DIST, 1), makeFighter(1, START_DIST, -1)],
      projectiles: [],
      events: [],
      aiMove: { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false },
      aiMove0: { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false },
      slotStats,
      stats: slotStats[mySlot],
    };
  }

  function reset() {
    rng = makeRng(seed ^ (level === "expert" ? 0x51a3 : level === "relaxed" ? 0x19f1 : 0));
    resetRound(1, 0, 0, [0, 0], 0, 0, [blankStats(), blankStats()]);
  }
  reset();

  function callout(text, ticks = 40) {
    state.hint = text;
    state.hintTick = ticks;
  }

  function pushEvent(type, x, y, owner, extra = 0) {
    state.events.push({ type, x, y, owner, extra, tick: state.tick });
    if (state.events.length > 24) state.events.shift();
  }

  function startMove(f, name) {
    const m = MOVES[name];
    if (!m) return false;
    if (m.cost && f.meter < m.cost) return false;
    if (m.cost) f.meter -= m.cost;
    f.command = null;
    f.state = "attack";
    f.move = name;
    f.frame = 0;
    f.hitDone = false;
    f.connected = false;
    f.crouching = name === "sweep";
    f.invuln = Math.max(f.invuln, m.invuln ?? 0);
    if (m.rise) f.vy = m.rise;
    if (m.lunge) f.vx = f.facing * m.lunge * 18;
    if (name === "super") {
      state.superFlash = 18;
      state.superOwner = f.slot;
      state.hitstop = Math.max(state.hitstop, 6);
      const superTitle = fighterMeta?.[f.slot]?.superName ? `${fighterMeta[f.slot].superName.toUpperCase()}!` : "EX SUPER!";
      if (f.slot === mySlot) callout(superTitle, 44);
      else if (mode !== "solo") callout(`P${f.slot + 1} · ${superTitle}`, 44);
      pushEvent("super", f.x, f.y + 1.1, f.slot);
      sound("boost");
    } else if (name === "special" || name === "upper") {
      if (name === "special" && f.slot === mySlot && fighterMeta?.[f.slot]?.specialName) {
        callout(`${fighterMeta[f.slot].specialName.toUpperCase()}!`, 24);
      }
      if (name === "upper") pushEvent("upper", f.x, f.y + 0.1, f.slot);
      sound("boost");
    }
    return true;
  }

  function applyHit(attacker, defender, m, moveName, isProj, hitX, hitY) {
    const holdingBack =
      defender.state === "idle" || defender.state === "walk" || defender.state === "crouch"
        ? defender.lastX === -defender.facing
        : defender.state === "blockstun";
    const canBlock =
      holdingBack &&
      defender.y <= 0.01 &&
      m.hit !== "throw" &&
      !(m.hit === "low" && !defender.crouching) &&
      !(m.hit === "high" && defender.crouching);

    const counter = !canBlock && defender.state === "attack" && defender.move && defender.frame < MOVES[defender.move].startup;
    attacker.connected = true;
    attacker.meter = Math.min(MAX_METER, attacker.meter + Math.round((canBlock ? m.meter * 0.45 : m.meter)));
    defender.meter = Math.min(MAX_METER, defender.meter + (canBlock ? 6 : 9));

    if (canBlock) {
      const chip = m.chip;
      const lethalChip = moveName === "super";
      defender.hp = Math.max(lethalChip ? 0 : Math.min(1, defender.hp), defender.hp - chip);
      defender.state = "blockstun";
      defender.move = null;
      defender.timer = m.blockstun;
      defender.vx = -defender.facing * m.push * 6.5;
      state.hitstop = Math.max(state.hitstop, Math.max(2, m.stop - 2));
      state.shake = Math.max(state.shake, 0.08);
      state.scores[defender.slot] += 40;
      state.slotStats[defender.slot].blocks++;
      state.score = state.scores[mySlot];
      if (defender.slot === mySlot) {
        callout("BLOCKED", 22);
      }
      pushEvent("block", hitX, hitY, attacker.slot);
      sound("land");
      return;
    }

    const comboCount = defender.state === "hitstun" || defender.state === "knockdown" ? attacker.combo + 1 : 1;
    attacker.combo = comboCount;
    if (comboCount > attacker.maxCombo) attacker.maxCombo = comboCount;
    const scale = Math.max(0.45, 1 - (comboCount - 1) * 0.14);
    const raw = m.dmg * (counter ? 1.2 : 1) * scale;
    const dmg = Math.max(1, Math.round(raw));
    defender.hp = Math.max(0, defender.hp - dmg);
    defender.move = null;
    defender.flash = 8;
    const knockdown = defender.hp === 0 || m.launch >= 2.8 || moveName === "sweep" || moveName === "grab";
    defender.state = defender.hp === 0 ? "ko" : knockdown ? "knockdown" : "hitstun";
    defender.timer = knockdown ? Math.max(30, m.hitstun) : m.hitstun + (counter ? 4 : 0);
    defender.vx = -defender.facing * m.push * 8.2;
    if (m.launch > 0) defender.vy = Math.max(defender.vy, m.launch);
    else if (defender.hp === 0) defender.vy = 5.6;
    if (knockdown) defender.invuln = 0;

    state.hitstop = Math.max(state.hitstop, m.stop);
    state.shake = Math.max(state.shake, moveName === "super" ? 0.36 : 0.12 + dmg * 0.008);
    const aStats = state.slotStats[attacker.slot];
    const mult = 1 + 0.15 * Math.min(comboCount - 1, 6);
    state.scores[attacker.slot] += Math.round(dmg * 15 * mult);
    aStats.hits++;
    if (comboCount > aStats.maxCombo) aStats.maxCombo = comboCount;
    if (counter) {
      state.scores[attacker.slot] += 80;
      aStats.counters++;
    } else if (moveName === "super") {
      state.scores[attacker.slot] += 220;
      aStats.supers++;
    }
    state.score = state.scores[mySlot];

    if (attacker.slot === mySlot) {
      if (counter) callout("COUNTER!", 28);
      else if (moveName === "grab") callout("THROW!", 26);
      else if (comboCount >= 2) callout(`${comboCount} HIT COMBO!`, 30);
    } else if (mode !== "solo" && comboCount >= 2) {
      callout(`P${attacker.slot + 1} ${comboCount} HIT COMBO!`, 30);
    } else if (defender.slot === mySlot && !isProj && moveName === "grab") {
      callout("THROWN!", 26);
    }
    pushEvent(moveName === "super" ? "superhit" : "hit", hitX, hitY, attacker.slot, dmg);
    sound("hit");
  }

  // Capture edges even during impact freeze. Store the resolved direction so
  // releasing the stick (or crossing sides) cannot change a queued move.
  function bufferCommand(f, input) {
    const x = input.x || 0;
    if (state.tick > f.expires) f.command = null;
    f.tapAge = Math.min(99, f.tapAge + 1);

    // Track double-tap dash edge.
    let dashed = 0;
    if (x !== 0 && f.lastX !== x) {
      if (f.tapDir === x && f.tapAge <= DOUBLE_TAP_WINDOW) {
        dashed = x;
        f.tapAge = 99;
      } else {
        f.tapDir = x;
        f.tapAge = 0;
      }
    }
    f.lastX = x;

    if (input.altPressed) {
      f.command = input.y === -1 && f.meter >= MAX_METER ? "super"
        : input.y === 1 ? "upper" : x === f.facing ? "special" : "heavy";
    } else if (dashed) f.command = dashed;
    else return;
    f.expires = state.tick + 6;
  }

  function stepFighter(f, other, input, dt) {
    const x = input.x || 0, y = input.y || 0;
    const pressed = Boolean(input.pressed);
    if (f.invuln > 0) f.invuln--;
    if (f.flash > 0) f.flash--;
    if (state.phase === "fight") bufferCommand(f, input);
    const dashed = typeof f.command === "number" ? f.command : 0;
    const attack = typeof f.command === "string" ? f.command : null;

    const grounded = f.y <= 0.001;
    const forward = x === f.facing;
    const dist = Math.abs(other.x - f.x);

    // Face opponent whenever neutral and grounded.
    if (grounded && (f.state === "idle" || f.state === "walk" || f.state === "crouch")) {
      if (other.x !== f.x) f.facing = other.x > f.x ? 1 : -1;
    }

    if (f.state === "hitstun" || f.state === "blockstun" || f.state === "knockdown") {
      f.timer--;
      if (f.timer <= 0 && grounded) {
        if (f.state === "knockdown") f.invuln = 10;
        f.state = "idle";
        f.crouching = false;
        other.combo = 0;
      }
    } else if (f.state === "dash") {
      f.timer--;
      if (f.timer <= 0) {
        f.state = grounded ? "idle" : "jump";
        f.vx *= 0.45;
      }
    } else if (f.state === "attack") {
      f.frame++;
      // Target-combo and special cancel windows on connect.
      if (f.connected && grounded) {
        if (f.move === "jab1" && pressed) { startMove(f, "jab2"); }
        else if (f.move === "jab2" && pressed) { startMove(f, "jab3"); }
        else if ((f.move === "jab1" || f.move === "jab2") && attack) startMove(f, attack);
      }
      const cur = MOVES[f.move];
      if (cur && f.frame === cur.startup && cur.proj) {
        const activeOwn = state.projectiles.filter((p) => p.owner === f.slot).length;
        if (activeOwn < 1) {
          state.projectiles.push({
            owner: f.slot,
            x: f.x + f.facing * 0.9,
            y: 1.05,
            vx: f.facing * 10.6,
            life: 62,
            move: "special",
          });
          pushEvent("wave", f.x + f.facing * 0.9, 1.05, f.slot);
        }
      }
      if (cur && !cur.proj && !f.hitDone && f.frame >= cur.startup && f.frame < cur.startup + cur.active) {
        const facingTarget = Math.sign(other.x - f.x) === f.facing || dist < 0.35;
        const dy = Math.abs((f.y + 0.95) - (other.y + 0.95));
        const yReach = cur.hit === "low" ? 0.65 : cur.hit === "throw" ? 0.85 : 1.55;
        if (facingTarget && dist <= cur.range && dy <= yReach && other.invuln === 0 && other.state !== "ko") {
          f.hitDone = true;
          applyHit(f, other, cur, f.move, false, (f.x + other.x) * 0.5, Math.min(f.y, other.y) + (cur.hit === "low" ? 0.35 : 1.05));
        }
      }
      if (cur && f.frame >= cur.startup + cur.active + cur.recovery) {
        f.state = grounded ? "idle" : "jump";
        f.move = null;
        f.frame = 0;
        f.crouching = false;
      }
    } else if (state.phase === "fight" && f.state !== "ko" && f.state !== "victory") {
      // Free neutral actions.
      if (grounded) {
        if (pressed && input.altPressed && dist <= MOVES.grab.range + 0.15) {
          startMove(f, "grab");
        } else if (attack) {
          startMove(f, attack);
        } else if (pressed) {
          if (y === -1) startMove(f, "sweep");
          else startMove(f, "jab1");
        } else if (dashed !== 0) {
          f.command = null;
          f.state = "dash";
          const isFwd = dashed === f.facing;
          f.timer = isFwd ? 10 : 12;
          f.vx = dashed * (isFwd ? 11.4 : 9.4);
          f.crouching = false;
          if (!isFwd) f.invuln = 6;
          pushEvent("dust", f.x, 0.05, f.slot);
        } else if (y === 1) {
          f.state = "jump";
          f.vy = JUMP_VY;
          f.vx = x * (forward ? WALK_FWD * 1.12 : WALK_BACK * 1.05);
          f.crouching = false;
          pushEvent("dust", f.x, 0.05, f.slot);
          sound("jump");
        } else if (y === -1) {
          f.state = "crouch";
          f.crouching = true;
          f.vx *= 0.6;
        } else if (x !== 0) {
          f.state = "walk";
          f.crouching = false;
          f.vx = x * (forward ? WALK_FWD : WALK_BACK);
        } else {
          f.state = "idle";
          f.crouching = false;
          f.vx *= 0.65;
        }
      } else {
        // Airborne attack.
        f.crouching = false;
        if ((pressed || input.altPressed) && f.y > 0.35) startMove(f, "airKick");
      }
    } else {
      f.vx *= 0.72;
    }

    // Integrate motion.
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y > 0) {
      f.vy += GRAVITY * dt;
    } else {
      if (f.vy < -2) {
        pushEvent("dust", f.x, 0.05, f.slot);
        if (f.state === "jump" || (f.state === "attack" && f.move === "airKick")) {
          f.state = "idle";
          f.move = null;
          f.frame = 0;
        }
      }
      f.y = 0;
      f.vy = 0;
      if (f.state !== "walk" && f.state !== "dash") f.vx *= 0.78;
    }
    f.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, f.x));
  }

  function stepProjectiles(dt) {
    const keep = [];
    for (const p of state.projectiles) {
      p.x += p.vx * dt;
      p.life--;
      if (p.life <= 0 || Math.abs(p.x) > ARENA_HALF + 0.8) continue;
      const target = state.fighters[1 - p.owner];
      const owner = state.fighters[p.owner];
      const hitX = Math.abs(p.x - target.x) <= 0.66;
      const hitY = p.y >= target.y + 0.1 && p.y <= target.y + (target.crouching ? 1.15 : 1.75);
      if (hitX && hitY && target.invuln === 0 && target.state !== "ko" && state.phase === "fight") {
        applyHit(owner, target, MOVES[p.move], p.move, true, p.x, p.y);
        continue;
      }
      // Projectile clash.
      const clash = keep.find((q) => q.owner !== p.owner && Math.abs(q.x - p.x) < 0.75);
      if (clash) {
        keep.splice(keep.indexOf(clash), 1);
        pushEvent("block", (p.x + clash.x) * 0.5, p.y, p.owner);
        sound("chime");
        continue;
      }
      keep.push(p);
    }
    state.projectiles = keep;
  }

  function pushApart() {
    const [a, b] = state.fighters;
    const minDist = BODY_RADIUS * 2;
    const dx = b.x - a.x;
    const abs = Math.abs(dx);
    if (abs < minDist && Math.abs(a.y - b.y) < 1.35) {
      const overlap = (minDist - abs) * 0.5;
      const sign = dx === 0 ? (a.facing || 1) : Math.sign(dx);
      a.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, a.x - sign * overlap));
      b.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, b.x + sign * overlap));
    }
  }

  function chooseAi() {
    const me = state.fighters[1];
    const opp = state.fighters[0];
    const prev = state.aiMove;
    const dx = opp.x - me.x;
    const dist = Math.abs(dx);
    const dir = dx >= 0 ? 1 : -1;
    let x = 0, y = 0, action = false, alt = false;

    const incomingProj = state.projectiles.some((p) => p.owner === 0 && Math.abs(p.x - me.x) < 2.2);
    const oppAttacking = opp.state === "attack" && dist < 2.1;

    if (me.state === "attack" && me.connected && me.move === "jab1" && rng() < ai.attack) {
      action = !prev.action;
    } else if (me.state === "attack" && me.connected && me.move === "jab2" && rng() < ai.attack * 0.75) {
      if (me.meter >= MAX_METER && rng() < ai.superUse) { y = -1; alt = !prev.alt; }
      else action = !prev.action;
    } else if ((oppAttacking || incomingProj) && rng() < ai.block) {
      x = -dir;
      if (opp.move === "sweep") y = -1;
    } else if (opp.y > 0.65 && dist < 1.75 && rng() < ai.antiAir) {
      y = 1;
      alt = !prev.alt;
    } else if (me.meter >= MAX_METER && dist < 2.75 && rng() < ai.superUse * 0.55) {
      y = -1;
      alt = !prev.alt;
    } else if (dist <= 1.48) {
      const r = rng();
      if (r < ai.attack * 0.58) {
        action = !prev.action;
        if (rng() < 0.28) y = -1;
      } else if (r < ai.attack * 0.88) {
        alt = !prev.alt;
      } else {
        x = -dir;
      }
    } else if (dist < 3.6) {
      const r = rng();
      if (r < ai.special * 0.55) {
        x = dir;
        alt = !prev.alt;
      } else if (r < ai.approach) {
        x = dir;
        if (rng() < 0.09) y = 1;
      }
    } else {
      x = rng() < ai.approach + 0.12 ? dir : 0;
      if (dist > 4.2 && rng() < ai.special * 0.45) {
        x = dir;
        alt = !prev.alt;
      }
    }
    state.aiMove = {
      x, y, action, alt,
      pressed: action && !prev.action,
      altPressed: alt && !prev.alt,
    };
  }

  function resolveRound(winner, byKo) {
    state.phase = "ko";
    state.phaseTick = KO_TICKS;
    const secs = Math.ceil(state.roundTick / 60);
    if (winner === 0 || winner === 1) {
      state.wins[winner]++;
      state.fighters[winner].state = "victory";
      const perfect = state.fighters[winner].hp === MAX_HP;
      state.scores[winner] += 600 + state.fighters[winner].hp * 8 + secs * 10 + (perfect ? 400 : 0);
      state.score = state.scores[mySlot];
      if (perfect) state.slotStats[winner].perfects++;
      if (byKo) state.slotStats[winner].ko++;
      if (mode === "local2p" || mode === "botvbot") {
        const tag = `P${winner + 1}`;
        callout(perfect ? `${tag} PERFECT K.O.!` : byKo ? `${tag} K.O.!` : `TIME · ${tag} WINS!`, KO_TICKS);
        sound("win");
      } else if (winner === mySlot) {
        callout(perfect ? "PERFECT K.O.!" : byKo ? "K.O.!" : "TIME · YOU WIN!", KO_TICKS);
        sound("win");
      } else {
        callout(byKo ? "K.O.!" : "TIME · RIVAL WINS", KO_TICKS);
        sound("lose");
      }
    } else {
      // Tiebreaker: favor higher remaining meter, else P2 so every round decides cleanly.
      const tie = state.fighters[0].meter > state.fighters[1].meter ? 0 : 1;
      state.wins[tie]++;
      callout("DRAW · TIME!", KO_TICKS);
      sound(tie === mySlot ? "win" : "lose");
    }
  }

  function update(dt = 1 / 60, rawInput = {}, rawInput2) {
    if (state.finished) return;
    state.tick++;
    state.events = [];
    if (state.hintTick > 0) {
      state.hintTick--;
      if (state.hintTick === 0) state.hint = "";
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.9);
    if (state.superFlash > 0) state.superFlash--;

    if (state.hitstop > 0) {
      if (state.phase === "fight") {
        if (rawInput) bufferCommand(state.fighters[0], rawInput);
        if (rawInput2) bufferCommand(state.fighters[1], rawInput2);
      }
      state.hitstop--;
      state.progress = Math.max(state.progress, Math.min(0.9999, state.tick / MAX_MATCH_TICKS));
      return;
    }

    if (state.phase === "intro") {
      state.phaseTick--;
      if (state.phaseTick <= 0) {
        state.phase = "fight";
        callout("FIGHT!", 30);
        sound("chime");
      }
      stepFighter(state.fighters[0], state.fighters[1], {}, dt);
      stepFighter(state.fighters[1], state.fighters[0], {}, dt);
    } else if (state.phase === "fight") {
      state.roundTick = Math.max(0, state.roundTick - 1);
      // Gentle passive meter trickle so matches stay exciting.
      if (state.tick % 24 === 0) {
        state.fighters[0].meter = Math.min(MAX_METER, state.fighters[0].meter + 1);
        state.fighters[1].meter = Math.min(MAX_METER, state.fighters[1].meter + 1);
      }
      let p1Input = rawInput;
      if (p1Input === null) {
        const next0 = duelInput(inspectSlot(0), level === "relaxed" ? 0.45 : level === "expert" ? 0.8 : 0.62, level !== "relaxed");
        const prev0 = state.aiMove0;
        state.aiMove0 = {
          ...next0,
          pressed: Boolean(next0.action) && !prev0.action,
          altPressed: Boolean(next0.alt) && !prev0.alt,
        };
        p1Input = state.aiMove0;
      }
      let p2Input = rawInput2;
      if (p2Input == null) {
        if (state.tick % ai.think === 0 || (state.fighters[1].state === "attack" && state.fighters[1].connected)) {
          chooseAi();
        } else {
          state.aiMove = { ...state.aiMove, pressed: false, altPressed: false };
        }
        p2Input = state.aiMove;
      }
      stepFighter(state.fighters[0], state.fighters[1], p1Input, dt);
      stepFighter(state.fighters[1], state.fighters[0], p2Input, dt);
      pushApart();
      stepProjectiles(dt);

      const [p1, p2] = state.fighters;
      if (p2.hp <= 0 || p1.hp <= 0) {
        resolveRound(p2.hp <= 0 && p1.hp > 0 ? 0 : p1.hp <= 0 && p2.hp > 0 ? 1 : -1, true);
      } else if (state.roundTick <= 0) {
        resolveRound(p1.hp > p2.hp ? 0 : p2.hp > p1.hp ? 1 : -1, false);
      }
    } else if (state.phase === "ko") {
      state.phaseTick--;
      stepFighter(state.fighters[0], state.fighters[1], {}, dt * 0.45);
      stepFighter(state.fighters[1], state.fighters[0], {}, dt * 0.45);
      if (state.phaseTick <= 0) {
        if (state.wins[0] >= WINS_NEEDED || state.wins[1] >= WINS_NEEDED || state.round >= 3) {
          const winnerSlot = state.wins[0] >= state.wins[1] ? 0 : 1;
          state.scores[winnerSlot] += 1200;
          state.scores[0] = Math.max(0, Math.round(state.scores[0]));
          state.scores[1] = Math.max(0, Math.round(state.scores[1]));
          state.score = state.scores[mySlot];
          state.finished = true;
          state.progress = 1;
          const st = state.slotStats[mySlot];
          const detail = mode === "local2p" || mode === "botvbot"
            ? `P1 ${state.wins[0]}–${state.wins[1]} P2 · Scores ${state.scores[0]} vs ${state.scores[1]} · Max combo ${Math.max(state.slotStats[0].maxCombo, state.slotStats[1].maxCombo)}`
            : `${state.wins[mySlot]}–${state.wins[1 - mySlot]} · Max combo ${st.maxCombo} · ${st.counters} counters · ${st.blocks} blocks`;
          const title = mode === "local2p"
            ? (winnerSlot === 0 ? "Player 1 Wins" : "Player 2 Wins")
            : mode === "botvbot"
              ? (winnerSlot === 0 ? "Bot 1 Wins" : "Bot 2 Wins")
              : mode === "pvp"
                ? (winnerSlot === mySlot ? "Victory · Live Duel" : "Defeat · Live Duel")
                : (winnerSlot === mySlot ? "Victory" : "Defeat");
          state.result = { score: state.score, scores: [...state.scores], winner: winnerSlot, title, detail };
          finish(state.result);
          return;
        }
        resetRound(state.round + 1, state.wins[0], state.wins[1], state.scores, state.progress, state.tick, state.slotStats);
      }
    }

    const roundsDone = state.round - 1 + (state.phase === "ko" ? 1 : (ROUND_TICKS - state.roundTick) / ROUND_TICKS);
    const est = Math.min(0.9999, Math.max(state.tick / MAX_MATCH_TICKS, roundsDone / 3));
    state.progress = Math.max(state.progress, est);
  }

  function status() {
    const [p1, p2] = state.fighters;
    const secs = Math.ceil(state.roundTick / 60);
    const me = state.fighters[mySlot];
    const primary = `${p1.hp} vs ${p2.hp} · ${state.wins[0]}–${state.wins[1]}`;
    const secondary = mode === "local2p" || mode === "botvbot"
      ? `${p1.meter}% / ${p2.meter}% · ${secs}s`
      : mode === "pvp"
        ? `P${mySlot + 1} ${me.meter}% · ${secs}s`
        : `${me.meter}% · ${secs}s`;
    return {
      score: state.score,
      primary,
      secondary,
      progress: state.finished ? 1 : state.progress,
      hint: state.hint || undefined,
    };
  }

  function inspectSlot(slot = 0) {
    const i = slot === 1 ? 1 : 0;
    const me = state.fighters[i];
    const opp = state.fighters[1 - i];
    return {
      tick: state.tick,
      round: state.round,
      phase: state.phase,
      roundTick: state.roundTick,
      score: state.scores[i],
      wins: [...state.wins],
      x: me.x,
      y: me.y,
      facing: me.facing,
      hp: me.hp,
      meter: me.meter,
      state: me.state,
      move: me.move,
      connected: me.connected,
      combo: me.combo,
      oppX: opp.x,
      oppY: opp.y,
      oppHp: opp.hp,
      oppState: opp.state,
      oppMove: opp.move,
      dist: Math.abs(opp.x - me.x),
      projNear: state.projectiles.some((p) => p.owner === 1 - i && Math.abs(p.x - me.x) < 2.2),
      projectiles: state.projectiles.length,
    };
  }

  return {
    reset,
    update,
    status,
    inspect: () => inspectSlot(0),
    inspectSlot,
    get state() { return state; },
  };
}

// Deterministic fighting bot policy used by rival.js and Bot Arena.
export function duelInput(s, aggression = 0.6, smart = false) {
  if (s.phase !== "fight") return { x: 0, y: 0, action: false, alt: false };
  const dir = s.oppX >= s.x ? 1 : -1;
  const dist = s.dist;

  // Cancel target combos cleanly.
  if (s.state === "attack" && s.connected) {
    if (s.move === "jab1") return { x: dir, y: 0, action: s.tick % 2 === 0, alt: false };
    if (s.move === "jab2") {
      if (smart && s.meter >= MAX_METER) return { x: dir, y: -1, action: false, alt: s.tick % 2 === 0 };
      if (smart) return { x: dir, y: 1, action: false, alt: s.tick % 2 === 0 };
      return { x: dir, y: 0, action: s.tick % 2 === 0, alt: false };
    }
  }

  // Block incoming projectiles or attacks when smart or defensive.
  if (s.projNear || (s.oppState === "attack" && dist < 1.9 && (smart || aggression < 0.45))) {
    if (smart && s.oppY > 0.7 && dist < 1.45) return { x: 0, y: 1, action: false, alt: true };
    return { x: -dir, y: s.oppMove === "sweep" ? -1 : 0, action: false, alt: false };
  }

  // Spend EX Super as soon as in range.
  if (s.meter >= MAX_METER && dist <= (smart ? 2.85 : 2.3)) {
    return { x: dir, y: -1, action: false, alt: s.tick % 3 !== 0 };
  }

  // Anti-air jump-ins.
  if (smart && s.oppY > 0.6 && dist < 1.55) {
    return { x: 0, y: 1, action: false, alt: true };
  }

  // Close-range mixups.
  if (dist <= 1.38) {
    const pulse = (s.tick % 2) === 0;
    if (smart) {
      if (s.oppState === "blockstun" && dist <= 1.05) return { x: dir, y: 0, action: pulse, alt: pulse };
      if ((s.tick % 17) < 5) return { x: dir, y: -1, action: pulse, alt: false };
      return { x: dir, y: 0, action: pulse, alt: false };
    }
    const mode = s.tick % 3;
    if (mode === 0) return { x: dir, y: 0, action: true, alt: false };
    if (mode === 1) return { x: dir, y: 0, action: false, alt: aggression > 0.5 };
    return { x: 0, y: -1, action: true, alt: false };
  }

  // Mid-range wave or advance.
  if (dist <= 2.95) {
    if (smart && s.projectiles === 0 && dist > 2.0 && (s.tick % 29) === 0) {
      return { x: dir, y: 0, action: false, alt: true };
    }
    return { x: dir, y: 0, action: false, alt: !smart && aggression > 0.7 && dist > 2.2 && (s.tick % 5 === 0) };
  }

  return { x: dir, y: 0, action: false, alt: smart && s.projectiles === 0 && (s.tick % 23 === 0) };
}
