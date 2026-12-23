import test from "node:test";
import assert from "node:assert/strict";
import { runBotArenaMatch, generateBotFeedback, BOT_PERSONALITIES } from "../src/bot-arena.js";
import { validateSessionRecording, summarizeSessionRecording } from "../src/session-recorder.js";
import { createSimulation } from "../src/verify-run.js";

for (const gameId of ["frostline", "starvault", "sunspire", "ironveil", "ironroad", "wreckforge", "apexgt", "blockzero"])
  test(gameId + " personalities diverge and replay to the same score", async () => {
    const options = { gameId, bots: ["guardian", "trailblazer"] };
    const r = await runBotArenaMatch(options);
    assert.ok(validateSessionRecording(r));
    assert.equal(r.outcome, "finished");
    assert.equal(r.botFeedback.length, 2);
    assert.notEqual(r.botFeedback[0].score, r.botFeedback[1].score);
    for (const p of r.participants) {
      const sim = createSimulation({ game: gameId, seed: r.seed, difficulty: r.difficulty }, () => {});
      for (const e of r.events) if (e.kind === "input" && e.participantId === p.id) sim.update(1 / 60, e.input);
      assert.equal(sim.status().score, r.scores[p.id]);
      const feedback = generateBotFeedback(r, p);
      assert.deepEqual(
        feedback,
        r.botFeedback.find((f) => f.botId === p.id),
      );
      assert.ok(feedback.rank && feedback.highlights.length && feedback.suggestedImprovements.length);
    }
    assert.deepEqual(summarizeSessionRecording(r).anomalies, []);
  });
test("four actors complete one deterministic story together", async () => {
  const config = {
    gameId: "sunspire",
    mode: "story-roleplay",
    bots: ["guardian", "trailblazer", "scholar", "trickster"],
  };
  const a = await runBotArenaMatch(config);
  assert.deepEqual(await runBotArenaMatch(config), a);
  assert.equal(summarizeSessionRecording(a).dialogue.length, 12);
  assert.equal(new Set(Object.values(a.scores)).size, 1);
  assert.ok(a.botFeedback.every((f) => f.rank === 1 && f.detectedIssues.length === 0));
});
test("async agent receives isolated observations, records inputs and honors the step limit", async () => {
  let calls = 0;
  const r = await runBotArenaMatch({
    gameId: "coastline",
    maxSteps: 31,
    externalAgent: {
      async decide(o, p) {
        calls++;
        assert.ok(o.participantId && p.voiceStyle);
        p.name = "changed";
        return { x: 1, y: 1 };
      },
    },
  });
  assert.equal(calls, 4);
  assert.equal(r.outcome, "step-limit");
  assert.equal(r.events.filter((e) => e.kind === "input" && e.input.x === 1).length, 62);
  assert.ok(BOT_PERSONALITIES.every((p) => p.name !== "changed"));
});
test("an external bot can voice an NPC and the next lead receives its line", async () => {
  const roles = [];
  const r = await runBotArenaMatch({
    gameId: "sunspire",
    mode: "story-roleplay",
    maxSteps: 2,
    externalAgent: async (o) => {
      roles.push(o.role);
      if (o.role === "npc") return { dialogue: "The seal fell under the cart." };
      assert.match(o.npcDialogue, /cart/);
      return { x: -1, y: 1 };
    },
  });
  assert.deepEqual(roles, ["npc", "player"]);
  assert.match(summarizeSessionRecording(r).dialogue[0].text, /cart/);
});
for (const gameId of ["afterglow", "skyloom", "coastline", "ionwake", "breakwater"])
  test(gameId + " completes without outside controllers", async () => {
    const r = await runBotArenaMatch({ gameId, seed: 721 });
    assert.equal(r.outcome, "finished");
    assert.ok(r.botFeedback.every((f) => f.score > 0 && f.detectedIssues.length === 0));
  });

test("human controls and three opponents are recorded separately", async () => {
  const r = await runBotArenaMatch({
    gameId: "ionwake",
    mode: "human-vs-bots",
    bots: ["guardian", "scholar", "trickster"],
    maxSteps: 9,
    humanInput: () => ({ x: -1 }),
  });
  assert.equal(r.botFeedback.length, 3);
  assert.equal(r.events.filter((e) => e.kind === "input" && e.participantId === "human" && e.input.x === -1).length, 9);
  await assert.rejects(runBotArenaMatch({ gameId: "ionwake", mode: "story-roleplay" }));
});
