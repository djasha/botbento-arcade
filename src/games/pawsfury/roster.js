export const characters = [
  { id: "bao", name: "Bao · Red Panda", accent: "#ff5a36" },
  { id: "shiba", name: "Volt · Mecha Shiba", accent: "#22d3ee" },
  { id: "kitsune", name: "Kira · Kitsune", accent: "#c084fc" },
  { id: "mochi", name: "Mochi · Cloud Cat", accent: "#facc15" },
];
export const stages = [
  { id: "tea-pagoda", name: "Rooftop Tea Pagoda" },
  { id: "sky-galleon", name: "Floating Toy-Ship" },
  { id: "neon-dojo", name: "Neon Arcade Dojo" },
];

export const styles = {
  bao: { hp: 120, speed: 0.105, power: 10, reach: 2.35, skill: "Bamboo Blaze" },
  shiba: { hp: 112, speed: 0.132, power: 10, reach: 2.3, skill: "Plasma Rush" },
  kitsune: { hp: 114, speed: 0.119, power: 10, reach: 2.65, skill: "Foxfire" },
  mochi: { hp: 134, speed: 0.09, power: 11, reach: 2.32, skill: "Star Quake" },
};

export const pads = [
  [-5.3, -2.6],
  [5.3, 2.6],
];
export const tiles = [
  [-3, 1.8],
  [3, -1.8],
  [0, 0],
];
export const halfWidth = 7.7,
  halfDepth = 5;

// Warning geometry and collision tests use the same arena measurements.
export const shockPeriod = 210, shockWarning = 50, tileRadius = 1.25;
export const rushTicks = 36, rushLock = 14, rushRadius = 1.8;
export const rushSpeed = (difficulty) => 0.21 + 0.03 * difficulty;
