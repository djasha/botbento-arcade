// Distances are measured down the route. Keep the same layout on a retry.
export const LANE = 2.12;
export const centre = (d) => 5.8 * (1 - Math.cos(d * 0.023)) + 3.6 * Math.sin(d * 0.012);
export const heading = (d) => -Math.atan(0.1334 * Math.sin(d * 0.023) + 0.0432 * Math.cos(d * 0.012));

export function randomStream(seed) {
  let n = (seed ^ 0x783cff13) >>> 0;
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

function course(seed) {
  const random = randomStream(seed);
  const roofs = [],
    hazards = [],
    letters = [];
  // The first few roofs teach one move at a time. Leave enough landing room
  // either side of every obstacle, including at maximum expert speed.
  const lengths = [54, 40, 41, 36, 40, 36, 43, 39, 42, 35, 44, 40, 38, 43, 49];
  let start = 0;
  for (const [i, length] of lengths.entries()) {
    const end = start + length;
    const sign = random() < 0.5 ? -1 : 1;
    roofs.push({ start: i ? start : -12, end });
    const middle = start + length / 2;
    const slide = i % 3 === 1;
    if (i && i < lengths.length - 1) {
      if (slide) hazards.push({ kind: "awning", at: middle });
      else hazards.push({ kind: "chimney", at: middle, lanes: i <= 2 ? [0] : [0, -sign] });
    }
    if (!i) {
      for (let j = 0; j < 6; j++) letters.push({ at: 7 + j * 3.6, lane: 0, height: 1.16 });
      for (let j = 0; j < 4; j++) letters.push({ at: 31 + j * 3.4, lane: -1, height: 1.16 });
    } else {
      const lane = i === lengths.length - 1 || (slide && i === 1) ? 0 : sign;
      for (let j = -2; j <= 2; j++) {
        letters.push({ at: middle + j * 3, lane, height: slide && Math.abs(j) <= 1 ? 0.5 : 1.16 });
      }
    }
    if (i === lengths.length - 1) break;
    const span = 2.9 + Math.min(0.75, 0.06 * i);
    hazards.push({ kind: "gap", at: end, span });
    letters.push({ at: end + span / 2, lane: 0, height: 2.64 });
    start = end + span;
  }
  return { roofs, hazards, letters, length: roofs.at(-1).end - 4 };
}

const levels = {
  relaxed: { chances: 5, speed: 7.7, grace: 1.35 },
  standard: { chances: 3, speed: 8.9, grace: 1 },
  expert: { chances: 1, speed: 10.65, grace: 0.75 },
};

export function createRun({ seed, difficulty, finish, sound, onPickup = () => {} }) {
  const route = course(seed);
  const level = levels[difficulty] || levels.standard;
  const state = {};
  const score = () => Math.floor(5 * state.d) + state.points;

  function reset() {
    Object.assign(state, {
      d: 0,
      x: 0,
      y: 0,
      vy: 0,
      lane: 0,
      speed: level.speed,
      time: 0,
      chances: level.chances,
      points: 0,
      collected: 0,
      streak: 0,
      hazard: 0,
      letter: 0,
      slide: 0,
      bounce: 0,
      stumble: 0,
      turn: 0,
      repeat: 0,
      buffer: 0,
      stride: 0,
      lead: 1,
      done: false,
    });
  }
  reset();

  function end(won) {
    state.done = true;
    // Normalize the no-miss reward across difficulties. Faster routes earn
    // more, so carrying speed has value on a replay.
    const bonus =
      Math.round((1200 * state.chances) / level.chances) + Math.max(0, Math.floor(20 * (85 - state.time)));
    if (won) state.points += bonus;
    sound(won ? "win" : "lose");
    finish({
      score: score(),
      title: won ? "Mail delivered!" : "Run interrupted",
      detail:
        Math.floor(state.d) +
        " m · " +
        state.collected +
        " letters · " +
        (won ? bonus + " finish bonus" : "Jump on the gold arrows and slide under stripes."),
    });
  }

  function miss() {
    state.streak = 0;
    state.chances--;
    state.stumble = 0.62;
    if (!state.chances) end(false);
    else sound("hit");
  }

  function move(dt, input) {
    const s = state;
    const turn = Math.abs(input.x) >= 0.3 ? Math.sign(input.x) : 0;
    s.repeat -= dt;
    if (turn && (s.turn !== turn || s.repeat <= 0)) {
      s.lane = Math.max(-1, Math.min(1, s.lane + turn));
      s.repeat = 0.31;
    }
    s.turn = turn;
    s.x += (s.lane * LANE - s.x) * (1 - Math.exp(-14 * dt));
    s.slide = Math.max(0, s.slide - dt);
    s.bounce = Math.max(0, s.bounce - dt);
    s.stumble = Math.max(0, s.stumble - dt);
    s.buffer = input.pressed ? 0.16 : Math.max(0, s.buffer - dt);
    if (s.y === 0) {
      if (s.buffer > 0) {
        s.vy = 9.05;
        s.lead = Math.cos(s.stride) > 0 ? 1 : -1;
        s.slide = s.buffer = 0;
        sound("jump");
      } else if (input.altPressed || input.alt) {
        if (!s.slide) sound("boost");
        s.slide = Math.max(s.slide, input.altPressed ? 0.86 : 0.17);
      }
    }
    if (s.y > 0 || s.vy > 0) {
      s.vy -= 19.8 * dt;
      s.y = Math.max(0, s.y + s.vy * dt);
      if (!s.y) {
        s.vy = 0;
        s.bounce = 0.26;
        sound("land");
      }
    }
    const target =
      (level.speed + (2.65 * s.d) / route.length) * (1 + 0.19 * (input.y || 0)) * (s.stumble ? 0.75 : 1);
    s.speed += (target - s.speed) * (1 - Math.exp(-5 * dt));
    s.d = Math.min(route.length, s.d + dt * s.speed);
    s.stride += dt * s.speed * (s.y ? 0.32 : 1.28);
    s.time += dt;
  }

  function update(dt, input) {
    const s = state;
    if (s.done) return;
    move(dt, input);
    const hazard = route.hazards[s.hazard];
    if (hazard && s.d >= hazard.at) {
      const beyond = s.d - hazard.at;
      let clear = true,
        passed = true;
      if (hazard.kind === "gap") {
        // A brief step past the lip still counts as a takeoff. A near landing
        // catches the opposite edge. A missed jump spends one rescue.
        passed = beyond >= hazard.span;
        if (!s.y && beyond > level.grace && beyond < hazard.span - level.grace * 0.64) {
          clear = false;
          passed = true;
          s.vy = 6.5;
          s.slide = 0;
        }
      } else if (hazard.kind === "awning") {
        clear = s.slide > 0;
        if (clear) s.slide = Math.max(s.slide, 0.2);
      } else {
        clear = s.y >= 1.13 || hazard.lanes.every((lane) => Math.abs(s.x - lane * LANE) > 0.98);
      }
      if (passed) {
        s.hazard++;
        if (!clear) miss();
        else {
          s.points += 100;
          sound("chime");
        }
      }
    }
    if (s.done) return;
    const letter = route.letters[s.letter];
    if (letter && s.d > letter.at - 0.68) {
      const reach = (s.slide ? 0.54 : 1.1) + s.y;
      if (Math.abs(s.x - letter.lane * LANE) < 0.93 && Math.abs(reach - letter.height) < 0.94) {
        s.collected++;
        s.streak = Math.min(5, s.streak + 1);
        s.points += 50 * s.streak;
        s.letter++;
        sound("coin");
        onPickup(letter);
      } else if (s.d > letter.at + 0.68) {
        s.letter++;
        s.streak = 0;
      }
    }
    if (s.d >= route.length) end(true);
  }

  function hint() {
    if (state.done) return "";
    if (state.stumble > 0) return "One chance used";
    const h = route.hazards[state.hazard];
    if (!h) return "Follow the letters home";
    const time = (h.at - state.d) / state.speed;
    if (time > 1.6) return state.streak >= 3 ? state.streak + "× letter streak" : "";
    if (h.kind === "gap") return state.y ? "" : time < 0.5 ? "Jump now" : "Gap ahead";
    if (h.kind === "awning") return state.slide ? "" : time < 0.56 ? "Slide now" : "Low awning";
    return h.lanes.includes(state.lane) && !state.y ? "Change lanes or jump" : "";
  }

  const status = () => ({
    primary: state.collected + " / " + route.letters.length,
    secondary: state.chances + " / " + level.chances,
    score: score(),
    progress: state.d / route.length,
    hint: hint(),
  });
  function inspect() {
    const h = route.hazards[state.hazard];
    return {
      distance: state.d,
      speed: state.speed,
      lane: state.lane,
      height: state.y,
      slide: state.slide,
      score: score(),
      letters: state.collected,
      chances: state.chances,
      done: state.done,
      obstacle: h?.kind ?? null,
      ahead: h ? h.at - state.d : null,
    };
  }
  return { route, state, reset, update, status, inspect };
}
