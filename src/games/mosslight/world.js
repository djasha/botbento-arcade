// Builds one chapter's scenery around the rules' plain shapes, lights it and
// keeps it moving. Layout comes from chapters.js, art from the kit.
import * as THREE from "three";
import { createMirror } from "../../pbr-craft.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lanterns, nearby, stonework, stream, waterfalls } from "./batches.js";
import { pack, tips } from "./assets.js";
import { ivy, Meadow } from "./foliage.js";
import { clouds, foliage, gem, sky, terra, water } from "./shaders.js";
import { archTrim, Batch, ashlar, dentils, fbm, KIND, LOOKS, noise, rampart, random, rotunda, srgb, terrace, underside } from "./masonry.js";
import { createMovers, wayLantern } from "./movers.js";
import { PEARL, SUN } from "./effects.js";

const { sin, cos, min, max, abs, sqrt, floor, PI } = Math, TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t, blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const M = (x = 0, y = 0, z = 0, ry = 0, s = 1, sy = s) => new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, sy, s)).setPosition(x, y, z);

// Where the great arch of the kit springs, as a frame for its trim.
const SPRING = z => new THREE.Matrix4().makeScale(2.515, 2.515, 1.18).setPosition(0, 3.76, z);

export const MOODS = {
  grove: {
    sun: [-.5, .62, -.42], sunColor: "#ffd48c", power: 4, hemi: ["#cfe8d8", "#5b6b3c", .5], env: .42, haze: "#a9cbb0", hazeSun: "#ffe19a", density: [.0052, -1.5, .06, .88],
    sky: { top: "#4fc0e6", mid: "#dff3cf", grade: "#fff4dc", turn: .13, lift: .3, gain: 1.7, soft: .3 }, moss: ["#5f8f33", "#a3bd49"], water: { deep: "#0f5a5c", shallow: "#45b3a0", top: "#8cc4c9", flow: [.12, .7] }, exposure: 1.02,
  },
  aqueduct: {
    sun: [-.55, .7, -.12], sunColor: "#fff0cd", power: 4.2, hemi: ["#d6e8f6", "#c9a468", .85], env: .5, haze: "#a9d0e6", hazeSun: "#ffedc4", density: [.0036, -1.5, .045, .85],
    sky: { top: "#3f8fd2", mid: "#cbe6f2", grade: "#ffffff", turn: .3, lift: .16 }, moss: ["#6d9438", "#b3bf55"], water: { deep: "#0d5f7d", shallow: "#4cc4c4", top: "#7fbfe6", flow: [0, 1] }, exposure: .98,
  },
  sanctuary: {
    sun: [-.36, .3, -.88], sunColor: "#ffc489", power: 3.6, hemi: ["#b9b4f2", "#c88d74", .7], env: .5, haze: "#d99aa8", hazeSun: "#ffcb86", density: [.0027, -8, .03, .8],
    sky: { top: "#4f62b8", mid: "#ffb98c", grade: "#ffd9d2", turn: .42, lift: .2 }, moss: ["#7d9a4c", "#c9bf68"], water: null, exposure: 1.02,
  },
};

export function createWorld({ scene, renderer, U, fx, sim, high }) {
  const { fog, background, environment, environmentIntensity } = scene;
  const cameraPasses = [], waterSheets = [], reflectedEye = new THREE.PerspectiveCamera();
  let mirror;
  let root = null, mover = null, sun = null, hemi = null, mood = null, falls = [], streams = [], batched = [], tick = [], env = null, posts = [];
  const pmrem = pack.ready ? new THREE.PMREMGenerator(renderer) : null, envs = {};

  function clear() {
    if (!root) return;
    mirror?.dispose();
    mirror = null;
    cameraPasses.length = waterSheets.length = 0;
    const seen = new Set();
    root.traverse(o => {
      if (o.isBatchedMesh) seen.add(o.geometry); // BatchedMesh.dispose owns its merged geometry.
      if (o.isInstancedMesh || o.isBatchedMesh) o.dispose();
      if (o.isLight && o.shadow) o.shadow.dispose?.();
      for (const x of [o.geometry, ...(Array.isArray(o.material) ? o.material : [o.material])]) if (x && !seen.has(x)) { seen.add(x); x.uniforms?.uShore?.value.dispose(); x.dispose?.(); }
    });
    scene.remove(root); root = null; tick = []; falls = []; streams = []; batched = []; posts = [];
  }

  function load(def) {
    clear(); fx.clear();
    root = new THREE.Group(); root.name = def.name; scene.add(root);
    mood = MOODS[def.mood];
    U.uSun.value.set(...mood.sun).normalize(); U.uSunColor.value.set(mood.sunColor); U.uHazeColor.value.set(mood.haze); U.uHazeSun.value.set(mood.hazeSun); U.uHaze.value.set(...mood.density);
    U.uMoss.value.set(mood.moss[0]); U.uMoss2.value.set(mood.moss[1]); U.uWaterLine.value = def.water ?? -99; U.uAwake.value = 0;
    scene.fog = null; scene.background = null;
    if (pmrem) envs[def.mood] ??= pmrem.fromEquirectangular(pack.lights[def.mood]);
    env = envs[def.mood]?.texture ?? null; scene.environment = env; scene.environmentIntensity = env ? mood.env : 0;
    hemi = new THREE.HemisphereLight(mood.hemi[0], mood.hemi[1], env ? mood.hemi[2] : mood.hemi[2] * 2.2);
    sun = new THREE.DirectionalLight(mood.sunColor, mood.power);
    sun.castShadow = high && renderer.shadowMap.enabled; sun.shadow.mapSize.set(high ? 1024 : 512, high ? 1024 : 512); sun.shadow.bias = -.0004; sun.shadow.normalBias = .045; sun.shadow.radius = 1.5;
    root.add(hemi, sun, sun.target);
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), sky(U, { ...mood.sky, sky: pack.skies[def.mood] ?? null }));
    dome.frustumCulled = false; dome.renderOrder = 100; root.add(dome);

    const stone = terra(U), pillars = new Batch(8, 9), meadow = new Meadow(), ctx = { def, stone, meadow, batch: new Batch(8, 9, pillars), boulders: new Batch(8, 9), backdrop: new Batch(24, 14), count: { far: 0 }, valves: [1, 0, 0], r: random(def.name.length * 97 + 5), vines: random(def.name.length * 41 + 3), keepOff: clearing(def) };
    ({ grove: dressGrove, aqueduct: dressAqueduct, sanctuary: dressSanctuary })[def.mood](ctx);
    // Memory stones: small discoveries just off the path.
    for (const m of def.memories) { const at = M(m.x, m.y - .06, m.z, Math.atan2(-m.x, 6)); ctx.batch.kit("memory", at, { moss: .5 }); ctx.batch.kit("memory_glow", at); }
    const live = { ...def, live: id => sim.dev[id].on, dev: id => sim.dev[id], relic: i => sim.relics[i] };
    mover = createMovers({ root, U, stone, def: live, meadow, fx });
    waterfalls(root, U, streams, ctx.valves);
    batched = [
      stonework(root, stone, [
        // From the start of the barge run you can see all the way to its landing.
        { group: ctx.batch.bake(stone), far: e => def.mood === "aqueduct" && e.z < -38 ? 76 : 46 },
        { group: pillars.bake(stone), far: () => 54, cast: true }, { group: ctx.boulders.bake(stone), far: () => 54 },
        // The horizon has no far limit, so distant crowns always stand on a trunk.
        { group: ctx.backdrop.bake(stone), last: true },
      ]),
      lanterns(root, gem(U)), meadow.bake(root, foliage(U)),
    ].filter(Boolean);
    nearby(root, cameraPasses);
  }

  /** Is this spot free for plants and rocks, away from anything you walk on? */
  const clearing = def => (x, z, pad = .6) => def.solids.every(s => s.r !== undefined ? (x - s.x) ** 2 + (z - s.z) ** 2 > (s.r + pad) ** 2 : abs(x - s.x) > s.w / 2 + pad || abs(z - s.z) > s.d / 2 + pad + (s.loop?.dz ? 9 : 0));
  const wide = new THREE.Vector3(1.25, 1.25, 1.25);
  function sow(ctx, kind, matrix, color) {
    // One full crown per distant branch tip. The skipped ones keep the same
    // random stream, so every plant after them stands where it always did.
    if (kind === "leaffar") {
      if (ctx.count.far++ % (high ? 3 : 2)) return;
      matrix.scale(wide);
    }
    ctx.meadow.sow(kind, matrix, color);
  }
  const leaf = (r, h, s, l) => new THREE.Color().setHSL(h + r(-.025, .03), s, l + r(-.07, .08)).multiplyScalar(1.7);

  /** Tufts along the joints and edges of a terrace, flowers where it is quiet. */
  function garnish(ctx, s, { density = 1, hue = .24, flowers = .3, edge = 1.1 } = {}) {
    const { r, batch } = ctx, area = s.r ? PI * s.r * s.r : s.w * s.d, n = floor(area * .85 * density * (high ? 1 : .6));
    for (let i = 0; i < n; i++) {
      let x, z, rim;
      if (s.r) { const a = r(0, TAU), q = s.r * sqrt(r()); x = s.x + sin(a) * q; z = s.z + cos(a) * q; rim = s.r - q; }
      else { x = s.x + r(-.5, .5) * s.w; z = s.z + r(-.5, .5) * s.d; rim = min(s.w / 2 - abs(x - s.x), s.d / 2 - abs(z - s.z)); }
      const wild = fbm(x * .33 + 3, z * .33 + 8), k = step(edge, 0, rim) * .75 + step(.5, .7, wild) * .6;
      if (r() > k || abs(x) < 1.2 && r() < .7) continue;
      const pick = r(), y = s.y - .02;
      if (rim < edge && pick < .1) sow(ctx, "fern", M(x, y, z, r(0, TAU), r(.45, .8)), leaf(r, .27, .4, .5));
      else if (pick < .1 + flowers * .3) { const m = M(x, y, z, r(0, TAU), r(.6, .95)); batch.kit("bell", m, { tint: r() < .5 ? [1, 1, 1] : [1.1, .8, 1] }); batch.kit("bell_glow", m); }
      else if (pick < .13 + flowers * .34 && rim < edge) batch.kit("mushroom", M(x, y, z, r(0, TAU), r(.5, 1)));
      else sow(ctx, "tuft", M(x, y, z, r(0, TAU), r(.55, 1.15), r(.5, 1.2)), leaf(r, hue, .45, .5));
    }
  }
  function ivyOn(ctx, x, z, top, len, face, n, spread) { // face: 0 = towards the camera
    const { r, vines } = ctx;
    for (let i = 0; i < n * 1.7; i++) {
      const o = r(-.5, .5) * spread, k = r(.35, 1) * len, c = leaf(r, .25, .42, .55), y = top + r(-.1, .1);
      for (let q = k; q > .15; q -= .8) for (let j = 0; j < 3; j++) r(); // keeps the layout of everything planted later
      ctx.meadow.trail(ivy(vines, k), M(x + cos(face) * o, y, z - sin(face) * o, face), c);
    }
  }
  function tree(ctx, x, y, z, s, { hue = .23, sat = .48, light = .46, far = false } = {}) {
    const { r, batch } = ctx, kind = r() < .5 ? "trunk0" : "trunk1", yaw = r(0, TAU), m = M(x, y, z, yaw, s), p = new THREE.Vector3();
    (far && ctx.def.mood !== "sanctuary" ? ctx.backdrop : batch).kit(kind, m, { moss: .75, seed: r() });
    for (const t of tips()[kind]) for (let i = 0; i < (high ? 3 : 2); i++) {
      p.set(...t).applyMatrix4(m); const q = r(1.15, 2.1) * s;
      sow(ctx, far ? "leaffar" : "leafball", M(p.x + r(-1.3, 1.3) * s, p.y + r(-.5, 1.1) * s, p.z + r(-1.3, 1.3) * s, r(0, TAU), q, q * r(.7, .95)), leaf(r, hue, sat, light));
    }
  }
  const bush = (ctx, x, y, z, s, hue = .24) => { const { r } = ctx; for (let i = 0; i < 3; i++) { const q = s * r(.6, 1); sow(ctx, "leafball", M(x + r(-.7, .7) * s, y + q * .35, z + r(-.7, .7) * s, r(0, TAU), q, q * .8), leaf(r, hue, .46, .42)); } };
  /** An arch of the kit with its carved trim on the side the camera sees. */
  function vault(batch, matrix, o) { batch.kit("vault", matrix, o); archTrim(batch, matrix, o); }
  const boulder = (ctx, x, y, z, s) => { const { r } = ctx, q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r(-.2, .2), r(0, TAU), r(-.2, .2))).scale(new THREE.Vector3(s * r(.85, 1.2), s * r(.8, 1.1), s)).setPosition(x, y, z); ctx.boulders.kit("rock" + floor(r(0, 1.99)), q, { moss: .8 }); r(); /* keeps the layout of everything planted later */ };
  function post(ctx, x, y, z, yaw) { const m = M(x, y, z, yaw); ctx.batch.kit("post", m, { moss: .3 }); ctx.batch.kit("post_metal", m); ctx.batch.kit("post_glow", m); posts.push([x + cos(yaw) * .52, y + 2.28, z - sin(yaw) * .52]); }

  function fall(x, z, top, bottom, width, yaw, o = {}) {
    // A sheet that leaves the lip, then drops.
    const g = new THREE.PlaneGeometry(width, 1, 6, 12), p = g.attributes.position, uv = g.attributes.uv, h = top - bottom;
    for (let i = 0; i < p.count; i++) { const t = 1 - uv.getY(i), u = p.getX(i) / width * 2; p.setXYZ(i, p.getX(i) * (1 + t * .12), top - h * t * t * .9 - h * t * .1, (o.reach ?? 1.2) * sqrt(t) - u * u * .22); uv.setY(i, 1 - t); }
    g.computeVertexNormals();
    streams.push(stream(g.applyMatrix4(M(x, 0, z, yaw)), { speed: o.speed ?? 1.7, scale: [width * 1.1, h * .3], tint: o.tint ?? (mood === MOODS.sanctuary ? "#bfe0ea" : "#8fd6d4"), valve: o.valve }));
    const foot = [x + sin(yaw) * (o.reach ?? 1.2), bottom, z + cos(yaw) * (o.reach ?? 1.2)];
    const f = { foot, width, power: o.power ?? 1 };
    falls.push(f);
    return f;
  }
  function lake(def, land, area, o = {}) {
    // Bake how far the nearest stone is and how deep the bed lies.
    const [x0, z0, w, d] = area, nx = 128, nz = 512, data = new Uint8Array(nx * nz * 4), wet = def.solids.filter(s => s.y > def.water && s.y - s.h < def.water + 2.5 && !s.when && !s.until && !s.move && !s.loop && !s.pan);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + (i + .5) / nx * w, z = z0 + (j + .5) / nz * d;
      let near = 6;
      for (const s of wet) near = min(near, s.r !== undefined ? sqrt((x - s.x) ** 2 + (z - s.z) ** 2) - s.r : Math.hypot(max(0, abs(x - s.x) - s.w / 2), max(0, abs(z - s.z) - s.d / 2)));
      const deep = def.water - land(x, z), k = (j * nx + i) * 4;
      near = min(near, deep * 1.7);
      data[k] = clamp(near / 6) * 255; data[k + 1] = clamp(deep / 3) * 255; data[k + 3] = 255;
    }
    const shore = new THREE.DataTexture(data, nx, nz); shore.magFilter = shore.minFilter = THREE.LinearFilter; shore.needsUpdate = true;
    mirror = high && renderer.isWebGLRenderer ? createMirror(renderer, scene, reflectedEye, {
      level: def.water, every: 2, scale: .29, hide: waterSheets,
    }) : null;
    const g = new THREE.PlaneGeometry(w, d).rotateX(-PI / 2), m = new THREE.Mesh(g, water(U, { high, ...mood.water, ...o, mirror, shore, area: new THREE.Vector4(x0, z0, w, d), sky: pack.skies[def.mood] ?? null, turn: mood.sky.turn, ripples: fx.ripples }));
    m.position.set(x0 + w / 2, def.water, z0 + d / 2); m.renderOrder = 1; root.add(m); waterSheets.push(m);
    return m;
  }
  /** A shallow ring of still water, for the lantern's basin. */
  function pool(x, y, z, r0, r1) {
    const n = 64, w = r1 * 2, data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { const d = Math.hypot((i % n + .5) / n * w - r1, (floor(i / n) + .5) / n * w - r1), near = max(0, min(d - r0, r1 - d)); data[i * 4] = clamp((near * 1.6 + .25) / 6) * 255; data[i * 4 + 1] = clamp(near * .5) * 255; data[i * 4 + 3] = 255; }
    const shore = new THREE.DataTexture(data, n, n); shore.magFilter = shore.minFilter = THREE.LinearFilter; shore.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48, 1).rotateX(-PI / 2), water(U, { high, ...mood.water, flow: [.05, .04], shore, area: new THREE.Vector4(x - r1, z - r1, w, w), sky: pack.skies[mood === MOODS.grove ? "grove" : "aqueduct"] ?? null, turn: mood.sky.turn, ripples: fx.ripples }));
    m.position.set(x, y, z); m.renderOrder = 1; root.add(m); waterSheets.push(m);
  }
  function valley(ctx, land, { x = 78, z0 = 34, z1 = -150, kind = KIND.ground, tint, rockTint }) {
    const nu = high ? 76 : 56, nv = high ? 96 : 72;
    ctx.backdrop.sheet(nu, nv, (u, t) => {
      const k = u * 2 - 1, px = Math.sign(k) * (abs(k) ** 1.7) * x, pz = mix(z0, z1, t), y = land(px, pz), e = .7, slope = Math.hypot(land(px + e, pz) - land(px - e, pz), land(px, pz + e) - land(px, pz - e)) / (2 * e);
      const steep = step(.75, 1.35, slope), wet = step(.4, -1, y - (ctx.def.water ?? -99));
      const shade = .8 + noise(px * .2, pz * .2) * .35;
      return { p: [px, y, pz], t: blend(blend(tint, rockTint, steep), srgb("#6f7a5a"), wet * .5).map(c => c * shade), moss: steep > .5 ? .6 : .92, kind: steep > .5 ? KIND.rock : kind };
    }, kind);
  }

  // -- Chapter I ---------------------------------------------------------------
  function dressGrove(ctx) {
    const { def, batch, r, keepOff } = ctx;
    const bank = z => 11.4 + sin(z * .07) * 2 + sin(z * .031 + 2) * 2.4;
    const land = (x, z) => {
      const d = abs(x + sin(z * .05) * 1.2) - bank(z), n = fbm(x * .06 + 20, z * .06 + 20), back = step(9, 26, z) * 7;
      return -3.6 + step(-3, 3.4, d) * (3.2 + n * 2.6) + step(5, 24, d) * (4 + n * 7) + step(20, 44, d) * (10 * n + 6) + (noise(x * .4, z * .4) - .5) * .5 + back * step(0, 1, 1);
    };
    valley(ctx, land, { tint: srgb("#8a8a5c"), rockTint: srgb("#8f8d80") });
    lake(def, land, [-26, -140, 52, 172]);
    for (const s of def.solids) {
      if (s.look === "stone" && s.r) { rotunda(batch, s, { seed: s.z * 3 + 200, depth: 1.1, moss: 1 }); underside(batch, s.x, s.y - .9, s.z, s.r * 1.02, s.r * 1.02, 2.4, s.z, srgb("#8d887a")); garnish(ctx, s, { density: 1.4, edge: .5, flowers: 0 }); }
      else if (s.look === "stone") { terrace(batch, s, { seed: -s.z * 7 + 11, moss: .95 }); garnish(ctx, s, { density: 1.25 }); }
      else if (s.look === "wall") { rampart(batch, s, { seed: s.x * 9 + s.z + 300, moss: 1 }); ivyOn(ctx, s.x, s.z + s.d / 2 + .1, s.y, 3.2, 0, 16, s.w); if (abs(s.x) > 4) bush(ctx, s.x * 1.25, s.y - .2, s.z, .8); }
    }
    batch.kit("archway", M(0, 0, -3), { moss: .95 }); batch.kit("archway_gold", M(0, 0, -3)); archTrim(batch, SPRING(-3), { moss: .8, key: false }); ivyOn(ctx, -2.9, -2.35, 5.4, 2.6, 0, 7, 1.4); ivyOn(ctx, 2.9, -2.35, 5.2, 2.2, 0, 5, 1.3); ivyOn(ctx, 0, -2.3, 6.9, 1.5, 0, 9, 4);
    // The lantern pedestal in its little pool.
    rotunda(batch, { x: 0, z: -.6, r: .78, y: 1.02 }, { seed: 4, depth: .28, moss: .4, slab: .8 }); rotunda(batch, { x: 0, z: -.6, r: .6, y: .76 }, { seed: 6, depth: .5, moss: .5, slab: .6 }); rotunda(batch, { x: 0, z: -.6, r: .84, y: .3 }, { seed: 7, depth: .3, moss: .8, slab: .84 });
    rotunda(batch, { x: 0, z: -.6, r: 2.5, y: .035 }, { seed: 12, depth: .1, moss: .5, slab: .5 }); pool(0, .075, -.6, .84, 2.02);
    const light = wayLantern(root, U, ctx.stone, 0, 1.03, -.6, 1.12);
    tick.push(time => { const f = .94 + .04 * sin(time * 11) + .03 * sin(time * 17.3); light(f); fx.halo(0, 1.55, -.6, 2.1 * f, SUN, .8, .1); });
    // Gate heads.
    vault(batch, new THREE.Matrix4().makeScale(2.02, 1.7, 1.15).setPosition(0, 5.2, -32.5), { moss: 1 });
    rampart(batch, { x: 0, z: -32.5, w: 4.4, d: .8, y: 6.2, h: .9 }, { seed: 77, moss: 1 });
    vault(batch, new THREE.Matrix4().makeScale(2.8, 2.1, 1.7).setPosition(0, 5.75, -90.4), { moss: 1 }); ivyOn(ctx, 0, -89.5, 8.2, 2, 0, 12, 5.4);
    for (const [x, z, s, yaw] of [[-6.4, 3.4, 1, .4], [5.5, 5.4, .8, 2]]) batch.kit("column_broken", M(x, 0, z, yaw, s), { moss: .9, kind: KIND.stone });
    batch.kit("column_fallen", M(-6.2, .6, -22.8, .5), { moss: 1, kind: KIND.stone }); batch.kit("column_broken", M(-7.2, .6, -39.4, 0, .9), { moss: 1, kind: KIND.stone }); batch.kit("column", M(7.1, .6, -62, .3, .9), { moss: .9, kind: KIND.stone }); batch.kit("column_broken", M(-7.1, .6, -62, 1), { moss: 1, kind: KIND.stone });
    for (const [x, z, yaw] of [[-5.6, -2.6, 0], [5.8, -15.6, PI], [-6.2, -34.4, 0], [6.9, -55.4, PI], [-7, -80.9 - .8, 0], [4.9, -98.6, PI]]) post(ctx, x, z > -5 ? 0 : .6, z, yaw);
    batch.kit("stump", M(9.4, land(9.4, 4) - .1, 4, 1, 1.3), { moss: .9 });
    // Forest: big framing trunks near the path, a green wall behind.
    for (let i = 0; i < 66; i++) {
      const side = i % 2 ? 1 : -1, z = 20 - i * 2.35 + r(-1.5, 1.5), out = r(2.6, 7) + (i % 3) * r(3, 9), x = side * (bank(z) + out), y = land(x, z);
      if (abs(z + 14) < 5 && x < -17 || abs(z + 48) < 5 && x > 17) continue;
      tree(ctx, x, y - .3, z, r(1.05, 1.9), { hue: r(.2, .28), light: r(.38, .5), far: out > 7.5 });
    }
    for (let i = 0; i < 70; i++) { const side = r() < .5 ? -1 : 1, z = r(22, -118), x = side * (bank(z) + r(-1.6, 6)), y = land(x, z); if (keepOff(x, z, 1.4)) boulder(ctx, x, y - .2, z, r(.6, 2.6)); }
    for (let i = 0; i < (high ? 520 : 260); i++) {
      const side = r() < .5 ? -1 : 1, z = r(22, -112), x = side * (bank(z) + r(-.6, 9)), y = land(x, z); if (y < def.water + .1 || !keepOff(x, z)) continue;
      const k = r(); if (k < .34) sow(ctx, "fern", M(x, y, z, r(0, TAU), r(.8, 1.9)), leaf(r, .27, .42, .44)); else if (k < .46) bush(ctx, x, y, z, r(.7, 1.5)); else sow(ctx, "tuft", M(x, y, z, r(0, TAU), r(1.2, 2.4)), leaf(r, .24, .45, .46));
    }
    for (let i = 0; i < 150; i++) { const side = r() < .5 ? -1 : 1, z = r(12, -110), x = side * (bank(z) - r(.6, 2.6)), y = land(x, z); if (y > def.water - 1.4 && keepOff(x, z)) sow(ctx, "reed", M(x, max(y, def.water - .5), z, r(0, TAU), r(.9, 1.7)), leaf(r, .23, .4, .5)); }
    for (let i = 0; i < 44; i++) { const z = r(-4, -110), x = r(-1, 1) * (bank(z) - 1.6); if (!keepOff(x, z, 1)) continue; const s = r(.35, .85), m = M(x, def.water + .03, z, r(0, TAU), s); batch.kit("lilypad", m, { tint: [.8, .95, .8] }); if (r() < .4) { batch.kit("lotus", M(x + s * .4, def.water + .06, z, 0, .5)); batch.kit("lotus_glow", M(x + s * .4, def.water + .06, z, 0, .5)); } }
    // Cliffs with falls.
    for (const [x, z, yaw, h, w] of [[-20.5, -14, 1.15, 11, 5.4], [21.5, -48, -1.2, 13, 6], [-22, -72, 1.1, 12, 5]]) {
      for (let i = 0; i < 9; i++) { const o = (i - 4) * 2.1, g = abs(i - 4) < 1.2 ? -1.6 : r(0, 1.4); boulder(ctx, x - sin(yaw) * (1.6 - g) + cos(yaw) * o, -3 + (i % 3) * 3.4, z - cos(yaw) * (1.6 - g) - sin(yaw) * o, r(4.6, 6.4)); boulder(ctx, x - sin(yaw) * 3 + cos(yaw) * o, h - 4.4 + r(-1, .8) - (abs(i - 4) < 1.2 ? .8 : 0), z - cos(yaw) * 3 - sin(yaw) * o, r(4, 5.4)); }
      fall(x, z, h - .6, def.water, w, yaw, { reach: 1.7 });
    }
    root.add(fx.shafts([[-3.4, -.4, -4.6, 18, .7], [-.6, -.4, -6.4, 20, 1], [2.6, -.4, -5.4, 18, .8], [-7, -1, -9, 24, 1.5], [1.5, -1, -13, 26, 2], [6.5, 0, -7, 22, 1.1], [-3, .4, -23, 24, 1.6], [5, .4, -36, 24, 1.7], [-7, 0, -45, 24, 1.3], [0, -1, -52, 26, 2.2], [5, .4, -61, 24, 1.5], [-3, 0, -72, 26, 2], [3.4, .4, -84, 24, 1.6], [-5, .4, -88, 22, 1.2]], mood.sun, .27));
  }

  // -- Chapter II --------------------------------------------------------------
  function dressAqueduct(ctx) {
    const { def, batch, r, keepOff } = ctx, L = LOOKS.aqueduct;
    const bank = z => 15.5 + sin(z * .06) * 1.6 + step(-12, -30, z) * 1;
    const land = (x, z) => { const d = abs(x) - bank(z), n = fbm(x * .05 + 40, z * .05 + 11), rise = step(-6, -40, z) * 6; return -4 + step(-1.6, 2, d) * (3 + n * 2) + step(3.5, 7, d) * (2.4 + rise + n * 3) + step(12, 40, d) * (8 + n * 16) + (noise(x * .35, z * .35) - .5) * .6 + step(9, 24, z) * 5; };
    valley(ctx, land, { tint: srgb("#a59b62"), rockTint: srgb("#c2ab86"), z1: -170 });
    lake(def, land, [-30, -165, 60, 200]);
    for (const s of def.solids) {
      if (s.look === "stone") { terrace(batch, s, { look: "aqueduct", seed: -s.z * 5 + 31, moss: .72, bottom: -3.2 }); garnish(ctx, s, { density: .8, hue: .22, edge: 1 }); }
      else if (s.look === "wall") { rampart(batch, s, { look: "aqueduct", seed: s.x * 3 + 90, moss: .75 }); ivyOn(ctx, s.x, s.z + s.d / 2 + .1, s.y, 3, 0, 12, s.w); }
    }
    // Arcades march along both sides and carry the old channels.
    const arcade = (x, z0, z1, top, face) => {
      const span = 7.2, n = floor((z0 - z1) / span);
      for (let i = 0; i <= n; i++) {
        const z = z0 - i * span, foot = -3.5;
        ashlar(batch, { x, z, w: 1.9, d: 1.9 }, { L, r, top: top - 3.4, bottom: foot, moss: .6, course: .8, depth: .95 });
        batch.block(x, top - 3.1, z, 2.3, .4, 2.3, { random: r, tint: srgb("#ddd0b2"), bevel: .09, moss: .5 });
        if (i < n) {
          vault(batch, new THREE.Matrix4().makeRotationY(face * PI / 2).scale(new THREE.Vector3(2.62, 2.2, 1.7)).setPosition(x, top - 3.15, z - span / 2), { moss: .5 });
          // A toothed cornice under the channel.
          dentils(batch, new THREE.Matrix4().makeRotationY(face * PI / 2).scale(new THREE.Vector3(span, .2, .24)).setPosition(x + face * .93, top - .4, z - span / 2), { moss: .3 });
        }
      }
      const len = n * span + 2.4, c = z0 - n * span / 2;
      for (const [w, y, h, off] of [[2.2, top + .1, .5, 0], [.44, top + .75, .7, .9], [.44, top + .75, .7, -.9]]) for (let i = 0; i < len / 1.7; i++) batch.block(x + off, y + r(-.02, .02), c + len / 2 - (i + .5) * 1.7, w, h, 1.67, { random: r, tint: L.tint, bevel: .06, moss: .75 });
      streams.push(stream(new THREE.PlaneGeometry(1.4, len, 1, 1).rotateX(-PI / 2).translate(x, top + .5, c), { speed: 1.2, scale: [2, len * .4], solid: 1, tint: "#5cc6cf" }));
      for (let i = 0; i < n; i += 3) { const z = z0 - (i + .5) * span; ivyOn(ctx, x + face * 1.16, z, top + .6, 3.4, face > 0 ? PI / 2 : -PI / 2, 7, 4); }
    };
    arcade(-14.2, 14, -52, 7.2, 1); arcade(14.2, 14, -52, 7.2, -1);
    for (const [x, z, k] of [[-13, -.5, 1], [13, -14.9, -1], [-13, -29.3, 1], [13, -36.5, -1]]) { batch.kit("bull", M(x + k * .1, 5.5, z, k > 0 ? PI / 2 : -PI / 2, .95), { moss: .15 }); fall(x + k * .5, z, 6.3, def.water, 1.1, k > 0 ? PI / 2 : -PI / 2, { reach: 1.6, speed: 2.2 }); }
    // The great wheels.
    for (const [x, z, s] of [[-10.6, -6, 1], [10.6, -6, 1], [-11.4, -21, .86], [11.4, -21, .86]]) {
      const g = new THREE.Group(), b = new Batch(0); b.kit("wheel", M(), { moss: .4 }); b.kit("wheel_metal", M()); g.add(b.bake(ctx.stone)); g.position.set(x, 1.4, z); g.scale.setScalar(s); root.add(g);
      for (const k of [-1, 1]) ashlar(batch, { x: x + k * 1.75 * s, z, w: .8, d: 1.7 }, { L, r, top: 1.9, bottom: -3, moss: .7, depth: .5 });
      g.name = "Waterwheel";
      tick.push((time, dt, pose) => { g.rotation.x = pose.wheel; if (sim.dev.works.on && Math.random() < dt * 20) fx.spark(x + r(-.8, .8), -1.2, z + 2.6 * s, { color: [.5, .7, .72], speed: 1, up: 2.4, life: .6, size: .2 }); });
    }
    // Gears on the terrace walls turn once the works are running.
    for (const [x, y, z, s, k] of [[-7.6, 2, -11.86, 1.35, 1], [-5.75, 1.05, -11.86, .7, -1.9], [7.6, 2, -11.86, 1.35, -1], [5.75, 1.05, -11.86, .7, 1.9], [-6.6, 6.7, -26.9, 1.5, 1], [-4.5, 5.6, -26.9, .75, -2]]) {
      const g = new THREE.Group(), b = new Batch(0); b.kit("gear", M()); g.add(b.bake(ctx.stone)); g.position.set(x, y, z); g.scale.setScalar(s); root.add(g);
      tick.push((time, dt, pose) => { g.rotation.z = pose.gear * k; });
    }
    vault(batch, new THREE.Matrix4().makeScale(4.1, 2.1, 1.5).setPosition(0, 14.6, -53.4), { moss: .6 }); rampart(batch, { x: 0, z: -53.4, w: 9, d: 1.2, y: 18.1, h: 1 }, { look: "aqueduct", seed: 9 });
    // The flood chute, dry until the sluice opens.
    const slope = z => 9 - 5 * clamp((-57.2 - z) / 35.4), z0 = -54, z1 = -95.4;
    for (let z = z0; z > z1; z -= 2) {
      const y = slope(z - 1) - .95;
      batch.block(0, y, z - 1, 7.6, .7, 2.06, { random: r, tint: L.dark, bevel: .04, moss: .5 });
      for (const k of [-1, 1]) batch.block(k * 3.75, y + 1.75 + r(-.06, .06), z - 1, .95, 2.1, 1.97, { random: r, tint: L.tint, bevel: .09, moss: .85 });
      if (r() < .4) sow(ctx, "tuft", M((r() < .5 ? -1 : 1) * 3.8, y + 1.7, z - 1, r(0, TAU), 1), leaf(r, .23, .45, .5));
    }
    for (let z = z0 - 3; z > z1 + 2; z -= 7) { const top = slope(z) - 1.6; for (const k of [-1, 1]) ashlar(batch, { x: k * 2.7, z, w: 1.6, d: 1.6 }, { L, r, top, bottom: -3.5, moss: .7, course: .8, depth: .8 }); }
    const len = z0 - z1, geo = new THREE.PlaneGeometry(6.6, 1, 1, 24), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) { const t = 1 - uv.getY(i), z = z0 - len * t; p.setXYZ(i, p.getX(i), slope(z) - .34, z); }
    streams.push(stream(geo, { speed: 3.4, scale: [7, 15], solid: 1, tint: "#4fc3cf", valve: 1 }));
    const spills = [-1, 1].map(k => fall(k * 5.2, -95.2, 3.4, def.water, 2.6, k * .5, { valve: 2, reach: 1.4, speed: 2.4, power: 0 }));
    tick.push((time, dt, pose) => { const t = clamp(pose.solids.sluice.t * 1.25), spill = clamp(t * 2 - 1); ctx.valves[1] = t; ctx.valves[2] = spill; for (const f of spills) f.power = spill; });

    for (const [x, y, z, yaw] of [[-7.6, 0, 6.6, 0], [7.4, 0, -6.4, PI], [-8.6, 4, -25.6, 0], [8.6, 4, -13.2, PI], [-8.6, 9, -51, 0], [8.7, 9, -29, PI], [-6, 4, -96.6, 0], [6, 4, -106.4, PI]]) post(ctx, x, y, z, yaw);
    for (const [x, y, z, n, s] of [[-8, 0, -6, "column_broken", .9], [8.4, 4, -25.9, "column", .8], [-8.6, 9, -36, "column", .85], [8.6, 9, -44, "column_broken", .9], [5.8, 4, -97, "column_broken", .8]]) batch.kit(n, M(x, y, z, x, s), { moss: .5, kind: KIND.stone });
    for (let i = 0; i < 60; i++) { const side = r() < .5 ? -1 : 1, z = r(20, -130), x = side * (bank(z) + r(-1.4, 7)); boulder(ctx, x, land(x, z) - .4, z, r(.8, 3.2)); }
    for (let i = 0; i < 44; i++) { const side = i % 2 ? 1 : -1, z = 18 - i * 3.3 + r(-1, 1), out = r(5, 17), x = side * (bank(z) + out); tree(ctx, x, land(x, z) - .3, z, r(.9, 1.5), { hue: r(.19, .25), sat: .5, light: r(.42, .52), far: out > 9 }); }
    for (let i = 0; i < (high ? 330 : 170); i++) { const side = r() < .5 ? -1 : 1, z = r(20, -125), x = side * (bank(z) + r(.2, 10)), y = land(x, z); if (y < def.water + .1 || !keepOff(x, z)) continue; const k = r(); if (k < .2) sow(ctx, "fern", M(x, y, z, r(0, TAU), r(.8, 1.7)), leaf(r, .26, .4, .46)); else if (k < .4) bush(ctx, x, y, z, r(.7, 1.6), .22); else sow(ctx, "tuft", M(x, y, z, r(0, TAU), r(1.2, 2.3)), leaf(r, .21, .48, .5)); }
    root.add(fx.shafts([[-9, -1, -12, 24, 1.4], [8, 0, -8, 24, 1.6], [-6, 4, -22, 22, 1.4], [6, 9, -40, 22, 1.6], [-7, 2, -66, 26, 2], [6, 0, -80, 26, 2]], mood.sun));
  }

  // -- Chapter III -------------------------------------------------------------
  function dressSanctuary(ctx) {
    const { def, batch, r } = ctx;
    for (const s of def.solids) {
      if (s.look !== "marble") continue;
      const big = s.r ?? max(s.w, s.d) / 2, deep = big * 1.35 + 2.4;
      if (s.r) { rotunda(batch, s, { look: "marble", moss: .55, seed: s.x * 5 + s.r * 9 + 60, depth: .7 }); underside(batch, s.x, s.y - .55, s.z, s.r * 1.03, s.r * 1.03, deep, s.r + s.x); }
      else { terrace(batch, s, { look: "marble", moss: .5, seed: -s.z + 60, bottom: s.y - 1.3 }); underside(batch, s.x, s.y - 1.1, s.z, s.w * .53, s.d * .53, deep, s.y + 2, undefined, .62); }
      garnish(ctx, s, { density: s.r > 10 ? .55 : .85, hue: .2, flowers: .5, edge: 1.2 });
      const rim = s.r ? 26 : 22;
      for (let i = 0; i < rim * min(1, big / 6); i++) { const a = r(0, TAU), x = s.x + sin(a) * (s.r ?? 0), z = s.z + cos(a) * (s.r ?? 0); if (s.r) ivyOn(ctx, x, z, s.y - .08, 2.4, a, 1, .5); else { const k = r(-.5, .5); ivyOn(ctx, s.x + k * s.w, s.z + s.d / 2 + .06, s.y, 2.4, 0, 1, .1); } }
    }
    const ring = def.solids.find(s => s.id === "arena");
    for (let i = 0; i < 12; i++) {
      const a = -1.95 + i * 3.9 / 11, x = ring.x + sin(a) * 12.3, z = ring.z + cos(a) * 12.3;
      if (abs(a) < .24) continue;
      const whole = [1, 2, 9, 10, 4].includes(i); batch.kit(whole ? "column" : "column_broken", M(x, ring.y, z, a, 1.05), { moss: .5 });
    }
    for (const [x, y, z, n, s] of [[-5.4, 0, 4, "column", 1], [5.4, 0, 4.4, "column_broken", 1], [-5.8, 0, -23.4, "column_broken", .9], [5.8, 0, -23.2, "column", .9], [-5.9, 6, -34, "column", .9], [5.9, 6, -34.4, "column_broken", .9]]) batch.kit(n, M(x, y, z, x * 3, s), { moss: .45 });
    batch.kit("column_fallen", M(3.4, 0, 6.6, .7), { moss: .7 }); batch.kit("column_fallen", M(-9, 6, -71.6, 2.2), { moss: .7 });
    // Dawn arch over the first island.
    batch.kit("archway", M(0, 0, -2.6, 0, 1), { kind: KIND.marble, moss: .55, tint: [1.12, 1.1, 1.08] }); batch.kit("archway_gold", M(0, 0, -2.6)); archTrim(batch, SPRING(-2.6), { kind: KIND.marble, moss: .4, tint: [1.16, 1.14, 1.12], key: false }); ivyOn(ctx, 0, -1.95, 6.9, 1.6, 0, 8, 4);
    for (const [x, y, z, yaw] of [[-4.6, 0, 7, .4], [6, 0, -31, PI], [-6, 6, -41, 0], [10.6, 6, -72.4, PI], [-10.6, 6, -72.4, 0]]) post(ctx, x, y, z, yaw);
    for (const [x, y, z, s] of [[-5.6, 0, 5.4, .62], [6, 6, -38, .5], [-6, 0, -30.6, .55]]) tree(ctx, x, y - .1, z, s, { hue: .94, sat: .5, light: .62 });
    // Far islands, some with trees, some pouring rivers into the clouds.
    const far = [[-24, 3, -18, 5], [27, -4, -30, 6.5], [-30, 8, -56, 7], [31, 10, -66, 6], [-23, -6, -84, 5], [44, 2, -104, 10], [-48, 6, -112, 12], [22, 15, -112, 5], [-58, -4, -46, 9], [60, 12, -62, 9], [-20, 18, -128, 6], [16, -7, -10, 4], [-15, -8, -38, 3.4]];
    const scenery = new Batch(24, 14);
    for (const [x, y, z, q] of far) {
      underside(scenery, x, y, z, q, q * .86, q * 1.5, x + 99);
      scenery.sheet(16, 5, (u, t) => { const a = u * TAU, k = t; return { p: [x + sin(a) * q * k, y + (1 - k * k) * q * .16 + noise(sin(a) * k * 3 + x, cos(a) * k * 3 + 50) * .4 * (1 - k), z + cos(a) * q * .86 * k], t: srgb("#b5a876"), moss: .95 }; }, KIND.ground);
      for (let i = 0; i < 2 + q / 3; i++) { const a = r(0, TAU), k = r(.1, .62) * q; tree({ ...ctx, batch: scenery }, x + sin(a) * k, y, z + cos(a) * k * .8, r(.6, 1), { hue: i % 3 ? .2 : .95, sat: .46, light: .54, far: true }); }
      if (r() < .62) scenery.kit(r() < .5 ? "column" : "column_broken", M(x + q * .4, y + q * .06, z + q * .3, r(0, TAU), 1.1), { moss: .6 });
      if (q > 5.5) { const yaw = Math.atan2(-x, 20); fall(x + sin(yaw) * q * .86, z + cos(yaw) * q * .74, y + .15, y - 17, q * .3, yaw, { reach: 1.2, speed: 1.3, power: 0 }); }
    }
    ctx.backdrop = scenery;
    batch.kit("bust", M(-21, 1, -17, .9, 1.35), { moss: .7 });
    for (let i = 0; i < 34; i++) boulder(ctx, r(-70, 70), r(-9, 13), r(6, -130), r(.5, 1.5)); // small drifting stones
    // Two layers of cloud, the lower one first.
    const layers = [[-17, .18, 48], [-13, .3, 30]].map(([y, cut, x]) => new THREE.PlaneGeometry(620, 620).rotateX(-PI / 2).translate(x, y, -50).setAttribute("cut", new THREE.Float32BufferAttribute([cut, cut, cut, cut], 1)));
    const sea = new THREE.Mesh(mergeGeometries(layers), clouds(U, { light: "#ffe3cf", dark: "#b98fae" })); sea.name = "Clouds"; sea.renderOrder = -2; root.add(sea);
    root.add(fx.shafts([[-4, 0, -6, 26, 1.8], [5, 0, -20, 26, 2], [-3, 6, -40, 26, 2], [4, 6, -62, 28, 2.4], [-7, 6, -76, 30, 2.6], [7, 6, -82, 30, 2.4]], [-.36, .62, -.7]));
  }

  const lookAt = new THREE.Vector3();
  return {
    get mood() { return mood; }, get giant() { return mover?.giant ?? null; }, load,
    prepareEye(camera, whole) {
      for (const prepare of cameraPasses) prepare(camera);
      if (!mirror) return;
      // Both halves have independent projections. Use the sky reflection in
      // split screen so the other player's view never appears in the river.
      if (!whole) { mirror.uniforms.uMirrorOn.value = 0; return; }
      reflectedEye.copy(camera, false);
      const pending = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      try { mirror.render(); } finally { renderer.shadowMap.needsUpdate = pending; }
    },
    update(o) {
      const { time, dt, pip, lumi } = o;
      mover.update(o);
      for (const fn of tick) fn(time, dt, o);
      posts.forEach(([x, y, z], i) => fx.halo(x, y, z, 1.5, SUN, .5, i * .17));
      for (const f of falls) if (f.power > .05) {
        if (Math.random() < dt * 9 * f.power) fx.spark(f.foot[0] + (Math.random() - .5) * f.width, f.foot[1] + .2, f.foot[2], { color: [.42, .55, .52], speed: .9, up: 1.5, fall: .5, life: 1.5, size: .9, drag: 1 });
      }
      sim.def.memories.forEach((m, i) => { const got = sim.memories[i]?.got; fx.halo(m.x, m.y + .95, m.z, got ? .9 : 1.5, PEARL, got ? .18 : .4 + .2 * sin(time * 2.2), .5); });
      mover.giant?.update(o);
      root.updateMatrixWorld();
      for (const b of batched) b.follow();
      // One shadow map covers both sprites, so a split view costs no second pass.
      const cx = (pip.x + lumi.x) / 2, cz = (pip.z + lumi.z) / 2 - 5, cy = (pip.y + lumi.y) / 2, half = clamp(16 + abs(pip.z - lumi.z) * .6 + abs(pip.x - lumi.x) * .3, 20, 46), cam = sun.shadow.camera;
      const snap = half * 2 / sun.shadow.mapSize.x * 4;
      lookAt.set(Math.round(cx / snap) * snap, Math.round(cy / snap) * snap, Math.round(cz / snap) * snap);
      sun.target.position.copy(lookAt); sun.position.copy(U.uSun.value).multiplyScalar(60).add(lookAt); sun.target.updateMatrixWorld();
      if (abs(cam.right - half) > .5) { cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.near = 4; cam.far = 130; cam.updateProjectionMatrix(); }
    },
    dispose() { clear(); for (const t of Object.values(envs)) t.dispose(); pmrem?.dispose(); Object.assign(scene, { fog, background, environment, environmentIntensity }); },
  };
}
