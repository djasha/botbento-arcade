import test from "node:test";
import assert from "node:assert/strict";
import { getAudioSettings, getSettings, onSettingsChange, updateSettings } from "../src/settings.js";
import { createAudio as kitchen } from "../src/games/bentokitchen/audio.js";
import { createSimulation } from "../src/games/bentokitchen/sim.js";
import { createAudio as moss } from "../src/games/mosslight/audio.js";
import { createAudio as kart } from "../src/games/turbokart/audio.js";
import { createRace } from "../src/games/turbokart/sim.js";
import { createAudio as runway } from "../src/games/starlight/audio.js";
import { audio as paws } from "../src/games/pawsfury/audio.js";

// Trace connections from live sources to the speakers without an audio device.
class Context {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  destination = {};
  sources = [];
  createBuffer(numberOfChannels, length, sampleRate) {
    const data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return { numberOfChannels, length, sampleRate, duration: length / sampleRate, getChannelData: i => data[i] };
  }
  node() {
    const node = { outputs: [], connect(to) { this.outputs.push(to); return to; },
      disconnect() {}, start() {}, stop() {}, addEventListener() {} };
    for (const key of ["gain", "frequency", "detune", "Q", "playbackRate", "threshold", "knee", "ratio", "attack", "release"]) {
      node[key] = { value: 1, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {}, setTargetAtTime() {} };
    }
    return node;
  }
  createGain = this.node;
  createBiquadFilter = this.node;
  createWaveShaper = this.node;
  createConvolver = this.node;
  createDynamicsCompressor = this.node;
  createOscillator() { const n = this.node(); this.sources.push(n); return n; }
  createBufferSource = this.createOscillator;
  async suspend() { this.state = "suspended"; }
  async close() {}
}
class Offline extends Context {
  constructor(...shape) { super(); this.shape = shape; }
  async startRendering() { return this.createBuffer(...this.shape); }
}
function* paths(node, destination, path = []) {
  if (node === destination) yield path;
  for (const next of node.outputs ?? []) yield* paths(next, destination, [...path, node]);
}

const options = { getAudioSettings, onSettingsChange, audible: () => true };
const games = {
  bentokitchen() {
    const audio = kitchen(options.audible, null, { options });
    audio.frame("play", createSimulation().state, [{ kind: "chop", x: 0 }]);
    return audio;
  },
  mosslight() {
    const audio = moss({ audible: options.audible, options });
    audio.frame({ state: "play", sim: { def: { mood: "grove" }, link: { v: 0 }, beat: 0 } });
    audio.event({ kind: "hop", hero: 0 });
    return audio;
  },
  turbokart() {
    const audio = kart(options), { s } = createRace();
    audio.update(s, "play");
    audio.update(s, "ended"); // Podium music over fading engines.
    return audio;
  },
  starlight() {
    const audio = runway("grand-atelier", options.audible, null, options);
    audio.tick({ t: 0, phase: "catwalk", players: [{ hype: 0 }, { hype: 0 }] }, 1);
    audio.event({ t: "stitch" });
    return audio;
  },
  async pawsfury() {
    const audio = paws(options);
    audio.frame("play", { tick: 1 });
    await new Promise(resolve => setImmediate(resolve));
    audio.play({ type: "hit", force: .3 }, 2);
    audio.frame("play", { tick: 2 });
    return audio;
  },
};
for (const [name, start] of Object.entries(games)) {
  test(name + " routes every live source through one independent player level", async t => {
    const original = getSettings();
    let ctx;
    globalThis.window = new EventTarget();
    window.AudioContext = globalThis.AudioContext = class extends Context { constructor() { super(); ctx = this; } };
    if (name === "pawsfury") globalThis.OfflineAudioContext = Offline;
    t.after(() => {
      delete globalThis.window;
      delete globalThis.AudioContext;
      delete globalThis.OfflineAudioContext;
      updateSettings(original);
    });
    updateSettings({ music: 37, sfx: 83 });
    const audio = await start();
    const routes = ctx.sources.flatMap(source => [...paths(source, ctx.destination)]);
    const nodes = new Set(routes.flat());
    const level = value => [...nodes].find(n => n.gain?.value === value);
    const music = level(.37), sfx = level(.83);
    assert.ok(music && sfx, "both channels carry sound");
    for (const route of routes) assert.notEqual(route.includes(music), route.includes(sfx), "no bypass or double scaling");
    const levels = () => [music.gain.value, sfx.gain.value];
    updateSettings({ music: 0 });
    assert.deepEqual(levels(), [0, .83]);
    updateSettings({ music: 71, sfxEnabled: false });
    assert.deepEqual(levels(), [.71, 0]);
    updateSettings({ sfxEnabled: true, sfx: 24, muted: true });
    assert.deepEqual(levels(), [0, 0]);
    updateSettings({ muted: false });
    assert.deepEqual(levels(), [.71, .24]);
    audio.dispose();
    updateSettings({ music: 40, sfx: 30 });
    assert.deepEqual(levels(), [.71, .24], "disposed contexts no longer listen");
  });
}
