import { createAudioMix } from "../../audio-mix.js";
import { RATE, samples } from "./synth.js";
import { createSequencer, note, scores } from "./music.js";
import { art } from "./assets.js";
import { DAY } from "./bistro.js";
import { SHELL } from "./campaign.js";

// Output trims, set by measuring the rendered mix. Percussion sits well under
// the tune so a long session stays comfortable.
const trim = { marimba: 1, shamisen: 0.8, bass: 0.72, flute: 0.8, bell: 1, taiko: 0.4, rim: 0.13, shaker: 0.085, rail: 0.13, kane: 0.05 };
const place = { marimba: -0.14, shamisen: 0.2, flute: 0.06, bell: 0.34, rim: 0.26, shaker: -0.34, rail: -0.2, kane: 0.4 };
const MUSIC = 0.31,
  LOOKAHEAD = 0.26,
  FLIGHT = 0.27;

/** The mixer, voices and cues for one context. Works offline for measurement. */
export function createEngine(ctx, { tune: song = 0, low = false, options } = {}) {
  const buffers = {};
  for (const [name, { data }] of Object.entries(samples())) {
    buffers[name] = ctx.createBuffer(1, data.length, RATE);
    buffers[name].getChannelData(0).set(data);
  }
  // decodeAudioData takes ownership of its input. Keep the originals for
  // the next shift and route every customer sound through the effects pool.
  if (ctx.decodeAudioData && art()?.cues) {
    for (const [name, data] of Object.entries(art().cues)) {
      ctx.decodeAudioData(data.slice(0)).then(buffer => {
        if (ctx.state !== "closed") buffers[name] = buffer;
      }).catch(() => {});
    }
  }
  const node = (type, to) => {
    const n = ctx["create" + type]();
    n.connect(to);
    return n;
  };
  // Buses meet in a gentle limiter. The soft clipper behind it is a hard
  // ceiling: no mix of cues can reach full scale.
  const clip = node("WaveShaper", ctx.destination);
  clip.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.6) * 0.96);
  const master = node("Gain", clip);
  master.gain.value = 0;
  const limiter = node("DynamicsCompressor", master);
  limiter.threshold.value = -12;
  limiter.knee.value = 10;
  limiter.ratio.value = 6;
  limiter.attack.value = 0.004;
  limiter.release.value = 0.14;
  const mix = createAudioMix(ctx, limiter, options);
  const effects = node("Gain", mix.sfx),
    tone = node("BiquadFilter", mix.music),
    music = node("Gain", tone);
  tone.type = "lowpass";
  tone.Q.value = 0.4;
  tone.frequency.value = 5200;
  music.gain.value = MUSIC;
  effects.gain.value = 0.62;
  if (!low) {
    // A small wooden room. Impulses must match the context's own rate.
    const size = Math.round(ctx.sampleRate * 0.6),
      impulse = ctx.createBuffer(2, size, ctx.sampleRate);
    let s = 1234567;
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      let v = 0;
      for (let i = 0; i < size; i++) {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        v += 0.45 * (s / 2147483648 - 1 - v);
        data[i] = v * (1 - i / size) ** 3.2 * Math.min(1, i / 90);
      }
    }
    const send = (bus, output, amount) => {
      const room = node("Convolver", output);
      room.buffer = impulse;
      const g = node("Gain", room);
      g.gain.value = amount;
      bus.connect(g);
    };
    send(tone, mix.music, 0.2);
    send(effects, mix.sfx, 0.13);
  }

  // Gain and pan nodes are reused. Only the one-shot source node is new.
  const pools = new Map([music, effects].map((bus) => [bus, []]));
  function voice(bus, time, until) {
    const pool = pools.get(bus);
    for (const v of pool)
      if (v.free <= time) {
        v.free = until;
        return v;
      }
    if (pool.length >= (bus === music ? 40 : 24)) return null;
    const v = { free: until, src: null, pan: ctx.createStereoPanner ? node("StereoPanner", bus) : null, gain: null };
    v.gain = node("Gain", v.pan ?? bus);
    pool.push(v);
    return v;
  }
  function play(bus, name, rate, loudness, pan, time) {
    const buffer = buffers[name];
    const v = voice(bus, time, time + buffer.duration / rate + 0.01);
    if (!v) return;
    const src = (v.src = ctx.createBufferSource());
    src.buffer = buffer;
    src.playbackRate.value = rate;
    v.gain.gain.setValueAtTime(loudness, time);
    v.pan?.pan.setValueAtTime(pan, time);
    src.connect(v.gain);
    src.onended = () => src.disconnect();
    src.start(time);
  }
  const tune = (name, midi, loudness, time) =>
    play(music, name, midi ? 2 ** ((midi - samples()[name].midi) / 12) : 1, loudness * trim[name], place[name] ?? 0, time);
  const sequencer = createSequencer(scores[song], tune);

  // Two continuous beds follow the pans. They start on first use.
  const beds = {};
  function bed(name, loudness) {
    let b = beds[name];
    if (!b) {
      if (!loudness) return;
      const gain = node("Gain", effects),
        src = ctx.createBufferSource();
      gain.gain.value = 0;
      src.buffer = buffers[name];
      src.loop = true;
      src.connect(gain);
      src.start();
      b = beds[name] = { gain, src, loudness: 0 };
    }
    if (b.loudness === loudness) return;
    b.loudness = loudness;
    b.gain.gain.setTargetAtTime(loudness, ctx.currentTime, loudness ? 0.05 : 0.09);
  }

  let count = 0;
  /** One simulation event, now or `delay` seconds from now. */
  function cue(e, delay = 0) {
    const t = ctx.currentTime + 0.004 + delay,
      pan = Math.max(-0.6, Math.min(0.6, (e.x || 0) / 8));
    const hit = (name, loudness, rate = 1, later = 0, at = pan) => play(effects, name, rate, loudness, at, t + later);
    const ring = (key, loudness, later, name = "bell") =>
      play(effects, name, 2 ** ((note(key) - samples()[name].midi) / 12), loudness, pan * 0.5, t + later);
    // A short cycle of pitches stops repeated cues from machine-gunning.
    const vary = 1 + (((++count * 5) % 7) - 3) * 0.022;
    const land = FLIGHT;
    switch (e.kind) {
      case "chop":
        return hit("chop", 0.62, vary);
      case "sizzle":
        return e.at === "pot" ? hit("bubble", 0.2, vary * (1 + (count % 3) * 0.16)) : hit("sear", 0.2, vary);
      case "pick":
        return hit("pick", 0.32, vary);
      case "plate":
        return e.to === "shelf" || e.to === "belt" ? hit("drop", 0.34, vary) : hit("plate", 0.4, vary);
      case "swap":
        hit("drop", 0.28);
        return hit("pick", 0.3, 1.1, 0.075);
      case "toss":
        hit("whoosh", 0.4, 1.12);
        if (e.to === undefined) return hit(e.at === "a" || e.at === "b" ? "plate" : "drop", 0.36, 1, land, Math.max(-0.6, Math.min(0.6, e.tx / 8)));
        return hit("catch", 0.46, 1, land, Math.max(-0.6, Math.min(0.6, e.tx / 8)));
      case "dash":
        return hit("dash", 0.42, vary);
      case "miss":
        return hit("miss", 0.3);
      case "done":
        ring("G6", 0.2, 0);
        return ring("C7", 0.24, 0.075);
      case "arrival":
        return hit(buffers.door ? "door" : "bell", 0.24, vary);
      case "order":
        return hit("page", 0.11, vary);
      case "serve":
        hit(buffers.joy ? "joy" : "shimmer", 0.25, vary, 0.34);
        ring("C6", 0.36, 0);
        ring("E6", 0.26, 0.055);
        ring("G6", 0.26, 0.11);
        if (e.fresh) ring("C7", 0.2, 0.18);
        if (e.vip !== undefined) hit("coin", 0.2, vary, 0.16);
        if (e.chained) ring("G5", 0.24, 0.2, "marimba"), ring("C6", 0.24, 0.27, "marimba");
        // Three shells for the critic: a whistle, a boom, then the sparks.
        if (e.critic)
          for (const i of [0, 1, 2]) {
            const at = SHELL * i;
            hit("whoosh", 0.2, 1.5 + i * 0.12, at);
            hit("taiko", 0.34, 0.86 + i * 0.1, at + 0.2);
            hit("shimmer", 0.17, 1.16 + i * 0.1, at + 0.24);
          }
        return hit("plate", 0.26, 0.92);
      case "plant":
        hit("soil", 0.4, vary);
        return hit("pick", 0.18, 0.8, 0.07);
      case "seed":
        return hit("pick", 0.26, 1 + (e.crop ?? 0) * 0.12);
      case "water":
        return hit("splash", 0.42, vary);
      case "sprout":
        return ring("E6", 0.07, 0, "marimba");
      case "ripe":
        ring("A5", 0.15, 0);
        return ring("E6", 0.15, 0.1);
      case "sway":
        return hit("soil", 0.12, 1.5);
      case "harvest":
        hit("soil", 0.22, 1.3);
        for (const [i, k] of ["F5", "A5", "C6", "F6"].entries()) ring(k, 0.26, 0.03 + i * 0.065, "marimba");
        return ring("A6", 0.15, 0.3);
      case "steam":
        return hit("puff", 0.055, vary);
      case "fry":
        return hit("sear", 0.3, vary);
      case "ding":
        ring("D6", 0.17, 0);
        return ring("A6", 0.15, 0.09);
      case "wait":
        return hit("tick", 0.16, 0.8);
      case "card":
        hit("page", 0.2);
        ring("G5", 0.17, 0.08, "marimba");
        // Each daily event signs its card with a phrase of its own.
        for (const [k, at, name] of jingles[e.daily] ?? []) ring(k, name ? 0.2 : 0.14, 0.34 + at, name);
        if (e.daily === "rush") for (const at of [0.34, 0.5, 0.66]) hit("taiko", 0.26, 1.2, at);
        return;
      case "open":
        ring("C6", 0.2, 0);
        return ring("G6", 0.17, 0.1);
      case "nav":
        return hit("tick", 0.17, 1.12);
      case "ask":
      case "deny":
        return hit("miss", 0.26);
      case "shop":
        return hit("page", 0.26, 0.9, 0.05);
      case "linked":
        return hit("coin", 0.12);
      case "closed":
        for (const [i, k] of ["C5", "E5", "G5", "C6"].entries()) ring(k, 0.3, i * 0.11, "marimba");
        for (let i = 0; i < (e.stars ?? 0); i++) ring(["G5", "B5", "D6"][i], 0.24, 0.55 + i * 0.16);
        return hit("coin", 0.32, 1, 0.5 + 0.16 * (e.stars ?? 0));
      case "fresh":
        hit("page", 0.24, 0.8);
        return hit("shimmer", 0.2, 0.9, 0.1);
      case "buy":
        hit("coin", 0.4);
        for (const [i, k] of ["C5", "G5", "C6", "E6"].entries()) ring(k, 0.26, 0.14 + i * 0.075, "marimba");
        return ring("G6", 0.2, 0.46);
      case "wing":
        // A small parade: coins, a drum, a rising chord and bells on top.
        hit("coin", 0.4);
        for (const at of [0.16, 0.46, 0.76]) hit("taiko", 0.4, 1, at);
        for (const [i, k] of ["C5", "E5", "G5", "C6", "E6", "G6"].entries()) ring(k, 0.28, 0.16 + i * 0.1, "marimba");
        for (const [i, k] of ["C6", "E6", "G6", "C7"].entries()) ring(k, 0.18, 0.78 + i * 0.05);
        return hit("shimmer", 0.24, 1, 0.5);
      case "expire":
        return hit(buffers.sigh ? "sigh" : "expire", 0.23, vary);
      case "tick":
        return hit("tick", e.last ? 0.3 : 0.2, e.last ? 1.26 : 1);
      case "fever":
        hit("shimmer", 0.32, 1, 0.1);
        for (const [i, k] of ["C6", "E6", "G6", "B6", "C7", "E7"].entries()) ring(k, 0.15, 0.14 + i * 0.058);
        return;
      case "five":
        // Two palms, then a warm little chord that climbs.
        hit("catch", 0.5, 1.36, 0.16);
        hit("chop", 0.2, 1.5, 0.165);
        for (const [i, k] of ["C5", "E5", "G5", "C6"].entries()) ring(k, 0.24, 0.18 + i * 0.06, "marimba");
        return ring("G6", 0.15, 0.42);
      case "loved":
        ring("E6", 0.13, 0.3);
        return ring("B6", 0.14, 0.39);
      case "tip":
        hit("coin", e.points ? 0.26 : 0.1, 1.08);
        ring("A5", 0.13, 0.05, "marimba");
        return ring("E6", 0.15, 0.13);
      case "star":
        for (const [i, k] of ["G5", "D6", "G6", "B6"].entries()) ring(k, 0.24, 0.24 + i * 0.09);
        return;
      case "finish":
        return fanfare(Math.min(3, e.stars), t);
    }
  }
  function fanfare(stars, t) {
    const strike = (name, key, loudness, later) =>
      play(effects, name, key ? 2 ** ((note(key) - samples()[name].midi) / 12) : 1, loudness, place[name] ?? 0, t + later);
    if (!stars) {
      // A kind "nice try": the cadence still lands on the home chord.
      for (const [i, k] of ["E5", "D5", "G4"].entries()) strike("marimba", k, 0.4, i * 0.21);
      for (const k of ["C4", "G4", "C5"]) strike("marimba", k, 0.3, 0.72);
      return strike("bass", "C3", 0.42, 0.72);
    }
    for (const [i, k] of ["G4", "C5", "E5", "G5", "E5", "G5"].entries()) strike("marimba", k, 0.4, [0, 0.12, 0.24, 0.36, 0.58, 0.7][i]);
    for (const at of [0, 0.36, 0.58, 0.7]) strike("taiko", "", 0.34, at);
    for (const k of ["C5", "E5", "G5", "C6"]) strike("marimba", k, 0.27, 0.94);
    strike("bass", "C3", 0.42, 0.94);
    strike("taiko", "", 0.46, 0.94);
    strike("flute", "C6", 0.2, 0.94);
    // One rising bell figure per star.
    for (let i = 0; i < stars; i++)
      for (const [j, k] of ["C6", "G6", "C7"].entries()) strike("bell", k, 0.17, 1.12 + i * 0.3 + j * 0.07);
  }
  function hush() {
    const now = ctx.currentTime;
    for (const pool of pools.values())
      for (const v of pool) {
        if (v.free <= now) continue;
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setTargetAtTime(0, now, 0.012);
        v.src.stop(now + 0.07);
        v.free = now + 0.08;
      }
    for (const name of Object.keys(beds)) bed(name, 0);
  }
  let bright = false;
  function fever(on) {
    if (on === bright) return;
    bright = on;
    tone.frequency.setTargetAtTime(on ? 11000 : 5200, ctx.currentTime, 0.18);
    music.gain.setTargetAtTime(on ? MUSIC * 1.12 : MUSIC, ctx.currentTime, 0.12);
  }
  return { ctx, master, music, mix, sequencer, cue, bed, hush, fever };
}

const jingles = {
  // Slow festival bells, a skipping garden tune, a trot and a small fanfare.
  lantern: [["A5", 0], ["E6", 0.2], ["D6", 0.4], ["A6", 0.66]],
  bloom: [["C6", 0, "marimba"], ["E6", 0.09, "marimba"], ["G6", 0.18, "marimba"], ["E6", 0.3, "marimba"], ["C7", 0.42]],
  rush: [["G5", 0, "marimba"], ["G5", 0.08, "marimba"], ["C6", 0.16, "marimba"], ["G5", 0.24, "marimba"], ["E6", 0.32, "marimba"]],
  critic: [["C6", 0], ["C6", 0.12], ["G6", 0.24], ["E6", 0.42], ["C7", 0.54]],
};
const fallback = { arrival: "chime", pick: "coin", plate: "land", serve: "chime", fever: "win", dash: "boost", expire: "hit", harvest: "chime", five: "chime", tip: "coin", buy: "coin", wing: "win" };
const LEVEL = 0.86;
/**
 * Owns the context. Sound exists only while a shift is being drawn in play
 * mode with the shell's sound switch on. The arcade stops drawing a paused
 * game without telling it, so a light timer watches for that while audible.
 */
export function createAudio(audible, sound, { tune = 0, low = false, view, options } = {}) {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const allowed = () => audible?.() !== false;
  const events = ["pointerup", "touchend", "keydown"];
  let engine,
    on = false,
    closed = false,
    watch = 0,
    beat = 0,
    tail = 0;
  const urgent = [0, 0, 0],
    tick = { kind: "tick", x: 0, last: false };

  // Render the samples while the start screen is up, not on the first frame.
  if (Context) setTimeout(() => closed || samples(), 0).unref?.();

  const running = () => engine?.ctx.state === "running";
  function resume() {
    if (on && !closed && !running()) engine.ctx.resume()?.catch?.(() => {});
  }
  function start() {
    if (on || closed || !Context) return on;
    try {
      if (!engine) {
        engine = createEngine(new Context(), { tune, low, options });
        // Browsers may hold a context until the next touch or key.
        for (const type of events) globalThis.addEventListener?.(type, resume, { passive: true });
      }
    } catch {
      closed = true;
      return false;
    }
    on = true;
    const { master, ctx } = engine;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(LEVEL, ctx.currentTime, 0.02);
    resume();
    watch = setInterval(check, 60);
    watch.unref?.();
    return true;
  }
  function stop() {
    if (!on) return;
    on = false;
    clearInterval(watch);
    const { master, ctx } = engine;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.014);
    // Freeze the clock after the fade. Queued notes resume in time.
    setTimeout(() => {
      if (!on && !closed) ctx.suspend()?.catch?.(() => {});
    }, 90).unref?.();
  }
  function check() {
    const mode = view?.closest?.(".stage")?.dataset?.mode;
    const live = tail ? engine.ctx.currentTime < tail : performance.now() - beat < 500 && (!mode || mode === "play");
    if (!live || !allowed() || globalThis.document?.hidden) stop();
  }

  /** Called once per rendered frame with the events since the last one. */
  function frame(mode, state, queue) {
    const over = state.finished && !tail && queue.some((e) => e.kind === "finish");
    if ((mode !== "play" && !over) || !allowed() || closed) {
      if (!tail || !allowed()) stop();
      return;
    }
    beat = performance.now();
    if (!Context) {
      for (const e of queue) if (fallback[e.kind]) sound?.(fallback[e.kind]);
      return;
    }
    if (!start()) return;
    if (!running()) return;
    const { ctx, sequencer } = engine;
    if (over) {
      engine.hush();
      for (const e of queue) if (e.kind === "finish" || e.kind === "serve") engine.cue(e, e.kind === "finish" ? 0.16 : 0);
      tail = ctx.currentTime + 3.2;
      return;
    }
    for (const e of queue) engine.cue(e);
    warn(state);
    let fry = false,
      boil = false;
    for (const p of state.chefs) {
      fry ||= p.task === "wok";
      boil ||= p.task === "pot" || p.task === "brew";
    }
    if (state.phase === "play") for (const s of state.stations) if (s.slots) fry ||= s.slots.some((k) => k && !k.done);
    engine.bed("sizzle", fry ? 0.2 : 0);
    engine.bed("simmer", boil ? 0.24 : 0);
    engine.fever(state.fever > 0 && (!state.camp || state.phase === "play"));
    sequencer.fill(ctx.currentTime, ctx.currentTime + LOOKAHEAD, state.fever > 0 && state.mode !== "cozy", remaining(state) < 1200);
  }
  // Ticks on the clock, if anyone is watching one.
  const remaining = (state) => (!state.camp ? state.total - state.frame : state.mode === "story" && state.phase === "play" ? DAY - state.dayTick : Infinity);
  // One tick a second for the last ten seconds of a ticket or the shift.
  function warn(state) {
    let due = false;
    tick.last = false;
    for (let i = 0; i < 3; i++) {
      const calm = state.camp && (state.mode === "cozy" || state.phase !== "play");
      const left = calm ? Infinity : i < 2 ? state.orders[i].ticks : remaining(state);
      const second = left < 600 ? Math.ceil(left / 60) : 0;
      if (second && second !== urgent[i]) {
        due = true;
        tick.last ||= second <= 3;
      }
      urgent[i] = second;
    }
    if (due) engine.cue(tick);
  }
  function reset() {
    tail = 0;
    urgent.fill(0);
    if (!engine) return;
    engine.hush();
    engine.fever(false);
    engine.sequencer.rewind();
    stop();
  }
  function dispose() {
    if (closed) return;
    const sounding = on && running();
    if (engine) {
      engine.mix.dispose();
      engine.hush();
      stop();
      for (const type of events) globalThis.removeEventListener?.(type, resume);
    }
    closed = true;
    const close = () => engine?.ctx.close()?.catch?.(() => {});
    if (sounding) setTimeout(close, 90);
    else close();
  }
  return { frame, reset, dispose };
}
