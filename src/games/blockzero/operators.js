// Operators. All combatants and fallen bodies use instanced, GPU-skinned
// meshes: poses are blended from clips on the CPU, aim and hands are solved with
// IK against the held gun, and bone matrices go to the shader in one texture.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchMaterial } from "./world.js";
import { STAND, CROUCH, SLIDE } from "./sim.js";

export const LOOKS = [
  { id: 0, name: "Lina", role: "Scout", gender: "female" },
  { id: 1, name: "Dima", role: "Engineer", gender: "female" },
  { id: 2, name: "Nabil", role: "Heavy", gender: "male" },
  { id: 3, name: "Sami", role: "Marksman", gender: "male" },
];
export const TEAM = [{ name: "Alpha", tint: [1.0, .30, .13], glow: [1, .42, .10], css: "#ff7a3d" }, { name: "Bravo", tint: [.05, .52, .56], glow: [.10, .92, 1], css: "#2fd6e0" }];
const ENEMY = { tint: [1,.095,.065], glow: [1,.105,.065] };
const FREE = [[1, .30, .13], [.05, .52, .56], [.92, .62, .10], [.36, .28, .78], [.20, .58, .22], [.82, .16, .40], [.62, .60, .56], [.12, .30, .72]];
export const tintOf = (team, ffa) => ffa ? { tint: FREE[team % FREE.length], glow: FREE[team % FREE.length].map(v => Math.min(1, v * 1.3 + .12)) } : TEAM[team & 1];
// Hand placement per gun in gun space (muzzle -z): left hand, sight height, length class.
export const HOLD = { bx14: [0, .036, -.287, .13], koi9: [0, .02, -.22, .14], breach12: [0, .015, -.32, .12], longbow: [0, .02, -.30, .15], m9: [-.012, -.012, .006, .05], vectors: [0, -.01, -.16, .10] };
const BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", ...["l", "r"].flatMap(s => ["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].map(b => b + "_" + s))];
const N = BONES.length, B = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 0, 10, 11, 12, 3, 14, 15, 16, 0, 18, 19, 20];
const BIND = [[0, .917, -.05], [0, 1.017, -.024], [0, 1.14, -.009], [0, 1.282, -.013], [0, 1.452, -.051], [0, 1.568, .011], [.019, 1.425, .063], [.174, 1.446, -.065], [.47, 1.444, -.073], [.75, 1.439, -.068], [.089, .932, .001], [.089, .526, .019], [.089, .098, -.048], [.089, .015, .113], [-.019, 1.425, .063], [-.174, 1.446, -.065], [-.47, 1.444, -.073], [-.75, 1.439, -.068], [-.089, .932, .001], [-.089, .526, .019], [-.089, .098, -.048], [-.089, .015, .113]];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);

function decodeMoves(moves) {
  if (!moves) return null;
  const order = moves.bones.map(b => B[b]), clips = {};
  for (const [name, c] of Object.entries(moves.clips)) { const raw = atob(c.data), bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0)); clips[name] = { ...c, data: new Int16Array(bytes.buffer) }; }
  return { order, clips, stride: N * 4 + 3 };
}

/** Stand-in soldier built from boxes with the same bones, for offline play and exports. */
export function blockOperator() {
  const parts = [], add = (bone, w, h, d, x, y, z, color, mask = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), n = g.attributes.position.count; g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => i % 4 === 3 ? mask : color[i % 4]), 4));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(n * 4).map((_, i) => i % 4 ? 0 : B[bone]), 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => i % 4 ? 0 : 1), 4)); parts.push(g);
  };
  const cloth = [.09, .10, .10], pants = [.16, .14, .11], dark = [.04, .042, .046], plate = [.5, .5, .5];
  add("pelvis", .30, .17, .21, 0, .95, -.03, pants); add("spine_01", .28, .14, .20, 0, 1.08, -.02, dark); add("spine_02", .32, .15, .22, 0, 1.2, -.01, dark); add("spine_03", .37, .22, .24, 0, 1.36, -.02, cloth); add("spine_03", .30, .26, .06, 0, 1.30, .12, plate, 1); add("spine_03", .26, .30, .10, 0, 1.30, -.17, dark);
  add("neck_01", .12, .10, .12, 0, 1.49, -.03, dark); add("head", .20, .24, .23, 0, 1.68, .0, dark); add("head", .23, .13, .26, 0, 1.755, -.01, plate, 1); add("head", .205, .075, .05, 0, 1.68, .105, [1, 1, 1], 2);
  for (const [s, k] of [["l", 1], ["r", -1]]) {
    add("upperarm_" + s, .30, .115, .125, k * .32, 1.445, -.068, cloth); add("upperarm_" + s, .13, .05, .16, k * .23, 1.51, -.068, plate, 1); add("lowerarm_" + s, .27, .095, .10, k * .61, 1.442, -.07, cloth); add("hand_" + s, .17, .05, .09, k * .83, 1.436, -.05, dark);
    add("thigh_" + s, .15, .41, .17, k * .092, .73, .01, pants); add("calf_" + s, .12, .42, .13, k * .09, .32, -.02, pants); add("calf_" + s, .12, .12, .05, k * .09, .52, .07, plate, 1); add("foot_" + s, .10, .09, .26, k * .09, .046, .035, dark);
  }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}

const skinPars = /* glsl */`
attribute vec4 skinIndex,skinWeight;attribute float aSlot;attribute vec2 aPalm;attribute vec3 aUncurl;attribute vec3 aTint;attribute vec4 aGlow;uniform highp sampler2D uBones;varying vec3 vTint;varying vec4 vGlow;varying float vBand;
mat4 boneAt(float i){int x=int(i)*3,y=int(aSlot);vec4 a=texelFetch(uBones,ivec2(x,y),0),b=texelFetch(uBones,ivec2(x+1,y),0),c=texelFetch(uBones,ivec2(x+2,y),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}`;
function skinShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + skinPars)
    .replace("#include <skinbase_vertex>", "mat4 skin=boneAt(skinIndex.x)*skinWeight.x+boneAt(skinIndex.y)*skinWeight.y;vTint=aTint;vGlow=aGlow;vBand=position.x;")
    .replace("#include <skinnormal_vertex>", "objectNormal=mat3(skin)*objectNormal;").replace("#include <skinning_vertex>", "transformed.xy+=aUncurl.xy*mix(aPalm.x,aPalm.y,aUncurl.z);transformed=(skin*vec4(transformed,1.)).xyz;");
}

export function createOperators({ scene, pack, rig, camera, low = false, capacity = 32, bodies = 8 }) {
  const moves = decodeMoves(pack?.moves), total = capacity + bodies, group = new THREE.Group(); group.name = "operators"; scene.add(group);
  const sources = [], batches = [];
  pack?.operator?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  if (!sources.length) sources.push({ geometry: blockOperator() });
  const map = sources[0].material;
  const data = new Float32Array(N * 3 * 4 * total), texture = new THREE.DataTexture(data, N * 3, total, THREE.RGBAFormat, THREE.FloatType), uniforms = { uBones: { value: texture } };
  const material = map ? new THREE.MeshStandardMaterial({ vertexColors: !!sources[0].geometry.attributes.color, map: map.map, normalMap: map.normalMap, roughnessMap: map.roughnessMap, metalnessMap: map.metalnessMap, aoMap: map.aoMap, roughness: 1, metalness: 1 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 });
  if (map?.aoMap) { material.aoMap = map.aoMap; for (const t of [map.map, map.normalMap]) t.anisotropy = 4; }
  // The diffuse alpha channel carries the team mask: .5..1 tint, 0 glowing visor.
  const mask = map ? "vec4 texel=texture2D(map,vMapUv);float m=clamp(texel.a*2.-1.,0.,1.),visor=step(texel.a,.2);diffuseColor.rgb*=texel.rgb;" : "diffuseColor.rgb*=vColor.rgb;float m=clamp(vColor.a,0.,1.)*step(vColor.a,1.5),visor=step(1.5,vColor.a);";
  patchMaterial(material, rig, { key: "op" + (map ? 1 : 0), team: mask + "diffuseColor.a=1.;float shade=dot(diffuseColor.rgb,vec3(.333))*2.6;diffuseColor.rgb=mix(diffuseColor.rgb,vTint*shade,m*.86);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01),visor);" });
  material.userData.pars = "varying vec3 vTint;varying vec4 vGlow;varying float vBand;";
  material.userData.after = shader => {
    skinShader(shader, uniforms);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "{float rimF=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);totalEmissiveRadiance+=vGlow.rgb*abs(vGlow.a)*(visor*mix(2.6,.04,step(vGlow.a,0.)*step(abs(vBand),.024))+rimF*(vGlow.a<0.?.54:.16)+m*.13);}");
    if (!map) shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
  };
  // Each LOD gets its own inverse matrices (Meshopt folds different scales into them).
  for (const source of sources) {
    const g = source.geometry, inst = new THREE.InstancedBufferGeometry(); inst.index = g.index;
    for (const [name, attr] of Object.entries(g.attributes)) inst.setAttribute(name, attr);
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(total * size), size);
      inst.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage)); return a;
    };
    const palm = attr("aPalm", 2), slot = attr("aSlot", 1), tint = attr("aTint", 3), glow = attr("aGlow", 4);
    inst.instanceCount = 0;
    const mesh = new THREE.Mesh(inst, material); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial(); mesh.customDepthMaterial.onBeforeCompile = s => skinShader(s, uniforms);
    mesh.customDepthMaterial.customProgramCacheKey = () => "bzdepth";
    const match = /^look([0-3])(_far)?/.exec(source.name);
    const order = source.skeleton?.bones.map(b => B[b.name]) ?? BONES.map((_, i) => i);
    const inverse = source.skeleton?.boneInverses ?? BIND.map(([x,y,z]) => new THREE.Matrix4().makeTranslation(-x,-y,-z));
    // A tiny bind-space morph opens the fingers without adding finger bones.
    const { position, skinIndex } = g.attributes, delta = new Float32Array(position.count * 3);
    const point = V();
    if (map) for (let i = 0; i < position.count; i++) {
      const joint = skinIndex.getX(i), bone = order[joint];
      if (bone !== B.hand_l && bone !== B.hand_r) continue;
      const side = bone === B.hand_l ? 1 : -1, inv = inverse[joint], scale = inv.elements[0];
      const p = point.fromBufferAttribute(position, i).applyMatrix4(inv);
      // Only leather fingers use swatch 1. Keep every corner of a digit together.
      const uv = g.attributes.uv;
      if (uv.getX(i) < .25 || uv.getX(i) >= .5 || uv.getY(i) >= .25) continue;
      delta[i*3] = side*(.106-p.y-side*p.x)/scale;
      delta[i*3+1] = (.012+side*p.x-.094-p.y)/scale; delta[i*3+2] = side < 0 ? 1 : 0;
    }
    inst.setAttribute("aUncurl", new THREE.BufferAttribute(delta, 3));
    batches[match ? Number(match[1]) * 2 + Number(!!match[2]) : 0] = { inst, mesh, palm, slot, tint, glow, order, inverse };
  }
  const mesh = batches[0].mesh;
  // Guns and attachments share a multi-draw batch, including dropped items.
  const held = new Map(), local = new THREE.Matrix4();
  const gunMaterial = pack?.lite ? patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), rig, { key: "lite", paint: true }) : new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .4 });
  let vertices = 0, indices = 0;
  for (const id of ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "frag", "knife", "holo", "scope", "suppressor"]) {
    const src = pack?.lite?.getObjectByName(id); let g, base = new THREE.Matrix4();
    if (src) { g = src.geometry; src.updateMatrixWorld(true); base.copy(src.matrixWorld); }
    else {
      if (pack?.lite || ["holo", "scope", "suppressor", "knife"].includes(id)) continue;
      const long = id === "frag" ? .07 : ["m9", "vectors"].includes(id) ? .24 : .74;
      g = new THREE.BoxGeometry(.045, .07, long).translate(0, .05, -long * .28);
    }
    vertices += g.attributes.position.count; indices += g.index.count; held.set(id, { g, base });
  }
  const guns = new THREE.BatchedMesh(total * 4, vertices, indices, gunMaterial);
  guns.frustumCulled = guns.perObjectFrustumCulled = guns.sortObjects = false; guns.receiveShadow = true; group.add(guns);
  for (const h of held.values()) h.index = guns.addGeometry(h.g);
  let gunCount = 0, allocated = 0;
  function place(id, matrix) {
    const h = held.get(id); if (!h || gunCount >= total * 4) return;
    if (gunCount === allocated) { guns.addInstance(h.index); allocated++; }
    else { guns.setGeometryIdAt(gunCount, h.index); guns.setVisibleAt(gunCount, true); }
    guns.setMatrixAt(gunCount++, local.multiplyMatrices(matrix, h.base)); guns.visible = true;
  }

  // Pose working set.
  const rot = Array.from({ length: N }, Q), world = Array.from({ length: N }, Q), pos = Array.from({ length: N }, V), bind = BIND.map(b => new THREE.Vector3(...b)), hips = V(), qa = Q(), qb = Q(), va = V(), vb = V(), vc = V(), vd = V(), ve = V(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), ma = new THREE.Matrix4(), mb = new THREE.Matrix4(), mw = new THREE.Matrix4(), gun = new THREE.Matrix4(), gunQ = Q(), gunP = V(), one = new THREE.Vector3(1, 1, 1);
  const sum = new Float32Array(N * 4), hip = [0, 0, 0];
  function begin() { sum.fill(0); hip[0] = hip[1] = hip[2] = 0; }
  function mixClip(name, t, w) {
    const c = moves.clips[name], last = c.frames - 1; let f = c.loop ? (t / c.seconds % 1 + 1) % 1 * last : clamp(t / c.seconds, 0, 1) * last; const i = Math.min(last - 1, Math.floor(f)), k = f - i, d = c.data, a = i * moves.stride, b = a + moves.stride;
    for (let j = 0; j < N; j++) {
      const o = moves.order[j] * 4, p = a + j * 4, q = b + j * 4; let s = w / 32767; if (sum[o] * d[p] + sum[o + 1] * d[p + 1] + sum[o + 2] * d[p + 2] + sum[o + 3] * d[p + 3] < 0) s = -s;
      for (let e = 0; e < 4; e++) sum[o + e] += (d[p + e] + (d[q + e] - d[p + e]) * k) * s;
    }
    for (let e = 0; e < 3; e++) hip[e] += (d[a + N * 4 + e] + (d[b + N * 4 + e] - d[a + N * 4 + e]) * k) * w / 8192;
  }
  function end() { for (let j = 0; j < N; j++) rot[j].set(sum[j * 4], sum[j * 4 + 1], sum[j * 4 + 2], sum[j * 4 + 3]).normalize(); hips.fromArray(hip); }
  function gait(a) { // no clips: swing from the hips
    for (const q of rot) q.identity(); const s = Math.sin(a.phase * 6.283), k = clamp(a.speed / 6, 0, 1), low = a.low; hips.set(0, .917 - low * .36, -.05);
    for (const [side, sg] of [["l", 1], ["r", -1]]) { rot[B["thigh_" + side]].setFromAxisAngle(X, -low * 1.25 - s * sg * .75 * k); rot[B["calf_" + side]].setFromAxisAngle(X, low * 1.7 + Math.max(0, -Math.cos(a.phase * 6.283) * sg) * 1.1 * k); rot[B["foot_" + side]].setFromAxisAngle(X, -low * .45); }
  }
  function solve() { for (let i = 0; i < N; i++) { const p = PARENT[i]; if (p < 0) { world[i].copy(rot[i]); pos[i].copy(hips); } else { world[i].multiplyQuaternions(world[p], rot[i]); pos[i].copy(bind[i]).sub(bind[p]).applyQuaternion(world[p]).add(pos[p]); } } }
  const basis = (q, d, b) => { vd.copy(b).addScaledVector(d, -b.dot(d)).normalize(); ve.crossVectors(d, vd); ma.makeBasis(d, vd, ve); return q.setFromRotationMatrix(ma); }, armBase = { l: basis(Q(), X.clone(), Z.clone().negate()).invert(), r: basis(Q(), X.clone().negate(), Z.clone().negate()).invert() };
  const S = V(), W = V(), E = V(), D = V(), P = V();
  function reachArm(side, target, pole, handQ) {
    const u = B["upperarm_" + side], l = B["lowerarm_" + side], h = B["hand_" + side], a = .296, b = .281; S.copy(pos[u]); W.copy(target); D.subVectors(W, S); let len = D.length(); const max = (a + b) * .995; if (len > max) { W.copy(S).addScaledVector(D, max / len); len = max; } D.normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1), sin = Math.sqrt(1 - cos * cos); P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(S).addScaledVector(D, cos * a).addScaledVector(P, sin * a);
    va.subVectors(E, S).normalize(); qa.multiplyQuaternions(basis(qb, va, P), armBase[side]); world[u].copy(qa); vb.subVectors(W, E).normalize(); qa.multiplyQuaternions(basis(qb, vb, P), armBase[side]); world[l].copy(qa);
    pos[l].copy(E); pos[h].copy(W); world[h].copy(handQ);
  }
  // Bind frames of the hands: fingers, palm.
  const frame = (q, f, p) => { ve.crossVectors(f, p); ma.makeBasis(f, p, ve); return q.setFromRotationMatrix(ma); }, handBase = { l: frame(Q(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)).invert(), r: frame(Q(), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)).invert() }, hl = Q(), hr = Q();
  function write(row, root, { order, inverse }) { // root: entity matrix
    for (let i = 0; i < N; i++) { const b = order[i]; mw.compose(pos[b], world[b], one); mb.multiplyMatrices(root, mw).multiply(inverse[i]); const e = mb.elements, o = (row * N + i) * 12; data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12]; data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13]; data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14]; }
  }

  const actors = new Map(), corpses = [], root = new THREE.Matrix4(), rootQ = Q(), rootP = V();
  const fresh = () => ({ phase: Math.random(), speed: 0, w: {}, low: 0, land: 0, planted: false, dx: 0, dz: 1, sprint: 0, ads: 0, recoil: 0, lean: 0, turn: 0, yaw: null, muzzle: new THREE.Vector3(), eject: new THREE.Vector3(), flash: 0, seen: 0, hit: 0 });
  const cyclic = new Set(["run", "walk", "sprint", "back", "left", "right", "sneak"]);
  function weigh(a, e, dt) {
    const sp = Math.hypot(e.vx, e.vz), s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = -(e.vx * s + e.vz * c), r = e.vx * c - e.vz * s, t = {};
    a.speed += (sp - a.speed) * Math.min(1, dt * 10); const move = clamp(a.speed / 1.4, 0, 1), total = Math.abs(f) + Math.abs(r) || 1;
    if (e.slide > 0) t.slide = 1; else if (!e.grounded) t.air = 1; else if (e.crouch) { t.crouch = 1 - move; t.sneak = move; } else {
      t.idle = 1 - move; const fw = Math.max(0, f) / total * move, bk = Math.max(0, -f) / total * move, sd = Math.abs(r) / total * move; const fast = clamp((a.speed - 6.3) / 1, 0, 1), mid = clamp((a.speed - 2.6) / 1.4, 0, 1); t.sprint = fw * fast; t.run = fw * (1 - fast) * mid; t.walk = fw * (1 - fast) * (1 - mid); t.back = bk; t[r > 0 ? "right" : "left"] = sd;
    }
    const k = 1 - Math.exp(-dt * 14); let all = 0;
    for (const n in t) a.w[n] ??= 0;
    for (const n in a.w) {
      const v = a.w[n] + ((t[n] ?? 0) - a.w[n]) * k;
      if (v < .004 && !t[n]) delete a.w[n]; else { a.w[n] = v; all += v; }
    }
    // Metres per complete stride. During contact the ankle travels exactly -velocity.
    const yaw = e.yaw - (a.yaw ?? e.yaw); a.yaw = e.yaw;
    a.turn = clamp(a.turn - Math.atan2(Math.sin(yaw), Math.cos(yaw)), -.8, .8) * Math.exp(-dt * (sp > .3 ? 15 : 5));
    a.stride = e.crouch ? 1.42 : 1.78 + Math.min(1,sp/8)*1.65;
    if (sp > .01) { a.dx = -r/sp; a.dz = f/sp; }
    a.phase = (a.phase + dt * (sp/a.stride + (sp < .3 ? Math.abs(a.turn)*3 : 0))) % 1;
    if (!a.planted && e.grounded && a.seen) a.land = 1;
    a.planted = e.grounded; a.land = Math.max(0, a.land - dt*4.6);
    a.total = all || 1; const near = (key, v, speed) => { a[key] += (v - a[key]) * (1 - Math.exp(-dt * speed)); };
    near("low", e.slide > 0 ? 1.15 : e.crouch ? 1 : 0, 12); near("sprint", e.sprint || 0, 14); near("ads", e.ads || 0, 14); near("lean", clamp(-r*.028, -.18, .18), 10); a.recoil = Math.max(0, a.recoil - dt * 9); a.flash = Math.max(0, a.flash - dt); a.hit = Math.max(0, a.hit - dt * 5);
  }
  const legAxis = [V().subVectors(bind[11], bind[10]).normalize(), V().subVectors(bind[12], bind[11]).normalize()];
  function step(a, side, mantle, progress, slide) {
    const thigh = side > 0 ? 10 : 18, shin = thigh+1, foot = shin+1;
    const t = (a.phase + (side > 0 ? 0 : .5)) % 1, walk = Math.min(1, a.speed/1.6);
    const contact = .52/a.stride, swing = clamp((t-contact)/(1-contact),0,1);
    const lift = Math.sin(Math.PI*swing), stride = (t < contact ? .26-t*a.stride : .52*ease(swing)-.26)*walk;
    const raise = Math.sin(Math.PI*clamp((progress-(side > 0 ? .25 : .52))*1.9,0,1))*mantle;
    W.set(side*.117 + a.dx*stride, .098 + lift*(walk*(.09+.16*a.sprint)+.15*Math.abs(a.turn)), -.056 + a.dz*stride + side*.083*(1-walk));
    W.applyAxisAngle(Y,a.turn); W.y += raise*.43; W.z += raise*.31;
    if (slide) W.lerp(va.set(side*.144,.163,side > 0 ? .72 : .36),slide);
    S.copy(pos[thigh]); D.subVectors(W,S); const len = Math.max(.01,D.length()); D.normalize();
    P.set(side*(.12+.36*a.low),0,1).addScaledVector(D,-P.dot(D)).normalize();
    const along = clamp((.406**2-.433**2+len*len)/(2*len),0,.406);
    E.copy(S).addScaledVector(D,along).addScaledVector(P,Math.sqrt(.406**2-along*along));
    world[thigh].setFromUnitVectors(legAxis[0],va.subVectors(E,S).normalize());
    world[shin].setFromUnitVectors(legAxis[1],va.subVectors(W,E).normalize());
    pos[shin].copy(E); pos[foot].copy(W);
    world[foot].setFromAxisAngle(Y,a.turn+side*.095).multiply(qa.setFromAxisAngle(X,lift*walk*.55-slide*1.08));
    pos[foot+1].subVectors(bind[foot+1],bind[foot]).applyQuaternion(world[foot]).add(W); world[foot+1].copy(world[foot]);
  }
  const F = V(), U = V(), R = V(), L = V(), RT = V();
  let count = 0;
  function pose(e, a, dt, time) {
    weigh(a, e, dt); begin();
    if (moves) { for (const n in a.w) mixClip(n, cyclic.has(n) ? a.phase * moves.clips[n].seconds : time + e.id * .7, a.w[n] / a.total); end(); } else gait(a);
    // Torso follows the aim. Model space faces +z, so looking up is a negative turn about x.
    const progress = clamp(e.mantle || 0,0,1), mantle = ease(Math.min(1,progress*7,(1-progress)*7));
    const react = clamp(e.react || 0,0,1)*(1-mantle), blocked = clamp(e.blocked || 0,0,1);
    const pitch = clamp(e.pitch || 0,-1.2,1.2)*(1-blocked), slide = a.w.slide || 0;
    const dip = Math.sin(a.land*Math.PI);
    for (let b=1; b<=3; b++) {
      rot[b].slerp(qa.identity(), .72);
      rot[b].premultiply(qb.setFromAxisAngle(X,-pitch*.095+.035+a.sprint*.047-a.hit*.05-react*.083+mantle*.11+dip*.04));
      rot[b].premultiply(qb.setFromAxisAngle(Z,-a.lean/3+react*.048));
    }
    rot[0].slerp(qa.identity(), .47*(1-slide)); solve();
    qa.setFromAxisAngle(X,-pitch*.55+mantle*.31-react*.16); world[5].copy(world[4]).slerp(qa,.92); solveHead();
    // Align the centre of the helmet to sim's head sphere, including slide setback.
    const height = e.height ?? (e.slide > 0 ? SLIDE : e.crouch ? CROUCH : STAND);
    va.set(0,.102,0).applyQuaternion(world[5]).add(pos[5]);
    vb.set(0,height-.15,.05-(e.slide > 0 ? .34 : 0)).sub(va);
    for (let i=0; i<N; i++) pos[i].add(vb);
    if (e.grounded || mantle) {
      const y = Math.max(.19,Math.min(.89,pos[0].y)-dip*.075);
      va.set(-pos[0].x, y-pos[0].y, clamp(pos[0].z,-.175,.04)-pos[0].z);
      for (const b of [0,10,18]) pos[b].add(va);
      pos[1].addScaledVector(va,.74); pos[2].addScaledVector(va,.36);
      step(a,1,mantle,progress,slide); step(a,-1,mantle,progress,slide);
    }
    // Gun pose in model space (muzzle -z in gun space, model faces +z: half turn).
    const hold = HOLD[e.gun] ?? HOLD.bx14, pistol = e.gun === "m9" || e.gun === "vectors", up = a.sprint * (1 - a.ads), reload = e.reload, r = a.recoil;
    gunP.set(pistol ? -.055 : -.095, (pistol ? -.155 : -.165 - (1 - a.ads) * .035) - (e.gun === "koi9" ? .075 : 0), pistol ? .405 : e.gun === "koi9" ? .275 : .152).applyQuaternion(qa.setFromAxisAngle(X, -pitch)); gunP.add(pos[5]); gunP.y += .11; gunP.z -= r * .035;
    gunQ.setFromAxisAngle(X, -pitch - r * .035); let roll = 0, yawG = 0;
    if (up > .01) { const m = pistol ? .5 : 1; gunQ.multiply(qb.setFromAxisAngle(X, up * .62 * m)); yawG = up * .72 * m; gunP.lerp(va.set(-.13, 0, .24).add(pos[3]).add(vb.set(0, -.06, 0)), up * .85); }
    if (reload > 0) { const k = Math.sin(clamp(reload, 0, 1) * Math.PI); roll = -k * .42; gunQ.multiply(qb.setFromAxisAngle(X, -k * .22)); gunP.y -= k * .05; }
    if (e.melee > 0) { const k = Math.sin(clamp(e.melee, 0, 1) * Math.PI); gunP.z += k * .24; gunP.y += k * .05; yawG += k * .5; }
    if (yawG) gunQ.premultiply(qb.setFromAxisAngle(Y, yawG)); gunQ.multiply(qb.setFromAxisAngle(Z, roll)); gunQ.multiply(qb.setFromAxisAngle(Y, Math.PI));
    if (blocked) {
      const tuck = 1-(1-blocked)**4;
      gunP.lerp(va.set(-.202,pos[3].y-.085,.098),tuck);
      // Raise the muzzle on the front arc even after aiming steeply down.
      gunQ.setFromAxisAngle(X,(-pitch+up*.62)*(1-tuck)-1.62*tuck).multiply(qb.setFromAxisAngle(Y,Math.PI));
    }
    gun.compose(gunP, gunQ, one);
    // Hands on the grip and the fore-end.
    F.set(0, 0, -1).applyQuaternion(gunQ); U.set(0, 1, 0).applyQuaternion(gunQ); R.set(1, 0, 0).applyQuaternion(gunQ);
    RT.copy(gunP).addScaledVector(F, -.075).addScaledVector(U, -.028).addScaledVector(R, .012); hr.multiplyQuaternions(frame(qb, vd.copy(F).addScaledVector(U, -.18).normalize(), vb.copy(R).negate()), handBase.r);
    if (pistol) { L.set(hold[0], hold[1], hold[2]).applyMatrix4(gun).addScaledVector(F, -.055).addScaledVector(R, -.035).addScaledVector(U, -.035); hl.multiplyQuaternions(frame(qb, vd.copy(F).addScaledVector(R, .35).normalize(), vc.copy(R).addScaledVector(F, -.35).normalize()), handBase.l); }
    else { L.set(hold[0], hold[1], hold[2]).applyMatrix4(gun).addScaledVector(U, -.011).addScaledVector(R, -.058).addScaledVector(F, -.04); const f = vd.copy(R).multiplyScalar(.75).addScaledVector(F, .66).normalize(); hl.multiplyQuaternions(frame(qb, f, vb.copy(U).addScaledVector(f, -U.dot(f)).normalize()), handBase.l); }
    if (reload > 0 && reload < 1) { const t = reload, belt = va.set(.13, -.36, .1).add(pos[3]), mag = vb.set(0, -.09, -.12).applyMatrix4(gun); const k = t < .22 ? [L, mag, t / .22] : t < .45 ? [mag, belt, (t - .22) / .23] : t < .72 ? [belt, mag, (t - .45) / .27] : [mag, L, (t - .72) / .28]; L.copy(k[0]).lerp(k[1].clone(), ease(clamp(k[2], 0, 1))); }
    if (e.throwing > 0) { const t = e.throwing, back = vc.set(-.34, .22, -.16).add(pos[3]), out = vb.set(-.12, .20, .52).add(pos[3]); RT.lerp(t < .5 ? back : out, Math.sin(Math.min(1, t * 1.25) * Math.PI)); }
    if (react) {
      L.lerp(va.set(.27,pos[5].y+.006,.235),react);
      hl.slerp(frame(qa,Y,Z).multiply(handBase.l),react);
    }
    if (blocked) { RT.z = Math.min(RT.z,.66-.52*blocked); L.z = Math.min(L.z,.66-.52*blocked); }
    if (mantle) {
      const pull = ease(clamp((progress-.16)*1.5,0,1)), y = pos[5].y+.24-pull*.66, z = .43-pull*.28;
      L.lerp(va.set(.236,y,z),mantle); RT.lerp(va.set(-.236,y,z),mantle);
      hl.slerp(frame(qa,Z,va.copy(Y).negate()).multiply(handBase.l),mantle);
      hr.slerp(frame(qa,Z,va.copy(Y).negate()).multiply(handBase.r),mantle);
      gunP.lerp(va.set(.145,-.064,-.39).applyQuaternion(world[3]).add(pos[3]),mantle);
      gunQ.slerp(qa.copy(world[3]).multiply(qb.setFromAxisAngle(Z,.52)).multiply(qb.setFromAxisAngle(X,1.57)),mantle);
      gun.compose(gunP,gunQ,one);
    }
    reachArm("r",RT,vc.set(-.75,-.8,-.25),hr); reachArm("l",L,vc.set(.65,-.85,.1-blocked*.7),hl);
  }
  function solveHead() { pos[5].copy(bind[5]).sub(bind[4]).applyQuaternion(world[4]).add(pos[4]); for (const s of ["l", "r"]) { const c = B["clavicle_" + s]; world[c].copy(world[3]); pos[c].copy(bind[c]).sub(bind[3]).applyQuaternion(world[3]).add(pos[3]); const u = B["upperarm_" + s]; pos[u].copy(bind[u]).sub(bind[c]).applyQuaternion(world[c]).add(pos[c]); } }
  let viewer, eye, cheap, free;
  function stamp(e, power) {
    const far = cheap || (eye && (eye.x-e.x)**2 + (eye.y-e.y)**2 + (eye.z-e.z)**2 > 22**2);
    const batch = batches[(e.look & 3) * 2 + (far ? 1 : 0)] ?? batches[0];
    const { slot, tint, glow, inst } = batch, row = inst.instanceCount++;
    const hostile = free || (viewer === undefined ? !(e.team & 1) : viewer !== e.team);
    const t = hostile ? (free || viewer !== undefined ? ENEMY : TEAM[0]) : TEAM[1];
    const m = e.mantle || 0, open = ease(clamp(Math.min(m,1-m)*7,0,1));
    batch.palm.setXY(row, Math.max(e.react || 0, open), open);
    slot.setX(row, count); tint.array.set(t.tint, row * 3);
    glow.setXYZW(row, t.glow[0], t.glow[1], t.glow[2], hostile ? -power : power);
    write(count++, root, batch);
  }

  return {
    group, mesh, actors,
    fire(id) { const a = actors.get(id); if (a) { a.recoil = 1; a.flash = .05; } },
    hurt(id) { const a = actors.get(id); if (a) a.hit = 1; },
    muzzle(id, out) { const a = actors.get(id); return a?.seen ? out.copy(a.muzzle) : null; },
    /** Leaves a body where someone died. */
    fall(e, team, ffa, from) {
      const local_ = Math.atan2(-(e.x - from.x), -(e.z - from.z)) - e.yaw, front = Math.cos(local_) < 0; const c = { look: e.look, id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, team, ffa, age: 0, clip: ["deathA", "deathB", "deathC"][Math.floor(Math.random() * 3)], gun: e.gun, vx: e.vx * .35 + (front ? 0 : .3), vz: e.vz * .35, gy: e.y + 1.1, gv: 1.2, spin: Math.random() * 3, floor: e.y };
      if (corpses.length >= bodies) corpses.shift(); corpses.push(c);
    },
    clear() { corpses.length = 0; actors.clear(); },
    /** Camera defaults to the hidden player. Set low for the mobile LOD. */
    update(entities, dt, time, { hidden = -1, ffa = false, view, camera: cam = camera, low: lowQuality = low } = {}) {
      viewer = view; free = ffa; cheap = lowQuality; eye = cam?.position ?? entities.find(e => e.id === hidden);
      for (const b of batches) b.inst.instanceCount = 0;
      const previous = gunCount; gunCount = count = 0;
      for (const e of entities) {
        let a = actors.get(e.id); if (!a) actors.set(e.id, a = fresh()); if (!e.alive) { a.seen = 0; a.w = {}; continue; } if (e.id === hidden) { a.seen = 0; weigh(a, e, dt); continue; } if (count >= capacity) break;
        pose(e, a, dt, time); rootQ.setFromAxisAngle(Y, e.yaw + Math.PI); root.compose(rootP.set(e.x, e.y, e.z), rootQ, one); stamp(e, e.shield > 0 ? .8 + Math.sin(time * 14) * .2 : 1);
        gun.premultiply(root); place(e.gun, gun);
        if (e.fit && pack?.lite && SOCKET[e.gun]) {
          const s = SOCKET[e.gun];
          if (e.fit.optic === "holo" || e.fit.optic === "reflex") place("holo", mb.makeTranslation(...s.optic).premultiply(gun));
          else if (e.fit.optic === "scope" && e.gun !== "longbow") place("scope", mb.makeTranslation(...s.optic).premultiply(gun));
          if (e.fit.muzzle === "suppressor") place("suppressor", mb.makeTranslation(...s.muzzle).premultiply(gun));
        }
        const s = SOCKET[e.gun] ?? SOCKET.bx14; a.muzzle.set(...s.muzzle).applyMatrix4(gun); a.eject.set(...s.eject).applyMatrix4(gun); a.seen = 1;
      }
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i]; c.age += dt; if (c.age > 9) { corpses.splice(i, 1); continue; }
        const k = Math.exp(-dt * 3); c.x += c.vx * dt; c.z += c.vz * dt; c.vx *= k; c.vz *= k; const sink = Math.max(0, c.age - 7.6) * .32; begin();
        if (moves) { mixClip(c.clip, c.age * 1.35, 1); end(); solve(); } else { gait({ phase: 0, speed: 0, low: 0 }); solve(); }
        rootQ.setFromAxisAngle(Y, c.yaw + Math.PI); root.compose(rootP.set(c.x, c.y - sink, c.z), rootQ, one); if (!moves) root.multiply(mb.makeRotationX(-Math.min(1.5, c.age * 4))).multiply(mb.makeTranslation(0, 0, 0)); stamp(c, Math.max(0, .5 - c.age * .5));
        c.gv -= 12 * dt; c.gy = Math.max(c.floor + .03 - sink, c.gy + c.gv * dt); const rest = c.gy <= c.floor + .04; if (!rest) c.spin += dt * 4; gunQ.setFromAxisAngle(Y, c.spin).multiply(qb.setFromAxisAngle(Z, rest ? Math.PI / 2 : c.spin)); place(c.gun, gun.compose(gunP.set(c.x + Math.sin(c.spin) * .5, c.gy, c.z + Math.cos(c.spin) * .5), gunQ, one));
      }
      for (const b of batches) {
        b.mesh.visible = b.inst.instanceCount > 0;
        if (b.mesh.visible) b.palm.needsUpdate = b.slot.needsUpdate = b.tint.needsUpdate = b.glow.needsUpdate = true;
      }
      texture.needsUpdate = true; guns.visible = gunCount > 0;
      for (let i = gunCount; i < previous; i++) guns.setVisibleAt(i, false);
    },
    extra: place,
    dispose() {
      texture.dispose(); material.dispose(); gunMaterial.dispose(); guns.dispose();
      for (const b of batches) { b.mesh.customDepthMaterial.dispose(); b.inst.dispose(); }
      if (!map) sources[0].geometry.dispose();
      if (!pack?.lite) for (const h of held.values()) h.g.dispose();
      group.removeFromParent();
    },
  };
}
/** Gun-space sockets shared by the first- and third-person models. */
export const SOCKET = {
  bx14: { muzzle: [0, .0745, -.61], optic: [0, .1065, -.067], iron: [-.0005, .1295, .003], under: [0, .0425, -.287], eject: [.026, .075, -.117], laser: [.031, .074, -.342], left: [0, .043, -.287], mag: [0, -.055, -.147] },
  koi9: { muzzle: [0, .1095, -.2185], optic: [0, .191, -.0519], iron: [0, .219, .1274], under: [0, .047, -.1254], eject: [.0213, .1009, .1882], laser: [.0252, .1137, -.0911], left: [0, .0274, -.096], mag: [0, -.1, .198] },
  breach12: { muzzle: [0, .0851, -.7542], optic: [0, .1097, -.0834], iron: [0, .1251, -.0275], under: [0, .0292, -.3199], eject: [.024, .0748, -.1393], laser: [.021, .0576, -.4833], left: [0, .0327, -.3242], mag: [0, .0361, -.1221] },
  longbow: { muzzle: [0, .0967, -.798], optic: [0, .1241, -.1107], iron: [0, .1555, -.0233], native: [0, .1852, .0944], under: [0, .028, -.3495], eject: [.0256, .0839, -.1223], laser: [.0233, .0606, -.3786], left: [0, .0303, -.2912], mag: [0, -.0093, -.1456] },
  m9: { muzzle: [0, .0228, -.1986], optic: [0, .0398, -.0438], iron: [0, .0408, .0007], under: [0, -.0212, -.0915], eject: [.012, .0371, -.065], laser: [0, 0, -.1074], left: [-.004, -.0583, .0198], mag: [0, -.106, .0092] },
  vectors: { muzzle: [0, .0527, -.1837], optic: [0, .0942, .0234], iron: [0, .1059, .0877], under: [0, .0164, -.0965], eject: [.0181, .072, -.0146], laser: [.0193, .0339, -.0907], left: [0, .0135, -.1024], mag: [0, -.1357, -.0058] },
};
