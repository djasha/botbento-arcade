import { resolutionController } from './motion.js';
import * as THREE from 'three';

const factories = import.meta.glob('./games/*/index.js');
export const loadGame = async id => {
  const load = factories['./games/' + id + '/index.js'];
  if (!load) throw new Error('Unknown world');
  const module = await load();
  await module.prepare?.();
  return module;
};

export function createStage(canvas, quality) {
  const high = quality === 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: high, alpha: false, powerPreference: 'high-performance' });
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
    if (customDraw && customDraw !== fn) customDraw.dispose?.();
    customDraw = fn || null;
  }
  const sample = resolutionController(!high);
  let scale = 1, share = 1, preset;
  /** Lets a game's settings trade sharpness for speed: 0.5 to 1. */
  function limit(value, graphics) {
    const next = Math.min(1, Math.max(.5, Number(value) || 1));
    if (next !== share || preset!==graphics) { preset=graphics; share = next; resize(); }
  }
  const pace = seconds => sample.aim(seconds);
  function adapt(dt) {
    const next = sample(dt);
    if (next) { scale = next; resize(); }
  }
  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const dpr = scale * share * (preset ? Math.min(window.devicePixelRatio || 1, ["high","ultra"].includes(preset)?2:preset==="low"?1:1.5) : Math.min(high ? 1.7 : 1.15, window.devicePixelRatio || 1, Math.sqrt((high ? 3200000 : 1300000) / (width * height))));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    customDraw?.resize?.(width, height, dpr);
  }
  function draw() {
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
