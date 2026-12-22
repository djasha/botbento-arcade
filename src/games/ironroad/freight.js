// The freight line that shadows the road, its rolling stock, and the refinery.
import * as THREE from "three";
import { AFTER, BEFORE, altitude, frame, heading, place } from "./route.js";
import { LENGTH } from "./sim.js";
import { Kit, pose } from "./kit.js";
import { at, instances, ribbon } from "./overpass.js";
import { noise } from "./canyon.js";
import { dusty } from "./air.js";

export const RAIL = -17.2, RAIL_TOP = .02;
const START = -BEFORE + 20, END = LENGTH + AFTER - 60;
const PITCH = 16.4;

function bogies(k, length) {
  for (const s of [-1, 1]) {
    const c = s * (length / 2 - 2.3);
    for (const z of [c - .95, c + .95]) {
      for (const x of [-.76, .76]) {
        k.disc("dark", .46, .13, 20, x, .46, z);
        k.disc("dark", .50, .04, 20, x - Math.sign(x) * .07, .46, z);
      }
      k.rod("dark", [-.9, .46, z], [.9, .46, z], .075, 8);
    }
    for (const x of [-1.02, 1.02]) {
      k.slab("dark", .13, .30, 2.6, x, .58, c); k.slab("dark", .20, .34, .34, x, .47, c - .95); k.slab("dark", .20, .34, .34, x, .47, c + .95);
      for (const z of [-.18, 0, .18]) k.disc("dark", .075, .32, 8, x, .52, c + z, "y");
    }
    k.box("dark", 2.0, .22, .5, 0, .82, c);
    k.box("dark", .30, .26, .9, 0, .86, s * (length / 2 + .25));
    k.disc("dark", .05, .5, 8, s * .5, .62, s * (length / 2 + .15), "z");
  }
}
const ladder = (k, x, z, y0, y1, turn = false) => {
  for (const o of [-.2, .2]) k.rod("dark", turn ? [x + o, y0, z] : [x, y0, z + o], turn ? [x + o, y1, z] : [x, y1, z + o], .018, 5);
  for (let y = y0 + .2; y < y1; y += .34) k.rod("dark", turn ? [x - .2, y, z] : [x, y, z - .2], turn ? [x + .2, y, z] : [x, y, z + .2], .014, 5);
};

function boxcar() {
  const k = new Kit(), L = 14.6, W = 3.0, H = 3.35, y = 1.12;
  bogies(k, L);
  k.box("dark", W - .25, .26, L, 0, y - .16, 0);
  k.box("paint", W, H, L, 0, y + H / 2, 0);
  for (const s of [-1, 1]) {
    const x = s * W / 2;
    // Exterior posts, sill and top chord, plug door on tracks.
    for (let i = -8; i <= 8; i++) if (Math.abs(i) > 1) k.box("paint", .085, H - .1, .11, x + s * .035, y + H / 2, i * .86);
    k.box("paint", .10, .20, L, x + s * .03, y + .06, 0); k.box("paint", .10, .16, L, x + s * .03, y + H - .05, 0);
    k.slab("paint", .09, H - .36, 2.7, x + s * .07, y + H / 2, .1);
    for (const z of [-.95, -.2, .55, 1.3]) k.box("paint", .05, H - .5, .07, x + s * .13, y + H / 2, z - .15);
    for (const o of [.14, H - .14]) k.box("dark", .10, .07, 5.6, x + s * .11, y + o, .9);
    for (const z of [-.75, .95]) { k.rod("dark", [x + s * .19, y + .3, z], [x + s * .19, y + H - .3, z], .025, 6); k.rod("dark", [x + s * .19, y + 1.1, z], [x + s * .22, y + 1.1, z + .5], .018, 5); }
    ladder(k, x + s * .10, s * (L / 2 - .35), y - .2, y + H); ladder(k, s * (W / 2 - .4), s * (L / 2 + .06), y - .2, y + H, true);
  }
  // Ribbed roof with a running board.
  for (let i = -8; i <= 8; i++) k.box("paint", W + .05, .06, .10, 0, y + H + .02, i * .86);
  k.box("dark", .62, .05, L - .4, 0, y + H + .15, 0);
  return k.bakeAll();
}
function tanker() {
  const k = new Kit(), L = 14.2, r = 1.42, y = 2.62;
  bogies(k, L);
  k.box("dark", .7, .34, L, 0, .98, 0);
  k.disc("paint", r, L - 2.0, 40, 0, y, 0, "z");
  for (const s of [-1, 1]) {
    k.add("paint", new THREE.SphereGeometry(r, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .42, 1).rotateX(s * Math.PI / 2), pose(0, y, s * (L / 2 - 1.0)));
    k.box("dark", 2.3, .95, .5, 0, 1.42, s * (L / 2 - 2.3));
    k.box("dark", 2.9, .05, .9, 0, 1.18, s * (L / 2 - .3));
    for (const x of [-1.4, 1.4]) k.rod("dark", [x, 1.2, s * (L / 2 + .1)], [x, 2.2, s * (L / 2 + .1)], .025, 5);
    k.rod("dark", [-1.4, 2.2, s * (L / 2 + .1)], [1.4, 2.2, s * (L / 2 + .1)], .025, 5);
    k.rod("dark", [s * 1.49, 1.95, -L / 2 + .3], [s * 1.49, 1.95, L / 2 - .3], .028, 6);
    ladder(k, s * 1.52, 0, 1.0, 3.95);
    k.box("dark", .5, .04, 3.2, s * .95, 4.02, 0);
    for (const z of [-1.5, 0, 1.5]) k.rod("dark", [s * 1.18, 4.0, z], [s * 1.18, 4.85, z], .02, 5);
    k.rod("dark", [s * 1.18, 4.85, -1.5], [s * 1.18, 4.85, 1.5], .022, 5);
  }
  for (const z of [-4.6, -2.3, 0, 2.3, 4.6]) { const b = new THREE.TorusGeometry(r + .012, .032, 6, 44); k.add("dark", b, pose(0, y, z)); }
  k.disc("paint", .52, .5, 24, 0, y + r + .12, 0, "y"); k.disc("dark", .58, .07, 24, 0, y + r + .38, 0, "y");
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.ball("dark", .05, Math.cos(a) * .5, y + r + .44, Math.sin(a) * .5, 6, 4); }
  k.disc("dark", .10, .34, 10, .24, y + r + .55, .1, "y");
  return k.bakeAll();
}
function hopper() {
  const k = new Kit(), L = 14.4, W = 3.05, y = 1.35, H = 2.55;
  bogies(k, L);
  k.box("dark", .6, .34, L, 0, 1.02, 0);
  for (const s of [-1, 1]) {
    k.box("paint", .07, H, L - 1.4, s * W / 2, y + .35 + H / 2, 0);
    for (let i = -6; i <= 6; i++) k.box("paint", .13, H, .13, s * (W / 2 + .07), y + .35 + H / 2, i * 1.04);
    k.box("paint", .20, .20, L - 1.2, s * (W / 2 + .05), y + .35 + H, 0); k.box("paint", .16, .22, L - 1.2, s * (W / 2 + .05), y + .32, 0);
    k.box("paint", W, .07, 2.9, 0, y + .9, s * (L / 2 - 1.55), s * .72);
    k.box("paint", W, H * .62, .07, 0, y + .35 + H * .69, s * (L / 2 - .72));
    ladder(k, s * (W / 2 + .13), s * (L / 2 - .5), 1.0, y + .35 + H); ladder(k, s * 1.0, s * (L / 2 - .1), 1.0, y + .35 + H, true);
    for (const x of [-1.3, 1.3]) k.rod("dark", [x, 1.1, s * (L / 2 - .15)], [x, y + 2.8, s * (L / 2 - .75)], .05, 6);
  }
  for (const z of [-3.6, 0, 3.6]) { k.add("paint", new THREE.ConeGeometry(1.75, 1.0, 4, 1, true).rotateY(Math.PI / 4).rotateX(Math.PI), pose(0, 1.35, z)); k.box("dark", 1.1, .14, .9, 0, .86, z); }
  // Ore load, heaped down the middle.
  const g = new THREE.PlaneGeometry(W - .12, L - 1.6, 14, 60).rotateX(-Math.PI / 2), v = g.attributes.position;
  for (let i = 0; i < v.count; i++) { const x = v.getX(i), z = v.getZ(i); v.setY(i, y + .35 + H - .32 + .62 * (1 - (x / 1.5) ** 2) * (.65 + .35 * Math.cos(z * 1.75)) + .17 * noise(x * 3 + 40, z * 3 + 40) + .10 * noise(x * 8, z * 8)); }
  g.computeVertexNormals();
  k.add("ore", g);
  return k.bakeAll();
}
function flatcar() {
  const k = new Kit(), L = 14.6, y = 1.12;
  bogies(k, L);
  k.box("dark", 2.8, .28, L, 0, y - .16, 0);
  for (const s of [-1, 1]) k.box("dark", .14, .46, L, s * 1.4, y - .2, 0);
  for (const [z, len] of [[-3.75, 6.6], [3.55, 6.9]]) {
    k.box("paint", 2.44, 2.6, len, 0, y + 1.34, z);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 22; i++) k.box("paint", .06, 2.34, .13, s * 1.235, y + 1.34, z - len / 2 + .35 + i * (len - .7) / 21);
      for (const e of [-1, 1]) { k.box("paint", .16, 2.66, .16, s * 1.19, y + 1.34, z + e * (len / 2 - .05)); for (const h of [.10, 2.58]) k.box("dark", .19, .15, .20, s * 1.19, y + h, z + e * (len / 2 - .05)); }
      k.box("paint", .13, .13, len, s * 1.22, y + 2.60, z); k.box("paint", .13, .15, len, s * 1.22, y + .10, z);
      for (const x of [-.75, -.3, .3, .75]) k.rod("dark", [x, y + .15, z + s * (len / 2 + .05)], [x, y + 2.5, z + s * (len / 2 + .05)], .022, 5);
    }
  }
  return k.bakeAll();
}

const PAINTS = ["#b03a22", "#cc6424", "#5f7a6c", "#9a9c94", "#cf9434", "#466680", "#99472b", "#d8be92"].map(c => new THREE.Color(c).multiplyScalar(1.25));

export function createFreight(root, air, surfaces, steel, { high = true, headless = false } = {}) {
  const step = headless ? 24 : 4;
  const add = (geometry, material, cast = false) => { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = cast; mesh.receiveShadow = true; root.add(mesh); };
  const shift = list => list.map(([x, y]) => [RAIL + x, y]);
  const ballast = steel.std("cliff", .55, { color: 0x9b8a7a, roughness: 1, normal: 1.4 }, { dust: .75, key: "ballast" });
  const railSteel = steel.std("steel", 1.2, { color: 0xa58a78, metalness: .9, roughness: .8 }, { dust: .15, key: "rail" });
  for (let a = START; a < END; a += 160) {
    const b = Math.min(END, a + 160), o = { banked: false };
    add(ribbon(shift([[-3.1, .02], [-3.1, -.52], [-1.9, -.56], [-1.35, -.42], [1.35, -.42], [1.9, -.56], [3.1, -.52], [3.1, .02]].map(([x, y]) => [x, y - .55])), a, b, step, o), ballast);
    // Plate girders with flanges either side of the ballast trough.
    for (const s of [-1, 1]) {
      const g = [[-.05, -2.9], [-.05, -.32], [-.30, -.28], [-.30, -.22], [.30, -.22], [.30, -.28], [.05, -.32], [.05, -2.9], [.34, -2.95], [.34, -3.02], [-.34, -3.02], [-.34, -2.95]];
      add(ribbon(shift(g.map(([x, y]) => [s * 3.15 + x, y])), a, b, step, { ...o, closed: true }), steel.girder);
      const rail = [[-.035, -.10], [-.035, 0], [.035, 0], [.035, -.10], [.075, -.17], [-.075, -.17]];
      add(ribbon(shift(rail.map(([x, y]) => [s * .74 + x, y - .74])), a, b, step, { ...o, closed: true }), railSteel);
    }
    add(ribbon(shift([[3.1, -2.9], [-3.1, -2.9]]), a, b, step, o), steel.concrete);
  }
  const k = new Kit();
  k.box("tie", 2.55, .17, .25, 0, -.98, 0);
  for (const s of [-1, 1]) k.box("tie", .30, .03, .18, s * .74, -.885, 0);
  const ties = [];
  if (!headless) for (let d = START; d < END; d += high ? .72 : 1.44) ties.push(at(d, RAIL, 0, 0, false));
  instances(root, k.bake("tie"), steel.concrete, ties, { shadow: false, group: 260 });
  for (let i = 0; i < 1; i++) { k.box("rib", .30, 2.55, .06, -3.25, -1.6, 0); k.box("rib", .30, 2.55, .06, 3.25, -1.6, 0); }
  const ribs = [];
  for (let d = START; d < END; d += headless ? 24 : 2.4) ribs.push(at(d, RAIL, 0, 0, false));
  instances(root, k.bake("rib"), steel.girder, ribs, { shadow: false, group: 360 });
  for (const s of [-1, 1]) k.rod("pier", [s * 1.9, -3.0, 0], [s * 3.4, -66, 0], .62, 10);
  k.box("pier", 6.6, 1.0, 1.7, 0, -3.5, 0);
  for (let i = 0; i < 5; i++) { const a = 2.0 + i * .28, y = -6 - i * 11.5; k.rod("pier", [-a, y, 0], [a + .25, y - 10.5, 0], .16, 6); k.rod("pier", [a, y, 0], [-a - .25, y - 10.5, 0], .16, 6); k.box("pier", a * 2 + .4, .34, .34, 0, y, 0); }
  const piers = [];
  for (let d = START + 12; d < END; d += 36) piers.push(at(d, RAIL, 0, 0, false));
  instances(root, k.bake("pier"), steel.girder, piers, { shadow: false, group: 480 });

  // Line poles on the canyon side, strung with drooping cable.
  k.box("pole", .28, 13.5, .28, 0, 5.2, 0); k.box("pole", 3.4, .16, .16, .2, 11.2, 0); k.box("pole", 2.5, .16, .16, .2, 10.0, 0);
  k.rod("pole", [0, 9.2, 0], [1.5, 11.1, 0], .04, 5); k.rod("pole", [0, 9.2, 0], [-1.1, 11.1, 0], .04, 5);
  for (const x of [-1.35, -.5, .9, 1.75]) k.disc("pole", .07, .30, 8, x, 11.42, 0, "y");
  const gap = 48, poles = [];
  for (let d = START + 10; d < END; d += gap) poles.push(at(d, RAIL - 4.0, 0, 0, false));
  instances(root, k.bake("pole"), steel.painted, poles, { group: 480 });
  const wire = dusty(new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: .7 }), air);
  if (!headless) for (let d = START + 10; d < END - gap; d += gap * 6) {
    for (const x of [-1.35, -.5, .9, 1.75]) {
      const stop = Math.min(END - 2, d + gap * 6), sag = t => { const f = ((t - START - 10) % gap) / gap; return 11.52 - 4 * 1.25 * f * (1 - f); };
      add(ribbon([[-.024, 0], [0, .035], [.024, 0]].map(([a, b]) => [RAIL - 4.0 + x + a, b]), d, stop, 6, { banked: false, closed: true, rise: sag }), wire);
    }
  }

  // Rolling stock: a repeating consist that slides past the race.
  const paint = steel.std("container", .36, { color: 0xffffff, metalness: .30, roughness: 1, normal: 1.1 }, { dust: .4, grime: .55, key: "stock" });
  const tank = steel.std("paint", .30, { color: 0xffffff, metalness: .35, roughness: .9 }, { dust: .4, grime: .7, key: "tank" });
  const under = steel.std("rust", .8, { color: 0x8d7a6d, metalness: .5, roughness: 1 }, { dust: .55, key: "under" });
  const ore = steel.std("cliff", .5, { color: 0x8a6350, roughness: 1, normal: 1.6 }, { dust: .3, key: "ore" });
  const types = [[boxcar(), paint], [tanker(), tank], [hopper(), paint], [flatcar(), paint]];
  const cap = high ? 26 : 16, fleets = types.map(([geometry, skin]) => {
    const meshes = Object.entries(geometry).map(([name, g]) => {
      const mesh = new THREE.InstancedMesh(g, name === "paint" ? skin : name === "ore" ? ore : under, cap);
      if (name === "paint") for (let i = 0; i < cap; i++) mesh.setColorAt(i, PAINTS[0]);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      root.add(mesh);
      return { mesh, name };
    });
    return meshes;
  });
  const order = [0, 0, 3, 1, 1, 2, 0, 3, 3, 2, 2, 1, 0, 1, 3, 0, 2, 0, 3, 1];
  const matrix = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  function update(focus, time, still = false) {
    const travel = still ? 0 : time * 13;
    const count = [0, 0, 0, 0], first = Math.floor((focus - 90 - travel) / PITCH);
    for (let i = first; i < first + (high ? 58 : 36); i++) {
      const slot = ((i % 74) + 74) % 74;
      if (slot > 52 && slot < 61) continue;      // Daylight between two trains.
      const d = i * PITCH + travel;
      if (d < START + 12 || d > END - 12) continue;
      const type = order[slot % order.length], n = count[type];
      if (n >= cap) continue;
      count[type]++;
      // A car sits on its two bogies, not on one point of the curve.
      place(d + 5, RAIL, -.74, a, false); place(d - 5, RAIL, -.74, b, false);
      z.copy(b).sub(a).normalize(); x.set(z.z, 0, -z.x).normalize(); y.crossVectors(z, x);
      matrix.makeBasis(x, y, z).setPosition(a.add(b).multiplyScalar(.5));
      for (const { mesh, name } of fleets[type]) {
        mesh.setMatrixAt(n, matrix);
        if (name === "paint") mesh.setColorAt(n, PAINTS[(slot * 7 + (slot >> 2)) % PAINTS.length]);
      }
    }
    fleets.forEach((f, t) => f.forEach(({ mesh }) => { mesh.count = count[t]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }));
  }
  const plumes = refinery(root, air, steel, headless);
  update(0, 0, true);
  return { update, plumes };
}

// Distant works, mostly silhouette. The flare stacks are the only bright part.
function refinery(root, air, steel, headless) {
  const k = new Kit();
  const stack = (x, z, h, r) => {
    k.add("s", new THREE.CylinderGeometry(r * .62, r, h, 20), pose(x, h / 2, z));
    for (let i = 1; i < 5; i++) k.add("s", new THREE.TorusGeometry(r * (1 - .38 * i / 5) + .5, .35, 5, 20).rotateX(Math.PI / 2), pose(x, h * i / 5, z));
  };
  stack(0, 0, 132, 5.4); stack(26, -14, 118, 5); stack(-30, 12, 96, 4.4);
  const column = (x, z, h, r) => {
    k.add("s", new THREE.CylinderGeometry(r, r, h, 16), pose(x, h / 2, z)); k.ball("s", r, x, h, z, 16, 8);
    for (let y = 9; y < h; y += 9) k.add("s", new THREE.CylinderGeometry(r + 1.3, r + 1.3, .5, 16), pose(x, y, z));
    k.rod("s", [x + r + .6, 0, z], [x + r + .6, h, z], .5, 5);
  };
  column(52, 8, 58, 3.6); column(66, -4, 44, 3); column(78, 10, 66, 2.6); column(-58, -6, 50, 3.4); column(-72, 9, 38, 4);
  for (const [x, z] of [[100, 0], [122, 8], [-98, 4], [-122, -8]]) {
    k.ball("s", 9, x, 12, z, 20, 12);
    for (let i = 0; i < 6; i++) { const t = i * 1.047; k.rod("s", [x + Math.cos(t) * 7.5, 0, z + Math.sin(t) * 7.5], [x + Math.cos(t) * 8.6, 12, z + Math.sin(t) * 8.6], .4, 5); }
  }
  for (let i = -6; i < 7; i++) { k.box("s", 2, 22, 2, i * 19, 11, 20); for (const y of [12, 17, 21.5]) k.box("s", 19, .7, .7, i * 19 + 9, y, 20); }
  for (let i = 0; i < 6; i++) k.rod("s", [-116, 13 + i * 1.6, 18 + i * .7], [118, 13 + i * 1.6, 18 + i * .7], .55, 6);
  for (let i = 0; i < 11; i++) k.box("s", 9 + 12 * noise(i, 2), 7 + 15 * noise(i, 5), 10, -108 + i * 21, 5, -20 + 12 * noise(i, 9));
  k.rod("s", [40, 0, -30], [40, 92, -30], 1.1, 8); k.rod("s", [-46, 0, -26], [-46, 80, -26], 1.1, 8);
  const works = k.bake("s"), poses = [], flares = [], plumes = [];
  const p = new THREE.Vector3();
  for (const [d, side, scale] of [[1180, 250, 1.0], [2560, 270, .95], [3700, 240, 1.0], [5420, 250, 1.15], [5700, -300, 1.2]]) {
    place(d, side, 0, p, false);
    const y = altitude(d) - 14, m = new THREE.Matrix4().makeRotationY(-heading(d) + .3).scale(new THREE.Vector3(scale, scale, scale)).setPosition(p.x, y, p.z);
    poses.push(m);
    for (const [x, h, z] of [[40, 93, -30], [-46, 81, -26]]) flares.push(new THREE.Vector3(x, h, z).applyMatrix4(m));
    for (const [x, h, z] of [[0, 133, 0], [26, 119, -14], [-30, 97, 12]]) plumes.push(new THREE.Vector3(x, h, z).applyMatrix4(m));
  }
  if (!headless) instances(root, works, steel.dark, poses, { shadow: false });
  else works.dispose();
  return { flares, plumes };
}
