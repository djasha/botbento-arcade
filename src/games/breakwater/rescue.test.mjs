import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { meta } from "./meta.js";
import { createRescue } from "./rescue.js";

const { stations } = JSON.parse(readFileSync(new URL("./route.json", import.meta.url), "utf8"));
const dt = 1 / 60;

function setup(options = {}) {
  const sounds = [];
  const results = [];
  const game = createRescue({
    stations,
    sound: event => sounds.push(event),
    finish: result => results.push(result),
    ...options,
  });
  return { game, sounds, results };
}

function tick(game, count, input = {}) {
  for (let i = 0; i < count; i++) game.update(dt, input);
}

function run(game, steer) {
  for (let frame = 0; frame < 15000; frame++) {
    const state = game.inspect();
    if (state.distance === 865) return state;
    game.update(dt, steer(state));
  }
  assert.fail("Boat did not finish");
}

test("neutral cruise, HUD and independent snapshots", () => {
  const { game } = setup();
  assert.equal(meta.secondaryLabel,"Boost");
  assert.deepEqual(game.status(), {
    score: 0, primary: "0 / 8", secondary: "100%", progress: 0, hint: "Ahead · 100 m",
  });
  const snapshot = game.inspect();
  snapshot.x = 42;
  tick(game, 60);
  const state = game.inspect();
  assert.equal(state.x, 0);
  assert.equal(state.speed, 13);
  assert.ok(Math.abs(state.distance - 13) < 1e-9);
  assert.ok(Math.abs(state.elapsed - 1) < 1e-9);
  assert.equal(game.status().progress, state.distance / 865);
  tick(game, 402);
  assert.equal(game.status().hint, "Right · 105 m");
  assert.equal(game.status().primary, "1 / 8");
  assert.equal(game.status().score, 150);
});

test("steering eases in, coasts freely and leaves either boundary immediately", () => {
  for (const x of [-1, 1]) {
    const { game } = setup();
    tick(game, 1, { x });
    const first = game.inspect().vx * x;
    tick(game, 59, { x });
    assert.ok(first > 0 && first < game.inspect().vx * x);
    tick(game, 180);
    const resting = game.inspect().x * x;
    assert.ok(resting > 11 && resting < 13);
    tick(game, 360, { x });
    assert.equal(game.inspect().x, x * 60);
    assert.equal(game.inspect().vx, 0);
    tick(game, 1, { x: -x });
    assert.ok(Math.abs(game.inspect().x) < 60);
  }
});

test("brake, throttle, boost depletion, release and precision brake", () => {
  const { game } = setup();
  tick(game, 60, { y: -1 });
  assert.ok(game.inspect().speed > 0 && game.inspect().speed < 13);
  tick(game, 60, { y: 1 });
  const fast = game.inspect().speed;
  assert.ok(fast > 13);
  tick(game, 120, { action: true, y: 1 });
  assert.ok(game.inspect().speed > fast);
  assert.equal(game.status().secondary, "50%");
  tick(game, 180, { action: true });
  assert.equal(game.inspect().energy, 0);
  tick(game, 500);
  assert.equal(game.inspect().energy, 1);
  tick(game, 60, { alt: true, action: true, y: 1, x: 1 });
  const state = game.inspect();
  assert.ok(state.speed > 0 && state.speed < 5 && state.vx > 0 && state.vx <= 4);
  assert.equal(state.energy, 1);
});

test("deterministic steering lights all eight, earns combo bonuses and replays after reset", () => {
  const { game, sounds, results } = setup({ difficulty: "expert" });
  const start = game.inspect();
  const pilot = ({ passed, x }) => {
    const target = stations[passed]?.x ?? x;
    return { x: Math.max(-1, Math.min(1, (target - x) / 5)) };
  };
  const end = run(game, pilot);
  assert.equal(end.lit, 8);
  assert.equal(end.passed, 8);
  assert.equal(end.combo, 8);
  assert.equal(end.score, 8 * 150 + 25 * 28);
  assert.ok(Math.abs(end.elapsed - 865 / 13) < 1e-8);
  assert.deepEqual(sounds, [...Array(8).fill("coin"), "win"]);
  assert.equal(game.status().progress, 1);
  assert.equal(game.status().hint, "Finish · 0 m");
  tick(game, 100, { x: -1, action: true });
  assert.deepEqual(game.inspect(), end);
  assert.equal(results.length, 1);
  assert.equal(results[0].score, end.score);
  assert.ok(results[0].title && results[0].detail);
  game.reset();
  assert.deepEqual(game.inspect(), start);
  assert.deepEqual(run(game, pilot), end);
  assert.deepEqual(results, [results[0], results[0]]);
});

test("straight course includes the exact 8, 12 and 16 metre boundaries", () => {
  for (const [difficulty, lit] of [["relaxed", 5], ["standard", 3], ["expert", 2]]) {
    const { game } = setup({ difficulty });
    const end = run(game, () => ({}));
    assert.equal(end.passed, 8);
    assert.equal(end.lit, lit);
    if (difficulty === "standard") {
      assert.equal(end.combo, 1);
      assert.equal(end.score, 150 + 117 + 100);
    }
  }
});

test("pickup uses the crossing point even if the boat leaves range before the frame ends", () => {
  const { game } = setup({ stations: [{ distance: 0.1, x: -11.986 }] });
  tick(game, 1, { x: 1 });
  assert.ok(game.inspect().x + 11.986 > 12);
  assert.equal(game.inspect().lit, 1);
});

test("missing every buoy still reaches the finish and reports one loss", () => {
  const { game, sounds, results } = setup();
  const end = run(game, () => ({ x: 1 }));
  tick(game, 60);
  assert.equal(end.passed, 8);
  assert.equal(end.lit, 0);
  assert.equal(end.score, 0);
  assert.equal(end.combo, 0);
  assert.deepEqual(sounds, [...Array(8).fill("hit"), "lose"]);
  assert.equal(results.length, 1);
  assert.equal(results[0].score, 0);
});
