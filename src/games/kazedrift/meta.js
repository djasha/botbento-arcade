export const meta = {
  title: "Kaze Drift",
  creator: "Arcade Studio",
  accent: "#ff7a59",
  models: ["Claude Opus 5.6"],
  tools: ["BotBento", "Claude Code", "T3 Code", "Three.js"],
  tagline: "One longboard. A wet coast road. The wind behind you.",
  description:
    "Bomb a rain-washed coastal highway on a longboard. Powerslide the hairpins, ollie the cones, thread past oncoming kei vans and beat a friend to the harbour. Every puddle mirrors the sky, the trees and you.",
  assetName: "Aoi and the Tide Runner",
  assetDescription:
    "A downhill skater in a loose hoodie, leaning into a carve on a curved longboard with urethane wheels.",
  primaryLabel: "Race",
  secondaryLabel: "Speed",
  action: "Ollie",
  alt: "Slide",
  controls: [
    {
      keys: "← → / A D · Left stick",
      label: "Carve and lean. Hold up, W or RT to tuck for speed. Hold down, S or LT to brake.",
    },
    {
      keys: "Space / Shift · B",
      label: "Hold to powerslide through a bend. Let go to ride the Tailwind you charged.",
    },
    {
      keys: "J / E · A",
      label: "Ollie. Press again in the air for a grab. Hold left or right as you press for a 360.",
    },
    { keys: "2P keyboard", label: "P1 uses WASD with F to ollie and G to slide. P2 uses arrows with N and M." },
    { keys: "Touch", label: "Push the stick up to tuck, sideways to carve. Slide and Ollie are on the right." },
  ],
  objective: "Beat your rival to the harbour. Slide the bends, clear the cones and stay out of the vans' way.",
  scoring:
    "Slides, cone jumps, close calls and landed tricks score points. Link them within four seconds for up to 5×. Hitting a van, a cone or the rail ends the combo. Finishing first and fast adds a bonus. Co-Op adds both scores, with a Tandem bonus for sliding side by side.",
  coop: {
    kind: "versus",
    supportsVersus: true,
    camera: "split",
    triggers: "drive",
    onlineLockstep: true,
    localLabel: "Split-screen",
    onlineLabel: "Race online",
    stages: [
      { id: "aozora", name: "Aozora Coast" },
      { id: "yugure", name: "Yugure Pass" },
      { id: "shiozaki", name: "Shiozaki Night" },
    ],
    characters: [
      { id: "aoi", name: "Aoi", accent: "#ff7a59" },
      { id: "ren", name: "Ren", accent: "#3f7fe0" },
      { id: "hana", name: "Hana", accent: "#f48fb1" },
      { id: "kai", name: "Kai", accent: "#3cbf9a" },
    ],
  },
};
