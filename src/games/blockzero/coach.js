// First steps: one short line at a time during the first match, gone as soon
// as the player has done it. Nothing pauses and nothing has to be read.
const STEPS = [
  ["forward", "Move", p => p.speed > 3], ["sprint", "Sprint", p => p.sprint > .9], ["crouch", "Slide while you sprint", p => p.slide > 0],
  ["jump", "Jump. Hold it at a ledge to climb", p => !p.grounded], ["ads", "Aim", p => p.ads > .9], ["fire", "Fire", p => p.shots > 0],
  ["reload", "Reload", p => p.reloading], ["frag", "Throw a grenade", p => p.throwing > 0], ["streak1", "Three eliminations in one life call the UAV", p => p.uav > 0, 5],
];
/** Returns the current step as { action, text }, or null once all are done. */
export function createCoach() {
  let at = 0, left = 12, pause = 1.4;
  return function step(p, dt) {
    if (at >= STEPS.length || !p?.alive) return null;
    if (pause > 0) { pause -= dt; return null; }
    const [action, text, done, seconds] = STEPS[at]; left -= dt;
    if (done(p) || left <= 0) { at++; left = STEPS[at]?.[3] ?? 12; pause = .45; return null; }
    return { action, text };
  };
}
