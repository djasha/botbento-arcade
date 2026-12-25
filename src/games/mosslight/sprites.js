// Pip, Lumi and the way lantern as articulated Three.js groups. The meshes come
// from Blender by way of rig-data.js, so Node, the offline page, the exported
// GLB and the game all show the same two sprites. No DOM and no renderer here.
import * as THREE from "three";
import { data, parts } from "./rig-data.js";
import { meta } from "./meta.js";

export const table = Object.fromEntries(parts.map(p => [p.name, p]));
const linear = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
let bytes = null;
const cache = new Map();

/** One part's geometry about its own pivot. Callers own the returned copy. */
export function partGeometry(name) {
  let g = cache.get(name);
  if (!g) {
    const p = table[name];
    bytes ??= Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const view = new DataView(bytes.buffer), { n, t } = p;
    let at = p.at;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = new Uint16Array(t);
    for (let i = 0; i < n * 3; i++, at += 2) pos[i] = view.getInt16(at, true) / 32767 * p.span;
    for (let i = 0; i < n * 3; i++, at++) nor[i] = view.getInt8(at) / 127;
    for (let i = 0; i < n * 3; i++, at++) col[i] = linear[bytes[at]];
    for (let i = 0, v = 0; i < t; i++, at += 2) idx[i] = v += view.getInt16(at, true);
    for (let i = 0; i < n * 3; i += 3) {
      const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
      nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
    }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    cache.set(name, g);
  }
  return g.clone();
}

const standard = (color, o) => new THREE.MeshStandardMaterial({ color, vertexColors: true, ...o });
export function spriteMaterials(hero = 0) {
  const warm = hero ? "#7ff5e2" : "#ffb14a";
  return {
    cloth: standard("#ffffff", { roughness: .82 }),
    skin: standard("#ffffff", { roughness: .55, emissive: hero ? "#5fa8b8" : "#c9703a", emissiveIntensity: .16 }),
    petal: standard("#ffffff", { roughness: .5, emissive: hero ? "#1b7f86" : "#803010", emissiveIntensity: .14, side: THREE.DoubleSide }),
    eye: standard("#ffffff", { roughness: .12 }),
    gold: standard("#ffffff", { roughness: .3, metalness: .82 }),
    glow: standard("#ffffff", { roughness: .4, emissive: warm, emissiveIntensity: 1.5 }),
    stone: standard("#ffffff", { roughness: .95 }),
    leaf: standard("#ffffff", { roughness: .8, side: THREE.DoubleSide }),
    glass: standard("#ffffff", { roughness: .08, metalness: 0, transparent: true, forceSinglePass: true, opacity: .28, depthWrite: false, emissive: "#ffb75a", emissiveIntensity: .35, side: THREE.DoubleSide }),
    flame: standard("#ffffff", { roughness: .5, emissive: "#ff9d3a", emissiveIntensity: 1.9 }),
  };
}

/** Builds the node tree below `rootName`. Returns the group and a name lookup. */
export function assemble(rootName, materials) {
  const nodes = {};
  let root = null;
  for (const p of parts) {
    if (p.name !== rootName && !(p.parent in nodes)) continue;
    const o = p.mat ? new THREE.Mesh(partGeometry(p.name), materials[p.mat]) : new THREE.Group();
    o.name = p.name;
    nodes[p.name] = o;
    if (p.name === rootName) { root = o; continue; }
    const up = table[p.parent].pivot;
    o.position.set(p.pivot[0] - up[0], p.pivot[1] - up[1], p.pivot[2] - up[2]);
    o.userData.rest = o.position.clone();
    nodes[p.parent].add(o);
  }
  return { root, nodes };
}

/** Repaint Pip's coat for a custom accent, keeping the baked shading. */
function repaint(nodes, accent) {
  if (!accent || accent.toLowerCase() === meta.accent) return;
  const tint = new THREE.Color(accent);
  for (const name of ["pipHood", "pipTunic", "pipEarL", "pipEarR", "pipArmL", "pipArmR"]) {
    const c = nodes[name].geometry.attributes.color;
    for (let i = 0; i < c.count; i++) {
      const r = c.getX(i), g = c.getY(i), b = c.getZ(i), light = Math.max(r, g, b);
      // Cream trim and mittens stay as they are.
      const k = Math.min(1, Math.max(0, (light - b) / (light || 1) - .45) * 3) * .85;
      c.setXYZ(i, r + (tint.r * light - r) * k, g + (tint.g * light - g) * k, b + (tint.b * light - b) * k);
    }
  }
}

export function createSprite(hero, accent) {
  const id = hero ? "lumi" : "pip", materials = spriteMaterials(hero);
  const rig = assemble(id, materials);
  if (!hero) repaint(rig.nodes, accent);
  return { ...rig, id, hero, materials };
}

/** A cloth strip through the given points, for the model's scarf and ribbons. */
export function ribbon(points, width, from, to, material, steps = 22) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const pos = [], col = [], idx = [], a = new THREE.Color(from), b = new THREE.Color(to), side = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = curve.getPointAt(t), d = curve.getTangentAt(t);
    side.set(0, 1, 0).cross(d).normalize().multiplyScalar(.35).add(new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y)).normalize();
    const w = width * (t < .85 ? .75 + .25 * t : 1 - .5 * ((t - .85) / .15) ** 2) / 2;
    c.copy(a).lerp(b, t);
    for (const s of [-1, 1]) { pos.push(p.x + side.x * w * s, p.y + side.y * w * s, p.z + side.z * w * s); col.push(c.r, c.g, c.b); }
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

const pose = (nodes, name, x, y = 0, z = 0) => nodes[name].rotation.set(x, y, z);

/** The gallery model: both sprites on a mossy plinth, sharing one lantern. */
export function createAsset(accent = meta.accent) {
  const root = new THREE.Group();
  root.name = "Mosslight_Two_Lanterns";
  const shared = spriteMaterials(0), base = assemble("plinth", shared).root, lamp = assemble("lantern", shared).root;
  lamp.position.set(0, .38, -.28);
  lamp.scale.setScalar(1.12);
  root.add(base, lamp);

  const pip = createSprite(0, accent), lumi = createSprite(1);
  pip.root.position.set(-.62, .37, .22); pip.root.rotation.y = .34;
  lumi.root.position.set(.62, .37, .22); lumi.root.rotation.y = -.34;
  pose(pip.nodes, "pipHead", -.06, .22, .1); pose(lumi.nodes, "lumiHead", -.06, -.22, -.1);
  pose(pip.nodes, "pipArmL", -.5, 0, .75); pose(pip.nodes, "pipArmR", .12, 0, -.12);
  pose(lumi.nodes, "lumiArmR", -.5, 0, -.75); pose(lumi.nodes, "lumiArmL", .12, 0, .12);
  pose(pip.nodes, "pipEarL", .1, 0, -.12); pose(pip.nodes, "pipEarR", -.05, 0, .2);
  pip.root.add(ribbon([[.06, .665, -.21], [.12, .62, -.38], [.02, .60, -.56], [.12, .52, -.74], [.04, .40, -.90]], .17, "#ffb648", "#ff6a3a", pip.materials.petal));
  for (const s of [-1, 1]) {
    lumi.root.add(ribbon([[s * .14, .68, -.17], [s * .26, .66, -.34], [s * .20, .56, -.50], [s * .34, .44, -.62], [s * .30, .28, -.74]], .09, "#d8fff6", "#38d9c0", lumi.materials.petal));
  }
  root.add(pip.root, lumi.root);
  root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return root;
}
