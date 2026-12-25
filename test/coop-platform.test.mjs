import test from "node:test";
import assert from "node:assert/strict";
import { Color, Scene, PerspectiveCamera } from "three";
import { createReplay, read, record } from "../src/replay.js";
import { checkReplay } from "../src/verify-run.js";
import { collection } from "../src/catalog.js";
import { coopConfig, coopOptions } from "../src/coop.js";
import { picker } from "../src/coop-picker.js";
import { createCoopLockstep, createPvpSpectator, encodeInput, decodeInput, validPvpRuns } from "../src/coop-net.js";
import { createDuelLockstep } from "../src/games/ironveil/pvp.js";
import { createSplitScreen } from "../src/split-screen.js";
import { controls } from "../src/controls.js";
import { padTriggers, rumblePad } from "../src/gamepad.js";
import { parse } from "../src/watch-playback.js";
import { Match } from "../worker/match.js";

const dt = 1 / 60;
const fixture = {
  id: "coopfixture",
  coop: {
    kind: "coop", camera: "dynamic", triggers: "drive", onlineLockstep: true,
    localLabel: "Share a screen", onlineLabel: "Team up", supportsVersus: true,
    stages: ["grove", { id: "river", name: "River" }],
    characters: [{ id: "fern", name: "Fern" }, "ash", "oak"],
  },
};

test("metadata supplies optional picks, canonical slot order and trigger overrides", () => {
  const coop = coopConfig(fixture);
  assert.deepEqual(coopOptions(coop), {
    coopMode: "solo", localSlot: 0, subMode: "coop", stageId: "grove", stage: "grove", character: "fern", partner: "ash",
  });
  assert.equal(coopOptions(coop, { character: "oak" }).partner, "fern");
  const online = coopOptions(coop, { coopMode: "online2p", localSlot: 1, character: "ash", partner: "oak" });
  assert.deepEqual([online.localSlot, online.character, online.partner], [1, "ash", "oak"]);
  const html = picker(coop);
  for (const name of ["Co-Op", "Versus", "River", "Fern", "ash"]) assert.ok(html.includes(name));
  assert.equal(picker(coopConfig({ coop: {} })), "");
  assert.equal(padTriggers(fixture), "drive");
  assert.equal(padTriggers({ throttle: "both", coop: { triggers: "buttons" } }), "buttons");
  assert.equal(createDuelLockstep, createCoopLockstep);
});

test("two 60 Hz peers and a late viewer replay identical ordered input bytes under jitter", () => {
  const queues = [[], []];
  const peers = [0, 1].map(localSlot => createCoopLockstep({
    localSlot, send: m => queues[1 - localSlot].push(m),
  }));
  const paths = [[], [], []];
  const record = (slot, a, b) => paths[slot].push(encodeInput(a) | (encodeInput(b) << 8));
  const viewer = createPvpSpectator({ update(step, a, b) { assert.equal(step, dt); record(2, a, b); } });
  const expected = [0, 0, 0];
  for (let i = 0; i < 900; i++) {
    const a = { x: i % 17 < 8 ? -1 : 1, pressed: i % 11 === 0 };
    const b = { y: i % 23 < 12 ? 1 : 0, altPressed: i % 13 === 0 };
    expected.push(encodeInput(a) | (encodeInput(b) << 8));
    peers[0].pushLocal(a);
    peers[1].pushLocal(b);
    if (i === 899) for (const peer of peers) peer.flush();
    for (const [slot, peer] of peers.entries()) {
      if (i % (slot + 3) === 0 || i === 899) {
        for (const m of queues[slot].splice(0)) {
          assert.ok(peer.receiveRemote(m.tick, m.frames));
          if (i > 450) viewer.push(1 - slot, m.tick, m.frames);
        }
      }
      while (peer.tickDue) {
        const pair = peer.takeTick();
        if (!pair) break;
        assert.equal(pair.aiFallback, false);
        record(slot, pair.p1, pair.p2);
      }
      if (!i) assert.equal(peer.simTick, 1);
      if (i === 450) {
        const runs = peer.exportRuns();
        assert.ok(validPvpRuns(runs) && runs.length < i);
        assert.ok(viewer.loadRuns(slot, runs));
      }
    }
    if (i >= 450) viewer.advance(dt);
  }
  for (const peer of peers) {
    for (let i = 0; i < 3; i++) {
      const pair = peer.takeTick();
      record(peer.localSlot, pair.p1, pair.p2);
    }
  }
  for (let i = 0; i < 30; i++) viewer.advance(dt, true);
  for (const path of paths) assert.deepEqual(path, expected);
  assert.equal(viewer.loadRuns(0, [259]), false);
});

test("disconnect drains pending inputs before AI takes over either slot", () => {
  for (const localSlot of [0, 1]) {
    const link = createCoopLockstep({ localSlot, delay: 0 });
    link.pushLocal({ x: 1 });
    link.pushLocal({ x: -1 });
    assert.equal(link.takeTick(), null);
    assert.equal(link.receiveRemote(0, [3]), false);
    link.receiveRemote(0, [8]);
    link.receiveRemote(2, [8]);
    link.markRemoteLeft();
    assert.equal(link.takeTick().aiFallback, false);
    const pair = link.takeTick();
    assert.ok(pair.aiFallback);
    assert.deepEqual([pair.p1, pair.p2][localSlot], decodeInput(1));
    assert.equal([pair.p1, pair.p2][1 - localSlot], null);
    link.pushLocal({ x: 1 });
    assert.equal(link.takeTick(pair).aiFallback, true);
    const next = createCoopLockstep({ localSlot });
    next.pushLocal({});
    assert.equal(next.takeTick(pair), pair);
    assert.deepEqual([pair.p1, pair.p2], [decodeInput(0), decodeInput(0)]);
  }
});

function display(options = {}) {
  const views = [], scissors = [], passes = [], tests = [], clears = [];
  const color = new Color("#123456");
  const renderer = {
    setViewport(...args) { views.push(args); },
    setScissor(...args) { scissors.push(args); },
    setScissorTest(on) { tests.push(on); },
    getClearColor(target) { return target.copy(color); },
    getClearAlpha() { return this.alpha; }, alpha: .4,
    setClearColor(c, a) { color.set(c); this.alpha = a; },
    clear() { clears.push(color.getHexString()); },
    render(scene, camera) { passes.push("render" + camera.slot); },
  };
  const cameras = [0, 1].map(slot => ({ slot, changes: 0, updateProjectionMatrix() { this.changes++; } }));
  const draw = createSplitScreen({
    renderer, scene: {}, camera1: cameras[0], camera2: cameras[1],
    onBeforePass: n => passes.push("before" + n), postPass: n => passes.push("after" + n), ...options,
  });
  return { draw, views, scissors, passes, tests, clears, renderer, color, cameras };
}

test("split-screen partitions odd sizes, restores the clear color and switches to either camera", () => {
  const { draw, views, scissors, passes, tests, clears, renderer, color, cameras } = display();
  draw.resize(1001, 600, 1);
  draw();
  assert.deepEqual(views, [[0, 0, 498, 600], [502, 0, 499, 600], [0, 0, 1001, 600]]);
  assert.deepEqual(scissors, [views[0], views[1], [498, 0, 4, 600], views[2]]);
  assert.deepEqual(cameras.map(c => c.aspect), [498 / 600, 499 / 600]);
  assert.deepEqual(passes, ["before0", "render0", "after0", "before1", "render1", "after1"]);
  assert.deepEqual(tests, [true, false]);
  assert.deepEqual(clears, ["111624"]);
  assert.equal(color.getHexString(), "123456");
  assert.equal(renderer.alpha, .4);
  draw.resize(600, 1000, 2);
  draw();
  assert.deepEqual(views.slice(-3), [[0, 502, 600, 498], [0, 0, 600, 498], [0, 0, 600, 1000]]);
  assert.deepEqual(cameras.map(c => c.aspect), [600 / 498, 600 / 498]);
  for (const slot of [1, 0]) {
    draw.setSplit(false, slot);
    draw();
    assert.deepEqual(views.at(-1), [0, 0, 600, 1000]);
    assert.equal(passes.at(-2), "render" + slot);
    assert.equal(cameras[slot].aspect, .6);
    assert.equal(tests.at(-1), false);
  }
  draw.setSplit(true);
  draw();
  assert.equal(cameras[0].aspect, 600 / 498);
  assert.ok(cameras.every(c => c.changes >= 4));
  draw.dispose();
  assert.deepEqual(views.at(-1), [0, 0, 600, 1000]);
  assert.deepEqual(scissors.at(-1), views.at(-1));
  assert.equal(tests.at(-1), false);
  assert.equal(cameras[0].aspect, .6);
});

test("fixed dividers, fractional DPR, pixel budgets and cleanup on render failure", () => {
  for (const orientation of ["horizontal", "vertical"]) {
    const { draw, views } = display({ orientation, dividerPx: 0 });
    draw.resize(801, 801, 1.25);
    draw();
    const axis = orientation === "vertical" ? 2 : 3;
    assert.equal(Math.round(views[0][axis] * 1.25) + Math.round(views[1][axis] * 1.25), 1001);
    draw.resize(3840, 2160, 1);
    const split = draw.pixelRatio(1, 1);
    assert.ok(split ** 2 * 3840 * 2160 <= 2_000_001);
    assert.equal(draw.pixelRatio(.8, .5), split * .4);
    draw.setSplit(false);
    assert.ok(draw.pixelRatio(1, 1) > split);
  }
  const { draw, tests, views } = display({ postPass() { throw new Error("post processing"); } });
  draw.resize(900, 700);
  assert.throws(draw, /post processing/);
  assert.equal(tests.at(-1), false);
  assert.deepEqual(views.at(-1), [0, 0, 900, 700]);
});

function replace(t, name, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name]);
}

function room(t) {
  class Socket {
    readyState = 1;
    out = [];
    send(raw) { this.out.push(JSON.parse(raw)); }
    close() { this.readyState = 3; }
    serializeAttachment(state) { this.state = structuredClone(state); }
    deserializeAttachment() { return structuredClone(this.state); }
  }
  replace(t, "WebSocketPair", class { 0 = new Socket(); 1 = new Socket(); });
  replace(t, "Response", class { constructor(body, init) { Object.assign(this, init); } });
  const sockets = [];
  const match = new Match({
    storage: { async setAlarm() {} }, getWebSockets: () => sockets, acceptWebSocket: socket => sockets.push(socket),
  });
  collection.push(fixture);
  t.after(() => collection.splice(collection.indexOf(fixture), 1));
  return { match, sockets, send: (s, m) => match.receive(s, JSON.stringify(m)) };
}

for (const subMode of ["coop", "versus"]) test("catalog lockstep room relays validated " + subMode + " picks, inputs, sync and finish", async t => {
  const { match, sockets, send } = room(t);
  const join = () => match.join(fixture.id, "standard");
  await join();
  const [one] = sockets;
  send(one, { type: "practice", enabled: true });
  send(one, { type: "start" });
  assert.equal(one.state.start, 0);
  send(one, { type: "pick", character: "oak", stage: "river", subMode });
  await join();
  assert.equal((await join()).status, 409);
  const two = sockets[1];
  send(two, { type: "pick", character: "fern", stage: "grove", subMode: subMode === "coop" ? "versus" : "coop" });
  send(one, { type: "pick", character: "invalid", stage: "invalid", subMode: "invalid" });
  assert.deepEqual(two.out.at(-1).picks, { 1: "oak", 2: "fern" });
  send(two, { type: "start" });
  assert.equal(two.state.start, 0);
  send(one, { type: "start" });
  const start = one.out.at(-1);
  assert.deepEqual(start, two.out.at(-1));
  assert.deepEqual([start.pvp, start.picks, start.stage, start.subMode], [true, ["oak", "fern"], "river", subMode]);
  one.state.start = two.state.start = Date.now() - 200;
  await match.watch(fixture.id, "standard");
  const viewer = sockets[2];
  const watchStart = viewer.out.find(m => m.type === "start");
  assert.deepEqual(watchStart.picks, start.picks);
  assert.equal(watchStart.subMode, subMode);
  assert.equal(watchStart.stage, "river");
  for (const s of sockets) s.out.length = 0;
  const packet = { type: "pvp", tick: 3, frames: [8, 1] };
  send(viewer, packet);
  send(one, { ...packet, frames: [3] });
  send(one, { ...packet, tick: 6 });
  send(one, packet);
  send(one, packet);
  send(one, { ...packet, tick: 6 });
  assert.deepEqual(two.out, [{ ...packet, number: 1 }]);
  assert.deepEqual(two.out, viewer.out);
  assert.deepEqual(one.out, []);
  send(two, { type: "pvpSync", runs: [259] });
  send(two, { type: "pvpSync", runs: [768, 257] });
  send(two, { type: "pvpSync", runs: [512] });
  assert.equal(viewer.out.length, 2);
  assert.deepEqual(parse(JSON.stringify(viewer.out.at(-1))), { type: "pvpSync", number: 2, runs: [768, 257] });
  assert.deepEqual(one.out, []);
  send(two, { type: "pvpFinish", score: -1 });
  if (subMode === "versus") send(two, { type: "pvpFinish", score: 12 });
  assert.equal(two.state.finished, false);
  const result = { score: 120, ...(subMode === "versus" ? { winner: 2 } : {}) };
  send(two, { type: "pvpFinish", ...result });
  send(two, { type: "pvpFinish", ...result });
  assert.deepEqual(one.out, [{ type: "finish", number: 2, ...result }]);
  assert.deepEqual(viewer.out.at(-1), one.out[0]);
  one.close();
  await match.watch(fixture.id, "standard");
  assert.deepEqual(sockets[3].out.find(m => m.type === "start").picks, start.picks);
});

test("two pads, split keys, hotplug and one-pad handoff use matching rumble seats", t => {
  const played = [], pads = [0, 1].map(i => ({
    axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0 })),
    vibrationActuator: { playEffect() { played.push(i); } },
  }));
  const win = new EventTarget();
  win.navigator = { getGamepads: () => pads };
  replace(t, "window", win);
  replace(t, "navigator", win.navigator);
  const ctl = new AbortController();
  t.after(() => ctl.abort());
  let changes = 0, pauses = 0;
  const input = controls({
    pad: new EventTarget(), playing: () => true, overlay: () => false, signal: ctl.signal,
    triggers: padTriggers(fixture), pause: () => pauses++, onPads: () => changes++,
  });
  const key = (code, type = "keydown") => win.dispatchEvent(Object.assign(new Event(type), { code }));
  const sample = () => [input.sample(), input.sampleP2()];
  input.setSplit2p(true);
  sample();
  pads[0].axes[0] = -1;
  pads[1].axes[0] = 1;
  pads[0].buttons[7].value = pads[1].buttons[6].value = 1;
  assert.deepEqual(sample().map(s => [s.x, s.y]), [[-1, 1], [1, -1]]);
  key("KeyF");
  key("KeyM");
  assert.deepEqual(sample().map(s => [s.pressed, s.altPressed]), [[true, false], [false, true]]);
  assert.deepEqual(sample().map(s => [s.pressed, s.altPressed]), [[false, false], [false, false]]);
  for (const slot of [0, 1]) rumblePad(input.padIndex(slot), .2, .3, 50);
  assert.deepEqual(played, [0, 1]);
  pads.pop();
  win.dispatchEvent(new Event("gamepaddisconnected"));
  key("KeyD");
  assert.deepEqual([input.padIndex(0), input.padIndex(1)], [-1, 0]);
  assert.deepEqual(sample().map(s => s.x), [1, -1]);
  pads.pop();
  win.dispatchEvent(new Event("gamepaddisconnected"));
  key("ArrowLeft");
  key("KeyW");
  key("ArrowDown");
  assert.deepEqual(sample().map(s => [s.x, s.y, s.action, s.alt]), [[1, 1, true, false], [-1, -1, false, true]]);
  win.dispatchEvent(new Event("gamepadconnected"));
  assert.ok(changes >= 3);
  assert.equal(pauses, 1);
  input.setSplit2p(false);
  assert.deepEqual(input.sample(), decodeInput(0));
  key("ArrowRight");
  assert.equal(input.sample().x, 1);
});

test("a viewer joining after disconnect receives both full histories across RLE packet boundaries", async t => {
  const { match, sockets, send } = room(t);
  await match.join(fixture.id, "standard");
  await match.join(fixture.id, "standard");
  const [one, two] = sockets;
  send(one, { type: "start" });
  one.state.start = two.state.start = Date.now() - 60_000;
  const link = createCoopLockstep({ send: m => { if (m.type === "pvpSync") send(one, m); } });
  const expected = [];
  for (let i = 0; i < 2540; i++) {
    link.pushLocal({ x: i % 2 ? 1 : -1 });
    if (i < 2450) link.receiveRemote(i + 3, [i % 2 ? 4 : 8]);
    if (i === 2450) { two.close(); link.markRemoteLeft(); }
    const pair = link.takeTick();
    expected.push([pair.p1, pair.p2]);
  }
  await match.watch(fixture.id, "standard");
  link.sync();
  const chunks = sockets[2].out.filter(m => m.type === "pvpSync");
  assert.deepEqual(chunks.map(m => m.number), [2, 2, 1, 1]);
  assert.equal(one.state.sync, false);
  const replay = [];
  const viewer = createPvpSpectator({ update(dt, a, b) { replay.push([a, b]); } });
  viewer.markLeft(1);
  for (const msg of chunks) {
    assert.ok(parse(JSON.stringify(msg)));
    assert.ok(viewer.loadRuns(msg.number - 1, msg.runs, msg.tick));
    viewer.advance(dt);
  }
  for (let i = 0; i < 24; i++) viewer.advance(dt, true);
  assert.deepEqual(replay.slice(0, expected.length), expected);
});

test("both metadata dialects produce the same launch options", () => {
  for (const [camera, alias] of [["shared","same-screen"],["split","split-screen"],["dynamic","dynamic-split"]]) {
    const canonical = coopConfig({ coop: { ...fixture.coop, camera } });
    const alternate = coopConfig({ coop: { ...fixture.coop, kind: "coop-versus", supportsVersus: false, camera: alias } });
    assert.deepEqual(alternate, canonical);
    const rumble = () => {};
    const options = coopOptions(alternate, { stage: "river", character: "ash", partner: "oak", rumble });
    assert.deepEqual([options.stageId, options.stage, options.subMode, options.rumble], ["river", "river", "coop", rumble]);
    assert.equal(coopOptions(alternate, { subMode: "versus" }).subMode, "versus");
  }
  assert.equal(coopOptions(coopConfig({ coop: { kind: "versus" } }), { subMode: "coop" }).subMode, "versus");
});

const wave = collection.filter(g => ["bentokitchen", "turbokart", "pawsfury"].includes(g.id));
async function launch(t, game, options, finish = () => {}) {
  const { createGame } = await import("../src/games/" + game.id + "/index.js");
  const scene = new Scene(), camera = new PerspectiveCamera(56, 16 / 9);
  let compiled = 0, draw;
  const renderer = { compile(world, view) { assert.equal(world,scene); assert.equal(view,camera); compiled++; } };
  const stage = { scene, camera, renderer, setDraw(fn) { draw = fn; } };
  const instance = createGame({ ...stage, stage, options, seed: 721, finish });
  t.after(() => instance.dispose());
  assert.equal(compiled, 1);
  if (game.id === "turbokart") assert.equal(typeof draw, "function");
  instance.reset();
  return { instance, scene };
}

for (const game of wave) {
  const coop = coopConfig(game);
  const picks = { stage: coop.stages[2].id, character: coop.characters[2].id, partner: coop.characters[3].id };
  test(game.id + " plays locally from both pads and split keys and renders between ticks", async t => {
    const { instance, scene } = await launch(t, game, coopOptions(coop, { ...picks, coopMode: "local2p" }));
    const win = new EventTarget(), controller = new AbortController();
    const pads = [-1, 1].map(x => ({ axes: [x, 0], buttons: Array.from({ length: 16 }, () => ({ value: 0 })) }));
    replace(t, "window", win);
    replace(t, "navigator", { getGamepads: () => pads });
    const input = controls({ pad: new EventTarget(), playing: () => true, overlay: () => false,
      signal: controller.signal, triggers: padTriggers(game) });
    t.after(() => controller.abort());
    input.setSplit2p(true);
    const one = input.sample(), two = input.sampleP2();
    assert.deepEqual([one.x, two.x], [-1, 1]);
    assert.notEqual(one, two);
    for (let i = 0; i < 25; i++) instance.update(dt, input.sample(), input.sampleP2());
    const state = instance.inspect();
    assert.equal(state.stageId ?? state.arena, picks.stage);
    const actors = state.chefs ?? state.players ?? state.karts;
    assert.ok(actors[0].x < 0 && actors[1].x > 0);
    let body;
    scene.traverse(o => {
      if (o.isSkinnedMesh) body ??= o.parent;
      if (game.id === "turbokart" && o.name === "body") body ??= o.parent.parent;
    });
    const positions = [0, .5, 1].map(alpha => {
      instance.render(dt / 2, "play", alpha);
      return body.position.clone();
    });
    assert.ok(positions[0].distanceTo(positions[2]) > .001);
    assert.ok(positions[1].distanceTo(positions[0].lerp(positions[2], .5)) < .001);
    assert.deepEqual(instance.inspect(), state);
    for (const code of ["KeyW", "KeyF", "KeyG", "ArrowDown", "KeyN", "KeyM"])
      win.dispatchEvent(Object.assign(new Event("keydown"), { code }));
    assert.equal(input.sample(),one);
    assert.equal(input.sampleP2(),two);
    assert.deepEqual([one.y, two.y, one.pressed, one.altPressed, two.pressed, two.altPressed], [1,-1,true,true,true,true]);
    instance.update(dt, one, two);
    assert.equal(input.sample().pressed, false);
    assert.equal(input.sampleP2().altPressed, false);
  });

  test(game.id + " verifies non-default solo picks and rejects forged IDs", async t => {
    const options = coopOptions(coop, { ...picks, subMode: coop.modes.at(-1) });
    const log = createReplay(game.id, "expert", options);
    let result;
    const { instance: live } = await launch(t, game, { ...options, difficulty: log.difficulty }, end => { result = end; });
    for (let i = 0; i < 250; i++) live.update(dt, record(log, { x: 1, y: 1, action: i % 5 === 0, pressed: i % 5 === 0 }));
    assert.equal(checkReplay(log, { finished: false })?.score, live.status().score);
    assert.equal(live.inspect().arena ?? live.inspect().stageId, picks.stage);
    while (!result && log.ticks < 14400) live.update(dt, record(log, { y: 1 }));
    assert.ok(result);
    assert.equal(checkReplay(log)?.score, result.score);
    for (const field of ["stageId","subMode","character","partner"])
      assert.equal(read({ ...log, picks: { ...log.picks, [field]: "unknown" } }), null);
  });

  for (const subMode of coop.modes) test(game.id + " " + subMode + " follows the Worker start and two ordered WebSocket streams", async t => {
    const { match, sockets, send } = room(t);
    let now = 50000;
    t.mock.method(Date, "now", () => now);
    for (let i = 0; i < 2; i++) assert.equal((await match.join(game.id, "standard")).status, 101);
    const [one,two] = sockets;
    send(one, { type: "pick", stage: picks.stage, subMode, character: picks.character });
    send(two, { type: "pick", character: picks.partner, stage: coop.stages[0].id, subMode: "versus" });
    send(one, { type: "pick", stage: "bad", subMode: "bad", character: "bad" });
    send(one, { type: "start" });
    const start = one.out.at(-1);
    assert.deepEqual(start, two.out.at(-1));
    assert.deepEqual([start.picks,start.stage,start.subMode,start.start], [[picks.character,picks.partner],picks.stage,subMode,53000]);
    const links = sockets.map((socket, localSlot) => createCoopLockstep({ localSlot, send: m => send(socket, m) }));
    const clients = [];
    for (const link of links) {
      const options = coopOptions(coop, { coopMode: "online2p", localSlot: link.localSlot, stage: start.stage,
        subMode: start.subMode, character: start.picks[0], partner: start.picks[1] });
      clients.push((await launch(t, game, options)).instance);
    }
    for (const socket of sockets) socket.out.length = 0;
    const packet = { defer: true };
    for (let tick = 0; tick < 600; tick++) {
      now = start.start + Math.floor(tick * 1000 / 60);
      for (const link of links) {
        link.pushLocal({ x: (tick % 100 < 50 ? 1 : -1) * (link.localSlot ? -1 : 1), y: 1,
          pressed: tick % 17 === 0, altPressed: tick % 83 === 0 }, packet);
        link.flushIfReady();
      }
      for (const [i, link] of links.entries()) {
        if (tick % (i + 4) === 0 || tick === 599) {
          for (const msg of sockets[i].out.splice(0)) {
            assert.equal(msg.number, 2 - i);
            assert.ok(link.receiveRemote(msg.tick, msg.frames));
          }
        }
        while (link.tickDue) {
          const pair = link.takeTick();
          if (!pair) break;
          assert.equal(pair.aiFallback, false);
          clients[i].update(dt, pair.p1, pair.p2);
        }
        if (tick % (i ? 11 : 19) === 0) clients[i].render(dt / 2, "play", .5);
      }
    }
    assert.equal(links[0].simTick, 600);
    assert.equal(links[1].simTick, 600);
    assert.deepEqual(clients[0].inspect(), clients[1].inspect());
    const left = subMode === "coop" ? 0 : 1;
    sockets[left].close();
    match.roster();
    const live = 1 - left, active = links[live];
    assert.deepEqual(sockets[live].out.at(-1).players, [live + 1]);
    active.markRemoteLeft();
    for (let i = 0; i < 60; i++) {
      active.pushLocal({ y: 1 });
      const pair = active.takeTick();
      if (i >= 3) assert.equal(left ? pair.p2 : pair.p1, null);
      clients[live].update(dt, pair.p1, pair.p2);
    }
    assert.equal(active.simTick, 660);
  });
}

test("120 Hz cadence survives missed frames without alternating resolution targets", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/scene.js", import.meta.url), "utf8");
  const plain = source.replace(/^import .* from .*;$/gm, "").replace(/import\.meta\.glob\([^)]*\)/, "{}");
  const { resolutionScale } = await import("data:text/javascript," + encodeURIComponent(plain));
  const sample = resolutionScale(false);
  function run(n, cadence) {
    const changes = [];
    for (let i = 0; i < n; i++) {
      const next = sample(cadence(i));
      if (next) changes.push(next);
    }
    return changes;
  }
  assert.deepEqual(run(160, () => 1 / 120), []);
  const drops = run(250, i => i % 6 ? 1 / 60 : 1 / 120);
  assert.ok(drops.length >= 2 && drops.every((s, i) => !i || drops[i - 1] > s));
  const recovery = run(6000, () => 1 / 120);
  assert.equal(recovery.at(-1), 1);
  assert.ok(recovery.every((s, i) => !i || recovery[i - 1] < s));
});

test("Mosslight always pairs Pip with Lumi, including a late join and a seat swap", async t => {
  const coop = coopConfig(collection.find(g => g.id === "mosslight"));
  assert.equal(coopOptions(coop, { character: "lumi", partner: "lumi" }).partner, "pip");
  const { match, sockets, send } = room(t);
  await match.join("mosslight", "standard");
  send(sockets[0], { type: "pick", character: "lumi" });
  await match.join("mosslight", "standard");
  assert.deepEqual(sockets[0].out.at(-1).picks, { 1: "lumi", 2: "pip" });
  send(sockets[1], { type: "pick", character: "lumi" });
  send(sockets[0], { type: "start" });
  assert.deepEqual(sockets[1].out.at(-1).picks, ["pip", "lumi"]);
});
