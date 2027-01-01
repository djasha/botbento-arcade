import * as T from "three";
import { createSplitScreen } from "../../split-screen.js";
import { createContactShadow } from "../../pbr-craft.js";
import { meta } from "./meta.js";
import { GRID, LIGHTS, createRace } from "./sim.js";
import { delta, KICKER } from "./circuit.js";
import { motorSound } from "./motor.js";
import { buildRoom } from "./room.js";
import { buildRoad } from "./road.js";
import { createToy, poseToy } from "./toys.js";
import { instruments } from "./instruments.js";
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
    car.traverse((o) => {
      if (o.isMesh && (!high || o.material.transparent)) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    const shadow = createContactShadow({
      width: 1.41,
      length: 2.33,
      soft: 0.49,
      strength: 0.47,
      lift: 0.035,
      color: 0x241322,
      feet: [
        [-0.54, -0.7, 0.12, 0.17],
        [0.54, -0.7, 0.12, 0.17],
        [-0.54, 0.7, 0.12, 0.17],
        [0.54, 0.7, 0.12, 0.17],
      ],
    });
    scene.add(car, shadow);
    return { car, shadow };
  });
}

function trail(scene, enabled) {
  if (!enabled) return { step() {}, reset() {} };
  const geometry = new T.BufferGeometry(),
    max = 260;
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
      if (c.finishAt || c.air > 0.15 || (c.boost <= 0 && !c.drift && !c.stun)) continue;
      const mesh = models[c.slot].car;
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
        o.color.set(c.stun ? "#ff3f35" : c.drift >= 0.75 ? "#ffce32" : c.drift ? "#37fcf6" : "#fa9852");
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
    xyz.needsUpdate = rgb.needsUpdate = true;
  }
  reset();
  return { reset, step };
}

function chase(view, track, c, ready, dt, time, reduced, initial, pedals = false) {
  const narrow = T.MathUtils.clamp((1.28 - view.aspect) * 0.88, 0, 0.92);
  const speed = reduced || ready ? 0 : T.MathUtils.clamp((c.speed - 19) / 10, 0, 1);
  const behind = (ready ? 5.1 : 5.46) + narrow * 2.2 + speed * 0.28;
  const offset = c.x * (ready ? 0.93 : 0.89);
  const back = track.sample(c.d - behind, offset);
  const under = track.sample(c.d, offset);
  const portrait = ready ? narrow / 0.92 : 0;
  const point = track.sample(c.d + (ready ? 6.5 : 6.25), offset * 0.75 + portrait * 4.44);
  const side = ready && !reduced ? 0.64 * Math.cos(time * 0.28) : 0;
  const height = (ready ? 2.15 : 2.58) + narrow * 0.73 + speed * 0.22;
  // A crest may rise between the car and the camera. Lift above its profile
  // without pitching all the way down on the landing side.
  const floor = Math.max(under.y - 0.14, back.y, track.sample(c.d - behind * 0.47).y);
  const to = new T.Vector3(back.x - back.dz * side, floor + height + c.air * 0.34, back.z + back.dx * side);
  const fov = (ready ? 49 : 55) + narrow * 13 + speed * 5.8;
  const k = initial || dt <= 0 ? 1 : 1 - Math.exp(-dt * 12.7);
  view.position.lerp(to, k);
  view.fov = mix(view.fov, fov, initial ? 1 : k * 0.72);
  view.near = 0.066;
  view.far = 290;
  view.updateProjectionMatrix();
  view.lookAt(point.x, mix(under.y, point.y, 0.48) + 0.59 + c.air * 0.36 - portrait * 0.56, point.z);
  if (!ready) {
    // Limit turn anticipation in screen space. A hairpin can otherwise
    // swing the driver's own car beyond the edge of a phone or split view.
    const car = track.sample(c.d, c.x, c.air + 0.48);
    const local = new T.Vector3(car.x, car.y, car.z)
      .sub(view.position)
      .applyQuaternion(view.quaternion.clone().invert());
    const slope = Math.tan((view.fov * Math.PI) / 360);
    const yaw = Math.atan2(local.x, -local.z);
    const allowed = Math.atan(slope * view.aspect * 0.145);
    view.rotateY(-yaw + allowed * Math.tanh(yaw / allowed));
    const pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
    // The second viewport shares its lower edge with the on-screen pedals.
    const targetPitch = pedals
      ? Math.atan(0.03 * slope)
      : T.MathUtils.clamp(pitch, -Math.atan(0.42 * slope), -Math.atan(0.13 * slope));
    view.rotateX(pitch - targetPitch);
    if (!reduced) view.rotateZ(-0.016 * c.steer - 0.026 * under.bend);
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
  const high = quality === "high";
  const room = buildRoom(scene, track, renderer, high, reducedMotion);
  const road = buildRoad(scene, track, high);
  const fleetModels = fleet(scene, options, high);
  const particles = trail(scene, !reducedMotion);
  const hud = instruments(renderer, race, options);
  const motor = motorSound(options, split);
  const views = [camera, camera.clone()];
  const state = race.cars.map(() => ({ d: 0, x: 0, air: 0, speed: 0, steer: 0 }));
  const last = state.map((c) => ({ ...c }));
  const oldCamera = { fov: camera.fov, near: camera.near, far: camera.far };
  let time = 0,
    mode = "ready",
    first = true;
  function beforePass(slot) {
    const own = state[slot];
    room.follow(track.sample(own.d + 7));
    road(time, race.tick - LIGHTS, own.d);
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
  }
  if (setDraw && renderer) {
    const draw = createSplitScreen({
      renderer,
      scene,
      camera1: views[0],
      camera2: views[1],
      dividerColor: "#172539",
      dividerPx: 3,
      onBeforePass: beforePass,
      postPass: (slot, view) => {
        if (mode === "play") hud.panel(slot, view, fleetModels[1 - slot].car);
      },
    });
    draw.setSplit(split, race.focus);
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
    remember();
    time = 0;
    first = true;
    particles.reset();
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
      uniforms.uBody.value.w = 0.49 / (1 + s.air * 0.93);
      uniforms.uGrip.value = 0.52 * Math.max(0, 1 - s.air * 4);
      uniforms.uBody.value.z = 0.43 + 0.32 * s.air;
      shadow.scale.setScalar(1 + s.air * 0.19);
      car.position.set(p.x, p.y + s.air + 0.022, p.z);
      const slip = c.drift * 0.27 + c.steer * 0.125;
      const wiggle = reducedMotion ? 0 : c.stun * Math.sin(t * 0.51);
      const rampPitch = ride ? Math.atan(KICKER.height / KICKER.run) : 0;
      car.rotation.set(
        pitch + rampPitch + (s.air > 0 ? c.vy * 0.019 : 0),
        p.yaw -
          Math.atan2(c.vx, Math.max(14, c.speed)) * 0.57 -
          (c.drift > 0 ? Math.sign(p.bend) * slip : c.steer * 0.032) +
          wiggle,
        0.029 * c.steer + wiggle * 0.16,
        "YXZ",
      );
      poseToy(car, {
        roll: s.d / 0.238,
        steer: s.steer * 0.39,
        brake: c.brake ? 1 : 0,
        boost: c.boost > 0 ? 1 : 0,
        time,
      });
    }
    const focus = state[race.focus];
    room.animate(time, t, track.sample(focus.d + 7));
    if (!setDraw || !renderer) beforePass(race.focus);
    motor.frame(phase === "play" && !race.ended, race.cars, race.focus, t);
    if (!ready && t >= 0) particles.step(dt, race.cars, fleetModels, t);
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
        split && slot === 1 && options.isTouch,
      );
    first = false;
  }
  function dispose() {
    motor.dispose();
    room.dispose();
    hud.dispose();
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
