import test from "node:test";
import assert from "node:assert/strict";
import { courseRecords, splitDelta } from "./records.js";
import { createRace, LIGHTS } from "./sim.js";

function memory() {
  const m = new Map();
  return { getItem: (k) => m.get(k), setItem: (k, v) => m.set(k, v) };
}

function run(time, first, second, result) {
  return {
    ended: true,
    two: false,
    track: { id: "toast" },
    cars: [
      { finishAt: LIGHTS + time, lapTimes: [first, second, time - first - second], place: 5, ...result },
    ],
  };
}

test("collected stars survive a slower run but the comparison uses one fastest race per level", () => {
  const storage = memory(),
    book = courseRecords("standard", storage);
  const a = book.finish(run(2300, 800, 762, { hoopRolls: 2, place: 2 }));
  assert.deepEqual(a, { time: 2300, splits: [800, 1562], stars: [true, false, true], faster: true });
  const b = book.finish(run(2400, 744, 764, { perfects: 2 }));
  assert.equal(b.faster, false);
  const best = courseRecords("standard", storage).read("toast");
  assert.deepEqual(best, { time: 2300, splits: [800, 1562], stars: [true, true, true] });
  assert.equal(courseRecords("expert", storage).read("toast"), null);
  assert.equal(book.read("moon"), null);
  assert.equal(splitDelta(best, { lap: 2, lastLap: 770 }, 790), -0.5);
  assert.equal(splitDelta(best, { lap: 3, lastLap: 1622 }, 1624), 1);
  assert.equal(splitDelta(best, { lap: 3, lastLap: 1622 }, 1811), null);
  assert.equal(splitDelta(best, { lap: 3, lastLap: 1622, finishAt: 2350 }, 1654), null);
});

test("incomplete or two-player finishes never overwrite a local solo time", () => {
  const store = memory(),
    book = courseRecords("relaxed", store);
  const race = createRace({ options: { difficulty: "relaxed" } });
  assert.equal(book.finish(race), null);
  for (let i = 0; i < 6000 && !race.ended; i++) race.update(1 / 60, race.botPolicy(0));
  const result = book.finish(race);
  assert.equal(result.time, race.cars[0].finishAt - LIGHTS);
  assert.equal(result.stars.filter(Boolean).length, race.cars[0].stars);
  assert.equal(book.finish({ ...race, two: true }), null);
  const dnf = run(0, 0, 0, { finishAt: 0 });
  assert.equal(book.finish(dnf), null);
  assert.equal(book.read("toast").time, result.time);
});

test("bad or blocked browser storage cannot break a race or leak invalid times into the HUD", () => {
  const book = courseRecords("standard", {
    getItem: () => JSON.stringify({ time: 3000, splits: [1400, 800], stars: [true, true, true] }),
    setItem() {
      throw Error("storage disabled");
    },
  });
  assert.equal(book.read("toast"), null);
  book.finish(run(2100, 700, 721, { place: 1 }));
  assert.equal(book.read("toast").time, 2100);
  assert.equal(book.read("sofa"), null);
});
