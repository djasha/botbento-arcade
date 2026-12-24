// Continuous motor and tire effects follow the locally audible karts only.
// The arcade's existing sound bank supplies the short event cues.
export function createAudio({ audible = () => true, rumble = () => {} }, sound, slots) {
  let ctx,
    master,
    motors = [];
  const haptics = {
    boost: [0.22, 0.49, 140],
    jump: [0.1, 0.24, 65],
    hit: [0.6, 0.45, 150],
    win: [0.48, 0.4, 300],
    chime: [0.08, 0.24, 65],
  };
  function event(k, kind) {
    if (!slots.includes(k.id)) return;
    if (haptics[kind]) rumble(k.id, ...haptics[kind]);
    if (audible()) sound(kind);
    if (kind === "boost" && ctx) {
      const boom = ctx.createOscillator(),
        gain = ctx.createGain(),
        t = ctx.currentTime;
      boom.frequency.setValueAtTime(162, t);
      boom.frequency.exponentialRampToValueAtTime(39, t + 0.26);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      boom.connect(gain).connect(master);
      boom.start(t);
      boom.stop(t + 0.29);
    }
  }
  function motor(slot) {
    const m = ctx.createOscillator(),
      lp = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = slots.length === 2 ? (slot ? 0.54 : -0.54) : 0;
    pan.connect(master);
    m.type = "sawtooth";
    m.connect(lp).connect(gain).connect(pan);
    m.start();
    const tire = ctx.createBufferSource(),
      band = ctx.createBiquadFilter(),
      squeal = ctx.createGain();
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
      samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    band.type = "bandpass";
    band.Q.value = 9;
    tire.buffer = noise;
    tire.loop = true;
    tire.connect(band).connect(squeal).connect(pan);
    tire.start();
    gain.gain.value = squeal.gain.value = 0;
    return (k) => {
      const rpm = Math.abs(k.speed),
        t = ctx.currentTime;
      m.frequency.setTargetAtTime(43 + rpm * 2.9 + slot * 2, t, 0.065);
      lp.frequency.setTargetAtTime(120 + rpm * 8, t, 0.06);
      gain.gain.setTargetAtTime(k.done ? 0 : 0.022 + rpm * 0.00054, t, 0.05);
      band.frequency.setTargetAtTime(660 + 14 * k.charge, t, 0.04);
      squeal.gain.setTargetAtTime(k.drift && !k.done ? 0.21 : 0, t, 0.034);
    };
  }
  function update(karts, playing) {
    const active = playing && audible();
    if (active && !ctx && typeof AudioContext !== "undefined") {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
      motors = slots.map(motor);
    }
    if (!ctx) return;
    master.gain.setTargetAtTime(active ? 1 : 0, ctx.currentTime, 0.022);
    if (active) motors.forEach((m, i) => m(karts[slots[i]]));
  }
  return {
    event,
    update,
    dispose() {
      ctx?.close().catch(() => {});
    },
  };
}
