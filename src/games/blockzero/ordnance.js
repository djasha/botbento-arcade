// Procedural models for everything that goes off: the Valkyrie GL-40, its 40 mm
// rounds and the three grenades. No downloads, so offline play looks the same.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// Colours of the parts. Only `coat` takes the weapon finish.
const LOOK = {
  coat: { color: 0x59634a, roughness: .52, metalness: .35 }, dark: { color: 0x22262a, roughness: .5, metalness: .5 },
  steel: { color: 0x3b4148, roughness: .34, metalness: .85 }, bore: { color: 0x07080a, roughness: .9, metalness: .2 },
  brass: { color: 0xc4974a, roughness: .28, metalness: .92 }, gold: { color: 0xd9a83a, roughness: .36, metalness: .7 },
  band: { color: 0xe08a1e, roughness: .5, metalness: .1 }, pale: { color: 0xd6dad6, roughness: .55, metalness: .15 },
  olive: { color: 0x47523a, roughness: .62, metalness: .3 }, tin: { color: 0x8a9198, roughness: .38, metalness: .8 },
  blue: { color: 0x2b8fc4, roughness: .5, metalness: .1 }, green: { color: 0x2f9a63, roughness: .5, metalness: .1 }, red: { color: 0xb8322a, roughness: .5, metalness: .1 },
};
const TAU = Math.PI * 2, SCALE = 3.8; // finishes repeat at the scale the streamed guns use

/** Flat list of triangles with box-projected UVs, ready to be merged. */
function ready(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry; if (g !== geometry) geometry.dispose();
  for (const name of Object.keys(g.attributes)) if (!["position", "normal"].includes(name)) g.deleteAttribute(name);
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const top = Math.abs(n.getY(i)) > .7;
    uv[i * 2] = (top ? p.getZ(i) : p.getZ(i) + p.getX(i) * n.getZ(i)) * SCALE; uv[i * 2 + 1] = (top ? .5 + p.getX(i) : .5 - p.getY(i)) * SCALE;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.clearGroups(); return g;
}
// The launcher in other people's hands needs far fewer sides than the one in yours.
let coarse = false; const seg = (n, low = Math.max(6, Math.round(n * .34))) => coarse ? low : n;
/** Collects shapes by material and turns them into one mesh per material. */
function forge() {
  const bins = new Map(), add = (look, g) => { if (!bins.has(look)) bins.set(look, []); bins.get(look).push(ready(g)); return api; };
  const api = {
    add,
    box: (look, x, y, z, w, h, d, tilt = 0) => add(look, new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z)),
    /** Cylinder along the barrel. */
    rod: (look, x, y, z, r, len, sides = 20, r2 = r) => add(look, new THREE.CylinderGeometry(r, r2, len, seg(sides)).rotateX(Math.PI / 2).translate(x, y, z)),
    /** Cylinder standing up. */
    post: (look, x, y, z, r, len, sides = 16, r2 = r) => add(look, new THREE.CylinderGeometry(r2, r, len, sides).translate(x, y, z)),
    ring: (look, x, y, z, r, thick, sides = 28) => add(look, new THREE.TorusGeometry(r, thick, seg(8, 3), seg(sides)).translate(x, y, z)),
    /** Turned part along -z. profile: [radius, distance forward]. */
    lathe: (look, x, y, z, profile, sides = 28) => add(look, new THREE.LatheGeometry(profile.map(([r, d]) => new THREE.Vector2(r, d)), seg(sides)).rotateX(-Math.PI / 2).translate(x, y, z)),
    spin: (look, y, profile, sides = 28) => add(look, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides).translate(0, y, 0)),
    done(name, pivot = [0, 0, 0]) {
      const node = new THREE.Group(); node.name = name; node.position.fromArray(pivot);
      for (const [look, list] of bins) { const m = new THREE.Mesh(mergeGeometries(list), material(look)); list.forEach(g => g.dispose()); m.name = name + "_" + look; node.add(m); }
      return node;
    },
    /** One indexed geometry whose materials became vertex colours. */
    painted() {
      const all = [], c = new THREE.Color();
      for (const [look, list] of bins) for (const g of list) {
        const n = g.attributes.position.count, rgb = new Float32Array(n * 3); c.set(LOOK[look].color);
        for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(rgb, 3)); g.deleteAttribute("uv"); all.push(g);
      }
      const joined = mergeGeometries(all), out = mergeVertices(joined, 1e-5); all.forEach(g => g.dispose()); joined.dispose(); return out;
    },
  };
  return api;
}
const materials = {};
function material(look) {
  if (materials[look]) return materials[look];
  const m = materials[look] = new THREE.MeshStandardMaterial({ ...LOOK[look], name: "gl40_" + look });
  m.userData.bare = look !== "coat"; return m;
}

// Valkyrie GL-40 -----------------------------------------------------------
// Bore, drum axis and chamber circle. Three chambers; the top one is in line.
const BORE = .099, AXIS = .072, OFF = BORE - AXIS, CHAMBER = .0205, DRUM = .050, Z0 = -.125;
export const CHAMBERS = 3, DRUM_PIVOT = [0, AXIS, Z0];

function round40(f, x, y, z) {
  f.lathe("brass", x, y, z + .046, [[0, 0], [.0195, 0], [.0205, .002], [.0205, .004], [.0185, .005], [.0195, .007], [.0195, .044]]);
  f.lathe("band", x, y, z + .002, [[.0196, 0], [.0199, .001], [.0199, .008], [.0196, .009]]);
  return f.lathe("gold", x, y, z - .007, [[.0193, 0], [.0193, .012], [.017, .024], [.0125, .033], [.0065, .039], [0, .040]]);
}
function drum() {
  const f = forge(), shape = new THREE.Shape(), steps = seg(96, 30);
  // Fluted between the chambers, the way a revolving magazine is milled.
  for (let i = 0; i <= steps; i++) {
    const a = i / steps * TAU, flute = Math.max(0, Math.cos((a - Math.PI / 2 - Math.PI / CHAMBERS) * CHAMBERS)) ** 6, r = DRUM - .012 * flute;
    shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = 0; i < CHAMBERS; i++) {
    const a = Math.PI / 2 + i * TAU / CHAMBERS, hole = new THREE.Path(); hole.absarc(Math.cos(a) * OFF, Math.sin(a) * OFF, CHAMBER, 0, TAU, true); shape.holes.push(hole);
  }
  f.add("coat", new THREE.ExtrudeGeometry(shape, { depth: .102, bevelEnabled: !coarse, bevelSize: .0016, bevelThickness: .003, bevelSegments: 2, curveSegments: seg(28, 5) }).translate(0, 0, -.051));
  f.rod("steel", 0, 0, 0, .0062, .122, 16); f.ring("steel", 0, 0, -.054, .0095, .002); f.ring("steel", 0, 0, .054, .0095, .002);
  // Ratchet star and index marks at the back.
  for (let i = 0; i < CHAMBERS; i++) { const a = Math.PI / 2 + (i + .5) * TAU / CHAMBERS; f.add("steel", new THREE.BoxGeometry(.006, .020, .004).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * .017, Math.sin(a) * .017, .054)); f.add("band", new THREE.BoxGeometry(.004, .0025, .022).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * (DRUM - .0115), Math.sin(a) * (DRUM - .0115), .034)); }
  const node = f.done("drum", DRUM_PIVOT);
  for (let i = 0; i < seg(CHAMBERS, 1); i++) { const a = Math.PI / 2 + i * TAU / CHAMBERS, shell = round40(forge(), 0, 0, 0).done("round" + i, [Math.cos(a) * OFF, Math.sin(a) * OFF, .008]); node.add(shell); }
  return node;
}
function body() {
  const f = forge();
  // Frame: recoil shield, front plate, straps above and below the drum.
  f.rod("coat", 0, AXIS + .004, -.056, .047, .016, 32); f.rod("steel", 0, AXIS + .004, -.0655, .040, .003, 32);
  f.rod("coat", 0, AXIS + .006, -.191, .041, .014, 32); f.box("coat", 0, .1305, -.121, .030, .011, .152); f.box("coat", 0, .1245, -.055, .034, .022, .030); f.box("coat", 0, .1245, -.192, .032, .022, .024);
  f.box("dark", 0, .0185, -.121, .022, .009, .150); f.box("dark", 0, .025, -.052, .026, .022, .020); f.box("dark", 0, .025, -.194, .026, .020, .016);
  // Receiver, trigger group and grip.
  f.box("coat", 0, .074, -.004, .040, .062, .092); f.box("coat", 0, .094, .030, .034, .030, .060, .10); f.box("dark", 0, .040, -.012, .030, .016, .076);
  f.box("steel", .0215, .083, -.010, .004, .012, .030); f.box("dark", -.0215, .083, -.010, .004, .012, .030); f.rod("steel", .021, .060, .022, .0055, .006, 12); f.rod("steel", -.021, .060, .022, .0055, .006, 12);
  f.box("dark", 0, -.024, .012, .030, .098, .042, -.16); for (let i = 0; i < 6; i++) f.box("dark", 0, .010 - i * .013, .006 + i * .0021, .0325, .004, .040, -.16); f.box("dark", 0, -.072, .020, .034, .008, .048, -.16);
  f.box("steel", 0, .019, -.030, .006, .024, .007, .22);
  f.box("dark", 0, -.002, -.036, .012, .004, .052); f.box("dark", 0, .014, -.062, .012, .032, .004);
  // Buffer tube and skeleton stock with a rubber pad.
  f.rod("dark", 0, .080, .128, .0145, .150, 20); f.ring("steel", 0, .080, .058, .0155, .0025); for (let i = 0; i < 4; i++) f.rod("steel", 0, .080, .092 + i * .018, .0156, .003, 20);
  f.box("coat", 0, .087, .182, .032, .040, .074); f.box("dark", 0, .049, .186, .022, .012, .070, .34); f.box("coat", 0, .052, .222, .032, .118, .014); f.box("dark", 0, .052, .233, .034, .124, .012);
  for (let i = 0; i < 7; i++) f.box("dark", 0, .004 + i * .016, .2395, .034, .006, .003);
  // Rail over the top strap, from the leaf sight to the front plate.
  f.box("dark", 0, .1385, -.121, .020, .006, .150); for (let i = 0; i < 14; i++) f.box("dark", 0, .1435, -.190 + i * .0105, .0205, .005, .0056);
  // Handguard under the barrel with vents and side rails.
  f.box("coat", 0, .050, -.315, .042, .044, .168); f.box("dark", 0, .0265, -.315, .030, .004, .160);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) f.box("bore", .0212 * s, .052, -.376 + i * .030, .0016, .016, .017, .3);
  for (const s of [-1, 1]) f.box("dark", .0235 * s, .070, -.315, .005, .010, .120);
  f.box("dark", 0, .052, -.402, .038, .038, .008);
  return f.done("body");
}
function barrel() {
  const f = forge(), y = BORE;
  // Hollow all the way: the bore is open at the muzzle.
  f.lathe("steel", 0, y, -.198, [[CHAMBER, 0], [.0275, 0], [.0275, .030], [.0252, .036], [.0252, .232], [.0278, .236], [.0278, .262], [.0262, .266], [.0212, .266], [CHAMBER, .260], [CHAMBER, 0]], 36);
  f.lathe("bore", 0, y, -.198, [[CHAMBER - .0004, .262], [CHAMBER - .0004, .004], [0, .003]], 36);
  for (let i = 0; i < 3; i++) f.ring("dark", 0, y, -.262 - i * .012, .0256, .0016, 36);
  f.ring("band", 0, y, -.424, .0256, .0022, 36);
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .2; f.add("steel", new THREE.BoxGeometry(.0045, .0035, .100).rotateZ(a).translate(Math.sin(-a) * .0262, y + Math.cos(a) * .0262, -.352)); }
  f.box("dark", 0, y + .029, -.436, .016, .009, .024);
  return f.done("barrel");
}
/** Leaf sight up, front post up: the picture used without an optic. */
export const SIGHT = .172;
function irons() {
  const f = forge();
  f.box("dark", 0, .147, -.046, .034, .007, .012); for (const s of [-1, 1]) f.box("steel", .0135 * s, .1675, -.046, .0035, .040, .004);
  f.box("steel", 0, .1890, -.046, .0305, .0035, .004); f.box("steel", 0, .1535, -.046, .0275, .0028, .004);
  // Range notches either side of an open centre.
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) f.box("pale", .0095 * s, .1600 + i * .0105, -.0455, .0052 - i * .001, .0014, .0032);
  for (const s of [-1, 1]) f.box("steel", .0062 * s, SIGHT - .0012, -.046, .0085, .0022, .0035);
  f.box("dark", 0, .136, -.436, .012, .010, .016); for (const s of [-1, 1]) f.box("dark", .0065 * s, .153, -.436, .0024, .030, .010); f.box("steel", 0, .1555, -.436, .0022, .031, .003); f.add("band", new THREE.SphereGeometry(.0021, 10, 8).translate(0, SIGHT - .001, -.4345));
  return f.done("irons");
}
let launcher = null;
/** The gun, in the space every gun uses: firing hand at the origin, muzzle toward -z. */
export function launcherModel() {
  if (launcher) return launcher;
  launcher = new THREE.Group(); launcher.name = "gl40"; launcher.add(body(), barrel(), drum(), irons()); return launcher;
}
/** Attachments made for the launcher alone. Added to `f` in socket space. */
const extras = {
  heavy() { // a thick sleeve over the last of the barrel, open at the front
    const f = forge();
    f.lathe("steel", 0, 0, .118, [[.0262, 0], [.0318, .004], [.0318, .058], [.0296, .064], [.0296, .104], [.0325, .110], [.0325, .174], [.0305, .180], [.0212, .180], [.0212, .110]], 36);
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; f.add("dark", new THREE.BoxGeometry(.0062, .0022, .042).rotateZ(a).translate(-Math.sin(a) * .0322, Math.cos(a) * .0322, .086)); }
    for (let i = 0; i < 3; i++) f.ring("dark", 0, 0, -.014 - i * .012, .0322, .0016, 36);
    f.ring("gold", 0, 0, -.054, .0312, .0014, 36);
    return f.done("heavy");
  },
  carrier() { // two spare rounds clipped beside the stock for a quicker top-up
    const f = forge(); f.box("dark", 0, 0, 0, .006, .052, .052); f.box("steel", -.004, .018, 0, .004, .006, .050); f.box("steel", -.004, -.018, 0, .004, .006, .050);
    const node = f.done("carrier"); for (const y of [-.022, .022]) { const r = round40(forge(), 0, 0, 0).done("spare", [-.023, y, -.004]); r.scale.setScalar(.96); node.add(r); }
    return node;
  },
};
export const launcherExtra = name => extras[name]?.();
/** A loose round for the loading hand and for the barrel. Nose toward -z, or up. */
export const roundModel = () => round40(forge(), 0, 0, 0).done("round40");

// Grenades -------------------------------------------------------------------
/** Shared fuse head: collar, striker, spoon lever and pull ring. */
function fuse(f, y, r) {
  f.post("tin", 0, y + .005, 0, r * .52, .010, 18); f.post("steel", 0, y + .015, 0, r * .36, .012, 14); f.box("tin", 0, y + .0225, 0, r * .62, .005, r * .78);
  f.box("tin", r * .55, y + .020, 0, r * .9, .003, .010); f.add("tin", new THREE.BoxGeometry(.003, r * 1.7, .010).rotateZ(.17).translate(r * 1.14, y + .020 - r * .82, 0));
  f.add("steel", new THREE.TorusGeometry(.0085, .0012, 6, 20).rotateY(.5).translate(-r * .55, y + .014, .006));
  return y + .029;
}
const bodies = {
  frag(f) { // cast shell in raised segments
    const g = new THREE.SphereGeometry(.0305, 56, 36), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const lat = Math.asin(THREE.MathUtils.clamp(v.y / .0305, -1, 1)) / Math.PI + .5, lon = Math.atan2(v.z, v.x) / TAU + .5;
      const edge = t => { const d = Math.abs((t % 1 + 1) % 1 - .5) * 2; return THREE.MathUtils.smoothstep(d, .72, .96); };
      v.multiplyScalar(1 - .115 * Math.max(edge(lat * 7), edge(lon * 10) * Math.min(1, Math.cos((lat - .5) * Math.PI) * 2.4))); v.y *= 1.2; p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals(); f.add("olive", g); f.add("band", new THREE.TorusGeometry(.0150, .0018, 6, 28).rotateX(Math.PI / 2).translate(0, .0315, 0));
    return fuse(f, .034, .024);
  },
  flash(f) { // perforated tube between two hexagonal caps
    f.post("dark", 0, 0, 0, .0182, .074, 28); f.post("bore", 0, 0, 0, .0150, .078, 20);
    for (const y of [-.041, .041]) { f.post("tin", 0, y, 0, .0225, .011, 6); f.post("steel", 0, y * .85, 0, .0205, .004, 28); }
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) { const a = (i + row * .5) * TAU / 6; f.add("bore", new THREE.CylinderGeometry(.0052, .0052, .003, 14).rotateX(Math.PI / 2).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * .0177, (row - 1) * .0205, Math.sin(a) * .0177)); f.add("tin", new THREE.TorusGeometry(.0054, .0009, 6, 16).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * .0186, (row - 1) * .0205, Math.sin(a) * .0186)); }
    f.post("blue", 0, .0335, 0, .0188, .004, 28); return fuse(f, .046, .021);
  },
  smoke(f) { // rolled canister with colour bands and vents in the lid
    f.spin("tin", -.050, [[0, 0], [.0235, 0], [.0255, .003], [.0245, .006], [.0245, .090], [.0258, .093], [.0245, .097], [.013, .099], [0, .099]]);
    f.post("green", 0, .014, 0, .0249, .020, 32); f.post("band", 0, -.006, 0, .0249, .006, 32); f.post("dark", 0, -.026, 0, .0249, .004, 32);
    for (let i = 0; i < 4; i++) { const a = (i + .5) * TAU / 4; f.post("bore", Math.cos(a) * .0175, .0485, Math.sin(a) * .0175, .0034, .002, 12); }
    return fuse(f, .048, .022);
  },
  gl40(f) { round40(f, 0, 0, 0); return 0; },
};
/** Beacon colours, linear and bright enough to bloom. */
export const LED = { frag: [9, .45, .25], flash: [.5, 6.5, 9], smoke: [1.2, 7.5, 2.6], smokeAlt: [8, 4.2, .5], gl40: [1, 7, 8] };
const painted = {};
/** One geometry with vertex colours, plus the height of its beacon. */
export function ordnance(kind) {
  if (painted[kind]) return painted[kind];
  const f = forge(), lamp = bodies[kind](f); return painted[kind] = { geometry: f.painted(), lamp };
}
export const paintedMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .46, metalness: .55 });

/** The launcher as other people carry it: merged, coloured and in the layout of `like`. */
export function carriedLauncher(like) {
  coarse = true; const f = forge(), model = new THREE.Group().add(body(), barrel(), drum(), irons()); coarse = false; model.updateMatrixWorld(true);
  model.traverse(m => { if (m.isMesh) f.add(m.name.split("_").at(-1), m.geometry.applyMatrix4(m.matrixWorld)); });
  const g = f.painted(), base = new THREE.Matrix4(); if (!like) return { g, base };
  const out = new THREE.BufferGeometry().setIndex(g.index), n = g.attributes.position.count;
  for (const [name, attribute] of Object.entries(like.attributes)) {
    const src = g.attributes[name], array = new attribute.array.constructor(n * attribute.itemSize), to = new THREE.BufferAttribute(array, attribute.itemSize, attribute.normalized);
    // Quantized positions hold less than a metre. The gun does too.
    const grow = name === "position" && !attribute.normalized && !(array instanceof Float32Array) ? 1e4 : 1; if (grow > 1) base.makeScale(1 / grow, 1 / grow, 1 / grow);
    for (let i = 0; i < n; i++) for (let c = 0; c < attribute.itemSize; c++) to.setComponent(i, c, src && c < src.itemSize ? src.getComponent(i, c) * grow : name === "color" ? 1 : 0);
    out.setAttribute(name, to);
  }
  return { g: out, base };
}
