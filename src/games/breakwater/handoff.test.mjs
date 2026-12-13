import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRescue } from "./rescue.js";

const { stations } = JSON.parse(readFileSync(new URL("./route.json", import.meta.url), "utf8"));
const DT = 1 / 60;

// Closed-loop pilot: reads the boat and next station, acts only through input.
function pilot(game) {
  const { x, vx, passed } = game.inspect();
  const target = stations[passed]?.x ?? x;
  return { x: Math.max(-1, Math.min(1, (target - x - vx * 0.3) / 4)), y: 0 };
}

test("expert handoff run, reset and empty boost", () => {
  const results = [];
  const game = createRescue({ stations, difficulty: "expert", finish: (r) => results.push(r) });
  const fresh = game.inspect();

  for (let frame = 0; frame < 6000 && !results.length; frame++) game.update(DT, pilot(game));

  const end = game.inspect();
  assert.equal(results.length, 1);
  assert.equal(end.distance, 865);
  assert.equal(end.passed, 8);
  assert.equal(end.lit, 8);
  assert.equal(results[0].score, end.score);
  assert.equal(game.status().score, end.score);

  for (let frame = 0; frame < 120; frame++) game.update(DT, { x: 1, action: true });
  assert.equal(results.length, 1);
  assert.deepEqual(game.inspect(), end);
  console.log(`expert score=${end.score} lit=${end.lit} elapsed=${end.elapsed.toFixed(1)}`);

  game.reset();
  assert.deepEqual(game.inspect(), fresh);

  const hold = (frames) => {
    for (let frame = 0; frame < frames; frame++) game.update(DT, { action: true });
  };
  hold(360);
  assert.equal(game.inspect().energy, 0);
  const emptySpeed = game.inspect().speed;
  hold(120);
  assert.equal(game.inspect().energy, 0, "held boost must not recharge");
  assert.ok(game.inspect().speed <= emptySpeed);
  assert.ok(Math.abs(game.inspect().speed - 13) < 0.1, "boost stops at empty");

  game.update(DT, {});
  assert.ok(game.inspect().energy > 0, "release recharges");
  assert.equal(results.length, 1);
});
