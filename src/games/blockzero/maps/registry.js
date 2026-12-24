// Pluggable map registry. A map is a manifest (see README) plus files served
// from public/blockzero/maps/<id>/. Register at import time or at runtime:
//   registerMap({ id: "depot", manifest })          bundled manifest
//   registerMap({ id: "depot", name: "Bento Depot" }) fetched on first use
import { mapSize } from "./catalog.js";
import { extraMaps, testsite } from "./extra-maps.js";
import { MAT, createCollision, toCollider, playableSpawns } from "../collision.js";
import { buildNav } from "../nav.js";

const entries = new Map(), built = new Map();
const vec = (v, fallback) => Array.isArray(v) ? v.map(Number) : v ? [v.x ?? 0, v.y ?? 0, v.z ?? 0, v.yaw ?? 0] : fallback;

/** Accepts any manifest that follows the documented schema and fills defaults. */
export function normalizeManifest(raw) {
  if (!raw || typeof raw.id !== "string" || !/^[a-z0-9-]{1,24}$/.test(raw.id)) throw new TypeError("Map manifest needs an id");
  const colliders = raw.colliders ?? raw.boxes ?? raw.collision?.boxes;
  if (!Array.isArray(colliders) || !colliders.length) throw new TypeError("Map " + raw.id + " has no colliders");
  const size = raw.size ?? [66, 36], [w, d] = size;
  const spawn = list => (list ?? []).map(s => { const v = vec(s, [0, 0, 0, 0]); return [v[0], v[1], v[2], v[3] ?? 0]; });
  const spawns = { alpha: spawn(raw.spawns?.alpha), bravo: spawn(raw.spawns?.bravo), ffa: spawn(raw.spawns?.ffa) };
  for (const mode of ["br", "resurgence"]) if (raw.spawns?.[mode]) spawns[mode] = spawn(raw.spawns[mode]);
  if (!spawns.ffa.length) spawns.ffa = [...spawns.alpha, ...spawns.bravo];
  if (!spawns.alpha.length || !spawns.bravo.length) throw new TypeError("Map " + raw.id + " needs alpha and bravo spawns");
  return {
    version: 1, blurb: "", exposure: 1, mannequins: [], zones: [], indoor: [], sign: null, preview: null, ...raw,
    name: raw.name ?? raw.id, size, colliders: colliders.map(toCollider), spawns: playableSpawns(raw.id,spawns),
    bounds: raw.bounds ?? [[-w / 2, 0, -d / 2], [w / 2, 14, d / 2]],
    hardpoints: (raw.hardpoints ?? []).map((h, i) => ({ id: String(h.id ?? i), name: h.name ?? "Zone " + (i + 1), p: vec(h.p ?? h.pos, [0, 0, 0]).slice(0, 3), r: h.r ?? 4 })),
    sun: { dir: [0.56, 0.5, 0.66], color: [1, 0.8, 0.56], intensity: 4.6, ...raw.sun },
    haze: { color: [0.86, 0.72, 0.6], density: 0.0048, ...raw.haze },
    files: { world: "world.glb", sky: "sky.webp", light: null, ...raw.files }, light: { scale: 6, ...raw.light },
    cameras: { menu: [[-w * .3, 6, d * .4], [0, 1.6, 0]], overview: [[-w * .22, 10, d * .46], [0, 1, 0]], ...raw.cameras },
  };
}
export function registerMap({ id, manifest, ...info }) {
  const normal = manifest ? normalizeManifest(manifest) : null;
  entries.set(id, { id, name: info.name ?? normal?.name ?? id, blurb: info.blurb ?? normal?.blurb ?? "", size: info.size ?? normal?.size, preview: info.preview ?? normal?.preview ?? null, manifest: normal });
  built.delete(id);
}
registerMap({ id: "testsite", manifest: testsite, preview: "preview.webp" });
for (const manifest of Object.values(extraMaps)) registerMap({ id: manifest.id, manifest, preview: "preview.webp" });

export const maps = () => [...entries.values()].map(({ manifest, ...m }) => ({ ...m, sizeLabel: mapSize(m.id), ready: Boolean(manifest) }));
export const hasMap = id => entries.has(id);
/** Collision, navigation and manifest for a registered, loaded map. */
export function mapWorld(id = "testsite") {
  if (built.has(id)) return built.get(id);
  const manifest = entries.get(id)?.manifest;
  if (!manifest) throw new Error("Map " + id + " is not loaded");
  const collision = createCollision(manifest.colliders,manifest.size);
  const world = { id, manifest, collision, nav: buildNav(manifest, collision) };
  built.set(id, world); return world;
}
/** Fetches a manifest once. `url(path)` resolves a path under /blockzero/. */
export async function loadMap(id, url) {
  const entry = entries.get(id);
  if (!entry) throw new Error("Unknown map " + id);
  if (!entry.manifest) {
    const response = await fetch(url("maps/" + id + "/manifest.json"));
    if (!response.ok) throw new Error("Map " + id + " could not be loaded");
    entry.manifest = normalizeManifest(await response.json());
  }
  return mapWorld(id);
}

// Use local coordinates for the two walk-through vehicles. Their rotated
// footprints leave a narrow strip of outdoor pavement between them.
function insideVehicle(x, z, degrees, start, end, width) {
  const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const u = x*c - z*s;
  return u >= start && u <= end && Math.abs(x*s + z*c) < width;
}
export function isIndoorsAt(mapId, x, y, z) {
  const { indoor } = mapWorld(mapId).manifest;
  for (const [left, floor, back, right, ceiling, front] of indoor) {
    if (x >= left && x <= right && y >= floor && y < ceiling && z >= back && z <= front) return true;
  }
  return mapId === "testsite" && (
    y >= .41 && y < 2.62 && insideVehicle(x+1.9, z+4, -82, -5.2, 4.6, 1.36) ||
    y >= .61 && y < 3.05 && insideVehicle(x-3.5, z-5.4, 100, -4.6, 1.5, 1.38)
  );
}

/** Foot position in world metres. A short ray also picks up steps and ramps. */
export function getSurfaceAt(mapId, x, y, z) {
  const mat = mapWorld(mapId).collision.raycast(x, y+.18, z, 0, -1, 0, 2.5)?.mat;
  if (mapId === "testsite") {
    if (Math.abs(x) >= 14 && isIndoorsAt(mapId,x,y,z) && !(x < 0 && z > 5)) return "wood";
    if (mat === MAT.dirt && Math.abs(x) <= 9.2) return "asphalt";
  }
  if (mapId === "skydeck" && Math.abs(x) <= 7 && Math.abs(z) <= 7 && y <= 3.05) return "asphalt";
  if (mat === MAT.metal) return "metal";
  if (mat === MAT.wood || mat === MAT.fabric) return "wood";
  return mat === MAT.dirt ? "dirt" : "asphalt";
}
