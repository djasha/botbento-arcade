export const meta = {
  title: "Crumb Circuit",
  creator: "Arcade Studio",
  accent: "#fc563b",
  models: ["GPT-6.3 Astra", "Claude Opus 5.6"],
  tools: ["BotBento", "Codex", "T3 Code", "Three.js"],
  tagline: "Tiny wheels. One very curious cat.",
  description:
    "Race a pocket-sized car past jam jars, over books and under the stars of a bedroom ceiling. Drift around the breakfast table, dodge a sleepy paw and beat a friend to the tape.",
  assetName: "Zip No. 7",
  assetDescription: "A palm-sized die-cast coupe with candy paint, polished rims and a pair of rocket pipes.",
  primaryLabel: "Place",
  secondaryLabel: "Lap",
  action: "Boost",
  alt: "Drift",
  throttle: "both",
  controls: [
    {
      keys: "← → ↑ ↓ / WASD · Left stick",
      label: "Steer. Cruise is automatic. Hold up or RT for full speed, down or LT to brake.",
    },
    {
      keys: "Space · A",
      label: "Use a charged boost. Pick up gold buttons or follow close behind another car to refill.",
    },
    {
      keys: "Shift · B",
      label: "Hold through a bend to drift. Release when the sparks light up for a burst of speed.",
    },
    { keys: "2P keyboard", label: "P1 uses WASD and F/G. P2 uses arrows and N/M." },
    {
      keys: "Touch",
      label: "Steer with the stick. Auto-gas after the lights. Tap Boost, hold Drift or pull back to brake.",
    },
  ],
  objective:
    "Race three laps. Collect buttons and dodge the kitten’s paw. In Co-Op, follow your partner to boost both cars.",
  scoring:
    "Race distance, gold buttons, drifts and finishing position earn points. Finish early for a time bonus. In Co-Op, finish with a combined place of five or less. Both scores count. In Versus, cross the line before your friend.",
  coop: {
    kind: "versus",
    supportsVersus: true,
    camera: "split",
    triggers: "drive",
    onlineLockstep: true,
    localLabel: "Split-screen",
    onlineLabel: "Race online",
    stages: [
      { id: "toast", name: "Toast Terrace" },
      { id: "sofa", name: "Sofa Speedway" },
      { id: "moon", name: "Moonbeam Loft" },
    ],
    characters: [
      { id: "zip", name: "Zip", accent: "#fc563b" },
      { id: "bolt", name: "Bolt", accent: "#23c1cb" },
      { id: "pop", name: "Pop", accent: "#ffb72b" },
      { id: "jet", name: "Jet", accent: "#936afa" },
    ],
  },
};
