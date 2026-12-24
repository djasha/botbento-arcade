import { meta } from "./meta.js";

export const recipes = {
  onigiri: { name: "Onigiri", needs: ["rice", "nori"], value: 100 },
  sashimi: { name: "Salmon Sashimi Bento", needs: ["salmon", "rice", "garnish"], value: 175 },
  ramen: { name: "Tonkotsu Ramen", needs: ["noodles", "broth", "egg"], value: 185 },
  tempura: { name: "Tempura Set", needs: ["tempura", "rice"], value: 210 },
  golden: { name: "Golden Festival Bento", needs: ["salmon", "tempura", "garnish"], value: 300 },
};

// Each carried ingredient is its own state machine. No hidden station timers.
export const prep = {
  fish: ["board", "salmon", 41],
  shrimp: ["board", "peeled", 35],
  peeled: ["wok", "tempura", 57],
  stock: ["pot", "broth", 62],
};
export const source = { salmon: "fish", tempura: "shrimp", broth: "stock" };
export const stages = [
  { name: "Harbor Bento Stall", menu: ["onigiri", "sashimi", "tempura"], stars: [200, 900, 2400] },
  { name: "Bamboo Express Train", menu: ["ramen", "tempura", "sashimi", "onigiri"], stars: [300, 1250, 2900] },
  { name: "Sakura Night Market", menu: ["golden", "ramen", "tempura", "sashimi", "onigiri"], stars: [500, 1700, 3600] },
];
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
};
export const label = (key) => labels[key] ?? recipes[key]?.name ?? key[0].toUpperCase() + key.slice(1);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sq = (x, z) => x * x + z * z;
const distance = (a, b) => sq(a.x - b.x, a.z - b.z);
const plate = (s) => s.key === "a" || s.key === "b";
const ticket = (state, s) => state.orders[s.key === "a" ? 0 : 1];
export const ready = (o) => o.parts.length === recipes[o.dish].needs.length;
const accepts = (o, item) => !o.taken && recipes[o.dish].needs.includes(item) && !o.parts.includes(item);
const result = (item) => (prep[item] ? result(prep[item][1]) : item);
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

export function nearest(state, p) {
  let best,
    min = 1.42 ** 2;
  for (const s of state.stations) {
    const d = distance(s, p);
    if (d < min) {
      min = d;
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
  const config = stages[level],
    train = level === 1;
  const pace = difficulty === "expert" ? 0.8 : difficulty === "relaxed" ? 1.4 : 1;
  const state = {};
  const emit = (kind, p, extra = {}) => state.events.push({ kind, slot: p.slot, x: p.x, z: p.z, ...extra });
  let rng, sequence;
  function order(other) {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    const menu = config.menu;
    let dish = menu[sequence < menu.length ? sequence : rng % menu.length];
    if (dish === other?.dish) dish = menu[(menu.indexOf(dish) + 1) % menu.length];
    const limit = Math.round((58 - 6 * level + (recipes[dish].value >= 200 ? 7 : 0)) * 60 * pace);
    return { id: ++sequence, dish, parts: [], ticks: limit, limit, taken: false };
  }
  function reset() {
    rng = seed >>> 0;
    sequence = 0;
    Object.assign(state, {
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
        task: null,
        action: false,
        alt: false,
        dash: 0,
        cool: 0,
        wait: 0,
        last: -1000,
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
  }
  function serve(p) {
    const o = state.orders.find((k) => k.id === p.orderId);
    if (!o) return;
    state.combo = state.chain ? state.combo + 1 : 1;
    state.chain = 60 * (level === 2 ? 18 : 24);
    if (state.combo % 3 === 0) {
      state.fever = 60 * (level === 2 ? 24 : 16);
      emit("fever", p);
    }
    const points = (recipes[o.dish].value + Math.ceil((40 * o.ticks) / o.limit)) * (state.fever ? 2 : 1);
    state.score += points;
    state.stars = config.stars.filter((n) => state.score >= n).length;
    state.served++;
    emit("serve", p, { points, dish: o.dish });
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
      return;
    }
    if (supplies.includes(s.key)) {
      // A second tap returns the item. Picking a different supply swaps it.
      p.hand = p.hand === s.key ? null : s.key;
    } else if (p.hand) {
      put(p, s);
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
  function toss(p, auto) {
    const mate = state.chefs[1 - p.slot],
      item = p.hand;
    const aim = (q) => {
      const x = q.x - p.x,
        z = q.z - p.z,
        d = x * p.dx + z * p.dz;
      return d > 0.15 && d < 8 && Math.abs(x * p.dz - z * p.dx) < 0.72 + d * 0.2;
    };
    let dest;
    if (!mate.hand && aim(mate) && (!auto || state.frame - mate.last < 150)) {
      mate.hand = p.hand;
      mate.orderId = p.orderId;
      p.hand = p.orderId = null;
      dest = mate;
    } else if (!p.orderId) {
      const targets = state.stations.filter((s) => aim(s) && (plate(s) || s.key === "shelf" || s.key === "belt"));
      targets.sort((a, b) => distance(a, p) - distance(b, p));
      dest = targets.find((s) => !s.item && put(p, s));
      if (!dest && train && p.x * p.dx < 0 && !at("belt").item && put(p, at("belt"))) dest = at("belt");
    }
    if (dest) emit("toss", p, { item, tx: dest.x, tz: dest.z });
    else emit("miss", p);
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
    if (p.moving) {
      p.dx = round(x / n);
      p.dz = round(z / n);
      if (altPressed) {
        if (p.hand) toss(p, auto);
        else if (!p.cool) {
          p.dash = 8;
          p.cool = 35;
          emit("dash", p);
        }
      }
      const step = p.dash ? 0.205 : (state.fever ? 0.112 : 0.087) * Math.min(1, n) * (auto ? 0.56 : 1);
      let nx = clamp(round(p.x + p.dx * step), -4.46, 4.46);
      if (train) {
        const gap = !p.hand && Math.abs(p.z - state.bridge) < 0.76;
        if (!gap && Math.abs(nx) < 0.57) nx = side(p.x) * 0.57;
      }
      p.x = nx;
      p.z = clamp(round(p.z + p.dz * step), -2.14, 2.14);
    }
    if (p.dash) p.dash--;
    const s = nearest(state, p);
    if (pressed) {
      const oldId = p.orderId;
      interact(p, s);
      if (auto) p.wait = oldId && !p.orderId ? 61 : 24;
    }
    const task = prep[p.hand];
    if (!p.moving && task && task[0] === s?.key && (p.alt || altPressed)) {
      p.task = s.key;
      p.work += state.fever ? 2 : 1;
      if (p.work % 12 < (state.fever ? 2 : 1)) emit(s.key === "board" ? "chop" : "sizzle", p);
      if (p.work >= task[2]) {
        p.hand = task[1];
        p.work = 0;
        p.task = null;
        if (auto) p.wait = 15;
        emit("done", p, { item: p.hand });
      }
    } else {
      p.task = null;
      if (p.moving || !task || task[0] !== s?.key) p.work = 0;
    }
  }

  // Choose a reachable job every tick. Replanning also covers a partner
  // taking an ingredient, a ticket expiring, and mid-shift disconnects.
  function policy(slot, assist) {
    const p = state.chefs[slot],
      mate = state.chefs[1 - slot];
    const sign = (d) => (Math.abs(d) < 0.08 ? 0 : side(d));
    function go(s, button = "pressed") {
      let x = clamp(s.x, -4.46, 4.46),
        z = clamp(s.z, -2.14, 2.14);
      if (train && x && side(x) !== side(p.x)) {
        if (p.hand) {
          const belt = at("belt");
          if (belt.item) {
            // Never trade two outbound items back and forth on a full belt.
            // Stage the spare locally, then cross empty-handed to unload.
            if (!state.orders.some((o) => accepts(o, result(belt.item)))) return go(belt);
            const shelf = state.stations.find((q) => q.key === "shelf" && side(q.x) === side(p.x));
            if (!shelf.item) return go(shelf);
            const supply = source[result(p.hand)] ?? p.hand;
            const bin = at(supply);
            if (bin && side(bin.x) === side(p.x)) return go(bin);
            return go(belt);
          }
          return { x: -side(p.x), altPressed: true };
        }
        z = state.bridge;
        x = side(x) * 1.1;
      } else if (nearest(state, p) === s) return { [button]: true };
      if (!x && train) x = side(p.x) * 0.57;
      return { x: sign(x - p.x), y: sign(p.z - z) };
    }
    if (p.orderId) return go(at("pass"));
    const active = state.frame - mate.last < 150;
    const choices = !active ? (state.orders[0].ticks < state.orders[1].ticks ? [0, 1] : [1, 0]) : slot ? [1, 0] : [0, 1];
    if (!p.hand) {
      for (const i of choices) {
        const o = state.orders[i];
        if (ready(o) && !o.taken && (!assist || i === slot || !active || o.ticks < 600)) return go(at(i ? "b" : "a"));
      }
      const useful = (s) => s.item && state.orders.some((o) => accepts(o, result(s.item)));
      const stored = train && useful(at("belt")) ? at("belt") : state.stations.find(useful);
      if (stored) {
        if (stored.key === "belt") {
          const target = prep[stored.item]?.[0] ?? "a";
          if (side(p.x) !== side(at(target).x)) return go(at(target));
        }
        return go(stored);
      }
    }
    for (const i of choices) {
      const o = state.orders[i];
      if (o.taken) continue;
      if (p.hand && accepts(o, result(p.hand))) {
        const task = prep[p.hand];
        const target = at(i ? "b" : "a");
        if (!task && assist && active && !mate.hand && distance(mate, target) < 2.8 && distance(p, mate) > 2) {
          const dx = mate.x - p.x,
            dz = mate.z - p.z;
          const length = Math.sqrt(sq(dx, dz));
          if (length < 8) return { x: round(dx / length), y: -round(dz / length), altPressed: true };
        }
        return task ? go(at(task[0]), "alt") : go(target);
      }
    }
    if (train && p.hand && !state.orders.some((o) => accepts(o, result(p.hand)))) {
      // Return a stale ingredient on this side before fetching the next job.
      const bin = at(side(p.x) < 0 ? "nori" : "egg");
      return go(bin);
    }
    for (const i of choices) {
      const o = state.orders[i];
      const missing = recipes[o.dish].needs.filter((k) => accepts(o, k));
      if (!missing.length) continue;
      const next = missing.find((k) => k !== result(mate.hand)) ?? missing[0];
      return go(at(source[next] ?? next));
    }
    return {};
  }
  function step(input1 = {}, input2 = null) {
    if (state.finished) return state;
    state.frame++;
    state.events = [];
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
        replace(o);
      }
    const first = input1 ?? policy(0, true),
      second = input2 ?? policy(1, true);
    move(state.chefs[0], first, input1 == null);
    move(state.chefs[1], second, input2 == null);
    if (state.frame >= state.total) {
      state.finished = true;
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
