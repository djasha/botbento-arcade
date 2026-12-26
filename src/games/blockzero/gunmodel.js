// Assembles one weapon with its attachments and camo. The first-person view, the
// Gunsmith preview and the exported model all use this builder.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { finishMaps } from "./finishes.js";
import { CAMOS } from "./awards.js";
import { ARMS, armOf, isPistol } from "./arms.js";
import { patchMaterial, lightRig } from "./world.js";
import { launcherModel, launcherExtra } from "./ordnance.js";

// Wave 20A — shared procedural micro-metal normal+roughness breakup textures.
// Generated once, cached at module scope, never disposed by individual guns.
let _microNormal = null, _microRough = null;
function microMetalTextures() {
  if (_microNormal) return { normal: _microNormal, rough: _microRough };
  const S = 256, nData = new Uint8Array(S * S * 4), rData = new Uint8Array(S * S * 4);
  // Seeded PRNG for deterministic output.
  let seed = 48271;
  const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // Pre-compute two octaves of tileable value noise for grain and scratches.
  const grid = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = rng(); return g; };
  const g16 = grid(16), g64 = grid(64);
  const sample = (g, n, x, y) => {
    const fx = ((x % n) + n) % n, fy = ((y % n) + n) % n;
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const nx = (ix + 1) % n, ny = (iy + 1) % n;
    return (g[iy * n + ix] * (1 - tx) + g[iy * n + nx] * tx) * (1 - ty) +
           (g[ny * n + ix] * (1 - tx) + g[ny * n + nx] * tx) * ty;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    // Anisotropic brushed steel grain (stretch along X).
    const grain = sample(g64, 64, x * .25, y * 1.0) * .6 + sample(g16, 16, x * .12, y * .5) * .4;
    // Fine scratches (high-frequency diagonal lines).
    const scratch = sample(g64, 64, (x + y) * .7, (y - x) * .3) * .5 + sample(g16, 16, x * .3 + y * .15, y * .4 - x * .1) * .5;
    // Pitted patina spots.
    const pit = sample(g16, 16, x * .5, y * .5);
    // Normal map: perturb in tangent space. 128 = flat (0), deviations around it.
    const dx = (sample(g64, 64, x * .25 + 1, y * 1.0) - grain) * 80 + (scratch - .5) * 30;
    const dy = (sample(g64, 64, x * .25, y * 1.0 + 1) - grain) * 40 + (pit - .5) * 20;
    nData[i] = Math.max(0, Math.min(255, 128 + dx));
    nData[i + 1] = Math.max(0, Math.min(255, 128 + dy));
    nData[i + 2] = 255; // Z always up.
    nData[i + 3] = 255;
    // Roughness map: brushed areas smoother, pits rougher.
    const r = .38 + grain * .22 - scratch * .08 + pit * .15;
    const rv = Math.max(0, Math.min(255, r * 255));
    rData[i] = rv; rData[i + 1] = rv; rData[i + 2] = rv; rData[i + 3] = 255;
  }
  _microNormal = new THREE.DataTexture(nData, S, S, THREE.RGBAFormat);
  _microNormal.wrapS = _microNormal.wrapT = THREE.RepeatWrapping;
  _microRough = new THREE.DataTexture(rData, S, S, THREE.RGBAFormat);
  _microRough.wrapS = _microRough.wrapT = THREE.RepeatWrapping;
  // The grain is finer than a pixel at arm's length. Without mips it crawls.
  for (const t of [_microNormal, _microRough]) {
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  }
  return { normal: _microNormal, rough: _microRough };
}
export { _microNormal, _microRough };

// Eye point of each optic above its mount, and where the lens sits.
const GLASS = { acog:{eye:[0,.04,.05],lens:[0,.04,-.046],size:[.038,.038],round:1}, holo: { eye: [0, .036, -.016], lens: [0, .036, -.022], size: [.040, .036], round: 0 }, reflex: { eye: [0, .040, .046], lens: [0, .040, -.044], size: [.044, .044], round: 1 }, scope: { eye: [0, .0365, .08] } };
/** Box version of a gun with the same parts and pivots, for offline play. */
function blockParts(id) {
  const root = new THREE.Group(), arm = armOf(id), dark = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: .5, metalness: .5 }), coat = new THREE.MeshStandardMaterial({ color: arm.coat, roughness: .55 });
  for (const [part, boxes] of Object.entries(arm.blocks)) {
    const node = new THREE.Group(); node.name = part; node.position.fromArray(arm.pivot[part] ?? [0, 0, 0]); root.add(node);
    boxes.forEach(([x, y, z, w, h, d], i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), part === "body" && i !== 2 ? coat : dark); m.position.set(x, y, z); node.add(m); });
  }
  return root;
}

// Kestrel-77 and Pulse-99 ----------------------------------------------------
// Both are modelled here, like the launcher, so they need no download and look
// the same offline. `grips` borrows the solved hands of a gun with the same
// pistol grip, handguard and magazine position; the shapes below keep to it.
const craft = { flash: 1, blocks: null, pivot: {}, built: true, hold: "rifle", action: "auto" };
Object.assign(ARMS, {
  kestrel77: { ...craft, grips: "heron", hip: [.122, -.186, -.33], kick: [.05, .062, .35], coat: 0xa9b7bf, flash: 1.15, sockets: { muzzle: [0, .082, -.8], optic: [0, .1165, -.077], iron: [0, .146, -.02], under: [0, .0405, -.356], eject: [.026, .085, -.137], laser: [.027, .07, -.356], left: [0, .042, -.356], mag: [0, -.073, -.149], grip: [0, -.025, .007] } },
  pulse99: { ...craft, grips: "osprey", hip: [.13, -.196, -.325], kick: [.022, .022, .3], coat: 0x46505a, flash: 1.25, sockets: { muzzle: [0, .082, -.7], optic: [0, .1355, -.077], iron: [0, .162, -.01], under: [0, .0362, -.342], eject: [.03, .085, -.134], laser: [.034, .062, -.405], left: [0, .036, -.342], mag: [0, -.101, -.138], grip: [0, -.025, .007] } },
});
// Only `coat` takes the finish. The lit parts keep their own light under every one.
const LOOK = {
  dark: { color: 0x1c2025, roughness: .55, metalness: .4 }, steel: { color: 0x59626b, roughness: .32, metalness: .88 }, bore: { color: 0x07080a, roughness: .9, metalness: .2 },
  cyan: { color: 0x06323a, roughness: .4, metalness: 0, emissive: 0x19dcff, emissiveIntensity: 1.7 }, amber: { color: 0x3a1c04, roughness: .4, metalness: 0, emissive: 0xff8a1c, emissiveIntensity: 1.9 },
  tritium: { color: 0x2dff6e, roughness: .3, metalness: 0, emissive: 0x2dff6e, emissiveIntensity: 2.8 },
};
const TAU = Math.PI * 2, SIDES = [-1, 1];
/** Collects shapes by material. Profiles are [z, y] seen from the side, or [x, y] seen from the front. */
function bench(low) {
  const bins = new Map(), nodes = [], sides = n => low ? Math.max(6, Math.round(n * .4)) : n;
  // Loose triangles with box-projected UVs, at the scale the streamed guns use.
  function add(look, geometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry; if (g !== geometry) geometry.dispose();
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const top = Math.abs(n.getY(i)) > .7;
      uv[i * 2] = (top ? p.getZ(i) : p.getZ(i) + p.getX(i) * n.getZ(i)) * 3.8; uv[i * 2 + 1] = (top ? .5 + p.getX(i) : .5 - p.getY(i)) * 3.8;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.clearGroups();
    if (!bins.has(look)) bins.set(look, []); bins.get(look).push(g);
  }
  function extrude(points, depth, bevel, hole) {
    const shape = new THREE.Shape(points.map(p => new THREE.Vector2(...p))), b = low ? 0 : bevel;
    if (hole) shape.holes.push(new THREE.Path(hole.map(p => new THREE.Vector2(...p))));
    return new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, b);
  }
  return {
    low, nodes,
    box: (look, x, y, z, w, h, d, tilt = 0) => add(look, new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z)),
    /** Side profile with a thickness across the gun. */
    plate: (look, points, w, { x = 0, hole, bevel = .0014 } = {}) => add(look, extrude(points, w, bevel, hole).translate(0, 0, -w / 2).rotateY(-Math.PI / 2).translate(x, 0, 0)),
    /** Front profile drawn out from z0 back to z1. */
    prism: (look, points, z0, z1, bevel = .0014) => add(look, extrude(points, z1 - z0, bevel).translate(0, 0, z0)),
    /** Turned part along the barrel. profile: [radius, distance forward]. */
    lathe: (look, y, z, profile, n = 24) => add(look, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), sides(n)).rotateX(-Math.PI / 2).translate(0, y, z)),
    ring: (look, y, z, r, thick, n = 24) => add(look, new THREE.TorusGeometry(r, thick, low ? 3 : 6, sides(n)).translate(0, y, z)),
    /** Round lamp on the centre line. Its smooth normals give the hot core somewhere to sit. */
    bead: (look, y, z, r) => add(look, new THREE.SphereGeometry(r, low ? 5 : 10, low ? 4 : 8).translate(0, y, z)),
    /** Disc or pin across the gun. */
    pin: (look, x, y, z, r, w, n = 12) => add(look, new THREE.CylinderGeometry(r, r, w, sides(n)).rotateZ(Math.PI / 2).translate(x, y, z)),
    arc: (look, x, y, z, r, thick, from, sweep) => add(look, new THREE.TorusGeometry(r, thick, 5, sides(24), sweep).rotateZ(from).rotateY(Math.PI / 2).translate(x, y, z)),
    /** Closes the shapes so far into one moving part. */
    part(name, pivot = [0, 0, 0]) { nodes.push({ name, pivot, bins: new Map(bins) }); bins.clear(); },
  };
}
/** Rail teeth, and the pistol grip with its trigger that both guns share. */
function rail(f, y, z0, z1) {
  f.box("dark", 0, y - .0065, (z0 + z1) / 2, .021, .007, z1 - z0); if (f.low) return f.box("dark", 0, y - .0015, (z0 + z1) / 2, .0205, .003, z1 - z0);
  for (let z = z0 + .005; z < z1 - .002; z += .0105) f.box("dark", 0, y - .0018, z, .0205, .0036, .0056);
}
function handle(f) {
  f.box("dark", 0, .029, -.012, .030, .020, .074);
  f.box("dark", 0, -.024, .012, .030, .098, .042, -.16); f.box("dark", 0, -.072, .020, .034, .008, .048, -.16);
  if (!f.low) for (let i = 0; i < 6; i++) f.box("dark", 0, .010 - i * .013, .006 + i * .0021, .0325, .004, .040, -.16);
  f.box("steel", 0, .019, -.030, .006, .024, .007, .22); f.box("dark", 0, -.002, -.036, .012, .004, .052); f.box("dark", 0, .014, -.062, .012, .034, .004);
}
const MODELS = {
  kestrel77(f) {
    const Y = .082, tube = [[-.0125, .0405], [.0125, .0405], [.0218, .051], [.0218, .092], [.012, .1075], [-.012, .1075], [-.0218, .092], [-.0218, .051]];
    // Receiver with a raked nose, magazine well and side panels.
    f.plate("coat", [[.064, .044], [.064, .088], [.044, .1075], [-.158, .1075], [-.19, .098], [-.19, .05], [-.176, .04], [-.098, .04], [-.086, .034], [.05, .034]], .042);
    f.plate("dark", [[-.098, .044], [-.098, .02], [-.172, .013], [-.181, .044]], .036); handle(f); rail(f, .1165, -.455, .045);
    for (const s of SIDES) {
      f.plate("dark", [[.034, .054], [.044, .072], [-.058, .072], [-.08, .054]], .0024, { x: s * .0214, bevel: .0008 });
      f.plate("cyan", [[.0275, .0615], [.029, .0645], [-.0605, .0645], [-.0635, .0615]], .0012, { x: s * .0229, bevel: 0 });
      for (const [z, y] of [[.05, .05], [-.088, .046], [-.172, .092]]) f.pin("steel", s * .0212, y, z, .0034, .0018);
    }
    f.box("bore", .0212, .085, -.137, .0016, .015, .06); f.pin("steel", -.0225, .044, .02, .005, .004); f.box("steel", -.0245, .047, .013, .003, .004, .018, -.4);
    // Handguard: angled vents over a thin accent along the rail.
    f.prism("coat", tube, -.455, -.186); f.prism("dark", tube.map(([x, y]) => [x * 1.04, .074 + (y - .074) * 1.03]), -.466, -.455, .001);
    for (const s of SIDES) {
      for (let i = 0; i < 7; i++) { const z = -.44 + i * .034; f.plate("bore", [[z, .055], [z + .015, .055], [z + .024, .073], [z + .009, .073]], .0012, { x: s * .0217, bevel: 0 }); }
      f.box("cyan", s * .022, .0835, -.322, .0012, .0022, .236);
    }
    f.box("dark", 0, .0385, -.436, .015, .008, .02);
    // Free-floating barrel in an open cage.
    f.lathe("steel", Y, -.45, [[.0112, 0], [.0112, .2], [.0094, .212], [.0094, .316], [.0128, .32], [.0128, .344], [.011, .35], [.0048, .35], [.0048, .34]]); f.lathe("bore", Y, -.79, [[.0049, 0], [0, .001]]);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6, c = Math.cos(a), d = Math.sin(a), w = .0088, r = .0172, h = .0028; f.prism("coat", [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [c * x * .5 - d * (r + y * .5), Y + d * x * .5 + c * (r + y * .5)]), -.655, -.462, .0005); }
    for (const z of [-.51, -.558, -.606]) f.ring("dark", Y, z, .0168, .0019);
    f.lathe("dark", Y, -.648, [[.0112, 0], [.0192, 0], [.0192, .013], [.0165, .019], [.0112, .019]]); f.ring("cyan", Y, -.6685, .0137, .0011);
    // Skeleton stock, damper and raised cheek rest.
    f.plate("coat", [[.056, .092], [.12, .0965], [.33, .0965], [.33, -.024], [.306, -.028], [.246, .006], [.15, .03], [.056, .04]], .03, { hole: [[.15, .046], [.166, .078], [.298, .078], [.298, .01], [.252, .022]] });
    f.box("steel", 0, .058, .225, .009, .009, .15, .08); f.plate("dark", [[.33, .101], [.343, .098], [.343, -.03], [.33, -.032]], .036);
    f.plate("dark", [[.138, .1025], [.15, .118], [.286, .118], [.298, .1025]], .034, { bevel: .003 }); for (const z of [.18, .258]) f.box("steel", 0, .099, z, .012, .01, .012);
    f.part("body");
    f.box("steel", .0222, 0, -.027, .0018, .011, .05); f.box("dark", .03, 0, 0, .017, .008, .01); f.part("bolt", [0, .085, -.11]);
    // Slim box magazine with a lit round window.
    f.plate("dark", [[-.034, 0], [.034, 0], [.031, -.106], [-.039, -.102]], .026); f.plate("coat", [[-.042, -.1], [.034, -.104], [.034, -.115], [-.043, -.111]], .03);
    f.plate("cyan", [[-.012, -.034], [-.008, -.034], [-.0115, -.09], [-.0155, -.09]], .0268, { bevel: 0 }); for (const z of [.008, .021]) f.plate("steel", [[z, -.034], [z + .004, -.034], [z + .002, -.09], [z - .002, -.09]], .0274, { bevel: 0 });
    f.part("mag", [0, .042, -.137]);
    f.box("dark", 0, .1195, -.02, .024, .006, .014); f.box("dark", 0, .13, -.02, .006, .018, .006); f.ring("steel", .146, -.02, .007, .0014);
    f.box("dark", 0, .1195, -.44, .018, .006, .014); for (const s of SIDES) f.box("dark", s * .0075, .135, -.44, .0024, .029, .01); f.box("steel", 0, .1335, -.44, .0021, .025, .003); f.bead("tritium", .1458, -.4395, .0015);
    f.part("irons");
  },
  pulse99(f) {
    const Y = .082, guard = [[-.0135, .0362], [.0135, .0362], [.0226, .046], [.0226, .089], [-.0226, .089], [-.0226, .046]];
    // Broad receiver, feed cover and the well the drum locks into.
    f.plate("coat", [[.07, .04], [.07, .098], [.052, .1165], [-.196, .1165], [-.24, .102], [-.24, .046], [-.206, .034], [-.19, .03], [.054, .03]], .05);
    f.plate("coat", [[.034, .115], [.024, .1275], [-.182, .1275], [-.202, .115]], .04); f.plate("dark", [[-.084, .036], [-.084, .016], [-.192, .016], [-.192, .036]], .046); handle(f); rail(f, .1355, -.184, .028);
    for (const s of SIDES) {
      f.plate("dark", [[.046, .048], [.056, .07], [-.05, .07], [-.068, .048]], .0026, { x: s * .0254, bevel: .0008 });
      for (let i = 0; i < 4; i++) { const z = .012 - i * .016; f.plate("cyan", [[z, .054], [z + .006, .054], [z + .01, .064], [z + .004, .064]], .0012, { x: s * .0271, bevel: 0 }); }
      for (const [z, y] of [[.058, .046], [.056, .09], [-.226, .094], [-.226, .054]]) f.pin("steel", s * .0252, y, z, .0042, .002);
    }
    f.box("bore", .0252, .088, -.134, .0016, .017, .068); f.pin("steel", 0, .1205, -.194, .0045, .046); f.pin("steel", -.0265, .042, .02, .005, .004); f.box("steel", -.0285, .045, .013, .003, .004, .018, -.4);
    // Handguard with amber heat slots, between two full-length side rails.
    f.prism("coat", guard, -.425, -.236); f.prism("dark", guard.map(([x, y]) => [x * 1.04, .062 + (y - .062) * 1.03]), -.437, -.425, .001);
    for (const s of SIDES) {
      f.plate("coat", [[-.232, .091], [-.232, .109], [-.6, .109], [-.624, .1], [-.624, .091]], .0105, { x: s * .0252 });
      for (let i = 0; i < 6; i++) { const z = -.413 + i * .029; f.plate("bore", [[z - .003, .063], [z + .013, .063], [z + .019, .082], [z + .003, .082]], .001, { x: s * .0226, bevel: 0 }); f.plate("amber", [[z, .0655], [z + .009, .0655], [z + .0132, .0795], [z + .0042, .0795]], .0014, { x: s * .0228, bevel: 0 }); }
      f.box("cyan", s * .0308, .1, -.42, .0012, .0022, .33);
    }
    for (let i = 0; i < 8; i++) f.box("dark", 0, .1045, -.262 - i * .048, .042, .005, .012);
    // Heavy barrel: cooling fins over a glowing sleeve, then the brake.
    f.lathe("steel", Y, -.236, [[.0135, 0], [.0135, .39], [.0205, .397], [.0205, .455], [.018, .464], [.0078, .464], [.0078, .45]]); f.lathe("bore", Y, -.688, [[.0079, 0], [0, .001]]);
    f.lathe("amber", Y, -.438, [[.0135, 0], [.0152, .001], [.0152, .165], [.0135, .166]]);
    for (let i = 0; i < 12; i++) f.lathe("dark", Y, -.44 - i * .0145, [[.013, 0], [.0212, 0], [.0212, .006], [.013, .006]], 20);
    for (const s of SIDES) for (let i = 0; i < 3; i++) f.box("bore", s * .0196, Y, -.644 - i * .015, .003, .019, .007);
    // Bipod, folded forward under the barrel.
    f.box("steel", 0, .046, -.446, .034, .018, .018); for (const s of SIDES) { f.box("dark", s * .0125, .0445, -.53, .0075, .0085, .165); f.box("steel", s * .0125, .0425, -.617, .0095, .013, .012); }
    // Buffer and a deep, hollow stock.
    f.box("dark", 0, .078, .098, .032, .034, .07); f.plate("coat", [[.112, .1], [.128, .108], [.326, .108], [.326, -.03], [.3, -.03], [.256, .032], [.112, .05]], .036, { hole: [[.168, .06], [.168, .084], [.292, .084], [.292, .022], [.27, .05]] });
    f.box("steel", 0, .072, .23, .01, .01, .13); f.plate("dark", [[.326, .112], [.342, .107], [.342, -.036], [.326, -.038]], .042); f.plate("dark", [[.14, .1065], [.148, .114], [.296, .114], [.306, .1065]], .038, { bevel: .003 });
    f.part("body");
    f.box("steel", .0264, .003, -.027, .0018, .012, .056); f.box("dark", .036, .003, 0, .02, .01, .012); f.part("bolt", [0, .085, -.107]);
    // Drum: faceted shell, side plates and a round counter. The tab is what the hand takes.
    f.pin("dark", 0, -.066, 0, .052, .078, 14); f.pin("coat", 0, -.066, 0, .046, .086, 14); f.pin("dark", 0, -.066, 0, .0275, .0885, 14); f.pin("steel", 0, -.066, 0, .009, .0915, 6);
    f.box("dark", 0, -.012, 0, .042, .034, .084); f.plate("dark", [[-.034, -.108], [.034, -.108], [.028, -.143], [-.034, -.143]], .026);
    for (const s of SIDES) { f.arc("cyan", s * .0432, -.066, 0, .037, .0015, .5, 4.1); if (!f.low) for (let i = 0; i < 6; i++) { const a = i * TAU / 6; f.pin("steel", s * .0444, -.066 + Math.sin(a) * .0195, Math.cos(a) * .0195, .0028, .0014, 8); } }
    f.part("mag", [0, .042, -.134]);
    f.box("dark", 0, .1385, -.01, .026, .006, .014); f.box("dark", 0, .1475, -.01, .006, .016, .006); f.ring("steel", .162, -.01, .007, .0014);
    f.box("dark", 0, .1115, -.59, .058, .006, .016); for (const s of SIDES) f.box("dark", s * .0085, .139, -.59, .0028, .053, .01); f.box("steel", 0, .1375, -.59, .0024, .047, .003); f.bead("tritium", .1618, -.5895, .0017);
    f.part("irons");
  },
};
const finished = new Map();
/** The gun in the space every gun uses: firing hand at the origin, muzzle toward -z. Shared, so clone it. */
function craftedModel(id) {
  if (finished.has(id)) return finished.get(id);
  const f = bench(false), root = new THREE.Group(), mats = {}; root.name = id; MODELS[id](f);
  for (const { name, pivot, bins } of f.nodes) {
    const node = new THREE.Group(); node.name = name; node.position.fromArray(pivot); root.add(node);
    for (const [look, list] of bins) {
      const m = mats[look] ??= new THREE.MeshStandardMaterial(LOOK[look] ?? { color: ARMS[id].coat, roughness: .42, metalness: .45 }); m.userData.bare = look !== "coat";
      const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.name = name + "_" + look; list.forEach(g => g.dispose()); node.add(mesh);
    }
  }
  finished.set(id, root); return root;
}
/**
 * One light mesh with vertex colours for the operators' shared batch, in the vertex layout of `like`.
 * Returns undefined for a gun that is not modelled here, as carriedLauncher covers the GL-40.
 */
export function carriedGun(id, like) {
  if (!MODELS[id]) return;
  const f = bench(true), all = [], c = new THREE.Color(), base = new THREE.Matrix4(); MODELS[id](f);
  for (const { pivot, bins } of f.nodes) for (const [look, list] of bins) for (const g of list) {
    const n = g.attributes.position.count, rgb = new Float32Array(n * 3); c.set(LOOK[look]?.emissive ?? LOOK[look]?.color ?? ARMS[id].coat);
    for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
    all.push(g.translate(...pivot).setAttribute("color", new THREE.BufferAttribute(rgb, 3)).deleteAttribute("uv"));
  }
  const joined = mergeGeometries(all), g = mergeVertices(joined, 1e-5); all.forEach(g => g.dispose()); joined.dispose(); if (!like) return { g, base };
  const out = new THREE.BufferGeometry().setIndex(g.index), n = g.attributes.position.count;
  for (const [name, { array, itemSize, normalized }] of Object.entries(like.attributes)) {
    // Quantized positions hold less than a metre. The gun does too.
    const src = g.attributes[name], to = new THREE.BufferAttribute(new array.constructor(n * itemSize), itemSize, normalized), grow = name === "position" && !normalized && !(array instanceof Float32Array) ? 1e4 : 1; if (grow > 1) base.makeScale(1 / grow, 1 / grow, 1 / grow);
    for (let i = 0; i < n; i++) for (let k = 0; k < itemSize; k++) to.setComponent(i, k, src && k < src.itemSize ? src.getComponent(i, k) * grow : name === "color" ? 1 : 0);
    out.setAttribute(name, to);
  }
  return { g: out, base };
}

// Pillar 11. A lamp is white-hot where it faces the eye and keeps its dye at the edge.
const WHITE_HOT = "vec3(1.,.97,.90)";

const reticle = /* glsl */`
  uniform float uKind,uOn;varying vec3 vEye;varying vec2 vPos;
  void main(){float r=length(vPos),edge=uKind>.5?1.-smoothstep(.96,1.,r):1.-smoothstep(.97,1.,max(abs(vPos.x),abs(vPos.y)));if(edge<=0.)discard;
    vec2 a=vEye.xy/-vEye.z*57.29578;float d=length(a),w=max(fwidth(d),.012);
    float size=uKind>.5?.17:.13,dot0=1.-smoothstep(size-w,size+w,d),halo=exp(-d*d*9.)*.62;
    // The core never shrinks below the pixel it needs, so the dot stays white at a distance.
    float heart=max(size*.56,w*.75),hotCore=1.-smoothstep(heart-w*.6,heart+w*.6,d);
    // Four arcs, broken on the diagonals, with a tick on each cardinal point.
    float gap=smoothstep(.10,.10+w*1.5,abs(abs(a.x)-abs(a.y))*.7071);
    float ring=uKind>.5?0.:(1.-smoothstep(.018,w*1.1+.026,abs(d-1.12)))*gap;
    float ticks=uKind>.5?(1.-smoothstep(0.,w+.03,abs(a.x)))*step(a.y,-.35)*step(-1.5,a.y):0.;
    float cross0=uKind>.5?0.:(1.-smoothstep(.012,w*.9+.018,min(abs(a.x),abs(a.y))))*smoothstep(1.17,1.17+w,d)*(1.-smoothstep(1.50,1.50+w,d));
    float bloom=exp(-d*d*2.4)*.17+(uKind>.5?0.:exp(-pow(abs(d-1.12)*5.5,2.))*.22);
    vec3 c=vec3(1.,.030,.018)*(dot0*7.+ring*4.8+ticks*3.2+cross0*4.2+halo+bloom);
    c=mix(c,${WHITE_HOT}*11.,hotCore)*uOn;
    // Coated glass: emerald towards the middle of the grazing band, cyan at the very rim.
    float fresnel=pow(clamp(1.-sqrt(max(0.,1.-min(r*r,1.))),0.,1.),2.),slant=pow(1.-clamp(-normalize(vEye).z,0.,1.),2.);
    vec3 glass=mix(vec3(.006,.026,.021),mix(vec3(.018,.115,.066),vec3(.020,.105,.135),fresnel),clamp(fresnel*.8+slant,0.,1.));
    float vignette=smoothstep(.7,1.,r)*.12;
    gl_FragColor=vec4(c+glass+vec3(.004),clamp(max(c.r,c.g),0.,1.)*edge+(.12+vignette+fresnel*.08)*edge);}`;

/** Emerald tritium: vivid #2dff6e at the edge of the bead, incandescent where it faces the eye. */
function tritium() {
  const m = new THREE.MeshStandardMaterial({ ...LOOK.tritium, toneMapped: false });
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      { float face=saturate(dot(normal,normalize(vViewPosition))),hotCore=smoothstep(.80,.95,face);
        diffuseColor.rgb*=.35;
        totalEmissiveRadiance=mix(totalEmissiveRadiance*(.38+.72*face),${WHITE_HOT}*emissive.g*2.1,hotCore); }`);
  };
  m.customProgramCacheKey = () => "bz:tritium-core";
  return m;
}

// Pillars 3, 4 and 9 on a lit weapon. Everything below is arithmetic on what the
// material already has: no uniform, sampler or draw is added.
// The studio's lamps and a match's sun are both light 0, and the sky is always up.
// `gate` is how much of the rim this material takes.
export const steelRim = (strength, gate = "1.") => /* glsl */`
  { vec3 V=normalize(vViewPosition), sky=viewMatrix[1].xyz;
    float graze=1.-saturate(dot(normal,V)), toLight=dot(normal,sky);
    vec3 tint=vec3(.52,.66,.84); float power=.4;
    #if NUM_DIR_LIGHTS > 0
      toLight=max(toLight,dot(normal,directionalLights[0].direction)*.85);
      vec3 key=directionalLights[0].color; float most=max(key.r,max(key.g,key.b));
      tint=mix(tint,key/max(.001,most),.3);
      // Out of the sun only the sky is left to draw the edge.
      power=.4+.6*min(1.,most*.6);
    #endif
    // Edges and rounds take the whole rim. Broad flats seen along their length take a tenth,
    // or a sighted receiver would turn into one pale sheet.
    // It fills early: a derivative is constant across a triangle, and a slow ramp would show each one.
    float turn=smoothstep(.0006,.006,length(fwidth(nonPerturbedNormal)));
    float rim=power*pow(graze,4.2)*(.10+.90*turn)*smoothstep(-.12,.62,toLight);
    vec3 dye=.42+.58*sqrt(saturate(diffuseColor.rgb));
    // What is already bright has no room for more, so it gives way before it clips.
    float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
    outgoingLight+=tint*dye*rim*${strength.toFixed(3)}*(${gate})/(1.+1.6*peak); }`;
/** Darkens what faces the ground and the walls of anything sunk into the surface. `up` is the model's own up, in view space. */
export const creviceShade = (up, depth = 1) => /* glsl */`
  { float under=smoothstep(.12,.95,-dot(nonPerturbedNormal,${up}));
    float sunk=smoothstep(.02,.30,1.-dot(normal,nonPerturbedNormal))*smoothstep(.35,-.35,dot(normal-nonPerturbedNormal,${up}));
    float hollow=(1.-${(.56 * depth).toFixed(3)}*under)*(1.-${(.34 * depth).toFixed(3)}*sunk);
    #ifdef USE_AOMAP
      hollow*=mix(1.,ambientOcclusion,.35);
    #endif
    reflectedLight.indirectDiffuse*=hollow; reflectedLight.indirectSpecular*=mix(1.,hollow,.85);
    reflectedLight.directDiffuse*=mix(1.,hollow,.55); reflectedLight.directSpecular*=mix(1.,hollow,.5); }`;

// Coordinates are in the assembled gun's rest pose, including the glTF
// quantization transform. Sliding parts keep their paint when they move.
const finishPars = /* glsl */`
  uniform vec4 uCamo;
  uniform float uGild;
  #ifdef MICRO_METAL
    uniform sampler2D uMicroNormal, uMicroRough;
    uniform float uSheen; // 1 under the Gunsmith's studio lights, 0 in a match
  #endif
  float coat;
  #ifdef TACTILE
    varying vec3 vCrown; // the gun's own up, in view space
    float polymer;       // 1 on grips and furniture, 0 on bare steel
    #ifdef MICRO_METAL
      float microTone;   // the brushed grain, read once for colour and roughness
    #else
      varying vec3 vGrain; // metres along the part, for guns that carry no texture
      float speck(vec2 p){ vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f);
        vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1.,0.),vec2(127.1,311.7)),dot(i+vec2(0.,1.),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.5453);
        return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5; }
    #endif
  #endif
  #ifdef PATTERN
    uniform sampler2D uSkins, uSurface;
    uniform float uScale, uFlight;
    varying vec3 vGun, vFlank;
    vec3 finishPBR;
    #ifdef NEON
      uniform sampler2D uNeon;
      uniform float uNeonPower;
      vec3 neon;
    #endif
  #endif`;
const finishMap = /* glsl */`
  vec4 basePaint = texture2D(map,vMapUv);
  coat = clamp(basePaint.a*2.-1.,0.,1.)*uCamo.a;
  float shade = clamp(dot(basePaint.rgb,vec3(.3,.6,.1))*1.8+.47,.48,1.18);
  vec3 ink = uCamo.rgb;
  #ifdef PATTERN
    vec3 p = vGun*uScale, n = abs(normalize(vFlank));
    float top = smoothstep(.28,.84,n.y);
    vec2 flank=vec2(p.z+p.x*n.z,.5-p.y), crown=vec2(p.z,.5+p.x);
    ink=mix(texture2D(uSkins,flank).rgb,texture2D(uSkins,crown).rgb,top);
    finishPBR=mix(texture2D(uSurface,flank).rgb,texture2D(uSurface,crown).rgb,top);
    float grazing = 1.-abs(dot(normalize(vViewPosition),normalize(vNormal)));
    ink = mix(ink,ink.brg,uFlight*smoothstep(.22,.95,grazing)*.83);
    float wear=smoothstep(.08,.38,length(fwidth(normalize(vFlank))))*.33+pow(grazing,5.)*.09;
    ink=mix(ink,vec3(.68,.65,.59),wear*(1.-.7*uGild));
    finishPBR.b=mix(finishPBR.b,.91,wear*(1.-.5*uGild));
    #ifdef NEON
      neon=mix(texture2D(uNeon,flank).rgb,texture2D(uNeon,crown).rgb,top)*uNeonPower*(1.-wear);
    #endif
  #endif
  // Universal edge-wear and micro-grain for all weapon materials.
  #ifdef MICRO_METAL
  {
    float edgeGraze=1.-abs(dot(normalize(vViewPosition),normalize(vNormal)));
    float edgeWear=smoothstep(.06,.34,length(fwidth(normalize(vNormal))))*.28+pow(edgeGraze,5.)*.07;
    edgeWear*=1.-.65*uGild;
    vec2 microUV=vMapUv*4.2;
    float microGrain=microTone=texture2D(uMicroRough,microUV).r-.53;
    diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(.72,.69,.64),edgeWear),1.-coat*.5);
    diffuseColor.rgb*=.94+microGrain*.2;
  }
  #endif
  diffuseColor.rgb *= mix(basePaint.rgb,ink*shade,coat*.96);
  diffuseColor.a = 1.;`;

/** Adds the rim, the crevice shade and, on guns without textures, the grain. */
function tactile(shader, mapped) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\nvarying vec3 vCrown;${mapped ? "" : "varying vec3 vGrain;"}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      vCrown=normalize(mat3(modelViewMatrix)*vec3(0.,1.,0.));${mapped ? "" : "vGrain=position*length(modelMatrix[0].xyz);"}`);
  let f = shader.fragmentShader;
  if (!mapped) f = f.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
      { polymer=1.-smoothstep(.16,.52,metalnessFactor);
        // Streaks along the bore on steel, an even stipple on polymer; both melt away before they alias.
        vec2 at=mix(vec2((vGrain.y+vGrain.x)*1500.,vGrain.z*34.),vec2(vGrain.y+vGrain.x,vGrain.z)*1150.,step(.5,polymer));
        float grain=speck(at)*(1.-smoothstep(.45,1.1,max(fwidth(at.x),fwidth(at.y))));
        diffuseColor.rgb*=1.+grain*.10;
        roughnessFactor=clamp(roughnessFactor*mix(.94,1.14,polymer)+grain*.20,.06,1.); }`);
  shader.fragmentShader = f
    .replace("#include <aomap_fragment>", "#include <aomap_fragment>" + creviceShade("normalize(vCrown)"))
    // Gold carries its own light. It keeps a third of the rim, polymer two thirds.
    .replace("#include <opaque_fragment>", steelRim(1.55, `(1.-.66*uGild${mapped ? "*coat" : ""})*mix(1.,.68,polymer)${mapped ? "*(1.+.6*uSheen)" : ""}`) + "\n#include <opaque_fragment>");
}

export function buildGun(pack, id, build, { camo = "factory", rig, envMapIntensity = 1, sheen = 0 } = {}) {
  const arm = armOf(id), src = MODELS[id] ? craftedModel(id) : pack?.[id] ?? (arm.built ? launcherModel() : null), root = src ? src.clone(true) : blockParts(id), parts = {}, own = [], s = arm.sockets, kit = pack?.attachments;
  const paint = CAMOS.find(c => c.id === camo), pattern = finishMaps(paint,pack?.skins?.image);
  if (pattern) own.push(pattern);
  if (!src) {
    const mats=new Set();
    root.traverse(node=>{if(node.isMesh) {own.push(node.geometry);mats.add(node.material);}});
    own.push(...mats);
  }
  const micro = rig ? microMetalTextures() : null;
  const swap = (m, mesh) => {
    if (m.emissive.getHex() === LOOK.tritium.emissive) { const lamp = tritium(); own.push(lamp); return lamp; }
    const plain = m.userData.bare || m.color.getHex() === 0x22262a, tint = m.map && paint?.tint, c = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, color: m.map ? 0xffffff : paint?.tint && !plain ? new THREE.Color(...paint.tint) : m.color, roughness: m.map ? 1 : m.roughness, metalness: m.map ? 1 : m.metalness, envMapIntensity });
    c.userData.uniforms = { uCamo: { value: new THREE.Vector4(...(paint?.tint ?? [1, 1, 1]), tint ? 1 : 0) }, uGild: { value: paint?.metal ?? 0 } };
    if (m.emissive.getHex() && !m.map) { c.emissive.copy(m.emissive); c.emissiveIntensity = m.emissiveIntensity; }
    if (pattern && !m.map && !plain) {
      c.color.set(0xffffff);c.map=pattern.ink;
      c.metalnessMap=c.roughnessMap=c.bumpMap=pattern.pbr;
      c.metalness=c.roughness=1;c.bumpScale=.00021;
      if (pattern.glow) {c.emissiveMap=pattern.glow;c.emissive.set(0xffffff);c.emissiveIntensity=paint.glow;}
    }
    if (pattern && m.map) {
      c.defines.PATTERN = 1;
      mesh.updateWorldMatrix(true, false);
      Object.assign(c.userData.uniforms, {
        uBind: { value: mesh.matrixWorld.clone() }, uSkins: { value: pattern.ink },uSurface:{value:pattern.pbr},
        uFlight: { value: paint.flight ?? 0 },
        uScale: { value: paint.scale ?? 3.8 },
      });
      if (pattern.glow) {
        c.defines.NEON = 1;
        Object.assign(c.userData.uniforms, { uNeon: { value: pattern.glow }, uNeonPower: { value: paint.glow } });
      }
    }
    if (rig) c.defines.TACTILE = 1;
    if (micro && m.map) {
      c.defines.MICRO_METAL = 1;
      Object.assign(c.userData.uniforms, { uMicroNormal: { value: micro.normal }, uMicroRough: { value: micro.rough }, uSheen: { value: sheen } });
    }
    if (rig || tint) {
      c.userData.pars = finishPars;
      patchMaterial(c, rig ?? lightRig(), { key: (pattern ? "pattern" + (micro ? "M" : "") : m.map ? (micro ? "gunM" : "gun") : "gunblock") + (rig ? "-tactile" : ""), tint: m.map ? finishMap : false });
      if (m.map || rig) c.userData.after = shader => {
        if (rig) tactile(shader, Boolean(m.map));
        if (!m.map) return;
        if (pattern) shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nuniform mat4 uBind;varying vec3 vGun,vFlank;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGun=(uBind*vec4(position,1.)).xyz;vFlank=mat3(uBind)*normal;");
        if (pattern) shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
          vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
          vec3 rx=cross(sy,normal), ry=cross(normal,sx);
          float det=dot(sx,rx);
          vec3 grad=(rx*dFdx(finishPBR.r)+ry*dFdy(finishPBR.r))*sign(det);
          normal=normalize(normal-clamp(.00022*coat/max(abs(det),1.e-10),0.,1.e5)*grad);
        `);
        if (pattern?.glow) shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\ntotalEmissiveRadiance+=neon*coat;");
        // Micro-metal normal perturbation from procedural grain texture.
        if (micro) shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
          {vec2 mUV=vMapUv*4.2;vec3 mn=texture2D(uMicroNormal,mUV).xyz*2.-1.;normal=normalize(normal+mn*.06*(1.-.4*uGild));}`);
        shader.fragmentShader = shader.fragmentShader.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          #ifdef MICRO_METAL
          {float eGraze=1.-abs(dot(normalize(vViewPosition),normalize(vNormal)));
           float eFresnel=.04+.96*pow(eGraze,5.);
           metalnessFactor=mix(metalnessFactor,metalnessFactor+.12*eFresnel,1.-.5*uGild);
           // Centred on the map's mean, so the grain breaks up highlights and leaves the overall gloss alone.
           float mRgh=microTone;
           // Moulded polymer is a dry, even stipple. Steel keeps the brushed grain and a tighter highlight.
           polymer=1.-smoothstep(.16,.52,metalnessFactor);
           float stipple=texture2D(uMicroRough,vMapUv.yx*13.7).r-.53;
           float brushed=roughnessFactor*(.84-.12*uSheen)+mRgh*(.34+.22*uSheen);
           float moulded=max(roughnessFactor,.56)*1.06+stipple*.42+mRgh*.08;
           roughnessFactor=clamp(mix(roughnessFactor,mix(brushed,moulded,polymer),1.-.3*uGild),.06,1.);}
          #endif
          #ifdef PATTERN
            metalnessFactor=mix(metalnessFactor,finishPBR.b,coat);
            roughnessFactor=mix(roughnessFactor,finishPBR.g,coat);
          #else
          metalnessFactor=mix(metalnessFactor,.08+.92*uGild,coat);
          roughnessFactor=mix(roughnessFactor,.26,coat*uGild);
          #endif
          `);
      };
    }
    own.push(c); return c;
  }, cache = new Map(), dress = o => o.traverse(m => {
    if (!m.isMesh) return;
    const key = pattern ? m : m.material;
    if (!cache.has(key)) cache.set(key, swap(m.material, m));
    m.material = cache.get(key); m.frustumCulled = false;
  });
  dress(root);
  for (const c of [...root.children, ...(root.children[0]?.children ?? [])]) if (["body", "bolt", "irons", "mag", "slide", "native", "drum", "barrel"].includes(c.name)) parts[c.name] = c;
  // Socket-space geometry also works when the streamed accessory pack is unavailable.
  function accessory(name) {
    const g=new THREE.Group();
    function add(geo,x,y,z,color=0x202a31) {
      const mat=new THREE.MeshStandardMaterial({color,metalness:.62,roughness:.38,envMapIntensity});
      if (rig) {
        // The same program as the rest of a gun without textures.
        mat.defines.TACTILE=1; mat.userData.pars=finishPars;
        mat.userData.uniforms={uCamo:{value:new THREE.Vector4(1,1,1,0)},uGild:{value:0}};
        patchMaterial(mat,rig,{key:"gunblock-tactile"}); mat.userData.after=shader=>tactile(shader,false);
      }
      const mesh=new THREE.Mesh(geo,mat); mesh.position.set(x,y,z);g.add(mesh);own.push(geo,mat);return mesh;
    }
    const box=(x,y,z,w,h,d,c)=>add(new THREE.BoxGeometry(w,h,d),x,y,z,c);
    if (name==="irons") {
      box(0,-.011,0,.024,.008,.014);
      for (const side of [-1,1]) box(.009*side,-.005,0,.005,.012,.009);
      // Glowing emerald tritium / fiber-optic front sight pip.
      const pipGeo=new THREE.SphereGeometry(.0017,10,8);
      const pipMat=tritium();
      const pip=new THREE.Mesh(pipGeo,pipMat);pip.position.set(0,.003,0);g.add(pip);own.push(pipGeo,pipMat);
    } else if(name==="tube") {
      add(new THREE.CylinderGeometry(.012,.012,.134,14).rotateX(Math.PI/2),0,0,.064);
      add(new THREE.CylinderGeometry(.013,.013,.014,14).rotateX(Math.PI/2),0,0,0,0xb99d6a);
    } else if(name==="carrier") {
      box(0,0,0,.012,.042,.102);
      for (let i=-2;i<=2;i++) {
        add(new THREE.CylinderGeometry(.009,.009,.051,12),-.009,0,i*.02,0x9e2619);
        add(new THREE.CylinderGeometry(.0095,.0095,.009,12),-.009,.023,i*.02,0xcb994b);
      }
    } else if (GLASS[name]) {
      const [,,z]=GLASS[name].eye, y=GLASS[name].eye[1];
      box(0,.01,0,.034,.02,.056);
      const len=name==="scope"?.17:name==="acog"?.097:name==="reflex"?.078:.018;
      const radius=name==="scope"?.026:.021;
      add(new THREE.CylinderGeometry(radius,radius+.003,len,20,1,true).rotateX(Math.PI/2),0,y,0);
      for (const end of [-1,1]) add(new THREE.TorusGeometry(radius,.003,6,24),0,y,end*len/2,0x58626b);
      if (name==="acog" || name==="scope") {
        box(.018,y+.012,z*.3,.018,.018,.019);
        box(0,y+radius+.005,0,.005,.005,.049,0xf26837);
      }
    } else if (["suppressor","brake","compensator"].includes(name)) {
      const len=name==="suppressor"?.134:.059;
      add(new THREE.CylinderGeometry(.018,.016,len,16).rotateX(Math.PI/2),0,0,-len/2);
      if (name!=="suppressor") for(let i=1;i<=3;i++) box(0,0,-i*.015,name==="brake"?.048:.038,.031,.009,0x59616b);
    } else if(name==="laser") {
      box(0,0,0,.027,.022,.072);box(.01,.005,-.038,.008,.008,.005,0xfe2424);
    } else if(name==="fastmag") {
      add(new THREE.TorusGeometry(.024,.006,6,16),0,-.01,0,0xc39661).rotation.y=Math.PI/2;
    } else {
      const angled=name==="angled";
      box(0,angled?-.029:-.048,0,.029,angled?.07:.1,.036).rotation.x=angled?-.65:0;
    }
    return g;
  }
  const mount = (name, at, parent = root) => { const made = arm.built && launcherExtra(name), part = !made && kit?.getObjectByName(name); const g = made || (part?part.clone(true):accessory(name)); if (made) made.traverse(m => { if (m.isMesh) { m.frustumCulled = false; own.push(m.geometry); } }); g.position.fromArray(at); parent.add(g); if(part) dress(g); parts[name] = g; return g; };
  const optic = build.optic, scoped = optic === "scope", own_ = scoped && Boolean(s.native); let sight = [...s.iron], relief = .15, lens = null;
  if (parts.native) parts.native.visible = own_ || !kit && scoped;
  if (parts.irons) parts.irons.visible = optic === "iron";
  else if (optic==="iron") mount("irons",s.iron);
  // Tritium front sight pip on iron-sighted streamed guns and crafted guns.
  if (optic === "iron" && s.iron && !MODELS[id]) {
    const pipGeo = new THREE.SphereGeometry(.0017, 10, 8);
    const pipMat = tritium();
    const pip = new THREE.Mesh(pipGeo, pipMat); pip.position.fromArray(s.iron).add(new THREE.Vector3(0, .003, 0)); pip.frustumCulled = false; root.add(pip); own.push(pipGeo, pipMat);
  }
  if (own_) { sight = [...s.native]; relief = .085; }
  else if (GLASS[optic]) {
    mount(optic, s.optic); const g = GLASS[optic]; sight = s.optic.map((v, i) => v + g.eye[i]); relief = scoped ? .085 : optic === "reflex" ? .15 : isPistol(id) ? .34 : .23;
    if (g.lens) {
      lens = new THREE.Mesh(g.round ? new THREE.CircleGeometry(g.size[0] / 2, 28) : new THREE.PlaneGeometry(...g.size), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uKind: { value: g.round }, uOn: { value: 1 }, uHalf: { value: new THREE.Vector2(...g.size).multiplyScalar(.5) }, uEye: { value: new THREE.Vector3(0, 0, .2) } },
        vertexShader: "uniform vec2 uHalf;uniform vec3 uEye;varying vec3 vEye;varying vec2 vPos;void main(){vPos=position.xy/uHalf;vEye=position-uEye;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: reticle }));
      lens.position.fromArray(s.optic.map((v, i) => v + g.lens[i])); lens.renderOrder = 5; lens.frustumCulled = false; root.add(lens); own.push(lens.material, lens.geometry);
    }
  } else relief = arm.relief ?? .15;
  const muzzle = [...s.muzzle];
  if (build.muzzle==="brake") { mount("brake",s.muzzle); muzzle[2]-=.059; } else if (build.muzzle === "suppressor") { mount("suppressor", s.muzzle); muzzle[2] -= .134; } else if (build.muzzle === "compensator") { mount("compensator", s.muzzle); muzzle[2] -= .0585; } else if (build.muzzle === "heavy") { mount("heavy", s.muzzle); muzzle[2] -= .062; }
  let left = [...s.left], grip = 0, beam = null;
  if (["foregrip", "angled"].includes(build.underbarrel)) { mount(build.underbarrel, s.under); left = [s.under[0], s.under[1] - (build.underbarrel === "foregrip" ? .055 : .03), s.under[2]]; grip = build.underbarrel === "foregrip" ? 1 : .35; }
  if (build.underbarrel === "laser") { mount("laser", s.laser); beam = [s.laser[0] + .01, s.laser[1] + .005, s.laser[2] - .04]; }
  if (parts.mag) {
    const mag = parts.mag;
    mag.updateWorldMatrix(true, true);
    mag.userData.drop = new THREE.Box3().setFromObject(mag).min.y - mag.getWorldPosition(new THREE.Vector3()).y;
    if (build.magazine === "extended") mag.scale.y *= 1.32;
    if (build.magazine === "fast") {
      const [lift, forward, tilt] = arm.floorplate ?? [.002, 0, 0];
      const loop = mount("fastmag", [0, mag.userData.drop + lift, s.mag[2] - mag.position.z - forward], mag);
      if (loop) loop.rotation.x = tilt;
    }
  }
  if (!parts.mag && build.magazine==="extended") mount("tube",[0,s.muzzle[1]-.032,s.muzzle[2]+.014]);
  if (!parts.mag && build.magazine==="fast") mount("carrier",arm.built ? [-.024, .087, .182] : [-.029,s.muzzle[1]-.016,s.eject[2]]);
  const rest = Object.fromEntries(Object.entries(parts).map(([k, o]) => [k, o.position.clone()]));
  return { id, arm, build, root, parts, rest, sockets: s, sight, relief, muzzle, eject: s.eject, left, grip, beam, lens, scoped, dispose() { own.forEach(o => o.dispose()); root.removeFromParent(); } };
}

// Gunsmith camera ------------------------------------------------------------
// turn is away from a square left profile (positive brings the muzzle forward),
// pitch looks down. A close shot spans that many metres of the gun, a wide one
// leaves room around all of it: fill 1 would touch both ends in profile.
const SHOTS = {
  overview: { turn: .49, pitch: .14 },
  // From behind the shoulder: the lit reticle only shows through the back of the glass.
  optic: { turn: -1.06, pitch: .17, span: .24 },
  muzzle: { turn: .92, pitch: .10, span: .27 },
  underbarrel: { turn: .40, pitch: -.12, span: .33 },
  magazine: { turn: .26, pitch: .02, span: .38 },
  camo: { turn: .66, pitch: .20, fill: 1.03 },
};
/** Slot names as menus spell them. Anything unknown is the overview. */
export const studioSlot = slot => slot === "mag" ? "magazine" : slot !== "overview" && Object.hasOwn(SHOTS, slot ?? "") ? slot : null;
/**
 * How the turntable frames one slot of a gun: the point to look at in gun space
 * (null for the whole gun), the angles, and the span (null for the whole gun).
 */
export function studioShot(gun, slot) {
  const name = studioSlot(slot), shot = SHOTS[name ?? "overview"], s = gun.sockets;
  let at = null;
  if (name === "optic") at = [gun.sight[0], gun.sight[1] - .012, gun.sight[2]];
  // Halfway along whatever is screwed on, so the crown and the device both show.
  else if (name === "muzzle") at = [s.muzzle[0], s.muzzle[1], s.muzzle[2] + (gun.muzzle[2] - s.muzzle[2]) * .4 + .05];
  else if (name === "underbarrel") at = gun.beam ?? (s.under ? [s.under[0], s.under[1] - .03, s.under[2]] : s.left);
  else if (name === "magazine") at = s.mag ?? s.eject;
  return { slot: name, at: at && [...at], turn: shot.turn, pitch: shot.pitch, span: shot.span ?? null, fill: shot.fill ?? 1.12 };
}
