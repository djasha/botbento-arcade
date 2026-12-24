// Block Zero in the Arcade. createGame() is the ranked Proving Run; createLive()
// adds the full shooter with lobby, Gunsmith and matches on the same stage.
import { offline } from "../../art.js";
import { meta } from "./meta.js";
import { createSimulation, botPolicy } from "./proving.js";
import { createTheatre } from "./theatre.js";
import { mapWorld, loadMap, maps, hasMap } from "./maps/registry.js";
import { createOperators } from "./operators.js";
import { lightRig } from "./world.js";
import { createPost } from "./post.js";
import { setArtBudget, prepareHero, prepareSkins, filterArt, assets, canStream, fileUrl, loadMapArt, forgetMapArt, prepareAssets, prepareLooks, looksReady, upgradeOperators } from "./assets.js";
import { createVramCache } from "./vram-cache.js";
import { createSound } from "./audio.js";
import { createProfile } from "./profile.js";
import { createHud } from "./hud.js";
import { createFeed, createPings, hitAngle } from "./feed.js";
import { createLive as startLive } from "./live.js";
import { SUPPLY } from "./sim.js";

export { meta, createSimulation, botPolicy };
const vram = createVramCache({ maxMaps: 2, maxTextures: 16, onEvict: (kind, id) => kind === "map" && forgetMapArt(id) });
const shared = { settings: null, sound: null };

const enhanced = preset => preset === "high" || preset === "ultra";
async function prepareLighting(preset) {
  // The standalone build defines __SOLO_OPTICS__ and cannot stream art.
  // Exclude the online-only BVH, cascades and AO chunk at build time too.
  if (typeof __SOLO_OPTICS__ === "undefined" && canStream() && enhanced(preset) && !shared.lighting) {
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
  hero = prepareHero(saved?.loadout,Number(saved?.look) || 0).catch(() => null);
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
  await Promise.all([streamMap("testsite"), prepareAssets(saved?.loadout,Number(saved?.look) || 0), prepareLighting(saved?.settings?.graphics)]);
}

const idle = () => new Promise(done => globalThis.requestIdleCallback ? requestIdleCallback(done,{timeout:1200}) : setTimeout(done,60));
/**
 * Runs long jobs one per idle moment, and only while quiet() says that a pause would cost nobody a fight:
 * the game is paused, the player is down or has just come back. Otherwise it waits for as long as it takes.
 */
export async function whenQuiet(jobs, { quiet, gone = () => false, turn = idle }) {
  for (const job of jobs) {
    do { await turn(); if (gone()) return false; } while (!quiet());
    job();
  }
  return true;
}
/**
 * A match may start with only the player's own operator family. The rest streams behind it, and everyone who
 * borrowed a field operator changes into their own in the first quiet moment after. Returns a function that calls it off.
 */
function followArt({ theatre, scene, camera, renderer, collision, high }) {
  const pack = assets();
  if (!canStream() || !pack) return () => {};
  let gone = false, fresh = null;
  if (!looksReady()) {
    const { ops } = theatre, { fall } = ops, fallen = [];
    ops.fall = (...args) => { const body = fall(...args); fallen.push(body); if (fallen.length > 8) fallen.shift(); return body; };
    void (async () => {
      await prepareLooks();
      if (!pack.street && !pack.cyber && !pack.vanguard) return;
      // One atlas at a time, then the meshes, then the exchange. Building a crowd alone takes about three frames.
      const jobs = [];
      for (const [family, look] of [["street","look5"],["cyber","look8"],["vanguard","look14"]]) {
        const m = pack[family]?.getObjectByName(look)?.material;
        for (const t of [m?.map,m?.normalMap]) if (t) jobs.push(() => renderer?.initTexture?.(t));
      }
      jobs.push(() => {
        fresh = createOperators({ scene, pack, rig: lightRig(), camera, collision, capacity: 100, low: !high });
        fresh.group.visible = false;
      }, () => { fresh.group.visible = true; upgradeOperators(ops, fresh, fallen); fresh = null; });
      await whenQuiet(jobs, { quiet: () => theatre.quiet, gone: () => gone });
    })().catch(error => console.warn(error));   // the borrowed operators stay
  }
  return () => { gone = true; fresh?.dispose(); fresh = null; };
}

// A single software-rendered hero can occupy the graphics queue for seconds,
// delaying even a navigation away to sign in. This hint never leaves the device.
export function useLobbyCover(renderer,preset) {
  if (preset!=="auto") return false;
  try {
    const gl=renderer.getContext(), info=gl.getExtension("WEBGL_debug_renderer_info");
    return !!info && /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  } catch { return false; }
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
    const cover = useLobbyCover(renderer, preset);
    root.dataset.hero = cover ? "cover" : "loading";
    if (cover) {
      // Keep the lobby's own logo, with the unlettered artwork behind it.
      const poster = root.querySelector(".poster");
      if (poster) poster.src = "./covers/blockzero-art.webp";
      setDraw(() => {});
    }
    const theatre = { lobby:true, cover, renderer, get world() { return mapWorld(map); }, map:{},
      configure(next) { Object.assign(settings,next); this.post?.configure(); },
      async showHero() {
        const pack = await hero;
        if (disposed || !pack) return false;
        if (!this.post) {
          filterArt(renderer);
          scene.background = pack.background;
          this.post = createPost({ renderer, camera, settings, high, pacePreview: !reducedMotion, scenes: { world: scene, hands: {visible:false} } });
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
  const settle = followArt({ theatre, scene, camera, renderer, collision: world.collision, high });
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
  return { reset, update, render, status: sim.status, inspect: sim.inspect, theatre, sim, dispose() { settle(); feed?.dispose(); hud?.dispose(); theatre.dispose(); }, hideHud() { hud?.show(false); } };
}

/** The arena an invite link names, or null. */
export function invitedMap(hash = "") {
  const id = new URLSearchParams(hash.replace(/^#/,"")).get("map");
  return hasMap(id) ? id : null;
}
/** The arena showing on the lobby card, or null while another screen is up. */
export function cardMap(lobby) {
  const name = lobby?.querySelector('[data-do="cycle:map"] strong')?.textContent;
  return maps().find(m => m.name === name)?.id ?? null;
}

// Live matches have a separate presentation clock. The simulation, server
// messages and the next-round countdown continue to use their normal clocks.
export function livePresentation(base, session, sound, now = () => performance.now()) {
  const view = Object.create(base);
  let kill, last;
  view.attach = (match,id,looks) => {
    view.pings?.dispose();
    view.finish = kill = null;
    base.attach(match,id,looks);
    const net = session();
    view.pings = id >= 0 && !net?.spectate ?
      createPings(match,id,net?.link,kind => sound?.ui(kind),now) : null;
  };
  view.react = events => {
    const match = base.match;
    for (const e of events) {
      if (e.type === "kill") kill = e.self ? null : { ...e, time:match.time };
      if (e.type !== "end" || !kill || match.time-kill.time > .25) continue;
      const shooter = match.byId(kill.id), target = match.byId(kill.target);
      if (!shooter || !target || shooter.team !== e.winner || !match.enemies(shooter,target)) continue;
      // Directory kill and end events can precede the last score snapshot.
      const pending = match.passive && match.remaining()>0 ? 1 : 0;
      const cap = match.mode === "tdm" ? match.score[e.winner] : match.mode === "ffa" ? shooter.kills : 0;
      if (match.mode !== "resurgence" && (!(cap+pending >= match.goal) || !["tdm","ffa"].includes(match.mode))) continue;
      const dx = target.x-shooter.x, dz = target.z-shooter.z;
      last = now();
      view.finish = {
        start:last, progress:0, victory:e.winner === match.byId(base.viewer)?.team,
        shooter, victim:target.name, weapon:kill.weapon,
        look:{yaw:Math.atan2(-dx,-dz),pitch:Math.atan2(target.y-shooter.y-.4,Math.hypot(dx,dz))}
      };
    }
    return base.react(events);
  };
  view.render = (dt,options) => {
    const match=base.match, ring=match?.ring;
    if (ring?.drops) {
      const p=match.byId(base.viewer);
      ring.canOpen=!session()?.spectate && !!match.nearDrop(p);
      ring.fieldLeft=match.fieldTime(p);
    }
    view.activePings = view.pings?.list();
    base.fx.pins(view.activePings);
    const f = view.finish;
    if (f) {
      const time = now();
      f.progress = (time-f.start)/1600;
      if (f.progress < 1) {
        dt = Math.min(.1,(time-last)/1000)*.22;
        last = time;
        if (f.shooter.alive) options = { ...options, watched:f.shooter, look:f.look };
      } else view.finish = null;
    }
    base.render(dt,options);
  };
  return view;
}

/** Browser only. The shell hands over its stage; see live.js for the hooks. */
export function createLive({ root, canvas, stage, account, storage, game, rebuild, ranked, playing, fullscreen, reducedMotion = false, audible = () => true }) {
  const profile = createProfile({ storage: storage ?? undefined, account }), sound = createSound({ settings: profile.data.settings }); shared.settings = profile.data.settings; shared.sound = sound;
  let current = "testsite", graphics = profile.data.settings.graphics, disposed = false;
  const warmMap = id => loadMap(id,fileUrl).then(() => streamMap(id));
  const preload = async id => {
    const {loadout,settings,look} = profile.data;
    if (canStream() && setArtBudget(settings.graphics)) vram.clear();
    void prepareSkins();   // awaited by prepareAssets only when the player wears a finish
    await Promise.all([warmMap(id), prepareAssets(loadout,Number(look) || 0), prepareLighting(settings.graphics)]);
  };
  // The arena on the lobby card, which is the one Play will load. An invite names its own.
  let wanted = null, waiting = 0, watcher = null;
  function follow() {
    clearTimeout(waiting);
    // Flicking through the list should not fetch every arena on the way.
    waiting = setTimeout(() => {
      const id = cardMap(live.lobby?.el);
      if (disposed || live.state !== "lobby" || !id || id === wanted) return;
      wanted = id; void warmMap(id).catch(() => { if (wanted === id) wanted = null; });
    }, 350);
  }
  async function useMap(id) {
    if (id === current && graphics === profile.data.settings.graphics && !game().theatre.lobby) return;
    await preload(id);
    // Another arena warmed from the lobby may have pushed this one out while the kit was loading.
    await streamMap(id);
    if (disposed) return;
    current = id; graphics = profile.data.settings.graphics; rebuild({ map: id });
  }
  let base, view;
  function theatre() {
    const next = game().theatre;
    if (next !== base) {
      view?.pings?.dispose();
      base = next;
      view = next.lobby ? next : livePresentation(next, () => live.session, sound);
    }
    return view;
  }
  const live = startLive({
    root, canvas, stage, profile, account, storage, sound, reducedMotion, playing, theatre,
    useMap, ranked, fullscreen,
    /** Called once the lobby hero is on screen: what Play needs first, then everybody else's operators. */
    preload() {
      if (disposed || !canStream()) return;
      wanted = invitedMap(globalThis.location?.hash) ?? cardMap(live.lobby?.el) ?? "testsite";
      const first = wanted;
      void preload(first).catch(() => { if (wanted === first) wanted = null; }).then(() => { if (!disposed) return prepareSkins().then(prepareLooks); });
      const card = live.lobby?.el;
      if (card && !watcher && typeof MutationObserver === "function") (watcher = new MutationObserver(follow)).observe(card,{childList:true,subtree:true});
    },
  });
  const ping = () => {
    if (live.state === "match" && !live.session?.spectate && !live.hud?.el.querySelector(".match-tools section:not([hidden])"))
      view?.pings?.tap();
  };
  canvas.addEventListener("squadping",ping);
  // E normally triggers the operator skill. Consume only an actionable
  // crate press, before the standard input listener. F still boards/exits.
  function openSupply(e) {
    if (e.type==="keydown" && (e.code!=="KeyE" || e.metaKey || e.altKey || e.ctrlKey ||
        e.target?.isContentEditable || e.target?.matches?.("input,textarea,select"))) return;
    if (live.state!=="match" || live.session?.spectate || !live.match?.br ||
        live.hud?.el.querySelector(".match-tools section:not([hidden])")) return;
    const m=live.match, p=m.byId(view.viewer);
    if (!m.nearDrop(p) || e.type!=="keydown" && m.fleet.nearby(p)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (live.session) live.session.link.updateInput({vehicle:SUPPLY.action});
    else m.claimSupply(p);
  }
  window.addEventListener("keydown",openSupply,true);
  root.addEventListener("opensupply",openSupply);
  const mute = () => sound.configure(audible() ? profile.data.settings : { ...profile.data.settings, master: 0 });
  profile.subscribe(d => { shared.settings = d.settings; mute(); });
  // Tools and checks reach the running session through the stage element.
  const dispose = live.dispose;
  return root.blockzero = Object.assign(live, { mute, dispose() { disposed = true; clearTimeout(waiting); watcher?.disconnect();
    window.removeEventListener("keydown",openSupply,true); root.removeEventListener("opensupply",openSupply);
    canvas.removeEventListener("squadping",ping); view?.pings?.dispose(); dispose(); } });
}
