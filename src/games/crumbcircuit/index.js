import * as T from "three";
import { createSplitScreen } from "../../split-screen.js";
import { createContactShadow } from "../../pbr-craft.js";
import { meta } from "./meta.js";
import { GRID, LIGHTS, ROLL_TICKS, createRace } from "./sim.js";
import { delta, KICKER } from "./circuit.js";
import { wake } from "./wake.js";
import { motorSound } from "./motor.js";
import { buildRoom } from "./room.js";
import { buildRoad } from "./road.js";
import { createToy, poseToy } from "./toys.js";
import { instruments } from "./instruments.js";
import { paddock } from "./paddock.js";
import { miniatureLens } from "./lens.js";
import { makePodium, posePodium } from "./podium.js";
import { softwareRenderer } from "../../display.js";
import { comfort, pictureTier, tire } from "./power.js";
import { playedWith } from "./toybox.js";
import { hazeTexture } from "./surfaces.js";

export function createAsset(accent = meta.accent) {
  return createToy(accent, "zip");
}

const mix = (a, b, t) => a + (b - a) * t;
const getModel = (key, n) => meta.coop.characters.find((item) => item.id === key) ?? meta.coop.characters[n];
function fleet(scene, options, high) {
  const pilot = getModel(options.character, 0),
    partner = getModel(options.partner, 1);
  const variants = [pilot.id, partner.id, "pop", "bolt", "jet", "zip"];
  const colors = [
    options.accent && (options.accent !== meta.accent || pilot.id === "zip") ? options.accent : pilot.accent,
    partner.accent,
    "#f8bc37",
    "#3da977",
    "#ae72f1",
    "#ed5c99",
  ];
  if (colors[0] === colors[1]) colors[1] = colors[0] === "#23c1cb" ? "#f38c33" : "#23c1cb";
  // Keep the bots visually distinct from either chosen paint, including
  // a room with both players in the same model.
  for (let i = 2; i < GRID; i++) {
    if (variants.slice(0, 2).some((id, j) => id === variants[i] && colors[j] === getModel(id, 0).accent))
      colors[i] = ["#436bea", "#75b639", "#a43e63", "#4f62c5"][i - 2];
  }
  return Array.from({ length: GRID }, (_, slot) => {
    const car = createToy(colors[slot], variants[slot]);
    // Exaggerate the vinyl bobbleheads at racing scale. Keep the collector's
    // model true to its die-cast proportions in the 3D viewer.
    const helmet = car.getObjectByName("toy-driver");
    helmet.scale.setScalar(variants[slot] === "bolt" ? 1.24 : 1.47);
    car.traverse((o) => {
      if (o.isMesh && !o.material.transparent) o.renderOrder = -1;
      if (o.isMesh && (!high || o.material.transparent)) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    if (high) playedWith(car, high > 1);
    // A soft pool under the floor pan and a tight, dark print at each tyre.
    const shadow = createContactShadow({
      width: 1.5,
      length: 2.4,
      soft: 0.49,
      strength: 0.62,
      lift: 0.035,
      color: 0x1d0f1c,
      feet: [
        [-0.54, -0.7, 0.168, 0.213],
        [0.54, -0.7, 0.168, 0.213],
        [-0.54, 0.7, 0.168, 0.213],
        [0.54, 0.7, 0.168, 0.213],
      ],
    });
    scene.add(car, shadow);
    return { car, shadow, paint: colors[slot] };
  });
}

function trail(scene, enabled, rich) {
  if (!enabled) return { step() {}, reset() {} };
  const geometry = new T.BufferGeometry(),
    max = rich ? 960 : 420,
    puff = rich ? 14 : 8;
  const xyz = new T.BufferAttribute(new Float32Array(max * 3), 3);
  const rgb = new T.BufferAttribute(new Float32Array(max * 3), 3);
  xyz.setUsage(T.DynamicDrawUsage);
  rgb.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", xyz);
  geometry.setAttribute("color", rgb);
  const sparks = new T.Points(
    geometry,
    new T.PointsMaterial({
      map: hazeTexture(),
      color: 0xffffff,
      size: 0.31,
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sparks.name = "Tyre sparks";
  sparks.frustumCulled = false;
  scene.add(sparks);
  const data = Array.from({ length: max }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    color: new T.Color(),
    life: 0,
  }));
  let at = 0;
  function reset() {
    data.forEach((o) => {
      o.life = 0;
    });
    geometry.setDrawRange(0, 0);
  }
  function step(dt, cars, models, tick) {
    if (dt <= 0) return;
    const scatter = (n) => Math.sin((n * 42.31 + tick * 0.19) * 57.23);
    for (const c of cars) {
      if (c.finishAt) continue;
      const mesh = models[c.slot].car;
      if (c.glowUntil > tick + LIGHTS + 14 || (c.landedAt && tick + LIGHTS - c.landedAt < 3)) {
        const landing = c.landedAt && tick + LIGHTS - c.landedAt < 3;
        for (let j = 0; j < puff; j++) {
          const i = at++ % max,
            o = data[i];
          const a = (j * Math.PI * 2) / puff + tick * 0.19;
          o.p
            .set(Math.cos(a) * 0.74, landing ? 0.14 : 0.47, Math.sin(a) * 0.87)
            .applyQuaternion(mesh.quaternion)
            .add(mesh.position);
          o.v
            .set(Math.cos(a) * 5.5, landing ? 0.82 : 3 + scatter(i) * 2, Math.sin(a) * 5.5)
            .applyQuaternion(mesh.quaternion);
          o.color.set(j % 3 ? "#ffbb26" : "#fff7b2").multiplyScalar(2.1);
          o.life = 0.16 + 0.18 * Math.abs(scatter(j + tick));
        }
      }
      if ((c.air > 0.15 && !c.rollAt) || (c.boost <= 0 && !c.drift && !c.stun && !c.rollAt)) continue;
      for (const s of [-1, 1]) {
        const i = at++ % max,
          o = data[i];
        o.p
          .set(0.52 * s, 0.16, 1.04)
          .applyQuaternion(mesh.quaternion)
          .add(mesh.position);
        o.v
          .set(scatter(i) * 1.6, 0.6 + Math.abs(scatter(i + 2)) * 2, 2.4 + scatter(i + 4))
          .applyQuaternion(mesh.quaternion);
        o.color
          .set(c.stun ? "#ff3f35" : c.drift >= 0.75 ? "#ffce32" : c.drift || c.rollAt ? "#37fcf6" : "#fa9852")
          .multiplyScalar(c.drift >= 0.75 ? 2.55 : 1.13);
        o.life = 0.16 + 0.18 * Math.abs(scatter(i + 8));
      }
    }
    let count = 0;
    for (const o of data) {
      if (o.life <= 0) continue;
      o.life -= dt;
      o.p.addScaledVector(o.v, dt);
      o.v.y -= dt * 5;
      const k = Math.max(0, o.life) * 6;
      xyz.setXYZ(count, o.p.x, o.p.y, o.p.z);
      rgb.setXYZ(count, k * o.color.r, k * o.color.g, k * o.color.b);
      count++;
    }
    geometry.setDrawRange(0, count);
    if (count) {
      xyz.addUpdateRange(0, count * 3);
      rgb.addUpdateRange(0, count * 3);
      xyz.needsUpdate = rgb.needsUpdate = true;
    }
  }
  reset();
  return { reset, step };
}

// Position the lens relative to the moving chassis, rather than smoothing
// absolute world coordinates (which makes the car shrink at high speed).
function chase(view, track, c, ready, dt, time, reduced, initial, pedals = false) {
  const narrow = T.MathUtils.clamp((1.38 - view.aspect) * 0.85, 0, 1);
  const pace = ready ? 0 : T.MathUtils.clamp(c.speed / 24, 0, 1);
  const burst = reduced || ready ? 0 : T.MathUtils.clamp((c.speed - 21) / 8, 0, 1);
  const k = initial || dt <= 0 ? 1 : 1 - Math.exp(-dt * 10);
  const behind = (ready ? 4.94 : 4.67) + 2.27 * narrow + 0.29 * burst;
  const offset = c.x * (ready ? 1 : 0.9);
  const back = track.sample(c.d - behind, offset);
  const under = track.sample(c.d, offset);
  const side = ready ? -1.87 + (reduced ? 0 : 0.47 * Math.sin(time * 0.36)) : -0.26 * c.steer;
  const regain = track.sample(c.d + 6, offset * 0.72);
  const height =
    (ready ? 1.94 : 2.08 + 0.39 * pace) +
    narrow * 0.81 +
    Math.min(0.38, Math.abs(under.bend) * 0.33) +
    (pedals ? 0.42 : 0);
  const floor = Math.max(under.y - 0.14, back.y, track.sample(c.d - behind * 0.47).y);
  const y = floor + height + c.air * 0.36;
  const pos = view.position;
  const fx = back.x - back.dz * side,
    fz = back.z + back.dx * side;
  const lag = initial || dt <= 0 ? 1 : 1 - Math.exp(-dt * 25);
  pos.set(mix(pos.x, fx, lag), mix(pos.y, y, k), mix(pos.z, fz, lag));
  const fov = (ready ? 45.5 : 46.5 + pace * 3.1) + narrow * 12 + burst * 6.2;
  view.fov = mix(view.fov, fov, initial ? 1 : k * 0.73);
  view.near = 0.086;
  view.far = 235;
  view.updateProjectionMatrix();
  const off = ready ? (view.aspect > 0.94 ? -1.72 : 3.68 * narrow) : 0;
  view.lookAt(
    regain.x - regain.dz * off,
    mix(under.y, regain.y, 0.58) + 0.58 + c.air * 0.29,
    regain.z + regain.dx * off,
  );
  if (ready && view.aspect > 0.62) {
    const center = track.sample(c.d, c.x, 0.69);
    const local = new T.Vector3(center.x, center.y, center.z)
      .sub(pos)
      .applyQuaternion(view.quaternion.clone().invert());
    const slope = Math.tan((view.fov * Math.PI) / 360);
    view.rotateY(
      -Math.atan2(local.x, -local.z) + Math.atan((view.aspect < 0.94 ? 0.409 : 0.139) * slope * view.aspect),
    );
    const pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
    view.rotateX(pitch + Math.atan((view.aspect < 0.94 ? 0.061 : 0.196) * slope));
  }
  if (!ready) {
    // Limit turn anticipation through hairpins in each player's viewport.
    const car = track.sample(c.d, c.x, c.air + 0.48);
    const local = new T.Vector3(car.x, car.y, car.z)
      .sub(pos)
      .applyQuaternion(view.quaternion.clone().invert());
    const slope = Math.tan((view.fov * Math.PI) / 360);
    const yaw = Math.atan2(local.x, -local.z);
    const allowed = Math.atan(slope * view.aspect * 0.175);
    view.rotateY(-yaw + allowed * Math.tanh(yaw / allowed));
    const pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
    const anchor =
      (typeof pedals === "number" ? pedals : -0.47) + Math.min(0.225, c.air * 0.135) + 0.082 * narrow;
    const targetPitch = Math.atan(anchor * slope);
    view.rotateX(pitch - targetPitch);
    if (!reduced) view.rotateZ(-0.021 * c.steer - 0.033 * under.bend);
  }
}

export function createGame({
  scene,
  camera,
  renderer,
  stage,
  setDraw = stage?.setDraw,
  options = {},
  seed,
  quality = "high",
  reducedMotion = false,
  sound = () => {},
  finish = () => {},
}) {
  const race = createRace({ options, seed, finish, sound }),
    track = race.track;
  const split = options.coopMode === "local2p" || options.mode === "botvbot";
  // 0 keeps old machines smooth, 1 is the standard picture, 2 uses a strong graphics card.
  const high = pictureTier(quality, renderer);
  const room = buildRoom(scene, track, renderer, high, reducedMotion);
  const road = buildRoad(scene, track, high);
  const fleetModels = fleet(scene, options, high);
  const particles = trail(scene, !reducedMotion, high > 1);
  const rubber = wake(scene, fleetModels, reducedMotion);
  const shell = paddock(renderer?.domElement, race, split, options.difficulty);
  const hud = instruments(renderer, race, { ...options, reducedMotion, paint: fleetModels.map((m) => m.paint) });
  const lens =
    setDraw && !softwareRenderer(renderer)
      ? miniatureLens(renderer, high, track.id === "moon", reducedMotion)
      : null;
  const motor = motorSound(options, split, room.sound);
  const views = [camera, camera.clone()];
  const state = race.cars.map(() => ({ d: 0, x: 0, air: 0, speed: 0, steer: 0 }));
  const last = state.map((c) => ({ ...c }));
  const oldCamera = { fov: camera.fov, near: camera.near, far: camera.far };
  let time = 0,
    mode = "ready",
    first = true;
  // Include the hidden podium in the grid's shader warm-up. Crossing the
  // finish line should only reposition the cars and frame their photograph.
  const podium = setDraw && renderer ? makePodium(scene, track, race.two, high) : null;
  let draw,
    warmed = false;
  function beforePass(slot, view) {
    if (mode === "ended" && podium && view && race.ended) {
      room.follow(track.sample(-4));
      road(time, race.tick - LIGHTS, -4, race.knocks);
      posePodium(podium, fleetModels, view, race.two, renderer.domElement);
      lens?.open(view, { stun: 0, glowUntil: 0 }, true, race.tick);
      return;
    }
    const own = state[slot];
    room.follow(track.sample(own.d + 7));
    road(time, race.tick - LIGHTS, own.d, race.knocks, view);
    for (let i = 0; i < GRID; i++) {
      const gap = delta(own.d - state[i].d, track.length);
      // Clear a line from the chase lens to the bonnet even if another
      // driver lands directly behind us or has parked on the finish line.
      const behind = gap > 1.38 && gap < 12;
      const hidden =
        i !== slot &&
        (race.cars[i].finishAt > 0 || (behind && (gap > 3.1 || Math.abs(own.x - state[i].x) < 1.76)));
      const { car, shadow } = fleetModels[i];
      car.visible = shadow.visible = !hidden;
    }
    if (!view) return;
    // Prepare the screens on the canvas, then the whole grid (including
    // hidden boost jets, crossings and the paw warning) on the actual HDR
    // target. First use should never compile programs at racing speed.
    if (!warmed) hud.prepare?.();
    if (mode === "play") hud.panel(slot, view, fleetModels[1 - slot].car);
    const tall = lens?.open(view, race.cars[slot], mode === "ready", race.tick);
    room.see?.(view, tall ?? renderer.domElement.height);
    if (!warmed && renderer?.compile) {
      renderer.compile(scene, view);
      // Three links hidden effects now but waits for their first draw to
      // query uniforms and attributes. Resolve those while the grid loads.
      for (const program of renderer.info?.programs ?? []) program.getUniforms?.();
      warmed = true;
    }
  }
  if (setDraw && renderer) {
    draw = createSplitScreen({
      renderer,
      scene,
      camera1: views[0],
      camera2: views[1],
      dividerColor: "#172539",
      dividerPx: 3,
      onBeforePass: beforePass,
      postPass: () => {
        lens?.close();
        if (mode === "play") hud.draw();
      },
    });
    draw.setSplit(split, race.focus);
    if (lens) draw.minFrameTime = lens.minFrameTime;
    const standard = draw.pixelRatio;
    draw.pixelRatio = (scale = 1, share = 1) => {
      const canvas = renderer.domElement;
      if (high < 2) {
        // The picture now fills the old caption strip. Spread the same number
        // of pixels over it, so the extra height is free.
        const tall = canvas.clientHeight || 1,
          strip = canvas.clientWidth > 720 ? 46 : 76;
        const most = Math.min(globalThis.devicePixelRatio || 1, split && !race.ended ? 1.35 : 1.7);
        // One buffer pixel per screen pixel is the sharpest: leave that alone.
        if (high && most <= 1) return standard(scale, share);
        return Math.min(standard(scale, share), scale * share * most * Math.sqrt(Math.max(0.8, 1 - strip / tall)));
      }
      // Each step of the stage's frame-rate guard also thins the lens, the fur
      // and, last of all, the shadow map.
      const ease = comfort(scale * share),
        area = canvas.clientWidth * canvas.clientHeight || 1,
        shared = split && !race.ended;
      if (ease === 3) tire();
      lens?.ease(ease);
      room.ease(ease);
      return scale * share * Math.min(globalThis.devicePixelRatio || 1, shared ? 1.8 : 2.25, Math.sqrt((shared ? 4.4e6 : 7e6) / area));
    };
    setDraw(draw);
  }

  function remember() {
    race.cars.forEach((c, i) => {
      const s = last[i];
      s.d = c.distance;
      s.x = c.x;
      s.air = c.air || track.rampHeight(c.distance, c.x);
      s.speed = c.speed;
      s.steer = c.steer;
    });
  }
  function reset() {
    race.reset();
    if (podium) podium.visible = false;
    draw?.setSplit(split, race.focus);
    remember();
    time = 0;
    first = true;
    particles.reset();
    rubber.reset();
  }
  function update(dt, a, b) {
    remember();
    race.update(dt, a, b);
  }
  function render(dt, phase = "play", alpha = 1) {
    const ready = phase === "ready",
      t = race.tick - LIGHTS;
    const changed = phase !== mode;
    mode = phase;
    if (phase === "ended" && race.ended && draw) {
      draw.setSplit(false);
      if (changed) {
        motor.frame(false);
        particles.reset();
        rubber.reset();
      }
      return;
    }
    if (podium?.visible) {
      podium.visible = false;
      draw.setSplit(split, race.focus);
    }
    if (phase === "play") shell?.frame();
    if (ready || phase === "play") time += dt;
    const interp = ready || phase !== "play" ? 1 : alpha;
    for (let i = 0; i < GRID; i++) {
      const c = race.cars[i],
        s = state[i],
        prev = last[i],
        { car, shadow } = fleetModels[i];
      s.d = mix(prev.d, c.distance, interp);
      s.x = mix(prev.x, c.x, interp);
      const ride = c.air ? 0 : track.rampHeight(c.distance, c.x);
      s.air = mix(prev.air, c.air || ride, interp);
      s.speed = mix(prev.speed, c.speed, interp);
      s.steer = mix(prev.steer, c.steer, interp);
      const p = track.sample(s.d, s.x),
        pitch = Math.atan(p.slope);
      shadow.position.set(p.x, p.y + ride + 0.019, p.z);
      shadow.rotation.set(pitch + (ride ? Math.atan(KICKER.height / KICKER.run) : 0), p.yaw, 0, "YXZ");
      const uniforms = shadow.material.uniforms;
      uniforms.uBody.value.w = 0.66 / (1 + s.air * 1.1);
      uniforms.uGrip.value = 0.8 * Math.max(0, 1 - s.air * 4);
      uniforms.uBody.value.z = 0.43 + 0.32 * s.air;
      shadow.scale.setScalar(1 + s.air * 0.19);
      const f =
        !reducedMotion && c.rollAt
          ? T.MathUtils.clamp((race.tick - c.rollAt + interp) / ROLL_TICKS, 0, 1)
          : 0;
      const spin = f * f * (3 - 2 * f) * Math.PI * 2 * -c.rollSide;
      // The mesh origin is at the tyres. Roll about the pilot's hips and settle on the shocks.
      const dip = !reducedMotion && c.landedAt ? Math.max(0, 1 - (race.tick - c.landedAt) / 10) : 0;
      car.position.set(p.x, p.y + s.air + 0.022 + (1 - Math.cos(spin)) * 0.53, p.z);
      if (f > 0) {
        const shift = Math.sin(spin) * 0.53;
        car.position.x -= shift * p.dz;
        car.position.z += shift * p.dx;
      }
      const slip = c.drift * 0.27 + c.steer * 0.125;
      const wiggle = reducedMotion ? 0 : c.stun * Math.sin(t * 0.51);
      const rampPitch = ride ? Math.atan(KICKER.height / KICKER.run) : 0;
      car.rotation.set(
        pitch + rampPitch + (s.air > 0 ? c.vy * 0.026 : 0) - 0.104 * Math.sin(dip * 4.86) * dip,
        p.yaw -
          Math.atan2(c.vx, Math.max(14, c.speed)) * 0.57 -
          (c.drift > 0 ? Math.sign(p.bend) * slip : c.steer * 0.032) +
          wiggle,
        spin + 0.045 * c.steer + wiggle * 0.16,
        "YXZ",
      );
      poseToy(car, {
        roll: s.d / car.userData.wheelRadius,
        steer: s.steer * 0.39,
        brake: c.brake ? 1 : 0,
        boost: c.boost > 0 ? 1 : 0,
        time,
      });
    }
    const focus = state[race.focus];
    room.animate(
      time,
      t,
      track.sample(focus.d + 7),
      split ? [state[0].d, state[1].d] : [focus.d],
      fleetModels,
      race.cars,
    );
    if (!setDraw || !renderer) beforePass(race.focus);
    motor.frame(phase === "play" && !race.ended, race.cars, race.focus, t);
    if (!ready && t >= 0) {
      particles.step(dt, race.cars, fleetModels, t);
      rubber.step(race.cars, t);
    }
    for (const slot of split ? [0, 1] : [race.focus])
      chase(
        views[slot],
        track,
        state[slot],
        ready,
        dt,
        time,
        reducedMotion,
        first || changed,
        split && options.isTouch
          ? slot === 1
            ? 0.085
            : -0.305
          : options.isTouch && views[slot].aspect < 0.83
            ? -0.345
            : false,
      );
    first = false;
  }
  function dispose() {
    motor.dispose();
    room.dispose();
    shell?.dispose();
    hud.dispose();
    lens?.dispose();
    Object.assign(camera, oldCamera);
    camera.updateProjectionMatrix();
  }
  reset();
  // Apply touch assist before recording the tick, so a replay and the other
  // end of a room get exactly the same gas and brake inputs.
  function mapInput(input, device, slot = 0) {
    if (device !== "touch" || slot || input.y < 0 || race.tick < LIGHTS) return input;
    return { ...input, y: 1 };
  }
  return {
    reset,
    update,
    render,
    mapInput,
    status: race.status,
    inspect: race.inspect,
    botPolicy: race.botPolicy,
    dispose,
  };
}
