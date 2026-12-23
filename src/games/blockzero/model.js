// The shareable 3D model: an operator holding a carbine, posed and baked into
// plain coloured geometry. Works in Node without a canvas, network or art.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function createAsset(accent = "#ff7a3d") {
  const paint = new THREE.Color(accent), glow = paint.clone().lerp(new THREE.Color(1, 1, 1), .35), kits = {
    armor: { color: paint, roughness: .46, metalness: .18 }, cloth: { color: 0x3a4138, roughness: .94 }, trousers: { color: 0x9b8663, roughness: .95 }, dark: { color: 0x17191c, roughness: .72 }, leather: { color: 0x5d3a24, roughness: .7 },
    steel: { color: 0x343a40, roughness: .34, metalness: .82 }, skin: { color: 0xb97b56, roughness: .68 }, scarf: { color: 0xe9e4d6, roughness: .96 }, weave: { color: 0x14161a, roughness: .96 }, visor: { color: glow, emissive: paint, emissiveIntensity: 1.6, roughness: .18, metalness: .1 },
  }, parts = Object.fromEntries(Object.keys(kits).map(k => [k, []])), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const add = (kind, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); for (const n of Object.keys(g.attributes)) if (n !== "position" && n !== "normal") g.deleteAttribute(n); parts[kind].push(g); };
  // A box with chamfered edges reads as moulded gear instead of a crate.
  const pad = (w, h, d, c = .018) => { const s = new THREE.Shape(), a = w / 2 - c, b = h / 2 - c; s.moveTo(-a, -h / 2); s.lineTo(a, -h / 2); s.lineTo(w / 2, -b); s.lineTo(w / 2, b); s.lineTo(a, h / 2); s.lineTo(-a, h / 2); s.lineTo(-w / 2, b); s.lineTo(-w / 2, -b); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d - c * 1.2, bevelEnabled: true, bevelThickness: c * .6, bevelSize: c * .5, bevelSegments: 2, curveSegments: 2 }).translate(0, 0, -(d - c * 1.2) / 2); };
  const limb = (kind, a, b, r0, r1) => { const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length(), g = new THREE.CapsuleGeometry(1, l, 6, 14); g.scale(1, 1, 1); const at = g.attributes.position; for (let i = 0; i < at.count; i++) { const y = at.getY(i), k = THREE.MathUtils.clamp(y / l + .5, 0, 1), r = r1 + (r0 - r1) * k, cap = y > l / 2 ? y - l / 2 : y < -l / 2 ? y + l / 2 : 0; at.setXYZ(i, at.getX(i) * r, y - cap + cap * r, at.getZ(i) * r); } g.computeVertexNormals(); const f = g.toNonIndexed(); f.applyQuaternion(q.setFromUnitVectors(up, d.clone().negate().normalize())); f.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); for (const n of Object.keys(f.attributes)) if (n !== "position" && n !== "normal") f.deleteAttribute(n); parts[kind].push(f); };
  const lathe = (kind, profile, x, y, z, sx = 1, sz = 1) => { const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28); g.scale(sx, 1, sz); g.computeVertexNormals(); add(kind, g, x, y, z); };

  // Legs in a braced stance, facing +Z.
  for (const s of [-1, 1]) {
    const f = s > 0 ? .13 : -.11, knee = [s * .155, .50, f + .055], hip = [s * .10, .93, -.01], foot = [s * .175, .11, f - .035];
    limb("trousers", hip, knee, .108, .077); limb("trousers", knee, foot, .079, .056); add("dark", pad(.115, .135, .05), knee[0], .50, knee[2] + .072, -.12); add("armor", pad(.085, .085, .03), knee[0], .505, knee[2] + .098, -.12);
    add("leather", pad(.105, .15, .15, .03), foot[0], .135, foot[2] + .01); add("leather", pad(.108, .085, .285, .03), foot[0], .058, foot[2] + .07); add("dark", pad(.114, .03, .295, .01), foot[0], .016, foot[2] + .07); add("dark", pad(.05, .16, .11), s * .215, .76, .01, 0, 0, s * .06);
  }
  // Torso, rig and pouches.
  lathe("cloth", [[.001, 0], [.155, .005], [.168, .10], [.172, .20], [.196, .34], [.205, .44], [.16, .53], [.07, .575], [.001, .58]], 0, .90, -.01, 1.02, .72); add("leather", pad(.35, .055, .25, .02), 0, .965, -.01); add("steel", pad(.055, .042, .015, .006), 0, .965, .122);
  add("dark", pad(.31, .33, .06, .03), 0, 1.265, .125, -.05); add("dark", pad(.32, .36, .06, .03), 0, 1.275, -.155); add("armor", pad(.215, .135, .03, .02), 0, 1.355, .165, -.08); add("armor", pad(.23, .22, .05, .03), 0, 1.30, -.20); for (const y of [1.205, 1.175]) add("cloth", pad(.27, .014, .012, .004), 0, y + .05, .163);
  for (const x of [-.095, 0, .095]) { add("leather", pad(.078, .125, .052, .012), x, 1.135, .172); add("dark", pad(.07, .03, .056, .008), x, 1.195, .174); } for (const s of [-1, 1]) add("dark", pad(.052, .36, .018, .008), s * .108, 1.40, .02, 1.35);
  // Keffiyeh: a draped cowl with a woven net and olive-leaf edge.
  for (let i = 0; i < 4; i++) { const g = new THREE.TorusGeometry(.098 + i * .012, .030, 10, 34); g.rotateX(Math.PI / 2 + .12); add("scarf", g, 0, 1.505 - i * .026, .004 + i * .006); } const fall = pad(.20, .15, .024, .03); add("scarf", fall, .02, 1.405, .158, -.18, 0, .16);
  for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, g = new THREE.BoxGeometry(.006, .085, .006); g.rotateZ(i % 2 ? .5 : -.5); add("weave", g, Math.sin(a) * .150, 1.462, .02 + Math.cos(a) * .148, 0, a, 0); }
  // Head: helmet, headset, glowing visor.
  const skull = new THREE.SphereGeometry(.098, 24, 18); skull.scale(.86, 1.16, 1.02); add("skin", skull, 0, 1.655, .02); const shell = new THREE.SphereGeometry(.125, 30, 14, 0, Math.PI * 2, 0, Math.PI * .54); shell.scale(.94, 1.02, 1.12); add("armor", shell, 0, 1.685, .005); const rim = new THREE.TorusGeometry(.121, .009, 8, 34); rim.scale(.94, 1.12, 1); rim.rotateX(Math.PI / 2); add("dark", rim, 0, 1.672, .005);
  add("visor", pad(.158, .046, .045, .016), 0, 1.655, .108); add("dark", pad(.118, .072, .06, .02), 0, 1.592, .096); add("dark", pad(.05, .044, .03, .008), 0, 1.755, .118, -.4); for (const s of [-1, 1]) { const c = new THREE.CylinderGeometry(.040, .043, .034, 18); c.rotateZ(Math.PI / 2); add("dark", c, s * .116, 1.645, .01); add("armor", pad(.012, .042, .042, .008), s * .137, 1.645, .01); }
  // Arms on the gun.
  const grip = [-.075, 1.285, .245], front = [.045, 1.325, .515]; limb("cloth", [-.205, 1.445, -.02], [-.275, 1.205, .055], .067, .054); limb("cloth", [-.275, 1.205, .055], grip, .055, .040); limb("cloth", [.205, 1.445, 0], [.225, 1.215, .205], .067, .054); limb("cloth", [.225, 1.215, .205], front, .055, .040);
  for (const s of [-1, 1]) { const g = new THREE.SphereGeometry(.088, 18, 10, 0, Math.PI * 2, 0, Math.PI * .56); g.scale(.92, 1, 1.08); add("armor", g, s * .218, 1.445, -.01, 0, 0, -s * .45); } for (const [x, y, z] of [grip, front]) { add("dark", pad(.072, .085, .088, .024), x, y, z); for (let i = 0; i < 4; i++) limb("dark", [x - .030, y + .026 - i * .02, z + .038], [x + .022, y + .026 - i * .02, z + .046], .0115, .010); }
  // Carbine.
  const gun = (kind, g, y, z, rx = 0) => add(kind, g, -.035, 1.34 + y, z, rx), tube = (r, l) => { const c = new THREE.CylinderGeometry(r, r, l, 16); c.rotateX(Math.PI / 2); return c; };
  gun("steel", pad(.045, .075, .25, .008), 0, .32); gun("dark", pad(.05, .056, .24, .012), .008, .555); gun("armor", pad(.054, .026, .16, .006), .012, .555); gun("steel", tube(.010, .20), .012, .76); gun("steel", tube(.017, .085), .012, .86); gun("dark", pad(.038, .20, .066, .008), -.115, .372, .18); gun("dark", pad(.034, .10, .045, .008), -.075, .232, -.32); gun("steel", tube(.015, .15), .006, .13); gun("dark", pad(.040, .11, .10, .014), -.012, .06);
  gun("steel", pad(.022, .014, .40, .004), .044, .44); gun("dark", pad(.044, .012, .075, .004), .056, .34); for (const s of [-1, 1]) add("dark", pad(.006, .052, .05, .002), -.035 + s * .021, 1.425, .345); gun("dark", pad(.048, .007, .05, .002), .110, .345); const lens = new THREE.CircleGeometry(.018, 20); lens.rotateY(Math.PI); add("visor", lens, -.035, 1.424, .335);

  const root = new THREE.Group(); root.name = "Block Zero Operator";
  for (const [kind, list] of Object.entries(parts)) { if (!list.length) continue; const g = mergeGeometries(list), k = kits[kind], n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i); if (v.lengthSq() < 1e-8) v.set(0, 1, 0); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ metalness: 0, ...k })); mesh.name = mesh.material.name = kind; mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); }
  return root;
}
