// A small software renderer for the operator studio. It poses the shipped mesh
// with the game's own createOperators and repeats the preview's lights, backdrop
// and grade, so portraits need neither a GPU nor a browser.
//   node scripts/blockzero/cyber/render.mjs OUT.png LOOKS [portrait|full|back|head] [atlas] [far]
//   node scripts/blockzero/cyber/render.mjs WORK portraits     writes portrait8..13.webp
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as THREE from "three";
import { createOperators, LOOKS } from "../../../src/games/blockzero/operators.js";
import { lightRig } from "../../../src/games/blockzero/world.js";
import { readGlb } from "./glb.mjs";
import { decode, png, webp } from "./image.mjs";

const dir = fileURLToPath(new URL("../../../public/blockzero/weapons/", import.meta.url));
const { min, max, abs, floor, hypot, exp, sin, PI } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
const cache = new Map(), image = key => { if (!cache.has(key)) cache.set(key, decode(key)); return cache.get(key); };
function tap(img, u, v, out, srgb) {
  const x = (u - floor(u)) * img.width - .5, y = (v - floor(v)) * img.height - .5, i = floor(x), j = floor(y), f = x - i, g = y - j; out[0] = out[1] = out[2] = out[3] = 0;
  for (let q = 0; q < 4; q++) { const a = q & 1, b = q >> 1, w = (a ? f : 1 - f) * (b ? g : 1 - g), o = (clamp(j + b, 0, img.height - 1) * img.width + clamp(i + a, 0, img.width - 1)) * 4; for (let k = 0; k < 4; k++) out[k] += w * (srgb && k < 3 ? LINEAR[img.data[o + k]] : img.data[o + k] / 255); } return out;
}
const material = m => { const t = new THREE.Texture(); t.name = m.name; return Object.assign(new THREE.MeshStandardMaterial({ map: t, normalMap: t, roughnessMap: t }), { userData: { art: m } }); };
export async function group(path) {
  const g = new THREE.Group(), mats = new Map();
  for (const m of await readGlb(path)) {
    const geo = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(m.index, 1)), a = m.attributes; if (!mats.has(m.material.name)) mats.set(m.material.name, material(m.material));
    for (const [k, n] of [["POSITION", "position"], ["NORMAL", "normal"], ["TEXCOORD_0", "uv"], ["JOINTS_0", "skinIndex"], ["WEIGHTS_0", "skinWeight"], ["_DETAIL", "_detail"], ["COLOR_0", "color"]]) if (a[k]) geo.setAttribute(n, new THREE.BufferAttribute(a[k], a[k].length / (a.POSITION.length / 3), k === "TEXCOORD_0"));
    const node = m.bones ? new THREE.SkinnedMesh(geo, mats.get(m.material.name)) : new THREE.Mesh(geo, mats.get(m.material.name)); node.name = m.name;
    if (m.bones) node.skeleton = new THREE.Skeleton(m.bones.map(name => Object.assign(new THREE.Bone(), { name })), m.bones.map((_, i) => new THREE.Matrix4().fromArray(m.inverse, i * 16))); else node.applyMatrix4(m.matrix); g.add(node);
  }
  return g;
}
let pack;
async function assets(gun) {
  pack ??= { moves: JSON.parse(readFileSync(join(dir, "moves.json"))), operator: await group(join(dir, "operator.glb")), street: await group(join(dir, "street.glb")), cyber: await group(join(dir, "cyber.glb")), lite: await group(join(dir, "lite.glb")) };
  pack.guns ??= {}; pack.guns[gun] ??= await readGlb(join(dir, gun + ".glb")); return pack;
}
/** World-space triangles of one studio subject, its hands and its weapon. */
export async function scene(look, { yaw = 0, gun = "sunbird", far = false } = {}) {
  const p = await assets(gun), stage = new THREE.Scene(), ops = createOperators({ scene: stage, pack: p, rig: lightRig(), camera: null, capacity: 1, bodies: 1 }), soup = [];
  const e = { id: 0, look, team: 1, x: 0, y: -.92, z: 0, yaw: PI + .14 + yaw, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun, fit: {}, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100, breath: 0, scan: 0, studioTime: 0 };
  for (let i = 0; i < 30; i++) ops.update([e], .05, i * .05, { hidden: -1, view: 1, camera: { position: new THREE.Vector3(0, 0, 3) }, low: far });
  // Skin the body from the same bone rows the vertex shader reads.
  const source = (look >= 8 ? p.cyber : look >= 5 ? p.street : p.operator).getObjectByName("look" + look + (far ? "_far" : "")), g = source.geometry, uniform = bones(ops), row = i => uniform.subarray(i * 12, i * 12 + 12), P = g.attributes.position, N = g.attributes.normal, J = g.attributes.skinIndex, W = g.attributes.skinWeight, n = P.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let q = 0; q < 2; q++) { const m = row(J.getComponent(i, q)), w = W.getComponent(i, q), x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = N.getX(i), b = N.getY(i), c = N.getZ(i); for (let k = 0; k < 3; k++) { pos[i * 3 + k] += w * (m[k * 4] * x + m[k * 4 + 1] * y + m[k * 4 + 2] * z + m[k * 4 + 3]); nor[i * 3 + k] += w * (m[k * 4] * a + m[k * 4 + 1] * b + m[k * 4 + 2] * c); } }
  soup.push({ kind: "body", index: g.index.array, pos, nor, uv: g.attributes.uv.array, detail: g.attributes._detail.array, art: source.material.userData.art });
  const guns = ops.group.children.find(c => c.isBatchedMesh && c !== ops.mesh), M = new THREE.Matrix4(), v = new THREE.Vector3();
  for (let i = 0; i < guns.instanceCount; i++) {
    if (!guns.getVisibleAt(i)) continue; const r = guns.getGeometryRangeAt(guns.getGeometryIdAt(i)), G = guns.geometry; guns.getMatrixAt(i, M); const nm = new THREE.Matrix3().getNormalMatrix(M), c = r.vertexCount, ps = new Float32Array(c * 3), ns = new Float32Array(c * 3), uv = new Float32Array(c * 2);
    for (let j = 0; j < c; j++) { v.fromBufferAttribute(G.attributes.position, r.vertexStart + j).applyMatrix4(M).toArray(ps, j * 3); v.fromBufferAttribute(G.attributes.normal, r.vertexStart + j).applyMatrix3(nm).normalize().toArray(ns, j * 3); uv[j * 2] = G.attributes.uv.getX(r.vertexStart + j); uv[j * 2 + 1] = G.attributes.uv.getY(r.vertexStart + j); }
    const tint = LOOKS[look].glove ?? look & 3; for (let j = 0; j < c; j++) { uv[j * 2] = (uv[j * 2] + tint % 2) / 2; uv[j * 2 + 1] = (uv[j * 2 + 1] + (tint >> 1)) / 2; }
    soup.push({ kind: "prop", index: Uint32Array.from({ length: r.indexCount }, (_, j) => G.index.getX(r.indexStart + j) - r.vertexStart), pos: ps, nor: ns, uv, art: p.operator.getObjectByName("glove_open").material.userData.art });
  }
  const held = ops.group.children.find(c => !c.isBatchedMesh)?.matrix ?? new THREE.Matrix4();
  for (const part of p.guns[gun]) { const m = held.clone().multiply(part.matrix), nm = new THREE.Matrix3().getNormalMatrix(m), a = part.attributes, c = a.POSITION.length / 3, ps = new Float32Array(c * 3), ns = new Float32Array(c * 3); for (let j = 0; j < c; j++) { v.fromArray(a.POSITION, j * 3).applyMatrix4(m).toArray(ps, j * 3); v.fromArray(a.NORMAL, j * 3).applyMatrix3(nm).normalize().toArray(ns, j * 3); } soup.push({ kind: "prop", index: part.index, pos: ps, nor: ns, uv: a.TEXCOORD_0, art: part.material }); }
  return soup;
}
/** createOperators keeps its palette private, so read it from the shader hook. */
function bones(ops) { const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" }; ops.mesh.customDepthMaterial.onBeforeCompile(shader); return shader.uniforms.uBones.value.image.data; }

const LAMPS = [[[-2.4, 3, 2.4], 4.2, 0xffdcaf], [[2.5, .6, 3], 1.08, 0xbfd8e6], [[3, 1.4, -2.6], 6.7, 0x60d9ff], [[-3, .4, -5.2], 3.9, 0xffab58]].map(([p, power, hex]) => ({ d: p.map(v => v / hypot(...p)), c: [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => LINEAR[v] * power) }));
function probe(x, y, z, out) { const v = .5 + Math.asin(clamp(y, -1, 1)) / PI, u = Math.atan2(z, x) / (2 * PI) + .5, base = .067 + .39 * v + (v > .66 && v < .84 ? 1.28 : 0), cool = u > .11 && u < .29 && v > .39 && v < .68 ? 2.1 : 0, warm = u > .65 && u < .79 && v > .33 && v < .79 ? 2.5 : 0; out[0] = base + .49 * cool + warm; out[1] = base + .77 * cool + .72 * warm; out[2] = base + cool + .38 * warm; return out; }
/** Blurred copies of the probe for each roughness, sampled by direction. */
const lobes = (() => { const W = 48, H = 24, dir = (i, j) => { const u = (i + .5) / W, v = (j + .5) / H, p = (v - .5) * PI, a = (u - .5) * 2 * PI; return [Math.cos(p) * Math.cos(a), sin(p), Math.cos(p) * sin(a)]; }, src = [], c = [0, 0, 0]; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const d = dir(i, j); probe(...d, c); src.push([...d, Math.cos(((j + .5) / H - .5) * PI), ...c]); }
  return [600, 90, 22, 7, 2.6, 1].map((power, level) => { const t = new Float32Array(W * H * 3); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const d = dir(i, j); let s = 0, r = 0, g = 0, b = 0; for (const q of src) { const k = d[0] * q[0] + d[1] * q[1] + d[2] * q[2]; if (k <= 0) continue; const w = q[3] * (level === 5 ? k : k ** power); s += w; r += w * q[4]; g += w * q[5]; b += w * q[6]; } t.set([r / s, g / s, b / s], (j * W + i) * 3); }
    return (x, y, z, o) => { const u = (Math.atan2(z, x) / (2 * PI) + .5) * W - .5, v = clamp((.5 + Math.asin(clamp(y, -1, 1)) / PI) * H - .5, 0, H - 1.001), i = floor(u), k = floor(v), f = u - i, h = v - k; for (let e = 0; e < 3; e++) { const at = (a, b) => t[(min(H - 1, k + b) * W + (i + a + W) % W) * 3 + e]; o[e] = mix(mix(at(0, 0), at(1, 0), f), mix(at(0, 1), at(1, 1), f), h); } return o; }; }); })();

export async function render(look, { width = 220, height = 240, eye = [0, .58, 1.9], at = [0, .56, 0], fov = 24, yaw = 0, far = false, atlas = false, ss = 4, gun = "sunbird", exposure = .5, centre = .5, side = 0 } = {}) {
  const soup = await scene(look, { yaw, gun, far }), w = width * ss, h = height * ss, depth = new Float32Array(w * h).fill(1e9), hdr = new Float32Array(w * h * 3), id = new Int32Array(w * h).fill(-1), bary = new Float32Array(w * h * 2), owner = new Uint8Array(w * h);
  const F = at.map((v, i) => v - eye[i]), fl = hypot(...F); for (let i = 0; i < 3; i++) F[i] /= fl; const R = [-F[2], 0, F[0]], rl = hypot(...R); R[0] /= rl; R[2] /= rl; const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], K = h / 2 / Math.tan(fov * PI / 360);
  soup.forEach((m, o) => { const n = m.pos.length / 3, sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = m.pos[i * 3] - eye[0], y = m.pos[i * 3 + 1] - eye[1], z = m.pos[i * 3 + 2] - eye[2], d = x * F[0] + y * F[1] + z * F[2]; sz[i] = d; sx[i] = w * (.5 + side) + K * (x * R[0] + z * R[2]) / d; sy[i] = h / 2 - K * (x * U[0] + y * U[1] + z * U[2]) / d; }
    for (let t = 0; t < m.index.length; t += 3) { const a = m.index[t], b = m.index[t + 1], c = m.index[t + 2]; if (sz[a] < .05 || sz[b] < .05 || sz[c] < .05) continue; const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]); if (area >= 0) continue; // counter-clockwise faces only, as on the GPU
      const x0 = max(0, Math.ceil(min(sx[a], sx[b], sx[c]) - .5)), x1 = min(w - 1, floor(max(sx[a], sx[b], sx[c]) - .5)), y0 = max(0, Math.ceil(min(sy[a], sy[b], sy[c]) - .5)), y1 = min(h - 1, floor(max(sy[a], sy[b], sy[c]) - .5));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + .5, py = y + .5, B = ((px - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (py - sy[a])) / area, C = ((sx[b] - sx[a]) * (py - sy[a]) - (px - sx[a]) * (sy[b] - sy[a])) / area; if (B < 0 || C < 0 || B + C > 1) continue; const A = 1 - B - C, iz = A / sz[a] + B / sz[b] + C / sz[c], z = 1 / iz, q = y * w + x; if (z < depth[q]) { depth[q] = z; id[q] = t; owner[q] = o; bary[q * 2] = B / sz[b] * z; bary[q * 2 + 1] = C / sz[c] * z; } } }
  });
  // Shade. Key-light shadows come from a coarse height field along the lamp.
  const L = LAMPS[0].d, sr = [L[2], 0, -L[0]], sl = hypot(...sr); sr[0] /= sl; sr[2] /= sl; const su = [L[1] * sr[2] - L[2] * sr[1], L[2] * sr[0] - L[0] * sr[2], L[0] * sr[1] - L[1] * sr[0]], SM = 1024, SS = SM / 2.6, shadow = new Float32Array(SM * SM).fill(-1e9), project = (x, y, z) => [(x * sr[0] + z * sr[2]) * SS + SM / 2, (x * su[0] + y * su[1] + z * su[2]) * SS + SM / 2, x * L[0] + y * L[1] + z * L[2]];
  for (const m of soup) for (let t = 0; t < m.index.length; t += 3) { const v = [0, 1, 2].map(k => { const i = m.index[t + k] * 3; return project(m.pos[i], m.pos[i + 1], m.pos[i + 2]); }), [a, b, c] = v, area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (!area) continue; for (let y = max(0, Math.ceil(min(a[1], b[1], c[1]))); y <= min(SM - 1, max(a[1], b[1], c[1])); y++) for (let x = max(0, Math.ceil(min(a[0], b[0], c[0]))); x <= min(SM - 1, max(a[0], b[0], c[0])); x++) { const B = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, C = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; if (B < 0 || C < 0 || B + C > 1) continue; const d = a[2] + B * (b[2] - a[2]) + C * (c[2] - a[2]); if (d > shadow[y * SM + x]) shadow[y * SM + x] = d; } }
  const lit = (x, y, z) => { const [a, b, d] = project(x, y, z); let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += shadow[clamp(floor(b + j * 1.5), 0, SM - 1) * SM + clamp(floor(a + i * 1.5), 0, SM - 1)] < d + .012 ? 1 : 0; return s / 25; };
  const T = [0, 0, 0, 0], S = [0, 0, 0, 0], D = [0, 0, 0, 0], Q = [0, 0, 0, 0], E = [0, 0, 0], G = [0, 0, 0], street = look >= 5, synth = look >= 8, stem = look === 7 ? 6 : look, kit = look >= 5 ? "head" + look : "kit" + [0, 1, 2, 0, 3][look], hd = atlas ? null : ["look" + stem, kit].map(n => ["diff", "nor", "rough"].map(k => image(join(dir, n + "_" + k + ".webp"))));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = y * w + x, o = q * 3; if (id[q] < 0) { back((x + .5) / w, 1 - (y + .5) / h, width / height, centre, hdr, o, exposure); continue; }
    const m = soup[owner[q]], t = id[q], a = m.index[t], b = m.index[t + 1], c = m.index[t + 2], B = bary[q * 2], C = bary[q * 2 + 1], A = 1 - B - C, get = (arr, n, k) => arr[a * n + k] * A + arr[b * n + k] * B + arr[c * n + k] * C;
    const X = get(m.pos, 3, 0), Y = get(m.pos, 3, 1), Z = get(m.pos, 3, 2); let n0 = get(m.nor, 3, 0), n1 = get(m.nor, 3, 1), n2 = get(m.nor, 3, 2), nl = hypot(n0, n1, n2) || 1; n0 /= nl; n1 /= nl; n2 /= nl;
    let v0 = eye[0] - X, v1 = eye[1] - Y, v2 = eye[2] - Z; nl = hypot(v0, v1, v2); v0 /= nl; v1 /= nl; v2 /= nl; const u = get(m.uv, 2, 0), v = get(m.uv, 2, 1);
    // Tangents from the triangle's own UV gradient.
    const e1 = [0, 1, 2].map(k => m.pos[b * 3 + k] - m.pos[a * 3 + k]), e2 = [0, 1, 2].map(k => m.pos[c * 3 + k] - m.pos[a * 3 + k]), du1 = m.uv[b * 2] - m.uv[a * 2], dv1 = m.uv[b * 2 + 1] - m.uv[a * 2 + 1], du2 = m.uv[c * 2] - m.uv[a * 2], dv2 = m.uv[c * 2 + 1] - m.uv[a * 2 + 1], det = du1 * dv2 - du2 * dv1; let tx = [0, 0, 0], ty = [0, 0, 0]; if (abs(det) > 1e-12) { tx = e1.map((s, k) => (s * dv2 - e2[k] * dv1) / det); ty = e1.map((s, k) => (e2[k] * du1 - s * du2) / det); const d = max(hypot(...tx), hypot(...ty)) || 1; tx = tx.map(s => s / d); ty = ty.map(s => s / d); }
    let rough, metal, ao = 1, glow = 0, optic = 0, skin = 0, nx, ny, r, g, bl, eyeball = 0, display = 0;
    if (m.kind === "body") {
      tap(image(m.art.diff), u, v, T, true); tap(image(m.art.nor), u, v, S, false); r = T[0]; g = T[1]; bl = T[2]; nx = S[0]; ny = S[1]; rough = S[2]; const fx = u * 2 - floor(u * 2), rows = synth ? 3 : 2, fy = v * rows - floor(v * rows);
      if (hd && (street || fy < .5)) { const head = fx < .5, s = hd[head ? 1 : 0], hu = fx * 2 % 1, hv = fy * (street ? 1 : 2); tap(s[0], hu, hv, D, true); r = D[0]; g = D[1]; bl = D[2]; tap(s[1], hu, hv, Q, false); nx = Q[0]; ny = Q[1]; tap(s[2], hu, hv, Q, false); rough = Q[0]; }
      ao = get(m.detail, 3, 0); eyeball = get(m.detail, 3, 2); skin = (1 - smooth(.015, .049, abs(T[3] - .353))) * (1 - eyeball); if (synth) { optic = 1 - smooth(.03, .07, abs(T[3] - .627)); glow = 1 - smooth(.08, .25, rough); } else if (street) display = fx > .5625 && fx < .625 && fy > .9375 ? look > 5 ? 2 : 6 : 0;
      ao = mix(ao, 1, .54 * max(eyeball, skin)); r *= ao; g *= ao; bl *= ao; metal = mix((T[3] > .46 ? 1 : 0) * (1 - smooth(.38, .51, rough)) * .55, .76, optic); rough = mix(mix(clamp(rough, .36, .91), .245, eyeball), .145, optic); const k = mix(.86, .53, skin); nx = (nx * 2 - 1) * k; ny = (ny * 2 - 1) * k;
    } else { tap(image(m.art.diff), u, v, T, true); r = T[0]; g = T[1]; bl = T[2]; tap(image(m.art.nor), u, v, S, false); nx = S[0] * 2 - 1; ny = S[1] * 2 - 1; tap(image(m.art.arm), u, v, S, false); ao = S[0]; rough = max(.1, S[1]); metal = S[2]; r *= ao; g *= ao; bl *= ao; }
    const nz = Math.sqrt(max(.01, 1 - nx * nx - ny * ny)), b0 = n0, b1 = n1, b2 = n2; let q0 = tx[0] * nx + ty[0] * ny + n0 * nz, q1 = tx[1] * nx + ty[1] * ny + n1 * nz, q2 = tx[2] * nx + ty[2] * ny + n2 * nz; nl = hypot(q0, q1, q2); q0 /= nl; q1 /= nl; q2 /= nl;
    const nv = max(.02, q0 * v0 + q1 * v1 + q2 * v2), al = rough * rough, a2 = al * al, f = [r, g, bl].map(s => mix(.04, s, metal)), dif = [r, g, bl].map(s => s * (1 - metal)), sum = [0, 0, 0], shade = lit(X + b0 * .006, Y + b1 * .006, Z + b2 * .006);
    LAMPS.forEach((lamp, i) => { const nl = q0 * lamp.d[0] + q1 * lamp.d[1] + q2 * lamp.d[2]; if (nl <= 0) return; const s = i ? 1 : shade; let h0 = lamp.d[0] + v0, h1 = lamp.d[1] + v1, h2 = lamp.d[2] + v2; const hl = hypot(h0, h1, h2); h0 /= hl; h1 /= hl; h2 /= hl; const nh = max(0, q0 * h0 + q1 * h1 + q2 * h2), vh = max(0, v0 * h0 + v1 * h1 + v2 * h2), dn = nh * nh * (a2 - 1) + 1, dd = a2 / (PI * dn * dn), vis = .5 / (nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2)), fr = (1 - vh) ** 5; for (let k = 0; k < 3; k++) sum[k] += lamp.c[k] * nl * s * (dif[k] / PI + (f[k] + (1 - f[k]) * fr) * dd * vis); });
    lobes[5](q0, q1, q2, E); const rn = 2 * nv, rx = rn * q0 - v0, ry = rn * q1 - v1, rz = rn * q2 - v2, lv = clamp((rough - .1) / .9 * 5, 0, 4), li = floor(lv); lobes[li](rx, ry, rz, G); const g0 = [...G]; lobes[min(5, li + 1)](rx, ry, rz, G); const amb = .92, ea = [-1 * rough + 1, -.0275 * rough + .0425, -.572 * rough + 1.04, .022 * rough - .04], a4 = min(ea[0] * ea[0], 2 ** (-9.28 * nv)) * ea[0] + ea[1], fa = -1.04 * a4 + ea[2], fb = 1.04 * a4 + ea[3];
    for (let k = 0; k < 3; k++) { const sp = mix(g0[k], G[k], lv - li); sum[k] += amb * (E[k] * dif[k] + sp * (f[k] * fa + fb) * mix(.6, 1, ao)); }
    const fres = 1 - abs(b0 * v0 + b1 * v1 + b2 * v2), base = [r, g, bl], key = L, wn = b0 * key[0] + b1 * key[1] + b2 * key[2], wrap = max(0, .34 + wn) / 1.34 - max(wn, 0); for (let k = 0; k < 3; k++) hdr[o + k] = sum[k] + base[k] * (glow * 3.4 + display + optic * (.16 + .75 * fres)) + skin * base[k] * [1, .46, .28][k] * wrap * .56;
  }
  const light = bloom(hdr, w, h, ss), out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const c = [0, 0, 0]; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const q = ((y * ss + j) * w + x * ss + i) * 3; for (let k = 0; k < 3; k++) c[k] += film((hdr[q + k] + light[q + k] * .5) * exposure) / (ss * ss); }
    const l = c[0] * .2126 + c[1] * .7152 + c[2] * .0722, s = smooth(.05, .6, l); for (let k = 0; k < 3; k++) { let t = c[k] * mix([.93, .985, 1.05][k], [1.03, 1, .955][k], s); t = l + (t - l) * 1.073; t = clamp(t); t = t * t * (3 - 2 * t) * .28 + t * .72; out[(y * width + x) * 3 + k] = Math.round(255 * clamp(t) ** (1 / 2.2)); } }
  return { width, height, data: out };
}
const film = x => { x = max(0, x); return clamp(x * (x * 2.51 + .03) / (x * (x * 2.43 + .59) + .14)); };
function back(u, v, aspect, centre, out, o) {
  const fract = x => x - floor(x), px = (u - centre) * aspect, py = v - .5, r = hypot(px * .62, py), pool = exp(-r * r * 7), s = (px - py * .51) * 3.4, f = fract(s), w = .012, seam = 1 - smooth(w * .5, w * 2, min(f, 1 - f)), face = mix(.88, 1.12, f) * (1 + .07 * sin(floor(s) * 2.4)), lamp = (a, b) => exp(-((px - a) ** 2 + (py - b) ** 2) * 6), l0 = lamp(-.55, -.35), l1 = lamp(.6, .3), edge = 1 - smooth(w * 2, w * 4, abs(f - w * 3));
  [[.010, .105, .03, .20, .01], [.014, .135, .045, .095, .12], [.018, .155, .05, .02, .115]].forEach(([a, b, c, d, e], k) => { out[o + k] = mix(a, b, pool) * face * (1 - .45 * seam) + c * edge * pool + (d * l0 + e * l1) * .34 * face; });
}
function bloom(hdr, w, h, ss) { // A wide, thresholded glow, as in the game's dual filter.
  const q = ss * 2, W = Math.ceil(w / q), H = Math.ceil(h / q), a = new Float32Array(W * H * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 3, l = max(hdr[o], hdr[o + 1], hdr[o + 2]), k = smooth(1.1, 2.64, l) / (q * q), p = (floor(y / q) * W + floor(x / q)) * 3; for (let e = 0; e < 3; e++) a[p + e] += min(24, hdr[o + e]) * k; }
  const blur = (src, s) => { const n = Math.ceil(s * 2.5), g = Array.from({ length: n + 1 }, (_, i) => exp(-i * i / 2 / s / s)), t = g.reduce((m, v, i) => m + v * (i ? 2 : 1), 0); let cur = src; for (const [dx, dy] of [[1, 0], [0, 1]]) { const d = new Float32Array(src.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let i = -n; i <= n; i++) { const X = clamp(x + dx * i, 0, W - 1), Y = clamp(y + dy * i, 0, H - 1), k = g[abs(i)] / t; for (let e = 0; e < 3; e++) d[(y * W + x) * 3 + e] += cur[(Y * W + X) * 3 + e] * k; } cur = d; } return cur; };
  const one = blur(a, 1.4), two = blur(a, 4.5), out = new Float32Array(hdr.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = clamp((x + .5) / q - .5, 0, W - 1.001), fy = clamp((y + .5) / q - .5, 0, H - 1.001), i = floor(fx), j = floor(fy), u = fx - i, v = fy - j; for (let e = 0; e < 3; e++) { let s = 0; for (const m of [one, two]) { const at = (a, b) => m[((j + b) * W + i + a) * 3 + e]; s += mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v) * .9; } out[(y * w + x) * 3 + e] = s; } } return out;
}
export const VIEWS = { portrait: { eye: [0, .69, 1.9], at: [0, .675, 0], fov: 14.8, exposure: .47 }, full: { width: 420, height: 860, at: [0, -.02, 0], eye: [0, .1, 4.6], fov: 24, ss: 2 }, back: { width: 420, height: 860, at: [0, -.02, 0], eye: [0, .1, 4.6], fov: 24, ss: 2, yaw: PI }, head: { width: 640, height: 700, ss: 2, eye: [0, .66, 1.35], at: [0, .62, 0] } };
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [to, looks, view = "portrait", ...flags] = process.argv.slice(2), shots = [];
  if (looks === "portraits") {
    for (let look = 8; look < LOOKS.length; look++) { const s = await render(look, VIEWS.portrait), at = join(to, `portrait${look}.png`); png(at, s.width, s.height, s.data); webp(at, join(dir, `portrait${look}.webp`)); }
    process.exit();
  }
  for (const look of looks.split(",").map(Number)) shots.push(await render(look, { ...VIEWS[view], atlas: flags.includes("atlas"), far: flags.includes("far") }));
  const W = shots.reduce((s, i) => s + i.width, 0), H = shots[0].height, sheet = new Uint8Array(W * H * 3); let x = 0; for (const s of shots) { for (let y = 0; y < H; y++) sheet.set(s.data.subarray(y * s.width * 3, (y + 1) * s.width * 3), (y * W + x) * 3); x += s.width; } png(to, W, H, sheet);
}
