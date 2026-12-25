// Folds a chapter into a handful of draws. All stone is one multi-draw, and so
// are all leaves and all lamps. Falling water is one mesh and the two sprites,
// with their cloth, are another. Every multi-draw picks its own pieces for each
// camera and for the sun, so a split view costs one draw per kind and per eye.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cascade, coat } from "./shaders.js";

const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), eye = new THREE.Vector3(), glow = new THREE.Vector4();

/**
 * Pieces: { geometry, source?, reach?, near?, cast?, lamp? }. A source is the
 * object a piece rides on: its place and visibility are read once per frame.
 * reach is how far off the piece still shows, near(camera) any other rule.
 */
class Gathered extends THREE.BatchedMesh {
  constructor(name, material, pieces) {
    const shapes = new Set(pieces.map(p => p.geometry));
    let vertices = 0, indices = 0;
    for (const g of shapes) { vertices += g.attributes.position.count; indices += g.index.count; }
    super(pieces.length, vertices, indices, material);
    this.name = name;
    this.frustumCulled = this.perObjectFrustumCulled = this.sortObjects = this.matrixAutoUpdate = false;
    this.receiveShadow = true;
    const ids = new Map();
    for (const g of shapes) { if (!g.boundingSphere) g.computeBoundingSphere(); ids.set(g, this.addGeometry(g)); }
    this.pieces = pieces.map(p => {
      const ball = p.geometry.boundingSphere, id = this.addInstance(ids.get(p.geometry));
      if (p.lamp) this.setColorAt(id, glow.set(1, 1, 1, 0));
      return { ...p, id, ball, bound: ball.clone(), place: new THREE.Matrix4(), on: true, geometry: null };
    });
    this.moving = this.pieces.filter(p => p.source);
    for (const g of shapes) g.dispose();
  }
  /** Once per frame, after the world matrices are up to date. */
  follow() {
    for (const p of this.moving) {
      p.on = true;
      for (let o = p.source; p.on && o; o = o.parent) p.on = o.visible;
      if (!p.on) continue;
      const m = p.source.matrixWorld;
      if (!p.place.equals(m)) { p.place.copy(m); p.bound.copy(p.ball).applyMatrix4(m); this.setMatrixAt(p.id, m); }
      if (p.lamp) { // colour, and heat packed into the alpha: idle in thousands, power below
        const { color: c, idle, power } = p.source;
        this.setColorAt(p.id, glow.set(c.r, c.g, c.b, Math.round(idle * 1000) + Math.min(.999, power / 8)));
      }
    }
  }
  pick(camera, sun) {
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const p of this.pieces) {
      const { center, radius } = p.bound;
      this.setVisibleAt(p.id, p.on && (sun ? p.cast === true : (!p.near || p.near(eye)) && (!p.reach || eye.distanceToSquared(center) < (p.reach + radius) ** 2)) && frustum.intersectsSphere(p.bound));
    }
  }
  onBeforeRender(renderer, scene, camera, geometry, material) { this.pick(camera, false); super.onBeforeRender(renderer, scene, camera, geometry, material); }
  onBeforeShadow(renderer, object, camera, sun, geometry, material) { this.pick(sun, true); super.onBeforeShadow(renderer, object, camera, sun, geometry, material); }
}

export function gather(root, name, material, pieces) {
  const m = new Gathered(name, material, pieces);
  root.add(m);
  return m;
}

/** BatchedMesh cannot flip its winding for a mirrored piece, so flip it here. */
function unmirror(o) {
  if (o.matrixWorld.determinant() >= 0) return;
  const a = o.geometry.index.array;
  for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
}

/** Fixed masonry in slices, then every loose mesh made of stone, near to far. */
export function stonework(root, stone, slices) {
  const pieces = [];
  for (const { group, ...rule } of slices) for (const m of group.children) {
    const { depth } = m.userData, near = rule.far && (e => depth <= e.z + 6 && depth >= e.z - rule.far(e));
    pieces.push({ geometry: m.geometry, near, cast: rule.cast, depth: rule.last ? -1e4 : depth });
  }
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || o.material !== stone) return;
    let giant = o;
    while (giant && giant.name !== "Guardian") giant = giant.parent;
    unmirror(o); o.material = null; o.layers.disableAll(); // only a place from now on
    pieces.push({ geometry: o.geometry, source: o, reach: giant ? 160 : 40, cast: Boolean(giant), depth: o.matrixWorld.elements[14] });
  });
  const m = gather(root, "Stone", stone, pieces.sort((a, b) => b.depth - a.depth));
  m.castShadow = true;
  m.renderOrder = 1; // after leaves and sprites, so what they hide is never shaded
  return m;
}

/** Crystals, lamps, flames and eyes, each with its own colour and heat. */
export function lanterns(root, material) {
  const pieces = [];
  root.traverse(o => {
    if (!o.isLamp) return;
    for (const name of ["tint", "aux"]) o.geometry.deleteAttribute(name);
    pieces.push({ geometry: o.geometry, source: o, reach: o.name.startsWith("guardian") ? 160 : 40, lamp: true });
  });
  if (!pieces.length) return null;
  root.updateMatrixWorld(true);
  const m = gather(root, "Lamps", material, pieces);
  m.receiveShadow = false;
  return m;
}

/** What is left on its own: water, seals, glass. Out of sight, out of the frame. */
export function nearby(root, cameraPasses) {
  const list = [], bound = new THREE.Sphere();
  root.traverse(o => {
    const u = o.material?.uniforms;
    if (o.isMesh && (u?.uFill || u?.uGrow || u?.uShore || o.userData.near)) { o.geometry.computeBoundingSphere(); list.push(o); }
  });
  cameraPasses.push(camera => {
    for (const o of list) {
      bound.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (camera.position.distanceTo(bound.center) < 36 + bound.radius) o.layers.enable(0); else o.layers.disableAll();
    }
  });
}

/**
 * A strip of running water, uv.y along the flow. Its look sits in the vertices,
 * so all of them share one draw. Valve 0 is always open, the others follow
 * uValve and let the flood out.
 */
export function stream(geometry, { speed = 1.5, scale = [6, 2], solid = 0, tint = "#8fd6de", valve = 0 }) {
  const n = geometry.attributes.position.count, flow = new Float32Array(n * 4), dye = new Float32Array(n * 4), c = new THREE.Color(tint);
  for (let i = 0; i < n; i++) { flow.set([...scale, speed, solid], i * 4); dye.set([c.r, c.g, c.b, valve], i * 4); }
  geometry.setAttribute("flow", new THREE.BufferAttribute(flow, 4)); geometry.setAttribute("dye", new THREE.BufferAttribute(dye, 4));
  return geometry;
}
export function waterfalls(root, U, streams, valves) {
  if (!streams.length) return;
  const m = new THREE.Mesh(mergeGeometries(streams), cascade(U));
  m.material.uniforms.uValve.value = valves;
  m.name = "Running water"; m.renderOrder = 3; m.frustumCulled = false;
  for (const g of streams) g.dispose();
  root.add(m);
}

/**
 * Pip, Lumi and their cloth as one skinned mesh. The model viewer keeps the
 * original hierarchy. In play each part is rigidly attached to one joint, and
 * the cloth hangs from a joint that never moves, in world space.
 * silks: [{ hero, geometry }] with positions their springs will write.
 */
export function bindSprites(rigs, silks, U) {
  const joints = [], pieces = [], starts = [];
  const add = (g, joint, hero, rough, metal, skin, lamp, silk) => {
    const n = g.attributes.position.count, id = joints.push(joint) - 1;
    const fill = (Type, values, normalized) => { const a = new Type(n * 4); for (let i = 0; i < n; i++) a.set(values, i * 4); return new THREE.BufferAttribute(a, 4, normalized); };
    g.setAttribute("skinIndex", fill(Uint16Array, [id, 0, 0, 0])); g.setAttribute("skinWeight", fill(Uint8Array, [1, 0, 0, 0]));
    g.setAttribute("surface", fill(Uint8Array, [rough * 255, metal * 255, skin * 255, lamp * 255], true)); g.setAttribute("part", fill(Uint8Array, [hero, silk, 0, 0]));
    pieces.push(g);
  };
  for (const { root, materials, hero } of rigs) root.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material;
    add(o.geometry, o, hero, m.roughness, m.metalness, +(m === materials.skin), +(m === materials.glow), 0);
    o.visible = false;
  });
  const still = new THREE.Object3D();
  let at = pieces.reduce((n, g) => n + g.attributes.position.count, 0);
  const first = at;
  for (const { hero, geometry } of silks) { starts.push(at); at += geometry.attributes.position.count; add(geometry, still, hero, .6, 0, 0, 0, 1); }

  const skin = rigs.map(r => r.materials.skin.emissive), lamp = rigs.map(r => r.materials.glow.emissive), base = [skin, lamp].map(list => list.map(c => c.clone()));
  const mesh = new THREE.SkinnedMesh(mergeGeometries(pieces), coat(U, { skin, lamp }));
  // Input vertices are already in joint space. The transforms of hidden
  // source nodes still follow the actor, including its squash and stretch.
  mesh.bind(new THREE.Skeleton(joints, joints.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.name = "Sprites";
  mesh.onBeforeRender = () => rigs.forEach(({ materials: m }, i) => {
    skin[i].copy(base[0][i]).multiplyScalar(m.skin.emissiveIntensity); lamp[i].copy(base[1][i]).multiplyScalar(m.glow.emissiveIntensity);
  });
  const { position, normal } = mesh.geometry.attributes;
  for (const a of [position, normal]) a.setUsage(THREE.DynamicDrawUsage);
  return { mesh, starts, position, normal,
    /** Sends only the cloth. The bodies never change. */
    flush() { for (const a of [position, normal]) { a.clearUpdateRanges(); a.addUpdateRange(first * 3, (at - first) * 3); a.needsUpdate = true; } } };
}
