import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Scene, PerspectiveCamera, Vector3 } from "three";
import { createAsset, createGame } from "./index.js";
import { createSimulation, guides, nearest, recipes, stages, supplies, tuning } from "./sim.js";
import { meta } from "./meta.js";
import { createAudio } from "./audio.js";
import { createSequencer, scores } from "./music.js";
import { samples } from "./synth.js";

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

// ---- Kitchen rules a player feels ----

test("holding Prep plants the chef, pushing away leaves and unfinished work is kept", () => {
  const { sim, p, take, walk, step } = cook("harbor-stall");
  take("fish");
  walk("board");
  step({ y: 1, altPressed: true, alt: true });
  const { x, z } = p;
  // Leaning on the stick toward the counter neither slides nor throws.
  for (let i = 0; i < 19; i++) step({ y: 1, alt: true });
  assert.deepEqual([p.x, p.z, p.hand, p.work], [x, z, "fish", 20]);
  for (let i = 0; i < 4; i++) step({ y: -1, alt: true });
  assert.ok(p.z > z);
  assert.equal(p.work, 20);
  walk("board");
  for (let i = 0; i < 21; i++) step({ alt: true });
  assert.equal(p.hand, "salmon");
});

test("one stray tap at a bin keeps needed food, a second one discards it", () => {
  const { sim, p, take, walk, step } = cook("harbor-stall");
  step();
  take("fish");
  walk("board");
  for (let i = 0; i < 41; i++) step({ alt: true });
  take("rice");
  assert.equal(p.hand, "salmon");
  assert.ok(sim.state.events.some((e) => e.kind === "miss"));
  step({ pressed: true });
  assert.equal(p.hand, "rice");
});

test("the pickup target is generous, prefers the next step and never hides a counter", () => {
  for (const { id } of meta.coop.stages) {
    const { state } = createSimulation({ stageId: id });
    const p = state.chefs[0];
    for (const s of state.stations) {
      if (s.key === "belt") continue;
      p.x = Math.max(-4.46, Math.min(4.46, s.x));
      p.z = Math.max(-2.14, Math.min(2.14, s.z));
      for (const hand of [null, ...supplies, "salmon", "peeled", "tempura", "broth"])
        for (const orders of [state.orders, [...state.orders].reverse()]) {
          const d = Math.hypot(s.x - p.x, s.z - p.z);
          Object.assign(p, { hand, dx: (s.x - p.x) / d, dz: (s.z - p.z) / d });
          Object.assign(state, { orders });
          assert.equal(nearest(state, p), s, id + " " + s.key + " with " + hand);
        }
    }
    // Between two counters the food in hand settles it.
    Object.assign(p, { x: 0.65, z: -2.14, hand: null, dx: 0, dz: -1 });
    assert.equal(nearest(state, p).key, "pass");
    p.hand = id === "bamboo-express" ? "shrimp" : "fish";
    assert.equal(nearest(state, p).key, "board");
  }
});

test("any throw toward the far side of the train reaches a free partner, or the belt", () => {
  for (const busy of [false, true]) {
    const { sim, p, q, take, step } = cook("bamboo-express");
    if (busy) take("garnish", 1);
    take("rice");
    const belt = sim.state.stations.find((s) => s.key === "belt");
    assert.equal(guides(sim.state, p, belt), true);
    step({ x: 1, altPressed: true });
    const toss = sim.state.events.find((e) => e.kind === "toss");
    assert.equal(p.hand, null);
    assert.equal(busy ? belt.item : q.hand, "rice");
    assert.equal(busy ? toss.at : toss.to, busy ? "belt" : 1);
  }
});

test("difficulty changes ticket time, the chain window, payout and star goals", () => {
  const play = (difficulty) => {
    const sim = createSimulation({ stageId: "harbor-stall", difficulty, seed: 5 });
    const limit = sim.state.orders[0].limit;
    while (!sim.state.finished) sim.step(sim.botPolicy(0), sim.botPolicy(1));
    return { limit, chain: sim.state.chainLimit, goals: sim.state.goals, each: sim.state.score / sim.state.served, stars: sim.state.stars };
  };
  const [easy, normal, hard] = ["relaxed", "standard", "expert"].map(play);
  assert.ok(easy.limit > normal.limit * 1.3 && hard.limit < normal.limit * 0.7);
  assert.ok(easy.chain > normal.chain && hard.chain < normal.chain);
  assert.ok(easy.each < normal.each * 0.9 && hard.each > normal.each * 1.1);
  for (let i = 0; i < 3; i++) assert.ok(easy.goals[i] < normal.goals[i] && normal.goals[i] < hard.goals[i]);
  assert.deepEqual(normal.goals, stages[0].stars);
  assert.deepEqual([easy.stars, normal.stars, hard.stars], [3, 3, 3]);
  // The shell passes difficulty inside options. Anything unknown is Standard.
  assert.deepEqual(createSimulation({ options: { difficulty: "expert" } }).state.goals, hard.goals);
  for (const bad of [undefined, "", "toString", "nightmare"])
    assert.deepEqual(createSimulation({ options: { difficulty: bad } }).state, createSimulation().state);
  assert.deepEqual(Object.keys(tuning), ["relaxed", "standard", "expert"]);
});

test("an idle player loses tickets on Expert but not on Relaxed, and never gets three stars", () => {
  let lost = 0;
  for (const { id } of meta.coop.stages)
    for (const difficulty of ["relaxed", "expert"])
      for (const seed of [1, 2, 3, 4]) {
        const sim = createSimulation({ stageId: id, difficulty, seed });
        while (!sim.state.finished) sim.step({});
        assert.ok(sim.state.served >= 3);
        assert.ok(sim.state.stars < 3);
        if (difficulty === "expert") lost += sim.state.expired;
        else assert.equal(sim.state.expired, 0);
      }
  assert.ok(lost > 0);
});

test("messy human input stays identical on two devices at every difficulty", () => {
  for (const { id } of meta.coop.stages)
    for (const difficulty of Object.keys(tuning)) {
      const make = (localSlot) => createSimulation({ options: { stageId: id, difficulty, localSlot }, seed: 77 });
      const a = make(0),
        b = make(1);
      let rng = 99;
      const random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
      const inputs = [{}, {}];
      for (let f = 0; f < 7200; f++) {
        for (const i of [0, 1])
          if (f % (11 + i * 6) === 0)
            inputs[i] = { x: Math.round(random() * 2 - 1), y: Math.round(random() * 2 - 1), action: random() < 0.4, alt: random() < 0.4 };
        // Seat two leaves halfway and the sous-chef takes over on both sides.
        const second = f > 3600 ? null : inputs[1];
        a.step(inputs[0], second);
        b.step(structuredClone(inputs[0]), structuredClone(second));
        if (f % 600 === 0) assert.deepEqual(a.state, b.state);
      }
      assert.deepEqual(a.state, b.state);
      assert.ok(a.state.finished);
    }
});

// ---- Settings ----

const colors = (root) => {
  const found = new Set();
  root.traverse((o) => {
    const c = o.geometry?.getAttribute?.("color");
    if (c) for (let i = 0; i < c.count; i += 3) found.add([c.getX(i), c.getY(i), c.getZ(i)].map((n) => n.toFixed(3)).join());
    for (const m of [o.material].flat()) if (m?.color) found.add(m.color.toArray().map((n) => n.toFixed(3)).join());
  });
  return found;
};
function open(options = {}, extra = {}) {
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  return { scene, camera, game: createGame({ scene, camera, seed: 3, options, ...extra }) };
}

test("accent reaches the player's own chef, characters differ and no setting enters the simulation", () => {
  const looks = [
    {},
    { accent: "#12ab9f" },
    { accent: "#12ab9f", coopMode: "online2p", localSlot: 1 },
    { character: "kuma", partner: "hana" },
    { character: "hana", partner: "kuma" },
    { accent: "javascript:1", character: "nobody" },
  ];
  const seen = looks.map((options) => {
    const { scene, game } = open(options);
    game.render(1 / 60, "ready");
    const set = [...colors(scene)].sort().join("|");
    for (let i = 0; i < 400; i++) game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
    const state = JSON.stringify(game.inspect());
    game.dispose();
    return { set, state };
  });
  assert.equal(new Set(seen.map((s) => s.state)).size, 1);
  assert.notEqual(seen[0].set, seen[1].set);
  assert.notEqual(seen[0].set, seen[3].set);
  assert.equal(seen[0].set, seen[5].set);
});

test("every stage spelling the shell uses opens that kitchen", () => {
  for (const [level, { id }] of meta.coop.stages.entries())
    for (const options of [{ stageId: id }, { stage: id }, { environment: id }]) {
      const { game } = open(options);
      assert.equal(game.inspect().level, level);
      game.dispose();
    }
});

test("reduced motion and low quality keep drawing the same shift", () => {
  const run = (extra) => {
    const { scene, camera, game } = open({ stageId: "lantern-market" }, extra);
    let sway = 0;
    const home = new Vector3();
    game.render(1 / 60, "play", 1);
    home.copy(camera.position);
    for (let i = 0; i < 900; i++) {
      game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
      game.render(1 / 120, "play", 0.5);
      game.render(1 / 120, "play", 1);
      sway = Math.max(sway, home.distanceTo(camera.position));
    }
    let objects = 0;
    scene.traverse(() => objects++);
    const state = game.inspect();
    game.dispose();
    assert.equal(scene.children.length, 0);
    return { state, sway, objects };
  };
  const full = run({}),
    calm = run({ reducedMotion: true }),
    low = run({ quality: "low" });
  assert.deepEqual(full.state, calm.state);
  assert.deepEqual(full.state, low.state);
  assert.ok(calm.sway <= full.sway);
  assert.ok(low.objects <= full.objects);
});

test("the control guide names every key and button the arcade maps", () => {
  const text = meta.controls.map((c) => c.keys + " " + c.label).join("\n");
  for (const key of ["WASD", "Arrows", "Left stick", "Space / F / J / N", "Shift / G / K / M", "A / X / RB / RT", "B / Y / LB / LT", "P1: WASD + F/G", "P2: arrows + N/M", "P / Esc", "Start"])
    assert.ok(text.includes(key), key);
  assert.equal(meta.coop.triggers, "buttons");
});

// ---- Sound ----

test("every sample is click-free, centered and within range", () => {
  const bank = samples();
  for (const [name, { data, loop }] of Object.entries(bank)) {
    let peak = 0,
      sum = 0;
    for (const v of data) {
      assert.ok(Number.isFinite(v));
      peak = Math.max(peak, Math.abs(v));
      sum += v;
    }
    assert.ok(peak > 0.1 && peak <= 0.95, name + " peak " + peak);
    assert.ok(Math.abs(sum / data.length) < 0.004, name + " offset");
    if (loop) assert.ok(Math.abs(data[0] - data.at(-1)) < 0.35, name + " seam");
    else assert.ok(Math.abs(data[0]) < 0.02 && Math.abs(data.at(-1)) < 0.005, name + " edges");
  }
});

test("each kitchen has its own complete tune, and fever lifts tempo and adds bells", () => {
  assert.equal(scores.length, stages.length);
  assert.equal(new Set(scores.map((s) => s.bpm)).size, 3);
  const bank = samples();
  for (const score of scores) {
    assert.equal(score.chords.length, 16);
    assert.equal(score.melody.length, 16);
    const play = (fever) => {
      const notes = [];
      const seq = createSequencer(score, (name, midi, loudness, time) => {
        assert.ok(bank[name], name);
        assert.ok(loudness > 0 && loudness <= 1.01 && Number.isFinite(time));
        notes.push({ name, midi, time });
      });
      for (let now = 0; now < 90; now += 1 / 60) seq.fill(now, now + 0.26, fever, false);
      const steps = seq.step;
      seq.rewind();
      assert.equal(seq.step, 0);
      return { notes, steps };
    };
    const calm = play(false),
      hot = play(true);
    assert.deepEqual(calm.notes, play(false).notes);
    assert.ok(hot.steps > calm.steps * 1.1 && hot.steps < calm.steps * 1.16);
    const bells = (n) => n.notes.filter((k) => k.name === "bell").length;
    assert.ok(bells(hot) > bells(calm) + 200);
  }
});

// A stand-in for the browser's audio graph that records what was started.
class FakeContext {
  static all = [];
  constructor() {
    Object.assign(this, { state: "running", currentTime: 0, sampleRate: 48000, started: [], destination: {} });
    FakeContext.all.push(this);
    const param = () => ({
      value: 0,
      setValueAtTime(v) {
        assert.ok(Number.isFinite(v));
        this.value = v;
      },
      setTargetAtTime(v) {
        assert.ok(Number.isFinite(v));
        this.value = v;
      },
      cancelScheduledValues() {},
    });
    const node = () => ({
      gain: param(), pan: param(), frequency: param(), Q: param(), threshold: param(), knee: param(),
      ratio: param(), attack: param(), release: param(), playbackRate: param(),
      connect() {},
      disconnect() {},
    });
    for (const type of ["Gain", "WaveShaper", "DynamicsCompressor", "BiquadFilter", "Convolver", "StereoPanner"])
      this["create" + type] = () => {
        const n = node();
        if (type === "Convolver")
          Object.defineProperty(n, "buffer", { set: (b) => assert.equal(b.rate, this.sampleRate, "browsers reject other rates") });
        if (type === "Gain") (this.gains ??= []).push(n.gain);
        return n;
      };
    this.createBufferSource = () => ({ ...node(), start: (at) => this.started.push(at), stop() {} });
  }
  createBuffer(channels, length, rate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { rate, duration: length / rate, getChannelData: (c) => data[c] };
  }
  async resume() {
    if (!FakeContext.blocked) this.state = "running";
  }
  async suspend() {
    this.state = "suspended";
  }
  async close() {
    this.state = "closed";
  }
}
function studio(t) {
  let now = 1000;
  const heard = { on: true },
    stage = { dataset: { mode: "play" } },
    listeners = new Map();
  FakeContext.all = [];
  FakeContext.blocked = false;
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  t.mock.method(performance, "now", () => now);
  const prior = ["AudioContext", "addEventListener", "removeEventListener", "document"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const define = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  define("AudioContext", FakeContext);
  define("addEventListener", (type, fn) => listeners.set(type, fn));
  define("removeEventListener", (type, fn) => listeners.get(type) === fn && listeners.delete(type));
  t.after(() => {
    for (const [k, d] of prior) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
  });
  const pass = (ms) => {
    now += ms;
    for (const c of FakeContext.all) if (c.state === "running") c.currentTime += ms / 1000;
    t.mock.timers.tick(ms);
  };
  return {
    heard, stage, listeners, pass, define,
    audible: () => heard.on,
    view: { closest: () => stage },
    get ctx() {
      return FakeContext.all[0];
    },
    /** Master level the mix is heading for, after the soft clipper. */
    get level() {
      return this.ctx.gains[0].value;
    },
  };
}
const kitchen = () => {
  const sim = createSimulation({ stageId: "harbor-stall" });
  sim.step({}, {});
  return sim.state;
};

test("no audio context exists before play, and music runs only while the shift is drawn", (t) => {
  const s = studio(t),
    state = kitchen();
  const audio = createAudio(s.audible, null, { view: s.view });
  const draw = (n, mode = "play") => {
    for (let i = 0; i < n; i++) {
      audio.frame(mode, state, []);
      s.pass(16);
    }
  };
  s.stage.dataset.mode = "ready";
  draw(30, "ready");
  assert.equal(FakeContext.all.length, 0);
  s.stage.dataset.mode = "play";
  draw(60);
  assert.equal(FakeContext.all.length, 1);
  assert.ok(s.ctx.started.length > 5);
  assert.ok(s.level > 0.5);

  // Pause: the shell just stops drawing and changes the mode on the stage.
  s.stage.dataset.mode = "paused";
  s.pass(70);
  assert.equal(s.level, 0);
  assert.equal(s.ctx.state, "running", "fades before it freezes");
  s.pass(100);
  assert.equal(s.ctx.state, "suspended");
  const count = s.ctx.started.length;
  s.pass(4000);
  assert.equal(s.ctx.started.length, count);
  s.stage.dataset.mode = "play";
  draw(1);
  assert.equal(s.ctx.state, "running");
  draw(60);
  assert.ok(s.level > 0.5 && s.ctx.started.length > count);

  // Mute, a hidden tab and a stalled page all silence it.
  s.heard.on = false;
  draw(8);
  s.pass(100);
  assert.equal(s.ctx.state, "suspended");
  s.heard.on = true;
  draw(4);
  assert.ok(s.level > 0.5);
  s.define("document", { hidden: true });
  s.pass(70);
  s.pass(100);
  assert.equal(s.ctx.state, "suspended");
  s.define("document", { hidden: false });
  draw(4);
  assert.ok(s.level > 0.5);
  s.pass(700);
  assert.equal(s.level, 0);
  assert.equal(FakeContext.all.length, 1);

  audio.dispose();
  s.pass(200);
  assert.equal(s.ctx.state, "closed");
  assert.equal(s.listeners.size, 0);
  draw(20);
  assert.equal(FakeContext.all.length, 1);
});

test("a context the browser holds back starts on the next touch or key", async (t) => {
  const s = studio(t),
    state = kitchen();
  FakeContext.blocked = true;
  const audio = createAudio(s.audible, null, { view: s.view });
  audio.frame("play", state, []);
  s.ctx.state = "suspended";
  for (let i = 0; i < 20; i++) {
    audio.frame("play", state, [{ kind: "chop", x: 0 }]);
    s.pass(16);
  }
  const before = s.ctx.started.length;
  FakeContext.blocked = false;
  assert.deepEqual([...s.listeners.keys()].sort(), ["keydown", "pointerup", "touchend"]);
  s.listeners.get("pointerup")();
  assert.equal(s.ctx.state, "running");
  audio.frame("play", state, [{ kind: "chop", x: 0 }]);
  assert.ok(s.ctx.started.length > before);
  audio.dispose();
});

test("muted play never opens a context, and dispose is safe at any time", (t) => {
  const s = studio(t),
    state = kitchen();
  s.heard.on = false;
  const audio = createAudio(s.audible, null, { view: s.view });
  for (let i = 0; i < 40; i++) audio.frame("play", state, [{ kind: "serve", x: 0 }]);
  assert.equal(FakeContext.all.length, 0);
  audio.reset();
  audio.dispose();
  audio.dispose();
});

test("every cue the kitchen emits makes a sound of its own", (t) => {
  const s = studio(t),
    state = kitchen();
  const cues = [
    { kind: "chop" }, { kind: "sizzle", at: "wok" }, { kind: "sizzle", at: "pot" }, { kind: "pick" },
    { kind: "plate", to: "a" }, { kind: "plate", to: "shelf" }, { kind: "swap" }, { kind: "toss", tx: 1, to: 1 },
    { kind: "toss", tx: 1, at: "belt" }, { kind: "dash" }, { kind: "miss" }, { kind: "done" }, { kind: "order" },
    { kind: "serve" }, { kind: "expire" }, { kind: "fever" }, { kind: "star", stars: 1 },
  ];
  for (const cue of cues) {
    const count = (queue) => {
      FakeContext.all = [];
      const audio = createAudio(s.audible, null, { view: s.view });
      audio.frame("play", state, queue);
      const n = s.ctx.started.length;
      audio.dispose();
      return n;
    };
    assert.ok(count([{ x: 0, slot: 0, ...cue }]) > count([]), cue.kind);
  }
});

test("a whole shift through the game: fanfare rings after the last tick, then silence", (t) => {
  const s = studio(t);
  const { game } = open({ stageId: "bamboo-express", audible: s.audible });
  const cues = [];
  game.render(0.016, "ready");
  for (let f = 0; f < 7200; f++) {
    game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
    game.render(1 / 60, f === 7199 ? "ended" : "play", 1);
    if (f === 7198) cues.push(s.ctx.started.length);
    s.pass(1000 / 60);
  }
  cues.push(s.ctx.started.length);
  assert.ok(cues[1] - cues[0] >= 10, "fanfare");
  s.pass(2000);
  assert.ok(s.level > 0.5, "the fanfare keeps ringing");
  s.pass(1500);
  s.pass(200);
  assert.equal(s.level, 0);
  assert.equal(s.ctx.state, "suspended");
  assert.equal(s.ctx.started.length, cues[1]);
  game.reset();
  game.render(1 / 60, "play", 1);
  assert.ok(s.level > 0.5, "sound returns for the next shift");
  game.dispose();
  s.pass(200);
  assert.equal(s.ctx.state, "closed");
});

test("restoring a saved run is silent", (t) => {
  const s = studio(t);
  const { game } = open({ audible: s.audible });
  for (let f = 0; f < 3000; f++) game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
  assert.equal(FakeContext.all.length, 0);
  game.render(0, "ready");
  assert.equal(FakeContext.all.length, 0);
  game.render(1 / 60, "play", 1);
  const sources = s.ctx.started.length;
  // Only the first notes of the tune, not three thousand ticks of cues.
  assert.ok(sources < 12, "started " + sources);
  game.dispose();
});
