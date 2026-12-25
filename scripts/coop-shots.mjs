// Stage, named frames (0 = title pose), options. Play both seats with the games' own bots.
const bistro = {
  day: 12, stars: 24, tier: 3, beds: 5,
  machines: ["cooker", "turbo", "burner", "heater", "brewer"],
  recipes: ["onigiri", "sashimi", "ramen", "tempura", "golden", "maki", "gyoza", "grill", "parfait", "imperial"],
  plots: [0, 1, 2, 3, 1].map(crop => ({ crop, stage: 4 })),
};
export const scenes = {
  bentokitchen: [
    ["story", { cover: 0, bistro: 515 }, { campaign: bistro }],
    ["harbor-stall", { "harbor-stall-play": 250 }],
    ["bamboo-express", { "bamboo-express-play": 312 }],
    ["lantern-market", { "lantern-market-play": 315 }],
  ],
  mosslight: [
    ["whispering-grove", { cover: 0, "0-550": 550, grove: 750 }],
    ["clockwork-aqueduct", { aqueduct: 2158 }],
    ["sky-sanctuary", { "2-550": 550 }],
  ],
  turbokart: [
    ["coral-boardwalk", { "coral-boardwalk-turn": 525 }, { coopMode: "solo" }],
    ["lantern-skyway", { "lantern-skyway-split": 245 }],
    ["lantern-skyway", { cover: 0, "lantern-skyway-grid": 60 }, { coopMode: "solo" }],
    ["sugar-volcano", { "sugar-volcano-turn": 1050 }, { coopMode: "solo" }],
  ],
  starlight: [
    ["grand-atelier", { cover: 0, "0-500": 500 }, { partner: "ren" }],
    ["riviera-terrace", { "2-0": 0, "2-500": 500 }],
    ["shibuya-prism", { "1-0": 0 }],
  ],
  pawsfury: [
    ["sky-galleon", { cover: 0, deck: 9, fury: 878 }],
    ["tea-pagoda", { boss: 1328 }],
    ["neon-dojo", { versus: 9 }, { subMode: "versus", character: "kitsune", partner: "mochi" }],
  ],
};

// prepare() deliberately tolerates missing files for offline players. Release
// photography must check the decoded assets before constructing the scene.
export async function checkArt(id, mod) {
  const art = await mod.prepare();
  const ready = {
    bentokitchen: async () => (await import("../src/games/bentokitchen/assets.js")).art()?.chef,
    mosslight: () => art?.ready,
    turbokart: () => art?.every(Boolean),
    starlight: () => art?.figure,
    pawsfury: () => art?.every(file => file.status === "fulfilled"),
  };
  if (!await ready[id]()) throw Error(id + " failed to prepare full art");
}

export function director(game, stageId, camera) {
  let tick = 0;
  const last = [{}, {}];
  function pad(slot) {
    const input = game.botPolicy(slot);
    const result = { ...input, pressed: input.pressed ?? (input.action && !last[slot].action),
      altPressed: input.altPressed ?? (input.alt && !last[slot].alt) };
    last[slot] = input;
    return result;
  }
  return (name, target) => {
    while (tick < target) {
      // Let Lumi scout ahead until both halves of the Aqueduct are visible.
      const hold = stageId === "clockwork-aqueduct" && tick >= 1500;
      game.update(1 / 60, hold ? { x: 0, y: 0 } : pad(0), pad(1));
      game.render(1 / 60, "play");
      tick++;
    }
    if (name === "aqueduct" && game.inspect().split < .95) throw Error("Expected split screen");
    if (name === "fury" && !game.inspect().players.some(p => p.fury === 100)) throw Error("Expected full Fury");
    if (name === "boss" && game.inspect().wave !== 5) throw Error("Expected Mecha-Tanuki");
    if (name === "deck") {
      // Pull back for a view of both sails and the figurehead beyond the arena.
      camera.position.set(10, 8, 20);
      camera.lookAt(2.4, 1.8, 0);
    }
  };
}
