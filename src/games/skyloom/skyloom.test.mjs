import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { COUNT, FINISH, GAP, OUTER, course, flight, trackX } from "./flight.js";
import { createAsset, createGame } from "./index.js";

const DT = 1 / 60;
function steer({ targetX, x, vx }) {
  // Only ordinary digital steering. Anticipate the short coasting distance.
  return Math.sign(targetX - x - .087 * vx);
}

function play(game, controls, options = {}) {
  for (let i = 0; i < 60 * 160 && !game.inspect().done; i++) {
    game.update(DT, controls(game.inspect(), i));
    if (options.frame && i % options.frame === 0) game.render(DT * options.frame, "play");
  }
  assert.equal(game.inspect().done, true);
  assert.equal(game.status().progress, 1);
  assert.equal(game.inspect().distance, FINISH);
  return game.inspect();
}

test("a seed reproduces the arch positions and the guide threads every centre", () => {
  for (const level of ["relaxed", "standard", "expert"]) {
    const { gates } = course(8217, level);
    assert.deepEqual(gates, course(8217, level).gates);
    assert.notDeepEqual(gates, course(567, level).gates);
    assert.equal(gates.length, COUNT);
    gates.forEach((gate, i) => {
      assert.equal(gate.d, GAP * (i + 1));
      assert.ok(Math.abs(gate.x) < OUTER && gate.radius > 0);
      assert.equal(trackX(gates, gate.d), gate.x);
    });
  }
});

test("all arches are reachable with normal controls including Rush on expert", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    for (const seed of [0, 1, 127, 0xffffffff]) {
      const game = flight({ difficulty, seed });
      const standard = play(game, s => ({ x: steer(s) }));
      assert.equal(standard.passed, COUNT);
      assert.equal(standard.perfect, COUNT);
      assert.equal(standard.score, 6510);
      game.reset();
      const rush = play(game, s => ({ x: steer(s), alt: true }));
      assert.equal(rush.best, COUNT);
      assert.equal(rush.score, standard.score + COUNT * 30);
      assert.ok(rush.time < standard.time * .7);
    }
  }
});

test("misses break streaks, the player can recover and each run finishes only once", () => {
  const results = [], sounds = [];
  const game = flight({ finish: result => results.push(result), sound: sound => sounds.push(sound) });
  const initial = game.inspect();
  const neutral = play(game, () => ({ x: 0 }));
  assert.ok(neutral.passed > 1 && neutral.passed < game.level.goal);
  assert.ok(neutral.best < neutral.passed);
  assert.ok(sounds.includes("hit") && sounds.includes("lose"));
  game.update(DT, { x: 1, alt: true });
  assert.deepEqual(neutral, game.inspect());
  assert.equal(results.length, 1);
  assert.equal(results[0].score, neutral.score);
  game.reset();
  assert.deepEqual(game.inspect(), initial);
  play(game, s => ({ x: steer(s) }));
  assert.equal(results.length, 2);
  assert.ok(sounds.includes("win"));
  assert.equal(results[1].score, 6510);
});

test("Focus pulls toward the next arch, slows Rush and spends a limited charge", () => {
  const game = flight();
  for (let i = 0; i < 45; i++) game.update(DT, { x: 1, alt: true });
  const before = game.inspect();
  for (let i = 0; i < 59; i++) game.update(DT, { action: true, alt: true });
  const after = game.inspect();
  assert.ok(after.speed < before.speed);
  assert.ok(after.focus < before.focus);
  assert.ok(Math.abs(after.x) < Math.abs(before.x) * .3);
  assert.equal(game.state.rushing, false);
  for (let i = 0; i < 300; i++) game.update(DT, { action: true });
  assert.equal(game.state.focusing, false);
  assert.equal(game.state.spent, true);
  game.update(DT, {});
  assert.equal(game.state.spent, false);
  for (let i = 0; i < 200; i++) game.update(DT, { x: -1 });
  assert.equal(game.inspect().x, -OUTER);
});

test("a standalone GLB contains editable parts, unit normals and no external files", async () => {
  const asset = createAsset("#fa3163");
  const copy = createAsset("#004357");
  assert.notEqual(asset, copy);
  assert.ok(asset.getObjectByName("Port wing"));
  assert.ok(asset.getObjectByName("Starboard wing"));
  const v = new T.Vector3();
  asset.traverse(node => {
    if (!node.isMesh) return;
    const other = copy.getObjectByName(node.name);
    assert.notEqual(node.geometry, other.geometry);
    assert.notEqual(node.material, other.material);
    const { normal, position, color } = node.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite) && color.array.every(Number.isFinite));
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < .0005, node.name);
    }
  });
  // The exporter expects a browser FileReader. Node's Blob can supply the
  // same async bytes without a DOM, a browser session or a file on disk.
  const nativeReader = globalThis.FileReader;
  if (!nativeReader) globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend({ target: this });
    }
  };
  try {
    const binary = await new GLTFExporter().parseAsync(asset, { binary: true });
    const header = new DataView(binary);
    assert.equal(header.getUint32(0, true), 0x46546c67);
    assert.equal(header.getUint32(4, true), 2);
    assert.equal(header.getUint32(8, true), binary.byteLength);
    assert.ok(binary.byteLength < 1024 * 1024);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(binary, 20, header.getUint32(12, true))));
    assert.ok(doc.nodes.some(n => n.name === "Coral pennant"));
    assert.ok(doc.meshes.length > 5);
    assert.equal(doc.buffers.length, 1);
    assert.equal(doc.buffers[0].uri, undefined);
    assert.equal(doc.images, undefined);
  } finally {
    if (!nativeReader) delete globalThis.FileReader;
  }
});

test("both quality paths frame the ray, keep the same score, pause, restart and clean up", () => {
  for (const quality of ["low", "high"]) {
    const scene = new T.Scene();
    const fog = scene.fog = new T.Fog(0x777777, 4, 9);
    const camera = new T.PerspectiveCamera(60, .46, .1, 300);
    const game = createGame({ scene, camera, quality, reducedMotion: quality === "low", seed: 271 });
    const hero = scene.getObjectByName("The Glasswing");
    const buffers = new Set();
    scene.traverse(node => {
      if (node.geometry) buffers.add(node.geometry);
    });
    for (const g of buffers) for (const attr of Object.values(g.attributes)) {
      assert.ok(attr.array.every(Number.isFinite));
    }
    for (const aspect of [.44, .75, 1.33, 1.78, 2.17]) {
      camera.aspect = aspect;
      game.render(DT, "ready");
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      for (const x of [-3.2, 3.2]) {
        const tip = hero.localToWorld(new T.Vector3(x, .3, .11)).project(camera);
        assert.ok(Math.abs(tip.x) < .9 && Math.abs(tip.y) < .85);
      }
    }
    camera.aspect = quality === "low" ? .46 : 1.78;
    for (let i = 0; i < 10; i++) {
      game.update(DT, {});
      game.render(DT, "play");
    }
    const before = game.inspect(), position = hero.position.clone();
    game.render(DT, "paused");
    assert.deepEqual(game.inspect(), before);
    assert.ok(position.equals(hero.position));
    const result = play(game, s => ({x:steer(s)}), { frame: quality === "low" ? 4 : 2 });
    assert.equal(result.score, 6510);
    scene.traverse(node => {
      if (node.geometry) assert.ok(buffers.has(node.geometry));
      if (node.isInstancedMesh) assert.ok(node.count <= node.instanceMatrix.count);
    });
    game.reset();
    game.render(0,"ready");
    assert.equal(game.status().score, 0);
    assert.equal(game.status().progress, 0);
    game.dispose();
    assert.equal(scene.children.length, 0);
    assert.equal(scene.fog, fog);
    assert.equal(camera.fov, 60);
  }
});
