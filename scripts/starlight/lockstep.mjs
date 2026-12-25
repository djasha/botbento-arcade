// Run in the integrated arcade or pass the Wave 0 source directory as argument 1.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { meta } from "../../src/games/starlight/meta.js";
import { botPolicy, createSimulation, SHOW_TICKS } from "../../src/games/starlight/sim.js";

const src = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + "/") : new URL("../../src/", import.meta.url);
const { createCoopLockstep } = await import(new URL("coop-net.js", src));
const { coopConfig, coopOptions } = await import(new URL("coop.js", src));
const config = coopConfig({ id: "starlight", coop: meta.coop });
assert.deepEqual(config.modes, ["coop", "versus"]);
assert.equal(config.twoOnly, true);

for (const subMode of config.modes) {
  const pending = [[], []], results = [], step = 1 / 60;
  const games = [0, 1].map(localSlot => createSimulation({
    ...coopOptions(config, { coopMode: "online2p", localSlot, subMode }), seed: 721,
    finish: result => { results[localSlot] = result; },
  }));
  for (const game of games) assert.equal(game.state.versus, subMode === "versus");
  const peers = games.map((_, localSlot) => createCoopLockstep({
    localSlot, send: msg => pending[1 - localSlot].push(msg),
  }));
  // Each seat decides from its own last confirmed state. Vary delivery in both
  // directions, then compare states whenever the two clients reach the same tick.
  let checks = 0;
  for (let frame = 0; frame <= SHOW_TICKS + 20 && (!results[0] || !results[1]); frame++) {
    for (const [i, peer] of peers.entries()) {
      const s = games[i].state, b = botPolicy(s, .8, i);
      peer.pushLocal({ ...b, pressed: b.action && !s.players[i].a, altPressed: b.alt && !s.players[i].b });
    }
    for (const [i, peer] of peers.entries()) {
      if (frame % (3 + i) === 0) for (const m of pending[i].splice(0)) assert.ok(peer.receiveRemote(m.tick, m.frames));
      while (!games[i].state.ended && peer.tickDue) {
        const pair = peer.takeTick();
        if (!pair) break;
        assert.equal(pair.aiFallback, false);
        games[i].update(step, pair.p1, pair.p2);
      }
    }
    if (games[0].state.tick === games[1].state.tick) {
      assert.deepStrictEqual(games[0].state, games[1].state);
      checks++;
    }
  }
  assert.ok(checks > 100 && results[0] && results[1]);
  assert.deepStrictEqual(results[0], results[1]);
  assert.deepStrictEqual(games[0].state, games[1].state);
  const { score, scores, winner } = results[0];
  assert.ok(score > 0);
  if (subMode === "versus") {
    assert.equal(winner, scores[0] === scores[1] ? null : Number(scores[1] > scores[0]));
    assert.equal(score, scores[0]);
  } else {
    assert.equal(winner, null);
    assert.equal(score, scores[0] + scores[1] + games[0].state.team);
  }
  console.log(subMode, games[0].state.tick, "ticks,", checks, "identical checkpoints,", results[0].scores);
}
