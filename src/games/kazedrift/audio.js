import { createAudioMix } from "../../audio-mix.js";

// Urethane on wet asphalt: a rolling hum, tyre hiss through water, a slide that
// screeches, the wind, and a soft set of chords. All synthesised, nothing loaded.
const chords = {
  aozora: [[293.66, 440, 554.37, 659.25], [246.94, 369.99, 493.88, 587.33], [196, 392, 493.88, 587.33], [220, 329.63, 440, 554.37]],
  yugure: [[220, 329.63, 415.3, 523.25], [174.61, 349.23, 440, 523.25], [261.63, 392, 493.88, 587.33], [196, 293.66, 392, 493.88]],
  shiozaki: [[146.83, 293.66, 349.23, 440], [174.61, 261.63, 349.23, 440], [130.81, 261.63, 329.63, 392], [164.81, 246.94, 329.63, 392]],
};
const BAR = 3.2;

function voice(ctx, output, pan, noise) {
  const ear = ctx.createStereoPanner();
  ear.pan.value = pan;
  ear.connect(output);
  const layer = (type, frequency, q) => {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = noise; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0;
    source.connect(filter); filter.connect(gain); gain.connect(ear); source.start(0, Math.random() * 0.9);
    return { source, filter, gain: gain.gain, frequency: filter.frequency };
  };
  const roll = layer("lowpass", 260, 1.4), hiss = layer("highpass", 3600, 0.4), wind = layer("bandpass", 620, 0.7), skid = layer("bandpass", 1500, 5);
  // The screech is two detuned reeds behind the noise.
  const reed = ctx.createOscillator(), reed2 = ctx.createOscillator(), cry = ctx.createGain(), soft = ctx.createBiquadFilter();
  reed.type = reed2.type = "sawtooth"; reed.frequency.value = 610; reed2.frequency.value = 668; cry.gain.value = 0; soft.type = "bandpass"; soft.frequency.value = 1900; soft.Q.value = 2;
  reed.connect(soft); reed2.connect(soft); soft.connect(cry); cry.connect(ear); reed.start(); reed2.start();
  let wet = 0;
  const set = (param, value, ease = 0.05) => param.setTargetAtTime(value, ctx.currentTime, ease);
  function burst(level, from, to, length) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), now = ctx.currentTime;
    source.buffer = noise; filter.type = "bandpass"; filter.Q.value = 0.8; filter.frequency.setValueAtTime(from, now); filter.frequency.exponentialRampToValueAtTime(to, now + length);
    gain.gain.setValueAtTime(level, now); gain.gain.exponentialRampToValueAtTime(0.0008, now + length);
    source.connect(filter); filter.connect(gain); gain.connect(ear); source.start(now, Math.random() * 0.6, length); source.onended = () => gain.disconnect();
  }
  return {
    update(c, water) {
      const pace = Math.min(1.1, c.v / 29), ground = c.air > 0 ? 0 : 1, done = c.finishAt ? 0.4 : 1;
      set(roll.frequency, 130 + pace * 420); set(roll.gain, ground * done * (0.05 + pace * 0.24) * (1 - water * 0.4));
      set(hiss.gain, ground * done * water * (0.03 + pace * 0.15)); set(hiss.frequency, 2600 + pace * 2200);
      set(wind.gain, pace * pace * 0.17 + (c.wind > 0 ? 0.1 : 0)); set(wind.frequency, 380 + pace * 760 + (c.wind > 0 ? 420 : 0));
      const s = ground * c.slide * Math.min(1, c.v / 15);
      set(skid.gain, s * (0.16 - water * 0.07), 0.03); set(skid.frequency, 1200 + c.charge * 620);
      set(cry.gain, s * (1 - water * 0.75) * 0.045, 0.04); set(reed.frequency, 560 + c.charge * 150 + c.v * 4); set(reed2.frequency, 622 + c.charge * 160 + c.v * 4);
      if (water > 0.25 && wet <= 0.25 && ground && c.v > 5) burst(0.16 + pace * 0.24, 2600, 700, 0.34);
      wet = ground ? water : 0;
    },
    stop() { for (const l of [roll, hiss, wind, skid]) l.source.stop(); reed.stop(); reed2.stop(); ear.disconnect(); },
  };
}

export function createAudio(options, split, stageId) {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let ctx, bus, mix, voices, band, lastTick, bar = 0, nextBar = 0, off = !Audio || typeof options.audible !== "function" || options.mode === "botvbot";
  function open() {
    ctx = options.getAudioContext ? options.getAudioContext() : new Audio();
    if (!ctx) return;
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(ctx.destination);
    mix = createAudioMix(ctx, bus, options);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    voices = (split ? [-0.5, 0.5] : [0]).map(pan => voice(ctx, mix.sfx, pan, noise));
    band = ctx.createGain();
    band.gain.value = 0.55;
    band.connect(mix.music);
  }
  function note(hz, at, length, level, type) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = hz; f.type = "lowpass"; f.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(level, at + (type === "sine" ? 0.5 : 0.02)); g.gain.exponentialRampToValueAtTime(0.0005, at + length);
    o.connect(f); f.connect(g); g.connect(band); o.start(at); o.stop(at + length + 0.05); o.onended = () => g.disconnect();
  }
  function play(now) {
    // One bar ahead at a time: a held chord and a plucked figure over it.
    if (nextBar < now - 0.3) nextBar = now + 0.08;
    if (nextBar - now > 0.5) return;
    const set = chords[stageId] ?? chords.aozora, c = set[bar % set.length];
    for (const hz of c) note(hz, nextBar, BAR * 1.25, 0.034, "sine");
    note(c[0] / 2, nextBar, BAR, 0.06, "triangle");
    const figure = [0, 2, 1, 3, 2, 3, 1, 2];
    for (let i = 0; i < 8; i++) if ((i + bar) % 5) note(c[figure[i]] * 2, nextBar + (i * BAR) / 8, 0.9, 0.017, "triangle");
    bar++;
    nextBar += BAR;
  }
  function silence() {
    if (!ctx || !bus) return;
    lastTick = undefined;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
  }
  function dispose() {
    silence();
    for (const v of voices ?? []) v.stop();
    mix?.dispose();
    bus?.disconnect();
    if (!options.getAudioContext) ctx?.close().catch(() => {});
    ctx = bus = mix = voices = band = null;
  }
  return {
    frame(playing, riders, slot, tick, wetA, wetB) {
      if (off) return;
      if (!playing || !options.audible()) { silence(); return; }
      try {
        if (!ctx) open();
        if (!ctx || lastTick === tick) return;
        lastTick = tick;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const now = ctx.currentTime, level = bus.gain;
        // Fades by itself if frames stop coming.
        level.cancelScheduledValues(now);
        level.setTargetAtTime(split ? 0.62 : 0.85, now, 0.04);
        level.setTargetAtTime(0, now + 0.16, 0.03);
        voices[0].update(riders[slot], wetA);
        if (split) voices[1].update(riders[1], wetB);
        if ((options.getAudioSettings?.().music ?? 1) > 0) play(now);
      } catch { off = true; dispose(); }
    },
    dispose,
  };
}
