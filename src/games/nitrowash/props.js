// Things people left in the desert: barricades to smash, whips that mark the
// shallow line, gates of scrap and fire, and what little grows by the water.
import * as THREE from "three";
import { LENGTH, OBSTACLES, WASHES, shallowsAt } from "./sim.js";
import { foot, ground, random, scatter, stand, stoneGeometry } from "./land.js";
import { heading, orient, place, shore, surface } from "./route.js";
import { weathered } from "./air.js";
import { Kit, pose } from "./kit.js";
import { createFires } from "./fx.js";
import { bannerGeometry, rimLight, surfaceDetail, translucent, windBlown, windDepth } from "../../pbr-craft.js";

// Torn crimson cloth. The dye is dull by daylight and burns when the sun is behind it.
export function clothMaterial(air, surfaces, { amount = .16, length = 1.1, speed = 9, thin = .21, tint = 0xff4a1c, color = 0x8a1a10, key = "" } = {}) {
  const m = weathered(new THREE.MeshStandardMaterial({ name: "War cloth", color, roughness: .95, metalness: 0, side: THREE.DoubleSide }), air, { dust: .22, scale: 2.2, wade: false, key: "cloth" + key });
  surfaceDetail(m, { map: surfaces.detail("cloth"), scale: 2.2, bump: .8, cavity: .7, rough: .5 });
  windBlown(m, { time: air.uTime, amount, length, speed });
  translucent(m, { sun: air.uSun, tint, thin, spread: 5, mask: "smoothstep(.0,.05,vCraftUv.x)*(.62+.38*smoothstep(.0,.07,vCraftUv.y)*smoothstep(1.,.93,vCraftUv.y))*(.35+.75*gDetail.b)*(.30+1.0*smoothstep(-.11,.13,vLocal.z))" });
  return rimLight(m, { sun: air.uSun, tint: 0xffa060, strength: .7, power: 3 });
}
export const clothShadow = (air, { amount = .16, length = 1.1, speed = 9 } = {}) => windDepth({ time: air.uTime, amount, length, speed });

const euler = new THREE.Euler(), quat = new THREE.Quaternion(), vec = new THREE.Vector3(), basis = new THREE.Matrix4();
const local = (x, y, z, rx = 0, ry = 0, rz = 0, k = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(k, k, k));

export function propMaterials(air, surfaces) {
  const std = (name, color, metalness, roughness, wear, relief) => {
    const m = weathered(new THREE.MeshStandardMaterial({ name, color, metalness, roughness }), air, { ...wear, key: "prop" });
    if (relief) surfaceDetail(m, { map: surfaces.detail(relief[0]), scale: relief[1], bump: relief[2], rough: relief[3] ?? .8, cavity: 1 });
    return rimLight(m, { sun: air.uSun, tint: 0xffb676, strength: .8, power: 4 });
  };
  return {
    Wood: std("Wood", 0x7d5c40, 0, .9, { dust: .35, grime: .3 }, ["wood", .8, 1.2]), Rust: std("Rust", 0x8a4a26, .35, .9, { dust: .3, grime: .8 }, ["rust", 1.6, 1.1]),
    Steel: std("Steel", 0x6a625a, .85, .5, { dust: .25, grime: .7 }, ["steel", 2, .7]), Rubber: std("Rubber", 0x1a1817, 0, .95, { dust: .5 }, ["asphalt", 1.6, .5]),
    Teal: std("Teal", 0x2b7f79, .15, .6, { dust: .3, grime: .7, chips: .9 }, ["panel", .8, .8]), Black: std("Black", 0x0d0b0a, .1, .9, { dust: .2 }),
  };
}

function tyre() {
  const g = new THREE.LatheGeometry([[.24, -.11], [.30, -.14], [.42, -.13], [.47, -.08], [.47, .08], [.42, .13], [.30, .14], [.24, .11]].map(([r, h]) => new THREE.Vector2(r, h)), 22);
  g.computeVertexNormals();
  return g;
}
// One scrap barricade is a dozen loose pieces, so it can fly apart.
function barricades(root, materials, { shadows, calm }) {
  const make = build => { const k = new Kit(); build(k); return Object.values(k.bakeAll())[0]; };
  const kinds = {
    plank: ["Wood", make(k => k.slab("a", 3.5, .24, .07, 0, 0, 0))],
    stake: ["Wood", make(k => { k.rod("a", [0, -.75, 0], [0, .72, 0], .075, 8, .065); k.rod("a", [0, .72, 0], [0, 1.02, 0], .065, 8, .004); })],
    sheet: ["Teal", make(k => k.slab("a", 1.35, .82, .03, 0, 0, 0))], scrap: ["Rust", make(k => k.slab("a", 1.1, .7, .035, 0, 0, 0))],
    spike: ["Steel", make(k => k.rod("a", [0, 0, 0], [0, 1.05, 0], .04, 7, .003))], tyre: ["Rubber", tyre()],
    drum: ["Rust", make(k => { k.disc("a", .30, .88, 20, 0, 0, 0, "y"); for (const y of [-.3, 0, .3]) k.disc("a", .315, .03, 20, 0, y, 0, "y"); })],
  };
  const list = [], slots = Object.fromEntries(Object.keys(kinds).map(k => [k, 0]));
  for (const o of OBSTACLES) {
    if (o.kind) continue;
    const r = random(400 + o.id), parts = [
      ["plank", local(0, .52, 0, .05, 0, r(-.06, .06))], ["plank", local(0, .98, .05, -.04, 0, r(-.09, .09))], ["plank", local(0, 1.36, 0, 0, 0, r(-.14, .14), .82)],
      ["stake", local(-1.45, .74, .10, -.22, 0, .10)], ["stake", local(0, .74, .12, -.26, 0, r(-.1, .1))], ["stake", local(1.45, .74, .10, -.22, 0, -.10)],
      ["sheet", local(r(-1, -.7), .78, -.08, .06, 0, r(-.12, .12))], ["scrap", local(r(.6, 1), .72, -.10, -.05, 0, r(-.2, .2))],
      ...[-1.3, -.45, .45, 1.3].map(x => ["spike", local(x, .62, .02, 1.05, 0, r(-.25, .25))]),
      ["tyre", local(-1.75, .14, -.15)], ["tyre", local(-1.72, .42, -.12, 0, .4)], ["tyre", local(1.75, .47, -.1, Math.PI / 2 - .2, 0, 0)], [r() < .5 ? "drum" : "tyre", local(1.25, .44, .5)],
    ];
    orient(o.d, o.x, basis); basis.setPosition(place(o.d, o.x, 0, vec));
    list.push({ id: o.id, d: o.d, at: basis.clone(), parts: parts.map(([kind, m]) => ({ kind, slot: slots[kind]++, home: basis.clone().multiply(m) })) });
  }
  const meshes = {};
  for (const [name, [material, g]] of Object.entries(kinds)) {
    const mesh = meshes[name] = new THREE.InstancedMesh(g, materials[material], Math.max(1, slots[name]));
    mesh.name = "Barricade"; mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.frustumCulled = false;
    root.add(mesh);
  }
  const flying = [], put = (p, m) => { meshes[p.kind].setMatrixAt(p.slot, m); meshes[p.kind].instanceMatrix.needsUpdate = true; };
  function reset() { flying.length = 0; for (const b of list) for (const p of b.parts) put(p, p.home); }
  reset();
  const forward = new THREE.Vector3(), side = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  return {
    reset,
    hit(id, speed) {
      const b = list.find(o => o.id === id);
      if (!b) return;
      forward.setFromMatrixColumn(b.at, 2).negate(); side.setFromMatrixColumn(b.at, 0);
      const floor = surface(b.d, 0);
      for (const p of b.parts) {
        const at = new THREE.Vector3(), q = new THREE.Quaternion(); p.home.decompose(at, q, vec);
        const v = speed * (.45 + Math.random() * .75) * (calm ? .6 : 1), wide = (Math.random() - .5) * 15;
        flying.push({ p, at, q, k: vec.x, age: 0, floor: floor + .1, v: new THREE.Vector3(forward.x * v + side.x * wide, 2.5 + Math.random() * 7.5, forward.z * v + side.z * wide), w: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(17) });
      }
    },
    update(dt) {
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        f.age += dt; f.v.y -= 19 * dt; f.at.addScaledVector(f.v, dt);
        if (f.at.y < f.floor && f.v.y < 0) { f.at.y = f.floor; f.v.y *= -.35; f.v.x *= .6; f.v.z *= .6; f.w.multiplyScalar(.55); }
        f.q.premultiply(quat.setFromEuler(euler.set(f.w.x * dt, f.w.y * dt, f.w.z * dt)));
        put(f.p, basis.compose(f.at, f.q, one).scale(vec.setScalar(f.k * (f.age > 3.2 ? Math.max(.001, 4.2 - f.age) : 1))));
        if (f.age > 4.2) flying.splice(i, 1);
      }
    },
  };
}

// Whip poles along both edges of the bar. Between them the water is shallow.
function whips(root, air, surfaces, materials, { shadows }) {
  const poles = [], flags = [], pole = new Kit(), r = random(9);
  pole.rod("a", [0, -.5, 0], [0, 1.75, 0], .022, 6, .012);
  const { a: g } = pole.bakeAll(), rag = bannerGeometry({ width: .62, height: .30, across: 9, down: 4, tatter: .5, taper: .5, seed: 3 }), look = { amount: .09, length: .62, speed: 11 }, cloth = clothMaterial(air, surfaces, { ...look, thin: .16, color: 0xa3260f, key: "w" });
  for (const w of WASHES) for (let d = Math.max(-20, w.from + 14); d < Math.min(w.to - 8, LENGTH + 40); d += 19) for (const s of [-1, 1]) {
    const u = shallowsAt(d) + s * (3.35 + r(0, .3));
    if (Math.abs(u) > 12 || (d < 100 && Math.abs(u) < 11)) continue;
    const lean = r(-.09, .09), m = stand(d, u, 0, 1, 1, 1, 0, lean, r(-.09, .09)), top = new THREE.Vector3(0, 1.56, 0).applyMatrix4(m);
    poles.push({ d, m });
    flags.push({ d, m: new THREE.Matrix4().makeRotationY(-.25 + r(-.2, .2)).setPosition(top) });
  }
  scatter(root, g, materials.Black, poles, { name: "Whip" });
  for (const mesh of scatter(root, rag, cloth, flags, { shadow: shadows, name: "Marker" })) { mesh.customDepthMaterial = clothShadow(air, look); mesh.boundingSphere.radius += 1; }
}

// Two towers of scrap, a beam, war banners and fire.
function gate(root, air, materials, cloth, look, d, fires, { shadows }) {
  const k = new Kit(), group = new THREE.Group(), half = 14.6, tall = 9.6;
  for (const s of [-1, 1]) {
    const x = s * half;
    for (const [dx, dz] of [[-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]]) k.rod("Rust", [x + dx, -1.5, dz], [x + dx * .55, tall, dz * .55], .12, 8, .09);
    for (let i = 0; i < 6; i++) { const y = .6 + i * 1.5, a = .8 - y * .037, b = .8 - (y + 1.5) * .037; for (const [p, q, u, v] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { k.rod("Steel", [x + p * a, y, q * a], [x + u * b, y + 1.5, v * b], .045, 6); k.rod("Rust", [x + p * a, y, q * a], [x + u * a, y, v * a], .05, 6); } }
    // Armour bolted on wherever it fitted.
    for (const [px, py, pz, w, h, name, rz] of [[0, 2.0, .86, 1.9, 1.5, "Teal", .06], [.2, 4.1, .80, 1.5, 1.2, "Rust", -.10], [-.1, 6.2, .70, 1.3, 1.4, "Teal", .04], [0, 7.9, .62, 1.2, .8, "Rust", -.05]]) { k.slab(name, w, h, .05, x + px * s, py, pz, 0, 0, rz * s); k.slab(name === "Rust" ? "Teal" : "Rust", w * .8, h * .8, .05, x - px * s, py + .3, -pz, 0, 0, -rz); }
    for (let i = 0; i < 3; i++) { const g = tyre(); g.scale(1.5, 1.5, 1.5); k.add("Rubber", g, pose(x - s * 1.9, .25 + i * .41, .3 + i * .05)); }
    for (let i = 0; i < 7; i++) k.rod("Steel", [x - s * .4, 1 + i * 1.3, .3], [x - s * (1.7 + i % 2 * .4), 1.5 + i * 1.3, .5], .05, 7, .004);
    k.disc("Black", .62, .5, 16, x, tall + .35, 0, "y"); k.disc("Rust", .68, .08, 16, x, tall + .6, 0, "y");
    fires.push([s * half, tall + .7, 0, 2.6, d]);
  }
  for (const z of [-.35, .35]) for (const y of [tall - 1.7, tall - .5]) k.tube("Rust", [[-half, y, z], [-half * .5, y + .5, z], [0, y + .7, z], [half * .5, y + .5, z], [half, y, z]], .085, 40, 8);
  for (let i = -13; i < 13; i++) { const lift = x => .7 * (1 - (x / half) ** 2); k.rod("Steel", [i, tall - 1.7 + lift(i), .35 * (i % 2 ? 1 : -1)], [i + 1, tall - .5 + lift(i + 1), .35 * (i % 2 ? 1 : -1)], .04, 6); if (i % 2) k.rod("Steel", [i, tall - .4 + lift(i), 0], [i, tall + .9 + lift(i), 0], .055, 7, .003); }
  // A saw-blade crest over the middle.
  k.disc("Steel", 1.05, .10, 36, 0, tall + .3, .5, "z"); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, g = new THREE.ConeGeometry(.17, .42, 4).rotateZ(-.5).translate(0, 1.18, 0).rotateZ(a); k.add("Steel", g, pose(0, tall + .3, .5)); } k.disc("Teal", .62, .14, 28, 0, tall + .3, .5, "z"); k.disc("Rust", .2, .24, 14, 0, tall + .3, .5, "z");
  for (const [name, g] of Object.entries(k.bakeAll())) { const mesh = new THREE.Mesh(g, materials[name]); mesh.name = "Gate"; mesh.castShadow = shadows; mesh.receiveShadow = true; group.add(mesh); }
  const sheet = bannerGeometry({ width: 3.6, height: 1.9, across: 22, down: 12, tatter: .55, seed: 12 });
  for (const x of [-11.2, -6.4, 5.2, 10]) { const flag = new THREE.Mesh(sheet, cloth); flag.name = "War banner"; flag.position.set(x, tall - 2.1 + .7 * (1 - (x / half) ** 2), .1); flag.rotation.z = -Math.PI / 2; flag.castShadow = shadows; flag.customDepthMaterial = clothShadow(air, look); group.add(flag); }
  orient(d, 0, basis, true); basis.setPosition(place(d, 0, 0, vec).setY(surface(d, 12) + .1));
  group.matrixAutoUpdate = false; group.matrix.copy(basis);
  root.add(group);
}

// Date palms: a ringed trunk and long arched fronds cut into leaflets.
function palmGeometry(seed, tall) {
  const k = new Kit(), r = random(seed), lean = r(-.16, .16) * tall, top = [lean, tall, lean * .4];
  k.tube("Trunk", [[0, -.4, 0], [lean * .12, tall * .35, 0], [lean * .5, tall * .72, lean * .2], top], .17, 18, 9);
  for (let i = 1; i < 16; i++) { const t = i / 16; k.disc("Trunk", .215 - .03 * t, .07, 9, lean * t * t, tall * t, lean * .4 * t * t, "y"); }
  const pos = [], index = [];
  for (let f = 0; f < 17; f++) {
    const a = f * 2.399 + r(-.2, .2), rise = r(.1, .95), long = r(2.3, 3.2), c = Math.cos(a), s = Math.sin(a), at = t => { const h = long * t * (1 - .22 * t), y = rise * 1.5 * t - (1.5 + rise) * t * t; return [top[0] + c * h, top[1] + y, top[2] + s * h]; };
    for (let i = 1; i < 20; i++) for (const w of [-1, 1]) {
      const t = i / 20, p = at(t), n = at(Math.min(1, t + .045)), wide = .62 * Math.sin(Math.PI * Math.min(1, t * .82 + .16)) * w, drop = -.30 * Math.abs(wide) - .10, b = pos.length / 3;
      pos.push(...p, ...n, n[0] - s * wide + c * .16, n[1] + drop, n[2] + c * wide + s * .16);
      index.push(b, b + 1, b + 2);
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); leaf.setIndex(index); leaf.computeVertexNormals();
  leaf.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return { trunk: k.bakeAll().Trunk, leaf };
}
function tuftGeometry(seed, blades, tall, spreadBy) {
  const r = random(seed), pos = [], index = [];
  for (let i = 0; i < blades; i++) { const a = r(0, 6.3), c = Math.cos(a), s = Math.sin(a), h = tall * r(.5, 1), o = r(0, .10), out = spreadBy * r(.3, 1), w = .012 + .01 * r(), b = pos.length / 3; pos.push(c * o - s * w, 0, s * o + c * w, c * o + s * w, 0, s * o - c * w, c * (o + out * .4) - s * w * .7, h * .62, s * (o + out * .4) + c * w * .7, c * (o + out * .4) + s * w * .7, h * .62, s * (o + out * .4) - c * w * .7, c * (o + out), h, s * (o + out)); index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}
function growth(root, air, materials, { high, headless, shadows }) {
  const r = random(63), leafy = (color, tint, thin, key) => translucent(weathered(new THREE.MeshStandardMaterial({ name: key, color, roughness: .85, side: THREE.DoubleSide }), air, { dust: .3, wade: false, key }), { sun: air.uSun, tint, thin, spread: 4 });
  const palms = [palmGeometry(4, 6.4), palmGeometry(8, 8.2)], green = leafy(0x55602c, 0xc7b13c, .30, "Palm"), dry = leafy(0xa9803f, 0xffb04a, .30, "Grass"), lists = [[], []];
  for (let i = 0; i < (headless ? 4 : 64); i++) {
    const w = WASHES[[0, 0, 0, 1, 1, 1, 2, 3][i % 8]], d = r(w.from - 20, w.to + 20), s = r() < .5 ? -1 : 1, F = foot(s, d);
    let u = r(16, F - 1); for (let q = 0; q < 6 && ground(d, s * u) < .12; q++) u += (F - u) * .35;
    if (ground(d, s * u) < .05) continue;
    const k = r(.75, 1.15); lists[i % 2].push({ d, m: stand(d, s * u, .1, k, k, k, r(0, 6.3)) });
  }
  lists.forEach((list, i) => { scatter(root, palms[i].trunk, materials.Wood, list, { shadow: shadows, stretch: 420, name: "Palm" }); scatter(root, palms[i].leaf, green, list, { shadow: shadows, stretch: 420, name: "Palm" }); });
  const tufts = [[], []];
  for (let i = 0; i < (headless ? 20 : high ? 2300 : 800); i++) {
    const d = r(-150, LENGTH + 200), s = r() < .5 ? -1 : 1, F = foot(s, d), u = s * (10.5 + Math.pow(r(), 1.7) * Math.min(70, F - 11)), y = ground(d, u), e = shore(d);
    if (y < .03 || (e < 40 ? false : r() < .35)) continue;
    const k = r(.5, 1.25) * (Math.abs(u) < 13 ? .6 : 1); tufts[i % 2].push({ d, m: stand(d, u, .03, k, k, k, r(0, 6.3)) });
  }
  scatter(root, tuftGeometry(5, 26, .62, .34), dry, tufts[0], { name: "Dry grass" }); scatter(root, tuftGeometry(6, 34, .40, .52), dry, tufts[1], { name: "Dry grass" });
}

export function createProps(root, air, surfaces, stone, { high = true, headless = false, shadows = true, calm = false } = {}) {
  const materials = propMaterials(air, surfaces), flags = { amount: .22, length: 1.7, speed: 7 }, cloth = clothMaterial(air, surfaces, { ...flags, key: "b" }), fires = [];
  const blocks = barricades(root, materials, { shadows, calm });
  // Boulders on the course: broad, dark at the foot, hard to miss.
  const rock = stoneGeometry(52, headless ? 1 : 3, .92), r = random(5);
  scatter(root, rock, stone.material, OBSTACLES.filter(o => o.kind).map(o => ({ d: o.d, m: stand(o.d, o.x, .32, 1.42, r(1.35, 1.75), 1.42, r(0, 6.3), r(-.1, .1), r(-.1, .1)) })), { shadow: shadows, stretch: 700, name: "Boulder" });
  whips(root, air, surfaces, materials, { shadows });
  gate(root, air, materials, cloth, flags, 104, fires, { shadows });
  gate(root, air, materials, cloth, flags, LENGTH, fires, { shadows });
  createFires(root, air, fires.map(([x, y, , k, d]) => { const p = place(d, x, 0, new THREE.Vector3()); return [p.x, surface(d, 12) + .1 + y, p.z, k]; }));
  growth(root, air, materials, { high, headless, shadows });
  return { blocks };
}
