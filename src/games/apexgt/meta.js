export const meta = {
  title: "Apex GT",
  creator: "Arcade Studio",
  models: ["Claude Opus 5.6"],
  tools: ["Three.js", "WebGL 2", "Poly Haven", "BotBento"],
  tagline: "Wet harbour. Last light. Full send.",
  description:
    "A GT hypercar race around a rain-soaked harbour circuit at twilight. Slipstream seven rivals, trail-brake into eleven corners, slide the hairpins and spend your ERS where it counts. One rolling-start lap over a suspension bridge, along the cliffs and through the harbour tunnel.",
  accent: "#0ea5e9",
  assetName: "Porto Vela GT Hypercar",
  assetDescription: "Original GT3 hypercar with a sculpted clearcoat body, carbon aero, swan-neck wing, forged wheels, drilled discs, roll cage, driver and full-width tail light.",
  primaryLabel: "Speed",
  secondaryLabel: "ERS",
  action: "Boost",
  alt: "Brake",
  throttle: "up",
  controls: [
    { keys: "\u2190 \u2192 / A D", label: "Steer" },
    { keys: "\u2191 / W", label: "Full throttle. Lift and the car eases to a safe cruise" },
    { keys: "Space", label: "Deploy ERS boost while charge remains" },
    { keys: "Shift / \u2193", label: "Brake. Brake and turn in together to start a drift" },
    { keys: "Follow closely", label: "Slipstream a rival to gain speed and recharge ERS" },
  ],
  objective: "Race one 5.4 km lap from the back of an eight-car grid and take as many places as you can.",
  scoring:
    "1 per metre, 300\u2013500 per clipped apex, 400 per overtake or 500 from the slipstream, 260 per second of drift and 90 per second of slipstream. Clean actions build a chain up to \u00d76. Finishing position, time and a contact-free race add bonuses.",
};
