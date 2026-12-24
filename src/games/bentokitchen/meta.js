export const meta = {
  title: "Bento Kitchen Rush",
  creator: "Arcade Studio",
  models: ["GPT-6.3 Astra"],
  tools: ["Codex", "T3 Code", "BotBento", "Blender"],
  tagline: "Two chefs, one tiny kitchen. Keep the lanterns glowing!",
  description:
    "Roll rice, slice salmon and flash-fry tempura with a friend or a sous-chef. Take your stall from the harbor to a speeding train and the cherry blossom festival.",
  accent: "#ff6b4a",
  assetName: "Momo’s lantern stall",
  assetDescription: "A rosy-cheeked chef with a pleated toque and a steaming lacquer bento.",
  primaryLabel: "Served",
  secondaryLabel: "Time",
  action: "Pick / Plate",
  alt: "Prep / Toss",
  controls: [
    { keys: "WASD / Arrows · Left stick", label: "Walk. The nearest counter lights up, and your next step wins a tie." },
    { keys: "Space / F / J / N · A / X / RB / RT", label: "Take food, add it to tray A or B, collect a finished dish and serve it" },
    { keys: "Hold Shift / G / K / M · B / Y / LB / LT", label: "Chop, fry or simmer at the marked counter. Your chef stays put until it is done." },
    { keys: "Tap the same button", label: "Holding food: toss it the way you face. Empty hands on the move: dash." },
    { keys: "2P Local", label: "P1: WASD + F/G. P2: arrows + N/M. Or one controller each." },
    { keys: "P / Esc · Start", label: "Pause" },
  ],
  objective:
    "Fill the two matching trays before tickets expire. On the train, toss food across the belt and cross the moving bridge empty-handed.",
  scoring:
    "Serve fast for time tips. Every third chained delivery starts a double-points fever. Expert shortens tickets and pays more. Earn stars to dress up your chefs.",
  coop: {
    kind: "coop",
    camera: "same-screen",
    triggers: "buttons",
    onlineLockstep: true,
    localLabel: "2P Local Co-Op",
    onlineLabel: "Play Co-Op Online",
    stages: [
      { id: "harbor-stall", name: "Harbor Stall" },
      { id: "bamboo-express", name: "Bamboo Express" },
      { id: "lantern-market", name: "Night Market" },
    ],
    characters: [
      { id: "momo", name: "Chef Momo", accent: "#ff6b4a" },
      { id: "yuzu", name: "Chef Yuzu", accent: "#2ec4b6" },
      { id: "kuma", name: "Chef Kuma", accent: "#f4a261" },
      { id: "hana", name: "Chef Hana", accent: "#e76f9a" },
    ],
  },
};
