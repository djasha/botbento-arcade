// The story and cozy kitchens: a bistro that grows, gardens and remembers.
// Like the classic shift it is integer clocks and rounded coordinates only, so
// one stream of buttons always cooks the same evening on every device.
import {
  recipes, crops, herbs, wings, shelves, campaign, decode, symbolOf, SYMBOLS,
  offer, purchase, closeDay, beat, bump, earn, look, stash, dailyOf, feverRate, perks, visiting,
} from "./campaign.js";
import { LOVED, STOOL, TIP, claim, craves, golden, nooks, patron, stool, tidy } from "./dining.js";

export const steps = {
  fish: ["board", "salmon", 41],
  shrimp: ["board", "peeled", 35],
  peeled: ["wok", "tempura", 57],
  stock: ["pot", "broth", 62],
  salmon: ["wok", "seared", 48],
  dumpling: ["wok", "potsticker", 52],
  leaf: ["brew", "matcha", 44],
  yuzu: ["brew", "tea", 50],
};
// What a cook reaches for first to end up with this part.
const origin = {
  salmon: "fish", seared: "fish", tempura: "shrimp", broth: "stock", potsticker: "dumpling",
  matcha: "crate", tea: "crate", shiso: "crate", scallion: "crate", yuzu: "crate",
};
export const bins = ["rice", "nori", "fish", "shrimp", "noodles", "stock", "egg", "garnish", "dumpling", "mochi"];
export const DAY = 5400;
export const GROW = 360 * 4;
const POT = { slow: [3, 200], fast: [6, 60] };
export const CARD = { lock: 18, wait: 720 },
  SHOP = { lock: 40 };
const DOOR = 1.93;

// Garden food carries a star through every step, from the bed to the tray.
export const base = (item) => (item?.endsWith("*") ? item.slice(0, -1) : item);
export const isFresh = (item) => !!item?.endsWith("*");
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sq = (x, z) => x * x + z * z;
const distance = (a, b) => sq(a.x - b.x, a.z - b.z);
const side = (x) => (x < 0 ? -1 : 1);
const round = (n) => Math.round(n * 10000) / 10000;
export const zone = (x) => (x < -5.6 ? -1 : x > 5.6 ? 1 : 0);
const plate = (s) => s.key === "a" || s.key === "b";
const ticket = (state, s) => state.orders[s.key === "a" ? 0 : 1];
const ready = (o) => o.parts.length === recipes[o.dish].needs.length;
const takes = (o, part) => !o.taken && recipes[o.dish].needs.includes(part) && !o.parts.includes(part);
const wanted = (state, part) => takes(state.orders[0], part) || takes(state.orders[1], part);
/** The first form of this food, itself or cooked further, that a ticket needs. */
export function goal(state, item) {
  for (let k = base(item); k; k = steps[k]?.[1]) if (wanted(state, k)) return k;
  return null;
}
const cookable = (state, item) => steps[base(item)]?.[0] === "wok" && goal(state, item) && !wanted(state, base(item));
export const thirsty = (plot) => plot.stage > 0 && plot.stage < 4 && !plot.water;

/** Where the bistro's counters stand, given what it owns. */
export function layout(camp, mode) {
  const list = [];
  const uses = (...ids) => ids.some((id) => camp.recipes.includes(id));
  const add = (key, x, z, on = true, extra) => list.push({ key, x, z, zone: zone(x), item: null, off: !on, ...extra });
  const shrimp = uses("tempura", "golden", "imperial"),
    ramen = uses("ramen");
  add("rice", -4.5, -3);
  add("nori", -3, -3);
  add("fish", -1.5, -3);
  add("pass", 0, -3);
  add("board", 1.5, -3);
  add("shrimp", 3, -3, shrimp);
  add("wok", 4.5, -3, shrimp || uses("gyoza", "grill"));
  add("pot", -5.35, -1.7, ramen);
  add("stock", -5.35, -0.4, ramen);
  add("noodles", -5.35, 0.9, ramen);
  add("desk", 5.35, -1.7, mode === "cozy");
  add("garnish", 5.35, -0.4);
  add("egg", 5.35, 0.9, ramen);
  add("plot", -4.1, 3, camp.beds > 0, { plot: 0 });
  add("shelf", -2.4, 3);
  add("dumpling", -0.42, 3, uses("gyoza"));
  add("a", 1.55, 3);
  add("b", 3.15, 3);
  add("crate", 4.75, 3, camp.beds > 0 || uses("maki", "gyoza", "grill", "parfait", "imperial"));
  if (camp.tier > 1) {
    [[-9.2, 1.7], [-9.2, 0], [-9.2, -1.7], [-7.4, -3.1]].forEach(([x, z], i) => add("plot", x, z, camp.beds > i + 1, { plot: i + 1 }));
  }
  if (camp.tier > 2) {
    add("pass", 7.4, -3.1, true, { vip: true });
    add("brew", 9.2, -1.7, camp.machines.includes("brewer"));
    add("mochi", 9.2, 0, uses("parfait"));
    add("shelf", 9.2, 1.7);
  }
  return list;
}
const floors = (tier) => [
  [-4.46, 4.46, -2.14, 2.14],
  ...(tier > 1 ? [[-6.9, -4.2, 1.72, 2.14], [-8.25, -6.55, -2.2, 2.6]] : []),
  ...(tier > 2 ? [[4.2, 6.9, 1.72, 2.14], [6.55, 8.25, -2.2, 2.6]] : []),
];

const herbIndex = (item) => herbs.indexOf(base(item));
// Every herb a known recipe can use, starting with the one a ticket waits for.
export function herbList(state) {
  const { camp, chefs, orders } = state;
  const list = crops.filter((c, i) => camp.recipes.some((id) => recipes[id].needs.some((k) => k === c.item || steps[c.item]?.[1] === k)) || camp.fresh[i]);
  const names = list.map((c) => c.item);
  const first = orders.flatMap((o) => recipes[o.dish].needs.filter((k) => takes(o, k)))
    .map((k) => (k === "matcha" ? "leaf" : k === "tea" ? "yuzu" : k))
    .find((k) => names.includes(k) && !chefs.some((p) => p.hand && goal(state, p.hand) && base(p.hand) === k));
  const at = Math.max(0, names.indexOf(first));
  return [...names.slice(at), ...names.slice(0, at)];
}

// Is this counter the next step for whatever the chef is holding?
export function wants(state, p, s) {
  if (s.off || state.phase !== "play") return false;
  if (p.orderId) return s.key === "pass";
  if (plate(s)) {
    const o = ticket(state, s);
    return p.hand ? takes(o, base(p.hand)) : ready(o) && !o.taken;
  }
  if (s.slots) {
    if (!p.hand) return s.slots.some((k) => k?.done && goal(state, k.item));
    return !!cookable(state, p.hand) && s.slots.some((k) => !k || k.done);
  }
  if (s.key === "plot" && !p.hand) return state.camp.plots[s.plot].stage === 4;
  const part = base(p.hand);
  return !!part && steps[part]?.[0] === s.key && !!goal(state, part) && !wanted(state, part);
}
const REACH = 1.42,
  PULL = 0.35,
  FACE = 0.15;
export function nearest(state, p) {
  const here = zone(p.x);
  // Hands at work stay there, wherever turning to face the counter would point.
  if (p.task) {
    const s = state.stations.find((k) => k.key === p.task && k.zone === here);
    if (s && distance(s, p) < (REACH + PULL + FACE) ** 2) return s;
  }
  let best,
    min = REACH;
  for (const s of state.stations) {
    if (s.off || s.zone !== here) continue;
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

export function createBistro({ seed, level, stageId, finish, options, tune }) {
  const mode = stageId === "cozy" ? "cozy" : "story",
    cozy = mode === "cozy";
  // The arcade stops recording a solo run at four minutes and an online one at
  // five. Stop just before, on our own terms, with everything saved.
  const limit = options.coopMode === "local2p" ? Infinity : options.coopMode === "online2p" ? 17700 : 14280;
  const chainLimit = Math.round(60 * 24 * tune.chain),
    feverLimit = 60 * 14;
  const state = {};
  const emit = (kind, p, extra = {}) => state.events.push({ kind, slot: p.slot ?? -1, x: p.x ?? 0, z: p.z ?? 0, ...extra });
  let rng, sequence, novel, rooms;
  const has = (id) => state.camp.machines.includes(id);

  function order(other) {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    const menu = state.camp.recipes;
    // A dish learned since the last shift is the second ticket of the day.
    let dish = sequence === 1 && novel ? novel : sequence === 0 ? "onigiri" : menu[(rng >>> 16) % menu.length];
    // The visiting critic asks for the grandest plate in the house.
    if (visiting(state, sequence + 1)) dish = menu.reduce((a, b) => (recipes[b].value > recipes[a].value ? b : a));
    if (dish === other?.dish) dish = menu[(menu.indexOf(dish) + 1) % menu.length];
    const hard = Math.min(18, state.camp.day) * 1.1;
    const time = (74 - hard + recipes[dish].value / 20) * 60 * tune.pace * (has("heater") ? 1.25 : 1) * (perks(state).pace ?? 1);
    return { id: ++sequence, dish, parts: [], fresh: false, ticks: Math.round(time), limit: Math.round(time), taken: false };
  }
  function build() {
    const old = state.stations ?? [];
    state.stations = layout(state.camp, mode);
    rooms = floors(state.camp.tier);
    for (const s of state.stations) {
      const was = old.find((k) => k.key === s.key && k.x === s.x);
      if (was) s.item = was.item;
      if (s.key === "rice") {
        [s.cap, s.refill] = has("cooker") ? POT.fast : POT.slow;
        s.stock = s.cap;
        s.timer = 0;
      }
      if (s.key === "wok" && has("burner")) s.slots = was?.slots ?? [null, null];
    }
  }
  function open() {
    // Fresh hands and two new tickets. Beds and shelves keep what they hold.
    rng = (seed ^ Math.imul(state.camp.day * 31 + state.camp.rev, 2654435761)) >>> 0;
    sequence = 0;
    state.daily = cozy ? null : dailyOf(state.camp.day);
    state.orders = [];
    state.orders[0] = order();
    state.orders[1] = order(state.orders[0]);
    state.dayTick = 0;
    state.tables = [null, null];
    state.today = { coins: 0, tips: 0, served: 0, expired: 0, fresh: 0, stars: 0, bonus: 0 };
    state.combo = state.chain = state.fever = 0;
    const day = Math.min(20, state.camp.day);
    state.goals = [96 + 4 * day, 212 + 8 * day, 357 + 13 * day].map((n) => Math.round(n * tune.goal));
    state.stars = 0;
    for (const p of state.chefs) Object.assign(p, { hand: null, orderId: null, work: 0, prep: null, task: null, dash: 0, cool: 0, wait: 0, warn: -1000 });
  }
  /** Seat a campaign in the kitchen. Everything visible comes from it. */
  function load(camp) {
    state.camp = campaign(camp);
    state.stations = [];
    build();
    open();
  }
  function reset() {
    novel = null;
    Object.assign(state, {
      mode, level, stageId,
      frame: 0,
      total: cozy ? limit : DAY,
      limit,
      score: 0,
      served: 0,
      expired: 0,
      chainLimit,
      feverLimit,
      finished: false,
      linked: false,
      events: [],
      bridge: 0,
      days: 0,
      earned: 0,
      phase: "link",
      phaseTick: 0,
      link: { count: 0, tries: 0, symbols: [] },
      card: null,
      shop: null,
      last: false,
      chefs: [0, 1].map((slot) => ({
        slot, x: slot ? 1.38 : -1.38, z: 0.28, dx: 0, dz: 1, moving: false, hand: null, orderId: null,
        work: 0, prep: null, task: null, action: false, alt: false, dash: 0, cool: 0, wait: 0, last: -1000, warn: -1000, tended: 0,
      })),
    });
    load(campaign());
    if (options.campaign) {
      load(options.campaign);
      state.linked = true;
      morning();
    }
  }
  function phase(name) {
    state.phase = name;
    state.phaseTick = 0;
  }
  function morning() {
    state.card = beat(state.camp, mode);
    phase("card");
    emit("card", {}, { who: state.card.who, daily: state.daily });
  }
  const at = (key) => state.stations.find((s) => s.key === key && !s.off);

  // ---- Reading the saved bistro from player one's buttons ----
  function link(input) {
    const { count, symbols } = state.link;
    if (input && !!input.alt === (count % 2 === 0) && (count || input.alt)) {
      symbols[count] = symbolOf(input);
      state.link.count++;
      if (state.link.count < SYMBOLS) return;
      const saved = decode(symbols);
      state.link = { count: 0, tries: state.link.tries + 1, symbols: [] };
      if (!saved) return;
      load(saved);
      state.linked = true;
      emit("linked", {});
      morning();
      return;
    }
    // Nobody is sending: a bot, or a page without its save. Open a new stall.
    if (state.phaseTick > (state.link.count || state.link.tries ? 900 : 60)) {
      load(campaign());
      morning();
    }
  }

  // ---- The bistro panel ----
  function openShop() {
    state.shop = { cursors: [0, 1].map(() => ({ row: shelves.length - 1, col: 1, hold: 0 })), confirm: 0, bought: 0 };
    phase("shop");
    full();
    emit("shop", {});
  }
  /** Is there no room left for another whole day in this sitting? */
  const full = () => (state.last = !cozy && state.frame + DAY + 60 > limit);
  function leaveShop() {
    state.shop = null;
    build();
    if (cozy) {
      // Tickets on the pass may need a counter that is new. Keep them all.
      phase("play");
      emit("open", {});
    } else if (full()) end();
    else {
      open();
      morning();
    }
  }
  function choose(slot, id) {
    const shop = state.shop,
      p = state.chefs[slot];
    if (id === "go") return leaveShop();
    if (id === "reset") {
      if (slot) return emit("deny", p, { id });
      if (!shop.confirm) {
        shop.confirm = state.frame;
        return emit("ask", p, { id });
      }
      if (state.frame - shop.confirm < 20) return;
      const { rev } = state.camp;
      novel = null;
      load({ rev: rev + 1 });
      state.shop = null;
      emit("fresh", p, { id });
      if (full()) return end();
      return morning();
    }
    if (!purchase(state.camp, id)) return emit("deny", p, { id });
    shop.confirm = 0;
    shop.bought++;
    if (recipes[id]) novel = id;
    emit(wings[id] ? "wing" : "buy", p, { id });
    build();
  }
  /** Step a cursor. Shorter rows stretch to meet the one above. */
  function steer(c, dx, dy) {
    const row = clamp(c.row + dy, 0, shelves.length - 1),
      wide = shelves[c.row].length,
      next = shelves[row].length;
    const col = row === c.row ? clamp(c.col + dx, 0, wide - 1) : clamp(Math.floor(((c.col + 0.5) * next) / wide), 0, next - 1);
    const moved = row !== c.row || col !== c.col;
    c.row = row;
    c.col = col;
    return moved;
  }
  function browse(p, input) {
    const c = state.shop.cursors[p.slot],
      pressed = input.pressed || (input.action && !p.action),
      altPressed = input.altPressed || (input.alt && !p.alt);
    p.action = !!input.action;
    p.alt = !!input.alt;
    p.moving = false;
    const dx = Math.abs(input.x || 0) > 0.5 ? side(input.x) : 0,
      dy = !dx && Math.abs(input.y || 0) > 0.5 ? -side(input.y) : 0;
    c.hold = dx || dy ? c.hold + 1 : 0;
    if (c.hold === 1 || (c.hold > 20 && c.hold % 8 === 0)) {
      if (steer(c, dx, dy)) {
        state.shop.confirm = 0;
        emit("nav", p);
      }
    }
    if (state.phaseTick < SHOP.lock) return;
    if (pressed) choose(p.slot, shelves[c.row][c.col]);
    else if (altPressed) {
      state.shop.confirm = 0;
      if (cozy) leaveShop();
      else {
        c.row = shelves.length - 1;
        c.col = 1;
        emit("nav", p);
      }
    }
  }

  // ---- Cooking ----
  function replace(o) {
    const i = state.orders.indexOf(o);
    state.orders[i] = order(state.orders[1 - i]);
    for (const p of state.chefs)
      if (p.orderId === o.id) {
        p.hand = null;
        p.orderId = null;
      }
    emit("order", at(i ? "b" : "a"), { slot: -1, tray: i });
  }
  function serve(p, s) {
    const o = state.orders.find((k) => k.id === p.orderId);
    if (!o) return;
    state.combo = state.chain ? state.combo + 1 : 1;
    state.chain = chainLimit;
    if (state.combo % 3 === 0) {
      state.fever = feverLimit;
      emit("fever", p);
    }
    const { value } = recipes[o.dish],
      tip = (value * tune.tip * (cozy ? 0.6 : o.ticks / o.limit)) / 1000;
    let coins = (value / 10 + tip) * tune.rate;
    if (o.fresh) coins *= 1.5;
    if (has("heater")) coins *= 1.15;
    if (s.vip) coins *= 1.25;
    if (state.fever) coins *= feverRate(state);
    const event = perks(state),
      critic = visiting(state, o.id),
      chained = !!event.chain && state.combo > 1;
    if (critic) coins *= event.tip;
    if (chained) coins *= event.chain;
    const tray = state.orders.indexOf(o),
      loved = craves(patron(state, tray, o.id, o.dish), o.dish);
    if (loved) coins *= LOVED;
    coins = Math.round(coins);
    state.score += coins;
    state.served++;
    state.today.coins += coins;
    state.today.served++;
    if (o.fresh) state.today.fresh++;
    emit("serve", p, { points: coins, dish: o.dish, fresh: o.fresh, vip: !!s.vip, warm: has("heater"), loved, critic, chained });
    if (cozy) {
      // The till is always open here, and a happy crowd leaves a star.
      earn(state.camp, coins);
      if (state.today.served % 6 === 0) {
        state.camp.stars = Math.min(4095, state.camp.stars + 1);
        state.earned++;
        emit("star", p, { stars: 1 });
      }
      bump(state.camp);
    } else {
      const stars = state.stars;
      state.stars = state.goals.filter((n) => state.today.coins >= n).length;
      if (state.stars > stars) emit("star", p, { stars: state.stars });
    }
    if (nooks(state)) claim(state.tables, tray, golden(state, tray, o.dish), o.id, state.dayTick, stool(state, 0), stool(state, 1));
    replace(o);
  }
  // A guest who ate in leaves something by the bowl. Tips fill the till, but
  // the day's stars still count dishes alone.
  function thank(seat) {
    state.score += TIP;
    state.today.tips += TIP;
    if (cozy) {
      earn(state.camp, TIP);
      bump(state.camp);
    }
    emit("tip", { x: state.tables[seat].x, z: STOOL.z }, { points: TIP, seat });
  }
  /** Nobody still at a table when the lanterns go out forgets to pay. */
  function settle() {
    state.tables.forEach((t, seat) => {
      if (!t || t.paid) return;
      t.paid = true;
      thank(seat);
    });
  }
  function place(o, item) {
    o.parts.push(base(item));
    o.fresh ||= isFresh(item);
  }
  // Set a pan down. A finished one comes back into the same hands.
  function fry(p, s) {
    const i = s.slots.findIndex((k) => !k),
      done = i < 0 ? s.slots.findIndex((k) => k.done) : -1;
    const slot = i < 0 ? done : i;
    if (slot < 0) return emit("wait", p, { at: s.key });
    const out = s.slots[slot];
    s.slots[slot] = { item: p.hand, work: 0, done: false };
    p.hand = out?.item ?? null;
    emit("fry", p, { at: s.key, pan: slot });
    if (out) emit("pick", p, { item: p.hand });
  }
  function garden(p, s, alt) {
    const plot = state.camp.plots[s.plot],
      i = plot.crop,
      item = crops[i].item;
    if (!plot.stage) {
      if (alt) {
        plot.crop = (i + 1) % crops.length;
        emit("seed", p, { plot: s.plot, crop: plot.crop });
      } else {
        plot.stage = 1;
        plot.water = plot.grow = 0;
        emit("plant", p, { plot: s.plot, crop: i });
      }
    } else if (plot.stage === 4) {
      plot.stage = plot.water = plot.grow = 0;
      const held = !!p.hand;
      if (!held) p.hand = item + "*";
      stash(state.camp, i, held ? 3 : 2);
      emit("harvest", p, { plot: s.plot, crop: i, item });
    } else if (thirsty(plot)) {
      plot.water = 1;
      emit("water", p, { plot: s.plot, crop: i });
    } else return emit("sway", p, { plot: s.plot });
    p.tended = state.frame;
    bump(state.camp);
  }
  // Garden food never goes in the bin. It returns to the crate.
  function drop(p) {
    if (isFresh(p.hand) && herbIndex(p.hand) >= 0) stash(state.camp, herbIndex(p.hand), 1);
    p.hand = null;
  }
  const precious = (p) => p.hand && !bins.includes(base(p.hand)) && !(herbIndex(p.hand) >= 0) && goal(state, p.hand);
  function guard(p) {
    // One stray tap must not throw away finished prep. Tap twice to do it.
    if (precious(p) && state.frame - p.warn > 45) {
      p.warn = state.frame;
      emit("miss", p);
      return true;
    }
    p.warn = -1000;
    return false;
  }
  function crate(p) {
    if (guard(p)) return;
    const list = herbList(state),
      i = list.indexOf(base(p.hand));
    drop(p);
    const next = list[i + 1];
    if (next) {
      const k = herbs.indexOf(next);
      p.hand = next + (state.camp.fresh[k] ? "*" : "");
      stash(state.camp, k, -1);
    }
    emit("pick", p, { item: p.hand, at: "crate" });
  }
  function interact(p, s) {
    if (!s) return;
    if (s.key === "plot") return garden(p, s, false);
    if (p.orderId) return s.key === "pass" ? serve(p, s) : emit("miss", p);
    if (s.key === "desk") return cozy && openShop();
    if (s.key === "crate") return crate(p);
    if (bins.includes(s.key)) {
      if (guard(p)) return;
      if (base(p.hand) === s.key) {
        if (s.stock !== undefined) s.stock = Math.min(s.cap, s.stock + 1);
        p.hand = null;
      } else {
        if (s.stock === 0) return emit("wait", p, { at: s.key });
        drop(p);
        p.hand = s.key;
        if (s.stock) s.stock--;
      }
      return emit("pick", p, { item: p.hand });
    }
    if (p.hand) {
      const part = base(p.hand);
      if (plate(s)) {
        const o = ticket(state, s);
        if (!takes(o, part)) return emit("miss", p);
        place(o, p.hand);
      } else if (s.slots && steps[part]?.[0] === "wok") return fry(p, s);
      else if (s.key === "shelf") {
        const old = s.item;
        s.item = p.hand;
        emit("plate", p, { item: p.hand, to: s.key });
        p.hand = old;
        return;
      } else return steps[part]?.[0] === s.key ? undefined : emit("miss", p);
      emit("plate", p, { item: p.hand, to: s.key });
      p.hand = null;
      return;
    }
    if (plate(s)) {
      const o = ticket(state, s);
      if (!ready(o) || o.taken) return;
      o.taken = true;
      p.orderId = o.id;
      p.hand = o.dish;
    } else if (s.slots) {
      const i = s.slots.findIndex((k) => k?.done);
      if (i < 0) return s.slots.some(Boolean) ? emit("wait", p, { at: s.key }) : undefined;
      p.hand = s.slots[i].item;
      s.slots[i] = null;
    } else if (s.item) {
      p.hand = s.item;
      s.item = null;
    } else return;
    emit("pick", p, { item: p.hand });
  }
  function aims(p, q, width, spread) {
    const x = q.x - p.x,
      z = q.z - p.z,
      d = x * p.dx + z * p.dz;
    return d > 0.15 && d < 9 && Math.abs(x * p.dz - z * p.dx) < width + d * spread;
  }
  function toss(p, auto) {
    const mate = state.chefs[1 - p.slot],
      item = p.hand;
    if (!mate.hand && (!auto || state.frame - mate.last < 150) && aims(p, mate, auto ? 0.72 : 1, auto ? 0.2 : 0.3)) {
      mate.hand = p.hand;
      mate.orderId = p.orderId;
      p.hand = p.orderId = null;
      return emit("toss", p, { item, tx: mate.x, tz: mate.z, to: mate.slot });
    }
    let dest;
    if (!p.orderId)
      for (const s of state.stations) {
        if (s.off || s.zone !== zone(p.x)) continue;
        const open = plate(s) ? takes(ticket(state, s), base(item)) : s.key === "shelf" && !s.item;
        if (open && aims(p, s, 0.72, 0.2) && (!dest || distance(s, p) < distance(dest, p))) dest = s;
      }
    if (!dest) return emit("miss", p);
    if (plate(dest)) place(ticket(state, dest), item);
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
  // Rooms are overlapping rectangles. A step that leaves them all slides to the
  // closest floor, and leaning on a wall beside a doorway finds the doorway.
  function roam(p, step) {
    let nx = round(p.x + p.dx * step),
      nz = round(p.z + p.dz * step);
    const wing = side(p.x) < 0 ? state.camp.tier > 1 : state.camp.tier > 2;
    if (wing && Math.abs(p.dx) > 0.7) {
      const here = zone(p.x),
        x = Math.abs(p.x);
      const pinned = here ? x < 6.6 && p.dx * p.x < 0 : x > 4.4 && p.dx * p.x > 0;
      if (pinned && p.z > 0.2 && Math.abs(p.z - DOOR) > 0.19) nz = round(p.z + side(DOOR - p.z) * step * 0.8);
    }
    let best = Infinity;
    for (const [x0, x1, z0, z1] of rooms) {
      const x = clamp(nx, x0, x1),
        z = clamp(nz, z0, z1),
        d = sq(x - nx, z - nz);
      if (d < best) {
        best = d;
        p.x = x;
        p.z = z;
        if (!d) return;
      }
    }
  }
  function move(p, input, auto, still = false) {
    if (auto && p.wait > 0) {
      p.wait--;
      p.moving = false;
      p.task = null;
      return;
    }
    if (!auto) p.wait = 0;
    const x = clamp(input.x || 0, -1, 1),
      z = clamp(-input.y || 0, -1, 1),
      n = Math.sqrt(sq(x, z));
    const pressed = !still && (input.pressed || (input.action && !p.action)),
      altPressed = !still && (input.altPressed || (input.alt && !p.alt));
    p.action = !!input.action;
    p.alt = !!input.alt;
    p.moving = n > 0.12;
    if (p.moving || pressed || altPressed || p.alt) p.last = state.frame;
    if (p.cool) p.cool--;
    // Both buttons on one tick: the Bistro button on screen, or two thumbs.
    if (cozy && pressed && altPressed) return openShop();
    const task = p.hand && steps[base(p.hand)];
    let bench = task && !still && (p.alt || altPressed) ? nearest(state, p) : null;
    if (bench && (bench.key !== task[0] || (p.moving && x * (bench.x - p.x) + z * (bench.z - p.z) < 0))) bench = null;
    if (bench) {
      p.moving = false;
      face(p, bench);
    } else p.task = null;
    if (p.moving) {
      p.dx = round(x / n);
      p.dz = round(z / n);
    }
    if (bench?.slots) {
      if (altPressed) fry(p, bench);
      bench = null;
    } else if (altPressed && !bench) {
      const bed = !p.moving && nearest(state, p);
      if (bed && bed.key === "plot") garden(p, bed, true);
      else if (p.hand) toss(p, auto);
      else if (p.moving && !p.cool) {
        p.dash = 8;
        p.cool = 35;
        emit("dash", p);
      }
    }
    if (p.moving) roam(p, p.dash ? 0.205 : (state.fever ? 0.112 : 0.092) * Math.min(1, n) * (auto ? tune.helper : 1));
    if (p.dash) p.dash--;
    if (pressed) {
      const oldId = p.orderId,
        s = nearest(state, p);
      if (s && !p.moving) face(p, s);
      interact(p, s);
      if (auto) p.wait = oldId && !p.orderId ? 50 : 20;
    }
    p.task = null;
    if (bench && p.hand === p.prep) {
      p.task = bench.key;
      const rate = (state.fever ? 2 : 1) * (bench.key === "board" && has("turbo") ? 2 : 1);
      p.work += rate;
      if (p.work % 12 < rate) emit(bench.key === "board" ? "chop" : "sizzle", p, { at: bench.key });
      if (p.work >= task[2]) {
        p.hand = task[1] + (isFresh(p.hand) ? "*" : "");
        p.task = null;
        if (auto) p.wait = 15;
        emit("done", p, { item: base(p.hand) });
      }
    }
    if (p.prep !== p.hand) {
      p.prep = p.hand;
      p.work = 0;
    }
  }
  function appliances() {
    const { camp } = state;
    for (const s of state.stations) {
      if (s.stock < s.cap && ++s.timer >= s.refill) {
        s.timer = 0;
        s.stock++;
        emit("steam", s, { slot: -1 });
      }
      for (const pan of s.slots ?? []) {
        if (!pan || pan.done) continue;
        const [, next, ticks] = steps[base(pan.item)];
        pan.work += state.fever ? 2 : 1;
        if (pan.work < ticks) continue;
        pan.item = next + (isFresh(pan.item) ? "*" : "");
        pan.done = true;
        emit("ding", s, { slot: -1 });
      }
      if (s.key !== "plot" || s.off) continue;
      const plot = camp.plots[s.plot];
      if (!plot.stage || plot.stage > 3) continue;
      plot.grow += (plot.water ? 4 : 1) * (perks(state).grow ?? 1);
      if (plot.grow < GROW) continue;
      plot.grow = 0;
      plot.stage++;
      if (plot.stage === 3) plot.water = 0;
      emit(plot.stage === 4 ? "ripe" : "sprout", s, { slot: -1, plot: s.plot, crop: plot.crop });
    }
  }

  // ---- The sous-chef ----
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
  const toward = (d) => (Math.abs(d) < 0.09 ? 0 : side(d));
  const walk = (p, x, z) => plan(p, toward(x - p.x), toward(p.z - z));
  function go(p, s, button = "pressed") {
    if (!s) return plan(p);
    const here = zone(p.x);
    if (here !== s.zone || (!here && Math.abs(p.x) > 4.46)) {
      // Through the doorway, one leg at a time.
      const way = here || side(s.zone || p.x);
      const out = here !== s.zone && !here;
      if (Math.abs(p.z - DOOR) > 0.15) return walk(p, here ? p.x : way * Math.min(4.3, Math.abs(p.x)), DOOR);
      if (out) return walk(p, way * 7.4, DOOR);
      return walk(p, way * 4.2, DOOR);
    }
    if (nearest(state, p) === s) return plan(p, 0, 0, button);
    if (here) return walk(p, clamp(s.x, Math.min(here * 6.7, here * 8.2), Math.max(here * 6.7, here * 8.2)), clamp(s.z, -2.2, 2.6));
    return walk(p, clamp(s.x, -4.46, 4.46), clamp(s.z, -2.14, 2.14));
  }
  // Already on its way: in the other pair of hands, on a shelf or in a pan.
  function coming(part, mate) {
    if (mate.hand && !mate.orderId && goal(state, mate.hand) === part) return true;
    return state.stations.some((s) => s.slots?.some((k) => k && goal(state, k.item) === part));
  }
  function tend(p) {
    let best;
    for (const s of state.stations) {
      if (s.key !== "plot" || s.off) continue;
      const plot = state.camp.plots[s.plot];
      if (plot.stage && !thirsty(plot) && plot.stage !== 4) continue;
      if (!best || distance(s, p) < distance(best, p)) best = s;
    }
    return best;
  }
  function policy(slot, assist) {
    const p = state.chefs[slot],
      mate = state.chefs[1 - slot],
      { orders } = state;
    if (state.phase === "link") return plan(p);
    if (state.phase === "card") return state.phaseTick > 70 && !assist ? plan(p, 0, 0, "pressed") : plan(p);
    if (state.phase === "shop") return assist ? plan(p) : shopper(p);
    if (p.orderId) {
      const vip = state.camp.tier > 2 && zone(p.x) >= 0 && (cozy || orders.find((o) => o.id === p.orderId)?.ticks > 900);
      return go(p, (vip && state.stations.find((s) => s.vip)) || at("pass"));
    }
    const active = state.frame - mate.last < 150;
    let first = slot;
    if (!active) first = orders[0].ticks < orders[1].ticks ? 0 : 1;
    const trays = [first, 1 - first];
    if (!p.hand) {
      for (const i of trays) {
        const o = orders[i];
        if (ready(o) && !o.taken && (!assist || i === slot || !active || o.ticks < 600)) return go(p, at(i ? "b" : "a"));
      }
      const pan = state.stations.find((s) => s.slots?.some((k) => k?.done && goal(state, k.item)));
      if (pan) return go(p, pan);
      const stored = state.stations.find((s) => s.item && goal(state, s.item));
      if (stored) return go(p, stored);
      // A quiet moment for the garden. The helper leaves ripe crops to the player.
      if (state.frame - p.tended > (assist ? 420 : 240)) {
        const bed = tend(p);
        if (bed && !(assist && (state.camp.plots[bed.plot].stage === 4 || bed.zone))) return go(p, bed);
      }
    } else {
      const want = goal(state, p.hand);
      if (want === base(p.hand)) {
        const i = trays.find((k) => takes(orders[k], want)),
          target = at(i ? "b" : "a");
        if (assist && active && !mate.hand && distance(mate, target) < 2.8 && distance(p, mate) > 2) {
          const dx = mate.x - p.x,
            dz = mate.z - p.z,
            length = Math.sqrt(sq(dx, dz));
          if (length < 8 && zone(p.x) === zone(mate.x)) return plan(p, round(dx / length), -round(dz / length), "altPressed");
        }
        return go(p, target);
      }
      if (want) {
        const s = at(steps[base(p.hand)][0]);
        if (!s?.slots) return go(p, s, "alt");
        return go(p, s, s.slots.some((k) => !k || k.done) ? "pressed" : "");
      }
    }
    let later, covered;
    for (const i of trays)
      for (const part of recipes[orders[i].dish].needs) {
        if (!takes(orders[i], part)) continue;
        // One on the way covers one ticket, not both.
        if (covered !== part && coming(part, mate)) {
          covered = part;
          continue;
        }
        const s = at(origin[part] ?? part);
        if (!s) continue;
        if (s.stock === 0) later ??= s;
        else return go(p, s);
      }
    if (later) return go(p, later, "");
    const bed = !assist && !p.hand && tend(p);
    return bed ? go(p, bed) : plan(p);
  }
  function shopper(p) {
    const c = state.shop.cursors[p.slot];
    if (state.phaseTick < 70 || state.phaseTick % 12) return plan(p);
    const id = cozy ? "go" : shelves.flat().find((k) => k !== "reset" && k !== "go" && offer(state.camp, k).state === "open") ?? "go";
    const row = shelves.findIndex((list) => list.includes(id)),
      col = shelves[row].indexOf(id);
    if (row !== c.row) return plan(p, 0, side(c.row - row));
    if (col !== c.col) return plan(p, side(col - c.col), 0);
    return plan(p, 0, 0, "pressed");
  }

  // ---- The evening ----
  function end() {
    settle();
    state.finished = true;
    if (cozy) bump(state.camp);
    emit("finish", at("pass"), { slot: -1, stars: state.earned });
    finish?.(result());
  }
  function result() {
    const { score, served, days, earned, camp } = state;
    const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    return {
      score,
      title: cozy ? "Lanterns dimmed, bistro saved" : days ? "Day " + camp.day + " is next" : "See you tomorrow",
      detail: plural(score, "coin") + " earned · " + served + " served" + (earned ? " · " + plural(earned, "star") : ""),
    };
  }
  function shut() {
    const { today } = state;
    settle();
    today.stars = state.stars;
    earn(state.camp, today.coins + today.tips);
    const known = [...state.camp.recipes],
      beds = state.camp.beds,
      outfit = look(state.camp);
    today.day = state.camp.day;
    today.bonus = closeDay(state.camp, today.stars);
    state.score += today.bonus;
    novel = state.camp.recipes.find((id) => !known.includes(id)) ?? null;
    today.gifts = [...(novel ? [novel] : []), ...(state.camp.beds > beds ? ["bed"] : [])];
    today.look = look(state.camp) > outfit ? look(state.camp) : 0;
    state.earned += today.stars;
    state.days++;
    for (const p of state.chefs) p.moving = p.task = false;
    emit("closed", {}, { stars: today.stars });
    openShop();
  }
  function step(input1 = {}, input2 = null) {
    if (state.finished) return state;
    state.frame++;
    state.phaseTick++;
    state.events.length = 0;
    const a = state.chefs[0],
      b = state.chefs[1];
    if (state.phase === "link") link(input1);
    else {
      const both = input1 == null && input2 == null;
      const first = input1 ?? policy(0, !both),
        second = input2 ?? policy(1, true);
      if (state.phase === "card") {
        const pressed = (p, input) => input.pressed || input.altPressed || (input.action && !p.action) || (input.alt && !p.alt);
        const skip = (pressed(a, first) || pressed(b, second)) && state.phaseTick > CARD.lock;
        move(a, first, input1 == null, true);
        move(b, second, input2 == null, true);
        if (skip || state.phaseTick > CARD.wait) {
          state.card = null;
          phase("play");
          emit("open", {});
        }
      } else if (state.phase === "shop") {
        full();
        browse(a, first);
        // The first cook may just have closed the panel, or the whole sitting.
        if (state.shop) browse(b, second);
      } else {
        state.dayTick++;
        if (state.chain && !cozy && !--state.chain) state.combo = 0;
        if (state.fever) state.fever--;
        appliances();
        tidy(state.tables, state.dayTick, thank);
        if (!cozy)
          for (const o of state.orders) {
            if (o.taken && has("heater")) continue;
            if (--o.ticks > 0) continue;
            state.combo = state.chain = 0;
            state.expired++;
            state.today.expired++;
            emit("expire", at(o === state.orders[0] ? "a" : "b"), { slot: -1 });
            replace(o);
          }
        move(a, first, input1 == null);
        if (state.phase === "play") move(b, second, input2 == null);
        if (!cozy && state.phase === "play" && state.dayTick >= DAY) shut();
      }
    }
    if (!state.finished && state.frame >= limit) end();
    return state;
  }
  /** Mouse and touch on a shared screen, where nothing is recorded. */
  function tap(id, slot = 0) {
    if (state.phase === "card") {
      if (state.phaseTick > CARD.lock) {
        state.card = null;
        phase("play");
        emit("open", {});
      }
    } else if (state.phase === "play") {
      if (cozy && id === "bistro") openShop();
    } else if (state.phase === "shop") {
      const row = shelves.findIndex((list) => list.includes(id));
      if (row < 0) return;
      const c = state.shop.cursors[slot];
      if (id !== "reset") state.shop.confirm = 0;
      c.row = row;
      c.col = shelves[row].indexOf(id);
      choose(slot, id);
    }
  }
  function status() {
    return {
      score: state.score,
      progress: cozy ? (limit < Infinity ? state.frame / limit : 0) : state.phase === "play" ? state.dayTick / DAY : state.phase === "shop" ? 1 : 0,
    };
  }
  reset();
  return {
    state, reset, step, status, tap, result, load,
    update: (_, first, second) => step(first, second),
    botPolicy: (slot = 1) => policy(slot, false),
    inspect: () => structuredClone(state),
  };
}
