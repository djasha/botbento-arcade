import test from "node:test";
import assert from "node:assert/strict";
import { createRace, LIGHTS, ROLL_TICKS, SNAP_TICKS } from "./sim.js";
import { course, COURSES, rollerAt, KNOCK_UP, rollerHeight } from "./circuit.js";
import { createDriver, drive, DRIFT_READY } from "./handling.js";
import { stars, roomGoals } from "./challenges.js";

const dt = 1 / 60,
  gas = { y: 1 },
  paid = { y: 1, action: true, pressed: true },
  trick = { y: 1, alt: true, altPressed: true };
function rolling(options = {}) {
  const race = createRace({ options });
  for (let i = 0; i < LIGHTS; i++) race.update(dt, gas, gas);
  return race;
}
function approach(race, c, kind, x) {
  const next = race.track.items.findIndex((o) => o.kind === kind);
  const item = race.track.items[next];
  Object.assign(c, { x: x ?? item.x, next, distance: item.d - 0.04, speed: 21, vx: 0, boost: 0, stun: 0 });
  return item;
}

test("inside line covers more of a corner at the same wheel speed, mirrored in either direction", () => {
  for (const bend of [0.87, -0.87]) {
    const inner = createDriver(2.8 * Math.sign(bend)),
      outer = createDriver(-inner.x);
    inner.speed = outer.speed = 21;
    const a = drive(inner, gas, { bend }),
      b = drive(outer, gas, { bend });
    assert.equal(inner.speed, outer.speed);
    assert.ok(a.metres > b.metres * 1.14);
    assert.equal(drive(createDriver(2.4), gas).metres, drive(createDriver(-2.4), gas).metres);
  }
});

test("release during the first gold sparks beats waiting, with a single payout", () => {
  function release(late) {
    const s = rolling(),
      c = s.cars[0];
    Object.assign(c, {
      distance: 105,
      next: s.track.items.findIndex((o) => o.d > 111),
      speed: 21,
      drift: DRIFT_READY - 0.01,
    });
    s.update(dt, trick);
    assert.equal(c.snapUntil, s.tick + SNAP_TICKS);
    if (late) for (let i = 0; i < SNAP_TICKS; i++) s.update(dt, { ...gas, alt: true });
    s.update(dt, gas);
    const boost = c.boost;
    s.update(dt, gas);
    assert.equal(c.drifts, 1);
    assert.ok(c.boost < boost);
    return c;
  }
  const quick = release(false),
    late = release(true);
  assert.equal(quick.perfects, 1);
  assert.equal(late.perfects, 0);
  assert.ok(quick.boost > late.boost && quick.prize > late.prize);
});

test("a fresh tap on the jump earns one completed hoop roll and a landing boost", () => {
  function jump(inputTick) {
    const s = rolling(),
      c = s.cars[0];
    approach(s, c, "ramp");
    for (let i = 0; i < 55; i++) {
      s.update(dt, i === inputTick ? trick : gas);
      if (i === 14 && inputTick === 4) assert.ok(c.rollAt > 0 && s.tick - c.rollAt < ROLL_TICKS);
    }
    assert.equal(c.air, 0);
    assert.equal(c.jumps, 1);
    assert.equal(c.rings, 1);
    return c;
  }
  const early = jump(4),
    late = jump(34),
    none = jump(-1);
  assert.equal(early.hoopRolls, 1);
  assert.equal(early.rolls, 1);
  assert.equal(early.stars, 1);
  assert.equal(early.combo, 2);
  assert.ok(early.boost > 0.8);
  assert.equal(early.rollAt, 0);
  assert.equal(late.rolls, 0);
  assert.equal(late.prize, none.prize);
  assert.equal(none.boost, 0);
});

test("power passing needs a paid burst, protects teammates and cannot hit twice", () => {
  for (const subMode of ["versus", "coop"]) {
    const race = rolling({ coopMode: "local2p", subMode });
    const [a, b] = race.cars;
    Object.assign(a, { x: 0, distance: 0, speed: 21 });
    Object.assign(b, { x: 0.12, distance: 2.1, speed: 14 });
    race.update(dt, paid, gas);
    if (subMode === "coop") {
      assert.equal(a.passes, 0);
      assert.equal(b.stun, 0);
    } else {
      assert.equal(a.passes, 1);
      assert.ok(b.stun > 0);
      assert.ok(a.boost > 1.15, "slipstream should extend the paid burst");
      assert.equal(a.punchUntil, 0);
      for (let i = 0; i < 30; i++) race.update(dt, gas, gas);
      assert.equal(a.passes, 1);
    }
  }
});

test("a knocked ball clears the crossing for the following driver and drops on the same tick for everyone", () => {
  const race = rolling({ coopMode: "local2p", subMode: "versus" });
  const [a, b] = race.cars;
  const item = approach(race, a, "roller");
  a.x = rollerAt(item, 1);
  a.boost = 0.8;
  race.update(dt, gas, gas);
  assert.equal(a.stun, 0);
  assert.equal(race.knocks.get(item.d), 1);
  for (let i = 0; i < 10; i++) race.update(dt, gas, gas);
  approach(race, b, "roller", rollerAt(item, 12));
  race.update(dt, gas, gas);
  assert.equal(b.stun, 0);
  assert.ok(rollerHeight(11) > 1.3);
  assert.equal(rollerHeight(KNOCK_UP), 0);
  const other = rolling();
  approach(other, other.cars[0], "roller", rollerAt(item, 1));
  other.update(dt, gas);
  assert.ok(other.cars[0].stun > 0);
  assert.equal(other.knocks.size, 0, "cached course geometry must not carry a previous race's events");
  race.reset();
  assert.equal(race.knocks.size, 0);
});

for (const stageId of Object.keys(COURSES)) {
  test(stageId + " has real jump choices, three attainable stars and an advantage for active driving", () => {
    const track = course(stageId);
    for (const ramp of track.items.filter((o) => o.kind === "ramp")) {
      assert.ok(
        track.items.some((o) => o.kind === "sky" && o.x === ramp.x && Math.abs(o.d - ramp.d - 8.65) < 1e-6),
      );
    }
    const driver = {
      ...createDriver(),
      hoopRolls: 3,
      perfects: 2,
      passes: 1,
      bestCombo: 4,
      foamDrifts: 4,
      launches: 1,
      place: 1,
      finishAt: 0,
    };
    assert.equal(roomGoals(stageId).length, 3);
    assert.equal(stars(stageId, driver), 2);
    driver.finishAt = 1400;
    assert.equal(stars(stageId, driver), 3);
    const full = newRace(),
      cruise = newRace();
    function newRace() {
      return createRace({ options: { stageId, difficulty: "standard" } });
    }
    while (!full.ended) full.update(dt, full.botPolicy(0));
    while (!cruise.ended) cruise.update(dt, gas);
    assert.ok(full.tick < cruise.tick * 0.9);
    assert.ok(full.cars[0].place < cruise.cars[0].place);
    assert.ok(full.cars[0].hoopRolls > 0);
    assert.ok(cruise.cars[0].place > 1);
  });
}
