import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createAsset, createGame } from "./index.js";
import { meta } from "./meta.js";
import { createRace, tier } from "./sim.js";
import { EDGE, createTrack } from "./tracks.js";
import { useItem, hazards } from "./items.js";

test("Kibo and podium export as finite independent meshes without a browser", () => {
  const hero = createAsset("#19dcec"),
    second = createAsset();
  assert.ok(hero instanceof T.Group);
  let meshes = 0;
  hero.traverse((m) => {
    if (!m.isMesh) return;
    meshes++;
    assert.ok(m.material.isMeshStandardMaterial);
    const v = m.geometry.attributes.position;
    assert.ok(v.count > 2 && v.array.every(Number.isFinite));
  });
  assert.ok(meshes > 15);
  assert.ok(hero.getObjectByName("kibo") && hero.getObjectByName("wheel"));
  assert.notEqual(hero.getObjectByName("body").geometry, second.getObjectByName("body").geometry);
  assert.ok(new T.Box3().setFromObject(hero).getSize(new T.Vector3()).y > 3);
});

for (const { id: stageId } of meta.coop.stages) {
  test(stageId + " • two lockstep devices agree through finish and reset", () => {
    const results = [[], []];
    const devices = [0, 1].map((localSlot) =>
      createRace({
        seed: 0xdee7,
        options: { stageId, coopMode: "online2p", localSlot, subMode: "coop" },
        finish: (r) => results[localSlot].push(r),
      }),
    );
    const [a, b] = devices;
    const initial = a.inspect();
    for (let i = 0; i < 12000 && !a.s.ended; i++) {
      const input = (j) => ({
        x: Math.sign((Math.floor(i / (53 + j)) % 3) - 1),
        y: i < 3 ? 0 : 1,
        alt: i % 195 < 115,
        pressed: i % 93 === 0,
        altPressed: i % 195 === 0,
      });
      const p = input(0),
        q = i > 2130 ? null : input(7);
      a.step(p, q);
      b.step({ ...p }, q && { ...q });
      if (i % 37 === 0) assert.deepEqual(a.inspect(), b.inspect());
    }
    assert.equal(a.s.ended, true);
    assert.deepEqual(a.inspect(), b.inspect());
    assert.equal(results[0].length, 1);
    assert.deepEqual(results[0], results[1]);
    a.reset();
    assert.deepEqual(a.inspect(), initial);
  });

  test(stageId + " • seamless spline and bounded pack under heavy steering", () => {
    const track = createTrack(stageId);
    for (const x of [-EDGE, 0, EDGE]) {
      let prev = track.pose(-1, x);
      for (let d = 0; d <= track.length; d++) {
        const next = track.pose(d, x);
        assert.ok(next.p.distanceTo(prev.p) < 2);
        assert.ok([next.yaw, next.bank, next.pitch].every(Number.isFinite));
        prev = next;
      }
      assert.ok(prev.p.distanceTo(track.pose(0, x).p) < 1e-8);
    }
    const r = createRace({ options: { stageId } });
    for (let t = 0; t < 2700; t++) {
      r.step({ x: t % 400 < 200 ? -1 : 1, y: t < 200 ? -1 : 1, alt: true });
      for (const k of r.s.karts) {
        assert.ok(Math.abs(k.x) <= EDGE && k.h >= 0 && k.h < 9 && k.d >= -28);
        assert.ok([k.speed, k.vx, k.vy, k.steer].every(Number.isFinite));
      }
    }
    const me = r.s.karts[0],
      safe = me.best;
    Object.assign(me, { x: Infinity, h: -40, speed: NaN });
    r.step({});
    assert.equal(me.respawns, 1);
    assert.ok(me.shield > 0 && me.d >= safe && Math.abs(me.x) < 1);
  });
}

test("hop on entry and three drift tiers release progressively longer boosts", () => {
  for (const [ticks, level, duration] of [
    [26, 0, 0],
    [27, 1, 38],
    [62, 2, 75],
    [105, 3, 123],
  ]) {
    const r = createRace({ options: { subMode: "versus", coopMode: "local2p" } });
    const k = r.s.karts[0];
    Object.assign(k, { speed: 24, x: -5 });
    for (let i = 0; i < ticks; i++) {
      r.step({ x: 0.25, y: 1, alt: true });
      if (i === 0) assert.ok(k.h > 0);
    }
    assert.equal(tier(k.charge), level);
    r.step({ y: 1 });
    assert.equal(k.boost, duration);
    assert.equal(k.charge, 0);
  }
});

test("a box is exclusive, cools down and yields one usable item", () => {
  const r = createRace({ seed: 12, options: { coopMode: "local2p" } });
  const [k, b] = r.s.karts;
  Object.assign(k, { d: 22.89, x: 0, speed: 30 });
  Object.assign(b, { d: 22.8, x: 0, speed: 30 });
  r.step();
  assert.ok(k.item >= 0 && k.item < 6);
  assert.equal(b.item, -1);
  assert.ok(r.s.boxes[2] > r.s.tick);
  r.step({ pressed: true });
  assert.equal(k.item, -1);
});

test("all six item types, shield interception, bouncing shell and friendly fire", () => {
  const { s } = createRace(),
    [k, p, rival] = s.karts;
  const use = (id) => {
    k.item = id;
    useItem(s, k);
    assert.equal(k.item, -1);
  };
  use(0);
  assert.ok(k.boost);
  use(1);
  assert.ok(k.shield);
  use(3);
  assert.ok(k.magnet);
  use(5);
  assert.equal(k.boost, p.boost);
  k.x = EDGE;
  k.steer = 1;
  use(2);
  const h = s.hazards[0];
  hazards(s);
  assert.ok(h.vx < 0);
  Object.assign(p, { d: h.d + 1, x: h.x });
  hazards(s);
  assert.equal(p.spin, 0);
  Object.assign(rival, { d: h.d + 1, x: h.x, shield: 120 });
  hazards(s);
  assert.equal(rival.spin, 0);
  assert.equal(rival.shield, 0);
  use(4);
  Object.assign(rival, { d: k.d - 2, x: k.x });
  hazards(s);
  assert.ok(rival.spin);
});

test("draft and close pass sync the team only", () => {
  for (const subMode of ["coop", "versus"]) {
    const r = createRace({ options: { subMode, coopMode: "local2p" } });
    const [a, b] = r.s.karts;
    Object.assign(a, { d: 100, speed: 29, x: 0 });
    Object.assign(b, { d: 94, speed: 29, x: 0 });
    for (let i = 0; i < 21; i++) r.step({ y: 1 }, { y: 1 });
    assert.equal(r.s.link > 0, subMode === "coop");
    Object.assign(b, { d: a.d - 0.02, speed: 40, x: a.x + 2.5 });
    r.step({ y: 1 }, { y: 1 });
    assert.equal(r.s.syncs, subMode === "coop" ? 1 : 0);
    assert.equal(a.boost > 0 && b.boost > 0, subMode === "coop");
  }
});

test("pads, ramps, three laps and team trophy score fire once", () => {
  const results = [],
    r = createRace({ options: { coopMode: "local2p" }, finish: (v) => results.push(v) });
  const { s } = r,
    [a, b] = s.karts;
  for (const obj of [s.track.pads[0], s.track.ramps[0]]) {
    Object.assign(a, { d: obj.d - 0.1, x: obj.x, speed: 29, boost: 0 });
    r.step();
    assert.ok(a.boost);
  }
  assert.ok(a.vy > 0);
  for (let lap = 1; lap <= 3; lap++) {
    Object.assign(a, { d: s.track.length * lap - 0.1, speed: 32 });
    Object.assign(b, { d: s.track.length * lap - 0.7, speed: 32 });
    r.step();
    assert.equal(a.lap, Math.min(3, lap + 1));
    assert.equal(results.length, 0);
    r.step();
  }
  r.step();
  assert.equal(s.stars, 3);
  assert.equal(results.length, 1);
  assert.equal(results[0].score, 2 * s.goal + 3750 + s.syncs * 100);
  assert.match(results[0].title, /Gold/);
});

test("versus declares zero-based P2 winner, no sync, after both seats finish", () => {
  let result;
  const r = createRace({ options: { coopMode: "online2p", subMode: "versus" }, finish: (v) => (result = v) });
  Object.assign(r.s.karts[1], { d: r.s.goal - 0.1, speed: 25 });
  r.step();
  assert.equal(result, undefined);
  Object.assign(r.s.karts[0], { d: r.s.goal - 0.1, speed: 25 });
  r.step();
  assert.equal(result.winner, 1);
  assert.equal(r.s.syncs, 0);
});

test("ready and interpolated frames do not advance race state, rumble respects local slot", () => {
  const feedback = [],
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(55, 16 / 9);
  const game = createGame({
    scene,
    camera,
    options: { coopMode: "online2p", localSlot: 1, rumble: (i) => feedback.push(i) },
  });
  game.render(1 / 60, "ready");
  game.update(1 / 60, { altPressed: true }, { altPressed: true });
  const before = game.inspect();
  game.render(0.06, "play", 0.37);
  game.render(0.06, "paused", 1);
  assert.deepEqual(game.inspect(), before);
  assert.deepEqual(feedback, [1]);
  assert.equal(game.status().primary, "2nd/8");
  game.dispose();
  assert.equal(scene.children.length, 0);
});

test("local draws two chase views, rotates the split and restores the stage", () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera();
  let draw,
    scissorTest = false;
  const view = new T.Vector4(0, 0, 1280, 720),
    scissor = new T.Vector4(8, 10, 24, 26);
  const size = new T.Vector2(1280, 720),
    passes = [];
  const setRect = (rect, args) => (args.length === 1 ? rect.copy(args[0]) : rect.set(...args));
  const renderer = {
    autoClear: true,
    getSize: (v) => v.copy(size),
    getViewport: (v) => v.copy(view),
    getScissor: (v) => v.copy(scissor),
    getScissorTest: () => scissorTest,
    setScissorTest: (v) => (scissorTest = v),
    getClearAlpha: () => 1,
    getClearColor: (c) => c.set(0),
    setClearColor() {},
    clear() {},
    setViewport(...args) {
      setRect(view, args);
    },
    setScissor(...args) {
      setRect(scissor, args);
    },
    render(world, cam) {
      passes.push({ cam, scissorTest, rect: view.toArray() });
    },
  };
  const game = createGame({
    scene,
    camera,
    renderer,
    stage: { setDraw: (fn) => (draw = fn) },
    options: { coopMode: "local2p" },
  });
  draw();
  assert.equal(passes.length, 1);
  passes.length = 0;
  game.update(1 / 60, { x: -1 }, { x: 1 });
  game.render(1 / 60, "play");
  draw();
  assert.deepEqual(
    passes.map((p) => p.rect),
    [
      [0, 0, 638, 720],
      [642, 0, 638, 720],
    ],
  );
  assert.notEqual(passes[0].cam, passes[1].cam);
  assert.ok(passes.every((p) => p.scissorTest));
  assert.ok(passes[0].cam.position.distanceTo(passes[1].cam.position) > 2);
  passes.length = 0;
  size.set(720, 1080);
  draw();
  assert.deepEqual(
    passes.map((p) => p.rect),
    [
      [0, 542, 720, 538],
      [0, 0, 720, 538],
    ],
  );
  assert.deepEqual(scissor.toArray(), [8, 10, 24, 26]);
  assert.equal(scissorTest, false);
  assert.equal(renderer.autoClear, true);
  game.dispose();
  assert.equal(draw, null);
});

test("relaxed assist, reverse, idle solo and both disconnected seats remain playable", () => {
  const r = createRace({ options: { difficulty: "relaxed" } });
  for (let i = 0; i < 160; i++) r.step({});
  assert.ok(r.s.karts[0].speed > 30);
  for (let i = 0; i < 400; i++) r.step({ y: -1 });
  assert.ok(r.s.karts[0].speed < 0);
  assert.ok(r.s.karts[0].d >= -28);
  r.reset();
  for (let i = 0; i < 10000 && !r.s.ended; i++) r.step({});
  assert.ok(r.s.ended && r.s.karts[1].done);
  const disconnected = createRace({ options: { coopMode: "online2p", subMode: "versus" } });
  for (let i = 0; i < 10000 && !disconnected.s.ended; i++) disconnected.step(null, null);
  assert.ok(disconnected.s.ended && disconnected.s.karts.every((k, i) => i > 1 || k.done));
});

test("volcano cave line shortens the bend and the finish ramp clears the road", () => {
  const r = createRace({ options: { stageId: "sugar-volcano", coopMode: "local2p", subMode: "versus" } });
  const [a, b] = r.s.karts;
  const d = r.s.track.cave[0] + 5;
  Object.assign(a, { d, x: 5, speed: 30 });
  Object.assign(b, { d, x: -3, speed: 30 });
  r.step();
  assert.ok(a.d - b.d > 0.15);
  a.d = r.s.track.ramps.at(-1).d - 0.1;
  r.step();
  assert.ok(a.vy >= 16 && a.boost);
  for (let i = 0; i < 30; i++) r.step();
  assert.ok(a.h > 5);
});
