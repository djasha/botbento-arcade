// Sound only starts after the shell has enabled audio. No listeners or music.
export function audio(options, sound, rumble = options.rumble) {
  let ctx, noise;
  function effect(type) {
    if (!options.audible?.() || typeof AudioContext === "undefined") return;
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const gong = ["wave", "boss", "revive", "eat"].includes(type);
    const boom = ["ko", "ultimate", "twin", "pound"].includes(type);
    const air = ["roll", "light", "throw", "aerial", "special", "bounce"].includes(type);
    const time = gong ? 0.83 : boom ? 0.38 : air ? 0.133 : 0.145;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.001, now);
    amp.gain.exponentialRampToValueAtTime(gong ? 0.06 : air ? 0.09 : 0.19, now + 0.007);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + time);
    amp.connect(ctx.destination);
    if (!air) {
      for (const hz of gong ? [316, 491, 781] : [boom ? 124 : 184]) {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(hz, now);
        o.frequency.exponentialRampToValueAtTime(gong ? hz * 0.989 : 37, now + time * 0.7);
        o.connect(amp);
        o.start(now);
        o.stop(now + time);
      }
    }
    if (!gong) {
      if (!noise) {
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.45), ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const n = ctx.createBufferSource(),
        f = ctx.createBiquadFilter();
      n.buffer = noise;
      f.type = air ? "bandpass" : "lowpass";
      f.frequency.setValueAtTime(air ? 330 : 2400, now);
      f.frequency.exponentialRampToValueAtTime(air ? 2700 : 90, now + time);
      n.connect(f);
      f.connect(amp);
      n.start(now);
      n.stop(now + time);
    }
  }
  return {
    play(e) {
      if (e.id < 2 && ["hit", "ko", "special", "ultimate", "twin", "bounce"].includes(e.type))
        rumble?.(e.id, e.type === "ko" ? 0.95 : 0.5, 0.68, e.type === "hit" ? 85 : 185);
      if (e.type === "hit" && e.owner < 2) rumble?.(e.owner, 0.15, 0.44, 59);
      if (["spark", "volley", "lift"].includes(e.type)) return;
      if (options.audible && typeof AudioContext !== "undefined") effect(e.type);
      else if (["ko", "hit", "eat", "wave", "special", "twin"].includes(e.type))
        sound?.({ ko: "land", hit: "hit", eat: "coin", wave: "chime", special: "boost", twin: "win" }[e.type]);
    },
    dispose() {
      ctx?.close().catch(() => {});
    },
  };
}
