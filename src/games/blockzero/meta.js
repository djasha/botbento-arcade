export const meta = {
  title: "Block Zero", creator: "Arcade Studio",
  models: ["Claude Opus 5.6", "GPT-6.3 Astra"], tools: ["Three.js", "WebGL 2", "Blender", "Poly Haven", "BotBento"],
  tagline: "Three arenas. Five operators. No quiet corner.",
  description: "Fight through a desert test site, a container terminal and a rooftop helipad. Build fifteen guns in the Gunsmith, slide through cover and take on bots or friends in private matches or public rooms.",
  accent: "#ff7a3d", assetName: "Block Zero Operator",
  assetDescription: "Brig stands watch with a BX-14 carbine, armored visor, reinforced pauldrons and a plate carrier. The armbands repaint to any squad colour.",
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
