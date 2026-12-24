import { createSimulation, stages, prep, label, wants } from "./sim.js";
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
  stage,
  seed,
  options = {},
  quality,
  reducedMotion = false,
  finish,
  sound,
  rumble,
}) {
  const sim = createSimulation({ seed, stage, options, stageId: options.stageId ?? options.stage ?? options.environment });
  const { state } = sim;
  // The chosen accent dresses the player's own chef: seat one here and on a
  // shared screen, and whichever seat this device holds in an online room.
  const online = options.coopMode === "online2p",
    mine = online && options.localSlot === 1 ? 1 : 0;
  const custom = /^#[\da-f]{6}$/i.test(options.accent ?? "") && options.accent.toLowerCase() !== meta.accent;
  const players = [options.character, options.partner ?? options.opponent].map((id, i) => {
    const entry = meta.coop.characters.find((c) => c.id === id) ?? meta.coop.characters[i];
    const own = custom && i === mine;
    return { ...entry, custom: own, accent: own ? options.accent : entry.accent };
  });
  const rank = () => Math.max(0, ...records.values());
  const low = quality === "low",
    you = online ? mine : -1;
  const world = buildWorld(scene, camera, state, players, rank(), low, reducedMotion, you);
  const hud = createHud(renderer, camera, state, players, { you, reduced: reducedMotion, views: world.views, lens: world.lens });
  const audio = createAudio(options.audible, sound, { level: state.level, low, view: renderer?.domElement });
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
    sim.reset();
    capture();
    queue.length = behind = 0;
    world.reset(rank());
    hud.reset();
    audio.reset();
  }
  function feel(e) {
    if (!vibrate) return;
    if (e.kind === "fever" || e.kind === "star") {
      vibrate(0, 0.4, 0.57, 240);
      vibrate(1, 0.4, 0.57, 240);
    } else if (e.kind === "expire") {
      vibrate(0, 0.45, 0.2, 180);
      vibrate(1, 0.45, 0.2, 180);
    } else if (e.kind === "toss") {
      vibrate(e.slot, 0.17, 0.32, 58);
      if (e.to !== undefined) vibrate(e.to, 0.1, 0.42, 90);
    } else if (e.kind === "chop" || e.kind === "done" || e.kind === "dash") vibrate(e.slot, 0.17, 0.32, 58);
    else if (e.kind === "serve") vibrate(e.slot, 0.17, 0.32, 170);
  }
  function update(dt, input1, input2) {
    if (state.finished) return;
    capture();
    cpu = input2 == null ? 1 : input1 === null ? 0 : -1;
    sim.step(input1, input2);
    if (++behind > 30) queue.length = 0;
    for (const e of state.events) {
      queue.push(e);
      feel(e);
    }
    if (state.finished) {
      const before = rank();
      records.set(state.stageId, Math.max(records.get(state.stageId) ?? 0, state.stars));
      const prize =
        rank() > before ? " · " + ["", "Festival apron", "Petal toque", "Golden toque"][rank()] + " unlocked" : "";
      finish?.({
        score: state.score,
        title: stages[state.level].name,
        detail: state.served + " served · " + state.stars + "/3 stars" + prize,
      });
    }
  }
  function render(dt, mode, alpha = 1) {
    for (let i = 0; i < queue.length; i++) {
      world.react(queue[i]);
      hud.react(queue[i]);
    }
    world.render(dt, mode, alpha, last, cpu);
    hud.draw(mode, cpu, alpha, dt, last.bridge + (state.bridge - last.bridge) * alpha);
    audio.frame(mode, state, queue);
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
  function status() {
    const seconds = Math.ceil((state.total - state.frame) / 60);
    return {
      score: state.score,
      primary: String(state.served),
      secondary: Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"),
      progress: state.frame / state.total,
      hint: hint(state.chefs[mine]),
    };
  }
  function dispose() {
    hud.dispose();
    audio.dispose();
    world.dispose();
  }
  capture();
  renderer?.compile?.(scene, camera);
  return { reset, update, render, status, dispose, inspect: sim.inspect, botPolicy: sim.botPolicy };
}
