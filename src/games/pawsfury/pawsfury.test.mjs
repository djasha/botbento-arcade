import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFile } from "node:fs/promises";
import { createGame, createAsset } from "./index.js";
import { createSimulation } from "./sim.js";
import { meta } from "./meta.js";

const dt = 1 / 60;
function match(options = {}, hooks = {}) {
  return createSimulation({ seed: 1, options: { coopMode: "local2p", subMode: "versus", ...options }, ...hooks });
}
function advance(sim, ticks, first = {}, second = {}) {
  for (let i = 0; i < ticks; i++) sim.update(dt, first, second);
}

test("independent Bao statuettes export to valid binary glTF without a DOM", async () => {
  const asset = createAsset(),
    second = createAsset("#cc3300");
  assert(asset instanceof T.Group);
  assert.notEqual(asset.getObjectByName("Mask").geometry, second.getObjectByName("Mask").geometry);
  assert(asset.getObjectByName("Relic").visible);
  const old = globalThis.FileReader;
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend({ target: this });
    }
  };
  try {
    const bytes = await new GLTFExporter().parseAsync(asset, { binary: true });
    const glb = await new GLTFLoader().parseAsync(bytes, "");
    let vertices = 0;
    glb.scene.traverse((n) => {
      if (!n.isMesh) return;
      const { position, normal, color } = n.geometry.attributes;
      assert.equal(position.count, normal.count);
      assert(position.array.every(Number.isFinite));
      assert(color.array.every((v) => v >= 0 && v <= 1));
      vertices += position.count;
    });
    assert(vertices > 5000);
  } finally {
    if (old) globalThis.FileReader = old;
    else delete globalThis.FileReader;
  }
});

test("Blender bank has the joint surfaces for all five large fighters", async () => {
  const bin = await readFile(new URL("../../../public/pawsfury/sculpts.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bin).buffer, "");
  for (const key of ["bao", "shiba", "mochi", "kitsune", "tanuki"])
    for (const part of ["Head", "Ear", "Coat"]) assert(scene.getObjectByName(key + part)?.isMesh);
});

for (const subMode of ["coop", "versus"])
  test(subMode + " stays bit-exact across opposite online seats and render cadences", () => {
    const outputs = [[], []];
    const devices = [0, 1].map((localSlot) =>
      createGame({
        scene: new T.Scene(),
        camera: new T.PerspectiveCamera(56, localSlot ? 0.6 : 1.8, 0.08, 1800),
        options: { coopMode: "online2p", subMode, localSlot, stageId: "neon-dojo", character: "kitsune", partner: "mochi" },
        quality: localSlot ? "low" : "high",
        reducedMotion: !!localSlot,
        seed: 73,
        finish: (r) => outputs[localSlot].push(r),
      }),
    );
    const [a, b] = devices;
    for (let i = 0; i < 8000 && !outputs[0].length; i++) {
      const inputs = [a.botPolicy(0), a.botPolicy(1)];
      // Only direction signs, actions and button edges survive a digital wire.
      for (const input of inputs) {
        input.x = Math.sign(input.x || 0);
        input.y = Math.sign(input.y || 0);
      }
      if (i < 3) inputs.fill({});
      if (i > 180 && i < 245) inputs[1] = null;
      a.update(dt, ...inputs);
      b.update(dt, ...structuredClone(inputs));
      if (i % 23 === 0) a.render(0.04, "play");
      if (i % 51 === 0) b.render(0.01, "play");
      assert.deepEqual(a.inspect(), b.inspect(), "tick " + i);
    }
    assert.equal(outputs[0].length, 1);
    assert.deepEqual(outputs[0], outputs[1]);
    for (const game of devices) {
      game.reset();
      assert.equal(game.inspect().tick, 0);
      assert.equal(game.status().score, 0);
      game.dispose();
    }
  });

test("three-hit string, exact three-frame freeze and airborne launcher", () => {
  const sim = match(),
    [a, b] = sim.state.players;
  a.x = -0.67;
  b.x = 0.67;
  advance(sim, 1, { pressed: true });
  assert.equal(a.streak, 1);
  const d = b.x;
  advance(sim, 3);
  assert.equal(b.x, d);
  assert.equal(sim.state.time, 1);
  advance(sim, 14, { action: true });
  assert.equal(a.streak, 2);
  advance(sim, 17, { action: true });
  assert.equal(a.streak, 3);
  assert.equal(b.hp, b.max - 40);
  assert(b.vy > 0 && b.vx > 0.3);
});

test("all four specials, directional evade, neutral finisher and distinct projectiles", () => {
  for (const { id } of meta.coop.characters) {
    const sim = match({ character: id }),
      [a, b] = sim.state.players;
    a.x = -1;
    b.x = 1;
    advance(sim, 1, { altPressed: true });
    assert.equal(a.anim, "special");
    assert(a.inv > 0 && a.skill > 0);
    if (id === "kitsune") assert.equal(sim.state.shots.length, 3);
    if (id === "shiba") assert.equal(sim.state.shots[0].kind, "disc");
    advance(sim, 7);
    assert(b.hp < b.max);
  }
  const sim = match(),
    [a, b] = sim.state.players;
  advance(sim, 1, { x: -1, altPressed: true });
  assert.equal(a.anim, "roll");
  assert(a.inv > 0 && a.vx < 0);
  advance(sim, 21);
  a.x = -1;
  a.fury = 100;
  advance(sim, 1, { altPressed: true });
  assert.equal(a.anim, "ultimate");
  assert.equal(a.fury, 0);
  assert.equal(b.hp, b.max - 64);
});

for (const kind of ["crate", "bomb"])
  test(kind + " requires a fresh press to throw and damages the rival", () => {
    const sim = match(),
      [a, b] = sim.state.players;
    sim.state.props = [{ x: a.x, z: a.z, kind }];
    advance(sim, 15, { action: true });
    assert.equal(a.carry, kind);
    advance(sim, 1, { pressed: true });
    assert.equal(a.carry, "");
    assert.equal(sim.state.shots.length, 1);
    advance(sim, 13);
    assert(b.hp < b.max);
    assert.equal(sim.state.drops.length, kind === "crate" ? 1 : 0);
  });

test("high-five progress resets outside range and revives after sixty adjacent ticks", () => {
  const sim = match({ subMode: "coop" }),
    [a, b] = sim.state.players;
  sim.state.enemies = [];
  b.hp = 0;
  b.x = a.x;
  advance(sim, 20);
  assert.equal(b.revive, 20);
  b.x = 4;
  advance(sim, 1);
  assert.equal(b.revive, 0);
  b.x = a.x;
  advance(sim, 60);
  assert(b.hp > 0 && b.inv > 0);
  assert.equal(b.revive, 0);
});

test("alternating hits award a volley, simultaneous full meters cast Twin Dragon", () => {
  const sim = match({ subMode: "coop" }),
    [a, b] = sim.state.players;
  const target = sim.state.enemies[0];
  sim.state.enemies = [target];
  target.x = target.z = 0;
  a.x = -1.25;
  b.x = 1.25;
  advance(sim, 1, { pressed: true }, { pressed: true });
  assert.equal(sim.state.volleys, 1);
  assert(target.vy > 0);
  a.fury = b.fury = 100;
  advance(sim, 4, { altPressed: true }, { altPressed: true });
  assert(sim.state.team > 0);
  assert.equal(a.fury + b.fury, 0);
  assert.equal(sim.state.enemies.length, 0);
});

test("ring-out, stock respawn, versus victory and one-shot finish", () => {
  const done = [],
    sim = match({}, { finish: (r) => done.push(r) });
  for (let i = 2; i >= 0; i--) {
    const b = sim.state.players[1];
    b.x = 7.6;
    b.vx = 0.25;
    advance(sim, 1);
    assert.equal(b.stocks, i);
    advance(sim, 61);
    if (i) assert(b.hp === b.max && b.inv > 0);
  }
  assert.equal(done.length, 1);
  assert.equal(done[0].winner, 0);
  assert.equal(sim.status().progress, 1);
});

for (const { id } of meta.coop.stages)
  test("solo AI assists through four waves and defeats Mecha-Tanuki on " + id, () => {
    const done = [],
      sim = match({ coopMode: "solo", subMode: "coop", stageId: id }, { finish: (r) => done.push(r) });
    const visited = new Set();
    let boss = false;
    for (let i = 0; i < 6000 && !done.length; i++) {
      visited.add(sim.state.wave);
      boss ||= sim.state.enemies.some((b) => b.kind === "tanuki" && b.hp > 0);
      sim.update(dt, sim.botPolicy(0));
    }
    assert.deepEqual([...visited], [1, 2, 3, 4, 5]);
    assert(boss);
    assert(sim.state.points[1] > 0 && sim.state.volleys > 0);
    assert.match(done[0].title, /Mecha-Tanuki defeated/);
    assert.equal(sim.status().progress, 1);
  });

test("lantern launches an aerial, cannon accelerates, deck tilts and shock tile fires", () => {
  for (const { id } of meta.coop.stages) {
    const sim = match({ stageId: id }),
      [a] = sim.state.players;
    if (id === "neon-dojo") {
      a.x = a.z = 0;
      sim.state.time = 209;
      advance(sim, 1);
      assert(a.hp < a.max);
    } else {
      a.x = -5.3;
      a.z = -2.6;
      advance(sim, 1);
      assert(a.vy > 0);
      if (id === "sky-galleon") assert(a.vx > 0.5 && sim.state.tilt !== 0);
      advance(sim, 1, { pressed: true });
      assert.equal(a.anim, "aerial");
    }
  }
});

test("two controllers receive separate feedback and a disconnected first seat is replaced", () => {
  const feedback = [];
  const game = createGame({
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    options: {
      coopMode: "online2p",
      subMode: "versus",
      rumble: (...args) => feedback.push(args),
    },
  });
  game.update(dt, { altPressed: true }, { altPressed: true });
  assert.deepEqual(
    feedback.map((f) => f[0]),
    [0, 1],
  );
  for (let i = 0; i < 120; i++) game.update(dt, null, {});
  assert(game.inspect().players[1].hp < 105);
  game.dispose();
});

test("simultaneous versus jabs trade and neither controller gets first refusal", () => {
  const sim = match({ partner: "bao" }),
    [a, b] = sim.state.players;
  a.x = -0.7;
  b.x = 0.7;
  advance(sim, 1, { pressed: true }, { pressed: true });
  assert.equal(a.hp, a.max - 10);
  assert.equal(a.hp, b.hp);
  assert.equal(a.fury, b.fury);
});

test("a chest grants Fury and a dumpling restores health after the pickup delay", () => {
  const sim = match({ stageId: "sky-galleon" }),
    [a] = sim.state.players;
  const chest = sim.state.props.find((p) => p.kind === "chest");
  a.x = chest.x;
  a.z = chest.z;
  advance(sim, 1);
  assert.equal(sim.state.drops[0].kind, "star");
  assert.equal(a.fury, 0);
  advance(sim, 12);
  assert.equal(a.fury, 45);
  a.hp -= 40;
  sim.state.drops.push({ x: a.x, z: a.z, kind: "dumpling", life: 60 });
  advance(sim, 1);
  assert.equal(a.hp, a.max - 8);
});
