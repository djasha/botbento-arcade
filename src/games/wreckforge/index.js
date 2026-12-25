import { prepareGeometry } from "../../geometry.js";
import { offline } from "../../art.js";
import { motion } from "../../motion.js";
import * as T from "three";
import { SUN, air, createRelief, finishRig, getAssets, prepareWreckforgeAssets } from "./assets.js";
import { createContactShadow, createMirror, useFilmic } from "../../pbr-craft.js";
import { createEffects, installCloudAtlas } from "./fx.js";
import { BRICKISH, siteDust } from "./palette.js";
import { createModules, dress, hasFar, structureMaterials } from "./modules.js";
import { createComposer } from "./post.js";
import { buildRig } from "./rig-mesh.js";
import { BLOCK, FREE, GONE, REST, STAND, botPolicy, createSimulation } from "./sim.js";
import { createWorld } from "./world.js";
import { meta } from "./meta.js";

export { createSimulation, botPolicy, meta };
export async function prepare() {
  if (offline() || getAssets()) return;
  await Promise.all([prepareWreckforgeAssets(), prepareGeometry("clouds", installCloudAtlas)]);
}
export const createAsset = (accent = meta.accent) => buildRig(accent);

const VIEW = 330, DETAIL = 120, TRAIL = 26;

export function createGame({ afterDraw, scene, camera, renderer, setDraw, options = {}, quality, seed = 721, reducedMotion = false, finish, sound }) {
  const low = quality === "low", sim = createSimulation({ seed, difficulty: options.difficulty, finish, sound }), world = sim.world;
  const root = new T.Group(); root.name = "Wreckforge"; scene.add(root);
  const shared = air(), before = { env: scene.environment, envI: scene.environmentIntensity, rot: scene.environmentRotation.clone(), fov: camera.fov, near: camera.near, far: camera.far };
  // Puddles lie at road height, so one mirror serves them all. High quality only.
  const relief = createRelief(), flat = [], mirror = low ? null : createMirror(renderer, scene, camera, { level: .035, scale: .4, every: 2, hide: flat });
  const materials = structureMaterials(shared, !low), modules = createModules(shared, materials), quarry = createWorld(root, shared, materials, modules, low, { relief, mirror }), fx = createEffects(root, shared, materials, low);

  flat.push(...quarry.flat);
  afterDraw?.(getAssets()?.details, quarry.dress);

  // ---- light ------------------------------------------------------------------
  const live = Boolean(renderer?.getContext), restoreTone = live ? useFilmic(renderer, 1) : null;
  let environment = null;
  if (live) {
    const pmrem = new T.PMREMGenerator(renderer), hdr = getAssets()?.hdr;
    if (hdr) environment = pmrem.fromEquirectangular(hdr);
    else {
      const s = new T.Scene(), dome = new T.Mesh(new T.SphereGeometry(40, 24, 12), new T.ShaderMaterial({ side: T.BackSide, uniforms: { g: shared.uGlow }, vertexShader: "varying vec3 r; void main(){ r=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying vec3 r; uniform vec3 g; void main(){ vec3 d=normalize(r); gl_FragColor=vec4(mix(vec3(.34,.27,.24),mix(vec3(.55,.42,.42),vec3(.24,.32,.55),max(d.y,0.)),step(0.,d.y))+vec3(3.,1.4,.5)*pow(max(dot(d,g),0.),7.),1.); }" }));
      s.add(dome); environment = pmrem.fromScene(s, .03); dome.geometry.dispose(); dome.material.dispose();
    }
    pmrem.dispose();
    scene.environment = environment.texture; scene.environmentIntensity = getAssets()?.hdr ? .5 : .5;
    // Same turn as the painted dome, expressed the way three rotates lookups.
    scene.environmentRotation.set(0, getAssets()?.hdr ? -(Math.atan2(shared.uGlow.value.z, shared.uGlow.value.x) - .145 * Math.PI * 2) : 0, 0);
  }
  const sun = new T.DirectionalLight(0xffb878, 10.5), fill = new T.HemisphereLight(0x8fa6e6, 0x6a4a34, .35);
  sun.castShadow = !low; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .07; sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 58, bottom: -46, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix();
  root.add(sun, sun.target, fill);

  // ---- rig --------------------------------------------------------------------
  const rig = buildRig(options.accent ?? meta.accent, live), { turret, mortar, plow, roll, materials: skin } = rig.parts;
  finishRig(skin, shared, relief);
  // Two belts press the ground, and the hull hangs low between them.
  const contact = createContactShadow({ width: 3.5, length: 7.2, soft: 1.5, strength: .72, feet: [[-1.52, 0, .26, 2.2], [1.52, 0, .26, 2.2]], color: 0x060404, lift: .3 });
  contact.position.y = .07; contact.material.polygonOffsetFactor = -4; rig.add(contact); flat.push(contact);
  root.add(rig);
  const beam = new T.SpotLight(0xffe2b4, 0, 60, .5, .7, 1.4); beam.position.set(0, 3.4, -1.6); beam.target.position.set(0, .5, -22); rig.add(beam, beam.target);
  const shellMesh = new T.InstancedMesh(new T.SphereGeometry(.18, 10, 8).scale(1, 1, 2.6), new T.MeshBasicMaterial({ color: new T.Color(4.6, 1.7, .35) }), 12);
  shellMesh.frustumCulled = false; shellMesh.count = 0; root.add(shellMesh);

  // ---- instanced members ---------------------------------------------------------
  const slots = new Map(), m4 = new T.Matrix4(), local = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), unit = new T.Vector3(1, 1, 1), yAxis = new T.Vector3(0, 1, 0);
  const demand = new Map(), members = world.nodes.map((n) => {
    const d = dress(n.plan, world.sites[n.plan.s].plan);
    const list = (from) => from.map(([key, yaw, x, h, z]) => {
      const l = new T.Matrix4().compose(new T.Vector3(), new T.Quaternion().setFromAxisAngle(yAxis, yaw), new T.Vector3(x, h, z));
      demand.set(key, (demand.get(key) ?? 0) + 1);
      if (hasFar(key)) demand.set(key + "~", (demand.get(key + "~") ?? 0) + 1);
      const rest = new T.Matrix4().setPosition(n.plan.x, n.plan.y, n.plan.z).multiply(l);
      return { key, far: hasFar(key) ? key + "~" : key, local: l, rest: new Float32Array(rest.elements), a: Math.abs(Math.sin(n.id * 12.9)), b: Math.abs(Math.cos(n.id * 7.7)) };
    });
    return { whole: list(d.whole), broken: d.broken === d.whole ? null : list(d.broken) };
  });
  for (const m of members) m.broken ??= m.whole;
  function slot(key) {
    let s = slots.get(key);
    if (s) return s;
    const cap = demand.get(key), matrix = new T.InstancedBufferAttribute(new Float32Array(cap * 16), 16), shift = new T.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    matrix.setUsage(T.DynamicDrawUsage); shift.setUsage(T.DynamicDrawUsage);
    const meshes = modules.get(key).map(({ geometry, material, far }) => {
      geometry.setAttribute("aShift", shift);
      const mesh = new T.InstancedMesh(geometry, material, 0);
      mesh.instanceMatrix = matrix; mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = !low && !far && material !== materials.lit; mesh.receiveShadow = true; mesh.name = key;
      root.add(mesh);
      return mesh;
    });
    slots.set(key, s = { matrix, shift, meshes, n: 0 });
    return s;
  }
  const previous = new Float32Array(world.nodes.length * 8), rotation = new T.Quaternion(), position = new T.Vector3();
  function draw(list, n, moving, near, alpha) {
    if (moving) {
      v.set(n.x, n.y, n.z);
      q.set(n.qx, n.qy, n.qz, n.qw);
      const offset = n.id * 8;
      if (alpha < 1 && previous[offset + 7]) {
        v.lerp(position.fromArray(previous, offset), 1 - alpha);
        q.slerp(rotation.fromArray(previous, offset + 3), 1 - alpha);
      }
      m4.compose(v, q, unit);
    }
    for (const p of list) {
      const s = slot(near ? p.key : p.far), o = s.n * 16;
      if (moving) { local.multiplyMatrices(m4, p.local); s.matrix.array.set(local.elements, o); } else s.matrix.array.set(p.rest, o);
      s.shift.array[s.n * 2] = p.a; s.shift.array[s.n * 2 + 1] = p.b; s.n++;
    }
  }
  function drawMembers(z, alpha) {
    for (const s of slots.values()) s.n = 0;
    for (const n of world.nodes) {
      if (n.st === GONE) continue;
      const ahead = z - n.z;
      if (ahead < -TRAIL || ahead > VIEW) continue;
      const near = ahead < DETAIL, p = members[n.id];
      if (n.st === STAND) draw(p.whole, n, false, near);
      else draw(n.st === BLOCK ? p.whole : p.broken, n, true, near, alpha);
    }
    for (const s of slots.values()) {
      for (const mesh of s.meshes) mesh.count = s.n;
      if (!s.n) continue;
      s.matrix.clearUpdateRanges(); s.matrix.addUpdateRange(0, s.n * 16); s.matrix.needsUpdate = true;
      s.shift.clearUpdateRanges(); s.shift.addUpdateRange(0, s.n * 2); s.shift.needsUpdate = true;
    }
  }

  // ---- events to spectacle -----------------------------------------------------
  let trauma = 0, recoil = 0, flashAmount = 0, heapDirty = true, heapClock = 0, dustLeft = 0, mode = "ready", clock = 0;
  const shock = { x: 0, y: 0, z: 0, age: 9, power: 0 }, focus = new T.Vector3(), eye = new T.Vector3(), look = new T.Vector3(), aimAt = new T.Vector3();
  let settled = false;
  const shake = (amount, x, y, z) => { const d = Math.hypot(x - rig.position.x, z - rig.position.z); trauma = Math.min(1, trauma + amount / (1 + d * .028)); };
  const blastWave = (x, y, z, power) => { shock.x = x; shock.y = y; shock.z = z; shock.age = 0; shock.power = power; };
  function react() {
    for (const e of world.events) {
      const { x, y, z } = e, site = e.t === "break" || e.t === "shatter" ? world.sites[world.nodes[e.a].plan.s].plan : null;
      if (e.t !== "heap" && e.t !== "plow" && world.rig.d + z < -30) continue;
      switch (e.t) {
        case "shot": {
          const l = Math.hypot(e.a, e.b, e.c), a = e.a / l, c = e.c / l;
          recoil = 1; shake(.16, x, y, z); fx.flash(x + a * 2, y + .5, z + c * 2, 260, 13);
          for (let i = 0; i < 6; i++) fx.puff(x + a * i * .4, y + .1, z + c * i * .4, a * (16 - i * 2) + fx.spread(2), 1 + fx.spread(1.5), c * (16 - i * 2) + fx.spread(2), .26 + i * .06, 1.5, .24 + fx.rnd() * .2, .85, .1, .09, .08, 1.05, 5);
          for (let i = 0; i < 7; i++) fx.puff(x + a, y, z + c, a * (5 + i * 1.6) + fx.spread(2.4), 1.2 + fx.spread(1), c * (5 + i * 1.6) + fx.spread(2.4), .5, 1.5, 1.1 + fx.rnd(), .3, .5, .46, .42, .15, 2.4, .5);
          fx.spark(x + a, y, z + c, 12, 12, .5);
          break;
        }
        case "shell": fx.fireball(x, y, z, 4.4); fx.dust(x, y, z, 2.4, "concrete", 6); fx.spark(x, y, z, 46, 17, 1.2); fx.ember(x, y, z, 12, 2); fx.flash(x, y + 1, z, 900, 6); shake(.62, x, y, z); blastWave(x, y, z, .7); flashAmount = Math.max(flashAmount, .1 / (1 + Math.hypot(x - rig.position.x, z - rig.position.z) * .05)); break;
        case "tank":
          fx.fireball(x, y + .6, z, 10); fx.fireball(x, y + 5, z, 6.4); fx.dust(x, .8, z, 4.2, "earth", 9); fx.spark(x, y, z, 150, 27, 1.8, .05); fx.ember(x, y + 2, z, 90, 6); fx.flash(x, y + 4, z, 5200, 3.2);
          fx.scatter(["sheet", "steel"], x, y, z, 0, 6, 0, 16, .8, 13); shake(1, x, y, z); blastWave(x, y, z, 1.5); flashAmount = Math.max(flashAmount, .42 / (1 + Math.hypot(x - rig.position.x, z - rig.position.z) * .03)); break;
        case "drum": fx.fireball(x, y, z, 4); fx.spark(x, y, z, 30, 14, 1); fx.ember(x, y, z, 12, 2); fx.flash(x, y + 1, z, 700, 6); fx.scatter(["sheet"], x, y, z, 0, 5, 0, 2, .5, 8); shake(.2, x, y, z); break;
        case "break": {
          const kind = siteDust(site);
          if (dustLeft-- > 0) { fx.dust(x + fx.spread(1), y + fx.spread(1.2), z, .8 + fx.rnd() * .9, kind, 1); fx.dust(x + fx.spread(1.8), y + fx.spread(1.8), z, .5, kind, 1); }
          fx.scatter(site.skin === "steel" || kind === "steel" ? ["steel", "sheet"] : BRICKISH(site) ? ["brick", "brick", "masonry"] : ["concrete", "steel", "concrete"], x, y, z, 0, 1, 0, 3, .4, 4);
          if (kind === "steel" && fx.rnd() < .5) fx.spark(x, y, z, 7, 7, .7);
          break;
        }
        case "shatter": {
          const kind = siteDust(site), n = world.nodes[e.a].plan;
          if (dustLeft-- > 0) { fx.dust(x, y, z, 1.4 + fx.rnd() * 1.3, kind, 2); fx.dust(x + fx.spread(2.4), y + fx.spread(2.4), z, .8, kind, 1); }
          fx.scatter(kind === "steel" ? ["steel", "sheet"] : BRICKISH(site) ? ["brick", "brick", "brick", "masonry", "masonry"] : ["concrete", "concrete", "slab", "slab", "steel"], x, y, z, e.b, 2, e.c, 5 + Math.round(n.hx * n.hz), .55, 5);
          break;
        }
        case "land": {
          if (dustLeft-- > 0) fx.dust(x, y, z, Math.min(3.6, 1 + e.a * .045), "concrete", e.a > 22 ? 2 : 1);
          shake(Math.min(.12, e.a * .0024), x, y, z);
          break;
        }
        case "heap": case "plow": heapDirty = true; break;
        case "raze":
          shake(.68, x, y, z);
          flashAmount = Math.max(flashAmount, .12);
          break;
        case "topple": {
          const p = world.sites[e.a].plan, kind = siteDust(p), n = low ? 9 : 26;
          for (let i = 0; i < n; i++) { const a = i / n * 6.28; fx.dust(x + Math.cos(a) * p.ex, y + 1.5, z + Math.sin(a) * p.ez, 2.6, kind, 1); }
          shake(.5, x, y, z); break;
        }
        case "crack": for (let i = 0; i < 9; i++) fx.dust(x + fx.spread(4), y - 3, z + fx.spread(4), 2, "concrete", 1); break;
        case "creak": for (let i = 0; i < 5; i++) fx.dust(x + fx.spread(5), y + 1.4, z + fx.spread(5), .8, "concrete", 1); break;
        case "ram": {
          const n = low ? 26 : 90;
          // Ragged skirt of dust: every puff leaves at its own angle, pace and size so the front never reads as beads.
          for (let i = 0; i < n; i++) { const a = fx.rnd() * 6.28, s = 12 + fx.rnd() * 24, k = fx.rnd(); fx.puff(x + Math.cos(a) * 3, .3 + k * .7, z + Math.sin(a) * 3, Math.cos(a) * s, .6 + k * 1.8, Math.sin(a) * s, .7 + k * 1.5, 1.6 + fx.rnd() * 2.6, .8 + fx.rnd() * 1.1, .14 + fx.rnd() * .24, .58, .46, .34, 0, 1.9, .3); }
          shake(.7, x, y, z); blastWave(x, 2, z, 1.2); flashAmount = Math.max(flashAmount, .05); break;
        }
        case "smash": fx.scatter(["concrete", "steel"], x, y, z, 0, 3, -6, 9, .4, 6); fx.spark(x, y, z, 24, 11, .8); fx.dust(x, 1, z, 1.7, "concrete", 3); shake(.32, x, y, z); break;
        case "clang": fx.spark(x, y, z, 14, 8, .6); shake(.2 + e.a * .02, x, y, z); break;
      }
    }
  }

  const driver = motion("d", "x", "y", "vx", "aim");
  const tracers = new WeakMap(), shellAngle = new T.Euler();
  function update(dt, input) {
    driver.capture(world.rig);
    for (const n of world.nodes) {
      const i = n.id * 8;
      previous[i + 7] = n.st === BLOCK || n.st === FREE ? 1 : 0;
      if (!previous[i + 7]) continue;
      previous[i] = n.x; previous[i + 1] = n.y; previous[i + 2] = n.z;
      previous[i + 3] = n.qx; previous[i + 4] = n.qy; previous[i + 5] = n.qz; previous[i + 6] = n.qw;
    }
    for (const shell of world.shells) {
      if (!tracers.has(shell)) tracers.set(shell, motion("x", "y", "z"));
      tracers.get(shell).capture(shell);
    }
    dustLeft = Math.min(dustLeft + 5, 20);
    sim.update(dt, input);
    react();
  }
  function reset() { sim.reset(); fx.clear(); trauma = recoil = flashAmount = 0; heapDirty = true; settled = false; shock.age = 9; clock = 0; shift = 0; }
  let shift = 0, lean = 0;

  // ---- frame ---------------------------------------------------------------------
  const groundAt = (x, z) => { const i = Math.floor((x + 48) / 2), k = Math.floor((24 - z) / 2); return i < 0 || k < 0 || i >= 48 || k >= 360 ? 0 : world.pile[i + 48 * k] * .8; };
  function render(dt, next = "play", alpha) {
    const g = driver.sample(world.rig, alpha), ready = next === "ready", portrait = camera.aspect < .85;
    if (next !== mode) { mode = next; settled = false; }
    clock += dt; shared.uTime.value = clock;
    const still = reducedMotion || ready, t = clock;

    // Pose the rig. On the title screen it parks side-on under the first tower.
    if (ready) { rig.position.set(-3.0, 0, -19.6); rig.rotation.set(0, -2.72, 0); turret.rotation.y = 2.1; mortar.rotation.x = .5; plow.rotation.x = -.05; }
    else {
      const pitch = (groundAt(g.x, -g.d - 3) - groundAt(g.x, -g.d + 3)) * .05 + (g.ram > 0 ? .035 : 0);
      lean += (-g.vx * .045 - lean) * Math.min(1, dt * 8);
      rig.position.set(g.x, g.y + Math.sin(t * 31) * .008 * (reducedMotion ? 0 : 1), -g.d);
      rig.rotation.set(pitch + recoil * .02, lean * 1.6, lean * .16 + Math.sin(t * 23) * .003);
      turret.rotation.y = -g.aim * .95 - rig.rotation.y;
      const target = g.target >= 0 ? world.nodes[g.target] : null, high = target ? Math.min(.5, .1 + target.y * .018) : .14;
      mortar.rotation.x += (high - mortar.rotation.x) * Math.min(1, dt * 10);
      plow.rotation.x = Math.sin(g.d * .9) * .012 - (g.ram > 0 ? .06 : 0);
    }
    mortar.position.z = -.02 + recoil * .55; recoil *= Math.exp(-dt * 7);
    roll(ready ? 0 : g.d);
    skin.amber.emissiveIntensity = reducedMotion ? 4 : 1.8 + 7 * Math.max(0, Math.sin(t * 7)) ** 3;
    skin.heat.emissiveIntensity = g.ram > 0 ? 14 : 3.6 + Math.sin(t * 17) * .5;
    beam.intensity = low ? 0 : 130;

    if (dt > 0 && !ready && mode === "play") {
      const back = v.set(0, 0, 3.2).applyQuaternion(rig.quaternion), rate = dt * (g.speed * .7 + (g.ram > 0 ? 26 : 0));
      for (let i = 0; i < 2; i++) if (fx.rnd() < rate) { const s = i ? 1.5 : -1.5; fx.puff(g.x + s + back.x, .5, -g.d + 3.1, s * .5 + fx.spread(.6), .8, 1.6 + fx.rnd(), .45, 1.1, 1.3 + fx.rnd(), .26, .56, .44, .33, 0, 1.2, .2); }
      if (g.ram > 0) for (const s of [-.82, .82]) fx.puff(g.x + s, g.y + 4, -g.d + 1.4, fx.spread(.5), 7, 5, .13, .8, .24, .7, .1, .08, .07, .95, 2);
      else if (fx.rnd() < dt * 14) fx.puff(g.x + (fx.rnd() < .5 ? -.82 : .82), g.y + 4, -g.d + 1.4, fx.spread(.2), 2.4, .8, .16, .5, .9, .2, .12, .11, .1, .1, 1, .4);
    }
    // Title screen: something down the corridor is already burning.
    if (ready && dt > 0 && fx.rnd() < dt * 9) fx.puff(-19 + fx.spread(1.5), 11, -94 + fx.spread(1.5), 1.4, 4.4, 0, 1.8, 1.5, 7, .55, .075, .068, .066, .25, .12, .5);
    if (ready && dt > 0 && fx.rnd() < dt * 5) fx.puff(-10 + fx.rnd() * 34, 1, -60 + fx.rnd() * 30, .8, .3, .4, 3, .8, 6, .1, .58, .46, .36);

    // Shell tracers.
    shellMesh.count = Math.min(12, world.shells.length);
    for (let i = 0; i < shellMesh.count; i++) {
      const shell = world.shells[i], s = tracers.get(shell)?.sample(shell, alpha) ?? shell;
      m4.makeRotationFromEuler(shellAngle.set(Math.atan2(s.vy, -s.vz), -Math.atan2(s.vx, -s.vz), 0, "YXZ"));
      shellMesh.setMatrixAt(i, m4.setPosition(s.x, s.y, s.z));
      if (dt && fx.rnd() < dt * 60) {
        fx.puff(s.x, s.y, s.z, 0, .3, 0, .22, .7, .7, .42, .45, .42, .4, .5, 1);
        fx.spark(s.x, s.y, s.z, 1, 2, .3);
      }
    }
    shellMesh.instanceMatrix.needsUpdate = true;

    drawMembers(rig.position.z, alpha);
    fx.focus.set(rig.position.x, 1.8, rig.position.z);
    fx.update(Math.min(.05, dt), camera, groundAt);
    if (g.speed && !ready) fx.shove(g.x, -g.d - 3.6, g.speed);
    heapClock -= dt;
    if (heapDirty && heapClock <= 0) { quarry.heap(world.pile, rig.position.z + 20); heapDirty = false; heapClock = .06; }
    if (Math.floor(rig.position.z / 8) !== lastRow) { lastRow = Math.floor(rig.position.z / 8); heapDirty = true; }

    // ---- camera: chase from low behind, drifting towards whatever is falling --------
    let weight = 0; focus.set(0, 0, 0);
    if (!ready) for (const b of world.blocks) { const a = -g.d - b.z; if (a > 4 && a < 95) { const w = b.ids.length / (18 + a); focus.addScaledVector(v.set(b.x, b.y, b.z), w); weight += w; } }
    if (ready) {
      const sway = reducedMotion ? 0 : Math.sin(t * .22) * .5;
      if (portrait) { eye.set(-9 + sway, 2.6, -5.5); aimAt.set(1.8, 7.2, -30); } else { eye.set(-8.6 + sway, 1.35 + sway * .1, -9.9); aimAt.set(4.0, 6.6, -36); }
      camera.fov = portrait ? 72 : 54;
    } else {
      const far = portrait ? 14.5 : 12.4 + (g.ram > 0 ? 1.6 : 0);
      eye.set(g.x * .8, (portrait ? 7.6 : 5.9) + g.y * .7, -g.d + far); aimAt.set(g.x * .72 + g.aim * 5, portrait ? 6.2 : 6.1, -g.d - 24);
      if (weight) { focus.multiplyScalar(1 / weight); focus.y = Math.min(focus.y, 17); shift += (Math.min(.34, weight * .09) - shift) * Math.min(1, dt * 1.7); aimAt.lerp(focus, shift * (portrait ? .5 : 1)); } else shift *= Math.exp(-dt * 1.2);
      if (mode === "ended") eye.y += 3;
      camera.fov += ((portrait ? 74 : 60) + (g.ram > 0 && !reducedMotion ? 11 : 0) - camera.fov) * (settled ? Math.min(1, dt * 5) : 1);
    }
    const ease = settled && dt > 0 ? 1 - Math.exp(-dt * 7) : 1;
    // The chase distance is rigid along the road; only lateral motion is smoothed.
    if (settled && !ready) { look.z += aimAt.z - (lastAim ?? aimAt.z); camera.position.z = eye.z; }
    lastAim = aimAt.z;
    if (!settled) { spotEye.copy(eye); look.copy(aimAt); } else { spotEye.lerp(eye, ease); spotEye.z = eye.z; look.lerp(aimAt, 1 - Math.exp(-dt * 3.6)); }
    settled = true;
    camera.position.copy(spotEye);
    trauma = Math.max(0, trauma - dt * 1.15);
    if (!still && trauma > 0) { const s = trauma * trauma; camera.position.x += Math.sin(t * 57) * s * .42; camera.position.y += Math.sin(t * 71 + 1) * s * .34; v.set(Math.sin(t * 49 + 2) * s * .9, Math.sin(t * 63 + 4) * s * .8, 0); } else v.set(0, 0, 0);
    camera.near = .3; camera.far = 900;
    camera.up.set(still ? 0 : Math.sin(t * 43) * trauma * trauma * .03 - lean * .06, 1, 0).normalize();
    camera.lookAt(look.x + v.x, look.y + v.y, look.z);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    quarry.update(camera);

    const cz = rig.position.z - (ready ? 18 : 30), texel = 104 / 2048 * 4; // Snap to texels so shadows do not swim.
    sun.target.position.set(ready ? 6 : 0, 6, Math.round(cz / texel) * texel); sun.position.copy(sun.target.position).addScaledVector(SUN, 130);

    shock.age += dt; flashAmount *= Math.exp(-dt * 9);
    if (post) {
      const u = post.uniforms;
      v.set(shock.x, shock.y, shock.z); const d = v.distanceTo(camera.position); v.project(camera);
      u.uShock.value.set(v.x * .5 + .5, v.y * .5 + .5, shock.age * 95 / (d + 20), !still && v.z < 1 ? Math.max(0, 1 - shock.age * 2.2) * shock.power * Math.min(1.4, 26 / (d + 6)) : 0);
      u.uFlash.value = reducedMotion ? 0 : flashAmount; u.uTime.value = clock;
      u.uRush.value += ((g.ram > 0 && !still ? 1 : 0) - u.uRush.value) * Math.min(1, dt * 6);
    }
  }
  let lastRow = 1e9, lastAim = null;
  const spotEye = new T.Vector3();

  const post = live ? createComposer(renderer, scene, camera, !low, () => mirror?.render()) : null;
  if (post) setDraw?.(post);

  let gone = false;
  function dispose() {
    if (gone) return;
    gone = true;
    root.removeFromParent();
    quarry.dispose(); fx.dispose();
    for (const s of slots.values()) for (const mesh of s.meshes) mesh.dispose();
    modules.dispose();
    for (const m of [...Object.values(materials), ...Object.values(skin)]) { for (const k of ["map", "normalMap", "roughnessMap"]) m[k]?.dispose(); m.dispose(); }
    rig.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
    contact.material.dispose(); relief.dispose();
    shellMesh.geometry.dispose(); shellMesh.material.dispose(); shellMesh.dispose(); sun.shadow.dispose?.(); sun.dispose(); beam.dispose();
    environment?.dispose();
    scene.environment = before.env; scene.environmentIntensity = before.envI; scene.environmentRotation.copy(before.rot);
    camera.up.set(0, 1, 0); camera.near = before.near; camera.far = before.far; camera.fov = before.fov; camera.updateProjectionMatrix();
    restoreTone?.();
  }
  render(0, "ready");
  return { reset, update, render, status: sim.status, inspect: sim.inspect, dispose };
}
export { FREE, REST };
