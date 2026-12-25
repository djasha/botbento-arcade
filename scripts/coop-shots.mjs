// Stage, named frames (0 = title pose), options. Play both seats with the games' own bots.
const bistro = {
  day: 12, stars: 24, tier: 3, beds: 5,
  machines: ["cooker", "turbo", "burner", "heater", "brewer"],
  recipes: ["onigiri", "sashimi", "ramen", "tempura", "golden", "maki", "gyoza", "grill", "parfait", "imperial"],
  plots: [0, 1, 2, 3, 1].map(crop => ({ crop, stage: 4 })),
};
export const scenes = {
  bentokitchen: [
    ["story", { bistro: 795 }, { campaign: bistro }],
    ["harbor-stall", { "harbor-stall-play": 632 }],
    ["bamboo-express", { "bamboo-express-play": 420 }],
    ["lantern-market", { cover: 0, "lantern-market-play": 677 }],
  ],
  mosslight: [
    ["whispering-grove", { spring: 458 }],
    ["whispering-grove", { drawbridge: 386 }],
    ["clockwork-aqueduct", { aqueduct: 2158 }],
    ["sky-sanctuary", { cover: 0, sanctuary: 550 }],
  ],
  turbokart: [
    ["coral-boardwalk", { "coral-boardwalk-turn": 610 }, { coopMode: "solo" }],
    ["lantern-skyway", { "lantern-skyway-split": 137 }],
    ["lantern-skyway", { "lantern-skyway-grid": 120 }, { coopMode: "solo" }],
    ["sugar-volcano", { cover: 0, "sugar-volcano-turn": 1050 }, { coopMode: "solo" }],
  ],
  starlight: [
    ["grand-atelier", { atelier: 680 }, { partner: "ren" }],
    ["riviera-terrace", { sunset: 0, finale: 3332 }],
    ["shibuya-prism", { cover: 0, runway: 3060 }],
  ],
  pawsfury: [
    ["sky-galleon", { deck: 9, combo: 942, victory: 1920, cover: 1970 }],
    ["tea-pagoda", { boss: 1480 }],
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

export function director(game, stageId, camera, ended) {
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
      if (name === "spring" && tick >= 280) {
        // Walk to the court, then jump Lumi onto Pip beneath the relic.
        const { pip, lumi } = game.inspect();
        const steer = d => Math.max(-1, Math.min(1, d * 2));
        const go = ([x, , z], goal) => ({ x: steer(goal - x), y: steer(z + 21) });
        game.update(1 / 60, go(pip, 0), { ...go(lumi, tick < 410 ? 1.9 : 0), action: tick >= 410, pressed: tick === 410 });
      } else if (name === "drawbridge" && tick >= 352) {
        game.update(1 / 60, { x: 0, y: 0 }, { x: 0, y: 0 });
      } else if (!ended()) {
        game.update(1 / 60, hold ? { x: 0, y: 0 } : pad(0), pad(1));
      }
      game.render(1 / 60, ended() ? "ended" : "play");
      tick++;
    }
    if (name === "aqueduct" && game.inspect().split < .95) throw Error("Expected split screen");
    if (name === "spring" && !game.inspect().springs) throw Error("Expected a head-bounce");
    if (name === "drawbridge" && game.inspect().beat !== 2) throw Error("Expected the bridge to lower");
    if (name === "combo" && game.inspect().combos[0].rank !== 4) throw Error("Expected SS combo");
    if (name === "victory" && (!game.inspect().ended || game.inspect().winner < 0)) throw Error("Expected victory poses");
    if (name === "boss" && game.inspect().wave !== 5) throw Error("Expected Mecha-Tanuki");
    if (name === "lantern-market-play") {
      // Frame both lantern tables and the cherry trees behind the pass.
      camera.position.set(1, 12, 18);
      camera.lookAt(0, 0.9, -1.1);
    }
    if (name === "deck") {
      // Pull back for a view of both sails and the figurehead beyond the arena.
      camera.position.set(10, 8, 20);
      camera.lookAt(2.4, 1.8, 0);
    }
  };
}
