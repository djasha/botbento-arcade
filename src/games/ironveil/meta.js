import { DUEL_STAGES, FIGHTERS } from "./roster.js";

export const meta = {
  title: "Ironveil Duel",
  coop: {
    kind: "versus", camera: "shared", triggers: "buttons", onlineLockstep: true,
    localLabel: "2P Local", onlineLabel: "Duel online",
    stages: DUEL_STAGES, characters: FIGHTERS,
  },
  creator: "Arcade Studio",
  models: ["Gemini 4 Neon"],
  tools: ["T3 Code", "BotBento"],
  tagline: "Four fighters. Three arenas. Hold the line.",
  description:
    "Original 2.5D martial-arts fighter with combos, crouch sweeps, anti-air uppercuts, signature energy waves, throws, and EX supers across three golden-hour and twilight arenas. Fight bots, play 2P Local Versus on one keyboard, duel live 1v1 head-to-head online, or watch live bot-vs-bot matches.",
  accent: "#ff5a2f",
  assetName: "Ember Ronin Champion",
  assetDescription: "Articulated masked ronin in an iron-rimmed crest hat, bronze pauldrons, flowing twin scarf and glowing gauntlets atop an octagonal basalt plinth.",
  primaryLabel: "HP",
  secondaryLabel: "EX",
  action: "Strike",
  alt: "Special",
  controls: [
    { keys: "A / D · Left / Right", label: "Advance, retreat (hold back to block), double-tap to dash" },
    { keys: "W / S · Up / Down", label: "Jump or crouch (down-back blocks low sweeps), or use the touch stick" },
    { keys: "Space / J", label: "3-hit combo, crouch sweep, or airborne overhead kick" },
    { keys: "Shift / K", label: "Heavy strike, Forward+Special wave, Up+Special anti-air, or Down+Special EX Super at 100%" },
    { keys: "Space + Shift close", label: "Unblockable grapple throw against guarding rivals" },
    { keys: "2P Local Versus", label: "P1: WASD + F/G (or Space/L-Shift) · P2: Arrows + N/M (or Numpad 1/2)" },
  ],
  objective: "Win two of three 45-second rounds with combos, parries, and EX supers.",
  scoring:
    "15 per damage scaled by combo length, 80 per counter hit, 40 per block, 220 per EX super, 600 per round won, 8 per remaining HP, 10 per second saved, 400 for a Perfect round, and 1,200 for victory.",
};
