import * as THREE from "three";
import { rumblePad } from "../../gamepad.js";
import { createActors } from "./actors.js";
import { prepareMosslight } from "./assets.js";
import { createAudio } from "./audio.js";
import { createEffects, MOON, PEARL, ROSE, SUN } from "./effects.js";
import { createGuide } from "./guide.js";
import { createHud } from "./hud.js";
import { meta } from "./meta.js";
import { createUniforms } from "./shaders.js";
import { createMotion } from "./motion.js";
import { createSimulation, firstHero, modeOf, STEP } from "./sim.js";
import { createAsset } from "./sprites.js";
import { createView } from "./view.js";
import { createWorld } from "./world.js";

export { createAsset, createSimulation, meta };
export const prepare = prepareMosslight;

const lerp = (a, b, t) => a + (b - a) * t, GOLD = [1, .74, .22];

export function createGame({ scene, camera, renderer, stage, setDraw = stage?.setDraw, options = {}, quality = options.quality ?? "high", reducedMotion = options.reducedMotion ?? false, finish = () => {}, sound = () => {}, rumble }) {
  const high = quality === "high", mode = modeOf(options), buzz = options.rumble === false ? null : rumble ?? (options.rumble === true ? rumblePad : options.rumble);
  // The shell supplies fallback cues on browsers without Web Audio.
  const audible = typeof options.audible === "function" ? options.audible : () => Boolean(options.audible);
  const audio = createAudio({ options, audible, canvas: renderer.domElement });
  const sim = createSimulation({ options, finish, sound: name => { if (!audio.live && audible() && !(globalThis.AudioContext || globalThis.webkitAudioContext)) sound(name); } });
  const U = createUniforms(high), root = new THREE.Group();
  root.name = "Mosslight"; scene.add(root);
  if (reducedMotion) U.uWind.value = .3;
  const fx = createEffects(root, U, { high, reducedMotion }), actors = createActors({ root, U, fx, accent: options.accent, reducedMotion });
  const world = createWorld({ scene, renderer, U, fx, sim, high });
  // Slot 0 plays Pip unless its player picked Lumi.
  const swap = firstHero(options), localHero = (options.localSlot === 1 ? 1 : 0) ^ swap;
  const view = createView({ renderer, scene, camera, U, high, mode, localHero, swap, reducedMotion, prepareEye: world.prepareEye });
  const hud = createHud({ canvas: renderer.domElement, mode, swap }), scratch = new THREE.Vector3();
  setDraw?.(view.draw);

  let time = 0, loaded = -1, live = false;
  const queue = [], motion = createMotion(sim), lit = [null, null], guide = createGuide(fx, reducedMotion);
  const slotOf = hero => mode === "solo" ? (hero === sim.active ? 0 : -1) : mode === "online2p" ? (hero === localHero ? 0 : -1) : hero ^ swap;
  const shakePad = (hero, strong, weak, ms) => {
    const slot = slotOf(hero);
    if (slot >= 0 && typeof buzz === "function") buzz(slot, strong, weak, ms);
  };

  function enter() {
    if (loaded === sim.chapter) return;
    loaded = sim.chapter; world.load(sim.def); view.warm();
    view.cut(); guide.clear(); for (const a of actors) a.reset();
  }

  function react(e) {
    const c = e.hero === undefined ? PEARL : e.hero ? MOON : SUN, actor = actors[e.hero];
    switch (e.kind) {
      case "hop": actor.kick.hop(); fx.ring(e.x, e.y, e.z, .95, c, .5, .7); fx.burst(e.x, e.y + .1, e.z, 5, { color: c, speed: 1.6, up: 1, life: .45, size: .12 }); break;
      case "flutter": actor.kick.flutter(); fx.burst(e.x, e.y, e.z, 10, { color: c, speed: 2.4, up: -.6, life: .6, size: .15 }); fx.ring(e.x, e.y - .1, e.z, .8, c, .4, .8); break;
      case "land": actor.kick.land(e.force); fx.ring(e.x, e.y, e.z, .8 + e.force, c, .6, .5 + e.force * .5); fx.burst(e.x, e.y + .05, e.z, 4 + e.force * 8, { color: [.6, .62, .45], speed: 2.4, up: .8, life: .5, size: .16 }); if (e.force > .4) shakePad(e.hero, .1 + e.force * .2, .15, 60); break;
      case "ledge": actor.kick.hop(); break;
      case "launch": actor.kick.launch(); fx.ring(e.x, e.y, e.z, 2.6, PEARL, .7, 1.2); fx.burst(e.x, e.y, e.z, 26, { color: PEARL, speed: 3.6, up: 6, life: .9 }); view.shake(.35); shakePad(e.hero, .5, .6, 220); break;
      case "spring": {
        const n = 1 + e.combo * .12;
        actor.kick.launch(); actors[e.mate].kick.press();
        fx.ring(e.x, e.y, e.z, 2.1 * n, GOLD, .75, 1.5); fx.ring(e.x, e.y - 1.36, e.z, 3 * n, GOLD, 1, 1.1);
        fx.burst(e.x, e.y, e.z, 22, { color: GOLD, speed: 3, up: 3.6, life: .8, size: .17 });
        for (const h of [e.hero, e.mate]) shakePad(h, .08, .26, 90);
        break;
      }
      case "relic":
        fx.ring(e.x, e.y - .6, e.z, 3.4, GOLD, 1.1, 1.4); fx.burst(e.x, e.y, e.z, 46, { color: GOLD, speed: 3, up: 3.4, fall: -.2, life: 1.5, size: .19 });
        for (const a of actors) a.kick.cheer();
        for (const h of [0, 1]) shakePad(h, .16, .42, 180);
        break;
      case "ping": fx.ring(e.x, e.y, e.z, 2.8, GOLD, .9, 1.1); shakePad(e.hero, .04, .2, 90); break;
      case "cast": actor.kick.cast(); fx.ring(e.x, e.y, e.z, 3.4, c, .75, .9); shakePad(e.hero, .06, .16, 70); break;
      case "turn": fx.burst(e.x, e.y, e.z, 12, { color: PEARL, speed: 2, up: 1.4, life: .5, size: .12 }); break;
      case "light": { const tint = e.type === "sun" ? SUN : e.type === "tide" ? MOON : PEARL; fx.burst(e.x, e.y + 1.2, e.z, 34, { color: tint, speed: 3.6, up: 4, life: 1.1, size: .2 }); fx.ring(e.x, e.y, e.z, 5, tint, 1.1, 1.2); for (const h of [0, 1]) shakePad(h, .25, .4, 160); break; }
      case "link": fx.burst(e.x, e.y, e.z, 26, { color: ROSE, speed: 2.6, up: 2.6, life: 1 }); for (const h of [0, 1]) shakePad(h, .12, .5, 200); break;
      case "plate": fx.ring(e.x, e.y + .1, e.z, 2, PEARL, .6, .9); break;
      case "splash": if (e.water) { fx.ripple(e.x, e.z, 1.5); fx.burst(e.x, e.y + .1, e.z, 34, { color: [.6, .85, .85], speed: 2.6, up: 5.4, fall: 11, life: .9, size: .2 }); } shakePad(e.hero, .35, .3, 160); break;
      case "bubble": fx.ring(e.x, e.y, e.z, 1.6, c, .7, 1); fx.burst(e.x, e.y + .5, e.z, 18, { color: c, speed: 2, up: 2.6, life: .7 }); break;
      case "bump": actor.kick.bump(); fx.burst(e.x, e.y + .5, e.z, 14, { color: [.7, .8, 1], speed: 3, up: 2, life: .6 }); shakePad(e.hero, .55, .3, 200); break;
      case "snore": view.shake(.12); break;
      case "firefly": fx.burst(e.x, e.y, e.z, 14, { color: PEARL, speed: 2.2, up: 2, fall: -.4, life: .8, size: .14 }); shakePad(e.hero, 0, .2, 40); break;
      case "memory": fx.ring(e.x, e.y, e.z, 3, PEARL, 1, 1); fx.burst(e.x, e.y + 1, e.z, 24, { color: PEARL, speed: 1.4, up: 3, fall: -.5, life: 1.4 }); break;
      case "beat": case "chapterEnd": for (const a of actors) a.kick.cheer(); for (const h of sim.heroes) fx.burst(h.x, h.y + .8, h.z, e.kind === "beat" ? 14 : 40, { color: h.hero ? MOON : SUN, speed: 2.6, up: 5, life: 1.2 }); break;
      case "swap": { const h = sim.heroes[e.hero]; fx.ring(h.x, h.y, h.z, 2.4, c, .7, 1.3); fx.burst(h.x, h.y + .6, h.z, 20, { color: c, speed: 2, up: 3, life: .8 }); break; }
    }
    audio.event(e); hud.event(e, sim);
  }

  function update(dt = STEP, input1, input2) {
    if (sim.finished) return;
    motion.remember(); sim.update(STEP, input1, input2); motion.advance(); live = true;
    for (const e of sim.events) queue.push(e);
  }
  function render(dt, state = "play", alpha = 1) {
    if (state === "paused") { audio.mute(); return; }
    const ready = state === "ready" || !live, step = reducedMotion && ready ? dt * .25 : dt;
    time += step; U.uTime.value = time;
    enter();
    audio.frame({ state: ready ? "ready" : state, sim });
    for (const e of queue) react(e);
    queue.length = 0;
    const pose = motion.sample(ready ? 1 : alpha);
    const [pip, lumi] = pose.heroes, joy = !ready && sim.phase !== "play", mood = sim.def.mood;
    fx.begin();
    for (let i = 0; i < 2; i++) {
      const h = pose.heroes[i], under = sim.floorAt(h.x, h.z, h.y + .4, .12);
      const floor = under ? pose.solids[under.id].y : sim.def.water ?? -99;
      actors[i].update(h, {
        time, dt: step, floor, mate: pose.heroes[1 - i], ready, link: pose.link, joy,
        face: ready ? (i ? -.42 : .42) : joy && mood === "sanctuary" ? Math.PI + (i ? .3 : -.3) : i ? -.3 : .3, night: mood === "sanctuary" ? -.45 : 0,
      });
    }
    pose.time = time; pose.dt = step; pose.ended = joy; pose.pip = pip; pose.lumi = lumi; pose.chapter = sim.chapter;
    world.update(pose);
    // The one who is needed sees the way. The companion already knows it.
    guide.update(!ready && sim.call.age > 18 && !(mode === "solo" && sim.call.hero !== sim.active) ? sim.call : null, pose.heroes, step, time);
    // Hidden fireflies wander on their own small loops.
    sim.fireflies.forEach((f, i) => { if (f.got) return; const p = i * 1.7, w = reducedMotion ? .3 : 1; fx.halo(f.x + Math.sin(time * 1.3 + p) * .22 * w, f.y + Math.sin(time * 1.9 + p * 2) * .16 * w, f.z + Math.cos(time * 1.1 + p) * .22 * w, .62, [1, .68, .16], 1.1, (i * .37) % 1); });
    fx.link(pip, lumi, pose.link, time);
    if (pose.link > .5 && Math.random() < step * 40) { const t = Math.random(); fx.spark(lerp(pip.x, lumi.x, t), lerp(pip.y, lumi.y, t) + .8, lerp(pip.z, lumi.z, t), { color: t < .5 ? SUN : MOON, speed: .5, up: 1.4, fall: -.4, life: .9, size: .14 }); }
    fx.beams(sim.beams); if (sim.def.guardian) { const g = sim.def.guardian.ring; fx.snores(pose.rings, g, 6.06, 25); }

    // Two more moving lights for whatever glows brightest nearby.
    lit[0] = lit[1] = null;
    let first = Infinity, second = Infinity;
    for (const device of sim.devices) {
      const d = pose.devices[device.id];
      // Amber follows Pip, mint follows Lumi. Give the matching device a
      // heartbeat inside casting range even before a first successful cast.
      if (!d.on && (d.type === "sun" || d.type === "tide" || d.type === "mirror")) {
        const h = d.type === "sun" ? pip : lumi, reach = d.type === "mirror" ? 2.5 : 3.4;
        if (!h.down && Math.abs(h.y - d.y) < 2 && (h.x - d.x) ** 2 + (h.z - d.z) ** 2 < reach * reach)
          fx.halo(d.x, d.y + 1.4, d.z, 1.8, h === pip ? SUN : MOON, .5 + (reducedMotion ? 0 : .18 * Math.sin(time * 5)));
      }
      if ((!d.on && d.v <= .15) || d.type === "plate" || d.type === "gate" || d.type === "crew") continue;
      const distance = near(d);
      if (distance < first) { second = first; lit[1] = lit[0]; first = distance; lit[0] = d; }
      else if (distance < second) { second = distance; lit[1] = d; }
    }
    for (let i = 0; i < 2; i++) { const d = lit[i], g = U.uGlow.value[2 + i], c = U.uGlowColor.value[2 + i]; if (d) { g.set(d.x, d.y + 1.3, d.z, 7.5); c.setRGB(...(d.type === "sun" ? SUN : d.type === "tide" ? MOON : PEARL)).multiplyScalar((mood === "sanctuary" ? .8 : 1.7) * Math.max(d.v, d.on ? 1 : 0)); } else if (i === 0 && sim.def.exit && joy) { g.set(sim.def.exit.x, sim.def.exit.y + 1.6, sim.def.exit.z, 11); c.setRGB(...SUN).multiplyScalar(3); } else c.setRGB(0, 0, 0); }
    fx.end(step);
    U.uFeet.value.forEach((f, i) => f.set(pose.heroes[i].x, pose.heroes[i].y, pose.heroes[i].z, 1));
    view.update({ pip, lumi, active: sim.active, dt: step, time, ready, ended: state === "ended", mood, chapter: sim.chapter, phase: sim.phase, beat: sim.beat });
    fx.dust.material.uniforms.uMid.value.set((pip.x + lumi.x) / 2, (pip.y + lumi.y) / 2 + 3, (pip.z + lumi.z) / 2 - 8); fx.dust.material.uniforms.uPixel.value = view.pixels();
    hud.render({ sim, heroes: pose.heroes, state: ready ? "ready" : state, view, dt, vector: scratch });
  }
  const near = d => { let q = 1e9; for (const h of sim.heroes) q = Math.min(q, (d.x - h.x) ** 2 + (d.z - h.z) ** 2); return q; };

  function reset() { audio.mute(); sim.reset(); motion.reset(); live = false; queue.length = 0; if (loaded !== sim.chapter) loaded = -1; else { view.cut(); for (const a of actors) a.reset(); fx.clear(); } guide.clear(); hud.reset(sim); }
  let disposed = false;
  enter(); hud.reset(sim);
  return {
    reset, update, render, status: () => sim.status(), inspect: () => ({ ...sim.inspect(), split: view.split }), botPolicy: slot => sim.botPolicy(slot), digest: () => sim.digest(),
    dispose() {
      if (disposed) return;
      disposed = true;
      setDraw?.(null); hud.dispose(); audio.dispose(); world.dispose(); view.draw.dispose();
      const owned = new Set();
      root.traverse(o => {
        if (o.isInstancedMesh) owned.add(o);
        for (const r of [o.skeleton, o.geometry, o.material].flat()) if (r) owned.add(r);
      });
      for (const r of owned) r.dispose();
      scene.remove(root);
    },
  };
}
