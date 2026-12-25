// Starlight Runway: turns the deterministic show in sim.js into pictures and sound.
import * as T from "three";
import { getAssets, prepareStarlight } from "./assets.js";
import { createAudio } from "./audio.js";
import { createCollection } from "./collection.js";
import { createHud } from "./hud.js";
import { createLookbook } from "./lookbook.js";
import { meta } from "./meta.js";
import { BONE, CUE_POSE, Figure, HALO, POSES, createAsset, stride, tickCouture, tint } from "./models.js";
import { FINALE_AT, SPOTS, STATIONS, botPolicy, createSimulation, spotlight } from "./sim.js";
import { BASES, DYES, PIECES, THEMES, showRating } from "./wardrobe.js";
import { DECK, RUNWAY_Z, createWorld, piece } from "./world.js";

export { meta, createAsset, createSimulation, botPolicy };
export const prepare = prepareStarlight;

const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const pick = (v) => v && typeof v === "object" ? v.id : v;
/** Where a muse stands along the runway: a steady strut to the front, then the pose zone. */
export const walkZ = (t) => mix(-7.6, 3.5, clamp((t - 20) / 640, 0, 1));
const PEDESTAL = STATIONS.filter(o => o.type === "model"), LANE = .82;
const SPIN_TICKS = 64, SHUTTER = 10, FREEZE = 20;

const HIT_PARTICLES = [0, 20, 40, 80];
const HAPTICS = {
  dress: [.25, .5, 70], stitch: [.2, .3, 60], couture: [.6, .8, 150],
  dye: [.1, .4, 50], catch: [.3, .3, 60], miss: [.5, .1, 80], harmony: [.7, .9, 260],
};
const HIT_FEEL = HIT_PARTICLES.map((_, grade) => [.2 + .2 * grade, .7, 90]);

/** Both players' coloured rings with a soft contact shadow inside, in one draw. */
function floorMarks(accents) {
  const steps = [[0, 0, .46], [.16, 0, .40], [.355, 0, .12], [.36, 1, .9], [.43, 1, .9], [.435, 0, .07], [.60, 0, 0]], n = 40, at = [], paint = [], index = [];
  for (const [r, lit, a] of steps) for (let i = 0; i < n; i++) { const q = i / n * Math.PI * 2; at.push(Math.sin(q) * r, 0, Math.cos(q) * r); paint.push(lit ? 1 : .03, lit ? 1 : .03, lit ? 1 : .03, a); }
  for (let k = 0; k < steps.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; index.push(a, a + n, b, b, a + n, b + n); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(at, 3)); g.setAttribute("color", new T.Float32BufferAttribute(paint, 4)); g.setIndex(index);
  const m = new T.InstancedMesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), accents.length);
  accents.forEach((accent, i) => { m.setColorAt(i, new T.Color(accent).multiplyScalar(1.5)); m.setMatrixAt(i, MARK.makeTranslation(0, .02, 0)); });
  m.frustumCulled = false; m.renderOrder = 1; return m;
}
const MARK = new T.Matrix4();

export function createGame({ scene, camera, renderer, stage, setDraw, seed = 1, options = {}, quality = options.quality ?? "high", reducedMotion = options.reducedMotion ?? false, finish = () => {}, sound = () => {}, rumble } = {}) {
  const high = quality !== "low", assets = getAssets(), stages = meta.coop.stages.map((s) => s.id), cast = meta.coop.characters, ids = cast.map((c) => c.id);
  const wanted = [options.stageId, options.stage, options.environment, typeof stage === "string" ? stage : stage?.id].map(pick).find((v) => stages.includes(v)), venue = wanted ?? stages[0];
  const coopMode = ["solo", "local2p", "online2p"].includes(options.coopMode) ? options.coopMode : options.mode === "pvp" || options.mode === "online2p" ? "online2p" : options.mode === "local2p" ? "local2p" : "solo", versus = options.subMode === "versus", localSlot = coopMode === "online2p" && options.localSlot === 1 ? 1 : 0;
  const first = ids.includes(pick(options.character)) ? pick(options.character) : ids[0], other = pick(options.partner ?? options.opponent), second = ids.includes(other) ? other : ids[(ids.indexOf(first) + 1) % 4], who = [first, second], people = who.map((id) => cast.find((c) => c.id === id));
  const spare = ids.filter((id) => !who.includes(id)), muses = [spare[0], spare[1] ?? spare[0]], accents = people.map((p) => p.accent), buzz = options.rumble === false ? null : typeof options.rumble === "function" ? options.rumble : rumble;
  if (/^#[0-9a-f]{6}$/i.test(options.accent)) accents[localSlot] = options.accent;
  const install = setDraw ?? stage?.setDraw;
  const world = createWorld({ scene, camera, renderer: install ? renderer : null, venue, assets, high });
  install?.(world.draw);
  world.sparkles.still = reducedMotion; world.sparkles.mesh.visible = !reducedMotion;
  const audible = () => typeof options.audible === "function" ? options.audible() : options.audible === true;
  const host = renderer?.domElement?.closest?.("[data-mode]");
  // Only the player's own page keeps a collection. Spectators, bot matches and headless
  // rooms run the same show without one. It is read by the pictures, never by the simulation.
  const live = host && typeof options.audible === "function" && options.mode !== "botvbot";
  const collection = options.collection !== undefined ? options.collection : live ? createCollection(stages) : null;
  const mySlots = coopMode === "local2p" ? [0, 1] : [localSlot];
  let lookbook = null, adorned = collection?.worn() ?? 0;
  const wearing = i => mySlots.includes(i) ? adorned : 0;
  const sim = createSimulation({
    seed, difficulty: options.difficulty, coopMode, subMode: versus ? "versus" : "coop",
    finish(result) {
      const playing = !host || host.dataset.mode === "play";
      finish(result);
      // The shell ignores a result it did not play, such as while it restores a run.
      if (!collection || !playing || host?.dataset.mode === "play") return;
      const award = collection.record(venue, showRating(S.players, versus, mySlots));
      adorned = collection.worn(); lookbook?.update(award);
    },
    sound: kind => { if (options.audible === undefined || audible()) sound(kind); },
  }), S = sim.state;
  if (collection && host) lookbook = createLookbook(host, { collection, venue, stages: meta.coop.stages, change() { adorned = collection.worn(); if (host.dataset.mode !== "play") { render(0, host.dataset.mode); stage?.draw?.(); } } });
  const hud = createHud(renderer?.domElement, { names: people.map((p) => p.name), accents, coopMode, versus, localSlot, reducedMotion }), audio = createAudio(venue, audible, host, options);
  const view = who.map((id, i) => {
    const f = new Figure(id, { assets, high, spot: world.spot, detail: world.detail, stylist: { outfit: id === "ren" || id === "amara" ? "studio_b" : "studio_a", accent: accents[i] } }), hand = new T.Group(); f.group.add(hand); hand.position.set(0, 1.28, .62); world.root.add(f.group);
    return { f, hand, cache: {}, was: { x: 0, z: 0 }, x: 0, z: 0, yaw: Math.PI, phase: i * 2, run: 0 };
  });
  const marks = floorMarks([accents[0], accents[0] === accents[1] ? "#19c6e6" : accents[1]]); world.root.add(marks);
  const dolls = muses.map((id, i) => { const f = new Figure(id, { assets, high, spot: world.spot, detail: world.detail }); world.root.add(f.group); return { f, look: {}, yaw: 0, spinAt: -Infinity, near: false, phase: i ? Math.PI : 0, x: 0, z: 0, hold: 0 }; });
  const tables = SPOTS.map((x) => { const g = new T.Group(); g.position.set(x, 1.22, .55); world.root.add(g); return { g, cache: {} }; }), air = [0, 1].map(() => { const g = new T.Group(); world.root.add(g); return { g, cache: {} }; });
  let time = 0, flash = 0, burstAt = -9, sewing = 0, cut = -1, disposed = false; const look = new T.Vector3(), eye = new T.Vector3(), aimEye = new T.Vector3(), aimLook = new T.Vector3(), P = new T.Vector3(), saved = { zoom: camera.zoom, fov: camera.fov, near: camera.near, far: camera.far }; let fov = 40, aimFov = 40; camera.near = .1; camera.far = 900;
  const READY = [{ base: { k: "gown", q: 2, d: 0 }, back: null, head: "tiara", neck: "pearls", feet: "heels" }, { base: { k: "cyber", q: 2, d: 2 }, back: "wings", head: "tiara", neck: null, feet: "boots" }];
  if (venue === "riviera-terrace") READY[1] = { base: { k: "suit", q: 2, d: 4 }, back: "cape", head: "hat", neck: "shades", feet: "heels" }; if (venue === "grand-atelier") READY[1] = { base: { k: "mini", q: 2, d: 3 }, back: "wings", head: "tiara", neck: "pearls", feet: "boots" };

  const slots = [...tables, ...air], actors = [...view, ...dolls];
  const info = { focus: [-1, -1], walkers: [{}, {}], reducedMotion, dye: null, stylists: view, bases: null, grab: null };
  let lastTick = 0, theme = null, coverAt = -Infinity, lastShot = -Infinity, orbit = 0;
  function carry(slot, group, item, size) {
    if (slot.item === item && slot.q === item?.q && slot.d === item?.d) return;
    slot.item = item; slot.q = item?.q; slot.d = item?.d;
    if (slot.mesh) slot.mesh.visible = false;
    if (!item) return;
    let mesh = slot.cache[item.k];
    if (!mesh) {
      mesh = slot.cache[item.k] = piece(item.k, assets, high, BASES.includes(item.k) ? size : size * .52, true);
      group.add(mesh);
    }
    slot.mesh = mesh; mesh.visible = true;
    tint(mesh.userData.material, item.k, item, item.d);
  }
  function dress(d, l, prestige) {
    const prev = d.look, worn = wearing(dolls.indexOf(d));
    if (prev.base === l.base && prev.head === l.head && prev.neck === l.neck &&
        prev.back === l.back && prev.feet === l.feet && prev.prestige === prestige && prev.worn === worn) return;
    Object.assign(prev, l); prev.prestige = prestige; prev.worn = worn;
    d.f.dress(l, prestige, worn);
  }
  const at = (d, y = 1.4) => P.copy(d.f.group.position).setY(d.f.group.position.y + y);

  function showcase(i) {
    if (reducedMotion) return;
    const d = dolls[i], { x, z } = PEDESTAL[i];
    if (d.spinAt === S.tick) return;
    d.spinAt = S.tick;
    d.startYaw = d.f.group.rotation.y % (Math.PI * 2);
    world.sparkles.ring(x, z, S.tick / 60);
  }

  function react(e) {
    const p = S.players[e.slot], d = dolls[e.model ?? e.slot];
    if (e.t === "dye") info.dye = DYES[e.d].hex;
    if (e.t === "pick") info.grab = e.k;
    if (e.t === "dress") { showcase(e.model); world.sparkles.burst(at(d), S.looks[e.model].base?.d >= 0 ? DYES[S.looks[e.model].base.d].hex : "#ffe2a0", 46, 2.4, .9); }
    if (e.t === "stitch" && e.q) world.sparkles.burst(P.set(p.x, 1.2, p.z), e.q === 2 ? "#ffd76a" : "#ffffff", e.q === 2 ? 60 : 18, 2.4, .8); if (e.t === "dye") world.sparkles.burst(P.set(2.35, .9, 3.3), DYES[e.d].hex, 26, 1.8, .7); if (e.t === "dash") world.sparkles.burst(P.set(p.x, .3, p.z), accents[p.slot], 16, 1.2, .5, .1);
    if (e.t === "harmony") for (const q of dolls) world.sparkles.burst(at(q, 1.2), "#ffe08a", 110, 3.6, 1.4);
    if (e.t === "hit") { const w = dolls[e.slot]; w.hold = 1; flash = Math.max(flash, e.grade * .3); world.sparkles.burst(at(w, 1.3), e.grade === 3 ? "#ffe08a" : accents[e.slot], HIT_PARTICLES[e.grade], 3, 1); } if (e.t === "sync") { flash = 1; if (e.last) {
      if (!reducedMotion) coverAt = S.tick;
      for (const q of dolls) world.sparkles.burst(at(q, 1.5), "#fff2d4", 72, 4.6, 1.7);
      world.sparkles.burst(P.set(0, DECK + .25, RUNWAY_Z + dolls[0].z), "#ffd573", 112, 7, 1.8, -.1);
    } }
    if (buzz) {
      const feel = e.t === "hit" ? HIT_FEEL[e.grade] : HAPTICS[e.t === "stitch" && e.q === 2 ? "couture" : e.t];
      if (feel) for (let i = 0; i < 2; i++) {
        if (e.slot !== undefined && e.slot !== i) continue;
        if (!S.players[i].ai && (coopMode === "local2p" || i === localSlot)) buzz(i, ...feel);
      }
    }
    hud?.event(e, S); audio.event(e);
  }
  // Walk with the shell's fractional travel backstage. On the runway one
  // held direction means one pose, even at a partial stick deflection.
  const poses = [0, 0];
  function mapInput(input, device, slot = 0) {
    if (S.phase !== "catwalk" || device === "keyboard") {
      poses[slot] = 0;
      return input;
    }
    const x = Math.abs(input.x), y = Math.abs(input.y);
    const previous = poses[slot];
    const horizontal = x > y + (previous === 2 ? .08 : previous === 1 ? -.08 : 0);
    const axis = Math.max(x, y) < (previous ? .18 : .32) ? 0 : horizontal ? 1 : 2;
    poses[slot] = axis;
    input.x = axis === 1 ? Math.sign(input.x) : 0;
    input.y = axis === 2 ? Math.sign(input.y) : 0;
    return input;
  }
  function update(dt, p1, p2) {
    if (disposed || S.ended) return;
    for (let i = 0; i < 2; i++) {
      const p = S.players[i], was = view[i].was;
      was.x = p.x; was.z = p.z; was.lane = p.lane;
    }
    sim.update(dt, p1, p2);
    sewing = Math.max(S.players[0].sew, S.players[1].sew) / 100;
    audio.tick(S, sewing);
    for (const e of sim.events) react(e);
    for (const o of PEDESTAL) {
      const d = dolls[o.slot], near = S.phase === "atelier" &&
        (S.players[0].focus === o.id || S.players[1].focus === o.id);
      if (near && !d.near && S.tick - d.spinAt > SPIN_TICKS) showcase(o.slot);
      d.near = near;
    }
  }

  // ---- figures -----------------------------------------------------------------
  function studio(dt, alpha, live, tick) {
    for (let i = 0; i < 2; i++) {
      const v = view[i], p = S.players[i], x = mix(v.was.x, p.x, alpha), z = mix(v.was.z, p.z, alpha), jump = Math.abs(x - v.x) + Math.abs(z - v.z) > 2, speed = dt > 0 && !jump ? Math.hypot(x - v.x, z - v.z) / dt : v.run * 4.7; v.x = x; v.z = z;
      v.run = mix(v.run, clamp(speed / 4.6, 0, 1.3), Math.min(1, dt * 12)); v.phase += dt * (5 + v.run * 9.5) * (v.run > .06 ? 1 : 0); const face = p.sew || p.dip ? 0 : Math.atan2(p.fx, p.fz); v.yaw += Math.atan2(Math.sin(face - v.yaw), Math.cos(face - v.yaw)) * Math.min(1, dt * 13);
      const g = v.f.group; g.position.set(x, 0, z); g.rotation.set(p.dash ? .28 : v.run * .07, v.yaw, 0, "YXZ"); let pose = v.run > .06 ? stride(v.phase, 1, Math.min(1, v.run) * .8, v.f.walk) : POSES.idle, arms = null;
      if (p.sew) pose = POSES.sew; else if (p.dip) pose = POSES.reach; else if (p.item) arms = POSES.carry;
      else if (S.phase === "intro" && S.t > 40 && i) pose = POSES.idle2;
      else if (S.phase === "atelier" && p.since < 9) arms = POSES.reach;
      v.f.rig.blend(pose, Math.min(1, dt * 16), arms).solve(Math.sin(time * 2 + i)); v.f.sway(dt); if (p.sew) v.hand.position.set(0, 1.18, .74); else v.hand.position.set(0, 1.30 + Math.sin(v.phase * 2) * .03 * v.run, .60); carry(v, v.hand, p.item, 1.12); marks.setMatrixAt(i, MARK.makeTranslation(x, .02, z));
    }
    marks.instanceMatrix.needsUpdate = true; marks.visible = live;
    for (let i = 0; i < 2; i++) {
      const d = dolls[i], { x, z } = PEDESTAL[i];
      dress(d, S.looks[i], S.players[i].prestige);
      d.f.group.position.set(x, .315, z);
      const elapsed = tick - d.spinAt;
      let spin = 0;
      if (elapsed <= SPIN_TICKS) {
        spin = d.f.showcase(d.startYaw, Math.max(0, elapsed) / SPIN_TICKS, SPIN_TICKS / 60);
      } else {
        d.yaw += dt * .24;
        const idle = reducedMotion ? 0 : Math.sin(d.yaw + i * 2) * .36;
        const diff = (d.startYaw ?? idle) - idle;
        d.f.group.rotation.y = idle + Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - smooth(0, 40, elapsed - SPIN_TICKS));
        d.f.group.scale.setScalar(1); d.f.flash(0);
      }
      d.f.rig.blend(S.looks[i].base ? POSES[i ? "idle2" : "idle"] : POSES.stand, Math.min(1, dt * 5)).solve(Math.sin(time * 1.7 + i * 2)); d.f.sway(dt, spin);
    }
    for (let i = 0; i < tables.length; i++) {
      const t = tables[i]; carry(t, t.g, S.table[i], .66); t.g.rotation.y = reducedMotion ? 0 : time * .7 + i;
    }
    for (let i = 0; i < air.length; i++) {
      const a = air[i], f = S.flights[i]; a.g.visible = !!f;
      if (!f) continue;
      carry(a, a.g, f.item, .9);
      const q = view[f.to], k = clamp((f.t - 1 + alpha) / 26, 0, 1);
      a.g.position.set(mix(f.x, q.x, k), 1.25 + Math.sin(k * Math.PI) * 1.5, mix(f.z, q.z, k));
      if (!reducedMotion) a.g.rotation.set(k * 6.283, k * 5, 0);
    }
  }
  function catwalk(dt, t, mode, alpha) {
    for (let i = 0; i < 2; i++) {
      const d = dolls[i];
      const p = S.players[i], side = i ? 1 : -1, ready = mode === "ready", z = ready ? 2.4 : S.phase === "judging" || S.ended ? 3.5 : S.phase === "change" ? walkZ(0) : walkZ(t), x = side * LANE * (ready ? .92 : 1) + (S.phase === "catwalk" ? mix(view[i].was.lane, p.lane, alpha) * .5 : 0); if (!ready) dress(d, S.looks[i], p.prestige);
      d.z = z; d.x = x;
      const walking = !ready && S.phase === "catwalk" && t > 20 && t < 660;
      d.phase = (i ? Math.PI : 0) + (z + 7.6) * 4.9;
      const since = S.phase === "catwalk" ? t - p.poseAt : 999, kind = CUE_POSE[p.pose], finale = S.phase === "catwalk" && p.pose >= 4 && p.poseAt > FINALE_AT - 30; d.hold += ((since < 46 || finale || (S.phase === "catwalk" && t > FINALE_AT) ? 1 : 0) - d.hold) * Math.min(1, dt * 11);
      let base = walking ? stride(d.phase, 0, 1, d.f.walk) : POSES[i ? "idle2" : "idle"], turn = 0, legs = null;
      if (ready) { const beat = (time * .32 + i * .37) % 3; base = beat < 1 ? POSES[i ? "idle2" : "idle"] : beat < 2 ? POSES[i ? "finale2" : "finale"] : POSES[i ? "pose2" : "pose"]; }
      else if (S.ended) base = POSES[i ? "finale2" : "finale"];
      else if (S.phase === "judging") base = t > 40 ? (Math.floor(time * 1.1 + i) % 3 ? POSES[i ? "finale2" : "finale"] : POSES.cheer) : POSES.idle; else if (d.hold > .05 && kind) { const name = finale ? "finale" : kind; const pose = POSES[(name === "pose" || name === "finale") && i ? name + "2" : name]; if (walking) legs = base; base = pose; if (name === "twirl" && !reducedMotion) turn = smooth(0, 40, since + 1) * Math.PI * 2; }
      const rate = ready ? 3.2 : d.hold > .05 ? 13 : 8, g = d.f.group; d.f.rig.blend(base, ready && dt === 0 ? 1 : Math.min(1, dt * rate), null, legs).solve(Math.sin(time * 1.8 + i * 2)); g.position.set(d.x, DECK, RUNWAY_Z + d.z); g.rotation.set(0, turn + (ready ? side * -.16 + Math.sin(time * .5 + i * 2) * .22 : (t > 700 && !turn ? side * -.10 : 0)), 0); g.scale.setScalar(1); d.f.flash(reducedMotion ? 0 : Math.max(0, .55 - since * .02)); d.f.sway(dt, turn > 0 && turn < 6.2 ? 9 : 0);
    }
  }

  // ---- cameras -------------------------------------------------------------------
  function frame(dt, mode, show, t) {
    const a = camera.aspect || 1.6, tall = clamp(1.45 / a, 1, 3.2); let hard = false, pan = 0, tilt = 0, zoom = 1;
    const portrait = a < .8, short = a > 1.85 && (renderer?.domElement?.clientHeight ?? Infinity) <= 520;
    const phone = portrait || short;
    if (!show) {
      const one = !phone && (coopMode === "online2p" || (coopMode === "solo" && a < .9)), me = view[localSlot];
      const intro = !reducedMotion && S.phase === "intro" ? 1 - smooth(20, 135, t) : 0;
      const need = a < .9 ? (one && !reducedMotion ? 5.2 : 7.4) : one && !reducedMotion ? 6.7 : 7.7, lens = a < .9 ? 46 : 36;
      const dist = need / Math.tan(T.MathUtils.degToRad(lens) / 2) / Math.min(a, short ? 1.17 : 1.78), pitch = a < .9 ? 1.02 : .70;
      aimFov = lens; aimLook.set(0, .55, .15);
      aimEye.set(0, .55 + Math.sin(pitch) * dist, .15 + Math.cos(pitch) * dist);
      zoom = 1 + intro * .32;
      if (!reducedMotion) {
        pan = one ? clamp(me.x * .038, -.17, .17) : (view[0].x + view[1].x) * .006;
        tilt = (one ? me.z * .02 : (view[0].z + view[1].z) * .005) - intro * .23;
      }
      if (phone) {
        pan = 0;
        tilt = short ? -.12 : .055;
      }
      hard = true; cut = 0;
    } else {
      const z = RUNWAY_Z + dolls[0].z, solo = coopMode === "online2p", me = dolls[localSlot], lead = solo ? me.x * .5 : 0; let id, d;
      if (mode === "ready") { id = 90; d = 7.0 * Math.max(1, tall * .72); const o = reducedMotion ? .25 : Math.sin(time * .16) * .42; aimLook.set(0, a < .8 ? 1.62 : 1.78, z); aimEye.set(Math.sin(o) * d, 1.35 + .35 * Math.sin(time * .11 + 1), z + Math.cos(o) * d); aimFov = 33; }
      else if (phone && !S.ended) {
        // Keep both models in shot during the solo close-ups. Leave the
        // lower third free for both beat lanes and the touch controls.
        id = short ? 71 : 72;
        d = short ? 8.65 : 7.1 / a;
        const swing = reducedMotion ? 0 : Math.sin(t * .005) * .85;
        aimLook.set(0, 1.35, z);
        aimEye.set(swing, 1.5, z + d);
        aimFov = 36;
      }
      else if (reducedMotion) { id = 75; aimLook.set(0, 1.6, z); aimEye.set(0, 1.55, z + 6.6 * Math.max(1, tall * .8)); aimFov = 37; }
      else if (S.ended) {
        // Sweep the open end of the catwalk, clear of the front row.
        id = 80; d = 7.1 * Math.max(1, tall * .78);
        const angle = Math.sin(.34 + orbit * .33) * .58;
        aimLook.set(0, 1.45, z);
        aimEye.set(Math.sin(angle) * d, 1.9 + .22 * Math.sin(orbit * .5), z + Math.cos(angle) * d);
        aimFov = 35;
      }
      else if (S.phase === "judging") { id = 80; d = 7.4 * Math.max(1, tall * .7); aimLook.set(0, a < .8 ? 1.2 : 1.05, z); aimEye.set(Math.sin(t * .004) * 1.6, 1.9, z + d); aimFov = 36; }
      else if (t < 170 || S.phase === "change") { id = 1; const k = S.phase === "change" ? 0 : smooth(0, 170, t); aimLook.set(0, 2.2 - k * .5, RUNWAY_Z - 5 + k * 2.2); aimEye.set(3.4 - k * 3, 4.6 - k * 2.7, RUNWAY_Z + 8.6 - k * 3.6); aimFov = 44 * Math.min(1.45, Math.max(1, tall * .75)); }
      else if (t < 420) { id = 2; d = 5.4 * Math.max(1, tall * .78); aimLook.set(lead, 1.55, z); aimEye.set(lead + .9, 1.25, z + d); aimFov = 38; }
      else if (t < 640) { id = 3; d = 5.6 * Math.max(1, tall * .85); const s = solo && localSlot ? 1 : -1; aimLook.set(lead, 1.5, z); aimEye.set(s * -2.15, 1.95, z + d * .82); aimFov = 42; }
      else if (t < 900) { id = 4; d = 6.2 * Math.max(1, tall * .78); aimLook.set(lead, 1.62, z); aimEye.set(lead * .5 + Math.sin(t * .006) * 1.5, .92, z + d); aimFov = 36; }
      else if (t < 1230) { id = solo ? 5 : t < 1065 ? 6 : 7; const w = solo ? me : dolls[id - 6]; d = 4.5 * Math.max(1, tall * .62); aimLook.set(w.x * .8, 1.62, z); aimEye.set(w.x * .8 + Math.sin(t * .008) * 1.7, 1.55, z + d); aimFov = 36; }
      else { id = 8; const k = smooth(1230, 1420, t); d = (7.4 - k * 1.7) * Math.max(1, tall * .75); aimLook.set(0, 1.62, z); aimEye.set(Math.sin((t - 1230) * .0045 - .5) * 2.4, 1.15 + k * .5, z + d); aimFov = 34; }
      hard = cut !== id; cut = id;
    }
    // Leave room for the pose track and judges' cards at the bottom.
    const k = hard ? 1 : 1 - Math.exp(-dt * (show ? 5 : 4)); eye.lerp(aimEye, k); look.lerp(aimLook, k); fov = mix(fov, aimFov, k); camera.position.copy(eye); if (dt > 0 && S.phase === "catwalk" && flash > .7 && !reducedMotion) camera.position.y += Math.sin(time * 60) * .012 * flash; camera.lookAt(look); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; } camera.zoom = zoom;
    if (show) tilt = mode === "play" ? short ? .012 : portrait ? .065 : .10 : 0;
    camera.setViewOffset(1000 * a, 1000, pan * a * 1000, tilt * 1000, 1000 * a, 1000);
  }
  const screen = [0, 0];
  let width, height;
  const project = (i) => {
    if (i === "duo") P.set(0, 1.15, PEDESTAL[0].z).project(camera);
    else P.set(view[i].x, 2.35, view[i].z).project(camera);
    screen[0] = (P.x * .5 + .5) * width;
    screen[1] = (.5 - P.y * .5) * height;
    return screen;
  };

  // The player stops requesting frames after finish(). Only own the loop
  // while the Arcade's results sheet is actually open over this canvas.
  let orbitFrame = 0, orbitLast = 0;
  function stopOrbit() {
    if (orbitFrame) cancelAnimationFrame(orbitFrame);
    orbitFrame = orbitLast = 0;
  }
  function turntable(now) {
    orbitFrame = 0;
    if (disposed || !S.ended || host.dataset.mode !== "ended" || !host.isConnected) return;
    const dt = orbitLast ? (now - orbitLast) / 1000 : 0;
    orbitLast = now;
    render(dt, "ended");
    stage.draw();
  }

  function render(dt = 0, mode = "ready", alpha = 1) {
    if (disposed) return;
    const ready = mode === "ready", paused = mode === "paused", ended = S.ended, cat = S.phase === "catwalk";
    if (paused) { stopOrbit(); audio.quiet(); return; }
    if (ended && mode === "ended" && !reducedMotion && host?.dataset.mode === "ended" && stage?.draw && !orbitFrame)
      orbitFrame = requestAnimationFrame(turntable);
    if (mode !== "play") alpha = 1;
    alpha = clamp(alpha, 0, 1);
    const tick = Math.max(0, S.tick - 1 + alpha), t = Math.max(0, S.t - 1 + alpha);
    // Advance visual springs once per fractional simulation tick, even on a
    // 120 Hz display. A stalled peer or paused game cannot run them ahead.
    // Only the ended screen runs on display time. The cover holds the models
    // and camera, while the shutters, confetti and simulation keep moving.
    if (ended) {
      dt = reducedMotion ? 0 : clamp(dt, 0, .067);
      orbit += dt;
    } else if (!ready) dt = clamp((tick - lastTick) / 60, 0, .067);
    const age = cat ? tick - coverAt : Infinity;
    const hold = age >= SHUTTER && age < SHUTTER + FREEZE;
    const shotDt = hold ? 0 : dt;
    lastTick = tick;
    time = ready ? time + (reducedMotion ? 0 : dt) : tick / 60 + orbit;
    tickCouture(hold ? (coverAt + SHUTTER) / 60 : time); flash = Math.max(0, flash - dt * 2.4);
    const show = ready || ended || cat || S.phase === "judging" || (S.phase === "change" && S.t >= 60);
    if (ready) for (let i = 0; i < 2; i++) dress(dolls[i], READY[i], 1);
    world.set(show);
    for (const v of view) v.f.group.visible = !show; marks.visible = !show;
    for (const q of slots) q.g.visible = !show;
    if (show) {
      if (!hold || lastShot !== coverAt) {
        catwalk(dt, t, mode, alpha);
        if (hold) lastShot = coverAt;
      }
    } else studio(dt, alpha, mode === "play", tick);
    for (let i = 0; i < 2; i++) {
      const on = !!(wearing(i) & HALO), head = dolls[i].f.rig.bones[BONE.head];
      if (on) head.updateWorldMatrix(true, false);
      world.sparkles.crown(i, on, head);
    }
    world.sparkles.spin.value = reducedMotion ? 0 : time;
    frame(shotDt, ended ? "play" : mode, show, t);
    if (mode !== "play" || !audible()) audio.quiet();
    info.hype = ready ? .55 : show ? (S.players[0].hype + S.players[1].hype) / 200 : 0;
    info.flash = reducedMotion || hold ? 0 : flash;
    info.fountain = age < 144 ? age / 60 : -1;
    info.open = ready || ended || S.phase === "judging" ? 1 : cat ? smooth(0, 75, t) : 0;
    info.finale = +(ended || S.phase === "judging" || (cat && t > FINALE_AT));
    info.rain = reducedMotion ? 0 : ready ? .22 : info.fountain >= 0 ? 1 : info.finale;
    info.fade = !ready && S.phase === "change" ? 1 - Math.min(1, Math.abs(t - 60) / 26) :
      !ready && S.phase === "intro" && S.round ? 1 - smooth(0, 24, t) : 0;
    info.sewing = sewing > 0;
    for (let i = 0; i < 2; i++) {
      info.focus[i] = S.players[i].focus;
      const w = info.walkers[i]; w.x = dolls[i].x; w.z = dolls[i].z;
      w.light = cat ? (i ? 1 : -1) * LANE + spotlight(t, i, S.round) * .5 : undefined;
      w.lit = S.players[i].spot;
    }
    const th = THEMES[S.themes[S.round]]; info.bases = th.bases;
    world.update(time, dt, info);
    info.dye = info.grab = null;
    if (theme !== th) { world.sign.userData.write(th.name, th.line, th.dyes.map(d => DYES[d].hex)); theme = th; }
    if (ready && time - burstAt > 2.6 && !reducedMotion) {
      burstAt = time; world.sparkles.burst(at(dolls[(time / 2.6 | 0) % 2], 1.5), "#ffe08a", 40, 2.4, 1.2);
    }
    if (hud && !show) {
      camera.updateMatrixWorld();
      width = renderer.domElement.clientWidth;
      height = renderer.domElement.clientHeight;
    }
    hud?.update(S, project, mode, t, age - SHUTTER);
  }
  function reset() {
    poses.fill(0);
    stopOrbit(); sim.reset(); world.reset(); audio.quiet(); hud?.reset();
    coverAt = lastShot = -Infinity; orbit = time = lastTick = flash = sewing = 0; burstAt = -9; cut = -1;
    for (let i = 0; i < 2; i++) {
      const v = view[i], p = S.players[i], d = dolls[i];
      d.yaw = d.hold = d.z = 0; d.spinAt = -Infinity; d.near = false; d.startYaw = undefined;
      v.was.x = v.x = p.x; v.was.z = v.z = p.z;
      v.run = v.was.lane = 0; v.yaw = Math.PI; v.phase = i * 2;
      v.f.rig.blend(POSES.idle).solve(); d.f.rig.blend(POSES.stand).solve();
    }
  }
  // Keep every skinned and carried variant resident. Warm both lighting setups,
  // the HDR target and the overlay passes before returning control to the shell.
  reset();
  if (renderer?.getContext) {
    for (const d of dolls) {
      for (const kind in PIECES) { d.f.wear(kind, { q: 1, d: -1 }); d.f.body(); d.f.strip(kind); }
      d.f.body();
    }
    for (const slot of [...view, ...slots]) {
      const group = slot.hand ?? slot.g, size = slot.hand ? 1.12 : air.includes(slot) ? .9 : .66;
      for (const kind in PIECES) carry(slot, group, { k: kind, q: 0, d: -1 }, size);
      carry(slot, group, null, size);
    }
    for (const mode of ["play", "ready"]) {
      render(0, mode);
      if (world.draw) { world.draw.compile(); world.draw(); }
      else { renderer.compile(scene, camera); renderer.render(scene, camera); }
    }
  }
  reset(); render(0, "ready");
  return {
    reset, update, render, mapInput, status: sim.status, inspect: () => S,
    botPolicy(slot = 0) { const p = S.players[slot], b = botPolicy(S, S.skill, slot); return { ...b, pressed: b.action && !p.a, altPressed: b.alt && !p.b }; },
    dispose() {
      if (disposed) return;
      disposed = true; stopOrbit();
      if (world.draw) install(null);
      for (const q of actors) q.f.dispose();
      lookbook?.dispose(); hud?.dispose(); audio.dispose(); world.dispose();
      camera.clearViewOffset(); Object.assign(camera, saved); camera.updateProjectionMatrix();
    },
  };
}
