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
  // Reuse the road noise through a separate moving band. The jet opens
  // with a short pressure burst, then thins out while the car is airborne.
  const jet = ctx.createBiquadFilter(),
    thrust = ctx.createGain();
  jet.type = "bandpass";
  jet.Q.value = 0.94;
  thrust.gain.value = 0;
  tyres.connect(jet);
  jet.connect(thrust);
  thrust.connect(ear);
  let boosting = false,
    fired = -1;
  motor.start();
  gear.start();
  tyres.start(0, index * 0.37);
  function set(param, value) {
    param.setTargetAtTime(value, ctx.currentTime, 0.052);
  }
  function update(car) {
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
    set(air.gain, car.finishAt ? 0 : 0.041 * wind * wind + skid * 0.135);
    const active = !car.finishAt && car.boost > 0;
    if (active && !boosting) fired = ctx.currentTime;
    boosting = active;
    const burst = active ? Math.exp(-8 * (ctx.currentTime - fired)) : 0;
    const lift = Math.min(1, car.air * 0.49);
    set(jet.frequency, 390 + 1050 * burst + lift * (car.rollAt ? 1630 : 730));
    set(thrust.gain, car.finishAt ? 0 : 0.17 * burst + 0.055 * lift + (active ? 0.071 : 0));
  }
  return {
    update,
    stop() {
      motor.stop();
      gear.stop();
      tyres.stop();
      ear.disconnect();
    },
  };
}

export function motorSound(options, split, ambience) {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let ctx,
    bus,
    mix,
    engines,
    room,
    lastTick,
    disabled = !Audio || typeof options.audible !== "function" || options.mode === "botvbot";
  function open() {
    // Share Arcade's device, not its volume bus. It can still be opening
    // during the countdown, so retry on the next audible frame.
    ctx = options.getAudioContext ? options.getAudioContext() : new Audio();
    if (!ctx) return;
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(ctx.destination);
    mix = createAudioMix(ctx, bus, options);
    const road = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const channel = road.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    engines = (split ? [-0.55, 0.55] : [0]).map((pan, i) => makeMotor(ctx, mix.sfx, pan, i, road));
    room = ambience?.(ctx, mix.sfx, road);
  }
  function silence() {
    if (!ctx || !bus) return;
    lastTick = undefined;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setTargetAtTime(0, now, 0.018);
  }
  function dispose() {
    silence();
    for (const engine of engines ?? []) engine.stop();
    room?.stop();
    mix?.dispose();
    bus?.disconnect();
    if (!options.getAudioContext) ctx?.close().catch(() => {});
    ctx = bus = mix = engines = room = null;
  }
  return {
    frame(playing, cars, slot, tick) {
      if (disabled) return;
      if (!playing || !options.audible() || options.getAudioSettings?.().sfx === 0) {
        silence();
        return;
      }
      try {
        // Build the silent motor during the countdown, before lights out.
        if (!ctx) open();
        if (!ctx || tick < 0 || lastTick === tick) return;
        // A 120 Hz display can draw two frames from one physics tick.
        lastTick = tick;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const now = ctx.currentTime;
        // Don't leave a motor stuck running after a pause, visibility change
        // or a network stall. The audio clock advances without the renderer.
        const level = bus.gain;
        level.cancelScheduledValues(now);
        level.setTargetAtTime(split ? 0.68 : 0.92, now, 0.035);
        level.setTargetAtTime(0, now + 0.146, 0.028);
        engines[0].update(cars[slot]);
        if (split) engines[1].update(cars[1]);
        room?.update(split ? cars.slice(0, 2) : [cars[slot]], tick);
      } catch {
        disabled = true;
        dispose();
      }
    },
    dispose,
  };
}
