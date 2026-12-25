import { MAX_TICKS, createReplay, pack, playback, read, record } from "./replay.js";
import { checkReplay, createSimulation } from "./verify-run.js";
import { LANE } from "./games/coastline/race.js";
import route from "./games/breakwater/route.json" with { type: "json" };

const dt = 1 / 60;
// Decision interval in ticks, and steering tolerances in world units.
const skills = {
  relaxed:  { reaction: 18, gate: 2.95, buoy: 4.1 },
  standard: { reaction: 9, gate: 1.65, buoy: 1.3 },
  expert:   { reaction: 3, gate: .45, buoy: .3 },
};

import { storyInput } from "./games/sunspire/story.js";
import { duelInput } from "./games/ironveil/duel.js";
import { pilot as ironroadInput } from "./games/ironroad/sim.js";
import { pilot as nitrowashInput } from "./games/nitrowash/sim.js";
import { botPolicy as siegeInput } from "./games/wreckforge/sim.js";
import { botPolicy as apexInput } from "./games/apexgt/sim.js";
import { botPolicy as blockInput } from "./games/blockzero/proving.js";
import { botPolicy as stylistInput } from "./games/starlight/sim.js";

export function driver({ game, difficulty }, sim, persona) {
  const { gate, buoy } = skills[difficulty];
  // The lantern sprites need a second jump inside a short flutter window.
  const reaction = Math.min(game === "mosslight" ? 9 : Infinity, persona?.weights.reaction ?? skills[difficulty].reaction);
  const easy = persona ? persona.traits.riskTolerance<.25 : difficulty === "relaxed";
  const fast = persona ? persona.traits.riskTolerance>.75 : difficulty === "expert";
  let lane = 0, buttons = {};

  // These games supply a live policy per seat. Sample it at the driver's
  // reaction interval, converting analog axes and one-tick taps to replay input.
  if (typeof sim.botPolicy === "function") return tick => {
    const before = buttons;
    const decide = tick % reaction === 0;
    if (decide) {
      const b = sim.botPolicy(0);
      buttons = {
        x: Math.round(b.x || 0), y: Math.round(b.y || 0),
        action: !!(b.action || b.pressed), alt: !!(b.alt || b.altPressed),
        pressed: !!b.pressed, altPressed: !!b.altPressed,
      };
    }
    return { ...buttons, pressed: decide && (buttons.pressed || buttons.action && !before.action),
      altPressed: decide && (buttons.altPressed || buttons.alt && !before.alt) };
  };

  function choose() {
    const s = sim.inspect();
    switch (game) {
      case "starlight": return stylistInput(s, easy ? .25 : fast ? 1 : .6);
      case "sunspire": return storyInput(s,persona?.weights.stance ?? 1);
      case "ironveil": return duelInput(s, persona?.traits.aggression ?? 0.6, false);
      case "ironroad": return ironroadInput(s, { easy, fast });
      case "nitrowash": return nitrowashInput(s, { easy, fast });
      case "wreckforge": return siegeInput(s, persona ? .1 + persona.traits.riskTolerance * .8 : easy ? .1 : fast ? .95 : .5);
      case "apexgt": return apexInput(s, { skill: easy ? 0 : fast ? 1 : .5, reaction });
      case "blockzero": return blockInput(s, persona ? .1 + persona.traits.riskTolerance * .8 : easy ? .1 : fast ? .95 : .5);
      case "starvault":
      case "frostline": {
        const aim = s.target - s.x - .11*s.vx;
        return {
          x: Math.abs(aim) > gate ? Math.sign(aim) : 0,
          y: easy ? 0 : 1, action: fast || (!easy && s.next%3 === 2),
        };
      }
      case "ionwake": {
        const target = fast || (!easy && (s.next % 8) < 4) ? s.goldX : s.blueX;
        const error = target - s.x - .116 * s.vx;
        return {
          x: Math.abs(error) > (easy ? 4 : fast ? .38 : 1.6) ? Math.sign(error) : 0,
          y: easy ? 0 : 1,
          action: !easy && (s.charge > (fast ? 21 : 72) || (s.boosting && s.charge > 7)),
        };
      }
      case "coastline": {
        // Account for the time to move across a lane while passing.
        const clearance = .21 * Math.max(s.speed - 34, 0) - 4.6;
        const near = s.cars.filter(car => car.gap > clearance && car.gap < 34);
        if (near.some(car => car.x === lane)) {
          lane = [0, LANE, -LANE].find(x =>
            Math.abs(x - s.x) < 5.1 && !near.some(car => car.x === x)) ?? lane;
        }
        const offset = lane - s.x;
        const turning = Math.abs(offset) > 1;
        return {
          x: turning ? Math.sign(offset) : 0, y: easy ? 0 : 1, alt: easy && turning,
          action: fast && (s.boost > 36 || s.boosting),
        };
      }
      case "skyloom": {
        // Release steering early to coast into the arch, then rush on alignment.
        const offset = s.targetX - s.x - .087 * s.vx;
        return {
          x: Math.abs(offset) > gate ? Math.sign(offset) : 0,
          alt: fast || (!easy && Math.abs(offset) < 1),
        };
      }
      case "afterglow": {
        const letter = sim.route.letters[sim.state.letter];
        const time = s.ahead / s.speed;
        const jump = s.obstacle === "gap" || (easy && s.obstacle === "chimney");
        // A beginner stays in the middle. Expert couriers also chase airborne mail.
        return {
          x: !easy && letter && (fast || letter.height < 2) ? Math.sign(letter.lane - s.lane) : 0,
          y: fast ? 1 : 0, action: jump && time <= .45 && time > 0,
          alt: s.obstacle === "awning" && time <= .55,
        };
      }
      case "breakwater": {
        const next = route.stations[s.passed];
        const offset = next ? next.x - s.x - .158 * s.vx : 0;
        return {
          x: Math.abs(offset) > buoy ? Math.sign(offset) : 0, y: easy ? 0 : 1,
          action: fast && (s.energy > .8 || (buttons.action && s.energy > .01)),
        };
      }
    }
  }

  return tick => {
    const before = buttons;
    if (tick % reaction === 0) buttons = choose();
    if((game==="sunspire"||game==="ironveil") && tick%reaction!==0 && (buttons.alt||buttons.action))buttons={...buttons,action:false,alt:false};
    return { ...buttons, pressed: !!buttons.action && !before.action, altPressed: !!buttons.alt && !before.alt };
  };
}

// Only compare a valid candidate. Cache one real finish per game and level.
// The cached number selects a driver, never a score to display or publish.
const benchmarks = new Map();
function benchmark(log, key) {
  if (!benchmarks.has(key)) {
    const sim = createSimulation(log, end => benchmarks.set(key, end.score));
    const sample = driver(log, sim);
    for (let i = 0; i < MAX_TICKS && !benchmarks.has(key); i++) sim.update(dt, sample(i));
  }
  return benchmarks.get(key);
}

// Use the replay codec itself to decode an imported race, bounded by MAX_TICKS.
function frames(log) {
  const inputs = [];
  return playback(log, {
    reset() {},
    update(_, input) { inputs.push(input); },
    status() { return inputs; },
  });
}

export function createRival(game, difficulty = "standard", { replay, bestReplay, picks } = {}) {
  const candidate = read(replay ?? bestReplay, game, difficulty);
  let log = createReplay(game, difficulty, replay != null ? candidate?.picks : picks);
  const key = game + "/" + difficulty + "/" + JSON.stringify(log.picks);
  const verified = candidate && checkReplay(candidate);
  if (replay != null && !verified) throw new TypeError("Rival needs a completed replay for this course");
  const source = replay != null ? "replay" :
    verified && JSON.stringify(candidate.picks) === JSON.stringify(log.picks) && verified.score > benchmark(log, key) ? "best" : "bot";
  const inputs = source === "bot" ? null : frames(candidate);
  let finished = false;
  const sim = createSimulation(log, end => {
    finished = true;
    if (!inputs) benchmarks.set(key, end.score);
  });
  let sample = inputs ? null : driver(log, sim);

  function snapshot() {
    const { score, progress } = sim.status();
    return { score, progress, finished };
  }
  function step() {
    if (!finished) {
      const input = inputs ? inputs[log.ticks] : sample(log.ticks);
      sim.update(dt, record(log, input));
    }
    return snapshot();
  }
  function reset() {
    log = createReplay(game, difficulty, log.picks);
    sim.reset();
    finished = false;
    if (!inputs) sample = driver(log, sim);
    return snapshot();
  }
  return { source, step, snapshot, reset, exportReplay: () => pack(log) };
}
