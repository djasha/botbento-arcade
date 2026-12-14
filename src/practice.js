import {createRival} from "./rival.js";
import {MAX_TICKS} from "./replay.js";

// Practice is computed from the same course and start time on every device.
// It never occupies a player seat, needs a bot socket or submits a score.
export const companion = "bento";
export const catchUpLimit = 240;

export function practice(game, difficulty, startsAt) {
  if (!Number.isFinite(startsAt)) throw new TypeError("Expected the room's start time");
  const driver = createRival(game, difficulty);
  let ticks = 0, state = driver.snapshot(), lastView = 0;
  function advance(now) {
    if (!Number.isFinite(now)) return state;
    const target = Math.min(MAX_TICKS, ticks + catchUpLimit, Math.floor((now - startsAt) * .06));
    while (!state.finished && ticks < target) {
      state = driver.step();
      ticks++;
    }
    return state;
  }
  function follow(feed, now) {
    advance(now);
    if (!ticks || ticks === lastView || (!state.finished && ticks - lastView < 12)) return;
    lastView = ticks;
    // Only generated controls reach this slot. Network messages accept seats 1-4.
    feed.runs.set(companion, {number:companion, log:driver.exportReplay(), at:now, generation:-1});
    if (state.finished) feed.finish(companion, state.score);
  }
  return {advance, follow, get ticks(){return ticks}};
}

export function practiceResult(own, state) {
  const score = state.score.toLocaleString("en-US");
  if (!state.finished) return "Bento · " + score + " and racing";
  if (!own?.done || own.invalid) return "Bento finished · " + score;
  return (own.score === state.score ? "Tied with Bento" : own.score > state.score ? "You beat Bento" : "Bento won practice") + " · " + score;
}
