import assert from "node:assert/strict";
import { test } from "node:test";
import { comfort, pictureTier, tire } from "./power.js";
import { updateSettings } from "../../settings.js";

const card = (name) => ({
  isWebGLRenderer: true,
  getContext: () => ({ getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => name }),
});
const gpu = card("ANGLE (Apple, Apple M1 Pro)"),
  cpu = card("Google SwiftShader");

test("Auto keeps the standard picture in a browser and starts at the top in the desktop app", () => {
  updateSettings({ quality: "auto" });
  assert.equal(pictureTier("high", gpu, "https:"), 1);
  assert.equal(pictureTier("high", gpu, "file:"), 1);
  assert.equal(pictureTier("high", gpu, "botbento-pages:"), 2);
  assert.equal(pictureTier("high", cpu, "botbento-pages:"), 1);
  assert.equal(pictureTier("low", gpu, "botbento-pages:"), 0);
});

test("a player's own choice wins everywhere, and Ultra is remembered", () => {
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) },
  });
  try {
    updateSettings({ quality: "high" });
    assert.equal(pictureTier("high", gpu, "botbento-pages:"), 1);
    kept.set("crumbcircuit.picture.v1", "ultra");
    assert.equal(pictureTier("high", gpu, "https:"), 2);
    updateSettings({ quality: "low" });
    assert.equal(pictureTier("low", gpu, "botbento-pages:"), 0);
  } finally {
    updateSettings({ quality: "auto" });
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete globalThis.localStorage;
  }
});

test("Ultra gives up its extras one step at a time as the frame rate asks", () => {
  const steps = [1, 0.9, 0.8, 0.6].map(comfort);
  assert.deepEqual(steps, [0, 1, 2, 3]);
});

test("a card that ran out of savings begins the next race on the standard picture", () => {
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  });
  try {
    updateSettings({ quality: "high" });
    tire();
    assert.equal(kept.size, 0, "only Auto steps down for good");
    updateSettings({ quality: "auto" });
    assert.equal(pictureTier("high", gpu, "botbento-pages:"), 2);
    tire();
    assert.equal(pictureTier("high", gpu, "botbento-pages:"), 1);
  } finally {
    if (before) Object.defineProperty(globalThis, "sessionStorage", before);
    else delete globalThis.sessionStorage;
  }
});
