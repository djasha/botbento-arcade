import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createAsset, createGame } from "./index.js";
import { storyInput } from "./story.js";

function play(environment, stance) {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(),
    results = [],
    acts = new Set(),
    prompts = [];
  const game = createGame({
    scene,
    camera,
    options: { environment, character: "scout" },
    finish: (r) => results.push(r),
  });
  game.reset();
  game.render(0, "ready");
  const sky = scene.background.getHex();
  for (let tick = 0; tick < 1200 && !results.length; tick++) {
    const s = game.inspect(),
      move = storyInput(s, stance);
    acts.add(s.act);
    if (move.action) prompts.push(game.dialogue());
    game.update(1 / 60, { ...move, pressed: !!move.action, altPressed: !!move.alt });
  }
  game.update(1 / 60, {});
  game.render(0, "ended");
  assert.notEqual(scene.background.getHex(), sky);
  assert.deepEqual([...acts], [1, 2, 3]);
  assert.equal(results.length, 1);
  assert.equal(game.status().score, results[0].score);
  assert.equal(game.status().progress, 1);
  assert.deepEqual(game.inspect().choices, Array(6).fill(stance));
  game.reset();
  assert.equal(game.status().score, 0);
  return { score: results[0].score, prompts, sky };
}
test("three environments preserve deterministic story and transform on ignition", () => {
  const runs = ["golden-bazaar", "starlight-observatory", "mistwood-harbor"].map((e) => play(e, 0));
  assert.equal(new Set(runs.map((r) => r.sky)).size, 3);
  assert.equal(new Set(runs.map((r) => r.score)).size, 1);
  const bold = play("golden-bazaar", 2),
    trade = play("golden-bazaar", 1);
  assert.match(runs[0].prompts[3], /truce/);
  assert.match(bold.prompts[3], /Double/);
  assert.ok(runs[0].score > trade.score && trade.score > bold.score);
});
test("lantern is centered, independent indexed PBR geometry", () => {
  const a = createAsset(),
    b = createAsset();
  assert.notEqual(a.children[0].geometry, b.children[0].geometry);
  assert.ok(new THREE.Box3().setFromObject(a).getCenter(new THREE.Vector3()).length() < 0.05);
  let triangles = 0;
  a.traverse((m) => {
    if (m.isMesh) {
      assert.ok(m.material.isMeshStandardMaterial);
      triangles += m.geometry.index.count / 3;
    }
  });
  assert.ok(triangles > 2500);
});
