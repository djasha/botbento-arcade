import { course, coneX, HALF, LANE, rampHeight, vanAt, WALL } from "./course.js";
import { createReader, LOOK_TICKS, nameOf, people } from "./look.js";

// One fixed 60 Hz simulation for solo runs, split-screen, rooms, replays and
// the leaderboard check. No clocks, no randomness, no trigonometry.
export const LIGHTS = 156; // three chimes and go
export const CHEER = 126; // rolling out past the finish with a fist in the air
export const COMBO = 240; // ticks to link the next trick
const LIMIT = LIGHTS + 60 * 200, GUEST_WAIT = 60 * 12;
export const PACE = { coast: 17.6, tuck: 25.4, wind: 29.3, brake: 7 };
const GRAVITY = 11.4, HOP = 4.75, LAUNCH = 7.2;
export const GRAB_TICKS = 25, SPIN_TICKS = 33;
const DT = 1 / 60;
const grid = slot => 2 - slot * 1.4; // where each skater waits for the lights
const still = Object.freeze({ x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const kmh = v => Math.round(v * 3.6);
export const raceClock = ticks => {
  const tenths = Math.floor(Math.max(0, ticks) / 6);
  return Math.floor(tenths / 600) + ":" + String(Math.floor(tenths / 10) % 60).padStart(2, "0") + "." + (tenths % 10);
};
const before = (a, b) => (a.finishAt !== b.finishAt ? (a.finishAt || Infinity) < (b.finishAt || Infinity)
  : a.d !== b.d ? a.d > b.d : a.slot < b.slot);

export function createRace({ options = {}, finish = () => {}, sound = () => {} } = {}) {
  const track = course(options.stageId ?? options.stage);
  const two = options.coopMode === "online2p" || options.coopMode === "local2p" || options.mode === "botvbot";
  const team = two && options.subMode === "coop";
  const humans = two ? 2 : 1;
  const focus = options.coopMode === "online2p" && options.localSlot === 1 ? 1 : 0;
  const easy = options.difficulty === "relaxed", hard = options.difficulty === "expert";
  const first = people.includes(options.character) ? options.character : people[0];
  const second = people.includes(options.partner) ? options.partner : people[(people.indexOf(first) + 1) % people.length];
  const cast = [first, second];
  // A Co-Op pair races someone neither of them picked.
  if (team) cast.push(people.find(id => id !== first && id !== second));
  const { length } = track;
  const riders = [];
  // Three steadiness settings for a computer rider. They use the same wheels as you.
  const skill = hard ? 0.95 : easy ? 0.35 : 0.68;
  let tick, ended, home, readers, tandem, closing, events;
  const knocked = new Map();

  function reset() {
    tick = tandem = home = closing = 0;
    ended = false;
    knocked.clear();
    readers = [createReader(), createReader()];
    events = 0;
    riders.length = 0;
    cast.forEach((character, slot) => riders.push({
      slot, character, name: nameOf(character), human: slot < humans, look: null,
      d: grid(slot), x: [-2.5, -0.5, 1.2][slot], vx: 0, v: 0, lean: 0,
      air: 0, vy: 0, airTicks: 0, hop: 0, ramp: false, trick: "", trickAt: 0, trickSide: 0, landed: 0, done: 0,
      slide: 0, sliding: false, side: 1, charge: 0, wind: 0, windMax: 1, tuck: false, brake: false, draft: false,
      chain: 0, chainUntil: 0, bestChain: 0, prize: 0, points: 0,
      slides: 0, cones: 0, closeCalls: 0, tricks: 0, spins: 0, tandems: 0, bumps: 0, topSpeed: 0,
      hitAt: -999, safeUntil: 0, landAt: -999, slideAt: -999, tapAt: -999,
      gate: 0, lip: 0, met: 0, place: slot + 1, finishAt: 0,
      note: "", noteAt: -999, noteKind: "", noteId: 0, ai: { ...still },
    }));
  }

  function say(c, text, kind, cue) {
    c.note = text;
    c.noteAt = tick;
    c.noteKind = kind;
    c.noteId = ++events;
    if (cue) feel(c, cue);
  }
  function feel(c, cue) {
    if (c.slot === focus) sound(cue);
    else if (options.coopMode === "local2p" && c.slot === 1 && (cue === "hit" || cue === "boost"))
      options.rumble?.(1, cue === "hit" ? 0.5 : 0.15, 0.32, 110);
  }
  /** A scored moment. Each one within four seconds of the last raises the multiplier. */
  function award(c, name, value, cue = "coin") {
    c.chain = tick <= c.chainUntil ? Math.min(5, c.chain + 1) : 1;
    c.chainUntil = tick + COMBO;
    c.bestChain = Math.max(c.bestChain, c.chain);
    const total = value * c.chain;
    c.prize += total;
    say(c, name + " +" + total + (c.chain > 1 ? " ×" + c.chain : ""), "score", cue);
    return total;
  }
  function spill(c, name, keep) {
    c.v *= keep;
    c.chain = c.chainUntil = 0;
    c.charge = c.wind = 0;
    c.sliding = false;
    c.hitAt = tick;
    c.bumps++;
    say(c, name, "bump", "hit");
  }

  function release(c, clean) {
    c.sliding = false;
    const power = c.charge;
    c.charge = 0;
    if (!clean || power < 0.3) return;
    c.slides++;
    c.wind = c.windMax = 0.45 + power * 0.85;
    award(c, "Slide", Math.round((power * 240) / 10) * 10, "boost");
    c.strong = power >= 0.85;
  }

  function ride(c, input) {
    const bend = track.bend(c.d), grade = track.grade(c.d);
    const grounded = c.air <= 0;
    const dizzy = tick - c.hitAt < 26;
    c.lean += (clamp(input.x || 0, -1, 1) - c.lean) * 0.17;
    c.tuck = input.y > 0 && grounded && !dizzy;
    c.brake = input.y < 0 && grounded;

    // Powerslide.
    const hold = input.alt && grounded && !dizzy && c.v > 9.5;
    if (hold && !c.sliding && !c.finishAt) {
      c.sliding = true;
      c.charge = 0;
      c.slideAt = tick;
      c.side = input.x ? Math.sign(input.x) : Math.abs(bend) > 0.003 ? Math.sign(bend) : c.lean < 0 ? -1 : 1;
      if (c.slot === focus) sound("land");
    } else if (c.sliding && !hold) release(c, !dizzy && grounded);
    if (c.sliding) {
      if (input.x && Math.abs(c.lean) > 0.55) c.side = Math.sign(c.lean);
      const into = bend * c.side > 0 ? Math.min(1.15, Math.abs(bend) * 58) : 0;
      c.charge = Math.min(1.5, c.charge + DT * (0.1 + into * 0.62));
    }
    c.slide += ((c.sliding ? 1 : 0) - c.slide) * 0.2;

    // Speed. The hill does most of the work.
    const hill = (grade - 0.05) * 46;
    let goal = c.brake ? PACE.brake : (c.tuck ? PACE.tuck : PACE.coast) + hill;
    let pull = c.brake ? 1.5 : c.v < goal ? (c.v < 9 ? 1.05 : 0.62) : 0.42;
    if (c.draft && !c.brake) goal += 1.5;
    if (c.sliding) { goal = Math.min(goal * 0.93, 22.6); pull = 0.7; }
    if (c.wind > 0) {
      c.wind = Math.max(0, c.wind - DT);
      if (!c.brake) { goal = PACE.wind + hill; pull = 2.3; }
    }
    if (!c.human) goal *= c.pace;
    if (Math.abs(c.x) > HALF + 0.1) goal = Math.min(goal, 15);
    if (c.finishAt) { goal = 8.5; pull = 0.8; }
    if (!grounded) pull *= 0.25;
    c.v += (goal - c.v) * pull * DT;
    c.topSpeed = Math.max(c.topSpeed, c.v);

    // Carving pushes across the road and the bend pushes back. Wheels that are
    // sliding already ignore most of that push.
    const bite = (3.1 + c.v * 0.185) * (c.tuck ? 0.76 : 1) * (c.sliding ? 1.06 : 1) * (grounded ? 1 : 0.45) * (dizzy ? 0.4 : 1);
    const push = bend * c.v * c.v * (c.sliding ? 0.08 : c.brake ? 0.26 : grounded ? 0.42 : 0.1);
    c.vx += (c.lean * bite - push - c.vx) * (c.sliding ? 0.1 : 0.14);
    c.x += c.vx * DT;
    if (Math.abs(c.x) > WALL) {
      const side = Math.sign(c.x), into = c.vx * side;
      c.x = side * WALL;
      c.vx = -side * Math.min(2.6, 0.4 + Math.abs(c.vx) * 0.3);
      if (into > 2.4 && tick - c.tapAt > 40 && !c.finishAt) {
        c.tapAt = tick;
        spill(c, side > 0 ? "Rail tap" : "Kerb tap", 0.8);
      }
    }
    const from = c.d;
    c.d += c.v * DT;
    // Travelling on the inside of a bend is shorter.
    c.d += c.v * DT * clamp(c.x * bend, -0.12, 0.12);

    // Ollies, kickers and what you do in the air.
    if (grounded) {
      c.airTicks = 0;
      const ramp = track.ramps[c.lip];
      if (ramp && c.d >= ramp.d) {
        c.lip++;
        if (Math.abs(c.x - ramp.x) < ramp.half && c.v > 8) {
          if (c.sliding) release(c, true);
          c.air = 0.72;
          c.vy = LAUNCH;
          c.ramp = true;
          c.hop++;
          c.trick = "";
          c.done = 0;
          say(c, "Big air!", "air", "jump");
        }
      } else if (input.pressed && !dizzy && c.v > 5 && !c.finishAt) {
        if (c.sliding) release(c, true);
        c.air = Math.max(0.02, rampHeight(track, c.d, c.x));
        c.vy = HOP;
        c.ramp = false;
        c.hop++;
        c.trick = "";
        c.done = 0;
        feel(c, "jump");
      }
    } else {
      c.airTicks++;
      const age = tick - c.trickAt;
      const over = c.trick && age >= (c.trick === "spin" ? SPIN_TICKS : GRAB_TICKS);
      if (input.pressed && c.airTicks > 4 && (!c.trick || over)) {
        if (over) c.done++;
        c.trick = input.x ? "spin" : "grab";
        c.trickSide = input.x ? Math.sign(input.x) : 1;
        c.trickAt = tick;
        if (c.slot === focus) sound("jump");
      }
      c.vy -= GRAVITY * DT;
      c.air += c.vy * DT;
      if (c.air <= 0) land(c);
    }
    if (c.lip < track.ramps.length && track.ramps[c.lip].d < c.d) c.lip++;

    // Cones. A clean row pays, a clipped one scatters.
    while (c.gate < track.gates.length && track.gates[c.gate].d <= c.d) {
      const gate = track.gates[c.gate];
      if (gate.d > from && !knocked.has(c.gate) && !c.finishAt) {
        const inside = Math.abs(c.x - gate.x) < gate.half + 0.5;
        if (inside && c.air > 0.3) {
          c.cones++;
          award(c, "Over the cones", 240);
        } else if (c.air <= 0.3) {
          for (let i = 0; i < gate.count; i++) if (Math.abs(coneX(gate, i) - c.x) < 0.42) {
            knocked.set(c.gate, { tick, x: c.x, v: c.v });
            spill(c, "Cone clipped", 0.8);
            break;
          }
        }
      }
      c.gate++;
    }
  }

  function land(c) {
    c.air = 0;
    c.vy = 0;
    c.landAt = tick;
    c.ramp = false;
    const age = tick - c.trickAt, length = c.trick === "spin" ? SPIN_TICKS : GRAB_TICKS;
    if (c.trick && age < length - 3) {
      c.trick = "";
      c.chain = c.chainUntil = 0;
      c.v *= 0.84;
      c.hitAt = tick - 8;
      say(c, "Sketchy landing", "bump", "hit");
      return;
    }
    if (c.trick) {
      c.done++;
      c.tricks += c.done;
      const spin = c.trick === "spin";
      if (spin) c.spins++;
      const extra = c.done > 1 ? 160 * (c.done - 1) : 0;
      award(c, spin ? "360 Spin" : "Grab", (spin ? 300 : 220) + extra, "coin");
      c.trick = "";
    } else feel(c, "land");
    c.done = 0;
  }

  function traffic(c, before) {
    if (c.finishAt) return;
    const t = tick - LIGHTS;
    while (c.met < track.vans.length) {
      const van = track.vans[c.met], gap = vanAt(van, t) - c.d, across = Math.abs(c.x - van.x);
      if (gap > 2.3) return;
      if (across < 1.2 && c.air < 1.25 && tick >= c.safeUntil) {
        const side = c.x < van.x ? -1 : 1;
        spill(c, "Van bump", 0.5);
        c.vx = side * 5.4;
        c.x = clamp(van.x + side * 1.3, -WALL, WALL);
        c.safeUntil = tick + 80;
        c.met++;
        return;
      }
      if (gap > 0) return;
      if (across < 2.45 && tick >= c.safeUntil) {
        c.closeCalls++;
        award(c, "Close Call", 250);
      }
      c.met++;
    }
  }

  function jostle(a, b) {
    const gap = a.d - b.d, dx = a.x - b.x;
    if (Math.abs(gap) > 1.25 || Math.abs(dx) > 0.85 || Math.abs(a.air - b.air) > 0.8) return;
    const side = dx >= 0 ? 1 : -1, push = (0.85 - Math.abs(dx)) * 0.5;
    a.x = clamp(a.x + side * push, -WALL, WALL);
    b.x = clamp(b.x - side * push, -WALL, WALL);
    a.vx += side * 0.7;
    b.vx -= side * 0.7;
  }

  /** Steering for a computer rider, a dropped guest and the pace bot. Writes to `o` when given one. */
  function botPolicy(slot = 0, persona, o = {}) {
    const c = riders[slot], t = tick - LIGHTS;
    if (!c || t < 0) return still;
    const sharp = c.human ? clamp(persona?.traits?.riskTolerance ?? skill, 0.2, 1) : skill;
    const bend = track.bend(c.d + c.v * 0.35), here = track.bend(c.d);
    const wave = (((Math.floor(c.d / 64) + slot * 3) * 7) % 5) - 2;
    let want = -LANE + wave * 0.28 + clamp(bend * 62, -0.9, 1.3);
    let hop = false, spin = false;
    const gate = track.gates[c.gate], ahead = gate ? gate.d - c.d : 99;
    if (ahead < 34 && ahead > -1 && !knocked.has(c.gate)) {
      const clears = (c.gate + slot) % 3 !== 0 || sharp >= 0.8;
      want = clears ? gate.x : gate.x - gate.half - 1.1 < -WALL + 0.5 ? gate.x + gate.half + 1.15 : gate.x - gate.half - 1.1;
      hop = clears && Math.abs(c.x - gate.x) < gate.half + 0.4 && ahead < c.v * 0.34 && ahead > c.v * 0.08;
    }
    const ramp = track.ramps[c.lip], lip = ramp ? ramp.d - c.d : 99;
    if (lip < 42 && lip > 0 && ((c.lip + slot) % 2 === 0 || sharp > 0.6)) want = ramp.x;
    const van = track.vans[c.met];
    if (van) {
      const gap = vanAt(van, t) - c.d;
      if (gap > 0 && gap < 62) want = sharp > 0.55 && gap < 44 && (c.met + slot) % 2 === 0 && ahead > 30 ? 0.42 : Math.min(want, -0.8);
    }
    for (const near of riders) if (near !== c && near.d > c.d && near.d - c.d < 5 && Math.abs(near.x - want) < 1 && near.v < c.v) want = near.x - 1.35 < -WALL + 0.6 ? near.x + 1.35 : near.x - 1.35;
    const sweep = Math.abs(bend) > 0.0088 && Math.abs(here) > 0.006;
    const error = want - c.x - c.vx * 0.14 + (c.sliding ? bend * 20 : bend * c.v * c.v * 0.045);
    const x = Math.abs(error) > (sharp >= 0.8 ? 0.2 : 0.34) ? Math.sign(error) : 0;
    const slide = c.air <= 0 && c.v > 13 && !hop && ahead > c.v * 0.5 && lip > c.v * 0.5 &&
      (c.sliding ? Math.abs(here) > 0.0042 && c.charge < (sharp >= 0.8 ? 1.42 : 1.1) : sweep && sharp > 0.3);
    const fly = c.air > 0.5 && c.vy > 1 && !c.trick && c.airTicks > 4 && (c.ramp || sharp > 0.9) && sharp > 0.5;
    spin = fly && c.ramp;
    const gas = Math.abs(here) < 0.0125 + sharp * 0.008 || slide;
    const jump = hop || fly;
    o.x = spin ? (c.slot % 2 ? -1 : 1) : x;
    o.y = gas ? 1 : 0;
    o.action = o.pressed = jump;
    o.alt = slide;
    o.altPressed = slide && !c.sliding;
    return o;
  }

  function rank() {
    for (const c of riders) {
      c.place = 1;
      for (const o of riders) if (o !== c && before(o, c)) c.place++;
      const time = c.finishAt ? Math.max(0, Math.round((135 - (c.finishAt - LIGHTS) / 60) * 45)) : 0;
      const win = c.finishAt && c.place === 1 ? 1500 : 0;
      c.points = Math.floor(Math.min(c.d, length) * 1.2) + c.prize + time + win;
    }
  }
  const total = () => (team ? riders[0].points + riders[1].points : riders[0].points);

  function complete() {
    ended = true;
    const [a, b] = riders;
    const clock = c => (c.finishAt ? raceClock(c.finishAt - LIGHTS) : "DNF");
    const winner = before(a, b) ? 0 : 1;
    const won = team ? a.place === 1 || b.place === 1 : two ? options.coopMode === "local2p" || winner === focus : a.place === 1;
    const title = team ? (won ? "You beat " + riders[2].name + "!" : riders[2].name + " got there first")
      : two ? "P" + (winner + 1) + " wins!"
      : !a.finishAt ? "Out of daylight"
      : won ? "First to the harbour!" : b.name + " wins this one";
    const detail = two
      ? [a, b].map(c => "P" + (c.slot + 1) + " " + clock(c) + " · " + c.points + " pts").join("   /   ") + (team && tandem ? " · " + tandem + " tandem" + (tandem > 1 ? "s" : "") : "")
      : [clock(a), a.slides + (a.slides === 1 ? " slide" : " slides"), a.cones + (a.cones === 1 ? " cone row" : " cone rows"),
        a.tricks + (a.tricks === 1 ? " trick" : " tricks"), "top speed " + kmh(a.topSpeed) + " km/h", ...(a.bestChain > 1 ? ["best combo ×" + a.bestChain] : [])].join(" · ");
    sound(won ? "win" : "lose");
    finish({
      score: two && !team ? riders[winner].points : total(), title, detail,
      ...(two ? { scores: [a.points, b.points], ...(team ? {} : { winner }) } : {}),
    });
  }

  function update(_dt, p1, p2) {
    if (ended) return;
    tick++;
    if (tick <= LIGHTS) {
      if (tick <= LOOK_TICKS) for (let i = 0; i < humans; i++) {
        const look = readers[i].push(i ? p2 : p1);
        if (look) riders[i].look = look;
      }
      if (tick === LIGHTS) {
        for (const c of riders) c.v = 4.6;
        sound("boost");
      } else if (tick % 48 === 12) sound("chime");
      return;
    }
    const lead = riders[humans === 1 ? 0 : before(riders[0], riders[1]) ? 0 : 1];
    for (const c of riders) {
      c.draft = false;
      for (const o of riders) if (o !== c && !o.finishAt && o.d - c.d > 1.5 && o.d - c.d < 10 && Math.abs(o.x - c.x) < 1.2) c.draft = true;
      // A computer rival waits a little when far ahead and digs in when behind.
      if (!c.human) c.pace = (hard ? 1.005 : easy ? 0.9 : 0.965) - clamp((c.d - lead.d - 12) * 0.0016, -0.045, 0.075);
      const input = c.slot === 0 ? p1 : c.slot === 1 && two ? p2 : null;
      if (input == null && (tick === LIGHTS + 1 || (tick + c.slot) % (hard ? 3 : easy ? 9 : 5) === 0)) botPolicy(c.slot, undefined, c.ai);
      else if (input == null && c.ai.pressed) c.ai.action = c.ai.pressed = false;
    }
    for (const c of riders) {
      const input = c.finishAt ? still : (c.slot === 0 ? p1 : c.slot === 1 && two ? p2 : null) ?? c.ai;
      ride(c, input);
      traffic(c);
      if (tick > c.chainUntil && c.chain) c.chain = 0;
      if (!c.finishAt && c.d >= length) {
        c.finishAt = tick - (c.d - length) / Math.max(0.001, c.v * DT);
        if (c.sliding) release(c, true);
        say(c, c.human || !two ? "Finish!" : "", "finish");
        if (c.slot === focus) sound("chime");
        if (c.human && !home) home = tick;
      }
    }
    for (let i = 0; i < riders.length - 1; i++) for (let j = i + 1; j < riders.length; j++) jostle(riders[i], riders[j]);
    if (team) {
      const [a, b] = riders;
      if (a.slide > 0.7 && b.slide > 0.7 && Math.abs(a.d - b.d) < 9 && tick >= closing) {
        closing = tick + 220;
        tandem++;
        for (const c of [a, b]) { c.tandems++; award(c, "Tandem", 200, "boost"); }
      }
    }
    rank();
    const [a, b] = riders;
    const settled = two ? a.finishAt && b.finishAt ? Math.max(a.finishAt, b.finishAt) + CHEER : home ? home + GUEST_WAIT : Infinity
      : a.finishAt ? a.finishAt + CHEER : Infinity;
    if (tick >= LIMIT || tick >= settled) complete();
  }

  /** Metres between a rider and the one they are racing. Positive when ahead. */
  const gapOf = slot => riders[slot].d - riders[team ? 2 : slot ? 0 : 1].d;
  const rivalOf = slot => riders[team ? 2 : slot ? 0 : 1];
  function status() {
    const c = riders[focus], other = rivalOf(focus), gap = Math.round(gapOf(focus));
    const from = grid(c.slot), share = (Math.min(LIGHTS, tick) * 0.1 + clamp(c.d, from, length) - from) / (LIGHTS * 0.1 + length - from);
    const waiting = c.finishAt && !ended && two ? "Finished. " + Math.max(0, Math.ceil((home + GUEST_WAIT - tick) / 60)) + "s for the other skater" : "";
    return {
      score: team ? total() : c.points,
      primary: gap === 0 ? "Level" : Math.abs(gap) + " m " + (gap > 0 ? "ahead" : "behind"),
      secondary: kmh(c.v) + " km/h",
      progress: ended ? 1 : Math.min(0.99999, share),
      hint: waiting || (tick < LIGHTS ? other.name + " is ready. Tuck to gain speed" : ""),
    };
  }
  function inspect() {
    return {
      tick, ended, stageId: track.id, tandem, knocked: [...knocked].map(([gate, hit]) => [gate, hit.tick]),
      riders: riders.map(c => ({
        slot: c.slot, character: c.character, look: c.look && { ...c.look }, d: c.d, x: c.x, vx: c.vx, v: c.v, air: c.air, trick: c.trick,
        sliding: c.sliding, slide: c.slide, trickAt: c.trickAt, noteAt: c.noteAt, charge: c.charge, wind: c.wind, chain: c.chain, bestChain: c.bestChain, prize: c.prize, points: c.points,
        slides: c.slides, cones: c.cones, closeCalls: c.closeCalls, tricks: c.tricks, spins: c.spins, bumps: c.bumps,
        place: c.place, finishAt: c.finishAt, met: c.met, gate: c.gate, note: c.note,
      })),
    };
  }
  reset();
  return {
    reset, update, status, inspect, botPolicy, riders, track, knocked, focus, two, team, gapOf, rivalOf,
    get tick() { return tick; }, get ended() { return ended; },
  };
}
