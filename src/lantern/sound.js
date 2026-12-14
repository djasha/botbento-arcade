// Soft Web Audio feedback for Lantern Atlas (0 Midnight Jade, 1 Blushbloom Garden, 2 Copper Dawn).

const WORLDS = [
  { notes: [293.66, 349.23, 440.0, 523.25, 659.25, 698.46, 880.0], ratio: 2.756, shimmer: 0.16 },
  { notes: [349.23, 440.0, 523.25, 659.25, 783.99, 880.0, 1046.5], ratio: 2.0, shimmer: 0.2 },
  { notes: [329.63, 415.3, 493.88, 554.37, 659.25, 739.99, 987.77], ratio: 2.992, shimmer: 0.17 },
];
const MASTER_GAIN = 0.28, MAX_VOICES = 14, MIN_GAP_S = 0.022;
const pickWorld = (w) => WORLDS[(((Number.isFinite(w) ? Math.trunc(w) : 0) % 3) + 3) % 3];

export function chimes() {
  let ctx = null, master = null, enabled = false, disposed = false;
  let step = 0, lastTap = -1, lastTurn = -1;
  const voices = new Set();

  const drop = (v) => {
    if (!voices.delete(v)) return;
    for (const n of v.nodes) { try { n.disconnect(); } catch {} }
  };

  const halt = (v, at, immediate) => {
    for (const g of v.envs) {
      try { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0.0001, at, 0.006); } catch {}
    }
    const stopAt = immediate || v.start > at ? at : at + 0.025;
    for (const o of v.oscs) { try { o.stop(stopAt); } catch {} }
    if (immediate || v.start > at) drop(v);
  };

  const silence = (immediate = false) => {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + (immediate ? 0.001 : 0.014));
    } catch {}
    for (const v of Array.from(voices)) halt(v, now, immediate);
  };

  const tone = (freq, start, dur, peak, atk) => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(env);
    env.connect(master);
    return { osc, env };
  };

  const play = (freq, delay, dur, peak, ratio, shimmer) => {
    if (!enabled || disposed || !ctx || !master) return;
    if (voices.size >= MAX_VOICES) {
      const oldest = voices.values().next().value;
      if (oldest) halt(oldest, ctx.currentTime, true);
    }
    try {
      const start = ctx.currentTime + Math.max(0, delay);
      const body = tone(freq, start, dur, peak, 0.008);
      const oscs = [body.osc], envs = [body.env], nodes = [body.osc, body.env];
      if (ratio && shimmer > 0) {
        const bell = tone(freq * ratio, start, dur * 0.65, peak * shimmer, 0.005);
        oscs.push(bell.osc); envs.push(bell.env); nodes.push(bell.osc, bell.env);
        bell.osc.start(start);
        bell.osc.stop(start + dur * 0.68);
      }
      const voice = { start, oscs, envs, nodes };
      voices.add(voice);
      body.osc.onended = () => drop(voice);
      body.osc.start(start);
      body.osc.stop(start + dur + 0.02);
    } catch {}
  };

  return {
    enable(on) {
      if (disposed) return;
      if (!on) { enabled = false; silence(false); return; }
      if (!ctx) {
        const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Ctx) { enabled = false; return; }
        try {
          ctx = new Ctx();
          master = ctx.createGain();
          master.gain.setValueAtTime(MASTER_GAIN, ctx.currentTime);
          master.connect(ctx.destination);
        } catch { ctx = null; master = null; enabled = false; return; }
      }
      enabled = true;
      try {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(MASTER_GAIN, now, 0.012);
        if (ctx.state === 'suspended') ctx.resume?.().catch?.(() => {});
      } catch {}
    },
    turn(litDelta = 0, world = 0) {
      if (!enabled || disposed || !ctx) return;
      const now = ctx.currentTime;
      if (now - lastTurn < MIN_GAP_S) return;
      lastTurn = now;
      const { notes, ratio, shimmer } = pickWorld(world);
      const d = Number.isFinite(litDelta) ? Math.trunc(litDelta) : 0;
      if (d > 0) {
        const i = 2 + (step++ % 3);
        play(notes[i], 0, 0.34, 0.42, ratio, shimmer);
        if (d > 1) play(notes[Math.min(i + 2, 6)], 0.055, 0.42, 0.32, ratio, shimmer * 1.2);
      } else if (d < 0) {
        play(notes[1 - (step++ % 2)], 0, 0.22, 0.26, 2.0, 0.07);
      } else {
        play(notes[1 + (step++ % 2)], 0, 0.16, 0.22, ratio, shimmer * 0.5);
      }
    },
    finish(world = 0) {
      if (!enabled || disposed || !ctx) return;
      const { notes, ratio, shimmer } = pickWorld(world);
      [0, 2, 4, 6].forEach((n, i) => play(notes[n], i * 0.095, 0.9 + i * 0.18, 0.34 - i * 0.02, ratio, shimmer * 1.25));
    },
    tap() {
      if (!enabled || disposed || !ctx) return;
      const now = ctx.currentTime;
      if (now - lastTap < MIN_GAP_S) return;
      lastTap = now;
      play(480 + (step++ % 3) * 32, 0, 0.075, 0.18, 2.5, 0.12);
    },
    dispose() {
      if (disposed) return;
      disposed = true; enabled = false;
      silence(true);
      try { master?.disconnect(); } catch {}
      try { ctx?.close?.().catch?.(() => {}); } catch {}
      master = null; ctx = null;
    },
  };
}
