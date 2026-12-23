// The Wreckforge siege rig: a tracked demolition vehicle modelled part by part.
// Nose points down -z, origin sits on the ground between the tracks.
import * as T from "three";
import { Kit, at, ball, box, drum, lathe, lie, pipe, plate } from "./geo.js";
import { rigMaterials } from "./assets.js";

const TRACK_X = 1.52, LINK = .235;

// Track centre line in [z, y]: a rounded loop over idler, road wheels and sprocket.
function loop() {
  const path = [], arc = (cz, cy, r, a0, a1, steps) => {
    for (let k = 0; k <= steps; k++) { const a = a0 + (a1 - a0) * k / steps; path.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  };
  const P = Math.PI;
  arc(2.62, .78, .46, P * .5, -P * .28, 14);
  arc(2.0, .5, .5, -P * .3, -P * .5, 4);
  arc(-2.0, .5, .5, -P * .5, -P * .7, 4);
  arc(-2.68, .8, .47, -P * .72, -P * 1.5, 14);
  path.push(path[0]);
  let total = 0;
  const run = [0], point = {};
  for (let k = 1; k < path.length; k++) run.push(total += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  return { total, sample(s) {
    s = ((s % total) + total) % total;
    let k = 1;
    while (run[k] < s) k++;
    const t = (s - run[k - 1]) / (run[k] - run[k - 1] || 1), a = path[k - 1], b = path[k];
    // Slight sag between the return rollers keeps the top run from looking rigid.
    const z = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    point.z = z;
    point.y = y > 1.1 ? y - .035 * Math.abs(Math.sin(z * 2.2)) : y;
    point.angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return point;
  } };
}

function linkShape() {
  const k = new Kit();
  k.add("l", box(.6, .07, LINK * .9, .015));
  k.add("l", box(.62, .075, .055, .014), at(0, -.055, 0));
  for (const x of [-.2, .2]) k.add("l", box(.14, .05, .1, .012), at(x, -.05, .07));
  k.add("l", plate([[-.05, .03], [.05, .03], [.018, .13], [-.018, .13]], -.025, .025, .008));
  k.add("l", drum(.028, .64, 8, .006), lie("x").setPosition(0, 0, LINK / 2));
  return k.bins.get("l");
}

export function buildRig(accent = "#f59e0b", instanced = false) {
  const m = rigMaterials(accent), rig = new T.Group();
  rig.name = "Wreckforge Siege Rig";
  const emit = (kit, parent, prefix = "") => {
    for (const name of kit.bins.keys()) {
      const mesh = new T.Mesh(kit.geometry(name, .5), m[name]);
      mesh.name = prefix + ({ paint: "Livery", armor: "Armor", steel: "Worked Steel", rubber: "Rubber", chrome: "Hydraulics", glass: "Armored Glass", amber: "Beacon", lamp: "Work Light", heat: "Heat Shield Glow", hazard: "Hazard Stripes", brass: "Fittings" }[name]);
      mesh.castShadow = !["amber", "lamp", "heat", "glass"].includes(name);
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  };
  const k = new Kit();
  const bolt = (x, y, z, axis = "y", r = .026, name = "steel") => k.add(name, lathe([[0, .022], [r * .72, .022], [r, .008], [r, -.012]], 6), (axis === "y" ? at() : axis === "x" ? at(0, 0, 0, 0, 0, -Math.PI / 2) : axis === "-x" ? at(0, 0, 0, 0, 0, Math.PI / 2) : at(0, 0, 0, Math.PI / 2 * (axis === "-z" ? -1 : 1))).setPosition(x, y, z));
  const stripes = (kit, x0, x1, y, h, z, t, tilt = 0) => {
    const w = .19, n = Math.round((x1 - x0) / w), step = (x1 - x0) / n;
    for (let i = 0; i < n; i++) kit.add("hazard", box(step, h, t, .006), at(x0 + step * (i + .5), y, z, tilt), i % 2 ? 0x16130f : 0xe9a50c);
  };

  // --- Hull ---------------------------------------------------------------
  k.add("armor", plate([[-3.05, 1.02], [-2.55, .5], [2.7, .5], [3.05, .86], [3.05, 1.46], [-2.8, 1.46]], -1.12, 1.12, .035));
  // Sponsons over the tracks, then a sloped glacis in the livery colour.
  k.add("armor", plate([[-2.75, 1.38], [3.02, 1.38], [3.1, 1.52], [3.1, 1.92], [-1.95, 1.92], [-2.95, 1.5]], -1.86, 1.86, .035));
  k.add("paint", plate([[-2.98, 1.53], [-1.98, 1.95], [-1.9, 1.99], [-3.02, 1.57]], -1.7, -.08, .012));
  k.add("paint", plate([[-2.98, 1.53], [-1.98, 1.95], [-1.9, 1.99], [-3.02, 1.57]], .08, 1.7, .012));
  // Spare track shoes and tow points on the nose.
  const shoe = linkShape();
  for (let i = 0; i < 5; i++) k.add("steel", shoe, at(0, 0, 0, -.4).multiply(at(0, 0, 0, Math.PI, Math.PI / 2, 0, .8)).setPosition(-.92 + i * .46, 1.81, -2.42));
  for (const x of [-.72, .72]) {
    k.add("steel", box(.14, .3, .2, .02), at(x, 1.02, -3.05));
    k.add("steel", pipe(.13, .075, .07, 14), lie("x").setPosition(x, .96, -3.2));
  }
  // Skirts: five separate paintable plates each side with bolted straps.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -2.18 + i * 1.09, low = i === 0 || i === 4 ? .98 : .84;
      const out = [[z - .52, low + (i === 0 ? .22 : 0)], [z - .38, low], [z + .38, low], [z + .52, low + (i === 4 ? .22 : 0)], [z + .52, 1.72], [z - .52, 1.72]];
      k.add(i === 2 ? "armor" : "paint", plate(out, s > 0 ? 1.88 : -1.945, s > 0 ? 1.945 : -1.88, .014));
      k.add("steel", box(.03, .72, .07, .008), at(s * 1.955, 1.32, z - .33));
      k.add("steel", box(.03, .72, .07, .008), at(s * 1.955, 1.32, z + .33));
      for (const dz of [-.33, .33]) for (const y of [1.06, 1.32, 1.58]) bolt(s * 1.968, y, z + dz, s > 0 ? "x" : "-x", .022);
    }
    // Fender lip, grab rail and mud flaps.
    k.add("steel", box(.12, .05, 5.9, .014), at(s * 1.86, 1.94, .1));
    k.add("rubber", box(.62, .5, .04, .012), at(s * TRACK_X, 1.18, 3.17, -.12));
    for (let i = 0; i < 4; i++) k.rod("steel", [s * 1.8, 2.0, -1.4 + i * 1.3], [s * 1.8, 2.16, -1.4 + i * 1.3], .018);
    k.rod("steel", [s * 1.8, 2.16, -1.5], [s * 1.8, 2.16, 2.6], .02, 8);
    // Stowage: jerry cans, a tool chest and a coiled tow cable.
    for (let i = 0; i < 3; i++) {
      const z = 1.05 + i * .24;
      k.add(i === 1 ? "paint" : "armor", box(.36, .46, .19, .035), at(s * 1.5, 2.17, z));
      k.add("steel", pipe(.045, .025, .1, 8), lie("x").setPosition(s * 1.5, 2.42, z));
    }
    k.add("armor", box(.52, .34, .92, .03), at(s * 1.46, 2.1, -.62));
    k.add("steel", box(.54, .03, .94, .008), at(s * 1.46, 2.17, -.62));
    for (const z of [-.86, -.38]) k.add("brass", box(.03, .09, .08, .008), at(s * 1.735, 2.12, z));
    for (let i = 0; i < 3; i++) k.add("steel", lathe(Array.from({ length: 9 }, (_, j) => { const a = j / 8 * Math.PI * 2; return [.17 + .03 * Math.cos(a), .03 * Math.sin(a)]; }), 16, true), at(s * 1.46, 1.99 + i * .055, .32));
  }

  // --- Running gear -------------------------------------------------------
  for (const s of [-1, 1]) {
    const face = lie("x");
    for (let i = 0; i < 6; i++) {
      const z = -2.0 + i * .8;
      k.add("rubber", lathe([[.31, -.24], [.4, -.24], [.43, -.2], [.43, -.045], [.4, -.03], [.34, -.03], [.34, .03], [.4, .03], [.43, .045], [.43, .2], [.4, .24], [.31, .24]], 26), face.clone().setPosition(s * TRACK_X, .5, z));
      k.add("steel", lathe([[0, .19], [.09, .19], [.12, .12], [.24, .09], [.28, .17], [.325, .17], [.325, -.17], [.28, -.17], [0, -.12]], 26), (s > 0 ? lie("x").multiply(at(0, 0, 0, Math.PI)) : lie("x")).setPosition(s * TRACK_X, .5, z));
      for (let b = 0; b < 8; b++) { const a = b / 8 * Math.PI * 2; bolt(s * (TRACK_X + .115), .5 + Math.sin(a) * .185, z + Math.cos(a) * .185, s > 0 ? "x" : "-x", .024); }
      // Swing arm.
      k.bar("armor", [s * 1.16, .82, z + .34], [s * 1.16, .52, z], .14, .1, .02);
    }
    for (const z of [-1.3, 0, 1.3]) k.add("steel", drum(.13, .5, 16, .02), lie("x").setPosition(s * TRACK_X, 1.05, z));
    // Drive sprocket and idler get their own spinning groups below.
  }

  // --- Cab ----------------------------------------------------------------
  const cab = [[-1.92, 1.95], [-1.62, 2.72], [-1.42, 2.9], [-.42, 2.9], [-.34, 2.72], [-.34, 1.95]];
  k.add("paint", plate(cab, -.98, .98, .045));
  k.add("armor", plate([[-1.66, 2.86], [-1.5, 3.0], [-.34, 3.0], [-.3, 2.86]], -1.04, 1.04, .025));
  // Windshield panes behind a slatted guard.
  const slope = Math.atan2(.3, .77);
  for (const x of [-.49, .49]) {
    k.add("glass", box(.78, .5, .03, .008), at(x, 2.4, -1.782, slope));
    for (const [w, h, dx, dy] of [[.88, .06, 0, .28], [.88, .06, 0, -.28], [.06, .6, .43, 0], [.06, .6, -.43, 0]])
      k.add("armor", box(w, h, .07, .012), at(x + dx, 2.4 + dy * Math.cos(slope), -1.79 + dy * Math.sin(slope), slope));
    for (let i = -1; i <= 1; i++) k.add("steel", box(.8, .022, .05, .006), at(x, 2.4 + i * .125, -1.815 + i * .05, slope));
    for (const dx of [-.4, .4]) for (const dy of [-.28, .28]) bolt(x + dx, 2.4 + dy * .93, -1.832 + dy * .36, "-z", .02);
  }
  for (const s of [-1, 1]) {
    k.add("glass", box(.03, .34, .56, .008), at(s * .985, 2.5, -1.02));
    for (const [h, d, y, z] of [[.05, .66, .2, 0], [.05, .66, -.2, 0], [.44, .05, 0, .31], [.44, .05, 0, -.31]]) k.add("armor", box(.06, h, d, .01), at(s * .99, 2.5 + y, -1.02 + z));
    k.add("steel", box(.05, .05, .2, .012), at(s * 1.01, 2.16, -.62));
    for (const y of [2.05, 2.74]) k.add("steel", drum(.035, .14, 8), at(s * 1.0, y, -.5));
    // Steps and wing mirrors.
    for (let i = 0; i < 2; i++) k.add("steel", box(.34, .03, .3, .008), at(s * 1.2, 2.02 + i * .3, -1.02 + i * .1));
    k.rod("steel", [s * .98, 2.72, -1.6], [s * 1.32, 2.66, -1.86], .016);
    k.add("armor", box(.05, .3, .18, .02), at(s * 1.34, 2.62, -1.88));
    // Roll cage: hoops, spine and diagonal braces.
    const x = s * 1.16;
    k.rod("steel", [x, 1.95, -2.02], [x, 3.12, -1.64], .042, 10); k.rod("steel", [x, 3.12, -1.64], [x, 3.14, -.22], .042, 10);
    k.rod("steel", [x, 3.14, -.22], [x, 1.95, -.08], .042, 10); k.rod("steel", [x, 1.98, -1.98], [x, 3.12, -.3], .03, 8);
    for (const p of [[x, 3.12, -1.64], [x, 3.14, -.22]]) k.add("steel", ball(.05, 8, 5), at(...p));
    for (const z of [-2.02, -.08]) { k.add("steel", drum(.1, .04, 12), at(x, 1.965, z)); }
  }
  for (const z of [-1.64, -.93, -.22]) k.rod("steel", [-1.16, 3.13, z], [1.16, 3.13, z], .042, 10);
  // Light bar: four work lamps with bezels and cooling fins, two beacons.
  k.add("armor", box(2.0, .09, .16, .02), at(0, 3.2, -1.58));
  const lamp = (x, y, z, r = .125, tilt = 0) => {
    k.add("armor", lathe([[0, .13], [r * .7, .13], [r * 1.05, .04], [r * 1.12, -.06], [r * .98, -.075], [r * .95, -.03]], 18), at(0, 0, 0, Math.PI / 2 + tilt).setPosition(x, y, z));
    k.add("lamp", lathe([[r * .95, -.035], [r * .5, -.055], [0, -.06]], 18), at(0, 0, 0, Math.PI / 2 + tilt).setPosition(x, y, z));
    for (let i = 0; i < 3; i++) k.add("armor", drum(r * .8, .012, 14, .003), at(0, 0, 0, Math.PI / 2 + tilt).setPosition(x, y, z + .1 + i * .03));
    k.rod("steel", [x, y - r * 1.3, z + .03], [x, y - r * .8, z + .03], .02);
  };
  for (const x of [-.72, -.26, .26, .72]) lamp(x, 3.4, -1.62, .14, .08);
  for (const x of [-1.42, 1.42]) { lamp(x, 1.8, -2.72, .13); k.add("armor", box(.36, .05, .3, .012), at(x, 1.97, -2.66)); }
  for (const x of [-1.02, 1.02]) {
    k.add("armor", drum(.12, .07, 16), at(x, 3.2, -.42));
    k.add("amber", lathe([[.1, 0], [.105, .14], [.08, .2], [0, .225]], 18), at(x, 3.235, -.42));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.rod("steel", [x + Math.cos(a) * .13, 3.2, -.42 + Math.sin(a) * .13], [x + Math.cos(a) * .1, 3.5, -.42 + Math.sin(a) * .1], .009, 6); }
  }
  k.rod("steel", [-.95, 3.0, -.36], [-1.12, 4.7, .06], .011, 6);
  k.add("steel", drum(.035, .12, 8), at(-.95, 3.05, -.36));

  // --- Engine deck --------------------------------------------------------
  k.add("armor", plate([[1.62, 1.95], [1.72, 2.5], [2.86, 2.42], [3.0, 1.95]], -1.0, 1.0, .035));
  for (let i = 0; i < 9; i++) k.add("steel", box(1.5, .035, .06, .008), at(0, 2.5 - i * .0075, 1.86 + i * .105, .55));
  for (let i = 0; i < 7; i++) k.add("steel", box(1.6, .04, .05, .01), at(0, 1.64 + i * .1, 3.06 - Math.max(0, i - 3) * .02, .4));
  for (const s of [-1, 1]) {
    // Exhaust stacks: soot-blackened pipe, perforated shield, glowing throat.
    const x = s * .82, z = 1.42;
    k.add("steel", lathe([[.14, 1.95], [.14, 2.7], [.115, 2.74], [.115, 3.72], [.135, 3.74], [.135, 3.86], [.1, 3.86], [.1, 3.5]], 20), at(x, 0, z));
    k.add("heat", lathe([[.1, 3.8], [.098, 3.45], [0, 3.44]], 16), at(x, 0, z));
    k.add("heat", lathe([[.118, 2.8], [.118, 3.32]], 18), at(x, 0, z));
    for (let ring = 0; ring < 7; ring++) k.add("armor", pipe(.185, .16, .045, 20, .008), at(x, 2.8 + ring * .087, z));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.add("armor", box(.05, .6, .022, .006), at(x + Math.cos(a) * .172, 3.06, z + Math.sin(a) * .172, 0, -a + Math.PI / 2)); }
    k.bar("steel", [x, 2.3, z], [x * .6, 2.3, 1.72], .07, .07);
    k.add("steel", drum(.2, .62, 18, .03), lie("z").setPosition(s * 1.25, 2.18, 2.35));
    for (const dz of [-.2, .2]) k.add("brass", pipe(.212, .19, .04, 18), lie("z").setPosition(s * 1.25, 2.18, 2.35 + dz));
    // Folded hydraulic stabilisers with feet.
    const X = s * 1.72, Z = 2.98;
    k.add("armor", box(.26, .74, .3, .03), at(X * .9, 1.62, Z + .06));
    k.add("chrome", drum(.07, .9, 14, .01), at(X, 1.42, Z + .3));
    k.add("steel", drum(.105, .62, 16, .015), at(X, 1.98, Z + .3));
    k.add("steel", lathe([[0, 0], [.26, 0], [.28, .03], [.28, .07], [.12, .13], [.09, .2], [0, .2]], 18), at(X, .82, Z + .3));
    stripes(k, X - .16, X + .16, 2.34, .1, Z + .3, .24);
    k.rod("rubber", [X, 2.25, Z + .2], [X * .8, 2.3, Z - .3], .022, 6);
    // Tail lights.
    k.add("amber", box(.18, .08, .03, .01), at(s * 1.2, 1.78, 3.12));
  }
  k.add("steel", box(.5, .18, .24, .03), at(0, .98, 3.16)); k.add("steel", pipe(.12, .06, .08, 14), at(0, .98, 3.36));
  k.add("paint", box(.9, .34, .04, .012), at(0, 1.24, 3.1));
  // Reversing chevrons, boarding rungs and a tool rack break up the stern plate.
  stripes(k, -1.06, 1.06, .7, .2, 3.0, .05, .4);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) { k.rod("steel", [s * .62, 1.08 + i * .2, 3.17], [s * 1.0, 1.08 + i * .2, 3.17], .018, 8); for (const x of [.62, 1.0]) k.rod("steel", [s * x, 1.08 + i * .2, 3.17], [s * x, 1.08 + i * .2, 3.05], .015, 6); }
    k.add("rubber", box(.3, .3, .1, .03), at(s * 1.5, 1.68, 3.14)); for (const y of [1.6, 1.76]) k.add("steel", box(.32, .025, .12, .006), at(s * 1.5, y, 3.14));
    for (const y of [1.55, 1.84]) for (const x of [.1, .5, 1.75]) bolt(s * x, y, 3.11, "z");
  }
  emit(k, rig);

  // --- Track belts: rewritten along the loop each frame ---------------------
  const path = loop(), count = Math.round(path.total / LINK), pitch = path.total / count, belts = [];
  for (const s of [-1, 1]) {
    const kit = new Kit();
    for (let i = 0; i < (instanced ? 1 : count); i++) kit.add("rubber", shoe, at());
    const g = kit.geometry("rubber", .5), mesh = instanced ? new T.InstancedMesh(g.scale(1, -1, 1), m.track, count) : new T.Mesh(g, m.track);
    mesh.name = s < 0 ? "Left Track" : "Right Track"; mesh.castShadow = mesh.receiveShadow = true;
    g.attributes.position.setUsage(T.DynamicDrawUsage); g.attributes.normal.setUsage(T.DynamicDrawUsage);
    rig.add(mesh); belts.push({ g, mesh, x: s * TRACK_X });
  }
  const size = shoe.p.length / 3;
  const link = new T.Matrix4();
  function roll(distance) {
    for (const { g, x, mesh } of belts) {
      // The live rig uploads a matrix per shoe instead of rewriting the tracks.
      if (instanced) {
        for (let i = 0; i < count; i++) {
          const q = path.sample(i * pitch - distance);
          mesh.setMatrixAt(i, link.makeRotationX(-q.angle).setPosition(x, q.y + .09, q.z));
        }
        mesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      let o = 0;
      for (let i = 0; i < count; i++) {
        const q = path.sample(i * pitch - distance), c = Math.cos(q.angle), d = Math.sin(q.angle);
        for (let v = 0; v < size; v++, o += 3) {
          // Local link: +y points into the loop, z runs along the belt.
          const lx = shoe.p[v * 3], ly = shoe.p[v * 3 + 1], lz = shoe.p[v * 3 + 2], a = shoe.n[v * 3 + 1], b = shoe.n[v * 3 + 2];
          p[o] = x + lx; p[o + 2] = q.z + lz * c + ly * d; p[o + 1] = q.y + .09 + lz * d - ly * c;
          n[o] = shoe.n[v * 3]; n[o + 2] = b * c + a * d; n[o + 1] = b * d - a * c;
        }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    }
    for (const w of spinners) w.rotation.x = -distance / .42;
  }
  // The loop mirrors links (determinant -1), so flip their winding once.
  for (const { g } of belts) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]]; }

  const spinners = [];
  for (const s of [-1, 1]) for (const [y, z, teeth, name] of [[.78, 2.62, 12, "Sprocket"], [.8, -2.68, 0, "Idler"]]) {
    const w = new Kit(), g = new T.Group();
    w.add("steel", lathe([[0, .22], [.1, .22], [.13, .14], [.3, .12], [.34, .2], [.39, .2], [.39, -.2], [.34, -.2], [.3, -.12], [0, -.12]], 24), lie("x"));
    for (let i = 0; i < teeth; i++) { const a = i / teeth * Math.PI * 2; for (const x of [-.16, .16]) w.add("steel", plate([[-.05, .36], [.05, .36], [.022, .47], [-.022, .47]], x - .03, x + .03, .008), at(0, 0, 0, a)); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; for (const x of [-.13, .13]) w.add(teeth ? "paint" : "armor", box(.03, .1, .1, .012), at(x, Math.sin(a) * .22, Math.cos(a) * .22, -a)); }
    emit(w, g, name + " ");
    g.position.set(s * TRACK_X, y, z);
    rig.add(g); spinners.push(g);
  }

  // --- Turret and siege mortar -------------------------------------------
  const turret = new T.Group(), t = new Kit();
  turret.name = "Turret"; turret.position.set(0, 1.92, .66);
  t.add("steel", lathe([[0, .2], [.82, .2], [.88, .16], [.88, .04], [.96, .02], [.96, -.02]], 40), at());
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; t.add("steel", lathe([[0, .024], [.02, .024], [.028, .01], [.028, -.01]], 6), at(Math.cos(a) * .92, .03, Math.sin(a) * .92)); }
  t.add("armor", plate([[-.72, .2], [-.86, .52], [-.62, .84], [.72, .84], [.98, .5], [.86, .2]], -.7, .7, .04));
  for (const s of [-1, 1]) {
    // Slab cheeks in the livery colour, standing proud on bolts.
    t.add("paint", plate([[-.78, .26], [-.92, .56], [-.5, 1.42], [.2, 1.56], [.62, 1.3], [.72, .3]], s > 0 ? .72 : -.86, s > 0 ? .86 : -.72, .025));
    for (const [z, y] of [[-.7, .42], [-.52, 1.1], [.1, 1.42], [.5, 1.16], [.56, .42]]) t.add("steel", lathe([[0, .03], [.032, .03], [.045, .012], [.045, -.01]], 6), (s > 0 ? at(0, 0, 0, 0, 0, -Math.PI / 2) : at(0, 0, 0, 0, 0, Math.PI / 2)).setPosition(s * .87, y, z));
    t.add("steel", lathe([[0, .06], [.13, .06], [.18, .03], [.2, -.04]], 24), (s > 0 ? at(0, 0, 0, 0, 0, -Math.PI / 2) : at(0, 0, 0, 0, 0, Math.PI / 2)).setPosition(s * .88, 1.12, -.02));
    // Elevation rams.
    t.add("steel", drum(.08, .6, 14), at(s * .5, .92, -.72, .7)); t.add("chrome", drum(.05, .5, 12), at(s * .5, 1.24, -.99, .7));
    // Ready rounds racked on the bustle.
    for (let i = 0; i < 3; i++) t.add(i % 2 ? "brass" : "steel", lathe([[0, -.3], [.1, -.3], [.11, -.27], [.11, .12], [.07, .26], [0, .34]], 14), at(s * (.2 + i * .19), .66, 1.12, .12));
    t.rod("steel", [s * .74, .42, 1.02], [s * .74, .9, 1.02], .025);
  }
  t.rod("steel", [-.74, .86, 1.24], [.74, .86, 1.24], .025); t.rod("steel", [-.74, .46, 1.28], [.74, .46, 1.28], .025);
  t.add("armor", box(1.5, .05, .5, .012), at(0, .34, 1.12));
  emit(t, turret, "Turret ");
  rig.add(turret);
  const mortar = new T.Group(), b = new Kit();
  mortar.name = "Siege Mortar"; mortar.position.set(0, 1.12, -.02);
  // The barrel runs along -z: jacket, stepped tube, fluted brake and a dark bore.
  const bore = at(0, 0, 0, -Math.PI / 2);
  b.add("armor", lathe([[0, -.86], [.3, -.86], [.4, -.78], [.42, -.2], [.42, .5], [.37, .56], [.36, 1.1]], 32), bore);
  b.add("steel", lathe([[.33, 1.08], [.33, 2.1], [.35, 2.12], [.35, 2.2], [.42, 2.24], [.44, 2.3], [.44, 2.86], [.41, 2.92], [.3, 2.92], [.27, 2.88], [.27, 1.7], [0, 1.7]], 32), bore);
  for (const y of [.0, .28, 1.3, 1.62]) b.add("steel", pipe(y > 1 ? .365 : .45, .3, .07, 32, .012), bore.clone().multiply(at(0, y, 0)));
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; b.add("armor", box(.09, .34, .05, .014), bore.clone().multiply(at(Math.cos(a) * .44, 2.58, Math.sin(a) * .44, 0, -a + Math.PI / 2))); }
  b.add("paint", pipe(.455, .4, .3, 32, .02), bore.clone().multiply(at(0, .72 - .3, 0)));
  for (const s of [-1, 1]) {
    b.add("steel", drum(.11, 1.5, 18, .015), bore.clone().multiply(at(s * .36, .72, -.36)));
    b.add("chrome", drum(.07, .7, 14, .01), bore.clone().multiply(at(s * .36, 1.72, -.36)));
    b.add("steel", box(.2, .12, .16, .02), bore.clone().multiply(at(s * .36, 2.08, -.34)));
    b.add("steel", drum(.17, .34, 22, .02), lie("x").setPosition(s * .56, 0, 0));
    b.rod("rubber", [s * .3, .3, .5], [s * .62, -.1, .3], .025, 6);
  }
  b.add("steel", box(.46, .5, .3, .04), at(0, 0, .92)); b.add("brass", drum(.05, .4, 10), lie("x").setPosition(.3, .12, .95));
  emit(b, mortar, "Mortar ");
  turret.add(mortar);

  // --- Battering plow ------------------------------------------------------
  const plow = new T.Group(), q = new Kit();
  plow.name = "Battering Plow"; plow.position.set(0, 1.0, -3.0);
  const curve = [[-.98, -.78], [-1.13, -.5], [-1.16, -.1], [-1.1, .28], [-.98, .52]];
  for (const s of [-1, 1]) {
    // Two swept wings built from bolted vertical segments.
    for (let i = 0; i < 6; i++) {
      const x0 = i * .34, sweep = x0 * .42, m4 = new T.Matrix4().makeTranslation(0, 0, sweep);
      const front = curve.map(([z, y]) => [z, y]), back = curve.map(([z, y]) => [z + .11, y]).reverse();
      for (let j = 0; j < front.length - 1; j++)
        q.add("steel", plate([front[j], front[j + 1], back[back.length - 2 - j], back[back.length - 1 - j]], s > 0 ? x0 + .005 : -x0 - .335, s > 0 ? x0 + .335 : -x0 - .005, .008), m4);
      q.add("armor", box(.07, 1.12, .16, .015), at(s * (x0 + .17), -.1, -.93 + sweep));
      for (const y of [-.4, .05, .38]) q.add("steel", lathe([[0, .03], [.026, .03], [.036, .01], [.036, -.01]], 6), at(0, 0, 0, -Math.PI / 2).setPosition(s * (x0 + .06), y, -1.135 + sweep + Math.abs(y) * .06));
      // Forged spikes.
      q.add("steel", lathe([[0, .56], [.02, .5], [.085, .06], [.12, .04], [.12, -.04]], 12), at(0, 0, 0, -Math.PI / 2).setPosition(s * (x0 + .2), -.52, -1.12 + sweep));
      if (i % 2 === 0) q.add("steel", lathe([[0, .4], [.018, .36], [.07, .05], [.1, .03], [.1, -.03]], 10), at(0, 0, 0, -Math.PI / 2 + .25).setPosition(s * (x0 + .2), .16, -1.12 + sweep));
      for (let j = 0; j < 2; j++) q.add("hazard", box(.172, .14, .16, .01), at(s * (x0 + .085 + j * .17), .58, -.94 + sweep, 0, -s * .39), (i * 2 + j) % 2 ? 0x16130f : 0xe9a50c);
      q.add("steel", box(.36, .12, .2, .015), at(s * (x0 + .17), -.8, -.95 + sweep, 0, -s * .39));
    }
    q.add("paint", plate([[-.2, -.42], [.1, -.5], [.1, .34], [-.24, .44]], s > 0 ? 2.02 : -2.08, s > 0 ? 2.08 : -2.02, .015));
    // Push arms and hydraulic rams back to the hull.
    q.bar("armor", [s * .82, -.42, -.62], [s * .82, -.38, .42], .2, .16, .025);
    q.add("steel", drum(.095, .62, 16), at(s * .46, .12, .12, 1.2)); q.add("chrome", drum(.06, .62, 14), at(s * .46, -.08, -.4, 1.2));
    q.rod("rubber", [s * .46, .24, .3], [s * .3, .42, .5], .02, 6);
  }
  q.add("steel", plate([[-1.36, -.8], [-1.0, -.8], [-1.0, .62], [-1.16, .66]], -.09, .09, .02));
  emit(q, plow, "Plow ");
  rig.add(plow);

  // A plain property, not userData: exporters must not serialise the live parts.
  rig.parts = { turret, mortar, plow, roll, materials: m };
  roll(0);
  return rig;
}
