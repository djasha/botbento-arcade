import { createAudioMix } from "../../audio-mix.js";
import { tier, BEAT, GRID } from "./sim.js";
import { FINAL_RATE, render as renderMusic } from "./music.js";
import { LAPS } from "./tracks.js";

// The whole sound of a race on one Web Audio graph: course music, engines,
// tyres and event cues. It follows three rules.
//  1. Silence is the default. Every update holds the master gain open for a
//     moment, on the audio clock. The shell stops drawing when it pauses or the
//     tab hides, so the gain closes by itself without being told.
//  2. Events only set a bit. They sound on the next frame of play, which keeps a
//     restored save from firing thousands of cues at once.
//  3. The speakers sit behind a limiter and a soft ceiling, so nothing clips.
export const HOLD = 0.18;
const TICK = 1 / 45,
  VOICES = 40,
  ENCORE = 3.6;

// kind: [strong motor, weak motor, ms], shell cue where Web Audio is missing
const CUES = {
  rocket: [0.65, 0.9, 215, "boost"],
  stall: [0.11, 0.19, 70, "land"],
  boost: [0.22, 0.49, 140, "boost"],
  hop: [0.08, 0.2, 55, "jump"],
  jump: [0.12, 0.3, 90, "jump"],
  touch: [0, 0, 0, ""],
  land: [0.34, 0.2, 90, "land"],
  chime: [0.08, 0.24, 65, "chime"],
  coin: [0.05, 0.16, 50, "coin"],
  shield: [0.05, 0.3, 90, "chime"],
  magnet: [0.05, 0.3, 90, "chime"],
  throw: [0.1, 0.24, 60, "jump"],
  drop: [0.1, 0.18, 60, "land"],
  block: [0.3, 0.5, 120, "chime"],
  bonk: [0.6, 0.45, 170, "hit"],
  slip: [0.45, 0.45, 150, "hit"],
  wall: [0.3, 0.2, 80, "hit"],
  lap: [0.2, 0.3, 160, "win"],
  final: [0.42, 0.5, 300, "win"],
  finish: [0.48, 0.4, 300, "win"],
  sync: [0.36, 0.6, 240, ""],
};
const KINDS = Object.keys(CUES);
const BIT = Object.fromEntries(KINDS.map((kind, i) => [kind, i]));
// Keys of the three tunes, so cues and fanfares are always in tune with them.
const KEYS = [60, 62, 64];
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

export function createAudio(options = {}, sound = () => {}, slots = [0], course = 0) {
  const { audible = () => true, rumble = () => {} } = options;
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const key = KEYS[course] ?? KEYS[0];
  const pending = new Int32Array(slots.length),
    values = slots.map(() => new Float32Array(KINDS.length));
  let ctx = null,
    mix,
    master,
    engines,
    band,
    cues,
    noise,
    seats = [],
    slip,
    tune = null,
    loops = null,
    fast = false,
    voices = 0,
    was = "",
    light = -1,
    stamp = -1,
    seen = 0,
    patience = HOLD * 1000,
    asked = -Infinity,
    timer = null,
    warm = null,
    disposed = false;
  const now = () => globalThis.performance?.now() ?? Date.now();

  function event(k, kind, value = 0) {
    const i = slots.indexOf(k.id),
      cue = CUES[kind];
    if (i < 0 || !cue) return;
    if (cue[2]) rumble(k.id, cue[0], cue[1], cue[2]);
    if (!Context) {
      if (cue[3] && audible()) sound(cue[3]);
      return;
    }
    pending[i] |= 1 << BIT[kind];
    values[i][BIT[kind]] = value;
  }

  // ---- Graph ----

  function gain(value, target) {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(target);
    return g;
  }
  function filter(type, frequency, q, target) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    f.connect(target);
    return f;
  }
  function oscillator(type, frequency, target) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = frequency;
    o.connect(target);
    return o;
  }
  function open() {
    ctx = new Context({ latencyHint: "interactive" });
    const ceiling = ctx.createWaveShaper(),
      limiter = ctx.createDynamicsCompressor();
    // Straight up to 0.6, then an ever flatter curve that ends at 0.92.
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const v = (i - 512) / 512,
        a = Math.abs(v);
      return a < 0.6 ? v : Math.sign(v) * (0.6 + 0.32 * Math.tanh((a - 0.6) / 0.32));
    });
    limiter.threshold.value = -13;
    limiter.knee.value = 9;
    limiter.ratio.value = 9;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    ceiling.connect(ctx.destination);
    limiter.connect(gain(0.72, ceiling));
    master = gain(0, limiter);
    mix = createAudioMix(ctx, master, options);
    // Engines sit under the band, cues stand on top of it.
    engines = gain(slots.length === 2 ? 0.42 : 0.55, mix.sfx);
    band = gain(0.62, mix.music);
    cues = gain(1.45, mix.sfx);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const hiss = noise.getChannelData(0);
    for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
    seats = slots.map(seat);
    slip = stream();
    for (const type of ["pointerdown", "touchend", "keydown"]) globalThis.addEventListener?.(type, unlock, true);
  }
  function pan(side, target) {
    if (!ctx.createStereoPanner) return gain(1, target);
    const p = ctx.createStereoPanner();
    p.pan.value = side;
    p.connect(target);
    return p;
  }
  function air(target) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.connect(target);
    src.start();
    return src;
  }
  /** One driver's engine and tyres, panned to their half of a shared screen. */
  function seat(slot, i) {
    const side = slots.length === 2 ? (i ? 0.5 : -0.5) : 0;
    const out = pan(side, engines),
      level = gain(0, out),
      tone = filter("lowpass", 240, 0.3, level);
    const low = oscillator("triangle", 52, tone),
      high = oscillator("sawtooth", 78, gain(0.34, tone));
    const skid = gain(0, out),
      grit = filter("bandpass", 1500, 1.3, skid);
    const roar = gain(0, out),
      jet = filter("bandpass", 520, 0.7, roar);
    const wind = air(grit);
    wind.connect(jet);
    low.start();
    high.start();
    return { low, high, tone, level, grit, skid, jet, roar, wind, bus: pan(side * 0.8, cues) };
  }
  /** Team Slipstream: an open fifth and a rush of air that rise with the link. */
  function stream() {
    const out = gain(0, engines),
      hush = filter("bandpass", 900, 1.1, gain(0.5, out));
    const wind = air(hush);
    const tones = [0, 7, 12, 16].map((n, i) => {
      const o = oscillator("sine", hz(key + n), gain([0.3, 0.24, 0.2, 0.12][i], out));
      o.detune.value = i % 2 ? 5 : -4;
      o.start();
      return o;
    });
    return { out, hush, wind, tones };
  }

  // ---- Lifecycle ----

  /** Open the master now and book its closing. Runs on the audio thread. */
  function hold(t, seconds) {
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(1, t, 0.02);
    master.gain.setTargetAtTime(0, t + seconds, 0.03);
  }
  function hush() {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(0, t, 0.015);
  }
  function unlock() {
    if (ctx && ctx.state !== "running" && was === "play" && audible()) wake();
  }
  function wake() {
    asked = now();
    ctx.resume?.()?.catch?.(() => {});
  }
  // The shell sends no frames while paused, so this notices the mute button
  // during the fanfare, and parks the context once everything has faded.
  function watch() {
    if (timer !== null) return;
    timer = setInterval(() => {
      const idle = now() - seen;
      if (!audible()) {
        hush();
        patience = 0;
      }
      if (idle < patience + 260) return;
      stopWatch();
      ctx.suspend?.()?.catch?.(() => {});
    }, 110);
    timer.unref?.();
  }
  function stopWatch() {
    clearInterval(timer);
    timer = null;
  }

  // ---- Music ----

  function startTune(t) {
    const rate = fast ? FINAL_RATE : 1;
    const source = (buffer, level) => {
      const src = ctx.createBufferSource(),
        g = gain(level, band);
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = rate;
      src.connect(g);
      src.start(t + 0.03);
      return { src, g };
    };
    tune = { main: source(loops.main, 1), drive: source(loops.drive, fast ? 1 : 0) };
  }
  function stopTune() {
    if (!tune) return;
    for (const { src, g } of [tune.main, tune.drive]) {
      src.stop();
      src.disconnect();
      g.disconnect();
    }
    tune = null;
  }
  /** Duck for the sting, then come back faster, higher and with more drums. */
  function hurry(t) {
    fast = true;
    band.gain.cancelScheduledValues(t);
    band.gain.setTargetAtTime(0.16, t, 0.04);
    band.gain.setTargetAtTime(0.7, t + 1.02, 0.05);
    if (!tune) return;
    tune.main.src.playbackRate.setValueAtTime(FINAL_RATE, t + 1);
    tune.drive.src.playbackRate.setValueAtTime(FINAL_RATE, t + 1);
    tune.drive.g.gain.setTargetAtTime(1, t + 1, 0.08);
  }

  // ---- Cues ----

  /** One enveloped tone. Glides from `from` to `to` when they differ. */
  function tone(bus, type, from, to, t, length, level, attack = 0.006) {
    if (voices >= VOICES) return;
    voices++;
    const g = ctx.createGain(),
      o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g);
    g.connect(bus);
    o.onended = () => {
      voices--;
      g.disconnect();
    };
    o.start(t);
    o.stop(t + length + 0.01);
  }
  function whoosh(bus, from, to, t, length, level, q = 1, attack = 0.03) {
    if (voices >= VOICES) return;
    voices++;
    const g = ctx.createGain(),
      src = ctx.createBufferSource(),
      f = filter("bandpass", from, q, g);
    src.buffer = noise;
    src.loop = true;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(f);
    g.connect(bus);
    src.onended = () => {
      voices--;
      g.disconnect();
    };
    src.start(t, Math.random() * 0.8);
    src.stop(t + length + 0.01);
  }
  /** A struck bell: a few inharmonic partials that die at different rates. */
  function bell(bus, note, t, level, length = 0.9) {
    const f = hz(note);
    tone(bus, "sine", f, f, t, length, level, 0.003);
    tone(bus, "sine", f * 2.76, f * 2.76, t, length * 0.45, level * 0.42, 0.002);
    tone(bus, "sine", f * 5.4, f * 5.4, t, length * 0.2, level * 0.2, 0.002);
  }
  function horn(bus, note, t, length, level) {
    const f = hz(note);
    tone(bus, "sawtooth", f, f, t, length, level * 0.4, 0.025);
    tone(bus, "triangle", f, f, t, length, level, 0.018);
    tone(bus, "triangle", f / 2, f / 2, t, length, level * 0.6, 0.02);
  }
  const TIER_NOTES = [[], [12, 19], [12, 16, 19, 24], [12, 16, 19, 24, 28, 31, 36]];
  function cue(bus, kind, value, t) {
    switch (kind) {
      case "stall":
        tone(bus, "triangle", 185, 49, t, 0.18, 0.26);
        whoosh(bus, 630, 80, t + 0.08, 0.21, 0.13);
        break;
      case "rocket":
      case "boost":
        tone(bus, "sine", 176, 41, t, 0.34, 0.3, 0.004);
        whoosh(bus, 420, 2600, t, 0.42, 0.17, 0.8, 0.05);
        tone(bus, "triangle", hz(key), hz(key + 12), t, 0.24, 0.07);
        break;
      case "hop":
        tone(bus, "triangle", 260, 520, t, 0.1, 0.12);
        break;
      case "jump":
        tone(bus, "triangle", 230, 760, t, 0.26, 0.12);
        whoosh(bus, 500, 1900, t, 0.4, 0.09, 1.2);
        break;
      case "touch":
        tone(bus, "sine", 120, 66, t, 0.09, 0.13, 0.003);
        break;
      case "land":
        tone(bus, "sine", 138, 46, t, 0.2, Math.min(0.3, 0.1 + value * 0.014), 0.003);
        whoosh(bus, 900, 300, t, 0.13, 0.1, 0.7, 0.006);
        break;
      case "chime": {
        // Blue is a pair, orange a chord, rainbow a run up two octaves.
        const notes = TIER_NOTES[value] ?? TIER_NOTES[1];
        notes.forEach((n, i) => {
          tone(bus, "sine", hz(key + n), hz(key + n), t + i * 0.042, 0.3 + value * 0.06, 0.075, 0.004);
          tone(bus, "triangle", hz(key + n + 12), hz(key + n + 12), t + i * 0.042, 0.12, 0.03, 0.003);
        });
        break;
      }
      case "coin":
        // Six ticks of the roulette, slowing, then the bell of the item it chose.
        for (let i = 0; i < 6; i++) tone(bus, "square", 900 + (i % 3) * 190, 880 + (i % 3) * 190, t + i * 0.034 + i * i * 0.003, 0.028, 0.036, 0.002);
        bell(bus, key + 12 + [0, 7, 4, 9, 2, 12][value | 0], t + 0.31, 0.09, 0.5);
        break;
      case "shield":
        for (let i = 0; i < 5; i++) {
          const f = hz(key + 12 + [0, 7, 12, 16, 19][i]);
          tone(bus, "sine", f * 0.985, f * 1.012, t + i * 0.05, 0.62, 0.05, 0.09);
        }
        whoosh(bus, 3000, 7200, t, 0.6, 0.045, 2.2, 0.2);
        break;
      case "magnet":
        for (let i = 0; i < 3; i++) tone(bus, "triangle", 210, 420, t + i * 0.09, 0.13, 0.08, 0.02);
        break;
      case "throw":
        whoosh(bus, 700, 2700, t, 0.2, 0.15, 1.5, 0.02);
        tone(bus, "sine", 330, 610, t, 0.15, 0.1);
        break;
      case "drop":
        tone(bus, "sine", 420, 140, t, 0.2, 0.12);
        tone(bus, "sine", 640, 210, t + 0.09, 0.14, 0.07);
        break;
      case "block":
        bell(bus, key + 24, t, 0.13, 0.7);
        whoosh(bus, 5200, 2100, t, 0.2, 0.08, 1.4, 0.005);
        break;
      case "bonk":
        // A hollow knock, then a wobbling spring on the way down.
        tone(bus, "sine", 410, 118, t, 0.17, 0.32, 0.002);
        whoosh(bus, 1300, 500, t, 0.07, 0.2, 0.9, 0.003);
        for (let i = 0; i < 4; i++) tone(bus, "triangle", 340 - i * 48, 190 - i * 22, t + 0.1 + i * 0.105, 0.11, 0.1);
        break;
      case "slip":
        whoosh(bus, 2500, 900, t, 0.42, 0.13, 3.4, 0.03);
        tone(bus, "sine", 720, 190, t, 0.36, 0.13);
        break;
      case "wall":
        whoosh(bus, 1900, 650, t, 0.15, Math.min(0.17, 0.05 + value * 0.01), 0.9, 0.004);
        tone(bus, "sine", 150, 74, t, 0.1, 0.14, 0.003);
        break;
      case "lap":
        bell(bus, key + 12, t, 0.15, 1);
        bell(bus, key + 19, t + 0.13, 0.13, 1.1);
        break;
      case "final":
        // Three rising horn calls and an answer, over the ducked band.
        for (const [n, at, length] of [[7, 0, 0.13], [7, 0.15, 0.13], [7, 0.3, 0.13], [12, 0.45, 0.22], [11, 0.67, 0.13], [14, 0.8, 0.34]])
          horn(bus, key + n, t + at, length, 0.1);
        bell(bus, key + 24, t, 0.09, 1);
        break;
      case "finish":
        for (let i = 0; i < 4; i++) horn(bus, key + [0, 4, 7, 12][i], t + i * 0.1, i === 3 ? 0.55 : 0.13, 0.11);
        whoosh(bus, 900, 5200, t, 0.9, 0.09, 0.7, 0.2);
        break;
      case "sync":
        for (let i = 0; i < 4; i++) {
          const f = hz(key + [0, 7, 12, 16][i]);
          tone(bus, "triangle", f, f * 2, t + i * 0.03, 0.62, 0.075, 0.05);
        }
        whoosh(bus, 380, 4800, t, 0.68, 0.2, 1, 0.16);
        break;
    }
  }
  function flush(t) {
    for (let i = 0; i < slots.length; i++) {
      let bits = pending[i];
      pending[i] = 0;
      for (let n = 0; bits; n++, bits >>>= 1) if (bits & 1) cue(seats[i].bus, KINDS[n], values[i][n], t);
    }
  }
  /** Podium music. A trophy or a win gets the whole parade. */
  function encore(s, t) {
    const podium = gain(1.45, mix.music);
    let place = 8;
    for (const slot of slots) place = Math.min(place, s.karts[slot].rank);
    const parade = s.coop ? s.stars > 0 : place <= 3;
    const beat = 0.2;
    const line = parade
      ? [[0, 0, 1], [0, 1, 0.5], [0, 1.5, 0.5], [4, 2, 1], [0, 3, 1], [4, 4, 1], [7, 5, 3], [5, 8, 1], [7, 9, 1], [9, 10, 1], [11, 11, 1], [12, 12, 4]]
      : [[7, 0, 1], [4, 1, 1], [5, 2, 1], [2, 3, 1], [4, 4, 1], [0, 5, 4]];
    for (const [n, at, length] of line) {
      horn(podium, key + n, t + at * beat, length * beat * 1.25, 0.2);
      if (parade) tone(podium, "triangle", hz(key + n - 5), hz(key + n - 5), t + at * beat, length * beat * 1.1, 0.08);
    }
    for (const at of parade ? [0, 2, 4, 5, 8, 10, 12, 12.5, 13] : [0, 5]) tone(podium, "sine", 116, 50, t + at * beat, 0.26, 0.3, 0.003);
    if (parade) for (let i = 0; i < 8; i++) bell(podium, key + 12 + [0, 4, 7, 12, 16, 19, 24, 28][i], t + 12 * beat + i * 0.06, 0.09, 0.8);
  }

  // ---- Frames ----

  function engine(i, k, t) {
    const seat = seats[i],
      speed = Math.abs(k.speed) + (k.rev ? 19 + 0.12 * k.rev + 4 * Math.sin(k.rev * 0.41) : 0),
      gear = speed / 13;
    // Pitch climbs through soft gear changes and lifts a third under turbo.
    const revs = (50 + speed * 2.05 + (gear - Math.floor(gear)) * 15) * (k.boost ? 1.2 : 1) * (k.air ? 1.1 : 1);
    const lag = k.boost ? 0.05 : 0.08;
    seat.low.frequency.setTargetAtTime(revs, t, lag);
    seat.high.frequency.setTargetAtTime(revs * 1.503, t, lag);
    seat.tone.frequency.setTargetAtTime(210 + speed * 9 + (k.boost ? 260 : 0), t, 0.08);
    seat.level.gain.setTargetAtTime(k.done ? 0 : 0.085 + speed * 0.0009 + (k.boost ? 0.02 : 0), t, 0.07);
    const sliding = k.drift && k.h < 0.05 && !k.done;
    seat.grit.frequency.setTargetAtTime(1250 + tier(k.charge) * 330, t, 0.06);
    seat.skid.gain.setTargetAtTime(sliding ? 0.05 + tier(k.charge) * 0.007 : 0, t, sliding ? 0.03 : 0.06);
    seat.roar.gain.setTargetAtTime(k.boost && !k.done ? 0.075 : 0, t, 0.08);
    seat.jet.frequency.setTargetAtTime(k.boost ? 760 : 420, t, 0.12);
  }
  function update(s, state) {
    const before = was;
    was = state;
    if (!Context || disposed) return;
    if (state !== "play") {
      if (state === "ready" && warm === null && !loops && audible()) {
        // Write the tune while the player looks at the course, not on the grid.
        warm = setTimeout(() => renderMusic(course), 350);
        warm.unref?.();
      }
      if (ctx && before === "play") {
        const t = ctx.currentTime;
        if (state === "ended" && audible() && ctx.state === "running") {
          for (let i = 0; i < slots.length; i++) pending[i] &= ~(1 << BIT.finish);
          flush(t);
          for (const { level, skid, roar } of seats) for (const g of [level, skid, roar]) g.gain.setTargetAtTime(0, t, 0.1);
          slip.out.gain.setTargetAtTime(0, t, 0.1);
          band.gain.cancelScheduledValues(t);
          band.gain.setTargetAtTime(0, t, 0.14);
          encore(s, t + 0.12);
          hold(t, ENCORE);
          patience = ENCORE * 1000;
          seen = now();
          watch();
        } else {
          hush();
          patience = 0;
        }
      }
      pending.fill(0);
      return;
    }
    if (before !== "play") pending.fill(0);
    if (!audible()) {
      pending.fill(0);
      if (ctx && ctx.state === "running") {
        // Time keeps passing, so unmuting drops back in at the right bar.
        hush();
        seen = now();
      }
      return;
    }
    if (!ctx) {
      // Browsers only start sound after a tap, click or key.
      if (globalThis.navigator?.userActivation?.hasBeenActive === false) return;
      open();
      renderMusic(course).then((result) => {
        if (!disposed) loops = result;
      });
    }
    seen = now();
    patience = HOLD * 1000;
    if (ctx.state !== "running") {
      pending.fill(0);
      if (seen - asked > 400) wake();
      return;
    }
    watch();
    const t = ctx.currentTime;
    // One centred cue per light, even with two views or several updates
    // between frames. Never replay the grid on a restored mid-race save.
    const beat = Math.floor(s.tick / BEAT);
    if (beat !== light && s.tick < GRID + 12) {
      const go = beat === 3, f = hz(go ? 84 : 72);
      tone(cues, "triangle", f, f, t, go ? 0.56 : 0.24, go ? 0.32 : 0.23);
    }
    light = beat;
    flush(t);
    if (t >= stamp && t - stamp < TICK) return;
    stamp = t;
    hold(t, HOLD);
    let last = false,
      racing = false;
    for (let i = 0; i < slots.length; i++) {
      const k = s.karts[slots[i]];
      engine(i, k, t);
      last ||= k.lap === LAPS;
      racing ||= !k.done;
    }
    slip.out.gain.setTargetAtTime(s.coop && racing ? Math.min(1, s.link / 100) * 0.085 + (s.sync > 92 ? 0.05 : 0) : 0, t, 0.09);
    slip.hush.frequency.setTargetAtTime(700 + s.link * 17, t, 0.1);
    if (!tune && loops) startTune(t);
    if (last && !fast) hurry(t);
  }
  function reset() {
    pending.fill(0);
    fast = false;
    light = -1;
    stamp = -1;
    if (!ctx) return;
    stopTune();
    hush();
    const t = ctx.currentTime;
    band.gain.cancelScheduledValues(t);
    band.gain.setTargetAtTime(0.62, t, 0.01);
  }
  return {
    event,
    update,
    reset,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(warm);
      stopWatch();
      if (!ctx) return;
      for (const type of ["pointerdown", "touchend", "keydown"]) globalThis.removeEventListener?.(type, unlock, true);
      stopTune();
      for (const { low, high, wind } of seats) for (const node of [low, high, wind]) node.stop();
      for (const node of [slip.wind, ...slip.tones]) node.stop();
      mix.dispose();
      master.disconnect();
      ctx.close?.()?.catch?.(() => {});
    },
  };
}
