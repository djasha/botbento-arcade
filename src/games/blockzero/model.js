// The shareable 3D model: the in-game operator with a BX-14, frozen mid-watch and
// baked into coloured geometry. Works in Node without a canvas, network or art.
// Kept out of index.js so that players never download it.
import * as THREE from "three";
import { shape, data } from "./model-data.js";

/** Positions, colours and faces are stored as small differences in base-128. */
function unpack() {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0)), n = shape.vertices; let at = 0;
  const next = () => { let v = 0, m = 1, b; do { b = bytes[at++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const running = (scale, base = [0, 0, 0]) => { const out = new Float32Array(n * 3), sum = [0, 0, 0]; for (let i = 0; i < n * 3; i++) out[i] = (sum[i % 3] += next()) * scale + base[i % 3]; return out; };
  const position = running(shape.span / 16383, shape.low), color = running(1 / 127), index = new Uint32Array(shape.faces.reduce((a, b) => a + b) * 3); let high = 0;
  for (let i = 0; i < index.length; i++) { index[i] = high - next(); high = Math.max(high, index[i] + 1); }
  const c = new THREE.Color(); for (let i = 0; i < n; i++) c.setRGB(color[i * 3], color[i * 3 + 1], color[i * 3 + 2], THREE.SRGBColorSpace).toArray(color, i * 3);
  return { position, color, index };
}

/** Smooth shading across colour seams, with machined edges kept sharp. */
function shade(position, index) {
  const n = position.length / 3, own = new Float32Array(n * 3), faces = new Float32Array(index.length), places = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), normal = new Float32Array(n * 3);
  const key = i => { const o = i * 3; return Math.round(position[o] * 9000) + "," + Math.round(position[o + 1] * 9000) + "," + Math.round(position[o + 2] * 9000); };
  for (let f = 0; f < index.length; f += 3) {
    a.fromArray(position, index[f] * 3); b.fromArray(position, index[f + 1] * 3).sub(a); c.fromArray(position, index[f + 2] * 3).sub(a); b.cross(c).toArray(faces, f);
    for (let k = 0; k < 3; k++) { const v = index[f + k], at = key(v); own[v * 3] += b.x; own[v * 3 + 1] += b.y; own[v * 3 + 2] += b.z; if (!places.has(at)) places.set(at, []); places.get(at).push(f); }
  }
  for (let i = 0; i < n; i++) {
    a.fromArray(own, i * 3).normalize(); c.set(0, 0, 0);
    for (const f of places.get(key(i)) ?? []) { b.fromArray(faces, f); if (b.dot(a) > .5 * b.length()) c.add(b); }
    if (c.lengthSq() < 1e-20) c.copy(a); if (c.lengthSq() < 1e-20) c.set(0, 1, 0); c.normalize().toArray(normal, i * 3);
  }
  return normal;
}

let source;
export function createAsset(accent = "#ff7a3d") {
  source ??= (() => { const s = unpack(); s.normal = shade(s.position, s.index); return s; })();
  const root = new THREE.Group(), looks = [["Uniform", { roughness: .86 }], ["Weapon", { roughness: .46, metalness: .42 }], ["Squad colour", { roughness: .7, color: new THREE.Color(accent) }]]; root.name = "Block Zero Operator"; let from = 0;
  for (const [part, [name, finish]] of looks.entries()) {
    const count = shape.faces[part] * 3, faces = source.index.subarray(from, from + count), map = new Map(), index = new Uint32Array(count), position = [], normal = [], color = []; from += count; if (!count) continue;
    faces.forEach((v, i) => {
      if (!map.has(v)) { map.set(v, map.size); for (let k = 0; k < 3; k++) { position.push(source.position[v * 3 + k]); normal.push(source.normal[v * 3 + k]); } const [r, g, b] = source.color.subarray(v * 3, v * 3 + 3), light = Math.min(1, (r * .3 + g * .6 + b * .1) * 3); part === 2 ? color.push(light, light, light) : color.push(r, g, b); }
      index[i] = map.get(v);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3)); g.setIndex(new THREE.BufferAttribute(map.size < 65536 ? Uint16Array.from(index) : index, 1));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, ...finish })); mesh.name = name; root.add(mesh);
  }
  return root;
}
