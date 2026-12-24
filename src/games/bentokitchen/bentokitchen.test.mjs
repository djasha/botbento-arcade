import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Scene, PerspectiveCamera, Vector3 } from "three";
import { createAsset, createGame } from "./index.js";
import { createSimulation, nearest, recipes, stages } from "./sim.js";
import { meta } from "./meta.js";

test("Momo, her workstation and independent rig are exportable without a browser", () => {
  assert.equal(typeof document, "undefined");
  const a = createAsset("#3cff33"),
    b = createAsset();
  assert.ok(a instanceof Group);
  assert.ok(a.getObjectByName("Hat") && a.getObjectByName("Eyes"));
  assert.notEqual(a.getObjectByName("Apron").children[0].geometry, b.getObjectByName("Apron").children[0].geometry);
  let meshes = 0;
  a.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.material.isMeshStandardMaterial);
    const pos = o.geometry.getAttribute("position");
    assert.ok(pos.count >= 3 && pos.array.every(Number.isFinite));
    meshes++;
  });
  assert.ok(meshes > 10);
  const size = new Box3().setFromObject(a).getSize(new Vector3());
  assert.ok(size.x > 2 && size.y > 1.8 && size.z > 2);
});

// Exercise the digital button edges and signed axes as transmitted by co-op.
function digital(input) {
  return {
    x: Math.sign(input.x || 0),
    y: Math.sign(input.y || 0),
    action: !!(input.pressed || input.action),
    alt: !!(input.altPressed || input.alt),
    pressed: !!input.pressed,
    altPressed: !!input.altPressed,
  };
}

for (const [index, { id }] of meta.coop.stages.entries()) {
  test(id + " • two-device lockstep across an entire shift, every available recipe and fever", () => {
    const host = createSimulation({ stageId: id, seed: 0x8127abfe });
    const peer = createSimulation({ options: { stageId: id, localSlot: 1 }, seed: 0x8127abfe });
    const initial = host.inspect(),
      served = new Set(),
      cooked = new Set(),
      events = new Set();
    let score = 0;
    for (let frame = 0; frame < 7200; frame++) {
      const stream = [digital(host.botPolicy(0)), digital(host.botPolicy(1))];
      const a = host.step(...stream),
        b = peer.step(...JSON.parse(JSON.stringify(stream)));
      assert.equal(a.score, b.score);
      assert.equal(a.served, b.served);
      for (const i of [0, 1]) {
        assert.equal(a.chefs[i].x, b.chefs[i].x);
        assert.equal(a.chefs[i].z, b.chefs[i].z);
      }
      if (frame % 90 === 0) assert.deepEqual(a, b);
      for (const e of a.events) {
        events.add(e.kind);
        if (e.kind === "done") cooked.add(e.item);
        if (e.kind === "serve") {
          assert.ok(e.points > recipes[e.dish].value);
          served.add(e.dish);
          score += e.points;
        }
      }
    }
    assert.equal(host.state.score, score);
    assert.equal(host.state.stars, 3);
    assert.equal(host.state.expired, 0);
    assert.deepEqual(served, new Set(stages[index].menu));
    for (const item of ["salmon", "peeled", "tempura", ...(index ? ["broth"] : [])]) assert.ok(cooked.has(item), item);
    for (const kind of ["pick", "chop", "sizzle", "plate", "serve", "fever", ...(index === 1 ? ["toss"] : [])])
      assert.ok(events.has(kind), kind);
    assert.deepEqual(host.state, peer.state);
    assert.ok(host.state.finished);
    host.step({ pressed: true });
    assert.deepEqual(host.state, peer.state);
    host.reset();
    assert.deepEqual(host.state, initial);
  });
  test(id + " • solo assistant works from neutral input, both seats can take over", () => {
    for (const seed of [0, 1, 42, 0xffffffff]) {
      const sim = createSimulation({ stageId: id, seed });
      let last = 0;
      for (let frame = 1; frame <= 7200; frame++) {
        const state = seed % 2 ? sim.step({}) : sim.step(null, {});
        if (state.events.some((e) => e.kind === "serve")) last = frame;
        assert.ok(frame - last < 1700, "no delivery in 28 seconds at " + frame);
      }
      assert.ok(sim.state.served >= 5);
      assert.equal(sim.state.expired, 0);
      assert.equal(sim.state.chefs[seed % 2 ? 0 : 1].hand, null);
    }
  });
}

// Human-style navigation using no internal mutators, teleports or bot targets.
function cook(stageId) {
  const sim = createSimulation({ stageId });
  const [p, q] = sim.state.chefs;
  const step = (a = {}, b = {}) => sim.step(a, b);
  function walk(key, slot = 0) {
    const player = slot ? q : p;
    const s = sim.state.stations.find((s) => s.key === key);
    for (let frame = 0; frame < 260; frame++) {
      if (nearest(sim.state, player) === s) return;
      const input = {
        x: Math.sign(s.x - player.x) * +(Math.abs(s.x - player.x) > 0.1),
        y: Math.sign(player.z - s.z) * +(Math.abs(s.z - player.z) > 0.1),
      };
      if (slot) step({}, input);
      else step(input);
    }
    assert.fail("could not reach " + key);
  }
  function take(key, slot = 0) {
    walk(key, slot);
    if (slot) step({}, { pressed: true });
    else step({ pressed: true });
  }
  return { sim, p, q, walk, step, take };
}

test("two cooks chop, fry, toss to a stationary teammate, plate and ring out the golden bento", () => {
  const { sim, p, q, walk, take, step } = cook("lantern-market");
  take("shrimp");
  walk("board");
  for (let j = 0; j < 34; j++) step({ alt: true });
  assert.equal(p.work, 34);
  step({ altPressed: true });
  assert.equal(p.hand, "peeled");
  walk("wok");
  for (let j = 0; j < 57; j++) step({ alt: true });
  assert.equal(p.hand, "tempura");
  const dx = q.x - p.x,
    dz = q.z - p.z;
  step({ x: dx / 6, y: -dz / 6, altPressed: true });
  assert.equal(p.hand, null);
  assert.equal(q.hand, "tempura");
  assert.ok(sim.state.events.some((e) => e.kind === "toss"));
  take("a", 1);
  take("fish");
  walk("board");
  for (let j = 0; j < 41; j++) step({ alt: true });
  assert.equal(p.hand, "salmon");
  take("a");
  take("garnish", 1);
  take("a", 1);
  assert.deepEqual(sim.state.orders[0].parts, ["tempura", "salmon", "garnish"]);
  take("a");
  take("a", 1);
  assert.equal(p.hand, "golden");
  assert.equal(q.hand, null);
  take("pass");
  assert.equal(sim.state.served, 1);
  assert.ok(sim.state.score > 300);
  assert.equal(p.hand, null);
});

test("wrong ingredients stay in hand, a plate cannot be served early and tickets expire", () => {
  const { sim, p, take, step } = cook("harbor-stall");
  take("egg");
  take("a");
  assert.equal(p.hand, "egg");
  take("rice");
  take("a");
  take("a");
  assert.equal(p.hand, null);
  take("nori");
  take("a");
  take("a");
  assert.equal(p.hand, "onigiri");
  const prior = sim.state.orders[0];
  while (sim.state.frame < prior.limit) step();
  assert.equal(p.hand, null);
  assert.equal(sim.state.served, 0);
  assert.equal(sim.state.expired, 2);
  assert.notEqual(sim.state.orders[0].id, prior.id);
});

test("a carried item cannot cross the train gap, a directed toss lands on the moving belt", () => {
  const { sim, p, take, step } = cook("bamboo-express");
  take("rice");
  for (let i = 0; i < 180; i++) step({ x: 1 }, { x: 1, y: 1 });
  assert.equal(p.x, -0.57);
  const belt = sim.state.stations.find((s) => s.key === "belt");
  step({ x: -p.x / 3, y: (p.z - belt.z) / 3, altPressed: true });
  assert.equal(belt.item, "rice");
  assert.equal(p.hand, null);
  const start = belt.z;
  for (let i = 0; i < 60; i++) step();
  assert.notEqual(belt.z, start);
});

test("analog stick magnitude, diagonal normalization, dash cooldown and neutral two-player input", () => {
  const sim = createSimulation();
  const p = sim.state.chefs[0],
    start = p.x;
  sim.step({ x: 0.5 }, {});
  assert.ok(Math.abs(p.x - start - 0.0435) < 1e-6);
  const { x, z } = p;
  sim.step({ x: 1, y: 1 }, {});
  assert.ok(Math.abs(Math.hypot(x - p.x, z - p.z) - 0.087) < 0.0001);
  sim.step({ x: 1, altPressed: true }, {});
  assert.ok(p.dash && p.cool);
  for (let j = 0; j < 10; j++) sim.step({ x: 1 }, {});
  sim.step({ x: 1, altPressed: true }, {});
  assert.equal(p.dash, 0);
  assert.equal(sim.state.chefs[1].x, 1.38);
});

test("shell lifecycle keeps rendering out of simulation, rumble is routed and finish fires once", () => {
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    finishes = [],
    slots = [];
  const game = createGame({
    scene,
    camera,
    options: { stageId: "lantern-market", rumble: (slot) => slots.push(slot) },
    reducedMotion: true,
    quality: "low",
    finish: (e) => finishes.push(e),
  });
  const initial = game.inspect();
  game.render(0.016, "ready");
  game.render(0.016, "play", 0.25);
  assert.deepEqual(game.inspect(), initial);
  for (let i = 0; i < 7250; i++) game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
  assert.deepEqual(new Set(slots), new Set([0, 1]));
  assert.equal(finishes.length, 1);
  assert.equal(finishes[0].score, game.status().score);
  assert.equal(game.status().progress, 1);
  game.reset();
  assert.deepEqual(game.inspect(), initial);
  game.dispose();
  assert.equal(scene.children.length, 0);
});

test("the train sous-chef recovers from interrupted handoffs and a full conveyor", () => {
  const sim = createSimulation({ stageId: "bamboo-express", seed: 1 });
  let rng = 2;
  function random() {
    rng = (Math.imul(rng, 1103515245) + 12345) >>> 0;
    return rng / 4294967296;
  }
  let input;
  for (let frame = 1; frame < 2800; frame++) {
    if (frame % 25 === 0)
      input = {
        x: Math.round(random() * 2 - 1),
        y: Math.round(random() * 2 - 1),
        action: random() < 0.5,
        alt: random() < 0.5,
      };
    sim.step(input);
  }
  const before = sim.state.served;
  while (!sim.state.finished) sim.step({});
  assert.ok(sim.state.served - before >= 3);
});

test("the hero survives a binary GLTFExporter round trip without a renderer", async () => {
  const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  // Node has Blob but no browser FileReader used by Three's GLB writer.
  const prior = globalThis.FileReader;
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  try {
    const glb = await new GLTFExporter().parseAsync(createAsset(), { binary: true });
    const { scene } = await new GLTFLoader().parseAsync(glb, "");
    assert.ok(scene.getObjectByName("Hat"));
    assert.ok(scene.getObjectByName("Head"));
    assert.ok(!new Box3().setFromObject(scene).isEmpty());
  } finally {
    if (prior) globalThis.FileReader = prior;
    else delete globalThis.FileReader;
  }
});
