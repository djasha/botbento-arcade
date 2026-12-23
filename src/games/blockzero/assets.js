// Streams Block Zero art. Everything here is optional: without a network, in
// Node or in an exported HTML file the game builds the same map from colliders.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, offline } from "../../art.js";

const pack = {};
let anisotropy=1;
export function textureQuality(renderer,...sources) {
  if (!renderer?.capabilities?.getMaxAnisotropy) return;
  anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy());
  for (const source of sources) {
    if (source?.isTexture) filter(source);
    else source?.traverse?.(m=>{
      for (const mat of [m.material].flat()) if (mat) {
        for (const t of Object.values(mat)) if (t?.isTexture) filter(t);
        for (const u of Object.values(mat.uniforms??{})) if (u.value?.isTexture) filter(u.value);
      }
    });
  }
}
export function filter(t) {
  if (t.isRenderTargetTexture || t.isDataTexture || t.isCompressedTexture || t.isDepthTexture) return;
  if (t.anisotropy===anisotropy && t.generateMipmaps && t.minFilter===THREE.LinearMipmapLinearFilter) return;
  t.anisotropy=anisotropy; t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.needsUpdate=true;
}
let art, essential;
const file = path => new URL("blockzero/" + path + "?v=" + __ART_VERSION__, document.baseURI).href;
export const fileUrl = file;
const loads = new Map();
const once = (key, make) => { if (!loads.has(key)) loads.set(key, make().catch(error => { loads.delete(key); throw error; })); return loads.get(key); };
const glb = path => once(path, async () => (await art.model(path.slice(0, -4))).scene);
const picture = (path, color, flip = true) => once(path, async () => {
  const t = await new THREE.TextureLoader().loadAsync(file(path));
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flip; return t;
});
const json = path => once(path, async () => { const r = await fetch(file(path)); if (!r.ok) throw new Error(path + " " + r.status); return r.json(); });

export const canStream = () => !offline();
/** Map meshes, lightmap and sky for one map id. */
export async function loadMapArt(id, manifest) {
  if (!canStream()) return null;
  art ??= artPack("./blockzero/");
  const at = "maps/" + id + "/", { world, light, sky, hdr } = manifest.files;
  const [scene, lightmap, dome, probe, vista, props, facades, clouds] = await Promise.all([glb(at + world), light ? picture(at + light, true, false) : null, sky ? picture(at + sky, true) : null,
    hdr ? once(at + hdr, () => new HDRLoader().loadAsync(file(at + hdr))) : null, glb("tex/outskirts.glb"),
    glb("tex/"+id+".glb"), id==="skydeck" ? picture("tex/facades.webp",true) : null,
    picture("tex/"+id+"-clouds.webp",true)]);
  if (lightmap) { lightmap.channel = 1; lightmap.generateMipmaps = false; lightmap.minFilter = THREE.LinearFilter; }
  return { id, scene, light: lightmap, sky: dome, hdr: probe, vista, props, facades, clouds };
}
export const gunModel = id => once("gun:" + id, async () => { const g = await glb("weapons/" + id + ".glb"); g.traverse(o=>{if(o.material) for(const t of Object.values(o.material)) if(t?.isTexture)filter(t);}); pack[id] = g; return g; });
/** Loads what the first frame needs. Remaining guns follow in the background. */
export function prepareAssets(loadout = {}) {
  if (!canStream()) return Promise.resolve(null);
  art ??= artPack("./blockzero/");
  return essential ??= Promise.all([
    glb("weapons/operator.glb"), json("weapons/moves.json"), glb("weapons/hands.glb"), glb("weapons/lite.glb"), glb("weapons/attachments.glb"), glb("weapons/dummy.glb"), picture("weapons/skins.webp", true, false).catch(() => null),
    glb("tex/gear.glb"),
    ...new Set([loadout.primary ?? "bx14", loadout.secondary ?? "m9"].map(gunModel)),
  ]).then(([operator, moves, hands, lite, attachments, dummy, skins, gear]) => Object.assign(pack, { operator, moves, hands, lite, attachments, dummy, skins, gear }), error => { essential = null; throw error; });
}
export const assets = () => pack.operator ? pack : null;
