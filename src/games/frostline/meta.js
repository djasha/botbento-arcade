export const meta = {
  title: "Frostline", creator: "Arcade Studio",
  models: ["GPT-6.3 Astra"], tools: ["Codex", "T3 Code", "BotBento"],
  tagline: "Carve the glacier.",
  description: "Dive through blue ice arches in the Glacier Dart. Chain slalom gates, tuck into the fall line and launch off windblown snow above a sunlit valley.",
  accent: "#ff3816", assetName: "Glacier Dart",
  assetDescription: "Twin steel skis carry a swept racing shell with a midnight canopy, luminous visor and split tail. Repaint the fairings and ski tips together.",
  primaryLabel: "Speed", secondaryLabel: "Boost", action: "Tuck", alt: "Drift", throttle: "up",
  controls: [
    { keys: "← → / A D", label: "Carve across the slope" },
    { keys: "↑ / W", label: "Accelerate" },
    { keys: "Space", label: "Tuck to spend boost" },
    { keys: "Shift / ↓", label: "Brake and drift into a sharper turn" },
  ],
  objective: "Descend 3 km in 100 seconds. Thread orange gates for boost and hit yellow ramps at speed.",
  scoring: "1 per metre, 200 per gate multiplied by your streak up to 5×, 5 per airborne tick and 50 per whole second left at the finish. Miss a gate to break the streak.",
};
