export const meta = {
  title: "Crumb Circuit",
  creator: "Arcade Studio",
  accent: "#fc563b",
  models: ["GPT-6.3 Astra", "Claude Opus 5.6"],
  tools: ["BotBento", "Codex", "T3 Code", "Three.js"],
  tagline: "Big jumps. Tiny drivers. One curious cat.",
  description:
    "Race a rocket-powered toy car through a kitchen, a blanket fort and a bedroom planetarium, then around a full bathtub. Roll through gold hoops, jump past the running tap and boost into a rubber duck to send it flying.",
  assetName: "Zip No. 7",
  assetDescription:
    "A rabbit in a candy-red, open-cockpit racer with a wing, twin thrusters and a fluttering scarf.",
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
      label:
        "Spend 30 charge to boost. Draft for a longer burst, bump past rivals or launch a rolling obstacle. Buttons and drafting refill charge.",
    },
    {
      keys: "Shift · B",
      label:
        "Hold in a bend. Release as the sparks turn gold for a perfect drift. Tap again on the way up a jump to roll.",
    },
    { keys: "2P keyboard", label: "P1 uses WASD and F/G. P2 uses arrows and N/M." },
    {
      keys: "Touch",
      label:
        "Steer with the stick. Hold the up arrow from 1 for a quick start. Gas is automatic after green. Pull back to brake.",
    },
  ],
  objective: "Race three laps. Tap Drift midair to roll. In Co-Op, follow your partner to boost both cars.",
  scoring:
    "Race distance, buttons, position and time all count. Link perfect drifts, power passes and hoop rolls for up to a 5× streak. Each course star adds 125 points. Co-Op combines both scores and adds 75 per shared boost. Finish with places adding up to five or less to win together. In Versus, beat your friend to the line.",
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
      { id: "bath", name: "Bubble Bay" },
    ],
    characters: [
      { id: "zip", name: "Zip", accent: "#fc563b" },
      { id: "bolt", name: "Bolt", accent: "#23c1cb" },
      { id: "pop", name: "Pop", accent: "#ffb72b" },
      { id: "jet", name: "Jet", accent: "#936afa" },
    ],
  },
};
