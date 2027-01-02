// One 60 Hz step. All state lives on the driver so a race can be replayed
// from a plain snapshot. Distances are metres, timers are seconds.
const DT = 1 / 60;
const EPS = 1e-9;
const LIMIT = 4.65;
const BRAKE = 6,
  CRUISE = 16,
  GAS = 21,
  TURBO = 29;
const SIDE_SPEED = 9.2;
const GRAVITY = 18;
const BOOST_COST = 30,
  BOOST_TIME = 1.15,
  DRAFT_RATE = 12;
export const DRIFT_READY = 0.75;
const DRIFT_TIME = 0.6;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
// Don't let a rounding remainder add a frame to an externally set timer.
const tickDown = (seconds) => (seconds > DT + EPS ? seconds - DT : 0);

export function createDriver(x = 0) {
  return {
    x: clamp(x, -LIMIT, LIMIT),
    vx: 0,
    speed: BRAKE,
    steer: 0,
    charge: 45,
    drift: 0,
    boost: 0,
    stun: 0,
    air: 0,
    vy: 0,
    rail: 0,
  };
}

// Light the sparks at 0.75. The last quarter gives a short release window
// as the road straightens. A slide needs a corner, not a steering wiggle.
// Soap is the exception. It lights the sparks anywhere, twice as fast.
function slide(car, held, bend, easy, grounded, slick) {
  if (!grounded || car.stun > 0 || car.speed < 11) {
    car.drift = 0;
    return false;
  }
  if (!held) {
    const ready = car.drift >= DRIFT_READY;
    car.drift = 0;
    return ready;
  }
  const corner = Math.abs(bend) >= (easy ? 0.18 : 0.25);
  car.drift = clamp(car.drift + (slick ? 3.1 : corner ? 1.6 : -2) * DT, 0, 1);
  return false;
}

function steer(car, stick, bend, easy, grounded, slick) {
  const sliding = car.drift > 0;
  const grip = !grounded ? 0.065 : slick ? 0.075 : sliding ? 0.13 : 0.24;
  car.steer += (stick - car.steer) * 0.29;

  // Positive bend turns the track right under the car. Only the residual
  // outward slip affects lane position. Full steering always beats it.
  const pace = car.speed / GAS;
  // A fast line needs a deliberate turn-in, especially through a boosted bend.
  const pull = bend * pace * pace * (sliding ? 4.2 : 3.38) * (easy ? 0.47 : 1);
  const desired = car.steer * SIDE_SPEED - (grounded ? pull : 0);
  car.vx += (desired - car.vx) * grip;
  car.vx = clamp(car.vx, -SIDE_SPEED, SIDE_SPEED);
  car.x += car.vx * DT;

  // Re-arm only after clearing the rail. Holding into it is one impact.
  if (Math.abs(car.x) < LIMIT - 0.5) car.rail = 0;
  if (Math.abs(car.x) <= LIMIT) return false;
  const side = Math.sign(car.x);
  car.x = side * LIMIT;
  car.drift = 0;
  if (car.rail === side) {
    car.vx = 0;
    return false;
  }
  car.rail = side;
  car.vx = -side * Math.max(2.5, Math.abs(car.vx) * 0.6);
  car.steer = 0;
  car.speed = Math.max(BRAKE, car.speed * (easy ? 0.86 : 0.76));
  return true;
}

function jump(car) {
  // Integrate constant gravity over the whole tick, including takeoff.
  car.air += (car.vy - 0.5 * GRAVITY * DT) * DT;
  car.vy -= GRAVITY * DT;
  if (car.air > 0) return false;
  car.air = 0;
  car.vy = 0;
  return true;
}

// boosted = paid press, drifted = earned release. Read car.boost for
// sustained turbo, including pads. The caller advances distance by metres.
export function drive(car, input = {}, road = {}) {
  const x = clamp(input.x ?? 0, -1, 1);
  const y = clamp(input.y ?? 0, -1, 1);
  const bend = clamp(road.bend ?? 0, -1, 1);
  const grounded = car.air <= 0 && car.vy <= 0;
  const stunned = car.stun > 0;
  const drifted = slide(car, input.alt, bend, road.easy, grounded, road.slick);
  const boosted = !!input.pressed && !stunned && !drifted && car.boost <= 0 && car.charge >= BOOST_COST;
  if (drifted) car.boost = Math.max(car.boost, DRIFT_TIME);
  if (boosted) {
    car.charge -= BOOST_COST;
    car.boost = BOOST_TIME;
  }
  if (road.draft && !stunned) {
    // Keep the HUD and the press check in sync at whole-charge boundaries.
    const charge = car.charge + DRAFT_RATE * DT;
    const whole = Math.round(charge);
    car.charge = Math.abs(charge - whole) < EPS ? whole : charge;
  }
  car.charge = clamp(car.charge, 0, 100);

  // Braking still works on a pad. Coast down more slowly than we accelerate.
  const rubbing = car.rail && Math.abs(car.x) > LIMIT - 0.06;
  const engine = rubbing
    ? road.easy
      ? 18
      : 16.25
    : car.boost > 0
      ? TURBO
      : CRUISE + Math.max(0, y) * (GAS - CRUISE);
  const target = stunned ? BRAKE : engine + Math.min(0, y) * (engine - BRAKE);
  const accel = car.boost > 0 ? 42 : 16;
  const decel = stunned ? 44 : rubbing ? 33 : y < 0 ? 28 : 11;
  car.speed += clamp(target - car.speed, -decel * DT, accel * DT);

  const bumped = steer(car, stunned ? 0 : x, bend, road.easy, grounded, road.slick);
  const landed = !grounded && jump(car);
  car.stun = tickDown(car.stun);
  car.boost = tickDown(car.boost);
  // A kilometre along the inner edge sweeps more of a corner than a kilometre
  // on the outside. Only progress changes, so speed still measures wheel travel.
  const line = 1 + clamp(car.x * bend * 0.037, -0.15, 0.15);
  return { metres: car.speed * DT * line, boosted, drifted, bumped, landed };
}
