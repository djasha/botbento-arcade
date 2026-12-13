// Metres, seconds and fixed 60 Hz ticks. The renderer never mutates the race.
export const LENGTH = 3200;
export const LANE = 3.65;
export const LIMIT = 4.94;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const modes = {
  relaxed:  { clock: 94, traffic: 25, recharge: 7, reward: 1,   penalty: 1, stop: 0.38 },
  standard: { clock: 71, traffic: 29, recharge: 5, reward: 0.6, penalty: 2, stop: 0.58 },
  expert:   { clock: 57, traffic: 32, recharge: 4, reward: 0.35,penalty: 3, stop: 0.72 },
};

export function randomStream(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function seconds(time) {
  const s = Math.max(0, Math.ceil(time - 1e-8));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export class Race {
  constructor({ seed = 1, options = {}, sound = () => {}, finish = () => {} } = {}) {
    this.seed = seed;
    this.mode = modes[options.difficulty] ?? modes.standard;
    this.sound = sound;
    this.finish = finish;
    this.reset();
  }

  reset() {
    this.random = randomStream(this.seed);
    this.distance = 0;
    this.x = this.sideSpeed = this.elapsed = 0;
    this.speed = 29;
    this.remaining = this.mode.clock;
    this.charge = 75;
    this.boosting = this.braking = this.finished = this.exhausted = false;
    this.passes = this.streak = this.bonus = this.hits = 0;
    this.stumble = this.messageLife = this.flash = 0;
    this.message = "";
    this.previousLane = 0;
    // Fixed opening gap. Traffic after the third car is seeded on each restart.
    this.rivals = [16, 26, 78, 118, 169, 216].map((s, id) =>
      this.spawn(id, s, [-1, 1, 0][id]),
    );
  }

  spawn(id, s, lane) {
    if (lane === undefined) {
      // A different lane from the previous car, so there is always a way through.
      lane = ((this.previousLane + 2 + Math.floor(this.random() * 2)) % 3) - 1;
    }
    this.previousLane = lane;
    return { id, s, x: lane * LANE, phase: this.random() * Math.PI * 2, hit: false, passed: false, close: false };
  }

  score() {
    return 3 * Math.floor(this.distance) + this.bonus;
  }

  notify(text, sound) {
    this.message = text;
    this.messageLife = 1.25;
    this.sound(sound);
  }

  impact() {
    if (this.stumble > 0) return;
    this.stumble = this.mode.stop;
    this.flash = 0.34;
    this.remaining -= this.mode.penalty;
    this.streak = 0;
    this.hits++;
    this.notify("−" + this.mode.penalty + "s · Contact", "hit");
  }

  update(dt, input = {}) {
    if (this.finished) return;
    this.elapsed += dt;
    this.remaining -= dt;
    this.stumble = Math.max(0, this.stumble - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.messageLife = Math.max(0, this.messageLife - dt);

    const steering = clamp(input.x || 0, -1, 1);
    const throttle = clamp(input.y || 0, -1, 1);
    this.braking = Boolean(input.alt || throttle < -0.1);
    if (!input.action || this.charge >= 30) this.exhausted = false;
    const boosting = Boolean(input.action && !this.braking && !this.stumble && !this.exhausted && this.charge > 0);
    if (boosting && !this.boosting) this.sound("boost");
    this.boosting = boosting;
    this.charge = clamp(this.charge + dt * (boosting ? -23 : this.mode.recharge), 0, 100);
    if (this.charge === 0) this.exhausted = true;

    let target = this.stumble ? 17 : this.braking ? 20 : boosting ? 72 : 46 + Math.max(0, throttle) * 10;
    // After a rear impact, match the lead car until the driver changes lane.
    // Do not repeatedly penalise one collision or oscillate against its bumper.
    for (const car of this.rivals) {
      const gap = car.s - this.distance;
      if (car.hit && gap > 0 && gap < 16 && Math.abs(this.x - car.x) < 2.06) {
        const leadSpeed = this.mode.traffic + 1.75 * Math.sin(this.elapsed * 0.64 + car.phase);
        target = Math.min(target, leadSpeed + 1.35 * (gap - 8));
      }
    }
    const acceleration = boosting ? 23 : 12;
    const deceleration = this.braking || this.stumble ? 35 : 9;
    this.speed += clamp(target - this.speed, -deceleration * dt, acceleration * dt);
    const oldX = this.x;
    // Release near a lane to settle at its centre. No rail-steering into traffic.
    const centre = clamp(Math.round(this.x / LANE), -1, 1) * LANE;
    let targetSide = Math.abs(steering) > 0.055
      ? steering * (7.6 + 0.026 * this.speed)
      : clamp((centre - this.x) * 5.5, -5.2, 5.2);
    // A held touch has no analogue pressure. Ease it into the outside lane
    // rather than requiring a perfectly timed release to avoid scraping.
    if (this.mode !== modes.expert && targetSide * this.x > 0 && Math.abs(this.x) > LANE - 0.85) {
      const edgeSpeed = Math.max(0, LANE + 0.4 - Math.abs(this.x)) * 5;
      targetSide = clamp(targetSide, -edgeSpeed, edgeSpeed);
    }
    this.sideSpeed += (targetSide - this.sideSpeed) * (1 - Math.exp(-dt * 12));
    this.x += this.sideSpeed * dt;
    if (Math.abs(this.x) > LIMIT) {
      this.x = Math.sign(this.x) * (LIMIT - 0.35);
      this.sideSpeed = -Math.sign(this.x) * 3.6;
      this.speed *= 0.78;
      this.impact();
    }
    const previous = this.distance;
    this.distance += this.speed * dt;
    for (const car of this.rivals) {
      const oldS = car.s;
      car.s += (this.mode.traffic + 1.75 * Math.sin(this.elapsed * 0.64 + car.phase)) * dt;
      const gap = car.s - this.distance;
      const width = Math.abs(this.x - car.x);
      if (Math.abs(gap) < 4.55 && width < 1.99) {
        if (previous <= oldS - 4.54) {
          this.distance = car.s - 4.56;
          this.speed = this.mode.traffic * 0.62;
        } else if (previous >= oldS + 4.54) {
          this.distance = car.s + 4.56;
          this.speed = Math.max(this.speed, this.mode.traffic + 2);
        } else {
          const sign = car.x === 0 ? (oldX < car.x ? -1 : 1) : -Math.sign(car.x);
          this.x = car.x + sign * 2.01;
          this.sideSpeed = sign * 1.2;
          this.speed *= 0.85;
        }
        if (!car.hit && !car.passed) this.impact();
        car.hit = true;
      } else if (Math.abs(gap) < 2 && width < 2.7) {
        car.close = true;
      }
      if (!car.passed && gap < -4.56) {
        car.passed = true;
        if (!car.hit) {
          this.passes++;
          this.streak++;
          this.remaining += this.mode.reward;
          this.charge = Math.min(100, this.charge + 13);
          const points = 500 + 100 * Math.min(4, this.streak - 1) + (car.close ? 250 : 0);
          this.bonus += points;
          this.notify((car.close ? "Close pass +" : "Pass +") + points, "coin");
        }
      }
    }
    // The same six models cycle through the convoy, never adding a render object.
    for (let i = 0; i < this.rivals.length; i++) {
      const car = this.rivals[i];
      if (car.s > this.distance - 28) continue;
      let ahead = this.distance + 110;
      for (const other of this.rivals) ahead = Math.max(ahead, other.s);
      this.rivals[i] = this.spawn(car.id, ahead + 26 + this.random() * 30);
    }
    if (this.distance >= LENGTH || this.remaining <= 1e-8) {
      const won = this.distance >= LENGTH && this.remaining >= -1e-6;
      this.distance = Math.min(LENGTH, this.distance);
      this.remaining = this.remaining <= 1e-8 ? 0 : this.remaining;
      this.finished = true;
      this.boosting = false;
      if (won) this.bonus += 1000 + Math.floor(this.remaining * 70);
      this.sound(won ? "win" : "lose");
      this.finish({
        score: this.score(),
        title: won ? "Coast clear" : "Out of time",
        detail: (won ? this.elapsed.toFixed(1) + "s" : Math.floor(this.distance) + " m") +
          " · " + this.passes + (this.passes === 1 ? " clean pass" : " clean passes") +
          " · " + this.hits + (this.hits === 1 ? " hit" : " hits"),
      });
    }
  }

  status() {
    const blocked = this.rivals.some(car => Math.abs(this.x - car.x) < 1.99 &&
      car.s > this.distance + 1 && car.s - this.distance < Math.max(18, (this.speed - this.mode.traffic) * 1.25));
    const count = this.passes + (this.passes === 1 ? " pass" : " passes");
    let info = count;
    if (!this.finished) {
      if (blocked) info = "Change lane";
      else if (this.messageLife > 0) info = this.message;
    }
    return {
      score: this.score(),
      primary: Math.round(this.speed * 3.6) + " km/h",
      secondary: Math.floor(this.charge) + "%",
      progress: this.distance / LENGTH,
      hint: seconds(this.remaining) + " · " + info,
    };
  }

  inspect() {
    return {
      distance: this.distance, x: this.x, speed: this.speed, time: this.remaining,
      boost: this.charge, boosting: this.boosting, streak: this.streak, passes: this.passes,
      hits: this.hits, finished: this.finished, score: this.score(),
      cars: this.rivals.map(car => ({ x: car.x, gap: car.s - this.distance })),
    };
  }
}
