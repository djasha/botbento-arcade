// Distances in metres, time in seconds. All flight decisions use the fixed tick.
export const COUNT = 32;
export const GAP = 37;
export const FINISH = COUNT * GAP + 9;
export const OUTER = 14.5;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export function randomStream(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The first two arches teach the controls. Subsequent movements form phrases.
// Seed only mirrors and ornaments the phrases. Every course stays traversable.
const patterns = [
  [0, 1, 5, 7, 3, -3, -7, -4],
  [2, 8, 5, -1, -8, -9, -3, 4],
  [10, 3, -6, -10, -4, 5, 10, 1],
  [-8, -1, 9, 4, -6, -10, -2, 0],
];
const levels = {
  relaxed:  { pace: 0.85, width: 4.65, scale: 0.78, goal: 14, fuel: 1.35 },
  standard: { pace: 1, width: 3.85, scale: 1, goal: 20, fuel: 1 },
  expert:   { pace: 1.19, width: 3.15, scale: 1.12, goal: 26, fuel: 0.85 },
};

export function course(seed = 0, difficulty = "standard") {
  const level = levels[difficulty] ?? levels.standard;
  const rand = randomStream(seed);
  const sign = rand() > .5 ? 1 : -1;
  const gates = patterns.flat().map((pos, i) => ({
    d: (i + 1) * GAP,
    x: sign * level.scale * (pos + (i < 3 || i === COUNT - 1 ? 0 : (rand() - 0.5) * 1.1)) || 0,
    radius: level.width * (1.06 - 0.12 * (i / (COUNT - 1))),
  }));
  return { gates, level };
}

export function trackX(gates, d) {
  const i = Math.floor(Math.max(d, 0) / GAP);
  return i >= COUNT ? 0 : lerp(gates[i - 1]?.x ?? 0, gates[i].x, smooth(clamp(d / GAP - i, 0, 1)));
}

export function altitude(d) {
  return 1.9 * Math.sin(d * .032) + 2.65 * Math.sin(d * .017) + 0.85 * Math.sin(d * .06);
}

export function flight({seed = 0, difficulty = "standard", onGate, finish, sound} = {}) {
  const { gates, level } = course(seed, difficulty);
  const state = {};
  function reset() {
    Object.assign(state, {
      d: 0, x: 0, vx: 0, speed: 0, t: 0, score: 0, passed: 0, chain: 0,
      best: 0, perfect: 0, index: 0, focus: 1, focusing: false, rushing: false,
      message: "", messageEnd: 0, done: false, rush: 0, lean: 0, spent: false,
    });
  }
  reset();

  function cross(gate, x) {
    const error = Math.abs(gate.x - x);
    const hit = error <= gate.radius;
    const perfect = error <= gate.radius * 0.31;
    const bonus = state.rush >= 0.7 && !state.focusing;
    const points = hit ? 100 + Math.min(state.chain, 6) * 10 + (perfect ? 50 : 0) + (bonus ? 30 : 0) : 0;
    state.index++;
    if (hit) {
      state.passed++;
      state.score += points;
      state.chain++;
      state.best = Math.max(state.chain, state.best);
      if (perfect) state.perfect++;
      state.focus = Math.min(1, state.focus + (perfect ? 0.125 : 0.065) * level.fuel);
      const phrase = perfect ? "Bullseye" : bonus ? "Rush" : "Through";
      state.message = phrase + "  +" + points + (state.chain > 1 ? "  ·  " + state.chain + " in a row" : "");
      sound?.(perfect ? "chime" : "coin");
    } else {
      state.chain = 0;
      state.message = "Missed  ·  Focus helps you turn";
      sound?.("hit");
    }
    state.messageEnd = state.t + 1.05;
    onGate?.(state.index - 1, hit, perfect, points);
  }

  function update(dt, input = {}) {
    if (state.done || dt <= 0) return;
    const gate = gates[state.index];
    const steering = clamp(input.x || 0, -1, 1);
    if (!input.action) state.spent = false;
    const focusing = Boolean(gate && input.action && !state.spent && state.focus > 0);
    const rushing = Boolean(!focusing && input.alt);
    if (rushing && !state.rushing) sound?.("boost");
    state.rushing = rushing;
    state.focusing = focusing;
    state.rush = lerp(state.rush, rushing ? 1 : 0, 1 - Math.exp(-6 * dt));
    if (focusing) {
      state.focus = Math.max(0, state.focus - dt / (3.2 * level.fuel));
      if (state.focus === 0) state.spent = true;
    }
    const speed = (15.8 + 6.6 * state.d / FINISH) * level.pace;
    const speedGoal = speed * (focusing ? 0.52 : 1 + 0.55 * state.rush);
    state.speed = lerp(state.speed, speedGoal, 1 - Math.exp(-3.2 * dt));
    const maxSpeed = 13.5 * level.pace * (1 + 0.37 * state.rush);
    const demand = focusing
      ? clamp((gate.x - state.x) * 3.8 + steering * 4.5, -maxSpeed, maxSpeed)
      : steering * maxSpeed;
    state.vx = lerp(state.vx, demand, 1 - Math.exp(-10.5 * dt));
    state.lean = lerp(state.lean, state.vx / maxSpeed, 1 - Math.exp(-7 * dt));

    const lastX = state.x;
    const lastD = state.d;
    state.x = clamp(state.x + state.vx * dt, -OUTER, OUTER);
    if (Math.abs(state.x) === OUTER) state.vx = 0;
    state.d = Math.min(FINISH, state.d + state.speed * dt);
    state.t += dt;
    if (gate && state.d >= gate.d) {
      const fraction = clamp((gate.d - lastD) / Math.max(state.d - lastD, 1e-8), 0, 1);
      cross(gate, lerp(lastX, state.x, fraction));
    }
    if (state.d >= FINISH) {
      state.done = true;
      const won = state.passed >= level.goal;
      const title = state.passed === COUNT ? "Flawless flight" : won ? "The sky is woven" : "One more flight";
      sound?.(won ? "win" : "lose");
      finish?.({
        score: state.score,
        title,
        detail: state.passed + " of " + COUNT + " arches · " + state.perfect + " bullseyes · Best streak " + state.best + (won ? "" : " · Aim for " + level.goal),
      });
    }
  }
  function status() {
    const target = gates[state.index];
    let hint = "";
    if (state.t < state.messageEnd) hint = state.message;
    else if (state.focusing) hint = "Focus";
    else if (state.spent) hint = state.focus > 0 ? "Release Focus to use it again" : "Fly through arches to refill Focus";
    else if (target && Math.abs(target.x - state.x) > target.radius && target.d - state.d < 28) {
      hint = target.x < state.x ? "←  Steer left" : "Steer right  →";
    } else if (state.index < 1) hint = "Follow the light";
    else if (state.rushing) hint = "Rush";
    return {
      score: state.score,
      primary: state.passed + " / " + COUNT,
      secondary: Math.round(state.focus * 100) + "%",
      progress: state.d / FINISH,
      hint,
    };
  }
  function inspect() {
    const target = gates[state.index];
    return {
      distance: state.d, x: state.x, vx: state.vx, speed: state.speed, index: state.index,
      targetX: target?.x ?? 0, gateDistance: (target?.d ?? FINISH) - state.d, aperture: target?.radius ?? 0,
      focus: state.focus, chain: state.chain, best: state.best, passed: state.passed,
      perfect: state.perfect, score: state.score, time: state.t, done: state.done,
    };
  }
  return { gates, level, state, reset, update, status, inspect };
}
