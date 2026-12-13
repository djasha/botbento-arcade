const FINISH = 865;
const EDGE = 60;
const CRUISE = 13;

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
const approach = (value, target, rate, dt) =>
  value + (target - value) * (1 - Math.exp(-rate * dt));

export function createRescue({ stations, difficulty = "standard", finish, sound }) {
  const radius = difficulty === "relaxed" ? 16 : difficulty === "expert" ? 8 : 12;
  let boat;

  function reset() {
    boat = {
      x: 0, distance: 0, speed: CRUISE, vx: 0, energy: 1,
      lit: 0, passed: 0, score: 0, combo: 0, elapsed: 0,
    };
  }

  function cross(offset) {
    boat.passed++;
    if (offset > radius) {
      boat.combo = 0;
      sound?.("hit");
      return;
    }

    const precision = Math.round(50 * (1 - offset / radius));
    boat.score += 100 + precision + 25 * boat.combo;
    boat.combo++;
    boat.lit++;
    sound?.("coin");
  }

  function update(dt, input = {}) {
    if (boat.distance >= FINISH || !(dt > 0)) return;

    // Negative Y brakes, positive Y throttles. Precision braking overrides boost.
    const pedal = clamp(input.y ?? 0, 1);
    const steer = clamp(input.x ?? 0, 1);
    const braking = input.alt;
    const boost = input.action && !braking && boat.energy > 0;
    const target = braking ? 4 : CRUISE + pedal * (pedal < 0 ? 7 : 5) + (boost ? 8 : 0);
    boat.speed = approach(boat.speed, target, braking ? 8 : 3, dt);
    boat.vx = approach(boat.vx, steer * (braking ? 4 : 12), braking ? 10 : 6, dt);

    const startX = boat.x;
    const startDistance = boat.distance;
    const step = Math.min(dt, (FINISH - startDistance) / boat.speed);
    boat.elapsed += step;
    boat.distance = Math.min(FINISH, startDistance + boat.speed * step);
    boat.x = clamp(startX + boat.vx * step, EDGE);

    // Four seconds of boost. Release to recharge without pulsing at empty.
    if (boost) boat.energy = Math.max(0, boat.energy - step / 4);
    else if (!input.action || braking) boat.energy = Math.min(1, boat.energy + step / 8);

    // Sample the path at the buoy, even if the boat reaches the edge later this tick.
    while (boat.passed < stations.length && stations[boat.passed].distance <= boat.distance) {
      const station = stations[boat.passed];
      const seconds = (station.distance - startDistance) / boat.speed;
      const crossingX = clamp(startX + boat.vx * seconds, EDGE);
      cross(Math.abs(station.x - crossingX));
    }
    if (Math.abs(boat.x) === EDGE) boat.vx = 0;

    if (boat.distance >= FINISH) {
      const rescued = boat.lit > 0;
      sound?.(rescued ? "win" : "lose");
      finish?.({
        score: boat.score,
        title: rescued ? "Rescue complete" : "No beacons lit",
        detail: `${boat.lit} / ${stations.length} beacons lit in ${boat.elapsed.toFixed(1)} s`,
      });
    }
  }

  function status() {
    const next = stations[boat.passed];
    const metres = Math.ceil((next?.distance ?? FINISH) - boat.distance);
    const dx = next ? next.x - boat.x : 0;
    const direction = !next ? "Finish" : dx < -2 ? "Left" : dx > 2 ? "Right" : "Ahead";
    return {
      score: boat.score,
      primary: `${boat.lit} / ${stations.length}`,
      secondary: `Boost ${Math.round(boat.energy * 100)}%`,
      progress: boat.distance / FINISH,
      hint: `${direction} · ${metres} m`,
    };
  }

  reset();
  return { reset, update, status, inspect: () => ({ ...boat }) };
}
