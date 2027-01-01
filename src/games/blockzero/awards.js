// Career stats, achievements and the weapon finishes they unlock. Pure data and
// maths, shared by the lobby, the profile and the end-of-match screen.
import { WEAPONS } from "./weapons.js";

export const ACHIEVEMENT_XP = 250;
export const STATS = ["kills", "deaths", "wins", "matches", "best", "heads", "melee", "frags", "far", "air", "revenge", "hold", "orbital", "assists", "ar", "smg", "sg", "mk", "side"];
// Each achievement is one counter and one goal, so progress is always visible.
export const ACHIEVEMENTS = [
  { id: "arrival", name: "First day on the block", note: "Finish a match", stat: "matches", goal: 1 },
  { id: "rifle", name: "Straight shooter", note: "50 eliminations with assault rifles", stat: "ar", goal: 50 },
  { id: "breeze", name: "Sea breeze", note: "50 eliminations with submachine guns", stat: "smg", goal: 50 },
  { id: "terrace", name: "Terrace farmer", note: "25 eliminations with shotguns", stat: "sg", goal: 25 },
  { id: "patience", name: "Patience", note: "40 eliminations with marksman rifles", stat: "mk", goal: 40 },
  { id: "roots", name: "Deep roots", note: "Assist teammates 40 times", stat: "assists", goal: 40 },
  { id: "stitch", name: "Every stitch counts", note: "75 headshots", stat: "heads", goal: 75 },
  { id: "together", name: "Woven together", note: "Win 10 matches", stat: "wins", goal: 10 },
  { id: "slice", name: "Fresh slice", note: "15 knife eliminations", stat: "melee", goal: 15 },
  { id: "return", name: "The return", note: "Get even 25 times with whoever last took you out", stat: "revenge", goal: 25 },
  { id: "tree", name: "Tree of life", note: "Hold the hardpoint for 5 minutes in total", stat: "hold", goal: 300 },
  { id: "flight", name: "Sunbird in flight", note: "20 eliminations while sliding or in the air", stat: "air", goal: 20 },
  { id: "horizon", name: "Over the horizon", note: "25 eliminations from beyond 35 metres", stat: "far", goal: 25 },
  { id: "raise", name: "Raise it high", note: "Reach a 7 streak", stat: "best", goal: 7 },
  { id: "legend", name: "Block legend", note: "500 eliminations", stat: "kills", goal: 500 },
  { id: "signal", name: "Signal found", note: "10 eliminations", stat: "kills", goal: 10 },
  { id: "cold", name: "Cold hands", note: "20 eliminations with sidearms", stat: "side", goal: 20 },
  { id: "forged", name: "Forged in fire", note: "20 eliminations with frag grenades", stat: "frags", goal: 20 },
  { id: "wreath", name: "Olive wreath", note: "Win 25 matches", stat: "wins", goal: 25 },
];
// tile is the cell in weapons/skins.webp; tint colours it. metal 1 is plated.
// Above the brightness in inlay the finish is bare metal. glow is the strength of
// its lit lines, scale its repeats per metre and flight its shift at a low angle.
// detail is the size of the roughness and metal map; 512 px unless it says more.
export const CAMOS = [
  { id: "factory", name: "Factory", note: "As issued" },
  { id: "cyber_pulse", name: "Cyber Pulse", note: "Live cyan and magenta circuits", tint: [.05,.09,.15], metal: .86, glow: 2.4 },
  { id: "chrome_carbon", name: "Chrome Carbon", note: "Twill weave, liquid chrome", tint: [.2,.22,.25], metal: .4, inlay: .5, scale: 5 },
  { id: "crimson_circuit", name: "Crimson Circuit", note: "Matte black, lit tactical lines", tint: [.13,.025,.02], metal: .12, glow: 2.2 },
  { id: "midnight_tatreez", name: "Midnight Tatreez", note: "Embroidery that glows after dark", tint: [.09,.03,.08], metal: .2, glow: .85 },
  { id: "verdant_cyber", name: "Verdant Cyber", note: "Carbon weave, living emerald circuits", tint: [.03,.15,.12], metal: .34, inlay: .5, glow: 1.9, detail: 1024 },
  { id: "solar_chrome", name: "Solar Chrome", note: "Liquid titanium, gold micro-hex", tint: [.72,.56,.32], metal: 1, glow: 1.1, detail: 1024 },
  { id: "sakura_neon", name: "Sakura Neon", note: "Midnight indigo, razor-cut neon", tint: [.05,.04,.2], metal: .72, glow: 2.1, detail: 1024 },
  { id: "alquds_gold", name: "Al-Quds Gold", note: "24K tatreez and olive on emerald", tint: [.02,.1,.07], metal: .16, inlay: .4, glow: .34, detail: 1024 },
  { id:"damascus", name:"Folded Damascus", tint:[.41,.52,.64], metal:.94 },
  { id:"titanium", name:"Smoked titanium", tint:[.49,.51,.59], metal:.9 },
  { id:"desert", name:"Dune patrol", tint:[.67,.48,.28] },
  { id:"urban", name:"Urban fragments", tint:[.24,.27,.31] },
  { id:"tiger", name:"Tiger stripe", tint:[.77,.32,.08] },
  { id:"obsidian", name:"Obsidian inlay", tint:[.11,.11,.13], metal:.84, inlay:.48 },
  { id:"cobalt", name:"Cobalt anodized", tint:[.04,.24,.9], metal:.78 },
  { id:"crimson", name:"Crimson anodized", tint:[.75,.03,.09], metal:.8 },
  { id:"emerald", name:"Emerald anodized", tint:[.025,.61,.31], metal:.78 },
  { id: "carbon", name: "Carbon", need: "arrival", tile: 0, tint: [0.14, 0.15, 0.17], metal: .42, scale: 6 },
  { id: "mesa", name: "Mesa contour", need: "rifle", tile: 1, tint: [0.72, 0.52, 0.3] },
  { id: "tide", name: "Gaza tide", need: "breeze", tile: 2, tint: [0.05, 0.42, 0.5] },
  { id: "terrace", name: "Terraces", need: "terrace", tile: 3, tint: [0.45, 0.4, 0.22] },
  { id: "night", name: "Night embroidery", need: "patience", tile: 4, tint: [0.06, 0.08, 0.2] },
  { id: "olive", name: "Olive grove", need: "roots", tile: 5, tint: [0.26, 0.34, 0.14] },
  { id: "tatreez", name: "Tatreez", need: "stitch", tile: 6, tint: [0.62, 0.05, 0.07] },
  { id: "keffiyeh", name: "Keffiyeh", need: "together", tile: 7, tint: [0.92, 0.9, 0.86] },
  { id: "watermelon", name: "Watermelon", need: "slice", tile: 8, tint: [0.8, 0.12, 0.14] },
  { id: "key", name: "Key of return", need: "return", tile: 9, tint: [0.36, 0.22, 0.12] },
  { id: "mosaic", name: "Jericho mosaic", need: "tree", tile: 10, tint: [0.76, 0.6, 0.36] },
  { id: "sunbird", name: "Sunbird", need: "flight", tile: 11, tint: [0.05, 0.24, 0.5], metal: 0.6, flight: 1 },
  { id: "dusk", name: "Dusk", need: "horizon", tile: 12, tint: [0.9, 0.36, 0.2] },
  { id: "flag", name: "Palestine Flag", need: "raise", tile: 13, tint: [0.95, 0.51, 0.1] },
  { id: "gold", name: "Gold leaf", need: "legend", tile: 14, tint: [1, 0.68, 0.18], metal: 1 },
  { id: "sakura_glitch", name: "Neon Glitch", need: "signal", tint: [.62,.06,.46], metal: .45, glow: 1.5, flight: .6 },
  { id: "arctic_frost", name: "Arctic Frost", need: "cold", tint: [.58,.78,.9], metal: .55 },
  { id: "damascus_obsidian", name: "Obsidian Damascus", need: "forged", tint: [.1,.1,.12], metal: .92 },
  { id: "golden_olive", name: "Golden Olive", need: "wreath", tint: [.86,.66,.36], metal: 1 },
];
export const progress = (a, stats) => Math.min(1, (stats?.[a.stat] ?? 0) / a.goal);
export const earned = stats => ACHIEVEMENTS.filter(a => progress(a, stats) >= 1).map(a => a.id);
export const unlocked = (camo, stats) => { const c = CAMOS.find(c => c.id === camo); if (!c) return false; const a = c.need && ACHIEVEMENTS.find(a => a.id === c.need); return !a || progress(a, stats) >= 1; };

// Read older, partial saves without adding derived values to the profile.
const counter = n => Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
const counters = profile => Object.fromEntries(STATS.map(k => [k, counter(profile?.stats?.[k])]));
const rate = (value, total) => total ? Math.round(Math.min(1, value / total) * 1000) / 10 : 0;
export function careerSummary(profile) {
  const s = counters(profile);
  return { ...s, kd: s.kills / Math.max(1, s.deaths), winRate: rate(s.wins, s.matches), headshotRate: rate(s.heads, s.kills) };
}

const classes = { ar: "Assault Rifles", smg: "SMGs", sg: "Shotguns", mk: "Marksman", side: "Sidearms", melee: "Melee / Katana" };
const tiers = ["Recruit", "Bronze", "Silver", "Gold", "Obsidian"];
/** Silver is the class finish. Bronze is halfway there, then each tier doubles the target. */
export function weaponMastery(stats) {
  return Object.entries(classes).map(([stat, name]) => {
    const kills = counter(stats?.[stat]), goal = ACHIEVEMENTS.find(a => a.stat === stat).goal;
    const targets = [0, Math.ceil(goal / 2), goal, goal * 2, goal * 4];
    const tier = targets.findLastIndex(n => kills >= n);
    const target = targets[tier + 1] ?? targets[tier];
    return { stat, name, kills, tier: tiers[tier], nextTier: tiers[tier + 1] ?? null, target, progress: Math.min(1, kills / target) };
  });
}

/** Synced awards can predate this device's class counters. Never offer those finishes again. */
export function nextUnlocks(profile, limit = 3) {
  const stats = counters(profile), owned = new Set(profile?.achievements);
  const locked = [];
  for (const a of ACHIEVEMENTS) {
    const fraction = progress(a, stats);
    if (owned.has(a.id) || fraction >= 1) continue;
    const camo = CAMOS.find(c => c.need === a.id);
    if (!camo) continue;
    const current = stats[a.stat];
    locked.push({ ...a, camoId: camo.id, camoName: camo.name, current, remaining: a.goal - current,
      progress: fraction, percent: rate(current, a.goal), xp: ACHIEVEMENT_XP });
  }
  // Stable sort leaves equal distances in achievement order.
  return locked.sort((a, b) => b.progress - a.progress || a.remaining - b.remaining).slice(0, Math.max(0, limit));
}

/** Counts one player's match from simulation events. Feed every event once. */
export function createTally(id,career,notify) {
  const seen=new Set(career?.achievements);
  function check() {
    for (const a of ACHIEVEMENTS) {
      if (seen.has(a.id)) continue;
      const prev=career.stats[a.stat]??0;
      if ((a.stat==="best"?Math.max(prev,t.best):prev+t[a.stat])>=a.goal) {
        seen.add(a.id); notify(a.id);
      }
    }
  }
  const t = Object.fromEntries(STATS.map(k => [k, 0]));
  return {
    stats: t,
    event(e) {
      if (e.type === "kill" && e.id === id && !e.self) {
        t.kills++; if (e.head) t.heads++; if (e.long || e.far > 35) t.far++; if (e.air) t.air++; if (e.revenge) t.revenge++; t.best = Math.max(t.best, e.streak ?? 0);
        const group = WEAPONS[e.weapon]?.class;
        if (e.weapon === "melee") t.melee++;
        else if (e.weapon === "frag") t.frags++;
        else if (e.weapon === "orbital") t.orbital++;
        else if (Object.hasOwn(t, group)) t[group]++;
      } else if (e.type === "kill" && e.target === id) t.deaths++;
      else if (e.type === "score" && e.id === id) { if (e.reason === "Holding") t.hold++; else if (e.reason === "Assist") t.assists++; }
      if (notify && e.id===id && (e.type==="kill" || e.type==="score")) check();
    },
  };
}
/** Adds a match to career stats. best is a maximum, everything else a sum. */
export function addStats(career, match) {
  return Object.fromEntries(STATS.map(k => [k, k === "best" ? Math.max(career?.best ?? 0, match?.best ?? 0) : (career?.[k] ?? 0) + (match?.[k] ?? 0)]));
}
