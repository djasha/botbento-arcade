import * as T from "three";
import { arena, item } from "./arenas.js";
import { fighter } from "./fighters.js";
import { group, release } from "./assets.js";
import { effects } from "./vfx.js";
import { indicators } from "./hud.js";
import { createSimulation } from "./sim.js";
import { audio } from "./audio.js";

export { prepare } from "./assets.js";
export { createAsset } from "./fighters.js";

export function createGame({ scene, camera, seed, options = {}, quality = "high", reducedMotion = false, finish, sound, rumble }) {
  const original = { fog: scene.fog, fov: camera.fov, far: camera.far };
  const root = group(scene, "Paws & Fury"),
    high = quality === "high";
  const fx = effects(root, high, reducedMotion),
    audioBus = audio(options, sound, rumble);
  const sim = createSimulation({
    seed,
    options,
    finish,
    event(e) {
      fx.emit(e, sim.state.tick);
      audioBus.play(e);
    },
  });
  const s = sim.state,
    neon = s.arena === "neon-dojo",
    ship = s.arena === "sky-galleon";
  const world = arena(root, s.arena, high),
    hud = indicators(root);
  scene.fog = new T.FogExp2(neon ? 0x61278f : ship ? 0xa3e5ff : 0xff9476, neon ? 0.03 : 0.029);
  const key = new T.DirectionalLight(neon ? 0xffdefd : 0xffedcc, 2.05);
  const rim = new T.DirectionalLight(neon ? 0x00eaff : 0xffae71, 2.51);
  key.position.set(-4, 8, 5);
  rim.position.set(2, 4, -6);
  root.add(key, rim, new T.HemisphereLight(neon ? 0xb9dcff : 0xfff4ee, neon ? 0x933bb1 : 0xb7708a, 1.47));
  camera.far = Math.max(220, camera.far);
  const pool = [],
    things = [];
  const heroes = s.players.map((a) => fighter(a.kind, a.id === 0 && a.kind === "bao" ? options.accent : undefined));
  for (const hero of heroes) root.add(hero.root);
  function model(a) {
    if (a.id < 2) return heroes[a.id];
    let rig = pool.find((b) => !b.root.visible && b.root.name === a.kind);
    if (!rig) {
      rig = fighter(a.kind);
      pool.push(rig);
      root.add(rig.root);
    }
    rig.root.visible = true;
    return rig;
  }
  function place(p, y, spin) {
    let m = things.find((b) => !b.visible && b.name === p.kind);
    if (!m) {
      m = item(p.kind);
      things.push(m);
      root.add(m);
    }
    m.visible = true;
    m.position.set(p.x, y + s.tilt * p.x, p.z);
    m.rotation.set(0, spin, s.tilt);
  }
  let time = 0,
    lastMode = "",
    focusX = 0,
    focusZ = 0,
    distance = 0;
  function frame(dt, ready, actors, shake) {
    const aspect = camera.aspect;
    camera.fov = ready ? 35 : 44;
    camera.updateProjectionMatrix();
    if (ready) {
      const d = Math.max(6.19, 7.49 / aspect);
      camera.position.set(0, 1.78, d);
      camera.lookAt(0, 1.13, 0);
      return;
    }
    const left = Math.min(...actors.map((a) => a.x)),
      right = Math.max(...actors.map((a) => a.x));
    const back = Math.min(...actors.map((a) => a.z)),
      front = Math.max(...actors.map((a) => a.z));
    const x = (left + right) / 2,
      z = (front + back) / 2;
    const slope = 0.611,
      cos = Math.cos(slope),
      sin = Math.sin(slope);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    let goal = 12;
    for (const a of actors) {
      const width = Math.abs(a.x - x) + (a.kind === "tanuki" ? 2.2 : 1.5);
      for (const h of [-0.6, a.y + (a.kind === "tanuki" ? 5 : 3.52)]) {
        const height = h - 1.12;
        const depth = (a.z - z) * cos + height * sin;
        goal = Math.max(goal, depth + (Math.max(width / aspect, Math.abs(height * cos - (a.z - z) * sin)) / tan) * 1.12);
      }
    }
    const k = lastMode === "ready" || !distance || reducedMotion ? 1 : 1 - Math.exp(-dt * 6);
    focusX += (x - focusX) * k;
    focusZ += (z - focusZ) * k;
    distance += (goal - distance) * (goal > distance ? Math.min(1, k * 2) : k);
    camera.position.set(focusX + shake, 1.12 + sin * distance, focusZ + cos * distance);
    camera.lookAt(focusX + shake * 0.51, 1.12, focusZ);
  }
  function render(dt, mode) {
    const ready = mode === "ready";
    if (mode === "paused" || mode === "ended") dt = 0;
    const elapsed = reducedMotion ? 0 : dt;
    if (!s.freeze || ready) time += elapsed;
    const actors = ready ? s.players.map((a) => ({ ...a, x: a.id ? 1.18 : -1.18, z: 0 })) : [...s.players, ...s.enemies];
    for (const b of pool) b.root.visible = false;
    for (const m of things) m.visible = false;
    for (const a of actors) {
      const rig = model(a);
      rig.root.visible = !a.respawn;
      rig.root.position.set(a.x, a.y + s.tilt * a.x, a.z);
      rig.root.rotation.y = ready ? (a.id ? -0.66 : 0.66) : Math.atan2(a.dx, a.dz);
      rig.animate(a, time, ready);
      if (a.carry) place({ ...a, kind: a.carry }, a.y + 2.3, time);
    }
    for (const p of s.props) if (!ready || p.x) place(p, 0, 0);
    for (const p of s.shots) place(p, 0.59, time * 9);
    for (const p of s.drops) place(p, 0.132 + 0.124 * Math.sin(time * 4), time * 2.3);
    world.animate(time, s);
    const shake = fx.draw(dt, time, actors, s, ready, heroes, world.lamps);
    frame(dt, ready, actors, shake);
    hud(camera, s, ready);
    lastMode = mode;
  }
  function reset() {
    sim.reset();
    fx.reset();
    distance = time = 0;
  }
  function dispose() {
    audioBus.dispose();
    release(root);
    scene.fog = original.fog;
    camera.fov = original.fov;
    camera.far = original.far;
    camera.updateProjectionMatrix();
  }
  render(0, "ready");
  return { reset, update: sim.update, render, status: sim.status, dispose, inspect: sim.inspect, botPolicy: sim.botPolicy };
}
