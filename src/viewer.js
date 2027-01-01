import * as T from "three";
import { resizeBuffer, watchDensity } from "./display.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const views = {
  crumbcircuit: [.91,.52,-1.23],
  coastline: [1.04, .46, -.77],
  apexgt: [.96, .40, -1.02],
  blockzero: [.72, .22, 1.05],
  skyloom: [.59, .93, -.9],
  afterglow: [-.44, .19, -1],
  breakwater: [-1.12, .54, -.72],
  starvault: [1,.68,1.2],
  frostline: [1,.65,-1.1],
  ionwake: [-.77,.66,-1.1],
  ironroad: [-.92,.42,-1.15],
  nitrowash: [-1.0,.36,-1.1],
  iris: [-.43, 1.55, .75],
  "iris-six": [.51, 1.35, .81],
  wreckforge: [.9, .52, -1.1],
  lantern: [.49,.28,1.05],
};

function prepare(model, id) {
  const bounds = new T.Box3().setFromObject(model, true);
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const scale = 2 / Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(scale)) throw Error("This model has no visible geometry.");
  // Turn around the courier's torso, rather than the midpoint of the scarf.
  if (id === "afterglow") center.set(-.19, center.y, .025);
  if (id === "skyloom") center.set(0, .32, .14);
  model.scale.multiplyScalar(scale);
  model.position.sub(center).multiplyScalar(scale);
  model.updateMatrixWorld(true);
  const parts = [];
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (id === "iris" || id === "iris-six") {
      // The original CAD files remain neutral. Preview the in-game finish.
      mesh.material.color.set(0xe7af51);
      mesh.material.metalness = .72;
      mesh.material.roughness = .235;
    }
    const xyz = mesh.geometry.attributes.position.clone().applyMatrix4(mesh.matrixWorld).array;
    parts.push({ xyz, indices: mesh.geometry.index?.array });
  });
  return { parts, floor: (bounds.min.y - center.y) * scale - .01 };
}

// Fit each vertex over a complete yaw rotation, using the initial elevation.
// The horizontal and vertical limits account for perspective at the near edge.
function fit(parts, direction, camera) {
  const sin = direction.y, cos = Math.hypot(direction.x, direction.z);
  const half = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const x = Math.hypot(cos, 1 / (half * camera.aspect * .83));
  const y = 1 / (half * .785);
  let distance = 0;
  for (const { xyz } of parts) {
    for (let i = 0; i < xyz.length; i += 3) {
      const radius = Math.hypot(xyz[i], xyz[i + 2]);
      const height = xyz[i + 1];
      distance = Math.max(distance, height * sin + Math.max(
        radius * x,
        height * cos * y + radius * Math.abs(cos - sin * y),
        -height * cos * y + radius * (cos + sin * y),
      ));
    }
  }
  return distance;
}

// Project the actual footprint once, including holes in the signal rings.
// Weight by height so tyres and boots have a sharper, darker contact patch
// than wings. No frame-by-frame shadow passes or external images.
function contact(parts, floor) {
  const n = 160, width = 3.4, px = n / width;
  const field = new Float32Array(n * n);
  for (const { xyz, indices } of parts) {
    const pos = xyz.slice();
    for (let i = 0; i < pos.length; i += 3) {
      const h = Math.max(0, xyz[i + 1] - floor);
      pos[i] = n / 2 + px * (xyz[i] + .14 * h);
      pos[i + 1] = n / 2 - px * (xyz[i + 2] + .12 * h);
      pos[i + 2] = Math.exp(-3.3 * h);
    }
    const count = indices?.length ?? pos.length / 3;
    for (let j = 0; j < count; j += 3) {
      const a = 3 * (indices?.[j] ?? j);
      const b = 3 * (indices?.[j + 1] ?? j + 1);
      const c = 3 * (indices?.[j + 2] ?? j + 2);
      const ax = pos[a], ay = pos[a + 1], bx = pos[b], by = pos[b + 1], cx = pos[c], cy = pos[c + 1];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < .001) continue;
      const right = Math.min(n - 1, Math.max(ax, bx, cx)), top = Math.min(n - 1, Math.max(ay, by, cy));
      const left = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= top; y++) {
        for (let x = left; x <= right; x++) {
          const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
          const v = ((y - ay) * (bx - ax) - (x - ax) * (by - ay)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const opacity = (1 - u - v) * pos[a + 2] + u * pos[b + 2] + v * pos[c + 2];
          field[y * n + x] = Math.max(field[y * n + x], opacity);
        }
      }
    }
  }

  // Two separable blurs preserve the contact edge inside a broad soft falloff.
  const temp = new Float32Array(n * n);
  function blur(radius) {
    for (let pass = 0; pass < 2; pass++) {
      const input = pass ? temp : field, output = pass ? field : temp;
      for (let y = 0; y < n; y++) {
        let sum = 0;
        for (let x = -radius; x < n; x++) {
          if (x + radius < n) sum += input[y * n + x + radius];
          if (x > radius) sum -= input[y * n + x - radius - 1];
          if (x >= 0) output[x * n + y] = sum / (2 * radius + 1);
        }
      }
    }
  }
  blur(2);
  const sharp = field.slice();
  blur(5);
  blur(7);
  const rgba = new Uint8Array(n * n * 4).fill(255);
  for (let i = 0; i < field.length; i++) rgba[4 * i + 3] = Math.round(106 * sharp[i] + 100 * field[i]);
  const map = new T.DataTexture(rgba, n, n);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const plane = new T.Mesh(new T.PlaneGeometry(width, width), new T.MeshBasicMaterial({
    color: 0x392f2a, transparent: true, depthWrite: false, toneMapped: false, map,
  }));
  plane.position.y = floor;
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

function studio(renderer) {
  const room = new RoomEnvironment();
  const bake = new T.PMREMGenerator(renderer);
  try {
    return bake.fromScene(room, .025, .1, 100, { size: 128 });
  } finally {
    room.traverse(node => { if (node.isInstancedMesh) node.dispose(); });
    room.dispose();
    bake.dispose();
  }
}

function release(scene) {
  const resources = new Set();
  scene.traverse(node => {
    if (node.geometry) resources.add(node.geometry);
    if (node.isInstancedMesh) resources.add(node);
    if (!node.material) return;
    for (const material of [node.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
  scene.clear();
}

export async function mountViewer(canvas, assetURL, { reducedMotion = false, viewId } = {}) {
  // Wait for a complete model before allocating any WebGL or input resources.
  const { scene: model } = await new GLTFLoader().loadAsync(String(assetURL));
  const scene = new T.Scene();
  scene.add(model);
  const camera = new T.PerspectiveCamera(32, 1, .02, 100);
  const { touchAction, cursor } = canvas.style;
  let renderer, environment, controls, resize, visibility, density;
  let disposed = false, visible = true, sized = false, spinning = !reducedMotion, held = false;
  let frame = 0, previous = 0, distance = 0;
  const drawable = () => !disposed && visible && sized && !document.hidden;

  function invalidate() {
    if (drawable() && !frame) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    if (!drawable()) return;
    density?.check(now);
    const dt = previous ? Math.min(.05, (now - previous) * .001) : 0;
    previous = now;
    // Keep the turntable independent of drag inertia so Stop is immediate.
    if (spinning && !held) camera.position.applyAxisAngle(camera.up, -.08 * dt);
    controls.update(dt);
    renderer.render(scene, camera);
    if (spinning && !held) invalidate();
  }
  function refresh() {
    previous = 0;
    if (!drawable()) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else invalidate();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    resize?.disconnect();
    density?.dispose();
    visibility?.disconnect();
    window.removeEventListener("resize", measure);
    document.removeEventListener("visibilitychange", refresh);
    controls?.dispose();
    Object.assign(canvas.style, { touchAction, cursor });
    release(scene);
    scene.environment = null;
    environment?.dispose();
    renderer?.dispose();
    parts = controls = environment = renderer = resize = visibility = null;
  }

  const name = viewId || String(assetURL).split(/[?#]/)[0].split("/").pop().replace(/\.glb$/i, "");
  const direction = new T.Vector3(...(Object.hasOwn(views, name) ? views[name] : views.coastline)).normalize();
  let parts;
  function measure() {
    if (disposed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    sized = w > 0 && h > 0;
    if (!sized) return refresh();
    const zoom = distance ? camera.position.length() / distance : 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    distance = fit(parts, direction, camera);
    camera.position.setLength(distance * zoom);
    controls.minDistance = Math.max(1.5, distance * .33);
    controls.maxDistance = distance * 2.5;
    controls.update(0);
    resizeBuffer(renderer, w, h, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_000_000 / (w * h))));
    refresh();
  }
  function reset() {
    if (disposed) return;
    // Drain residual inertia before restoring the exact three-quarter view.
    controls.enableDamping = false;
    controls.update(0);
    camera.position.copy(direction).multiplyScalar(distance || 4);
    controls.target.set(0, 0, 0);
    controls.update(0);
    controls.enableDamping = !reducedMotion;
    refresh();
  }
  function setSpin(enabled) {
    if (disposed) return;
    spinning = Boolean(enabled);
    refresh();
  }

  try {
    const prepared = prepare(model, name);
    parts = prepared.parts;
    scene.background = new T.Color(0xefeee9);
    scene.add(contact(parts, prepared.floor));
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    renderer.toneMapping = T.NeutralToneMapping;
    renderer.outputColorSpace = T.SRGBColorSpace;
    environment = studio(renderer);
    scene.environment = environment.texture;
    scene.environmentIntensity = .82;
    const key = new T.DirectionalLight(0xffecd4, 1.48);
    key.position.set(-3, 5, -3);
    const rim = new T.DirectionalLight(0xd5e6ff, 1.92);
    rim.position.set(2, 2, 4);
    scene.add(key, rim, new T.HemisphereLight(0xfff8ea, 0x8d90a8, .67));

    camera.position.copy(direction).multiplyScalar(4);
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.rotateSpeed = .71;
    controls.zoomSpeed = .86;
    controls.cursorStyle = "grab";
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = .14;
    controls.touches.ONE = T.TOUCH.ROTATE;
    controls.touches.TWO = T.TOUCH.DOLLY_PAN;
    controls.addEventListener("change", invalidate);
    controls.addEventListener("start", () => { held = true; });
    controls.addEventListener("end", () => { held = false; refresh(); });
    density = watchDensity(measure);
    resize = new ResizeObserver(measure);
    resize.observe(canvas);
    if (typeof IntersectionObserver !== "undefined") {
      visibility = new IntersectionObserver(entries => {
        visible = entries.at(-1)?.isIntersecting ?? false;
        refresh();
      });
      visibility.observe(canvas);
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("resize", measure);
    measure();
    function snapshot(format = "image/png", quality = .92) {
      if (!drawable() || renderer.getContext().isContextLost()) return;
      // Read the current angle in the same frame, without keeping a second
      // WebGL drawing buffer around for everyone who only views the model.
      renderer.render(scene, camera);
      return canvas.toDataURL(format, quality);
    }
    return { reset, dispose, setSpin, snapshot };
  } catch (error) {
    dispose();
    throw error;
  }
}
