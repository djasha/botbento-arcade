// Three medals for every game and a few for the whole Arcade. Targets come from
// full runs on Standard: silver is a good run, gold matches or beats the
// built-in pace bot. Any difficulty counts.
import { best, levels, titles } from "./catalog.js";

export const tiers = ["bronze", "silver", "gold"];
export const targets = {
  coastline: [15000, 32000, 48000],
  skyloom: [2500, 4800, 7000],
  afterglow: [4500, 11000, 20000],
  breakwater: [700, 1300, 1850],
  ionwake: [16000, 24000, 32000],
  frostline: [12000, 24000, 36000],
  starvault: [12000, 24000, 36000],
  sunspire: [500, 1000, 1200],
  ironveil: [800, 3000, 8000],
  ironroad: [12000, 18000, 23000],
  wreckforge: [60000, 180000, 350000],
  apexgt: [12000, 26000, 45000],
  blockzero: [2500, 6500, 11500],
  bentokitchen: [1500, 5200, 10500],
  crumbcircuit: [7600, 10000, 12750],
  kazedrift: [9000, 20000, 32000],
  turbokart: [3500, 8000, 11000],
  pawsfury: [5000, 14500, 20500],
  mosslight: [1500, 4500, 8700],
  starlight: [13000, 17000, 21000],
  lantern: [1600, 2300, 2800],
  nitrowash: [10000, 17500, 28000],
};

// Lantern Atlas keeps one best score for each puzzle. Only the opening garden is ranked.
export const lanternKey = "lantern:best:v1-148-2eac2d4543d53a91";

/** The best score saved here on any difficulty. */
export function topScore(storage, game) {
  if (game.id !== "lantern") return Math.max(...levels.map(level => best(storage, game, level)));
  try { return Number(/^\d{1,4}$/.exec(storage?.getItem(lanternKey) ?? "")?.[0] ?? 0); } catch { return 0; }
}

export const medalCount = (id, score) => targets[id].filter(goal => score >= goal).length;
export const nextMedal = (id, score) => {
  const at = medalCount(id, score);
  return at < 3 ? { tier: tiers[at], goal: targets[id][at], share: Math.min(1, score / targets[id][at]) } : null;
};

const sum = (values, pick) => values.reduce((total, v) => total + pick(v), 0);
/** Every goal is a count and a target, so progress is always visible. */
export const goals = [
  { id: "first", name: "First run", note: "Finish a game", goal: 1, of: s => s.plays },
  { id: "tour", name: "Grand tour", note: "Play 7 different games", goal: 7, of: s => s.played },
  { id: "all", name: "Full house", note: "Play all " + titles.length + " games", goal: titles.length, of: s => s.played },
  { id: "hour", name: "Hour of play", note: "Play for an hour", goal: 60, of: s => Math.floor(s.seconds / 60) },
  { id: "expert", name: "Sharp end", note: "Finish 5 runs on Expert", goal: 5, of: s => s.expert },
  { id: "gold", name: "Gold standard", note: "Earn 5 gold medals", goal: 5, of: s => s.gold },
];

/** Everything the pages show about this player, from saves on this device. */
export function standing(storage, history, only = titles) {
  const games = only.map(game => {
    const score = topScore(storage, game), log = history.games[game.id];
    return { game, score, medals: medalCount(game.id, score), plays: log?.plays ?? 0, seconds: log?.seconds ?? 0, last: log?.last ?? 0 };
  });
  const stats = {
    plays: sum(games, g => g.plays), seconds: sum(games, g => g.seconds),
    played: games.filter(g => g.plays || g.score || g.seconds > 60).length,
    medals: sum(games, g => g.medals), gold: games.filter(g => g.medals === 3).length,
    expert: history.expert,
  };
  return { games, stats, goals: goals.map(g => ({ ...g, done: Math.min(g.goal, g.of(stats)) })) };
}

/** Block Zero keeps its own career on this device. */
export function career(storage, handle) {
  try {
    const key = "blockzero.profile.v1" + (handle ? "." + handle.toLowerCase() : "");
    const stats = JSON.parse(storage?.getItem(key) ?? "null")?.stats;
    if (!stats || typeof stats !== "object") return null;
    const n = k => (Number.isFinite(stats[k]) && stats[k] > 0 ? Math.floor(stats[k]) : 0);
    return { matches: n("matches"), wins: n("wins"), kills: n("kills"), deaths: n("deaths"), count: n };
  } catch { return null; }
}
