// Three optional objectives per room. Every driver earns their own stars,
// including both halves of a team. Outcome stars are only checked at the line.
const hoops = (target) => ({
  label: target === 1 ? "Hoop roll" : target + " hoop rolls",
  tip: "Tap Drift on the way up, then fly through the hoop",
  target,
  current: (c) => c.hoopRolls,
});
const combo = (target) => ({
  label: "×" + target + " combo",
  tip: "Chain hoops, perfect drifts and passes without a hit",
  target,
  current: (c) => c.bestCombo,
});
const podium = (limit) => ({
  label: limit === 1 ? "1st place" : "Top 3",
  tip: limit === 1 ? "Win the race" : "Finish on the podium",
  target: 1,
  current: (c) => Number(c.finishAt > 0 && c.place <= limit),
});
const goals = {
  toast: [
    hoops(1),
    {
      label: "2 perfect drifts",
      tip: "Release Drift as soon as the sparks turn gold",
      target: 2,
      current: (c) => c.perfects,
    },
    podium(3),
  ],
  sofa: [
    {
      label: "Power pass",
      tip: "Hit Boost behind a slower car to bump past",
      target: 1,
      current: (c) => c.passes,
    },
    combo(3),
    podium(3),
  ],
  moon: [hoops(3), combo(4), podium(1)],
  bath: [
    {
      label: "4 perfect foam drifts",
      tip: "Hold Drift in foam. Let go as sparks turn gold",
      target: 4,
      current: (c) => c.foamDrifts,
    },
    {
      label: "Launch a duck",
      tip: "Boost into the duck as it crosses",
      target: 1,
      current: (c) => c.launches,
    },
    podium(3),
  ],
};

export const roomGoals = (id) => goals[id];

export function stars(id, c) {
  let total = 0;
  for (const g of goals[id]) if (g.current(c) >= g.target) total++;
  return total;
}

export function tipFor(track, c) {
  if (c.finishAt) return "";
  const d = c.distance % track.length;
  if (c.air > 0 && !c.rollAt && c.vy > 0) return "Tap Drift now to roll";
  if (c.drift >= 0.75) return "Release Drift for a boost";
  if (c.drift > 0) return "Hold Drift until the sparks turn gold";
  if (d < 15 && c.lap === 1) return "Take the left ramp · Tap Drift in the air";
  for (const patch of track.suds)
    if (patch.d - d > -3 && patch.d - d < 17) return "Hold Drift in foam · Let go on gold";
  const item = track.items[c.next % track.items.length];
  if (item && item.d - d > 0 && item.d - d < 21 && item.kind === "roller")
    return track.id === "bath"
      ? "Dodge the duck or boost into it"
      : "Dodge the rolling ball or boost to send it flying";
  if (c.draft && c.charge >= 30 && c.boost <= 0) return "Boost in a slipstream to slingshot ahead";
  if (c.lap === 1 && c.drifts === 0 && d > 29 && d < 84)
    return "Hold Drift through the bend · Release on gold";
  const left = goals[track.id].find((g) => g.current(c) < g.target);
  return c.stars + "/3 stars · " + left.tip;
}
