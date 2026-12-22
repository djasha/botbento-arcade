export const meta = {
  title: "Ironroad",
  creator: "Arcade Studio",
  models: ["Claude Opus 5.6"],
  tools: ["Three.js", "WebGL 2", "Poly Haven", "BotBento"],
  tagline: "Six interceptors. One broken highway.",
  description:
    "Race a supercharged interceptor along a crumbling freight overpass above a red-rock canyon. Draft five rivals, drift the long bends, jump the missing spans and burn nitro to the line before the clock runs out.",
  accent: "#e86a17",
  assetName: "Ironroad Interceptor",
  assetDescription:
    "Wasteland muscle interceptor with a supercharged V8, side pipes, tube cage, bolted fender flares, knobby tyres, rear wing and twin nitro burners.",
  primaryLabel: "Place",
  secondaryLabel: "Speed",
  action: "Nitro",
  alt: "Drift",
  throttle: "both",
  controls: [
    { keys: "A / D · ← / →", label: "Steer" },
    { keys: "W / S · ↑ / ↓", label: "Accelerate or brake" },
    { keys: "Space / J", label: "Hold for nitro" },
    { keys: "Shift / K", label: "Handbrake drift, or steady the car in the air" },
  ],
  objective: "Take the lead over 4.8 km before the clock runs out.",
  scoring:
    "1 per meter, 400 for a clean first overtake, 100 plus 5 per spare second at checkpoints, and points for drifts, slipstreams, boosters, near misses and air time. A chain multiplies them up to 5×. Finishing adds up to 2,500 for your place and 40 per second left.",
};
