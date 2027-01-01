import * as THREE from 'three';
import { stageQuality, touchDevice } from './settings.js';
import { resizeBuffer, softwareRenderer, renderRatio } from './display.js';

const factories = import.meta.glob('./games/*/index.js');
export const gameCode = async id => {
  const load = factories['./games/' + id + '/index.js'];
  if (!load) throw new Error('Unknown world');
  return load();
};
export const loadGame = async (id, lobby = false) => {
  const module = await gameCode(id);
  if (lobby && module.prepareLobby) await module.prepareLobby();
  else await module.prepare?.();
  return module;
};

/**
 * Picks the render scale from measured frame times, one 1.25 s window at a time.
 * Going down is quick. Going up is a trial: when the sharper picture does not hold,
 * the scale returns to where it was and the next trial waits twice as long. A machine
 * that sits between two steps therefore settles instead of resizing back and forth.
 * Frames that miss the target by half or more are not waited out: a second, 0.4 s window
 * takes a step for each one it fills, and ends the long window early.
 */
export function resolutionScale(low) {
  const floor = low ? .65 : .7, REST = 4, LONGEST = 32, TRIAL = 4, RUSH = .4, HEAVY = 1.45;
  let elapsed = 0, count = 0, fast = 0, scale = 1, goal = 0;
  let highRefresh = false, slowFor = 0;
  let rush = 0, rushed = 0, late = 0;
  let stable = 0, wait = REST, trial = 0;
  const step = by => { scale = Math.min(1, Math.max(floor, Math.round((scale + by) * 100) / 100)); };
  let clamped = 0;
  const sample = (dt, minFrameTime = 0) => {
    // The player clamps long frames to 100 ms. Ignore isolated hiccups, but
    // let a sustained run signal overload instead of pinning the largest buffer.
    clamped = dt === .1 ? clamped + 1 : 0;
    if (!(dt > 0) || dt > .1 || clamped === 1) return;
    elapsed += dt;
    if (dt < .0096) fast++;
    count++;
    const heavy = Math.max(minFrameTime, goal || (highRefresh ? 1 / 120 : 1 / 60)) * HEAVY;
    let severe = false;
    rush += dt; rushed++;
    if (dt > heavy) late++;
    if (rush >= RUSH) {
      // Most of its frames must be late: a hitch or two among good ones is not a slow machine.
      severe = rush / rushed > heavy && late * 2 > rushed;
      rush = rushed = late = 0;
    }
    if (elapsed < 1.25 && !severe) return;
    // A busy 120 Hz panel can deliver mostly double intervals even at launch.
    // Recognize a recurring fast cadence without reacting to isolated jitter.
    if (fast >= 8 && fast > count / 8) highRefresh = true;
    if (fast) slowFor = 0;
    else if ((slowFor += elapsed) >= 7.5) highRefresh = false;
    const avg = severe ? Infinity : elapsed / count, budget = goal || (highRefresh ? 1 / 120 : 1 / 60);
    elapsed = count = fast = 0;
    const before = scale;
    // With a measured refresh rate a small sustained miss can be handled earlier
    // and in half steps. Keep the wider margin for inferred targets.
    if (avg > Math.max(minFrameTime, budget * (goal || highRefresh ? 1.08 : 1.18))) {
      if (trial) { wait = Math.min(LONGEST, Math.max(REST * 2, wait * 2)); step(-.05); }
      else {
        // A stall may have been loading. Until a climb has failed, the way back up is twice as quick.
        if (severe && wait <= REST) wait = REST / 2;
        step((goal || highRefresh) && avg < budget * 1.26 ? -.05 : -.1);
      }
      stable = trial = 0;
    } else if (avg < Math.max(minFrameTime * .9, budget * 1.04)) {
      // A trial that lasts earns some of the patience back.
      if (trial && !--trial) wait = Math.max(Math.min(wait, REST), wait / 2);
      if (scale < 1 && ++stable >= wait) { step(.05); stable = 0; trial = TRIAL; }
    } else stable = Math.max(0, stable - 1); // Neither late nor early: not a reason to resize.
    if (scale === before) return;
    // The next verdict is about frames drawn at the new size.
    rush = rushed = late = 0;
    return scale;
  };
  /** Seconds per frame to hold, for a game that knows the display's rate. */
  sample.aim = seconds => {
    if (Math.abs(seconds - goal) > goal * .1) { wait = REST; stable = trial = 0; }
    goal = seconds;
  };
  return sample;
}

export function createStage(canvas, quality = "auto", antialias) {
  const mobileAuto = quality === "auto" && touchDevice();
  quality = stageQuality(globalThis.matchMedia?.("(max-width: 760px)").matches, quality);
  antialias ??= quality === "high";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, alpha: false, powerPreference: mobileAuto ? 'default' : 'high-performance' });
  const software = softwareRenderer(renderer);
  if (software) quality = "low";
  const high = quality === 'high';
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.08, 1800);
  let customDraw = null, stream = null, generation = 0;
  function afterDraw(details, attach) {
    if (!details) return;
    const current = generation;
    stream = async () => {
      await details.start();
      if (generation !== current) return;
      attach?.();
      // A reduced-motion menu may have stopped its animation loop.
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) draw();
    };
  }
  function setDraw(fn) {
    const hadRatio = customDraw?.pixelRatio;
    if (customDraw && customDraw !== fn) customDraw.dispose?.();
    customDraw = fn || null;
    if (hadRatio || customDraw?.pixelRatio) resize();
  }
  const sample = resolutionScale(!high);
  let scale = 1, share = 1, preset;
  /** Lets a game's settings trade sharpness for speed: 0.5 to 1. True when that resized the stage. */
  function limit(value, graphics) {
    const next = Math.min(1, Math.max(.5, Number(value) || 1));
    if (next === share && preset === graphics) return false;
    preset=graphics; share = next; resize();
    return true;
  }
  const pace = seconds => sample.aim(seconds);
  function adapt(dt) {
    const next = sample(dt, customDraw?.minFrameTime);
    if (next) { scale = next; resize(); }
  }
  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const requested = customDraw?.pixelRatio?.(scale, share) ?? scale * share * Math.min(high ? 1.7 : 1.15, window.devicePixelRatio || 1, Math.sqrt((high ? 3200000 : 1300000) / (width * height)));
    // Custom split-screen and postprocessing passes can request their own DPR.
    // Cap the final buffer too, preserving adaptive resolution below the cap.
    const ceiling = mobileAuto ? scale * share * Math.min(1.35, window.devicePixelRatio || 1, Math.sqrt(1100000 / (width * height))) : Infinity;
    const dpr = renderRatio(Math.min(requested, ceiling), width, height, software, preset, scale * share);
    resizeBuffer(renderer, width, height, dpr);
    customDraw?.resize?.(width, height, dpr);
  }
  function draw() {
    if (customDraw?.needsResize) resize();
    if (customDraw) customDraw();
    else renderer.render(scene, camera);
    if (stream) {
      const start = stream;
      stream = null;
      requestAnimationFrame(() => requestAnimationFrame(start));
    }
  }
  function clear() {
    generation++;
    stream = null;
    if (customDraw) {
      customDraw.dispose?.();
      customDraw = null;
    }
    const seen = new Set();
    function release(o) {
      if (!o || seen.has(o)) return;
      seen.add(o);
      o.dispose?.();
    }
    scene.traverse(o => {
      if (o.isInstancedMesh) release(o);
      if (o.isLight && o.shadow) release(o.shadow);
      release(o.geometry);
      if (!o.material) return;
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const value of Object.values(mat)) if (value?.isTexture) release(value);
        for (const u of Object.values(mat.uniforms ?? {})) if (u.value?.isTexture) release(u.value);
        release(mat);
      }
    });
    if (scene.background?.isTexture) release(scene.background);
    release(scene.environment);
    scene.clear();
    scene.fog=null;
    scene.background=scene.environment=null;
  }
  function dispose(){
    clear();renderer.dispose();
  }
  resize();
  return { renderer, scene, camera, resize, adapt, pace, limit, draw, setDraw, afterDraw, clear, dispose, quality };
}
