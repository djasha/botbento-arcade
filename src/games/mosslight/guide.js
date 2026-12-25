// Shows a friend the way without a word: rings of warm light pulse where they
// are needed, and fireflies drift there from their feet. It only draws what
// sim.call says, into the effect batches that are drawn anyway.
import * as THREE from "three";
import { PEARL } from "./effects.js";

const { sin, min, max, sqrt, exp, PI } = Math;
const TRAIL = 7, STEPS = 3, REACH = 7, FLY = [1, .62, .12], honey = new THREE.Color("#ffc766");

export function createGuide(fx, reducedMotion = false) {
  const to = { x: 0, y: 0, z: 0 };
  let id = "", hero = 0, power = 0;
  return {
    get power() { return power; },
    clear() { id = ""; power = 0; },
    /** call: sim.call while somebody is needed, otherwise null. */
    update(call, heroes, dt, time) {
      // A new place fades in at once where it is. It never slides over from the last one.
      if (call && call.id !== id && power < .04) { id = call.id; hero = call.hero; to.x = call.x; to.y = call.y; to.z = call.z; }
      const same = call !== null && call.id === id, ease = 1 - exp(-14 * dt);
      power = max(0, min(1, power + (same ? dt * 2.4 : -dt * 4)));
      if (same) { to.x += (call.x - to.x) * ease; to.y += (call.y - to.y) * ease; to.z += (call.z - to.z) * ease; }
      if (power < .01) return;
      for (let i = 0; i < 2; i++) {
        const p = reducedMotion ? .3 + i * .35 : (time * .55 + i * .5) % 1;
        fx.wave(to.x, to.y + .07, to.z, .5 + 1.5 * p, honey, sin(p * PI) * 1.7 * power);
      }
      for (let i = 0; i < 3; i++) { const p = reducedMotion ? .2 + i * .3 : (time * .42 + i / 3) % 1; fx.halo(to.x, to.y + .2 + p * 1.9, to.z, .75 - p * .3, PEARL, sin(p * PI) * .6 * power, i * .3); }
      const h = heroes[hero], dx = to.x - h.x, dy = to.y - h.y, dz = to.z - h.z, far = sqrt(dx * dx + dz * dz);
      if (far < 1.6 || h.down) return;
      const reach = min(far, REACH) / far, fade = min(1, (far - 1.6) / 1.5) * power;
      for (let i = 0; i < TRAIL; i++) {
        const p = reducedMotion ? (i + .5) / TRAIL : (time * .34 + i / TRAIL) % 1, t = p * reach, sway = sin(time * 2.1 + i * 2.4) * .16;
        const x = h.x + dx * t - dz / far * sway, y = h.y + dy * t + .55 + sin(time * 1.7 + i * 1.9) * .12 + sin(p * PI) * .3, z = h.z + dz * t + dx / far * sway, k = min(1, sin(p * PI) * 1.8) * fade;
        fx.halo(x, y, z, .7 + .3 * p, FLY, 1.5 * k, i * .13); fx.halo(x, y, z, .42, FLY, 3.2 * k, i * .13);
      }
      // On level ground small ripples run ahead of them, like the next steps to take.
      if (dy * dy < .3) for (let i = 0; i < STEPS; i++) {
        const p = reducedMotion ? (i + 1) / (STEPS + 1) : (time * .34 + i / STEPS) % 1, t = p * reach;
        fx.wave(h.x + dx * t, h.y + dy * t + .06, h.z + dz * t, .34 + .22 * p, honey, sin(p * PI) * 1.7 * fade);
      }
    },
  };
}
