import { setRumbleEnabled } from "./gamepad.js";

export const SETTINGS_KEY = "botbento.arcade.settings.v1";
const defaults = Object.freeze({
  muted: false, music: 100, sfx: 100, musicEnabled: true, sfxEnabled: true,
  rumble: true, splitLayout: "auto", showFps: false, quality: "auto",
});
const choices = {
  splitLayout: ["auto", "vertical", "horizontal"],
  quality: ["auto", "high", "low"],
};

function normalize(values, base = defaults) {
  const next = { ...base };
  for (const key of Object.keys(defaults)) {
    const value = values?.[key];
    if (choices[key]) {
      if (choices[key].includes(value)) next[key] = value;
    } else if (typeof defaults[key] === "boolean") {
      if (typeof value === "boolean") next[key] = value;
    } else if (Number.isFinite(value)) next[key] = Math.round(Math.max(0, Math.min(100, value)));
  }
  return Object.freeze(next);
}

export function readSettings(storage) {
  let saved, muted = false;
  try { muted = storage?.getItem("arcade.sound") === "off"; } catch {}
  try { saved = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? "null"); } catch {}
  return normalize(saved, { ...defaults, muted });
}

let settings, mix;
const listeners = new Set();
function apply(next) {
  settings = next;
  // The UI remembers percentages even while muted. Audio engines get gains in [0, 1].
  mix = Object.freeze({
    muted: next.muted,
    music: next.muted || !next.musicEnabled ? 0 : next.music / 100,
    sfx: next.muted || !next.sfxEnabled ? 0 : next.sfx / 100,
  });
  setRumbleEnabled(next.rumble);
  if (typeof window !== "undefined") window.__arcadeSettings = next;
}

function storage() {
  try { return globalThis.localStorage; } catch { return null; }
}

export function getSettings() {
  if (!settings) apply(readSettings(storage()));
  return settings;
}
export function getAudioSettings() {
  if (!mix) getSettings();
  return mix;
}
export function onSettingsChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function updateSettings(patch) {
  const previous = getSettings(), next = normalize(patch, previous);
  if (Object.keys(next).every(key => next[key] === previous[key])) return previous;
  apply(next);
  try { storage()?.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch {}
  if (next.muted !== previous.muted) {
    try { storage()?.setItem("arcade.sound", next.muted ? "off" : "on"); } catch {}
  }
  for (const listener of listeners) listener(next, previous);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("arcade-settings-change", { detail: next }));
  return next;
}

export function isPhoneApp() {
  return /BotBentoArcade\/1\b/i.test(globalThis.navigator?.userAgent);
}

export function touchDevice() {
  const nav = globalThis.navigator;
  return isPhoneApp() || /Android|iPhone|iPad|iPod|Mobile/i.test(nav?.userAgent)
    || nav?.maxTouchPoints > 0 || Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches);
}

export function stageQuality(coarse, quality = getSettings().quality) {
  return quality === "auto" ? (coarse || touchDevice() ? "low" : "high") : quality;
}

// The player already samples frame intervals for reports. Never start another
// animation loop or touch the DOM on each frame.
export function frameMeter(badge) {
  let frames = 0, elapsed = 0, visible = false, fps = null;
  function reset(show, keepReport = false) {
    visible = show;
    badge.hidden = !show;
    frames = elapsed = 0;
    if (!keepReport) fps = null;
    if (show) badge.textContent = "– FPS · – ms";
  }
  function sample(delta) {
    frames++;
    elapsed += delta;
    if (elapsed < (visible ? 250 : 1000)) return;
    fps = Math.round(frames * 1000 / elapsed);
    if (visible) badge.textContent = fps + " FPS · " + (elapsed / frames).toFixed(1) + " ms";
    frames = elapsed = 0;
  }
  return { reset, sample, get fps() { return fps; } };
}

// Native ranges work with touch, arrow keys and the shared pad menu. The other
// controls stay in place when a value changes so focus never jumps away.
export function settingsPanel() {
  const toggle = (key, title) => `<button type="button" class="setting-toggle" data-toggle="${key}" aria-label="${title}"><span>${title}</span><b></b></button>`;
  const volume = (key, title) => `<div class="mix-channel">
    ${toggle(key + "Enabled", title)}
    <div><input type="range" aria-label="${title} level" name="${key}" min="0" max="100" step="5"><output></output></div>
  </div>`;
  const group = (key, title, labels) => `<div role="group" aria-label="${title}">
    <h3>${title}</h3><div class="setting-choices">${choices[key].map((value, i) =>
      `<button type="button" data-option="${key}" value="${value}">${labels[i]}</button>`).join("")}</div>
  </div>`;
  return `<div class="arcade-settings">
    <h3>Audio mix</h3>
    ${toggle("muted", "Mute all sound")}
    <div class="mix-levels">${volume("music", "Music")}${volume("sfx", "SFX")}</div>
    ${toggle("rumble", "Controller rumble")}
    ${toggle("showFps", "Show live FPS counter")}
    ${group("splitLayout", "Split-screen layout", ["Auto", "Side-by-Side", "Top-Bottom"])}
    ${group("quality", "Graphics quality", ["Auto", "High", "Performance"])}
    <small>Graphics quality takes effect the next time you load the game. Separate audio levels depend on game support.</small>
    <button type="button" class="button bright" data-done>Done</button>
  </div>`;
}

export function bindSettings(panel, done) {
  const toggles = panel.querySelectorAll("[data-toggle]");
  const options = panel.querySelectorAll("[data-option]");
  const sliders = panel.querySelectorAll("input");
  function paint(values) {
    for (const el of toggles) {
      const on = values[el.dataset.toggle];
      el.setAttribute("aria-pressed", String(on));
      el.lastElementChild.textContent = on ? "On" : "Off";
    }
    for (const el of options) el.setAttribute("aria-pressed", String(values[el.dataset.option] === el.value));
    for (const el of sliders) {
      el.value = values[el.name];
      el.nextElementSibling.textContent = el.value + "%";
      el.setAttribute("aria-valuetext", el.value + "%");
    }
  }
  for (const el of toggles) {
    const key = el.dataset.toggle;
    el.onclick = () => updateSettings({ [key]: !getSettings()[key] });
  }
  for (const el of options) el.onclick = () => updateSettings({ [el.dataset.option]: el.value });
  for (const el of sliders) el.oninput = () => updateSettings({ [el.name]: el.valueAsNumber });
  panel.querySelector("[data-done]").onclick = done;
  paint(getSettings());
  return onSettingsChange(paint);
}

// The shared fallback cues retain the controls.js timings. Route them through
// one gain node so changes also reach effects that are already playing.
const scores={jump:[370,510],land:[183],boost:[162,324,648],hit:[125,76],coin:[880,1320],win:[440,554,659,880],lose:[262,220,165],chime:[523,784]};
export function createEffects({ asyncOutput = false } = {}) {
  let ctx, bus, pending, disposed = false, activated = false;
  function connect(device) {
    ctx = device;
    bus = ctx.createGain();
    bus.gain.value = getAudioSettings().sfx;
    bus.connect(ctx.destination);
    if (activated && ctx.state === "suspended") ctx.resume().catch(() => {});
  }
  // The first default device lookup can synchronously block the entire
  // countdown. On supporting browsers let a silent graph connect to the
  // default output asynchronously. Never choose or enumerate devices.
  function prepare() {
    if (!asyncOutput || disposed || pending || ctx || !getAudioSettings().sfx) return;
    let device;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (typeof Audio?.prototype?.setSinkId !== "function") return;
      device = new Audio({ sampleRate: 48000, sinkId: { type: "none" } });
      // During scene loading the graph stays suspended. Only a play/unmute
      // gesture resumes it, including when that gesture beats device setup.
      if (!activated && device.state === "running") device.suspend().catch(() => {});
      if (device.sinkId?.type !== "none") return connect(device);
      pending = device;
      device.setSinkId("").then(() => {
        if (disposed) return;
        pending = undefined;
        connect(device);
      }).catch(() => {
        if (disposed) return;
        pending = undefined;
        device.close().catch(() => {});
        asyncOutput = false;
        if (activated) unlock();
      });
    } catch {
      pending = undefined;
      device?.close().catch(() => {});
      asyncOutput = false;
    }
  }
  function unlock() {
    if (disposed || !getAudioSettings().sfx) return;
    activated = true;
    try {
      prepare();
      const device = ctx || pending;
      if (device) {
        if (device.state === "suspended") device.resume().catch(() => {});
      } else {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (Audio) connect(new Audio());
      }
    } catch {}
  }
  function sound(kind) {
    if (!bus || !getAudioSettings().sfx || ctx.state !== "running") return;
    const bad = kind === "hit" || kind === "lose";
    (scores[kind] || scores.chime).forEach((frequency, i) => {
      const start = ctx.currentTime + .058 * i;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = bad ? "triangle" : "sine";
      osc.frequency.setValueAtTime(frequency, start);
      if (kind === "boost") osc.frequency.exponentialRampToValueAtTime(frequency * 1.8, start + .18);
      if (bad) osc.frequency.exponentialRampToValueAtTime(frequency * .56, start + .16);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(.044, start + .013);
      gain.gain.exponentialRampToValueAtTime(.0001, start + .21);
      osc.connect(gain);
      gain.connect(bus);
      osc.start(start);
      osc.stop(start + .215);
    });
  }
  const unsubscribe = onSettingsChange((next, previous) => {
    const { sfx } = getAudioSettings();
    if (bus) bus.gain.value = sfx;
    if (sfx && (previous.muted || !previous.sfxEnabled || !previous.sfx)) {
      unlock();
      sound("chime");
    }
  });
  return {
    prepare, unlock, sound, context: () => ctx,
    dispose() {
      disposed = true;
      unsubscribe();
      (pending || ctx)?.close().catch(() => {});
    },
  };
}
