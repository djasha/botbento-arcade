export const meta = {
  title: "Block Zero", creator: "Arcade Studio",
  models: ["Claude Opus 5.6", "GPT-6.3 Astra"], tools: ["Three.js", "WebGL 2", "Blender", "Poly Haven", "BotBento"],
  tagline: "One block. Twelve operators. No quiet corner.",
  description: "A fast first-person shooter in a golden-hour desert cul-de-sac. Slide, vault and climb through two furnished houses, a walk-through delivery bus and neon lanes. Build fifteen guns in the Gunsmith, earn tatreez, keffiyeh and olive finishes, and fight bots or friends in Team Deathmatch, Free-for-All and Hardpoint.",
  accent: "#ff7a3d", assetName: "Block Zero Operator",
  assetDescription: "The squad heavy from the game, standing watch with a BX-14 carbine: helmet and headset, keffiyeh, plate carrier and camouflage, with the artwork baked into the geometry. The armbands repaint to any squad colour.",
  primaryLabel: "K / D", secondaryLabel: "Block", action: "Fire", alt: "Focus", throttle: "both",
  controls: [
    { keys: "W A S D · Mouse", label: "Move and aim in a live match. Click fires, right click aims" },
    { keys: "Shift · C · Space", label: "Sprint, slide or crouch, and jump. Jump at a ledge to climb it" },
    { keys: "R · Q · G · V", label: "Reload, swap guns, throw a frag, strike with the knife" },
    { keys: "3 · 4 · 5", label: "Call the UAV, Overclock and Orbital Strike you earned" },
    { keys: "↑ ↓ ← →", label: "Ranked run: push or fall back, and strafe" },
    { keys: "Space / Shift", label: "Ranked run: fire, and focus your aim or sprint" },
  ],
  objective: "Win the block. In the ranked run you have two minutes: push, strafe, focus and chain eliminations before the clock runs out.",
  scoring: "Ranked run: 400 per elimination and 550 for a headshot, multiplied up to 2× by quick chains. 150 per assist, points for every hit, and a bonus for holding the block. Harder bots pay more.",
};
