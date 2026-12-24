// First-person arms. One skinned left arm ships with the art; the right arm is
// its mirror image. Every gun carries solved grips: a wrist transform in gun
// space plus joint angles, so the fingers close on the real surface. Poses mix
// joint by joint, which keeps the hand moving when it lets go of one thing and
// takes the next.
import * as THREE from "three";
import { patchMaterial } from "./world.js";
import { fileUrl, filter as filterTexture } from "./assets.js";

const BONES = ["fore", "wrist", "ring0", "pinky0", "thumb1", "thumb2", "thumb3", "index1", "index2", "index3", "middle1", "middle2", "middle3", "ring1", "ring2", "ring3", "pinky1", "pinky2", "pinky3"], COUNT = BONES.length * 2, FINGERS = ["index", "middle", "ring", "pinky"], RAD = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), v = V(), q = new THREE.Quaternion(), r = new THREE.Quaternion(), m = new THREE.Matrix4(), X = V(), Y = V(), Z = V();
const at = (bone, spread = 0) => BONES.indexOf(bone) * 2 + spread;

/** Orientation from the direction of the knuckles and the way the palm faces. */
export function facing(x, z, out = new THREE.Quaternion()) { X.fromArray(x).normalize(); Z.fromArray(z); Z.addScaledVector(X, -Z.dot(X)).normalize(); return out.setFromRotationMatrix(m.makeBasis(X, Y.crossVectors(Z, X), Z)); }
/** A pose from finger curls in degrees: [knuckle, middle, tip] for the four fingers, then the thumb. */
export function shape(index, middle, ring, pinky, thumb = [4, 10, 16], spread = 8) {
  const a = new Float32Array(COUNT); [index, middle, ring, pinky].forEach((c, f) => c.forEach((deg, j) => { a[at(FINGERS[f] + (j + 1))] = deg; }));
  thumb.forEach((deg, j) => { a[at("thumb" + (j + 1))] = deg; }); a[at("thumb1", 1)] = spread; return a;
}
export const SHAPES = {
  open: shape([12, 18, 8], [14, 20, 9], [17, 23, 10], [20, 26, 12], [0, 6, 8], 14),
  ledge: shape([34, 52, 34], [36, 54, 34], [38, 55, 34], [40, 55, 34], [2, 12, 18], 6),
  tap: shape([16, 26, 12], [30, 48, 24], [42, 60, 30], [48, 62, 32], [4, 14, 20], 10),
};
const pose = () => ({ p: V(), q: new THREE.Quaternion(), a: new Float32Array(COUNT) });

export function createHands({ pack, rig, root }) {
  const src = pack?.hands?.getObjectByName("hands"), data = src?.userData, own = [], tint = { value: new THREE.Vector3(.05, .52, .56) }, solved = new Map(), skins = [];
  const curl = data?.curl.map(c => V(...c)), spread = data?.spread.map(c => V(...c)), rest = V(...(data?.elbow ?? [-1, 0, 0])).normalize();
  let fabric = null, standard = null, look = 0;

  function cloth(source) {
    fabric = source?.clone() ?? new THREE.MeshStandardMaterial({ color: 0x4a5340, roughness: .8 }); fabric.userData.uniforms = { uTeam: tint }; own.push(fabric);
    // Alpha marks the material: bare skin near .2, cloth .5, squad colour 1.
    fabric.userData.pars = "uniform vec3 uTeam;float skin=0.;";
    patchMaterial(fabric, rig, { key: "hands", team: fabric.map ? "vec4 texel=texture2D(map,vMapUv);skin=smoothstep(.42,.26,texel.a);diffuseColor.rgb*=texel.rgb;diffuseColor.rgb=mix(diffuseColor.rgb,uTeam*1.5,clamp(texel.a*2.-1.,0.,1.)*.92);diffuseColor.a=1.;" : false });
    // Light bleeds red through skin where it turns away from the sun.
    if (fabric.map) { fabric.userData.after = shader => { shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\nif(skin>0.){float turn=dot(normal,directionalLights[0].direction);reflectedLight.directDiffuse+=skin*diffuseColor.rgb*vec3(.20,.06,.03)*directionalLights[0].color*smoothstep(-.42,.06,turn)*smoothstep(.62,.02,turn);}\n#endif"); }; }
    standard = fabric.map; filterTexture(standard);
  }
  function wear(index = 0) {
    look = [0, 1, 2, 0, 3, 0, 0, 0, 3, 2, 3, 3, 0, 2][index] ?? 0; if (!standard) return; fabric.map = standard; if (!look) return;
    if (skins[look]?.image) fabric.map = skins[look];
    else if (!skins[look]) {
      const chosen = look, map = new THREE.TextureLoader().load(fileUrl("weapons/hands_" + chosen + ".webp"), t => { if (chosen === look) fabric.map = t; }, undefined, () => { skins[chosen] = null; });
      map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; filterTexture(map); skins[chosen] = map; own.push(map);
    }
  }
  /** Reads a solved pose. The right hand was solved on the mirrored gun. */
  function read(list, mirror) {
    const o = pose(); o.p.fromArray(list).multiplyScalar(1e-4); o.q.set(list[3], list[4], list[5], list[6]).normalize(); data.joints.forEach(([bone, axis], i) => { o.a[bone * 2 + axis] = list[7 + i] / 10; });
    if (mirror) { o.p.x *= -1; o.q.y *= -1; o.q.z *= -1; } return o;
  }
  const loose = { right: { p: V(.026, -.01, .095), q: facing([.05, .12, 1], [-1, 0, 0]), a: SHAPES.tap }, left: { p: V(-.055, -.02, .05), q: facing([.7, .1, -.7], [.3, .95, .1]), a: SHAPES.tap } };
  /** key: right, none, foregrip, angled, mag, rack or bolt. Falls back to the nearest pose the gun has. */
  function grip(arm, id, key) {
    const name = id + "." + key; let o = solved.get(name); if (o) return o;
    const list = data?.grips[arm.grips ?? id]?.[key === "none" ? "left" : key];
    if (list) o = read(list, key === "right" || key === "bolt");
    else { const right = key === "right" || key === "bolt", base = loose[right ? "right" : "left"]; o = { p: base.p.clone().add(v.fromArray(right ? arm.sockets.grip : arm.sockets.left)), q: base.q, a: base.a }; }
    solved.set(name, o); return o;
  }
  /** How a carried thing sits in the free hand: pose of the wrist around it and its inverse. */
  const tools = {}; for (const k of ["frag", "knife", "shell"]) { const o = data ? read(data.tools[k]) : { p: V(-.06, -.05, .06), q: facing([.4, .3, -.8], [.5, .8, .2]), a: SHAPES.tap }; o.hold = new THREE.Matrix4().compose(o.p, o.q, V(1, 1, 1)).invert(); tools[k] = o; }

  class Arm {
    constructor(side) {
      this.side = side; this.group = new THREE.Group(); this.group.scale.x = side; root.add(this.group); Object.assign(this, pose());
      if (!src) { for (const [w, h, d, x] of [[.17, .035, .085, .07], [.30, .075, .075, -.16]]) { const g = new THREE.BoxGeometry(w, h, d).translate(x, 0, 0), mesh = new THREE.Mesh(g, fabric); own.push(g); mesh.frustumCulled = false; this.group.add(mesh); } return; }
      const bones = src.clone(true); this.group.add(bones); this.bones = BONES.map(n => bones.getObjectByName(n));
      pack.hands.traverse(part => {
        if (!part.isSkinnedMesh || part.name === (side > 0 ? "band" : "watch")) return;
        // Parts are quantised one by one, so each keeps its own bind matrices.
        const skeleton = new THREE.Skeleton(part.skeleton.bones.map(b => bones.getObjectByName(b.name)), part.skeleton.boneInverses);
        const mesh = new THREE.SkinnedMesh(part.geometry, fabric); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); mesh.bind(skeleton, part.bindMatrix); own.push(skeleton);
      });
    }
    set(o) { this.p.copy(o.p); this.q.copy(o.q); this.a.set(o.a); return this; }
    /** Moves toward another pose; shift is added to its position. */
    mix(o, k, shift) { if (k <= 0) return this; v.copy(o.p); if (shift) v.add(shift); this.p.lerp(v, k); this.q.slerp(o.q, k); return this.fingers(o.a, k); }
    fingers(a, k) { if (k > 0) for (let i = 0; i < COUNT; i++) this.a[i] += (a[i] - this.a[i]) * k; return this; }
    /** Opens (negative) or closes the four fingers by some degrees. */
    flex(deg, first = 0) { for (let f = first; f < 4; f++) { const i = at(FINGERS[f] + 1); this.a[i] += deg * .6; this.a[i + 2] += deg; this.a[i + 4] += deg * .5; } return this; }
    trigger(knuckle, middle) { this.a[at("index1")] += knuckle; this.a[at("index2")] += middle; return this; }
    /** From gun space into view space. */
    carry(p, rot) { this.p.applyQuaternion(rot).add(p); this.q.premultiply(rot); return this; }
    /** Writes the bones. The forearm points at the elbow, given in view space. */
    write(elbow) {
      const g = this.group; g.position.copy(this.p); g.quaternion.copy(this.q); if (!this.bones) return;
      for (let i = 1; i < BONES.length; i++) this.bones[i].quaternion.setFromAxisAngle(spread[i], this.a[i * 2 + 1] * RAD).multiply(q.setFromAxisAngle(curl[i], this.a[i * 2] * RAD));
      v.copy(elbow).sub(this.p).applyQuaternion(r.copy(this.q).invert()); v.x *= this.side; this.bones[0].quaternion.setFromUnitVectors(rest, v.normalize());
    }
    /** Places a carried thing in the palm. */
    bear(thing, tool) { m.compose(this.group.position, this.group.quaternion, this.group.scale).multiply(tool.hold).decompose(thing.position, thing.quaternion, thing.scale); }
  }
  let template = null; pack?.hands?.traverse(o => { template ??= o.isMesh ? o.material : null; }); cloth(template);
  const left = new Arm(1), right = new Arm(-1);
  return {
    left, right, grip, tools, wear, get look() { return look; },
    team(rgb) { tint.value.fromArray(rgb); }, show(on) { left.group.visible = right.group.visible = on; },
    dispose() { own.forEach(o => o.dispose()); left.group.removeFromParent(); right.group.removeFromParent(); },
  };
}
