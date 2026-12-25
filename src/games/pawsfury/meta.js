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
    { keys: "Stick / D-pad / WASD / Arrows", label: "Move. You face the closest threat automatically." },
    { keys: "A / X / Space / F / N", label: "Strike. Tap or hold for a three-hit combo. Tap by a crate or bomb to lift it, then again to throw." },
    { keys: "B / Y / Shift / G / M", label: "Special. Hold away or sideways to dodge instead. Full Fury turns it into a finisher." },
    { keys: "Two on one keyboard", label: "P1 uses WASD with F and G. P2 uses arrows with N and M." },
    { keys: "Touch", label: "Drag the on-screen stick and tap Strike or Special." },
  ],
  objective:
    "Stay beside a fallen partner to revive them. Swap hits on one enemy to build a volley. With both Fury bars full, press Special within half a second of each other for Twin Dragon. Lure the boss into a rail to stun it. In versus, take all three stocks by knockout or ring-out.",
  scoring:
    "Earn points for damage, rescues, knockouts and wave clears. Each volley in a row pays more, from 75 up to 150. Chain 2, 5, 8 or 12 hits for a style bonus of 50, 125, 250 or 500. Finish with health or stocks to spare.",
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
