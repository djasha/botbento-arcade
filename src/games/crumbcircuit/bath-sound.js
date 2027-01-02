import { crossed } from "./bath-foam.js";

// The room itself: a running tap, fizzing foam, popping film and ducks that
// squeak when a car rushes past. Presentation only. Nothing here is replayed.
const NEAR = 9.5;

// How loud a thing is from the driver's seat, and on which side.
export function heard(track, car, thing, reach) {
  const q = track.sample(car.distance, car.x),
    x = thing.x - q.x,
    z = thing.z - q.z,
    far = Math.hypot(x, z);
  return {
    far,
    level: 1 / (1 + (far / reach) ** 2),
    pan: far < 0.01 ? 0 : (0.8 * (z * q.dx - x * q.dz)) / far,
  };
}

export function washSound(ctx, output, noise, track, { tap, ducks, films }) {
  function hiss(type, frequency, q) {
    const source = ctx.createBufferSource(),
      band = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      side = ctx.createStereoPanner();
    source.buffer = noise;
    source.loop = true;
    band.type = type;
    band.frequency.value = frequency;
    band.Q.value = q;
    gain.gain.value = 0;
    source.connect(band);
    band.connect(gain);
    gain.connect(side);
    side.connect(output);
    source.start(0, 0.61);
    return { gain: gain.gain, pan: side.pan, source, side };
  }
  const gush = hiss("lowpass", 1150, 0.4),
    fizz = hiss("highpass", 4700, 0.5);
  function note(type, when, pan, level, glide, seconds) {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain(),
      side = ctx.createStereoPanner();
    tone.type = type;
    for (const [i, hz] of glide.entries()) {
      const at = when + (i * seconds) / (glide.length - 1);
      if (i) tone.frequency.exponentialRampToValueAtTime(hz, at);
      else tone.frequency.setValueAtTime(hz, at);
    }
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
    side.pan.value = pan;
    tone.connect(gain);
    gain.connect(side);
    side.connect(output);
    tone.onended = () => side.disconnect();
    tone.start(when);
    tone.stop(when + seconds + 0.02);
  }
  // A big duck is a slow, low squeeze. A duckling is a chirp.
  function squeak(duck, pan, level) {
    const hz = 1180 / duck.scale ** 0.42,
      now = ctx.currentTime;
    note("triangle", now, pan, 0.13 * level, [hz * 0.72, hz * 1.24, hz], 0.1);
    note("triangle", now + 0.12, pan, 0.095 * level, [hz * 1.06, hz * 0.68], 0.13);
  }
  function pop(pan, level) {
    const hz = 480 + 900 * Math.random();
    note("sine", ctx.currentTime + 0.05 * Math.random(), pan, level, [hz, hz * 2.3], 0.045);
  }
  const before = [],
    rested = ducks.map(() => 0);
  let quiet = 0,
    suds = 0,
    seen = 0;
  return {
    update(cars, tick) {
      const now = ctx.currentTime;
      // A restarted race runs its clock from the top again.
      if (tick < seen) {
        rested.fill(0);
        before.length = quiet = suds = 0;
      }
      seen = tick;
      let wash = { level: 0, pan: 0 },
        foam = 0;
      for (const car of cars) {
        const spout = heard(track, car, tap, 13);
        if (spout.level > wash.level) wash = spout;
        const last = before[car.slot];
        const jumped = !last || Math.abs(car.distance - last.distance) > 6;
        if (!car.finishAt && car.air < 0.05 && track.slick(car.distance, car.x))
          foam = Math.max(foam, Math.min(1, car.speed / 22));
        // Squeeze the nearest duck as the car draws level, one at a time.
        let closest;
        if (!jumped && car.speed > 9)
          for (const [i, duck] of ducks.entries()) {
            const here = heard(track, car, duck, 6),
              gap = here.far - duck.scale;
            if (gap > NEAR || gap < last.gaps[i] || last.gaps[i] >= NEAR || rested[i] > tick) continue;
            if (!closest || gap < closest.gap) closest = { ...here, gap, duck, i };
          }
        if (closest && tick >= quiet) {
          squeak(closest.duck, closest.pan, Math.max(0.35, closest.level));
          rested[closest.i] = tick + 420;
          quiet = tick + 26;
        }
        if (!jumped)
          for (const film of films) {
            if (car.distance > last.distance && crossed(track, last.distance, car.distance, film))
              for (let i = 0; i < 5; i++) pop(0.5 * Math.random() - 0.25, 0.055);
          }
        before[car.slot] = {
          distance: car.distance,
          gaps: ducks.map((duck) => heard(track, car, duck, 6).far - duck.scale),
        };
      }
      gush.gain.setTargetAtTime(0.36 * wash.level, now, 0.08);
      gush.pan.setTargetAtTime(wash.pan, now, 0.08);
      fizz.gain.setTargetAtTime(0.075 * foam, now, foam ? 0.02 : 0.16);
      if (foam && tick >= suds) {
        pop(0.8 * Math.random() - 0.4, 0.03);
        suds = tick + 3 + Math.floor(5 * Math.random());
      }
    },
    stop() {
      for (const { source, side } of [gush, fizz]) {
        source.stop();
        side.disconnect();
      }
    },
  };
}
