// Loads the baked art and describes every surface in the game. Without a network
// (Node, the single-file build) small stand-ins of the same names take over, so
// world.js never needs to ask which one it got.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, offline } from "../../art.js";

const LAYERS = ["stone", "rock", "marble", "ground", "bark"];
// Surface kinds, in the order the shader's table expects them.
export const KIND = { stone: 0, rock: 1, marble: 2, ground: 3, bark: 4, wood: 5, paint: 6, petal: 6, leaf: 6, cloth: 6, gold: 7, bronze: 8, glow: 9, crystal: 9, glass: 9, foliage: 6 };

export const pack = { ready: false, kit: null, diff: null, normal: null, skies: {}, lights: {}, tips: {} };
let loading = null;

export function prepareMosslight() {
  if (offline()) return Promise.resolve(pack);
  return loading ??= load().catch(() => pack);
}

async function load() {
  const art = artPack("./mosslight/");
  const moods = ["grove", "aqueduct", "sanctuary"];
  const [kit, diff, normal, ...rest] = await Promise.all([
    art.model("props"),
    Promise.all(LAYERS.map(n => art.image("tex/" + n + "_diff"))), Promise.all(LAYERS.map(n => art.image("tex/" + n + "_nor", false))),
    ...moods.map(m => art.image("tex/sky_" + m)), ...moods.map(m => new HDRLoader().loadAsync(art.url("tex/light_" + m + ".hdr"))),
  ]);
  pack.diff = layered(diff, true); pack.normal = layered(normal, false);
  moods.forEach((m, i) => {
    const sky = rest[i], light = rest[i + 3];
    sky.wrapT = THREE.ClampToEdgeWrapping; sky.generateMipmaps = true;
    light.mapping = THREE.EquirectangularReflectionMapping;
    pack.skies[m] = sky; pack.lights[m] = light;
  });
  pack.kit = unpackKit(kit.scene);
  pack.tips = kit.scene.userData.tips;
  pack.ready = true;
  return pack;
}

// Five images become one array texture, so all masonry shares a single material.
function layered(images, color) {
  const size = 1024, data = new Uint8Array(size * size * 4 * images.length), canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  images.forEach((t, i) => {
    ctx.drawImage(t.image, 0, 0, size, size);
    data.set(ctx.getImageData(0, 0, size, size).data, size * size * 4 * i);
    t.dispose();
  });
  return arrayTexture(data, size, images.length, color);
}
function arrayTexture(data, size, count, color) {
  const t = new THREE.DataArrayTexture(data, size, size, count);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Quantised, node-scaled meshes back to plain floats about their own pivots. */
export function unpackKit(scene) {
  const pivots = scene.userData.pivots, kit = {}, m = new THREE.Matrix4(), n = new THREE.Matrix3(), v = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const name = o.name in pivots ? o.name : o.parent.name, [parent, x, y, z] = pivots[name];
    m.makeTranslation(-x, -y, -z).multiply(o.matrixWorld); n.getNormalMatrix(m);
    const { position, normal, color } = o.geometry.attributes, count = position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m).toArray(pos, i * 3);
      v.fromBufferAttribute(normal, i).applyMatrix3(n).normalize().toArray(nor, i * 3);
      col[i * 3] = color.getX(i); col[i * 3 + 1] = color.getY(i); col[i * 3 + 2] = color.getZ(i);
    }
    kit[name] = { name, parent, pivot: [x, y, z], kind: o.material.name, pos, nor, col, index: Uint32Array.from(o.geometry.index.array) };
    o.geometry.dispose();
  });
  return kit;
}

// ---------------------------------------------------------------------------
// Stand-ins: one or two primitives per kit piece, tinted like the real thing.
const C = { stone: "#c3b89f", marble: "#efe7da", gold: "#f0b850", bronze: "#b9783f", wood: "#8a5a34", leaf: "#7cb343", glow: "#fff4dc", petal: "#ffb7cf", rock: "#a39d90", bark: "#8d7257", foliage: "#8cc34a", crystal: "#ffc061", glass: "#fff4dc" };
const shape = {
  box: (w, h, d, x = 0, y = h / 2, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z),
  can: (a, b, h, y = h / 2, n = 14) => new THREE.CylinderGeometry(a, b, h, n).translate(0, y, 0),
  ball: (r, x = 0, y = 0, z = 0) => new THREE.IcosahedronGeometry(r, 2).translate(x, y, z),
  gem: (r, y) => new THREE.OctahedronGeometry(r).scale(.6, 1, .6).translate(0, y, 0),
  ring: (r, t, y = 0, flat = true) => { const g = new THREE.TorusGeometry(r, t, 6, 28); if (flat) g.rotateX(Math.PI / 2); return g.translate(0, y, 0); },
  arch: (r, t, y) => new THREE.TorusGeometry(r, t, 6, 18, Math.PI).translate(0, y, 0),
};
const { box, can, ball, gem, ring, arch } = shape;
const STAND_INS = () => ({
  archway: ["stone", box(1.1, 4, 1.1, -2.95), box(1.1, 4, 1.1, 2.95), arch(2.9, .55, 3.8)], vault: ["stone", arch(1.18, .18, 0)],
  keepgate: ["wood", box(3.94, 4.96, .3)], keepgate_metal: ["gold", ring(.62, .08, 2.45, false)],
  moonleaf: ["stone", box(2.76, 5, .8, -1.4)], moonleaf_gold: ["gold", box(2.2, .16, .9, -1.4, 2.6)], moonleaf_glow: ["glow", ball(.2, -.6, 2.6, .4)],
  sluice: ["wood", box(8.16, 5.3, .4)], sluice_metal: ["bronze", box(8.2, .34, .62, 0, 5.1), box(8.2, .34, .62, 0, .3)],
  sunseed: ["stone", can(.6, .95, .9)], sunseed_gold: ["gold", ring(.6, .06, .9)], sunseed_glow: ["crystal", gem(.75, 1.5)],
  brazier: ["stone", can(.85, .5, 1.1)], brazier_gold: ["gold", ring(.84, .05, 1.16)], brazier_glow: ["crystal", ball(.5, 0, 1.05)],
  bud: ["stone", can(.6, .9, .5)], bud_leaf: ["leaf", ring(.5, .12, .55)], bud_glow: ["glow", ball(.26, 0, .84)], bud_petal: ["petal", box(.4, .05, .9, 0, .1, .45)],
  mirror: ["stone", can(.25, .5, .6)], mirror_yoke: ["bronze", ring(.78, .06, 0, false)], mirror_glass: ["glass", can(.6, .6, .08, 0, 24).rotateX(Math.PI / 2)], mirror_rim: ["gold", ring(.64, .07, 0, false)],
  emitter: ["stone", can(.45, .85, 1)], emitter_metal: ["bronze", box(.8, .8, 1, 0, 1.55)], emitter_gold: ["gold", ring(.55, .05, 1.1)], emitter_glow: ["glow", ball(.34, 0, 1.55, -.42)],
  eye: ["gold", ring(.6, .12, 0, false)], eye_glow: ["glow", ball(.36)], plate: ["stone", can(1.18, 1.2, .2, .04, 26)], plate_glow: ["glow", ring(.72, .05, .14)],
  relay: ["gold", ring(.8, .04)], relay_glow: ["crystal", gem(.62, 0)],
  wheel: ["wood", ...Array.from({ length: 8 }, (_, i) => box(1.6, 7.8, .14, 0, 0).rotateX(i * Math.PI / 8))], wheel_metal: ["bronze", new THREE.TorusGeometry(3.7, .12, 6, 28).rotateY(Math.PI / 2)],
  gear: ["bronze", new THREE.TorusGeometry(.8, .16, 5, 14)], lift: ["stone", box(3.36, .34, 3.56, 0, -.17)], lift_metal: ["bronze", box(3.44, .16, 3.64, 0, -.36)],
  sunlift: ["stone", can(1.6, 1.1, .5, -.25, 28)], sunlift_gold: ["gold", ring(1.5, .06, .01)], sunlift_glow: ["glow", ball(.3, 0, -.6)],
  pan: ["stone", can(1.2, .8, .24, -.12, 24)], pan_gold: ["gold", ring(1.18, .05, -.02)], fulcrum: ["stone", box(1.1, .6, 1)], seesaw: ["wood", box(5.9, .2, .5, 0, 0)],
  barge: ["leaf", box(5, .3, 5.6, 0, -.15)], barge_mast: ["wood", can(.06, .1, 2.2, 1.1).translate(0, 0, -2.6)], lilypad: ["leaf", can(1, 1, .06, 0, 24)], lotus: ["petal", new THREE.ConeGeometry(.5, .4, 9, 1, true).rotateX(Math.PI).translate(0, .2, 0)], lotus_glow: ["glow", ball(.12, 0, .2)],
  column: ["marble", can(.42, .5, 4.6), box(1.6, .5, 1.6, 0, 4.9), can(.75, .78, .3)], column_broken: ["marble", can(.44, .5, 2.4), can(.75, .78, .3)], column_fallen: ["marble", can(.45, .45, 1.6, 0).rotateZ(Math.PI / 2).translate(0, .42, 0)],
  post: ["wood", can(.08, .12, 2.7), box(.6, .1, .1, .25, 2.65)], post_metal: ["bronze", box(.4, .06, .4, .52, 2.5)], post_glow: ["glow", ball(.15, .52, 2.28)],
  memory: ["stone", box(.9, 1.5, .3)], memory_glow: ["glow", ring(.22, .04, .95, false).translate(0, 0, .18)], dais: ["stone", can(1.65, 1.7, .4, .2, 28)], dais_glow: ["glow", ring(1.4, .04, .42)],
  bust: ["marble", ball(1.1, 0, 2.8), can(.7, 1.3, 1.8, .9)], bull: ["bronze", ball(.5, 0, .9), box(1.2, .14, .14, 0, 1.3)], stump: ["bark", can(.5, .9, .6)],
  ...Object.fromEntries([0, 1, 2, 3, 4].map(i => ["rock" + i, ["rock", new THREE.DodecahedronGeometry(.9, 1).scale(1.1, .62, .9).rotateY(i).translate(0, .4, 0)]])),
  trunk0: ["bark", can(.2, .5, 6.6, 3)], trunk1: ["bark", can(.25, .6, 8.4, 4)], leafball: ["foliage", new THREE.IcosahedronGeometry(1, 1)], leaffar: ["foliage", new THREE.IcosahedronGeometry(1, 0)],
  tuft: ["foliage", ...[0, 1, 2].map(i => new THREE.ConeGeometry(.05, .4, 3).rotateZ((i - 1) * .4).translate((i - 1) * .1, .2, 0))], reed: ["foliage", new THREE.ConeGeometry(.04, 1.3, 3).translate(0, .65, 0)],
  fern: ["foliage", new THREE.ConeGeometry(.7, .5, 7, 1, true).rotateX(Math.PI).translate(0, .25, 0)], bell: ["petal", can(.02, .02, .7), ball(.09, 0, .7)], bell_glow: ["glow", ball(.05, 0, .64)], mushroom: ["petal", can(.05, .05, .24), new THREE.ConeGeometry(.2, .16, 10).translate(0, .3, 0)],
  ivy: ["foliage", box(.16, 1, .03, 0, -.5)],
});
const GIANT = () => ({
  guardian: ["marble", "", [0, 0, 0], ball(6, 0, 6, 0)], guardian_gold: ["gold", "guardian", [0, 0, 0], ring(1.95, .17, 7.4, false).translate(0, 0, 5.3)], guardian_heart: ["glow", "guardian", [0, 7.4, 5], ball(1.1)],
  ...Object.fromEntries([["L", -1], ["R", 1]].flatMap(([k, s]) => [
    ["guardian_leg" + k, ["marble", "guardian", [0, 0, 0], ball(3, s * 5.1, 1, 3.6)]], ["guardian_arm" + k, ["marble", "guardian", [0, 0, 0], ball(2.2, s * 6.8, 10.6, .4), ball(1.8, s * 9.2, 7.2, 3.6), ball(1.6, s * 8.4, 5, 7.6)]],
    ["guardian_cuff" + k, ["gold", "guardian", [0, 0, 0], ring(1.6, .2, 0, false).translate(s * 7.6, 4.7, 8.6)]], ["guardian_hand" + k, ["marble", "guardian", [s * 6.2, 4, 10.6], box(3.4, .9, 3.6, 0, 0, .4)]],
    ["guardian_eye" + k, ["glow", "guardian_head", [s * 1.5, 15.7, 3.2], ball(.56)]], ["guardian_lid" + k, ["marble", "guardian_head", [s * 1.5, 15.7, 2.95], new THREE.SphereGeometry(.8, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)]],
  ])),
  guardian_head: ["marble", "guardian", [0, 13.2, 0], ball(3.2, 0, 2.7, .3)], guardian_crown: ["gold", "guardian_head", [0, 13.2, 0], ring(3.3, .16, 4.1)], guardian_smile: ["petal", "guardian_head", [0, 13.2, 0], box(1.4, .12, .2, 0, .8, 3.3)], guardian_halo: ["gold", "guardian", [0, 16.4, -3.3], ring(5.6, .3, 0, false)],
});

function solid(name, parent, pivot, kind, geometries) {
  const pos = [], nor = [], col = [], index = [], c = new THREE.Color(C[kind]).getRGB(new THREE.Color(), THREE.SRGBColorSpace);
  for (const g of geometries) {
    const base = pos.length / 3, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
    if (g.index) for (const i of g.index.array) index.push(base + i); else for (let i = 0; i < p.count; i++) index.push(base + i);
    g.dispose();
  }
  return { name, parent, pivot, kind, pos: Float32Array.from(pos), nor: Float32Array.from(nor), col: Float32Array.from(col), index: Uint32Array.from(index) };
}
let spare = null;
/** The Blender kit when it has loaded, the stand-ins otherwise. */
export function kit() {
  if (pack.kit) return pack.kit;
  if (spare) return spare;
  spare = {};
  for (const [name, [kind, ...g]] of Object.entries(STAND_INS())) spare[name] = solid(name, null, [0, 0, 0], kind, g);
  for (const [name, [kind, parent, pivot, ...g]] of Object.entries(GIANT())) spare[name] = solid(name, parent || null, pivot, kind, g);
  return spare;
}
export const tips = () => pack.ready ? pack.tips : { trunk0: [[0, 6, 0], [1.4, 5.4, 0], [-1.2, 5.6, .8], [.2, 5.4, -1.4]], trunk1: [[0, 7.8, 0], [1.6, 7, .4], [-1.6, 7.2, 0], [0, 7, -1.5]] };

let plain = null;
/** How bright each scanned surface is, for its stand-in. */
const GREY = [.29, .14, .28, .23, .04];
/** Array textures: the scanned surfaces, or soft noise in the same layout. */
export function surfaces() {
  if (pack.diff) return { diff: pack.diff, normal: pack.normal };
  if (plain) return plain;
  const size = 64, count = LAYERS.length, a = new Uint8Array(size * size * count * 4), b = new Uint8Array(a.length);
  const dice = n => ((Math.imul(n ^ n >> 7, 1103515245) >>> 16) & 255) / 255, ease = t => t * t * (3 - 2 * t);
  // Patches that wrap at the edges, as uneven as the scans, so moss grows in patches too.
  const patch = (x, y, l, cells) => {
    const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v), at = (p, q) => dice(l * 977 + (q % cells) * 131 + (p % cells) * 7 + cells);
    const s = ease(u - i), t = ease(v - j);
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  for (let i = 0; i < size * size * count; i++) {
    const l = Math.floor(i / size / size), x = i % size, y = Math.floor(i / size) % size;
    const wave = .45 + .75 * patch(x, y, l, 6) + .25 * patch(x, y, l, 16) + .1 * dice(i), k = 255 * (GREY[l] * wave) ** (1 / 2.2);
    a.set([k, k, k, 255], i * 4); b.set([128, 128, 215, 255], i * 4);
  }
  return plain = { diff: arrayTexture(a, size, count, true), normal: arrayTexture(b, size, count, false) };
}
/** Mean colour of each layer, so tints in the kit are the colours you see. */
export const means = () => pack.ready ? [[.381, .279, .144], [.156, .141, .095], [.296, .27, .181], [.309, .231, .1], [.05, .038, .03]] : GREY.map(g => [g, g, g]);
