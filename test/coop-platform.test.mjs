import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stageQuality, touchDevice, isPhoneApp } from "../src/settings.js";
import { Color, Scene, PerspectiveCamera } from "three";
import { createReplay, read, record } from "../src/replay.js";
import { checkReplay } from "../src/verify-run.js";
import { collection } from "../src/catalog.js";
import { coopConfig, coopOptions } from "../src/coop.js";
import { picker } from "../src/coop-picker.js";
import { syncLabel, createCoopLockstep, createPvpSpectator, encodeInput, decodeInput, validPvpRuns } from "../src/coop-net.js";
import { createDuelLockstep } from "../src/games/ironveil/pvp.js";
import { createSplitScreen } from "../src/split-screen.js";
import { controls, digital, liveMoves } from "../src/controls.js";
import { padTriggers, rumblePad, padNotice, shapeStick, setRumbleEnabled, createPadMenu } from "../src/gamepad.js";
import { parse } from "../src/watch-playback.js";
import { Match } from "../worker/match.js";
import { makeRoomCode, roomCode, bindJoinForm } from "../src/coop-code.js";
import { codeRequest, issueCode, resolveCode } from "../worker/coop-code.js";
import { connect, findRoom } from "../src/online.js";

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
  const busy = resolutionScale(false), normal = resolutionScale(false);
  let busyScale = 1;
  for (let i = 0; i < 250; i++) {
    busyScale = busy(i % 6 ? 1 / 60 : 1 / 120) ?? busyScale;
    assert.equal(normal(i % 30 ? 1 / 60 : 1 / 120), undefined);
  }
  assert.ok(busyScale < 1, "detect a busy 120 Hz display even without a fast warmup");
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

test("short codes are unambiguous and only resolve a live reservation without replacing a collision", async () => {
  for (let i = 0; i < 100; i++) {
    const code = makeRoomCode();
    assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
    assert.equal(roomCode(code.toLowerCase()), code);
  }
  for (const bad of ["ABC", "ABCDEFF", "ABC123", "IJK234", "ab0-234", "abL234", "abcO23", "ab#234", null, ["ABC234"]])
    assert.equal(roomCode(bad), null);
  assert.equal(roomCode(" abc-234 "), "ABC234");
  assert.equal(roomCode("abc 234"), "ABC234");
  const db = new Map();
  let alarm;
  const storage = { get: k => db.get(k), put: (k,v) => db.set(k,v), setAlarm: time => { alarm = time; } };
  const env = { ARCADE: { idFromName: name => name, get: name => {
    assert.match(name, /^code:[A-HJKMNP-Z2-9]{6}$/);
    return { fetch: (url, init) => codeRequest(storage, new Request(url, init)) };
  } } };
  const invite = { token: "f".repeat(32), game: "pawsfury", difficulty: "expert", expires: Date.now() + 60000 };
  assert.equal(await resolveCode(env, "ABC234"), null);
  const code = await issueCode(env, invite);
  assert.equal(alarm, invite.expires);
  assert.equal(await issueCode(env, { ...invite, token: "e".repeat(32) }), undefined);
  assert.deepEqual(await resolveCode(env, code.toLowerCase()), invite);
  db.get("invite").expires = Date.now() - 1;
  assert.equal(await resolveCode(env, code), null);
});

test("joining by code normalizes the form, keeps the host course, and cannot create an empty room", async t => {
  const base = "https://arcade.botbento.com", token = "a".repeat(32);
  const game = collection.find(g => g.id === "pawsfury"), difficulty = "expert";
  const online = connect({game,difficulty}, null, base);
  let calls = 0, joined;
  replace(t, "fetch", async (url, opts) => {
    calls++;
    assert.equal(url, base + "/v1/code");
    assert.deepEqual(JSON.parse(opts.body), {code:"ABC234"});
    return Response.json({game:game.id, difficulty, token});
  });
  const input = { value: "BAD", focus() {} }, button = {}, small = {};
  const form = { isConnected:true, querySelector: key => ({input,button,small})[key] };
  bindJoinForm(form, online.findRoom, value => { joined = value; });
  const submit = () => form.onsubmit({preventDefault() {}});
  await submit();
  assert.equal(calls, 0);
  assert.match(small.textContent, /six/);
  input.value = "abc-234";
  await Promise.all([submit(), submit()]);
  assert.equal(calls, 1);
  assert.equal(joined.href, "./?game=pawsfury&level=expert#join=" + token);
  replace(t, "WebSocket", class { constructor(url) { this.url = url; } });
  const path = "wss://arcade.botbento.com/v1/race/pawsfury/expert/" + token;
  assert.equal(online.socket(token).url, path);
  assert.equal(online.socket(token, {createCode:true}).url, path + "?code=create");
  assert.equal(online.socket(joined.token, {joinOnly:true}).url, path + "?join=1");
  replace(t, "fetch", async () => new Response(null, {status:404}));
  await assert.rejects(findRoom(base, "ABC234"), /not found/);
  const { match, sockets } = room(t);
  const join = () => match.join(game.id,difficulty,{joinOnly:true});
  assert.equal((await join()).status, 404);
  await match.join(game.id,difficulty,{issueCode: async () => "ABC234"});
  assert.equal(sockets[0].out[0].code, "ABC234");
  assert.equal((await join()).status, 101);
  assert.equal(sockets[1].out[0].code, undefined);
  assert.equal((await join()).status, 409);
});

test("room RTT is a private, rate-limited echo and the pill reports stalls", async t => {
  assert.equal(syncLabel(23.7,false), "Synced · 24 ms");
  assert.equal(syncLabel(null,false), "Synced");
  assert.equal(syncLabel(8,true), "Waiting for partner…");
  const {match,sockets,send} = room(t);
  for (let i=0;i<2;i++) await match.join("ironveil","standard");
  const [one,two] = sockets;
  send(one,{type:"start"});
  one.out.length = two.out.length = 0;
  for (const at of [-1, "42", 4.5, 42, 43]) send(one,{type:"ping",at});
  assert.deepEqual(one.out,[{type:"pong",at:42}]);
  assert.deepEqual(two.out,[]);
});

for (const game of collection.filter(g => g.coop?.onlineLockstep)) {
  test(game.id + " keeps two ordered input histories and a viewer in the same room across rematches", async t => {
    const { match, sockets, send } = room(t);
    const coop = coopConfig(game);
    let now = Date.now();
    t.mock.method(Date, "now", () => now);
    for (let i=0;i<2;i++) await match.join(game.id,"standard");
    await match.watch(game.id,"standard");
    const [one,two,viewer] = sockets;
    send(one,{type:"start"});
    const first = one.out.at(-1);
    for (let round=0;round<2;round++) {
      const begin = one.out.at(-1);
      assert.deepEqual(begin,two.out.at(-1));
      assert.deepEqual(begin,viewer.out.at(-1));
      assert.deepEqual(begin.picks,first.picks);
      assert.equal(begin.subMode,first.subMode);
      assert.equal(begin.stage,coop.stages[round].id);
      const peers = [one,two].map((s,localSlot) => createCoopLockstep({localSlot,send: m => send(s,m)}));
      const histories = [[],[],[]];
      const pack = (a,b) => encodeInput(a) | encodeInput(b) << 8;
      const playback = createPvpSpectator({update(dt,a,b){histories[2].push(pack(a,b));}});
      for (const s of [one, two]) {
        assert.equal(s.state.finished, false);
        assert.equal(s.state.score, null);
        assert.equal(s.state.progress, 0);
        assert.equal(s.state.pvpTick, 0);
      }
      now = begin.start + 1500;
      for (const s of sockets) s.out.length = 0;
      for (let i=0;i<60;i++) {
        peers[0].pushLocal({x:round?-1:1, pressed:i%7===0});
        peers[1].pushLocal({y:i%3?1:-1});
        for (const [slot,s] of sockets.entries()) {
          for (const msg of s.out.splice(0)) {
            assert.equal(msg.type,"pvp");
            if (slot===2) playback.push(msg.number-1,msg.tick,msg.frames);
            else peers[slot].receiveRemote(msg.tick,msg.frames);
          }
        }
        for (const peer of peers) {
          const pair = peer.takeTick();
          assert.ok(pair && !pair.aiFallback);
          histories[peer.localSlot].push(pack(pair.p1,pair.p2));
        }
        playback.advance(dt);
      }
      for (let i=0; i<60 && playback.tick<60; i++) playback.advance(dt,true);
      assert.deepEqual(histories[0], histories[1]);
      assert.deepEqual(histories[0], histories[2]);
      assert.equal(histories[0][3]&3,round?1:2);
      const finish = { type:"pvpFinish", score:42, winner:coop.subMode==="versus"?1:undefined };
      const request = { type:"rematch", start:one.state.start, stage:coop.stages[1].id };
      send(one,{type:"tick",score:42,progress:999});
      send(one,finish);
      send(one,request);
      assert.equal(one.state.finished,true);
      send(two,finish);
      send(two,request);
      send(viewer,request);
      send(one,{...request,stage:"forged"});
      send(one,{...request,start:0});
      assert.equal(one.state.finished,true);
      send(one,round ? {type:"rematch",start:request.start} : request);
      assert.equal(one.out.at(-1).rematch,true);
      assert.equal(one.out.at(-1).stage,coop.stages[1].id);
      assert.equal(one.state.finished,false);
      assert.equal(one.state.pvpCount,0);
      assert.equal(two.state.sync,false);
      send(one,finish); // A duplicate finish during countdown must not end the new round.
      assert.equal(one.state.finished,false);
      send(one,request);
      assert.equal(one.out.filter(m=>m.type==="start").length,1);
    }
  });
}

test("physical controller events report compact seat numbers and tap only the newly connected motor", t => {
  const pads = [null, null, null, null], notices = [], taps = [];
  const win = new EventTarget(), ctl = new AbortController();
  t.after(()=>ctl.abort());
  win.navigator = {getGamepads:()=>pads};
  replace(t,"window",win);
  replace(t,"navigator",win.navigator);
  replace(t,"performance",{ now:()=>1000000 });
  controls({pad:new EventTarget(),signal:ctl.signal,playing:()=>false,overlay:()=>false,
    onPads:e=>padNotice(e,text=>notices.push(text))});
  const attach = (index,id) => {
    const gamepad = pads[index] = {index,id,axes:[0,0],buttons:[{},{},{},{}],
      vibrationActuator:{playEffect:(type,params)=>taps.push({index,type,...params})}};
    win.dispatchEvent(Object.assign(new Event("gamepadconnected"),{gamepad}));
    return () => {
      pads[index] = null;
      gamepad.connected = false;
      win.dispatchEvent(Object.assign(new Event("gamepaddisconnected"),{gamepad}));
    };
  };
  const unplug = attach(1,"Xbox");
  attach(2,"DualSense");
  attach(3,"Nintendo Switch");
  unplug();
  assert.deepEqual(notices,["P1 Xbox controller connected","P2 PlayStation controller connected","P1 Xbox controller disconnected"]);
  assert.deepEqual(taps,[1,2].map(index=>({index,type:"dual-rumble",startDelay:0,duration:90,strongMagnitude:.15,weakMagnitude:.35})));
});

test("floating stick keeps its origin and captures independent action, alt and throttle pointers", t => {
  const win = new EventTarget(), pad = new EventTarget(), ctl = new AbortController();
  const taps = [], captured = [];
  replace(t, "window", win);
  replace(t, "navigator", { vibrate: ms => taps.push(ms) });
  t.after(() => { ctl.abort(); setRumbleEnabled(true); });
  const input = controls({ pad, playing: () => true, overlay: () => false, signal: ctl.signal });
  const keys = Object.fromEntries(["stick", "action", "alt", "up"].map(id => [id, {
    id, dataset: { input:id }, setPointerCapture: n => captured.push(n),
    style: { setProperty() {}, removeProperty() {} }, firstElementChild: { style: {} },
    getBoundingClientRect: () => ({ left:0, top:0, width:132, height:132 }),
  }]));
  const send = (type, pointerId, name, x = 0, y = 0) => {
    pad.closest = () => keys[name];
    pad.dispatchEvent(Object.assign(new Event(type), {
      button:0, pointerType:"touch", pointerId, clientX:45+x, clientY:80-y,
    }));
  };
  send("pointerdown", 8, "stick");
  assert.equal(input.device(), "touch");
  assert.deepEqual(input.sample(), decodeInput(0));
  send("pointermove", 8, null, 3, 3);
  assert.equal(input.sample().x, 0);
  for (const distance of [12, 17, 23, 32, 44, 125]) {
    send("pointermove", 8, null, distance * .6, -distance * .8);
    const {x,y} = input.sample(), expected = shapeStick(distance * .6 / 44, -distance * .8 / 44, {});
    assert.ok(Math.abs(x-expected.x)<1e-10 && Math.abs(y-expected.y)<1e-10);
    assert.ok(Math.hypot(x,y)<=1.000001);
  }
  send("pointerdown", 9, "stick");
  send("pointermove", 9, null, -42);
  send("pointerup", 9);
  send("pointerdown", 10, "action");
  send("pointerdown", 11, "alt");
  setRumbleEnabled(false);
  send("pointerdown", 12, "up");
  assert.deepEqual(captured, [8,10,11,12]);
  assert.deepEqual(taps, [8,8]);
  assert.deepEqual(input.sample(), { x:.6, y:1, action:true, alt:true, pressed:true, altPressed:true });
  send("pointerdown", 13, "action");
  send("pointercancel", 10);
  send("lostpointercapture", 11);
  send("pointerup", 12);
  assert.deepEqual(input.sample(), { x:.6, y:-.8, action:true, alt:false, pressed:false, altPressed:false });
  assert.ok("held" in keys.action.dataset);
  send("pointerup", 13);
  send("pointermove", 8, null, -22);
  assert.ok(input.sample().x<0);
  send("lostpointercapture", 8);
  assert.deepEqual(input.sample(), decodeInput(0));
  assert.equal(keys.stick.firstElementChild.style.transform, "");
  send("pointerdown", 14, "alt");
  send("pointerup", 14);
  assert.equal(input.sample().altPressed, true);
  assert.equal(input.sample().alt, false);
  send("pointerdown", 15, "stick");
  send("pointermove", 15, null, 42);
  win.dispatchEvent(new Event("blur"));
  assert.deepEqual(input.sample(), decodeInput(0));
  for (const key of Object.values(keys)) assert.ok(!("held" in key.dataset));
});

test("live input maps each seat before digital replay and lockstep conversion", () => {
  const raw = [decodeInput(0), decodeInput(0)];
  const sample = slot => Object.assign(raw[slot], { x:.25, y:0 });
  const input = { sample:()=>sample(0), sampleP2:()=>sample(1), device:()=>"touch" };
  const move = liveMoves("turbokart", input), log = createReplay("turbokart");
  const throttle = Object.freeze({ x:.25, y:.75 });
  const game = { mapInput(value, device, slot) {
    assert.equal(device,"touch");
    assert.equal(value,raw[slot]);
    assert.equal(value.x,.25);
    if (slot === 0) return throttle;
    value.y=-.6;
  }};
  let x=0, y=0;
  for (let i=0;i<60;i++) {
    const one = record(log,move(game)), two = move(game,1);
    assert.equal(one,raw[0]);
    assert.equal(two,raw[1]);
    assert.deepEqual(one,decodeInput(encodeInput(one)));
    assert.equal(one.x,two.x);
    assert.equal(two.y,-1);
    x+=one.x; y+=one.y;
  }
  assert.deepEqual([x,y], [15,45]);
  assert.ok(read(log,"turbokart","standard"));
  assert.equal(move({}).y,0);
});

test("co-op sticks spread both signs on both axes over exact digital ticks", () => {
  for (const id of ["mosslight","starlight","bentokitchen","pawsfury"]) {
    for (const sign of [-1,1]) {
      const convert=digital(id);
      let x=0,y=0;
      for(let i=0;i<100;i++) {
        const tick=convert({ ...decodeInput(0), x:sign*.24, y:-sign*.63 });
        assert.deepEqual(decodeInput(encodeInput(tick)),tick);
        x+=tick.x; y+=tick.y;
      }
      assert.deepEqual([x,y],[sign*24,-sign*63],id);
    }
  }
});

test("createStage caps automatic mobile buffers after renderer overrides and on rotation", async t => {
  // Keep the real stage, camera and display helpers. Stub only Vite's world
  // registry and the GPU boundary so this runs on a Node worker without GL.
  const url = new URL("../src/scene.js",import.meta.url);
  const source = (await readFile(url,"utf8"))
    .replace(/import\.meta\.glob\([^)]*\)/,"{}")
    .replace(/import \* as THREE from 'three';/, "const THREE = globalThis.testThree;")
    .replaceAll("from './", "from '"+new URL(".",url).href);
  class Renderer {
    shadowMap = {};
    constructor(options) { this.options = options; }
    getSize(out) { out.set(this.width,this.height); }
    getPixelRatio() { return this.ratio; }
    setDrawingBufferSize(w,h,ratio) { Object.assign(this,{width:w,height:h,ratio}); }
    dispose() {}
  }
  replace(t,"testThree",{ Scene, PerspectiveCamera, WebGLRenderer:Renderer });
  replace(t,"window",{ devicePixelRatio:3 });
  const nav = { userAgent:"Desktop", maxTouchPoints:0 };
  replace(t,"navigator",nav);
  let coarse=false;
  replace(t,"matchMedia",query=>({matches:coarse && query.includes("coarse")}));
  const { createStage } = await import("data:text/javascript,"+encodeURIComponent(source));
  const canvas={clientWidth:390,clientHeight:844};
  assert.equal(createStage(canvas,"auto").renderer.ratio,1.7);
  for (const [ua,points,pointer] of [["BotBentoArcade/1",0,false],["iPhone",0,false],["Android",0,false],["Desktop",5,false],["Desktop",0,true]]) {
    nav.userAgent=ua; nav.maxTouchPoints=points; coarse=pointer;
    assert.equal(isPhoneApp(),ua==="BotBentoArcade/1");
    assert.equal(touchDevice(),true);
    assert.equal(stageQuality(false,"auto"),"low");
    const stage=createStage(canvas,"auto"), renderer=stage.renderer;
    assert.equal(stage.quality,"low");
    assert.equal(renderer.options.antialias,false);
    assert.ok(renderer.ratio<=1.35);
    const draw=()=>{};
    draw.pixelRatio=()=>3;
    let resized;
    draw.resize=(w,h,dpr)=>{ resized=dpr; };
    stage.setDraw(draw);
    for(const [w,h] of [[844,390],[1366,1024],[390,844]]) {
      canvas.clientWidth=w; canvas.clientHeight=h;
      stage.resize();
      assert.equal(renderer.ratio,Math.min(1.35,Math.sqrt(1100000/(w*h))));
      assert.equal(resized,renderer.ratio);
      assert.ok(Math.floor(w*resized)*Math.floor(h*resized)<=1100000);
      assert.equal(stage.camera.aspect,w/h);
    }
    stage.limit(.8);
    assert.ok(renderer.ratio<1.35);
    stage.dispose();
    assert.equal(createStage(canvas,"high").renderer.ratio,1.7);
  }
});

test("controller navigates launch, wrapped picks, settings, lobby, pause and online results", t => {
  const win=new EventTarget(), ctl=new AbortController(), actions=[];
  const buttons=Array.from({length:16},()=>({value:0}));
  const pad={id:"DualSense",buttons,axes:[0,0]};
  const doc=win.document={documentElement:{dataset:{}},body:{},querySelectorAll:()=>dialogs};
  const dialogs=[];
  win.navigator={getGamepads:()=>[pad]};
  win.Event=Event;
  let frame, now=0;
  win.requestAnimationFrame=callback=>{frame=callback;return 1;};
  const tick=()=>frame(now+=17);
  const press=index=>{buttons[index].value=1;tick();buttons[index].value=0;tick()};
  function button(id,col,row,extra={}) {
    return { id, focus(){doc.activeElement=this;},click(){actions.push(id);}, ...extra,
      getBoundingClientRect:()=>({left:col*100,right:col*100+90,top:row*50,bottom:row*50+44}) };
  }
  function panel(...items) {
    return { contains:el=>items.includes(el),querySelectorAll:()=>items,close(){dialogs.pop();} };
  }
  const play=button("launch",0,0), toggle=button("rumble",0,0);
  const slider=button("music",0,1,{type:"range",value:65,stepDown(){this.value-=5;},
    stepUp(){this.value+=5;},dispatchEvent(e){actions.push(e.type);}});
  const settings=panel(toggle,slider,button("done",0,2));
  const drawer=button("settings",1,3,{click(){dialogs.push(settings);toggle.focus();}});
  let root=panel(play,button("character",0,1),button("stage",1,1),button("mode",0,2),drawer);
  const menu=createPadMenu({win,root:()=>root,cycle:true,signal:ctl.signal,onBack:()=>actions.push("back")});
  t.after(()=>ctl.abort());
  tick();
  press(13);
  assert.equal(menu.current(),play);
  assert.equal(doc.documentElement.dataset.inputMode,"gamepad");
  for(const direction of [13,15,13]) {press(direction);press(0);}
  press(5);press(0);press(0);
  press(13);press(14);
  assert.equal(slider.value,60);
  press(15);
  assert.equal(slider.value,65);
  press(1);
  assert.equal(dialogs.length,0);
  dialogs.push(panel(button("room-code",0,0),button("join",1,0),button("invite",0,1)));
  press(5);press(0);press(15);press(0);press(5);press(0);press(1);
  root=panel(button("resume",0,0),button("restart",1,0),drawer);
  press(5);press(15);press(0);press(1);
  const rematch=button("rematch",0,0,{disabled:true});
  root=panel(rematch,button("next stage",0,1),button("menu",0,2));
  press(5);
  assert.equal(menu.current().id,"next stage");
  press(0);rematch.disabled=false;press(4);press(0);
  assert.deepEqual(actions,["character","stage","mode","rumble","input","change","input","change",
    "room-code","join","invite","restart","back","next stage","rematch"]);
  win.dispatchEvent(Object.assign(new Event("pointerdown"),{pointerType:"touch"}));
  assert.equal(doc.documentElement.dataset.inputMode,undefined);
});

test("the touch pad is visible by default and hidden during gamepad play", async () => {
  const css=await readFile(new URL("../src/play.css",import.meta.url),"utf8");
  assert.match(css,/#pad\{position:absolute;[^}]*display:flex/);
  assert.match(css,/html\[data-input-mode=gamepad\] \.stage\[data-mode=play\] #pad[^{]*\{display:none\}/);
  assert.match(css,/#pad #stick\{[^}]*width:132px;height:132px/);
  assert.match(css,/#world,#pad,#pad \*\{touch-action:none;[^}]*-webkit-touch-callout:none/);
});
