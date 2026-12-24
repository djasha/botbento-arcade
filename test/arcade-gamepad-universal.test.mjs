import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "vite";
import { PAD, createPadMenu, curve, nearest, padBadge, padCount, padFamily, readPad, rumblePad, shapeStick, watchPads } from "../src/gamepad.js";
import { controls, digital } from "../src/controls.js";
import { collection } from "../src/catalog.js";
import { createReplay, pack, playback, record } from "../src/replay.js";
import { checkReplay } from "../src/verify-run.js";
import { createIonRace } from "../src/games/ionwake/race.js";
import { createRace as starRace } from "../src/games/starvault/race.js";

const XBOX = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";
const DUALSENSE = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)";
const SWITCH = "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)";

function fakePad(id = XBOX) {
  const pad = { id, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), played: [] };
  pad.vibrationActuator = { playEffect: (type, options) => { pad.played.push({ type, ...options }); return Promise.resolve("complete"); } };
  pad.set = (index, value = 1) => { pad.buttons[index] = { pressed: value > .5, value }; return pad; };
  pad.stick = (x, y = 0) => { pad.axes[0] = x; pad.axes[1] = y; return pad; };
  return pad;
}

/** A window with a clock the test turns by hand. */
function browser(t, pads = [], { doc = {} } = {}) {
  const win = new EventTarget(), document = Object.assign(new EventTarget(), { hidden: false, documentElement: { dataset: {} }, querySelectorAll: () => [], body: {} }, doc);
  let queue = new Map(), id = 0, now = 1000;
  Object.assign(win, {
    document, Event, innerHeight: 900, navigator: { getGamepads: () => pads },
    requestAnimationFrame: fn => (queue.set(++id, fn), id), cancelAnimationFrame: n => queue.delete(n),
  });
  win.top = win;
  const keep = ["window", "navigator"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.defineProperty(globalThis, "window", { value: win, configurable: true, writable: true });
  Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true, writable: true });
  const ctl = new AbortController();
  t.after(() => {
    ctl.abort();
    for (const [name, old] of keep) old ? Object.defineProperty(globalThis, name, old) : delete globalThis[name];
  });
  return {
    win, document, pads, ctl, signal: ctl.signal,
    frame(ms = 16) { now += ms; const due = [...queue.values()]; queue = new Map(); for (const fn of due) fn(now); return due.length; },
    get waiting() { return queue.size; },
    send: (type, props) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)),
  };
}

function rig(t, pads, options = {}) {
  const env = browser(t, pads), touch = new EventTarget();
  const state = { playing: true, sheet: false, begins: 0, pauses: 0, devices: [] };
  const input = controls({
    pad: touch, playing: () => state.playing, overlay: () => state.sheet, signal: env.signal,
    begin: () => { state.begins++; }, pause: () => { state.pauses++; }, onDevice: (...device) => state.devices.push(device), ...options,
  });
  return { ...env, env, input, state, touch, key: (code, type = "keydown") => env.send(type, { code }) };
}

// ---- src/gamepad.js ----

test("controllers are recognised by name and by vendor number", () => {
  for (const [id, family] of [
    [XBOX, "xbox"], ["45e-28e-Microsoft X-Box 360 pad", "xbox"], ["Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", "xbox"],
    [DUALSENSE, "ps"], ["54c-5c4-Wireless Controller", "ps"], ["Sony DualShock 4", "ps"],
    [SWITCH, "nintendo"], ["Joy-Con (L)", "nintendo"], ["57e-2009-Pro Controller", "nintendo"],
    ["8BitDo SN30 (Vendor: 2dc8 Product: 6001)", "pad"], ["", "pad"], [undefined, "pad"],
  ]) assert.equal(padFamily(id), family, String(id));
});

test("the stick has a round deadzone and a soft, steady curve", () => {
  const out = {};
  assert.deepEqual(shapeStick(.09, .09, out), { x: 0, y: 0 });
  // Just past the deadzone starts near zero, with no step.
  assert.ok(curve(.15) > 0 && curve(.15) < .01);
  let last = 0;
  for (let v = .15; v <= .96; v += .01) { const next = curve(v); assert.ok(next > last); last = next; }
  assert.equal(curve(.97), 1);
  assert.ok(curve(.5) < .35, "Half travel is a gentle turn");
  assert.ok(curve(.5, .14, 1) > curve(.5, .14, 1.45));
  assert.equal(curve(.3, .35), 0);
  // The direction survives, and a corner never passes full travel.
  shapeStick(.6, .3, out);
  assert.ok(Math.abs(out.y / out.x - .5) < 1e-9);
  shapeStick(1, 1, out);
  assert.ok(Math.abs(Math.hypot(out.x, out.y) - 1) < 1e-9);
});

test("sticks, D-pad and triggers share two axes", t => {
  const pad = fakePad(), { pads } = browser(t, [null, pad]);
  let p = readPad(0);
  assert.equal(p.family, "xbox");
  assert.deepEqual([p.x, p.y, p.action, p.alt, p.pause], [0, 0, false, false, false]);
  assert.equal(readPad(0), p, "The same object is used again");
  pad.stick(-.6);
  assert.ok(readPad(0).x < -.3 && readPad(0).x > -1);
  pad.set(15);
  assert.equal(readPad(0).x, 1, "The D-pad overrides a resting thumb");
  pad.set(15, 0).stick(0, -1);
  assert.equal(readPad(0).y, 1, "Up on the stick is up");
  pad.stick(0).set(7, .4);
  assert.equal(readPad(0).y, .4);
  pad.set(6, .7);
  assert.equal(readPad(0).y, -.7, "The brake wins");
  assert.equal(readPad(0).action, false);
  p = readPad(0, { triggers: "buttons" });
  assert.deepEqual([p.y, p.action, p.alt], [0, false, true]);
  pad.set(6, 0).set(7, 0);
  for (const [button, field] of [[0, "action"], [2, "action"], [5, "action"], [1, "alt"], [3, "alt"], [4, "alt"], [9, "pause"], [1, "back"], [8, "back"], [4, "tabPrev"], [5, "tabNext"]]) {
    pad.set(button);
    assert.equal(readPad(0)[field], true, button + " " + field);
    pad.set(button, 0);
    assert.equal(readPad(0)[field], false);
  }
  assert.equal(readPad(1), null);
  assert.equal(padCount(), 1);
  pads[1] = { ...pad, connected: false };
  assert.equal(readPad(0), null);
});

test("a page without the gamepad permission reads as no controller", t => {
  const { win } = browser(t);
  win.navigator.getGamepads = () => { throw new DOMException("Blocked", "SecurityError"); };
  assert.equal(readPad(0), null);
  assert.equal(padCount(), 0);
  assert.equal(rumblePad(0, 1, 1, 100, 1e6), false);
});

test("badges carry the letters printed on each controller", () => {
  const row = family => ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "start"].map(name => padBadge(name, family)).join(" ");
  assert.equal(row("xbox"), "A B X Y LB RB LT RT Menu");
  assert.equal(row("ps"), "✕ ○ □ △ L1 R1 L2 R2 Options");
  assert.equal(row("nintendo"), "B A Y X L R ZL ZR +");
  assert.equal(row("pad"), "1 2 3 4 L1 R1 L2 R2 Start");
  assert.equal(padBadge("action", "ps"), "✕");
  assert.equal(padBadge("tabNext", "xbox"), "RB");
  assert.equal(padBadge("pause", "unheard of"), "Start");
});

test("rumble is clamped, spaced out and never throws", t => {
  const pad = fakePad();
  browser(t, [pad]);
  assert.equal(rumblePad(0, 9, -1, 90, 5000), true);
  assert.deepEqual(pad.played[0], { type: "dual-rumble", startDelay: 0, duration: 90, strongMagnitude: 1, weakMagnitude: 0 });
  for (let i = 1; i < 8; i++) assert.equal(rumblePad(0, 1, 1, 90, 5000 + i * 10), false);
  assert.equal(rumblePad(0, .3, .6, 300, 5075), true, "The finish is felt right after a hit");
  assert.equal(rumblePad(0, 1, 1, 90, 5200), true);
  pad.vibrationActuator.playEffect = () => { throw new Error("Unplugged"); };
  assert.equal(rumblePad(0, 1, 1, 90, 9000), false);
  pad.vibrationActuator.playEffect = () => Promise.reject(new Error("Unsupported"));
  assert.equal(rumblePad(0, 1, 1, 90, 12000), true);
  delete pad.vibrationActuator;
  assert.equal(rumblePad(0, 1, 1, 90, 15000), false);
});

test("the frame loop sleeps without a controller and behind another tab", t => {
  const pad = fakePad(), env = browser(t, []);
  let frames = 0;
  watchPads(() => frames++, { signal: env.signal });
  env.frame();
  assert.equal(env.waiting, 0);
  env.pads.push(pad);
  env.send("gamepadconnected");
  env.frame(); env.frame();
  assert.equal(frames, 2);
  env.document.hidden = true;
  env.frame();
  assert.equal(env.waiting, 0);
  // A button pressed elsewhere is not a press on return.
  pad.set(0);
  env.document.hidden = false;
  env.document.dispatchEvent(new Event("visibilitychange"));
  let edges = 0;
  watchPads(e => { edges |= e.edges; }, { signal: env.signal });
  env.frame(); env.frame();
  assert.equal(edges, 0);
  pad.set(0, 0); env.frame(); pad.set(0); env.frame();
  assert.equal(edges, PAD.A);
  env.ctl.abort();
  assert.equal(env.waiting, 0);
});

// ---- src/controls.js ----

test("the stick steers by degrees and the triggers drive", t => {
  const pad = fakePad(), { input } = rig(t, [pad]);
  assert.deepEqual(input.sample(), { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false });
  const seen = [.3, .5, .7, .9, 1].map(x => (pad.stick(x), input.sample().x));
  assert.ok(seen.every((x, i) => x > (seen[i - 1] ?? 0)) && seen[0] < .15 && seen.at(-1) === 1, seen.join());
  pad.stick(0).set(7, .55);
  assert.equal(input.sample().y, .55);
  pad.set(7, 0).set(6, 1);
  assert.equal(input.sample().y, -1);
});

test("a press is reported once, and a button held from the menu is not one", t => {
  const pad = fakePad().set(0), { input } = rig(t, [pad]);
  assert.equal(input.sample().action, false, "Still down from Start");
  pad.set(0, 0); input.sample();
  pad.set(0);
  let s = input.sample();
  assert.ok(s.action && s.pressed && !s.altPressed);
  s = input.sample();
  assert.ok(s.action && !s.pressed);
  pad.set(1);
  s = input.sample();
  assert.ok(s.alt && s.altPressed && !s.pressed);
  input.clear();
  s = input.sample();
  assert.ok(!s.action && !s.alt);
  pad.set(0, 0).set(1, 0); input.sample();
  pad.set(5);
  assert.ok(input.sample().pressed);
});

test("Start pauses once however long it is held", t => {
  const pad = fakePad(), { env, state } = rig(t, [pad]);
  env.frame();
  pad.set(9);
  for (let i = 0; i < 60; i++) env.frame();
  assert.equal(state.pauses, 1);
  // A worn contact bounces.
  pad.set(9, 0); env.frame(500); pad.set(9); env.frame(); pad.set(9, 0); env.frame(); pad.set(9); env.frame();
  assert.equal(state.pauses, 2);
  state.sheet = true;
  pad.set(9, 0); env.frame(500); pad.set(9); env.frame();
  assert.equal(state.pauses, 2, "A dialog keeps its own buttons");
});

test("A starts from the launch and end screens, never during a run", t => {
  const pad = fakePad(), { env, state } = rig(t, [pad]);
  const press = () => { pad.set(0); env.frame(); env.frame(); pad.set(0, 0); env.frame(); };
  env.frame(); press();
  assert.equal(state.begins, 0);
  state.playing = false;
  press();
  assert.equal(state.begins, 0, "A last blow does not skip the result");
  env.frame(600); press();
  assert.equal(state.begins, 1);
  state.sheet = true;
  press();
  assert.equal(state.begins, 1);
  assert.deepEqual(state.devices, [["gamepad", "xbox"]]);
});

test("unplugging the controller pauses the run", t => {
  const pad = fakePad(DUALSENSE), { env, state, input, pads } = rig(t, [pad]);
  pad.stick(1); input.sample();
  assert.equal(input.device(), "gamepad");
  assert.equal(input.family(), "ps");
  pads[0] = null;
  env.send("gamepaddisconnected");
  assert.equal(state.pauses, 1);
  assert.equal(input.device(), "keyboard");
});

test("two controllers play two seats", t => {
  const one = fakePad(), two = fakePad(SWITCH), { input } = rig(t, [one, two], { triggers: "buttons" });
  input.setSplit2p(true); input.sample(); input.sampleP2();
  one.stick(1); two.stick(-1).set(0);
  const p1 = input.sample(), p2 = input.sampleP2();
  assert.deepEqual([p1.x, p1.pressed], [1, false]);
  assert.deepEqual([p2.x, p2.pressed], [-1, true]);
  assert.equal(input.sampleP2().pressed, false);
  two.set(7);
  assert.equal(input.sampleP2().action, true);
});

test("one controller joins whichever player is off the keyboard", t => {
  const pad = fakePad().stick(1), { input, key } = rig(t, [pad]);
  input.setSplit2p(true);
  assert.deepEqual([input.sample().x, input.sampleP2().x], [1, 0]);
  key("KeyA");
  assert.deepEqual([input.sample().x, input.sampleP2().x], [-1, 1], "Player one took WASD");
  key("KeyA", "keyup"); key("ArrowLeft");
  assert.deepEqual([input.sample().x, input.sampleP2().x], [1, -1], "Player two took the arrows");
});

test("keys and touch are untouched without a controller", t => {
  const { input, key, touch } = rig(t, [null, null, null, null]);
  key("KeyD"); key("Space");
  assert.deepEqual(input.sample(), { x: 1, y: 0, action: true, alt: false, pressed: true, altPressed: false });
  assert.deepEqual(input.sample(), { x: 1, y: 0, action: true, alt: false, pressed: false, altPressed: false });
  key("KeyD", "keyup"); key("Space", "keyup");
  touch.closest = () => ({ dataset: { input: "up" }, setPointerCapture() {} });
  touch.dispatchEvent(Object.assign(new Event("pointerdown"), { button: 0, pointerId: 4 }));
  assert.equal(input.sample().y, 1);
  assert.equal(input.device(), "touch");
  // The replay step hands digital input straight through, the same object.
  for (const g of collection) {
    const tidy = digital(g.id);
    for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { const s = { x, y, action: true }; assert.equal(tidy(s), s); }
  }
});

// ---- Analog input in replays ----

test("a part-tilted stick averages out in whole replay ticks", () => {
  for (const id of ["apexgt", "coastline", "ironroad", "wreckforge", "frostline", "ionwake", "breakwater", "skyloom", "starvault"]) for (const tilt of [-.8, -.3, .1, .25, .5, .9]) {
    const tidy = digital(id);
    let sum = 0;
    for (let i = 0; i < 600; i++) { const { x } = tidy({ x: tilt, y: 0 }); assert.ok([-1, 0, 1].includes(x) && x * tilt >= 0); sum += x; }
    assert.ok(Math.abs(sum / 600 - tilt) < .01, id + " " + tilt);
  }
  // Brakes, lanes and jumps are decisions. They hold instead of flickering.
  for (const id of ["ironveil", "afterglow", "sunspire", "blockzero"]) {
    const tidy = digital(id), seen = [.3, .4, .3, .25, .1, -.4].map(x => tidy({ x, y: 0 }).x);
    assert.deepEqual(seen, [0, 1, 1, 1, 0, -1], id);
    assert.equal(tidy({ x: .9, y: .3 }).y, 0, "A walk does not jump");
  }
  const brake = digital("coastline");
  assert.deepEqual([-.3, -.6, -.4, -.2].map(y => brake({ x: 0, y }).y), [0, -1, -1, 0]);
  const slide = digital("ironroad");
  for (let i = 0; i < 60; i++) assert.equal(slide({ x: .5, y: 0, alt: true }).x, 1, "The handbrake slide holds");
});

test("half a stick turns about half as hard", () => {
  for (const [id, make] of [["ionwake", createIonRace], ["starvault", starRace]]) {
    const drift = tilt => {
      const race = make(), tidy = digital(id);
      let total = 0;
      for (let i = 0; i < 20; i++) { race.update(1 / 60, tidy({ x: tilt, y: 0 })); total += race.inspect().vx; }
      return total;
    };
    const [half, full] = [drift(.55), drift(1)];
    assert.ok(half > full * .25 && half < full * .8, id + " " + half / full);
  }
});

test("a run on the stick records, replays and verifies", t => {
  const pad = fakePad(), { input } = rig(t, [pad]);
  const tidy = digital("ionwake"), log = createReplay("ionwake", "standard");
  let result;
  const race = createIonRace({ difficulty: "standard", finish: r => { result = r; } });
  race.reset();
  input.sample();
  for (let i = 0; i < 14_400 && !result; i++) {
    pad.stick(Math.sin(i / 40) * .8, Math.cos(i / 90) * .3).set(7, .5 + .5 * Math.sin(i / 200)).set(0, i % 300 > 250 ? 1 : 0);
    race.update(1 / 60, record(log, tidy(input.sample())));
  }
  assert.ok(result, "The race ends");
  assert.ok(JSON.stringify(log).length < 60_000);
  const again = createIonRace({ difficulty: "standard" });
  playback(pack(log), again);
  assert.equal(again.status().score, race.status().score);
  assert.equal(checkReplay(log, { game: "ionwake", difficulty: "standard" })?.score, result.score);
});

test("the longest restless run still fits the leaderboard's limit", () => {
  const tidy = digital("breakwater"), log = createReplay("breakwater", "standard");
  for (let i = 0; i < 14_400; i++) record(log, tidy({ x: .5, y: .37, action: false, alt: false }));
  assert.ok(JSON.stringify(log).length < 60_000);
  assert.ok(pack(log));
});

// ---- createPadMenu ----

function page(t, pads, boxes, options) {
  let env;
  const body = { contains: () => true }, dialogs = [];
  const make = (name, left, top, width = 100, height = 40, props = {}) => {
    const el = {
      name, clicks: 0, ...props,
      getBoundingClientRect: () => ({ left, top, right: left + width, bottom: top + height }),
      focus() { env.document.activeElement = el; }, click() { el.clicks++; },
      matches: selector => selector === props.tag, closest: selector => selector.includes(".top") && props.bar ? el : null,
      dispatchEvent(e) { (el.events ??= []).push(e.type); },
    };
    return el;
  };
  const container = list => ({ list, contains: el => list.includes(el), querySelectorAll: () => list });
  env = browser(t, pads, { doc: { body, activeElement: body, scrollingElement: { scrollTop: 0 }, querySelectorAll: () => dialogs } });
  const els = Object.fromEntries(boxes.map(box => [box[0], make(...box)]));
  const root = container(Object.values(els)), log = [];
  const menu = createPadMenu({ root, signal: env.signal, onBack: () => log.push("back"), onTab: step => log.push(step), ...options?.(log, els) });
  const pad = pads[0];
  return { ...env, env, els, menu, log, dialogs, container, make, root, at: () => env.document.activeElement?.name,
    press(index, frames = 1) { pad.set(index); for (let i = 0; i < frames; i++) env.frame(); pad.set(index, 0); env.frame(); } };
}
const tiles = [["bar", 0, 0, 100, 40, { bar: true }], ["a1", 0, 100], ["a2", 120, 100], ["b1", 0, 160], ["b2", 120, 160], ["gone", 60, 130, 0, 0]];

test("directions walk to the nearest control on that side", t => {
  const p = page(t, [fakePad()], tiles, (log, els) => ({ first: () => els.a1 }));
  p.env.frame();
  p.press(13);
  assert.equal(p.at(), "a1", "The first step shows where you are");
  p.press(15); assert.equal(p.at(), "a2");
  p.press(13); assert.equal(p.at(), "b2");
  p.press(14); assert.equal(p.at(), "b1");
  p.press(13); assert.equal(p.at(), "b1", "Nothing below");
  p.press(12); assert.equal(p.at(), "a1");
  p.press(12); assert.equal(p.at(), "bar", "The fixed bar is the last resort");
  p.press(13); assert.equal(p.at(), "a1");
  // The stick does the same, and repeats while it is held.
  p.pads[0].stick(1); p.env.frame(); assert.equal(p.at(), "a2");
  p.pads[0].stick(0, 1); p.env.frame(); assert.equal(p.at(), "b2");
  p.els.b2.focus(); p.pads[0].stick(0); p.env.frame();
  p.els.a1.focus(); p.pads[0].set(13);
  for (let i = 0; i < 10; i++) p.env.frame();
  assert.equal(p.at(), "b1");
  assert.equal(p.env.document.documentElement.dataset.inputMode, "gamepad");
});

test("holding a direction repeats after a pause", t => {
  const p = page(t, [fakePad()], Array.from({ length: 9 }, (_, i) => ["r" + i, 0, i * 50]), (log, els) => ({ first: () => els.r0 }));
  p.env.frame(); p.press(13);
  p.pads[0].set(13);
  p.env.frame(); assert.equal(p.at(), "r1");
  for (let i = 0; i < 20; i++) p.env.frame();
  assert.equal(p.at(), "r1");
  for (let i = 0; i < 20; i++) p.env.frame();
  assert.ok(["r3", "r4"].includes(p.at()), p.at());
});

test("a button on a tile is one step sideways, and rows stay one step apart", () => {
  const box = (left, top, width, height) => ({ rect: { left, top, right: left + width, bottom: top + height } });
  const tile = box(0, 0, 300, 220), star = box(250, 8, 42, 42), next = box(314, 0, 300, 220), below = box(0, 234, 300, 220);
  const list = [star, next, below];
  assert.equal(nearest(tile.rect, list, "right"), star);
  assert.equal(nearest(star.rect, [tile, next, below], "right"), next);
  assert.equal(nearest(tile.rect, list, "down"), below);
  assert.equal(nearest(tile.rect, list, "left"), null);
});

test("A presses, B goes back and the shoulders change section", t => {
  const p = page(t, [fakePad()], tiles, (log, els) => ({ first: () => els.a1 }));
  p.env.frame();
  p.press(0);
  assert.deepEqual([p.at(), p.els.a1.clicks], ["a1", 0], "The first press shows the mark");
  p.press(0, 30);
  assert.equal(p.els.a1.clicks, 1);
  p.press(1); p.press(4); p.press(5); p.press(8);
  assert.deepEqual(p.log, ["back", -1, 1, "back"]);
});

test("another device takes over and the mark waits", t => {
  const p = page(t, [fakePad()], tiles, (log, els) => ({ first: () => els.a1 }));
  const data = p.env.document.documentElement.dataset;
  p.env.frame(); p.press(15);
  assert.equal(data.inputMode, "gamepad");
  p.env.send("pointermove", { movementX: 0, movementY: 0 });
  assert.equal(data.inputMode, "gamepad", "The page moved, not the mouse");
  p.env.send("pointermove", { movementX: 3, movementY: 0 });
  assert.ok(!("inputMode" in data));
  p.els.b1.focus();
  p.press(0);
  assert.equal(p.els.b1.clicks, 0, "The mark comes back before it is pressed");
  p.press(0);
  assert.equal(p.els.b1.clicks, 1);
  p.env.send("keydown", { code: "KeyA" });
  assert.ok(!("inputMode" in data));
});

test("an open dialog keeps focus, and B closes it", t => {
  const p = page(t, [fakePad()], tiles, (log, els) => ({ first: () => els.a1 }));
  p.env.frame(); p.press(13);
  const list = [p.make("shut", 300, 300), p.make("level", 300, 360, 100, 40, { tag: "select", selectedIndex: 0, options: [1, 2] }), p.make("seek", 300, 420, 100, 40, { type: "range", at: 5, stepUp() { this.at++; }, stepDown() { this.at--; } })];
  const dialog = Object.assign(p.container(list), { scrollTop: 0, closed: 0, close() { this.closed++; p.dialogs.length = 0; } });
  p.dialogs.push(dialog);
  p.press(13);
  assert.equal(p.at(), "shut", "Focus moves into the dialog");
  p.press(13);
  assert.equal(p.at(), "level");
  p.press(0);
  assert.equal(list[1].selectedIndex, 1);
  assert.deepEqual(list[1].events, ["input", "change"]);
  p.press(13); p.press(15); p.press(15); p.press(14);
  assert.equal(list[2].at, 6);
  p.press(5);
  p.pads[0].axes[3] = 1; p.env.frame(); p.pads[0].axes[3] = 0;
  assert.ok(dialog.scrollTop > 0);
  p.press(1);
  assert.equal(dialog.closed, 1);
  assert.deepEqual(p.log, []);
});

test("the menu stops with its signal and stands aside when disabled", t => {
  let on = false;
  const p = page(t, [fakePad()], tiles, (log, els) => ({ enabled: () => on, first: () => els.a1 }));
  p.env.frame(); p.press(1); p.press(13);
  assert.deepEqual([p.log.length, p.at()], [0, undefined]);
  on = true;
  p.press(1);
  assert.deepEqual(p.log, ["back"]);
  p.env.ctl.abort();
  assert.equal(p.env.waiting, 0);
  assert.ok(!("inputMode" in p.env.document.documentElement.dataset));
  p.env.send("gamepadconnected");
  assert.equal(p.env.waiting, 0);
});

test("one press never reaches both the menu and the game", t => {
  const pad = fakePad(), p = page(t, [pad], tiles, (log, els) => ({ first: () => els.a1, leaveA: () => true }));
  let begins = 0;
  controls({ pad: new EventTarget(), playing: () => false, overlay: () => false, begin: () => begins++, pause() {}, signal: p.env.signal });
  p.env.frame();
  p.press(0);
  assert.equal(begins, 1, "Nothing is marked, so A starts the game");
  p.press(13); p.press(0);
  assert.deepEqual([begins, p.els.a1.clicks], [1, 1]);
});

// ---- Pages and bundles ----

test("controller styles belong to the pages and appear only with one", () => {
  const read = name => readFileSync(new URL("../src/" + name, import.meta.url), "utf8");
  assert.ok(!/pad-legend|data-input-mode/.test(read("style.css")));
  const css = read("site.css");
  assert.match(css, /\n\.pad-legend\{display:none\}/);
  assert.match(css, /html\[data-input-mode=gamepad\]\{[^@]*\.pad-legend\{position:fixed/);
  assert.ok(!/^import/m.test(read("gamepad.js")), "The engine stands alone");
});

test("Lantern Atlas still builds as one small offline script", async () => {
  const built = await build({
    configFile: false, publicDir: false, envDir: false, logLevel: "error",
    define: { __LANTERN_LICENSE__: '""', __LANTERN_LENS__: '""' },
    build: { target: "es2022", write: false, minify: true, lib: { entry: "src/lantern/play.js", formats: ["iife"], name: "LanternAtlas", fileName: () => "lantern.js" } },
  });
  const output = [built].flat().flatMap(b => b.output);
  assert.equal(output.length, 1);
  const { code } = output[0];
  assert.ok(code.includes("gamepadconnected") && code.length < 1_050_000);
  assert.ok(!/<\/script[\s>]/i.test(code));
});
