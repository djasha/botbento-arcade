import * as THREE from "three";
import { beginWorld, contactMaterial, halos, rimLight } from "../ionwake/surfaces.js";
import { batchAssembly, marketMaterial, canals, BRASS, STONE, SILK, LAMP } from "./market.js";
import { createStory, roles } from "./story.js";
import { CHARACTER_ARCHETYPES as cast, ENVIRONMENTS } from "../../arena-profiles.js";

const pi = Math.PI,
  tau = 2 * pi;
const pbr = (color, metalness = 0, glow = 0) =>
  new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness: metalness ? 0.28 : 0.74,
    emissive: color,
    emissiveIntensity: glow,
  });
function put(parent, obj, x = 0, y = 0, z = 0) {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function mesh(parent, geometry, material, ...pos) {
  const m = put(parent, new THREE.Mesh(geometry, material), ...pos);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const drum = (parent, mat, y, a, b, h, n = 24) => mesh(parent, new THREE.CylinderGeometry(a, b, h, n), mat, 0, y, 0);
const ring = (parent, mat, y, r, w) => mesh(parent, new THREE.TorusGeometry(r, w, 8, 48), mat, 0, y, 0);
export function createAsset(accent = "#11caba") {
  const root = new THREE.Group(),
    gold = pbr(0xf6a638, 0.62, 0.13),
    bronze = pbr(0x71392c, 0.54),
    enamel = pbr(accent, 0.23, 0.56),
    stone = pbr(0xffda99),
    light = pbr(0xffef9d, 0, 0.9);
  root.name = "Sunspire Astrolabe Lantern";
  drum(root, stone, -1.33, 0.82, 1, 0.26, 12);
  drum(root, bronze, -1.16, 0.75, 0.9, 0.12);
  drum(root, gold, -1.04, 0.52, 0.76, 0.14);
  drum(root, enamel, -0.91, 0.36, 0.47, 0.14);
  for (const side of [-1, 1]) {
    drum(root, gold, side * 0.76, 0.22, 0.22, 0.19);
    drum(root, bronze, side * 0.59, 0.34, 0.34, 0.1, 8);
    drum(root, light, side * 0.52, 0.25, 0.25, 0.06, 8);
    drum(root, enamel, side * 0.24, side > 0 ? 0.08 : 0.38, side > 0 ? 0.38 : 0.08, 0.48, 6);
    ring(root, gold, side * 0.42, 0.39, 0.028).rotation.x = pi / 2;
  }
  for (let i = -1; i <= 1; i++) {
    const axis = put(root, new THREE.Group());
    axis.rotation.set(0.24 * i, 0.84 * i, 0.2 * i);
    ring(axis, gold, 0, 0.98, 0.053);
    ring(axis, bronze, 0, 0.89, 0.018);
    for (let j = 0; j < 12; j++) {
      const a = (j * pi) / 6;
      mesh(
        axis,
        new THREE.BoxGeometry(0.078, j % 3 ? 0.12 : 0.24, 0.085),
        j % 3 ? gold : enamel,
        0.93 * Math.sin(a),
        0.93 * Math.cos(a),
      ).rotation.z = -a;
    }
  }
  ring(root, gold, 0, 1.12, 0.046).rotation.x = 1.26;
  for (let j = 0; j < 12; j++) {
    const a = (j * pi) / 6;
    mesh(
      root,
      new THREE.SphereGeometry(0.064, 10, 6),
      light,
      1.12 * Math.cos(a),
      0.34 * Math.sin(a),
      1.066 * Math.sin(a),
    );
    mesh(
      root,
      new THREE.BoxGeometry(0.11, 0.14, 0.09),
      gold,
      0.91 * Math.sin(a),
      -1.33,
      0.91 * Math.cos(a),
    ).rotation.y = a;
  }
  drum(root, gold, 1.06, 0.09, 0.27, 0.22);
  ring(root, gold, 1.28, 0.16, 0.035);
  return root;
}

function traveler(parent, i, accent) {
  const profile = cast[i],
    body = put(parent, new THREE.Group());
  const cloak = pbr(accent || profile.cloak),
    trim = pbr(profile.outfit, 0.16, 0.25),
    dark = pbr(0x231931),
    gold = pbr(0xffb642, 0.33);
  drum(body, cloak, 0.6, 0.27, 0.52, 1, 9);
  drum(body, trim, 0.17, 0.5, 0.53, 0.09, 9);
  drum(body, gold, 0.8, 0.34, 0.36, 0.075);
  drum(body, trim, 1.08, 0.31, 0.42, 0.19, 12);
  drum(body, dark, 1.39, 0.32, 0.3, 0.51, 12);
  for (const d of [-1, 1]) {
    mesh(body, new THREE.SphereGeometry(0.052, 8, 6), trim, d * 0.12, 1.4, 0.3).scale.y = 1.6;
    mesh(body, new THREE.CylinderGeometry(0.12, 0.16, 0.55, 8), cloak, d * 0.36, 0.82).rotation.z = d * 0.38;
    if (i === 3) mesh(body, new THREE.ConeGeometry(0.19, 0.54, 6), trim, d * 0.22, 1.92).rotation.z = -d * 0.46;
  }
  drum(body, cloak, 1.73, [0.24, 0.42, 0.09, 0.28][i], [0.39, 0.43, 0.63, 0.38][i], i === 0 ? 0.6 : 0.27, 10);
  if (i === 1) ring(body, trim, 1.77, 0.36, 0.13).rotation.x = pi / 2;
  drum(body, gold, 1.6, 0.39, 0.39, 0.07);
  mesh(body, new THREE.OctahedronGeometry(0.12), gold, 0, 1.72, 0.4);
  return batchAssembly(body);
}

// Batch repeated masonry, awnings, lanterns and floor inlays by primitive.
function architecture(scene, p, night, port) {
  const shapes = [
    new THREE.BoxGeometry(),
    new THREE.CylinderGeometry(1, 1, 1, 12),
    new THREE.SphereGeometry(1, 20, 12, 0, tau, 0, pi / 2),
    new THREE.ConeGeometry(1, 1, 8),
  ];
  const batches = shapes.map(() => []),
    dummy = new THREE.Object3D();
  const lamps = [];
  function add(k, c, x, y, z, w, h, d, rz = 0, ry = 0, finish = c === gold ? BRASS : STONE) {
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, ry, rz);
    dummy.updateMatrix();
    batches[k].push([dummy.matrix.clone(), new THREE.Color(c), finish]);
    if (finish === LAMP) lamps.push([x, y, z+.27, 0xffb341]);
  }
  const gold = 0xf5ab43,
    stone = port ? 0x633d34 : night ? 0x515080 : 0xffd699,
    trim = night ? 0x867dcc : 0xffe5ad;
  add(0, port ? 0x247c80 : p.ground, 0, -0.45, 0, 130, 0.6, 130);
  for (let j = -10; j <= 10; j++) {
    if (port) add(0, p.ground, 0, -0.11, j, 18, 0.22, 0.96);
    else for (let i = -10; i <= 10; i++) add(0, (i + j) % 3 ? p.ground : stone, i, -0.11, j, 0.985, 0.22, 0.985);
  }
  for (let i = 0; i < 48; i++) {
    const a = (tau * i) / 48;
    for (const r of [2.5, 6.6])
      add(0, i % 2 ? gold : p.accent, r * Math.sin(a), 0.016, r * Math.cos(a), r * 0.124, 0.03, 0.17, 0, a);
  }
  for (let j = -4; j <= 4; j++) {
    const x = j * 5,
      h = 5 + Math.sin(8 * j) * 2;
    add(1, stone, x, h / 2, -17, 2.8, h, 2.8);
    add(2, j % 2 ? gold : p.accent, x, h, -17, 2.65, 3, 2.65);
    add(3, gold, x, h + 3.1, -17, 0.14, 2, 0.14);
    for (const d of [-1, 1]) add(0, p.accent, x + d * 0.7, h - 1.4, -14.33, 0.43, 1.2, 0.18);
    if (port) for (const d of [-1, 1]) add(3, p.accent, d * 13, 4, j * 4, 3, 11 + Math.sin(j) * 4, 3);
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 4;
    for (const d of [-1, 1]) {
      add(1, stone, x + 2 * d, 1.95, -9, 0.32, 3.9, 0.32);
      add(1, gold, x + 2 * d, 3.65, -9, 0.45, 0.22, 0.45);
    }
    for (let j = 0; j < 17; j++) {
      const a = ((j + 0.5) * pi) / 17;
      add(0, j === 8 ? gold : trim, x + 2 * Math.cos(a), 3.8 + 2 * Math.sin(a), -9, 0.61, 0.41, 0.85, a);
    }
    add(0, stone, x, 6.23, -9, 4, 0.49, 0.86);
    add(0, gold, x, 6.51, -9, 4, 0.11, 0.98);
    add(1, 0x71372b, x, 4.9, -9, 0.024, 1.8, 0.024);
    add(1, 0xffb528, x, 3.99, -9, 0.24, 0.65, 0.24, 0, 0, LAMP);
  }
  for (const d of [-1, 1])
    for (let j = -1; j <= 1; j++) {
      const z = j * 5,
        x = d * 8;
      add(0, 0x673629, x, 0.59, z, 2, 1.18, 4.3);
      for (const s of [-1, 1]) add(1, gold, x - d, 2, z + s * 2, 0.063, 4, 0.063);
      for (let k = 0; k < 9; k++) {
        const c = k % 2 ? trim : j === 0 ? p.accent : 0xb42541;
        add(0, c, x, 3.66, z - 2 + k * 0.5, 3.5, 0.17, 0.49, d * 0.29, 0, SILK);
        add(0, c, x - d * 1.65, 2.99, z - 2 + k * 0.5, 0.12, 0.47, 0.49, 0, 0, SILK);
        add(1, k % 2 ? gold : p.accent, x - d * 0.6, 1.42, z - 2 + k * 0.5, 0.21, 0.49, 0.21);
      }
    }
  // A sagging line of silk pennants frames the skyline.
  for (let k = -12; k <= 12; k++) {
    const x = k * 0.69,
      y = 5.37 + x * x * 0.026;
    add(0, 0x6c3e32, x, y, -3, 0.72, 0.034, 0.035, Math.atan(0.052 * x));
    if (k % 2 === 0) add(3, k % 4 ? p.accent : 0xc22e43, x, y - 0.38, -3, 0.31, 0.76, 0.09, pi, 0, SILK);
  }
  const material = marketMaterial(night);
  halos(scene, lamps, 3.6).value = night ? 2.8 : 1.5;
  batches.forEach((rows, i) => {
    shapes[i].setAttribute("finishId", new THREE.InstancedBufferAttribute(Uint8Array.from(rows, row => row[2]), 1));
    const batch = new THREE.InstancedMesh(shapes[i], material, rows.length);
    rows.forEach(([matrix, color], j) => {
      batch.setMatrixAt(j, matrix);
      batch.setColorAt(j, color);
    });
    batch.receiveShadow = batch.castShadow = true;
    scene.add(batch);
  });
}

export function createGame({ scene, camera, renderer, options = {}, quality, reducedMotion, finish, sound }) {
  const story = createStory({ difficulty: options.difficulty, finish, sound });
  const p = ENVIRONMENTS.slice(0, 3).find((e) => e.id === options.environment) || ENVIRONMENTS[0];
  const night = p === ENVIRONMENTS[1],
    port = p === ENVIRONMENTS[2];
  const finishWorld = beginWorld(scene, renderer, night ? 1.04 : .89);
  scene.background = new THREE.Color(p.sky);
  scene.fog = new THREE.FogExp2(p.fog, 0.035);
  scene.add(new THREE.HemisphereLight(p.light, 0xf2a28a, night ? 0.86 : 1.55));
  const sun = put(scene, new THREE.DirectionalLight(p.light, night ? 1.4 : 2.45), -9, 13, -7);
  sun.castShadow = quality === "high";
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 55 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.032;
  sun.shadow.radius = 2.6;
  sun.shadow.camera.updateProjectionMatrix();
  const water = canals(scene, night, port);
  architecture(scene, p, night, port);
  const disk = mesh(
    scene,
    new THREE.SphereGeometry(night ? 2 : 3.1, 36, 20),
    new THREE.MeshBasicMaterial({ color: night ? 0xd1ebff : 0xfff6c3, fog: false }),
    -15,
    12,
    -32,
  );
  disk.castShadow = false;
  const lantern = put(scene, batchAssembly(createAsset(options.accent)), 0, 1.91);
  lantern.scale.setScalar(1.32);
  const beacon = halos(scene, [[0, 2, .36, 0xffb645], [0, 3.25, .16, 0xffde87]], 5.2);
  const brass = new Set();
  lantern.traverse(node => {
    if (node.material?.metalness > .5) brass.add(node.material);
    if (node.material?.emissiveIntensity === .9) node.material.emissiveIntensity = 3.2;
  });
  for (const material of brass) rimLight(material, 0xffce6e, .59);
  const flare = put(scene, new THREE.PointLight(0xffc467, 12, 19), 0, 3);
  const rays = mesh(
    scene,
    new THREE.CylinderGeometry(0.32, 0.11, 30, 20),
    new THREE.MeshBasicMaterial({ color: 0xffee91, transparent: true, opacity: 0.62 }),
    0,
    15,
  );
  rays.castShadow = false;
  const orbits = [1, 2, 3].map((i) => {
    const o = ring(scene, pbr(0xffbb44, 0.4, 0.34), 3, 2 + i * 0.55, 0.038);
    o.rotation.x = i;
    return o;
  });
  const people = cast.map((_, i) => {
    const actor = traveler(scene, i);
    actor.position.set(roles[i][1], 0, roles[i][2]);
    return actor;
  });
  const hero = traveler(
    scene,
    Math.max(
      0,
      cast.findIndex((c) => c.id === options.character),
    ),
    options.accent,
  );
  // Soft contact patches remain visible even without mobile shadow maps.
  const shade = contactMaterial(0x2c1322, .39);
  for (const actor of [...people, hero]) {
    const patch = mesh(actor, new THREE.CircleGeometry(0.8, 24), shade, 0, 0.026);
    patch.rotation.x = -pi / 2;
    patch.castShadow = false;
  }
  const star = mesh(scene, new THREE.OctahedronGeometry(0.34), pbr(0xffc137, 0.1, 1.3));
  star.scale.y = 1.65;
  const dust = new THREE.BufferGeometry(),
    positions = [];
  for (let i = 1; i <= 420; i++) positions.push(Math.sin(i * 72) * 10, (i % 127) / 10, Math.cos(i * 19) * 10);
  dust.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const motes = new THREE.Points(dust, new THREE.PointsMaterial({ size: night ? 0.084 : 0.048, color: 0xfff1ae }));
  scene.add(motes);
  let time = 0;
  function render(dt, mode) {
    if (!reducedMotion) time += dt;
    const s = story.inspect(),
      lit = s.step === 6,
      ready = mode === "ready";
    hero.position.set(s.x, 0, s.z);
    hero.rotation.y = ready ? -0.6 : Math.atan2(s.targetX - s.x, s.targetZ - s.z);
    people.forEach((a, i) => {
      a.rotation.y = Math.atan2(s.x - a.position.x, s.z - a.position.z);
      a.scale.y = 1 + 0.028 * Math.sin(time * 2 + i);
    });
    star.visible = !lit;
    star.rotation.y = time * 2;
    star.position.set(s.targetX, (s.target === 4 ? 4.8 : 2.9) + 0.16 * Math.sin(time * 3), s.targetZ);
    water.value = time;
    beacon.value = lit ? 4.4 : night ? 1.65 : .66;
    rays.visible = lit;
    flare.intensity = lit ? 140 : night ? 48 : 13;
    lantern.rotation.y = time * (lit ? 1.5 : 0.28);
    orbits.forEach((o, i) => {
      o.visible = night || lit;
      o.rotation.y = time * (i + 1) * 0.33;
    });
    motes.rotation.y = time * 0.055;
    motes.position.y = Math.sin(time * 0.42);
    scene.background.set(lit ? 0xffaa64 : p.sky);
    const narrow = camera.aspect < 0.85;
    if (ready) {
      camera.position.set(narrow ? 2.3 : 3, 3.3, narrow ? 14 : 11);
      camera.lookAt(0, 1.65, 1);
    } else {
      const cx = s.x * (narrow ? 0.78 : 0.49),
        cz = s.z * 0.47;
      camera.position.set(cx, narrow ? 14 : 10, cz + (narrow ? 11 : 8));
      camera.lookAt(cx, 0, cz);
    }
  }
  return { ...story, render, dispose: finishWorld() };
}
