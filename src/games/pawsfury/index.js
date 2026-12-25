import * as T from "three";
import { batchRig } from "../../rig-batch.js";
import { arena, item, lighting } from "./arenas.js";
import { fighter } from "./fighters.js";
import { group, lacquer, release } from "./assets.js";
import { effects } from "./vfx.js";
import { indicators } from "./hud.js";
import { createSimulation } from "./sim.js";
import { audio } from "./audio.js";
import { meta } from "./meta.js";

export { prepare } from "./assets.js";
export { createAsset } from "./fighters.js";

export function createGame({ scene, camera, renderer, seed, options = {}, quality = "high", reducedMotion = false, finish, sound, rumble }) {
  const original = { fog: scene.fog, fov: camera.fov, far: camera.far };
  const root = group(scene, "Paws & Fury"),
    high = quality === "high";
  const fx = effects(root, high, reducedMotion);
  const seat = options.localSlot === 1 ? 1 : 0;
  const sim = createSimulation({
    seed,
    options,
    finish(result) {
      const { winner, versus } = sim.state;
      // On one shared screen a duel always has a winner in the room.
      const shared = !versus || options.coopMode === "local2p" || options.mode === "botvbot";
      audioBus.play({ type: winner >= 0 && (shared || winner === seat) ? "win" : "lose" }, sim.state.tick);
      finish?.(result);
    },
    event(e) {
      fx.emit(e, sim.state.tick);
      audioBus.play(e, sim.state.tick);
    },
  });
  const audioBus = audio(options, sound, rumble, sim.state.arena);
  const s = sim.state,
    light = lighting(s.arena);
  const world = arena(root, s.arena, high),
    hud = indicators(root);
  scene.fog = new T.FogExp2(light.fog, light.haze);
  const key = new T.DirectionalLight(light.key.color, light.key.power);
  const rim = new T.DirectionalLight(light.rim.color, light.rim.power);
  key.position.set(...light.key.at);
  rim.position.set(...light.rim.at);
  root.add(key, rim, new T.HemisphereLight(light.sky, light.ground, light.fill));
  camera.far = Math.max(220, camera.far);
  const pool = [],
    things = [];
  // P1 wears the accent chosen in the menu. The stock accent keeps each fighter's own color.
  const custom = options.accent && options.accent !== meta.accent ? options.accent : undefined;
  const heroes = s.players.map((a) => fighter(a.kind, a.id === 0 ? custom : undefined, true));
  for (const hero of heroes) root.add(hero.root);
  function recruit(kind) {
    const rig = fighter(kind, undefined, true);
    rig.root.visible = false;
    pool.push(rig);
    root.add(rig.root);
    return rig;
  }
  const shelf = group(root, "Props");
  function stock(kind, home = root) {
    const m = item(kind);
    m.visible = false;
    things.push(m);
    home.add(m);
    return m;
  }
  // Build the whole cast and every prop while loading, so no wave or throw stalls a frame.
  if (!s.versus) for (let i = 0; i < 7; i++) recruit(i ? "gear" : "tanuki");
  // The counts are the most that 240 bot matches ever had out at once.
  for (const [kind, count] of Object.entries({ crate: 3, bomb: 1, chest: 1, star: 5, dumpling: 4, disc: 1, fire: 3 }))
    for (let i = 0; i < count; i++) stock(kind, shelf);
  // The whole shelf is one draw with a joint per prop. Those not in play shrink to nothing.
  batchRig(shelf, () => true, lacquer()).renderOrder = -3;
  let frames = 0;
  function model(a) {
    if (a.id < 2) return heroes[a.id];
    let spare;
    for (let i = 0; i < pool.length; i++) {
      const rig = pool[i];
      if (rig.root.name !== a.kind) continue;
      if (rig.owner === a.id) spare = rig;
      else if (!spare && rig.seen < frames - 1) spare = rig;
      if (rig.owner === a.id) break;
    }
    spare ??= recruit(a.kind);
    if (spare.owner !== a.id) {
      spare.owner = a.id;
      spare.settle();
    }
    spare.seen = frames;
    return spare;
  }
  function place(p, y, spin, kind = p.kind) {
    let m;
    for (let i = 0; i < things.length && !m; i++) if (!things[i].visible && things[i].name === kind) m = things[i];
    m ??= stock(kind);
    m.visible = true;
    m.scale.setScalar(1);
    m.position.set(p.x, y + view.tilt * p.x, p.z);
    m.rotation.set(0, spin, view.tilt);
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
    let left = Infinity, right = -Infinity, back = Infinity, front = -Infinity;
    for (const a of actors) {
      if (a.respawn) continue;
      left = Math.min(left, a.x);
      right = Math.max(right, a.x);
      back = Math.min(back, a.z);
      front = Math.max(front, a.z);
    }
    if (left > right) left = right = back = front = 0;
    const x = (left + right) / 2,
      z = (front + back) / 2;
    const slope = 0.611,
      cos = Math.cos(slope),
      sin = Math.sin(slope);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    let goal = view.team ? 16 : 12;
    for (const a of actors) {
      if (a.respawn) continue;
      const width = Math.abs(a.x - x) + (a.kind === "tanuki" ? 2.2 : 1.5);
      for (let i = 0; i < 2; i++) {
        const height = (i ? a.y + (a.kind === "tanuki" ? 5 : 3.52) : -0.6) - 1.12;
        const depth = (a.z - z) * cos + height * sin;
        goal = Math.max(goal, depth + (Math.max(width / aspect, Math.abs(height * cos - (a.z - z) * sin)) / tan) * 1.12);
      }
    }
    const k = lastMode === "ready" || !distance || reducedMotion ? 1 : 1 - Math.exp(-dt * 6);
    focusX += (x - focusX) * k;
    focusZ += (z - focusZ) * k;
    distance += (goal - distance) * (goal > distance ? Math.min(1, k * 2) : k);
    // Big hits push in for a beat. The framing above already leaves the margin.
    const near = distance * (1 - 0.045 * shake.punch);
    camera.position.set(focusX + shake.x, 1.12 + sin * near + shake.y, focusZ + cos * near);
    camera.lookAt(focusX + shake.x * 0.51, 1.12 + shake.y * 0.4, focusZ);
  }
  // Render proxies inherit non-moving fields from the simulation. Each
  // object keeps its own history even if a KO changes the enemy array order.
  const history = new WeakMap(), actors = [], view = Object.create(s);
  const touch = { type: "land", id: 0, x: 0, y: 0, z: 0, force: 0 };
  let previousTilt = s.tilt,
    previousTeam = 0;
  function capture(a) {
    let prev = history.get(a);
    if (!prev) {
      prev = { draw: Object.create(a) };
      history.set(a, prev);
    }
    prev.x = a.x;
    prev.y = a.y;
    prev.z = a.z;
    if (a.id !== undefined) prev.angle = Math.atan2(a.dx, a.dz);
    prev.pose = a.pose;
    prev.anim = a.anim;
    prev.wind = a.wind;
    prev.revive = a.revive;
    prev.respawn = a.respawn;
    return prev;
  }
  function update(dt, first, second) {
    previousTilt = s.tilt;
    previousTeam = s.team;
    for (let i = 0; i < 2; i++) capture(s.players[i]);
    for (let i = 0; i < s.enemies.length; i++) capture(s.enemies[i]);
    for (let i = 0; i < s.shots.length; i++) capture(s.shots[i]);
    sim.update(dt, first, second);
  }
  function interpolate(a, alpha) {
    const prev = history.get(a) ?? capture(a);
    const v = prev.draw;
    if (prev.respawn && !a.respawn) alpha = 1;
    v.x = prev.x + (a.x - prev.x) * alpha;
    v.z = prev.z + (a.z - prev.z) * alpha;
    if (a.id !== undefined) {
      v.y = prev.y + (a.y - prev.y) * alpha;
      // Counters only run down. A new move, wind-up or rescue starts at its first tick.
      v.pose = prev.anim === a.anim && prev.pose >= a.pose ? prev.pose + (a.pose - prev.pose) * alpha : a.pose;
      v.wind = prev.wind > a.wind ? prev.wind + (a.wind - prev.wind) * alpha : a.wind;
      v.revive = prev.revive < a.revive ? prev.revive + (a.revive - prev.revive) * alpha : a.revive;
      const delta = Math.atan2(a.dx, a.dz) - prev.angle;
      v.angle = prev.angle + alpha * Math.atan2(Math.sin(delta), Math.cos(delta));
    }
    return v;
  }
  function render(dt, mode, alpha = 1) {
    const ready = mode === "ready";
    if (mode === "paused" || mode === "ended") dt = 0;
    const elapsed = reducedMotion ? 0 : dt;
    frames++;
    if (!s.freeze || ready) time += elapsed;
    // Everything timed in ticks is drawn between the last two, like positions are.
    view.clock = s.tick - 1 + alpha;
    view.tilt = previousTilt + (s.tilt - previousTilt) * alpha;
    view.team = previousTeam > s.team ? previousTeam + (s.team - previousTeam) * alpha : s.team;
    actors.length = 0;
    for (let i = 0; i < 2; i++) {
      const actor = interpolate(s.players[i], alpha),
        mate = s.players[1 - i];
      if (ready) {
        actor.x = i ? 1.18 : -1.18;
        actor.z = 0;
      }
      actor.assist = !s.versus && mate.hp <= 0 ? mate.revive : 0;
      actors.push(actor);
    }
    if (!ready) for (let i = 0; i < s.enemies.length; i++) actors.push(interpolate(s.enemies[i], alpha));
    for (let i = 0; i < pool.length; i++) pool[i].root.visible = false;
    for (let i = 0; i < things.length; i++) {
      things[i].visible = false;
      things[i].scale.setScalar(0);
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i],
        rig = model(a);
      rig.root.visible = !a.respawn;
      rig.root.position.set(a.x, a.y + view.tilt * a.x, a.z);
      if (ready) a.angle = a.id ? -0.66 : 0.66;
      rig.root.rotation.y = a.angle;
      const landed = rig.animate(a, time, reducedMotion ? 1 : dt, ready);
      if (landed && !a.respawn) {
        touch.id = a.id;
        touch.x = a.x;
        touch.z = a.z;
        touch.force = landed;
        fx.emit(touch, s.tick);
      }
      if (a.carry) place(a, a.y + 2.3, time, a.carry);
    }
    for (let i = 0; i < s.props.length; i++) if (!ready || s.props[i].x) place(s.props[i], 0, 0);
    for (let i = 0; i < s.shots.length; i++) place(interpolate(s.shots[i], alpha), 0.59, time * 9);
    for (let i = 0; i < s.drops.length; i++) place(s.drops[i], 0.132 + 0.124 * Math.sin(time * 4), time * 2.3);
    world.animate(time, view);
    const shake = fx.draw(dt, time, actors, view, ready, heroes, world.lamps);
    // The room flares with the biggest moves.
    const flare = reducedMotion ? 0 : shake.flash;
    key.intensity = light.key.power + 1.3 * flare;
    rim.intensity = light.rim.power + 2.6 * flare;
    world.flare(flare);
    frame(dt, ready, actors, shake);
    hud(camera, view, ready, actors, dt);
    audioBus.frame(mode, s);
    lastMode = mode;
  }
  function reset() {
    sim.reset();
    previousTilt = s.tilt;
    previousTeam = 0;
    fx.reset();
    for (const rig of heroes) rig.settle();
    for (const rig of pool) rig.owner = -1;
    distance = time = 0;
    audioBus.prime();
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
  renderer?.compile?.(scene, camera);
  return { reset, update, render, status: sim.status, dispose, inspect: sim.inspect, botPolicy: sim.botPolicy };
}
