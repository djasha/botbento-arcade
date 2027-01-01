import test from 'node:test';
import assert from 'node:assert/strict';
import { createDriver, drive } from './handling.js';

const gas = Object.freeze({ y: 1 });
const corner = Object.freeze({ bend: 0.8 });
const slide = Object.freeze({ y: 1, alt: true });

function run(car, ticks, input = {}, road = {}) {
  let distance = 0;
  for (let i = 0; i < ticks; i++) distance += drive(car, input, road).metres;
  return distance;
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
}

test('independent rolling starts, cruise, throttle and braking in metres per second', () => {
  const car = createDriver(-2);
  const other = createDriver();
  assert.equal(car.charge, 45);
  run(car, 60);
  close(run(car, 60), 16);
  run(car, 60, gas);
  close(run(car, 60, gas), 21);
  run(car, 60, { y: -1 });
  close(run(car, 60, { y: -1 }), 6);
  assert.equal(car.x, -2);
  assert.deepEqual(other, createDriver());
});

test('mirrored steering builds lateral speed, reverses and settles without snapping', () => {
  for (const sign of [-1, 1]) {
    const car = createDriver();
    run(car, 60, gas);
    run(car, 20, { x: sign });
    assert.ok(sign * car.vx >= 8 && sign * car.vx <= 10);
    const before = car.x;
    drive(car, { x: -sign });
    assert.ok(Math.abs(car.x - before) <= 10 / 60);
    assert.ok(sign * car.vx > 0);
    run(car, 14, { x: -sign });
    assert.ok(sign * car.vx < -6);
    run(car, 60);
    assert.ok(Math.abs(car.vx) < 0.001); // less than 1 mm/s
    const settled = car.x;
    run(car, 60);
    assert.ok(Math.abs(car.x - settled) < 0.0001);
  }
});

test('a right bend pulls gently left, and easy mode reduces the pull', () => {
  const normal = createDriver(), easy = createDriver();
  run(normal, 60, gas, corner);
  run(easy, 60, gas, { ...corner, easy: true });
  assert.ok(normal.x > -1.5 && normal.x < easy.x && easy.x < 0);
});

test('each rail bounces once per contact, costs speed and re-arms after recovery', () => {
  for (const sign of [-1, 1]) {
    assert.equal(drive(createDriver(4.65 * sign)).bumped, false);
    const car = createDriver();
    run(car, 60, gas);
    const push = { x: sign, y: 1 };
    let impact = false;
    for (let i = 0; i < 60 && !impact; i++) impact = drive(car, push).bumped;
    assert.ok(impact);
    assert.equal(car.x, 4.65 * sign);
    assert.ok(car.vx * sign < 0 && car.speed < 21);
    for (let i = 0; i < 60; i++) {
      const oldX = car.x;
      assert.equal(drive(car, push).bumped, false);
      assert.ok(Math.abs(car.x) <= 4.65 && Math.abs(car.x - oldX) <= 10 / 60);
    }
    run(car, 24, { x: -sign, y: 1 });
    assert.ok(Math.abs(car.x) < 4);
    close(car.speed, 21);
    let hits = 0;
    for (let i = 0; i < 60; i++) if (drive(car, push).bumped) hits++;
    assert.equal(hits, 1);
  }
});

test('only an eligible boost edge spends charge, and a held button never repeats', () => {
  const car = createDriver();
  run(car, 60, gas);
  const press = { ...gas, action: true, pressed: true };
  assert.equal(drive(car, press).boosted, true);
  assert.equal(car.charge, 15);
  car.charge = 45;
  assert.equal(drive(car, press).boosted, false);
  run(car, 30, { ...gas, action: true });
  close(car.speed, 29);
  run(car, 100, { ...gas, action: true });
  assert.equal(car.boost, 0);
  assert.equal(car.charge, 45);
  close(car.speed, 21);
});

test('draft refills to the exact cost and caps at 100', () => {
  const car = createDriver();
  car.charge = 0;
  run(car, 149, gas, { draft: true });
  assert.equal(drive(car, { pressed: true }).boosted, false);
  drive(car, gas, { draft: true });
  assert.equal(car.charge, 30);
  assert.equal(drive(car, { pressed: true }).boosted, true);
  close(car.charge, 0);
  run(car, 600, gas, { draft: true });
  assert.equal(car.charge, 100);
});

test('drift needs a sustained bend at speed, then pays once on release', () => {
  const car = createDriver();
  run(car, 60, { ...slide, y: -1 }, corner);
  assert.equal(car.drift, 0);
  run(car, 90, slide);
  assert.equal(drive(car, gas).drifted, false);
  run(car, 10, slide, corner);
  assert.equal(drive(car, gas, corner).drifted, false);
  run(car, 60, slide, corner);
  assert.equal(car.drift, 1);
  assert.equal(car.boost, 0);
  run(car, 4, slide); // just past the exit
  const release = drive(car, gas);
  assert.ok(release.drifted && !release.boosted);
  assert.equal(car.charge, 45);
  assert.equal(car.drift, 0);
  assert.equal(drive(car, gas).drifted, false);
  run(car, 15, gas);
  assert.ok(car.speed > 26);
});

test('a hazard interrupts a charged drift, blocks spending and gives control back', () => {
  const car = createDriver();
  run(car, 60, gas);
  run(car, 45, slide, corner);
  assert.equal(car.drift, 1);
  car.stun = 0.5;
  for (let i = 0; i < 30; i++) {
    const result = drive(car, { x: 1, y: 1, pressed: true });
    assert.ok(!result.boosted && !result.drifted);
  }
  assert.equal(car.stun, 0);
  assert.equal(car.steer, 0);
  assert.equal(car.charge, 45);
  assert.equal(car.speed, 6);
  run(car, 60, gas);
  close(car.speed, 21);
  assert.equal(drive(car, { pressed: true }).boosted, true);
});

test('pad boost lasts exactly its allotted ticks and does not bill the player', () => {
  const car = createDriver();
  run(car, 60, gas);
  car.boost = 0.5;
  for (let i = 0; i < 30; i++) {
    assert.ok(car.boost > 0);
    assert.equal(drive(car, gas).boosted, false);
  }
  assert.equal(car.boost, 0);
  assert.equal(car.charge, 45);
  close(car.speed, 29);
  run(car, 60, { y: -1 });
  close(car.speed, 6);
});

test('ramp launch follows gravity 18 and lands exactly once without residual motion', () => {
  const car = createDriver();
  car.vy = 6.5;
  for (let tick = 1; tick <= 65; tick++) {
    const t = tick / 60;
    const event = drive(car, gas);
    close(car.air, Math.max(0, 6.5 * t - 9 * t * t));
    assert.equal(event.landed, tick === 44);
    if (tick >= 44) assert.equal(car.vy, 0);
  }
});

test('a plain snapshot replays identical inputs and events tick for tick', () => {
  const car = createDriver(-1);
  run(car, 72, slide, corner);
  const replay = JSON.parse(JSON.stringify(car));
  for (let i = 0; i < 240; i++) {
    const input = { x: i % 120 < 60 ? 1 : -1, pressed: i === 100, y: 1 };
    const road = { bend: i < 90 ? 0.7 : -1, draft: i > 50 };
    assert.deepEqual(drive(car, input, road), drive(replay, input, road));
    assert.deepEqual(car, replay);
  }
});
