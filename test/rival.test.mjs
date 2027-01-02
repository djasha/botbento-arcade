import assert from "node:assert/strict";
import test from "node:test";
import { collection, levels } from "../src/catalog.js";
import { createRival, driver } from "../src/rival.js";
import { MAX_TICKS, createReplay, playback, record } from "../src/replay.js";
import { checkReplay, createSimulation } from "../src/verify-run.js";
import route from "../src/games/breakwater/route.json" with { type: "json" };

import { storyInput } from "../src/games/sunspire/story.js";
import { duelInput } from "../src/games/ironveil/duel.js";
import { pilot } from "../src/games/ironroad/sim.js";
import { pilot as washInput } from "../src/games/nitrowash/sim.js";
import { botPolicy as siegeInput } from "../src/games/wreckforge/sim.js";
import { botPolicy as apexInput } from "../src/games/apexgt/sim.js";
import { botPolicy as blockInput } from "../src/games/blockzero/proving.js";

const initial = { score: 0, progress: 0, finished: false };

function complete(rival) {
  for (let tick = 1; tick <= MAX_TICKS; tick++) {
    const state = rival.step();
    if (state.finished) return state;
  }
  assert.fail("Rival exceeded the replay time limit");
}

// Produce stronger standard races from real input changes, with no score overrides.
function challenger(id) {
  const log = createReplay(id);
  let result;
  const sim = createSimulation(log, final => { result = final; });
  function submit(input) {
    if (!result) sim.update(1 / 60, record(log, input));
  }
  if (["bentokitchen", "crumbcircuit", "kazedrift", "turbokart", "pawsfury", "mosslight", "starlight"].includes(id)) {
    const quick = driver(log, sim, { weights: { reaction: 4 }, traits: { riskTolerance: .8 } });
    while (!result && log.ticks < MAX_TICKS) submit(quick(log.ticks));
  } else if (id === "coastline") {
    // Save the standard driving line, then spend reserve boost on the final straight.
    const original = createRival(id);
    complete(original);
    const line = original.exportReplay();
    playback(line, {
      reset() {},
      update(_, input) {
        const remaining = line.ticks - log.ticks;
        submit({ ...input, action: remaining <= 30, pressed: remaining === 30 });
      },
      status() {},
    });
  } else {
    let prevA = false, prevB = false;
    while (!result && log.ticks < MAX_TICKS) {
      const s = sim.inspect();
      if (id === "sunspire") {
        const move=storyInput(s,s.need);
        submit({...move,pressed:!!move.action,altPressed:!!move.alt});
      } else if (id === "ironveil") {
        const move = duelInput(s, 0.95, true);
        submit({ ...move, pressed: !!move.action && !prevA, altPressed: !!move.alt && !prevB });
        prevA = !!move.action;
        prevB = !!move.alt;
      } else if (id === "ironroad" || id === "nitrowash") {
        const move = (id === "ironroad" ? pilot : washInput)(s, { fast: true });
        submit({ ...move, pressed: move.action && !prevA, altPressed: move.alt && !prevB });
        prevA = move.action;
        prevB = move.alt;
      } else if (id === "wreckforge") {
        const move = siegeInput(s, 1);
        submit({ ...move, pressed: !!move.action && !prevA, altPressed: !!move.alt && !prevB });
        prevA = !!move.action;
        prevB = !!move.alt;
      } else if (id === "apexgt") {
        const move = apexInput(s, { skill: 1, reaction: 1 });
        submit({ ...move, pressed: move.action && !prevA, altPressed: move.alt && !prevB });
        prevA = move.action;
        prevB = move.alt;
      } else if (id === "blockzero") {
        const move = blockInput(s, 1);
        submit({ ...move, pressed: !!move.action && !prevA, altPressed: !!move.alt && !prevB });
        prevA = !!move.action;
        prevB = !!move.alt;
      } else if (id === "skyloom") {
        const offset = s.targetX - s.x - .087 * s.vx;
        submit({ x: Math.abs(offset) > .3 ? Math.sign(offset) : 0, alt: true, altPressed: !log.ticks });
      } else if (id === "frostline" || id === "starvault") {
        const aim = s.target - s.x - .11*s.vx;
        submit({ x: Math.abs(aim)<.3 ? 0 : Math.sign(aim), y:1, action:true, pressed:!log.ticks });
      } else if (id === "ionwake") {
        const aim = s.goldX - s.x - s.vx * .116;
        submit({ x: Math.abs(aim)<.3 ? 0 : Math.sign(aim), y:1, action:true, pressed:!log.ticks });
      } else if (id === "afterglow") {
        const target = sim.route.letters[sim.state.letter];
        const { hint } = sim.status();
        const action = hint === "Jump now", alt = hint === "Slide now";
        submit({ x: target ? Math.sign(target.lane - s.lane) : 0, y: 1, action, alt, pressed: action, altPressed: alt });
      } else {
        const next = route.stations[s.passed];
        const error = next ? next.x - s.x - .158 * s.vx : 0;
        submit({ x: Math.abs(error) > .11 ? Math.sign(error) : 0 });
      }
    }
  }
  return log;
}

for (const { id } of collection) {
  test(id + " learns only a stronger verified line and can race a slower guest exactly", () => {
    const better = challenger(id);
    const best = createRival(id, "standard", { bestReplay: JSON.stringify(better) });
    assert.equal(best.source, "best");
    const verified = checkReplay(better);
    const base = createRival(id);
    const baseline = complete(base);
    assert.ok(verified.score > baseline.score);
    assert.equal(complete(best).score, verified.score);
    assert.deepEqual(best.exportReplay(), better);
    assert.deepEqual(best.reset(), initial);
    assert.equal(complete(best).score, verified.score);

    const tie = createRival(id, "standard", { bestReplay: base.exportReplay() });
    assert.equal(tie.source, "bot");
    const slower = createReplay(id);
    let ended = false;
    const neutral = createSimulation(slower, () => { ended = true; });
    while (!ended && slower.ticks < MAX_TICKS) neutral.update(1 / 60, record(slower, {}));
    const guest = createRival(id, "standard", { replay: slower, bestReplay: better });
    assert.equal(guest.source, "replay");
    assert.equal(complete(guest).score, neutral.status().score);
    assert.deepEqual(guest.exportReplay(), slower);
    assert.ok(neutral.status().score < baseline.score);
    assert.equal(createRival(id, "standard", { bestReplay: slower }).source, "bot");
  });

  for (const difficulty of levels) {
    test(id + " " + difficulty + " completes, verifies and races identically from its recording", () => {
      const bot = createRival(id, difficulty);
      assert.equal(bot.source, "bot");
      assert.deepEqual(bot.snapshot(), initial);
      const first = bot.step();
      // Mosslight advances by lit lanterns, with no distance credit before the first one.
      if (id === "mosslight") assert.equal(first.progress, 0);
      else assert.ok(first.progress > 0);
      assert.deepEqual(bot.reset(), initial);
      assert.equal(bot.exportReplay().ticks, 0);
      const final = complete(bot);
      const log = bot.exportReplay();
      assert.ok(final.score > 0);
      assert.equal(final.progress, 1);
      assert.ok(log.runs.length > 1);
      assert.ok(log.runs.length < log.ticks);
      assert.equal(checkReplay(log, { game: id, difficulty })?.score, final.score);
      assert.deepEqual(bot.step(), final, "stepping past the end is a no-op");
      assert.deepEqual(bot.exportReplay(), log);

      const guest = createRival(id, difficulty, { replay: log });
      const total = log.ticks;
      log.runs.length = 0; // Neither the caller nor a second session can mutate the race.
      assert.deepEqual(bot.reset(), initial);
      for (let tick = 1; tick <= total; tick++) {
        const actual = bot.step();
        const played = guest.step();
        assert.equal(actual.score, played.score);
        assert.equal(actual.progress, played.progress);
        assert.equal(actual.finished, tick === total);
        assert.equal(actual.finished, played.finished);
        if (tick === 173) {
          const prefix = guest.exportReplay();
          assert.equal(prefix.ticks, tick);
          const progress = checkReplay(prefix, { finished: false });
          assert.equal(progress.score, actual.score);
          assert.equal(progress.status.progress, actual.progress);
          assert.equal(checkReplay(prefix), null);
        }
      }
      assert.deepEqual(bot.snapshot(), final);
      assert.deepEqual(guest.exportReplay(), bot.exportReplay());
      assert.deepEqual(guest.reset(), initial);
      assert.deepEqual(guest.step(), first);
    });
  }
}

test("incomplete, tampered, extended and wrong-edition races cannot replace the driver", () => {
  const bot = createRival("skyloom");
  bot.step();
  const partial = bot.exportReplay();
  complete(bot);
  const valid = bot.exportReplay();
  const extended = bot.exportReplay();
  record(extended, {});
  for (const replay of [
    "", "{", {}, partial, extended, { ...valid, score: 1 }, { ...valid, ticks: MAX_TICKS + 1 },
    { ...valid, difficulty: "expert" }, { ...valid, seed: valid.seed + 1 }, { ...valid, game: "breakwater" },
  ]) {
    assert.throws(() => createRival("skyloom", "standard", { replay }), TypeError);
    assert.equal(createRival("skyloom", "standard", { bestReplay: replay }).source, "bot");
  }
  assert.throws(() => createRival("unknown"), TypeError);
  assert.throws(() => createRival("skyloom", "unknown"), TypeError);
});
