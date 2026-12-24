// Block Zero in the Arcade. createGame() is the ranked Proving Run; createLive()
// adds the full shooter with lobby, Gunsmith and matches on the same stage.
import { offline } from "../../art.js";
import { meta } from "./meta.js";
import { createSimulation, botPolicy } from "./proving.js";
import { createTheatre } from "./theatre.js";
import { mapWorld, loadMap } from "./maps/registry.js";
import { createPost } from "./post.js";
import { setArtBudget, prepareHero, prepareSkins, filterArt, assets, canStream, fileUrl, loadMapArt, forgetMapArt, prepareAssets } from "./assets.js";
import { createVramCache } from "./vram-cache.js";
import { createSound } from "./audio.js";
import { createProfile } from "./profile.js";
import { createHud } from "./hud.js";
import { createFeed, hitAngle } from "./feed.js";
import { createLive as startLive } from "./live.js";

export { meta, createSimulation, botPolicy };
const vram = createVramCache({ maxMaps: 2, maxTextures: 16, onEvict: (kind, id) => kind === "map" && forgetMapArt(id) });
const shared = { settings: null, sound: null };

const enhanced = preset => preset === "high" || preset === "ultra";
async function prepareLighting(preset) {
  if (canStream() && enhanced(preset) && !shared.lighting) {
    shared.lighting = await Object.values(import.meta.glob("./quality.js"))[0]();
  }
}
function savedProfile() {
  try { return JSON.parse(localStorage.getItem("blockzero.profile.v1") || "null"); } catch { return null; }
}
let hero;
export function prepareLobby() {
  if (!canStream()) return;
  const saved = savedProfile();
  if (setArtBudget(saved?.settings?.graphics)) vram.clear();
  hero = prepareHero(saved?.loadout).catch(() => null);
}
async function streamMap(id) {
  if (!canStream() || vram.getMap(id)) return;
  const level = await vram.loadMap(id, () => loadMapArt(id, mapWorld(id).manifest));
  for (const k of ["scenery", "vista", "clouds"]) {
    const load = level?.[k];
    if (load) level[k] = async () => { const a = await load(); vram.addToMap(id, a); return a; };
  }
}
export async function prepare() {
  if (offline()) return;
  const saved = savedProfile();
  if (setArtBudget(saved?.settings?.graphics)) vram.clear();
  await Promise.all([streamMap("testsite"), prepareAssets(saved?.loadout), prepareLighting(saved?.settings?.graphics)]);
}

export function createGame({ scene, camera, renderer, setDraw, afterDraw, options = {}, quality = "high", seed = 721, reducedMotion = false, finish, sound }) {
  const map = options.map ?? "testsite", settings = shared.settings ?? { fov: 90, shadows: true, bloom: true, motion: true }, preset = settings.graphics ?? "auto";
  const high = preset === "auto" ? quality !== "low" : preset !== "low";
  vram.pinMap(map);
  filterArt(renderer, vram.getMap(map));
  // Skip the ranked simulation, terrain, shadow atlas and PMREM until play.
  if (options.lobby && hero) {
    let disposed = false;
    const root = renderer.domElement.closest(".stage");
    root.dataset.hero = "loading";
    const theatre = { lobby:true, renderer, get world() { return mapWorld(map); }, map:{},
      configure(next) { Object.assign(settings,next); this.post?.configure(); },
      async showHero() {
        const pack = await hero;
        if (disposed || !pack) return false;
        if (!this.post) {
          filterArt(renderer);
          scene.background = pack.background;
          this.post = createPost({ renderer, camera, settings, high, scenes: { world: scene, hands: {visible:false} } });
          setDraw(this.post);
        }
        delete root.dataset.hero;
        return true;
      },
    };
    return { theatre, dispose() { disposed = true; delete root.dataset.hero; scene.background = null; setDraw(null); } };
  }
  const world = mapWorld(map);
  const stage = { scene, camera, renderer, setDraw: setDraw ?? (() => {}) }, theatre = createTheatre({ stage, world, art: vram.getMap(map) ?? null, pack: assets(), settings, lighting: enhanced(preset) ? shared.lighting : null, high, reducedMotion });
  afterDraw?.(theatre.map.details);
  let mode = "ready", hud = null, feed = null; const voice = shared.sound, audible = options.audible ?? (() => true), root = typeof document !== "undefined" && renderer?.domElement?.closest?.(".stage");
  const sim = createSimulation({ seed, difficulty: options.difficulty, finish, sound: voice ? () => {} : sound, map });
  const queue = [];
  sim.onEvents = events => { if (events.length) queue.push(...events); };
  function reset() { sim.reset(); queue.length = 0; theatre.attach(sim.match, 0); }
  function update(dt, input) { theatre.capture(); sim.update(dt, input); }
  function react() {
    if (!queue.length) return; const events = queue.splice(0), more = theatre.react(events), ear = theatre.ear, heard = voice && audible() && mode === "play";
    for (const e of events) {
      if (heard) { const p = e.id != null ? sim.match.byId(e.id) : null; voice.event(e.x === undefined && e.ox === undefined && p ? { ...e, x: p.x, y: p.y + .9, z: p.z } : e, { localId: 0, list: sim.match.list, indoor: ear.indoor > .3 }); }
      if (hud) { if (e.type === "hit" && e.target === 0) hud.event({ type: "damage", angle: hitAngle(e, ear), damage: e.damage }); if (!["end", "zone", "flip"].includes(e.type)) hud.event(e); }
    }
    if (heard) for (const e of more) voice.event(e, { localId: 0 });
  }
  function render(dt, next = "play", alpha = 1) {
    if (next !== mode) { if (next === "play") { voice?.resume(); voice?.configure(settings); } mode = next; }
    react(); const playing = next === "play" || next === "paused" || next === "ended"; theatre.map.population(sim.match.list.filter(p => p.alive).length);
    theatre.render(dt, { alpha, mode: playing ? "play" : "menu", still: reducedMotion || next === "capture" });
    if (playing && root && !hud) { hud = createHud(root, { label: a => ({ kind: "key", text: { fire: "Space", ads: "Shift", jump: "↑" }[a] ?? "" }), touch: matchMedia("(pointer: coarse)").matches }); feed = createFeed({ theatre, hud, settings, manifest: world.manifest }); hud.el.dataset.ranked = "1"; }
    if (hud) { if (hud.el.hidden === playing) hud.show(playing); if (next === "play") feed.update(dt, { camera }); }
    if (next === "play" && voice) voice.listener(theatre.ear.x, theatre.ear.y, theatre.ear.z, theatre.ear.yaw, theatre.ear.pitch, map, camera);
  }
  reset();
  return { reset, update, render, status: sim.status, inspect: sim.inspect, theatre, sim, dispose() { feed?.dispose(); hud?.dispose(); theatre.dispose(); }, hideHud() { hud?.show(false); } };
}

/** Browser only. The shell hands over its stage; see live.js for the hooks. */
export function createLive({ root, canvas, stage, account, storage, game, rebuild, ranked, playing, fullscreen, reducedMotion = false, audible = () => true }) {
  const profile = createProfile({ storage: storage ?? undefined, account }), sound = createSound({ settings: profile.data.settings }); shared.settings = profile.data.settings; shared.sound = sound;
  let current = "testsite", graphics = profile.data.settings.graphics, disposed = false;
  const preload = async id => {
    const {loadout,settings} = profile.data;
    if (canStream() && setArtBudget(settings.graphics)) vram.clear();
    await Promise.all([loadMap(id,fileUrl).then(()=>streamMap(id)), prepareAssets(loadout),
      prepareLighting(settings.graphics), prepareSkins()]);
  };
  async function useMap(id) {
    if (id === current && graphics === profile.data.settings.graphics && !game().theatre.lobby) return;
    await preload(id);
    if (disposed) return;
    current = id; graphics = profile.data.settings.graphics; rebuild({ map: id });
  }
  const live = startLive({
    root, canvas, stage, profile, account, storage, sound, reducedMotion, playing, theatre: () => game().theatre,
    useMap, ranked, fullscreen,
    preload() { if (!disposed) void preload("testsite").catch(() => {}); },
  });
  const mute = () => sound.configure(audible() ? profile.data.settings : { ...profile.data.settings, master: 0 });
  profile.subscribe(d => { shared.settings = d.settings; mute(); });
  // Tools and checks reach the running session through the stage element.
  const dispose = live.dispose;
  return root.blockzero = Object.assign(live, { mute, dispose() { disposed = true; dispose(); } });
}
