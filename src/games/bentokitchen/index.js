import { createSimulation, stages, prep, label } from "./sim.js";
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
  const players = [options.character, options.partner ?? options.opponent].map((id, i) => {
    const roster = meta.coop.characters;
    const entry = roster.find((c) => c.id === id) ?? roster[i];
    return { ...entry, accent: !i && options.accent && options.accent !== meta.accent ? options.accent : entry.accent };
  });
  const rank = () => Math.max(0, ...records.values());
  const world = buildWorld(scene, camera, state, players, rank(), quality === "low", reducedMotion);
  const hud = createHud(renderer, camera, state, players);
  const audio = createAudio(options.audible, sound);
  let cpu = 1;
  const last = [{}, {}];
  function capture() {
    last.bridge = state.bridge;
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i];
      last[i].angle = Math.atan2(p.dx, p.dz);
      last[i].x = p.x;
      last[i].z = p.z;
    }
  }
  function reset() {
    sim.reset();
    capture();
    world.reset(rank());
  }
  function update(dt, input1, input2) {
    if (state.finished) return;
    capture();
    cpu = input2 == null ? 1 : input1 === null ? 0 : -1;
    sim.step(input1, input2);
    for (const e of state.events) {
      audio.play(e.kind);
      world.react(e);
      const vibrate = options.rumble ?? rumble;
      if (e.kind === "fever") for (const i of [0, 1]) vibrate?.(i, 0.4, 0.57, 240);
      if (["chop", "done", "serve", "dash", "toss"].includes(e.kind))
        vibrate?.(e.slot, 0.17, 0.32, e.kind === "serve" ? 170 : 58);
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
    world.render(dt, mode, alpha, last);
    hud.draw(mode, cpu);
  }
  function status() {
    const seconds = Math.ceil((state.total - state.frame) / 60),
      p = state.chefs[options.localSlot === 1 ? 1 : 0];
    const task = prep[p.hand];
    const hint = task
      ? "Hold Alt at " + label(task[0])
      : p.orderId
        ? "Bring your dish to Serve"
        : state.level === 1
          ? "Toss across · Cross empty-handed"
          : state.frame < 480
            ? "Take food → fill tray A or B → serve"
            : "";
    return {
      score: state.score,
      primary: String(state.served),
      secondary: Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0"),
      progress: state.frame / state.total,
      hint,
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
