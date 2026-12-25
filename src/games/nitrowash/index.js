import * as THREE from "three";
import { motion } from "../../motion.js";
import { CRAFT_STYLES, createContactShadow, createMirror, hotCore, rimLight, surfaceDetail, useFilmic } from "../../pbr-craft.js";
import { createSimulation, curvature, lift, pilot, washAt, NITRO } from "./sim.js";
import { createAsset, createVehicle, flagShape, mountFlag, vehicleMaterials, vehicleParts, FRONT, JETS, REAR, ZOOMIES } from "./model.js";
import { createSurfaces } from "./surfaces.js";
import { createAir, weathered, POSED, SUN } from "./air.js";
import { bakeEnvironment, createSky } from "./sky.js";
import { createLand, createStone, sunAt, terrain } from "./land.js";
import { createWater } from "./water.js";
import { clothMaterial, clothShadow, createProps } from "./props.js";
import { createEffects, createJets, createSweep } from "./fx.js";
import { createFinish } from "./post.js";
import { orient, place, shore, slope, surface } from "./route.js";
import { meta } from "./meta.js";

export { createAsset, createSimulation, meta };
export const botPolicy = pilot;
// The heavy sculpting runs behind the loading screen, a slice at a time.
export async function prepare() {
  for (const build of [vehicleParts, () => terrain(coarse() ? 5 : 3)]) { await new Promise(done => setTimeout(done)); build(); }
}
const coarse = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse), (max-width: 760px)").matches;

// What the desert has done to each finish: [dust, grime, chipped paint].
const wear = {
  Livery: [.42, .30, 1], Rust: [.36, .5, 0], Steel: [.26, .5, 0], Chrome: [.10, .05, 0], Pipe: [.06, .45, 0], Cage: [.30, .5, 0], Black: [.42, 0, 0], Rubber: [.8, 0, 0], Tread: [.9, 0, 0], Rim: [.42, .5, 0],
  Disc: [0, .2, 0], Red: [.25, .2, 0], Can: [.35, .6, 0], Bottle: [.25, .3, 0], Leather: [.35, 0, 0], Cloth: [.35, 0, 0], Helmet: [.3, .25, 0], Glass: [.30, 0, 0],
};
// Close relief: surface, repeats per metre, bump, roughness swing, hollows.
// Chrome keeps its gloss while rust, rubber and cloth stay dead flat.
const relief = {
  Livery: ["rust", .6, .10, .45, .25], Rust: ["rust", 2.2, 1.1, .8, 1], Steel: ["steel", 4, .6, 1, .6], Chrome: ["steel", 3.5, .05, .30, .1], Pipe: ["steel", 3, .3, .9, .4], Cage: ["rust", 4, .5, .8, .6], Black: ["asphalt", 2, .4, .4, .5],
  Rubber: ["asphalt", 1.7, .4, .3, .6], Tread: ["asphalt", 2.4, .5, .3, .8], Rim: ["rust", 5, .5, .9, .7], Can: ["rust", 3, .5, .7, .5], Bottle: ["steel", 4, .3, .8, .3], Leather: ["cloth", 3, .7, .4, .6], Cloth: ["cloth", 3, 1.1, .5, .9],
};
const lamps = { Headlight: [1.7, 24], Amber: [1.7, 34], Taillight: [1, 44, .06], Burner: [1, 0], Intake: [1, 0] };
function weather(materials, air, surfaces) {
  for (const [name, m] of Object.entries(materials)) {
    const [dust, grime, chips] = wear[name] ?? [0, 0, 0];
    weathered(m, air, { dust, grime, chips, scale: 1.8, key: name === "Glass" ? "glass" : "car" });
    if (relief[name]) { const [kind, scale, bump, rough, cavity] = relief[name]; surfaceDetail(m, { map: surfaces.detail(kind), scale, bump, rough, cavity }); }
    if (lamps[name]) { m.emissiveIntensity *= lamps[name][0]; hotCore(m, { prism: lamps[name][1], white: lamps[name][2] ?? .35 }); }
    else if (name !== "Glass") rimLight(m, { sun: air.uSun, tint: CRAFT_STYLES.gritty.rimTint, cool: 0x0c1c22, strength: m.metalness > .5 ? 1.7 : 1.15, power: 4 });
  }
  return materials;
}

const rivals = [["#8f2412", 1], ["#b7a27c", 2], ["#c07a1c", 0], ["#39434a", 2], ["#5d6432", 1]];
// Where the pack parks for the portrait, before the race lines it up for real.
const parked = [[-7.6, -4.7], [-8.6, 4.6], [-16, -1.2], [-19, 7.2], [-25, -7.4]];
const ease = (rate, dt) => 1 - Math.exp(-rate * dt), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);
const tiny = new Set(["Red", "Cloth", "Leather", "Helmet", "Bottle", "Disc", "Can", "Headlight", "Intake", "Glass"]);

export function createGame({ renderer, scene, camera, setDraw, quality = "high", seed = 721, options = {}, reducedMotion = false, finish = () => {}, sound = () => {} }) {
  const { difficulty = "standard", accent = meta.accent } = options, live = Boolean(renderer?.isWebGLRenderer), high = quality !== "low", headless = !live, shadows = live && high;
  const sim = createSimulation({ seed, difficulty, finish, sound });
  const root = new THREE.Group();
  root.name = "Nitro Wash";
  scene.add(root);
  const old = { environment: scene.environment, power: scene.environmentIntensity, fov: camera.fov, near: camera.near, far: camera.far };
  const surfaces = createSurfaces(live ? Math.min(high ? 12 : 4, renderer.capabilities.getMaxAnisotropy()) : 1), air = createAir(surfaces.grain());
  const environment = live ? { race: bakeEnvironment(renderer, air, SUN), posed: bakeEnvironment(renderer, air, POSED) } : null;
  const restoreFilm = live ? useFilmic(renderer, .74) : () => {};
  if (environment) { scene.environment = environment.race.texture; scene.environmentIntensity = .60; }
  const sky = createSky(air);
  root.add(sky);

  const sun = new THREE.DirectionalLight(0xffc48c, 11), REACH = 56;
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 380 });
  sun.shadow.camera.updateProjectionMatrix();
  Object.assign(sun.shadow, { bias: -.0004, normalBias: .05, radius: 2 });
  root.add(sun, sun.target, new THREE.HemisphereLight(0xffdcb8, 0x9a5a34, live ? .14 : 1.4));
  air.uShade.value.z = shadows ? REACH * .92 : .001;

  const { land } = createLand(root, air, surfaces, { gap: headless ? 14 : high ? 3 : 5, bake: !headless, high, shadows });
  const stone = createStone(root, air, surfaces, { high, headless, shadows });
  const { blocks } = createProps(root, air, surfaces, stone, { high, headless, shadows, calm: reducedMotion });
  // One level sheet of water, one mirror. It is drawn only near a wash.
  const mirror = live && high ? createMirror(renderer, scene, camera, { level: 0, scale: .4, bias: .015 }) : null, hidden = [];
  const water = createWater(root, air, surfaces, { land, side: land.side }, mirror);
  const fx = createEffects(root, air, { high, calm: reducedMotion });

  // --- Cars ---------------------------------------------------------------
  const contact = createContactShadow({ width: 1.86, length: 4.7, soft: .85, strength: .86, lift: .05, feet: [FRONT, FRONT, REAR, REAR].map((w, i) => [w.x * (i % 2 ? 1 : -1), w.z, w.w * .42, .13]) });
  const wind = { amount: .13, length: .95, speed: 13 }, ember = new THREE.Color(0xff4a1c), rag = clothMaterial(air, surfaces, { ...wind, tint: ember, key: "car" }), ragShadow = clothShadow(air, wind), ragShape = flagShape(), shiny = [];
  function rig(paint, load, hero) {
    const materials = weather(vehicleMaterials(paint), air, surfaces);
    if (environment) for (const m of Object.values(materials)) { m.envMap = environment.race.texture; m.envMapIntensity = m.metalness > .5 ? 1.15 : m.clearcoat ? .85 : .62; shiny.push(m); }
    materials.Livery.color.multiplyScalar(.58);
    const car = createVehicle(paint, { materials, load, plain: !hero }), flag = mountFlag(car.body, ragShape, rag), under = contact.clone(), small = [flag], solid = [];
    flag.customDepthMaterial = ragShadow;
    under.position.y = .03; under.material = contact.material.clone();
    car.root.add(under);
    const sweep = live && !high ? createSweep() : null;
    if (sweep) car.root.add(sweep);
    car.root.traverse(o => { if (o.isMesh) { if (tiny.has(o.name)) small.push(o); else if (o.castShadow) solid.push(o); } });
    root.add(car.root);
    return { ...car, small, solid, flag, under, sweep, jets: createJets(car.body, air, JETS), yaw: 0, roll: 0, pitch: 0, heave: 0, sink: 0, spin: 0, steer: 0, speed: 0, slope: 0, drop: 0, air: false };
  }
  const player = rig(accent, 0, true), pack = rivals.map(([paint, load]) => rig(paint, load)), glow = new THREE.PointLight(0xff8a38, 0, 17, 1.7);
  glow.position.set(0, .8, 3.5);
  player.body.add(glow);

  const basis = new THREE.Matrix4(), turn = new THREE.Matrix4(), spot = new THREE.Vector3(), back = new THREE.Vector3(), euler = new THREE.Euler(0, 0, 0, "YXZ");
  function pose(car, s, dt, index) {
    const { d, x, vx, speed, height } = s, snap = dt === 0, flying = height > lift(d) + .03, k = r => snap ? 1 : ease(r, dt), step = Math.min(dt, .033);
    const push = snap ? 0 : clamp((speed - car.speed) / Math.max(dt, .004), -40, 40), burn = s.burn ? (index ? 1 : s.burn) : 0;
    car.speed = speed;
    const slide = s.drifting ? s.drifting * .34 : 0;
    car.yaw += (-Math.atan2(vx, Math.max(14, speed)) * 1.15 - slide - car.yaw) * k(s.drifting ? 5 : 8);
    car.roll += (clamp(vx * .0085 + curvature(d) * speed * speed * .0042, -.12, .12) - car.roll) * k(6);
    car.pitch += ((flying ? clamp(s.vy * .022, -.17, .14) : clamp(push * .0045, -.05, .06) + burn * .014) - car.pitch) * k(flying ? 3 : 7);
    car.slope += ((flying ? 0 : Math.atan(slope(d, x))) - car.slope) * k(16);
    if (snap) car.heave = car.sink = 0;
    else {
      // Springs: a landing crushes them, washboard keeps them busy.
      if (car.air && !flying) car.sink -= clamp(1.2 - car.drop * .28, 0, 3.6);
      car.sink += (-car.heave * 230 - car.sink * 15) * step;
      car.heave = clamp(car.heave + car.sink * step, -.14, .12);
    }
    car.air = flying; car.drop = s.vy;
    orient(d, x, basis, true);
    place(d, x, height - lift(d), spot);
    basis.multiply(turn.makeRotationFromEuler(euler.set(car.slope, car.yaw, 0))).setPosition(spot);
    car.root.matrixAutoUpdate = false;
    car.root.matrix.copy(basis);
    car.root.matrixWorldNeedsUpdate = true;
    const rough = flying || reducedMotion || snap ? 0 : clamp(speed / 60, 0, 1);
    car.body.position.y = car.heave + rough * (Math.sin(d * 1.7 + index) * .007 + Math.sin(d * 4.9 + index * 2) * .004) + (flying ? .06 : 0);
    car.body.rotation.set(car.pitch, 0, car.roll + rough * Math.sin(d * 1.1 + index) * .004);
    car.steer += (clamp(-(s.steer ?? vx * .12) * .34 + (s.drifting ? s.drifting * .60 : 0), -.52, .52) - car.steer) * k(10);
    car.spin -= speed * dt / .44;
    car.wheels.forEach((w, i) => {
      w.spin.rotation.x = -w.side * (car.spin * (i > 1 ? .866 * (burn ? 1.1 : 1) : 1)) * -1;
      if (i < 2) w.steer.rotation.y = car.steer;
      w.steer.position.y = w.spec.y + (flying ? -.10 : rough * Math.sin(d * (1.3 + i * .37) + i * 2) * .012);
    });
    // Contact darkness belongs to the ground: it stays down when the car leaps.
    const hop = flying ? height - lift(d) : 0;
    car.under.position.y = .06 - hop; car.under.material.uniforms.uBody.value.w = .86 / (1 + hop * .6); car.under.material.uniforms.uGrip.value = .9 / (1 + hop * 6);
    if (car.sweep) {
      // The sun in the car's own frame, times the height of the roof.
      const m = basis.elements, long = -1.3 / ray.y, x3 = (m[0] * ray.x + m[1] * ray.y + m[2] * ray.z) * long, z3 = (m[8] * ray.x + m[9] * ray.y + m[10] * ray.z) * long, lit = air.uShade.value.w ? sunAt(spot.x, spot.y + 1, spot.z) : 1;
      car.sweep.position.set(0, .05 - hop, 0); car.sweep.material.uniforms.uCast.value.set(x3, z3, .74 * lit * (washAt(d) && surface(d, x) < -.02 ? 0 : 1));
      if (hop) car.sweep.position.x += x3 * hop / 1.3, car.sweep.position.z += z3 * hop / 1.3;
    }
    car.jets.forEach((f, i) => {
      const u = f.material.uniforms.uPower, want = burn > (i < 2 ? 0 : 1) ? 1 : 0;
      u.value += (want - u.value) * (snap ? 1 : ease(want ? 24 : 9, dt));
      f.visible = u.value > .02;
    });
  }

  // --- Dust, spray and fire ----------------------------------------------
  const l = new THREE.Vector3(), r = new THREE.Vector3(), ahead = new THREE.Vector3(), across = new THREE.Vector3();
  const sand = [.64, .40, .225], pale = [.74, .52, .33], spray = [.92, .90, .86], soot = [.10, .08, .07];
  let steering = 0, braking = false, flash = 0, shake = 0, clock = 0, dust = 0, camReady = false, seen = 0;
  const world = (car, x, y, z, out) => out.set(x, y, z).applyMatrix4(car.root.matrix);
  function trail(car, s, dt, amount, key) {
    const flying = s.height > lift(s.d) + .03, wet = !flying && washAt(s.d) && surface(s.d, s.x) < -.03, deep = wet ? clamp(-surface(s.d, s.x) * 3, .3, 1) : 0;
    back.setFromMatrixColumn(car.root.matrix, 2); across.setFromMatrixColumn(car.root.matrix, 0);
    if (flying || s.speed < 7) { fx.ruts.lift(key); fx.ruts.lift(key + 9); return; }
    dust += dt * amount * (s.drifting ? 95 : 34 + s.speed * .5 + (s.burn ? 14 : 0));
    while (dust > 1) {
      dust--;
      const side = Math.random() < .5 ? -1 : 1, v = s.speed;
      world(car, side * rand(.75, 1.25), .1, (Math.random() < .3 ? FRONT.z : REAR.z) + rand(0, .6), l);
      if (wet) {
        // Rooster tails: thrown up and out, falling fast, full of light.
        fx.clouds.add({ x: l.x, y: Math.max(.05, l.y), z: l.z, vx: across.x * side * rand(2, 9) * deep - back.x * v * rand(.76, .98), vy: rand(2, 6.5) * (.4 + deep * .7), vz: across.z * side * rand(2, 9) * deep - back.z * v * rand(.76, .98), size: rand(.35, .8), grow: 3.6, alpha: rand(.45, .85) * (.5 + deep), life: rand(.45, .85), tone: spray, drag: 1.5, rise: -9, floor: 0 });
        for (let i = 0; i < (high ? 3 : 1); i++) fx.drops.add({ x: l.x, y: .08, z: l.z, vx: across.x * side * rand(1, 8) - back.x * v * rand(.72, 1), vy: rand(2.5, 8) * (.45 + deep * .6), vz: across.z * side * rand(1, 8) - back.z * v * rand(.72, 1), life: rand(.4, .9), floor: 0 });
      } else fx.clouds.add({ x: l.x, y: l.y, z: l.z, vx: -back.x * v * rand(.74, 1) + across.x * side * rand(0, 3.4), vy: rand(.6, 2.4), vz: -back.z * v * rand(.74, 1) + across.z * side * rand(0, 3.4), size: rand(.6, 1.3), grow: (s.drifting ? 6.5 : 5) + (key ? 1.5 : 0), alpha: (s.drifting ? 1 : .85) * rand(.6, 1), life: (s.drifting ? rand(.9, 1.9) : rand(.6, 1.35)) * (key ? 1.7 : 1), tone: Math.random() < .5 ? sand : pale, drag: 2, rise: 1 });
    }
    if (wet) { fx.ruts.lift(key); fx.ruts.lift(key + 9); }
    else for (const [i, side] of [[key, -1], [key + 9, 1]]) { world(car, side * REAR.x - .2, .02, REAR.z, l); world(car, side * REAR.x + .2, .02, REAR.z, r); fx.ruts.mark(i, l, r, s.drifting ? .85 : .42); }
  }
  const sparks = (x, y, z, count, along, wide, floor) => { for (let i = 0; i < count; i++) fx.sparks.add({ x, y, z, vx: ahead.x * along * rand(.3, 1) + rand(-wide, wide), vy: rand(.6, 6.5), vz: ahead.z * along * rand(.3, 1) + rand(-wide, wide), life: rand(.22, .72), floor }); };
  const burst = (x, y, z, count, tone, size, speed, alpha = .7, more = {}) => { for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, v = rand(.2, 1) * speed; fx.clouds.add({ x, y, z, vx: Math.cos(a) * v + ahead.x * speed, vy: rand(.4, 3.4), vz: Math.sin(a) * v + ahead.z * speed, size: rand(.6, 1.2) * size, grow: 4.2 * size, alpha: alpha * rand(.6, 1), life: rand(.7, 1.7), tone, drag: 2.4, floor: spot.y, ...more }); } };
  const splash = (count, power) => {
    burst(spot.x + ahead.x * 1.5, .15, spot.z + ahead.z * 1.5, count, spray, .9, 8 * power, .5, { rise: -10, vy: rand(3, 7) * power, life: rand(.6, 1), floor: 0 });
    for (let i = 0; i < count * 3; i++) { const a = Math.random() * 6.283, v = rand(2, 9) * power; fx.drops.add({ x: spot.x + Math.cos(a) * 1.4, y: .1, z: spot.z + Math.sin(a) * 1.4, vx: Math.cos(a) * v + ahead.x * 18, vy: rand(3, 9) * power, vz: Math.sin(a) * v + ahead.z * 18, life: rand(.5, 1.1), floor: 0 }); }
  };
  function react(events, s) {
    orient(s.d, s.x, basis); ahead.setFromMatrixColumn(basis, 2).negate(); across.setFromMatrixColumn(basis, 0);
    place(s.d, s.x, s.height - lift(s.d), spot);
    const nose = l.copy(spot).addScaledVector(ahead, 2.4);
    for (const e of events) {
      if (e.type === "smash" || (e.type === "crash" && !e.kind)) {
        blocks.hit(e.id, Math.max(15, s.speed * (e.type === "smash" ? .95 : .7)));
        burst(nose.x, nose.y + .6, nose.z, 16, sand, 1.1, 7); sparks(nose.x, nose.y + .6, nose.z, 40, s.speed * .8, 6, spot.y);
        shake = Math.max(shake, e.type === "smash" ? .6 : 1); flash = Math.max(flash, .4);
      } else if (e.type === "crash") { burst(nose.x, nose.y + .5, nose.z, 24, sand, 1.3, 6); burst(nose.x, nose.y + .9, nose.z, 6, soot, .8, 5, .5); sparks(nose.x, nose.y + .5, nose.z, 50, 14, 8, spot.y); shake = 1; }
      else if (e.type === "bump") { place(e.d, e.x, .6, r); sparks(r.x, r.y, r.z, 28, s.speed * .7, 4.5, r.y - .6); shake = Math.max(shake, .5); }
      else if (e.type === "scrape") { place(s.d + rand(-1.4, 1.6), s.x + e.side * 1.25, rand(.3, .9), r); if (e.rock) sparks(r.x, r.y, r.z, high ? 5 : 2, s.speed * .75, 2.6, r.y - .5); else burst(r.x, r.y, r.z, 1, sand, .9, 3); shake = Math.max(shake, .22); }
      else if (e.type === "land") { if (e.wet) splash(18, 1); else burst(spot.x, spot.y + .1, spot.z, 26, sand, 1.35, 8); shake = Math.max(shake, .7); }
      else if (e.type === "splash") { splash(16, .8); shake = Math.max(shake, .3); }
      else if (e.type === "nitro") { flash = e.jets > 2 ? 1 : .7; shake = Math.max(shake, e.jets > 2 ? .5 : .3); }
      else if (e.type === "pass") flash = Math.max(flash, .3);
    }
  }

  // --- Camera -------------------------------------------------------------
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), view = new THREE.Vector3(), ndc = new THREE.Vector3(), cam = { x: 0, h: 0, aim: 0, roll: 0, fov: 58, back: 6.8 };
  function aim(roll = 0) { camera.up.set(0, 1, 0); camera.position.copy(eye); camera.lookAt(look); if (roll) camera.rotateZ(roll); }
  function chase(s, dt) {
    const k = rate => camReady && dt ? ease(rate, dt) : 1, rush = clamp((s.speed - 34) / (NITRO - 34), 0, 1.25), tall = clamp(1.25 / camera.aspect, 1, 2.1), hop = s.height - lift(s.d);
    cam.x += (s.x * .88 - s.vx * .035 - cam.x) * k(6.5);
    cam.h += (hop * .72 - cam.h) * k(hop > cam.h ? 6 : 4);
    cam.aim += (s.vx * .11 + curvature(s.d + 26) * 430 - cam.aim) * k(3.4);
    cam.roll += (clamp(-curvature(s.d) * s.speed * .2 - s.vx * .0036, -.08, .08) - cam.roll) * k(4);
    cam.back += ((6.5 + rush * .8 + s.burn * .5) * (1 + (tall - 1) * .55) - cam.back) * k(3);
    const wide = 56 + rush * 12 + s.burn * 5;
    cam.fov += ((tall > 1 ? wide + (tall - 1) * 17 : wide) - cam.fov) * k(s.burn ? 6 : 3.8);
    const from = s.d - cam.back, base = Math.max(surface(from, cam.x), surface(s.d, s.x) - .6, 0);
    place(from, cam.x, 0, eye); eye.y = base + 2.62 + .3 * rush + cam.h + (tall - 1) * .8;
    place(s.d + 14, s.x * .82 + cam.aim * .35, 0, look); look.y = Math.max(look.y, surface(s.d, s.x) - 1) + 1.15 + cam.h * .7;
    if (!camReady) cam.eye = eye.y;
    // Rolling ground should lift the view, never jolt it.
    eye.y = cam.eye += (eye.y - cam.eye) * k(9);
    camReady = true;
    const rough = reducedMotion ? 0 : shake * .11 + s.burn * .009 + rush * .005;
    if (rough) { eye.y += Math.sin(clock * 71) * rough; eye.x += Math.sin(clock * 57 + 1) * rough * .7; look.y += Math.sin(clock * 63 + 2) * rough; }
    camera.fov = cam.fov;
    aim(reducedMotion ? 0 : cam.roll);
  }
  // A low portrait from the water's edge. The sun stands behind the flag.
  function portrait(s, ended) {
    const a = ended ? 2.5 + clock * .12 : -.52 + (reducedMotion ? 0 : Math.sin(clock * .16) * .16), tall = clamp(1.5 / camera.aspect, 1, 2.6), reach = (ended ? 9 : 6.9) * tall;
    place(s.d + Math.cos(a) * reach, clamp(s.x + Math.sin(a) * reach, -13, 13), 0, eye);
    eye.y = Math.max(eye.y, 0) + (ended ? 2 : .92) + (tall - 1) * .8;
    place(s.d - .2, s.x + .5 / tall, 0, look); look.y = Math.max(look.y, -.1) + 1.12 + (tall - 1) * .1;
    camera.fov = 42; camReady = false;
    aim();
  }

  let draw = null;
  const near = () => { const e = shore(sim.state.d), w = shore(sim.state.d + 150); return e < 60 || w < 120; };
  if (live && setDraw) {
    draw = createFinish(renderer, scene, camera, { high, prepare: () => { if (!mirror) return; if (water.sheets.some(o => o.visible) && near()) mirror.render(); else mirror.uniforms.uMirrorOn.value = 0; } });
    if (draw) setDraw(draw);
  }
  for (const sheet of water.sheets) hidden.push(sheet);
  if (mirror) { const paint = mirror.render; mirror.render = () => { for (const o of hidden) o.visible = false; try { return paint(); } finally { for (const o of hidden) o.visible = true; } }; }

  // The sun moves only on the cut between the portrait and the race.
  const ray = SUN.clone();
  function setSun(posed) {
    const next = posed ? POSED : SUN;
    if (ray.equals(next)) return;
    ray.copy(next); air.uSun.value.copy(ray);
    // Side light needs a hotter dye to read as well as the low sun ahead.
    ember.set(0xff4a1c).multiplyScalar(posed ? 2.6 : 1);
    // Baked shade was marched for the race sun.
    air.uShade.value.w = posed ? 0 : 1;
    if (environment) { scene.environment = environment[posed ? "posed" : "race"].texture; for (const m of shiny) m.envMap = scene.environment; }
  }
  function light(s, posed) {
    const t = sun.target.position, cell = .5;
    place(s.d + (posed ? -14 : 30), 0, 0, t);
    // Snap to texels, or shadow edges crawl.
    t.set(Math.round(t.x / cell) * cell, Math.round(t.y / cell) * cell, Math.round(t.z / cell) * cell);
    sun.position.copy(t).addScaledVector(ray, 190);
    air.uShade.value.x = t.x; air.uShade.value.y = t.z;
    air.uHaze.value.z = surface(s.d, 0) - lift(s.d) - 2;
    const gap = s.d - s.storm, storm = posed ? 0 : clamp((150 - gap) / 150, 0, 1);
    air.uHaze.value.w += (storm - air.uHaze.value.w) * .05;
    if (!draw) return;
    camera.updateMatrixWorld();
    ndc.copy(camera.position).addScaledVector(ray, 100).project(camera);
    camera.getWorldDirection(view);
    const facing = view.dot(ray), off = Math.max(Math.abs(ndc.x), Math.abs(ndc.y));
    draw.set({ at: { x: ndc.x * .5 + .5, y: ndc.y * .5 + .5 }, shaft: facing > 0 ? .10 * clamp((facing - .35) / .4, 0, 1) * clamp((2.1 - off) / .8, 0, 1) : 0, rush: reducedMotion ? 0 : clamp((cam.fov - 64) / 14, 0, 1) * (s.burn ? 1 : .4), time: clock, flash });
  }

  const driver = motion("d", "x", "vx", "speed", "height", "vy"), traffic = pack.map(() => motion("d", "x", "vx", "speed", "height", "vy"));
  const capture = () => { driver.capture(sim.state); traffic.forEach((t, i) => t.capture(sim.state.rivals[i])); };
  function wake(i, car, s, moving) {
    const wet = car.root.visible && washAt(s.d) && s.height <= lift(s.d) + .1 ? clamp(s.speed / 34, moving ? 0 : .0, 1) : 0, c = water.cars[i];
    c.set(car.root.matrix.elements[12], car.root.matrix.elements[14], c.z + (wet - c.z) * .2, car.root.visible ? 1 : 0);
    back.setFromMatrixColumn(car.root.matrix, 2);
    water.aim[i].set(-back.x, -back.z).normalize();
  }
  function render(dt, mode, alpha) {
    dt = Math.min(dt, .05);
    clock += dt; air.uTime.value = clock;
    const s = driver.sample(sim.state, alpha), posed = mode === "ready", moving = posed || mode === "paused" ? 0 : dt, done = mode === "ended" && s.ended;
    shake = Math.max(0, shake - dt * 2.6); flash = Math.max(0, flash - dt * 2.4);
    if (posed) s.speed = s.vx = 0;
    s.steer = posed ? -.7 : steering;
    pose(player, s, moving, 0);
    player.flag.rotation.y = posed ? -.62 : -2.05;
    wake(0, player, s, moving);
    pack.forEach((car, i) => {
      const o = traffic[i].sample(s.rivals[i], alpha);
      o.steer = undefined;
      if (posed) { o.d = parked[i][0]; o.x = parked[i][1]; o.speed = o.vx = 0; o.steer = i % 2 ? .8 : -.5; }
      const gap = o.d - s.d;
      car.root.visible = gap > -45 && gap < 620;
      if (car.root.visible) {
        pose(car, o, moving, i + 1);
        car.flag.rotation.y = player.flag.rotation.y;
        const close = gap < 55, cast = gap < 80;
        for (const part of car.small) part.visible = close;
        if (car.cast !== cast) { car.cast = cast; for (const part of car.solid) part.castShadow = cast; }
        if (moving && gap < 150 && gap > -10) trail(car, o, moving, reducedMotion ? .15 : high ? .5 : .25, i + 1);
      }
      wake(i + 1, car, o, moving);
    });
    if (moving) {
      trail(player, s, moving, reducedMotion ? .3 : high ? 1 : .55, 0);
      if (s.burn && Math.random() < dt * 24) { world(player, ...JETS[Math.floor(Math.random() * s.burn * 2)], l); ahead.setFromMatrixColumn(player.root.matrix, 2); sparks(l.x, l.y, l.z, 2, 4, 1.4, l.y - .6); }
      if (s.burn && Math.random() < dt * 9) { world(player, ...ZOOMIES[Math.random() < .5 ? 0 : 1], l); ahead.set(0, 0, 0); sparks(l.x, l.y, l.z, 5, 0, 1.6, l.y - .9); }
    }
    const power = player.jets[0].material.uniforms.uPower.value, more = player.jets[2].material.uniforms.uPower.value;
    glow.intensity = (power * 22 + more * 20) * (1 + .22 * Math.sin(clock * 47));
    player.materials.Taillight.emissiveIntensity += ((!posed && braking ? 9 : 1.5) - player.materials.Taillight.emissiveIntensity) * .35;
    player.materials.Burner.emissiveIntensity = 2 + 16 * power;
    player.materials.Intake.emissiveIntensity = 1.6 + 5 * power + 6 * more + (reducedMotion ? 0 : .5 * Math.sin(clock * 9));
    blocks.update(moving);
    fx.clouds.update(moving, camera.position); fx.sparks.update(moving); fx.drops.update(moving);
    setSun(posed);
    if (posed || done) portrait(s, done); else chase(s, dt);
    camera.near = .15; camera.far = 3000;
    camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    fx.motes.move(camera.position, live ? renderer.domElement.height : 900);
    light(s, posed);
    seen++;
  }

  function reset() {
    sim.reset(); capture(); fx.clear(); blocks.reset();
    camReady = braking = false; steering = shake = flash = dust = 0;
    air.uHaze.value.w = 0;
    pose(player, { ...sim.state, steer: 0 }, 0, 0);
  }
  reset();

  return {
    reset, render,
    update(dt, input = {}) {
      capture();
      sim.update(dt, input);
      steering = clamp(Number(input.x) || 0, -1, 1); braking = (Number(input.y) || 0) < 0;
      if (sim.state.events.length) react(sim.state.events, sim.state);
    },
    status: sim.status, inspect: sim.inspect,
    dispose() {
      scene.remove(root);
      restoreFilm();
      if (environment) { scene.environment = old.environment ?? null; environment.race.dispose(); environment.posed.dispose(); }
      scene.environmentIntensity = old.power;
      Object.assign(camera, { fov: old.fov, near: old.near, far: old.far });
      camera.up.set(0, 1, 0);
      camera.updateProjectionMatrix();
      mirror?.dispose();
      root.traverse(o => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
        o.customDepthMaterial?.dispose();
        o.shadow?.dispose?.();
        for (const m of [o.material].flat()) m?.dispose();
      });
      surfaces.dispose();
      root.clear();
    },
  };
}
