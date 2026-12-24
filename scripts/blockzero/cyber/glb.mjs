// Reads and writes the small, skinned GLBs used by the Block Zero operators.
// Meshopt's encoder is a build-time tool: point MESHOPT at its package folder.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const LIMIT = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function chunks(path) {
  const b = readFileSync(path), n = b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, 20 + n)), bin: b.subarray(28 + n) };
}

/** Meshes of a GLB as plain float arrays, skinned nodes with their inverse bind matrices. */
export async function readGlb(path) {
  await MeshoptDecoder.ready;
  const { json, bin } = chunks(path), views = new Map();
  const view = i => {
    if (views.has(i)) return views.get(i);
    const v = json.bufferViews[i], m = v.extensions?.EXT_meshopt_compression; let out;
    if (m) {
      out = new Uint8Array(m.count * m.byteStride);
      MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, bin.subarray(m.byteOffset || 0, (m.byteOffset || 0) + m.byteLength), m.mode, m.filter);
    } else out = Uint8Array.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    views.set(i, out); return out;
  };
  const read = i => {
    const a = json.accessors[i], T = TYPES[a.componentType], n = SIZE[a.type], raw = view(a.bufferView);
    const stride = json.bufferViews[a.bufferView].byteStride || n * T.BYTES_PER_ELEMENT, at = a.byteOffset || 0;
    const data = new DataView(raw.buffer, raw.byteOffset), out = a.type === "SCALAR" ? new Uint32Array(a.count) : new Float32Array(a.count * n);
    const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
    for (let j = 0; j < a.count; j++) for (let k = 0; k < n; k++) {
      const v = data[get](at + j * stride + k * T.BYTES_PER_ELEMENT, true);
      out[j * n + k] = a.normalized ? Math.max(-1, v / LIMIT[a.componentType]) : v;
    }
    return out;
  };
  const pictures = new Map(), image = i => { const t = json.textures[i], k = t.extensions?.EXT_texture_webp?.source ?? t.source; if (!pictures.has(k)) pictures.set(k, Buffer.from(view(json.images[k].bufferView))); return pictures.get(k); };
  const out = [], matrix = new THREE.Matrix4();
  const visit = (index, parent) => {
    const node = json.nodes[index], m = new THREE.Matrix4();
    if (node.matrix) m.fromArray(node.matrix);
    else m.compose(new THREE.Vector3(...node.translation ?? [0, 0, 0]), new THREE.Quaternion(...node.rotation ?? [0, 0, 0, 1]), new THREE.Vector3(...node.scale ?? [1, 1, 1]));
    m.premultiply(parent);
    if (node.mesh !== undefined) for (const p of json.meshes[node.mesh].primitives) {
      const attributes = Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, read(i)]));
      const skin = node.skin !== undefined && json.skins[node.skin];
      const mat = json.materials?.[p.material], pbr = mat?.pbrMetallicRoughness;
      out.push({ name: node.name, matrix: m.clone(), attributes, index: read(p.indices),
        bones: skin && skin.joints.map(j => json.nodes[j].name), inverse: skin && read(skin.inverseBindMatrices),
        material: mat && { name: mat.name, diff: pbr?.baseColorTexture && image(pbr.baseColorTexture.index), nor: mat.normalTexture && image(mat.normalTexture.index),
          arm: pbr?.metallicRoughnessTexture && image(pbr.metallicRoughnessTexture.index), color: pbr?.baseColorFactor, metal: pbr?.metallicFactor, rough: pbr?.roughnessFactor } });
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const n of json.scenes[0].nodes) visit(n, matrix);
  return out;
}

/** Positions are quantised to 16 bits per mesh. The scale moves into the inverse
 *  bind matrices, so the skinning shader needs no extra transform. */
export async function writeGlb(path, { meshes, bones, parents, bind, material, images, folder }) {
  const { MeshoptEncoder } = await import(pathToFileURL(resolve(join(folder, "meshopt_encoder.js"))).href);
  await MeshoptEncoder.ready;
  const bin = [], j = { asset: { version: "2.0", generator: "blockzero" }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], skins: [], accessors: [], bufferViews: [], buffers: [{}, { extensions: { EXT_meshopt_compression: { fallback: true } } }],
    materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], extensionsUsed: ["EXT_meshopt_compression", "EXT_texture_webp", "KHR_mesh_quantization"], extensionsRequired: ["EXT_meshopt_compression", "EXT_texture_webp", "KHR_mesh_quantization"] };
  let size = 0, spare = 0;
  const push = bytes => { const at = size; bin.push(Buffer.from(bytes)); size += bytes.length; const pad = -size & 3; if (pad) { bin.push(Buffer.alloc(pad)); size += pad; } return at; };
  const plain = bytes => { j.bufferViews.push({ buffer: 0, byteOffset: push(bytes), byteLength: bytes.length }); return j.bufferViews.length - 1; };
  const packed = (array, count, stride, mode) => {
    const raw = new Uint8Array(array.buffer, array.byteOffset, array.byteLength), code = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, mode);
    const v = { buffer: 1, byteOffset: spare, byteLength: raw.length, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: push(code), byteLength: code.length, mode, byteStride: stride, count } } };
    if (mode === "ATTRIBUTES") Object.assign(v, { byteStride: stride, target: 34962 }); else v.target = 34963;
    spare += raw.length + (-raw.length & 3); j.bufferViews.push(v); return j.bufferViews.length - 1;
  };
  const accessor = a => j.accessors.push(a) - 1;
  images.forEach(([name, file], i) => { j.images.push({ name, mimeType: "image/webp", bufferView: plain(readFileSync(file)) }); j.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } }); });
  j.materials.push({ name: material, pbrMetallicRoughness: { roughnessFactor: .8, metallicFactor: 0, baseColorTexture: { index: 0 } }, normalTexture: { index: 1 } });
  bones.forEach((name, i) => { const p = parents[i]; j.nodes.push({ name, translation: bind[i].map((v, k) => v - (p < 0 ? 0 : bind[p][k])) }); });
  parents.forEach((p, i) => { if (p < 0) j.scenes[0].nodes.push(i); else (j.nodes[p].children ??= []).push(i); });
  for (const mesh of meshes) {
    // Reorder for the vertex cache before packing.
    const list = Uint32Array.from(mesh.index), [remap, unique] = MeshoptEncoder.reorderMesh(list, true, true), order = new Uint32Array(unique);
    remap.forEach((to, from) => { if (to !== 0xffffffff) order[to] = from; });
    const n = unique, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const i of order) for (let k = 0; k < 3; k++) { const v = mesh.position[i * 3 + k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
    const mid = lo.map((v, k) => (v + hi[k]) / 2), half = Math.max(...lo.map((v, k) => (hi[k] - v) / 2));
    const position = new Int16Array(n * 4), normal = new Int8Array(n * 4), uv = new Uint16Array(n * 2), joints = new Uint8Array(n * 4), weights = new Uint8Array(n * 4), detail = new Uint8Array(n * 4);
    order.forEach((i, o) => {
      for (let k = 0; k < 3; k++) { position[o * 4 + k] = Math.round((mesh.position[i * 3 + k] - mid[k]) / half * 32767); normal[o * 4 + k] = Math.round(mesh.normal[i * 3 + k] * 127); detail[o * 4 + k] = Math.round(mesh.detail[i * 3 + k] * 255); }
      for (let k = 0; k < 2; k++) uv[o * 2 + k] = Math.round(Math.min(1, Math.max(0, mesh.uv[i * 2 + k])) * 65535);
      let sum = 0; for (let k = 0; k < 4; k++) { joints[o * 4 + k] = mesh.joints[i * 4 + k]; sum += weights[o * 4 + k] = Math.round(mesh.weights[i * 4 + k] * 255); }
      weights[o * 4] += 255 - sum;
    });
    const attribute = (array, stride, componentType, type, normalized, extra) => accessor({ bufferView: packed(array, n, stride, "ATTRIBUTES"), componentType, count: n, type, ...(normalized ? { normalized } : {}), ...extra });
    const bMin = [32767, 32767, 32767], bMax = [-32768, -32768, -32768];
    for (let o = 0; o < n; o++) for (let k = 0; k < 3; k++) { const v = position[o * 4 + k]; if (v < bMin[k]) bMin[k] = v; if (v > bMax[k]) bMax[k] = v; }
    const bounds = { min: bMin, max: bMax };
    const primitive = { attributes: {
      POSITION: attribute(position, 8, 5122, "VEC3", true, bounds), NORMAL: attribute(normal, 4, 5120, "VEC3", true), TEXCOORD_0: attribute(uv, 4, 5123, "VEC2", true),
      JOINTS_0: attribute(joints, 4, 5121, "VEC4"), WEIGHTS_0: attribute(weights, 4, 5121, "VEC4", true), _DETAIL: attribute(detail, 4, 5121, "VEC3", true) }, material: 0 };
    const index = Uint16Array.from(list);
    primitive.indices = accessor({ bufferView: packed(index, index.length, 2, "TRIANGLES"), componentType: 5123, count: index.length, type: "SCALAR" });
    const inverse = new Float32Array(bones.length * 16);
    bind.forEach((b, i) => new THREE.Matrix4().makeTranslation(-b[0], -b[1], -b[2]).multiply(new THREE.Matrix4().makeTranslation(...mid)).multiply(new THREE.Matrix4().makeScale(half, half, half)).toArray(inverse, i * 16));
    j.skins.push({ joints: bones.map((_, i) => i), inverseBindMatrices: accessor({ bufferView: plain(new Uint8Array(inverse.buffer)), componentType: 5126, count: bones.length, type: "MAT4" }) });
    j.meshes.push({ name: mesh.name, primitives: [primitive] });
    j.scenes[0].nodes.push(j.nodes.push({ name: mesh.name, mesh: j.meshes.length - 1, skin: j.skins.length - 1 }) - 1);
  }
  j.buffers[0].byteLength = size; j.buffers[1].byteLength = spare;
  let text = Buffer.from(JSON.stringify(j)); text = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]);
  const head = Buffer.alloc(20), tail = Buffer.alloc(8);
  head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + size, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4E4F534A, 16);
  tail.writeUInt32LE(size, 0); tail.writeUInt32LE(0x004E4942, 4);
  writeFileSync(path, Buffer.concat([head, text, tail, ...bin])); return 28 + text.length + size;
}
