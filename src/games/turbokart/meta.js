export const meta = {
  title: "Turbo Bento Kart",
  creator: "Arcade Studio",
  accent: "#ff5e3a",
  models: ["GPT-6.3 Astra"],
  tools: ["Codex", "T3 Code", "BotBento", "Blender"],
  tagline: "Drift together. Fly past the pack.",
  description:
    "Chase a team trophy or settle a rivalry over three laps. Sling dumplings, launch off seaside piers and light up the night market with rainbow drifts.",
  assetName: "Kibo’s Pepper Kart",
  assetDescription:
    "A grinning fox pilot in a candy-painted roadster with a twin jet exhaust and chunky slicks on a checkered plinth.",
  primaryLabel: "Place",
  secondaryLabel: "Lap",
  action: "Item",
  alt: "Drift",
  throttle: "both",
  controls: [
    { keys: "A D / ← →", label: "Steer with keys or left stick" },
    { keys: "W S / ↑ ↓", label: "Throttle and reverse · RT and LT on pad" },
    { keys: "Space / F / N", label: "Use item · A on pad" },
    { keys: "Shift / G / M", label: "Hop and hold a turn to drift · B on pad. Release for turbo" },
  ],
  objective:
    "Finish three laps. In Team Cup, draft your partner and pass close for a shared boost. Relaxed gives full auto-throttle.",
  scoring:
    "One point per metre plus 250 per place above last and 250 for finishing. Team Cup adds both scores and 100 per sync. Top combined finishes earn up to three gold stars.",
  coop: {
    kind: "coop-versus",
    camera: "split-screen",
    triggers: "drive",
    onlineLockstep: true,
    supportsVersus: true,
    localLabel: "2P Split-Screen",
    onlineLabel: "Race Online 2P",
    stages: [
      { id: "coral-boardwalk", name: "Coral Boardwalk" },
      { id: "lantern-skyway", name: "Lantern Skyway" },
      { id: "sugar-volcano", name: "Sugar Volcano" },
    ],
    characters: [
      { id: "kibo", name: "Kibo Fox", accent: "#ff5e3a" },
      { id: "nori", name: "Nori Cat", accent: "#00c2ff" },
      { id: "mochi", name: "Mochi Bear", accent: "#ffbe0b" },
      { id: "saki", name: "Saki Bunny", accent: "#ff4d9e" },
    ],
  },
};
