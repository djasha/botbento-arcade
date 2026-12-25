// Streams Block Zero art. Everything here is optional: without a network, in
// Node or in an exported HTML file the game builds the same map from colliders.
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, offline } from "../../art.js";
import { batchRigidFinishes } from "./rigid-batches.js";
import { pads } from "./vehicles.js";
import { armOf } from "./arms.js";
import { launcherModel } from "./ordnance.js";

const pack = {};
let anisotropy=1, graphics="auto";
export function setTextureTier(renderer, tier) {
  graphics = tier;
  const limit = renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
  anisotropy = Math.max(1, Math.min(limit, tier === "low" ? 2 : tier === "medium" ? 4 : 8));
}
export function textureQuality(renderer,...sources) {
  if (!renderer?.capabilities?.getMaxAnisotropy) return;
  setTextureTier(renderer, graphics);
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
let art, rest = null;
const file = path => new URL("blockzero/" + path + "?v=" + __ART_VERSION__, document.baseURI).href;
export const fileUrl = file;
const loads = new Map();
const once = (key, make) => {
  if (!loads.has(key)) {
    const job = make().catch(error => { if (loads.get(key) === job) loads.delete(key); throw error; });
    loads.set(key, job);
  }
  return loads.get(key);
};
// A depot rematch and a harbour can hold the same decoded atlas. Keep it in
// both map bundles for the VRAM cache's shared-resource traversal.
const owners = new Map();
function atlas(id, name) {
  const path = "tex/" + name + ".glb";
  if (!owners.has(path)) owners.set(path, new Set());
  owners.get(path).add(id);
  return glb(path);
}
export function forgetMapArt(id) {
  for (const [path, maps] of owners) {
    if (maps.delete(id) && !maps.size) { owners.delete(path); loads.delete(path); }
  }
  for (const k of loads.keys())
    if (k.startsWith("maps/" + id + "/") || k === "tex/" + id + "-clouds.webp") loads.delete(k);
}
// Limit decoded texture memory on phones and Low. Cloned glTF materials
// share image sources, so downsample each source just once before upload.
let compact = false;
export function setArtBudget(tier = "auto") {
  const next = tier === "low" || tier === "auto" && matchMedia("(pointer: coarse), (max-width: 760px)").matches;
  graphics = next ? "low" : tier;
  if (next === compact) return false;
  compact = next;
  owners.clear(); loads.clear(); rest = null;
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
  art ??= artPack("./blockzero/");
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
  if (path==="tex/vehicles.glb") batchRigidFinishes(model);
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
// Shared by the street scenes. Only an enabled urban crowd requests this file.
export const loadCivilians = () => canStream() ? glb("tex/civilians.glb").catch(()=>null) : Promise.resolve(null);
/** Map meshes, lightmap and sky for one map id. */
export async function loadMapArt(id, manifest) {
  if (!canStream()) return null;
  art ??= artPack("./blockzero/");
  const at = "maps/" + id + "/", { world, light, sky, hdr } = manifest.files;
  const ownSky = id==="spiredistrict" || manifest.detail;
  const [scene, lightmap, dome, probe, props, vehicles, quadra, bike, shade] = await Promise.all([
    glb(at + world), light ? picture(at + light, true, false) : null, sky ? picture(at + sky, true) : null,
    // World lighting can use the scene if the optional reflection probe
    // fails to load. Keep geometry and the prop atlas required.
    hdr ? once(at + hdr, () => new HDRLoader().loadAsync(file(at + hdr))).catch(() => null) : null, atlas(id,id),
    pads[id] || manifest.vehicles ? atlas(id,"vehicles").catch(()=>null) : null,
    pads[id]?.some(p=>p[4]==="quadra") ? atlas(id,"quadra").catch(()=>null) : null,
    pads[id]?.some(p=>p[4]==="bike") ? atlas(id,"bike").catch(()=>null) : null,
    manifest.files.shade ? picture(at+manifest.files.shade,false,false) : null,
  ]);
  if (lightmap) { lightmap.channel = 1; lightmap.generateMipmaps = false; lightmap.minFilter = THREE.LinearFilter; }
  // These closures only start fetching when the first playable frame is submitted.
  const dressing = {};
  return { id, scene, light: lightmap, sky: dome, hdr: probe, props, shade, vehicles, quadra, bike, dressing,
    loadDressing: async name => dressing[name] ??= await atlas(id,name),
    scenery: id==="testsite" || manifest.detail ? () => atlas(id,id+"-detail") : null,
    clouds: ownSky ? null : () => picture("tex/"+id+"-clouds.webp",true),
    vista: ownSky ? null : () => Promise.all([atlas(id,"outskirts"), id==="skydeck" ?
      Promise.all(["facades","facades-normal","facades-surface"].map((name,i)=>picture("tex/"+name+".webp",!i))) : null]),
  };
}
/** Streams a gun. The launcher is modelled in code, so there is nothing to fetch. */
export const gunModel = id => once("gun:" + id, async () => { const g = armOf(id).built ? launcherModel() : await glb("weapons/" + id + ".glb"); pack[id] = g; return g; });
// Four operator families, one mesh and atlas file each. The field operators also carry every
// pair of hands and the glove atlas, so that file is always needed; the others are not.
export async function prepareStreet() {
  if (canStream()) pack.street=await glb("weapons/street.glb");
}
export async function prepareCyber() {
  if (canStream()) pack.cyber=await glb("weapons/cyber.glb");
}
async function prepareVanguard() {
  if (canStream()) pack.vanguard=await glb("weapons/vanguard.glb");
}
/** The extra pack a look is drawn from, or null for the field operators (0 to 4). */
export const familyOf = look => look >= 14 ? "vanguard" : look >= 8 ? "cyber" : look >= 5 ? "street" : null;
export const families = { street: prepareStreet, cyber: prepareCyber, vanguard: prepareVanguard };
export const compactArt = () => compact;
// Without its pack a look borrows a field operator, so a failure here never blocks a match.
const family = look => families[familyOf(look)]?.().catch(() => {});
export const looksReady = () => Boolean(pack.street && pack.cyber && pack.vanguard);
/** Streams the families nobody has asked for yet, one at a time. Call it once the match has what it needs. Never rejects. */
export function prepareLooks() {
  if (!canStream()) return Promise.resolve(false);
  return rest ??= (async () => {
    for (const load of Object.values(families)) await load().catch(() => {});
    if (!looksReady()) rest = null;   // try again next time
    return looksReady();
  })();
}
/** The lobby renders one live operator over a map photograph: their family, their primary, nothing else. */
export async function prepareHero(loadout = {}, look = 0) {
  art ??= artPack("./blockzero/");
  const [operator, moves, lite, attachments, background] = await Promise.all([
    glb("weapons/operator.glb"), json("weapons/moves.json"), glb("weapons/lite.glb"),
    glb("weapons/attachments.glb"), picture("maps/testsite/preview.webp",true),
    gunModel(loadout.primary ?? "bx14"), family(look),
    loadout.camos?.[loadout.primary] ? prepareSkins() : null,
  ]);
  return Object.assign(pack, {operator, moves, lite, attachments, background});
}
export async function prepareSkins() {
  if (canStream()) pack.skins = await picture("weapons/skins.webp",true,false).catch(() => null);
}
/**
 * What a match cannot start without: the player's own operator and guns, hands and gear. Each file
 * is fetched once, so calling again only adds what a new loadout or look needs.
 */
export async function prepareAssets(loadout = {}, look = 0) {
  if (!canStream()) return null;
  const [, hands, dummy, gear] = await Promise.all([
    prepareHero(loadout, look), glb("weapons/hands.glb"), glb("weapons/dummy.glb"), glb("tex/gear.glb"), gunModel(loadout.secondary ?? "m9"),
    loadout.camos?.[loadout.secondary] ? prepareSkins() : null,
  ]);
  return Object.assign(pack, { hands, dummy, gear });
}
export const assets = () => pack.operator ? pack : null;

// A queue belongs to a single attachment. The global file cache coalesces
// fetches, while this set also coalesces callbacks across players and frames.
export function matchArt(match, refresh) {
  if (!canStream()) return null;
  const pending=new Set(), retry=new Map();
  let frames=0, closed=false, busy=false, idle=null, active=true;
  const missing=key=>!pack[key] && !pending.has(key) && (!retry.has(key) || Date.now()>=retry.get(key));
  function request(key,load) {
    if (!missing(key)) return;
    pending.add(key);
    return load(key).catch(()=>{}).then(()=>{
      pending.delete(key);
      if (!pack[key]) retry.set(key,Date.now()+10000);
      else if (!closed) refresh(key);
    });
  }
  function observe(p,look,both=false) {
    if (!p || closed) return;
    const family=familyOf(look);
    if (family) request(family,families[family]);
    for (let i=0;i<p.guns.length;i++) if (both || i===p.gun) {
      const id=p.guns[i].id, camo=p.loadout?.camos?.[id];
      request(id,gunModel);
      if (camo && camo!=="factory") request("skins",prepareSkins);
    }
  }
  // Re-read the current inventory in the idle turn. A player may have left,
  // picked up a different gun or switched into first person since scheduling.
  function next() {
    for (const p of match.list) for (const g of p.guns) if (missing(g.id)) return g.id;
  }
  function warm() {
    idle=null;
    if (closed || !active || match.finished || !canStream()) return;
    const id=next();
    if (!id) return;
    busy=true;
    request(id,gunModel).finally(()=>{ busy=false; });
  }
  function frame(playing) {
    active=playing && !match.finished;
    if (closed || !active || ++frames<=30 || busy || idle!==null) return;
    // Once warm, sample for new loadouts occasionally instead of scanning
    // every inventory at display rate.
    if ((frames-31)%12 || !next() || !canStream()) return;
    idle=globalThis.requestIdleCallback ? requestIdleCallback(warm,{timeout:1200}) : setTimeout(warm,65);
  }
  return {observe,frame,dispose(){
    closed=true;
    if (idle!==null) (globalThis.cancelIdleCallback ?? clearTimeout)(idle);
  }};
}

// While a full gun is in flight the *same gun* from the carried-weapon atlas
// is already resident. Keep this proxy local to the hands, never in pack or
// the stream cache. The extra root preserves the export's quantisation pivot.
export function carriedModel(pack,id) {
  const mesh=pack.lite?.getObjectByName(id);
  if (!mesh) return;
  const root=new THREE.Group(), body=mesh.clone();
  body.name="body"; root.add(body);
  if (armOf(id).action==="bolt") {
    const bolt=new THREE.Group();
    bolt.name="bolt"; bolt.position.fromArray(armOf(id).pivot.bolt);
    root.add(bolt);
  }
  return root;
}

/** The uniforms a skinned material was compiled with. Changing a value here changes it on the graphics card. */
function uniformsOf(material) {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "" };
  material.userData.after?.(shader); return shader.uniforms;
}
/**
 * Puts a newly built crowd in place of a running one, without a pause: `ops` keeps its identity, its
 * actors keep their poses, bodies keep lying where they fell, and the compiled materials are reused,
 * so no shader is built again. `fallen` lists what ops.fall() returned lately.
 */
export function upgradeOperators(ops, fresh, fallen = []) {
  const [guns, body] = ops.group.children, [newGuns, newBody] = fresh.group.children;
  const was = uniformsOf(body.material), now = uniformsOf(newBody.material), bones = was.uBones.value;
  // The lobby can finish its quiet-time upgrade after a spectator has
  // already requested the same atlases. Keep the newer live crowd in place.
  if (was.uStreet?.value===now.uStreet?.value && was.uCyber?.value===now.uCyber?.value && was.uVanguard?.value===now.uVanguard?.value) {
    fresh.dispose();
    return ops;
  }
  for (const [key, uniform] of Object.entries(now)) if (key in was) was[key].value = uniform.value;
  const unused = [newBody.material, newBody.customDepthMaterial, newGuns.material];
  newBody.material = body.material; newBody.customDepthMaterial = body.customDepthMaterial; newGuns.material = guns.material;
  newBody.layers.mask = body.layers.mask; newGuns.layers.mask = guns.layers.mask;
  for (let i=0;i<fallen.length;i++) {
    const c=fallen[i];
    if (c.age < 9) fallen[i]=Object.assign(fresh.fall({ ...c, vx: 0, vz: 0 }, c.team, c.ffa, c), c);
  }
  for (const [id, state] of ops.actors) fresh.actors.set(id, state);
  ops.group.removeFromParent(); body.dispose(); guns.dispose(); bones.dispose(); for (const m of unused) m.dispose();
  const { dispose } = fresh, { material } = newGuns;
  return Object.assign(ops, fresh, { dispose() { dispose(); material.dispose(); } });
}
