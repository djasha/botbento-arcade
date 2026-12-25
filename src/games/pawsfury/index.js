import * as T from "three";
import { hook, inject, rimLight } from "../../pbr-craft.js";
import { detailPalette, filmFinish } from "../../world-craft.js";
import { batchRig } from "../../rig-batch.js";
import { arena, item, lighting } from "./arenas.js";
import { fighter } from "./fighters.js";
import { group, lacquer, release } from "./assets.js";
import { effects } from "./vfx.js";
import { comboHud, indicators } from "./hud.js";
import { createSimulation } from "./sim.js";
import { audio } from "./audio.js";
import { meta } from "./meta.js";
import { pads, tiles, tileRadius } from "./roster.js";

export { prepare } from "./assets.js";
export { createAsset } from "./fighters.js";

const KO_SECONDS = 0.45, SLOW_RATE = 0.24;
const smooth = (t) => t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t);
const hazards = pads.map(([x, z]) => [x, z, 1]);
const dojoHazards = hazards.concat(tiles.map(([x, z]) => [x, z, tileRadius]));

export function createGame({ scene, stage, setDraw = stage?.setDraw, camera, renderer, seed, options = {}, quality = "high", reducedMotion = false, finish, sound, rumble }) {
  const original = { fog: scene.fog, fov: camera.fov, far: camera.far };
  const root = group(scene, "Paws & Fury"),
    high = quality === "high";
  // Leave room for the multisampled arena and boss effects on Auto.
  // Phones use the low preset and keep their full drawing buffer.
  const autoHigh = high && options.settings?.quality === "auto";
  if (autoHigh) stage?.limit?.(.8);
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
  const detail = detailPalette(high), sun = new T.Vector3(...light.rim.at).normalize();
  const world = arena(root, s.arena, high, detail, sun),
    hud = indicators(root),
    combo = comboHud(renderer?.domElement, s.versus, options.coopMode === "solo" && options.mode !== "botvbot", reducedMotion);
  scene.fog = new T.FogExp2(light.fog, light.haze);
  const key = new T.DirectionalLight(light.key.color, light.key.power);
  const rim = new T.DirectionalLight(light.rim.color, light.rim.power);
  key.position.set(...light.key.at);
  rim.position.set(...light.rim.at);
  key.castShadow = high;
  key.position.multiplyScalar(2);
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -11, right: 11, bottom: -10, top: 10, near: .5, far: 40 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .025;
  key.shadow.radius = 2;
  root.add(key, rim, new T.HemisphereLight(light.sky, light.ground, light.fill));
  camera.far = Math.max(220, camera.far);
  const things = [];
  // P1 wears the accent chosen in the menu. The stock accent keeps each fighter's own color.
  const custom = options.accent && options.accent !== meta.accent ? options.accent : undefined;
  const heroes = s.players.map((a) => fighter(a.kind, a.id === 0 ? custom : undefined, true));
  for (const hero of heroes) root.add(hero.root);
  // All six clockworks share a single skin. The active ones occupy the
  // first slots, so small waves submit only the indices they need.
  const squad = group(root, "Clockworks");
  const gears = [], boss = s.versus ? null : fighter("tanuki", undefined, true);
  let skin, indices;
  if (boss) {
    root.add(boss.root);
    for (let i = 0; i < 6; i++) {
      const rig = fighter("gear");
      gears.push(rig);
      squad.add(rig.root);
    }
    skin = batchRig(squad, () => true, lacquer());
    skin.renderOrder = -4;
    indices = skin.geometry.index.count / gears.length;
  }
  // Keep grain fixed to each rigid joint. Mark the gold paint before the
  // hit flash tints the whole skin, so brass stays polished through a combo.
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const m = mesh.material, rgb = mesh.geometry.attributes.color, brass = new T.Color(0xffb42b);
    const metal = new Uint8Array(rgb.count), tint = new T.Color();
    for (let i = 0; i < rgb.count; i++) {
      tint.fromBufferAttribute(rgb, i);
      metal[i] = Math.abs(tint.r - brass.r) + Math.abs(tint.g - brass.g) + Math.abs(tint.b - brass.b) < .001 ? 1 : 0;
    }
    mesh.geometry.setAttribute("brass", new T.BufferAttribute(metal, 1));
    mesh.castShadow = high;
    m.roughness = mesh === skin ? .42 : .76;
    detail(m, mesh === skin ? "steel" : "cloth", { project: "position.xy + position.z * vec2(.48, -.34)", scale: 1.55, bump: .24, cavity: .35, rough: .56 });
    hook(m, "brass", shader => {
      shader.vertexShader = "attribute float brass; varying float vBrass;\n" + inject(shader.vertexShader, "#include <begin_vertex>", "vBrass = brass;");
      shader.fragmentShader = "varying float vBrass;\n" + inject(shader.fragmentShader, "#include <metalnessmap_fragment>",
        "roughnessFactor = mix(roughnessFactor, .17 + .09*gDetail.a, vBrass); metalnessFactor = mix(metalnessFactor, .58, vBrass);");
    });
    rimLight(m, { sun, tint: light.rim.color, cool: 0x947abb, strength: 1.15, power: 3.2, shadowed: false });
  });
  const shelf = group(root, "Props");
  function stock(kind, home = root) {
    const m = item(kind);
    m.visible = false;
    things.push(m);
    home.add(m);
    return m;
  }
  // Build the whole cast and every prop while loading, so no wave or throw stalls a frame.
  // Mirror matches can put both discs or two sets of foxfire in flight.
  for (const [kind, count] of Object.entries({ crate: 3, bomb: 1, chest: 1, star: 5, dumpling: 4, disc: 2, fire: 6 }))
    for (let i = 0; i < count; i++) stock(kind, shelf);
  // The whole shelf is one draw with a joint per prop. Those not in play shrink to nothing.
  batchRig(shelf, () => true, lacquer()).renderOrder = -3;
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
    distance = 0,
    ending = 0,
    pending = 0,
    reveal;
  // The shell draws the result once. Continue just the presentation for a
  // short curtain call, without recording inputs or delaying the finish.
  function curtain() {
    if (!stage?.draw || reducedMotion || !globalThis.requestAnimationFrame) return;
    const duration = s.winner < 0 ? 0.9 : 2.6;
    const overlay = renderer?.domElement?.parentElement?.querySelector("#overlay");
    reveal = overlay?.animate?.([
      { opacity: 0, visibility: "hidden" },
      { opacity: 0, visibility: "hidden", offset: 0.82 },
      { opacity: 1, visibility: "visible" },
    ], { duration: duration * 1000 });
    let last = performance.now();
    function next(now) {
      render(Math.min(0.067, Math.max(0, now - last) / 1000), "ended");
      last = now;
      stage.draw();
      pending = ending < duration ? requestAnimationFrame(next) : 0;
    }
    pending = requestAnimationFrame(next);
  }
  function stopCurtain() {
    if (pending) cancelAnimationFrame(pending);
    reveal?.cancel();
    reveal = undefined;
    pending = ending = 0;
  }
  function frame(dt, ready, actors, shake) {
    const aspect = camera.aspect;
    scene.fog.density = light.haze;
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
    const safe = combo?.bounds, fit = safe?.height && !view.impact && !view.victory;
    const compact = fit && safe.height <= 510;
    const fraction = fit ? Math.max(.32, 1 - (safe.above + safe.below) / safe.height) : 1;
    if (fit) {
      // Shift the optical centre into the gap between stats and controls.
      // Only the vertical fit changes. Portrait keeps the full screen width.
      camera.projectionMatrix.elements[9] = (safe.above - safe.below) / safe.height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    // Keep the deck centred on phones. Elsewhere follow the fight, sizing
    // the shot around the actual eased focus, including during a quick dash.
    const anchored = fit && (compact || aspect < 1);
    const zoomRate = lastMode === "ready" || !distance || reducedMotion ? 1 : 1 - Math.exp(-dt * 6);
    const k = anchored ? 1 : zoomRate;
    focusX += ((anchored ? 0 : (left + right) / 2) - focusX) * k;
    focusZ += ((anchored ? 0 : (front + back) / 2) - focusZ) * k;
    const x = focusX, z = focusZ;
    const slope = compact ? .44 : .611,
      cos = Math.cos(slope),
      sin = Math.sin(slope);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const centre = compact && s.wave === 5 ? 1.65 : 1.12;
    let goal = view.team ? 16 : 12;
    for (const a of actors) {
      if (a.respawn) continue;
      const width = Math.abs(a.x - x) + (a.kind === "tanuki" ? 2.2 : 1.5);
      for (let i = 0; i < 2; i++) {
        const height = (i ? a.y + (a.kind === "tanuki" ? 5 : 3.52) : -0.6) - centre + view.tilt * a.x;
        const depth = (a.z - z) * cos + height * sin;
        goal = Math.max(goal, depth + (Math.max(width / aspect, Math.abs(height * cos - (a.z - z) * sin) / fraction) / tan) * 1.12);
      }
    }
    if (fit) {
      for (const [px, pz, radius] of s.arena === "neon-dojo" ? dojoHazards : hazards) {
        const h = view.tilt * px - centre, d = pz - z + radius;
        const extent = Math.max((Math.abs(px - x) + radius) / aspect, (d * sin - h * cos) / fraction);
        goal = Math.max(goal, d * cos + h * sin + extent * 1.1 / tan);
      }
    }
    distance += (goal - distance) * (goal > distance ? (fit ? 1 : Math.min(1, zoomRate * 2)) : zoomRate);
    // Big hits push in for a beat. The framing above already leaves the margin.
    if (!view.impact && !view.victory) {
      const near = distance * (1 - 0.045 * shake.punch);
      // Pulling back to fit a narrow display must not fog out the fighters.
      if (fit) scene.fog.density *= Math.min(1, 12 / near);
      camera.position.set(focusX + shake.x, centre + sin * near + shake.y, focusZ + cos * near);
      camera.lookAt(focusX + shake.x * 0.51, centre + shake.y * 0.4, focusZ);
      return;
    }
    const pose = view.victory;
    const zoom = view.impact * (1 - pose);
    const aimX = T.MathUtils.lerp(focusX, s.finisher?.x ?? focusX, zoom) * (1 - pose);
    const aimZ = T.MathUtils.lerp(focusZ, s.finisher?.z ?? focusZ, zoom) * (1 - pose);
    const near = distance * (1 - 0.045 * shake.punch - 0.32 * zoom);
    const range = near + (Math.max(6.3, (s.versus ? 4 : 7.4) / aspect) - near) * pose;
    const pitch = slope - pose * 0.46, yaw = pose * 0.13;
    const height = 1.12 + pose * 0.23;
    camera.position.set(aimX + shake.x + Math.sin(yaw) * range * Math.cos(pitch), height + Math.sin(pitch) * range + shake.y,
      aimZ + Math.cos(yaw) * range * Math.cos(pitch));
    camera.lookAt(aimX + shake.x * 0.51, height + shake.y * 0.4, aimZ);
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
    const ended = mode === "ended" && s.ended;
    if (mode === "paused") dt = 0;
    if (ended && lastMode !== "ended") curtain();
    if (ended) ending += reducedMotion ? 0 : dt;
    const slow = ended && s.finisher && !reducedMotion ? KO_SECONDS : 0;
    const celebration = Math.max(0, ending - slow);
    view.impact = slow ? smooth(ending / slow) : 0;
    view.victory = ended && s.winner >= 0 ? (reducedMotion ? 1 : smooth(celebration / 0.65)) : 0;
    view.curtain = celebration;
    const speed = ending < slow ? SLOW_RATE : 1;
    const elapsed = reducedMotion ? 0 : dt;
    if (!s.freeze || ready || ended) time += elapsed * speed;
    // Everything timed in ticks is drawn between the last two, like positions are.
    view.clock = ended ? s.tick + 60 * (Math.min(slow, ending) * SLOW_RATE + celebration) : s.tick - 1 + alpha;
    view.tilt = previousTilt + (s.tilt - previousTilt) * alpha;
    view.team = previousTeam > s.team ? previousTeam + (s.team - previousTeam) * alpha : s.team;
    if (ended) {
      view.team = Math.max(0, s.team - (view.clock - s.tick));
      view.tilt *= 1 - view.victory;
    }
    actors.length = 0;
    for (let i = 0; i < 2; i++) {
      const actor = interpolate(s.players[i], alpha),
        mate = s.players[1 - i];
      if (ready) {
        actor.x = i ? 1.18 : -1.18;
        actor.z = 0;
      }
      actor.victory = (!s.versus || s.winner === i) ? view.victory : 0;
      if (actor.victory) {
        const k = actor.victory;
        actor.x += ((s.versus ? 0 : i ? 1.35 : -1.35) - actor.x) * k;
        actor.z *= 1 - k;
        actor.y *= 1 - k;
        const turn = (s.versus ? 0.13 : i ? -0.17 : 0.31) - actor.angle;
        actor.angle += k * Math.atan2(Math.sin(turn), Math.cos(turn));
      } else if (ended) actor.pose = Math.max(0, actor.pose - (view.clock - s.tick));
      actor.assist = !s.versus && mate.hp <= 0 ? mate.revive : 0;
      actors.push(actor);
    }
    if (!ready) for (let i = 0; i < s.enemies.length; i++) actors.push(interpolate(s.enemies[i], alpha));
    let count = 0;
    if (boss) boss.root.visible = false;
    for (let i = 0; i < things.length; i++) {
      things[i].visible = false;
      things[i].scale.setScalar(0);
    }
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i],
        rig = a.id < 2 ? heroes[a.id] : a.kind === "tanuki" ? boss : gears[count++];
      if (a.id >= 2 && rig.owner !== a.id) {
        rig.owner = a.id;
        rig.settle();
      }
      rig.root.visible = !a.respawn && !(view.victory > 0.5 && !a.victory);
      rig.root.position.set(a.x, a.y + view.tilt * a.x, a.z);
      if (ready) a.angle = a.id ? -0.66 : 0.66;
      rig.root.rotation.y = a.angle;
      const landed = rig.animate(a, time, reducedMotion ? 1 : dt * speed, ready);
      if (landed && !a.respawn) {
        touch.id = a.id;
        touch.x = a.x;
        touch.z = a.z;
        touch.force = landed;
        fx.emit(touch, s.tick);
      }
      if (a.carry && !view.victory) place(a, a.y + 2.3, time, a.carry);
    }
    if (skin) {
      skin.visible = count > 0;
      skin.geometry.setDrawRange(0, count * indices);
    }
    shelf.visible = view.victory < 0.5;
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
    combo?.draw(s, mode === "play" || ending < slow);
    frame(dt, ready, actors, shake);
    // Keep small Fury and boss bars legible when framing the whole deck.
    const height = combo?.bounds.height;
    hud(camera, view, ready || ended, actors, dt, height ? T.MathUtils.clamp(25 * distance / height, 1, 2) : 1);
    if (!ended || lastMode !== "ended") audioBus.frame(mode, s);
    lastMode = mode;
  }
  function reset() {
    stopCurtain();
    lastMode = "";
    sim.reset();
    previousTilt = s.tilt;
    previousTeam = 0;
    fx.reset();
    for (const rig of heroes) rig.settle();
    for (const rig of gears) rig.owner = -1;
    if (boss) boss.owner = -1;
    distance = time = 0;
    audioBus.prime();
  }
  const restore = filmFinish(renderer, scene, camera, setDraw, high, {
    exposure: .96, threshold: 1.75, strength: .24, radius: .46, ceiling: 5, scale: .46,
  });
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    stopCurtain();
    restore();
    key.shadow.dispose();
    detail.dispose();
    combo?.dispose();
    if (autoHigh) stage?.limit?.(1);
    audioBus.dispose();
    release(root);
    scene.fog = original.fog;
    camera.fov = original.fov;
    camera.far = original.far;
    camera.updateProjectionMatrix();
  }
  render(0, "ready");
  renderer?.compile?.(scene, camera);
  // The replay codec spreads fractional movement over ticks. Keep direction
  // on the Special edge itself, even when that tick would have been idle.
  function mapInput(sample) {
    if (sample.altPressed) {
      const { x, y } = sample, magnitude = Math.hypot(x, y);
      const threshold = magnitude * .383;
      sample.x = magnitude > .32 && Math.abs(x) > threshold ? Math.sign(x) : 0;
      sample.y = magnitude > .32 && Math.abs(y) > threshold ? Math.sign(y) : 0;
    }
    return sample;
  }
  return { reset, update, render, mapInput, status: sim.status, dispose, inspect: sim.inspect, botPolicy: sim.botPolicy };
}
