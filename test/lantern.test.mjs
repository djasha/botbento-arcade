import test from "node:test";
import assert from "node:assert/strict";
import {
  opening,
  decode,
  encode,
  lit,
  start,
  hint,
  score,
  readSave,
  spin,
  grow,
  join,
  adjacent,
  steps,
  validate,
  build,
  random,
} from "../src/lantern/board.js";

function finish(board) {
  let progress = start(board),
    indexes = [];
  assert.equal(score(board, progress), 0);
  assert.ok(lit(board, progress.positions).size >= 2);
  for (let i = 0; i < board.solved.length * 3 && !score(board, progress); i++) {
    const idx = hint(board, progress);
    assert.notEqual(idx, -1);
    indexes.push(idx);
    const after = spin(board, progress, idx);
    assert.notEqual(after, progress);
    progress = after;
  }
  assert.ok(score(board, progress) > 0);
  assert.equal(lit(board, progress.positions).size, board.solved.length);
  assert.equal(spin(board, progress, 1), progress);
  assert.deepEqual(readSave(board, JSON.stringify(progress)), progress);
  return indexes;
}
test("Arcade Director's opening can be solved in eight taps", () => {
  assert.equal(encode(opening), "v1-148-2eac2d4543d53a91");
  assert.equal(lit(opening, start(opening).positions).size, 5);
  assert.equal(finish(opening).length, 8);
  let s = start(opening);
  assert.equal(spin(opening, s, 8), s);
  for (const index of finish(opening)) s = spin(opening, s, index, true);
  assert.equal(score(opening, s), 1600);
});
test("every generated and rewired scene stays connected and playable", () => {
  const r = random(744);
  for (const n of [4, 5, 6])
    for (let k = 0; k < 55; k++) {
      let g = grow(k % 3, n, k);
      assert.deepEqual(g, grow(k % 3, n, k));
      for (let j = 0; j < 3; j++) {
        assert.deepEqual(decode(encode(g)), g);
        finish(g);
        const i = Math.floor(r() * g.solved.length);
        const d = steps.find(
          (b) => adjacent(i, b, n) >= 0 && !(g.solved[i] & b),
        );
        if (d === undefined) continue;
        const original = JSON.stringify(g),
          next = join(g, i, adjacent(i, d, n));
        assert.notDeepEqual(next, g);
        assert.equal(JSON.stringify(g), original);
        g = validate(next);
      }
    }
});
test("board codes cannot include extra parameters, missing branches or loops", () => {
  for (const invalid of [
    null,
    {},
    "",
    "v1-144-0",
    "v1-14z-2eac2d4543d53a91",
    encode(opening) + "\n",
    encode(opening) + "&x=1",
    encode(opening).replace("2ea", "3ea"),
    "v1-147-" + "f".repeat(16),
    "v1-045-" + "1".repeat(25),
    "v1-147-" + "0".repeat(60),
  ])
    assert.equal(decode(invalid), null);
  assert.throws(() => build(1, 4, 0, Array(15).fill([0, 1])));
  const g = grow(0, 4, 3);
  assert.equal(join(g, 3, 4), g);
});
test("damaged saves never strand a player in an invalid puzzle", () => {
  const base = start(opening);
  assert.deepEqual(readSave(opening, JSON.stringify(base)), base);
  for (const data of [
    "",
    null,
    "{}",
    JSON.stringify({ ...base, positions: opening.solved }),
    JSON.stringify({ ...base, hints: 20 }),
    JSON.stringify({ ...base, moves: -1 }),
    JSON.stringify({
      ...base,
      positions: base.positions.map((n, i) => (i === 7 ? 9 : n)),
    }),
  ]) {
    assert.deepEqual(readSave(opening, data), base);
  }
});
