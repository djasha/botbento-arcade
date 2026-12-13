import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { createGame, createAsset } from "./index.js";
import { Race, LANE, LIMIT, LENGTH } from "./race.js";

const step = 1 / 60;
function ticks(race, count, input = {}) {
  for (let i = 0; i < count; i++) race.update(step, input);
}

test("the opening is safe, passes score once, and a rear hit becomes stable following", () => {
  const sounds = [];
  const race = new Race({ seed: 9, sound: s => sounds.push(s) });
  ticks(race, 180);
  const start = race.inspect();
  assert.equal(start.passes, 2);
  assert.equal(start.hits, 0);
  assert.equal(start.score, 3 * Math.floor(start.distance) + 500 + 600);
  assert.equal(start.boost, 100);
  ticks(race, 600);
  assert.equal(race.inspect().hits, 1);
  assert.equal(race.inspect().streak, 0);
  assert.equal(race.inspect().passes, 2);
  assert.deepEqual(sounds, ["coin", "coin", "hit"]);
  assert.match(race.status().hint, /Change lane/);
  const lead = race.inspect().cars.find(c => c.x === 0 && c.gap > 0 && c.gap < 12);
  assert.ok(lead && lead.gap > 4.55);
});

test("touch boost discharges, steering reaches a lane, and braking overrides thrust", () => {
  const race = new Race({ seed: 9 });
  ticks(race, 99, { action: true });
  assert.ok(race.inspect().speed > 60 && race.inspect().boost < 75);
  ticks(race, 23, { x: 1, action: true });
  ticks(race, 58, { action: true });
  assert.ok(Math.abs(race.inspect().x - LANE) < 0.1);
  assert.equal(race.inspect().passes, 3);
  assert.equal(race.inspect().hits, 0);
  const previous = race.inspect();
  ticks(race, 15, { action: true, alt: true });
  assert.ok(race.inspect().speed < previous.speed);
  assert.ok(!race.inspect().boosting && race.inspect().boost > previous.boost);
});

test("timeout is terminal and reset restores the complete opening state", () => {
  const reports = [];
  const game = new Race({ seed: 48, finish: f => reports.push(f) });
  const opening = game.inspect();
  ticks(game, 60 * 100);
  const ended = game.inspect();
  assert.equal(ended.finished, true);
  assert.equal(ended.time, 0);
  assert.match(game.status().hint, /^0:00/);
  assert.equal(reports[0].title, "Out of time");
  assert.equal(reports[0].score, game.status().score);
  ticks(game, 60, { action: true, x: -1 });
  assert.equal(reports.length, 1);
  assert.deepEqual(game.inspect(), ended);
  game.reset();
  assert.deepEqual(game.inspect(), opening);
});

// Use only visible gaps and ordinary controls. No modified timers or movement.
function drive(race) {
  let lane = 0;
  for (let tick = 0; tick < 7200; tick++) {
    const state = race.inspect();
    if (state.finished) return;
    const near = state.cars.filter(c => c.gap >= -10 && c.gap < 38);
    if (near.some(c => c.x === lane)) {
      lane = [0, LANE, -LANE].find(x =>
        Math.abs(x - state.x) < 5.1 && !near.some(c => c.x === x)) ?? lane;
    }
    const x = Math.abs(lane - state.x) > 1 ? Math.sign(lane - state.x) : 0;
    race.update(step, { x, y: 1, action: state.boost > 36 || state.boosting });
    assert.ok(Math.abs(state.x) <= LIMIT && state.boost >= 0 && state.boost <= 100);
    assert.ok(!near.some(c => Math.abs(state.x - c.x) < 1.98 && Math.abs(c.gap) < 4.54));
  }
  assert.fail("the race did not end");
}

test("all three modes can finish and replaying a seed reproduces the result", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const reports = [];
    const race = new Race({ seed: 9, options: { difficulty }, finish: f => reports.push(f) });
    drive(race);
    const first = race.inspect();
    assert.equal(reports.length, 1);
    assert.equal(reports[0].title, "Coast clear");
    assert.equal(first.distance, LENGTH);
    assert.equal(race.status().progress, 1);
    assert.match(race.status().hint, /passes$/);
    assert.ok(first.passes > 20 && first.score > 3 * LENGTH + first.passes * 500);
    race.reset();
    drive(race);
    assert.deepEqual(race.inspect(), first);
    assert.deepEqual(reports[1], reports[0]);
  }
});

test("both viewport shapes fit the car and rendering does not advance physics", () => {
  const camera = new THREE.PerspectiveCamera(50, 1);
  const scene = new THREE.Scene();
  const game = createGame({ scene, camera, quality: "low", seed: 9, options: {} });
  const before = game.inspect();
  for (const aspect of [16 / 9, 0.44]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    game.render(step, "ready");
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    const point = new THREE.Vector3();
    const model = scene.getObjectByName("Mistral GT");
    for (const mesh of model.children.filter(m => m.isMesh)) {
      const positions = mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(camera);
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1);
      }
    }
  }
  game.render(0, "paused");
  assert.deepEqual(before, game.inspect());
  ticks(game, 15, { action: true });
  game.render(step, "play");
  assert.ok(game.status().score > 0);
  game.reset();
  assert.deepEqual(before, game.inspect());
  game.dispose();
  assert.equal(scene.environment, null);
});

test("the reusable car has complete geometry, independent paint and a valid binary glTF", async () => {
  const first = createAsset("#112233");
  const second = createAsset("#ffcc44");
  assert.notEqual(first.getObjectByName("Lacquer").material, second.getObjectByName("Lacquer").material);
  assert.equal(first.getObjectByName("Lacquer").material.color.getHexString(), "112233");
  for (const mesh of first.children) {
    const g = mesh.geometry;
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.index.array.every(i => i < g.attributes.position.count));
    const normal = new THREE.Vector3();
    for (let i = 0; i < g.attributes.normal.count; i++) {
      const len = normal.fromBufferAttribute(g.attributes.normal, i).length();
      assert.ok(Math.abs(len - 1) < 0.001);
    }
  }
  // Three's exporter uses the browser FileReader API to read Blob contents.
  // Node supplies Blob.arrayBuffer(), so bridge that single call in this test.
  const original = globalThis.FileReader;
  if (!original) globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  try {
    const bytes = await new GLTFExporter().parseAsync(first, { binary: true });
    const glb = new DataView(bytes);
    assert.equal(glb.getUint32(0, true), 0x46546c67);
    assert.equal(glb.getUint32(4, true), 2);
    assert.equal(glb.getUint32(8, true), bytes.byteLength);
    const manifest = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, glb.getUint32(12, true))));
    assert.ok(manifest.meshes.length >= 5);
    assert.ok(manifest.materials.some(m => m.name === "Tail ribbon"));
  } finally {
    if (!original) delete globalThis.FileReader;
  }
});
