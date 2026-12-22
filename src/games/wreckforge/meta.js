export const meta = {
  title: "Wreckforge", creator: "Arcade Studio",
  models: ["Claude Opus 5.6"], tools: ["Three.js", "WebGL 2", "Poly Haven", "BotBento"],
  tagline: "Find the load. Break it. Watch it fall.",
  description: "Drive a tracked siege rig through a dusk quarry lined with towers, mills, silos and girder spans. Shell the columns that carry the load, cook off fuel tanks and ram what is left while real support graphs bring whole buildings down.",
  accent: "#f59e0b", assetName: "Wreckforge Siege Rig",
  assetDescription: "Tracked demolition carrier with a hydraulic siege mortar, spiked V-plow, folding stabilisers, roll cage and glowing exhaust shields. Skirt plates, cab and turret cheeks repaint together.",
  primaryLabel: "Combo", secondaryLabel: "Ram", action: "Fire", alt: "Ram", throttle: "both",
  controls: [
    { keys: "← → / A D", label: "Steer and swing the mortar to that side" },
    { keys: "↑ ↓ / W S", label: "Drive faster, or slow down for more shots" },
    { keys: "Space", label: "Fire siege shells. Hold for automatic fire" },
    { keys: "Shift", label: "Turbo ram with a seismic shockwave. Costs 50% charge" },
  ],
  objective: "Cross five demolition zones and fell as many of the 28 landmarks as you can before the shift clock runs out. The rig always keeps rolling.",
  scoring: "6 to 150 per member broken, and 700 to 2,400 per landmark felled, all multiplied by your combo up to 8×. Finish with 25 per second left and 10 per point of hull.",
};
