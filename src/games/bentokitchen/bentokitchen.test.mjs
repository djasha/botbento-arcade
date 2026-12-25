import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Scene, PerspectiveCamera, Triangle, Vector3 } from "three";
import { box, fuse } from "./assets.js";
import { createAsset, createGame } from "./index.js";
import { createSimulation, guides, nearest, recipes, stages, supplies, tuning } from "./sim.js";
import { meta } from "./meta.js";
import { customerLine } from "./customers.js";
import { EAT, STOOL, THANK, TIP, cast, cravings, nooks, patron } from "./dining.js";
import { FIVE, chef, highFives } from "./chefs.js";
import { sakura } from "./sakura.js";
import { createAudio } from "./audio.js";
import { createSequencer, scores } from "./music.js";
import { samples } from "./synth.js";
import { DAY, GROW, base, isFresh, layout, steps, zone } from "./bistro.js";
import { BEDS, SYMBOLS, campaign, crops, dailies, dailyOf, decode, dishes, encode, feverRate, herbs, look, machineIds, machines, nextRecipe, offer, perks, shelves, signal, visiting, wings } from "./campaign.js";
import { PAD } from "../../gamepad.js";
import { describe as say, recipeCards, recipeScroll } from "./book.js";
import { GATE, islets, tide } from "./islets.js";
import { KEY, createSave } from "./save.js";
import { createKeys } from "./keys.js";
import { createReplay, pack, record } from "../../replay.js";
import { checkReplay } from "../../verify-run.js";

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

const classics = meta.coop.stages.slice(0, 3);
for (const [index, { id }] of classics.entries()) {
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
  for (const { id } of classics) {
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
  for (const { id } of classics)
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
  for (const key of ["WASD", "Arrows", "Left stick", "Space / F / J / N", "Shift / G / K / M", "A / X / RB / RT", "B / LB / LT", "View / Select / Y", "P1: WASD + F/G", "P2: arrows + N/M", "P / Esc", "Start", "Bistro panel", "In the garden: plant, water and pick"])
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

test("each kitchen and the bistro have their own complete tune, and fever lifts tempo and adds bells", () => {
  assert.equal(scores.length, classics.length + 1);
  assert.equal(new Set(scores.map((s) => s.bpm)).size, 4);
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
    { kind: "toss", tx: 1, at: "belt" }, { kind: "dash" }, { kind: "miss" }, { kind: "done" }, { kind: "order" }, { kind: "arrival" },
    { kind: "serve" }, { kind: "expire" }, { kind: "fever" }, { kind: "five", x: 0 }, { kind: "loved", x: 1 }, { kind: "tip", x: 5, points: 15 }, { kind: "star", stars: 1 },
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

// ---- The bistro: Story Campaign and Cozy Bistro ----

const GRAND = { rev: 9, day: 12, coins: 0, stars: 20, tier: 3, machines: machineIds, recipes: dishes, beds: BEDS };
const RICH = { ...GRAND, coins: 5000, plots: [{ crop: 0, stage: 4 }, { crop: 1, stage: 2, water: 1 }, { crop: 2, stage: 3 }], fresh: [2, 0, 1, 7] };
const both = { pressed: true, altPressed: true, action: true, alt: true };

/** One player at the counters, by buttons only. The second seat stands idle. */
function bistro(camp, { stageId = "cozy", ...options } = {}) {
  const sim = createSimulation({ stageId, seed: 5, options: { coopMode: "local2p", campaign: camp, ...options } });
  const { state } = sim,
    p = state.chefs[0],
    log = [];
  const step = (input = {}, second = {}) => {
    sim.step(input, second);
    log.push(...state.events.map((e) => ({ ...e })));
  };
  const open = () => {
    for (let i = 0; state.phase !== "play" && i < 200; i++) step({ pressed: i % 20 === 19 });
    assert.equal(state.phase, "play");
  };
  const find = (key, test = () => true) => state.stations.find((s) => s.key === key && !s.off && test(s));
  const press = (extra) => {
    step({ pressed: true, ...extra });
    step({});
  };
  function walk(s) {
    assert.ok(s, "no such counter");
    for (let i = 0; i < 700; i++) {
      if (nearest(state, p) === s) return s;
      // Wings are entered through the doorway at the front.
      const cross = zone(p.x) !== s.zone,
        x = cross ? (Math.abs(p.z - 1.93) > 0.12 ? p.x : s.zone ? s.zone * 7.4 : 0) : s.x,
        z = cross ? 1.93 : s.z;
      step({ x: Math.sign(x - p.x) * +(Math.abs(x - p.x) > 0.1), y: Math.sign(p.z - z) * +(Math.abs(z - p.z) > 0.1) });
    }
    assert.fail("could not reach " + s.key);
  }
  const use = (s) => (walk(s), press());
  /** Take one part from bin to finished, reading the steps off the cook table. */
  function make(part) {
    const chain = [part];
    for (let from; (from = Object.keys(steps).find((k) => steps[k][1] === chain[0])); ) chain.unshift(from);
    use(find(herbs.includes(chain[0]) ? "crate" : chain[0]));
    assert.equal(base(p.hand), chain[0]);
    for (let i = 0; i + 1 < chain.length; i++) {
      const s = walk(find(steps[chain[i]][0]));
      if (s.slots) {
        press();
        assert.equal(p.hand, null, "a pan is hands-free");
        for (let t = 0; t < 90 && !s.slots.some((k) => k?.done); t++) step({});
        press();
      } else for (let t = 0; t < 90 && base(p.hand) !== chain[i + 1]; t++) step({ alt: true });
      assert.equal(base(p.hand), chain[i + 1]);
    }
  }
  /** Cook and serve the dish on tray A. Returns the serve event. */
  function cook(dish, vip) {
    Object.assign(state.orders[0], { dish, parts: [], fresh: false, taken: false });
    for (const part of recipes[dish].needs) {
      make(part);
      use(find("a"));
      assert.equal(p.hand, null, part + " belongs on " + dish);
    }
    use(find("a"));
    assert.equal(p.hand, dish);
    log.length = 0;
    use(find("pass", (s) => !!s.vip === !!vip));
    const served = log.find((e) => e.kind === "serve");
    assert.equal(served?.dish, dish);
    return served;
  }
  /** Walk the panel cursor to an item and press it. */
  function choose(id, slot = 0) {
    const row = shelves.findIndex((list) => list.includes(id));
    const send = (input) => (slot ? step({}, input) : step(input));
    for (let i = 0; i < 45; i++) step({});
    for (let i = 0; i < 40 && state.phase === "shop"; i++) {
      const c = state.shop.cursors[slot];
      const at = shelves[c.row][c.col];
      if (at === id) {
        send({ pressed: true });
        send({});
        return;
      }
      send(c.row !== row ? { y: Math.sign(c.row - row) } : { x: Math.sign(shelves[row].indexOf(id) - c.col) });
      send({});
    }
    assert.fail("cursor never reached " + id);
  }
  const shop = () => {
    step(both);
    step({});
    assert.equal(state.phase, "shop");
  };
  return { sim, state, p, log, step, open, find, walk, use, press, make, cook, choose, shop };
}
/** Button edges as the arcade records them, from held bits only. */
function wire() {
  let action = false,
    alt = false;
  return (input) => {
    const now = { x: Math.sign(input.x || 0), y: Math.sign(input.y || 0), action: !!(input.action || input.pressed), alt: !!(input.alt || input.altPressed) };
    const out = { ...now, pressed: now.action && !action, altPressed: now.alt && !alt };
    ({ action, alt } = now);
    return out;
  };
}

test("three modes open from the shell's stage list: story, classic rush and cozy", () => {
  assert.deepEqual(meta.coop.stages.map((s) => s.id), ["harbor-stall", "bamboo-express", "lantern-market", "story", "cozy"]);
  const modes = meta.coop.stages.map(({ id }) => createSimulation({ stageId: id }).state.mode);
  assert.deepEqual(modes, ["rush", "rush", "rush", "story", "cozy"]);
  assert.equal(createSimulation({}).state.mode, "rush", "the default stays the arcade shift");
});

const GOLDEN = {
  "harbor-stall": { relaxed: "943d5e73", standard: "1c81ef2", expert: "40f68a4" },
  "bamboo-express": { relaxed: "bfc3b0e0", standard: "5ee1ae2d", expert: "65fb0f19" },
  "lantern-market": { relaxed: "d3233322", standard: "d460742b", expert: "70aac55d" },
};
test("the classic shift has not moved by a single byte", () => {
  // Whole bot shifts, hashed on the version before the bistro was added.
  const hash = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16);
  };
  for (const { id } of classics)
    for (const difficulty of Object.keys(tuning)) {
      const sim = createSimulation({ stageId: id, seed: 721, difficulty });
      const trace = [];
      for (let f = 0; f < 7200; f++) {
        const s = sim.step(digital(sim.botPolicy(0)), f % 3000 < 1500 ? digital(sim.botPolicy(1)) : null);
        if (f % 60 === 0) trace.push(s.score, s.served, s.expired, s.combo, ...s.chefs.flatMap((c) => [c.x, c.z, c.hand]), s.orders.map((o) => o.dish + o.ticks));
      }
      assert.equal(hash(JSON.stringify(trace)), GOLDEN[id][difficulty], id + " " + difficulty);
    }
});

test("a campaign survives the trip through 36 button symbols, and damage never does", () => {
  let rng = 7;
  const random = (n) => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) % n;
  for (let i = 0; i < 400; i++) {
    const camp = campaign({
      rev: random(2 ** 20), day: 1 + random(999), coins: random(100000), stars: random(4096), tier: 1 + random(3),
      machines: machineIds.filter(() => random(2)), recipes: dishes.filter(() => random(2)), beds: random(6),
      plots: Array.from({ length: BEDS }, () => ({ crop: random(4), stage: random(5), water: random(2) })), fresh: crops.map(() => random(8)),
    });
    const symbols = encode(camp);
    assert.equal(symbols.length, SYMBOLS);
    assert.ok(symbols.every((n) => n >= 0 && n < 16));
    assert.deepEqual(decode(symbols), camp);
    const bad = [...symbols];
    bad[random(SYMBOLS)] ^= 1 + random(15);
    assert.equal(decode(bad), null);
  }
  assert.equal(decode([]), null);
  assert.equal(decode(null), null);
  for (const junk of [null, 4, "x", [], { day: -3, coins: 1e99, tier: 9, machines: "all", recipes: [1], beds: NaN, plots: 5, fresh: {} }]) {
    const c = campaign(junk);
    assert.deepEqual(campaign(c), c);
    assert.ok(c.day >= 1 && c.coins >= 0 && c.tier >= 1 && c.tier <= 3 && c.recipes.includes("onigiri"));
  }
  // Nothing can be owned before the wing it stands in.
  assert.deepEqual(campaign({ tier: 1, machines: machineIds, recipes: dishes, beds: 5 }).machines, ["cooker", "turbo", "burner", "heater"]);
  assert.equal(campaign({ tier: 1, beds: 5 }).beds, 1);
});

function drawer(values = {}) {
  const map = new Map(Object.entries(values));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test("the save keeps the whole bistro, only ever moves forward and can start over", () => {
  const box = drawer(),
    save = createSave(box);
  assert.equal(KEY, "botbento.arcade.bentokitchen.campaign.v1");
  assert.equal(save.load(), null);
  assert.equal(save.look, 0);
  const camp = campaign(RICH);
  assert.equal(save.commit(camp, "cozy"), "saved");
  assert.deepEqual(createSave(box).load(), { ...camp, mode: "cozy" });
  const raw = JSON.parse(box.map.get(KEY));
  for (const key of ["day", "coins", "stars", "tier", "machines", "recipes", "beds", "plots", "mode", "look"]) assert.ok(key in raw, key);
  // An older tab or a resumed run cannot undo progress.
  assert.equal(save.commit(campaign({ ...RICH, rev: 3, coins: 1 }), "story"), "newer");
  assert.equal(save.load().coins, 5000);
  assert.equal(save.load().mode, "cozy");
  // Classic stars dress the chefs without touching the bistro.
  save.dress(3);
  assert.equal(save.look, 3);
  assert.deepEqual({ ...save.load(), mode: 0 }, { ...camp, mode: 0 });
  const fresh = save.reset();
  assert.ok(fresh.rev > camp.rev);
  assert.deepEqual({ ...save.load(), rev: 0, mode: 0 }, { ...campaign(), rev: 0, mode: 0 });
  assert.equal(save.look, 3, "outfits stay in the wardrobe");
  assert.equal(save.guide, true);
  save.guide = false;
  assert.equal(createSave(box).guide, false);
});

test("without storage the bistro still lasts the visit, and a broken save opens a new one", () => {
  const camp = campaign(RICH);
  const boom = () => {
    throw new Error("blocked");
  };
  for (const storage of [null, { getItem: boom, setItem: boom }, { getItem: () => null, setItem: boom }]) {
    const save = createSave(storage);
    assert.equal(save.load(), null);
    assert.equal(save.commit(camp, "story"), "session");
    assert.deepEqual(save.load(), { ...camp, mode: "story" });
    save.guide = false;
    save.reset();
    assert.equal(save.load().day, 1);
  }
  for (const text of ["", "{", "null", "[]", '{"v":2,"day":9}', '"x"']) assert.equal(createSave(drawer({ [KEY]: text })).load(), null, text);
  const odd = createSave(drawer({ [KEY]: '{"v":1,"day":"soon","coins":-5,"recipes":["pizza"],"mode":"boss"}' })).load();
  assert.deepEqual(odd, { ...campaign(), mode: "story" });
});

/** The first seconds of a run: the page plays the save in, one symbol a tick. */
const sent = (camp) => encode(campaign(camp)).map((n, i) => signal(n, i));

test("a run rebuilds the saved bistro from recorded buttons alone, and the score check agrees", () => {
  for (const stageId of ["story", "cozy"]) {
    const intro = sent(RICH),
      seat = wire();
    let end = null;
    const log = createReplay("bentokitchen", "standard", { stageId, character: "momo", partner: "yuzu" });
    const sim = createSimulation({ seed: 721, options: { stageId, coopMode: "solo" }, finish: (r) => (end = r) });
    for (let f = 0; !end; f++) {
      assert.ok(f < 14400, "ends before the arcade stops recording");
      const input = seat(intro[f] ?? sim.botPolicy(0));
      record(log, input);
      sim.step(input, null);
      if (f === intro.length - 1) {
        assert.ok(sim.state.linked);
        assert.deepEqual(sim.state.camp, campaign(RICH));
      }
    }
    assert.ok(end.score > 500, stageId + " " + end.score);
    assert.match(end.detail, /coins earned · \d+ served/);
    const checked = checkReplay(pack(log), { game: "bentokitchen", difficulty: "standard", score: end.score });
    assert.equal(checked?.score, end.score);
    assert.equal(checkReplay(pack(log), { game: "bentokitchen", difficulty: "standard", score: end.score + 1 }), null);
  }
});

test("an unreadable or missing save opens a new stall and is marked as not linked", () => {
  const silent = createSimulation({ stageId: "story" });
  for (let i = 0; i < 70; i++) silent.step({}, null);
  assert.equal(silent.state.phase, "card");
  assert.equal(silent.state.linked, false);
  assert.equal(silent.state.camp.day, 1);
  const noisy = createSimulation({ stageId: "cozy" });
  const symbols = sent(RICH);
  symbols[9] = { ...symbols[9], x: symbols[9].x > 0 ? -1 : symbols[9].x + 1 };
  for (const s of symbols) noisy.step(s, null);
  assert.equal(noisy.state.phase, "link", "a damaged save is refused");
  assert.equal(noisy.state.link.tries, 1);
  // The page simply plays it again.
  noisy.step({}, null);
  for (const s of sent(RICH)) noisy.step(s, null);
  assert.ok(noisy.state.linked);
  assert.deepEqual(noisy.state.camp, campaign(RICH));
});

test("two devices stay bit-exact through story and cozy, panel, garden, takeover and all", () => {
  for (const stageId of ["story", "cozy"])
    for (const difficulty of Object.keys(tuning))
      for (const wild of [false, true]) {
        const make = (localSlot) => createSimulation({ seed: 77, options: { stageId, difficulty, coopMode: "online2p", localSlot, character: localSlot ? "hana" : "momo" } });
        const a = make(0),
          b = make(1),
          intro = sent({ ...RICH, tier: 2 }),
          seats = [wire(), wire()];
        let rng = 99;
        const random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296;
        const messy = [{}, {}],
          phases = new Set();
        for (let f = 0; f < 18000 && !a.state.finished; f++) {
          const pick = (i) => {
            if (!i && intro[f]) return intro[f];
            if (!wild) return a.botPolicy(i);
            if (f % (11 + i * 6) === 0) messy[i] = { x: Math.round(random() * 2 - 1), y: Math.round(random() * 2 - 1), action: random() < 0.4, alt: random() < 0.4 };
            return messy[i];
          };
          const one = seats[0](pick(0)),
            two = f > 9000 && f < 12000 ? null : seats[1](pick(1));
          a.step(one, two);
          b.step(structuredClone(one), structuredClone(two));
          phases.add(a.state.phase);
          if (f % 300 === 0) assert.deepEqual(a.state, b.state);
        }
        assert.deepEqual(a.state, b.state);
        assert.ok(a.state.finished, "inside the online limit");
        assert.ok(a.state.linked);
        assert.ok(phases.has("play") && (stageId === "cozy" || phases.has("shop")));
        const start = a.inspect();
        a.reset();
        b.reset();
        assert.deepEqual(a.state, b.state);
        assert.notDeepEqual(a.state, start);
      }
});

test("all ten recipes can be cooked by hand, plated and served, with or without machines", () => {
  assert.equal(dishes.length, 10);
  for (const machinesOwned of [["brewer"], machineIds])
    for (const dish of dishes) {
      const k = bistro({ ...GRAND, machines: machinesOwned });
      k.open();
      const plain = k.cook(dish);
      assert.equal(plain.fresh, false);
      assert.ok(plain.points >= recipes[dish].value / 10, dish + " pays " + plain.points);
      assert.equal(k.state.score, plain.points);
      assert.equal(k.state.camp.coins, plain.points, "cozy pays into the till at once");
    }
});

test("garden fresh food carries its star through every step and pays half again as much", () => {
  const herbal = ["maki", "gyoza", "grill", "parfait", "imperial"];
  for (const dish of herbal) {
    const pay = [0, 7].map((n) => {
      const k = bistro({ ...GRAND, fresh: [n, n, n, n] });
      k.open();
      const e = k.cook(dish);
      assert.equal(e.fresh, n > 0, dish);
      if (n) assert.equal(k.state.today.fresh, 1);
      return e.points;
    });
    assert.ok(Math.abs(pay[1] - pay[0] * 1.5) <= 1, dish + " " + pay);
  }
});

test("a chef stays at the counter they are working at, from anywhere in reach", () => {
  for (const [part, tool, done] of [["stock", "pot", "broth"], ["fish", "board", "salmon"], ["yuzu", "brew", "tea"]]) {
    const k = bistro({ ...GRAND, machines: ["brewer"] });
    k.open();
    Object.assign(k.state.orders[0], { dish: { stock: "ramen", fish: "sashimi", yuzu: "imperial" }[part], parts: [] });
    const s = k.find(tool);
    for (let x = -1.2; x <= 1.2; x += 0.1)
      for (let z = -1.2; z <= 1.2; z += 0.1)
        for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
          Object.assign(k.p, { x: s.x + x, z: s.z + z, dx, dz, hand: part, prep: null, work: 0, task: null });
          k.step({});
          if (zone(k.p.x) !== s.zone || nearest(k.state, k.p) !== s) continue;
          for (let i = 0; i < 70; i++) k.step({ alt: true });
          assert.equal(k.p.hand, done, tool + " from " + [x.toFixed(1), z.toFixed(1)]);
        }
  }
});

test("four crops: choose a seed, plant, water, watch five stages and harvest", () => {
  for (const [i, crop] of crops.entries()) {
    const time = [false, true].map((wet) => {
      const k = bistro({ beds: 1, day: 5, recipes: ["maki"] });
      k.open();
      const bed = k.walk(k.find("plot")),
        plot = k.state.camp.plots[0];
      assert.deepEqual([plot.stage, plot.crop], [0, 0]);
      for (let n = 0; n < i; n++) k.step({ alt: true }), k.step({});
      assert.equal(crops[plot.crop].item, crop.item, "Prep turns the seed packet");
      k.log.length = 0;
      k.press();
      assert.equal(plot.stage, 1);
      const seen = [1];
      let ticks = 0;
      for (; plot.stage < 4 && ticks < GROW * 4; ticks++) {
        if (wet && !plot.water) k.press();
        else k.step({});
        if (plot.stage !== seen.at(-1)) seen.push(plot.stage);
      }
      assert.deepEqual(seen, [1, 2, 3, 4], crop.name);
      assert.ok(k.log.some((e) => e.kind === "plant") && k.log.some((e) => e.kind === "sprout") && k.log.some((e) => e.kind === "ripe"));
      assert.equal(k.log.some((e) => e.kind === "water"), wet);
      assert.equal(nearest(k.state, k.p), bed);
      k.press();
      assert.equal(k.p.hand, crop.item + "*");
      assert.ok(isFresh(k.p.hand));
      assert.equal(plot.stage, 0);
      assert.equal(k.state.camp.fresh[i], 2, "the rest goes to the herb crate");
      return ticks;
    });
    assert.ok(time[1] < time[0] / 2, "water makes it grow: " + time);
  }
});

test("territory opens from stall to terrace to grand wing, and every purchase stands in the kitchen", () => {
  const k = bistro({ coins: 5000, day: 5 });
  k.open();
  const { state } = k;
  // On day one the walls are closed.
  for (const x of [-1, 1]) {
    for (let i = 0; i < 200; i++) k.step({ x, y: -1 });
    for (let i = 0; i < 200; i++) k.step({ x });
    assert.equal(k.p.x, x * 4.46);
  }
  k.shop();
  assert.equal(offer(state.camp, "wing3").state, "locked");
  assert.equal(offer(state.camp, "brewer").state, "locked");
  k.choose("wing3");
  assert.equal(state.camp.tier, 1, "one wing after the other");
  let spent = 0;
  const buy = (id) => {
    const { cost, state: open } = offer(state.camp, id);
    assert.equal(open, "open", id);
    k.log.length = 0;
    k.choose(id);
    spent += cost;
    assert.equal(state.camp.coins, 5000 - spent, id);
    assert.ok(k.log.some((e) => e.kind === (wings[id] ? "wing" : "buy") && e.id === id));
  };
  buy("wing2");
  assert.equal(state.camp.tier, 2);
  assert.equal(state.camp.beds, 1, "the terrace comes with a bed");
  for (let i = 1; i < BEDS; i++) buy("bed");
  assert.equal(offer(state.camp, "bed").state, "owned");
  buy("wing3");
  assert.equal(state.camp.tier, 3);
  for (const id of machineIds) buy(id);
  for (const id of dishes) if (offer(state.camp, id).state !== "owned") buy(id);
  assert.deepEqual(state.camp.recipes, dishes);
  assert.deepEqual(state.camp.machines, machineIds);
  k.choose("go");
  assert.equal(state.phase, "play");
  assert.equal(state.stations.filter((s) => s.key === "plot" && !s.off).length, BEDS);
  assert.ok(state.stations.every((s) => !s.off));
  for (const s of state.stations) k.walk(s);
  // The golden pass pays a quarter more.
  const pay = [false, true].map((vip) => {
    const one = bistro(GRAND);
    one.open();
    return one.cook("onigiri", vip).points;
  });
  assert.ok(pay[1] > pay[0] && Math.abs(pay[1] - pay[0] * 1.25) <= 1);
});

test("five machines do what their label says", () => {
  const scene = (list) => {
    const k = bistro({ ...GRAND, machines: list });
    k.open();
    return k;
  };
  // Auto Rice Cooker: six servings on tap, where the old pot runs dry.
  const grab = (list) => {
    const k = scene(list),
      rice = k.walk(k.find("rice"));
    for (let i = 0; i < 12; i++) k.step({ x: -1, y: 1 });
    let got = 0;
    for (let i = 0; i < 5; i++) {
      k.p.hand = null;
      k.press();
      got += k.p.hand === "rice";
    }
    return { got, k, rice };
  };
  const slow = grab([]);
  assert.equal(slow.got, 3);
  assert.ok(slow.k.log.some((e) => e.kind === "wait"));
  const fast = grab(["cooker"]);
  assert.equal(fast.got, 5);
  for (let i = 0; i < 400; i++) fast.k.step({});
  assert.equal(fast.rice.stock, fast.rice.cap);
  assert.ok(fast.k.log.some((e) => e.kind === "steam"));
  // Turbo Prep Board: half the time at the knife.
  const chop = (list) => {
    const k = scene(list);
    Object.assign(k.state.orders[0], { dish: "sashimi", parts: [] });
    k.use(k.find("fish"));
    k.walk(k.find("board"));
    let n = 0;
    while (k.p.hand !== "salmon" && n < 200) k.step({ alt: true }), n++;
    return n;
  };
  const knives = [chop([]), chop(["turbo"])];
  assert.ok(Math.abs(knives[0] / knives[1] - 2) < 0.15, knives.join());
  // Dual-Burner Wok: two pans at once while the chef walks away.
  const k = scene(["burner"]);
  Object.assign(k.state.orders[0], { dish: "gyoza", parts: [] });
  Object.assign(k.state.orders[1], { dish: "tempura", parts: [] });
  const wok = k.find("wok");
  k.use(k.find("dumpling"));
  k.use(wok);
  k.use(k.find("shrimp"));
  k.walk(k.find("board"));
  while (k.p.hand === "shrimp") k.step({ alt: true });
  wok.slots[0] = { ...wok.slots[0], work: 0, done: false, item: "dumpling" };
  k.use(wok);
  assert.ok(wok.slots.every((s) => s && !s.done), "both rings lit");
  k.walk(k.find("fish"));
  for (let i = 0; i < 70; i++) k.step({});
  assert.deepEqual(wok.slots.map((s) => s.item), ["potsticker", "tempura"]);
  assert.ok(wok.slots.every((s) => s.done));
  assert.equal(k.log.filter((e) => e.kind === "ding").length, 2);
  // Heated Pass Shelf: patient guests, +15%, and a plated dish never expires.
  const warm = [[], ["heater"]].map((list) => {
    const one = scene(list);
    return { points: one.cook("sashimi").points, limit: createSimulation({ stageId: "story", seed: 5, options: { coopMode: "local2p", campaign: { ...GRAND, machines: list } } }).state.orders[0].limit };
  });
  assert.ok(Math.abs(warm[1].points - warm[0].points * 1.15) <= 1);
  assert.ok(Math.abs(warm[1].limit / warm[0].limit - 1.25) < 0.01);
  const shelf = bistro({ ...GRAND, machines: ["heater"] }, { stageId: "story" });
  shelf.open();
  Object.assign(shelf.state.orders[0], { dish: "onigiri", parts: ["rice", "nori"], ticks: 400 });
  shelf.use(shelf.find("a"));
  assert.equal(shelf.p.hand, "onigiri");
  for (let i = 0; i < 600; i++) shelf.step({});
  assert.equal(shelf.p.hand, "onigiri", "kept warm");
  // Matcha & Dessert Brewer: whisks both teas.
  assert.ok(layout(campaign({ ...GRAND, machines: [] }), "cozy").find((s) => s.key === "brew").off);
  const brew = scene(["brewer"]);
  Object.assign(brew.state.orders[0], { dish: "parfait", parts: [] });
  brew.make("matcha");
  assert.equal(machines.brewer.tier, 3);
});

test("a story day ends in the panel with coins, stars and a gift, then the next morning begins", () => {
  const k = bistro({}, { stageId: "story" });
  const { state } = k;
  assert.equal(state.phase, "card");
  assert.equal(state.card.who, "momo");
  assert.ok(state.card.text.length < 100);
  k.open();
  let guard = 0;
  while (state.phase === "play" && guard++ < DAY + 5) k.step(k.sim.botPolicy(0), k.sim.botPolicy(1));
  assert.equal(state.phase, "shop");
  const { today, camp } = state;
  assert.equal(today.day, 1);
  assert.equal(camp.day, 2);
  assert.ok(today.stars >= 1 && today.coins >= state.goals[today.stars - 1]);
  assert.equal(today.bonus, today.stars * 20);
  assert.equal(camp.coins, today.coins + today.bonus);
  assert.equal(camp.stars, today.stars);
  assert.deepEqual(today.gifts, ["maki", "bed"]);
  assert.equal(state.score, camp.coins);
  // Prep only jumps to Start, so nobody skips the shop by accident.
  for (let i = 0; i < 45; i++) k.step({});
  k.step({ y: 1 });
  k.step({ altPressed: true });
  assert.equal(state.phase, "shop");
  k.step({});
  k.step({ pressed: true });
  assert.equal(state.phase, "card");
  assert.equal(state.card.who, "hana");
  k.open();
  assert.ok(k.find("plot"), "the gift is planted by the shelf");
  assert.equal(state.orders[1].dish, "maki", "the new dish is on the menu at once");
});

test("the story keeps moving on neutral input and nobody is ever stuck on a card", () => {
  const sim = createSimulation({ stageId: "story", options: { coopMode: "local2p", campaign: {} } });
  for (let i = 0; i < 721; i++) sim.step({}, {});
  assert.equal(sim.state.phase, "play");
  const quick = createSimulation({ stageId: "story", options: { coopMode: "local2p", campaign: {} } });
  for (let i = 0; i < 19; i++) quick.step({ pressed: true }, {});
  assert.equal(quick.state.phase, "play", "one tap is enough");
});

test("starting over takes two presses, belongs to the host and keeps climbing revisions", () => {
  const k = bistro({ ...RICH, rev: 40 });
  k.open();
  k.shop();
  k.choose("reset", 1);
  assert.equal(k.state.camp.day, 12, "a guest cannot reset");
  assert.ok(k.log.some((e) => e.kind === "deny"));
  k.choose("reset");
  assert.equal(k.state.camp.day, 12);
  assert.ok(k.state.shop.confirm);
  // Looking away cancels it.
  k.step({ x: 1 });
  k.step({});
  assert.equal(k.state.shop.confirm, 0);
  k.choose("reset");
  for (let i = 0; i < 30; i++) k.step({});
  k.press();
  assert.equal(k.state.phase, "card");
  assert.deepEqual({ ...k.state.camp, rev: 0 }, campaign());
  assert.ok(k.state.camp.rev > 40);
});

test("cozy never hurries anyone: no ticket expires, and the garden still grows", () => {
  const k = bistro({ day: 5, beds: 1 });
  k.open();
  const orders = structuredClone(k.state.orders);
  k.use(k.find("plot"));
  for (let i = 0; i < 12000; i++) k.step({});
  assert.deepEqual(k.state.orders, orders);
  assert.equal(k.state.expired, 0);
  assert.equal(k.state.camp.plots[0].stage, 4);
  assert.equal(k.state.finished, false, "a shared screen plays as long as it likes");
  // Buttons and the counter book both open the panel. Prep closes it.
  k.use(k.find("desk"));
  assert.equal(k.state.phase, "shop");
  for (let i = 0; i < 45; i++) k.step({});
  k.step({ altPressed: true });
  assert.equal(k.state.phase, "play");
  assert.deepEqual(k.state.orders, orders, "tickets wait while you shop");
});

test("the sous-chef cooks every mode from neutral input, from either seat, in any bistro", () => {
  for (const stageId of ["story", "cozy"])
    for (const camp of [{}, { ...GRAND, tier: 2 }, GRAND])
      for (const seat of [0, 1]) {
        const sim = createSimulation({ stageId, seed: 11 + seat, options: { coopMode: "local2p", campaign: camp } });
        let last = 0;
        for (let f = 0; f < 6000; f++) {
          sim.step(seat ? {} : null, seat ? null : {});
          if (sim.state.phase !== "play" || sim.state.events.some((e) => e.kind === "serve")) last = f;
          assert.ok(f - last < 2400, stageId + " tier " + (camp.tier ?? 1) + " stalled at " + f);
        }
        const served = sim.state.today.served;
        assert.ok(served >= 4, stageId + " served " + served);
        assert.equal(sim.state.expired, 0);
      }
});

test("a perfect team grows from a stall to the grand bistro by playing alone", () => {
  const sim = createSimulation({ stageId: "story", seed: 721, options: { coopMode: "local2p", campaign: {} } });
  for (let f = 0; f < 90000 && sim.state.days < 14; f++) sim.step(sim.botPolicy(0), sim.botPolicy(1));
  const { camp } = sim.state;
  assert.equal(camp.tier, 3);
  assert.deepEqual(camp.machines, machineIds);
  assert.deepEqual(camp.recipes, dishes);
  assert.equal(camp.beds, BEDS);
  assert.equal(look(camp), 3);
  assert.equal(sim.state.expired, 0);
});

// ---- Page to simulation ----

/** A keyboard that turns the page's own key events into arcade input. */
function keyboard(t) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "KeyboardEvent");
  Object.defineProperty(globalThis, "KeyboardEvent", {
    configurable: true, writable: true,
    value: class {
      constructor(type, init) {
        Object.assign(this, { type }, init);
      }
    },
  });
  t.after(() => (prior ? Object.defineProperty(globalThis, "KeyboardEvent", prior) : delete globalThis.KeyboardEvent));
  const down = new Set(),
    seat = wire();
  return {
    down,
    target: { dispatchEvent: (e) => (e.type === "keydown" ? down.add(e.code) : down.delete(e.code)) },
    input: () => {
      const on = (code) => +down.has(code);
      return seat({ x: on("KeyD") - on("KeyA"), y: on("KeyW") - on("KeyS"), action: down.has("KeyF"), alt: down.has("KeyG") });
    },
  };
}

test("the page plays the save in and turns clicks into button presses, even with input delay", (t) => {
  for (const delay of [0, 3, 8]) {
    const board = keyboard(t),
      keys = createKeys(board.target),
      line = Array.from({ length: delay }, () => ({}));
    const sim = createSimulation({ stageId: "cozy", options: { coopMode: "online2p" } });
    const { state } = sim,
      camp = campaign({ ...RICH, tier: 1, coins: 900 });
    const run = (n, until) => {
      for (let i = 0; i < n && !until?.(); i++) {
        line.push(board.input());
        sim.step(line.shift(), {});
        keys.tick(state, camp, 0);
      }
    };
    run(900, () => state.linked);
    assert.ok(state.linked, "delay " + delay);
    assert.equal(state.camp.coins, 900);
    run(20);
    assert.equal(board.down.size, 0, "no key is left down");
    keys.want("skip");
    run(200, () => state.phase === "play");
    run(30);
    keys.want("bistro");
    run(200, () => state.phase === "shop");
    assert.equal(state.phase, "shop");
    keys.want("wing2");
    run(400, () => state.camp.tier === 2);
    assert.equal(state.camp.tier, 2, "a click buys the terrace");
    run(40);
    keys.want("go");
    run(400, () => state.phase === "play");
    assert.equal(state.phase, "play");
    run(40);
    assert.equal(keys.busy, false);
    keys.reset();
  }
});

function desk(t, box = drawer()) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: box, configurable: true, writable: true });
  t.after(() => (prior ? Object.defineProperty(globalThis, "localStorage", prior) : delete globalThis.localStorage));
  return box;
}
const quiet = { audible: () => false };

test("one saved kitchen continues in solo, on a shared screen and online, and only the host writes it", (t) => {
  const box = desk(t),
    board = keyboard(t);
  const read = () => JSON.parse(box.map.get(KEY) ?? "null");
  // Start on a shared screen. Two bots play two days.
  const first = open({ stageId: "story", coopMode: "local2p", ...quiet });
  first.game.render(1 / 60, "ready");
  for (let f = 0; f < 12000 && !(read()?.day > 2); f++) {
    first.game.update(1 / 60, first.game.botPolicy(0), first.game.botPolicy(1));
    first.game.render(1 / 60, "play", 1);
  }
  first.game.dispose();
  const saved = read();
  assert.ok(saved.day > 2 && saved.coins > 0 && saved.stars > 0);
  // Continue alone: the page types the save in through the arcade's keys.
  Object.defineProperty(globalThis, "window", { value: board.target, configurable: true, writable: true });
  t.after(() => delete globalThis.window);
  const solo = open({ stageId: "cozy", ...quiet });
  solo.game.render(1 / 60, "ready");
  assert.equal(solo.game.inspect().camp.day, saved.day, "the start screen already shows it");
  solo.game.reset();
  for (let f = 0; f < 90; f++) {
    solo.game.update(1 / 60, board.input(), null);
    solo.game.render(1 / 60, "play", 1);
  }
  const alone = solo.game.inspect();
  assert.ok(alone.linked);
  assert.equal(alone.camp.day, saved.day);
  assert.equal(alone.camp.coins, saved.coins);
  solo.game.dispose();
  // Continue online: the guest's own, richer save must neither load nor change.
  const host = open({ stageId: "cozy", coopMode: "online2p", localSlot: 0, ...quiet });
  host.game.reset();
  const guest = open({ stageId: "cozy", coopMode: "online2p", localSlot: 1, ...quiet });
  guest.game.reset();
  for (let f = 0; f < 3000; f++) {
    const one = f < 60 ? board.input() : digital(host.game.botPolicy(0)),
      two = digital(host.game.botPolicy(1));
    guest.game.update(1 / 60, one, two);
    const text = box.map.get(KEY);
    guest.game.render(1 / 60, "play", 1);
    assert.equal(box.map.get(KEY), text, "a guest never writes");
    host.game.update(1 / 60, one, two);
    host.game.render(1 / 60, "play", 1);
    if (f < 300) assert.deepEqual(host.game.inspect(), guest.game.inspect(), "online tick " + (f + 1));
  }
  assert.deepEqual(host.game.inspect(), guest.game.inspect());
  assert.equal(host.game.inspect().camp.day, saved.day);
  assert.ok(read().rev > saved.rev, "the host's progress is saved");
  host.game.dispose();
  guest.game.dispose();
});

test("replays, exhibitions and unlinked runs never touch the save", (t) => {
  const box = desk(t);
  createSave(box).commit(campaign(RICH), "story");
  const before = box.map.get(KEY);
  const run = (options, frames) => {
    const { game } = open({ stageId: "cozy", ...options });
    for (let f = 0; f < frames; f++) {
      game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
      game.render(1 / 60, "play", 1);
    }
    const { score, linked } = game.inspect();
    game.dispose();
    return { score, linked };
  };
  assert.ok(run({}, 2500).score > 0);
  assert.ok(run({ mode: "botvbot", coopMode: "local2p", ...quiet }, 2500).score > 0);
  assert.equal(run(quiet, 2500).linked, false);
  assert.equal(box.map.get(KEY), before);
});

// ---- The bistro on stage ----

test("counter bevels keep all faces outward and reuse their 24 vertices", () => {
  const { geometry } = box(new Group(), 0xffffff, 0, 0, 0, 1.5, 0.1, 1.38, 0.045);
  const { index, attributes } = geometry;
  assert.equal(attributes.position.count, 24);
  assert.equal(index.count, 44 * 3);
  const triangle = new Triangle(), normal = new Vector3();
  for (let i = 0; i < index.count; i += 3) {
    triangle.setFromAttributeAndIndices(attributes.position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
    assert.ok(triangle.getNormal(normal).dot(triangle.a) > 0, "inverted face " + i / 3);
  }
  geometry.dispose();
});

test("the grand bistro with garden and machines draws in few calls, interpolates and cleans up", () => {
  const { scene, camera, game } = open({ stageId: "cozy", coopMode: "local2p", campaign: RICH });
  let peakTriangles = 0;
  const calls = () => {
    let triangles = 0, main = 0,
      shadow = 0;
    scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return;
      if (o.isInstancedMesh && !o.count) return;
      main++;
      if (o.castShadow) shadow++;
      if (o.isMesh) {
        const g = o.geometry;
        const indices = Math.min(g.drawRange.count, g.index?.count ?? g.attributes.position.count);
        triangles += (indices / 3) * (o.isInstancedMesh ? o.count : 1) * (o.castShadow ? 2 : 1);
      }
    });
    peakTriangles = Math.max(peakTriangles, triangles);
    return main + shadow;
  };
  let peak = 0;
  for (let f = 0; f < 1500; f++) {
    game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
    game.render(1 / 120, "play", 0.5);
    game.render(1 / 120, "play", 1);
    peak = Math.max(peak, calls());
  }
  assert.ok(peak <= 25, "peak " + peak);
  assert.ok(peakTriangles < 150000, "peak triangles " + peakTriangles);
  const kit = scene.getObjectByName("bistro-kit");
  assert.ok(kit.isSkinnedMesh, "wings, machines and garden are one mesh");
  assert.ok(kit.geometry.drawRange.count < kit.geometry.index.count, "hidden crops excluded");
  assert.equal(kit.castShadow, false, "tiny clutter stays out of the shadow pass");
  assert.ok(kit.skeleton.bones.every((b) => Number.isFinite(b.matrixWorld.elements[12])));
  assert.ok(Number.isFinite(camera.position.length()));
  game.reset();
  game.render(1 / 60, "ready");
  game.dispose();
  assert.equal(scene.children.length, 0);
});

test("reduced motion and low quality draw the same bistro", () => {
  const states = [{}, { reducedMotion: true }, { quality: "low" }].map((extra) => {
    const { game } = open({ stageId: "story", coopMode: "local2p", campaign: RICH }, extra);
    for (let f = 0; f < 600; f++) {
      game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
      game.render(1 / 60, "play", 1);
    }
    const state = game.inspect();
    game.dispose();
    return state;
  });
  assert.deepEqual(states[0], states[1]);
  assert.deepEqual(states[0], states[2]);
});

test("garden, machines and coins have their own sounds, and the bistro plays its tea tune", (t) => {
  const s = studio(t),
    sim = createSimulation({ stageId: "cozy", options: { coopMode: "local2p", campaign: GRAND } });
  for (let i = 0; i < 25; i++) sim.step({ pressed: i > 20 }, {});
  const cues = [
    { kind: "plant" }, { kind: "seed" }, { kind: "water" }, { kind: "sprout" }, { kind: "ripe" }, { kind: "harvest" }, { kind: "steam" },
    { kind: "fry" }, { kind: "ding" }, { kind: "wait" }, { kind: "card" }, { kind: "open" }, { kind: "nav" }, { kind: "ask" }, { kind: "deny" },
    { kind: "shop" }, { kind: "closed", stars: 2 }, { kind: "buy", id: "turbo" }, { kind: "wing", id: "wing2" }, { kind: "serve", fresh: true, points: 20 },
    { kind: "serve", points: 20, chained: true }, { kind: "serve", points: 20, critic: true },
  ];
  const count = (queue) => {
    FakeContext.all = [];
    const audio = createAudio(s.audible, null, { tune: 3, view: s.view });
    audio.frame("play", sim.state, queue);
    const n = s.ctx.started.length;
    audio.dispose();
    return n;
  };
  const calm = count([]);
  const heard = (cue) => count([{ x: 0, z: 0, slot: 0, ...cue }]);
  for (const cue of cues) assert.ok(heard(cue) > calm, cue.kind);
  for (const daily of Object.keys(dailies)) assert.ok(heard({ kind: "card", daily }) > heard({ kind: "card" }) + 3, daily + " signs its card");
  const plain = heard({ kind: "serve", points: 20 });
  assert.ok(heard({ kind: "serve", points: 20, chained: true }) > plain);
  assert.ok(heard({ kind: "serve", points: 20, critic: true }) >= plain + 9, "three shells of three sounds");
  for (const stageId of ["story", "cozy"]) {
    FakeContext.all = [];
    const { game } = open({ stageId, coopMode: "local2p", audible: s.audible, campaign: GRAND });
    for (let f = 0; f < 400; f++) {
      game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
      game.render(1 / 60, "play", 1);
      s.pass(1000 / 60);
    }
    assert.ok(s.ctx.started.length > 20, stageId);
    s.pass(700);
    s.pass(200);
    assert.equal(s.ctx.state, "suspended", "silent once the shell stops drawing");
    game.dispose();
    s.pass(200);
    assert.equal(s.ctx.state, "closed");
  }
});

// Exercise the same observer as the renderer without requiring a GL context.
function diners(stageId = "harbor-stall", options = {}) {
  const sim = createSimulation({ stageId, seed: 42, options });
  const line = customerLine(sim.state), bells = [];
  function advance(n, a = {}, b = {}) {
    for (let i = 0; i < n; i++) {
      sim.step(a, b);
      line.step(bells);
    }
    return line.sample(1);
  }
  return { state: sim.state, line, bells, advance };
}

test("two guests waddle in between ticks, wave, ring once each and follow live patience", () => {
  const { line, advance, state, bells } = diners();
  const cover = line.sample(1, true, 0);
  assert.deepEqual(cover.slice(0, 2).map(g => g.phase), ["ready", "ready"]);
  const [a, b] = advance(38);
  assert.equal(a.phase, "approach");
  assert.equal(b.phase, "approach");
  const x = a.x;
  assert.ok(line.sample(0.5)[0].x < x);
  assert.equal(line.sample(1)[0].x, x);
  advance(88);
  assert.equal(a.phase, "ordering");
  assert.ok(a.wave > 0 && b.wave > 0);
  assert.equal(a.dish, state.orders[0].dish);
  assert.equal(b.dish, state.orders[1].dish);
  assert.equal(a.mood, "happy");
  advance(50);
  assert.equal(b.phase, "waiting");
  assert.deepEqual(bells.map(e => e.kind), ["arrival", "arrival"]);
  const ticket = state.orders[0];
  ticket.ticks = ticket.limit / 2 + 1;
  assert.equal(advance(1)[0].mood, "eager");
  ticket.ticks = ticket.limit / 5 + 1;
  assert.equal(advance(1)[0].mood, "eager");
  assert.equal(advance(1)[0].mood, "urgent");
  assert.equal(b.mood, "happy");
  assert.equal(bells.length, 2);
});

// Hand both chefs a finished plate at the bell on the same tick.
function deliver({ state, advance }, seats = [0, 1]) {
  const inputs = [{}, {}];
  for (const i of seats) {
    const o = state.orders[1 - i];
    o.taken = true;
    Object.assign(state.chefs[i], { hand: o.dish, orderId: o.id, x: 0, z: -2, dx: 0, dz: -1, task: null });
    inputs[i] = { pressed: true };
  }
  const served = state.served;
  const guests = advance(1, ...inputs);
  assert.equal(state.served, served + seats.length);
  return guests;
}

test("both players can deliver opposite trays on one tick and carry out the correct meals", () => {
  const room = diners("bamboo-express"), { state, advance, line } = room;
  advance(180);
  const dishes = state.orders.map(o => o.dish);
  const guests = deliver(room);
  // There is no room for tables beside the train, so everyone eats on the way.
  assert.deepEqual(guests.slice(4).map(g => g.size), [0, 0]);
  const gone = guests.slice(2, 4);
  assert.deepEqual(gone.map(g => g.dish), dishes);
  advance(12);
  for (const g of gone) {
    assert.equal(g.phase, "receiving");
    assert.ok(g.slide > 0 && g.slide < 1 && !g.holding);
  }
  advance(28);
  assert.equal(guests[2].phase, "celebrating");
  assert.ok(guests[2].lift > 0 && guests[3].holding);
  const yaw = guests[2].yaw;
  assert.notEqual(line.sample(0.5)[2].yaw, yaw);
  advance(70);
  assert.equal(guests[0].phase, "approach");
  assert.equal(guests[2].phase, "leaving");
  assert.ok(guests[2].holding && guests[3].holding);
  assert.deepEqual(gone.map(g => g.dish), dishes);
  advance(82);
  assert.equal(guests[2].size, 0);
  assert.equal(guests[3].size, 0);
});

test("served guests walk to a free stool, eat for three and a half seconds, tip, wave and stroll off", () => {
  for (const stage of ["harbor-stall", "lantern-market"]) {
    const room = diners(stage), { state, advance, line, bells } = room;
    advance(180);
    const dishes = state.orders.map(o => o.dish);
    const guests = deliver(room), [left, right] = guests.slice(4);
    assert.deepEqual([left.dish, right.dish], dishes);
    assert.deepEqual(guests.slice(2, 4).map(g => g.size), [0, 0], "nobody is drawn twice");
    const phases = [[], []], ticks = [{}, {}];
    let step = 0;
    let { x } = left;
    for (let t = 0; t < 600 && (left.size || right.size); t++) {
      advance(1);
      [left, right].forEach((g, i) => {
        if (!g.size) return;
        if (phases[i].at(-1) !== g.phase) phases[i].push(g.phase);
        ticks[i][g.phase] = (ticks[i][g.phase] ?? 0) + 1;
        if (g.phase === "dining") {
          assert.ok(g.sit === 1 && g.holding && !g.tip);
          assert.equal(g.x, i ? STOOL.x : -STOOL.x);
        }
        // The ticket cards cover anyone who strays much farther back.
        assert.ok(g.z < -4 && g.z > -5.8, "on the walkway at " + g.z);
      });
      if (left.size) step = Math.max(step, Math.abs(left.x - x)), ({ x } = left);
    }
    for (const i of [0, 1]) {
      assert.deepEqual(phases[i], ["receiving", "celebrating", "seating", "sitting", "dining", "farewell", "leaving"]);
      assert.equal(ticks[i].dining, EAT);
      assert.equal(ticks[i].farewell, THANK);
    }
    assert.equal(EAT / 60, 3.5);
    assert.ok(step < 0.16, "nobody jumps along the walkway: " + step);
    // In the classic kitchens the thank-you is a gesture. It is worth nothing.
    const tips = bells.filter(e => e.kind === "tip");
    assert.deepEqual(tips.map(e => e.points), [0, 0]);
    // The stools are free again, and the shift starts over with an empty room.
    advance(200);
    deliver(room);
    assert.ok(line.sample(1).slice(4).every(g => g.id));
    line.reset();
    assert.ok(line.sample(1).slice(2).every(g => !g.size));
  }
});

test("a guest who finds both stools taken carries the meal home instead", () => {
  const room = diners("harbor-stall"), { state, advance } = room;
  advance(180);
  deliver(room);
  advance(40);
  const dish = state.orders[1].dish;
  const guests = deliver(room, [0]);
  assert.deepEqual(guests.map(g => !!g.id), [true, true, false, true, true, true]);
  assert.equal(guests[3].dish, dish);
  advance(120);
  assert.equal(guests[3].phase, "leaving");
  assert.ok(guests[3].holding && guests[4].size && guests[5].size);
});

test("every dish is somebody's favorite, and each guest's cravings are on some menu", () => {
  assert.deepEqual(Object.values(cravings).flat().sort(), [...dishes].sort());
  assert.deepEqual(Object.keys(cravings), cast);
  // The critic's badge is on the first ticket of every festival night.
  const market = diners("lantern-market"), [critic] = market.advance(165);
  assert.ok(critic.loved && critic.name === "critic");
  deliver(market);
  const cue = market.bells.find(e => e.kind === "loved" && e.tray === 0);
  assert.ok(cue, "a favorite is announced when it is served");
  assert.ok(market.line.sample(1)[4].loved, "the diner keeps the smile");
});

test("a dine-in tip is fifteen coins and a favorite pays a fifth more, in the bistro alone", () => {
  const play = (camp, stageId, fix) => {
    const k = bistro(camp, { stageId });
    k.open();
    fix?.(k.state);
    return k;
  };
  // Day 13 is a lantern festival. It only touches fever, so plain dishes keep their price.
  const terrace = { ...GRAND, day: 13, tier: 2, machines: [] };
  for (const mode of ["story", "cozy"]) {
    const { state, cook, step, log } = play(terrace, mode);
    // The guest on tray A is settled by ticket number. Ask for both kinds.
    const name = () => patron(state, 0, state.orders[0].id, "onigiri");
    const pay = [];
    for (let i = 0; i < 8 && pay.filter((e) => e.loved).length < 1 | pay.filter((e) => !e.loved).length < 1; i++) {
      const loved = name() === "student";
      state.combo = state.fever = 0;
      state.orders[0].ticks = state.orders[0].limit;
      const e = cook("onigiri");
      assert.equal(!!e.loved, loved);
      pay.push(e);
      for (let t = 0; t < 500; t++) step({});
    }
    assert.ok(pay.some((e) => e.loved) && pay.some((e) => !e.loved), "both kinds of guest came");
    const before = state.score, { tips } = state.today;
    cook("onigiri");
    const paid = state.score;
    assert.ok(paid > before);
    log.length = 0;
    for (let t = 0; t < 520; t++) step({});
    const tip = log.filter((e) => e.kind === "tip");
    assert.equal(tip.length, 1);
    assert.equal(tip[0].points, TIP);
    assert.equal(TIP, 15);
    assert.equal(state.score, paid + TIP);
    assert.equal(state.today.tips, tips + TIP);
    assert.deepEqual(state.tables, [null, null]);
  }
  // The first stall is a counter and nothing else. Classic never has a till.
  assert.equal(nooks(play({ ...GRAND, tier: 1, machines: [] }, "story").state), false);
  const classic = createSimulation({ stageId: "harbor-stall" }).state;
  assert.ok(!("tables" in classic) && !("today" in classic));
});

test("the last guests of the day pay before the lanterns go out, and only once", () => {
  const k = bistro({ ...GRAND, tier: 2, coins: 0, machines: [] }, { stageId: "story" });
  k.open();
  const { state } = k;
  k.cook("onigiri");
  assert.ok(state.tables.some(Boolean));
  const { coins } = state.today;
  state.dayTick = DAY - 2;
  k.log.length = 0;
  for (let t = 0; t < 30 && state.phase === "play"; t++) k.step({});
  assert.notEqual(state.phase, "play");
  assert.equal(k.log.filter((e) => e.kind === "tip").length, 1);
  assert.equal(state.today.tips, TIP);
  assert.equal(state.score, coins + TIP);
  assert.ok(state.camp.coins >= coins + TIP);
});

test("two devices agree on every stool, tip and high five through days of lockstep", () => {
  for (const [stageId, camp] of [["story", GRAND], ["cozy", { ...GRAND, tier: 2 }], ["lantern-market"], ["harbor-stall"]]) {
    const side = () => {
      const sim = createSimulation({ stageId, seed: 11, options: { coopMode: "online2p", campaign: camp } });
      const line = customerLine(sim.state), fives = highFives(sim.state), cues = [];
      return { sim, line, fives, cues };
    };
    const a = side(), b = side();
    let tips = 0, clapped = 0;
    for (let i = 0; i < 6000; i++) {
      const inputs = [a.sim.botPolicy(0), a.sim.botPolicy(1)];
      for (const s of [a, b]) {
        s.cues.length = 0;
        s.sim.step(...inputs);
        s.line.step(s.cues);
        s.fives.step(s.cues);
      }
      // One device draws often, the other hardly at all.
      a.line.sample(0.3);
      if (i % 40 === 0) {
        assert.equal(JSON.stringify(a.sim.state), JSON.stringify(b.sim.state));
        const seen = (s) => JSON.stringify(s.line.sample(1).filter((g) => g.size));
        assert.equal(seen(a), seen(b));
      }
      assert.equal(JSON.stringify(a.cues), JSON.stringify(b.cues));
      clapped += a.cues.some((e) => e.kind === "five");
      tips += (camp ? a.sim.state.events : a.cues).filter((e) => e.kind === "tip").length;
    }
    assert.ok(tips > 3, stageId + " seats its guests: " + tips);
    assert.ok(clapped > 0, stageId + " has something to cheer about");
    if (camp) assert.equal(a.sim.state.score % 1, 0);
  }
});

test("chefs high-five on fever and when a pass lands in the other's hands, never on a fumble", () => {
  const state = { events: [], chefs: [{ x: -2, z: 1, hand: null }, { x: 2, z: 0, hand: null }] };
  const watch = highFives(state), cues = [];
  const step = (n, events = []) => {
    for (let i = 0; i < n; i++) {
      state.events = i ? [] : events;
      watch.step(cues);
    }
  };
  const toss = () => {
    state.chefs[1].hand = "salmon";
    return [{ kind: "toss", slot: 0, to: 1 }];
  };
  step(16, toss());
  assert.equal(cues.length, 0, "wait for the food to land");
  step(6);
  assert.deepEqual({ ...cues[0] }, { kind: "five", slot: -1, x: 0, z: 0.5, pass: true });
  // Passing back and forth is not a party every time.
  step(60, toss());
  assert.equal(cues.length, 1);
  step(120);
  // Dropped or used before it settled: no clap.
  step(4, toss());
  state.chefs[1].hand = null;
  step(40);
  assert.equal(cues.length, 1);
  // A throw at a counter has nobody to clap with.
  step(40, [{ kind: "toss", slot: 0, at: "a" }]);
  assert.equal(cues.length, 1);
  step(1, [{ kind: "fever", slot: 0 }]);
  assert.equal(cues.length, 2);
  assert.equal(cues[1].pass, false);
  watch.reset();
  step(30);
  assert.equal(cues.length, 2);
});

test("a raised palm meets the mate's side, and settles back where it was", () => {
  const rig = chef(new Group(), "#ff6b4a");
  const p = { slot: 0, dx: 0, dz: 1, hand: null, moving: false, task: null, work: 0 };
  const hands = rig.root.children[0].children.filter((o) => o.name === "Hand");
  const pose = (n) => {
    for (let i = 0; i < n; i++) rig.pose(1, p, false, false, 0, 1 / 60);
  };
  pose(30);
  const rest = hands.map((h) => h.position.y);
  for (const [bearing, up] of [[1.4, 1], [-1.4, 0]]) {
    rig.five(FIVE, bearing);
    pose(20);
    assert.ok(hands[up].position.y > 1.2 && hands[1 - up].position.y < 0.8);
    assert.equal(Math.sign(hands[up].position.x), up ? 1 : -1);
    pose(60);
    hands.forEach((h, i) => assert.ok(Math.abs(h.position.y - rest[i]) < 0.02 && h.scale.x === 1));
  }
  // Reduced motion keeps both feet and both hands where they were.
  rig.five(FIVE, 1.4);
  rig.pose(1, p, false, true, 0, 1 / 60);
  assert.ok(hands[1].position.y < 0.8);
});

test("the market's blossom is smooth, painted from cream to rose and joins one draw", () => {
  const p = new Group();
  sakura(p, 8.68, -1.7, 1);
  let triangles = 0;
  p.traverse((o) => {
    if (!o.isMesh) return;
    triangles += o.geometry.index.count / 3;
    const { normal } = o.geometry.attributes;
    for (let i = 0; i < normal.count; i += 7) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3);
  });
  assert.ok(triangles > 2000 && triangles < 8000, triangles + " triangles a tree");
  const tree = fuse(p);
  assert.equal(p.children.length, 1);
  const { color } = tree.geometry.attributes;
  let light = 0, dark = 1;
  for (let i = 0; i < color.count; i++) {
    light = Math.max(light, color.getY(i));
    dark = Math.min(dark, color.getY(i));
  }
  assert.ok(light > 0.7 && dark < 0.1, "the gradient survives the merge");
});

test("missed diners shake and leave empty-handed while their replacements arrive", () => {
  const { state, advance } = diners();
  advance(180);
  for (const o of state.orders) o.ticks = 1;
  const guests = advance(1);
  assert.equal(state.expired, 2);
  assert.equal(guests[2].phase, "disappointed");
  assert.equal(guests[3].mood, "sad");
  assert.equal(guests[0].id, state.orders[0].id);
  const yaw = guests[2].yaw;
  assert.notEqual(advance(4)[2].yaw, yaw);
  advance(60);
  assert.equal(guests[3].phase, "leaving");
  assert.ok(!guests[2].holding && !guests[3].holding);
  advance(90);
  assert.equal(guests[2].size, 0);
});

test("festival and imperial recipes attract the critic and tier three opens the golden pass", () => {
  const market = diners("lantern-market");
  const [critic] = market.advance(165);
  assert.equal(critic.name, "critic");
  assert.equal(critic.dish, "golden");
  assert.ok(Math.abs(critic.x) < 1);
  for (const mode of ["cozy", "story"]) {
    const { advance, line, state } = diners(mode, { campaign: GRAND, coopMode: "local2p" });
    advance(130, { pressed: true });
    assert.equal(state.phase, "play");
    const [, vip] = advance(210);
    assert.equal(vip.name, "critic");
    assert.equal(vip.phase, "waiting");
    assert.ok(Math.abs(vip.x - state.stations.find(s => s.vip).x) < 1);
    if (mode === "cozy") assert.equal(vip.patience, 1);
    state.orders[0].dish = "imperial";
    line.reset();
    assert.equal(line.sample(1)[0].name, "critic");
    assert.equal(line.sample(1)[0].vip, true);
  }
});

test("300/300 online ticks match byte for byte with different customer render schedules", () => {
  const options = { stageId: "harbor-stall", coopMode: "online2p" };
  const { game: host } = open({ ...options, localSlot: 0 });
  const { game: guest } = open({ ...options, localSlot: 1 }, { reducedMotion: true });
  const reference = createSimulation({ seed: 3, options });
  for (let i = 0; i < 300; i++) {
    const a = reference.botPolicy(0), b = reference.botPolicy(1);
    reference.step(a, b);
    host.update(1 / 60, a, b);
    guest.update(1 / 60, a, b);
    host.render(1 / 120, "play", 0.5);
    host.render(1 / 120, "play", 1);
    if (i % 3 === 0) guest.render(1 / 20, "play", 0.25);
    const bytes = JSON.stringify(reference.state);
    assert.equal(JSON.stringify(host.inspect()), bytes);
    assert.equal(JSON.stringify(guest.inspect()), bytes);
  }
  assert.ok(reference.state.served > 0);
  host.dispose();
  guest.dispose();
});

// ---- Daily events, the recipe book and the harbor ----

const DAYS = { critic: 8, lantern: 9, bloom: 10, rush: 11 };

test("every Story morning brings one of four events, picked by the day alone", () => {
  for (let day = 1; day <= 60; day += 4) {
    const four = [0, 1, 2, 3].map((n) => dailyOf(day + n));
    if (day !== 13) assert.equal(new Set(four).size, 4, "days " + day + " to " + (day + 3) + ": " + four);
  }
  assert.equal(dailyOf(15), "lantern", "the harbor festival of the story");
  for (const [daily, day] of Object.entries(DAYS)) {
    assert.equal(dailyOf(day), daily);
    assert.ok(dailies[daily].name && dailies[daily].line && dailies[daily].tag);
    const seeds = [1, 721].map((seed) => {
      const { state } = createSimulation({ stageId: "story", seed, options: { coopMode: "local2p", campaign: { ...GRAND, day } } });
      return state.daily;
    });
    assert.deepEqual(seeds, [daily, daily]);
    // The morning card carries it, for the panel and the jingle.
    const k = bistro({ ...GRAND, day }, { stageId: "story" });
    k.step({});
    const card = k.log.find((e) => e.kind === "card");
    if (card) assert.equal(card.daily, daily);
    k.open();
    assert.equal(k.state.daily, daily);
  }
});

test("Cozy has calm days and Classic Rush has no event at all", () => {
  for (const day of Object.values(DAYS)) {
    const { state } = createSimulation({ stageId: "cozy", options: { coopMode: "local2p", campaign: { ...GRAND, day } } });
    assert.equal(state.daily, null);
    assert.deepEqual(perks(state), {});
    assert.equal(feverRate(state), 1.5);
    assert.equal(visiting(state, 3), false);
  }
  for (const { id } of classics) {
    const sim = createSimulation({ stageId: id });
    for (let i = 0; i < 1200; i++) {
      sim.step(sim.botPolicy(0), sim.botPolicy(1));
      for (const e of sim.state.events) assert.ok(!("critic" in e) && !("chained" in e) && !("daily" in e));
    }
    assert.ok(!("daily" in sim.state));
    assert.deepEqual(perks(sim.state), {});
  }
});

/** Serve one onigiri on an event day, and the same plate with the event struck out. */
function pays(daily, set = {}) {
  return [daily, null].map((event) => {
    const k = bistro({ ...GRAND, day: DAYS[daily], tier: 2, machines: [] }, { stageId: "story" });
    k.open();
    k.state.daily = event;
    // Without a named ticket, take the first whose guest has no taste for onigiri.
    const { id = [1, 2, 4].find((n) => patron(k.state, 0, n, "onigiri") !== "student"), ...rest } = set;
    k.state.orders[0].id = id;
    // Long timers keep the walk from ending the chain or the fever.
    k.state.orders[0].ticks = k.state.orders[0].limit = 1e6;
    Object.assign(k.state, rest);
    const e = k.cook("onigiri");
    assert.equal(e.loved, false);
    return e;
  });
}
const near = (a, b, rate, why) => assert.ok(Math.abs(a - b * rate) <= rate / 2 + 0.5, why + ": " + a + " against " + b);

test("the critic tips half again on every third ticket and asks for the best plate in the house", () => {
  const [asked, other] = pays("critic", { id: 3 });
  assert.equal(asked.critic, true);
  assert.equal(other.critic, false);
  near(asked.points, other.points, 1.5, "critic");
  const [with2, without2] = pays("critic");
  assert.equal(with2.critic, false);
  assert.equal(with2.points, without2.points);
  // Whole days: each third ticket seats a critic, whatever tray it lands on.
  const sim = createSimulation({ stageId: "story", seed: 5, options: { coopMode: "local2p", campaign: { ...GRAND, day: 8, tier: 2 } } });
  const seen = new Map();
  for (let i = 0; i < 7000 && sim.state.camp.day === 8; i++) {
    sim.step(sim.botPolicy(0), sim.botPolicy(1));
    if (sim.state.phase === "play") sim.state.orders.forEach((o, slot) => seen.set(o.id, [o.dish, patron(sim.state, slot, o.id, o.dish)]));
  }
  const best = sim.state.camp.recipes.reduce((a, b) => (recipes[b].value > recipes[a].value ? b : a));
  const thirds = [...seen].filter(([id]) => id % 3 === 0);
  assert.ok(thirds.length > 2, "critics came: " + thirds.length);
  for (const [, [, guest]] of thirds) assert.equal(guest, "critic");
  assert.ok(thirds.some(([, [dish]]) => dish === best));
});

test("the lantern festival doubles fever and nothing else", () => {
  const [lit, plain] = pays("lantern", { fever: 1e6 });
  near(lit.points, plain.points, 2 / 1.5, "fever");
  const [calm, same] = pays("lantern");
  assert.equal(calm.points, same.points);
  assert.equal(feverRate({ daily: "lantern" }), 2);
});

test("a bloom ripens every bed in half the time, watered or dry", () => {
  for (const water of [0, 1]) {
    const [fast, slow] = ["bloom", null].map((event) => {
      const k = bistro({ ...GRAND, day: DAYS.bloom, plots: [{ crop: 0, stage: 1 }] }, { stageId: "story" });
      k.open();
      k.state.daily = event;
      const plot = k.state.camp.plots[0];
      Object.assign(plot, { stage: 1, grow: 0, water });
      let ticks = 0;
      while (plot.stage === 1 && ticks < GROW * 2) k.step({}), ticks++;
      return ticks;
    });
    assert.ok(Math.abs(slow - fast * 2) <= 2, "water " + water + ": " + fast + " against " + slow);
  }
});

test("the lunch rush pays chains a quarter more, hurries tickets and hurries guests", () => {
  const [chain, plain] = pays("rush", { combo: 2, chain: 1e6 });
  assert.equal(chain.chained, true);
  assert.equal(plain.chained, false);
  near(chain.points, plain.points, 1.25, "chain");
  const [first, same] = pays("rush");
  assert.equal(first.chained, false, "the first dish starts a chain, it does not continue one");
  assert.equal(first.points, same.points);
  // Tickets are a tenth shorter. The opening dish is always onigiri.
  const limit = (day) => createSimulation({ stageId: "story", options: { coopMode: "local2p", campaign: { ...GRAND, day } } }).state.orders[0].limit;
  const expected = (day) => (74 - Math.min(18, day) * 1.1 + recipes.onigiri.value / 20) * 60 * 1.25;
  assert.ok(Math.abs(limit(DAYS.rush) - expected(DAYS.rush) * 0.9) <= 1);
  assert.ok(Math.abs(limit(DAYS.bloom) - expected(DAYS.bloom)) <= 1);
  // Guests reach the counter in about half the ticks.
  const walk = (day) => {
    const { state, advance } = diners("story", { campaign: { ...GRAND, day, tier: 2 }, coopMode: "local2p" });
    for (let i = 0; i < 200 && state.phase !== "play"; i++) advance(1, { pressed: i % 20 === 19 });
    let ticks = 0;
    while (!["ordering", "waiting"].includes(advance(1)[0].phase) && ticks < 400) ticks++;
    return ticks;
  };
  const [hurried, usual] = [walk(DAYS.rush), walk(DAYS.bloom)];
  assert.ok(hurried < usual * 0.7, hurried + " against " + usual);
});

test("two devices stay byte-exact through all four event days, and a reset repeats them", () => {
  const side = (localSlot) => createSimulation({ seed: 404, options: { stageId: "story", coopMode: "online2p", localSlot } });
  const a = side(0), b = side(1), intro = sent({ ...GRAND, day: 8, tier: 2 }), seats = [wire(), wire()];
  const lines = [customerLine(a.state), customerLine(b.state)];
  const days = new Set(), marks = { critic: 0, chained: 0 };
  for (let f = 0; f < 18000 && !a.state.finished; f++) {
    const inputs = [seats[0](intro[f] ?? a.botPolicy(0)), seats[1](a.botPolicy(1))];
    a.step(...inputs);
    b.step(...JSON.parse(JSON.stringify(inputs)));
    for (const line of lines) line.step([]);
    // One screen draws every tick, the other now and then.
    lines[0].sample(0.4);
    if (f % 50 === 0) assert.equal(JSON.stringify(a.state), JSON.stringify(b.state));
    if (a.state.phase === "play") days.add(a.state.daily);
    for (const e of a.state.events) if (e.kind === "serve") marks.critic += e.critic, marks.chained += e.chained;
  }
  assert.equal(JSON.stringify(a.state), JSON.stringify(b.state));
  assert.ok(days.has("critic") && days.has("lantern"), [...days].join());
  assert.ok(marks.critic > 0);
  // The recording limit ends a sitting early, so play the other two from their own morning.
  for (const day of [DAYS.bloom, DAYS.rush]) {
    const make = () => createSimulation({ seed: 9, options: { stageId: "story", coopMode: "local2p", campaign: { ...GRAND, day } } });
    const [c, d] = [make(), make()];
    const tape = [];
    for (let f = 0; f < 5000; f++) {
      const inputs = [digital(c.botPolicy(0)), digital(c.botPolicy(1))];
      tape.push(inputs);
      c.step(...inputs);
      for (const e of c.state.events) if (e.kind === "serve") marks.chained += e.chained;
    }
    for (const inputs of tape) d.step(...structuredClone(inputs));
    assert.equal(JSON.stringify(c.state), JSON.stringify(d.state));
  }
  assert.ok(marks.chained > 0);
});

test("a recorded solo run through event days passes the score check from its buttons", () => {
  for (const day of [DAYS.critic, DAYS.bloom]) {
    const intro = sent({ ...GRAND, day }), seat = wire(), seen = new Set();
    let end = null;
    const log = createReplay("bentokitchen", "standard", { stageId: "story", character: "momo", partner: "yuzu" });
    const sim = createSimulation({ seed: 721, options: { stageId: "story", coopMode: "solo" }, finish: (r) => (end = r) });
    for (let f = 0; !end && f < 14400; f++) {
      const input = seat(intro[f] ?? sim.botPolicy(0));
      record(log, input);
      sim.step(input, null);
      seen.add(sim.state.daily);
    }
    assert.ok(end && seen.size >= 2, [...seen].join());
    assert.equal(checkReplay(pack(log), { game: "bentokitchen", difficulty: "standard", score: end.score })?.score, end.score);
  }
});

test("the recipe book shows ten cards, what is known, what comes next and what each one pays", () => {
  const at = (camp, stageId = "story") => createSimulation({ stageId, options: { coopMode: "local2p", campaign: camp } }).state;
  const state = at({}), before = JSON.stringify(state), cards = recipeCards(state);
  assert.equal(JSON.stringify(state), before, "reading changes nothing");
  assert.deepEqual(cards.map((c) => c.id), dishes);
  assert.equal(cards.length, 10);
  assert.deepEqual(cards.filter((c) => c.status === "known").map((c) => c.id).sort(), [...state.camp.recipes].sort());
  const next = cards.filter((c) => c.status === "next");
  assert.equal(next.length, 1);
  assert.equal(next[0].id, nextRecipe(state.camp).id);
  assert.match(next[0].how, /^A gift on Day \d+$/);
  for (const card of cards) {
    assert.deepEqual(card.steps.map((s) => s.part), recipes[card.id].needs, card.id);
    for (const { raw, tools } of card.steps) assert.ok(raw && Array.isArray(tools), card.id);
    assert.equal(card.pay, recipes[card.id].value / 10);
    assert.equal(card.unit, "coins");
    assert.equal(!!card.how, card.status !== "known", card.id + " says how to unlock it");
    assert.ok(say(card).startsWith(card.name) && say(card).includes(card.pay + " coins"));
  }
  // The badge is on exactly the dishes the garden can raise the price of.
  assert.deepEqual(cards.filter((c) => c.fresh).map((c) => c.id).sort(), ["gyoza", "grill", "imperial", "maki", "parfait"].sort());
  assert.match(say(cards.find((c) => c.fresh)), /50% more when garden fresh/);
});

test("the next recipe follows the story's gifts, then the shop, and ends when all ten are known", () => {
  assert.equal(nextRecipe(campaign(GRAND)), null);
  assert.ok(recipeCards(createSimulation({ stageId: "story", options: { coopMode: "local2p", campaign: GRAND } }).state).every((c) => c.status === "known"));
  // Learn whatever comes next, over and over. Every dish has its turn once.
  for (const mode of ["story", "cozy"]) {
    let camp = campaign({});
    const order = [];
    for (let step; (step = nextRecipe(camp, mode)); camp = { ...camp, recipes: [...camp.recipes, step.id] }) {
      assert.ok(!camp.recipes.includes(step.id) && step.how, step.id);
      if (mode === "cozy") assert.doesNotMatch(step.how, /gift/, "gifts belong to the story");
      order.push(step.id);
      assert.ok(order.length <= 10);
    }
    assert.equal(new Set(order).size, 10 - campaign({}).recipes.length);
  }
});

test("in Classic Rush the book reads the kitchen's own menu in points", () => {
  for (const { id } of classics) {
    const { state } = createSimulation({ stageId: id }), cards = recipeCards(state);
    const { menu } = stages[state.level];
    assert.deepEqual(cards.filter((c) => c.status === "known").map((c) => c.id).sort(), [...menu].sort());
    assert.ok(cards.every((c) => c.status !== "next" && c.unit === "pts" && !c.fresh));
    assert.ok(cards.filter((c) => c.status === "locked").every((c) => /^(Served at|Cook it in)/.test(c.how)));
  }
});

test("the harbor islets, gate, buoys and sail are one draw, and only the floating things move", () => {
  const sizes = [[true, false], [false, false], [true, true]].map(([grand, low]) => {
    const p = new Group();
    islets(p, grand, low);
    const animated = [], mesh = fuse(p, tide(p, animated));
    assert.equal(p.children.length, 1);
    const { position, normal, color, drift } = mesh.geometry.attributes;
    assert.equal(drift.count, position.count);
    const kinds = new Set();
    let gate = 0;
    for (let i = 0; i < position.count; i++) {
      assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i) + normal.getY(i)));
      kinds.add(Math.sign(drift.getW(i)));
      // Vermilion paint above the water at the gate.
      if (Math.hypot(position.getX(i) - GATE[0], position.getZ(i) - GATE[1]) < 1.6 && color.getX(i) > 0.4 && color.getY(i) < 0.12) gate++;
    }
    assert.deepEqual([...kinds].sort(), [-1, 0, 1], "foam, land and floats");
    assert.ok(gate > 50, "the gate stands: " + gate);
    assert.equal(animated.length, 1);
    mesh.geometry.dispose();
    return mesh.geometry.index.count / 3;
  });
  assert.ok(sizes[2] < sizes[0], "low quality leaves out the far shore");
  assert.ok(Math.max(...sizes) < 30000, "triangles: " + sizes);
});

test("recipe pages use held directions even after the pause menu took the edge", () => {
  assert.equal(recipeScroll(PAD.DOWN), 1);
  assert.equal(recipeScroll(PAD.RIGHT), 1);
  assert.equal(recipeScroll(PAD.LEFT), -1);
  assert.equal(recipeScroll(PAD.UP), -1);
  assert.equal(recipeScroll(PAD.UP | PAD.DOWN), 0);
  assert.equal(recipeScroll(PAD.A | PAD.Y), 0);
});

test("each controller can start a day, hold a shop direction, buy and return with B", () => {
  for (const slot of [0, 1]) {
    const { game } = open({ stageId: "cozy", coopMode: "local2p", campaign: { coins: 2500 } });
    const step = (input = {}) => {
      const pair = [{}, {}];
      pair[slot] = game.mapInput({ x: 0, y: 0, ...input }, "gamepad", slot);
      game.update(1 / 60, ...pair);
    };
    const press = { action: true, pressed: true }, back = { alt: true, altPressed: true };
    step(press);
    for (let i = 0; i < 25; i++) step();
    assert.equal(game.inspect().phase, "play");
    assert.equal(game.mapInput({ x: .35, y: .22 }, "gamepad", slot).x, .35);
    step({ ...press, ...back });
    for (let i = 0; i < 45; i++) step();
    for (let i = 0; i < 3; i++) {
      for (let n = 0; n < 8; n++) step({ x: .12, y: .41 });
      step();
    }
    const { cursors } = game.inspect().shop;
    assert.equal(cursors[slot].row, 1);
    assert.equal(cursors[1 - slot].row, 4);
    for (let i = 0; i < 4; i++) { step({ x: -1 }); step(); }
    step(press);
    assert.deepEqual(game.inspect().camp.machines, ["cooker"]);
    step(back);
    assert.equal(game.inspect().phase, "play");
    game.dispose();
  }
});

test("a Story controller close replays as Prep then Pick, even from Reset", () => {
  const { game } = open({ stageId: "story", coopMode: "local2p" });
  const step = (input = {}) => game.update(1 / 60, {}, game.mapInput({ x: 0, y: 0, ...input }, "gamepad", 1));
  for (let i = 0; i < DAY + 25; i++) step(i === 20 ? { action: true, pressed: true } : {});
  step({ x: -1 });
  step({ altPressed: true, alt: true });
  for (let i = 0; i < 45; i++) step();
  assert.equal(game.inspect().phase, "card");
  assert.equal(game.inspect().camp.day, 2);
  game.dispose();
});
