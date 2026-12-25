import { motion } from "../../motion.js";
import * as THREE from "three";
import { createSimulation, curvature, lift, pilot, JUMPS, LENGTH, NITRO, RAMP } from "./sim.js";
import { createAsset, createVehicle, vehicleMaterials, PIPES } from "./vehicle-mesh.js";
import { createSurfaces, prepareIronroadAssets } from "./assets.js";
import { createAir, dusty, SKY_TURN, SUN } from "./air.js";
import { bakeEnvironment, createCanyon, createSky } from "./canyon.js";
import { createOverpass, createSteelwork } from "./overpass.js";
import { createFreight } from "./freight.js";
import { addBurners, createEffects } from "./fx.js";
import { createIronroadComposer } from "./post.js";
import { altitude, frame, orient, place } from "./route.js";
import { createFlags, pennants } from "./flags.js";
import { createWash } from "./wash.js";
import { createContactShadow, CRAFT_STYLES, hotCore, rimLight, surfaceDetail } from "../../pbr-craft.js";
import { meta } from "./meta.js";

export { createAsset, createSimulation, meta };
export const botPolicy = pilot;
export const prepare = prepareIronroadAssets;

// How much of the desert each finish has picked up.
const wear = {
  Livery: [.34, .42], Stripe: [.4, .7], Plate: [.5, .7], Flare: [.55, .2], Steel: [.35, .4], Iron: [.3, .5], Alloy: [.2, .15], Pipe: [.12, .5], Black: [.45, 0],
  Rubber: [.75, 0], Tread: [.85, 0], Rim: [.5, .35], Disc: [0, .2], Drum: [.45, .9], Nitro: [.4, .4], Cloth: [.4, 0], Suit: [.35, 0], Helmet: [.3, .15], Chrome: [.12, .12], Cage: [.3, .3], Red: [.3, .2], Chalk: [.8, 0], Bolt: [.3, .5],
};
// Relief per finish: surface, tiles per metre, bump, roughness swing. Mirror
// chrome keeps a tight gloss while rust, rubber and cloth stay matte. The last
// figure is how dark the hollows go, and defaults to the bump.
const relief = {
  Livery: ["rust", .55, .05, .30, .16], Stripe: ["rust", .8, .08, .5, .30], Plate: ["panel", 1.5, .9, 1], Flare: ["steel", 2.4, .4, .6], Steel: ["steel", 4, .6, 1], Iron: ["rust", 5, .9, .8], Alloy: ["steel", 5, .4, .8],
  Pipe: ["steel", 3, .3, .8], Rim: ["steel", 5, .5, .9], Drum: ["rust", 2.6, 1, 1], Cage: ["rust", 4, .5, .9], Black: ["asphalt", 2, .4, .4], Rubber: ["asphalt", 1.6, .35, .3], Nitro: ["steel", 4, .3, .7], Bolt: ["steel", 9, .4, .8],
  Cloth: ["cloth", 3, 1.1, .5], Suit: ["cloth", 3, 1.1, .5], Chrome: ["steel", 4, .06, .35],
};
// Lamps: brightness against the showroom, and prisms per metre in the lens.
const lamps = { Headlight: [2.6, 26], Amber: [3, 40], Amberlamp: [3.4, 26], Taillight: [2.2, 46], Burner: [1, 0], Gauge: [1, 0] };
function weather(materials, air, surfaces) {
  for (const [name, m] of Object.entries(materials)) {
    const [dust, grime] = wear[name] ?? [0, 0];
    dusty(m, air, { dust, grime, scale: 1.9, key: name === "Glass" ? "glass" : "car" });
    if (relief[name]) { const [kind, scale, bump, rough, cavity = Math.min(1, bump)] = relief[name]; surfaceDetail(m, { map: surfaces.detail(kind), scale, bump, rough, cavity }); }
    if (lamps[name]) { m.emissiveIntensity *= lamps[name][0]; hotCore(m, { prism: lamps[name][1] }); }
    else if (name !== "Glass") rimLight(m, { sun: air.uSun, tint: CRAFT_STYLES.gritty.rimTint, cool: 0x10181f, strength: m.metalness > .5 ? 1.5 : 1, power: 4.5 });
  }
  return materials;
}

// The model view gets the same weathered paint the race uses.
export async function createShowcaseAsset(accent = meta.accent) {
  await prepareIronroadAssets();
  const surfaces = createSurfaces(), air = createAir(surfaces.grain());
  air.uHaze.value.x = 0;
  const { root } = createVehicle(accent, { materials: weather(vehicleMaterials(accent), air, surfaces) });
  root.updateMatrixWorld(true);
  return root;
}

const rivals = [["#9c2217", "#d8cbb4"], ["#38566b", "#c9b48b"], ["#c7992e", "#1c1a18"], ["#59623a", "#cfc2a4"], ["#b9b2a4", "#a32a15"]];
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createGame({ afterDraw, renderer, scene, camera, setDraw, quality = "high", seed = 721, options = {}, reducedMotion = false, finish = () => {}, sound = () => {} }) {
  const { difficulty = "standard", accent = meta.accent } = options;
  const live = Boolean(renderer?.isWebGLRenderer), high = quality !== "low", headless = !live;
  const sim = createSimulation({ seed, difficulty, finish, sound });
  const root = new THREE.Group();
  root.name = "Ironroad";
  scene.add(root);

  const surfaces = createSurfaces(live ? Math.min(high ? 12 : 4, renderer.capabilities.getMaxAnisotropy()) : 1);
  const air = createAir(surfaces.grain());
  const sky = createSky(air, surfaces);
  const low = new THREE.Vector3(Math.sin(3.04) * Math.cos(.25), Math.sin(.25), -Math.cos(3.04) * Math.cos(.25));
  const environment = live ? { race: bakeEnvironment(renderer, surfaces, air, SUN), hero: bakeEnvironment(renderer, surfaces, air, low) } : null;
  const old = { exposure: renderer?.toneMappingExposure, mapping: renderer?.toneMapping, fov: camera.fov, far: camera.far, near: camera.near, power: scene.environmentIntensity };
  if (environment) {
    scene.environment = environment.race.texture;
    scene.environmentIntensity = .62;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = CRAFT_STYLES.gritty.exposure;
  }
  root.add(sky);

  const sun = new THREE.DirectionalLight(0xffc084, 11.5);
  sun.castShadow = live && high;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 40, bottom: -40, near: 1, far: 330 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .035;
  sun.shadow.radius = 2.2;
  root.add(sun, sun.target, new THREE.HemisphereLight(0xffd9b0, 0x8a5535, live && environment ? .12 : 1.4));

  const steel = createSteelwork(air, surfaces);
  createCanyon(root, air, surfaces, { gap: headless ? 9 : high ? 1 : 1.9, high });
  createWash(root, air, surfaces, { gap: headless ? 9 : high ? 1 : 1.8 });
  const road = createOverpass(root, air, surfaces, steel, { high, headless });
  createFlags(root, air, surfaces, steel, { count: high ? 86 : 44 });
  afterDraw?.(surfaces.details, road.dress);
  const freight = createFreight(root, air, surfaces, steel, { high, headless });
  const fx = createEffects(root, air, { high, calm: reducedMotion, stacks: headless ? {} : freight.plumes });

  // --- Cars ---------------------------------------------------------------
  // Soft occlusion under each floor pan, where a low sun cannot reach.
  const contact = createContactShadow({
    width: 1.72, length: 4.5, soft: .8, strength: .84,
    feet: [[-.84, -1.42, .10, .12], [.84, -1.42, .10, .12], [-.86, 1.36, .15, .14], [.86, 1.36, .15, .14]],
  });
  const shiny = [], pennant = pennants(air, surfaces);
  function rig(paint, stripe, hero) {
    const materials = weather(vehicleMaterials(paint, { stripe }), air, surfaces);
    if (environment) for (const m of Object.values(materials)) {
      // Bodywork mirrors the sky harder than the desert soaks it up.
      m.envMap = environment.race.texture; m.envMapIntensity = m.clearcoat ? .80 : m.metalness > .3 ? 1.1 : .62;
      shiny.push(m);
    }
    // Enamel is darker than its swatch in full sun, and the white is old.
    materials.Livery.color.multiplyScalar(.50);
    materials.Stripe.color.multiplyScalar(.52);
    const car = createVehicle(paint, { materials });
    const small = [];
    car.root.traverse(o => { if (o.isMesh && ["Chrome", "Red", "Gauge", "Cloth", "Suit", "Helmet", "Visor", "Cage", "Alloy", "Disc", "Chalk", "Iron", "Bolt"].includes(o.name)) small.push(o); });
    root.add(car.root);
    const rag = pennant();
    car.body.add(rag);
    small.push(rag);
    const under = contact.clone();
    under.position.y = .035;
    car.root.add(under);
    return { ...car, small, hero, flames: addBurners(car.body, air), yaw: 0, roll: 0, pitch: 0, heave: 0, sink: 0, turn: 0, spin: 0, steer: 0, last: 0, speed: 0, slope: 0, seam: 0, rough: 0 };
  }
  const player = rig(accent, "#e9dfcb", true);
  const pack = rivals.map(([paint, stripe]) => rig(paint, stripe, false));
  const flare = new THREE.PointLight(0xff8b3a, 0, 16, 1.7);
  flare.position.set(0, .7, 3.4);
  player.body.add(flare);

  const basis = new THREE.Matrix4(), turn = new THREE.Matrix4(), spot = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const slopeAt = d => { const j = JUMPS.find(k => d >= k.d && d < k.lip); return j ? 2 * RAMP.rise * (d - j.d) / (RAMP.run * RAMP.run) : 0; };

  function pose(car, s, dt) {
    const { d, x, vx, speed, height } = s, snap = dt === 0;
    const accel = snap ? 0 : clamp((speed - car.speed) / Math.max(dt, .004), -40, 40);
    car.speed = speed;
    const flying = height > lift(d) + .03;
    const k = r => snap ? 1 : ease(r, dt);
    const slide = s.drifting ? Math.sign(s.steer || vx) * .30 : 0;
    car.yaw += (-Math.atan2(vx, Math.max(14, speed)) * 1.15 - slide - car.yaw) * k(s.drifting ? 5 : 8);
    car.roll += (clamp(vx * .0085 + curvature(d) * speed * speed * .0042, -.11, .11) - car.roll) * k(6);
    const target = flying ? clamp(s.vy * .022, -.17, .14) : clamp(accel * .0045, -.05, .055) + (s.boosting ? .022 : 0);
    car.pitch += (target - car.pitch) * k(flying ? 3 : 7);
    car.slope += (Math.atan(flying ? 0 : slopeAt(d)) - car.slope) * k(18);
    // Springs: seams and grit kick the body, landings crush it.
    if (!snap) {
      const seam = Math.floor(d / 24);
      if (!flying && seam !== car.seam) car.sink -= .30;
      car.seam = seam;
      if (car.air && !flying) car.sink -= clamp(1.3 + car.drop * -.24, 0, 3.4);
      car.sink += (-car.heave * 260 - car.sink * 17) * Math.min(dt, .033);
      car.heave = clamp(car.heave + car.sink * Math.min(dt, .033), -.13, .11);
    } else car.heave = car.sink = 0;
    car.air = flying;
    car.drop = s.vy;
    orient(d, basis);
    basis.extractBasis(right, up, back);
    place(d, x, height, spot);
    euler.set(car.slope, car.yaw, 0);
    basis.multiply(turn.makeRotationFromEuler(euler)).setPosition(spot);
    car.root.matrixAutoUpdate = false;
    car.root.matrix.copy(basis);
    car.root.matrixWorldNeedsUpdate = true;
    const jitter = flying || reducedMotion ? 0 : Math.sin(d * 1.9) * .0035 + Math.sin(d * 5.3 + car.last) * .0022;
    car.body.position.y = car.heave + jitter + (flying ? .045 : 0);
    car.body.rotation.set(car.pitch, 0, car.roll);
    car.steer += (clamp(-(s.steer ?? vx * .12) * .34 + (s.drifting ? Math.sign(s.steer || 1) * .55 : 0), -.5, .5) - car.steer) * k(10);
    car.spin -= speed * dt / .4;
    for (const [i, w] of car.wheels.entries()) {
      w.spin.rotation.x = (w.side < 0 ? -1 : 1) * car.spin * (s.boosting && i > 1 ? 1.12 : 1);
      if (i < 2) w.steer.rotation.y = car.steer;
      w.steer.position.y = w.spec.y + (flying ? -.075 : clamp(Math.sin(d * (1.3 + i * .37) + i * 2) * .006, -.02, .02));
    }
    for (const f of car.flames) {
      const u = f.material.uniforms.uPower, want = s.boosting ? 1 : 0;
      u.value += (want - u.value) * (snap ? 1 : ease(want ? 26 : 9, dt));
      f.visible = u.value > .02;
    }
  }

  // --- Effects ------------------------------------------------------------
  const l = new THREE.Vector3(), r = new THREE.Vector3(), forward = new THREE.Vector3(), rand = (a, b) => a + Math.random() * (b - a);
  const sand = [.62, .43, .275], smoke = [.55, .50, .46], soot = [.10, .085, .075];
  let steering = 0, hit = 0, flash = 0, shake = 0, clock = 0, puffClock = 0, camReady = false, wasFlying = false;
  const world = (car, x, y, z, out) => out.set(x, y, z).applyMatrix4(car.root.matrix);

  function exhaust(car, s, dt, amount) {
    const flying = s.height > lift(s.d) + .03;
    if (flying || s.speed < 8) { fx.skids.lift(0); fx.skids.lift(1); return; }
    const heavy = s.drifting ? 1 : s.boosting ? .55 : Math.abs(s.x) > 5.6 ? .5 : .22;
    puffClock += dt * amount * (s.drifting ? 84 : 34 + 34 * heavy);
    back.setFromMatrixColumn(car.root.matrix, 2);
    while (puffClock > 1) {
      puffClock--;
      const side = Math.random() < .5 ? -1 : 1;
      world(car, side * rand(.7, 1.0), .16, 1.55 + Math.random() * .5, l);
      const v = s.speed * rand(.25, .55);
      const tone = s.drifting && Math.random() < .6 ? smoke : sand;
      fx.puffs.add({ x: l.x, y: l.y, z: l.z, vx: -back.x * v + rand(-1.6, 1.6), vy: rand(.5, 1.9), vz: -back.z * v + rand(-1.6, 1.6), size: rand(.45, .9), grow: s.drifting ? 4.6 : 3.4, alpha: (s.drifting ? .66 : .24 + .36 * heavy) * rand(.7, 1), life: s.drifting ? rand(.8, 1.7) : rand(.5, 1.15), tone, drag: 2.2, rise: .9 });
    }
  }
  function sparks(x, y, z, count, along, spread, floor) {
    for (let i = 0; i < count; i++) fx.sparks.add({ x, y, z, vx: forward.x * along * rand(.3, 1) + rand(-spread, spread), vy: rand(.6, 6.5), vz: forward.z * along * rand(.3, 1) + rand(-spread, spread), life: rand(.22, .72), floor });
  }
  function burst(x, y, z, count, tone, size, speed, alpha = .7) {
    for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, v = rand(.2, 1) * speed; fx.puffs.add({ x, y, z, vx: Math.cos(a) * v + forward.x * speed, vy: rand(.4, 3.4), vz: Math.sin(a) * v + forward.z * speed, size: rand(.6, 1.2) * size, grow: 4.2 * size, alpha: alpha * rand(.6, 1), life: rand(.7, 1.7), tone, drag: 2.4, floor: spot.y }); }
  }
  function react(events, s) {
    orient(s.d, basis);
    forward.setFromMatrixColumn(basis, 2).negate();
    place(s.d, s.x, s.height, spot);
    for (const e of events) {
      if (e.type === "crash") {
        road.blocks.hit(e.id, Math.max(16, s.speed * 1.25));
        burst(spot.x + forward.x * 2, spot.y + .5, spot.z + forward.z * 2, 22, sand, 1.2, 7);
        burst(spot.x + forward.x * 2, spot.y + .8, spot.z + forward.z * 2, 7, soot, .8, 5, .5);
        sparks(spot.x + forward.x * 2.4, spot.y + .5, spot.z + forward.z * 2.4, 46, 26, 7, spot.y);
        hit = 1; shake = 1;
      } else if (e.type === "bump") {
        place(e.d, e.x, .55, l);
        sparks(l.x, l.y, l.z, 26, 22, 4.5, l.y - .5); shake = Math.max(shake, .55);
      } else if (e.type === "scrape") {
        place(s.d + rand(-1.4, 1.6), e.side * 8.13, rand(.35, .8), l);
        sparks(l.x, l.y, l.z, high ? 5 : 2, s.speed * .75, 2.6, l.y - .5); shake = Math.max(shake, .22);
      } else if (e.type === "land") {
        burst(spot.x, spot.y + .1, spot.z, 26, sand, 1.25, 8); sparks(spot.x, spot.y + .15, spot.z, 26, 24, 4, spot.y);
        shake = Math.max(shake, .75);
      } else if (e.type === "strip") { flash = Math.max(flash, .6); sparks(spot.x, spot.y + .2, spot.z, 22, 34, 4, spot.y); }
      else if (e.type === "nitro") { flash = 1; shake = Math.max(shake, .35); }
      else if (e.type === "pass") flash = Math.max(flash, .34);
      else if (e.type === "checkpoint") flash = Math.max(flash, .5);
      else if (e.type === "recover") camReady = false;
    }
  }

  // --- Camera -------------------------------------------------------------
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), swing = { x: 0, h: 0, aim: 0, roll: 0, fov: 56, back: 6.6 }, ndc = new THREE.Vector3();
  function aim(roll) {
    camera.up.set(0, 1, 0);
    camera.position.copy(eye);
    camera.lookAt(look);
    if (roll) camera.rotateZ(roll);
  }
  function chase(s, dt) {
    const k = rate => camReady && dt ? ease(rate, dt) : 1, rush = clamp((s.speed - 34) / (NITRO - 34), 0, 1), tall = clamp(1.25 / camera.aspect, 1, 2.1);
    swing.x += (s.x * .90 - s.vx * .035 - swing.x) * k(6.5);
    swing.h += (s.height * .72 - swing.h) * k(s.height > swing.h ? 6 : 4);
    swing.aim += (s.vx * .11 + curvature(s.d + 26) * 430 - swing.aim) * k(3.4);
    swing.roll += (clamp(-curvature(s.d) * s.speed * .20 - s.vx * .0034, -.075, .075) - swing.roll) * k(4);
    swing.back += ((6.15 + rush * .75 + (s.boosting ? .75 : 0)) * (1 + (tall - 1) * .55) - swing.back) * k(3);
    const wide = 55 + rush * 13 + (s.boosting ? 9 : 0);
    swing.fov += ((tall > 1 ? wide + (tall - 1) * 17 : wide) - swing.fov) * k(s.boosting ? 6 : 3.8);
    camReady = true;
    place(s.d - swing.back, swing.x, 2.45 + .33 * rush + swing.h + (tall - 1) * .8, eye);
    place(s.d + 13, s.x * .82 + swing.aim * .35, 1.05 + swing.h * .7, look);
    const rough = reducedMotion ? 0 : shake * .11 + (s.boosting ? .013 : 0) + rush * .004;
    if (rough) { eye.y += Math.sin(clock * 71) * rough; eye.x += Math.sin(clock * 57 + 1) * rough * .7; look.y += Math.sin(clock * 63 + 2) * rough; }
    if (s.fall) look.y -= clamp(s.fall * .05, 0, 2.4);
    camera.fov = swing.fov;
    aim(reducedMotion ? 0 : swing.roll);
  }
  // Low three-quarter view. The sun rakes across the car and lights the train
  // and the far wall behind it.
  function hero(s, dt, ended) {
    const a = (ended ? 2.55 + clock * .13 : .58 + (reducedMotion ? 0 : Math.sin(clock * .17) * .26)), tall = clamp(1.5 / camera.aspect, 1, 2.6);
    const reach = (ended ? 8.6 : 6.3) * tall;
    const side = s.x + Math.sin(a) * reach, ahead = s.d + Math.cos(a) * reach;
    place(ahead, clamp(side, -7.6, 7.6), (ended ? 2.1 : .98) + (tall - 1) * .9, eye);
    place(s.d + .1, s.x - .35 / tall, .92 + (tall - 1) * .1, look);
    camera.fov = 41;
    camReady = false;
    aim(0);
  }

  const sunView = new THREE.Vector3();
  let draw = null;
  if (live && setDraw) { draw = createIronroadComposer(renderer, scene, camera, high); if (draw) setDraw(draw); }

  // The attract view is a photograph, so it may choose its own hour. The sun
  // changes only on the cut between the hero and chase cameras.
  const ray = SUN.clone();
  function setSun(posed) {
    const next = posed ? low : SUN;
    if (ray.equals(next)) return;
    ray.copy(next);
    air.uSun.value.copy(ray);
    sky.material.uniforms.uTurn.value = (SKY_TURN + Math.atan2(SUN.z, SUN.x) - Math.atan2(ray.z, ray.x)) / (Math.PI * 2);
    if (environment) { scene.environment = environment[posed ? "hero" : "race"].texture; for (const m of shiny) m.envMap = scene.environment; }
  }
  function light(s) {
    place(s.d + 26, 0, 0, sun.target.position);
    // Snap to shadow texels so edges do not crawl.
    const t = sun.target.position, cell = .5;
    t.set(Math.round(t.x / cell) * cell, Math.round(t.y / cell) * cell, Math.round(t.z / cell) * cell);
    sun.position.copy(t).addScaledVector(ray, 170);
    air.uHaze.value.z = altitude(s.d) - 4;
    if (!draw) return;
    camera.updateMatrixWorld();
    ndc.copy(camera.position).addScaledVector(ray, 100).project(camera);
    camera.getWorldDirection(sunView);
    const facing = sunView.dot(ray), off = Math.max(Math.abs(ndc.x), Math.abs(ndc.y));
    draw.set({
      sun: { x: ndc.x * .5 + .5, y: ndc.y * .5 + .5 }, shaft: facing > 0 ? .15 * clamp((facing - .35) / .4, 0, 1) * clamp((2.1 - off) / .8, 0, 1) : 0,
      rush: reducedMotion ? 0 : clamp((swing.fov - 64) / 14, 0, 1) * (s.boosting ? 1 : .35), time: clock, flash,
    });
  }

  const driver = motion("d", "x", "vx", "speed", "height", "vy");
  const traffic = pack.map(() => motion("d", "x", "vx", "speed", "height", "vy"));
  function capture() {
    driver.capture(sim.state);
    for (let i = 0; i < pack.length; i++) traffic[i].capture(sim.state.rivals[i]);
  }
  function render(dt, mode, alpha) {
    dt = Math.min(dt, .05);
    clock += dt;
    air.uTime.value = clock;
    const s = driver.sample(sim.state, alpha), racing = mode === "play" || mode === "playing" || mode === "paused", moving = mode === "paused" || mode === "ready" ? 0 : dt;
    shake = Math.max(0, shake - dt * 2.6); flash = Math.max(0, flash - dt * 2.4); hit = Math.max(0, hit - dt * 2);
    const still = mode === "ready";
    if (still) s.speed = s.vx = 0;
    s.steer = still ? .55 : steering;
    pose(player, s, still ? 0 : moving);
    pack.forEach((car, i) => {
      const o = traffic[i].sample(s.rivals[i], alpha), gap = o.d - s.d;
      car.root.visible = gap > -45 && gap < 620;
      if (!car.root.visible) return;
      o.steer = 0;
      o.boosting = !still && o.speed > 50 && Math.floor(clock * .37 + i * 1.7) % 4 === 0;
      pose(car, o, still ? 0 : moving);
      const near = gap < 70;
      for (const part of car.small) part.visible = near;
      if (moving && o.speed > 10 && gap < 130 && gap > -8 && Math.random() < dt * 40) {
        world(car, rand(-.9, .9), .2, 2, l);
        back.setFromMatrixColumn(car.root.matrix, 2);
        fx.puffs.add({ x: l.x, y: l.y, z: l.z, vx: -back.x * o.speed * .4, vy: rand(.4, 1.5), vz: -back.z * o.speed * .4, size: .7, grow: 4.0, alpha: .42, life: 1.4, tone: sand, drag: 2 });
      }
    });
    if (moving) {
      exhaust(player, s, moving, reducedMotion ? .3 : high ? 1 : .55);
      if (s.drifting || (s.hits && s.stun > 8)) for (const [i, x] of [[0, -.86], [1, .86]]) {
        place(s.d, 0, .014, spot);
        world(player, x - .17, .014 - 0, 1.36, l); world(player, x + .17, .014, 1.36, r);
        fx.skids.mark(i, l, r, s.drifting ? .85 : .5);
      } else { fx.skids.lift(0); fx.skids.lift(1); }
      if (s.boosting && Math.random() < dt * 22) { world(player, ...PIPES[Math.random() < .5 ? 0 : 1], l); forward.setFromMatrixColumn(player.root.matrix, 2); sparks(l.x, l.y, l.z, 2, 3, 1.4, l.y - .5); }
    }
    flare.intensity = player.flames[0].material.uniforms.uPower.value * (24 + 7 * Math.sin(clock * 47));
    const brake = !still && steering !== null && braking;
    player.materials.Taillight.emissiveIntensity += ((brake ? 13 : 3.6) - player.materials.Taillight.emissiveIntensity) * .35;
    player.materials.Burner.emissiveIntensity = 2.2 + 16 * player.flames[0].material.uniforms.uPower.value;
    road.amber.emissiveIntensity = reducedMotion ? 5 : 3 + 6 * Math.max(0, Math.sin(clock * 5.2));
    road.red.emissiveIntensity = reducedMotion ? 4 : 1.6 + 7 * Math.max(0, Math.sin(clock * 2.3));
    freight.update(s.d, clock, false);
    road.blocks.update(moving);
    fx.puffs.update(moving, camera.position);
    fx.sparks.update(moving);
    setSun(mode === "ready");
    if (mode === "ready") hero(s, dt, false);
    else if (mode === "ended" && s.ended && !racing) hero(s, dt, true);
    else chase(s, dt);
    camera.near = .12; camera.far = 2600;
    camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    fx.motes.move(camera.position, live ? renderer.domElement.height : 900);
    light(s);
  }
  let braking = false;

  function reset() {
    sim.reset();
    capture();
    fx.clear();
    road.blocks.reset();
    camReady = false;
    steering = 0; braking = false; shake = flash = hit = 0;
    pose(player, { ...sim.state, steer: 0 }, 0);
  }
  reset();

  return {
    reset, render,
    update(dt, input = {}) {
      capture();
      sim.update(dt, input);
      steering = clamp(Number(input.x) || 0, -1, 1);
      braking = (Number(input.y) || 0) < 0 || Boolean(input.alt && !sim.state.airborne);
      if (sim.state.events.length) react(sim.state.events, sim.state);
    },
    status: sim.status,
    inspect: sim.inspect,
    dispose() {
      scene.remove(root);
      surfaces.dispose();
      if (environment) {
        scene.environment = null;
        environment.race.dispose();
        environment.hero.dispose();
        renderer.toneMapping = old.mapping;
        renderer.toneMappingExposure = old.exposure;
      }
      scene.environmentIntensity = old.power;
      Object.assign(camera, { fov: old.fov, near: old.near, far: old.far });
      camera.up.set(0, 1, 0);
      camera.updateProjectionMatrix();
      root.traverse(o => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
        o.customDepthMaterial?.dispose();
        if (o.shadow) o.shadow.dispose?.();
        for (const m of [o.material].flat()) {
          if (!m) continue;
          for (const [key, v] of Object.entries(m)) if (v?.isTexture && key !== "envMap") v.dispose();
          m.dispose();
        }
      });
      root.clear();
    },
  };
}
