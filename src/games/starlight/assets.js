// Downloads and prepares the baked set once per visit. Node and the single-file
// offline edition get null here and use the generated stand-ins in models.js and world.js.
import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, offline } from "../../art.js";

const SETS = ["marble", "parquet", "velvet", "plaster", "terrazzo"], WEAVES = ["satin", "jacquard", "wool", "leather"];
export const CAST = ["celine", "sora", "amara", "ren"];
export const VENUES = ["grand-atelier", "shibuya-prism", "riviera-terrace"];
const SKY = { "grand-atelier": "atelier", "shibuya-prism": "prism", "riviera-terrace": "riviera" };

let cache = null, loading = null;
export const getAssets = () => cache;
export function prepareStarlight() {
  if (cache || offline()) return Promise.resolve(cache);
  return loading ??= load().catch((e) => { console.warn("Starlight Runway art is unavailable, using generated art.", e.message); return null; }).finally(() => { loading = null; });
}

// Meshopt stores positions as integers and hides the scale inside the bind matrices.
// Undo that, so every body and garment can share one plain skeleton.
function plain(mesh, rest) {
  const source = mesh.geometry, g = new T.BufferGeometry(), joints = mesh.skeleton.bones.map((b) => rest.findIndex((r) => r.name === b.name));
  const first = rest[joints[0]], undo = new T.Matrix4().makeTranslation(first.at[0], first.at[1], first.at[2]).multiply(mesh.skeleton.boneInverses[0]).multiply(mesh.bindMatrix);
  const p = source.attributes.position, v = new T.Vector3(), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(undo).toArray(out, i * 3);
  const uv = source.attributes.uv, uvs = new Float32Array(uv.count * 2); for (let i = 0; i < uv.count; i++) { uvs[i * 2] = uv.getX(i); uvs[i * 2 + 1] = uv.getY(i); }
  const n = source.attributes.normal, normals = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) v.fromBufferAttribute(n, i).normalize().toArray(normals, i * 3);
  const c = source.attributes.color, paint = new Uint8Array(c.count * 4); for (let i = 0; i < c.count; i++) { paint[i * 4] = c.getX(i) * 255; paint[i * 4 + 1] = c.getY(i) * 255; paint[i * 4 + 2] = c.getZ(i) * 255; paint[i * 4 + 3] = c.getW(i) * 255; }
  const s = source.attributes.skinIndex, index = new Uint8Array(s.count * 4); for (let i = 0; i < s.count; i++) for (let k = 0; k < 4; k++) index[i * 4 + k] = joints[s.getComponent(i, k)];
  const w = source.attributes.skinWeight, weight = new Float32Array(w.count * 4); for (let i = 0; i < w.count; i++) for (let k = 0; k < 4; k++) weight[i * 4 + k] = w.getComponent(i, k);
  g.setAttribute("position", new T.BufferAttribute(out, 3)); g.setAttribute("normal", new T.BufferAttribute(normals, 3)); g.setAttribute("uv", new T.BufferAttribute(uvs, 2)); g.setAttribute("paint", new T.BufferAttribute(paint, 4, true));
  g.setAttribute("skinIndex", new T.BufferAttribute(index, 4)); g.setAttribute("skinWeight", new T.BufferAttribute(weight, 4)); g.setIndex(source.index.clone());
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 1.1, 0), 1.7); g.name = mesh.name; return g;
}

async function load() {
  const pack = artPack("./starlight/"), { REST } = await import("./models.js"), figure = {}, textures = pack.textures;
  const people = ({ scene }) => scene.traverse((o) => { if (o.isSkinnedMesh) figure[o.name] = plain(o, REST); });
  const set = ({ scene }) => {
    scene.updateMatrixWorld(true);
    scene.traverse((node) => {
      if (!node.name.startsWith("prop_")) return;
      const parts = []; node.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry, matrix: o.matrixWorld.clone(), material: o.material }); });
      const box = new T.Box3(); for (const q of parts) { q.geometry.computeBoundingBox(); box.union(q.geometry.boundingBox.clone().applyMatrix4(q.matrix)); }
      pack.props[node.name.slice(5)] = { parts, box };
    });
  };
  const atlas = async (name) => { const t = await pack.image("tex/" + name); t.flipY = false; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.anisotropy = 4; textures[name] = t; };
  const tile = async (name, color) => { const t = await pack.image("tex/" + name, color); t.anisotropy = 8; textures[name] = t; };
  const hdr = {};
  await Promise.all([
    pack.model("cast").then(people), pack.model("couture").then(people), pack.model("props").then(set),
    ...CAST.flatMap((c) => [atlas(c + "_face"), atlas(c + "_hair")]),
    ...SETS.flatMap((s) => [tile(s + "_diff", true), tile(s + "_nor", false), tile(s + "_rough", false)]), ...WEAVES.map((w) => tile(w + "_nor", false)),
    ...VENUES.map(async (v) => { const t = await new HDRLoader().loadAsync(pack.url(SKY[v] + ".hdr")); t.mapping = T.EquirectangularReflectionMapping; hdr[v] = t; }),
  ]);
  return cache = { ...pack, figure, hdr };
}
