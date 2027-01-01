import { createAudioMix } from "../../audio-mix.js";

// A wind-up motor, gearbox and tyre hiss. Only the continuous driving sounds
// are made here. Arcade owns button chimes, landings, impacts and the finish.
function makeMotor(ctx, output, pan, index, road) {
  const ear = ctx.createStereoPanner();
  ear.pan.value = pan;
  ear.connect(output);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.Q.value = 0.75;
  low.frequency.value = 680;
  low.connect(ear);
  const rotor = ctx.createGain(),
    air = ctx.createGain();
  rotor.gain.value = air.gain.value = 0;
  rotor.connect(low);
  air.connect(ear);
  const motor = ctx.createOscillator(),
    gear = ctx.createOscillator(),
    teeth = ctx.createGain();
  motor.type = "triangle";
  gear.type = "sawtooth";
  teeth.gain.value = 0.185;
  motor.connect(rotor);
  gear.connect(teeth);
  teeth.connect(rotor);
  const tyres = ctx.createBufferSource(),
    rubber = ctx.createBiquadFilter();
  tyres.buffer = road;
  tyres.loop = true;
  rubber.type = "bandpass";
  rubber.Q.value = 1.55;
  tyres.connect(rubber);
  rubber.connect(air);
  motor.start();
  gear.start();
  tyres.start(0, index * 0.37);
  function set(param, value) {
    param.setTargetAtTime(value, ctx.currentTime, 0.052);
  }
  return (car) => {
    const v = car.speed,
      cruising = v > 16,
      wind = Math.min(1, v / 29);
    const skid = car.air > 0.01 ? 0 : Math.min(1, car.drift + 0.75 * Number(car.brake) + car.stun);
    const rpm = 49 + 4.8 * v - (cruising ? 25 : 0) + (car.air > 0 ? 32 : 0) + index * 4;
    set(motor.frequency, rpm);
    set(gear.frequency, rpm * 2.013);
    set(low.frequency, 300 + wind * 570 + (car.boost > 0 ? 350 : 0));
    set(rotor.gain, car.finishAt ? 0 : 0.013 + wind * 0.036);
    set(rubber.frequency, 930 + skid * 860);
    set(air.gain, car.finishAt ? 0 : 0.05 * wind * wind + skid * 0.14 + (car.boost > 0 ? 0.06 : 0));
  };
}

export function motorSound(options, split) {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let ctx,
    bus,
    mix,
    engines,
    disabled = !Audio || typeof options.audible !== "function" || options.mode === "botvbot";
  function open() {
    ctx = new Audio();
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(ctx.destination);
    mix = createAudioMix(ctx, bus, options);
    const road = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const channel = road.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    engines = (split ? [-0.55, 0.55] : [0]).map((pan, i) => makeMotor(ctx, mix.sfx, pan, i, road));
  }
  function silence() {
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(0, now, 0.018);
  }
  function dispose() {
    silence();
    mix?.dispose();
    ctx?.close().catch(() => {});
    ctx = bus = mix = engines = null;
  }
  return {
    frame(playing, cars, slot, tick) {
      if (disabled) return;
      if (!playing || tick < 0 || !options.audible() || options.getAudioSettings?.().sfx === 0) {
        silence();
        return;
      }
      try {
        if (!ctx) open();
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        // Don't leave a motor stuck running after a pause, visibility change
        // or a network stall. The audio clock advances without the renderer.
        const level = bus.gain;
        level.cancelScheduledValues(now);
        level.setTargetAtTime(split ? 0.68 : 0.92, now, 0.035);
        level.setTargetAtTime(0, now + 0.146, 0.028);
        engines[0](cars[slot]);
        if (split) engines[1](cars[1]);
      } catch {
        disabled = true;
        dispose();
      }
    },
    dispose,
  };
}
