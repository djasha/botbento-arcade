import { roomGoals } from "./challenges.js";
import { LIGHTS } from "./sim.js";

// Keep local time trials separate from the verified points leaderboard.
// Only the player's completed solo races reach this store, never a replay
// simulation, bot match, guest or partner. One record per course and level.
export function courseRecords(difficulty, storage) {
  const keys = new Map();
  const level = difficulty === "relaxed" || difficulty === "expert" ? difficulty : "standard";
  const key = (id) => "botbento.arcade.crumbcircuit.v1." + id + "." + level;

  function read(id) {
    if (keys.has(id)) return keys.get(id);
    try {
      const row = JSON.parse((storage ?? globalThis.localStorage).getItem(key(id)));
      const valid = (t) => Number.isFinite(t) && t > 0 && t <= 210 * 60;
      const { time, splits, stars } = row;
      if (
        valid(time) &&
        Array.isArray(splits) &&
        splits.length === 2 &&
        splits.every(valid) &&
        splits[0] < splits[1] &&
        splits[1] < time &&
        Array.isArray(stars) &&
        stars.length === roomGoals(id).length &&
        stars.every((won) => typeof won === "boolean")
      )
        return { time, splits, stars };
    } catch {
      /* A private or offline tab may not provide storage. */
    }
    return null;
  }

  function finish(race) {
    const { id } = race.track;
    const c = race.cars[0];
    if (!race.ended || race.two || !c.finishAt || c.lapTimes.length !== 3) return null;
    const old = read(id);
    const time = c.finishAt - LIGHTS;
    const faster = !old || time < old.time;
    const stars = roomGoals(id).map((g, i) => old?.stars[i] || g.current(c) >= g.target);
    const [first, second] = c.lapTimes;
    const record = {
      stars,
      time: faster ? time : old.time,
      splits: faster ? [first, first + second] : old.splits,
    };
    try {
      (storage ?? globalThis.localStorage).setItem(key(id), JSON.stringify(record));
      keys.delete(id);
    } catch {
      keys.set(id, record);
    }
    return { ...record, faster };
  }
  return { read, finish };
}

// Compare cumulative time at the same line of the fastest whole race.
// Mixing fastest individual laps would create an unattainable comparison.
export function splitDelta(record, c, ticks) {
  if (!record || c.finishAt || c.lap < 2 || ticks < c.lastLap || ticks - c.lastLap >= 155) return null;
  return (c.lastLap - record.splits[c.lap - 2]) / 60;
}
