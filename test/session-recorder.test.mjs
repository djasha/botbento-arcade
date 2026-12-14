import test from "node:test";
import assert from "node:assert/strict";
import {
  createSessionRecorder,
  validateSessionRecording,
  summarizeSessionRecording,
  createSessionPlayback,
} from "../src/session-recorder.js";

function fixture() {
  const recorder = createSessionRecorder({
    gameId: "sunspire",
    mode: "story-roleplay",
    participants: [{ id: "p", name: "Vale", invite: "private" }],
  });
  const state = { scores: { p: 0 }, room: "private" };
  recorder.recordKeyframe(0, state);
  state.scores.p = 28;
  recorder.recordInput(1, "p", { x: 1, token: "private" });
  recorder.recordDecision(1, "p", { action: "walk", latencyMs: 8 });
  recorder.recordDecision(2, "p", { action: "walk", latencyMs: 2 });
  recorder.recordDialogue(2, "npc", "Scout", "https://example.invalid/#race=private");
  recorder.recordEvent(2, "arrive", { nested: { secret: "private", note: "a".repeat(32) } });
  recorder.recordKeyframe(3, state);
  assert.throws(() => recorder.recordEvent(1, "late", {}));
  return recorder.finalize({ scores: { p: 28 }, outcome: "finished" });
}
test("scrubs private data, snapshots state and summarizes latency, score and action diversity", () => {
  const r = fixture();
  assert.equal(validateSessionRecording(r), true);
  assert.doesNotMatch(JSON.stringify(r), /private|https|aaaaaa/);
  const report = summarizeSessionRecording(r);
  assert.deepEqual(report.scoreCurves.p, [
    { tick: 0, score: 0 },
    { tick: 3, score: 28 },
  ]);
  assert.deepEqual(report.decisions.p, { count: 2, averageLatencyMs: 5, diversity: 0.5 });
  assert.equal(report.winners[0].name, "Vale");
  assert.deepEqual(report.anomalies, []);
  r.scores.p = 18;
  assert.equal(summarizeSessionRecording(r).anomalies.length, 1);
});
test("rejects wrong schema, unordered ticks, unknown seats and private imports", () => {
  for (const mutate of [
    (r) => (r.schema = "x"),
    (r) => (r.events[0].tick = 4),
    (r) => (r.events[1].participantId = "missing"),
    (r) => (r.invite = "abc"),
  ]) {
    const r = fixture();
    mutate(r);
    assert.equal(validateSessionRecording(r), false);
    assert.throws(() => createSessionPlayback(r));
  }
});
test("seek and step reconstruct the same state after rewind", () => {
  const r = fixture(),
    p = createSessionPlayback(r);
  assert.equal(p.step().tick, 0);
  const end = p.seek(3);
  assert.ok(end.done);
  assert.equal(end.dialogue.length, 1);
  assert.deepEqual(p.seek(0).dialogue, []);
  p.step();
  p.step();
  assert.deepEqual(p.step().keyframe, end.keyframe);
});
