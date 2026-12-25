import { kitchenFinish } from "./finish.js";
import { createSimulation, stages, prep, label, wants, nearest, isBistro } from "./sim.js";
import { base, CARD, DAY, SHOP, goal, steps, thirsty, zone } from "./bistro.js";
import { campaign, crops, look } from "./campaign.js";
import { createSave } from "./save.js";
import { createKeys } from "./keys.js";
import { createPanel } from "./panel.js";
import { meta } from "./meta.js";
import { buildWorld } from "./world.js";
import { createHud } from "./hud.js";
import { createAudio } from "./audio.js";
export { createAsset } from "./chefs.js";
export { prepare } from "./assets.js";

// Cosmetic records live for the lifetime of this game module. They never
// enter simulation state, change scores or affect lockstep replays.
const records = new Map();
export function createGame({
  scene,
  camera,
  renderer,
  setDraw,
  stage,
  seed,
  options = {},
  quality,
  reducedMotion = false,
  finish,
  sound,
  rumble,
}) {
  const stageId = options.stageId ?? options.stage ?? options.environment;
  // Only a seat at the real arcade may save, press keys or answer clicks. The
  // replay and spectator pages draw the same game without a sound switch.
  const live = typeof options.audible === "function" && options.mode !== "botvbot",
    shared = options.coopMode === "local2p" || options.mode === "botvbot",
    host = live && !(options.coopMode === "online2p" && options.localSlot === 1);
  const save = createSave(live ? undefined : null);
  // A shared screen records nothing, so it may start from the save directly.
  // Everywhere else the campaign travels as input. See campaign.js.
  const setup = { ...options };
  let stored = null;
  function recall() {
    stored = host ? save.load() : null;
    if (shared) setup.campaign = options.campaign ?? (live ? stored : null) ?? {};
  }
  recall();
  const sim = createSimulation({ seed, stage, options: setup, stageId });
  const { state } = sim;
  const grand = isBistro(state.stageId),
    keys = createKeys(live && !shared ? undefined : null);
  // Only solo can preview a private save. Both online seats must start with
  // the same stall until the host's campaign arrives through lockstep input.
  const online = options.coopMode === "online2p";
  const preview = () => grand && host && !shared && !online && stored && sim.load(stored);
  preview();
  // The chosen accent dresses the player's own chef: seat one here and on a
  // shared screen, and whichever seat this device holds in an online room.
  const mine = online && options.localSlot === 1 ? 1 : 0;
  const custom = /^#[\da-f]{6}$/i.test(options.accent ?? "") && options.accent.toLowerCase() !== meta.accent;
  const players = [options.character, options.partner ?? options.opponent].map((id, i) => {
    const entry = meta.coop.characters.find((c) => c.id === id) ?? meta.coop.characters[i];
    const own = custom && i === mine;
    return { ...entry, custom: own, accent: own ? options.accent : entry.accent };
  });
  const rank = () => Math.max(0, ...records.values(), save.look, grand && host ? look(state.camp) : 0);
  const low = quality === "low",
    you = online ? mine : -1;
  const world = buildWorld(scene, camera, state, players, rank(), low, reducedMotion, you);
  const restore = kitchenFinish(renderer, scene, camera, setDraw, !low);
  const hud = createHud(renderer, camera, state, players, { you, reduced: reducedMotion, views: world.views, lens: world.lens });
  const audio = createAudio(options.audible, sound, { options, tune: grand ? 3 : state.level, low, view: renderer?.domElement });
  const seat = online && mine ? 1 : 0;
  function act(id) {
    if (!live) return;
    if (!shared) return keys.want(id);
    if (id === "skip" && state.phaseTick <= CARD.lock) {
      pending[0] = "start";
      return;
    }
    state.events.length = 0;
    sim.tap(id);
    queue.push(...state.events);
    state.events.length = 0;
  }
  // The arcade's own stage picker rebuilds the game, so press its chip.
  function pick(id) {
    const to = id === "rush" ? "harbor-stall" : id;
    renderer.domElement.closest(".stage")?.querySelector('[data-coop-picker] [data-choice="' + to + '"]')?.click();
  }
  const panel = createPanel(renderer?.domElement, {
    state, players, you, online, live, save, act, pick, local: options.coopMode === "local2p", guest: online && !!mine,
  });
  // Only live local samples pass here. Menu commands are ordinary button
  // presses by the time the shell records them or sends them to a peer.
  const pending = ["", ""];
  function mapInput(input, device, slot = 0) {
    if (device === "gamepad" && panel?.reading()) {
      input.x = input.y = 0;
      input.action = input.pressed = input.alt = input.altPressed = false;
      return input;
    }
    if (state.phase === "card") {
      if (device === "gamepad" && input.pressed) pending[slot] = "start";
      if (pending[slot] === "start" && state.phaseTick >= CARD.lock) {
        input.action = input.pressed = true;
        pending[slot] = "";
      }
    } else if (state.phase === "shop") {
      // A half-tilted stick must hold a cursor, not pulse it once per
      // movement tick. The simulation owns the menu repeat delay.
      const x = Math.abs(input.x), y = Math.abs(input.y);
      input.x = x > y && x >= .32 ? Math.sign(input.x) : 0;
      input.y = y >= x && y >= .32 ? Math.sign(input.y) : 0;
      if (device === "gamepad" && input.altPressed) pending[slot] = "close";
      if (pending[slot] === "close" && state.phaseTick + 1 >= SHOP.lock) {
        // In Story, Prep jumps to Start. Confirm on the next sample, even
        // online where the local cursor hasn't caught up with Prep yet.
        input.x = input.y = 0;
        input.alt = input.altPressed = true;
        input.action = input.pressed = false;
        pending[slot] = state.mode === "story" ? "confirm" : "";
      } else if (pending[slot] === "confirm") {
        input.x = input.y = 0;
        input.action = input.pressed = true;
        pending[slot] = "";
      }
    } else pending[slot] = "";
    return input;
  }
  let kept = "saved",
    rev = -1,
    worn = rank();
  /** Every change is saved as soon as it has been drawn. */
  function keep() {
    if (!grand || !host || !(shared || state.linked) || state.phase === "link") return;
    if (state.camp.rev === rev) return;
    rev = state.camp.rev;
    kept = save.commit(state.camp, state.mode);
    if (worn !== rank()) world.dress((worn = rank()));
  }
  function note() {
    if (!live) return options.mode === "botvbot" ? "Demo" : "Replay";
    if (online && mine) return "Visiting P1’s bistro";
    if (grand && state.phase === "link" && state.frame) return "Opening…";
    if (grand && state.frame && !shared && !state.linked) return "Not saved";
    return kept === "newer" ? "Newer save kept" : kept === "session" ? "This visit only" : stored || rev > 0 ? "Saved" : "New bistro";
  }
  const vibrate = options.rumble ?? rumble;
  let cpu = 1,
    behind = 0;
  // Events wait for the next drawn frame. Restoring a save replays thousands of
  // ticks without drawing, and none of those may be heard or seen.
  const queue = [];
  const last = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
  function capture() {
    last.bridge = state.bridge;
    for (let i = 0; i < 2; i++) {
      last[i].x = state.chefs[i].x;
      last[i].z = state.chefs[i].z;
    }
  }
  function reset() {
    recall();
    sim.reset();
    pending.fill("");
    preview();
    keys.reset();
    rev = -1;
    capture();
    queue.length = behind = 0;
    world.reset(rank());
    hud.reset();
    audio.reset();
  }
  function feel(e) {
    if (!vibrate) return;
    if (e.kind === "fever" || e.kind === "star" || e.kind === "wing" || e.kind === "buy") {
      vibrate(0, 0.4, 0.57, 240);
      vibrate(1, 0.4, 0.57, 240);
    } else if (e.kind === "expire") {
      vibrate(0, 0.45, 0.2, 180);
      vibrate(1, 0.45, 0.2, 180);
    } else if (e.kind === "toss") {
      vibrate(e.slot, 0.17, 0.32, 58);
      if (e.to !== undefined) vibrate(e.to, 0.1, 0.42, 90);
    } else if (e.kind === "chop" || e.kind === "done" || e.kind === "dash" || e.kind === "plant" || e.kind === "water") vibrate(e.slot, 0.17, 0.32, 58);
    else if (e.kind === "serve" || e.kind === "harvest") vibrate(e.slot, 0.17, 0.32, 170);
  }
  function update(dt, input1, input2) {
    if (state.finished) return;
    capture();
    cpu = input2 == null ? 1 : input1 === null ? 0 : -1;
    sim.step(input1, input2);
    world.step(queue);
    if (++behind > 30) queue.length = 0;
    for (const e of state.events) {
      queue.push(e);
      feel(e);
    }
    if (live && !shared && behind < 4) keys.tick(state, host && grand ? (stored ?? campaign()) : null, seat);
    if (state.finished && grand) {
      keys.reset();
      if (behind < 31) keep();
      finish?.(sim.result());
    } else if (state.finished) {
      const before = rank();
      records.set(state.stageId, Math.max(records.get(state.stageId) ?? 0, state.stars));
      if (host && behind < 31) save.dress(rank());
      const prize =
        rank() > before ? " · " + ["", "Festival apron", "Petal toque", "Golden toque"][rank()] + " unlocked" : "";
      finish?.({
        score: state.score,
        title: stages[state.level].name,
        detail: state.served + " served · " + state.stars + "/3 stars" + prize,
      });
    }
  }
  let words = "",
    beat = 0;
  function render(dt, mode, alpha = 1) {
    for (let i = 0; i < queue.length; i++) {
      world.react(queue[i]);
      hud.react(queue[i]);
    }
    hud.prepare?.(mode);
    world.render(dt, mode, alpha, last, cpu);
    hud.draw(mode, cpu, alpha, dt, last.bridge + (state.bridge - last.bridge) * alpha);
    audio.frame(mode, state, queue);
    if (mode === "play") keep();
    // Words change slower than frames do.
    if (panel && (mode !== "play" || beat++ % 6 === 0)) {
      words = mode === "play" ? tip(state.chefs[mine]) : "";
      panel.sense();
    }
    panel?.draw(mode, note(), words, stored);
    queue.length = behind = 0;
  }
  // One short line about the next step, in the words on the touch buttons.
  // After three deliveries only the surprises are worth a banner.
  function hint(p) {
    if (state.served > 2 && (!p.hand || p.orderId)) return "";
    if (p.orderId) return "Bring it to Serve";
    if (p.hand) {
      let far = false;
      for (const s of state.stations) {
        if (!wants(state, p, s)) continue;
        if (state.level === 1 && s.x * p.x < 0) far = true;
        else return state.served > 2 ? "" : prep[p.hand] ? "Hold Prep at " + label(s.key) : "Add it to " + label(s.key);
      }
      return far ? "Move and tap Toss to send it across" : "No ticket needs this. Swap it at any bin";
    }
    for (const s of state.stations) if (wants(state, p, s)) return "Pick up " + label(s.key);
    return state.frame > 1200 ? "" : state.level === 1 ? "Toss food across · Cross the bridge empty-handed" : "Take food → fill tray A or B → serve";
  }
  // The same, for a kitchen with a garden and machines.
  const verbs = { board: "Chop", wok: "Fry", pot: "Simmer", brew: "Brew" };
  function bistroHint(p) {
    if (state.phase !== "play") return "";
    const { served } = state.today,
      quiet = state.camp.day > 3 && served > 1;
    const spot = nearest(state, p),
      plot = spot?.key === "plot" && !p.orderId ? state.camp.plots[spot.plot] : null;
    if (plot) {
      const { name } = crops[plot.crop];
      if (!plot.stage) return "Pick / Plate plants " + name + " · Prep changes the seed";
      if (plot.stage === 4) return name + " is ripe! Pick it";
      return thirsty(plot) ? "Water the " + name : name + " is growing";
    }
    if (p.orderId) return served > 2 ? "" : "Bring it to Serve";
    if (p.hand) {
      const part = base(p.hand),
        want = goal(state, part);
      if (!want) return "No ticket needs this. Swap it at any bin";
      if (quiet) return "";
      if (want === part) {
        const tray = state.stations.find((s) => (s.key === "a" || s.key === "b") && wants(state, p, s));
        return tray ? "Add it to " + label(tray.key) : "";
      }
      const [tool] = steps[part],
        pan = state.stations.find((s) => s.key === tool && !s.off);
      return pan?.slots ? "Drop it in a pan and walk away" : "Hold Prep at " + verbs[tool] + (pan && pan.zone !== zone(p.x) ? " in the VIP wing" : "");
    }
    for (const s of state.stations) if (s.key !== "plot" && wants(state, p, s)) return quiet ? "" : "Pick up " + label(s.key === "wok" ? base(s.slots.find((k) => k?.done).item) : s.key);
    return state.camp.day > 1 || state.dayTick > 1500 ? "" : "Take food → fill tray A or B → serve";
  }
  const tip = (p) => (grand ? bistroHint(p) : hint(p));
  const clock = (ticks) => {
    const seconds = Math.ceil(ticks / 60);
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  };
  function status() {
    const left = !grand ? state.total - state.frame : state.mode === "cozy" ? state.limit - state.frame : DAY - state.dayTick;
    return {
      score: state.score,
      primary: String(state.served),
      secondary: left < Infinity ? clock(left) : "∞",
      progress: sim.status().progress,
      // The strip at the bottom says it when there is one.
      hint: panel ? "" : tip(state.chefs[mine]),
    };
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    restore();
    keys.reset();
    panel?.dispose();
    hud.dispose();
    audio.dispose();
    world.dispose();
  }
  capture();
  renderer?.compile?.(scene, camera);
  return { reset, update, render, status, dispose, mapInput, inspect: sim.inspect, botPolicy: sim.botPolicy };
}
