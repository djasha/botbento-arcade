import * as THREE from "three";
import { beginWorld, rimLight } from "../ionwake/surfaces.js";
import { createCoast } from "./coast.js";
import { meta } from "./meta.js";
import { buildCar, createAsset } from "./model.js";
import { Race, clamp, randomStream } from "./race.js";
import { road, offset } from "./route.js";
import { createWeather, rivalPaint } from "./weather.js";

export { createAsset };

function makeGlow() {
  const width = 48, pixels = new Uint8Array(width * width * 4);
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const r = Math.hypot(i + 0.5 - width / 2, j + 0.5 - width / 2) * 2 / width;
      const index = (j * width + i) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
      pixels[index + 3] = Math.round(255 * Math.max(0, 1 - r) ** 2.7);
    }
  }
  const texture = new THREE.DataTexture(pixels, width, width);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function drivingLights(model, texture) {
  const taillight = model.getObjectByName("Tail ribbon").material;
  const red = new THREE.SpriteMaterial({
    map: texture, color: 0xff4715, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const front = new THREE.SpriteMaterial({
    map: texture, color: new THREE.Color(0xffefcb).multiplyScalar(2.8), opacity: .72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  model.getObjectByName("Running lights").material.emissiveIntensity = 3.4;
  const blue = new THREE.SpriteMaterial({
    map: texture, color: 0x53ddff, opacity: 0.91,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const plume = new THREE.Group();
  plume.name = "Turbine flare";
  const flame = new THREE.ConeGeometry(0.085, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const torch = new THREE.MeshBasicMaterial({
    color: 0x45cbff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.84,
    depthWrite: false, side: THREE.DoubleSide,
  });
  for (const d of [-1, 1]) {
    const beam = new THREE.Sprite(front);
    beam.position.set(.77*d, .59, -2.29);
    beam.scale.set(1.3, .65, 1);
    model.add(beam);
    const lens = new THREE.Sprite(red);
    lens.name = "Rear halo";
    lens.position.set(0.735 * d, 0.705, 2.348);
    lens.scale.set(1.09, 0.51, 1);
    model.add(lens);
    const jet = new THREE.Mesh(flame, torch);
    jet.position.set(0.728 * d, 0.403, 2.34);
    const aura = new THREE.Sprite(blue);
    aura.position.set(0.728 * d, 0.412, 2.5);
    aura.scale.set(0.79, 0.93, 1);
    plume.add(jet, aura);
  }
  model.add(plume);
  return race => {
    red.opacity = race.braking ? 1 : 0.53;
    taillight.emissiveIntensity = race.braking ? 6 : 2.3;
    plume.visible = race.boosting;
    if (race.boosting) {
      for (const node of plume.children) {
        if (node.isMesh) node.scale.z = 0.73 + 0.13 * Math.sin(race.elapsed * 38);
      }
    }
  };
}

function tireSpray(texture, low) {
  const count = low ? 76 : 142;
  const random = randomStream(565);
  const geometry = new THREE.BufferGeometry();
  const coords = new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3);
  const seeds = Array.from({ length: count }, () => [random(), random(), random()]);
  geometry.setAttribute("position", coords);
  const particles = new THREE.Points(geometry, new THREE.PointsMaterial({
    map: texture, color: 0xfff4ef, transparent: true, opacity: 0.27,
    depthWrite: false, sizeAttenuation: true, size: 0.26,
  }));
  particles.name = "Wheel spray";
  particles.frustumCulled = false;
  return {
    particles,
    draw(race) {
      particles.visible = race.elapsed > 0;
      if (!particles.visible) return;
      const scale = race.speed * 0.055;
      for (let i = 0; i < count; i++) {
        const [phase, offset, arc] = seeds[i];
        const t = (phase + race.elapsed * 3.1) % 1;
        const x = 0.945 + (offset - 0.25) * t * 0.53;
        const height = 0.032 + (0.33 + 0.89 * arc) * t * (1 - t);
        coords.setXYZ(i, i % 2 ? -x : x, height, 1.74 + t * scale);
      }
      coords.needsUpdate = true;
    },
  };
}

function place(object, frame, x, y = 0.018) {
  object.position.set(...offset(frame, x, y));
  object.rotation.set(frame.pitch, frame.yaw, frame.bank, "YXZ");
}

export function createGame({ scene, camera, renderer, seed = 1, options = {}, quality, reducedMotion, finish, sound }) {
  const finishWorld = beginWorld(scene, renderer, .86);
  const race = new Race({ seed, options, finish, sound });
  const low = quality === "low";
  const accent = options.accent || meta.accent;
  const player = createAsset(accent);
  const wheels = player.children.filter(part => part.name.includes("turbine"));
  const sea = createWeather(scene, accent, low);
  const coast = createCoast(scene, seed, low, sea.noise, sea.pavement);
  const glow = makeGlow();
  const light = drivingLights(player, glow);
  const spray = reducedMotion ? null : tireSpray(glow, low);
  if (spray) player.add(spray.particles);
  scene.add(player);

  // Share all rival geometries and hardware finishes. Only the paint differs.
  const template = buildCar(rivalPaint[0], false);
  const traffic = rivalPaint.map((color, i) => {
    const rival = i === 0 ? template : template.clone();
    if (i) {
      const panel = rival.getObjectByName("Lacquer");
      panel.material = panel.material.clone();
      panel.material.color.set(color);
    }
    rival.name = "Pacemaker " + (i + 1);
    scene.add(rival);
    return rival;
  });

  for (const car of [player, ...traffic]) {
    const paint = car.getObjectByName("Lacquer").material;
    paint.metalness = .56;
    rimLight(paint, 0xffd6a5, .5);
    car.traverse(node => {
      if (node.isMesh && node.material.isMeshStandardMaterial) {
        node.castShadow = node.receiveShadow = !low;
      }
    });
  }
  let time = 0, thrust = 0;
  function reset() {
    race.reset();
    time = thrust = 0;
  }
  function render(dt, mode) {
    if (mode === "ready" || mode === "play") {
      if (!reducedMotion || mode === "play") time += dt;
      thrust += ((race.boosting ? 1 : 0) - thrust) * (1 - Math.exp(-dt * 6));
    }
    const frame = road(race.distance);
    const steer = Math.atan2(race.sideSpeed, race.speed);
    const portrait = clamp((1.4 - camera.aspect) / 0.91, 0, 1);
    const intro = reducedMotion ? 0 : Math.max(0, 1 - race.elapsed / 1.18) ** 2;
    const side = -intro * (1.37 - 0.76 * portrait + 0.16 * Math.sin(time * 0.55));
    const shake = reducedMotion ? 0 : 0.1 * race.flash * Math.sin(92 * time);
    const back = 6.54 + 1.21 * portrait + (1 - intro) * 0.56;
    const height = 2.18 + 0.51 * portrait + (1 - intro) * 0.26;
    const angle = Math.atan2(side - race.sideSpeed * 0.033, back);
    const future = road(race.distance + 11);
    camera.position.set(...offset(frame, race.x + side + shake, height + shake * 0.55));
    camera.position.x -= frame.sideZ * back;
    camera.position.y -= Math.tan(frame.pitch) * back;
    camera.position.z += frame.sideX * back;
    camera.rotation.set(frame.pitch * 0.76 + future.pitch * 0.24 - 0.142 - 0.023 * portrait,
      frame.yaw * 0.87 + future.yaw * 0.13 + angle, reducedMotion ? 0 : frame.bank * 0.28, "YXZ");

    const fov = 49 + portrait * 15 + (reducedMotion ? 0 : 5.7 * thrust);
    if (Math.abs(camera.fov - fov) > 0.001 || camera.far !== 1150 || camera.near !== 0.1) {
      camera.fov = fov;
      camera.far = 1150;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
    }

    place(player, frame, race.x);
    player.rotation.y -= steer * 0.61;
    player.rotation.z += steer * 0.11;
    for (const wheel of wheels) wheel.rotation.x = -(race.distance / 0.36) % (2 * Math.PI);
    light(race);
    spray?.draw(race);
    for (let i = 0; i < traffic.length; i++) {
      const car = race.rivals[i], gap = car.s - race.distance;
      const obj = traffic[i];
      obj.visible = gap >= -5.6 && gap <= (low ? 115 : 177);
      if (obj.visible) place(obj, road(car.s), car.x);
    }
    sea.draw(camera, race, time, player.position);
    coast.draw(race.distance);
  }

  return {
    reset, render,
    update: (dt, input) => race.update(dt, input),
    status: () => race.status(),
    inspect: () => race.inspect(),
    dispose: finishWorld(),
  };
}
