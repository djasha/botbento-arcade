export const hasMultiplayer = game => game.id !== "lantern";
export const categories = {
  racing: { label: "Racing", matches: game => /race|racing/i.test(game.genre) },
  action: { label: "Action", matches: game => ["afterglow", "ironveil", "wreckforge", "blockzero"].includes(game.id) },
  adventure: { label: "Adventure", matches: game => ["skyloom", "breakwater", "sunspire", "lantern"].includes(game.id) },
  multiplayer: { label: "Multiplayer", matches: hasMultiplayer },
};
