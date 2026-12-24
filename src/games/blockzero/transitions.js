// Moves between screens, camera glides and loading in small slices. Nothing here
// touches the DOM or Three.js: cameras are any { position, quaternion, fov }.
export const SCREENS = ["home", "loadout", "career", "settings", "loading", "match"];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, noop = () => {};

/** The CSS cubic-bezier() curve as a function of time. */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return x => {
    if (!(x > 0)) return 0; if (x >= 1) return 1;
    let t = x, low = 0, high = 1;
    // Newton's method, falling back to halving where the curve is too flat for it.
    for (let i = 0; i < 24; i++) {
      const miss = ((ax * t + bx) * t + cx) * t - x; if (Math.abs(miss) < 1e-6) break;
      if (miss > 0) high = t; else low = t;
      const slope = (3 * ax * t + 2 * bx) * t + cx, next = t - miss / slope; t = Math.abs(slope) > 1e-6 && next > low && next < high ? next : (low + high) / 2;
    }
    return ((ay * t + by) * t + cy) * t;
  };
}
export const EASE = { standard: cubicBezier(.2, 0, 0, 1), enter: cubicBezier(.05, .7, .1, 1), exit: cubicBezier(.3, 0, .8, .15), linear: t => clamp(t, 0, 1) };

/**
 * One step of a spring, solved exactly, so it is stable at any frame rate.
 * state is { value, velocity } and is changed in place. frequency is in hertz;
 * damping 1 settles without overshoot, less swings, more creeps.
 */
export function dampedSpring(state, target, dt, { frequency = 3, damping = 1, reducedMotion = false } = {}) {
  if (reducedMotion) { state.value = target; state.velocity = 0; return state; }
  if (!(dt > 0)) return state;
  const w = frequency * Math.PI * 2, x = state.value - target, v = state.velocity || 0;
  if (Math.abs(damping - 1) < 1e-4) {
    const k = v + w * x, e = Math.exp(-w * dt); state.value = target + (x + k * dt) * e; state.velocity = (v - w * k * dt) * e;
  } else if (damping < 1) {
    const d = w * Math.sqrt(1 - damping * damping), e = Math.exp(-damping * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), k = (v + damping * w * x) / d;
    state.value = target + e * (x * c + k * s); state.velocity = e * (v * c - (damping * w * k + d * x) * s);
  } else {
    const r = w * Math.sqrt(damping * damping - 1), p = -damping * w + r, q = -damping * w - r, a = (v - q * x) / (p - q), b = x - a;
    state.value = target + a * Math.exp(p * dt) + b * Math.exp(q * dt); state.velocity = a * p * Math.exp(p * dt) + b * q * Math.exp(q * dt);
  }
  if (Math.abs(state.value - target) < 1e-5 && Math.abs(state.velocity) < 1e-4) { state.value = target; state.velocity = 0; }
  return state;
}

/** A copy of where a camera is, to glide away from. */
export const cameraPose = camera => ({ position: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, quaternion: camera.quaternion && { x: camera.quaternion.x, y: camera.quaternion.y, z: camera.quaternion.z, w: camera.quaternion.w }, fov: camera.fov });
/** Puts camera between two poses, turning the short way round. Allocates nothing. */
export function lerpCamera(camera, from, to, t) {
  const p = camera.position, q = camera.quaternion, a = from.quaternion, b = to.quaternion, mix = (m, n) => m + (n - m) * t;
  p.x = mix(from.position.x, to.position.x); p.y = mix(from.position.y, to.position.y); p.z = mix(from.position.z, to.position.z);
  if (q && a && b) {
    let dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; const side = dot < 0 ? -1 : 1; dot = Math.min(1, dot * side);
    let k = 1 - t, l = t; if (dot < .9995) { const angle = Math.acos(dot), s = Math.sin(angle); k = Math.sin(k * angle) / s; l = Math.sin(l * angle) / s; }
    l *= side; const x = a.x * k + b.x * l, y = a.y * k + b.y * l, z = a.z * k + b.z * l, w = a.w * k + b.w * l, n = Math.hypot(x, y, z, w) || 1;
    // Three.js quaternions report their changes only through set().
    if (q.set) q.set(x / n, y / n, z / n, w / n); else { q.x = x / n; q.y = y / n; q.z = z / n; q.w = w / n; }
  }
  if (Number.isFinite(from.fov) && Number.isFinite(to.fov)) { const fov = mix(from.fov, to.fov); if (fov !== camera.fov) { camera.fov = fov; camera.updateProjectionMatrix?.(); } }
  return camera;
}

/**
 * Leads from one screen to the next. Call update(dt) once per frame, in seconds.
 * A new go() takes over from wherever the last one had got to.
 * reducedMotion: a boolean, or a function that is asked at every go().
 */
export function createTransitions({ initial = "home", screens = SCREENS, duration = .42, ease = EASE.standard, reducedMotion = false, onStart = noop, onUpdate = noop, onEnd = noop } = {}) {
  const view = { from: initial, to: initial, progress: 1, eased: 1, direction: 0, active: false };
  let time = 0, length = 0, curve = ease, shot = null, settle = null, disposed = false;
  const still = () => Boolean(typeof reducedMotion === "function" ? reducedMotion() : reducedMotion);
  function finish(arrived) { const done = settle; settle = null; view.active = false; shot = null; done?.(arrived); }
  function paint() { if (shot) lerpCamera(shot.camera, shot.from, shot.to, view.eased); onUpdate(view); }
  function arrive() { view.progress = view.eased = 1; paint(); const { to } = view; finish(true); onEnd(to); }
  return {
    /** The live state: { from, to, progress, eased, direction, active }. */
    view, get screen() { return view.to; }, get active() { return view.active; },
    /** Resolves to true on arrival, or to false if another move took over. camera: { camera, to, from? } */
    go(screen, options = {}) {
      if (!screens.includes(screen)) throw new RangeError("Unknown screen " + screen);
      if (disposed) return Promise.resolve(false);
      if (screen === view.to && !options.camera) return view.active ? new Promise(resolve => { const first = settle; settle = ok => { first?.(ok); resolve(ok); }; }) : Promise.resolve(true);
      if (settle) finish(false);
      const from = view.to; Object.assign(view, { from, to: screen, progress: 0, eased: 0, direction: Math.sign(screens.indexOf(screen) - screens.indexOf(from)), active: true });
      time = 0; length = still() ? 0 : options.duration ?? duration; curve = options.ease ?? ease;
      shot = options.camera ? { camera: options.camera.camera, from: options.camera.from ?? cameraPose(options.camera.camera), to: options.camera.to } : null;
      const arrived = new Promise(resolve => { settle = resolve; }); onStart(view);
      if (view.to === screen && view.active) { if (length > 0) paint(); else arrive(); } return arrived;
    },
    update(dt) {
      if (!view.active || !(dt > 0)) return view; time += dt; if (time >= length || still()) arrive(); else { view.progress = time / length; view.eased = curve(view.progress); paint(); } return view;
    },
    dispose() { disposed = true; if (settle) finish(false); },
  };
}

/** The next frame. A hidden tab gets no frames, so loading there continues on a timer. */
function frameOf(raf, cancel) {
  return () => new Promise(resolve => {
    let id = 0; const timer = setTimeout(() => { cancel?.(id); resolve(); }, 120); id = raf(() => { clearTimeout(timer); resolve(); });
  });
}
/**
 * Runs warm-up work in order without holding up the picture. A task is a
 * function, or { run, label, required }. It may return a promise, which is
 * awaited without using up any frame, or be a generator that yields where it can
 * be interrupted. No new slice starts once budgetMs of a frame are used; a
 * single slice longer than that cannot be split, and shows up in longestMs.
 * A failed task is listed in errors; only one marked required stops the rest.
 */
export async function scheduleStagedWork(tasks, { budgetMs = 6, now = () => performance.now(), raf = globalThis.requestAnimationFrame, cancelRaf = globalThis.cancelAnimationFrame, signal, onProgress = noop } = {}) {
  const frame = raf ? frameOf(raf, cancelRaf) : () => new Promise(resolve => setTimeout(resolve, 0));
  const result = { done: 0, total: tasks.length, frames: 0, longestMs: 0, errors: [], cancelled: false }; let used = Infinity;
  /** Takes one slice of work, first waiting for a frame with room for it. */
  async function slice(run) {
    if (used >= budgetMs) { await frame(); used = 0; result.frames++; }
    if (signal?.aborted) return null;
    const start = now(); try { return { value: run() }; } finally { const took = now() - start; used += took; result.longestMs = Math.max(result.longestMs, took); }
  }
  for (const [index, task] of tasks.entries()) {
    const { run, label = "", required = false } = typeof task === "function" ? { run: task, label: task.name } : task;
    try {
      let step = await slice(run); const value = step?.value;
      if (value && typeof value.next === "function") {
        do { step = await slice(() => value.next()); if (step && typeof step.value?.then === "function") { step = { value: await step.value }; used = Infinity; } } while (step && !step.value.done);
        if (!step) value.return?.();
      } else if (typeof value?.then === "function") { await value; used = Infinity; }
    } catch (error) { result.errors.push({ index, label, error }); if (required) throw error; }
    if (signal?.aborted) { result.cancelled = true; break; }
    result.done++; onProgress(result.done / result.total, label, result);
  }
  return result;
}
