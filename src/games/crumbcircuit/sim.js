import { course, delta, KICK, KICKER, LAPS, pawAt, rollerAt, rollerHeight } from "./circuit.js";
import { stars, tipFor } from "./challenges.js";
import { createDriver, drive, DRIFT_READY } from "./handling.js";

export const GRID = 6;
export const LIGHTS = 144;
const LIMIT = 60 * 210;
const RELAY_POINTS = 75;
export const SNAP_TICKS = 21;
export const ROLL_TICKS = 23;
const count = (n, item) => n + " " + item + (n === 1 ? "" : "s");
const CAP = 4.65;
const bound = (x, r = CAP) => Math.max(-r, Math.min(r, x));
const ordinal = (n) => n + (["", "st", "nd", "rd"][n] ?? "th");
export const raceClock = (ticks) => {
  const ms = Math.floor((Math.max(0, ticks) * 1000) / 60);
  return (
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") +
    "." +
    String(ms % 1000)
      .padStart(3, "0")
      .slice(0, 2)
  );
};
const before = (a, b) =>
  a.finishAt !== b.finishAt
    ? (a.finishAt || Infinity) < (b.finishAt || Infinity)
    : a.distance !== b.distance
      ? a.distance > b.distance
      : a.slot < b.slot;
const grant = (c, n) => {
  c.charge = Math.min(100, c.charge + n);
};
const controls = { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false };

// A human, a disconnected seat and an Arcade bot all go through drive(). Rivals
// vary their line and throttle, never their grip, collision box or boost speed.
export function createRace({ seed = 721, options = {}, finish = () => {}, sound = () => {} } = {}) {
  const track = course(options.stageId ?? options.stage);
  const two = options.coopMode === "online2p" || options.coopMode === "local2p" || options.mode === "botvbot";
  const players = two ? 2 : 1,
    team = two && options.subMode === "coop";
  const easy = options.difficulty === "relaxed",
    hard = options.difficulty === "expert";
  const focus = options.coopMode === "online2p" && options.localSlot === 1 ? 1 : 0;
  const { length, goal, items } = track;
  const cars = [];
  const knocks = new Map();
  let tick, ended, firstHome, relays, lastRelay;

  function reset() {
    tick = 0;
    ended = false;
    firstHome = 0;
    relays = 0;
    lastRelay = -120;
    knocks.clear();
    cars.length = 0;
    for (let slot = 0; slot < GRID; slot++) {
      const row = Math.floor(slot / 2);
      const car = Object.assign(createDriver((slot % 2 ? 1 : -1) * [1.65, 2.77, 1.36][row]), {
        slot,
        distance: -4 + row * 3.96,
        lap: 1,
        place: GRID - 1 - row * 2 + (slot % 2),
        buttons: 0,
        drifts: 0,
        jumps: 0,
        faults: 0,
        rings: 0,
        rolls: 0,
        perfects: 0,
        passes: 0,
        stars: 0,
        hoopRolls: 0,
        foamDrifts: 0,
        launches: 0,
        foamAt: -60,
        snapUntil: 0,
        glowUntil: 0,
        punchUntil: 0,
        hopAt: 0,
        rollAt: 0,
        rollSide: 0,
        ring: false,
        lastTap: -60,
        landedAt: 0,
        combo: 0,
        comboUntil: 0,
        bestCombo: 0,
        impactAt: 0,
        finishAt: 0,
        points: 0,
        prize: 0,
        launch: 0,
        draft: false,
        drafting: -1,
        contact: 0,
        next: 0,
        lastLap: 0,
        lapTimes: [],
        note: "",
        noteUntil: 0,
        ai: controls,
        brake: false,
      });
      cars.push(car);
    }
  }

  function feedback(c, kind, message = "", duration = 47) {
    if (message) {
      c.note = message;
      c.noteUntil = tick + duration;
    }
    if (c.slot === focus) sound(kind);
    else if (options.coopMode === "local2p" && c.slot === 1 && ["boost", "hit", "land"].includes(kind))
      options.rumble?.(1, kind === "hit" ? 0.52 : 0.16, 0.3, 110);
  }

  function skillBonus(c, name, value, kind = "boost") {
    c.combo = tick <= c.comboUntil ? Math.min(5, c.combo + 1) : 1;
    c.comboUntil = tick + 205;
    c.bestCombo = Math.max(c.bestCombo, c.combo);
    const bonus = value + (c.combo - 1) * 25;
    c.prize += bonus;
    c.glowUntil = tick + 18;
    feedback(c, kind, name + " +" + bonus, 53);
  }

  function impact(c) {
    c.combo = c.comboUntil = c.snapUntil = c.punchUntil = 0;
    c.impactAt = tick;
    c.faults++;
  }

  function botPolicy(slot = 0, persona) {
    const c = cars[slot],
      guest = slot < players;
    if (tick < LIGHTS) return { ...controls, y: tick >= LIGHTS - 28 - slot ? 1 : 0 };
    const skill = guest
      ? (persona?.traits?.riskTolerance ?? 0.86)
      : (hard ? 0.82 : easy ? 0.16 : 0.39) + (((slot * 7 + seed) % 5) - 2) * 0.081;
    const lead = 10 + c.speed * 0.36;
    const foam = track.slick(c.distance + 2, c.x);
    const bend = track.bend(c.distance + 5);
    let target = Math.sin((slot + 1) * 1.79 + c.distance * 0.046) * 1.6 + bend * 1.35;
    for (let n = 0; n < 6; n++) {
      const item = items[(c.next + n) % items.length];
      const ahead = delta(item.d - c.distance, length);
      if (ahead < -0.1 || ahead > lead) break;
      if (item.kind === "roller") {
        if (rollerHeight(tick - LIGHTS - (knocks.get(item.d) ?? -120)) > 1.3) continue;
        const predicted = rollerAt(item, tick - LIGHTS + Math.round((60 * ahead) / Math.max(c.speed, 10)));
        if (skill > 0.28) target = predicted > 0 ? -2.54 : 2.54;
        break;
      }
      if (item.kind === "spill" || item.kind === "paw") {
        if (item.kind === "paw" || Math.abs(c.x - item.x) < 2.6) target = item.x > 0 ? -1.94 : 2.1;
        break;
      }
      if (skill > 0.39 && (Math.abs(item.x - c.x) < 4.4 || skill > 0.79)) {
        target = item.x;
        break;
      }
    }
    // Confident drivers line up the next carpet of foam instead of cruising past.
    for (const patch of track.suds) {
      const ahead = delta(patch.d - c.distance, length);
      if (skill > 0.41 && ahead > -3 && ahead < 15) target = patch.x;
    }
    // Leave room to pass. Use the same state on both clients before either car advances.
    for (const other of cars) {
      const gap = other.distance - c.distance;
      if (
        gap > 0 &&
        gap < 4 &&
        !other.finishAt &&
        Math.abs(other.x - target) < 1.36 &&
        other.speed < c.speed + 0.8
      ) {
        target = other.x > 0 ? other.x - 1.78 : other.x + 1.78;
        break;
      }
    }
    const error = bound(target, 3.8) - c.x - c.vx * 0.12 + bend * skill * 0.46;
    const steering = Math.abs(error) > 0.39 ? Math.sign(error) : 0;
    const gas =
      guest || (tick + slot * 23) % 120 < (easy ? 8 + skill * 47 : hard ? 100 + skill * 18 : 7 + skill * 99);
    const action =
      c.boost === 0 &&
      c.charge >= 30 &&
      (guest || (!easy && skill > 0.3 && (tick + slot * 41) % (hard ? 211 : 317) < (hard ? 85 : 42))) &&
      Math.abs(bend) < 0.67 &&
      c.stun <= 0;
    // Mix specialists through the pack. In Standard, even the front row
    // occasionally skips a trick or coasts around a bend. Everyone shares the
    // same physical limits, with no speed adjustment based on a human's rank.
    const committed = guest || hard;
    const takeJump = committed || (skill > 0.44 && (c.jumps + slot) % 4 === 1);
    const takeCorner = committed || (skill > 0.41 && (Math.floor(c.distance / 29) + slot) % 5 === 0);
    const trick = takeJump && c.air > 0.82 && !c.rollAt && c.vy >= 0;
    return {
      x: steering,
      y: gas ? 1 : 0,
      action,
      pressed: action,
      alt:
        trick ||
        (c.air <= 0 &&
          (takeCorner || c.drift > 0.06) &&
          c.drift < DRIFT_READY &&
          (foam || Math.abs(bend) > 0.34) &&
          (foam || steering * bend > 0 || c.drift > 0.06)),
      altPressed: trick,
    };
  }

  function collect(c, item) {
    const { kind, r } = item;
    const roller = kind === "roller";
    if (roller && rollerHeight(tick - LIGHTS - (knocks.get(item.d) ?? -120)) > 1.3) return;
    const x = roller ? rollerAt(item, tick - LIGHTS) : item.x;
    const dx = Math.abs(x - c.x);
    if (dx > r) {
      if (roller && dx < r + 0.43 && c.air < 0.25 && c.speed > 15) {
        grant(c, 12);
        skillBonus(c, "Close call", 60, "coin");
      }
      return;
    }
    if (kind === "spill" || kind === "paw" || roller) {
      if (c.air > 0.36 || c.stun > 0 || (kind === "paw" && !pawAt(tick - LIGHTS).hit)) return;
      if (roller && c.boost > 0) {
        knocks.set(item.d, tick - LIGHTS);
        c.launches++;
        skillBonus(c, track.id === "bath" ? "Duck launched" : "Breakthrough", 80);
        return;
      }
      c.stun = kind === "paw" ? 0.54 : 0.38;
      c.speed *= 0.52;
      c.boost = 0;
      c.vx = c.x > x ? 3.8 : -3.8;
      impact(c);
      feedback(
        c,
        "hit",
        roller
          ? "Watch the crossing!"
          : kind === "paw"
            ? "Paw tap!"
            : track.id === "toast"
              ? "Sticky jam!"
              : track.id === "sofa"
                ? "Loose marbles!"
                : track.id === "bath"
                  ? "Bath bomb hit!"
                  : "Wet paint!",
      );
    } else if (kind === "pad" && c.air < 0.22) {
      c.boost = Math.max(c.boost, 0.88);
      c.prize += 40;
      feedback(c, "boost", "Turbo strip");
    } else if (kind === "ramp" && c.air < 0.2) {
      c.air = KICKER.height;
      c.vy = item.kick ?? KICK;
      c.jumps++;
      c.hopAt = tick;
      c.ring = false;
      feedback(c, "jump", "Tap Drift to roll", 22);
    } else if (kind === "button" || kind === "sky") {
      const sky = kind === "sky";
      if (sky && c.air < 0.48) return;
      c.buttons++;
      grant(c, sky ? 25 : 10);
      if (sky) {
        c.rings++;
        c.ring = true;
        skillBonus(c, "Gold hoop", 150, "coin");
      } else {
        c.prize += 35;
        feedback(c, "coin");
      }
    }
  }

  function slipstream(c) {
    c.draft = false;
    c.drafting = -1;
    let nearest = 8.6;
    for (const other of cars) {
      const gap = other.distance - c.distance;
      if (gap > 1.65 && gap < nearest && Math.abs(other.x - c.x) < 1.31 && !other.finishAt) {
        nearest = gap;
        c.draft = true;
        c.drafting = other.slot;
      }
    }
  }

  function step(c, input) {
    if (c.finishAt) return;
    const bend = track.bend(c.distance);
    c.brake = input.y < 0;
    if (input.altPressed) c.lastTap = tick;
    const wasLit = c.drift >= DRIFT_READY;
    const slick = c.air <= 0 && track.slick(c.distance, c.x);
    if (slick) c.foamAt = tick;
    const event = drive(c, input, { bend, draft: c.draft, easy, slick });
    c.distance += event.metres;
    if (event.boosted) {
      // A paid burst can punch through a slower pack. A slipstream extends it.
      c.punchUntil = tick + 38;
      if (c.draft) {
        c.boost += 0.28;
        feedback(c, "boost", "Slingshot!");
      } else feedback(c, "boost", "Boost!");
    }
    if (!wasLit && c.drift >= DRIFT_READY) c.snapUntil = tick + SNAP_TICKS;
    if (event.drifted) {
      c.drifts++;
      if (tick <= c.snapUntil) {
        c.perfects++;
        c.boost = Math.max(c.boost, 1.03);
        grant(c, 7);
        const foamy = tick - c.foamAt <= SNAP_TICKS;
        if (foamy) c.foamDrifts++;
        skillBonus(c, foamy ? "Perfect foam drift" : "Perfect drift", 120);
      } else {
        c.prize += 70;
        feedback(c, "boost", "Drift boost");
      }
    }
    if (event.bumped) {
      impact(c);
      feedback(c, "hit", "Rail tap", 25);
    }
    if (event.landed) {
      c.landedAt = tick;
      if (c.rollAt && tick - c.rollAt >= ROLL_TICKS) {
        c.rolls++;
        if (c.ring) c.hoopRolls++;
        c.boost = Math.max(c.boost, c.ring ? 1.04 : 0.59);
        skillBonus(c, c.ring ? "Hoop roll" : "Barrel roll", c.ring ? 175 : 90);
      } else feedback(c, "land");
      c.rollAt = c.hopAt = 0;
      c.ring = false;
    }
    // Process a crossed item once per car and lap, including items closer than
    // one fast tick. A pickup never disappears for a trailing player.
    while (c.next < items.length * LAPS) {
      const item = items[c.next % items.length];
      if (item.d + Math.floor(c.next / items.length) * length > c.distance) break;
      collect(c, item);
      c.next++;
    }
    // Buffer a fresh press just before the lip. Holding a drift from the
    // previous bend cannot trigger a trick, and late presses never half-roll.
    if (c.air > 0 && c.hopAt && !c.rollAt && tick - c.lastTap <= 7 && tick - c.hopAt <= 24) {
      c.rollAt = tick;
      c.rollSide = Math.sign(input.x || c.x || 1);
      feedback(c, "jump", "Barrel roll", 19);
    }
    if (tick > c.comboUntil) c.combo = 0;
    if (c.distance >= c.lap * length) {
      c.lapTimes.push(tick - LIGHTS - c.lastLap);
      c.lastLap = tick - LIGHTS;
      if (c.lap === LAPS) {
        c.finishAt = tick - (c.distance - goal) / Math.max(0.001, event.metres);
        c.distance = goal;
        if (c.slot < players && !firstHome) firstHome = tick;
      } else {
        c.lap++;
        feedback(c, "chime", c.lap === LAPS ? "Final lap" : "Lap " + c.lap, 75);
      }
    }
  }

  function bump(a, b) {
    if (a.finishAt || b.finishAt || Math.abs(a.air - b.air) > 0.78) return;
    const gap = delta(a.distance - b.distance, length);
    if (Math.abs(gap) > 2.12) return;
    const dx = a.x - b.x;
    if (Math.abs(dx) >= 1.37) return;
    const side = dx >= 0 ? 1 : -1;
    const attacker = gap > 0 ? b : a;
    const defender = attacker === a ? b : a;
    if (
      !(team && a.slot < 2 && b.slot < 2) &&
      attacker.punchUntil >= tick &&
      defender.boost <= 0 &&
      defender.stun <= 0 &&
      attacker.speed > defender.speed + 1.2 &&
      attacker.air < 0.25 &&
      defender.air < 0.25 &&
      a.contact < tick &&
      b.contact < tick
    ) {
      attacker.punchUntil = 0;
      attacker.passes++;
      const dir = defender === a ? side : -side;
      defender.x = bound(defender.x + dir * 0.46);
      attacker.x = bound(attacker.x - dir * 0.34);
      defender.vx = dir * 6.4;
      defender.speed *= 0.81;
      defender.stun = 0.16;
      a.contact = b.contact = tick + 24;
      impact(defender);
      feedback(defender, "hit", "Bumped!", 25);
      skillBonus(attacker, "Power pass", 90);
      return;
    }
    if (Math.abs(gap) > 1.48 && Math.abs(dx) < 1.02) {
      const front = gap > 0 ? a : b,
        tail = front === a ? b : a;
      if (front.speed < tail.speed) {
        const impulse = (tail.speed - front.speed) * 0.63;
        front.speed += impulse * 0.65;
        tail.speed -= impulse;
      }
    }
    const push = (1.37 - Math.abs(dx)) * 0.5;
    a.x = bound(a.x + side * push);
    b.x = bound(b.x - side * push);
    if (a.contact > tick || b.contact > tick) return;
    const force = Math.min(3.2, Math.abs(a.vx - b.vx) * 0.31 + 0.8);
    a.vx += side * force;
    b.vx -= side * force;
    a.contact = b.contact = tick + 22;
    if (force > 2) {
      const local = cars[focus];
      if (a === local || b === local) feedback(local, "land");
    }
  }

  function rank() {
    for (const c of cars) {
      c.place = 1;
      for (const other of cars) if (before(other, c)) c.place++;
      c.stars = stars(track.id, c);
      const pace = c.finishAt ? Math.max(0, Math.round(3800 - ((c.finishAt - LIGHTS) * 49) / goal)) : 0;
      const bonus = c.finishAt ? (GRID - c.place) * 470 + pace : 0;
      c.points =
        Math.floor(4000 * Math.min(1, Math.max(0, (c.distance + 4) / (goal + 4)))) +
        c.prize +
        bonus +
        c.stars * 125;
    }
  }

  function score() {
    return team ? cars[0].points + cars[1].points + relays * RELAY_POINTS : cars[0].points;
  }

  function complete() {
    ended = true;
    const [a, b] = cars,
      winner = before(a, b) ? 0 : 1;
    const won = team
      ? a.place + b.place <= 5 && a.finishAt && b.finishAt
      : two
        ? options.coopMode === "local2p" || winner === focus
        : a.place === 1;
    const clock = (c) => (c.finishAt ? raceClock(c.finishAt - LIGHTS) : "DNF");
    const title = team
      ? won
        ? "Team trophy!"
        : "Team finish"
      : two
        ? "P" + (winner + 1) + " wins!"
        : a.place === 1
          ? "First to the tape!"
          : ordinal(a.place) + " place";
    const resultLine = (c) =>
      "P" + (c.slot + 1) + " " + ordinal(c.place) + " · " + clock(c) + " · " + c.points + " pts";
    const teamBonus = relays ? " (+" + relays * RELAY_POINTS + " pts)" : "";
    const detail = two
      ? resultLine(a) +
        "   /   " +
        resultLine(b) +
        (team ? " · " + count(relays, "shared boost") + teamBonus : "")
      : clock(a) +
        " · " +
        count(a.buttons, "button") +
        " · " +
        count(a.drifts, "drift") +
        (a.rolls ? " · " + count(a.rolls, "roll") : "") +
        (a.bestCombo >= 2 ? " · " + a.bestCombo + "× combo" : "") +
        (a.lapTimes.length ? " · Best lap " + raceClock(Math.min(...a.lapTimes)) : "");
    sound(won ? "win" : "lose");
    finish({
      score: two && !team ? cars[winner].points : score(),
      title,
      detail,
      ...(two ? { scores: [a.points, b.points], ...(team ? {} : { winner }) } : {}),
    });
  }

  function update(_dt, p1, p2) {
    if (ended) return;
    tick++;
    if (tick <= LIGHTS) {
      if ((tick - 1) % 48 === 0) sound("chime");
      for (let i = 0; i < players; i++) {
        const input = i === 0 ? p1 : p2;
        cars[i].launch = input?.y > 0 ? cars[i].launch + 1 : 0;
      }
      if (tick === LIGHTS) {
        for (const c of cars) {
          const quick =
            c.slot < players ? c.launch > 0 && c.launch <= 48 : hard || (!easy && c.slot % 3 === 0);
          c.speed = quick ? 13 : 5.8;
          if (quick) {
            c.boost = 0.72;
            feedback(c, "boost", "Quick start");
          }
        }
        sound("boost");
      }
      return;
    }
    for (const c of cars) {
      const input = c.slot < players ? (c.slot === 0 ? p1 : p2) : null;
      if (
        input == null &&
        !c.finishAt &&
        (tick === LIGHTS + 1 || (tick + c.slot) % (hard ? 5 : easy ? 14 : 9) === 0)
      )
        c.ai = botPolicy(c.slot);
      slipstream(c);
    }
    const [a, b] = cars;
    if (
      team &&
      (a.drafting === 1 || b.drafting === 0) &&
      tick - lastRelay > 158 &&
      !a.finishAt &&
      !b.finishAt
    ) {
      lastRelay = tick;
      relays++;
      for (const c of [a, b]) {
        grant(c, 15);
        c.boost = Math.max(0.6, c.boost);
        feedback(c, "boost", "Team boost!");
      }
    }
    for (const c of cars) {
      const input = c.slot === 0 ? p1 : c.slot === 1 && two ? p2 : null;
      step(c, input ?? c.ai);
    }
    for (let i = 0; i < GRID - 1; i++) for (let j = i + 1; j < GRID; j++) bump(cars[i], cars[j]);
    rank();
    if (tick >= LIMIT || (firstHome && (!two || (a.finishAt && b.finishAt) || tick - firstHome >= 900)))
      complete();
  }

  function status() {
    const a = cars[0],
      b = cars[1],
      c = cars[focus];
    const raceTick = tick - LIGHTS;
    const progress =
      (Math.min(LIGHTS, tick) + (Math.max(0, c.distance + 4) * 60) / 20) / (LIGHTS + ((goal + 4) * 60) / 20);
    const hint =
      c.finishAt && !ended
        ? "Finished · " + Math.ceil((firstHome + 900 - tick) / 60) + "s for the other driver"
        : raceTick < 0
          ? "Press gas as 1 lights up for a quick start"
          : raceTick < 45
            ? "Go!"
            : two && options.coopMode === "local2p"
              ? "P1 " +
                (a.finishAt ? "finished" : ordinal(a.place)) +
                "  ·  P2 " +
                (b.finishAt ? "finished" : ordinal(b.place)) +
                (team
                  ? "  ·  " + count(relays, "shared boost")
                  : "  ·  " + Math.round(Math.abs(a.distance - b.distance)) + " m apart")
              : tipFor(track, c);
    return {
      score: team ? score() : c.points,
      primary: ordinal(c.place) + " / " + GRID,
      secondary: c.lap + " / " + LAPS,
      progress: ended ? 1 : Math.min(0.99999, progress),
      hint,
    };
  }

  function inspect() {
    return {
      tick,
      ended,
      stageId: track.id,
      knocks: [...knocks],
      relays,
      firstHome,
      cars: cars.map((c) => ({
        distance: c.distance,
        x: c.x,
        vx: c.vx,
        air: c.air,
        speed: c.speed,
        charge: c.charge,
        drift: c.drift,
        boost: c.boost,
        stun: c.stun,
        lap: c.lap,
        place: c.place,
        buttons: c.buttons,
        drifts: c.drifts,
        jumps: c.jumps,
        faults: c.faults,
        rings: c.rings,
        rolls: c.rolls,
        rollAt: c.rollAt,
        rollSide: c.rollSide,
        perfects: c.perfects,
        passes: c.passes,
        stars: c.stars,
        hoopRolls: c.hoopRolls,
        foamDrifts: c.foamDrifts,
        launches: c.launches,
        combo: c.combo,
        bestCombo: c.bestCombo,
        finishAt: c.finishAt,
        points: c.points,
        lapTimes: [...c.lapTimes],
      })),
    };
  }
  reset();
  return {
    reset,
    update,
    status,
    inspect,
    botPolicy,
    knocks,
    cars,
    track,
    focus,
    team,
    two,
    get tick() {
      return tick;
    },
    get ended() {
      return ended;
    },
  };
}
