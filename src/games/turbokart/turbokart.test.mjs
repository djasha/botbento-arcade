import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createAsset, createGame } from "./index.js";
import { meta } from "./meta.js";
import { CUP_KEY, courses, createCup, standings } from "./cup.js";
import { classification, createRace, tier, GRID, BEAT, STALL } from "./sim.js";
import { animate, garage, kartModel, motionState } from "./karts.js";
import { EDGE, createTrack } from "./tracks.js";
import { world } from "./world.js";
import { useItem, hazards } from "./items.js";
import { createAudio, HOLD } from "./audio.js";
import { SONGS, FINAL_RATE, chord, phrase, pitch, seal } from "./music.js";
import { createHud, hudArt, shellEdges } from "./hud.js";
import { controls } from "../../controls.js";
import { createReplay, playback, record } from "../../replay.js";
import { padTriggers } from "../../gamepad.js";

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

function rollingRace(config) {
  const race = createRace(config);
  for (let i = 0; i < GRID; i++) race.step();
  return race;
}

test("108 stationary ticks, independent starts on 2, exact 21-tick stalls and reset", () => {
  for (const first of [0, 35, 36, 71, 72, 107]) {
    const peers = ["local2p", "online2p", "online2p"].map((coopMode, i) =>
      createRace({ options: { coopMode, localSlot: i === 2 ? 1 : 0 } }));
    const initial = peers[0].inspect();
    for (let i = 0; i < 108; i++) {
      for (const race of peers) race.step({ y: +(i >= first), alt: true }, { y: +(i >= 40) });
      assert.deepEqual(peers[1].inspect(), peers[2].inspect());
      assert.ok(peers[0].s.karts.every((k, j) => k.d === initial.karts[j].d && k.h === 0));
    }
    const [a, b] = peers[0].s.karts;
    assert.equal(a.stall, first < 36 ? 21 : 0);
    assert.equal(!!a.rocket, first >= 36 && first < 72);
    assert.ok(b.rocket && b.boost && b.speed > 20);
    for (let i = 0; i < STALL; i++) {
      for (const race of peers) race.step({ y: 1 }, { y: 1 });
      if (first < 36) assert.equal(a.d, -3);
    }
    assert.deepEqual(peers[0].inspect(), peers[2].inspect());
    peers[0].step();
    assert.ok(a.d > -3 && b.d > -3);
    peers[0].reset();
    assert.deepEqual(peers[0].inspect(), initial);
  }
});

test("P2 can stall independently and assist and disconnected pilots do not rev", () => {
  for (const coopMode of ["local2p", "online2p"]) {
    const { s, step, reset } = createRace({ options: { coopMode, difficulty: "relaxed" } });
    for (let i = 0; i < GRID; i++) step({ y: +(i >= BEAT) }, { y: 1 });
    assert.ok(s.karts[0].rocket && !s.karts[0].stall);
    assert.ok(s.karts[1].stall && !s.karts[1].rocket);
    reset();
    for (let i = 0; i < GRID; i++) step({}, null);
    assert.ok(s.karts.every((k) => !k.stall && !k.rocket && !k.rev));
    step({}, null);
    assert.ok(s.karts.every((k) => k.speed > 0));
  }
});

test("release resets a false start and the local online controller alone kicks", () => {
  const felt = [];
  const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(),
    options: { coopMode: "online2p", localSlot: 1, rumble: (...args) => felt.push(args) } });
  for (let i = 0; i < GRID; i++) game.update(1 / 60, { y: 1 }, { y: +(i !== BEAT) });
  assert.deepEqual(felt, [[1, 0.65, 0.9, 215]]);
  assert.equal(game.inspect().karts[0].stall, STALL);
  game.dispose();
});

test("both hits animate one complete turn even on a mid-spin restore, then sparkle", () => {
  for (const shell of [true, false]) {
    const { s, step } = rollingRace();
    const k = s.karts[0], rig = kartModel("kibo", "#ff5e3a", {});
    const root = new T.Group(), crew = garage(root, [rig], new T.Texture());
    rig.frame = new T.Group();
    rig.frame.add(rig.root);
    rig.pose = s.track.pose(k.d, k.x);
    rig.d = k.d;
    s.hazards.push({ shell, owner: 4, d: k.d - (shell ? 1.14 : 0), x: k.x, vx: 0, ttl: 60 });
    hazards(s);
    const duration = shell ? 38 : 27;
    assert.equal(k.spin, duration);
    for (let i = 0; i <= duration; i++) {
      if (i === 12) rig.motion = motionState();
      animate(rig, k, 0, 1 / 60, 1, 0, 0, k.spin);
      crew.place(rig, k, 0, 1, 0, 0);
      assert.ok(rig.stars.every((fx) => fx.on));
      assert.equal(rig.motion.spin, (duration - i) / duration);
      if (!i) assert.equal(rig.root.rotation.y, 2 * Math.PI);
      if (i === duration) assert.ok(Math.abs(rig.root.rotation.y) < 1e-9 && k.grace === 75);
      step();
    }
    for (let i = 0; i < 20; i++) step();
    crew.place(rig, k, 0, 1, 0, 0);
    assert.ok(rig.stars.every((fx) => !fx.on));
  }
});

test("lap splits exclude the grid and keep the fastest completed lap", () => {
  const { s, step } = rollingRace();
  const k = s.karts[0];
  for (const [lap, ticks, best] of [[1, 1200, 1200], [2, 1150, 1150], [3, 1350, 1150]]) {
    s.tick += ticks - 1;
    Object.assign(k, { d: lap * s.track.length - 0.1, speed: 32 });
    step();
    assert.equal(k.bestLap, best);
    assert.equal(k.lapAt, s.tick);
  }
});

test("podium orbit leaves the result frozen, resets and respects reduced motion", () => {
  for (const reducedMotion of [false, true]) {
    const camera = new T.PerspectiveCamera(55, 16 / 9);
    let finishes = 0;
    const game = createGame({
      scene: new T.Scene(), camera, reducedMotion,
      options: { coopMode: "local2p" }, finish: () => finishes++,
    });
    const initial = game.inspect();
    for (let i = 0; !finishes && i < 10000; i++) game.update(1 / 60, game.botPolicy(0), game.botPolicy(1));
    const result = game.inspect();
    assert.ok(result.ended);
    game.render(1 / 60, "ended");
    const start = camera.position.clone();
    for (let i = 0; i < 60; i++) game.render(1 / 30, "ended");
    assert.equal(start.distanceTo(camera.position) > 1, !reducedMotion);
    assert.deepEqual(game.inspect(), result);
    assert.equal(finishes, 1);
    game.reset();
    game.render(0, "ready");
    assert.deepEqual(game.inspect(), initial);
    game.dispose();
  }
});

test("hop on entry and three drift tiers release progressively longer boosts", () => {
  for (const [ticks, level, duration] of [
    [26, 0, 0],
    [27, 1, 38],
    [62, 2, 75],
    [105, 3, 123],
  ]) {
    const r = rollingRace({ options: { subMode: "versus", coopMode: "local2p" } });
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
  const r = rollingRace({ seed: 12, options: { coopMode: "local2p" } });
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
    const r = rollingRace({ options: { subMode, coopMode: "local2p" } });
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
    r = rollingRace({ options: { coopMode: "local2p" }, finish: (v) => results.push(v) });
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
  const r = rollingRace({ options: { coopMode: "online2p", subMode: "versus" }, finish: (v) => (result = v) });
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
  for (let i = 0; i < GRID; i++) game.update(1 / 60, {}, {});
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
  const r = rollingRace({ options: { difficulty: "relaxed" } });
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
  const r = rollingRace({ options: { stageId: "sugar-volcano", coopMode: "local2p", subMode: "versus" } });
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

// ---- Audio ----

/** Enough of Web Audio to follow every gain, source and context change. */
function fakeAudio(t) {
  class Param {
    constructor(value = 0) {
      this.value = value;
      this.events = [];
    }
    note(value, time) {
      assert.ok(Number.isFinite(value) && Number.isFinite(time), "audio parameters stay finite");
      this.events.push({ value, time });
      return this;
    }
    setValueAtTime(v, time) {
      return this.note(v, time);
    }
    linearRampToValueAtTime(v, time) {
      return this.note(v, time);
    }
    exponentialRampToValueAtTime(v, time) {
      assert.ok(v > 0, "an exponential ramp cannot reach zero");
      return this.note(v, time);
    }
    setTargetAtTime(v, time) {
      return this.note(v, time);
    }
    cancelScheduledValues(time) {
      this.events = this.events.filter((e) => e.time < time);
    }
    /** Where the gain is heading at a moment. */
    at(time) {
      return this.events.filter((e) => e.time <= time).at(-1)?.value ?? this.value;
    }
  }
  const params = ["gain", "frequency", "Q", "detune", "pan", "playbackRate", "delayTime", "threshold", "knee", "ratio", "attack", "release"];
  class Base {
    constructor(rate) {
      this.sampleRate = rate;
      this.currentTime = 0;
      this.state = "running";
      this.sources = [];
      this.destination = this.node("destination");
    }
    node(kind) {
      const node = { kind, context: this, outputs: [], connect: (to) => (node.outputs.push(to), to), disconnect: () => (node.outputs.length = 0) };
      for (const name of params) node[name] = new Param(name === "playbackRate" || name === "gain" ? 1 : 0);
      return node;
    }
    source(kind) {
      const node = this.node(kind);
      node.start = (time = 0) => (node.started = time);
      node.stop = (time = 0) => (node.stopped = time);
      this.sources.push(node);
      return node;
    }
    createBuffer(channels, length, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, duration: length / rate, getChannelData: (c) => data[c], copyToChannel: (d, c) => data[c].set(d) };
    }
  }
  for (const kind of ["Gain", "BiquadFilter", "WaveShaper", "DynamicsCompressor", "StereoPanner", "Delay"])
    Base.prototype["create" + kind] = function () {
      return this.node(kind);
    };
  Base.prototype.createOscillator = function () {
    return this.source("Oscillator");
  };
  Base.prototype.createBufferSource = function () {
    return this.source("BufferSource");
  };
  const contexts = [],
    offline = [];
  class Live extends Base {
    constructor() {
      super(200);
      contexts.push(this);
    }
    async resume() {
      this.state = "running";
    }
    async suspend() {
      this.state = "suspended";
    }
    async close() {
      this.state = "closed";
    }
  }
  class Offline extends Base {
    constructor(channels, length, rate) {
      super(rate);
      this.length = length;
      offline.push(this);
    }
    async startRendering() {
      return this.createBuffer(2, this.length, this.sampleRate);
    }
  }
  const before = [globalThis.AudioContext, globalThis.OfflineAudioContext];
  globalThis.AudioContext = Live;
  globalThis.OfflineAudioContext = Offline;
  t.after(() => ([globalThis.AudioContext, globalThis.OfflineAudioContext] = before));
  return { contexts, offline };
}
const nap = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check) => {
  for (let i = 0; i < 400 && !check(); i++) await nap(5);
  assert.ok(check(), "timed out");
};
const loops = (ctx) => ctx.sources.filter((n) => n.kind === "BufferSource" && n.buffer?.numberOfChannels === 2);

test("three full-length tunes with their own tempo, band and key", () => {
  assert.deepEqual(SONGS.map((s) => s.id), meta.coop.stages.map((s) => s.id));
  assert.equal(new Set(SONGS.map((s) => s.bpm)).size, 3);
  assert.equal(new Set(SONGS.map((s) => s.voices.call + s.voices.bass)).size, 3);
  for (const song of SONGS) {
    const chords = song.chords.split(" ");
    assert.equal(chords.length, 16);
    assert.equal(song.call.length, 16);
    assert.equal(song.answer.length, 16);
    for (const line of [...song.call, ...song.answer, song.bass, song.comp, song.kick, song.snare, song.hat, song.clave])
      if (line) assert.equal(line.split(" ").length, 16, song.id + ": " + line);
    let onChord = 0,
      long = 0;
    song.call.forEach((line, bar) => {
      const { root, notes } = chord(chords[bar]);
      for (const { length, token } of phrase(line)) {
        const n = pitch(token);
        assert.ok(n >= 60 && n <= 100, token);
        if (length < 3) continue;
        long++;
        if (notes.includes((((n - root) % 12) + 12) % 12)) onChord++;
      }
    });
    assert.ok(!long || onChord / long > 0.7, song.id + " holds its long notes on the chord");
  }
  assert.ok(FINAL_RATE > 1.1 && FINAL_RATE < 1.15);
});

test("a rendered loop keeps its tail, its level and its headroom", () => {
  const data = new Float32Array(1200).fill(0.02);
  data[10] = 9;
  data[1005] = -4;
  const { channels } = seal({ numberOfChannels: 1, getChannelData: () => data }, 1000, 0.15);
  assert.equal(channels[0].length, 1000);
  assert.ok(channels[0][5] < -0.5, "the ringing tail folds into the start");
  assert.ok(channels[0].every((v) => Math.abs(v) <= 0.8501));
});

test("music, pause, mute, last lap, restart and dispose follow the shell", async (t) => {
  const { contexts, offline } = fakeAudio(t);
  let audible = true;
  const race = createRace({ options: { coopMode: "local2p" } }),
    { s } = race;
  const audio = createAudio({ audible: () => audible }, () => assert.fail("no shell beeps beside the synth"), [0, 1], 0);
  audio.event(s.karts[0], "boost");
  audio.update(s, "ready");
  assert.equal(contexts.length, 0, "nothing opens before play");
  audio.update(s, "play");
  const [ctx] = contexts;
  const master = () => ctx.sources[0] && limiter.inputs[0].gain;
  const limiter = { inputs: [] };
  // Find the master gain: the only gain feeding the compressor.
  (function walk(node, seen = new Set()) {
    if (!node || seen.has(node)) return;
    seen.add(node);
    for (const out of node.outputs ?? []) {
      if (out.kind === "DynamicsCompressor") limiter.inputs.push(node);
      walk(out, seen);
    }
  })(ctx.sources[0]);
  assert.equal(limiter.inputs.length, 1);
  // Two oscillators and one noise loop per seat, plus the slipstream pad.
  assert.equal(ctx.sources.filter((n) => n.kind === "Oscillator" && !n.stopped).length, 8);
  await until(() => offline.length === 2);
  await nap(60);

  const frame = (seconds = 1 / 40) => {
    ctx.currentTime += seconds;
    audio.update(s, "play");
  };
  frame();
  const [main, drive] = loops(ctx);
  assert.ok(main.loop && drive.loop && main.started === drive.started);
  assert.equal(master().at(ctx.currentTime), 1);
  // Dead-man switch: with no more frames the gain is already booked to close.
  assert.equal(master().at(ctx.currentTime + HOLD + 0.01), 0);
  await nap(700);
  assert.equal(ctx.state, "suspended", "a paused race parks its context");
  frame();
  assert.equal(ctx.state, "running", "resuming play wakes it");
  frame();
  assert.equal(master().at(ctx.currentTime), 1);
  assert.equal(loops(ctx).length, 2, "the tune carries on, not a second copy");

  audible = false;
  frame();
  assert.equal(master().at(ctx.currentTime + 1), 0);
  const quiet = ctx.sources.length;
  audio.event(s.karts[0], "bonk");
  frame();
  audible = true;
  frame();
  assert.equal(ctx.sources.length, quiet, "a cue from a muted moment never plays late");
  audio.event(s.karts[1], "bonk");
  audio.event(s.karts[4], "bonk");
  frame();
  const one = ctx.sources.length - quiet;
  assert.ok(one > 0);
  for (let i = 0; i < 500; i++) audio.event(s.karts[1], "bonk");
  frame();
  assert.equal(ctx.sources.length - quiet, one * 2, "a burst of ticks is one cue");

  s.karts[1].lap = 3;
  audio.event(s.karts[1], "final");
  frame();
  assert.equal(main.playbackRate.at(ctx.currentTime + 2), FINAL_RATE);
  assert.equal(drive.playbackRate.at(ctx.currentTime + 2), FINAL_RATE);

  audio.reset();
  s.karts[1].lap = 1;
  assert.ok(main.stopped !== undefined && drive.stopped !== undefined);
  frame();
  const again = loops(ctx).slice(2);
  assert.equal(again.length, 2);
  assert.equal(again[0].playbackRate.value, 1, "a restart is back at race tempo");

  audio.update(s, "ended");
  assert.equal(master().at(ctx.currentTime + 1), 1, "the fanfare plays after the last frame");
  assert.equal(master().at(ctx.currentTime + 5), 0);
  audible = false;
  await until(() => ctx.state === "suspended");
  assert.equal(master().at(ctx.currentTime + 1), 0, "mute works during the fanfare");

  audio.dispose();
  audio.dispose();
  assert.equal(ctx.state, "closed");
  for (const node of ctx.sources) assert.ok(node.stopped !== undefined, node.kind + " was left running");
  audio.update(s, "play");
  assert.equal(contexts.length, 1);
});

test("both views share one C5 per red light and one C6 on GO", (t) => {
  const { contexts } = fakeAudio(t);
  const { s, step } = createRace({ options: { coopMode: "local2p" } });
  const audio = createAudio({}, undefined, [0, 1]);
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j < 2; j++) {
      audio.update(s, "play");
      contexts[0].currentTime += 1 / 120;
    }
    step();
  }
  const beeps = contexts[0].sources.filter((n) => n.kind === "Oscillator" && n.stopped);
  assert.deepEqual(beeps.map((n) => Math.round(n.frequency.events[0].value)), [523, 523, 523, 1047]);
  assert.deepEqual(beeps.map((n) => Math.round(n.started * 60)), [0, 36, 72, 108]);
  audio.dispose();
});

test("a restored race fires no sound and no tune until it is played", (t) => {
  const { contexts } = fakeAudio(t);
  const shell = [];
  const scene = new T.Scene();
  const game = createGame({ scene, camera: new T.PerspectiveCamera(), sound: (k) => shell.push(k), options: { coopMode: "local2p" } });
  for (let i = 0; i < 1500; i++) game.update(1 / 60, { y: 1, action: true, pressed: true }, { y: 1, alt: true, x: 1 });
  assert.equal(contexts.length, 0);
  game.render(1 / 60, "play");
  const steady = contexts[0].sources.length;
  assert.equal(steady, 8 + 3, "only the standing voices exist");
  assert.deepEqual(shell, []);
  game.dispose();
  assert.equal(contexts[0].state, "closed");
});

test("every race event has a cue and each seat rumbles alone", (t) => {
  fakeAudio(t);
  const heard = new Set();
  for (const { id: stageId } of meta.coop.stages) {
    const felt = [],
      audio = createAudio({ rumble: (slot) => felt.push(slot) }, () => {}, [0, 1]);
    const r = createRace({
      options: { stageId, coopMode: "local2p", difficulty: "expert" },
      event(k, kind, value) {
        heard.add(kind);
        const count = felt.length;
        audio.event(k, kind, value);
        if (k.id > 1) assert.equal(felt.length, count);
        else if (kind !== "touch") assert.deepEqual(felt.slice(count), [k.id], kind);
      },
    });
    for (let i = 0; i < 9000 && !r.s.ended; i++) r.step({ ...r.botPolicy(0), x: i % 900 < 90 ? 1 : r.botPolicy(0).x }, r.botPolicy(1));
    audio.dispose();
  }
  for (const kind of ["hop", "jump", "land", "boost", "chime", "coin", "shield", "magnet", "throw", "drop", "bonk", "slip", "wall", "lap", "final", "finish", "sync"])
    assert.ok(heard.has(kind), kind + " never happened");
});

// ---- Settings ----

function spread(difficulty, subMode = "coop") {
  let behind = 0,
    finish = 0;
  const seeds = [3, 77, 4242];
  for (const seed of seeds) {
    const r = createRace({ seed, options: { difficulty, subMode, coopMode: "local2p" } });
    for (let i = 0; i < 18000 && !r.s.karts.slice(0, 2).some((k) => k.done); i++) r.step(r.botPolicy(0), r.botPolicy(1));
    const front = Math.max(r.s.karts[0].d, r.s.karts[1].d);
    for (const k of r.s.karts.slice(2)) behind += (front - k.d) / 6 / seeds.length;
    finish += r.s.tick / seeds.length;
  }
  return { behind, finish };
}

test("difficulty moves the pack, and even relaxed rivals stay in the race", () => {
  const [relaxed, standard, expert] = ["relaxed", "standard", "expert"].map((d) => spread(d));
  assert.ok(relaxed.behind > standard.behind && standard.behind > expert.behind, JSON.stringify([relaxed, standard, expert]));
  assert.ok(relaxed.behind < 330 && standard.behind < 160, "nobody races alone");
  assert.ok(expert.behind > -40, "expert can be won");
  assert.ok(spread("standard", "versus").behind < 160);
});

test("catch-up never touches a driven kart, and only relaxed holds the throttle", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const r = rollingRace({ options: { difficulty, coopMode: "local2p", subMode: "versus" } });
    for (let i = 0; i < 200; i++) {
      // A stone's throw behind and miles behind must drive alike.
      Object.assign(r.s.karts[0], { d: 40 + i * 0.5, x: 0, vx: 0, boost: 0, item: -1, spin: 0, h: 0, vy: 0 });
      Object.assign(r.s.karts[1], { d: 900 + i * 0.5, x: 0, vx: 0, boost: 0, item: -1, spin: 0, h: 0, vy: 0 });
      r.step({}, {});
    }
    const [a, b] = r.s.karts;
    assert.ok(Math.abs(a.speed - b.speed) < 0.3, difficulty);
    assert.ok(difficulty === "relaxed" ? a.speed > 33 : a.speed < 26, difficulty + " " + a.speed);
  }
  const override = rollingRace({ options: { difficulty: "expert", autoAccelerate: true } });
  for (let i = 0; i < 160; i++) override.step({});
  assert.ok(override.s.karts[0].speed > 30);
});

test("every mode, course and difficulty is a pure function of seed and input", () => {
  for (const difficulty of ["relaxed", "standard", "expert"])
    for (const subMode of ["coop", "versus"])
      for (const coopMode of ["solo", "local2p", "online2p"]) {
        const make = (localSlot, event) =>
          createRace({ seed: 90210, options: { difficulty, subMode, coopMode, localSlot, stageId: "lantern-skyway" }, event });
        const a = make(0),
          b = make(1, () => Math.random());
        for (let i = 0; i < 1400; i++) {
          const p = { x: Math.sign(Math.sin(i / 31)), y: 1, alt: i % 160 < 90, action: i % 70 === 0 },
            q = { x: Math.sign(Math.cos(i / 47)), y: i % 300 < 260 ? 1 : -1, alt: i % 210 < 60, action: i % 50 === 0 };
          a.step(p, q);
          b.step({ ...p }, { ...q });
        }
        assert.deepEqual(a.inspect(), b.inspect(), [difficulty, subMode, coopMode].join(" "));
      }
});

test("solo versus names a place, and the team title belongs to Team Cup", () => {
  for (const [subMode, pattern] of [["versus", /^(Race won!|[2-8](nd|rd|th) place)$/], ["coop", /Team Cup$/]]) {
    let result;
    const r = createRace({ options: { subMode, coopMode: "solo" }, finish: (v) => (result = v) });
    for (let i = 0; i < 14400 && !r.s.ended; i++) r.step(r.botPolicy(0));
    assert.match(result.title, pattern);
    assert.equal("winner" in result, subMode === "versus");
  }
});

test("course, racers, paint, seat, motion and quality options all reach the race", () => {
  const build = (options, extra = {}) => {
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(61, 16 / 9);
    return { scene, camera, game: createGame({ scene, camera, options, ...extra }) };
  };
  for (const key of ["stageId", "stage", "environment"])
    for (const { id } of meta.coop.stages) assert.equal(createRace({ options: { [key]: id } }).inspect().stageId, id);
  for (const { id } of meta.coop.stages) {
    const { scene, game } = build({ stageId: id });
    scene.traverse((node) => {
      if (node.isMesh) assert.ok(node.material?.isMaterial, id + " needs a material on every mesh, including ramps");
    });
    game.dispose();
  }
  const names = (scene) => {
    const found = [];
    scene.traverse((m) => m.name === "body" && found.push(m.children[0].name));
    return found;
  };
  const a = build({ character: "saki", partner: "mochi", accent: "#19dcec" });
  assert.deepEqual(names(a.scene).slice(0, 2), ["saki", "mochi"]);
  const paints = [];
  a.scene.traverse((m) => m.material?.uniforms?.tintA && paints.push(m.material.uniforms.tintA.value.getHexString()));
  assert.deepEqual(paints, ["19dcec"]);
  a.game.dispose();
  const b = build({ character: "nori", opponent: "kibo" });
  assert.deepEqual(names(b.scene).slice(0, 2), ["nori", "kibo"]);
  b.game.dispose();

  // An online second seat reads its own kart.
  const c = build({ coopMode: "online2p", localSlot: 1 });
  for (let i = 0; i < GRID + 200; i++) c.game.update(1 / 60, {}, { y: 1 });
  c.game.render(1 / 60, "play", 1);
  const [k0, k1] = c.game.inspect().karts;
  assert.ok(k1.rank < k0.rank);
  assert.equal(c.game.status().primary.startsWith(String(k1.rank)), true);
  c.game.dispose();

  // Reduced motion holds the lens still through a turbo.
  for (const reducedMotion of [false, true]) {
    const { game, camera } = build({ difficulty: "relaxed" }, { reducedMotion });
    let widest = 0;
    for (let i = 0; i < 500; i++) {
      game.update(1 / 60, {});
      game.render(1 / 60, "play", 1);
      widest = Math.max(widest, camera.fov);
    }
    assert.equal(widest > 63, !reducedMotion, "fov " + widest);
    game.dispose();
  }
  const count = (scene) => {
    let n = 0;
    scene.traverse((m) => m.isBatchedMesh && (n += m.maxInstanceCount));
    return n;
  };
  const high = build({}),
    low = build({}, { quality: "low" });
  assert.ok(count(low.scene) < count(high.scene));
  high.game.dispose();
  low.game.dispose();
});

test("the help text lists the keys, buttons and touch pads that really work", (t) => {
  const win = new EventTarget(),
    controller = new AbortController();
  const saved = globalThis.window,
    nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const pads = [];
  globalThis.window = win;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { getGamepads: () => pads } });
  t.after(() => {
    controller.abort();
    if (saved === undefined) delete globalThis.window;
    else globalThis.window = saved;
    Object.defineProperty(globalThis, "navigator", nav);
  });
  assert.equal(padTriggers({ ...meta, id: "turbokart" }), "drive");
  const input = controls({ pad: new EventTarget(), playing: () => true, overlay: () => false, signal: controller.signal, triggers: meta.coop.triggers });
  const press = (code) => {
    win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
    const pair = [input.sample(), input.sampleP2()].map((v) => ({ ...v }));
    win.dispatchEvent(Object.assign(new Event("keyup"), { code }));
    input.clear();
    return pair;
  };
  const [drive, item, drift, shared, touch] = meta.controls;
  const codes = { Space: "Space", Shift: "ShiftLeft", F: "KeyF", G: "KeyG", N: "KeyN", M: "KeyM" };
  for (const [entry, field] of [[item, "pressed"], [drift, "altPressed"]])
    for (const key of entry.keys.split(" · ")[0].split(" / ")) assert.equal(press(codes[key])[0][field], true, key);
  assert.match(drive.keys, /WASD \/ Arrows/);
  const ways = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  for (const [code, [x, y]] of Object.entries(ways)) assert.deepEqual([press(code)[0].x, press(code)[0].y], [x, y], code);

  input.setSplit2p(true);
  assert.match(shared.label, /P1 uses WASD \+ F\/G\. P2 uses arrows \+ N\/M\./);
  for (const [code, [x, y]] of Object.entries(ways)) {
    const seat = code.startsWith("Arrow") ? 1 : 0,
      pair = press(code);
    assert.deepEqual([pair[seat].x, pair[seat].y, pair[1 - seat].x, pair[1 - seat].y], [x, y, 0, 0], code);
  }
  for (const [code, seat, field] of [["KeyF", 0, "pressed"], ["KeyG", 0, "altPressed"], ["KeyN", 1, "pressed"], ["KeyM", 1, "altPressed"]]) {
    const pair = press(code);
    assert.deepEqual([pair[seat][field], pair[1 - seat][field]], [true, false], code);
  }

  // Two controllers: A item, B drift, RT and LT or the stick for the pedals.
  assert.match(item.keys, /· A$/);
  assert.match(drift.keys, /· B$/);
  assert.match(drive.label, /RT and LT/);
  for (let i = 0; i < 2; i++) pads.push({ id: "pad", index: i, connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })) });
  win.dispatchEvent(new Event("gamepadconnected"));
  const seats = () => [input.sample(), input.sampleP2()].map((v) => ({ ...v }));
  seats();
  pads[0].axes[0] = -.63;
  pads[1].axes[0] = .79;
  pads[0].buttons[7].value = .42;
  pads[1].buttons[6].value = .31;
  const [left, right] = seats();
  assert.ok(left.x > -1 && left.x < 0 && right.x > 0 && right.x < 1);
  assert.deepEqual([left.y, right.y], [.42, -.31]);
  pads[0].buttons[7].value = 1;
  pads[1].buttons[6].value = 1;
  pads[0].axes[0] = 1;
  pads[0].buttons[0].pressed = pads[1].buttons[1].pressed = true;
  const [one, two] = seats();
  assert.deepEqual([one.x, one.y, one.pressed, one.altPressed], [1, 1, true, false]);
  assert.deepEqual([two.y, two.pressed, two.altPressed], [-1, false, true]);
  pads[0].buttons[7].value = 0;
  pads[0].axes = [0, -1];
  pads[1].buttons[6].value = 0;
  pads[1].axes = [0, 1];
  assert.deepEqual(seats().map((v) => v.y), [1, -1]);

  // The touch pad gets its two pedals and button names from the metadata.
  assert.equal(meta.throttle, "both");
  assert.ok(touch.label.includes(meta.action) && touch.label.includes(meta.alt));
});

// ---- Feel ----

test("a rail is a glance, an early hop is kept and a hit is followed by grace", () => {
  const { s, step } = rollingRace({ options: { coopMode: "local2p", subMode: "versus" } });
  const [k] = s.karts;
  const still = () => s.karts.slice(1).forEach((o) => Object.assign(o, { d: -28, speed: 0 }));
  Object.assign(k, { d: 30, x: EDGE - 0.1, vx: 5, speed: 34 });
  let slowest = 99;
  for (let i = 0; i < 90; i++) {
    still();
    step({ x: 1, y: 1 });
    slowest = Math.min(slowest, k.speed);
  }
  assert.ok(slowest > 22, "leaning on the rail keeps rolling: " + slowest);

  Object.assign(k, { x: 0, vx: 0, h: 0.12, vy: -2, speed: 30 });
  step({ y: 1, alt: true });
  assert.ok(k.vy < 0, "still falling");
  step({ y: 1, alt: true });
  step({ y: 1, alt: true });
  step({ y: 1, alt: true });
  assert.ok(k.vy > 3 && k.h > 0, "the press just before landing hops");

  Object.assign(k, { x: 0, h: 0, vy: 0, spin: 0, shield: 0, grace: 0 });
  const drop = () => s.hazards.push({ owner: 5, shell: false, x: k.x, d: k.d, vx: 0, ttl: 90 });
  drop();
  hazards(s);
  assert.ok(k.spin > 0);
  k.spin = 0;
  drop();
  hazards(s);
  assert.equal(k.spin, 0, "no second hit while recovering");
});

function mockHudCanvas(t) {
  const before = globalThis.document;
  const words = [];
  const context = new Proxy(
    { font: "" },
    {
      get(target, key) {
        if (key === "measureText") return (text) => ({ width: text.length * Number(/(\d+)px/.exec(target.font)[1]) * 0.7 });
        if (key === "fillText") return (text) => words.push(text);
        return key in target ? target[key] : () => {};
      },
    },
  );
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => (before === undefined ? delete globalThis.document : (globalThis.document = before)));
  return words;
}

test("every HUD label fits its texture, even in a wide system font", (t) => {
  const words = mockHudCanvas(t);
  for (const { id } of meta.coop.stages) {
    const art = hudArt(createTrack(id)),
      cells = Object.entries(art.cells);
    for (const [name, c] of cells) assert.ok(c.u + c.du <= 1 && c.v + c.dv <= 1, name + " runs off the sheet");
    for (const [i, [name, a]] of cells.entries())
      for (const [other, b] of cells.slice(i + 1))
        assert.ok(a.u + a.du <= b.u || b.u + b.du <= a.u || a.v + a.dv <= b.v || b.v + b.dv <= a.v, name + " overlaps " + other);
    art.dispose();
  }
  assert.ok(words.includes("FINISH!") && words.includes("Team Nitro"));
});

test("the overlay reads how far the shell reaches into the canvas", () => {
  let reads = 0;
  const boxes = { "#stats": [32, 102], "#progress": [108, 112], "#rivals": [0, 0], "#audio": [32, 78], "#pad": [672, 768] };
  const box = ([top, bottom] = [0, 0]) => (reads++, { top, bottom, height: bottom - top });
  const stage = { querySelector: (id) => ({ getBoundingClientRect: () => box(boxes[id]) }) };
  const canvas = { closest: () => stage, getBoundingClientRect: () => box([0, 810]) };
  const edges = shellEdges(canvas);
  assert.deepEqual({ ...edges(1440, 810) }, { top: 112, bottom: 138 });
  const once = reads;
  boxes["#rivals"] = [108, 137];
  for (let i = 0; i < 60; i++) edges(1440, 810);
  assert.equal(reads, once, "layout is not read every frame");
  for (let i = 0; i < 60; i++) edges(1440, 810);
  assert.equal(edges(1440, 810).top, 137);
  boxes["#rivals"] = [820, 850];
  assert.equal(edges(1100, 810).top, 112, "a controller rail below the canvas does not push the HUD down");
  boxes["#pad"] = [0, 0];
  assert.equal(edges(900, 810).bottom, 0, "a resize reads at once");
  assert.deepEqual({ ...shellEdges(undefined)(800, 600) }, { top: 0, bottom: 0 });
});

test("split HUD shares markers and reuses buffers between simulation ticks", (t) => {
  mockHudCanvas(t);
  const { s } = createRace({ seed: 845, options: { coopMode: "local2p" } });
  const art = hudArt(s.track), left = createHud(art, 0), right = createHud(art, 1);
  t.after(() => {
    left.dispose();
    right.dispose();
    art.dispose();
  });
  let samples = 0;
  const pose = s.track.pose;
  s.track.pose = (...args) => {
    samples++;
    return pose(...args);
  };
  const renderer = { render(scene) {
    const { rect, cell, tint } = scene.children[0].geometry.attributes;
    this.versions = [rect.version, cell.version, tint.version];
  } };
  const draw = (hud, width = 638) => {
    hud.draw(renderer, s, width, 720, 0, 0, hud === left ? 1 : -1);
    return renderer.versions;
  };
  const initial = draw(left);
  draw(right);
  assert.equal(samples, 8);
  assert.deepEqual(draw(left), initial);
  s.tick++;
  s.karts[1].d += 0.6;
  const moved = draw(left);
  draw(right);
  assert.equal(samples, 9);
  assert.deepEqual(moved, [initial[0] + 1, initial[1], initial[2]]);
  assert.ok(draw(left, 800)[0] > moved[0], "a resize updates layout within the same tick");
});

test("two 120 Hz presentations per tick leave the local two-seat race in lockstep", () => {
  const options = { coopMode: "local2p", stageId: "lantern-skyway" };
  const config = { options, seed: 845 };
  const control = createRace(config);
  const game = createGame({ ...config, scene: new T.Scene(), camera: new T.PerspectiveCamera() });
  for (let i = 0; i < 480; i++) {
    const a = control.botPolicy(0), b = control.botPolicy(1);
    control.step(a, b);
    game.update(1 / 60, a, b);
    game.render(1 / 120, "play", 0.5);
    game.render(1 / 120, "play", 1);
    if (i % 30 === 29) assert.deepEqual(game.inspect(), control.inspect());
  }
  game.dispose();
});

function cupStorage(value = null) {
  return {
    getItem(key) { assert.equal(key, CUP_KEY); return value; },
    setItem(key, text) { assert.equal(key, CUP_KEY); value = text; },
  };
}
function round(index, place = 1, laps = [1200, 1190]) {
  const ranks = [1, 2, 3, 4, 5, 6, 7, 8];
  ranks.unshift(...ranks.splice(place - 1, 1));
  return { stageId: courses[index].id, ranks, laps };
}

test("Grand Prix uses all eight payouts, pairs team rivals and breaks ties by latest finish", () => {
  const a = round(0).ranks, b = round(1, 2).ranks;
  assert.deepEqual(standings([a], false).map((row) => row.points), [15, 12, 10, 8, 6, 4, 2, 1]);
  assert.deepEqual(standings([a, b], true).map((row) => row.points), [54, 36, 20, 6]);
  assert.deepEqual(standings([a, b], false).slice(0, 2).map((row) => row.id), [1, 0]);
});

test("only the next race counts, lap records survive replay and progress stays separate by format", () => {
  const storage = cupStorage();
  const race = (r) => createCup(storage).record("standard", "solo", r, [0]);
  assert.equal(race(round(1)).round, 0);
  assert.equal(race(round(0)).round, 1);
  const replay = race(round(0, 8, [1150, 990]));
  assert.equal(replay.counted, false);
  assert.equal(replay.table[0].points, 15);
  assert.equal(replay.laps[courses[0].id], 1150);
  assert.equal(race(round(0)).record, false);
  const team = createCup(storage).record("standard", "team", round(0, 1, [1190, 1099]), [0, 1]);
  assert.equal(team.laps[courses[0].id], 1099);
  assert.equal(team.table[0].points, 27);
  assert.equal(race(round(1)).round, 2);
  assert.equal(createCup(storage).preview("standard", "team").round, 1);
  assert.equal(createCup(storage).preview("expert", "solo").round, 0);
  assert.equal(createCup(storage).preview("standard", "versus").round, 0);
  assert.equal(createCup(storage).preview("standard", "solo").laps[courses[1].id], 1200);
});

test("each difficulty keeps its highest trophy after reload and starts the next cup empty", () => {
  const storage = cupStorage();
  function championship(level, place) {
    let result;
    for (let i = 0; i < 3; i++) {
      result = createCup(storage).record(level, "solo", round(i, place), [0]);
      if (i < 2) assert.equal(result.medal, undefined);
    }
    assert.equal(createCup(storage).preview(level, "solo").round, 0);
    return result.medal;
  }
  assert.equal(championship("relaxed", 3), "Bronze");
  assert.equal(championship("standard", 2), "Silver");
  assert.equal(championship("expert", 4), undefined);
  assert.equal(championship("expert", 1), "Gold");
  assert.equal(championship("expert", 3), "Bronze");
  assert.deepEqual(JSON.parse(storage.getItem(CUP_KEY)).trophies, { relaxed: "Bronze", standard: "Silver", expert: "Gold" });
});

test("cup recovers from malformed saves and supports storage-disabled visits", () => {
  const broken = { laps: { "coral-boardwalk": -1 }, runs: { "standard-solo": [[1, 1, 1, 1, 1, 1, 1, 1]] },
    trophies: { standard: "platinum" } };
  for (const text of ["{", JSON.stringify(broken)]) {
    const run = createCup(cupStorage(text)).preview("standard", "solo");
    assert.equal(run.round, 0);
    assert.equal(run.best, undefined);
    assert.deepEqual(run.laps, {});
  }
  const denied = () => { throw Error("blocked"); };
  const save = createCup({ getItem: denied, setItem: denied });
  assert.equal(save.record("standard", "team", round(0), [0, 1]).temporary, true);
  assert.equal(save.preview("standard", "team").round, 1);
  const { s, step } = createRace();
  assert.equal(classification(s), null);
  s.tick = 14399;
  step();
  assert.ok(s.ended);
  assert.equal(classification(s), null);
});

test("online partners in a full Grand Prix stay bit-exact with independent device records", () => {
  const saves = [createCup(cupStorage()), createCup(cupStorage())];
  saves[1].record("standard", "solo", round(0, 2, [1000]), [0]);
  for (const { id: stageId } of courses) {
    const devices = saves.map((_, localSlot) =>
      createRace({ seed: 845, options: { stageId, coopMode: "online2p", localSlot } }));
    const [a, b] = devices;
    while (!a.s.ended) {
      const p = a.botPolicy(0), q = a.botPolicy(1);
      a.step(p, q);
      b.step({ ...p }, { ...q });
      if (a.s.tick % 60 === 0) assert.deepEqual(a.inspect(), b.inspect());
    }
    const frozen = a.inspect();
    const [left, right] = devices.map(({ s }, seat) =>
      saves[seat].record("standard", "team", classification(s), [seat]));
    assert.deepEqual(left.table, right.table);
    assert.notDeepEqual(left.laps, right.laps);
    assert.deepEqual(a.inspect(), frozen);
    assert.deepEqual(b.inspect(), frozen);
  }
  for (const save of saves) assert.equal(save.preview("standard", "team").best, "Gold");
});

test("Versus grants the local seat's trophy online and the better of both local finishes in split-screen", () => {
  for (const [slots, expected] of [[[0], "Bronze"], [[1], "Gold"], [[0, 1], "Gold"]]) {
    const save = createCup(cupStorage());
    for (let i = 0; i < 3; i++) save.record("expert", "versus", round(i, 3), slots);
    assert.equal(save.preview("expert", "versus").best, expected);
  }
});

test("both cameras can switch distant trees independently in one static scenery batch", () => {
  for (const { id } of courses.slice(0, 2)) {
    const track = createTrack(id), course = world(new T.Scene(), track, true);
    const batches = course.root.children.filter((node) => node.isBatchedMesh);
    assert.equal(batches.length, 1);
    const [batch] = batches;
    const indices = batch.geometry.index;
    const visible = () => Array.from({ length: batch.instanceCount }, (_, i) => i).filter((i) => batch.getVisibleAt(i));
    const triangles = (ids) => ids.reduce((n, i) => n + batch.getGeometryRangeAt(batch.getGeometryIdAt(i)).indexCount / 3, 0);
    const full = visible();
    const first = { position: track.pose(0).p };
    course.selectDetail(first);
    const start = visible();
    assert.equal(start.length, full.length);
    assert.ok(triangles(start) < triangles(full));
    course.selectDetail({ position: track.pose(track.length / 2).p });
    assert.notDeepEqual(visible(), start);
    course.selectDetail(first);
    assert.deepEqual(visible(), start);
    assert.equal(batch.geometry.index, indices);
    assert.ok(batch.geometry.attributes.position.array.every(Number.isFinite));
  }
});

test("touch gas starts after the grid and records a device-independent replay", () => {
  for (const difficulty of ["relaxed", "standard", "expert"]) {
    const log = createReplay("turbokart", difficulty);
    const options = { difficulty, isTouch: true };
    const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), options, seed: log.seed });
    for (let i = 0; i < GRID + 240; i++) {
      const launch = difficulty !== "expert" && i >= BEAT && i < GRID;
      const brake = i > GRID + 180;
      const sample = game.mapInput({ x: 0, y: brake ? -1 : +launch }, "touch");
      assert.equal(sample.y, brake ? -1 : +(launch || i >= GRID));
      game.update(1 / 60, record(log, sample));
      if (i === GRID - 1) {
        const k = game.inspect().karts[0];
        assert.equal(!!k.rocket, launch);
        assert.equal(k.stall, 0);
      }
    }
    assert.equal(game.mapInput({ y: 0 }).y, 1);
    assert.equal(game.mapInput({ y: 0 }, "keyboard").y, 0);
    const replay = createRace({ options: { difficulty }, seed: log.seed });
    playback(log, replay);
    assert.deepEqual(replay.inspect(), game.inspect());
    game.reset();
    assert.equal(game.mapInput({ y: 0 }, "touch").y, 0);
    game.dispose();
  }
});

test("split pedals preserve steering, pressure and independent brake timing", () => {
  const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), options: { coopMode: "local2p" } });
  for (let i = 0; i < GRID; i++) game.update(1 / 60, {}, {});
  assert.equal(game.mapInput({ y: 0 }, "touch", 1).y, 0);
  const gas = { x: -.37, y: .42 };
  assert.deepEqual(game.mapInput({ ...gas }, "gamepad"), gas);
  const counts = [0, 0];
  for (let i = 0; i < 100; i++) for (const seat of [0, 1]) {
    const p = game.mapInput({ x: .48, y: seat ? -.8 : -.2 }, "gamepad", seat);
    assert.equal(p.x, .48);
    assert.ok(p.y === -1 || (i && p.y === 0));
    counts[seat] -= p.y;
  }
  assert.ok(counts[0] >= 48 && counts[0] <= 49 && counts[1] >= 87 && counts[1] <= 88);
  game.dispose();
});

test("every phone HUD quad clears the stats and pad, including both split directions", t => {
  mockHudCanvas(t);
  const { s } = createRace({ options: { coopMode: "local2p" } });
  const art = hudArt(s.track), hud = createHud(art, 0);
  for (const [w, h, top, bottom, side] of [
    [390, 844, 166, 198, 0], [844, 390, 61, 145, 0], [420, 390, 61, 145, 1],
    [390, 420, 166, 0, 0], [390, 420, 0, 198, 0],
    // With the co-op rail the drawable canvas is shorter than the viewport.
    [390, 768, 73, 150, 0], [844, 344, 61, 144, 0], [420, 344, 61, 144, 1],
    [390, 382, 73, 0, 0], [390, 382, 0, 150, 0],
  ]) {
    for (const tick of [1, GRID, GRID + 100]) {
      s.tick = tick;
      Object.assign(s.karts[0], { item: 1, rocket: tick === GRID, bestLap: tick > GRID ? 800 : 0, lapAt: tick, spin: tick > GRID ? 8 : 0 });
      hud.draw({ render(scene) {
        const { geometry, material } = scene.children[0], rect = geometry.attributes.rect;
        const scale = h / material.uniforms.view.value.y;
        for (let i = 0; i < geometry.instanceCount; i++) {
          assert.ok(rect.getY(i) * scale >= top && (rect.getY(i) + rect.getW(i)) * scale <= h - bottom, w + "×" + h + " quad " + i);
        }
      } }, s, w, h, top, bottom, side);
    }
  }
  hud.dispose(); art.dispose();
});

test("online touch sends only the local driver's gas and never remaps a peer", () => {
  const options = { coopMode: "online2p", localSlot: 1, isTouch: true };
  const game = createGame({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), options });
  const peer = createRace({ options: { ...options, localSlot: 0, isTouch: false } });
  for (let tick = 0; tick < GRID + 160; tick++) {
    // Online the device has one input seat, even when driving the second kart.
    const local = game.mapInput({ x: 0, y: 0 }, "touch", 0);
    const remote = { x: 0, y: 0 };
    game.update(1 / 60, remote, local);
    peer.step(remote, local);
  }
  assert.deepEqual(game.inspect(), peer.inspect());
  assert.ok(peer.s.karts[1].speed > peer.s.karts[0].speed);
  game.dispose();
});
