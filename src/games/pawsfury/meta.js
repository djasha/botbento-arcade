import { characters, stages } from "./roster.js";

export const meta = {
  title: "Paws & Fury: Brawler Clash",
  creator: "Arcade Studio",
  models: ["GPT-6.3 Astra"],
  tools: ["Codex", "T3 Code", "BotBento", "Blender"],
  tagline: "High-five a friend. Flatten a clockwork army.",
  description:
    "Fight through four waves and topple Mecha-Tanuki together, or send a rival flying in a three-stock duel. Throw tea crates, spring off lanterns and unleash Twin Dragon.",
  accent: "#ff5a36",
  assetName: "Bao, the Red Panda Monk",
  assetDescription: "Bao guards a carved lantern with a blazing bamboo staff, lacquered gauntlets and a striped tail.",
  primaryLabel: "Battle",
  secondaryLabel: "Fury",
  action: "Strike",
  alt: "Special",
  controls: [
    { keys: "Stick / WASD / Arrows", label: "Move. Face the closest threat automatically." },
    { keys: "A / Space / F / N", label: "Chain three strikes, or tap to lift and throw a crate or bomb." },
    { keys: "B / Shift / G / M", label: "Cast a special, or move sideways or back to dodge. Full Fury unleashes a finisher." },
  ],
  objective:
    "Stay beside a fallen partner to revive them. Alternate hits for a volley and trigger full Fury together for Twin Dragon. In versus, take all three stocks by knockout or ring-out.",
  scoring: "Earn points for damage, volleys, rescues, knockouts and wave clears. Finish with stocks or health to spare.",
  coop: {
    kind: "coop-versus",
    camera: "same-screen",
    triggers: "buttons",
    onlineLockstep: true,
    supportsVersus: true,
    localLabel: "2P Local Clash",
    onlineLabel: "Brawl Online 2P",
    stages,
    characters,
  },
};
