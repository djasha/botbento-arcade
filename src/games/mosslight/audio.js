import { createAudioMix } from "../../audio-mix.js";
// All of Mosslight's sound, made on the spot with Web Audio: a harp that knows
// the chord, soft pads, water and wind, and small voices for everything you
// touch. Pip's sounds are plucked and warm, Lumi's are round and wet; the
// Harmony Link is both at once. Silent and harmless in Node.
const { min, max, pow, random, PI } = Math;
const hz = note => 440 * pow(2, (note - 69) / 12);

// Four bars per mood. Each bar: a pad chord and the harp's notes for it.
const SONGS = {
  grove: { step: .27, bars: [[50, 57, 66], [47, 54, 62], [43, 55, 59], [45, 57, 61]], scale: [62, 64, 66, 69, 71, 74, 76, 78, 81], harp: .56, noise: [420, .7, .05], lift: 0 },
  aqueduct: { step: .2, bars: [[43, 55, 59], [48, 55, 64], [41, 53, 60], [43, 50, 62]], scale: [67, 69, 71, 74, 76, 79, 81, 83, 86], harp: .66, noise: [780, .5, .085], lift: 0 },
  sanctuary: { step: .34, bars: [[51, 58, 67], [48, 55, 63], [44, 56, 60], [46, 53, 62]], scale: [63, 65, 67, 70, 72, 75, 77, 79, 82], harp: .5, noise: [310, .9, .06], lift: 12 },
};
const LULLABY = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4];

export function createAudio({ audible = () => false, canvas, options } = {}) {
  let ctx = null, master, mix, effects, score, music, bed, bedTone, link = null, next = 0, step = 0, mood = "", voices = 0, flies = 0, flyAt = 0, loud = -1, clock = 0, dead = false;

  const shell = canvas?.closest?.("[data-mode]");
  const doc = canvas?.ownerDocument;
  let suspendTimer, lastMix = -1, playing = false, musicLevel = .8;
  function resume() {
    if (ctx?.state === "suspended" || ctx?.state === "interrupted") ctx.resume()?.catch?.(() => {});
  }
  function unlock() {
    if (dead || !audible() || doc?.hidden || !(shell ? shell.dataset.mode === "play" : playing)) return;
    if (ctx || boot()) resume();
  }
  function mute() {
    if (!ctx || loud === 0) return;
    loud = 0;
    const t = ctx.currentTime, level = master.gain.value;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(level, t);
    master.gain.linearRampToValueAtTime(0, t + .018);
    suspendTimer = setTimeout(() => {
      if (ctx && !loud && ctx.state === "running") ctx.suspend()?.catch?.(() => {});
    }, 30);
  }
  // The shell stops requestAnimationFrame while paused. Its mode change
  // must silence the context even if render("paused") is never called.
  function sync() {
    if (doc?.hidden || (shell && shell.dataset.mode !== "play") || !audible()) mute();
    else unlock();
  }
  const observer = shell && typeof MutationObserver !== "undefined" ? new MutationObserver(sync) : null;
  observer?.observe(shell, { attributes: true, attributeFilter: ["data-mode"] });
  doc?.addEventListener("visibilitychange", sync);
  doc?.addEventListener("keydown", unlock);
  doc?.addEventListener("click", sync);

  function boot() {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context || dead) return false;
    try { ctx = new Context({ latencyHint: "interactive" }); } catch { dead = true; return false; }
    const squeeze = ctx.createDynamicsCompressor(); squeeze.threshold.value = -16; squeeze.ratio.value = 5; squeeze.connect(gain(.78, ctx.destination));
    master = gain(0, squeeze);
    mix = createAudioMix(ctx, master, options);
    // Keep the tails of plucks and bells on the channel that played them.
    const impulse = room();
    function channel(dry) {
      const wet = ctx.createConvolver();
      wet.buffer = impulse;
      wet.connect(gain(.5, dry));
      return { dry, wet };
    }
    effects = channel(mix.sfx);
    score = channel(mix.music);
    music = gain(.8, score.dry); music.connect(score.wet);
    // A bed of filtered noise: brook, channel or high wind.
    const src = ctx.createBufferSource(); src.buffer = noise = hiss(); src.loop = true; bedTone = ctx.createBiquadFilter(); bedTone.type = "bandpass"; bed = gain(0, effects.dry); src.connect(bedTone).connect(bed); src.start();
    // Two sung notes and their third, opened by the Harmony Link.
    link = { out: gain(0, music), osc: [] };
    for (const [i, type] of ["triangle", "sine", "sine", "triangle"].entries()) { const o = ctx.createOscillator(), v = ctx.createOscillator(), d = gain(3.5), g = gain(i === 3 ? .05 : .13, link.out); o.type = type; v.frequency.value = 4.6 + i * .37; v.connect(d).connect(o.detune); o.connect(g); o.start(); v.start(); link.osc.push(o); }
    next = ctx.currentTime + .1;
    return true;
  }
  let noise = null;
  function gain(value, to) { const g = ctx.createGain(); g.gain.value = value; if (to) g.connect(to); return g; }
  function hiss() { const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = b.getChannelData(0); let a = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = random() * 2 - 1; a = a * .985 + w * .11; c = c * .8 + w * .2; d[i] = a * .7 + c * .5; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[d.length - 4000 + i] * (1 - i / 4000); return b; }
  function room() { const n = ctx.sampleRate * 2.2 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { low += (random() * 2 - 1 - low) * (.55 - .4 * i / n); d[i] = low * pow(1 - i / n, 3.2) * .6; } } return b; }

  /** One note with an envelope. to: pitch it slides to. */
  function tone(freq, { at = 0, long = .5, loud: v = .12, type = "sine", to, attack = .006, echo = .5, slide = long, pan = 0, channel = effects } = {}) {
    if (voices >= 46) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner?.();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + slide);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + long);
    let end = g; if (p) { p.pan.value = pan; g.connect(p); end = p; }
    o.connect(g); end.connect(channel.dry); if (echo) { const e = gain(echo); end.connect(e); e.connect(channel.wet); o.addEventListener("ended", () => e.disconnect()); }
    voices++; o.addEventListener("ended", () => { voices--; g.disconnect(); p?.disconnect(); });
    o.start(t); o.stop(t + attack + long + .03);
  }
  function puff({ at = 0, long = .25, loud: v = .12, from = 900, to = 300, q = .8, type = "bandpass", echo = .3, attack = .01, channel = effects } = {}) {
    if (voices >= 46) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + long);
    s.connect(f).connect(g); g.connect(channel.dry); const e = gain(echo); g.connect(e); e.connect(channel.wet);
    voices++; s.addEventListener("ended", () => { voices--; g.disconnect(); e.disconnect(); });
    s.start(t, random() * 2); s.stop(t + attack + long + .03);
  }
  const pluck = (note, v = .1, at = 0, pan = 0, channel = effects) => { const f = hz(note); tone(f, { at, loud: v, long: 1.5, type: "triangle", pan, channel }); tone(f * 2.003, { at, loud: v * .32, long: .6, pan, channel }); tone(f * 4.01, { at, loud: v * .1, long: .2, echo: 0, pan, channel }); };
  const drop = (note, v = .1, at = 0, pan = 0) => { const f = hz(note); tone(f * .8, { at, to: f, slide: .06, loud: v, long: .9, attack: .012, pan }); tone(f * 2, { at: at + .02, loud: v * .25, long: 1.3, pan }); };
  const bell = (note, v = .08, at = 0, pan = 0, channel = effects) => { const f = hz(note); tone(f, { at, loud: v, long: 2.4, pan, channel }); tone(f * 2.76, { at, loud: v * .4, long: 1.1, pan, channel }); tone(f * 5.4, { at, loud: v * .16, long: .35, pan, channel }); };
  const voice = hero => hero ? drop : pluck;

  function pad(chord, long, lift) {
    for (const [i, n] of chord.entries()) {
      const t = ctx.currentTime + .05, o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = gain(0, music);
      o.type = "triangle"; o2.type = "sawtooth"; o.frequency.value = hz(n + (i ? lift : 0)); o2.frequency.value = hz(n + (i ? lift : 0)) * 1.004; f.type = "lowpass"; f.frequency.value = 520 + i * 160;
      const soft = gain(.22); o2.connect(soft).connect(f); o.connect(f).connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(i ? .035 : .055, t + long * .35); g.gain.linearRampToValueAtTime(0, t + long * 1.25);
      o.start(t); o2.start(t); o.stop(t + long * 1.3); o2.stop(t + long * 1.3); o.addEventListener("ended", () => { g.disconnect(); f.disconnect(); });
    }
  }
  function compose(sim) {
    const song = SONGS[mood], bar = 16, now = ctx.currentTime, joy = sim.phase !== "play";
    if (next < now) next = now + .05;
    while (next < now + .16) {
      const k = step % bar, chord = song.bars[(step / bar | 0) % 4], at = next - now;
      if (!k) { pad(chord, song.step * bar, song.lift); for (const [i, o] of link.osc.entries()) o.frequency.setTargetAtTime(hz([chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[1] + 24][i]), now, .15); }
      const busy = song.harp + min(.2, sim.beat * .04) + (joy ? .25 : 0), strong = k % 4 === 0;
      if (random() < (strong ? busy + .25 : busy * (k % 2 ? .45 : .8))) { const n = chord[(k / 2 | 0) % 3] + 12 * (1 + (k >> 2) % 2 + (song.lift ? 1 : 0)); pluck(random() < .3 ? song.scale[random() * song.scale.length | 0] : n, strong ? .062 : .04, at, (random() - .5) * .8, score); }
      // The lullaby grows under the last chapter as the giant's dreams return.
      if (mood === "sanctuary" && sim.beat > 2 && k % 4 === 0) bell(song.scale[LULLABY[(step >> 2) % LULLABY.length]] + 12, joy ? .05 : .026, at, 0, score);
      if (mood === "aqueduct" && sim.dev?.works?.on && k % 2 === 0) puff({ at, long: .03, loud: k % 4 ? .03 : .05, from: k % 4 ? 3200 : 2100, to: 1800, q: 6, echo: .15, channel: score });
      next += song.step * (k % 2 ? .96 : 1.04); step++;
    }
    if (now >= clock) {
      clock = now + 2.5 + random() * 5;
      if (mood === "grove") { const f = 2300 + random() * 1400, pan = random() * 1.6 - .8; for (let i = 0, n = 2 + random() * 3 | 0; i < n; i++) tone(f * (1 + i * .04), { at: i * .13, to: f * (1.25 + random() * .2), slide: .07, long: .09, loud: .013, pan, echo: 1 }); }
      if (mood === "sanctuary") for (let i = 0; i < 4; i++) bell(SONGS.sanctuary.scale[random() * 9 | 0] + 12, .012, i * (.1 + random() * .2), random() * 1.4 - .7, score);
    }
  }

  const sounds = {
    hop: e => { const v = voice(e.hero); v(e.hero ? 72 : 69, .07); tone(hz(e.hero ? 60 : 57), { to: hz(e.hero ? 74 : 71), slide: .1, long: .13, loud: .06, echo: .1 }); },
    flutter: e => { for (let i = 0; i < 4; i++) voice(e.hero)((e.hero ? 76 : 74) + i * 2, .035, i * .045); puff({ long: .22, loud: .07, from: 1200, to: 2600 }); },
    land: e => { puff({ long: .09, loud: .05 + e.force * .16, from: 420, to: 130, type: "lowpass" }); tone(92, { to: 48, long: .1, loud: .08 + e.force * .16, echo: 0 }); },
    ledge: () => puff({ long: .1, loud: .06, from: 700, to: 300 }),
    launch: () => { tone(120, { to: 940, slide: .42, long: .5, loud: .13, type: "triangle" }); puff({ long: .6, loud: .13, from: 300, to: 2400 }); [67, 71, 74, 79].forEach((n, i) => pluck(n, .06, .08 + i * .05)); },
    // Off a friend's head: up the harp, and a step higher for every bounce in a row.
    spring: e => { const s = SONGS[mood].scale, k = min(e.combo - 1, 4); [0, 2, 4, 5, 7].forEach((n, i) => pluck(s[min(8, n + (k >> 1))] + (n + (k >> 1) > 8 ? 12 : 0) + (k % 2 ? 12 : 0), .075, i * .04, (i - 2) * .12)); bell(s[7] + 12, .035, .2); tone(210, { to: 560, slide: .13, long: .16, loud: .08, type: "triangle", echo: .2 }); },
    relic: e => { const s = SONGS[mood].scale; [0, 2, 4, 7].forEach((n, i) => { pluck(s[n], .085, i * .09); bell(s[n] + 12, .05, i * .09 + .05); }); if (e.count > 2) [4, 5, 7, 8].forEach((n, i) => bell(s[n] + 12, .05, .5 + i * .1)); },
    ping: e => { const s = SONGS[mood].scale; voice(e.hero)(s[4], .05); voice(e.hero)(s[7], .055, .16); bell(s[7] + 12, .018, .18); },
    cast: e => { const n = e.hero ? [74, 78, 81] : [62, 66, 69]; n.forEach((k, i) => voice(e.hero)(k, .05, i * .06)); puff({ long: .5, loud: .045, from: e.hero ? 900 : 500, to: e.hero ? 2600 : 1500 }); },
    turn: () => { bell(86, .05); bell(93, .03, .06); puff({ long: .12, loud: .06, from: 600, to: 400 }); },
    light: e => { const base = e.type === "tide" ? 74 : 69, play = e.type === "tide" ? drop : pluck; [0, 4, 7, 12, 16].forEach((n, i) => play(base + n, .085, i * .07)); bell(base + 19, .05, .36); },
    fade: () => { pluck(66, .05); pluck(61, .05, .14); },
    link: () => { [62, 69, 74, 78, 81].forEach((n, i) => (i % 2 ? drop : pluck)(n, .07, i * .05)); bell(90, .035, .3); },
    plate: () => { puff({ long: .16, loud: .2, from: 300, to: 90, type: "lowpass" }); tone(74, { to: 52, long: .16, loud: .2, echo: .2 }); bell(69, .035, .05); },
    splash: e => { if (e.water) { puff({ long: .55, loud: .26, from: 1900, to: 380 }); puff({ at: .12, long: .6, loud: .1, from: 700, to: 1600 }); } else puff({ long: .8, loud: .12, from: 1400, to: 240 }); },
    bubble: e => { for (let i = 0; i < 4; i++) tone(320 + i * 130, { at: i * .06, to: 640 + i * 190, slide: .08, long: .1, loud: .06 }); voice(e.hero)(78, .06, .26); },
    bump: () => { tone(180, { to: 90, long: .22, loud: .16, type: "triangle" }); puff({ long: .2, loud: .14, from: 600, to: 200 }); },
    snore: () => { puff({ long: 1.5, loud: .2, from: 130, to: 62, type: "lowpass", attack: .35 }); tone(58, { to: 41, long: 1.3, attack: .3, loud: .2, type: "triangle", echo: .3 }); },
    firefly: () => { const now = ctx.currentTime; flies = now - flyAt < 1.6 ? min(flies + 1, 8) : 0; flyAt = now; const n = SONGS[mood].scale[flies] + 12; bell(n, .055); bell(n + 7, .025, .06); },
    memory: () => LULLABY.slice(0, 7).forEach((k, i) => bell(SONGS[mood].scale[k] + 12, .055, i * .19)),
    beat: () => { const s = SONGS[mood].scale; [0, 2, 4, 5, 8].forEach((k, i) => { pluck(s[k], .08, i * .085); if (i > 1) bell(s[k] + 12, .035, i * .085 + .04); }); },
    chapterEnd: () => { const s = SONGS[mood].scale; for (let i = 0; i < 14; i++) (i % 2 ? drop : pluck)(s[i % 9] + (i > 8 ? 12 : 0), .075, i * .075); [0, 2, 4, 7].forEach(k => bell(s[k] + 12, .06, 1.15)); },
    swap: e => { voice(e.hero)(69, .08); voice(e.hero)(76, .08, .08); },
  };

  return {
    /** True while this synth is what the player hears. */
    get live() { return Boolean(ctx) && ctx.state === "running" && loud > 0; },
    event(e) { if (this.live && mood && audible()) sounds[e.kind]?.(e); },
    mute,
    frame({ state, sim }) {
      playing = state === "play";
      if (dead || !playing || doc?.hidden || !audible()) { mute(); return; }
      if (!ctx && !boot()) return;
      if (loud <= 0) {
        clearTimeout(suspendTimer);
        loud = .8;
        resume();
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(loud, ctx.currentTime, .04);
      }
      if (ctx.state !== "running") return;
      if (mood !== sim.def.mood) {
        mood = sim.def.mood; step = 0; lastMix = -1; next = ctx.currentTime + .05;
        const [f, q] = SONGS[mood].noise;
        bedTone.frequency.setTargetAtTime(f, ctx.currentTime, .6); bedTone.Q.value = q;
      }
      // The scheduler looks ahead 160 ms. Limit automation to 30 Hz even
      // on a 120 Hz display, using the audio clock for all timing.
      if (ctx.currentTime - lastMix < 1 / 30) return;
      lastMix = ctx.currentTime;
      const target = mood === "sanctuary" && sim.dev.awake.on ? 1 : .8;
      if (target !== musicLevel) {
        musicLevel = target;
        music.gain.setTargetAtTime(target, lastMix, .5);
      }
      const t = ctx.currentTime, song = SONGS[mood], flood = mood === "aqueduct" && sim.byId?.sluice?.t > .5 ? 2.2 : mood === "aqueduct" && sim.dev?.works?.on ? 1.35 : 1;
      bed.gain.setTargetAtTime(song.noise[2] * flood * (.8 + .2 * Math.sin(t * .4) * Math.sin(t * .23 + 1)), t, .3);
      if (mood === "sanctuary") bedTone.frequency.setTargetAtTime(310 + 170 * Math.sin(t * .31 * PI), t, .4);
      link.out.gain.setTargetAtTime(.62 * max(0, sim.link.v) * (sim.dev?.awake?.v > 0 ? 1.4 : 1), t, .08);
      compose(sim);
    },
    dispose() {
      if (dead) return;
      dead = true;
      mix?.dispose();
      observer?.disconnect();
      doc?.removeEventListener("visibilitychange", sync);
      doc?.removeEventListener("keydown", unlock);
      doc?.removeEventListener("click", sync);
      mute(); clearTimeout(suspendTimer);
      const c = ctx; ctx = null;
      if (c) setTimeout(() => c.close()?.catch?.(() => {}), 35);
    },
  };
}
