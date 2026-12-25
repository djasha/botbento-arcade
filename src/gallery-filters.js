// Whole rows on a four-column grid: one wide game and two regular ones, or four
// regular ones. Regular games always come in pairs, so two columns fill too.
// Returns true for each wide game.
export function bentoRows(count) {
  if (count < 3) return Array(count).fill(true);
  let best;
  for (let wide = 0; wide * 2 <= count && wide < 2; wide++)
    for (let threes = 0; threes * 3 + wide * 2 <= count; threes++) {
      const fours = (count - wide * 2 - threes * 3) / 4;
      if (!Number.isInteger(fours)) continue;
      const cost = Math.abs(threes - fours) + wide * 2;
      if (!best || cost < best.cost) best = { cost, threes, fours, wide };
    }
  const rows = [];
  let { threes, fours } = best;
  for (let right = false; threes || fours; ) {
    if (threes) {
      rows.push(right ? [false, false, true] : [true, false, false]);
      right = !right;
      threes--;
    }
    if (fours) {
      rows.push([false, false, false, false]);
      fours--;
    }
  }
  if (best.wide) rows.push([true, true]);
  return rows.flat();
}

export const hasMultiplayer = game => game.id !== "lantern";
export const genres = {
  racing: { label: "Racing", matches: game => /race|racing/i.test(game.genre) },
  action: { label: "Action", matches: game => ["afterglow", "ironveil", "wreckforge", "blockzero", "pawsfury", "bentokitchen", "starlight"].includes(game.id) },
  adventure: { label: "Adventure", matches: game => ["skyloom", "breakwater", "sunspire", "lantern", "mosslight"].includes(game.id) },
};
export const categories = {
  coop: { label: "2P Co-Op", matches: game => Boolean(game.coop) },
  ...genres,
  multiplayer: { label: "Multiplayer", matches: hasMultiplayer },
};
