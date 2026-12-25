export const meta = {
  title: "Turbo Bento Kart",
  creator: "Arcade Studio",
  accent: "#ff5e3a",
  models: ["GPT-6.3 Astra", "Claude Opus 5.6"],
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
    { keys: "WASD / Arrows ↑ ↓ · Left stick", label: "Steer left or right. Use up to accelerate and down to brake. RT and LT also work as pedals. Hold accelerate from 2 through GO for a rocket start." },
    { keys: "Space / F / N · A", label: "Use your item." },
    { keys: "Shift / G / M · B", label: "Hop, then hold it through a turn to drift. Let go on blue, orange or rainbow sparks for turbo." },
    { keys: "2P keyboard", label: "P1 uses WASD + F/G. P2 uses arrows + N/M." },
    { keys: "Touch", label: "Steer with the stick. Gas is automatic after GO. Hold ↑ from 2 for a rocket start, ↓ to brake. Tap Item or hold Drift." },
  ],
  objective:
    "Finish three laps. In Team Cup, draft your partner and pass close for a shared boost. Relaxed gives full auto-throttle.",
  scoring:
    "One point per metre plus 250 per place above last and 250 for finishing. Team Cup adds both scores and 100 per sync. Top combined finishes earn up to three gold stars. For the Grand Prix, race all three courses in order, starting at Coral Boardwalk. Places earn 15, 12, 10, 8, 6, 4, 2 or 1 point. In 2P Co-Op both scores count.",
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
