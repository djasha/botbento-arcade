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
    { keys: "WASD / Arrows · Left stick", label: "Move to a station" },
    { keys: "A · Space / F / N", label: "Take food, add to A or B, collect a finished dish, then serve" },
    { keys: "B · Shift / G / M", label: "Stand still and hold to chop or cook. Move and tap to toss or dash." },
    { keys: "2P Local", label: "P1 uses WASD + F/G. P2 uses arrows + N/M." },
  ],
  objective:
    "Fill the two matching trays before tickets expire. On the train, toss across the belt and cross the moving bridge empty-handed.",
  scoring: "Serve fast for time tips. Chain three deliveries for double points and earn stars to dress up your chefs.",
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
