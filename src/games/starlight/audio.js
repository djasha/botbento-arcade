import { createAudioMix } from "../../audio-mix.js";
// Runway synth groove, sewing whirr, shutters and applause, generated with Web Audio.
// The simulation's own ticks drive the sequencer, so music, cues and pauses stay locked.
const N = (n) => 440 * 2 ** ((n - 69) / 12);
const KEYS = { "grand-atelier": 57, "shibuya-prism": 54, "riviera-terrace": 60 };
const CHORDS = [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]], RIFF = [0, 0, 7, 0, 3, 0, 10, 7], ARP = [0, 7, 12, 15, 19, 15, 12, 7];

export function createAudio(venue, audible = () => false, host = null, options) {
  let disposed = false, active = false, pending = false, main, offset = 0;
  let ctx = null, mix, out, music, crowd, crowdGain, whirr, whirrGain, noise, step = 0; const root = KEYS[venue] ?? 57;
  function wake() {
    if (ctx || typeof window === "undefined") return ctx;
    const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return null;
    try { ctx = new C(); } catch { return null; }
    const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -16; limiter.ratio.value = 5; main = ctx.createGain(); main.gain.value = 0; // Bound even simultaneous two-player bursts before the final gain.
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = new Float32Array([-1, 0, 1]);
    limiter.connect(ceiling).connect(main).connect(ctx.destination);
    mix = createAudioMix(ctx, limiter, options);
    out = mix.sfx;
    music = ctx.createGain(); music.gain.value = .5; music.connect(mix.music);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); let s = 1; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823 - 1; }
    // A room full of people: two noise bands that swell with hype.
    crowdGain = ctx.createGain(); crowdGain.gain.value = 0; crowd = loop(noise); const a = filter("bandpass", 900, .7), b = filter("bandpass", 2300, 1.2); crowd.connect(a).connect(crowdGain); crowd.connect(b).connect(crowdGain); crowdGain.connect(out);
    whirrGain = ctx.createGain(); whirrGain.gain.value = 0; whirr = ctx.createOscillator(); whirr.type = "sawtooth"; whirr.frequency.value = 92; const chop = ctx.createOscillator(), depth = ctx.createGain(), body = ctx.createGain(); chop.type = "square"; chop.frequency.value = 27; depth.gain.value = .5; body.gain.value = .5; chop.connect(depth).connect(body.gain); whirr.connect(filter("lowpass", 1500, 1)).connect(body).connect(whirrGain).connect(out); whirr.start(); chop.start(); return ctx;
  }
  const loop = (buffer) => { const n = ctx.createBufferSource(); n.buffer = buffer; n.loop = true; n.start(); return n; };
  const filter = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  function tone(f, t, len, vol, type = "sawtooth", cut = 0, bus = music, slide = 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + len); if (cut) { const c = filter("lowpass", cut, 3); c.frequency.exponentialRampToValueAtTime(Math.max(120, cut * .3), t + len); o.connect(c).connect(g); } else o.connect(g); g.connect(bus); o.start(t); o.stop(t + len + .02); }
  function hiss(t, len, vol, f, type = "highpass", bus = music, q = .8) { const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = noise; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len); n.connect(filter(type, f, q)).connect(g).connect(bus); n.start(t, (offset++ * .137) % 1.6, len + .02); }
  const kick = (t, v) => tone(150, t, .22, v, "sine", 0, music, 42), clap = (t, v) => { hiss(t, .13, v, 1500, "bandpass"); hiss(t + .012, .10, v * .7, 2100, "bandpass"); };
  /** One sixteenth note at 120 BPM: every 7.5 ticks, rounded onto the tick grid. */
  function beat(phase, hype) {
    const t = ctx.currentTime + .015, s = step % 16, bar = (step / 16 | 0) % 4, chord = CHORDS[bar], show = phase === "catwalk", calm = phase === "intro" || phase === "judging";
    if (s % 4 === 0 && (!calm || s === 0)) kick(t, show ? .95 : .62); if (!calm && s % 8 === 4) clap(t, show ? .38 : .22); if (s % 4 === 2 && !calm) hiss(t, .05, show ? .20 : .13, 8200); else if (show && s % 2) hiss(t, .025, .06, 9500);
    if (!calm && s % 2 === 0) { const n = root - 24 + chord[0] + (show ? RIFF[s / 2] : s % 8 === 6 ? 7 : 0); if (show || s % 4 === 2 || s === 0) tone(N(n), t, .20, show ? .42 : .30, "sawtooth", show ? 620 + hype * 700 : 420); }
    if (s === 0 || (show && (s === 6 || s === 12))) for (const n of chord) tone(N(root + n), t, s === 0 ? .9 : .26, .055, venue === "shibuya-prism" ? "square" : "sawtooth", show ? 2400 : 1500);
    if (show ? s % 2 === 0 : s % 4 === 2) tone(N(root + 12 + chord[0] + ARP[(s / 2 + bar) % 8 | 0]), t, .15, .05 + hype * .035, "triangle");
  }
  const chime = (base, notes, gap = .06, vol = .12) => { const t = ctx.currentTime; notes.forEach((n, i) => tone(N(base + n), t + i * gap, .5, vol, "sine", 0, out)); };
  function applause(vol, len) { const t = ctx.currentTime; for (let i = 0; i < 46; i++) { hiss(t + ((i * .61803) % 1) * len, .035, vol * (.5 + ((i * .37) % 1) * .5) * (1 - i / 80), 1100 + (i * 173) % 900, "bandpass", out, 1.3); } }
  const ignore = () => {};
  function resume() {
    if (!ctx || pending || ctx.state !== "suspended") return;
    pending = true;
    ctx.resume().catch(ignore).finally(() => {
      pending = false;
      if (!active && ctx?.state === "running") ctx.suspend().catch(ignore);
    });
  }
  function unlock() {
    if (disposed || !audible() || !wake()) return;
    resume();
  }
  function quiet() {
    if (!ctx || !active) return;
    active = false;
    main.gain.cancelScheduledValues(ctx.currentTime);
    main.gain.value = 0;
    if (ctx.state === "running") ctx.suspend().catch(ignore).then(() => {
      if (active) resume();
    });
  }
  // The Arcade stops scheduling frames as soon as its mode changes. There
  // may never be a render("paused") callback to silence the continuous buses.
  const observer = host && typeof MutationObserver !== "undefined" ? new MutationObserver(() => {
    if (host.dataset.mode !== "play") quiet();
  }) : null;
  observer?.observe(host, { attributes: true, attributeFilter: ["data-mode"] });
  const gestures = ["pointerdown", "keydown"];
  if (typeof window !== "undefined") for (const event of gestures) window.addEventListener?.(event, unlock, true);
  return {
    tick(state, sewing) {
      if (disposed || state.ended || !audible() || (host && host.dataset.mode !== "play")) { quiet(); return; }
      if (!wake()) return;
      if (!active) {
        active = true;
        main.gain.setTargetAtTime(.55, ctx.currentTime, .008);
        resume();
      }
      if (ctx.state !== "running") return;
      const hype = Math.max(state.players[0].hype, state.players[1].hype) / 100;
      const show = state.phase === "catwalk" || state.phase === "judging";
      // The score follows the phase clock, even after applause, mute or a restart.
      if ((state.t * 2) % 15 <= 1) {
        step = Math.floor(state.t * 2 / 15);
        beat(state.phase, show ? hype : .2);
      }
      if (state.t % 6 === 0) { const t = ctx.currentTime; whirrGain.gain.setTargetAtTime(sewing ? .10 : 0, t, .04); whirr.frequency.setTargetAtTime(sewing ? 120 + sewing * 90 : 80, t, .06); crowdGain.gain.setTargetAtTime(show ? .02 + hype * .10 : .004, t, .4); }
      // Shutters rattle in the pit, faster when the room is excited.
      if (show && state.t % 9 === 0 && ((state.t * 7919) % 100) / 100 < .18 + hype * .5) { const t = ctx.currentTime; hiss(t, .018, .14, 3400, "bandpass", out, 2); hiss(t + .05, .022, .09, 2600, "bandpass", out, 2); }
    },
    event(e) {
      if (!active || ctx?.state !== "running" || !audible()) return; const t = ctx.currentTime;
      if (e.t === "stitch") e.q === 2 ? chime(root + 24, [0, 4, 7, 12]) : chime(root + 12, [0, 5], .07, .08); else if (e.t === "dye") { tone(300 + e.d * 60, t, .22, .10, "sine", 0, out, 720 + e.d * 80); hiss(t, .22, .05, 1300, "bandpass", out); } else if (e.t === "dress") chime(root + 24, [0, 7], .05, .08); else if (e.t === "toss" || e.t === "dash" || e.t === "place" || e.t === "catch") hiss(t, .20, .12, 900, "bandpass", out); else if (e.t === "harmony") { chime(root + 24, [0, 3, 7, 10, 14, 19], .07, .13); applause(.20, 1.1); }
      else if (e.t === "hit") { chime(root + 24 + (e.grade === 3 ? 12 : 0), e.grade === 3 ? [0, 7, 12] : [0, 5], .045, .09); hiss(t, .02, .22, 3300, "bandpass", out, 2); } else if (e.t === "miss") tone(130, t, .18, .10, "triangle", 0, out, 82); else if (e.t === "sync") {
        chime(root + 31, [0, 5, 12], .05, .10);
        if (e.last) {
          // The shutter closes ten ticks into the pose.
          const snap = t + 10 / 60;
          hiss(snap, .036, .38, 4400, "bandpass", out, 1.6);
          hiss(snap + .074, .055, .27, 1800, "bandpass", out, 2);
          applause(.24, 1.9);
          for (const f of [620, 820, 1050]) tone(f, snap + f / 5000, 1.1, .026, "triangle", 0, out, f * 1.36);
        }
      } else if (e.t === "judges") {
        applause(.24, 2.6);
        // Stamp each row as its first gold star lands on the cards.
        for (const [row, note] of [0, 7, 12].entries()) {
          const at = t + .34 + row * .27;
          hiss(at, .065, .15, 1400, "bandpass", out);
          tone(N(root + 24 + note), at, .48, .12, "sine", 0, out);
          tone(N(root + 36 + note), at, .21, .04, "sine", 0, out);
        }
      } else if (e.t === "early") { chime(root + 24, [0, 4, 7, 12, 16, 19, 24], .06, .13); applause(.24, 1.6); } else if (e.t === "hurry") chime(root + 36, [0, 0], .12, .08);
    },
    quiet,
    dispose() {
      if (disposed) return;
      disposed = true; observer?.disconnect(); quiet();
      if (typeof window !== "undefined") for (const event of gestures) window.removeEventListener?.(event, unlock, true);
      mix?.dispose();
      ctx?.close().catch(ignore); ctx = null;
    },
  };
}
