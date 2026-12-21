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
  let customDraw = null;
  function setDraw(fn) {
    if (customDraw && customDraw !== fn) customDraw.dispose?.();
    customDraw = fn || null;
  }
  function resize() {
    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const dpr = Math.min(high ? 1.7 : 1.15, window.devicePixelRatio || 1, Math.sqrt((high ? 3200000 : 1300000) / (width * height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    customDraw?.resize?.(width, height, dpr);
  }
  function draw() {
    if (customDraw) customDraw();
    else renderer.render(scene, camera);
  }
  function clear() {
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
  return { renderer, scene, camera, resize, draw, setDraw, clear, dispose, quality };
}
