// Builds the six cyberpunk operators: meshes, the shared match atlas and the
// studio charts. Everything is authored in code. Needs cwebp and Pillow.
//   MESHOPT=<meshoptimizer package folder> node scripts/blockzero/cyber/build.mjs WORK [looks]
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import * as THREE from "three";
import { figure } from "./figures.mjs";
import { skin } from "./skins.mjs";
import { occlude, HEAD } from "./kit.mjs";
import { readGlb, writeGlb } from "./glb.mjs";
import { png, decode, webp } from "./image.mjs";

const out = fileURLToPath(new URL("../../../public/blockzero/weapons/", import.meta.url));
export const LOOKS = [8, 9, 10, 11, 12, 13];
const byte = v => Math.max(0, Math.min(255, Math.round(v)));

/** The photographed head shared with Ace, in bind space and on its own chart. */
export async function photoHead() {
  const parts = {}, street = await readGlb(join(out, "street.glb"));
  for (const far of [false, true]) {
    const m = street.find(m => m.name === (far ? "look7_far" : "look7")), a = m.attributes, uv = a.TEXCOORD_0, n = uv.length / 2, map = new Int32Array(n).fill(-1);
    const inverse = m.inverse, bind = JSON.parse(readFileSync(join(out, "moves.json"))).bind, matrix = new THREE.Matrix4().fromArray(inverse, 5 * 16), p = new THREE.Vector3(), part = { v: [], c: [], w: [], f: [], blink: [] };
    const take = i => {
      if (map[i] >= 0) return map[i];
      p.fromArray(a.POSITION, i * 3).applyMatrix4(matrix).add(new THREE.Vector3(...bind[5]));
      part.v.push(p.toArray()); part.c.push([HEAD, uv[i * 2] * 4, (uv[i * 2 + 1] - .5) * 2]); part.blink.push([a._DETAIL[i * 3 + 1], a._DETAIL[i * 3 + 2]]);
      part.w.push([0, 1, 2, 3].map(k => [a.JOINTS_0[i * 4 + k], a.WEIGHTS_0[i * 4 + k]]).filter(w => w[1] > 0)); return map[i] = part.v.length - 1;
    };
    for (let i = 0; i < m.index.length; i += 3) { const t = [m.index[i], m.index[i + 1], m.index[i + 2]]; if (t.every(i => uv[i * 2] <= .2501 && uv[i * 2 + 1] >= .4999)) part.f.push(t.map(take)); }
    parts[far] = part;
  }
  return far => parts[far];
}

export async function reducer(folder) {
  const { MeshoptSimplifier } = await import(pathToFileURL(resolve(join(folder, "meshopt_simplifier.js"))).href); await MeshoptSimplifier.ready;
  return target => mesh => {
    if (mesh.index.length / 3 <= target) return mesh;
    const n = mesh.position.length / 3, extra = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) { extra.set(mesh.normal.slice(i * 3, i * 3 + 3), i * 5); extra.set(mesh.uv.slice(i * 2, i * 2 + 2), i * 5 + 3); }
    const [index, error] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(mesh.index), new Float32Array(mesh.position), 3, extra, 5, [.32, .32, .32, 1.4, 1.4], null, target * 3, .2, target < 5000 ? ["Prune"] : []);
    return { ...mesh, index: Array.from(index), error };
  };
}

/** Raw charts of one look at studio size, plus the half-size tile of the match atlas. */
export function charts(look, source) {
  const { head, body } = skin(look, 2048, source), out = {};
  for (const [name, sheet] of [["head", head], ["look", body]]) {
    const b = sheet.bake(1024), n = 1024 * 1024, diff = new Uint8Array(n * 3), nor = new Uint8Array(n * 3), rough = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) diff[i * 3 + k] = byte(b.c[i * 3 + k] * 255);
      let x = b.xy[i * 2], y = b.xy[i * 2 + 1], r = b.r[i];
      if (source.face && name === "head") {
        // Keep the photographed relief wherever the face shows.
        const u = (i % 1024 + .5) / 1024, v = (Math.floor(i / 1024) + .5) / 1024;
        if (!(u > .36 && v > .715) && !(v > .345 && u > .29 && u < .71) && v < .5 || u < .36 && v > .84) { const at = m => (Math.floor(v * m.size) * m.size + Math.floor(u * m.size)) * 4, o = at(source.normal), q = at(source.rough); x += source.normal.data[o] / 127.5 - 1; y += source.normal.data[o + 1] / 127.5 - 1; r = source.rough.data[q] / 255; }
      }
      nor[i * 3] = byte(128 + x * 127); nor[i * 3 + 1] = byte(128 + y * 127); nor[i * 3 + 2] = byte(128 + 127 * Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      rough.fill(byte(r * 255), i * 3, i * 3 + 3);
    }
    // The match tile. Thin light is widened so it survives minification.
    const s = 512, atlas = new Uint8Array(s * s * 4), relief = new Uint8Array(s * s * 3), h = sheet.size / 1024;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const o = y * s + x, c = [0, 0, 0], light = [0, 0, 0]; let nx = 0, ny = 0, r = 0, lit = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const q = (y * 2 + j) * 1024 + x * 2 + i, g = Math.max(0, 1 - rough[q * 3] / 60); lit += g; for (let k = 0; k < 3; k++) { c[k] += diff[q * 3 + k] / 4; light[k] += diff[q * 3 + k] * g; } nx += nor[q * 3] / 4; ny += nor[q * 3 + 1] / 4; r += rough[q * 3] / 4; }
      const k = Math.min(1, lit * .62); if (lit > 0) for (let e = 0; e < 3; e++) c[e] += (light[e] / lit - c[e]) * k;
      const a = sheet.a[Math.floor((y * 2 + 1) * h) * sheet.size + Math.floor((x * 2 + 1) * h)];
      atlas.set([byte(c[0]), byte(c[1]), byte(c[2]), a], o * 4); relief.set([byte(nx), byte(ny), byte(r * (1 - k))], o * 3);
    }
    out[name] = { diff, nor, rough, atlas, relief };
  }
  return out;
}

/** Bytes on disk for the six studio charts of one operator; its portrait takes the rest of 150 KB. */
const BUDGET = 136000;

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [work, only] = process.argv.slice(2); if (!work || !process.env.MESHOPT) throw Error("Usage: MESHOPT=<folder> build.mjs WORK [looks]");
  mkdirSync(work, { recursive: true });
  const looks = only ? only.split(",").map(Number) : LOOKS, head = await photoHead(), reduce = await reducer(process.env.MESHOPT), moves = JSON.parse(readFileSync(join(out, "moves.json")));
  const face = { face: decode(join(out, "head7_diff.webp")), normal: decode(join(out, "head7_nor.webp")), rough: decode(join(out, "head7_rough.webp")) };
  for (const look of looks) {
    const set = charts(look, look === 9 ? face : {});
    for (const [name, chart] of Object.entries(set)) {
      for (const key of ["diff", "nor", "rough"]) png(join(work, `${name}${look}_${key}.png`), 1024, 1024, chart[key]);
      writeFileSync(join(work, `${name}${look}.atlas`), chart.atlas); writeFileSync(join(work, `${name}${look}.relief`), chart.relief);
    }
    // Every operator starts at the studio quality and only gives some up when its six charts pass the budget.
    let bytes, quality = 86;
    do { quality -= 4; bytes = ["look", "head"].flatMap(n => ["diff", "nor", "rough"].map(key => { const size = String(key === "diff" ? 1024 : n === "head" ? 768 : 512), to = join(out, `${n}${look}_${key}.webp`); webp(join(work, `${n}${look}_${key}.png`), to, "-q", String(quality), "-resize", size, size); return statSync(to).size; })); } while (bytes.reduce((a, b) => a + b) > BUDGET && quality > 60);
    console.log("look" + look, "quality", quality, bytes.join(" "), "=", bytes.reduce((a, b) => a + b));
  }
  if (LOOKS.every(l => existsSync(join(work, `look${l}.atlas`)))) {
    const W = 2048, H = 1536, color = new Uint8Array(W * H * 4), relief = new Uint8Array(W * H * 3);
    LOOKS.forEach((look, slot) => ["head", "look"].forEach((name, half) => {
      const c = readFileSync(join(work, `${name}${look}.atlas`)), r = readFileSync(join(work, `${name}${look}.relief`)), x = (slot % 2) * 1024 + half * 512, y = (slot >> 1) * 512;
      for (let j = 0; j < 512; j++) { color.set(c.subarray(j * 2048, j * 2048 + 2048), ((y + j) * W + x) * 4); relief.set(r.subarray(j * 1536, j * 1536 + 1536), ((y + j) * W + x) * 3); }
    }));
    png(join(work, "cyber.png"), W, H, color); png(join(work, "cyber_surface.png"), W, H, relief);
    webp(join(work, "cyber.png"), join(work, "cyber.webp"), "-q", "80", "-exact"); webp(join(work, "cyber_surface.png"), join(work, "cyber_surface.webp"), "-q", "72");
  }
  const meshes = [];
  for (const look of LOOKS) for (const far of [false, true]) {
    const mesh = figure(look, far, { head }).finish(look - 8, reduce(far ? 2700 : 16000)); occlude(mesh);
    mesh.name = "look" + look + (far ? "_far" : ""); meshes.push(mesh); console.log(mesh.name, mesh.index.length / 3, "triangles", (mesh.error ?? 0).toFixed(4));
  }
  const size = await writeGlb(join(out, "cyber.glb"), { meshes, bones: moves.bones, parents: moves.parents, bind: moves.bind, material: "cyber", images: [["cyber", join(work, "cyber.webp")], ["cyber_surface", join(work, "cyber_surface.webp")]], folder: process.env.MESHOPT });
  console.log("cyber.glb", size, "atlas", statSync(join(work, "cyber.webp")).size, statSync(join(work, "cyber_surface.webp")).size);
}
