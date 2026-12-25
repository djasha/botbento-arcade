export const meta = {
  title: "Nitro Wash",
  creator: "Arcade Studio",
  models: ["Claude Opus 5.6"],
  tools: ["Three.js", "WebGL 2", "BotBento"],
  tagline: "Six war-cars. One flooded canyon.",
  description:
    "Race a rust-bitten nitro interceptor out of a desert oasis, over the dunes, through a mirror-still flood-wash and into a red-rock canyon. Draft five rivals, slide the bends, skim the shallows for nitro and stay ahead of the storm.",
  accent: "#1fa39a",
  assetName: "Rustfang Nitro Interceptor",
  assetDescription:
    "Desert war-car with chipped turquoise paint, a chrome-toothed ram, a supercharger through the hood, zoomie pipes, an outer roll cage, rear louvers, four nitro jets and a torn crimson flag on a whip aerial.",
  primaryLabel: "Place",
  secondaryLabel: "Speed",
  action: "Nitro",
  alt: "Quad nitro",
  throttle: "both",
  controls: [
    { keys: "A / D · ← / →", label: "Steer" },
    { keys: "W / S · ↑ / ↓", label: "Accelerate, brake. Brake while steering to drift" },
    { keys: "Space / J", label: "Hold for nitro on two jets" },
    { keys: "Shift / K", label: "Hold for all four jets. Faster, and burns double" },
  ],
  objective: "Take the lead over 4.5 km of flats, flood-wash and canyon before the dust storm catches you.",
  scoring:
    "1 per meter, 400 for a clean first overtake, and points for drifts, slipstreams, clean lines through the water, smashed barricades, near misses and air time. A chain multiplies them up to 5×. Finishing adds up to 2,500 for your place and 50 per second under par.",
};
