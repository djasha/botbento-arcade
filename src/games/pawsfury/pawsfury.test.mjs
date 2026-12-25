import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFile } from "node:fs/promises";
import { createGame, createAsset } from "./index.js";
import { createSimulation, predictRush } from "./sim.js";
import { meta } from "./meta.js";
import { styles } from "./roster.js";
import { audio, intense } from "./audio.js";
import { cueNames, cues, layout, notes, songLength, songs } from "./score.js";
import { controls } from "../../controls.js";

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

function stage(options = {}, extra = {}) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(56, 1.6, 0.08, 1800);
  const game = createGame({ scene, camera, seed: 5, options: { coopMode: "local2p", subMode: "coop", ...options }, ...extra });
  return { game, scene, camera };
}

test("the caller of Twin Dragon waits thirty ticks, then falls back to a solo finisher", () => {
  for (const delay of [1, 25, 45]) {
    const seen = [],
      sim = match({ subMode: "coop" }, { event: (e) => seen.push(e.type) });
    const [a, b] = sim.state.players;
    a.fury = b.fury = 100;
    advance(sim, 1, { altPressed: true });
    assert(a.call > 0 && seen.includes("call"));
    assert.equal(sim.status().hint, "Calling your partner…");
    advance(sim, delay);
    advance(sim, 1, {}, { altPressed: true });
    advance(sim, 2);
    const together = delay < 30;
    assert.equal(seen.includes("twin"), together, "delay " + delay);
    // Too late means one finisher each.
    assert.equal(seen.filter((e) => e === "ultimate").length, together ? 0 : 2, "delay " + delay);
    if (together) assert.equal(a.fury + b.fury, 0);
  }
});

test("full Fury still dodges, a roll cancels recovery and a second roll is less safe", () => {
  const sim = match(),
    [a, b] = sim.state.players;
  b.x = 6;
  a.fury = 100;
  advance(sim, 1, { x: -1, altPressed: true });
  assert.equal(a.anim, "roll");
  assert.equal(a.fury, 100);
  const first = a.inv;
  advance(sim, 24);
  a.inv = 0;
  advance(sim, 1, { x: -1, altPressed: true });
  assert.equal(a.anim, "roll");
  assert(a.inv < first);
  advance(sim, 80);
  a.streak = a.chain = 0;
  advance(sim, 1, { pressed: true });
  assert.equal(a.anim, "light");
  advance(sim, 5);
  advance(sim, 1, { x: -1, altPressed: true });
  assert.equal(a.anim, "roll");
});

test("a Strike pressed during recovery is remembered and lands as the next hit", () => {
  const sim = match(),
    [a, b] = sim.state.players;
  b.x = 6;
  advance(sim, 1, { pressed: true });
  advance(sim, 6);
  advance(sim, 1, { pressed: true });
  assert.equal(a.streak, 1);
  advance(sim, 9);
  assert.equal(a.streak, 2);
});

test("unbroken volleys pay more each time and a rally of three staggers the boss", () => {
  const paid = [],
    seen = [];
  const sim = match({ subMode: "coop" }, { event: (e) => (seen.push(e.type), e.type === "volley" && paid.push(e.count)) });
  const [a, b] = sim.state.players,
    foe = sim.state.enemies[0];
  sim.state.enemies.length = 1;
  Object.assign(foe, { kind: "tanuki", hp: 9000, max: 9000, x: 0, z: 0, cooldown: 9999 });
  for (let i = 0; i < 6; i++) {
    const hitter = i % 2 ? b : a;
    a.x = i % 2 ? -6 : -1.7;
    b.x = i % 2 ? 1.7 : 6;
    a.z = b.z = hitter.streak = hitter.chain = hitter.cooldown = 0;
    advance(sim, 1, { pressed: hitter === a }, { pressed: hitter === b });
    advance(sim, 10);
  }
  assert.deepEqual(paid, [1, 2, 3, 4, 4]);
  assert.equal(seen.filter((e) => e === "stagger").length, 1);
});

test("Mecha-Tanuki warns before a charge, and a rail stuns it", () => {
  const seen = [];
  const sim = match({ subMode: "coop" }, { event: (e) => seen.push(e) });
  const [a, b] = sim.state.players,
    boss = sim.state.enemies[0];
  sim.state.enemies.length = 1;
  sim.state.wave = 5;
  Object.assign(boss, { kind: "tanuki", hp: 500, max: 1100, x: 3, z: 0, cooldown: 0 });
  a.x = b.x = 7;
  a.z = 0.6;
  b.z = -0.6;
  advance(sim, 1);
  assert.equal(boss.move, "rush");
  assert.equal(boss.windup, 44);
  assert.equal(sim.status().hint, "Charge! Step aside");
  a.z = 4.5;
  b.z = 4.5;
  a.x = b.x = 3;
  // The lane locks for the last quarter second, which is the time to step aside.
  while (boss.wind > 12) advance(sim, 1);
  a.x = b.x = -3;
  for (let i = 0; i < 60 && !boss.stun; i++) advance(sim, 1);
  assert(boss.stun > 0);
  assert(a.hp === a.max && b.hp === b.max);
  const order = seen.filter((e) => e.id === boss.id && ["windup", "rush", "stagger"].includes(e.type)).map((e) => e.type);
  assert.deepEqual(order, ["windup", "rush", "stagger"]);
});

test("difficulty scales co-op foes and the solo rival, never a two-player duel", () => {
  const health = [],
    warning = [];
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const sim = match({ subMode: "coop", difficulty }),
      foe = sim.state.enemies[0];
    health.push(foe.max);
    Object.assign(foe, { x: -1, z: 0, cooldown: 0 });
    advance(sim, 1);
    warning.push(foe.windup);
  }
  assert(health[0] < health[1] && health[1] < health[2]);
  assert(warning[0] > warning[1] && warning[1] > warning[2]);
  const play = (options) => {
    const sim = match(options);
    for (let i = 0; i < 900; i++) sim.update(dt, sim.botPolicy(0), sim.botPolicy(1));
    return sim.inspect();
  };
  assert.deepEqual(play({ difficulty: "relaxed" }), play({ difficulty: "expert" }));
  const solo = { coopMode: "solo" };
  assert.notDeepEqual(play({ ...solo, difficulty: "relaxed" }), play({ ...solo, difficulty: "expert" }));
});

test("menu choices reach the match, with safe fallbacks", () => {
  for (const { id } of meta.coop.stages) {
    assert.equal(match({ stageId: id }).state.arena, id);
    assert.equal(match({ stage: id }).state.arena, id);
  }
  assert.equal(match({ stageId: "moon" }).state.arena, meta.coop.stages[0].id);
  for (const { id } of meta.coop.characters) {
    const [a, b] = match({ character: id, partner: id }).state.players;
    assert.deepEqual([a.kind, b.kind, a.max], [id, id, styles[id].hp]);
  }
  assert.deepEqual(match({ character: "toString" }).state.players.map((a) => a.kind), ["bao", "shiba"]);
  for (const subMode of ["coop", "versus"]) {
    const { state } = match({ subMode });
    assert.equal(state.versus, subMode === "versus");
    assert.equal(state.enemies.length > 0, subMode === "coop");
    assert(state.players.every((a) => a.stocks === 3));
  }
  // Solo ignores a second pad, local two-player obeys it.
  for (const [coopMode, idle] of [["solo", false], ["local2p", true]]) {
    const sim = match({ coopMode });
    advance(sim, 40);
    assert.equal(sim.state.players[1].x === 2, idle, coopMode);
  }
  // The seat changes only the hint.
  const seats = [0, 1].map((localSlot) => match({ localSlot, coopMode: "online2p" }));
  for (const sim of seats) {
    sim.state.players[1].fury = 100;
    advance(sim, 300);
  }
  assert.deepEqual(seats[0].inspect(), seats[1].inspect());
  assert.notEqual(seats[0].status().hint, seats[1].status().hint);
});

test("accent recolors P1 only, and the stock accent keeps the fighter's own color", () => {
  const colors = (accent) => {
    const { game, scene } = stage({ character: "kitsune", partner: "mochi", accent });
    const heroes = ["kitsune", "mochi"].map((name) => {
      const out = [];
      scene.getObjectByName(name).traverse((n) => {
        const c = n.geometry?.attributes.color;
        if (c) for (let i = 0; i < c.count; i += 37) out.push(c.getX(i).toFixed(3), c.getY(i).toFixed(3), c.getZ(i).toFixed(3));
        if (n.material?.color) out.push(n.material.color.getHexString(), n.material.emissive?.getHexString());
      });
      return out.join();
    });
    game.dispose();
    return heroes;
  };
  const plain = colors(),
    stock = colors(meta.accent),
    custom = colors("#00ff88");
  assert.deepEqual(plain, stock);
  assert.notEqual(custom[0], plain[0]);
  assert.equal(custom[1], plain[1]);
});

test("reduced motion holds the camera still through a hit, and rendering never moves the match", () => {
  const shake = (reducedMotion, quality) => {
    const { game, camera } = stage({ subMode: "versus" }, { reducedMotion, quality });
    for (let i = 0; i < 14; i++) game.update(dt, { x: 1 }, { x: -1 });
    game.update(dt, { altPressed: true }, {});
    let wobble = 0;
    for (let i = 0; i < 6; i++) {
      game.update(dt, {}, {});
      const before = JSON.stringify(game.inspect()),
        spots = [];
      for (const alpha of [0.25, 0.5, 0.75]) {
        game.render(1 / 240, "play", alpha);
        spots.push(camera.rotation.z + camera.rotation.y);
        assert(camera.position.toArray().every(Number.isFinite));
      }
      assert.equal(JSON.stringify(game.inspect()), before);
      wobble = Math.max(wobble, Math.abs(spots[2] - spots[0]));
    }
    game.dispose();
    return wobble;
  };
  assert(shake(true, "low") < 1e-6);
  assert(shake(false, "high") > 1e-6);
});

test("a recorded match replays bit for bit on every arena, mode and difficulty", () => {
  for (const { id } of meta.coop.stages)
    for (const subMode of ["coop", "versus"])
      for (const difficulty of ["relaxed", "expert"]) {
        const options = { stageId: id, subMode, difficulty, character: "mochi", partner: "kitsune" };
        const events = [[], []],
          log = [];
        const run = (n) => createSimulation({ seed: 99, options: { coopMode: "local2p", ...options }, event: (e) => events[n].push(e) });
        const live = run(0);
        for (let i = 0; i < 2400 && !live.state.ended; i++) {
          const inputs = [0, 1].map((slot) => {
            const p = live.botPolicy(slot);
            return { x: Math.sign(p.x || 0), y: Math.sign(p.y || 0), pressed: !!p.pressed, altPressed: !!p.altPressed || i % 97 === slot };
          });
          log.push(inputs);
          live.update(dt, ...inputs);
        }
        const again = run(1);
        for (const inputs of log) again.update(dt, ...inputs);
        assert.deepEqual(again.inspect(), live.inspect(), id + " " + subMode);
        assert.deepEqual(events[1], events[0]);
      }
});

test("control help names real bindings for one player, a shared keyboard, pads and touch", (t) => {
  const win = new EventTarget(),
    pads = [];
  Object.assign(win, { navigator: { getGamepads: () => pads }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, performance });
  const keep = ["window", "navigator"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.defineProperty(globalThis, "window", { value: win, configurable: true, writable: true });
  Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true, writable: true });
  const stop = new AbortController();
  t.after(() => {
    stop.abort();
    for (const [name, old] of keep) old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name];
  });
  const input = controls({
    pad: new EventTarget(), playing: () => true, overlay: () => false, begin() {}, pause() {},
    signal: stop.signal, triggers: meta.coop.triggers,
  });
  const key = (type, code) => {
    const e = new Event(type, { cancelable: true });
    Object.defineProperty(e, "code", { value: code });
    Object.defineProperty(e, "target", { value: {} });
    win.dispatchEvent(e);
  };
  const tap = (code, seat = 0) => {
    key("keydown", code);
    const read = [input.sample, input.sampleP2].map((f) => ({ ...f() }));
    key("keyup", code);
    input.sample();
    input.sampleP2();
    assert(!read[1 - seat].pressed && !read[1 - seat].altPressed && !read[1 - seat].x, code + " leaks to the other seat");
    return read[seat];
  };
  const help = meta.controls.map((c) => c.keys + " " + c.label).join("\n");
  const [move, strike, special, shared, touch] = meta.controls;
  assert.match(move.keys, /WASD.*Arrows/);
  assert.equal(tap("KeyD").x, 1);
  assert.equal(tap("ArrowRight").x, 1);
  const codes = { Space: ["Space"], Shift: ["ShiftLeft", "ShiftRight"], F: ["KeyF"], N: ["KeyN"], G: ["KeyG"], M: ["KeyM"] };
  for (const [row, edge] of [[strike, "pressed"], [special, "altPressed"]])
    for (const label of row.keys.split(" / "))
      if (codes[label]) for (const code of codes[label]) assert(tap(code)[edge], label);
  input.setSplit2p(true);
  assert.match(shared.label, /P1 uses WASD with F and G\. P2 uses arrows with N and M/);
  assert(tap("KeyF").pressed && tap("KeyG").altPressed && tap("KeyD").x === 1);
  assert(tap("KeyN", 1).pressed && tap("KeyM", 1).altPressed && tap("ArrowRight", 1).x === 1);
  input.setSplit2p(false);
  const device = { id: "Xbox", index: 0, connected: true, mapping: "standard", axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  pads.push(device);
  input.sample();
  const order = ["A", "B", "X", "Y"];
  for (const [row, edge] of [[strike, "pressed"], [special, "altPressed"]])
    for (const label of row.keys.split(" / ")) {
      const i = order.indexOf(label);
      if (i < 0) continue;
      device.buttons[i] = { pressed: true, value: 1 };
      assert(input.sample()[edge], "pad " + label);
      device.buttons[i] = { pressed: false, value: 0 };
      input.sample();
    }
  assert.equal(touch.keys, "Touch");
  assert(touch.label.includes(meta.action) && touch.label.includes(meta.alt));
  assert.match(help, /Twin Dragon|finisher/);
});

test("every song fills its grid and every effect has a home in the bank", () => {
  assert.deepEqual(Object.keys(songs).sort(), meta.coop.stages.map((a) => a.id).sort());
  for (const [id, song] of Object.entries(songs)) {
    assert.equal(song.lead.length, 8);
    assert.equal(song.roots.length, 8);
    for (const line of [...song.lead, song.bass, ...song.drum, song.tick]) assert.equal(line.length, song.steps, id + " " + line);
    for (const line of song.lead) for (const n of notes(line, song.scale)) assert(Number.isFinite(n.midi) && n.step + n.length <= song.steps);
    assert(songLength(song) > 12);
  }
  const { table, seconds } = layout();
  let end = 0;
  for (const name of cueNames) {
    assert(table[name].start >= end, name);
    end = table[name].start + table[name].length;
    assert(cues[name][1] > 0 && cues[name][1] <= 1, name);
  }
  assert(end < seconds);
});

/** Web Audio with a clock the test turns by hand. */
function speakers(t) {
  const made = [],
    keep = ["AudioContext", "OfflineAudioContext"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  let clock = 0;
  const param = () => ({
    value: 1,
    to: 1,
    setTargetAtTime(v, at) { if (at <= clock / 1000 + 1e-9) this.to = v; },
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setValueCurveAtTime() {}, cancelScheduledValues() {},
  });
  const node = (extra) => {
    const params = {};
    return new Proxy({ connect: (to) => to, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {}, ...extra }, {
      get: (o, k) => (k in o ? o[k] : (params[k] ??= param())),
    });
  };
  class Base {
    destination = node();
    sampleRate = 32000;
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(Math.ceil(length)));
      return { numberOfChannels: channels, length: Math.ceil(length), sampleRate, duration: length / sampleRate, getChannelData: (c) => data[c] };
    }
    createBufferSource() {
      const ctx = this;
      return node({
        start(at, offset, length) { ctx.started?.push({ src: this, offset, length }); },
        stop() { this.stopped = true; },
      });
    }
  }
  for (const name of ["Gain", "Oscillator", "BiquadFilter", "StereoPanner", "WaveShaper", "DynamicsCompressor", "ConstantSource"])
    Base.prototype["create" + name] = () => node();
  class Offline extends Base {
    constructor(channels, length, rate) {
      super();
      this.shape = [channels, length, rate];
    }
    async startRendering() {
      const buffer = this.createBuffer(...this.shape);
      buffer.getChannelData(0).fill(0.25);
      return buffer;
    }
  }
  class Live extends Base {
    state = "suspended";
    started = [];
    constructor() {
      super();
      made.push(this);
    }
    get currentTime() { return clock / 1000; }
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    async close() { this.state = "closed"; }
  }
  Object.defineProperty(globalThis, "AudioContext", { value: Live, configurable: true, writable: true });
  Object.defineProperty(globalThis, "OfflineAudioContext", { value: Offline, configurable: true, writable: true });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(performance, "now", () => clock);
  t.after(() => {
    for (const [name, old] of keep) old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name];
  });
  const { table } = layout();
  return {
    made,
    async pass(ms) {
      clock += ms;
      t.mock.timers.tick(ms);
      // Let finished renders and context promises land.
      for (let i = 0; i < 12; i++) await null;
      await new Promise((r) => setImmediate(r));
    },
    heard: (ctx) => ctx.started.filter((s) => s.length).map((s) => cueNames.find((name) => table[name].start === s.offset)),
    songs: (ctx) => ctx.started.filter((s) => s.src.loop === true),
  };
}
const quiet = { versus: false, wave: 1, players: [{ stocks: 3 }, { stocks: 3 }] };

test("sound waits for play, honors mute, sleeps when frames stop and wakes on the same music", async (t) => {
  const rig = speakers(t);
  let on = false;
  const bus = audio({ audible: () => on }, () => assert.fail("shell sound"), undefined, "sky-galleon");
  let tick = 0;
  const frames = async (n, s = quiet, mode = "play") => {
    for (let i = 0; i < n; i++) {
      bus.frame(mode, { ...s, tick: ++tick });
      await rig.pass(16);
    }
  };
  // Muted, or still on the ready screen: no audio context at all.
  bus.play({ type: "gong", x: 0 }, tick);
  await frames(4);
  on = true;
  await frames(4, quiet, "ready");
  assert.equal(rig.made.length, 0);

  bus.prime();
  await frames(12);
  const [ctx] = rig.made;
  assert.equal(rig.made.length, 1);
  assert.equal(ctx.state, "running");
  assert.equal(rig.songs(ctx).length, 2);
  assert.equal(rig.songs(ctx)[0].src.buffer.length, Math.round(songLength(songs["sky-galleon"]) * 32000));
  bus.play({ type: "hit", id: 5, owner: 0, force: 0.05, x: 1 }, tick);
  bus.play({ type: "ko", id: 0, kind: "bao", x: 0 }, tick);
  await frames(1);
  assert.deepEqual(rig.heard(ctx), ["jab", "gong"]);

  // Pausing and hiding the tab both just stop the frames.
  await rig.pass(100);
  assert.equal(ctx.state, "running");
  await rig.pass(400);
  assert.equal(ctx.state, "suspended");
  await frames(3);
  assert.equal(ctx.state, "running");
  assert.equal(rig.songs(ctx).length, 2, "the band carries on instead of starting over");

  // Mute closes it within a tenth of a second, and stays shut to new events.
  on = false;
  await frames(8);
  assert.equal(ctx.state, "suspended");
  bus.play({ type: "revive", id: 1, owner: 0 }, tick);
  on = true;
  await frames(3);
  assert.equal(ctx.state, "running");
  assert(!rig.heard(ctx).includes("revive"));

  // A restored save sends its whole past before the next frame.
  const before = rig.heard(ctx).length;
  for (let i = 0; i < 3000; i += 10) bus.play({ type: "volley", id: 4, count: 1, x: 0 }, (tick += 10));
  bus.frame("play", { ...quiet, tick });
  assert.equal(rig.heard(ctx).length, before + 1);

  // The last frame of a round leaves room for the fanfare, then sleeps.
  bus.play({ type: "win" }, tick);
  bus.frame("ended", { ...quiet, tick });
  await rig.pass(1500);
  assert.equal(ctx.state, "running");
  assert.equal(rig.heard(ctx).at(-1), "win");
  await rig.pass(2500);
  assert.equal(ctx.state, "suspended");

  bus.prime();
  assert(rig.songs(ctx).every((s) => s.src.stopped));
  await frames(3);
  assert.equal(rig.songs(ctx).length, 4);
  bus.dispose();
  assert.equal(ctx.state, "closed");
  await frames(3);
  assert.equal(rig.made.length, 1);
});

test("the second band joins for the boss and for a last stock", async (t) => {
  assert.equal(intense(quiet), false);
  assert.equal(intense({ ...quiet, wave: 5 }), true);
  assert.equal(intense({ ...quiet, versus: true, wave: 0 }), false);
  assert.equal(intense({ versus: true, players: [{ stocks: 3 }, { stocks: 1 }] }), true);
  const rig = speakers(t),
    bus = audio({ audible: () => true }, undefined, undefined, "neon-dojo");
  bus.prime();
  let tick = 0;
  const frames = async (n, s) => {
    for (let i = 0; i < n; i++) {
      bus.frame("play", { ...s, tick: ++tick });
      await rig.pass(16);
    }
  };
  await frames(10, quiet);
  const loops = rig.songs(rig.made[0]).map((s) => s.src);
  assert.equal(loops[0].playbackRate.to, 1);
  await frames(2, { ...quiet, wave: 5 });
  for (const loop of loops) assert(Math.abs(loop.playbackRate.to - 2 ** (1 / 12)) < 1e-9);
  await frames(2, quiet);
  for (const loop of loops) assert.equal(loop.playbackRate.to, 1);
  bus.dispose();
});

test("every sound a real match asks for exists, and a shell without audio still gets its own", async (t) => {
  const shell = new Set(),
    plain = stage({}, { sound: (name) => shell.add(name) });
  for (let i = 0; i < 1500; i++) plain.game.update(dt, plain.game.botPolicy(0), plain.game.botPolicy(1));
  assert(shell.has("hit") && shell.has("boost"));
  plain.game.dispose();

  const rig = speakers(t),
    names = new Set();
  for (const [subMode, character, partner] of [["coop", "bao", "shiba"], ["versus", "mochi", "kitsune"]]) {
    let done = false;
    const { game } = stage({ subMode, character, partner, stageId: "tea-pagoda", audible: () => true }, { finish: () => (done = true) });
    game.reset();
    for (let i = 0; i < 9000 && !done; i++) {
      game.update(dt, game.botPolicy(0), game.botPolicy(1));
      game.render(dt, done ? "ended" : "play");
      await rig.pass(17);
    }
    assert(done);
    for (const name of rig.heard(rig.made.at(-1))) names.add(name);
    game.dispose();
    assert.equal(rig.made.at(-1).state, "closed");
  }
  assert(!names.has(undefined));
  for (const name of ["swing", "jab", "punch", "gong", "volley", "boss", "warning", "wave", "win", "bao", "shiba", "mochi", "kitsune"]) assert(names.has(name), name);
});

test("team grades count contacts, pause during hitstop and pay the wave peak exactly once", () => {
  const sim = match({ subMode: "coop" });
  const s = sim.state, [a, b] = s.players, foe = s.enemies[0];
  s.enemies.length = 1;
  s.props.length = 0;
  Object.assign(foe, { kind: "tanuki", hp: 9000, max: 9000, cooldown: 9999 });
  const c = s.combos[0];
  for (let n = 1; n <= 12; n++) {
    Object.assign(foe, { x: 0, z: 0, vx: 0, vz: 0 });
    const p = n % 2 ? a : b;
    Object.assign(p, { x: n % 2 ? -1.5 : 1.5, cooldown: 0, chain: 0, pose: 0 });
    advance(sim, 1, { pressed: p === a }, { pressed: p === b });
    assert.equal(c.hits, n);
    assert.equal(c.rank, [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4][n]);
    advance(sim, s.freeze);
    assert.equal(c.left, 48);
  }
  advance(sim, 48);
  assert.equal(c.hits, 0);
  assert.equal(c.best, 4);
  const before = sim.status().score;
  s.enemies.length = 0;
  advance(sim, 1);
  assert.equal(sim.status().score, before + 300 + 500);
  advance(sim, 112);
  assert.equal(s.stylePoints, 500);
  assert.equal(s.combos[0].best, 0);
  sim.reset();
  assert.equal(s.stylePoints, 0);
});

test("opposite online seats agree on airborne volley, grade payout and final KO tick", () => {
  const outputs = [[], []], events = [[], []];
  const peers = [0, 1].map((localSlot) => match({ subMode: "coop", coopMode: "online2p", localSlot }, {
    finish: (r) => outputs[localSlot].push(r), event: (e) => events[localSlot].push(e),
  }));
  for (const sim of peers) {
    const s = sim.state;
    s.enemies.length = 1;
    s.wave = 5;
    Object.assign(s.enemies[0], { kind: "tanuki", hp: 24, max: 1100, x: 0, z: 0, y: 0.6 });
    advance(sim, 1, { pressed: true }, { pressed: true });
  }
  assert.deepEqual(peers[0].inspect(), peers[1].inspect());
  assert.deepEqual(events[0], events[1]);
  assert.deepEqual(outputs[0], outputs[1]);
  assert.equal(outputs[0].length, 1);
  assert.equal(peers[0].state.finisher.tick, 1);
  assert.equal(peers[0].state.stylePoints, 50);
  assert(events[0].some((e) => e.type === "volley" && e.y > 0));
  assert.equal(events[0].filter((e) => e.final).length, 1);
  assert.match(outputs[0][0].detail, /Style \+50/);
});

test("duelists keep separate grades and only the last stock triggers the finisher", () => {
  const sim = match();
  const [a, b] = sim.state.players;
  a.x = -0.7;
  b.x = 0.7;
  advance(sim, 18, { action: true });
  assert.deepEqual(sim.state.combos.map((c) => c.hits), [2, 0]);
  advance(sim, sim.state.freeze);
  b.x = 8;
  advance(sim, 1);
  assert.equal(sim.state.finisher, null);
  advance(sim, 61);
  b.stocks = 1;
  b.x = 8;
  advance(sim, 1);
  assert.equal(sim.state.finisher.id, 1);
  assert.equal(sim.state.stylePoints, 50);
  assert.equal(sim.state.ended, true);
});

test("volley chimes climb with the rally and pulse both pads once per swap", async (t) => {
  const rig = speakers(t), pads = [];
  const bus = audio({ audible: () => true }, undefined, (...args) => pads.push(args));
  bus.prime();
  await rig.pass(50);
  for (let count = 1; count <= 3; count++) {
    bus.play({ type: "volley", count, id: 3 }, count);
    bus.play({ type: "hit", owner: count % 2, id: 3, volley: true, force: 0.05 }, count);
    bus.frame("play", { ...quiet, tick: count });
    await rig.pass(100);
  }
  const rates = rig.made[0].started.filter((v) => v.offset === layout().table.volley.start).map((v) => v.src.playbackRate.value);
  assert(rates[0] < rates[1] && rates[1] < rates[2]);
  assert.deepEqual(pads.map((v) => v[0]), [0, 1, 0, 1, 0, 1]);
  bus.dispose();
});

test("the 450 ms finish zoom leads into victory poses without advancing the replay", () => {
  for (const [character, partner] of [["bao", "shiba"], ["kitsune", "mochi"]]) {
    let result;
    const { game, camera, scene } = stage({ character, partner, stageId: "sky-galleon" }, { finish: (r) => result = r });
    for (let i = 0; i < 7000 && !result; i++) {
      game.update(dt, game.botPolicy(0), game.botPolicy(1));
      if (!result && i % 5 === 0) game.render(dt, "play");
    }
    const final = game.inspect();
    assert.equal(final.finisher.tick, final.tick);
    assert.equal(final.winner, 0);
    const height = camera.position.y;
    for (let i = 0; i < 27; i++) game.render(dt, "ended");
    assert(camera.position.y < height);
    assert(camera.position.y > 4);
    for (let i = 0; i < 55; i++) game.render(dt, "ended");
    assert(camera.position.y < 3);
    const stances = [character, partner].map((id) => scene.getObjectByName(id).getObjectByName("Stance"));
    const poses = stances.map((o) => o.position.y + o.rotation.z + o.scale.y);
    for (let i = 0; i < 10; i++) game.render(dt, "ended");
    assert.notDeepEqual(stances.map((o) => o.position.y + o.rotation.z + o.scale.y), poses);
    assert.deepEqual(game.inspect(), final);
    game.reset();
    assert.equal(game.inspect().finisher, null);
    game.dispose();
  }
});

test("all five waves stay within 20 visible meshes on each arena", () => {
  for (const { id } of meta.coop.stages) {
    let done = false, peak = 0;
    const { game, scene } = stage({ stageId: id }, { finish: () => done = true });
    for (let i = 0; i < 6500 && !done; i++) {
      game.update(dt, game.botPolicy(0), game.botPolicy(1));
      game.render(dt, done ? "ended" : "play");
      let draws = 0;
      scene.traverseVisible((o) => { if (o.isMesh) draws++; });
      peak = Math.max(peak, draws);
    }
    assert.equal(game.inspect().wave, 5);
    assert.ok(done && peak <= 20, id + " peak " + peak);
    game.dispose();
  }
});

test("the locked charge marker follows a glancing rail and deck drift to the actual last step", () => {
  for (const stageId of ["tea-pagoda", "sky-galleon"]) {
    const sim = match({ stageId, subMode: "coop" }), s = sim.state;
    const boss = s.enemies[0];
    s.enemies.length = 1;
    s.wave = 5;
    Object.assign(boss, { kind: "tanuki", hp: 500, max: 1100, x: 6.7, z: -4, cooldown: 0 });
    for (const p of s.players) Object.assign(p, { x: 7, z: 3 + p.id });
    advance(sim, 31);
    assert.equal(boss.wind, 14);
    for (const p of s.players) p.x = -4;
    const before = sim.inspect(), forecast = {}, path = new Float64Array(20);
    const n = predictRush(boss, s, forecast, path);
    assert.deepEqual(before, sim.inspect());
    assert(n >= 16 && n <= path.length);
    advance(sim, 14);
    while (boss.rush) advance(sim, 1);
    assert.equal(boss.x, path[n - 2]);
    assert.equal(boss.z, path[n - 1]);
  }
});

test("solo style ignores the assist bot and stage damage", () => {
  const sim = match({ coopMode: "solo", subMode: "coop", stageId: "neon-dojo" });
  const s = sim.state, foe = s.enemies[0];
  s.enemies.length = 1;
  s.players[0].x = -6;
  Object.assign(foe, { x: 0, z: 0, hp: 1000, max: 1000, cooldown: 9999 });
  s.time = 209;
  advance(sim, 1);
  assert(foe.hp < 1000);
  assert.equal(s.combos[0].hits, 0);
  advance(sim, 90);
  assert(s.points[1] > 0);
  assert.equal(s.combos[0].hits, 0);
});

test("the ended view schedules one drawing loop and cancels it on reset and disposal", (t) => {
  const pending = new Map();
  let id = 0, draws = 0;
  for (const [key, value] of [
    ["requestAnimationFrame", (fn) => { pending.set(++id, fn); return id; }],
    ["cancelAnimationFrame", (token) => pending.delete(token)],
  ]) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  const { game } = stage({ subMode: "versus" }, { stage: { draw: () => draws++ } });
  for (const close of ["reset", "dispose"]) {
    for (let i = 0; i < 5000 && game.status().progress < 1; i++) game.update(dt, game.botPolicy(0), game.botPolicy(1));
    assert(game.inspect().ended);
    game.render(dt, "ended");
    game.render(0, "ended");
    assert.equal(pending.size, 1);
    const next = pending.get(id);
    pending.delete(id);
    next(performance.now() + 16);
    assert.equal(pending.size, 1);
    game[close]();
    assert.equal(pending.size, 0);
  }
  assert.equal(draws, 2);
});

test("a released dodge tap survives hitstop on either seat without spending Fury", () => {
  for (const slot of [0, 1]) {
    const sim = match(), a = sim.state.players[slot];
    a.fury = 100;
    sim.state.freeze = 4;
    const tap = { x: slot ? .62 : -.62, altPressed: true };
    advance(sim, 1, slot ? {} : tap, slot ? tap : {});
    advance(sim, 4);
    assert.equal(a.anim, "roll");
    assert.equal(a.fury, 100);
    assert.ok(a.vx * tap.x > 0);
  }
});

test("two quick dodge taps retain their direction and pulse both assigned motors", () => {
  const felt = [];
  const { game } = stage({ subMode: "versus" }, { rumble: (...args) => felt.push(args) });
  const taps = [-.41, .41].map(x => game.mapInput({ x, y: .02, altPressed: true }));
  assert.deepEqual(taps.map(t => t.x), [-1, 1]);
  game.update(dt, ...taps);
  assert.deepEqual(felt, [[0, .08, .38, 45], [1, .08, .38, 45]]);
  game.dispose();
});
