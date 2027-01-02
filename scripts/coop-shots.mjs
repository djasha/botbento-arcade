// Stage, named frames (0 = title pose), options. Play both seats with the games' own bots.
const bistro = {
  day: 12, stars: 24, tier: 3, beds: 5,
  machines: ["cooker", "turbo", "burner", "heater", "brewer"],
  recipes: ["onigiri", "sashimi", "ramen", "tempura", "golden", "maki", "gyoza", "grill", "parfait", "imperial"],
  plots: [0, 1, 2, 3, 1].map(crop => ({ crop, stage: 4 })),
};
export const scenes = {
  crumbcircuit: [
    ["toast", { "toast-arch": 308 }, { coopMode: "solo" }],
    ["sofa", { "sofa-hoop": 292 }, { coopMode: "solo", character: "pop" }],
    ["moon", { "moon-roll": 832 }, { coopMode: "solo", character: "bolt" }],
    ["bath", { cover: 200, "bath-hoop": 294 }, { coopMode: "solo" }],
    ["bath", { "bath-split": 385 }, { character: "zip", partner: "bolt" }],
  ],
  bentokitchen: [
    ["story", { bistro: 795 }, { campaign: bistro }],
    ["harbor-stall", { cover: 0, "harbor-stall-play": 632 }],
    ["bamboo-express", { "bamboo-express-play": 420 }],
    ["lantern-market", { "lantern-market-play": 677 }],
  ],
  mosslight: [
    ["whispering-grove", { spring: 458 }],
    ["whispering-grove", { drawbridge: 386 }],
    ["clockwork-aqueduct", { aqueduct: 2158 }],
    ["sky-sanctuary", { cover: 0, sanctuary: 550 }],
  ],
  turbokart: [
    ["coral-boardwalk", { "coral-boardwalk-turn": 495 }, { coopMode: "solo" }],
    ["lantern-skyway", { "lantern-skyway-split": 137 }],
    ["lantern-skyway", { cover: 0, "lantern-skyway-hill": 265 }, { coopMode: "solo" }],
    ["sugar-volcano", { "sugar-volcano-turn": 1050 }, { coopMode: "solo" }],
  ],
  starlight: [
    ["grand-atelier", { atelier: 680 }, { partner: "ren" }],
    ["riviera-terrace", { cover: 0, sunset: 2410, finale: 3332 }],
    ["shibuya-prism", { runway: 3060 }],
  ],
  pawsfury: [
    ["sky-galleon", { deck: 9, combo: 942, victory: 1920, cover: 1970 }],
    ["tea-pagoda", { boss: 1480 }],
  ],
};

// prepare() deliberately tolerates missing files for offline players. Release
// photography must check the decoded assets before constructing the scene.
export async function checkArt(id, mod) {
  // Crumb Circuit builds its cars, set and textures procedurally.
  if (id === "crumbcircuit") {
    const toy = mod.createAsset();
    if (!toy.getObjectByProperty("isMesh", true)) throw Error("Missing die-cast car");
    toy.traverse(o=>{ if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
    return;
  }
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
    if (name === "cover" && stageId === "harbor-stall") {
      // Keep the gate on the left and the sailboat on the right in frame.
      camera.position.set(0, 11, 22);
      camera.lookAt(0, 1.4, -1);
    }
    if (name === "cover" && stageId === "bath") {
      // Zip leaves the ramp as the cat reaches over and a rival rolls through the hoop.
      camera.position.set(-5.77, 1.68, -13.74);
      camera.lookAt(0.1, 2.31, -20.22);
      camera.fov = 47;
      camera.updateProjectionMatrix();
    }
    if (name === "cover" && stageId === "riviera-terrace") {
      camera.position.set(0, 1.55, -61.1);
      camera.lookAt(0, 1.95, -67.6);
    }
    if (name === "runway") {
      // The photo has no pose track. Give both hats a little headroom.
      camera.clearViewOffset();
      camera.zoom = .93;
      camera.updateProjectionMatrix();
    }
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
