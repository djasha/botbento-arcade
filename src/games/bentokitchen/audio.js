// Short, non-musical Web Audio foley. Never start audio from the ready view.
export function createAudio(audible, sound) {
  let ctx, noise;
  const fallback = { pick: "coin", plate: "land", serve: "chime", fever: "win", dash: "boost" };
  function play(kind) {
    if (audible?.() === false || kind === "miss") return;
    if (typeof AudioContext === "undefined" || !audible) {
      if (fallback[kind]) sound?.(fallback[kind]);
      return;
    }
    if (!ctx) {
      ctx = new AudioContext();
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    function pulse(freq, end, duration, level, air = false, delay = 0) {
      const t = now + delay,
        gain = ctx.createGain();
      const src = air ? ctx.createBufferSource() : ctx.createOscillator();
      const filter = air ? ctx.createBiquadFilter() : src;
      if (air) {
        src.buffer = noise;
        filter.type = "bandpass";
        src.connect(filter);
      }
      filter.frequency.setValueAtTime(freq, t);
      filter.frequency.exponentialRampToValueAtTime(end, t + duration);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(level, t + Math.min(0.018, duration * 0.09));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      filter.connect(gain).connect(ctx.destination);
      src.start(t);
      src.stop(t + duration);
    }
    switch (kind) {
      case "chop":
        pulse(330, 87, 0.082, 0.13);
        pulse(3300, 710, 0.068, 0.26, true);
        break;
      case "sizzle":
        pulse(7400, 4900, 0.37, 0.11, true);
        break;
      case "toss":
      case "dash":
        pulse(410, 3500, 0.27, 0.15, true);
        break;
      case "serve":
        pulse(1460, 1458, 0.54, 0.088);
        pulse(2970, 2968, 0.28, 0.027);
        break;
      case "fever":
        for (let i = 0; i < 8; i++) pulse(445 + i * 108, 1120 + i * 71, 0.91, 0.12, true, i * 0.042);
        break;
      case "done":
      case "plate":
        pulse(1964, 1884, 0.21, 0.055);
        pulse(1003, 996, 0.16, 0.047);
        break;
      case "pick":
        pulse(316, 809, 0.107, 0.059);
        break;
    }
  }
  return {
    play,
    dispose() {
      ctx?.close().catch(() => {});
    },
  };
}
