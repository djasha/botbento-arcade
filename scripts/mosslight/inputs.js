// Exercise the same input mapper the Arcade loads. No hardware or permission
// prompt required. Restore navigator before resuming the renderer tests.
import { controls } from "/src/controls.js";
import { meta } from "/src/games/mosslight/meta.js";

export function inputs() {
  const pad = document.createElement("div"), controller = new AbortController();
  const pads = [0, 1].map(index => ({
    id: "Test gamepad " + index, index, axes: [0, 0], connected: true,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }));
  const original = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
  Object.defineProperty(navigator, "getGamepads", { configurable: true, value: () => pads });
  const read = controls({ pad, playing: () => true, overlay: () => false, signal: controller.signal, triggers: meta.coop.triggers });
  const sample = () => [read.sample(), read.sampleP2()].map(i => [i.x, i.y, i.pressed, i.altPressed]);
  try {
    read.setSplit2p(true);
    const keys = ["KeyW", "KeyF", "ArrowLeft", "KeyM"];
    const send = type => keys.forEach(code => window.dispatchEvent(new KeyboardEvent(type, { code })));
    send("keydown");
    const keyboard = sample();
    send("keyup");
    pads[0].axes[0] = 1; pads[1].axes[1] = 1;
    pads[0].buttons[0].pressed = pads[1].buttons[1].pressed = true;
    const gamepads = sample();
    pads[0].buttons[0].pressed = pads[1].buttons[1].pressed = false;
    sample();
    pads[0].buttons[6].pressed = pads[1].buttons[7].pressed = true;
    const triggers = sample();
    pads.length = 0;
    read.setSplit2p(false);
    for (const [pointerId, input] of ["right", "up", "alt", "action"].entries()) {
      const el = document.createElement("button");
      el.dataset.input = input;
      el.setPointerCapture = () => {};
      pad.append(el);
      el.dispatchEvent(new PointerEvent("pointerdown", { pointerId, button: 0, bubbles: true }));
    }
    const touch = sample()[0];
    return { keyboard, gamepads, triggers, touch };
  } finally {
    controller.abort();
    if (original) Object.defineProperty(navigator, "getGamepads", original);
    else delete navigator.getGamepads;
  }
}

// Use Chromium's audio clock. Pausing the Arcade also stops its render loop,
// so this test deliberately sends no frames after changing the shell mode.
export async function audioLifecycle() {
  const { createAudio } = await import("/src/games/mosslight/audio.js");
  const { createSimulation } = await import("/src/games/mosslight/sim.js");
  const sim = createSimulation(), shell = document.createElement("div"), canvas = document.createElement("canvas");
  shell.append(canvas); shell.dataset.mode = "play";
  let enabled = true, context;
  const Context = window.AudioContext;
  window.AudioContext = class extends Context {
    constructor(options) { super(options); context = this; }
  };
  const audio = createAudio({ canvas, audible: () => enabled });
  const state = async expected => {
    for (let i = 0; i < 100 && context?.state !== expected; i++) await new Promise(resolve => setTimeout(resolve, 10));
    return context?.state;
  };
  const frame = () => audio.frame({ state: "play", sim });
  try {
    frame();
    const start = await state("running");
    frame();
    shell.dataset.mode = "paused";
    const paused = await state("suspended");
    shell.dataset.mode = "play";
    frame();
    const resumed = await state("running");
    enabled = false; frame();
    const muted = await state("suspended");
    audio.dispose();
    return [start, paused, resumed, muted, await state("closed")];
  } finally {
    audio.dispose();
    window.AudioContext = Context;
  }
}
