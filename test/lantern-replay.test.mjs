import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { collection, levels } from "../src/catalog.js";
import { opening, start, hint } from "../src/lantern/board.js";
import {
  HINT,
  UNDO,
  MAX_ACTIONS,
  MAX_UNDO,
  createLanternReplay,
  recordLanternAction,
  checkLanternReplay,
} from "../src/lantern/replay.js";
import { body, matchCourse, playerId, table } from "../worker/board.js";

const OPENING_PIVOTS = [1, 4, 5, 6, 7, 9, 11, 15];
const GAMES = new Set(collection.map((g) => g.id));

function makeBoard() {
  const db = new DatabaseSync(":memory:");
  return {
    scores: table({
      exec(sql, ...values) {
        return db.prepare(sql).all(...values);
      },
    }),
    db,
  };
}

test("validates the opening puzzle manual solve with server-calculated score", () => {
  const run = createLanternReplay();
  for (const tile of OPENING_PIVOTS) recordLanternAction(run, tile);

  const result = checkLanternReplay(run);
  assert.deepEqual(result, {
    score: 2800,
    moves: 8,
    hints: 0,
    actions: 8,
  });
});

test("supports hint actions (16) and applies cumulative hint costs", () => {
  const allHints = checkLanternReplay({ v: 1, actions: Array(8).fill(HINT) });
  assert.deepEqual(allHints, {
    score: 1600,
    moves: 8,
    hints: 8,
    actions: 8,
  });

  // 1 hint resolves the first mismatched tile along lit(opening), then manual turns finish the rest.
  const firstHint = hint(opening, start(opening));
  assert.equal(firstHint, 6);
  const mixed = checkLanternReplay({
    v: 1,
    actions: [HINT, ...OPENING_PIVOTS.filter((tile) => tile !== firstHint)],
  });
  assert.deepEqual(mixed, {
    score: 2650,
    moves: 8,
    hints: 1,
    actions: 8,
  });
});

test("supports undo (17), preserves cumulative moves and hints, and caps undo history at 60", () => {
  // Extra manual turn + undo + finish -> 9 moves, 0 hints -> 2800 - 1*35 = 2765
  const withManualUndo = checkLanternReplay({
    v: 1,
    actions: [0, UNDO, ...OPENING_PIVOTS],
  });
  assert.deepEqual(withManualUndo, {
    score: 2765,
    moves: 9,
    hints: 0,
    actions: 10,
  });

  // Hint + undo + manual solve -> 9 moves, 1 hint -> 2800 - 1*35 - 1*150 = 2615
  const withHintUndo = checkLanternReplay({
    v: 1,
    actions: [HINT, UNDO, ...OPENING_PIVOTS],
  });
  assert.deepEqual(withHintUndo, {
    score: 2615,
    moves: 9,
    hints: 1,
    actions: 10,
  });

  // Undo immediately after completion is allowed, then re-completing works.
  const undoAfterWin = checkLanternReplay({
    v: 1,
    actions: [...OPENING_PIVOTS, UNDO, OPENING_PIVOTS.at(-1)],
  });
  assert.deepEqual(undoAfterWin, {
    score: 2765,
    moves: 9,
    hints: 0,
    actions: 10,
  });

  // 64 turns on tile 0 (16 full rotations) leaves 60 undoable states; 60 undos returns to start (after 4 turns = 1 full rotation).
  const okUndoCap = checkLanternReplay({
    v: 1,
    actions: [...Array(64).fill(0), ...Array(MAX_UNDO).fill(UNDO), ...OPENING_PIVOTS],
  });
  assert.equal(okUndoCap?.moves, 72);
  assert.equal(okUndoCap?.score, 560);

  // 61st undo exceeds the 60-position history cap and must be rejected.
  const overUndoCap = checkLanternReplay({
    v: 1,
    actions: [...Array(64).fill(0), ...Array(MAX_UNDO + 1).fill(UNDO), ...OPENING_PIVOTS],
  });
  assert.equal(overUndoCap, null);
});

test("rejects malformed payloads, impossible turns, extra totals, oversized runs, unfinished runs, and post-win turns", () => {
  // Malformed payloads
  for (const bad of [
    null,
    undefined,
    42,
    "run",
    [],
    {},
    { v: 1 },
    { actions: OPENING_PIVOTS },
    { v: 2, actions: OPENING_PIVOTS },
    { v: "1", actions: OPENING_PIVOTS },
    { v: 1, actions: "123" },
    { v: 1, actions: [] },
    { v: 1, actions: [1, 4, 5, 6, 7, 9, 11, 15.5] },
    { v: 1, actions: [1, 4, 5, 6, 7, 9, 11, -1] },
    { v: 1, actions: [1, 4, 5, 6, 7, 9, 11, 18] },
    { v: 1, actions: [1, 4, 5, 6, 7, 9, 11, "15"] },
    { v: 1, actions: new Array(8) },
  ]) {
    assert.equal(checkLanternReplay(bad), null);
  }

  // Extra claimed total / unexpected keys
  assert.equal(checkLanternReplay({ v: 1, actions: OPENING_PIVOTS, score: 9999 }), null);
  assert.equal(checkLanternReplay({ v: 1, actions: OPENING_PIVOTS, total: 9999 }), null);
  assert.equal(checkLanternReplay({ v: 1, actions: OPENING_PIVOTS, layout: "custom" }), null);

  // Impossible turn: rotating spring tile (index 8)
  assert.equal(opening.spring, 8);
  assert.equal(checkLanternReplay({ v: 1, actions: [opening.spring, ...OPENING_PIVOTS] }), null);

  // Undo with no history
  assert.equal(checkLanternReplay({ v: 1, actions: [UNDO, ...OPENING_PIVOTS] }), null);
  assert.equal(checkLanternReplay({ v: 1, actions: [0, UNDO, UNDO, ...OPENING_PIVOTS] }), null);

  // Unfinished runs
  assert.equal(checkLanternReplay({ v: 1, actions: OPENING_PIVOTS.slice(0, -1) }), null);
  assert.equal(checkLanternReplay({ v: 1, actions: [...OPENING_PIVOTS, UNDO] }), null);

  // Turns after completion (except undo)
  assert.equal(checkLanternReplay({ v: 1, actions: [...OPENING_PIVOTS, 0] }), null);
  assert.equal(checkLanternReplay({ v: 1, actions: [...OPENING_PIVOTS, HINT] }), null);

  // Max actions boundary: 1024 accepted, 1025 rejected
  const maxValid = [...Array(MAX_ACTIONS - OPENING_PIVOTS.length).fill(0), ...OPENING_PIVOTS];
  assert.equal(maxValid.length, MAX_ACTIONS);
  const atLimit = checkLanternReplay({ v: 1, actions: maxValid });
  assert.equal(atLimit?.score, 100);
  assert.equal(atLimit?.actions, MAX_ACTIONS);

  const overLimit = [...Array(MAX_ACTIONS - OPENING_PIVOTS.length + 4).fill(0), ...OPENING_PIVOTS];
  assert.ok(overLimit.length > MAX_ACTIONS);
  assert.equal(checkLanternReplay({ v: 1, actions: overLimit }), null);

  // One over limit (1025)
  const oneOver = [0, UNDO, ...Array(MAX_ACTIONS - OPENING_PIVOTS.length - 1).fill(0), ...OPENING_PIVOTS];
  assert.equal(oneOver.length, MAX_ACTIONS + 1);
  assert.equal(checkLanternReplay({ v: 1, actions: oneOver }), null);
});

test("restricts Lantern route to /v1/board/lantern/standard only while preserving existing games", () => {
  const room = "a".repeat(32);
  assert.deepEqual(matchCourse("/v1/board/lantern/standard", GAMES, levels), {
    kind: "board",
    game: "lantern",
    difficulty: "standard",
    room: false,
  });

  for (const denied of [
    "/v1/board/lantern/relaxed",
    "/v1/board/lantern/expert",
    "/v1/board/lantern/custom",
    `/v1/board/lantern/standard/${room}`,
    "/v1/race/lantern/standard",
    `/v1/race/lantern/standard/${room}`,
    `/v1/race/lantern/expert/${room}`,
  ]) {
    assert.equal(matchCourse(denied, GAMES, levels), null);
  }

  assert.deepEqual(matchCourse("/v1/board/coastline/standard", GAMES, levels), {
    kind: "board",
    game: "coastline",
    difficulty: "standard",
    room: false,
  });
  assert.deepEqual(matchCourse(`/v1/race/ionwake/expert/${room}`, GAMES, levels), {
    kind: "race",
    game: "ionwake",
    difficulty: "expert",
    room: true,
  });
});

test("integrates with board table: opt-in POST, best-score upsert, DELETE, and 50-row cap", async () => {
  const { scores, db } = makeBoard();
  const key = "cd".repeat(24);
  const id = await playerId(key, "lantern/standard");
  assert.ok(id);
  assert.notEqual(id, await playerId(key, "coastline/standard"));

  const parRun = { v: 1, actions: OPENING_PIVOTS };
  const hintRun = { v: 1, actions: Array(8).fill(HINT) };

  // Request body parsing under existing limit
  const payload = { key, run: parRun };
  const parsed = await body(
    new Request("https://example.test/v1/board/lantern/standard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
  assert.deepEqual(parsed, payload);

  // Reject non-standard lantern difficulties in board.submit
  assert.equal(scores.submit(id, parRun, "lantern", "relaxed"), null);
  assert.equal(scores.submit(id, parRun, "lantern", "expert"), null);
  assert.equal(scores.submit(id, { ...parRun, score: 9999 }, "lantern", "standard"), null);

  // Submit hint run (1600), then better par run (2800), then worse hint run (kept at 2800)
  const first = scores.submit(id, hintRun, "lantern", "standard");
  assert.equal(first?.score, 1600);
  assert.deepEqual(Object.keys(first.rows[0]), ["rank", "name", "score"]);
  assert.ok(!JSON.stringify(first).includes(id));
  assert.ok(!JSON.stringify(first).includes(key));

  const better = scores.submit(id, parRun, "lantern", "standard");
  assert.equal(better?.score, 2800);
  assert.equal(scores.read()[0].score, 2800);

  scores.submit(id, hintRun, "lantern", "standard");
  assert.equal(scores.read()[0].score, 2800);

  // Delete removes only that player
  scores.remove(id);
  assert.deepEqual(scores.read(), []);

  // Bounded 50 ranked rows with mixed valid scores
  const extraMovesRun = { v: 1, actions: [0, 0, 0, 0, ...OPENING_PIVOTS] }; // 2660
  for (let i = 0; i < 55; i++) {
    const pid = await playerId(i.toString(16).padStart(48, "0"), "lantern/standard");
    const run = i % 3 === 0 ? parRun : i % 3 === 1 ? extraMovesRun : hintRun;
    scores.submit(pid, run, "lantern", "standard");
  }
  const top = scores.read();
  assert.equal(top.length, 50);
  assert.equal(db.prepare("SELECT count(1) AS n FROM runs").get().n, 50);
  assert.deepEqual(
    top.map((r) => r.rank),
    Array.from({ length: 50 }, (_, i) => i + 1),
  );
  for (let i = 1; i < top.length; i++) {
    assert.ok(top[i - 1].score >= top[i].score);
  }
  assert.equal(top[0].score, 2800);
  assert.equal(top.at(-1).score, 1600);

  db.close();
});
