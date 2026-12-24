export const meta = {
  title: "Mosslight: Two Lanterns",
  creator: "Arcade Studio",
  models: ["Claude Opus 5.6"],
  tools: ["Claude Code", "T3 Code", "BotBento", "Blender"],
  tagline: "One carries the sun. One carries the tide. Neither gets home alone.",
  description:
    "A storybook co-op adventure for two small lantern sprites. Pip charges sun crystals, Lumi grows vine bridges and turns prism mirrors, and together they sing a Harmony Link to wake a sleeping stone giant. Share one screen that splits only when you wander apart, play from two devices, or go solo with a companion who knows the way.",
  accent: "#ff9f43",
  assetName: "Pip & Lumi",
  assetDescription: "The ember sprite and the dew sprite on a mossy lantern plinth, with a trailing scarf, a lotus halo and a lit glass lantern between them.",
  primaryLabel: "Fireflies",
  secondaryLabel: "Lanterns",
  action: "Hop",
  alt: "Glow",
  throttle: "both",
  controls: [
    { keys: "Stick / WASD / Arrows", label: "Walk. In 2P, P1 has WASD and P2 has the arrows." },
    { keys: "A / Space / F / N", label: "Hop. Press again in the air to flutter, hold to glide." },
    { keys: "B / Shift / G / M", label: "Hold to glow. Pip warms sun crystals, Lumi wakes lotus buds and turns mirrors." },
    { keys: "Both glow together", label: "Harmony Link: a ribbon of light that opens seals and wakes relay crystals." },
    { keys: "Hop + Glow together, solo", label: "Swap between Pip and Lumi." },
  ],
  objective: "Light every lantern in the chapter and bring both sprites to the end.",
  scoring:
    "500 per lantern lit plus up to 300 for a quick solve, 40 per firefly, 200 per memory stone, 1,500 for finishing a chapter, 10 per second saved, and up to 500 for staying on your feet.",
  coop: {
    kind: "coop",
    camera: "dynamic-split",
    triggers: "buttons",
    onlineLockstep: true,
    localLabel: "2P Local Co-Op",
    onlineLabel: "Play Co-Op Online",
    stages: [
      { id: "whispering-grove", name: "Ch. I · Whispering Grove" },
      { id: "clockwork-aqueduct", name: "Ch. II · Clockwork Aqueduct" },
      { id: "sky-sanctuary", name: "Ch. III · Sky Sanctuary" },
    ],
    characters: [
      { id: "pip", name: "Pip (Solar)", accent: "#ff9f43" },
      { id: "lumi", name: "Lumi (Tide)", accent: "#38d9c0" },
    ],
  },
};
