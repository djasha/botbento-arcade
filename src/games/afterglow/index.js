import * as THREE from "three";
import { makeAtmosphere } from "./atmosphere.js";
import { makeCity } from "./city.js";
import { centre, createRun, heading, LANE } from "./course.js";
import { createAsset, animateCourier, rigFor } from "./courier.js";
import { makeEffects } from "./effects.js";
import { makeTrack } from "./track.js";
import { meta } from "./meta.js";
import { createMirror } from "../../pbr-craft.js";
import { detailPalette, filmFinish } from "../../world-craft.js";
import { rain } from "./rain.js";

export { createAsset };

export function createGame({ scene, camera, renderer, setDraw, seed, options = {}, quality, reducedMotion, finish, sound }) {
  const high = quality === "high";
  const root = new THREE.Group();
  root.name = "Afterglow";
  scene.add(root);
  const previous = {
    background: scene.background,
    fog: scene.fog,
    near: camera.near,
    far: camera.far,
    fov: camera.fov,
  };
  let effects;
  const run = createRun({
    seed,
    difficulty: options.difficulty,
    finish,
    sound,
    onPickup: (letter) => effects.onPickup(letter),
  });
  const actor = createAsset(options.accent || meta.accent);
  const rig = rigFor(actor);
  root.add(actor);
  const atmosphere = makeAtmosphere(scene, root, seed, high);
  const drawCity = makeCity(root, seed, high);
  const track = makeTrack(root, run.route, seed, high);
  const detail = detailPalette(high);
  const mirror = high && setDraw ? createMirror(renderer, scene, camera, {
    scale: .32, every: 2, hide: [...track.roofs, root.getObjectByName("Molten canal")],
  }) : null;
  const weather = rain(root, actor, track, run.route, detail, mirror, high);
  const restore = filmFinish(renderer, scene, camera, setDraw, high, {
    threshold: 1.42, strength: .31, radius: .62, scale: .45, prepare: () => mirror?.render(),
  });
  effects = makeEffects(root, run, rig, seed, reducedMotion);
  camera.near = 0.083;
  camera.far = 280;

  let clock = 0,
    viewX = 0,
    lift = 0,
    lastAspect = -1;
  function reset() {
    run.reset();
    effects.reset();
    clock = viewX = lift = 0;
  }

  function render(dt, mode) {
    const s = run.state;
    const idle = mode === "ready" || s.time === 0;
    if (mode === "paused" || mode === "ended") dt = 0;
    if (!reducedMotion || !idle) clock += dt;
    const time = reducedMotion ? 0 : clock;
    const x = centre(s.d);
    actor.position.set(x + s.x, 0.039 + s.y, -s.d);
    actor.rotation.y = heading(s.d) - (0.19 * (s.lane * LANE - s.x)) / LANE;
    animateCourier(rig, s, time, idle);
    // A shoulder-height establishing shot settles into a central chase view.
    // Follow the road rather than the torso so the camera never bobs on steps.
    const aspect = camera.aspect;
    const wide = THREE.MathUtils.smoothstep(aspect, 0.48, 1.6);
    if (lastAspect !== aspect) {
      camera.fov = 65 - 13 * wide;
      camera.updateProjectionMatrix();
      lastAspect = aspect;
    }
    const intro = reducedMotion ? 0 : 1 - THREE.MathUtils.smoothstep(s.time, 0, 1.25);
    const reach = 6.45 - 0.92 * wide - 0.39 * intro;
    const shoulder = intro * (0.25 + 1.72 * wide + 0.077 * Math.sin(time * 0.46));
    const easing = 1 - Math.exp(-6 * dt);
    viewX += (s.x - viewX) * easing;
    lift += ((reducedMotion ? 0 : s.y * 0.27 - 0.21 * Math.min(1, s.slide * 7)) - lift) * easing;
    camera.position.set(
      centre(s.d - reach) + viewX * 0.83 + shoulder,
      3.075 + 0.45 * (1 - wide) - 0.69 * intro + lift,
      reach - s.d,
    );
    camera.lookAt(centre(s.d + 7.25) + viewX * 0.48, 1.013 + lift * 0.62, -s.d - 7.25);
    if (!reducedMotion) camera.rotateZ((s.x - viewX) * 0.021);
    weather(time);
    atmosphere.draw(camera, time, x, s.d);
    drawCity(s.d);
    track.draw(s.d);
    effects.draw(time);
  }

  function dispose() {
    if (!root.parent) return;
    restore();
    mirror?.dispose();
    detail.dispose();
    const resources = new Set();
    root.traverse((node) => {
      if (node.geometry) resources.add(node.geometry);
      if (node.material) resources.add(node.material);
      if (node.material?.map) resources.add(node.material.map);
      if (node.isInstancedMesh) resources.add(node);
    });
    for (const item of resources) item.dispose();
    atmosphere.dispose();

    root.removeFromParent();
    scene.background = previous.background;
    scene.fog = previous.fog;
    Object.assign(camera, { near: previous.near, far: previous.far, fov: previous.fov });
    camera.updateProjectionMatrix();
  }

  reset();
  render(0, "ready");
  return { reset, render, update: run.update, status: run.status, inspect: run.inspect, dispose };
}
