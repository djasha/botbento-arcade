// The asset inspector's turntable. library.js imports this only when someone asks
// for a 3D preview, so the library page itself never waits for Three.js.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const largest = 150 * 1024 * 1024;
const fail = (code, message) => Object.assign(Error(message), { code });
// A browser's own exceptions carry a numeric code; ours are words.
const known = error => typeof error.code === "string";

// Each preset sets the same five lights, so a switch never rebuilds a shader.
// `lights` are [colour, strength, x, y, z]; `sky` is [above, below, strength].
export const lightingPresets = {
  // Warm key, cool fill, and a cool and a warm rim from behind.
  studio: {
    environment: .65, exposure: 1, sky: [0xffffff, 0x000000, 0], grid: 0x9fb4d0,
    lights: [[0xffdfb8, 2.2, 3, 4, 2.5], [0xc4d6ff, .7, -4, 1.5, 2], [0x6fb0ff, 3, -2.5, 2.5, -4], [0xffa45c, 1.6, 4, 1.5, -3]],
  },
  // A high neutral sun under a bright sky, so dark metal and carbon keep their detail.
  daylight: {
    environment: 1.25, exposure: 1.08, sky: [0xdcebff, 0x9a9184, 1.9], grid: 0x1d2a38, mirrored: true,
    lights: [[0xfff5e6, 3.4, 2.5, 5, 3], [0xe4eeff, 1.5, -4, 2, 2.5], [0xffffff, 1.4, -2, 3, -4], [0xfff0dc, .9, 4, 1, -2]],
  },
  // Cyan and amber edges over near dark. The rig follows the camera, so they stay edges.
  cyber: {
    environment: .22, exposure: 1.05, sky: [0x1b4a66, 0x2a1405, .5], grid: 0x2be4ff, follow: true,
    lights: [[0x8fa6c8, .45, 1, 3, 3], [0x00d9ff, 2, -4, .6, .8], [0x00e5ff, 6.5, -3.5, 1.8, -2.2], [0xff8c00, 12, 4, 1, -.8]],
  },
};

/** The side of one floor square in metres, for a model whose longest side is `size` metres. */
export function gridStep(size) {
  let step = size < .1 ? .01 : size < 1 ? .1 : 1;
  while (size / step > 30 && Number.isFinite(size)) step *= 10;
  return step;
}

// Poly Haven's CDN, the only host a file list may point at.
const cdn = "https://dl.polyhaven.org/";
const hosted = file => typeof file?.url === "string" && file.url.startsWith(cdn);
const weight = file => file.size > 0 ? file.size : 0;

/**
 * The glTF to preview from a Poly Haven file list (api.polyhaven.com/files/<slug>):
 * 1k, else 2k, with the address of every buffer and texture it names. The buffer
 * often lives in another resolution's folder, so these cannot be guessed from the
 * glTF's own address. Null if the list offers neither in full.
 */
export function polyhavenModel(manifest) {
  for (const resolution of ["1k", "2k"]) {
    const model = manifest?.gltf?.[resolution]?.gltf, include = model?.include ?? {};
    if (!hosted(model) || !/\.gltf$/i.test(model.url) || typeof include !== "object") continue;
    const files = Object.entries(include);
    if (!files.every(([, file]) => hosted(file))) continue;
    return { resolution, url: model.url,
      files: Object.fromEntries(files.map(([path, file]) => [path, file.url])),
      bytes: files.reduce((sum, [, file]) => sum + weight(file), weight(model)) };
  }
  return null;
}

// The Arcade's meshopt worker: its WebAssembly runs there, which the page's own
// security policy would not allow. Started only for a model that needs it.
function meshDecoder() {
  let worker, sequence = 0;
  const pending = new Map();
  const stop = () => {
    for (const job of pending.values()) job.reject(Error("Mesh decoder stopped"));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return {
    supported: true, ready: Promise.resolve(), stop,
    decodeGltfBufferAsync(...args) {
      if (!worker) {
        worker = new Worker(new URL("./mesh-decoder.worker.js", import.meta.url), { type: "module" });
        worker.onmessage = ({ data: { id, bytes, error } }) => {
          const job = pending.get(id);
          pending.delete(id);
          if (error) job?.reject(Error(error));
          else job?.resolve(bytes);
        };
        worker.onerror = stop;
      }
      return new Promise((resolve, reject) => {
        const id = sequence++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, args });
      });
    },
  };
}

/** Fetch a file ourselves, so closing the dialog stops a large download. */
async function download(url, signal, onProgress) {
  let response;
  try {
    response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch (error) {
    throw fail("network", error.message);
  }
  const tooLarge = () => fail("size", "Model is over " + largest + " bytes");
  if (!response.ok) throw fail("http", "The model host answered " + response.status);
  if (Number(response.headers.get("content-length")) > largest) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const parts = [];
  let total = 0;
  try {
    for (const reader = response.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > largest) {
        await reader.cancel();
        throw tooLarge();
      }
      parts.push(value);
      onProgress?.(total);
    }
  } catch (error) {
    throw known(error) ? error : fail("network", error.message);
  }
  return new Blob(parts);
}

// A glTF may write its file names percent-encoded or with a leading "./".
function plain(uri) {
  let name = uri;
  try { name = decodeURIComponent(uri); } catch { /* A stray % is just part of the name. */ }
  return name.replace(/^(\.\/)+/, "");
}

/**
 * Fetch a Poly Haven model whole: the file list, then the glTF and all it names.
 * The loader is handed blob: addresses, so it asks the network for nothing itself
 * and textures pass the page's policy in every browser.
 */
async function polyhavenSource(url, signal, onProgress) {
  const list = await download(url, signal);
  let model = null;
  try { model = polyhavenModel(JSON.parse(await list.text())); } catch { /* Not JSON. */ }
  if (!model) throw fail("manifest", "The file list has no 1k or 2k glTF");
  if (model.bytes > largest) throw fail("size", "Model is over " + largest + " bytes");

  // One failure, or a closed dialog, stops every other download.
  const stop = new AbortController(), abort = () => stop.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const queue = [["", model.url], ...Object.entries(model.files)], blobs = new Map();
  let total = 0;
  async function work() {
    for (let next; (next = queue.shift());) {
      let seen = 0;
      blobs.set(next[0], await download(next[1], stop.signal, bytes => {
        total += bytes - seen;
        seen = bytes;
        if (total > largest) throw fail("size", "Model is over " + largest + " bytes");
        onProgress?.(total, model.bytes);
      }));
    }
  }
  try {
    signal?.throwIfAborted();
    await Promise.all([work(), work(), work(), work()]);
  } catch (error) {
    stop.abort();
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
  }

  const text = await blobs.get("").text();
  let uris;
  try {
    const { buffers = [], images = [] } = JSON.parse(text);
    uris = [...buffers, ...images].map(item => item.uri).filter(uri => uri && !uri.startsWith("data:"));
  } catch (error) {
    throw fail("parse", error.message);
  }
  const missing = uris.find(uri => !blobs.has(plain(uri)));
  if (missing !== undefined) throw fail("parse", "The file list lacks " + missing);
  const local = new Map(uris.map(uri => [uri, URL.createObjectURL(blobs.get(plain(uri)))]));
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(uri => local.get(uri) ?? uri);
  return { data: text, path: "", manager, resolution: model.resolution,
    release: () => { for (const address of local.values()) URL.revokeObjectURL(address); } };
}

// Where the camera first stands: three quarters round and a little above.
const view = new THREE.Vector3(1, .55, 1.25).normalize();
const materialsOf = object => object.material ? [object.material].flat() : [];

/** Free everything a loaded model holds, on the GPU and off it. */
function release(root) {
  const textures = new Set();
  root.traverse(object => {
    object.geometry?.dispose();
    object.skeleton?.dispose();
    if (object.isInstancedMesh) object.dispose();
    for (const material of materialsOf(object)) {
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    texture.source.data?.close?.();
  }
}

/** What the file really holds, in its own units. */
function inspect(gltf) {
  let triangles = 0, meshes = 0;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(object => {
    if (!object.isMesh) return;
    const { index, attributes: { position } } = object.geometry;
    meshes++;
    triangles += Math.floor((index?.count ?? position?.count ?? 0) / 3) * (object.isInstancedMesh ? object.count : 1);
  });
  const box = new THREE.Box3().setFromObject(gltf.scene, true);
  const size = box.getSize(new THREE.Vector3());
  if (box.isEmpty() || !(size.length() > 0) || !Number.isFinite(size.length())) throw fail("parse", "The model has no visible geometry");
  return { box, stats: { triangles, meshes, clips: gltf.animations.map((clip, i) => clip.name || "Clip " + (i + 1)), size: size.toArray() } };
}

/** Each sampled vertex as [distance from the turning axis, height], with the model centred and of radius one. */
function profile(model, centre, radius) {
  let total = 0;
  model.traverse(mesh => { if (mesh.isMesh) total += mesh.geometry.attributes.position?.count ?? 0; });
  const step = Math.max(1, Math.floor(total / 12000)), points = [], point = new THREE.Vector3();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (let i = 0; i < (mesh.geometry.attributes.position?.count ?? 0); i += step) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).sub(centre).divideScalar(radius);
      points.push([Math.hypot(point.x, point.z), point.y]);
    }
  });
  return points;
}

/** The nearest the camera can stand and keep those points in view through a whole turn. */
function fit(points, camera) {
  const sin = view.y, cos = Math.hypot(view.x, view.z);
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const y = 1 / (half * .78), x = Math.hypot(cos, 1 / (half * camera.aspect * .86));
  let distance = 0;
  for (const [around, up] of points) {
    distance = Math.max(distance, up * sin + Math.max(
      around * x,
      up * cos * y + around * Math.abs(cos - sin * y),
      -up * cos * y + around * (cos + sin * y)));
  }
  return distance;
}

// A floor for the model: a contact shadow inside a faint pool of light, painted once.
function shadowDisc() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ink = canvas.getContext("2d"), fade = ink.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, "rgba(0,0,0,.8)");
  fade.addColorStop(.4, "rgba(0,0,0,.55)");
  fade.addColorStop(.72, "rgba(120,146,180,.2)");
  fade.addColorStop(1, "rgba(120,146,180,0)");
  ink.fillStyle = fade;
  ink.fillRect(0, 0, 256, 256);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 64),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false }));
  disc.rotation.x = -Math.PI / 2;
  return disc;
}

// A square grid on the floor that fades towards its rim. `gap` is one square in the scene.
function floorGrid(gap, tenths) {
  const reach = 2.4, pieces = 24, positions = [], colors = [];
  const count = Math.floor(reach / gap);
  for (let i = -count; i <= count; i++) {
    // The middle lines, and every tenth small square, are drawn stronger.
    const strength = i === 0 ? .85 : tenths && i % 10 ? .22 : .5;
    const at = i * gap, half = Math.sqrt(reach * reach - at * at);
    for (let piece = 0; piece < pieces; piece++) {
      for (const along of [piece, piece + 1].map(n => half * (2 * n / pieces - 1))) {
        const alpha = strength * Math.max(0, 1 - (at * at + along * along) / (reach * reach));
        positions.push(at, 0, along);
        colors.push(1, 1, 1, alpha);
      }
    }
  }
  // The same lines a quarter turn round.
  for (let i = 0, n = positions.length; i < n; i += 3) positions.push(positions[i + 2], 0, positions[i]);
  colors.push(...colors);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  const grid = new THREE.LineSegments(geometry,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
  grid.renderOrder = 1;
  return grid;
}

/**
 * Load one model into `mount` and turn it: a GLB at `url`, or with `polyhaven`
 * the glTF listed there. Resolves once the first frame is drawn.
 * Every failure rejects with a `code`, and nothing is left allocated.
 */
export async function createPreview({ mount, url, polyhaven = false, signal, label, front = 1, autoRotate = true,
  lighting = "studio", grid = false, onProgress, onLost }) {
  const source = polyhaven ? await polyhavenSource(url, signal, onProgress)
    : { data: await (await download(url, signal, onProgress)).arrayBuffer(), path: new URL(".", url).href };
  const decoder = meshDecoder();
  let gltf, measured;
  try {
    signal?.throwIfAborted();
    gltf = await new GLTFLoader(source.manager).setMeshoptDecoder(decoder).parseAsync(source.data, source.path);
    signal?.throwIfAborted();
    measured = inspect(gltf);
  } catch (error) {
    decoder.stop();
    if (gltf) release(gltf.scene);
    throw known(error) || signal?.aborted ? error : fail("parse", error.message);
  } finally {
    source.release?.();
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (error) {
    decoder.stop();
    release(gltf.scene);
    throw fail("webgl", error.message);
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .05, 100);
  const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, .04);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  const rig = new THREE.Group(), sky = new THREE.HemisphereLight();
  const lights = lightingPresets.studio.lights.map(() => new THREE.DirectionalLight());
  rig.add(...lights);
  scene.add(rig, sky);

  // Centre the model and scale it into a sphere of radius one.
  const { box, stats } = measured;
  const centre = box.getCenter(new THREE.Vector3()), radius = box.getBoundingSphere(new THREE.Sphere()).radius;
  const pivot = new THREE.Group();
  gltf.scene.position.sub(centre);
  pivot.add(gltf.scene);
  pivot.scale.setScalar(1 / radius);
  const points = profile(gltf.scene, centre, radius);
  const shadow = shadowDisc();
  shadow.position.y = (box.min.y - centre.y) / radius - .004;
  shadow.scale.setScalar(Math.max(.5, ...points.map(([around]) => around)) * 1.3);
  scene.add(pivot, shadow);
  // glTF units are metres.
  const square = gridStep(Math.max(...stats.size));
  const floor = floorGrid(square / radius, square < 1);
  floor.position.y = shadow.position.y + .002;
  scene.add(floor);

  const mixer = gltf.animations.length ? new THREE.AnimationMixer(gltf.scene) : null;
  mixer?.clipAction(gltf.animations[0]).play();

  mount.replaceChildren(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.2;
  controls.maxDistance = 16;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.6;

  let touched = false, dirty = true, frame = 0, last = performance.now(), disposed = false;
  function reset() {
    const distance = fit(points, camera);
    // Damping would carry an earlier drag past the new position.
    controls.enableDamping = false;
    controls.update();
    camera.position.set(view.x, view.y, view.z * front).multiplyScalar(distance);
    controls.target.set(0, 0, 0);
    controls.update();
    controls.enableDamping = true;
    touched = false;
    dirty = true;
  }
  let preset;
  function setLighting(name) {
    preset = lightingPresets[name] ?? lightingPresets.studio;
    preset.lights.forEach(([colour, strength, x, y, z], i) => {
      lights[i].color.set(colour);
      lights[i].intensity = strength;
      // A mirrored sun stays in front of models that face the other way.
      lights[i].position.set(x, y, preset.mirrored ? z * front : z);
    });
    sky.color.set(preset.sky[0]);
    sky.groundColor.set(preset.sky[1]);
    sky.intensity = preset.sky[2];
    scene.environmentIntensity = preset.environment;
    renderer.toneMappingExposure = preset.exposure;
    floor.material.color.set(preset.grid);
    dirty = true;
  }
  function render() {
    rig.rotation.y = preset.follow ? controls.getAzimuthalAngle() : 0;
    renderer.render(scene, camera);
  }
  function setGrid(on) {
    floor.visible = on;
    dirty = true;
  }
  setLighting(lighting);
  setGrid(grid);
  function resize() {
    const width = mount.clientWidth, height = mount.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!touched) reset();
    else dirty = true;
  }
  const observer = new ResizeObserver(resize);
  function draw(now) {
    frame = requestAnimationFrame(draw);
    const delta = Math.min((now - last) / 1000, .1);
    last = now;
    mixer?.update(delta);
    controls.update(delta);
    // A still view costs nothing.
    if (mixer || dirty) {
      render();
      dirty = false;
    }
  }
  const lost = event => {
    event.preventDefault();
    onLost?.();
  };
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", lost);
    controls.dispose();
    mixer?.stopAllAction();
    decoder.stop();
    release(gltf.scene);
    release(shadow);
    release(floor);
    environment.dispose();
    renderer.dispose();
    // Give the context back now; browsers allow only a few at once.
    renderer.forceContextLoss();
    canvas.remove();
  }

  controls.addEventListener("start", () => { touched = true; });
  // The controls also move the camera inside their own input handlers (the wheel does).
  controls.addEventListener("change", () => { dirty = true; });
  canvas.addEventListener("webglcontextlost", lost);
  try {
    resize();
    render();
  } catch (error) {
    dispose();
    throw fail("webgl", error.message);
  }
  observer.observe(mount);
  frame = requestAnimationFrame(draw);

  return {
    stats: source.resolution ? { ...stats, resolution: source.resolution } : stats,
    autoRotate,
    square: square < 1 ? Math.round(square * 100) + " cm" : square + " m",
    setLighting,
    setGrid,
    setAutoRotate(on) { controls.autoRotate = on; },
    setWireframe(on) {
      gltf.scene.traverse(object => {
        for (const material of materialsOf(object)) if ("wireframe" in material) material.wireframe = on;
      });
      dirty = true;
    },
    reset,
    dispose,
  };
}
