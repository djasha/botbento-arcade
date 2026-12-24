// Keeps the art of the last few maps on the graphics card and frees the rest.
// Works on anything shaped like a Three.js object, without importing Three.js.
/** Everything on the graphics card that a scene, material, texture, or a list or bundle of them uses. */
export function collectResources(root, found = new Set()) {
  const seen = new Set();
  // Textures of a render target belong to the target and go with it.
  const texture = t => { if (t?.isTexture && !t.isRenderTargetTexture) found.add(t); };
  function value(v) {
    if (Array.isArray(v)) v.forEach(value);
    else if (v?.isTexture) texture(v);
  }
  function material(m) {
    if (!m || seen.has(m)) return; seen.add(m); found.add(m);
    for (const k in m) texture(m[k]);
    for (const k in m.uniforms) value(m.uniforms[k]?.value);
  }
  function object(o) {
    if (o.geometry) found.add(o.geometry);
    for (const m of [o.material, o.customDepthMaterial, o.customDistanceMaterial].flat()) material(m);
    if (o.isInstancedMesh || o.isBatchedMesh || o.isLight) found.add(o);
    if (o.skeleton) found.add(o.skeleton);
    texture(o.background); texture(o.environment);
    for (const child of o.children ?? []) if (!seen.has(child)) { seen.add(child); object(child); }
  }
  function visit(x) {
    if (!x || typeof x !== "object" || seen.has(x)) return;
    if (x.isMaterial) return material(x);
    seen.add(x);
    if (x.isTexture) texture(x);
    else if (x.isObject3D) object(x);
    else if (x.isBufferGeometry || x.isRenderTarget) found.add(x);
    else if (Array.isArray(x)) x.forEach(visit);
    else if (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null) Object.values(x).forEach(visit);
  }
  visit(root); return found;
}

/**
 * Frees every geometry, material and texture under root once, except those in
 * keep. Returns how many were freed. Three.js uploads a freed resource again if
 * it is still drawn, so this can never break a picture, only delay it.
 */
export function disposeObject3D(root, keep) {
  let freed = 0;
  for (const r of collectResources(root)) if (!keep?.has(r) && typeof r.dispose === "function") { r.dispose(); freed++; }
  return freed;
}

/**
 * A least-recently-used cache for map bundles (scene, light, sky, hdr, props,
 * shade) and for the textures of the operator studio. Art that streams in after
 * the first frame (scenery, vista, clouds) joins its map through addToMap(). The
 * pinned map and pinned textures are never freed. Art that another cached map
 * also uses stays until the last of them goes.
 * onEvict(kind, key, value) runs after an entry is freed: forget it there too.
 */
export function createVramCache({ maxMaps = 2, maxTextures = 16, onEvict = () => {} } = {}) {
  // A Map iterates in insertion order, so the first entry is the oldest.
  const maps = new Map(), textures = new Map(), pinnedTextures = new Set(), loads = new Map(), late = new Map();
  let active = null, evictions = 0, freed = 0, generation = 0;
  const touch = (store, key) => { if (!store.has(key)) return null; const v = store.get(key); store.delete(key); store.set(key, v); return v; };
  function release(kind, key) {
    const store = kind === "map" ? maps : textures; if (!store.has(key)) return false;
    const value = store.get(key); store.delete(key); drop(kind === "map" ? withLate(key, value) : value); evictions++; onEvict(kind, key, value); return true;
  }
  /** A map's bundle and whatever arrived for it later, which is forgotten here. */
  function withLate(id, bundle) { const more = late.get(id) ?? []; late.delete(id); return [bundle, more]; }
  function drop(value) {
    const keep = new Set(); collectResources([...late.values()], keep); for (const other of maps.values()) collectResources(other, keep); for (const other of textures.values()) collectResources(other, keep);
    freed += disposeObject3D(value, keep);
  }
  /** fresh is the entry just added: about to be used, so not up for eviction yet. */
  function trim(kind, fresh) {
    const store = kind === "map" ? maps : textures, limit = kind === "map" ? maxMaps : maxTextures;
    for (const key of [...store.keys()]) { if (store.size <= limit) break; if (key !== fresh && (kind === "map" ? key !== active : !pinnedTextures.has(key))) release(kind, key); }
  }
  function put(kind, key, value) {
    const store = kind === "map" ? maps : textures, old = store.get(key); store.delete(key); store.set(key, value);
    if (old && old !== value) drop(kind === "map" ? withLate(key, old) : old); trim(kind, key); return value;
  }
  const cache = {
    putMap: (id, bundle) => put("map", id, bundle), getMap: id => touch(maps, id), hasMap: id => maps.has(id),
    /** The bundle from the cache, or from load(id). Two callers at once share one load. */
    loadMap(id, load) {
      if (maps.has(id)) return Promise.resolve(touch(maps, id)); if (loads.has(id)) return loads.get(id);
      const born = generation, job = Promise.resolve().then(() => load(id)).then(bundle => { if (!bundle) return bundle; if (born !== generation) { drop(bundle); return null; } return put("map", id, bundle); }).finally(() => { if (loads.get(id) === job) loads.delete(id); });
      loads.set(id, job); return job;
    },
    /** Art that arrived after its map did. Freed with the map, or at once (false) if the map has already gone. */
    addToMap(id, art) { if (!maps.has(id)) { drop(art); return false; } if (!late.has(id)) late.set(id, []); if (!late.get(id).includes(art)) late.get(id).push(art); return true; },
    /** The map on screen, or null for none. The one before it can be freed again. */
    pinMap(id) { active = id ?? null; if (active !== null) touch(maps, active); trim("map"); return maps.has(active); },
    get activeMap() { return active; },
    evictMap: id => id !== active && release("map", id),
    putTexture: (key, texture) => put("texture", key, texture), getTexture: key => touch(textures, key), hasTexture: key => textures.has(key),
    pinTexture(key, on = true) { if (on) pinnedTextures.add(key); else { pinnedTextures.delete(key); trim("texture"); } },
    evictTexture: key => !pinnedTextures.has(key) && release("texture", key),
    get stats() { return { maps: [...maps.keys()], textures: [...textures.keys()], active, evictions, freed }; },
    /** Frees everything, pinned or not, for example when the game closes. Loads under way are freed on arrival. */
    clear() { generation++; active = null; pinnedTextures.clear(); loads.clear(); for (const id of [...maps.keys()]) release("map", id); for (const key of [...textures.keys()]) release("texture", key); },
  };
  return cache;
}
