// Everything the bistro remembers, what it can buy, and the story it tells.
// Pure data and integer math: the simulation, the save and the panels share it.

export const recipes = {
  onigiri: { name: "Onigiri", needs: ["rice", "nori"], value: 100 },
  sashimi: { name: "Salmon Sashimi Bento", needs: ["salmon", "rice", "garnish"], value: 175 },
  ramen: { name: "Tonkotsu Ramen", needs: ["noodles", "broth", "egg"], value: 185, cost: 150 },
  tempura: { name: "Ebi Tempura Set", needs: ["tempura", "rice"], value: 210, cost: 150 },
  golden: { name: "Golden Festival Bento", needs: ["salmon", "tempura", "garnish"], value: 300, cost: 240, after: "tempura" },
  maki: { name: "Garden Shiso Maki", needs: ["rice", "nori", "shiso"], value: 190, cost: 100 },
  gyoza: { name: "Crispy Gyoza Plate", needs: ["potsticker", "scallion"], value: 220, cost: 180 },
  grill: { name: "Yuzu Grilled Salmon", needs: ["seared", "yuzu", "rice"], value: 290, cost: 280, tier: 2 },
  parfait: { name: "Matcha Mochi Parfait", needs: ["mochi", "matcha"], value: 280, cost: 320, tier: 3, machine: "brewer" },
  imperial: { name: "Imperial Grand Bento", needs: ["seared", "tempura", "tea"], value: 440, cost: 520, tier: 3, machine: "brewer", after: "tempura" },
};
export const dishes = Object.keys(recipes);
// The bed grows these. `item` is what lands in a chef's hands.
export const crops = [
  { item: "shiso", name: "Shiso Herb" },
  { item: "scallion", name: "Golden Scallion" },
  { item: "leaf", name: "Matcha Leaf" },
  { item: "yuzu", name: "Sun Yuzu" },
];
export const herbs = crops.map((c) => c.item);
export const machines = {
  cooker: { name: "Auto Rice Cooker", line: "Hot rice, always ready", cost: 120 },
  turbo: { name: "Turbo Prep Board", line: "Chops twice as fast", cost: 200 },
  burner: { name: "Dual-Burner Wok", line: "Two dishes fry hands-free", cost: 320 },
  heater: { name: "Heated Pass Shelf", line: "Patient guests, +15% tips", cost: 280 },
  brewer: { name: "Matcha & Dessert Brewer", short: "Matcha Brewer", line: "Whisks matcha and yuzu tea", cost: 380, tier: 3 },
};
export const machineIds = Object.keys(machines);
export const wings = {
  wing2: { name: "Garden Terrace Wing", line: "Sunlit deck and a cedar bed", cost: 300, tier: 2 },
  wing3: { name: "Grand VIP Sushi & Tea Wing", line: "Golden pass pays +25%", cost: 750, tier: 3 },
};
const bedCosts = [80, 100, 130, 160, 200];
export const BEDS = 5;
export const STAGES = ["Empty", "Seed", "Sprout", "Lush leaves", "Golden ripe"];
// The apron ribbon, petal toque and golden toque, by lifetime stars.
export const looks = [0, 6, 18, 36];
export const lookNames = ["", "Festival apron", "Petal toque", "Golden toque"];
// Story gifts. Cozy players can buy the same things.
const gifts = { 2: { recipe: "maki", bed: true }, 3: { recipe: "tempura" }, 4: { recipe: "ramen" } };

// Rows of the bistro panel, top to bottom. The cursor walks this grid.
export const shelves = [
  ["wing2", "wing3", "bed"],
  machineIds,
  ["maki", "tempura", "ramen", "golden"],
  ["gyoza", "grill", "parfait", "imperial"],
  ["reset", "go"],
];

const MAX = { rev: 2 ** 20 - 1, day: 999, coins: 99999, stars: 4095, fresh: 7 };
const whole = (n, hi, lo = 0) => (Number.isSafeInteger(n) ? Math.min(hi, Math.max(lo, n)) : lo);

/** A clean campaign from anything: a save, another version's save, or nothing. */
export function campaign(raw = {}) {
  raw = raw && typeof raw === "object" ? raw : {};
  const list = (value, all) => all.filter((id) => Array.isArray(value) && value.includes(id));
  const tier = whole(raw.tier, 3, 1);
  const owned = list(raw.machines, machineIds).filter((id) => (machines[id].tier ?? 1) <= tier);
  const known = list(raw.recipes, dishes).filter((id) => (recipes[id].tier ?? 1) <= tier && (!recipes[id].machine || owned.includes(recipes[id].machine)));
  for (const id of ["onigiri", "sashimi"]) if (!known.includes(id)) known.push(id);
  known.sort((a, b) => dishes.indexOf(a) - dishes.indexOf(b));
  return {
    rev: whole(raw.rev, MAX.rev),
    day: whole(raw.day, MAX.day, 1),
    coins: whole(raw.coins, MAX.coins),
    stars: whole(raw.stars, MAX.stars),
    tier,
    machines: owned,
    recipes: known,
    beds: whole(raw.beds, tier > 1 ? BEDS : 1),
    plots: Array.from({ length: BEDS }, (_, i) => {
      const p = raw.plots?.[i] ?? {};
      return { crop: whole(p.crop ?? i % 4, 3), stage: whole(p.stage, 4), water: whole(p.water, 1), grow: 0 };
    }),
    fresh: crops.map((_, i) => whole(raw.fresh?.[i], MAX.fresh)),
  };
}
export const look = (camp) => looks.filter((n) => camp.stars >= n).length - 1;
export const earn = (camp, n) => (camp.coins = Math.min(MAX.coins, camp.coins + n));
export const stash = (camp, i, n) => (camp.fresh[i] = whole(camp.fresh[i] + n, MAX.fresh));

/** What the panel may say about one item: owned, locked (and why), or its price. */
export function offer(camp, id) {
  const known = machines[id] ?? wings[id] ?? recipes[id];
  const buy = (cost, why) => ({ cost, state: why ? "locked" : camp.coins < cost ? "poor" : "open", why });
  const tierName = (n) => "Needs the " + (n === 2 ? "Garden Terrace" : "VIP Wing");
  if (id === "bed") {
    if (camp.beds >= BEDS) return { state: "owned", cost: 0 };
    return buy(bedCosts[camp.beds], camp.beds && camp.tier < 2 ? tierName(2) : "");
  }
  if (!known) return { state: "open", cost: 0 };
  if (wings[id]) {
    if (camp.tier >= known.tier) return { state: "owned", cost: 0 };
    return buy(known.cost, camp.tier < known.tier - 1 ? tierName(2) : "");
  }
  if (camp.machines.includes(id) || camp.recipes.includes(id)) return { state: "owned", cost: 0 };
  let why = "";
  if (known.tier > camp.tier) why = tierName(known.tier);
  else if (known.machine && !camp.machines.includes(known.machine)) why = "Needs the Brewer";
  else if (known.after && !camp.recipes.includes(known.after)) why = "Needs Tempura first";
  return buy(known.cost, why);
}
function learn(camp, id) {
  if (!camp.recipes.includes(id)) camp.recipes.push(id);
  camp.recipes.sort((a, b) => dishes.indexOf(a) - dishes.indexOf(b));
}
/** Spends the coins and changes the bistro. False when it cannot. */
export function purchase(camp, id) {
  const { state, cost } = offer(camp, id);
  if (state !== "open" || !cost) return false;
  camp.coins -= cost;
  if (id === "bed") camp.beds++;
  else if (wings[id]) {
    camp.tier = wings[id].tier;
    if (id === "wing2") camp.beds = Math.min(BEDS, camp.beds + 1);
  } else if (machines[id]) {
    camp.machines.push(id);
    camp.machines.sort((a, b) => machineIds.indexOf(a) - machineIds.indexOf(b));
  } else learn(camp, id);
  bump(camp);
  return true;
}
export const bump = (camp) => (camp.rev = Math.min(MAX.rev, camp.rev + 1));
/** Close the books on a story day. Returns the coin bonus. */
export function closeDay(camp, stars) {
  const bonus = stars * 20;
  earn(camp, bonus);
  camp.stars = Math.min(MAX.stars, camp.stars + stars);
  camp.day = Math.min(MAX.day, camp.day + 1);
  const gift = gifts[camp.day];
  if (gift?.recipe) learn(camp, gift.recipe);
  if (gift?.bed) camp.beds = Math.max(1, camp.beds);
  bump(camp);
  return bonus;
}

// ---- Story ----

const beats = {
  1: ["momo", "A stall of our own!", "Two trays, one dream. Fill a tray, ring the bell, repeat!"],
  2: ["hana", "A tiny garden", "I planted a shiso bed by the shelf. Water it, and fresh dishes earn 50% more!"],
  3: ["kuma", "Kuma brings the fire", "Shrimp: chop first, then fry. Tempura is on the menu!"],
  4: ["yuzu", "Grandma’s broth", "Simmer the stock slowly. Ramen night starts now!"],
  5: ["momo", "Word is spreading", "Guests are asking about a garden terrace. Shall we save up?"],
  6: ["kuma", "Machines, chef!", "A good machine is a third pair of hands. Peek in the Bistro panel."],
  8: ["hana", "Four little crops", "Shiso, scallion, matcha, yuzu. Every bed can grow any of them."],
  10: ["yuzu", "The lantern letter", "The lantern guild wrote! A grand wing could be ours."],
  12: ["momo", "Remember day one?", "Two trays and a wobbly shelf. Look at us now!"],
  15: ["hana", "Festival of lanterns", "The whole harbor is coming. Let’s make them glow!"],
  20: ["momo", "The Grand Lantern Bistro", "From harbor stall to legend. Thank you, chef!"],
};
const daily = [
  ["kuma", "Morning, chef!", "Knives sharp, bellies empty. Let’s cook!"],
  ["hana", "Dew on the leaves", "Ripe crops sparkle gold. Pick them for sweeter tips."],
  ["yuzu", "Sunny outside", "Three quick dishes in a row light up a fever!"],
  ["momo", "Lanterns lit", "Smells wonderful in here already."],
];
const growth = [
  [(c) => c.tier === 3 && !c.machines.includes("brewer"), ["yuzu", "Our lantern wing", "The golden pass pays extra. A brewer would love that corner."]],
  [(c) => c.tier === 2 && c.beds < 4, ["hana", "Hello, terrace!", "There is room for more beds out here. I brought seeds."]],
];
/** One short card for the morning. */
export function beat(camp, mode = "story") {
  if (mode === "cozy") return { who: camp.day % 2 ? "hana" : "yuzu", title: "No rush today", text: "Guests are happy to wait. Cook, garden, and open the Bistro book anytime." };
  const [who, title, text] = beats[camp.day] ?? growth.find(([when]) => camp.day % 3 === 1 && when(camp))?.[1] ?? daily[camp.day % daily.length];
  return { who, title, text };
}

// ---- Daily events ----

// Every Story morning brings one of four. The day alone picks it, so a replay,
// a score check and both online seats agree without a single extra bit.
export const dailies = {
  lantern: { name: "Lantern Festival Night", line: "Fever pays double under the golden lanterns", tag: "Fever pays ×2", fever: 2 },
  bloom: { name: "Sunlit Garden Bloom", line: "Every crop grows twice as fast today", tag: "Crops grow 2× faster", grow: 2 },
  rush: { name: "Harbor Lunch Rush", line: "Hungry guests hurry in. Chained dishes pay +25%", tag: "Chains pay +25%", chain: 1.25, pace: 0.9, walk: 0.55 },
  critic: { name: "Grand Critic Visit", line: "Every third guest is a critic who tips +50%", tag: "Critics tip +50%", tip: 1.5, every: 3 },
};
/** Seconds between the shells a happy critic sets off, for the eye and ear. */
export const SHELL = 0.26;
const cycle = ["critic", "lantern", "bloom", "rush"];
// Day 15 is the harbor's own lantern festival in the story.
export const dailyOf = (day) => (day === 15 ? "lantern" : cycle[day % cycle.length]);
const calm = {};
/** What today's event changes. Empty in Cozy and Classic. */
export const perks = (state) => dailies[state.daily] ?? calm;
export const feverRate = (state) => perks(state).fever ?? 1.5;
/** Does the visiting critic hold this ticket? */
export const visiting = (state, id) => !!id && id % (perks(state).every ?? Infinity) === 0;

// ---- The recipe book ----

/** The recipe the Story teaches next, and what it takes. Null once all are known. */
export function nextRecipe(camp, mode = "story") {
  const unknown = dishes.filter((id) => !camp.recipes.includes(id));
  if (mode === "story")
    for (const [day, { recipe }] of Object.entries(gifts))
      if (+day > camp.day && unknown.includes(recipe)) return { id: recipe, how: "A gift on Day " + day };
  const rank = (id) => recipes[id].cost + (offer(camp, id).state === "locked" ? 1e4 : 0);
  const [id] = unknown.sort((a, b) => rank(a) - rank(b));
  if (!id) return null;
  const { cost, why } = offer(camp, id);
  return { id, how: why || cost + " coins in the Bistro" };
}

// ---- The campaign as input ----
// The arcade records, relays and verifies nothing but button bytes. So a run
// opens by reading its campaign from player one's input: 36 symbols of four
// bits, one stick position and Action each, clocked by Alt. A replay, a score
// check, a spectator and an online partner then all rebuild the same kitchen.

export const SYMBOLS = 36;
const widths = [
  ["rev", 20], ["day", 10], ["coins", 17], ["stars", 12],
];
function check(bits) {
  let h = 0x5a5;
  for (const b of bits) h = ((h << 1) ^ (h & 0x800 ? 0x80f : 0) ^ b) & 0xfff;
  return h;
}
export function encode(camp) {
  const bits = [];
  const put = (n, size) => {
    for (let i = size - 1; i >= 0; i--) bits.push((n >>> i) & 1);
  };
  const flags = (all, has) => all.forEach((id) => put(+has.includes(id), 1));
  put(1, 4);
  for (const [key, size] of widths) put(camp[key], size);
  put(camp.tier, 2);
  flags(machineIds, camp.machines);
  flags(dishes, camp.recipes);
  put(camp.beds, 3);
  for (const p of camp.plots) {
    put(p.crop, 2);
    put(p.stage, 3);
    put(p.water, 1);
  }
  for (const n of camp.fresh) put(n, 3);
  while (bits.length < SYMBOLS * 4 - 12) bits.push(0);
  put(check(bits), 12);
  return Array.from({ length: SYMBOLS }, (_, i) => bits.slice(i * 4, i * 4 + 4).reduce((n, b) => n * 2 + b, 0));
}
export function decode(symbols) {
  if (!Array.isArray(symbols) || symbols.length !== SYMBOLS) return null;
  const bits = symbols.flatMap((n) => [3, 2, 1, 0].map((i) => (n >>> i) & 1));
  let at = 0;
  const take = (size) => {
    let n = 0;
    while (size--) n = n * 2 + bits[at++];
    return n;
  };
  const sum = bits.slice(-12).reduce((n, b) => n * 2 + b, 0);
  if (check(bits.slice(0, -12)) !== sum || take(4) !== 1) return null;
  const raw = {};
  for (const [key, size] of widths) raw[key] = take(size);
  raw.tier = take(2);
  raw.machines = machineIds.filter(() => take(1));
  raw.recipes = dishes.filter(() => take(1));
  raw.beds = take(3);
  raw.plots = Array.from({ length: BEDS }, () => ({ crop: take(2), stage: take(3), water: take(1) }));
  raw.fresh = crops.map(() => take(3));
  return campaign(raw);
}
/** Symbol to stick and button, with Alt as the alternating clock. */
export function signal(symbol, index) {
  const cell = symbol >> 1;
  return { x: (cell % 3) - 1, y: Math.floor(cell / 3) - 1, action: !!(symbol & 1), alt: index % 2 === 0 };
}
export const symbolOf = (input) => (((Math.sign(input.y || 0) + 1) * 3 + Math.sign(input.x || 0) + 1) << 1) | +!!input.action;
