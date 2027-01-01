import { course, delta, KICKER, LAPS, pawAt } from "./circuit.js";
import { createDriver, drive } from "./handling.js";

export const GRID = 6;
export const LIGHTS = 144;
const LIMIT = 60 * 210;
const RELAY_POINTS = 75;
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
  let tick, ended, firstHome, relays, lastRelay;

  function reset() {
    tick = 0;
    ended = false;
    firstHome = 0;
    relays = 0;
    lastRelay = -120;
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

  function botPolicy(slot = 0, persona) {
    const c = cars[slot],
      guest = slot < players;
    if (tick < LIGHTS) return { ...controls, y: tick >= LIGHTS - 28 - slot ? 1 : 0 };
    const skill = guest
      ? (persona?.traits?.riskTolerance ?? 0.86)
      : (hard ? 0.82 : easy ? 0.16 : 0.39) + (((slot * 7 + seed) % 5) - 2) * 0.081;
    const lead = 10 + c.speed * 0.36;
    const bend = track.bend(c.distance + 5);
    let target = Math.sin((slot + 1) * 1.79 + c.distance * 0.046) * 1.6 + bend * 1.35;
    for (let n = 0; n < 6; n++) {
      const item = items[(c.next + n) % items.length];
      const ahead = delta(item.d - c.distance, length);
      if (ahead < -0.1 || ahead > lead) break;
      if (item.kind === "spill" || item.kind === "paw") {
        if (item.kind === "paw" || Math.abs(c.x - item.x) < 2.6) target = item.x > 0 ? -1.94 : 2.1;
        break;
      }
      if (skill > 0.39 && (Math.abs(item.x - c.x) < 4.4 || skill > 0.79)) {
        target = item.x;
        break;
      }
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
    const error = bound(target, 3.8) - c.x - c.vx * 0.12;
    const steering = Math.abs(error) > 0.39 ? Math.sign(error) : 0;
    const gas = guest || (tick + slot * 23) % 120 < (skill - 0.13) * 137;
    const action =
      c.boost === 0 &&
      c.charge >= 30 &&
      (guest || (skill > 0.4 && (tick + slot * 41) % 211 < 55)) &&
      Math.abs(bend) < 0.67 &&
      c.stun <= 0;
    return {
      x: steering,
      y: gas ? 1 : 0,
      action,
      pressed: action,
      alt: skill > 0.49 && Math.abs(bend) > 0.38 && (steering * bend > 0 || c.drift > 0.06),
      altPressed: false,
    };
  }

  function collect(c, item) {
    const { kind, x, r } = item;
    if (Math.abs(x - c.x) > r) return;
    if (kind === "spill" || kind === "paw") {
      if (c.air > 0.36 || c.stun > 0 || (kind === "paw" && !pawAt(tick - LIGHTS).hit)) return;
      c.stun = kind === "paw" ? 0.54 : 0.38;
      c.speed *= 0.52;
      c.boost = 0;
      c.vx = c.x > x ? 3.8 : -3.8;
      c.faults++;
      feedback(
        c,
        "hit",
        kind === "paw"
          ? "Paw tap!"
          : track.id === "toast"
            ? "Sticky jam!"
            : track.id === "sofa"
              ? "Loose marbles!"
              : "Wet paint!",
      );
    } else if (kind === "pad" && c.air < 0.22) {
      c.boost = Math.max(c.boost, 0.88);
      c.prize += 40;
      feedback(c, "boost", "Turbo strip");
    } else if (kind === "ramp" && c.air < 0.2) {
      c.air = KICKER.height;
      c.vy = 6.5;
      c.jumps++;
      feedback(c, "jump", "Air time");
    } else if (kind === "button" || kind === "sky") {
      const sky = kind === "sky";
      if (sky && c.air < 0.48) return;
      c.buttons++;
      c.prize += sky ? 150 : 35;
      grant(c, sky ? 25 : 10);
      feedback(c, "coin", sky ? "Sky button +150" : "");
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
    const event = drive(c, input, { bend, draft: c.draft, easy });
    c.distance += event.metres;
    if (event.boosted) feedback(c, "boost", "Boost!");
    if (event.drifted) {
      c.drifts++;
      c.prize += 70;
      feedback(c, "boost", "Drift boost");
    }
    if (event.bumped) {
      c.faults++;
      feedback(c, "hit", "Rail tap", 25);
    }
    if (event.landed) feedback(c, "land");
    // Process a crossed item once per car and lap, including items closer than
    // one fast tick. A pickup never disappears for a trailing player.
    while (c.next < items.length * LAPS) {
      const item = items[c.next % items.length];
      if (item.d + Math.floor(c.next / items.length) * length > c.distance) break;
      collect(c, item);
      c.next++;
    }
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
      const pace = c.finishAt ? Math.max(0, Math.round(3800 - ((c.finishAt - LIGHTS) * 49) / goal)) : 0;
      const bonus = c.finishAt ? (GRID - c.place) * 470 + pace : 0;
      c.points = Math.floor(4000 * Math.min(1, Math.max(0, (c.distance + 4) / (goal + 4)))) + c.prize + bonus;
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
      ? resultLine(a) + "   /   " + resultLine(b) + (team ? " · " + count(relays, "shared boost") + teamBonus : "")
      : clock(a) +
        " · " +
        count(a.buttons, "button") +
        " · " +
        count(a.drifts, "drift") +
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
    const note = c.noteUntil > tick ? c.note : c.draft ? "Drafting" : "";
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
              : note || (c.charge >= 30 ? "Boost ready" : "Collect gold buttons");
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
