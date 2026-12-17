import assert from "node:assert/strict";
import test from "node:test";
import { INTRO_TICKS, MAX_HP, MAX_METER, createDuel, duelInput } from "./duel.js";
import { DUEL_STAGES, FIGHTERS, pickFighter, pickStage } from "./roster.js";

const DT = 1 / 60;

function skipIntro(sim) {
  for (let i = 0; i <= INTRO_TICKS; i++) sim.update(DT, {});
  assert.equal(sim.inspect().phase, "fight");
}

function runSmart(difficulty = "standard", seed = 721) {
  let result = null;
  const sim = createDuel({ seed, difficulty, finish: (r) => { result = r; } });
  let prevA = false, prevB = false, prevProg = 0;
  for (let t = 0; t < 14400 && !result; t++) {
    const move = duelInput(sim.inspect(), 0.9, true);
    const input = { ...move, pressed: move.action && !prevA, altPressed: move.alt && !prevB };
    prevA = !!move.action;
    prevB = !!move.alt;
    sim.update(DT, input);
    const st = sim.status();
    assert.ok(st.progress >= prevProg, `progress regressed at tick ${t}`);
    prevProg = st.progress;
  }
  return { sim, result };
}

test("roster defines 4 original fighters and 3 stages with safe fallbacks", () => {
  assert.equal(FIGHTERS.length, 4);
  assert.equal(DUEL_STAGES.length, 3);
  assert.equal(pickFighter("nadia").id, "nadia");
  assert.equal(pickFighter("unknown").id, "kaelen");
  assert.equal(pickStage("storm-dojo").id, "storm-dojo");
  assert.equal(pickStage("unknown").id, "lantern-courtyard");
});

test("deterministic identical runs match across resets and finish with nondecreasing progress", () => {
  const a = runSmart("standard", 721);
  const b = runSmart("standard", 721);
  assert.ok(a.result, "match should finish inside MAX_TICKS");
  assert.deepEqual(a.result, b.result);
  assert.equal(a.sim.status().progress, 1);
  assert.equal(a.sim.status().score, a.result.score);
  assert.ok(a.result.score > 1500, `expected strong score, got ${a.result.score}`);

  a.sim.reset();
  assert.equal(a.sim.status().score, 0);
  assert.equal(a.sim.status().progress, 0);
  assert.equal(a.sim.inspect().hp, MAX_HP);
});

test("neutral AFK player finishes inside cap with zero score", () => {
  let result = null;
  const sim = createDuel({ seed: 721, difficulty: "standard", finish: (r) => { result = r; } });
  for (let t = 0; t < 14400 && !result; t++) sim.update(DT, {});
  assert.ok(result, "neutral match must conclude");
  assert.equal(result.score, 0);
  assert.equal(result.title, "Defeat");
});

test("special wave spawns a projectile and EX super spends 100 meter", () => {
  const sim = createDuel({ seed: 721, difficulty: "relaxed" });
  skipIntro(sim);
  sim.update(DT, { x: 1, alt: true, altPressed: true });
  for (let i = 0; i < 14; i++) sim.update(DT, {});
  assert.ok(sim.inspect().projectiles >= 1, "Forward+Special should launch an energy wave");

  sim.reset();
  skipIntro(sim);
  sim.state.fighters[0].meter = MAX_METER;
  sim.update(DT, { y: -1, alt: true, altPressed: true });
  assert.equal(sim.inspect().meter, 0, "EX super must consume full meter");
  assert.equal(sim.inspect().move, "super");
});

test("double-tap forward triggers a dash", () => {
  const sim = createDuel({ seed: 721, difficulty: "relaxed" });
  skipIntro(sim);
  sim.update(DT, { x: 1 });
  sim.update(DT, {});
  sim.update(DT, { x: 1 });
  assert.equal(sim.inspect().state, "dash");
});
