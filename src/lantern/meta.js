export const meta = {
  title: "Lantern Atlas",
  creator: "Arcade Studio",
  models: ["GPT-6.3 Astra", "Claude Fable 5.2", "Gemini 4 Neon"],
  tools: ["BotBento", "Sculta", "Codex", "T3 Code", "Claude Code", "Three.js", "Web Audio"],
  tagline: "Light a floating garden.",
  description: "Follow a golden thread across a garden of flowering islets. Design a path of your own, hear it sing and send the puzzle to someone else.",
  accent: "#ffe192",
  assetName: "Spring lantern",
  assetDescription: "A paper lantern on a lotus plinth, with sweeping copper roofs and a six-aperture Sculta lens. Tint the glowing panes independently of the dark wood.",
  controls: [
    { keys: "Tap", label: "Rotate a tile clockwise" },
    { keys: "Arrows", label: "Move between tiles. Enter turns the selected tile" },
    { keys: "H / Z", label: "Use a hint or undo the last turn" },
    { keys: "Create", label: "Connect neighbouring tiles and choose a setting" },
  ],
  objective: "Connect every tile to the spring lantern. The spring stays still. Take all the time you need.",
  scoring: "Solve the opening garden for up to 2,800 points. Extra turns cost 35 points each and hints cost 150. Only the opening garden has a public leaderboard.",
};
