// Operators. All combatants and fallen bodies are one instanced, GPU-skinned
// mesh: poses are blended from clips on the CPU, aim and hands are solved with
// IK against the held gun, and bone matrices go to the shader in one texture.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchMaterial } from "./world.js";
import { STAND } from "./sim.js";

export const TEAM = [{ name: "Alpha", tint: [1.0, .30, .13], glow: [1, .42, .10], css: "#ff7a3d" }, { name: "Bravo", tint: [.05, .52, .56], glow: [.10, .92, 1], css: "#2fd6e0" }];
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
  add("neck_01", .12, .10, .12, 0, 1.49, -.03, dark); add("head", .20, .24, .23, 0, 1.68, .0, dark); add("head", .23, .13, .26, 0, 1.78, -.01, plate, 1); add("head", .205, .075, .05, 0, 1.68, .105, [1, 1, 1], 2);
  for (const [s, k] of [["l", 1], ["r", -1]]) {
    add("upperarm_" + s, .30, .115, .125, k * .32, 1.445, -.068, cloth); add("upperarm_" + s, .13, .05, .16, k * .23, 1.51, -.068, plate, 1); add("lowerarm_" + s, .27, .095, .10, k * .61, 1.442, -.07, cloth); add("hand_" + s, .17, .05, .09, k * .83, 1.436, -.05, dark);
    add("thigh_" + s, .15, .41, .17, k * .092, .73, .01, pants); add("calf_" + s, .12, .42, .13, k * .09, .32, -.02, pants); add("calf_" + s, .12, .12, .05, k * .09, .52, .07, plate, 1); add("foot_" + s, .10, .09, .26, k * .09, .046, .035, dark);
  }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}

const skinPars = /* glsl */`
attribute vec4 skinIndex,skinWeight;attribute float aSlot;attribute vec3 aTint;attribute vec4 aGlow;uniform highp sampler2D uBones;varying vec3 vTint;varying vec4 vGlow;
mat4 boneAt(float i){int x=int(i)*3,y=int(aSlot);vec4 a=texelFetch(uBones,ivec2(x,y),0),b=texelFetch(uBones,ivec2(x+1,y),0),c=texelFetch(uBones,ivec2(x+2,y),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}`;
function skinShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + skinPars)
    .replace("#include <skinbase_vertex>", "mat4 skin=boneAt(skinIndex.x)*skinWeight.x+boneAt(skinIndex.y)*skinWeight.y+boneAt(skinIndex.z)*skinWeight.z+boneAt(skinIndex.w)*skinWeight.w;vTint=aTint;vGlow=aGlow;")
    .replace("#include <skinnormal_vertex>", "objectNormal=mat3(skin)*objectNormal;").replace("#include <skinning_vertex>", "transformed=(skin*vec4(transformed,1.)).xyz;");
}

export function createOperators({ scene, pack, rig, capacity = 32, bodies = 8 }) {
  const moves = decodeMoves(pack?.moves), total = capacity + bodies, group = new THREE.Group(); group.name = "operators"; scene.add(group);
  let geometry, inverse = BIND.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z)), order = BONES.map((_, i) => i), map = null;
  if (pack?.operator) {
    let skinned; pack.operator.traverse(o => { if (o.isSkinnedMesh) skinned = o; });
    geometry = skinned.geometry; map = skinned.material; order = skinned.skeleton.bones.map(b => B[b.name]); inverse = skinned.skeleton.boneInverses.map(m => m.clone());
  } else geometry = blockOperator();
  const inst = new THREE.InstancedBufferGeometry(); inst.index = geometry.index; for (const [k, a] of Object.entries(geometry.attributes)) inst.setAttribute(k, a);
  const slot = new THREE.InstancedBufferAttribute(new Float32Array(total).map((_, i) => i), 1), tint = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3), glow = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4);
  tint.setUsage(THREE.DynamicDrawUsage); glow.setUsage(THREE.DynamicDrawUsage); inst.setAttribute("aSlot", slot); inst.setAttribute("aTint", tint); inst.setAttribute("aGlow", glow); inst.instanceCount = 0;
  const data = new Float32Array(N * 3 * 4 * total), texture = new THREE.DataTexture(data, N * 3, total, THREE.RGBAFormat, THREE.FloatType), uniforms = { uBones: { value: texture } };
  const material = map ? new THREE.MeshStandardMaterial({ map: map.map, normalMap: map.normalMap, roughnessMap: map.roughnessMap, metalnessMap: map.metalnessMap, aoMap: map.aoMap, roughness: 1, metalness: 1 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 });
  if (map?.aoMap) { material.aoMap = map.aoMap; for (const t of [map.map, map.normalMap]) t.anisotropy = 4; }
  // The diffuse alpha channel carries the team mask: .5..1 tint, 0 glowing visor.
  const mask = map ? "vec4 texel=texture2D(map,vMapUv);float m=clamp(texel.a*2.-1.,0.,1.),visor=step(texel.a,.2);diffuseColor.rgb*=texel.rgb;" : "float m=clamp(vColor.a,0.,1.)*step(vColor.a,1.5),visor=step(1.5,vColor.a);";
  patchMaterial(material, rig, { key: "op" + (map ? 1 : 0), team: mask + "diffuseColor.a=1.;float shade=dot(diffuseColor.rgb,vec3(.333))*2.6;diffuseColor.rgb=mix(diffuseColor.rgb,vTint*shade,m*.86);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01),visor);" });
  material.userData.pars = "varying vec3 vTint;varying vec4 vGlow;";
  material.userData.after = shader => {
    skinShader(shader, uniforms);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "{float rimF=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);totalEmissiveRadiance+=vGlow.rgb*(visor*2.6*vGlow.a+rimF*.20*vGlow.a);}");
    if (!map) shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
  };
  if (!map) { // Vertex colour path: colour first, then the mask.
    const before = material.onBeforeCompile; material.onBeforeCompile = s => { before(s); s.fragmentShader = s.fragmentShader.replace("float m=clamp(vColor.a", "diffuseColor.rgb*=vColor.rgb;float m=clamp(vColor.a"); };
  }
  const mesh = new THREE.Mesh(inst, material); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial(); mesh.customDepthMaterial.onBeforeCompile = s => { skinShader(s, uniforms); s.vertexShader = s.vertexShader.replace("varying vec3 vTint;varying vec4 vGlow;", "").replace("vTint=aTint;vGlow=aGlow;", ""); };
  mesh.customDepthMaterial.customProgramCacheKey = () => "bzdepth";

  // Held guns: one instanced mesh per type.
  const held = new Map(), local = new THREE.Matrix4(), gunMaterial = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), rig, { key: "lite", paint: true });
  for (const id of ["bx14", "koi9", "breach12", "longbow", "m9", "vectors", "frag", "knife", "holo", "scope", "suppressor"]) {
    const src = pack?.lite?.getObjectByName(id); let g, m = gunMaterial, base = new THREE.Matrix4();
    if (src) { g = src.geometry; src.updateMatrixWorld(true); base = src.matrixWorld.clone(); }
    else { if (["holo", "scope", "suppressor", "knife"].includes(id)) continue; const long = id === "frag" ? .07 : ["m9", "vectors"].includes(id) ? .24 : .74; g = new THREE.BoxGeometry(.045, .07, long).translate(0, .05, -long * .28); m = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .4 }); }
    const im = new THREE.InstancedMesh(g, m, total); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = false; im.receiveShadow = true; group.add(im); held.set(id, { im, base });
  }
  const place = (id, matrix) => { const h = held.get(id); if (h && h.im.count < total) h.im.setMatrixAt(h.im.count++, local.multiplyMatrices(matrix, h.base)); };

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
  function solve(from = 0) { for (let i = from; i < N; i++) { const p = PARENT[i]; if (p < 0) { world[i].copy(rot[i]); pos[i].copy(hips); } else { world[i].multiplyQuaternions(world[p], rot[i]); pos[i].copy(bind[i]).sub(bind[p]).applyQuaternion(world[p]).add(pos[p]); } } }
  const basis = (q, d, b) => { vd.copy(b).addScaledVector(d, -b.dot(d)).normalize(); ve.crossVectors(d, vd); ma.makeBasis(d, vd, ve); return q.setFromRotationMatrix(ma); }, armBase = { l: basis(Q(), X.clone(), Z.clone().negate()).invert(), r: basis(Q(), X.clone().negate(), Z.clone().negate()).invert() };
  const S = V(), W = V(), E = V(), D = V(), P = V();
  function reachArm(side, target, pole, handQ, weight = 1) {
    const u = B["upperarm_" + side], l = B["lowerarm_" + side], h = B["hand_" + side], a = .296, b = .281; S.copy(pos[u]); W.copy(target); D.subVectors(W, S); let len = D.length(); const max = (a + b) * .995; if (len > max) { W.copy(S).addScaledVector(D, max / len); len = max; } D.normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1), sin = Math.sqrt(1 - cos * cos); P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(S).addScaledVector(D, cos * a).addScaledVector(P, sin * a);
    va.subVectors(E, S).normalize(); qa.multiplyQuaternions(basis(qb, va, P), armBase[side]); world[u].slerp(qa, weight); vb.subVectors(W, E).normalize(); qa.multiplyQuaternions(basis(qb, vb, P), armBase[side]); world[l].slerp(qa, weight);
    if (weight >= 1) { pos[l].copy(E); pos[h].copy(W); } else { pos[l].copy(bind[l]).sub(bind[u]).applyQuaternion(world[u]).add(pos[u]); pos[h].copy(bind[h]).sub(bind[l]).applyQuaternion(world[l]).add(pos[l]); }
    if (handQ) world[h].slerp(handQ, weight);
  }
  // Bind frames of the hands: fingers, palm.
  const frame = (q, f, p) => { ve.crossVectors(f, p); ma.makeBasis(f, p, ve); return q.setFromRotationMatrix(ma); }, handBase = { l: frame(Q(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0)).invert(), r: frame(Q(), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)).invert() }, hl = Q(), hr = Q();
  function write(row, root) { // root: entity matrix
    for (let i = 0; i < N; i++) { const b = order[i]; mw.compose(pos[b], world[b], one); mb.multiplyMatrices(root, mw).multiply(inverse[i]); const e = mb.elements, o = (row * N + i) * 12; data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12]; data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13]; data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14]; }
  }

  const actors = new Map(), corpses = [], root = new THREE.Matrix4(), rootQ = Q(), rootP = V();
  const fresh = () => ({ phase: Math.random(), speed: 0, w: {}, low: 0, air: 0, slide: 0, sprint: 0, ads: 0, recoil: 0, lean: 0, turn: 0, yaw: 0, muzzle: new THREE.Vector3(), eject: new THREE.Vector3(), flash: 0, seen: 0, hit: 0 });
  const RATE = { run: 5.0, walk: 2.2, sprint: 7.2, back: 2.4, left: 2.6, right: 2.6, sneak: 1.5 };
  function weigh(a, e, dt) {
    const sp = Math.hypot(e.vx, e.vz), s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = -(e.vx * s + e.vz * c), r = e.vx * c - e.vz * s, t = {};
    a.speed += (sp - a.speed) * Math.min(1, dt * 10); const move = clamp(a.speed / 1.4, 0, 1), total = Math.abs(f) + Math.abs(r) || 1;
    if (e.slide > 0) t.slide = 1; else if (!e.grounded) t.air = 1; else if (e.crouch) { t.crouch = 1 - move; t.sneak = move; } else {
      t.idle = 1 - move; const fw = Math.max(0, f) / total * move, bk = Math.max(0, -f) / total * move, sd = Math.abs(r) / total * move; const fast = clamp((a.speed - 6.3) / 1, 0, 1), mid = clamp((a.speed - 2.6) / 1.4, 0, 1); t.sprint = fw * fast; t.run = fw * (1 - fast) * mid; t.walk = fw * (1 - fast) * (1 - mid); t.back = bk; t[r > 0 ? "right" : "left"] = sd;
    }
    const k = 1 - Math.exp(-dt * 14); let rate = 0, all = 0; for (const n of new Set([...Object.keys(a.w), ...Object.keys(t)])) { const v = (a.w[n] ?? 0) + ((t[n] ?? 0) - (a.w[n] ?? 0)) * k; if (v < .004 && !t[n]) delete a.w[n]; else { a.w[n] = v; all += v; } if (RATE[n] && v) rate += v * a.speed / RATE[n] / (moves ? moves.clips[n].seconds : .7); }
    a.phase = (a.phase + rate * dt) % 1; a.total = all || 1; const near = (key, v, speed) => { a[key] += (v - a[key]) * (1 - Math.exp(-dt * speed)); };
    near("low", e.slide > 0 ? 1.15 : e.crouch ? 1 : 0, 12); near("sprint", e.sprint, 14); near("ads", e.ads, 14); a.recoil = Math.max(0, a.recoil - dt * 9); a.flash = Math.max(0, a.flash - dt); a.hit = Math.max(0, a.hit - dt * 5);
  }
  let count = 0;
  function pose(e, a, dt, time) {
    weigh(a, e, dt); begin();
    if (moves) { for (const [n, w] of Object.entries(a.w)) mixClip(n, RATE[n] ? a.phase * moves.clips[n].seconds : time + e.id * .7, w / a.total); end(); } else gait(a);
    // Torso follows the aim. Model space faces +z, so looking up is a negative turn about x.
    const pitch = clamp(e.pitch, -1.2, 1.2), calm = .72; for (const b of [1, 2, 3]) { rot[b].slerp(qa.identity(), calm); rot[b].premultiply(qb.setFromAxisAngle(X, -pitch * .19 + .035 + a.sprint * .09 - a.hit * .05)); } rot[0].slerp(qa.identity(), a.w.slide > .5 ? 0 : .35 * (1 - a.sprint)); solve();
    if (a.w.slide > .4) { va.subVectors(pos[5], pos[0]); }
    // Head looks along the aim.
    qa.setFromAxisAngle(X, -pitch * .85); world[5].copy(world[4]).slerp(qa, .85); solveHead();
    // Gun pose in model space (muzzle -z in gun space, model faces +z: half turn).
    const hold = HOLD[e.gun] ?? HOLD.bx14, pistol = e.gun === "m9" || e.gun === "vectors", up = a.sprint * (1 - a.ads), reload = e.reload, r = a.recoil;
    gunP.set(pistol ? -.055 : -.095, (pistol ? -.155 : -.165 - (1 - a.ads) * .035) - (e.gun === "koi9" ? .075 : 0), pistol ? .44 : e.gun === "koi9" ? .34 : .20).applyQuaternion(qa.setFromAxisAngle(X, -pitch)); gunP.add(pos[5]); gunP.y += .11; gunP.z -= r * .035;
    gunQ.setFromAxisAngle(X, -pitch - r * .035); let roll = 0, yawG = 0;
    if (up > .01) { const m = pistol ? .5 : 1; gunQ.multiply(qb.setFromAxisAngle(X, up * .62 * m)); yawG = up * .72 * m; gunP.lerp(va.set(-.13, 0, .24).add(pos[3]).add(vb.set(0, -.06, 0)), up * .85); }
    if (reload > 0) { const k = Math.sin(clamp(reload, 0, 1) * Math.PI); roll = -k * .42; gunQ.multiply(qb.setFromAxisAngle(X, -k * .22)); gunP.y -= k * .05; }
    if (e.melee > 0) { const k = Math.sin(clamp(e.melee, 0, 1) * Math.PI); gunP.z += k * .24; gunP.y += k * .05; yawG += k * .5; }
    if (yawG) gunQ.premultiply(qb.setFromAxisAngle(Y, yawG)); gunQ.multiply(qb.setFromAxisAngle(Z, roll)); gunQ.multiply(qb.setFromAxisAngle(Y, Math.PI));
    gun.compose(gunP, gunQ, one);
    // Hands on the grip and the fore-end.
    const F = va.set(0, 0, -1).applyQuaternion(gunQ).clone(), U = vb.set(0, 1, 0).applyQuaternion(gunQ).clone(), R = vc.set(1, 0, 0).applyQuaternion(gunQ).clone(), L = V(), RT = V();
    RT.copy(gunP).addScaledVector(F, -.075).addScaledVector(U, -.028).addScaledVector(R, .012); hr.multiplyQuaternions(frame(qb, vd.copy(F).addScaledVector(U, -.18).normalize().clone(), R.clone().negate()), handBase.r);
    if (pistol) { L.set(hold[0], hold[1], hold[2]).applyMatrix4(gun).addScaledVector(F, -.055).addScaledVector(R, -.035).addScaledVector(U, -.035); hl.multiplyQuaternions(frame(qb, vd.copy(F).addScaledVector(R, .35).normalize().clone(), vc.copy(R).addScaledVector(F, -.35).normalize().clone()), handBase.l); }
    else { L.set(hold[0], hold[1], hold[2]).applyMatrix4(gun).addScaledVector(U, -.052).addScaledVector(R, -.055).addScaledVector(F, -.04); const f = vd.copy(R).multiplyScalar(.75).addScaledVector(F, .66).normalize().clone(); hl.multiplyQuaternions(frame(qb, f, U.clone().addScaledVector(f, -U.dot(f)).normalize()), handBase.l); }
    if (reload > 0 && reload < 1) { const t = reload, belt = va.set(.13, -.36, .1).add(pos[3]), mag = vb.set(0, -.09, -.12).applyMatrix4(gun); const k = t < .22 ? [L, mag, t / .22] : t < .45 ? [mag, belt, (t - .22) / .23] : t < .72 ? [belt, mag, (t - .45) / .27] : [mag, L, (t - .72) / .28]; L.copy(k[0]).lerp(k[1].clone(), ease(clamp(k[2], 0, 1))); }
    if (e.throwing > 0) { const t = e.throwing, back = vc.set(-.34, .22, -.16).add(pos[3]), out = vb.set(-.12, .20, .52).add(pos[3]); RT.lerp(t < .5 ? back : out, Math.sin(Math.min(1, t * 1.25) * Math.PI)); }
    reachArm("r", RT, P.set(-.75, -.8, -.25).clone(), hr); reachArm("l", L, P.set(.65, -.85, .1).clone(), hl);
    return pistol;
  }
  function solveHead() { pos[5].copy(bind[5]).sub(bind[4]).applyQuaternion(world[4]).add(pos[4]); for (const s of ["l", "r"]) { const c = B["clavicle_" + s]; world[c].copy(world[3]); pos[c].copy(bind[c]).sub(bind[3]).applyQuaternion(world[3]).add(pos[3]); const u = B["upperarm_" + s]; pos[u].copy(bind[u]).sub(bind[c]).applyQuaternion(world[c]).add(pos[c]); } }
  function stamp(row, team, ffa, power) { const t = tintOf(team, ffa); tint.array.set(t.tint, row * 3); glow.array.set([...t.glow, power], row * 4); }

  return {
    group, mesh, actors,
    fire(id) { const a = actors.get(id); if (a) { a.recoil = 1; a.flash = .05; } },
    hurt(id) { const a = actors.get(id); if (a) a.hit = 1; },
    muzzle(id, out) { const a = actors.get(id); return a?.seen ? out.copy(a.muzzle) : null; },
    /** Leaves a body where someone died. */
    fall(e, team, ffa, from) {
      const local_ = Math.atan2(-(e.x - from.x), -(e.z - from.z)) - e.yaw, front = Math.cos(local_) < 0; const c = { id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, team, ffa, age: 0, clip: ["deathA", "deathB", "deathC"][Math.floor(Math.random() * 3)], gun: e.gun, vx: e.vx * .35 + (front ? 0 : .3), vz: e.vz * .35, gy: e.y + 1.1, gv: 1.2, spin: Math.random() * 3, floor: e.y };
      if (corpses.length >= bodies) corpses.shift(); corpses.push(c);
    },
    clear() { corpses.length = 0; actors.clear(); },
    /** entities: interpolated states. hidden: id drawn as first person. */
    update(entities, dt, time, { hidden = -1, ffa = false, frustum = null } = {}) {
      for (const h of held.values()) h.im.count = 0; count = 0;
      for (const e of entities) {
        let a = actors.get(e.id); if (!a) actors.set(e.id, a = fresh()); if (!e.alive) { a.seen = 0; a.w = {}; continue; } if (e.id === hidden) { a.seen = 0; weigh(a, e, dt); continue; } if (count >= capacity) break;
        pose(e, a, dt, time); rootQ.setFromAxisAngle(Y, e.yaw + Math.PI); root.compose(rootP.set(e.x, e.y, e.z), rootQ, one); write(count, root); stamp(count, e.team, ffa, e.shield > 0 ? .55 + Math.sin(time * 14) * .45 : 1); count++;
        gun.premultiply(root); const drop = e.throwing > 0 && false; if (!drop) { place(e.gun, gun); if (e.fit) { const s = pack?.lite && SOCKET[e.gun]; if (s) { if (e.fit.optic === "holo" || e.fit.optic === "reflex") place("holo", mb.makeTranslation(...s.optic).premultiply(gun)); else if (e.fit.optic === "scope" && e.gun !== "longbow") place("scope", mb.makeTranslation(...s.optic).premultiply(gun)); if (e.fit.muzzle === "suppressor") place("suppressor", mb.makeTranslation(...s.muzzle).premultiply(gun)); } } }
        const s = SOCKET[e.gun] ?? SOCKET.bx14; a.muzzle.set(...s.muzzle).applyMatrix4(gun); a.eject.set(...s.eject).applyMatrix4(gun); a.seen = 1;
      }
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i]; c.age += dt; if (c.age > 9) { corpses.splice(i, 1); continue; }
        const k = Math.exp(-dt * 3); c.x += c.vx * dt; c.z += c.vz * dt; c.vx *= k; c.vz *= k; const sink = Math.max(0, c.age - 7.6) * .32; begin();
        if (moves) { mixClip(c.clip, c.age * 1.35, 1); end(); solve(); } else { gait({ phase: 0, speed: 0, low: 0 }); solve(); }
        rootQ.setFromAxisAngle(Y, c.yaw + Math.PI); root.compose(rootP.set(c.x, c.y - sink, c.z), rootQ, one); if (!moves) root.multiply(mb.makeRotationX(-Math.min(1.5, c.age * 4))).multiply(mb.makeTranslation(0, 0, 0)); write(count, root); stamp(count, c.team, c.ffa, Math.max(0, .5 - c.age * .5)); count++;
        c.gv -= 12 * dt; c.gy = Math.max(c.floor + .03 - sink, c.gy + c.gv * dt); const rest = c.gy <= c.floor + .04; if (!rest) c.spin += dt * 4; gunQ.setFromAxisAngle(Y, c.spin).multiply(qb.setFromAxisAngle(Z, rest ? Math.PI / 2 : c.spin)); place(c.gun, gun.compose(gunP.set(c.x + Math.sin(c.spin) * .5, c.gy, c.z + Math.cos(c.spin) * .5), gunQ, one));
      }
      inst.instanceCount = count; mesh.visible = count > 0; texture.needsUpdate = true; tint.needsUpdate = glow.needsUpdate = true; for (const h of held.values()) { h.im.visible = h.im.count > 0; h.im.instanceMatrix.needsUpdate = true; }
    },
    extra(id, matrix) { place(id, matrix); const h = held.get(id); if (h) { h.im.visible = true; h.im.instanceMatrix.needsUpdate = true; } },
    dispose() { texture.dispose(); material.dispose(); mesh.customDepthMaterial.dispose(); inst.dispose(); if (!map) geometry.dispose(); gunMaterial.dispose(); for (const h of held.values()) h.im.dispose(); group.removeFromParent(); },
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
