import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { createRun } from "./course.js";
import { createAsset, createGame } from "./index.js";

const dt = 1 / 60;
const neutral = { x: 0, y: 0 };
function trial(difficulty = "standard", seed = 413) {
  const results = [],
    sounds = [];
  const run = createRun({ seed, difficulty, sound: (s) => sounds.push(s), finish: (r) => results.push(r) });
  return { run, results, sounds };
}

test("an unattended run spends chances, finishes once, then resets cleanly", () => {
  const { run, results, sounds } = trial();
  const initial = run.inspect();
  const play = (seconds) => {
    for (let i = 0; i < 60 * seconds; i++) run.update(dt, neutral);
  };
  play(5);
  assert.equal(run.state.chances, 3);
  assert.equal(run.state.collected, 6);
  assert.equal(run.state.streak, 0);
  assert.equal(results.length, 0);
  play(20);
  assert.equal(run.state.chances, 0);
  assert.ok(run.status().progress < 1);
  assert.equal(results.length, 1);
  assert.equal(results[0].score, run.status().score);
  assert.equal(sounds.filter((s) => s === "lose").length, 1);
  run.reset();
  assert.deepEqual(run.inspect(), initial);
  play(25);
  assert.deepEqual(results[1], results[0]);
});

test("the prompts allow a perfect run on all three difficulties at every speed", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const scores = [];
    for (const y of [-1, 0, 1]) {
      const { run, results, sounds } = trial(difficulty, 9012);
      const chances = run.state.chances;
      for (let frame = 0; frame < 7200 && !results.length; frame++) {
        const target = run.route.letters[run.state.letter];
        const x = target ? Math.sign(target.lane - run.state.lane) : 0;
        const { hint } = run.status();
        run.update(dt, { x, y, pressed: hint === "Jump now", altPressed: hint === "Slide now" });
      }
      assert.equal(run.status().progress, 1);
      assert.equal(run.state.chances, chances);
      assert.equal(run.state.collected, run.route.letters.length);
      assert.equal(run.state.hazard, run.route.hazards.length);
      assert.equal(results.length, 1);
      assert.equal(sounds.at(-1), "win");
      scores.push(results[0].score);
    }
    assert.ok(scores[0] < scores[1] && scores[1] < scores[2]);
  }
});

test("lane taps, held turns, jump buffering, and a slide use separate inputs", () => {
  const { run } = trial();
  const step = (input) => run.update(dt, { ...neutral, ...input });
  step({ x: -1 });
  assert.equal(run.state.lane, -1);
  for (let i = 0; i < 24; i++) step({ x: 1 });
  assert.equal(run.state.lane, 1);
  step({ altPressed: true });
  assert.ok(run.state.slide > 0);
  step({ pressed: true });
  assert.ok(run.state.y > 0);
  assert.equal(run.state.slide, 0);
  for (let i = 0; i < 48; i++) step({});
  assert.ok(run.state.vy < 0);
  step({ pressed: true });
  for (let i = 0; i < 7; i++) step({});
  assert.ok(run.state.vy > 0);
  assert.equal(run.state.chances, 3);
});

test("scene stays finite in both orientations and releases only its own objects", () => {
  for (const quality of ["low", "high"]) {
    const camera = new THREE.PerspectiveCamera(57, 16 / 9, 0.1, 900),
      scene = new THREE.Scene();
    const marker = new THREE.Group();
    scene.add(marker);
    const game = createGame({
      scene,
      camera,
      quality,
      seed: 88,
      options: { difficulty: "standard" },
      reducedMotion: quality === "low",
      sound() {},
      finish() {},
    });
    const start = game.inspect(),
      hips = scene.getObjectByName("Hips"),
      scarf = scene.getObjectByName("Scarf");
    const initialScarf = scarf.geometry.attributes.position.array.slice();
    game.render(0.05, "ready");
    if (quality === "low") assert.deepEqual(scarf.geometry.attributes.position.array, initialScarf);
    for (let frame = 0; frame < 56; frame++) {
      game.update(dt, { ...neutral, pressed: frame === 0 });
      game.render(dt, "play");
      if (frame === 24) {
        assert.ok(game.inspect().height > 1.85);
        assert.ok(Math.abs(hips.rotation.y) > 0.2);
        camera.aspect = 9 / 18;
      }
    }
    game.render(0, "paused");
    assert.equal(game.inspect().height, 0);
    assert.ok(hips.position.y < 0.84);
    assert.ok(camera.projectionMatrix.elements.every(Number.isFinite));
    scene.updateMatrixWorld(true);
    scene.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), o.name));
    game.reset();
    game.render(0, "ready");
    assert.deepEqual(game.inspect(), start);
    game.dispose();
    assert.deepEqual(scene.children, [marker]);
    assert.equal(camera.fov, 57);
    assert.equal(scene.fog, null);
  }
});

test("an independently recolored courier exports to GLB with named joints", async () => {
  const a = createAsset("#ff1300"),
    b = createAsset("#35ccee");
  const colors = (obj) => obj.getObjectByName("Scarf").geometry.attributes.color.array;
  assert.notDeepEqual(colors(a), colors(b));
  // Node has Blob but lacks the browser FileReader used by GLTFExporter.
  const browserReader = globalThis.FileReader;
  if (!browserReader)
    globalThis.FileReader = class {
      async readAsArrayBuffer(blob) {
        this.result = await blob.arrayBuffer();
        this.onloadend();
      }
    };
  try {
    const bytes = await new GLTFExporter().parseAsync(b, { binary: true });
    const view = new DataView(bytes);
    assert.equal(view.getUint32(0, true), 0x46546c67);
    assert.equal(view.getUint32(8, true), bytes.byteLength);
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, view.getUint32(12, true))));
    assert.equal(doc.asset.version, "2.0");
    const names = doc.nodes.map((node) => node.name);
    for (const joint of ["Hips", "Jacket", "Head", "ThighL", "ShinR", "GloveL", "BootR", "Scarf"])
      assert.ok(names.includes(joint));
    assert.ok(doc.meshes.every((mesh) => mesh.primitives.every((p) => p.attributes.COLOR_0 !== undefined)));
    assert.ok(!doc.buffers[0].uri);
  } finally {
    if (!browserReader) delete globalThis.FileReader;
  }
});
