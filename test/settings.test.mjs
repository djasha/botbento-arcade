import test from "node:test";
import assert from "node:assert/strict";
import { createEffects, getSettings, getAudioSettings, onSettingsChange, updateSettings, readSettings, SETTINGS_KEY, stageQuality, frameMeter } from "../src/settings.js";
import { rumblePad } from "../src/gamepad.js";
import { createSplitScreen } from "../src/split-screen.js";

function replace(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
}

test("settings tolerate private browsing, damaged data and invalid choices, and migrate legacy mute", () => {
  const defaults = readSettings(null);
  assert.equal(defaults.showFps, false);
  assert.equal(defaults.rumble, true);
  assert.deepEqual(readSettings({ getItem() { throw Error(); } }), defaults);
  assert.deepEqual(readSettings({ getItem: key => key === "arcade.sound" ? "off" : "{" }), { ...defaults, muted: true });
  const bad = { music: -5, sfx: 125, showFps: "on", splitLayout: "up", quality: "Ultra", rumble: null };
  assert.deepEqual(readSettings({ getItem: () => JSON.stringify(bad) }), { ...defaults, music: 0 });
});

test("settings persist, notify once per change, and expose independent gains under master mute", t => {
  const data = new Map(), storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
  replace(t, "localStorage", storage);
  replace(t, "window", new EventTarget());
  const original = getSettings();
  t.after(() => updateSettings(original));
  let changes = 0, detail;
  const unsubscribe = onSettingsChange(() => changes++);
  window.addEventListener("arcade-settings-change", e => detail = e.detail);
  const next = updateSettings({ music: 25, sfx: 60, rumble: false, showFps: true, quality: "low", splitLayout: "vertical" });
  assert.equal(SETTINGS_KEY, "botbento.arcade.settings.v1");
  assert.equal(window.__arcadeSettings, next);
  assert.equal(detail, next);
  assert.ok(Object.isFrozen(next));
  assert.deepEqual(readSettings(storage), next);
  assert.deepEqual(getAudioSettings(), { muted: false, music: .25, sfx: .6 });
  updateSettings({ music: 25 });
  unsubscribe();
  updateSettings({ muted: true });
  assert.equal(changes, 1);
  assert.equal(data.get("arcade.sound"), "off");
  assert.deepEqual(getAudioSettings(), { muted: true, music: 0, sfx: 0 });
  updateSettings({ muted: false, musicEnabled: false });
  assert.deepEqual(getAudioSettings(), { muted: false, music: 0, sfx: .6 });
  storage.setItem = () => { throw Error(); };
  updateSettings({ musicEnabled: true, sfxEnabled: false });
  assert.deepEqual(getAudioSettings(), { muted: false, music: .25, sfx: 0 });
});

test("rumble off immediately resets active motors and blocks both seats until enabled", t => {
  let hits = 0, stops = 0;
  const pads = [0, 1].map(() => ({ buttons: Array(16), axes: [0, 0], vibrationActuator: {
    playEffect() { hits++; }, reset() { stops++; },
  } }));
  replace(t, "navigator", { getGamepads: () => pads });
  for (const seat of [0, 1]) assert.ok(rumblePad(seat, .5, .5, 320, 1000));
  updateSettings({ rumble: false });
  assert.equal(stops, 2);
  for (const seat of [0, 1]) assert.equal(rumblePad(seat, 1, 1, 500, 1500), false);
  assert.equal(hits, 2);
  updateSettings({ rumble: true });
  assert.ok(rumblePad(0, 1, 1, 100, 1001));
});

test("the active split follows layout changes without resizing or reloading the page", t => {
  const camera = () => ({ updateProjectionMatrix() {} });
  const first = camera(), second = camera(), fixed = camera();
  const renderer = { setScissorTest() {}, setViewport() {}, setScissor() {} };
  const draw = createSplitScreen({ renderer, camera1: first, camera2: second });
  const locked = createSplitScreen({ renderer, camera1: fixed, camera2: camera(), orientation: "vertical" });
  t.after(() => { draw.dispose(); locked.dispose(); updateSettings({ splitLayout: "auto" }); });
  draw.resize(800, 600);
  locked.resize(800, 600);
  assert.equal(first.aspect, 398 / 600);
  updateSettings({ splitLayout: "horizontal" });
  assert.equal(first.aspect, 800 / 298);
  assert.equal(fixed.aspect, 398 / 600);
  draw.resize(600, 800);
  updateSettings({ splitLayout: "vertical" });
  assert.equal(second.aspect, 298 / 800);
  updateSettings({ splitLayout: "auto" });
  assert.equal(first.aspect, 600 / 398);
});

test("FPS DOM updates stay on the 250 ms cadence and stop immediately when disabled", () => {
  const writes = [], badge = { set textContent(value) { writes.push(value); } };
  const meter = frameMeter(badge);
  meter.reset(false);
  for (let i = 0; i < 100; i++) meter.sample(10);
  assert.equal(badge.hidden, true);
  assert.equal(meter.fps, 100);
  assert.deepEqual(writes, []);
  meter.reset(true);
  assert.equal(badge.hidden, false);
  writes.length = 0;
  for (let i = 0; i < 120; i++) meter.sample(1000 / 120);
  assert.deepEqual(writes, Array(4).fill("120 FPS · 8.3 ms"));
  meter.reset(false, true);
  assert.equal(meter.fps, 120);
  assert.equal(badge.hidden, true);
  for (let i = 0; i < 100; i++) meter.sample(10);
  assert.equal(writes.length, 4);
});

test("graphics quality keeps the media query default unless explicitly overridden", () => {
  assert.equal(stageQuality(true, "auto"), "low");
  assert.equal(stageQuality(false, "auto"), "high");
  assert.equal(stageQuality(true, "high"), "high");
  assert.equal(stageQuality(false, "low"), "low");
});

test("the fallback effects bus applies live SFX gain independently of music and master mute", t => {
  const original = getSettings();
  t.after(() => updateSettings(original));
  const bus = { gain: {}, connect() {} };
  class AudioContext {
    state = "suspended";
    createGain() { return bus; }
    async resume() {}
    async close() {}
  }
  replace(t, "window", Object.assign(new EventTarget(), { AudioContext }));
  const audio = createEffects();
  audio.unlock();
  assert.equal(bus.gain.value, 1);
  updateSettings({ music: 0, sfx: 35 });
  assert.equal(bus.gain.value, .35);
  updateSettings({ muted: true });
  assert.equal(bus.gain.value, 0);
  updateSettings({ muted: false });
  assert.equal(bus.gain.value, .35);
  audio.dispose();
});

test("race cues and motors share one asynchronously connected default device", async t => {
  const saved = getSettings();
  t.after(() => updateSettings(saved));
  const devices = [];
  class AudioContext {
    constructor(options) {
      this.sinkId = options?.sinkId ?? "";
      this.connected = 0;
      this.state = "running";
      devices.push(this);
    }
    async suspend() { this.state = "suspended"; }
    async resume() { this.state = "running"; }
    setSinkId(id) {
      assert.equal(id, "");
      return new Promise((resolve, reject) => {
        this.ready = () => { this.sinkId = id; resolve(); };
        this.fail = reject;
      });
    }
    createGain() {
      this.bus = { gain: {}, connect: () => { this.connected++; } };
      return this.bus;
    }
    async close() { this.state = "closed"; }
  }
  replace(t, "window", Object.assign(new EventTarget(), { AudioContext }));
  updateSettings({muted: true});
  const audio = createEffects({asyncOutput: true});
  audio.unlock();
  assert.equal(devices.length, 0);
  updateSettings({muted: false});
  audio.unlock();
  audio.unlock();
  assert.equal(devices.length, 1);
  assert.equal(audio.context(), undefined);
  assert.equal(devices[0].connected, 0);
  updateSettings({sfx: 42});
  devices[0].ready();
  await Promise.resolve();
  assert.equal(audio.context(), devices[0]);
  assert.equal(devices[0].bus.gain.value, .42);
  audio.dispose();
  assert.equal(devices[0].state, "closed");

  const closed = createEffects({asyncOutput: true});
  closed.unlock();
  closed.dispose();
  devices[1].ready();
  await Promise.resolve();
  assert.equal(devices[1].state, "closed");
  assert.equal(devices[1].connected, 0);

  const fallback = createEffects({asyncOutput: true});
  fallback.unlock();
  devices[2].fail(Error("no async output"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(devices[2].state, "closed");
  assert.equal(fallback.context(), devices[3]);
  assert.equal(devices[3].sinkId, "");
  fallback.dispose();

  const ready = createEffects({asyncOutput: true});
  ready.prepare();
  assert.equal(devices[4].state, "suspended");
  devices[4].ready();
  await Promise.resolve();
  assert.equal(ready.context().state, "suspended");
  ready.unlock();
  assert.equal(ready.context().state, "running");
  assert.equal(devices.length, 5);
  ready.dispose();
});
