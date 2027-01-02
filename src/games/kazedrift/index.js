import * as T from "three";
import { createSplitScreen } from "../../split-screen.js";
import { softwareRenderer } from "../../display.js";
import { createAudio } from "./audio.js";
import { rampHeight, vanAt } from "./course.js";
import { createDrift, createRush, createSpray, createWind, DROP, DUST, MIST, PAPER, SPARK, STAR } from "./effects.js";
import { createHud } from "./hud.js";
import { createCloset, LOOK_TICKS, preset, spell } from "./look.js";
import { meta } from "./meta.js";
import { createRace, GRAB_TICKS, LIGHTS, SPIN_TICKS } from "./sim.js";
import { bakeSkater, createSkater, S } from "./skater.js";
import { createStudio } from "./studio.js";
import { createWorld } from "./world.js";

/** Aoi in a full tuck on the longboard, as one plain mesh for the 3D library. */
export function createAsset(accent = meta.accent) {
  const look = preset("aoi"), group = new T.Group();
  const geometry = bakeSkater(look, "toe", rig => { rig.palette.value[S.hoodie].set(...hex(accent)); });
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }));
  mesh.name = "Skater and longboard";
  mesh.castShadow = mesh.receiveShadow = true;
  geometry.computeBoundingBox();
  group.add(mesh);
  group.name = meta.assetName;
  return group;
}
const hex = color => { const c = new T.Color(color).getHex(T.SRGBColorSpace); return [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]; };
const TURN = 3.85; // the wardrobe camera, seen with the sea behind
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function createGame({ scene, camera, renderer, stage, setDraw = stage?.setDraw, options = {}, quality = "high", reducedMotion = false, sound = () => {}, finish = () => {} }) {
  const race = createRace({ options, finish, sound }), { track, riders } = race;
  const split = options.coopMode === "local2p" || options.mode === "botvbot", online = options.coopMode === "online2p";
  const high = quality === "high", software = renderer ? softwareRenderer(renderer) : true, canvas = renderer?.domElement;
  const largest = renderer?.capabilities?.maxTextureSize ?? 4096;
  const world = createWorld({ renderer, scene, track, shadows: high, samples: high ? 4 : 0, dense: high ? 1 : software ? 0.3 : 0.55, reach: high ? 640 : 420, skyWidth: Math.min(largest, high ? 6144 : software ? 2048 : 3072), views: split ? 2 : 1 });
  const { shared, road, mood } = world;

  // ---- Who wears what -----------------------------------------------------
  const closet = createCloset(), watching = options.mode === "botvbot" || options.spectate;
  const local = watching ? [] : split ? [0, 1] : [race.focus];
  const wear = riders.map((c, slot) => (local.includes(slot) ? closet.read(c.character) : preset(c.character)));
  const rigs = riders.map((c, slot) => { const rig = createSkater(shared, wear[slot]); scene.add(rig.group); return rig; });
  const spelled = [null, null];
  const dress = (slot, look) => { wear[slot] = look; rigs[slot].dress(look); };

  const spray = createSpray(shared, mood, high ? 620 : 280), drift = createDrift(shared, mood, high ? 170 : 80), wind = createWind(shared, mood), rush = createRush(shared, mood);
  scene.add(spray.mesh, drift.mesh, wind.mesh, rush.mesh);
  const accents = riders.map(c => meta.coop.characters.find(p => p.id === c.character).accent);
  if (accents[0] === accents[1]) accents[1] = "#ffd23e";
  const hud = createHud({ canvas, race, options, accents });
  const audio = createAudio(options, split, track.id);

  // ---- Keys ---------------------------------------------------------------
  // The arcade maps Space to the first button. On a longboard Space is the slide
  // and J or E pops the board, so this listener tells the keys apart.
  const jumps = new Set(split ? ["KeyJ", "KeyE", "KeyF"] : ["KeyJ", "KeyE", "KeyF", "KeyN"]), down = new Set();
  let space = false, spaceTap = false, hopTap = false;
  const hit = e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "Space") space = spaceTap = true;
    else if (jumps.has(e.code)) { down.add(e.code); hopTap = true; }
  };
  const lift = e => { if (e.code === "Space") space = false; else down.delete(e.code); };
  const letGo = () => { space = spaceTap = hopTap = false; down.clear(); };
  const page = canvas && typeof window !== "undefined" ? window : null;
  page?.addEventListener("keydown", hit, true);
  page?.addEventListener("keyup", lift, true);
  page?.addEventListener("blur", letGo);
  const sent = [0, 0], was = [{ action: false, alt: false }, { action: false, alt: false }], out = [{}, {}];
  function mapInput(raw, device, slot = 0) {
    const seat = online ? race.focus : slot, o = out[slot], old = was[slot], n = (sent[slot] = Math.max(sent[slot], race.tick) + 1);
    o.x = raw.x; o.y = raw.y;
    let action = raw.action, alt = raw.alt;
    if (slot === 0) {
      const hop = down.size > 0 || hopTap, slide = space || spaceTap;
      if (slide && !hop) action = false;
      action ||= hop;
      alt ||= slide;
      spaceTap = hopTap = false;
    }
    if (n <= LOOK_TICKS) {
      // Nobody can move yet. Say what this skater is wearing instead.
      if (n === 1 || !spelled[slot]) spelled[slot] = spell(wear[seat] ?? preset(riders[seat].character));
      const symbol = spelled[slot][n - 1];
      o.x = symbol ? symbol.x : 0;
      o.y = symbol ? symbol.y : 0;
      action = alt = false;
    }
    o.action = action; o.alt = alt;
    o.pressed = action && !old.action;
    o.altPressed = alt && !old.alt;
    old.action = action; old.alt = alt;
    return o;
  }

  // ---- Views --------------------------------------------------------------
  const views = [camera, camera.clone()], keep = { fov: camera.fov, near: camera.near, far: camera.far };
  for (const v of views) { v.near = 0.12; v.far = 2600; v.layers.enable(1); }
  const lens = views.map(() => ({ x: 0, roll: 0, fov: 56, up: 1.7, back: 4, rush: 0, ready: false, turn: 0 }));
  const size = new T.Vector2();
  let draw = null, studio = null, seat = null, orbit = TURN, turning = 0, orbitGo = true, mode = "ready", time = 0, ran = 0, loop = 0;
  const state = riders.map(() => ({ d: 0, x: 0, v: 0, air: 0, lean: 0, slide: 0, y: 0, px: 0, pz: 0, yaw: 0, cos: 1, sin: 0, grade: 0, water: 0 })), last = state.map(s => ({ ...s }));
  const at = {}, far = {}, look = new T.Vector3(), side = new T.Vector3();
  const near = [0, 0, 0], shown = split ? [0, 1] : [race.focus], press = [0, 0, 0];

  function pass(slot, view) {
    const own = state[slot], wide = mode !== "play" || seat != null || riders[slot].finishAt > 0;
    // A lens that faces up the hill needs the road behind the rider instead.
    view.getWorldDirection(look);
    const back = wide && look.x * own.sin - look.z * own.cos < -0.12;
    world.light(own.d, back);
    drift.uniforms.uGround.value = own.y;
    const w = wind.uniforms, pace = riders[slot].finishAt ? 0 : own.v / 29;
    w.uSpeed.value = mode === "play" && !reducedMotion ? pace : 0;
    w.uBoost.value = mode === "play" ? clamp(riders[slot].wind * 2.4, 0, 1) : 0;
    w.uHome.value.set(own.px, own.y + own.air, own.pz);
    w.uAlong.value.set(Math.sin(own.yaw), -own.grade, -Math.cos(own.yaw)).normalize();
    w.uAcross.value.set(Math.cos(own.yaw), 0, Math.sin(own.yaw));
    w.uRun.value = own.d;
    wind.mesh.visible = w.uSpeed.value > 0.44 || w.uBoost.value > 0;
    rush.uniforms.uLevel.value = lens[slot].rush;
    rush.uniforms.uBoost.value = w.uBoost.value;
    rush.mesh.visible = !reducedMotion && mode === "play" && seat == null && lens[slot].rush > 0.03;
    // Someone between the lens and the rider would fill the picture.
    for (let i = 0; i < rigs.length; i++) {
      const gap = own.d - state[i].d;
      const close = riders[slot].finishAt > 0 ? Math.hypot(view.position.x - state[i].px, view.position.z - state[i].pz) < 2.4 : gap > 0.9 && gap < 6.5 && Math.abs(state[i].x - own.x) < 1.15;
      const seen = i === slot || seat == null && !(mode === "play" && close);
      rigs[i].group.visible = seen;
      rigs[i].detail(false);
      if (i < 3) road.blobs[i].w = seen ? press[i] : 0;
    }
    if (!renderer || !canvas) return;
    renderer.getDrawingBufferSize(size);
    const k = software ? 0.45 : 0.5;
    road.size(Math.min(size.x, size.y * view.aspect) * k, Math.min(size.y, size.x / view.aspect) * k);
    const index = split && views[1] === view ? 1 : 0;
    world.cull(own.d, true, wide, index, back);
    road.mirror(renderer, scene, view, own.d);
    world.cull(own.d, false, wide, index, back);
    for (let i = 0; i < rigs.length; i++) rigs[i].detail(i === slot || Math.hypot(view.position.x - state[i].px, view.position.z - state[i].pz) < (split ? 7 : 9));
  }
  if (setDraw && renderer) {
    draw = createSplitScreen({ renderer, scene, camera1: views[0], camera2: views[1], dividerColor: "#131a36", dividerPx: 4, onBeforePass: pass });
    draw.setSplit(split, race.focus);
    setDraw(draw);
    renderer.compile?.(scene, camera);
    // The mirror needs its own build of each shader. Make them now, not when the first lantern shows up mid-race.
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(road.target);
    scene.traverse(o => { if (o.isMesh && o !== road.mesh && o.layers.test(road.under.layers)) renderer.compile?.(o, camera, scene); });
    renderer.setRenderTarget(was);
  }

  function chase(view, slot, dt, snap) {
    const s = state[slot], c = riders[slot], l = lens[slot], tall = clamp((1.3 - view.aspect) * 1.1, 0, 1);
    if (mode === "ready") { portrait(view, s, tall); l.ready = false; l.rush = 0; return; }
    const pace = clamp((s.v - 7) / 22.2, 0, 1), gust = clamp(c.wind * 2, 0, 1), k = snap || !l.ready ? 1 : 1 - Math.exp(-dt * 9), slow = snap || !l.ready ? 1 : 1 - Math.exp(-dt * 4.2);
    l.ready = true;
    const slide = s.slide * c.side;
    l.x = mix(l.x, s.x * (0.8 + tall * 0.12) - slide * 0.42, k);
    l.back = mix(l.back, 3.75 + 0.35 * pace + 0.5 * gust + tall * 1.3, slow);
    l.up = mix(l.up, 1.62 + 0.12 * pace - 0.2 * s.slide + tall * 0.42, slow);
    l.fov = mix(l.fov, 55 + 13 * pace + 7 * gust * (reducedMotion ? 0 : 1) + tall * 10, slow);
    l.roll = mix(l.roll, reducedMotion ? 0 : -s.lean * 0.035 - at2(s) * s.v * 0.085 - slide * 0.03, slow);
    track.sample(s.d - l.back, l.x, at);
    track.sample(s.d + 7.5 + s.v * 0.12, mix(l.x, 0, 0.35 - tall * 0.15), far);
    // Speed lines come in above 95 km/h, in a tuck or with the Tailwind behind you.
    const kph = s.v * 3.6, fast = reducedMotion || c.finishAt || kph <= 95 || !(c.tuck || c.wind > 0) ? 0 : clamp(0.42 + (kph - 95) / 26 + gust * 0.45, 0, 1);
    l.rush = mix(l.rush, fast, snap ? 1 : 1 - Math.exp(-dt * (fast > l.rush ? 7 : 5)));
    const shake = reducedMotion ? 0 : (s.slide * 0.012 + gust * 0.01 + Math.max(0, 1 - (race.tick - c.hitAt) / 18) * 0.06) * Math.sin(time * 61);
    view.position.set(at.x, Math.max(at.y, s.y - 0.5) + l.up + s.air * 0.42 + shake, at.z);
    look.set(far.x, mix(far.y, s.y, 0.35) + 0.86 + s.air * 0.4, far.z);
    if (c.finishAt) {
      // One beat from behind, then a cut to the face and the raised fist, with the sea at their back.
      const since = race.tick - c.finishAt - 24, glide = clamp(since / 130, 0, 1);
      if (since > 0) {
        track.sample(s.d + 1.9 + glide * 0.5 + tall * 1.4, Math.max(-4.9, s.x - 1.75 + glide * 0.35), at);
        view.position.set(at.x, s.y + 0.98 + glide * 0.12, at.z);
        look.set(s.px + s.cos * 0.25, s.y + 1.2 - tall * 0.2, s.pz + s.sin * 0.25);
        l.fov = 52 + tall * 12;
        l.roll = reducedMotion ? 0 : 0.035;
      }
    }
    view.fov = l.fov;
    view.up.set(0, 1, 0);
    view.lookAt(look);
    view.rotateZ(l.roll);
    view.updateProjectionMatrix();
  }
  const at2 = s => track.bend(s.d + 6);
  /** The start card: both skaters stopped across the slope, with the sea behind them. */
  function portrait(view, s, tall) {
    const sway = reducedMotion ? 0 : Math.sin(time * 0.17) * 0.16;
    track.sample(s.d - 2.75 - tall * 0.9, s.x - 2.45 + sway + tall * 0.5, at);
    track.sample(s.d + 1.1, s.x + 1.18 - tall * 1.0, far);
    view.position.set(at.x, s.y + 1.42 - sway * 0.2, at.z);
    view.fov = 45 + tall * 13;
    view.up.set(0, 1, 0);
    view.lookAt(look.set(far.x, s.y + 0.96 - tall * 0.86, far.z));
    view.updateProjectionMatrix();
  }
  /** The wardrobe camera turns around the skater and leaves room for the panel. */
  function dressing(view, s, dt) {
    if (orbitGo && !reducedMotion) orbit = TURN + Math.sin((turning += dt) * 0.36) * 0.5;
    const narrow = view.aspect < 1, r = narrow ? 4.1 : 3.35, a = s.yaw + orbit;
    view.position.set(s.px + Math.sin(a) * r, s.y + 1.18, s.pz - Math.cos(a) * r);
    view.fov = narrow ? 50 : 42;
    look.set(s.px, s.y + (narrow ? 0.12 : 0.84), s.pz);
    side.set(Math.cos(a), 0, Math.sin(a));
    look.addScaledVector(side, narrow ? 0 : -r * Math.tan((view.fov * Math.PI) / 360) * view.aspect * 0.36);
    view.position.addScaledVector(side, narrow ? 0 : -r * Math.tan((view.fov * Math.PI) / 360) * view.aspect * 0.36);
    view.up.set(0, 1, 0);
    view.lookAt(look);
    view.updateProjectionMatrix();
  }

  // ---- Skaters ------------------------------------------------------------
  const settle = { rate: 13, roll: 0, steer: 0, boardYaw: 0, boardPitch: 0, boardRoll: 0, rise: 0, gust: 0.3, lift: 0, twist: 0, drag: new T.Vector3(0, 0, 1) };
  function pose(slot, dt, now) {
    const c = riders[slot], s = state[slot], rig = rigs[slot], t = now - LIGHTS, trying = seat === slot;
    const slide = trying ? 0 : s.slide * c.side, lean = trying ? 0 : s.lean;
    let yaw = -slide * 1.02, twist = -yaw, roll = -lean * 0.2 * (1 - s.slide), pitch = -Math.atan(s.grade), boardPitch = 0, rise = 0;
    settle.rate = 13;
    if (trying || mode === "ready" || t < 0) {
      // Waiting with the board across the slope, then a kick round to face the run.
      const set = mode === "play" ? ease(-LIGHTS + 6, -72, t) : 0, mine = slot === race.focus;
      rig.begin(mine && !trying && !reducedMotion && (time + 2) % 9 < 2.6 ? "wave" : "idle");
      rig.mix("stand", set);
      if (mode === "play") rig.mix("crouch", ease(-44, -8, t) * 0.75);
      yaw = -(mine || trying ? 1.78 : 2.45) * (1 - set);
      twist = (1 - set) * (trying ? 0 : Math.sin(time * 0.45 + slot * 2) * 0.12);
      boardPitch = 0;
      pitch *= set;
      settle.rate = 7;
    } else {
      rig.begin("ride");
      if (c.v < 12.5 && t < 200 && !c.tuck && !c.sliding && c.air <= 0) { const beat = (t / 46) % 1; rig.mix("push", ease(0, 0.3, beat) * ease(0.95, 0.6, beat)); settle.rate = 16; }
      s.tuck = mix(s.tuck ?? 0, c.tuck ? 1 : 0, 1 - Math.exp(-dt * 9));
      rig.mix("tuck", s.tuck * (1 - 0.45 * Math.abs(lean)));
      rig.mix(lean > 0 ? "toe" : "heel", Math.min(1, Math.abs(lean) * 0.85) * (1 - s.slide));
      rig.mix(c.side > 0 ? "slideR" : "slideL", s.slide);
      rig.mix("crouch", Math.max(0, 1 - (now - c.landAt) / 15) * 0.85);
      if (c.air > 0) {
        rig.mix("air", Math.min(1, c.airTicks / 5));
        const age = now - c.trickAt;
        if (c.trick === "grab") {
          // Kick the tail out and show the deck. The trunk stays facing down the road.
          const hold = ease(0, 6, age) * ease(GRAB_TICKS + 4, GRAB_TICKS - 6, age), way = c.trickSide || 1;
          rig.mix("grab", hold);
          if (!reducedMotion) { yaw = -0.62 * way * hold; twist = -yaw; roll += 0.3 * way * hold; }
        }
        else if (c.trick === "spin") { const f = clamp(age / SPIN_TICKS, 0, 1); rig.mix("spin", ease(0, 5, age)); yaw = -c.trickSide * Math.PI * 2 * (f * f * (3 - 2 * f)); twist = 0; if (!reducedMotion) roll += 0.2 * c.trickSide * Math.sin(f * Math.PI); }
        boardPitch = clamp(c.vy * 0.055, -0.3, 0.42) + (c.airTicks < 9 && !c.ramp ? 0.24 * Math.sin((c.airTicks / 9) * Math.PI) : 0);
        pitch *= 0.5;
        settle.rate = 20;
      } else {
        const lip = rampHeight(track, s.d + 0.3, s.x) - rampHeight(track, s.d - 0.3, s.x);
        if (lip > 0) pitch += Math.atan(lip / 0.6);
      }
      const hurt = now - c.hitAt;
      if (hurt >= 0 && hurt < 46) { rig.mix("tumble", ease(46, 12, hurt)); if (!reducedMotion) { roll += Math.sin(hurt * 0.5) * 0.2 * (1 - hurt / 46); yaw += Math.sin(hurt * 0.36) * 0.25 * (1 - hurt / 46); } }
      if (c.finishAt) {
        // A raised fist, then both arms in a wide V, and back again in time with the crowd.
        const since = now - c.finishAt, w = ease(6, 34, since), beat = reducedMotion ? 0.999 : 0.5 - 0.5 * Math.cos(Math.max(0, since - 32) / 60 * 2.9);
        rig.mix("cheer", w);
        rig.mix("victory", w * ease(0.25, 0.75, beat));
        if (!reducedMotion && since > 34) { rise = Math.abs(Math.sin(since / 60 * 4.2)) * 0.035; twist += Math.sin(since / 60 * 2.1) * 0.08; }
        settle.rate = 9;
      }
    }
    const g = rig.group, lift = trying ? 0 : s.air;
    g.position.set(s.px, s.y + lift + rise, s.pz);
    g.rotation.set(pitch, -s.yaw + yaw, roll, "YXZ");
    settle.roll = mode === "play" || mode === "ready" ? (Math.max(0, s.d - (s.rolled ?? s.d)) / 0.05) * (1 - s.slide * 0.7) : 0;
    s.rolled = s.d;
    settle.steer = lean;
    settle.boardPitch = boardPitch;
    settle.boardRoll = lean * 0.1 * (1 - s.slide);
    // Hair and strings stream with speed, more with the Tailwind, and lift off on the way down.
    settle.gust = trying ? 0.22 : 0.2 + clamp(s.v / 29, 0, 1) * 0.95 + clamp(c.wind * 2, 0, 1) * 0.4 + (c.air > 0 ? 0.15 : 0);
    settle.lift = !trying && c.air > 0 ? clamp(0.25 - c.vy * 0.09, 0, 0.8) : 0;
    settle.twist = twist;
    settle.drag.set(Math.sin(yaw) * 0.9, 0, Math.cos(yaw));
    rig.settle(s.ready ? dt : 0, settle);
    s.ready = true;
  }

  // ---- Water and sparks ---------------------------------------------------
  let owed = 0;
  function splash(dt) {
    owed = Math.min(owed + dt * 60, 3);
    while (owed >= 1) {
      owed--;
      for (let slot = 0; slot < riders.length; slot++) {
        const c = riders[slot], s = state[slot], r = spray.rnd;
        if (c.air > 0 || s.v < 3) continue;
        const fx = Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx, wet = s.water, v = s.v, out = -c.side;
        if (s.slide > 0.35) {
          const k = s.slide * Math.min(1, v / 18), heat = clamp((c.charge - 0.35) / 0.5, 0, 1);
          // A charged slide throws gold off the back wheels, over water as well. At full charge it bursts.
          if (r() < heat) for (let i = 0; i < (heat >= 1 ? 3 : 1); i++) spray.add(SPARK, s.px + fx * (r() - 0.5) * 0.7, s.y + 0.06, s.pz + fz * (r() - 0.5) * 0.7, rx * out * (1.4 + r() * 4) + fx * v * (0.25 + r() * 0.45), 1.2 + r() * 3.2 * heat, rz * out * (1.4 + r() * 4) + fz * v * (0.25 + r() * 0.45), 0.013 + r() * 0.011, 0.3 + r() * 0.3, s.y + 0.01);
          if (heat >= 1 && r() < 0.55) spray.add(STAR, s.px + rx * out * (0.2 + r() * 0.5), s.y + 0.1 + r() * 0.3, s.pz + rz * out * (0.2 + r() * 0.5), rx * out * r() * 2.4 + fx * v * 0.55, 0.8 + r() * 1.6, rz * out * r() * 2.4 + fz * v * 0.55, 0.08 + r() * 0.1, 0.26 + r() * 0.2, s.y);
          if (wet > 0.05) {
            // A fan of water thrown off the outside of the slide.
            for (let i = 0; i < (high ? 3 : 2); i++) { const a = r(), throwOut = (1.5 + r() * 3.4) * k, u = (r() - 0.5) * 0.7; spray.add(MIST, s.px + rx * (out * 0.25) + fx * u, s.y + 0.04, s.pz + rz * (out * 0.25) + fz * u, rx * out * throwOut + fx * v * (0.5 + a * 0.35), 0.8 + r() * 1.7 * k, rz * out * throwOut + fz * v * (0.5 + a * 0.35), 0.1 + r() * 0.12, 0.28 + r() * 0.24, s.y); }
            for (let i = 0; i < (high ? 4 : 2); i++) { const throwOut = (1.5 + r() * 5.4) * k; spray.add(DROP, s.px + rx * out * 0.3, s.y + 0.06, s.pz + rz * out * 0.3, rx * out * throwOut + fx * v * (0.5 + r() * 0.45), 1.3 + r() * 3 * k, rz * out * throwOut + fz * v * (0.5 + r() * 0.45), 0.007 + r() * 0.012, 0.6, s.y); }
          } else {
            for (let i = 0; i < 2; i++) spray.add(SPARK, s.px + fx * (r() - 0.5) * 0.7, s.y + 0.03, s.pz + fz * (r() - 0.5) * 0.7, rx * out * (1 + r() * 3) + fx * v * (0.3 + r() * 0.4), 0.5 + r() * 2.1, rz * out * (1 + r() * 3) + fz * v * (0.3 + r() * 0.4), 0.011 + r() * 0.009, 0.22 + r() * 0.24, s.y + 0.01);
            if (r() < 0.6) spray.add(DUST, s.px + fx * (r() - 0.5) * 0.6, s.y + 0.08, s.pz + fz * (r() - 0.5) * 0.6, rx * out * r() * 1.6 + fx * v * 0.35, 0.4 + r() * 0.5, rz * out * r() * 1.6 + fz * v * 0.35, 0.13 + r() * 0.14, 0.45 + r() * 0.3, s.y);
          }
        } else if (wet > 0.05) {
          // Two small bow waves from the wheels.
          for (let q = -1; q < 2; q += 2) if (r() < 0.25 + Math.abs(s.lean) * 0.5 + v * 0.016) {
            const o = q * (1 + r() * 1.3 + (q * s.lean < 0 ? Math.abs(s.lean) * 2.4 : 0));
            const sheet = r() < 0.6;
            spray.add(sheet ? MIST : DROP, s.px + rx * q * 0.14 - fx * 0.3, s.y + 0.03, s.pz + rz * q * 0.14 - fz * 0.3, rx * o + fx * v * 0.3, 0.6 + r() * 1.3, rz * o + fz * v * 0.3, sheet ? 0.06 + r() * 0.06 : 0.011 + r() * 0.012, 0.24 + r() * 0.2, s.y);
          }
        }
        // Letting go of a good one cracks a ring of sparks open behind the board.
        if (!c.sliding && s.wind <= 0 && c.wind > 0.6) for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283, q = 2.2 + r() * 2.4; spray.add(i % 3 ? SPARK : STAR, s.px, s.y + 0.1, s.pz, rx * Math.cos(a) * q + fx * v * 0.72, 1.1 + Math.sin(a) * 1.2 + r() * 1.6, rz * Math.cos(a) * q + fz * v * 0.72, i % 3 ? 0.015 : 0.13 + r() * 0.08, 0.34 + r() * 0.22, s.y + 0.01); }
        s.wind = c.wind;
        s.trail = (s.trail ?? 0) + v / 60;
        if (wet > 0.05 && s.trail > 0.62) { s.trail = 0; road.drop(s.px - fx * 0.3, s.pz - fz * 0.3, 0.3 + s.slide * 0.45 + Math.abs(s.lean) * 0.12); }
        if (c.landAt === race.tick) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; spray.add(wet > 0.05 ? (i % 2 ? DROP : MIST) : DUST, s.px, s.y + 0.04, s.pz, Math.cos(a) * 2.1 + fx * v * 0.5, wet > 0.05 ? 1.6 + r() : 0.35, Math.sin(a) * 2.1 + fz * v * 0.5, wet > 0.05 && i % 2 ? 0.024 : 0.13, 0.4, s.y); }
      }
      // Paper over the finish line, and a few warm sparks from the lanterns above it.
      for (let i = 0; i < shown.length; i++) {
        const slot = shown[i], c = riders[slot], since = race.tick - c.finishAt, s = state[slot], r = spray.rnd;
        if (!c.finishAt || since > 210 || r() > (reducedMotion ? 0.12 : 0.6)) continue;
        const o = (r() - 0.5) * 7, l = 0.5 + r() * 7;
        spray.add(r() < 0.12 ? STAR : PAPER, s.px + s.cos * o + s.sin * -l, s.y + 2.6 + r() * 1.6, s.pz + s.sin * o + s.cos * l, (r() - 0.5) * 1.6, 0.6 + r() * 1.2, (r() - 0.5) * 1.6, 0.05 + r() * 0.035, 2.2 + r() * 1.2, s.y);
      }
      // Oncoming traffic pushes mist out of the puddles too.
      const t = race.tick - LIGHTS;
      for (let i = 0; i < track.vans.length; i++) {
        const van = track.vans[i], d = vanAt(van, t), r = spray.rnd;
        let close = false;
        for (let j = 0; j < shown.length; j++) { const gap = d - state[shown[j]].d; if (gap < 46 && gap > -7) close = true; }
        if (!close || road.depth(d, van.x) <= 0) continue;
        track.sample(d, van.x, at);
        for (let q = -1; q < 2; q += 2) if (r() < 0.75) { const sheet = r() < 0.66; spray.add(sheet ? MIST : DROP, at.x + at.cos * q * 0.7 - at.sin * 1.1, at.y + 0.06, at.z + at.sin * q * 0.7 + at.cos * 1.1, at.cos * q * (1.5 + r() * 2.4) - at.sin * van.speed * 0.4, 0.8 + r() * 1.9, at.sin * q * (1.5 + r() * 2.4) + at.cos * van.speed * 0.4, sheet ? 0.13 + r() * 0.18 : 0.014 + r() * 0.022, 0.38 + r() * 0.26, at.y); }
      }
    }
    spray.step(dt);
    road.step(dt);
  }

  function remember() {
    for (let i = 0; i < riders.length; i++) { const c = riders[i], l = last[i]; l.d = c.d; l.x = c.x; l.v = c.v; l.air = c.air > 0 ? c.air : rampHeight(track, c.d, c.x); l.lean = c.lean; l.slide = c.slide; }
  }
  function blend(alpha) {
    for (let i = 0; i < riders.length; i++) {
      const c = riders[i], l = last[i], s = state[i];
      s.d = mix(l.d, c.d, alpha); s.x = mix(l.x, c.x, alpha); s.v = mix(l.v, c.v, alpha); s.lean = mix(l.lean, c.lean, alpha); s.slide = mix(l.slide, c.slide, alpha);
      s.air = mix(l.air, c.air > 0 ? c.air : rampHeight(track, c.d, c.x), alpha);
      track.sample(s.d, s.x, at);
      s.px = at.x; s.y = at.y; s.pz = at.z; s.yaw = at.yaw; s.cos = at.cos; s.sin = at.sin; s.grade = at.grade;
      s.water = road.depth(s.d, s.x);
    }
  }
  function shade(slot, now) {
    const t = now - LIGHTS, b = road.blobs, own = state[slot].d;
    for (let i = 0; i < 3; i++) { const s = state[i]; press[i] = s ? Math.max(0, 0.95 - s.air * 0.55) : 0; if (s) b[i].set(s.px, s.pz, 0.62 + s.air * 0.35, press[i]); else b[i].w = 0; }
    near.fill(-1);
    for (let i = 0, n = 0; i < track.vans.length && n < 3; i++) { const d = vanAt(track.vans[i], t); if (d > own - 8 && d < own + 75) near[n++] = i; }
    for (let j = 0; j < 3; j++) {
      if (near[j] < 0) { b[3 + j].w = 0; road.beams[j].set(0, 0, 0, 0); continue; }
      const van = track.vans[near[j]];
      track.sample(vanAt(van, t), van.x, at);
      b[3 + j].set(at.x, at.z, 1.75, 0.95);
      road.beams[j].set(at.x - at.sin * 1.7, at.z + at.cos * 1.7, -at.sin, at.cos);
    }
  }

  function render(dt, phase = "play", alpha = 1) {
    ran = typeof performance === "undefined" ? 0 : performance.now();
    const changed = phase !== mode;
    mode = phase;
    if (phase === "play" || phase === "ready" || seat != null) time += dt;
    const k = phase === "play" ? alpha : 1, now = race.tick + k - 1;
    blend(k);
    // An outfit sent by the other player arrives during the countdown.
    for (let i = 0; i < riders.length; i++) { const c = riders[i]; if (c.look && !local.includes(i) && c.look !== wear[i]) dress(i, c.look); }
    for (let i = 0; i < riders.length; i++) pose(i, dt, now);
    let from = Infinity, to = -Infinity;
    for (let i = 0; i < shown.length; i++) { const d = state[shown[i]].d; from = Math.min(from, d); to = Math.max(to, d); }
    world.update(time, now - LIGHTS, from, to, race.knocked);
    shade(race.focus, now);
    if (phase === "play") splash(dt); else if (phase === "ready") { spray.step(dt); road.step(dt); }
    if (seat == null) for (let i = 0; i < shown.length; i++) chase(views[shown[i]], shown[i], dt, changed || dt <= 0);
    if (seat != null) dressing(views[split ? 0 : race.focus], state[seat], dt);
    if (!draw) pass(race.focus, views[race.focus]);
    if (phase === "play") hud?.frame(state);
    audio.frame(phase === "play" && !race.ended, riders, race.focus, race.tick, state[race.focus].water, state[1].water);
  }

  // ---- Wardrobe -----------------------------------------------------------
  if (canvas && local.length) studio = createStudio({
    canvas, closet, seats: local.map(slot => ({ slot, character: riders[slot].character })),
    spin: by => { orbitGo = false; orbit -= by; },
    onLook: (slot, look) => { if (local.includes(slot)) dress(slot, look); },
    onOpen(slot) {
      const opening = seat == null && slot != null;
      seat = slot;
      if (opening) { orbit = TURN; turning = 0; orbitGo = true; }
      for (const s of state) s.ready = false; // change pose at once, without a slow blend
      draw?.setSplit(split && seat == null, split ? 0 : race.focus);
      cancelAnimationFrame(loop);
      const beat = (then = 0) => now => {
        if (seat == null) return;
        // The shell only draws the start screen and the race. Keep the mirror live in Pause.
        if (now - ran > 90 || mode !== "ready") { render(then ? Math.min(0.06, (now - then) / 1000) : 0, mode, 1); stage.draw(); }
        loop = requestAnimationFrame(beat(now));
      };
      if (seat != null) loop = requestAnimationFrame(beat());
      else if (mode !== "play") { render(0, mode, 1); stage?.draw?.(); }
    },
  });

  function reset() {
    race.reset();
    sent[0] = sent[1] = 0;
    spelled[0] = spelled[1] = null;
    for (const w of was) w.action = w.alt = false;
    letGo();
    world.restand();
    spray.clear();
    hud?.reset();
    owed = 0;
    time = mode === "ready" ? time : 0;
    for (const s of state) { s.ready = false; s.rolled = undefined; s.tuck = 0; s.trail = 0; s.wind = 0; }
    for (const l of lens) l.ready = false;
    remember();
  }
  reset();
  return {
    reset, render, mapInput,
    update(dt, a, b) { remember(); race.update(dt, a, b); },
    status: race.status, inspect: race.inspect, botPolicy: race.botPolicy,
    dispose() {
      cancelAnimationFrame?.(loop);
      page?.removeEventListener("keydown", hit, true);
      page?.removeEventListener("keyup", lift, true);
      page?.removeEventListener("blur", letGo);
      studio?.dispose(); hud?.dispose(); audio.dispose();
      for (const rig of rigs) { scene.remove(rig.group); rig.dispose(); }
      for (const e of [spray, drift, wind, rush]) { scene.remove(e.mesh); e.dispose(); }
      world.dispose();
      for (const v of views) v.layers.disable(1);
      Object.assign(camera, keep);
      camera.up.set(0, 1, 0);
      camera.updateProjectionMatrix();
    },
  };
}
