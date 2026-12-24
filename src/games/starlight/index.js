// Starlight Runway: turns the deterministic show in sim.js into pictures and sound.
import * as T from "three";
import { getAssets, prepareStarlight } from "./assets.js";
import { createAudio } from "./audio.js";
import { createHud } from "./hud.js";
import { meta } from "./meta.js";
import { CUE_POSE, Figure, POSES, createAsset, stride, tickCouture, tint } from "./models.js";
import { FINALE_AT, LENGTH, SPOTS, botPolicy, createSimulation, spotlight } from "./sim.js";
import { DYES, THEMES } from "./wardrobe.js";
import { DECK, RUNWAY_Z, createWorld, piece } from "./world.js";

export { meta, createAsset, createSimulation, botPolicy };
export const prepare = prepareStarlight;

const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const pick = (v) => v && typeof v === "object" ? v.id : v;
/** Where a muse stands along the runway: a steady strut to the front, then the pose zone. */
export const walkZ = (t) => mix(-7.6, 3.5, clamp((t - 20) / 640, 0, 1));
const PEDESTAL = [[-2.55, -.35], [2.55, -.35]], LANE = .82;

export function createGame({ scene, camera, renderer, stage, setDraw, seed = 1, options = {}, quality = "high", reducedMotion = false, finish = () => {}, sound = () => {}, rumble } = {}) {
  const high = quality !== "low", assets = getAssets(), stages = meta.coop.stages.map((s) => s.id), cast = meta.coop.characters, ids = cast.map((c) => c.id);
  const wanted = [options.stageId, options.environment, typeof stage === "string" ? stage : stage?.id].map(pick).find((v) => stages.includes(v)), venue = wanted ?? stages[0];
  const coopMode = ["solo", "local2p", "online2p"].includes(options.coopMode) ? options.coopMode : options.mode === "pvp" || options.mode === "online2p" ? "online2p" : options.mode === "local2p" ? "local2p" : "solo", versus = options.subMode === "versus", localSlot = coopMode === "online2p" && options.localSlot === 1 ? 1 : 0;
  const first = ids.includes(pick(options.character)) ? pick(options.character) : ids[0], other = pick(options.partner ?? options.opponent), second = ids.includes(other) ? other : ids[(ids.indexOf(first) + 1) % 4], who = [first, second], people = who.map((id) => cast.find((c) => c.id === id));
  const spare = ids.filter((id) => !who.includes(id)), muses = [spare[0], spare[1] ?? spare[0]], accents = people.map((p) => p.accent), buzz = options.rumble ?? rumble;
  const world = createWorld({ scene, camera, renderer, venue, assets, high }); setDraw?.(world.draw);
  const sim = createSimulation({ seed, difficulty: options.difficulty, coopMode, subMode: versus ? "versus" : "coop", finish, sound }), S = sim.state;
  const hud = createHud(renderer?.domElement, { names: people.map((p) => p.name), accents, coopMode, versus, localSlot }), audio = createAudio(venue, () => !!options.audible?.());
  const view = who.map((id, i) => {
    const f = new Figure(id, { assets, high, stylist: { outfit: id === "ren" || id === "amara" ? "studio_b" : "studio_a", accent: accents[i] } }), hand = new T.Group(); f.group.add(hand); hand.position.set(0, 1.28, .62); world.root.add(f.group);
    const badge = new T.Mesh(new T.RingGeometry(.36, .43, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(i && accents[0] === accents[1] ? "#19c6e6" : accents[i]).multiplyScalar(1.5), transparent: true, opacity: .9, depthWrite: false })); badge.position.y = .02; badge.renderOrder = 1; world.root.add(badge);
    return { f, hand, badge, held: "", was: { x: 0, z: 0 }, x: 0, z: 0, yaw: Math.PI, phase: i * 2, run: 0, act: 0, actAt: -9, cheer: 0 };
  });
  const dolls = muses.map((id, i) => { const f = new Figure(id, { assets, high }); world.root.add(f.group); return { f, key: "", yaw: 0, spin: 0, phase: i ? Math.PI : 0, x: 0, z: 0, hold: 0, pop: 0, lane: 0 }; });
  const tables = SPOTS.map((x) => { const g = new T.Group(); g.position.set(x, 1.22, .55); world.root.add(g); return { g, key: "" }; }), air = [0, 1].map(() => { const g = new T.Group(); world.root.add(g); return { g, key: "" }; });
  let time = 0, shown = "", flash = 0, burstAt = -9, sewing = 0, cut = -1, disposed = false; const look = new T.Vector3(), eye = new T.Vector3(), aimEye = new T.Vector3(), aimLook = new T.Vector3(), P = new T.Vector3(), saved = { fov: camera.fov, near: camera.near, far: camera.far }; let fov = 40, aimFov = 40; camera.near = .1; camera.far = 900;
  const READY = [{ base: { k: "gown", q: 2, d: 0 }, back: null, head: "tiara", neck: "pearls", feet: "heels" }, { base: { k: "cyber", q: 2, d: 2 }, back: "wings", head: "tiara", neck: null, feet: "boots" }];
  if (venue === "riviera-terrace") READY[1] = { base: { k: "suit", q: 2, d: 4 }, back: "cape", head: "hat", neck: "shades", feet: "heels" }; if (venue === "grand-atelier") READY[1] = { base: { k: "mini", q: 2, d: 3 }, back: "wings", head: "tiara", neck: "pearls", feet: "boots" };

  function carry(slot, group, item, size) {
    const key = item ? `${item.k}${item.q}${item.d}` : ""; if (slot.key === key) return false; slot.key = key; for (const c of [...group.children]) { group.remove(c); c.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    if (item) { const base = ["gown", "suit", "cyber", "mini"].includes(item.k), p = piece(item.k, assets, high, base ? size : size * .52, true); tint(p.userData.material, item.k, item, item.d); group.add(p); } return true;
  }
  const dress = (d, l, prestige) => { const key = JSON.stringify(l) + prestige; if (d.key === key) return false; const had = d.key; d.key = key; d.f.dress(l, prestige); return !!had; };
  const at = (d, y = 1.4) => P.copy(d.f.group.position).setY(d.f.group.position.y + y);

  function react(e) {
    const p = S.players[e.slot], d = dolls[e.model ?? e.slot];
    if (e.t === "dress") { d.spin = 1; d.pop = 1; world.sparkles.burst(at(d), S.looks[e.model].base?.d >= 0 ? DYES[S.looks[e.model].base.d].hex : "#ffe2a0", 46, 2.4, .9); }
    if (e.t === "stitch" && e.q) world.sparkles.burst(P.set(p.x, 1.2, p.z), e.q === 2 ? "#ffd76a" : "#ffffff", e.q === 2 ? 60 : 18, 2.4, .8); if (e.t === "dye") world.sparkles.burst(P.set(2.35, .9, 3.3), DYES[e.d].hex, 26, 1.8, .7); if (e.t === "dash") world.sparkles.burst(P.set(p.x, .3, p.z), accents[p.slot], 16, 1.2, .5, .1);
    if (e.t === "harmony") for (const q of dolls) world.sparkles.burst(at(q, 1.2), "#ffe08a", 110, 3.6, 1.4);
    if (e.t === "hit") { const w = dolls[e.slot]; w.hold = 1; w.poseAt = time; flash = Math.max(flash, e.grade * .3); world.sparkles.burst(at(w, 1.3), e.grade === 3 ? "#ffe08a" : accents[e.slot], [0, 20, 40, 80][e.grade], 3, 1); } if (e.t === "freestyle") { dolls[e.slot].poseAt = time; } if (e.t === "sync") { flash = 1; if (e.last) for (const q of dolls) world.sparkles.burst(at(q, 1.5), "#ffffff", 160, 4.6, 1.7); }
    const feel = { dress: [.25, .5, 70], stitch: e.q === 2 ? [.6, .8, 150] : [.2, .3, 60], dye: [.1, .4, 50], catch: [.3, .3, 60], hit: [.2 + .2 * (e.grade ?? 0), .7, 90], miss: [.5, .1, 80], harmony: [.7, .9, 260] }[e.t]; if (feel && buzz) for (const s of e.slot === undefined ? [0, 1] : [e.slot]) if (!S.players[s].ai) buzz(s, ...feel);
    hud?.event(e, S); audio.event(e);
  }
  function update(dt, p1, p2) {
    view.forEach((v, i) => { v.was.x = S.players[i].x; v.was.z = S.players[i].z; }); sim.update(dt, p1, p2); sewing = Math.max(...S.players.map((p) => p.sew)) / 100; for (const e of sim.events) react(e); audio.tick(S, sewing);
  }

  // ---- figures -----------------------------------------------------------------
  function studio(dt, alpha, live) {
    view.forEach((v, i) => {
      const p = S.players[i], x = mix(v.was.x, p.x, alpha), z = mix(v.was.z, p.z, alpha), jump = Math.abs(x - v.x) + Math.abs(z - v.z) > 2, speed = dt > 0 && !jump ? Math.hypot(x - v.x, z - v.z) / dt : v.run * 4.7; v.x = x; v.z = z;
      v.run = mix(v.run, clamp(speed / 4.6, 0, 1.3), Math.min(1, dt * 12)); v.phase += dt * (5 + v.run * 9.5) * (v.run > .06 ? 1 : 0); const st = p.focus, face = p.sew || p.dip ? Math.PI * (p.dip ? 0 : 0) : Math.atan2(p.fx, p.fz); v.yaw += Math.atan2(Math.sin(face - v.yaw), Math.cos(face - v.yaw)) * Math.min(1, dt * 13);
      const g = v.f.group; g.position.set(x, 0, z); g.rotation.set(p.dash ? .28 : v.run * .07, v.yaw, 0, "YXZ"); let pose = v.run > .06 ? stride(v.phase, 1, Math.min(1, v.run) * .8) : POSES.idle;
      if (p.sew) pose = POSES.sew; else if (p.dip) pose = POSES.reach; else if (p.item) { const c = POSES.carry; pose = { ...pose, armL: c.armL, foreL: c.foreL, armR: c.armR, foreR: c.foreR, handL: undefined, handR: undefined }; } else if (S.phase === "intro" && S.t > 40 && i) pose = POSES.idle2; if (S.phase === "atelier" && p.since < 9 && !p.sew && !p.dip && !p.item) pose = { ...pose, armR: POSES.reach.armR, foreR: POSES.reach.foreR, armL: POSES.reach.armL, foreL: POSES.reach.foreL };
      v.f.rig.blend(pose, Math.min(1, dt * 16)).solve(Math.sin(time * 2 + i)); v.f.sway(dt); if (p.sew) v.hand.position.set(0, 1.18, .74); else v.hand.position.set(0, 1.30 + Math.sin(v.phase * 2) * .03 * v.run, .60); carry(v, v.hand, p.item, 1.12); v.badge.position.set(x, .02, z); v.badge.visible = live;
    });
    dolls.forEach((d, i) => {
      const [x, z] = PEDESTAL[i]; dress(d, S.looks[i], S.players[versus ? i : 0].prestige); d.spin = Math.max(0, d.spin - dt * .9); d.pop = Math.max(0, d.pop - dt * 2.4); const spin = reducedMotion ? 0 : .30 + d.spin * d.spin * 11; d.yaw += dt * spin; d.f.group.position.set(x, .315, z); d.f.group.rotation.set(0, Math.sin(d.yaw * .55 + i * 2) * .75 + (d.spin > 0 ? d.spin * d.spin * 6.283 : 0), 0); d.f.group.scale.setScalar(1 + Math.sin(d.pop * Math.PI) * .035); d.f.flash(d.pop * .6);
      d.f.rig.blend(S.looks[i].base ? POSES[i ? "idle2" : "idle"] : POSES.stand, Math.min(1, dt * 5)).solve(Math.sin(time * 1.7 + i * 2)); d.f.sway(dt, spin);
    });
    tables.forEach((t, i) => { carry(t, t.g, S.table[i], .66); t.g.rotation.y = time * .7 + i; });
    air.forEach((a, i) => { const f = S.flights[i]; a.g.visible = !!f; if (!f) { carry(a, a.g, null); return; } carry(a, a.g, f.item, .9); const q = S.players[f.to], k = clamp((f.t + alpha) / 26, 0, 1); a.g.position.set(mix(f.x, q.x, k), 1.25 + Math.sin(k * Math.PI) * 1.5, mix(f.z, q.z, k)); a.g.rotation.set(k * 6.283, k * 5, 0); });
  }
  function catwalk(dt, t, mode) {
    dolls.forEach((d, i) => {
      const p = S.players[i], side = i ? 1 : -1, ready = mode === "ready", z = ready ? 2.4 : S.phase === "judging" ? 3.5 : S.phase === "change" ? walkZ(0) : walkZ(t), x = side * LANE * (ready ? .92 : 1) + (S.phase === "catwalk" ? p.lane * .5 : 0); if (!ready) dress(d, S.looks[i], p.prestige);
      const speed = dt > 0 ? Math.abs(z - d.z) / dt : 0; d.z = z; d.x += (x - d.x) * Math.min(1, dt * 9 + (dt === 0 ? 1 : 0)); if (Math.abs(d.x - x) > 1.5) d.x = x; if (speed < 5) d.phase += speed * dt * 4.9; const walking = speed > .1 && speed < 5;
      const since = S.phase === "catwalk" ? S.t - p.poseAt : 999, kind = CUE_POSE[p.pose], finale = S.phase === "catwalk" && p.pose >= 4 && p.poseAt > FINALE_AT - 30; d.hold += ((since < 46 || finale || (S.phase === "catwalk" && t > FINALE_AT) ? 1 : 0) - d.hold) * Math.min(1, dt * 11);
      let base = walking ? stride(d.phase, 0, 1) : POSES[i ? "idle2" : "idle"], turn = 0;
      if (ready) { const beat = (time * .32 + i * .37) % 3; base = beat < 1 ? POSES[i ? "idle2" : "idle"] : beat < 2 ? POSES[i ? "finale2" : "finale"] : POSES[i ? "pose2" : "pose"]; }
      else if (S.phase === "judging") base = t > 40 ? (Math.floor(time * 1.1 + i) % 3 ? POSES[i ? "finale2" : "finale"] : POSES.cheer) : POSES.idle; else if (d.hold > .05 && kind) { const name = finale ? "finale" : kind; const pose = POSES[(name === "pose" || name === "finale") && i ? name + "2" : name]; base = walking ? { ...pose, thighL: base.thighL, shinL: base.shinL, thighR: base.thighR, shinR: base.shinR, hips: base.hips } : pose; if (name === "twirl") turn = smooth(0, 40, since + 1) * Math.PI * 2; }
      const rate = ready ? 3.2 : d.hold > .05 ? 13 : 8, g = d.f.group; d.f.rig.blend(base, dt === 0 ? 1 : Math.min(1, dt * rate)).solve(Math.sin(time * 1.8 + i * 2)); g.position.set(d.x, DECK, RUNWAY_Z + d.z); g.rotation.set(0, turn + (ready ? side * -.16 + Math.sin(time * .5 + i * 2) * .22 : (t > 700 && !turn ? side * -.10 : 0)), 0); g.scale.setScalar(1); d.f.flash(Math.max(0, .55 - since * .02)); d.f.sway(dt, turn > 0 && turn < 6.2 ? 9 : 0);
    });
  }

  // ---- cameras -------------------------------------------------------------------
  function frame(dt, mode, show) {
    const a = camera.aspect || 1.6, tall = clamp(1.45 / a, 1, 3.2), t = S.t; let hard = false;
    if (!show) {
      const [p, q] = S.players, one = coopMode === "online2p" || (coopMode === "solo" && a < .9), me = S.players[localSlot], cx = one ? me.x * (a < .9 ? .72 : .34) : (p.x + q.x) * .09, cz = one ? me.z * .24 : (p.z + q.z) * .05; const intro = S.phase === "intro" ? 1 - smooth(20, 135, t) : 0;
      // Portrait looks down more steeply so the whole room fills the tall frame.
      const need = a < .9 ? (one ? 4.6 : 7.3) : one ? 6.7 : 7.7, lens = a < .9 ? 46 : 36, dist = need / Math.tan(T.MathUtils.degToRad(lens) / 2) / Math.min(a, 1.78), pitch = a < .9 ? 1.02 : .70; aimFov = lens; aimLook.set(cx, .55 + intro * 2.1, cz + .15 - intro * 2.4); aimEye.set(cx * .9 + intro * 1.5, aimLook.y + Math.sin(pitch - intro * .42) * dist * (1 - intro * .28), aimLook.z + Math.cos(pitch - intro * .42) * dist * (1 - intro * .28)); hard = cut !== 0; cut = 0;
    } else {
      const z = RUNWAY_Z + dolls[0].z, solo = coopMode === "online2p", me = dolls[localSlot], lead = solo ? me.x * .5 : 0; let id, d;
      if (mode === "ready") { id = 90; d = 7.0 * Math.max(1, tall * .72); const o = reducedMotion ? .25 : Math.sin(time * .16) * .42; aimLook.set(0, a < .8 ? 1.62 : 1.78, z); aimEye.set(Math.sin(o) * d, 1.35 + .35 * Math.sin(time * .11 + 1), z + Math.cos(o) * d); aimFov = 33; }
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
    const k = hard || dt === 0 ? 1 : 1 - Math.exp(-dt * (show ? 5 : 4)); eye.lerp(aimEye, k); look.lerp(aimLook, k); fov = mix(fov, aimFov, k); camera.position.copy(eye); if (S.phase === "catwalk" && flash > .7 && !reducedMotion) camera.position.y += Math.sin(time * 60) * .012 * flash; camera.lookAt(look); if (Math.abs(camera.fov - fov) > .01) { camera.fov = fov; } const shift = show && mode === "play" ? .10 : 0; if (shift) camera.setViewOffset(1000 * a, 1000, 0, 1000 * shift, 1000 * a, 1000); else camera.clearViewOffset(); camera.updateProjectionMatrix();
  }
  const project = (x, y, z) => { P.set(x, y, z).project(camera); const c = renderer.domElement; return [(P.x * .5 + .5) * c.clientWidth, (.5 - P.y * .5) * c.clientHeight]; };

  function render(dt = 0, mode = "ready", alpha = 1) {
    if (disposed) return; dt = Math.min(dt, .067); time += dt; tickCouture(time); flash = Math.max(0, flash - dt * 2.4); const ready = mode === "ready", ended = S.phase === "ended", show = ready || ended || S.phase === "catwalk" || S.phase === "judging" || (S.phase === "change" && S.t >= 60);
    if (ready && shown !== "ready") dolls.forEach((d, i) => { d.key = ""; d.f.dress(READY[i], 1); }); if (!ready && shown === "ready") dolls.forEach((d) => { d.key = ""; }); shown = ready ? "ready" : "live"; world.set(show); for (const v of view) { v.f.group.visible = !show; v.badge.visible = !show; } for (const q of [...tables, ...air]) q.g.visible = !show;
    if (mode !== "play") alpha = 1; if (show) catwalk(dt, S.t, ready ? "ready" : "play"); else studio(dt, alpha, mode === "play" || mode === "paused");
    frame(dt, ready ? "ready" : mode === "ended" ? "play" : mode, show); if (ready || mode === "ended" || mode === "paused") audio.quiet();
    const cat = S.phase === "catwalk", hype = ready ? .55 : show ? (S.players[0].hype + S.players[1].hype) / 200 : 0, finale = ended || S.phase === "judging" || (cat && S.t > FINALE_AT) ? 1 : 0, last = sim.events.findLast?.((e) => e.t === "dye");
    world.update(time, dt, { hype, flash: reducedMotion ? 0 : flash, open: ready || ended || S.phase === "judging" ? 1 : cat ? smooth(0, 75, S.t) : 0, rain: ready ? .22 : finale, finale, fade: !ready && S.phase === "change" ? 1 - Math.min(1, Math.abs(S.t - 60) / 26) : !ready && S.phase === "intro" && S.round ? 1 - smooth(0, 24, S.t) : 0, focus: S.players.map((p) => p.focus), sewing: sewing > 0, dye: last ? DYES[last.d].hex : undefined, walkers: show ? dolls.map((d, i) => ({ x: d.x, z: d.z, ...(cat ? { light: (i ? 1 : -1) * LANE + spotlight(S.t, i, S.round) * .5, lit: S.players[i].spot } : {}) })) : [] });
    const th = THEMES[S.themes[S.round]]; world.sign.userData.write(th.name, th.line, th.dyes.map((d) => DYES[d].hex)); if (ready && time - burstAt > 2.6 && !reducedMotion) { burstAt = time; world.sparkles.burst(at(dolls[(time / 2.6 | 0) % 2], 1.5), "#ffe08a", 40, 2.4, 1.2); }
    camera.updateMatrixWorld(); hud?.update(S, project, mode);
  }
  function reset() { sim.reset(); hud?.reset(); flash = 0; sewing = 0; cut = -1; shown = ""; for (const d of dolls) Object.assign(d, { key: "", hold: 0, spin: 0, pop: 0, z: 0 }); view.forEach((v, i) => { const p = S.players[i]; Object.assign(v, { x: p.x, z: p.z, run: 0, yaw: Math.PI }); v.was.x = p.x; v.was.z = p.z; }); }
  // Draw backstage once out of sight, so its shaders and textures are ready before play.
  reset(); render(0, "play"); world.draw ? world.draw() : renderer?.getContext && renderer.render(scene, camera); reset(); render(0, "ready");
  return {
    reset, update, render, status: sim.status, inspect: () => S,
    botPolicy(slot = 0) { const p = S.players[slot], b = botPolicy(S, S.skill, slot); return { ...b, pressed: b.action && !p.a, altPressed: b.alt && !p.b }; },
    dispose() { if (disposed) return; disposed = true; for (const q of [...view, ...dolls]) q.f.dispose(); hud?.dispose(); audio.dispose(); world.dispose(); camera.clearViewOffset(); Object.assign(camera, saved); camera.updateProjectionMatrix(); if (renderer?.getContext) { renderer.toneMapping = T.NoToneMapping; renderer.toneMappingExposure = 1; } },
  };
}
