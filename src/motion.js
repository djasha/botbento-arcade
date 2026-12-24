// Keep the simulation authoritative. The view inherits flags and reads a
// fractional pose between the last two ticks, even after multi-tick catch-up.
export function motion(...fields) {
  const previous = {};
  let source, view;
  function capture(state) {
    if (source !== state) {
      source = state;
      view = Object.create(state);
    }
    for (const key of fields) previous[key] = state[key];
  }
  function sample(state, alpha = 1) {
    if (source !== state) capture(state);
    for (const key of fields) view[key] = previous[key] + (state[key] - previous[key]) * alpha;
    return view;
  }
  return { capture, sample };
}

// Observe sustained frame time, not individual hitches. A display locked to
// 60 Hz shouldn't lose resolution merely because it cannot present at 120 Hz.
export function resolutionController(low) {
  let elapsed = 0, count = 0, fast = 0, scale = 1, stable = 0, goal = 0;
  const sample = (dt, minFrameTime = 0) => {
    if (!dt || dt >= .1) return;
    elapsed += dt;
    if (dt < .012) fast++;
    count++;
    if (elapsed < 1.25) return;
    const avg = elapsed / count, budget = goal || (fast > count / 4 ? 1 / 120 : 1 / 60);
    elapsed = count = fast = 0;
    const before = scale;
    // With a measured refresh rate a small sustained miss can be handled
    // earlier and in half steps. Keep the wider margin for inferred targets.
    if (avg > Math.max(minFrameTime, budget * (goal ? 1.08 : 1.18))) {
      const step = goal && avg < budget * 1.26 ? .05 : .1;
      scale = Math.max(low ? .65 : .7, scale - step);
      stable = 0;
    } else if (avg < Math.max(minFrameTime * .9, budget * 1.04) && ++stable >= 4) {
      scale = Math.min(1, scale + .05);
      stable = 0;
    }
    if (scale !== before) return scale;
  };
  /** Seconds per frame to hold, for a game that knows the display's rate. */
  sample.aim = seconds => { goal = seconds; };
  return sample;
}
