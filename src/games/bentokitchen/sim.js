import { meta } from "./meta.js";
import { recipes } from "./campaign.js";
import * as bistro from "./bistro.js";
export { recipes };

// Each carried ingredient is its own state machine. No hidden station timers.
export const prep = {
  fish: ["board", "salmon", 41],
  shrimp: ["board", "peeled", 35],
  peeled: ["wok", "tempura", 57],
  stock: ["pot", "broth", 62],
};
export const source = { salmon: "fish", tempura: "shrimp", broth: "stock" };
export const stages = [
  { name: "Harbor Bento Stall", menu: ["onigiri", "sashimi", "tempura"], stars: [200, 1000, 3200] },
  { name: "Bamboo Express Train", menu: ["ramen", "tempura", "sashimi", "onigiri"], stars: [300, 1250, 2900] },
  { name: "Sakura Night Market", menu: ["golden", "ramen", "tempura", "sashimi", "onigiri"], stars: [500, 1800, 4200] },
];
// The two stages after the classic three open the growing bistro instead.
export const isBistro = (id) => id === "story" || id === "cozy";
// Difficulty sets the ticket clock, the combo window, the tip pool, the payout
// and the star goals together. Prep times never change, so a rhythm learned on
// Relaxed still holds on Expert.
export const tuning = {
  relaxed: { pace: 1.4, chain: 1.25, tip: 40, rate: 0.8, goal: 0.85, helper: 0.64 },
  standard: { pace: 1, chain: 1, tip: 40, rate: 1, goal: 1, helper: 0.56 },
  expert: { pace: 0.64, chain: 0.75, tip: 80, rate: 1.25, goal: 1.25, helper: 0.56 },
};
export const supplies = ["rice", "nori", "fish", "shrimp", "noodles", "stock", "egg", "garnish"];
export const labels = {
  fish: "Salmon",
  peeled: "Cut shrimp",
  board: "Chop",
  pot: "Simmer",
  wok: "Fry",
  pass: "Serve",
  shelf: "Set down",
  belt: "Belt",
  a: "Tray A",
  b: "Tray B",
  seared: "Seared salmon",
  dumpling: "Dumplings",
  potsticker: "Crispy gyoza",
  leaf: "Tea leaf",
  tea: "Yuzu tea",
  brew: "Brew",
  crate: "Herb crate",
  desk: "Bistro book",
  plot: "Garden bed",
};
export const label = (item, key = bistro.base(item)) => labels[key] ?? recipes[key]?.name ?? key[0].toUpperCase() + key.slice(1);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sq = (x, z) => x * x + z * z;
const distance = (a, b) => sq(a.x - b.x, a.z - b.z);
const plate = (s) => s.key === "a" || s.key === "b";
const ticket = (state, s) => state.orders[s.key === "a" ? 0 : 1];
export const ready = (o) => o.parts.length === recipes[o.dish].needs.length;
const accepts = (o, item) => !o.taken && recipes[o.dish].needs.includes(item) && !o.parts.includes(item);
const result = (item) => (prep[item] ? result(prep[item][1]) : item);
const needed = (state, item) => accepts(state.orders[0], result(item)) || accepts(state.orders[1], result(item));
const side = (x) => (x < 0 ? -1 : 1);
const round = (n) => Math.round(n * 10000) / 10000;

function layout(level) {
  const stations = [];
  const add = (key, x, z) => stations.push({ key, x, z, item: null });
  ["rice", "nori", "fish", "pass", "board", "shrimp", "wok"].forEach((k, i) => add(k, (i - 3) * 1.5, -3));
  add("pot", -5.35, -1.38);
  add("stock", -5.35, 0);
  add("noodles", -5.35, 1.38);
  add(level === 2 ? "wok" : "shelf", 5.35, -1.38);
  add("garnish", 5.35, 0);
  add("egg", 5.35, 1.38);
  add("a", 1.55, 3);
  add("b", 3.15, 3);
  add("shelf", -2.4, 3);
  if (level === 1) add("belt", 0, 0);
  return stations;
}

// Is this counter the next step for whatever the chef is holding?
export function wants(state, p, s) {
  if (state.camp) return bistro.wants(state, p, s);
  if (p.orderId) return s.key === "pass";
  if (plate(s)) {
    const o = ticket(state, s);
    return p.hand ? accepts(o, p.hand) : ready(o) && !o.taken;
  }
  return !!p.hand && prep[p.hand]?.[0] === s.key && needed(state, p.hand);
}
// The same, plus the belt when the next step is on the far side of the train.
export function guides(state, p, s) {
  if (s.key !== "belt") return wants(state, p, s);
  if (!p.hand || s.item || p.orderId) return false;
  let across = false;
  for (const q of state.stations)
    if (wants(state, p, q)) {
      if (side(q.x) === side(p.x)) return false;
      across = true;
    }
  return across;
}

// Reach is measured from the chef, then pulled toward the counter they face and
// toward the one their food belongs on. The pull is small enough that a chef
// standing at a counter and facing it always selects it.
const REACH = 1.42,
  PULL = 0.35,
  FACE = 0.15;
export function nearest(state, p) {
  if (state.camp) return bistro.nearest(state, p);
  let best,
    min = REACH;
  for (const s of state.stations) {
    const x = s.x - p.x,
      z = s.z - p.z,
      d = Math.sqrt(sq(x, z));
    if (d > REACH + PULL + FACE) continue;
    const reach = d - (d ? (FACE * (x * p.dx + z * p.dz)) / d : 0) - (wants(state, p, s) ? PULL : 0);
    if (reach < min) {
      min = reach;
      best = s;
    }
  }
  return best;
}

export function createSimulation({ seed = 1, stageId, stage, finish, options = {}, difficulty = options.difficulty } = {}) {
  const id = stageId ?? options.stageId ?? options.stage ?? stage?.id ?? stage;
  const level = Math.max(
    0,
    meta.coop.stages.findIndex((k) => k.id === id),
  );
  const tune = Object.hasOwn(tuning, difficulty ?? "") ? tuning[difficulty] : tuning.standard;
  if (isBistro(id)) return bistro.createBistro({ seed, level, stageId: id, finish, options, tune });
  const config = stages[level],
    train = level === 1;
  const goals = config.stars.map((n) => Math.round(n * tune.goal));
  const chainLimit = Math.round(60 * (level === 2 ? 18 : 24) * tune.chain),
    feverLimit = 60 * (level === 2 ? 24 : 16);
  const state = {};
  const emit = (kind, p, extra = {}) => state.events.push({ kind, slot: p.slot, x: p.x, z: p.z, ...extra });
  let rng, sequence;
  function order(other) {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    const menu = config.menu;
    // The low bits of this generator repeat every few draws. Use the high ones.
    let dish = menu[sequence < menu.length ? sequence : (rng >>> 16) % menu.length];
    if (dish === other?.dish) dish = menu[(menu.indexOf(dish) + 1) % menu.length];
    const limit = Math.round((58 - 6 * level + (recipes[dish].value >= 200 ? 7 : 0)) * 60 * tune.pace);
    return { id: ++sequence, dish, parts: [], ticks: limit, limit, taken: false };
  }
  function reset() {
    rng = seed >>> 0;
    sequence = 0;
    Object.assign(state, {
      mode: "rush",
      level,
      stageId: meta.coop.stages[level].id,
      frame: 0,
      total: 7200,
      score: 0,
      served: 0,
      expired: 0,
      combo: 0,
      chain: 0,
      fever: 0,
      stars: 0,
      goals,
      chainLimit,
      feverLimit,
      finished: false,
      events: [],
      bridge: 0,
      chefs: [0, 1].map((slot) => ({
        slot,
        x: slot ? 1.38 : -1.38,
        z: 0.28,
        dx: 0,
        dz: 1,
        moving: false,
        hand: null,
        orderId: null,
        work: 0,
        prep: null,
        task: null,
        action: false,
        alt: false,
        dash: 0,
        cool: 0,
        wait: 0,
        last: -1000,
        warn: -1000,
      })),
      stations: layout(level),
      orders: [order(), order()],
    });
  }
  reset();
  const at = (key) => state.stations.find((s) => s.key === key);
  function replace(o) {
    const i = state.orders.indexOf(o);
    state.orders[i] = order(state.orders[1 - i]);
    for (const p of state.chefs)
      if (p.orderId === o.id) {
        p.hand = null;
        p.orderId = null;
      }
    emit("order", state.stations.find((s) => s.key === (i ? "b" : "a")), { slot: -1, tray: i });
  }
  function serve(p) {
    const o = state.orders.find((k) => k.id === p.orderId);
    if (!o) return;
    state.combo = state.chain ? state.combo + 1 : 1;
    state.chain = chainLimit;
    if (state.combo % 3 === 0) {
      state.fever = feverLimit;
      emit("fever", p);
    }
    const tip = Math.ceil((tune.tip * o.ticks) / o.limit);
    const points = Math.round((recipes[o.dish].value + tip) * tune.rate) * (state.fever ? 2 : 1);
    const stars = state.stars;
    state.score += points;
    state.stars = goals.filter((n) => state.score >= n).length;
    state.served++;
    emit("serve", p, { points, dish: o.dish });
    if (state.stars > stars) emit("star", p, { stars: state.stars });
    replace(o);
  }
  function put(p, s) {
    if (plate(s)) {
      const o = ticket(state, s);
      if (!accepts(o, p.hand)) return false;
      o.parts.push(p.hand);
    } else if (s.key === "belt" && s.item) {
      [p.hand, s.item] = [s.item, p.hand];
      emit("swap", p);
      return true;
    } else if ((s.key === "shelf" || s.key === "belt") && !s.item) {
      s.item = p.hand;
    } else return false;
    emit("plate", p, { item: p.hand, to: s.key });
    p.hand = null;
    return true;
  }
  function interact(p, s) {
    if (!s) return;
    if (p.orderId) {
      if (s.key === "pass") serve(p);
      else emit("miss", p);
      return;
    }
    if (supplies.includes(s.key)) {
      // One stray tap beside the board must not throw away finished prep.
      // Tap twice to discard it anyway.
      if (p.hand && !supplies.includes(p.hand) && needed(state, p.hand) && state.frame - p.warn > 45) {
        p.warn = state.frame;
        emit("miss", p);
        return;
      }
      p.warn = -1000;
      // A second tap returns the item. Picking a different supply swaps it.
      p.hand = p.hand === s.key ? null : s.key;
    } else if (p.hand) {
      if (!put(p, s) && prep[p.hand]?.[0] !== s.key) emit("miss", p);
      return;
    } else if (plate(s)) {
      const o = ticket(state, s);
      if (!ready(o) || o.taken) return;
      o.taken = true;
      p.orderId = o.id;
      p.hand = o.dish;
    } else if (s.item) {
      p.hand = s.item;
      s.item = null;
    } else return;
    emit("pick", p, { item: p.hand });
  }
  // Forgiving cones, widest for a teammate. Distance opens them further.
  function aims(p, q, width, spread) {
    const x = q.x - p.x,
      z = q.z - p.z,
      d = x * p.dx + z * p.dz;
    return d > 0.15 && d < 9 && Math.abs(x * p.dz - z * p.dx) < width + d * spread;
  }
  const open = (p, s) => (plate(s) ? accepts(ticket(state, s), p.hand) : (s.key === "shelf" || s.key === "belt") && !s.item);
  function toss(p, auto) {
    const mate = state.chefs[1 - p.slot],
      item = p.hand,
      across = train && p.moving && p.x * p.dx < 0;
    const free = !mate.hand && (!auto || state.frame - mate.last < 150);
    let dest,
      pass = free && aims(p, mate, auto ? 0.72 : 1, auto ? 0.2 : 0.3);
    if (!pass && !p.orderId) {
      for (const s of state.stations)
        if (open(p, s) && aims(p, s, 0.72, 0.2) && (!dest || distance(s, p) < distance(dest, p))) dest = s;
    }
    // Any other throw toward the far side of the train finds a free teammate
    // there, then the belt.
    if (!pass && !dest && across) {
      pass = free && !auto && mate.x * p.x < 0;
      if (!pass && !p.orderId && !at("belt").item) dest = at("belt");
    }
    if (pass) {
      mate.hand = p.hand;
      mate.orderId = p.orderId;
      p.hand = p.orderId = null;
      emit("toss", p, { item, tx: mate.x, tz: mate.z, to: mate.slot });
      return;
    }
    if (!dest) return emit("miss", p);
    if (plate(dest)) ticket(state, dest).parts.push(item);
    else dest.item = item;
    p.hand = null;
    emit("toss", p, { item, tx: dest.x, tz: dest.z, at: dest.key });
  }
  function face(p, s) {
    const d = Math.sqrt(distance(p, s));
    if (!d) return;
    p.dx = round((s.x - p.x) / d);
    p.dz = round((s.z - p.z) / d);
  }
  function move(p, input, auto) {
    if (auto && p.wait > 0) {
      p.wait--;
      p.moving = false;
      p.task = null;
      return;
    }
    if (!auto) p.wait = 0;
    const x = clamp(input.x || 0, -1, 1),
      z = clamp(-input.y || 0, -1, 1);
    const n = Math.sqrt(sq(x, z));
    const pressed = input.pressed || (input.action && !p.action);
    const altPressed = input.altPressed || (input.alt && !p.alt);
    p.action = !!input.action;
    p.alt = !!input.alt;
    p.moving = n > 0.12;
    if (p.moving || pressed || altPressed || p.alt) p.last = state.frame;
    if (p.cool) p.cool--;
    // Holding Prep at the right counter plants the chef there. A stick that is
    // still leaning toward the counter neither slides past it nor throws the
    // food. Pushing away always leaves.
    const task = prep[p.hand];
    let bench = task && (p.alt || altPressed) ? nearest(state, p) : null;
    if (bench && (bench.key !== task[0] || (p.moving && x * (bench.x - p.x) + z * (bench.z - p.z) < 0))) bench = null;
    if (bench) {
      p.moving = false;
      face(p, bench);
    }
    if (p.moving) {
      p.dx = round(x / n);
      p.dz = round(z / n);
    }
    if (altPressed && !bench) {
      if (p.hand) toss(p, auto);
      else if (p.moving && !p.cool) {
        p.dash = 8;
        p.cool = 35;
        emit("dash", p);
      }
    }
    if (p.moving) {
      const step = p.dash ? 0.205 : (state.fever ? 0.112 : 0.087) * Math.min(1, n) * (auto ? tune.helper : 1);
      let nx = clamp(round(p.x + p.dx * step), -4.46, 4.46);
      if (train) {
        const gap = !p.hand && Math.abs(p.z - state.bridge) < 0.76;
        if (!gap && Math.abs(nx) < 0.57) nx = side(p.x) * 0.57;
      }
      p.x = nx;
      p.z = clamp(round(p.z + p.dz * step), -2.14, 2.14);
    }
    if (p.dash) p.dash--;
    if (pressed) {
      const oldId = p.orderId,
        s = nearest(state, p);
      if (s && !p.moving) face(p, s);
      interact(p, s);
      if (auto) p.wait = oldId && !p.orderId ? 61 : 24;
    }
    p.task = null;
    if (bench && p.hand === p.prep) {
      p.task = bench.key;
      const rate = state.fever ? 2 : 1;
      p.work += rate;
      if (p.work % 12 < rate) emit(bench.key === "board" ? "chop" : "sizzle", p, { at: bench.key });
      if (p.work >= task[2]) {
        p.hand = task[1];
        p.task = null;
        if (auto) p.wait = 15;
        emit("done", p, { item: p.hand });
      }
    }
    // Half-finished prep survives a step away and ends when the food leaves.
    if (p.prep !== p.hand) {
      p.prep = p.hand;
      p.work = 0;
    }
  }

  // Choose a reachable job every tick. Replanning also covers a partner
  // taking an ingredient, a ticket expiring, and mid-shift disconnects.
  // Each seat borrows one plan object, valid until that seat plans again.
  const plans = [0, 1].map(() => ({ x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false }));
  function plan(p, x = 0, y = 0, button) {
    const out = plans[p.slot];
    out.x = x;
    out.y = y;
    out.alt = button === "alt";
    out.pressed = button === "pressed";
    out.altPressed = button === "altPressed";
    return out;
  }
  const toward = (d) => (Math.abs(d) < 0.08 ? 0 : side(d));
  function walk(p, x, z) {
    return plan(p, toward(x - p.x), toward(p.z - z));
  }
  function go(p, s, button = "pressed") {
    const x = clamp(s.x, -4.46, 4.46),
      z = clamp(s.z, -2.14, 2.14);
    if (train && x && side(x) !== side(p.x)) {
      if (!p.hand) return walk(p, side(x) * 1.1, state.bridge);
      const belt = at("belt");
      if (!belt.item) return plan(p, -side(p.x), 0, "altPressed");
      // Never trade two outbound items back and forth on a full belt.
      // Stage the spare locally, then cross empty-handed to unload.
      if (!needed(state, belt.item)) return go(p, belt);
      const shelf = state.stations.find((q) => q.key === "shelf" && side(q.x) === side(p.x));
      if (!shelf.item) return go(p, shelf);
      const bin = at(source[result(p.hand)] ?? p.hand);
      return go(p, bin && side(bin.x) === side(p.x) ? bin : belt);
    }
    if (nearest(state, p) === s) return plan(p, 0, 0, button);
    return walk(p, !x && train ? side(p.x) * 0.57 : x, z);
  }
  // Rough ticks for one cook to finish a ticket from where it stands.
  function effort(o) {
    let missing = 0;
    for (const k of recipes[o.dish].needs) if (accepts(o, k)) missing++;
    return (train ? 220 : 100) + missing * (train ? 300 : 70);
  }
  const useful = (s) => s.item && needed(state, s.item);
  function policy(slot, assist) {
    const p = state.chefs[slot],
      mate = state.chefs[1 - slot],
      orders = state.orders;
    if (p.orderId) return go(p, at("pass"));
    const active = state.frame - mate.last < 150;
    let first = slot;
    if (!active) {
      // Alone, take the ticket that runs out first unless it is already lost.
      first = orders[0].ticks < orders[1].ticks ? 0 : 1;
      if (orders[first].ticks < effort(orders[first])) first = 1 - first;
    }
    if (!p.hand) {
      for (let n = 0; n < 2; n++) {
        const i = n ? 1 - first : first,
          o = orders[i];
        if (ready(o) && !o.taken && (!assist || i === slot || !active || o.ticks < 600)) return go(p, at(i ? "b" : "a"));
      }
      const belt = train && at("belt");
      const stored = belt && useful(belt) ? belt : state.stations.find(useful);
      if (stored) {
        const target = stored === belt && at(prep[stored.item]?.[0] ?? "a");
        return go(p, target && side(p.x) !== side(target.x) ? target : stored);
      }
    }
    for (let n = 0; p.hand && n < 2; n++) {
      const i = n ? 1 - first : first;
      if (!accepts(orders[i], result(p.hand))) continue;
      const task = prep[p.hand];
      if (task) return go(p, at(task[0]), "alt");
      const target = at(i ? "b" : "a");
      if (assist && active && !mate.hand && distance(mate, target) < 2.8 && distance(p, mate) > 2) {
        const dx = mate.x - p.x,
          dz = mate.z - p.z;
        const length = Math.sqrt(sq(dx, dz));
        if (length < 8) return plan(p, round(dx / length), -round(dz / length), "altPressed");
      }
      return go(p, target);
    }
    // Return a stale ingredient on this side before fetching the next job.
    if (train && p.hand) return go(p, at(side(p.x) < 0 ? "nori" : "egg"));
    for (let n = 0; n < 2; n++) {
      const o = orders[n ? 1 - first : first];
      let next;
      for (const k of recipes[o.dish].needs)
        if (accepts(o, k)) {
          next ??= k;
          if (k !== result(mate.hand)) {
            next = k;
            break;
          }
        }
      if (next) return go(p, at(source[next] ?? next));
    }
    return plan(p);
  }
  function step(input1 = {}, input2 = null) {
    if (state.finished) return state;
    state.frame++;
    state.events.length = 0;
    if (train) {
      const phase = state.frame % 360;
      state.bridge = round(1.3 - (Math.abs(phase - 180) * 2.6) / 180);
      at("belt").z = -state.bridge;
    }
    if (state.chain && !--state.chain) state.combo = 0;
    if (state.fever) state.fever--;
    for (const o of state.orders)
      if (--o.ticks <= 0) {
        state.combo = state.chain = 0;
        state.expired++;
        emit("expire", at(o === state.orders[0] ? "a" : "b"), { slot: -1 });
        replace(o);
      }
    const first = input1 ?? policy(0, true),
      second = input2 ?? policy(1, true);
    move(state.chefs[0], first, input1 == null);
    move(state.chefs[1], second, input2 == null);
    if (state.frame >= state.total) {
      state.finished = true;
      emit("finish", at("pass"), { slot: -1, stars: state.stars });
      finish?.({ score: state.score, title: config.name, detail: state.served + " served · " + state.stars + "/3 stars" });
    }
    return state;
  }
  const inspect = () => structuredClone(state);
  function status() {
    return { score: state.score, progress: state.frame / state.total };
  }
  return { state, reset, step, status, update: (_, first, second) => step(first, second), botPolicy: (slot = 1) => policy(slot, false), inspect };
}
