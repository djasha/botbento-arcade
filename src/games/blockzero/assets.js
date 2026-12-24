// Streams Block Zero art. Everything here is optional: without a network, in
// Node or in an exported HTML file the game builds the same map from colliders.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, offline } from "../../art.js";
import { armOf } from "./arms.js";
import { launcherModel } from "./ordnance.js";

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
  if (!t || t.isRenderTargetTexture || t.isDataTexture || t.isCompressedTexture || t.isDepthTexture) return;
  if (t.anisotropy===anisotropy && t.generateMipmaps && t.minFilter===THREE.LinearMipmapLinearFilter) return;
  t.anisotropy=anisotropy; t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.needsUpdate=true;
}
export function filterArt(renderer,level) {
  textureQuality(renderer,...Object.values(pack),level?.scene,level?.props);
}
let art, essential;
const file = path => new URL("blockzero/" + path + "?v=" + __ART_VERSION__, document.baseURI).href;
export const fileUrl = file;
const loads = new Map();
const once = (key, make) => { if (!loads.has(key)) loads.set(key, make().catch(error => { loads.delete(key); throw error; })); return loads.get(key); };
export function forgetMapArt(id) {
  for (const k of [...loads.keys()])
    if (k.startsWith("maps/" + id + "/") || k.startsWith("tex/" + id)) loads.delete(k);
}
// Limit decoded texture memory on phones and Low. Cloned glTF materials
// share image sources, so downsample each source just once before upload.
let compact = false;
export function setArtBudget(graphics = "auto") {
  const next = graphics === "low" || graphics === "auto" && matchMedia("(pointer: coarse), (max-width: 760px)").matches;
  if (next === compact) return false;
  compact = next;
  loads.clear(); essential = null;
  return true;
}
async function resizeSource(source, limit) {
  const image = source.data, scale = limit / Math.max(image.width,image.height);
  if (scale >= 1) return;
  try {
    source.data = await createImageBitmap(image, {
      resizeWidth: Math.max(1, Math.round(image.width*scale)), resizeHeight: Math.max(1, Math.round(image.height*scale)),
      resizeQuality: "medium", colorSpaceConversion: "none", premultiplyAlpha: "none",
    });
  } catch { /* Keep the original on browsers without bitmap resizing. */ }
}
const glb = path => once(path, async () => {
  const small = compact;
  const model = (await art.model(path.slice(0, -4))).scene;
  if (small && typeof createImageBitmap === "function") {
    const sources = new Set();
    model.traverse(({material:m}) => {
      if (m) for (const t of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.aoMap,m.emissiveMap])
        if (t?.image) sources.add(t.source);
    });
    await Promise.all([...sources].map(source => resizeSource(source,1024)));
  }
  model.traverse(({material:m})=>{
    if (m) for (const t of Object.values(m)) if (t?.isTexture) filter(t);
  });
  return model;
});
const picture = (path, color, flip = true) => once(path, async () => {
  const t = await new THREE.TextureLoader().loadAsync(file(path));
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flip; filter(t); return t;
});
const json = path => once(path, async () => { const r = await fetch(file(path)); if (!r.ok) throw new Error(path + " " + r.status); return r.json(); });

export const canStream = () => !offline();
/** Map meshes, lightmap and sky for one map id. */
export async function loadMapArt(id, manifest) {
  if (!canStream()) return null;
  art ??= artPack("./blockzero/");
  const at = "maps/" + id + "/", { world, light, sky, hdr } = manifest.files;
  const ownSky = id==="spiredistrict" || manifest.detail;
  const [scene, lightmap, dome, probe, props, shade] = await Promise.all([
    glb(at + world), light ? picture(at + light, true, false) : null, sky ? picture(at + sky, true) : null,
    hdr ? once(at + hdr, () => new HDRLoader().loadAsync(file(at + hdr))) : null, glb("tex/"+id+".glb"),
    manifest.files.shade ? picture(at+manifest.files.shade,false,false) : null,
  ]);
  if (lightmap) { lightmap.channel = 1; lightmap.generateMipmaps = false; lightmap.minFilter = THREE.LinearFilter; }
  // These closures only start fetching when the first playable frame is submitted.
  return { id, scene, light: lightmap, sky: dome, hdr: probe, props, shade,
    scenery: id==="testsite" || manifest.detail ? () => glb("tex/"+id+"-detail.glb") : null,
    clouds: ownSky ? null : () => picture("tex/"+id+"-clouds.webp",true),
    vista: ownSky ? null : () => Promise.all([glb("tex/outskirts.glb"), id==="skydeck" ?
      Promise.all(["facades","facades-normal","facades-surface"].map((name,i)=>picture("tex/"+name+".webp",!i))) : null]),
  };
}
/** Streams a gun. The launcher is modelled in code, so there is nothing to fetch. */
export const gunModel = id => once("gun:" + id, async () => { const g = armOf(id).built ? launcherModel() : await glb("weapons/" + id + ".glb"); pack[id] = g; return g; });
// Stream the separate street atlas only when needed by the lobby, or
// during match preload. The original operators keep their fast first frame.
export async function prepareStreet() {
  if (canStream()) pack.street=await glb("weapons/street.glb");
}
// The six cyber operators share one mesh and atlas file.
export async function prepareCyber() {
  if (canStream()) pack.cyber=await glb("weapons/cyber.glb");
}
/** The lobby renders one live operator over a map photograph. */
export async function prepareHero(loadout = {}) {
  art ??= artPack("./blockzero/");
  const [operator, moves, lite, attachments, background] = await Promise.all([
    glb("weapons/operator.glb"), json("weapons/moves.json"), glb("weapons/lite.glb"),
    glb("weapons/attachments.glb"), picture("maps/testsite/preview.webp",true),
    gunModel(loadout.primary ?? "bx14"),
    loadout.camos?.[loadout.primary] ? prepareSkins() : null,
  ]);
  return Object.assign(pack, {operator, moves, lite, attachments, background});
}
export async function prepareSkins() {
  if (canStream()) pack.skins = await picture("weapons/skins.webp",true,false).catch(() => null);
}
export function prepareAssets(loadout = {}) {
  if (!canStream()) return Promise.resolve(null);
  return essential ??= Promise.all([
    prepareHero(loadout), glb("weapons/hands.glb"), glb("weapons/dummy.glb"), glb("tex/gear.glb"), gunModel(loadout.secondary ?? "m9"), prepareStreet(), prepareCyber(),
  ]).then(([, hands, dummy, gear]) => Object.assign(pack, { hands, dummy, gear }), error => { essential = null; throw error; });
}
export const assets = () => pack.operator ? pack : null;
