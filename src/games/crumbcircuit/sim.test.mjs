import test from "node:test";
import assert from "node:assert/strict";
import { createCoopLockstep, MAX_PVP_TICK } from "../../coop-net.js";
import { driver } from "../../rival.js";
import { createReplay, record } from "../../replay.js";
import { checkReplay } from "../../verify-run.js";
import { course, COURSES, delta, LAPS, pawAt, WIDTH } from "./circuit.js";
import { createRace, LIGHTS, raceClock } from "./sim.js";

const dt = 1 / 60,
  gas = { y: 1 },
  brake = { y: -1 };
function launch(sim, a = {}, b = {}) {
  for (let i = 0; i < LIGHTS; i++) sim.update(dt, a, b);
}
function advance(sim, n, a = {}, b = {}) {
  for (let i = 0; i < n && !sim.ended; i++) sim.update(dt, a, b);
}
const courses = Object.keys(COURSES);

for (const stageId of courses) {
  test(stageId + " has a closed ribbon, forward inside edges and reachable pickups", () => {
    const track = course(stageId);
    assert.deepEqual(track.sample(0), track.sample(track.length));
    assert.ok(
      track.items.every(
        (item, i, items) =>
          item.d > 0 && item.d < track.length && Math.abs(item.x) < WIDTH && (!i || items[i - 1].d <= item.d),
      ),
    );
    for (let d = 0; d < track.length; d += 0.3) {
      for (const side of [-WIDTH, WIDTH]) {
        const a = track.sample(d, side),
          b = track.sample(d + 0.17, side);
        assert.ok((b.x - a.x) * a.dx + (b.z - a.z) * a.dz > 0, "folded edge at " + d);
      }
    }
    assert.ok(Math.abs(delta(track.length - 0.1, track.length) + 0.1) < 1e-6);
  });
  test(stageId + " can be driven, resumed and independently verified at the finish", () => {
    const options = { stageId, character: "jet", partner: "pop", difficulty: "standard" };
    const log = createReplay("crumbcircuit", "standard", options);
    const results = [];
    const sim = createRace({ options, seed: log.seed, finish: (result) => results.push(result) });
    const bot = driver(log, sim);
    for (let tick = 0; tick < MAX_PVP_TICK && !sim.ended; tick++) {
      sim.update(dt, record(log, bot(tick)));
      if (tick === 940) {
        const partial = checkReplay(log, { finished: false });
        assert.deepEqual(partial?.status, sim.status());
      }
    }
    assert.equal(results.length, 1);
    const {
      cars: [first],
    } = sim.inspect();
    assert.equal(first.lapTimes.length, LAPS);
    assert.equal(first.distance, sim.track.goal);
    assert.ok(first.jumps >= LAPS && first.drifts > 0 && first.buttons > 20);
    assert.equal(first.place, 1);
    assert.equal(sim.status().progress, 1);
    assert.deepEqual(checkReplay(log)?.result, results[0]);
    assert.equal(checkReplay(log, { score: results[0].score + 1 }), null);
    const end = sim.inspect();
    sim.update(dt, gas);
    assert.deepEqual(sim.inspect(), end);
    assert.equal(results.length, 1);
    sim.reset();
    assert.deepEqual(sim.inspect(), createRace({ options, seed: log.seed }).inspect());
  });
}

// Actual steering and button edges, from lights to tape. Each fixture varies
// only the driving line and the cadence of decisions, never the race state.
for (const [stageId, interval, phase, riskTolerance] of [
  ["toast", 10, 5, 0.99],
  ["sofa", 3, 1, 0.86],
  ["moon", 8, 0, 0.86],
  ["bath", 4, 0, 0.86],
]) {
  test(stageId + " can be won with all three stars on Expert in a verified solo replay", () => {
    const options = { stageId, difficulty: "expert", coopMode: "solo" };
    const log = createReplay("crumbcircuit", options.difficulty, options);
    const race = createRace({ seed: log.seed, options });
    const pilot = { traits: { riskTolerance } };
    let previous = {},
      held;
    for (let i = 0; i < MAX_PVP_TICK && !race.ended; i++) {
      if (!i || (i + phase) % interval === 0) held = race.botPolicy(0, pilot);
      const move = {
        ...held,
        pressed: !!held.action && !previous.action,
        altPressed: !!held.alt && !previous.alt,
      };
      race.update(dt, record(log, move));
      previous = move;
    }
    assert.equal(race.cars[0].place, 1);
    assert.equal(race.cars[0].stars, 3);
    assert.deepEqual(checkReplay(log)?.status, race.status());
  });
}

test("late throttle earns the start, holding it from red does not", () => {
  const sim = createRace({ options: { coopMode: "local2p" } });
  advance(sim, LIGHTS - 48, gas, {});
  advance(sim, 48, gas, gas);
  assert.equal(sim.cars[0].boost, 0);
  assert.ok(sim.cars[1].boost > 0);
  assert.equal(raceClock(3723), "1:02.05");
});

test("Pepper's warning precedes a real hit, the same lane is safe after recovery", () => {
  assert.equal(pawAt(37).warning, true);
  assert.equal(pawAt(37).hit, false);
  const hits = [];
  for (const time of [34, 83, 166]) {
    const sim = createRace();
    launch(sim);
    advance(sim, time);
    const c = sim.cars[0];
    const index = sim.track.items.findIndex((p) => p.kind === "paw");
    const paw = sim.track.items[index];
    c.x = paw.x;
    c.distance = paw.d - 0.02;
    c.next = index;
    c.rail = c.stun = 0;
    sim.update(dt, gas);
    hits.push(c.stun > 0);
  }
  assert.deepEqual(hits, [false, true, false]);
});

test("each driver gets a gold button once, even in a close pass", () => {
  const sim = createRace({ options: { coopMode: "local2p" } });
  launch(sim);
  const [a, b] = sim.cars;
  const item = sim.track.items[0];
  Object.assign(a, { x: item.x, distance: item.d - 0.04 });
  Object.assign(b, { x: item.x, distance: item.d - 2.42 });
  advance(sim, 1, gas, gas);
  assert.equal(a.buttons, 1);
  assert.equal(b.buttons, 0);
  advance(sim, 17, gas, gas);
  assert.equal(a.buttons, 1);
  assert.equal(b.buttons, 1);
});

test("drafting once shows the shared boost and accounts for its bonus on the results screen", () => {
  let result;
  const sim = createRace({
    options: { stageId: "toast", coopMode: "local2p", subMode: "coop" },
    finish: (value) => (result = value),
  });
  launch(sim);
  // Steer in behind P2, then accelerate out of the slipstream.
  advance(sim, 30, { x: 1 }, gas);
  advance(sim, 97, {}, gas);
  assert.match(sim.status().hint, /1 shared boost$/);
  // Separate the two drivers before they settle on the same outside line.
  // Three laps of identical inputs can legitimately earn a second relay.
  advance(sim, 90, brake, gas);
  advance(sim, 5910, gas, gas);
  assert.equal(sim.inspect().relays, 1);
  assert.match(result.detail, /1 shared boost \(\+75 pts\)$/);
  assert.equal(result.score, result.scores[0] + result.scores[1] + 75);
});

for (const subMode of ["versus", "coop"]) {
  test("separate " + subMode + " clients match local simulation, including order and final result", () => {
    const results = [],
      peers = [];
    const options = { subMode, stageId: "moon" };
    const local = createRace({
      options: { ...options, coopMode: "local2p" },
      finish: (v) => (results[2] = v),
    });
    for (let i = 0; i < 2; i++) {
      const sim = createRace({
        options: { ...options, coopMode: "online2p", localSlot: i },
        finish: (v) => (results[i] = v),
      });
      const link = createCoopLockstep({
        localSlot: i,
        send: (p) => {
          assert.ok(peers[1 - i].link.receiveRemote(p.tick, p.frames));
        },
      });
      peers.push({ link, sim });
    }
    for (let i = 0; i < MAX_PVP_TICK && !local.ended; i++) {
      const inputs = peers.map((p, slot) => p.sim.botPolicy(slot));
      for (let j = 0; j < 2; j++) peers[j].link.pushLocal(inputs[j]);
      const [x, y] = peers.map((p) => p.link.takeTick());
      assert.ok(x && y);
      assert.deepEqual(x, y);
      local.update(dt, x.p1, x.p2);
      for (const [j, { sim }] of peers.entries()) {
        const pair = j ? y : x;
        sim.update(dt, pair.p1, pair.p2);
        if (i % 52 === 0) assert.deepEqual(sim.inspect(), local.inspect());
      }
    }
    assert.ok(local.ended && results.every(Boolean));
    const [a, b] = local.cars;
    assert.ok(a.finishAt > 0 && b.finishAt > 0);
    assert.deepEqual(results[0], results[2]);
    assert.deepEqual(results[1], results[2]);
    assert.deepEqual(results[2].scores, [a.points, b.points]);
    if (subMode === "versus") {
      assert.equal(results[2].winner, a.finishAt < b.finishAt ? 0 : 1);
      assert.equal(local.inspect().relays, 0);
      assert.equal(peers[1].sim.status().score, b.points);
    } else {
      assert.equal(results[2].winner, undefined);
      assert.ok(local.inspect().relays > 0);
      assert.equal(results[2].score, a.points + b.points + local.inspect().relays * 75);
    }
  });
}

test("a departed driver gets deterministic AI steering while the other can finish", () => {
  const a = createRace({ options: { coopMode: "online2p" } }),
    b = createRace({ options: { coopMode: "online2p", localSlot: 1 } });
  for (const sim of [a, b]) {
    launch(sim);
    advance(sim, 121, gas, brake);
    advance(sim, MAX_PVP_TICK, gas, null);
    assert.ok(sim.ended && sim.cars[1].buttons > 10);
  }
  assert.deepEqual(a.inspect(), b.inspect());
});

test("a slow finisher gets a grace period and a single result", () => {
  const results = [];
  const sim = createRace({ options: { coopMode: "local2p" }, finish: (v) => results.push(v) });
  launch(sim);
  advance(sim, MAX_PVP_TICK, gas, brake);
  assert.ok(sim.cars[0].finishAt > 0);
  assert.equal(sim.cars[1].finishAt, 0);
  assert.equal(sim.tick - sim.inspect().firstHome, 900);
  assert.equal(results.length, 1);
  assert.match(results[0].detail, /DNF/);
  assert.equal(results[0].winner, 0);
});
