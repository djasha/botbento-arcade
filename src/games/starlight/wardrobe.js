// Couture data shared by the simulation, the HUD and the renderer: silhouettes,
// accessories, dyes, themes and how a finished look is judged. No Three.js here.
export const SLOTS = ["back", "head", "neck", "feet"];
export const PIECES = {
  gown: { name: "Evening Gown", slot: "base" },
  suit: { name: "Tailored Suit", slot: "base" },
  cyber: { name: "Cyber Jacket", slot: "base" },
  mini: { name: "Ruffled Mini", slot: "base" },
  cape: { name: "Silk Cape", slot: "back" },
  wings: { name: "Crystal Wings", slot: "back" },
  heels: { name: "Gala Heels", slot: "feet" },
  boots: { name: "Couture Boots", slot: "feet" },
  hat: { name: "Couture Sunhat", slot: "head" },
  tiara: { name: "Star Tiara", slot: "head" },
  pearls: { name: "Pearl Collar", slot: "neck" },
  shades: { name: "Statement Shades", slot: "neck" },
};
export const BASES = ["gown", "suit", "cyber", "mini"];
// Left wall first, then right wall, both from the back of the room to the front.
export const ACCESSORIES = ["cape", "wings", "heels", "boots", "hat", "tiara", "pearls", "shades"];

// `mate` is the tint accessories take beside this dye.
export const DYES = [
  { id: "rose", name: "Rose", hex: "#ff5c9e", mate: "#ffd7e6" },
  { id: "gold", name: "Champagne", hex: "#f2c46d", mate: "#fff1cf" },
  { id: "cyan", name: "Neon Cyan", hex: "#19d9f2", mate: "#d2fbff" },
  { id: "violet", name: "Violet", hex: "#8a5cff", mate: "#e2d6ff" },
  { id: "coral", name: "Coral", hex: "#ff7350", mate: "#ffe0d2" },
  { id: "emerald", name: "Emerald", hex: "#17b878", mate: "#d0ffe6" },
];

// `bases` lists the lead silhouette and the companion one; both count in full for a duo.
export const THEMES = [
  { id: "paris", name: "Paris Haute Couture", line: "Sweeping gowns, silk and pearls", bases: ["gown", "suit"], dyes: [0, 1, 3], wants: { back: "cape", head: "hat", neck: "pearls", feet: "heels" }, prestige: "Aurora Silk" },
  { id: "tokyo", name: "Tokyo Cyber-Pop", line: "Neon jackets, wings and shades", bases: ["cyber", "mini"], dyes: [2, 3, 0], wants: { back: "wings", head: "tiara", neck: "shades", feet: "boots" }, prestige: "Holo Sequin" },
  { id: "riviera", name: "Sunset Riviera Gala", line: "Sharp suits at golden hour", bases: ["suit", "gown"], dyes: [4, 1, 2], wants: { back: "cape", head: "hat", neck: "shades", feet: "heels" }, prestige: "Gilded Wave" },
  { id: "garden", name: "Enchanted Garden Ball", line: "Ruffles, crystal wings, tiaras", bases: ["mini", "gown"], dyes: [5, 0, 1], wants: { back: "wings", head: "tiara", neck: "pearls", feet: "boots" }, prestige: "Moonpetal Crystal" },
];

export const emptyLook = () => ({ base: null, back: null, head: null, neck: null, feet: null });

/** Scores one look out of 100, split the way the judges talk about it. */
export function scoreLook(look, theme, out = {}) {
  out.silhouette = out.dye = out.tailoring = out.accessories = 0;
  const b = look.base;
  if (b) {
    const rank = theme.bases.indexOf(b.k);
    out.silhouette = rank === 0 ? 22 : rank === 1 ? 20 : 8;
    out.tailoring = b.q === 2 ? 16 : b.q === 1 ? 10 : 0;
    out.dye = b.d < 0 ? 0 : theme.dyes.includes(b.d) ? 16 : 6;
  }
  let filled = 0;
  for (const slot of SLOTS) if (look[slot]) { filled++; out.accessories += look[slot] === theme.wants[slot] ? 11 : 5; }
  if (b && filled === SLOTS.length) out.silhouette += 2;
  out.total = Math.min(100, out.silhouette + out.dye + out.tailoring + out.accessories);
  return out;
}

/** Two looks harmonise when both suit the theme and wear different dyes from its palette. */
export function duoHarmony(a, b, theme) {
  const fits = (l) => l.base && theme.bases.includes(l.base.k) && theme.dyes.includes(l.base.d);
  return !!(fits(a) && fits(b) && a.base.d !== b.base.d);
}

export const starsFor = (value) => value >= 92 ? 5 : value >= 74 ? 4 : value >= 54 ? 3 : value >= 30 ? 2 : 1;
export const JUDGES = ["Style", "Show", "Theme"];

/** Signature finishes a stylist keeps between shows, in the order cumulative stars unlock them. */
export const SIGNATURES = [
  { id: "sheen", name: "Rose-Gold Sequin Sheen", line: "Rose-gold trim and brighter sequins on every stitched garment", stars: 3 },
  { id: "tiara", name: "Diamond Starburst Tiara", line: "Turns the Star Tiara to white diamonds", stars: 9 },
  { id: "cape", name: "Imperial Velvet Cape", line: "Turns the Silk Cape to deep burgundy velvet", stars: 16 },
  { id: "halo", name: "Aurora Prism Halo", line: "A ring of prism light behind your model", stars: 25 },
];

/** A whole show out of five stars: your own cards when competing, both looks' cards when sharing. */
export function showRating(players, versus, slots) {
  const cards = 9, of = i => players[i].stars / cards;
  const value = versus ? Math.max(...slots.map(of)) : (of(0) + of(1)) / 2;
  return Math.min(5, Math.max(1, Math.round(value)));
}
