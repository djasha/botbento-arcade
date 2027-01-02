import assert from "node:assert/strict";
import test from "node:test";
import { collection, levels, seed } from "../src/catalog.js";
import { MAX_TICKS, MAX_REPLAY_BYTES, createReplay, record, pack, read, playback } from "../src/replay.js";
import { checkReplay } from "../src/verify-run.js";
import { Race } from "../src/games/coastline/race.js";
import { flight } from "../src/games/skyloom/flight.js";
import { createRun } from "../src/games/afterglow/course.js";
import { createRescue } from "../src/games/breakwater/rescue.js";
import { createRace as createFrostRace } from "../src/games/frostline/race.js";
import { createRace as createStarRace } from "../src/games/starvault/race.js";
import { createIonRace } from "../src/games/ionwake/race.js";
import route from "../src/games/breakwater/route.json" with { type: "json" };

import { createStory } from "../src/games/sunspire/story.js";
import { createDuel } from "../src/games/ironveil/duel.js";
import { createSimulation as createIronroadRace } from "../src/games/ironroad/sim.js";
import { createSimulation as createNitroWash } from "../src/games/nitrowash/sim.js";
import { createSimulation as createSiege } from "../src/games/wreckforge/sim.js";
import { createRace as createApexRace } from "../src/games/apexgt/sim.js";
import { createSimulation as createProvingRun } from "../src/games/blockzero/proving.js";

import { createSimulation as kitchen } from "../src/games/bentokitchen/sim.js";
import { createRace as crumbs } from "../src/games/crumbcircuit/sim.js";
import { createRace as kaze } from "../src/games/kazedrift/sim.js";
import { createRace as kart } from "../src/games/turbokart/sim.js";
import { createSimulation as brawl } from "../src/games/pawsfury/sim.js";
import { createSimulation as mosslight } from "../src/games/mosslight/sim.js";
import { createSimulation as starlight } from "../src/games/starlight/sim.js";

const dt = 1 / 60;

// Independent live run, with the same update and finish hooks as the player.
function trial(id, difficulty) {
  const results = [];
  const config = { seed, difficulty, sound() {}, finish: end => results.push(end) };
  const options = { difficulty, coopMode: "solo" };
  const game = {
    bentokitchen: () => kitchen({ ...config, options }),
    crumbcircuit: () => crumbs({ ...config, options }),
    kazedrift: () => kaze({ ...config, options }),
    turbokart: () => kart({ ...config, options }),
    pawsfury: () => brawl({ ...config, options }),
    mosslight: () => mosslight({ ...config, options }),
    starlight: () => starlight({ ...config, ...options }),
    sunspire: () => createStory(config),
    ironveil: () => createDuel(config),
    ironroad: () => createIronroadRace(config),
    nitrowash: () => createNitroWash(config),
    wreckforge: () => createSiege(config),
    apexgt: () => createApexRace(config),
    blockzero: () => createProvingRun(config),
    coastline: () => new Race({ ...config, options: { difficulty } }),
    skyloom: () => flight(config),
    afterglow: () => createRun(config),
    breakwater: () => createRescue({ ...config, stations: route.stations }),
    frostline: () => createFrostRace(config),
    starvault: () => createStarRace(config),
    ionwake: () => createIonRace(config),
  }[id]();
  return { game, results };
}

function input(frame) {
  return {
    x: [0, 1, 0, -1, 0, 0][Math.floor(frame / 47) % 6],
    y: [1, 0, -1, 0][Math.floor(frame / 117) % 4],
    action: frame % 161 < 61, pressed: frame % 161 === 0,
    alt: frame % 241 >= 220, altPressed: frame % 241 === 220,
  };
}

for (const { id } of collection) {
  for (const difficulty of levels) {
    test(id + " " + difficulty + " restores a held input, HUD, state and exact finish", () => {
      const live = trial(id, difficulty);
      const log = createReplay(id, difficulty);
      // Shorter duel transitions can now finish both rounds before tick 1001.
      const split = id === "afterglow" ? 183 : id === "ironveil" ? 510 : 1001;
      for (let i = 0; i < split; i++) live.game.update(dt, record(log, input(i)));
      assert.equal(live.results.length, 0);
      assert.equal(input(split).action, true);
      assert.equal(input(split).pressed, false);
      const save = pack(log);
      const text = JSON.stringify(save);
      const resumed = read(text, id, difficulty);
      const fresh = trial(id, difficulty);
      const expected = { game: id, difficulty, seed, ticks: split, score: live.game.status().score };
      assert.equal(checkReplay(text), null);
      assert.deepEqual(checkReplay(text, { finished: false }), {
        ...expected, status: live.game.status(), result: null,
      });
      assert.deepEqual(playback(resumed, fresh.game), live.game.status());
      assert.deepEqual(fresh.game.inspect(), live.game.inspect());
      while (!live.results.length && log.ticks < MAX_TICKS) {
        const sample = input(log.ticks);
        live.game.update(dt, record(log, sample));
        fresh.game.update(dt, record(resumed, sample));
      }
      assert.equal(live.results.length, 1);
      assert.deepEqual(fresh.results, live.results);
      assert.deepEqual(fresh.game.inspect(), live.game.inspect());
      assert.deepEqual(fresh.game.status(), live.game.status());
      assert.deepEqual(resumed, log);
      assert.equal(JSON.stringify(save), text, "continued recording cannot change the save");
      const final = pack(log);
      const score = live.results[0].score;
      assert.deepEqual(checkReplay(final, { game: id, difficulty, score }), {
        game: id, difficulty, seed, ticks: log.ticks, score, status: live.game.status(), result: live.results[0],
      });
      assert.equal(checkReplay(final, { score: score + 1 }), null);
      assert.equal(checkReplay(final, { finished: false }), null);
      assert.equal(checkReplay(final, { difficulty: difficulty === "expert" ? "standard" : "expert" }), null);
      // Remove one tick while keeping the length header and run encoding consistent.
      const short = pack(final);
      short.ticks--;
      if (short.runs.at(-1) < 512) short.runs.pop();
      else short.runs[short.runs.length - 1] -= 256;
      assert.ok(read(short));
      assert.equal(checkReplay(short), null);
      record(final, {});
      assert.equal(checkReplay(final), null);
      assert.equal(checkReplay(final, { finished: false }), null);
    });
  }
}

test("every digital direction, press, hold, rapid re-press and release round-trips at 60 Hz", () => {
  const log = createReplay("afterglow");
  const inputs = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
    for (const action of [false, true]) for (const alt of [false, true]) {
      for (const edge of [true, true, false, false]) {
        const sample = { x, y, action, alt, pressed: edge && action, altPressed: edge && alt };
        assert.equal(record(log, sample), sample);
        inputs.push(sample);
      }
    }
  }
  const actual = [];
  const target = {
    reset: () => { actual.length = 0; },
    update: (step, sample) => { assert.equal(step, dt); actual.push(sample); },
    status: () => actual,
  };
  assert.deepEqual(playback(read(JSON.stringify(pack(log))), target), inputs);
  assert.deepEqual(playback(log, target), inputs, "playback resets an already used simulation");
});

test("a complete rooftop delivery verifies with the actual finish bonus", () => {
  const { game, results } = trial("afterglow", "standard");
  const log = createReplay("afterglow");
  while (!results.length && log.ticks < MAX_TICKS) {
    const letter = game.route.letters[game.state.letter];
    const x = letter ? Math.sign(letter.lane - game.state.lane) : 0;
    const { hint } = game.status();
    const action = hint === "Jump now", alt = hint === "Slide now";
    game.update(dt, record(log, { x, action, alt, pressed: action, altPressed: alt }));
  }
  assert.equal(game.status().progress, 1);
  assert.deepEqual(checkReplay(log).result, results[0]);
});

test("the slowest boat run finishes within the cap, with only two input runs", () => {
  const { game, results } = trial("breakwater", "relaxed");
  const log = createReplay("breakwater", "relaxed");
  while (!results.length && log.ticks < MAX_TICKS) {
    game.update(dt, record(log, { alt: true, altPressed: !log.ticks }));
  }
  assert.ok(log.ticks > 210 * 60 && log.ticks < MAX_TICKS);
  assert.equal(log.runs.length, 2);
  assert.deepEqual(checkReplay(log).result, results[0]);
});

test("neutral saves compress and even a control change per tick fits the transport bound", () => {
  const log = createReplay("skyloom");
  for (let i = 0; i < 3600; i++) record(log, {});
  assert.equal(log.runs.length, 1);
  const dense = createReplay("breakwater");
  for (let i = 0; i < MAX_TICKS; i++) record(dense, { x: i % 2 ? 1 : -1 });
  const text = JSON.stringify(pack(dense));
  assert.ok(Buffer.byteLength(text) < MAX_REPLAY_BYTES);
  assert.deepEqual(read(text), dense);
  assert.throws(() => record(dense, {}), RangeError);
  assert.equal(read(" ".repeat(MAX_REPLAY_BYTES) + text), null);
});

test("reject invalid editions, payloads, durations, impossible controls and truncated logs before playback", () => {
  const log = createReplay("coastline");
  assert.equal(checkReplay(log, { finished: false }), null);
  record(log, {});
  record(log, {});
  assert.equal(read(log, "skyloom"), null);
  assert.equal(read(log, "coastline", "expert"), null);
  const invalid = [
    null, false, [], {}, "{", JSON.stringify(log).slice(0, -1),
    ...[
      { seed: seed + 1 }, { game: "unknown" }, { difficulty: "other" }, { v: 2 },
      { score: 1000 }, { ticks: -1 }, { ticks: 2.5 }, { ticks: "2" }, { ticks: MAX_TICKS + 1 },
      { runs: null }, { runs: [] }, { runs: [256] }, { runs: [768] }, { runs: [256, 256] },
      { runs: [0] }, { runs: [Infinity] }, { runs: [512.5] }, { runs: ["512"] }, { runs: [2 ** 32 + 512] },
      { runs: [512 + 3] }, { runs: [512 + 12] }, // Opposing directions.
      { runs: [512 + 64] }, { runs: [512 + 128] }, // Pressed but not down.
      { runs: [512 + 16] }, { runs: [512 + 32] }, // Held without a first press.
    ].map(change => ({ ...log, ...change })),
  ];
  for (const value of invalid) {
    assert.equal(read(value), null);
    assert.equal(checkReplay(value, { finished: false }), null);
    assert.throws(() => playback(value, { reset: () => assert.fail("reset invalid run") }), TypeError);
  }
  for (const sample of [{ x: 0.5 }, { y: NaN }, { pressed: 1 }, { pressed: true }, { alt: true }]) {
    assert.throws(() => record(log, sample), TypeError);
  }
  assert.equal(log.ticks, 2);
  assert.throws(() => createReplay("unknown"), TypeError);
  assert.throws(() => createReplay("skyloom", "other"), TypeError);
});
