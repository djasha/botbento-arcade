// The driver's camera. It trails the hull on springs and never leaves the line of sight, so no wall, roof or
// hill can come between the lens and the vehicle. It runs on every frame of a drive and allocates nothing: every
// fraction lives in an object field or a typed array, and none is handed from call to call.
// That is why the arithmetic below is written out: a call may cost a heap number for every fraction it passes, and
// whether it does changes with what the engine happened to inline that day.
const TAU = Math.PI * 2;
/** Critically damped spring. Settles as fast as possible without overshoot. */
export class Smooth {
  constructor(speed, x = 0) { this.w = speed; this.x = x; this.v = 0; }
  to(target, dt, w = this.w) { const d = this.x - target, k = (this.v + w * d) * dt, e = Math.exp(-w * dt); this.v = (this.v - w * k) * e; this.x = target + (d + k) * e; return this.x; }
  set(x) { this.x = x; this.v = 0; return x; }
}

// Metres, seconds and radians. `slack` is how far the pivot may stay behind when the hull climbs a kerb or a hill,
// always less than the free space inside the hull. PIVOT is the height above the wheels that the camera orbits.
const ROVER = { back: 7.9, rise: 2.38, pull: .6, top: 29, tilt: -.32, slack: .45, follow: .22 };
const HELI = { back: 10, rise: 5.2, pull: 1, top: 23, tilt: -.385, slack: .6, follow: .12 };
// The boom rests SKIN metres before a wall and may come HARD metres closer while it still catches up.
const PIVOT = 1.3, SKIN = .4, HARD = .2, STEEP = .45, LEAP = 8;

// Rays from the pivot, in rows of five: metres to the right, metres up, turn, lift, and the extra length granted.
// FEELERS lie around the resting line and see a corner or a lintel coming; the further off, the more they grant.
const FEELERS = new Float64Array([0,0,0,0,0, 0,0,-.1,0,.5, 0,0,.1,0,.5, 0,0,-.2,0,1, 0,0,.2,0,1, 0,0,-.3,0,1.5, 0,0,.3,0,1.5, 0,0,-.4,0,2, 0,0,.4,0,2, 0,0,-.5,0,2.5, 0,0,.5,0,2.5, 0,0,0,.1,.5, 0,0,0,.2,1, 0,0,0,.3,1.5]);
// The real line with the four corners of the lens, and what would only graze the picture beside it.
const LENS = new Float64Array([0,0,0,0,0, -.07,.07,0,0,0, .07,.07,0,0,0, -.07,-.07,0,0,0, .07,-.07,0,0,0]);
const BESIDE = new Float64Array([-.35,0,0,0,0, .35,0,0,0,0]);

// The springs of the rig and how fast each settles.
const YAW = 0, LEVEL = 1, CLIMB = 2, PULL = 3, ROLL = 4, NOSE = 5, TIP = 6, ARM = 7, SPEEDS = [13, 18, 6, 4, 9, 7, 5, 5];
const X = 0, Y = 1, Z = 2, LIFT = 3, LENGTH = 4, FREE = 5, WAS = 6, DT = 7;

export function createChase(collision) {
  const { ray, hit, cast } = collision;
  // Where every spring is, how fast it moves and where it wants to be. The same mathematics as Smooth.
  const now = new Float64Array(8), speed = new Float64Array(8), goal = new Float64Array(8), w = Float64Array.from(SPEEDS), at = new Float64Array(8), angles = new Float64Array(3);
  let target = null, id = -1;

  function ease(i) {
    const dt = at[DT], d = now[i] - goal[i], k = (speed[i] + w[i] * d) * dt, e = Math.exp(-w[i] * dt);
    speed[i] = (speed[i] - w[i] * k) * e; now[i] = goal[i] + (d + k) * e;
  }
  /** Puts springs `a` up to `b` straight to where they want to be. */
  function rest(a, b) { for (let i = a; i <= b; i++) { now[i] = goal[i]; speed[i] = 0; } }
  /** Shortens at[FREE] to what the rays of a table leave free. */
  function sweep(table) {
    const s = Math.sin(now[YAW]), c = Math.cos(now[YAW]);
    for (let i = 0; i < table.length; i += 5) {
      const grant = table[i + 4]; if (at[FREE] <= grant) continue;
      const a = now[YAW] + table[i + 2], rise = at[LIFT] + table[i + 3], flat = Math.cos(rise);
      ray[0] = at[X] + c * table[i]; ray[1] = at[Y] + table[i + 1]; ray[2] = at[Z] - s * table[i];
      ray[3] = Math.sin(a) * flat; ray[4] = Math.sin(rise); ray[5] = Math.cos(a) * flat; ray[6] = at[LENGTH] + SKIN;
      if (cast(true)) at[FREE] = Math.max(.1, Math.min(at[FREE], hit.t - SKIN + grant));
    }
  }
  /** v is the hull as drawn. `wide` is the spring that opens the view, shared with the view on foot. */
  function update(camera, v, dt, motion, wide) {
    const kind = v.air ? HELI : ROVER, portrait = camera.aspect < 1, pivot = v.y + PIVOT;
    const dx = v.x - at[X], dy = pivot - at[WAS], dz = v.z - at[Z];
    // A new hull, or one that was put somewhere else, starts from rest instead of flying across the map.
    const fresh = target === null || id !== v.id || dx * dx + dy * dy + dz * dz > LEAP * LEAP;
    const rate = !fresh && dt > 0 ? Math.max(-8, Math.min(8, dy / dt)) : 0, pace = Math.min(1, Math.abs(v.speed) / kind.top);
    target = v; id = v.id; at[X] = v.x; at[Z] = v.z; at[WAS] = pivot; at[DT] = dt;
    const turn = v.yaw - now[YAW];
    goal[YAW] = fresh ? v.yaw : now[YAW] + turn - TAU * Math.round(turn / TAU);   // the short way round
    goal[LEVEL] = pivot; goal[CLIMB] = rate; goal[PULL] = pace * kind.pull * motion;
    goal[ROLL] = v.roll * .09 * motion; goal[NOSE] = Math.max(-.5, Math.min(.5, v.pitch)) * kind.follow * motion;
    if (fresh) rest(YAW, NOSE); else for (let i = YAW; i <= NOSE; i++) ease(i);
    if (Math.abs(now[LEVEL] - pivot) > kind.slack) { now[LEVEL] = now[LEVEL] > pivot ? pivot + kind.slack : pivot - kind.slack; speed[LEVEL] = rate; }
    at[Y] = now[LEVEL];
    const back = kind.back * (portrait ? 1.32 : 1) + now[PULL], reach = Math.sqrt(back * back + kind.rise * kind.rise), rise = Math.atan2(kind.rise, back);
    at[LENGTH] = at[FREE] = reach; at[LIFT] = rise;
    sweep(FEELERS);
    // With no room behind, the camera climbs and looks down on the hull instead of crawling into it.
    const side = at[FREE];
    goal[TIP] = Math.max(0, Math.min(1, (1 - side / reach) * 1.3)) * STEEP;
    if (fresh) rest(TIP, TIP); else ease(TIP);
    at[FREE] = reach; at[LIFT] = rise + now[TIP];
    sweep(LENS);
    // This limit holds at once, whatever the springs say.
    const most = at[FREE];
    at[FREE] = Math.min(most, side);
    sweep(BESIDE);
    goal[ARM] = at[FREE]; w[ARM] = goal[ARM] < now[ARM] ? 18 : 4.5;
    if (fresh) rest(ARM, ARM); else ease(ARM);
    if (now[ARM] > most + HARD) { now[ARM] = most + HARD; if (speed[ARM] > 0) speed[ARM] = 0; }
    if (now[ARM] < .1) { now[ARM] = .1; speed[ARM] = 0; }
    const flat = Math.cos(at[LIFT]) * now[ARM], p = camera.position;
    p.x = v.x + Math.sin(now[YAW]) * flat; p.y = at[Y] + Math.sin(at[LIFT]) * now[ARM]; p.z = v.z + Math.cos(now[YAW]) * flat;
    angles[0] = kind.tilt - now[TIP] + now[NOSE]; angles[1] = now[YAW]; angles[2] = now[ROLL];
    camera.rotation.fromArray(angles);
    // Turbo opens the view by 8 degrees, a fast or diving helicopter by up to as much.
    const dive = Math.max(0, Math.min(1, -now[CLIMB] / 8)), open = v.air ? Math.min(8, Math.max(0, (pace - .55) / .45) * 4 + dive * (2 + pace * 5)) : v.boost ? 8 : 0;
    // One step of wide.to(open * motion, dt, 6), written out: the call would hand over a fraction.
    const d = wide.x - open * motion, k = (wide.v + 6 * d) * dt, e = Math.exp(-6 * dt);
    wide.v = (wide.v - 6 * k) * e; wide.x = open * motion + (d + k) * e;
    camera.fov = (portrait ? 83 : 56) + wide.x;
  }
  return { update, release() { target = null; id = -1; }, /** Length of the boom in metres, or Infinity when nobody drives. */ get boom() { return target ? now[ARM] : Infinity; } };
}
