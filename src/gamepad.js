// Game controllers for every game and page. No dependencies, and nothing here
// touches the browser until it is called, so the build and the tests can load it.
//
//   readPad(n)       one controller as analog axes and named buttons
//   watchPads(fn)    one shared frame loop with button presses, asleep without a pad
//   createPadMenu()  moves focus around a page or a dialog
//   padBadge()       the letters printed on the player's own buttons
//   rumblePad()      a short dual rumble

export const BUTTONS = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15 };
const bit = name => 1 << BUTTONS[name];
// Directions from either the D-pad or the left stick.
const UP = 1 << 20, DOWN = 1 << 21, LEFT = 1 << 22, RIGHT = 1 << 23;
export const PAD = { A: bit("a"), B: bit("b"), X: bit("x"), Y: bit("y"), LB: bit("lb"), RB: bit("rb"), SELECT: bit("select"), START: bit("start"), UP, DOWN, LEFT, RIGHT };

// ---- Families and badges ----

const families = new Map();
/** "ps", "xbox", "nintendo" or "pad". Firefox drops the leading zero of a vendor number. */
export function padFamily(id = "") {
  id = String(id ?? "");
  let family = families.get(id);
  if (!family) {
    family = /dualsense|dualshock|playstation|sony|\bps[345]\b|\b0?54c\b/i.test(id) ? "ps"
      : /nintendo|joy-?con|switch|\b0?57e\b/i.test(id) ? "nintendo"
        : /xbox|x-box|xinput|\b0?45e\b/i.test(id) ? "xbox" : "pad";
    families.set(id, family);
  }
  return family;
}

const order = ["a", "b", "x", "y", "lb", "rb", "lt", "rt", "start", "select"];
const glyphs = {
  xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Menu", "View"],
  ps: ["✕", "○", "□", "△", "L1", "R1", "L2", "R2", "Options", "Create"],
  nintendo: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "+", "−"],
  pad: ["1", "2", "3", "4", "L1", "R1", "L2", "R2", "Start", "Select"],
};
const meanings = { action: "a", confirm: "a", alt: "b", back: "b", pause: "start", tabprev: "lb", tabnext: "rb", throttle: "rt", brake: "lt" };
/** The label on this family's button. Takes a button ("rt") or what it does ("pause"). */
export function padBadge(action, family = "pad") {
  const name = String(action).toLowerCase();
  if (name === "move" || name === "stick") return "LS";
  if (name === "dpad") return "D-Pad";
  return (glyphs[family] ?? glyphs.pad)[order.indexOf(meanings[name] ?? name)] ?? String(action);
}

// ---- Reading ----

export const DEADZONE = .14, STEERING = 1.45;
const OUTER = .96;  // Worn sticks stop short of 1.
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
/** Travel past the deadzone, 0 to 1, on a curve that leaves room for small corrections. */
export function curve(amount, deadzone = DEADZONE, exponent = STEERING) {
  if (!(amount > deadzone)) return 0;
  return Math.min(1, (amount - deadzone) / Math.max(.01, OUTER - deadzone)) ** exponent;
}
/** A radial deadzone keeps the direction of the stick. Writes x and y into out. */
export function shapeStick(x, y, out, deadzone, exponent) {
  const length = Math.hypot(x, y), scale = length ? curve(length, deadzone, exponent) / length : 0;
  out.x = scale ? x * scale : 0;
  out.y = scale ? y * scale : 0;
  return out;
}

function listPads(nav = globalThis.navigator) {
  // A frame without the gamepad permission throws here.
  try { return nav?.getGamepads?.() ?? null; } catch { return null; }
}
// Some headsets and keyboards announce themselves as gamepads.
const usable = p => p && p.connected !== false && p.buttons?.length >= 4 && p.axes?.length >= 2;
function padAt(n, pads = listPads()) {
  for (let i = 0; i < (pads?.length ?? 0); i++) if (usable(pads[i]) && n-- === 0) return pads[i];
  return null;
}
export function padCount() {
  const pads = listPads();
  let n = 0;
  for (let i = 0; i < (pads?.length ?? 0); i++) if (usable(pads[i])) n++;
  return n;
}
// Keep controller prompts and both input seats on the same trigger mapping.
export function padTriggers(game) {
  return game.coop?.triggers ?? (game.throttle && game.id !== "blockzero" ? "drive" : "buttons");
}
const value = (p, i) => { const b = p.buttons[i]; return b ? Math.max(b.value || 0, b.pressed && !b.value ? 1 : 0) : 0; };
const down = (p, i) => { const b = p.buttons[i]; return Boolean(b && (b.pressed || b.value > .5)); };

const sheets = [], stick = { x: 0, y: 0 };
const none = {};
/**
 * Read connected controller number `index` (0 is player one). Returns null
 * without one. The object is reused by the next call for the same number.
 * triggers: "drive" puts them on y, "buttons" makes them action and alt.
 */
export function readPad(index = 0, { deadzone = DEADZONE, exponent = STEERING, triggers = "drive", out } = none) {
  const p = padAt(index);
  if (!p) return null;
  out ??= sheets[index] ??= {};
  shapeStick(p.axes[0] || 0, p.axes[1] || 0, stick, deadzone, exponent);
  const side = Number(down(p, 15)) - Number(down(p, 14)), rise = Number(down(p, 12)) - Number(down(p, 13));
  const lt = value(p, 6), rt = value(p, 7), drive = triggers === "drive";
  // Braking wins over the throttle, and either trigger over the stick.
  const pull = drive ? (lt > .06 ? -Math.min(1, lt) : rt > .06 ? Math.min(1, rt) : 0) : 0;
  out.index = index;
  out.id = p.id;
  out.family = padFamily(p.id);
  out.x = clamp(side || stick.x, -1, 1);
  out.y = clamp(rise || pull || (stick.y ? -stick.y : 0), -1, 1);
  out.lt = lt;
  out.rt = rt;
  out.action = down(p, 0) || down(p, 2) || down(p, 5) || !drive && down(p, 7);
  out.alt = down(p, 1) || down(p, 3) || down(p, 4) || !drive && down(p, 6);
  out.pause = down(p, 9);
  out.confirm = down(p, 0);
  out.back = down(p, 1) || down(p, 8);
  out.tabPrev = down(p, 4);
  out.tabNext = down(p, 5);
  return out;
}

// ---- Rumble ----

const rumbles = [];
const GAP = 80;
let rumbleEnabled = true;
export function setRumbleEnabled(enabled) {
  if (rumbleEnabled === enabled) return;
  rumbleEnabled = enabled;
  if (enabled) return;
  for (const effect of rumbles) {
    try { effect?.motor.reset?.()?.catch?.(() => {}); } catch {}
  }
  rumbles.length = 0;
}
export function vibrateTouch() {
  if (!rumbleEnabled) return;
  try { globalThis.navigator?.vibrate?.(8); } catch {}
}
/** Returns whether it played. Blows in quick succession share one rumble unless the next is longer. */
export function rumblePad(index, strong, weak, ms, now = performance.now()) {
  if (!rumbleEnabled) return false;
  const last = rumbles[index], time = clamp(Math.round(ms) || 0, 0, 1000);
  if (!time || last && now - last.at < GAP && now >= last.at && time <= last.time) return false;
  try {
    const motor = padAt(index)?.vibrationActuator;
    if (!motor?.playEffect) return false;
    rumbles[index] = { at: now, time, motor };
    motor.playEffect("dual-rumble", { startDelay: 0, duration: time, strongMagnitude: clamp(strong || 0, 0, 1), weakMagnitude: clamp(weak || 0, 0, 1) })?.catch?.(() => {});
    return true;
  } catch { return false; }
}

// Browser indexes can have gaps. Count usable controllers before this one,
// including when the browser has already removed a disconnected controller.
export function padNotice(event, notify, seatFor = slot => slot) {
  const pad = event?.gamepad;
  if (!(pad?.buttons?.length >= 4 && pad.axes?.length >= 2) || !Number.isInteger(pad.index)) return;
  const pads = listPads();
  let slot = 0;
  for (let i = 0; i < pad.index; i++) if (usable(pads?.[i])) slot++;
  if (slot > 1) return;
  const connected = event.type === "gamepadconnected";
  const type = { xbox: "Xbox ", ps: "PlayStation ", nintendo: "Nintendo ", pad: "" }[padFamily(pad.id)];
  notify("P" + (seatFor(slot, connected) + 1) + " " + type + "controller " + (connected ? "connected" : "disconnected"));
  // A disconnected slot may already point at the other player's controller.
  if (connected && padAt(slot, pads)?.index === pad.index) rumblePad(slot, .15, .35, 90);
}

// ---- One frame loop for the page ----

const hubs = new WeakMap();
const TILT = .55, REST = .4;
function maskOf(p, before) {
  let mask = 0;
  const n = Math.min(17, p.buttons.length);
  for (let i = 0; i < n; i++) if (down(p, i)) mask |= 1 << i;
  if (mask & 1 << 12) mask |= UP;
  if (mask & 1 << 13) mask |= DOWN;
  if (mask & 1 << 14) mask |= LEFT;
  if (mask & 1 << 15) mask |= RIGHT;
  // One direction at a time, and it holds until the stick is clearly back.
  const x = p.axes[0] || 0, y = p.axes[1] || 0, ax = Math.abs(x), ay = Math.abs(y);
  if (ax >= ay) { if (ax > (before & (x < 0 ? LEFT : RIGHT) ? REST : TILT)) mask |= x < 0 ? LEFT : RIGHT; }
  else if (ay > (before & (y < 0 ? UP : DOWN) ? REST : TILT)) mask |= y < 0 ? UP : DOWN;
  return mask;
}

function createHub(win) {
  let subs = [];
  const doc = win.document, before = new Map(), ctl = new AbortController(), { signal } = ctl;
  let frame = 0, last = 0, mode = false;
  const event = {
    now: 0, dt: 0, edges: 0, held: 0, scroll: 0, active: false, fresh: false, family: "pad",
    /** True once per press. A press that was taken is gone for whoever comes next. */
    take(mask) { const hit = Boolean(this.edges & mask); this.edges &= ~mask; return hit; },
  };
  const request = () => { if (!frame && !doc?.hidden && win.requestAnimationFrame) frame = win.requestAnimationFrame(tick); };
  // Whatever is down after a break was pressed for something else.
  const resync = () => { before.clear(); last = 0; request(); };
  function setMode(on) {
    mode = on;
    const data = doc?.documentElement?.dataset;
    if (!data) return;
    if (on) data.inputMode = "gamepad";
    else delete data.inputMode;
  }
  function tick(now = 0) {
    frame = 0;
    if (doc?.hidden || !subs.length) return;
    const pads = listPads(win.navigator ?? globalThis.navigator);
    let any = false, edges = 0, held = 0, scroll = 0, woke = false;
    // Controllers report to every visible window. Only the focused one listens.
    const away = win === win.top && doc?.hasFocus?.() === false;
    for (let i = 0; i < (pads?.length ?? 0); i++) {
      const p = pads[i];
      if (!usable(p)) { before.delete(i); continue; }
      any = true;
      const old = before.get(i), mask = maskOf(p, old ?? 0);
      before.set(i, mask);
      if (away) continue;
      const pressed = old === undefined ? 0 : mask & ~old;
      if (pressed || old === undefined && mask) { event.family = padFamily(p.id); woke = true; }
      edges |= pressed;
      held |= mask;
      if (Math.abs(p.axes[3] || 0) > .2 && Math.abs(p.axes[3]) > Math.abs(scroll)) scroll = p.axes[3];
    }
    // Sleep until "gamepadconnected" when the last controller is gone.
    if (!any) { if (mode) setMode(false); before.clear(); last = 0; return; }
    request();
    event.now = now;
    event.dt = last ? Math.min(.1, (now - last) / 1000) : 0;
    last = now;
    event.edges = edges; event.held = held; event.scroll = scroll;
    event.active = woke || Boolean(scroll);
    event.fresh = event.active && !mode;
    if (event.fresh) setMode(true);
    for (const fn of subs) fn(event);
  }
  win.addEventListener?.("gamepadconnected", request, { signal });
  win.addEventListener?.("gamepaddisconnected", e => { before.delete(e.gamepad?.index); request(); }, { signal });
  win.addEventListener?.("pageshow", resync, { signal });
  doc?.addEventListener?.("visibilitychange", () => { if (!doc.hidden) resync(); }, { signal });
  const other = e => {
    // The browser repeats the pointer's place when the page moves under it.
    if (mode && !(e.type === "pointermove" && !e.movementX && !e.movementY)) setMode(false);
  };
  for (const type of ["pointermove", "pointerdown", "keydown", "wheel"]) win.addEventListener?.(type, other, { signal, passive: true, capture: true });
  return {
    add(fn) { subs = [...subs, fn]; request(); },
    remove(fn) {
      const at = subs.indexOf(fn);
      if (at >= 0) subs = subs.filter((_, i) => i !== at);
      if (subs.length) return;
      ctl.abort();
      if (frame) win.cancelAnimationFrame?.(frame);
      frame = 0;
      if (mode) setMode(false);
      hubs.delete(win);
    },
  };
}
/** Call fn(event) every frame while a controller is connected, in order of arrival. */
export function watchPads(fn, { signal, win = globalThis.window } = {}) {
  if (!win || signal?.aborted) return () => {};
  let hub = hubs.get(win);
  if (!hub) hubs.set(win, hub = createHub(win));
  hub.add(fn);
  const stop = () => hub.remove(fn);
  signal?.addEventListener("abort", stop, { once: true });
  return stop;
}

// ---- Moving around a page ----

const focusable = 'a[href],button:not(:disabled),[tabindex="0"],summary,input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';
const sides = [[UP, "up"], [DOWN, "down"], [LEFT, "left"], [RIGHT, "right"]];

/** The nearest place in a direction. from and the list hold { left, top, right, bottom }. */
export function nearest(from, list, way) {
  const flat = way === "left" || way === "right", sign = way === "right" || way === "down" ? 1 : -1;
  const [low, high, sideLow, sideHigh] = flat ? ["left", "right", "top", "bottom"] : ["top", "bottom", "left", "right"];
  const middle = (r, a, b) => (r[a] + r[b]) / 2;
  let best = null, least = Infinity;
  for (const item of list) {
    const r = item.rect, along = (middle(r, low, high) - middle(from, low, high)) * sign;
    if (along <= 1) continue;
    const gap = Math.max(0, sign > 0 ? r[low] - from[high] : from[low] - r[high]);
    const miss = Math.max(0, r[sideLow] - from[sideHigh], from[sideLow] - r[sideHigh]);
    // A button on top of a tile: a step sideways reaches it, a step down goes to the next row.
    const inside = !gap && !miss;
    const score = gap + miss * 2.5 + Math.abs(middle(r, sideLow, sideHigh) - middle(from, sideLow, sideHigh)) * .15 + along * .05 +
      (inside && !flat ? 24 : 0) + (item.far ? 1e5 : 0);
    if (score < least) { least = score; best = item; }
  }
  return best;
}

/**
 * Directions move focus, A presses, B goes back or closes the open dialog and
 * the shoulders call onTab(-1 | 1). The right stick scrolls.
 * root: element or function. enabled: skip a frame when it returns false.
 * first: the element to begin at. leaveA: leave A to the game while nothing is
 * marked. onMove(way, active): return true to handle a step yourself.
 * cycle: shoulders step through every enabled control, including in dialogs.
 * bars: fixed bars that focus enters only when nothing else lies that way.
 */
export function createPadMenu({ root, onBack, onTab, onStart, onMove, onFamily, first, enabled, leaveA, cycle = false, bars = ".top,.tabs", signal, win = globalThis.window } = {}) {
  const doc = win.document;
  let last = null, lastIn, repeat = 0, going = 0, family;
  const dialog = () => [...doc.querySelectorAll("dialog[open]")].at(-1) ?? null;
  const scope = () => dialog() ?? (typeof root === "function" ? root() : root) ?? doc.body;
  const rectOf = el => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom }; };
  const inBar = el => Boolean(bars && el.closest?.(bars));
  function visible(el) {
    const r = el.getBoundingClientRect();
    return !el.disabled && r.right > r.left && r.bottom > r.top && !el.closest?.("[inert]") && el.checkVisibility?.({ visibilityProperty: true }) !== false;
  }
  const places = () => [...scope().querySelectorAll(focusable)].filter(visible);
  function current() {
    const el = doc.activeElement;
    return el && el !== doc.body && el !== doc.documentElement && !el.matches?.("dialog") && scope().contains(el) && visible(el) ? el : null;
  }
  function focus(el) {
    if (!el) return false;
    el.focus({ preventScroll: true, focusVisible: true });
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    last = rectOf(el);
    lastIn = scope();
    return true;
  }
  function start() {
    const list = places(), bottom = win.innerHeight ?? Infinity;
    const onScreen = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < bottom; };
    const wish = dialog() ? null : first?.();
    return focus(wish && visible(wish) && scope().contains(wish) ? wish : list.find(el => !inBar(el) && onScreen(el)) ?? list[0]);
  }
  function step(by) {
    const list = places(), index = list.indexOf(current());
    if (index < 0) return start();
    return focus(list[(index + by + list.length) % list.length]);
  }
  const change = el => { for (const type of ["input", "change"]) el.dispatchEvent(new win.Event(type, { bubbles: true })); };
  function move(way) {
    const active = current();
    if (!dialog() && onMove?.(way, active)) return true;
    if (active?.type === "range" && (way === "left" || way === "right")) {
      way === "left" ? active.stepDown() : active.stepUp();
      change(active);
      return true;
    }
    // Focus is lost when a list is drawn again. Carry on from where it was.
    if (!active && (!last || lastIn !== scope())) return start();
    const from = active ? rectOf(active) : last, bar = active && inBar(active);
    const list = places().filter(el => el !== active).map(el => ({ el, rect: rectOf(el), far: !bar && inBar(el) }));
    const next = nearest(from, list, way);
    return next ? focus(next.el) : active ? false : start();
  }
  function press() {
    const active = current();
    if (!active) return start();
    if (active.matches?.("select")) {
      active.selectedIndex = (active.selectedIndex + 1) % active.options.length;
      change(active);
    } else active.click();
    return true;
  }
  function back() {
    const open = dialog();
    if (open) open.close();
    else onBack?.();
  }
  watchPads(e => {
    if (enabled && !enabled()) { going = 0; last = null; return; }
    if (e.active && family !== e.family) onFamily?.(family = e.family);
    // The first press only shows where you are when another device led here.
    if (e.edges & PAD.A && !(leaveA?.() && (e.fresh || !current())) && e.take(PAD.A)) e.fresh && current() ? focus(current()) : press();
    if (e.take(PAD.B | PAD.SELECT)) back();
    if (onStart && e.take(PAD.START)) onStart();
    if (cycle) {
      if (e.take(PAD.LB)) step(-1);
      if (e.take(PAD.RB)) step(1);
    } else if (onTab && !dialog()) {
      if (e.take(PAD.LB)) onTab(-1);
      if (e.take(PAD.RB)) onTab(1);
    }
    for (const [mask, way] of sides) {
      if (e.take(mask)) { going = mask; repeat = e.now + 380; move(way); break; }
      if (going === mask && e.held & mask && e.now >= repeat) { repeat = e.now + 120; move(way); break; }
    }
    if (!(e.held & going)) going = 0;
    if (e.scroll && e.dt) {
      const view = dialog() ?? scope().querySelector?.(".launch,.result") ?? doc.scrollingElement;
      if (view) view.scrollTop += e.scroll * Math.abs(e.scroll) * 1500 * e.dt;
    }
  }, { signal, win });
  return { move, press, back, focus, current };
}
