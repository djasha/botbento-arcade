import { createAudioMix } from "../../audio-mix.js";
import { cueNames, cues, layout, paintCues, perform, songLength, songs } from "./score.js";

const Live = () => globalThis.AudioContext ?? globalThis.webkitAudioContext;
const Offline = () => globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
// Painted once per page. A rematch or a new fighter reuses the same buffers.
const RATE = 32000,
  library = new Map();
function once(key, make) {
  if (!library.has(key))
    library.set(
      key,
      make().catch((e) => {
        library.delete(key);
        throw e;
      }),
    );
  return library.get(key);
}

export function levelCues(buffer, table) {
  for (const name of cueNames) {
    const from = Math.floor(table[name].start * buffer.sampleRate),
      to = Math.min(buffer.length, Math.ceil((table[name].start + table[name].length + 0.03) * buffer.sampleRate));
    let peak = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(data[i]));
    }
    const k = peak ? cues[name][1] / peak : 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = from; i < to; i++) data[i] *= k;
    }
  }
}
export function renderCues() {
  return once("cues", async () => {
    const { table, seconds } = layout(),
      ctx = new (Offline())(2, Math.ceil(seconds * RATE), RATE);
    paintCues(ctx, table);
    const buffer = await ctx.startRendering();
    levelCues(buffer, table);
    return { buffer, table };
  });
}
export function renderSong(id, layer) {
  return once(id + layer, async () => {
    // Wrap the ringing tail onto the first bar, so the loop has no seam.
    const frames = Math.round(songLength(songs[id]) * RATE),
      ctx = new (Offline())(2, frames + RATE * 1.4, RATE);
    perform(ctx, id, layer);
    const wet = await ctx.startRendering(),
      loop = ctx.createBuffer(2, frames, RATE);
    let peak = 0.001,
      power = 0;
    for (let c = 0; c < 2; c++) {
      const from = wet.getChannelData(c),
        to = loop.getChannelData(c);
      to.set(from.subarray(0, frames));
      for (let i = frames; i < from.length; i++) to[i - frames] += from[i];
      for (let i = 0; i < frames; i++) {
        peak = Math.max(peak, Math.abs(to[i]));
        power += to[i] * to[i];
      }
    }
    // Match the bands by loudness, short of full scale.
    const level = Math.min(0.94 / peak, (layer === "heat" ? 0.13 : 0.145) / Math.sqrt(power / frames / 2));
    for (let c = 0; c < 2; c++) {
      const data = loop.getChannelData(c);
      for (let i = 0; i < frames; i++) data[i] *= level;
    }
    return loop;
  });
}

/** Music and effects meet at one gate, a compressor and a curve that cannot pass full scale. */
export function mixer(ctx, options) {
  const music = ctx.createGain(),
    base = ctx.createGain(),
    heat = ctx.createGain(),
    effects = ctx.createGain(),
    gate = ctx.createGain(),
    squeeze = ctx.createDynamicsCompressor(),
    trim = ctx.createGain(),
    ceiling = ctx.createWaveShaper();
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 512 - 1,
      a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.21 * Math.tanh((a - 0.75) / 0.21));
  }
  ceiling.curve = curve;
  squeeze.threshold.value = -13;
  squeeze.knee.value = 9;
  squeeze.ratio.value = 6;
  squeeze.attack.value = 0.002;
  squeeze.release.value = 0.16;
  music.gain.value = 0.32;
  heat.gain.value = 0;
  effects.gain.value = 0.62;
  trim.gain.value = 0.92;
  base.connect(music);
  heat.connect(music);
  const levels = createAudioMix(ctx, gate, options);
  music.connect(levels.music);
  effects.connect(levels.sfx);
  gate.connect(squeeze).connect(trim).connect(ceiling).connect(ctx.destination);
  return { music, base, heat, effects, gate, trim, levels };
}

/** Boss round, or either duelist on the last stock. */
export const intense = (s) => (s.versus ? s.players.some((a) => a.stocks < 2) : s.wave === 5);
const semitone = 2 ** (1 / 12);
const fallback = { volley: "chime", style: "coin", ko: "land", hit: "hit", eat: "coin", wave: "chime", boss: "chime", special: "boost", twin: "win" };
const gap = { hit: 0.035, swing: 0.05, thud: 0.06, wind: 0.09, crate: 0.05, fizz: 0.06 };
// The shell stops drawing when it pauses, hides or leaves, and does not say so.
// Each drawn frame therefore keeps the gate open for this long and no longer.
const HOLD = 0.2;

export function audio(options, sound, rumble = options.rumble, stage = "tea-pagoda") {
  let ctx, mix, bank, timer, asleep = -Infinity,
    disposed = false, asked = false, hot = false, over = false,
    opened = -1, deadline = 0, downbeat = 0;
  const song = [],
    sources = [];
  const queue = [],
    recent = new Map(),
    voices = new Float64Array(22),
    shots = [];
  const wired = () => typeof options.audible === "function" && !!Live() && !!Offline();
  function open() {
    if (ctx || disposed || !wired() || !options.audible()) return;
    ctx = new (Live())();
    mix = mixer(ctx, options);
    mix.gate.gain.value = 0;
    renderCues().then((b) => (bank = b), () => {});
  }
  function wake() {
    // A refused resume can stay pending for good, so ask again now and then.
    if (ctx.state === "running" || performance.now() - asleep < 400) return;
    asleep = performance.now();
    ctx.resume().catch(() => {});
  }
  // Suspend once the gate has closed. Music picks up from the same beat.
  function sleep() {
    timer = undefined;
    const left = deadline - performance.now();
    if (left > 0) timer = setTimeout(sleep, left);
    else if (ctx?.state === "running") {
      asleep = -Infinity;
      ctx.suspend().catch(() => {});
    }
  }
  function keep(seconds) {
    const now = ctx.currentTime;
    if (opened >= 0 && now >= opened && now - opened < HOLD * 0.3) return;
    opened = now;
    const g = mix.gate.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(1, now, 0.006);
    g.setTargetAtTime(0, now + seconds, 0.02);
    deadline = performance.now() + seconds * 1000 + 130;
    timer ??= setTimeout(sleep, seconds * 1000 + 130);
  }
  function hush() {
    queue.length = 0;
    if (!ctx || opened < 0) return;
    opened = -1;
    const now = ctx.currentTime;
    mix.gate.gain.cancelScheduledValues(now);
    mix.gate.gain.setTargetAtTime(0, now, 0.012);
    deadline = performance.now() + 90;
    clearTimeout(timer);
    timer = setTimeout(sleep, 90);
  }
  function silence() {
    for (const s of sources) {
      s.stop();
      s.disconnect();
    }
    sources.length = 0;
  }
  function cut() {
    for (const src of shots) src?.stop();
    shots.length = 0;
    voices.fill(0);
  }
  function strike(name, gain = 1, rate = 1, pan = 0) {
    const now = ctx.currentTime,
      cue = bank.table[name],
      wait = gap[name] ?? 0.02;
    if (now - (recent.get(name) ?? -1) < wait) return;
    const slot = voices.findIndex((end) => end <= now);
    if (slot < 0) return;
    recent.set(name, now);
    voices[slot] = now + cue.length / rate;
    const src = ctx.createBufferSource(),
      amp = ctx.createGain();
    src.buffer = bank.buffer;
    src.playbackRate.value = rate;
    amp.gain.value = gain;
    src.connect(amp);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      amp.connect(p).connect(mix.effects);
    } else amp.connect(mix.effects);
    src.start(now, cue.start, cue.length);
    shots[slot] = src;
  }
  // Dip the band under the biggest moments.
  function duck(depth, seconds) {
    const now = ctx.currentTime,
      g = mix.music.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.32 * depth, now, 0.012);
    g.setTargetAtTime(0.32, now + seconds, 0.16);
  }
  function perk(e) {
    const pan = (e.x || 0) / 13,
      wobble = 0.95 + Math.random() * 0.1;
    const hero = e.id < 2;
    switch (e.type) {
      case "light":
      case "aerial":
        return e.streak === 3 ? strike("heavy", 0.9, wobble, pan) : strike("swing", 0.9, wobble * (e.streak === 2 ? 1.13 : 1), pan);
      case "hit":
        if (e.force >= 0.25) {
          strike("smash", 0.95, wobble, pan);
          duck(0.55, 0.12);
        } else if (e.force >= 0.1) strike("punch", 0.95, wobble, pan);
        else strike("jab", hero ? 1 : 0.9, wobble, pan);
        return;
      case "ko":
        if (e.ring) strike("ringout", 1, 1, pan);
        if (hero || e.kind === "tanuki") {
          strike("gong", e.final ? 1.1 : e.ring ? 0.6 : 1, e.final ? 0.83 : 1);
          if (e.final) strike("boom", 0.7, 0.76);
          duck(0.3, 0.7);
        } else if (!e.ring) strike("crate", 0.7, 0.78 * wobble, pan);
        return;
      case "special": return strike(e.kind, 1, 1, pan);
      case "roll": return strike("dodge", 1, wobble, pan);
      case "break": return strike(e.kind === "bomb" ? "boom" : "crate", 1, wobble, pan);
      case "eat": return strike(e.kind === "star" ? "star" : "heal", 1, 1, pan);
      case "bounce": return stage === "sky-galleon" ? strike("boom", 0.6, 1.5, pan) : strike("spring", 1, stage === "neon-dojo" ? 1.35 : 1, pan);
      case "pound": return e.kind === "tanuki" ? strike("slam", 1, 1, pan) : strike("thud", 1, wobble, pan);
      case "rush": return strike("heavy", 1, 0.62, pan);
      case "windup": return e.kind === "tanuki" ? strike(e.move ? "engine" : "warning", 1, 1, pan) : strike("wind", 1, wobble, pan);
      case "style": return strike("star", 0.8, semitone ** e.rank);
      case "volley": return strike("volley", 1, semitone ** (2 * ((e.count || 1) - 1)), pan);
      case "revive": duck(0.5, 0.9); return strike("revive");
      case "ultimate": duck(0.35, 0.6); return strike("ultimate");
      case "twin": duck(0.15, 1.5); return strike("twin");
      case "boss": duck(0.2, 1.2); return strike("boss");
      case "stagger": return strike("dizzy", 1, 1, pan);
      case "throw": return strike("swing", 1, 0.8, pan);
      case "respawn": return strike("star", 0.6, 0.8, pan);
      case "spark": return strike("fizz", 1, wobble, pan);
      case "lift": case "wave": case "full": case "call": case "win": case "lose": return strike(e.type);
    }
  }
  function begin(slot, now) {
    const src = ctx.createBufferSource(),
      out = slot ? mix.heat : mix.base;
    src.buffer = song[slot];
    src.loop = true;
    src.connect(out);
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(slot ? 0 : 1, now, 0.01);
    if (!slot) downbeat = now + 0.03;
    // A late second band drops in on the same beat as the first.
    const start = Math.max(now, downbeat);
    src.start(start, (start - downbeat) % src.buffer.duration);
    sources[slot] = src;
  }
  function score(s) {
    if (!asked) {
      asked = true;
      for (const slot of [0, 1]) renderSong(stage, slot ? "heat" : "base").then((b) => (song[slot] = b), () => {});
    }
    if (over) return;
    const now = ctx.currentTime;
    if (song[0] && !sources[0]) begin(0, now);
    if (song[1] && sources[0] && !sources[1]) begin(1, now);
    const next = intense(s);
    if (next === hot || !sources[1]) return;
    // The second band enters and both lift by a semitone, still locked together.
    hot = next;
    mix.heat.gain.setTargetAtTime(hot ? 1 : 0, now, 0.35);
    for (const src of sources) src.playbackRate.setTargetAtTime(hot ? semitone : 1, now, 0.3);
  }
  return {
    /** Feedback for one simulation event. Sound waits for the next drawn frame. */
    play(e, tick = 0) {
      if (typeof rumble === "function" && options.rumble !== false) {
        if (e.type === "volley") {
          for (let slot = 0; slot < 2; slot++) rumble(slot, 0.12, 0.32 + 0.08 * e.count, 48);
        }
        if (e.type === "hit" && !e.volley && e.owner < 2) rumble(e.owner, 0.15, 0.44, e.force > 0.25 ? 90 : 59);
        if (e.id < 2)
          switch (e.type) {
            case "roll": rumble(e.id, 0.08, 0.38, 45); break;
            case "hit": rumble(e.id, 0.5, 0.68, 85); break;
            case "ko": rumble(e.id, 0.95, 0.68, 185); break;
            case "revive": rumble(e.id, 0.4, 0.7, 240); rumble(e.owner, 0.4, 0.7, 240); break;
            case "call": rumble(1 - e.id, 0.2, 0.6, 140); break;
            case "special": case "ultimate": case "twin": case "bounce": rumble(e.id, 0.5, 0.68, 185);
          }
      }
      if (wired()) {
        if (queue.length && queue[0].tick < tick - 8) queue.length = 0;
        if (options.audible() && queue.length < 64) queue.push({ ...e, tick });
      } else if (fallback[e.type]) sound?.(fallback[e.type]);
    },
    /** Call from a tap or key press: a new round starts its music from the top. */
    prime() {
      queue.length = 0;
      over = hot = false;
      silence();
      cut();
      if (globalThis.navigator?.userActivation?.hasBeenActive === false) return;
      open();
      if (ctx && options.audible()) wake();
    },
    frame(mode, s) {
      if (disposed || !wired()) return;
      if (!options.audible() || (mode !== "play" && mode !== "ended")) return hush();
      open();
      wake();
      if (mode === "ended") {
        // The last frame of a round. Leave room for the closing fanfare.
        over = true;
        opened = -1;
        const now = ctx.currentTime;
        mix.base.gain.setTargetAtTime(0, now, 0.12);
        mix.heat.gain.setTargetAtTime(0, now, 0.12);
        keep(3.2);
      } else {
        keep(HOLD);
        score(s);
      }
      // A restored save replays its whole history in one go. Only voice what just happened.
      if (bank) for (const e of queue) if (e.tick > s.tick - 8) perk(e);
      queue.length = 0;
    },
    dispose() {
      disposed = true;
      mix?.levels.dispose();
      queue.length = 0;
      clearTimeout(timer);
      silence();
      ctx?.close().catch(() => {});
      ctx = undefined;
    },
  };
}
