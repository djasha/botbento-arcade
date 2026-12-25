import { beginWorld } from "../ionwake/surfaces.js";
import { motion } from "../../motion.js";
// Apex GT. Rules live in sim.js. This file only draws them.
import * as THREE from "three";
import { offline } from "../../art.js";
import { prepareGeometry } from "../../geometry.js";
import { meta } from "./meta.js";
import { createRace, clamp, LENGTH } from "./sim.js";
import { track, sample } from "./track.js";
import { AXLES, RADIUS, installCars, buildCar, carGeometry, carMaterials, createAsset } from "./car-mesh.js";
import { apexgtAssets, prepareApexgtAssets, standIns } from "./assets.js";
import { createLook, detailCar, SUN, TUNNEL } from "./look.js";
import { createWorld, heading, place, installTerrain } from "./world.js";
import { createEffects } from "./effects.js";
import { createApexPost } from "./post.js";

export { meta, createAsset };
export { botPolicy, createRace as createSimulation } from "./sim.js";

let preparing;
export function prepare() {
  if (offline()) return null;
  const high = !matchMedia("(pointer: coarse), (max-width: 760px)").matches;
  return preparing ??= Promise.all([
    prepareApexgtAssets(), prepareGeometry("apexgt", installCars),
    prepareGeometry(high ? "land" : "landLow", g => installTerrain(high, g)),
  ]);
}

const LIVERIES = [0xc4121f, 0xf0a800, 0x0f8a4a, 0xc9ced6, 0xff5a0a, 0x5a21c4, 0xb8892b];
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// The launch shot: the pack climbs away from the old hairpin with the sunset and bridge behind.
const HERO = { d: 3796, x: -1.5, turn: .16, cars: [[-9.2, 2.9], [-16, -3.6], [-24, 2.0], [-33, -2.2], [-43, 2.6], [-55, -2], [-68, 2]] };

export function createGame({ afterDraw, scene, camera, renderer, setDraw, quality, seed = 721, options = {}, reducedMotion = false, finish = () => {}, sound = () => {} }) {
  const high = quality !== "low", accent = options.accent || meta.accent;
  const race = createRace({ difficulty: options.difficulty, finish, sound });
  const driver = motion("d", "x", "v", "vx", "steer", "slip", "draft");
  const traffic = race.state.rivals.map(() => motion("d", "x", "v"));
  let s = race.state;
  function capture() {
    driver.capture(race.state);
    for (let i = 0; i < traffic.length; i++) traffic[i].capture(race.state.rivals[i]);
  }
  const assets = apexgtAssets(), stand = assets ? null : standIns(), look = createLook({ assets, stand, high });
  const finishWorld = beginWorld(scene, renderer, .72);
  const saved = { near: camera.near, far: camera.far, fov: camera.fov, layers: camera.layers.mask, up: camera.up.clone() };
  camera.near = .12; camera.far = 5200;
  camera.layers.enable(1);

  const world = createWorld({ scene, look, assets, high, quality, seed }), fx = createEffects({ scene, high });

  afterDraw?.(assets?.details, world.dress);

  // --- Light ----------------------------------------------------------------
  const sun = new THREE.DirectionalLight(0xffa56e, 2.1), sunWay = V(SUN.x, .40, SUN.z).normalize(), sky = new THREE.HemisphereLight(0x8fa3d8, 0x3a2c30, .75);
  sun.castShadow = high;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 190 });
  sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 3;
  scene.add(sun, sun.target, sky);

  // --- Reflections ----------------------------------------------------------
  let environment = null, cube = null, cubeCamera = null, baked = false;
  const live = Boolean(renderer?.getContext) && typeof window !== "undefined";
  if (live) {
    const bake = new THREE.PMREMGenerator(renderer);
    if (assets) environment = bake.fromEquirectangular(assets.hdr);
    else {
      const room = new THREE.Scene();
      room.add(new THREE.Mesh(world.dome.geometry, look.sky));
      environment = bake.fromScene(room, 0, .1, 200);
    }
    bake.dispose();
    scene.environment = environment.texture;
  }

  // --- Cars -----------------------------------------------------------------
  const materials = carMaterials(accent), paint = detailCar(look, materials), player = buildCar(accent, { fine: high, materials });
  scene.add(player.root);
  player.root.rotation.order = "YXZ";
  player.shell.add(fx.flames, fx.burst);
  player.root.name = "Player";
  const beam = new THREE.SpotLight(0xe4efff, 170, 75, .46, .8, 1.35);
  beam.position.set(0, .72, -2.1); beam.target.position.set(0, -.6, -20);
  if (high) player.root.add(beam, beam.target);

  const rivalMaterials = carMaterials("#ffffff");
  detailCar(look, rivalMaterials, { rain: 0 });
  rivalMaterials.tail = look.dress(new THREE.MeshBasicMaterial({ color: 0xffffff }), null, {}, "glow");
  const low = carGeometry(false), pack = new THREE.Group(), shells = [], spins = [], count = s.rivals.length;
  scene.add(pack);
  const instanced = (name, geo, n) => {
    const mesh = new THREE.InstancedMesh(geo, rivalMaterials[name], n);
    mesh.castShadow = high && name !== "glass"; mesh.receiveShadow = name !== "glass"; mesh.frustumCulled = false;
    pack.add(mesh);
    return mesh;
  };
  for (const [name, geo] of Object.entries(low.shell)) {
    const mesh = instanced(name, geo, count);
    if (name === "paint") LIVERIES.forEach((c, i) => mesh.setColorAt(i, new THREE.Color(c)));
    if (name === "tail") LIVERIES.forEach((_, i) => mesh.setColorAt(i, new THREE.Color(1, 0, 0)));
    shells.push({ name, mesh });
  }
  low.wheels.forEach((w, axle) => { for (const [kind, set] of Object.entries(w)) for (const [name, geo] of Object.entries(set)) spins.push({ axle, spin: kind === "spin", mesh: instanced(name, geo, count * 2) }); });

  // Soft occlusion under each floor keeps the cars planted on the wet surface.
  const contact = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.9, 5.7).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: "varying vec2 vUv;void main(){vUv=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 vUv;void main(){vec2 q=max(abs(vUv)-vec2(.42,.66),0.)/vec2(.58,.34);float a=1.-smoothstep(0.,1.,length(q));gl_FragColor=vec4(0.,0.,0.,a*a*.86);}",
  }), count + 1);
  contact.frustumCulled = false; contact.layers.set(1); contact.renderOrder = 1;
  scene.add(contact);
  const LIFT = new THREE.Matrix4().makeTranslation(0, .016, 0);

  // Every lit surface shares the sky, but keeps its own reflection strength.
  if (environment) {
    for (const root of [world.root, player.root, pack]) root.traverse(node => {
      for (const m of [node.material].flat()) if (m?.isMeshStandardMaterial) m.envMap = environment.texture;
    });
  }
  const shine = Object.values(materials).concat(Object.values(rivalMaterials)).filter(m => m.isMeshStandardMaterial).map(m => [m, m.envMapIntensity]);

  const post = live ? createApexPost({ renderer, scene, camera, look, high }) : null;
  if (post) {
    post.mirror?.hidden.push(scene.getObjectByName("Circuit"));
    setDraw?.(post);
  } else setDraw?.(null);

  // --- Pose -----------------------------------------------------------------
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), P = V(), ONE = V(1, 1, 1), A = V(), B = V(), hue = new THREE.Color();
  const wheelSpin = new Float32Array(count);
  const slopeAt = d => Math.atan((sample(track.py, d + 1.6) - sample(track.py, d - 1.6)) / 3.2);
  function rivalPose(i, d, x, yaw, roll, brake, spin, lit) {
    place(d, x, 0, P);
    M.compose(P, Q.setFromEuler(E.set(slopeAt(d) + (brake ? -.012 : .004), heading(d) + yaw, roll)), ONE);
    contact.setMatrixAt(i, W.multiplyMatrices(M, LIFT));

    for (const { name, mesh } of shells) {
      mesh.setMatrixAt(i, M);
      if (name === "tail") mesh.setColorAt(i, hue.setRGB(brake ? 8 : .85, brake ? .06 : .004, brake ? .12 : .012));
    }
    for (const { axle, spin: turns, mesh } of spins) for (let k = 0; k < 2; k++) {
      const [ax, az] = AXLES[axle], side = k ? -1 : 1;
      W.compose(A.set(ax * side, RADIUS, az), Q.setFromEuler(E.set(turns ? -spin * side : 0, (k ? Math.PI : 0) + (axle ? 0 : -yaw * 1.5), 0)), ONE).premultiply(M);
      mesh.setMatrixAt(i * 2 + k, W);
    }
    if (lit) for (const list of [shells, spins]) for (const { mesh } of list) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }

  const view = { d: 0, x: 0, roll: 0, pitch: 0, dip: 0, yaw: 0, flame: 0, tunnel: 0, fov: 60, side: 0, shake: 0, spin: 0, lastV: 46, time: 0, ended: 0, prevX: 0 };
  function resetView() { Object.assign(view, { d: s.d, x: s.x, roll: 0, pitch: 0, yaw: 0, flame: 0, side: 0, shake: 0, lastV: s.v, ended: 0, fov: 60 }); fx.reset(); }

  function placePlayer(d, x, yaw, dt) {
    place(d, x, 0, player.root.position);
    player.root.rotation.set(slopeAt(d), heading(d) - yaw, 0);
    player.shell.rotation.set(view.pitch, 0, view.roll);
    player.shell.position.y = view.dip;
    view.spin += dt * s.v / RADIUS;
    for (const w of player.wheels) {
      w.turn.rotation.x = -view.spin * w.side;
      if (w.front) w.hub.rotation.y = (w.side > 0 ? 0 : Math.PI) - s.steer * .16 + yaw * .9;
    }
  }

  function spray(d, x, v, dt, amount, vertical = 0) {
    // Rooster tails stream off both rear tyres on standing water.
    const n = amount * dt, whole = Math.floor(n + fx.random());
    for (let q = 0; q < whole; q++) {
      const side = fx.random() < .5 ? -1 : 1, back = 1.7 + fx.random() * 1.2;
      place(d - back, x + side * (.78 + fx.random() * .2), .12 + fx.random() * .25, A);
      const tx = sample(track.tx, d), tz = sample(track.tz, d), k = v * (.34 + fx.random() * .22);
      fx.puff(A.x, A.y, A.z, tx * k + (fx.random() - .5) * 2, 1.0 + fx.random() * 1.7 + vertical, tz * k + (fx.random() - .5) * 2, .35, 2.0 + v * .018, .055 + v * .0010, .55 + fx.random() * .45, SPRAY);
    }
  }
  const SPRAY = [.46, .44, .52], SMOKE = [.62, .60, .64];

  // --- Camera ---------------------------------------------------------------
  const look1 = V(), eye = V();
  function chase(dt) {
    const narrow = clamp(1.25 / camera.aspect, 1, 1.9), fast = ease(30, 95, s.v);
    view.x += (s.x - view.x) * Math.min(1, dt * 7);
    const k = sample(track.k, s.d + 10);
    view.side += ((s.drift ? s.slip * 1.9 : -s.vx * .045) + clamp(k * 22, -.5, .5) - view.side) * Math.min(1, dt * 4);
    const dist = (6.0 + fast * .9 + (s.drift ? .9 : 0) + (s.boost ? .75 : 0) + (view.pitch < -.004 ? -.25 : 0)) * (.82 + .18 * narrow), h = 1.92 - fast * .28;
    view.back = (view.back ?? dist) + (dist - (view.back ?? dist)) * Math.min(1, dt * 3.2);
    place(s.d - view.back, clamp(view.x * .95 - view.side, -10.2, 10.2), h, eye);
    // Look closer in slow corners so the car never leaves the frame.
    const reach = 5.5 + fast * 14.5 + ease(24, 60, s.v) * 3;
    place(s.d + reach, view.x * .8 + view.side * .2 + clamp(k * 60, -1.4, 1.4), .92 - fast * .12, look1);
    eye.y = Math.max(eye.y, sample(track.py, s.d - view.back) + 1.1);
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(look1);
    const calm = reducedMotion ? 0 : 1;
    view.shake = Math.max(0, view.shake - dt * 2.4);
    const t = view.time, buzz = calm * (.0011 * fast + (s.kerb ? .0045 : 0) + (s.boost ? .0016 : 0) + view.shake * .02);
    camera.rotateX(Math.sin(t * 61) * buzz); camera.rotateY(Math.sin(t * 47 + 1) * buzz); camera.rotateZ(clamp(-view.roll * .35 + s.steer * .012 * calm, -.04, .04));
    const fov = (50 + fast * 13 + s.draft * 2 + (s.boost ? 10 * (reducedMotion ? .4 : 1) : 0)) * (narrow > 1 ? 1 + (narrow - 1) * .30 : 1);
    view.fov += (fov - view.fov) * Math.min(1, dt * (s.boost ? 6 : 3.5));
    camera.fov = view.fov;
    camera.updateProjectionMatrix();
  }
  function hero() {
    const t = reducedMotion ? 0 : view.time, narrow = camera.aspect < 1;
    const swing = Math.sin(t * .16);
    place(HERO.d + (narrow ? 9.2 : 5.1) + swing * .3, HERO.x - (narrow ? 4.4 : 3.2) - swing * .35, (narrow ? .95 : .60) + .05 * Math.sin(t * .21), eye);
    place(HERO.d - (narrow ? .2 : 1.5), HERO.x + (narrow ? 0 : 1.05), narrow ? .85 : 1.0, look1);
    camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(look1);
    camera.fov = narrow ? 58 : 47;
    camera.updateProjectionMatrix();
  }
  function lap(dt) {
    view.ended += dt;
    const a = .7 + view.ended * (reducedMotion ? 0 : .16), r = camera.aspect < 1 ? 9.5 : 7.4, c = player.root.position;
    camera.position.set(c.x + Math.cos(a) * r, c.y + 1.5, c.z + Math.sin(a) * r);
    camera.lookAt(c.x, c.y + .65, c.z);
    camera.fov += (46 - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }

  let free = null;
  const right = V(), wind = V(), rearPoint = V(), size = new THREE.Vector2();
  const rear = side => place(s.d - 1.34, s.x + side * .83 - s.slip * 1.3, 0, rearPoint);
  function render(dt = 0, mode = "play", alpha) {
    s = driver.sample(race.state, alpha);
    const step = Math.min(.05, Math.max(0, dt));
    view.time += step;
    world.update(step);
    const ready = mode === "ready", d = ready ? HERO.d : s.d;
    const drive = !ready && !s.done;
    // Body motion.
    const g = step > 0 ? clamp((s.v - view.lastV) / step, -40, 25) : 0;
    view.lastV = s.v;
    const lateral = ready ? 0 : clamp(s.v * s.v * sample(track.k, s.d) * .0011 + s.vx * .0022, -.045, .045), soft = Math.min(1, step * 8);
    view.roll += ((s.drift ? lateral * 1.35 : lateral) - view.roll) * soft;
    view.pitch += ((drive ? clamp(g * .0011, -.024, .014) : 0) - view.pitch) * soft;
    view.dip = drive ? Math.sin(view.time * 31) * .0016 * ease(20, 80, s.v) + (s.kerb ? Math.sin(view.time * 74) * .009 : 0) : 0;
    view.flame += ((drive && s.boost ? 1 : 0) - view.flame) * Math.min(1, step * (s.boost ? 14 : 7));
    const inTunnel = ease(TUNNEL[0] - 4, TUNNEL[0] + 14, d) * ease(TUNNEL[1] + 4, TUNNEL[1] - 14, d);
    view.tunnel = inTunnel;

    if (ready) placePlayer(HERO.d, HERO.x, HERO.turn, step * .25);
    else placePlayer(s.d, s.x, -s.slip, step * (s.done ? .0 : 1));
    player.root.updateMatrix();
    contact.setMatrixAt(count, W.multiplyMatrices(player.root.matrix, LIFT));
    contact.instanceMatrix.needsUpdate = true;

    // Lamps, rotors and exposure of the car itself.
    const braking = ready ? 0 : s.brake ? 1 : 0;
    materials.drl.emissiveIntensity = 5.6 + 2.4 * inTunnel;
    materials.tail.emissiveIntensity += ((braking ? 12 : 1.15) - materials.tail.emissiveIntensity) * Math.min(1, step * 18 + (step ? 0 : 1));
    materials.disc.emissiveIntensity = ready ? .5 : s.heat * s.heat * 7;
    for (const [m, base] of shine) m.envMapIntensity = base * (1 - inTunnel * .86);
    sun.intensity = 2.1 * (1 - inTunnel); sky.intensity = .75 + inTunnel * 1.1;
    sky.color.setHex(0x8fa3d8).lerp(hue.setRGB(.72, .88, 1), inTunnel);
    look.shared.uDark.value = inTunnel;
    paint.uInTunnel.value = inTunnel; paint.uCarD.value.set(d, ready ? HERO.x : s.x);
    paint.uAlong.value.set(sample(track.tx, d), 0, sample(track.tz, d));
    // Snap the shadow frustum to texels so edges never crawl.
    const texel = 60 / 2048;
    place(d + 12, 0, 0, A);
    A.set(Math.round(A.x / texel) * texel, Math.round(A.y / texel) * texel, Math.round(A.z / texel) * texel);
    sun.target.position.copy(A); sun.position.copy(A).addScaledVector(sunWay, 95);
    sun.target.updateMatrixWorld();

    // Rivals.
    s.rivals.forEach((car, i) => {
      const r = traffic[i].sample(car, alpha);
      if (ready) { const [o, x] = HERO.cars[i]; wheelSpin[i] += step * 12; rivalPose(i, HERO.d + o, x, .01 * (i % 2 ? 1 : -1), 0, false, wheelSpin[i], i === count - 1); return; }
      wheelSpin[i] += step * r.v / RADIUS;
      const rd = r.end ? LENGTH + 40 + i * 14 : r.d, yaw = r.yaw = (r.yaw ?? 0) + (clamp((r.x - (r.px ?? r.x)) / Math.max(step, .004) * -.012, -.07, .07) - (r.yaw ?? 0)) * Math.min(1, step * 6);
      r.px = r.x;
      rivalPose(i, rd, r.x, yaw, clamp(r.v * r.v * sample(track.k, r.d) * .0009, -.04, .04), r.brake, wheelSpin[i], i === count - 1);
      const gap = r.d - s.d;
      if (drive && step && gap > -14 && gap < 110 && !inTunnelAt(r.d)) spray(r.d, r.x, r.v, step, high ? 52 : 16);
    });

    // Effects around the player.
    const along = B.set(sample(track.tx, d), 0, sample(track.tz, d));
    right.set(-along.z, 0, along.x);
    if (drive && step) {
      if (!inTunnel) spray(s.d, s.x, s.v, step, high ? 46 : 14);
      const sliding = s.drift || (s.brake && s.v > 44);
      for (let i = 0; i < 2; i++) fx.skid(i, sliding ? rear(i ? 1 : -1) : null, right, s.drift ? .95 : .45);
      if (s.drift) for (let q = 0; q < (high ? 3 : 1); q++) {
        const c = rear(fx.random() < .5 ? -1 : 1);
        fx.puff(c.x, c.y + .15, c.z, along.x * s.v * .32 + (fx.random() - .5) * 3, .8 + fx.random(), along.z * s.v * .32 + (fx.random() - .5) * 3, .5, 4.4, .20, .9 + fx.random() * .7, SMOKE);
      }
      const wall = s.scrape > 0, strike = wall || (s.kerb && s.v > 48);
      if (strike) for (let q = 0; q < (wall ? 7 : 2); q++) {
        place(s.d + (fx.random() - .6) * 2.6, s.x + Math.sign(s.x) * (wall ? 1.0 : .9), wall ? .25 + fx.random() * .5 : .07, A);
        const out = -Math.sign(s.x) * (1 + fx.random() * (wall ? 5 : 2));
        fx.spark(A.x, A.y, A.z, along.x * s.v * .62 + right.x * out, 1 + fx.random() * 3.4, along.z * s.v * .62 + right.z * out);
      }
      if (s.bump > .58) view.shake = 1;
    }
    let lead;
    for (let i = 0; i < traffic.length; i++) {
      const r = traffic[i].sample(s.rivals[i], alpha);
      if (!r.end && r.d > s.d + 4 && (!lead || r.d < lead.d)) lead = r;
    }
    if (drive && lead) fx.slipstream(s.draft * 1.15, place(lead.d, lead.x, 0, A), along, right); else fx.slipstream(0);
    fx.update(step, { boost: view.flame, tunnel: inTunnel, wind: ready ? null : wind.copy(along).multiplyScalar(s.v) });

    if (free) { camera.position.set(...free.eye); camera.up.set(0, 1, 0); camera.lookAt(...free.at); camera.fov = free.fov; camera.updateProjectionMatrix(); }
    else if (ready) hero();
    else if (s.done || mode === "ended") lap(step);
    else chase(Math.max(step, 1e-4));
    camera.updateMatrixWorld();
    for (let i = 0; i <= count; i++) {
      contact.getMatrixAt(i, W);
      const own = i === count, stop = own ? braking : !ready && s.rivals[i].brake;
      const tail = own ? materials.tail.emissiveIntensity * .115 : stop ? 1.25 : .14;
      fx.lamps(i, W, camera, (own ? .7 : 1) + .36 * inTunnel, tail);
    }

    if (post?.mirror) {
      const u = post.uniforms, calm = reducedMotion ? .3 : 1;
      u.uSpeed.value = ready ? 0 : ease(45, 98, s.v) * calm; u.uBoost.value = view.flame * calm; u.uHit.value = view.shake * calm; u.uTime.value = view.time % 10;
      const m = post.mirror, front = ready ? HERO.d + 2 : s.d + 9;
      place(front, 0, .012, m.origin);
      const a = slopeAt(front), tx = sample(track.tx, front), tz = sample(track.tz, front);
      m.normal.set(-Math.sin(a) * tx, Math.cos(a), -Math.sin(a) * tz).normalize();
    }
    const height = live ? renderer.getDrawingBufferSize(size).y : 720, lens = height / (2 * Math.tan(camera.fov * Math.PI / 360));
    world.resize(lens); fx.resize(lens);
    if (live && !baked) bakeHarbour();
  }
  const inTunnelAt = d => d > TUNNEL[0] && d < TUNNEL[1];

  // One still cube of the finished harbour gives the water real buildings to reflect.
  function bakeHarbour() {
    baked = true;
    const sea = scene.getObjectByName("Sea");
    cube = new THREE.WebGLCubeRenderTarget(high ? 512 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    cubeCamera = new THREE.CubeCamera(1, 5000, cube);
    cubeCamera.position.set(60, 7, 330);
    sea.visible = false; pack.visible = false; player.root.visible = false;
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    cubeCamera.update(renderer, scene);
    renderer.toneMapping = tone;
    sea.visible = pack.visible = player.root.visible = true;
    look.sea.uniforms.uCube.value = cube.texture;
    look.sea.uniforms.uCubeOn.value = 1;
  }

  function reset() { race.reset(); s = race.state; capture(); resetView(); }
  resetView();
  return {
    reset, update(dt, input) { capture(); race.update(dt, input); }, render, status: race.status, inspect: race.inspect,
    // Local art review only. Never called by the player shell.
    camera(eyeAt, target, fov = 50) { free = eyeAt ? { eye: eyeAt, at: target, fov } : null; },
    pose: (d, x, y) => place(d, x, y).toArray(),
    // Include samplers added by onBeforeCompile, which are absent on the materials.
    dispose: finishWorld(() => {
      if (post) {
        setDraw?.(null);
        post.dispose();
      }
      environment?.dispose(); cube?.dispose();
      look.sea.uniforms.uCube.value = null;
      camera.near = saved.near; camera.far = saved.far; camera.fov = saved.fov;
      camera.up.copy(saved.up); camera.layers.mask = saved.layers;
      camera.updateProjectionMatrix();
    }, assets ? [...Object.values(look.tex), assets.hdr] : Object.values(look.tex)),
  };
}

