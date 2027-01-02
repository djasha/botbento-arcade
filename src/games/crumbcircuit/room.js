import * as T from "three";
import { softwareRenderer } from "../../display.js";
import { lightbox, dressSet } from "./lightbox.js";
import { useFilmic } from "../../pbr-craft.js";
import { workshop, PI, turn, INK, MILK, YELLOW, PINK, TEAL } from "./craft.js";
import { createCat, poseCat } from "./toys.js";
import { groom } from "./fur.js";
import { landmarks } from "./landmarks.js";
import { breakfast } from "./breakfast.js";
import { themes, randomSequence, floorMaterial, windowArt, hazeTexture } from "./surfaces.js";
import { plant, prop } from "./props.js";
import { PAW, pawAt } from "./circuit.js";
import { bathroom } from "./bath.js";

function backdrop(scene, art, id, high) {
  const t = themes[id],
    night = id === "moon",
    sofa = id === "sofa";
  const floor = new T.Mesh(new T.PlaneGeometry(205, 186), floorMaterial(id));
  floor.name = "Floorboards";
  floor.rotation.x = -PI / 2;
  floor.position.set(40, -0.091, 0);
  floor.receiveShadow = true;
  floor.renderOrder = 2;
  scene.add(floor);
  const winMap = windowArt(id);
  const windowMat = new T.MeshBasicMaterial({
    map: winMap,
    color: winMap ? "#ffffff" : t.sky,
    toneMapped: false,
    fog: false,
  });
  const rng = randomSequence(26);
  for (let side = 0; side < 4; side++) {
    const a = PI * 0.5 * side,
      distance = side % 2 ? 95 : 79;
    const px = 40 - Math.sin(a) * distance,
      pz = -Math.cos(a) * distance;
    const k = art.group(px, 0, pz, a);
    k.box(t.wall, 0, 29, -1, 205, 85, 1.58, 0, 0, "shade");
    k.box(t.frame, 0, 2.1, 0, 201, 4.2, 1.31, 0.2);
    k.box(t.frame, 0, 4, 0.67, 201, 0.59, 0.78, 0.26);
    for (let i = 0; i < 31; i++) k.box(t.frame, -92 + i * 6, 28, -0.04, 0.24, 47, 0.23);
    if (side === 0 || side === 1 || side === 3) {
      const offset = side === 0 ? -28 : 0;
      const windowMesh = new T.Mesh(new T.PlaneGeometry(67, 39), windowMat);
      windowMesh.position.set(
        px + offset * Math.cos(a) + Math.sin(a),
        24.38,
        pz - offset * Math.sin(a) + Math.cos(a),
      );
      windowMesh.rotation.y = a;
      windowMesh.name = "Window to the garden";
      windowMesh.renderOrder = 3;
      scene.add(windowMesh);
      const frame = k.group(offset, 4.88);
      for (const x of [-33.7, -16.85, 0, 16.85, 33.7])
        frame.box(t.frame, x, 19.5, 1.42, 1.05, 40.5, 1.65, 0.18);
      for (const y of [0, 19.7, 39.4]) frame.box(t.frame, 0, y, 1.47, 69, 1.12, 1.94, 0.18);
      frame.box(t.frame, 0, 0, 2.27, 72, 1.7, 5.9, 0.35);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const c = night ? ["#5a3d8e", "#7657a7"] : sofa ? ["#cb685b", "#f3956d"] : ["#eeb75e", "#f8d480"];
          frame.cyl(c[i % 2], s * (32.3 + i * 1.41), 21.54, 2.5 + 0.6 * (i % 2), 1.25, 44, 1.84, "felt", 12);
        }
        plant(frame.group(s * 24.8, 1, 3.8, 0, 1.92), s < 0 ? PINK : TEAL);
      }
    }
    const shelf = k.group(side === 0 ? 47 : side === 2 ? 0 : -65, 0, 6);
    const w = side === 2 ? 132 : 46;
    const wood = night ? "#67468b" : sofa ? "#a25e52" : "#c88a5e";
    shelf.box(wood, 0, 19, -3, w, 38, 5, 0.43);
    for (let level = 0; level < 3; level++) {
      const y = level * 11 + 3.1;
      shelf.box(t.frame, 0, y, 1, w + 1, 1.25, 9, 0.21);
      const count = Math.floor(w / 11);
      for (let j = 0; j < count; j++) {
        const x = (j - (count - 1) * 0.5) * 10.78;
        if (id === "toast") {
          const jar = shelf.group(x, y + 0.69, 1.52);
          jar.cyl(j % 2 ? t.frame : "#477e82", 0, 3.2, 0, 3.6, 6.45, 3.2, "satin");
          jar.cyl(wood, 0, 6.72, 0, 3.84, 0.85);
          jar.oval(YELLOW, 0, 7.53, 0, 0.98, 0.85, 0.98);
          jar.box("#ffdda1", 0, 3.6, 3.38, 4, 2.72, 0.24, 0.14);
        } else {
          for (let i = 0; i < 4; i++) {
            const h = 5 + rng() * 4;
            shelf.box(
              [TEAL, YELLOW, PINK, "#6166a8", MILK][(j + level + i) % 5],
              x + i * 2.52 - 3.54,
              y + h * 0.5 + 0.7,
              1.3,
              2.27,
              h,
              5.46,
              0.18,
            );
          }
        }
      }
    }
    for (const s of [-1, 1]) shelf.box(wood, s * w * 0.5, 19, 1, 1.22, 38, 10, 0.26);
  }
  if (sofa) {
    // Giant upholstered couch. Tufting and seams sit outside the racing line.
    const couch = art.group(45, 0, 68, PI);
    couch.box("#186d71", 0, 5, 0, 107, 9, 21, 3.7, 0, "felt");
    for (let i = -1; i <= 1; i++) {
      couch.box("#2d9692", i * 31.22, 11, 0, 31.12, 6, 21, 2.87, 0, "felt");
      couch.box("#489b9c", i * 31.22, 24, -8, 31.12, 25, 7, 3.18, [-0.12, 0, 0], "felt");
      for (let j = -1; j < 2; j++) couch.oval("#255768", i * 31.22 + j * 8, 24, -4.47, 0.74, 0.74, 0.36);
      couch.box(
        i === 0 ? PINK : YELLOW,
        i * 29,
        20,
        1,
        14,
        14,
        6,
        2.55,
        [0.15, 0.22, 0.28 * (i || 1)],
        "felt",
      );
    }
    for (const s of [-1, 1]) couch.box("#307a80", s * 51, 12, 0, 10, 19, 23, 4.3, 0, "felt");
  }
  if (night) {
    for (let i = 0; i < 44; i++) {
      const x = -9 + rng() * 104,
        z = -55 + rng() * 107,
        y = 19 + rng() * 22;
      art.line(
        "#cebbff",
        [
          [x, y, z],
          [x + 0.013, 62, z],
        ],
        0.023,
        "light",
        2,
      );
      const k = art.group(x, y, z, i * 0.469, 0.55 + rng());
      for (let j = 0; j < 5; j++)
        k.oval(
          "#ffeca3",
          Math.sin((j * turn) / 5),
          Math.cos((j * turn) / 5),
          0,
          0.46,
          1.33,
          0.36,
          [0, 0, (-j * turn) / 5],
          "light",
          7,
        );
    }
  }
}

const food = ["coffee", "berries", "pancakes", "plant", "macaron", "blueberries", "citrus"];
const toys = ["books", "bricks", "bear", "yarn", "plant", "bricks", "yarn"];
const space = ["cup", "rocket", "books", "planet", "moon", "bricks", "planet"];
const sizes = {
  coffee: 4.08,
  berries: 1.75,
  pancakes: 5.28,
  plant: 3.74,
  macaron: 2.55,
  blueberries: 2.54,
  citrus: 2.32,
  books: 4.5,
  bricks: 3.1,
  bear: 3.63,
  yarn: 2.65,
  cup: 2.52,
  rocket: 2.74,
  planet: 4.4,
  moon: 4.76,
};

function arrange(track, art, high) {
  const id = track.id,
    list = id === "moon" ? space : id === "sofa" ? toys : food;
  const samples = Array.from({ length: Math.ceil(track.length) }, (_, i) => track.sample(i));
  const taken = [];
  const rng = randomSequence(352);
  const p = track.sample(PAW, 10.66),
    cat = { x: p.x + p.dx * 6.82, z: p.z + p.dz * 6.82, yaw: p.yaw - 1.21, r: 6.7 };
  taken.push(cat);
  landmarks(track, art, high, taken);
  const clear = (x, z, r) =>
    !taken.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + r + 0.32) ** 2) &&
    !samples.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (5.95 + r) ** 2);
  function put(which, d, x, scale, color, angle = 0) {
    const o = track.sample(d, x),
      name = list[which],
      r = sizes[name] * scale;
    if (!clear(o.x, o.z, r)) return false;
    taken.push({ ...o, r });
    prop(art.group(o.x, -0.075, o.z, o.yaw + angle, scale), name, color, high);
    return true;
  }
  // Compose the start by hand. Keep the line of sight from the grid to the paw open.
  if (id === "toast") {
    breakfast(art, high);
    for (const [x, z, r] of [
      [-12, -12, 14],
      [-12, -31, 10],
      [12, -8, 9],
      [-6, -53, 12],
      [9, -61, 14],
      [42, -23, 8],
      [59, -15, 9],
      [38, 17, 11],
      [32, 4, 6],
      [51, -26, 6],
      [10, 19, 6],
    ])
      taken.push({ x, z, r });
  } else {
    put(0, 14.4, -12.33, 1.27, TEAL, -0.5);
    put(1, 6.32, -8.46, 1.18, YELLOW, -0.21);
    put(2, 32, -14.5, 1.48, PINK, 0.46);
    put(4, 10.1, id === "moon" ? 13.16 : 11.31, 1.05, "#71bd8a", 0.09);
    put(3, 23.33, -12.34, 1.19, "#ffc24c");
    put(5, 1.3, 9.89, 0.81, TEAL, -0.34);
  }
  put(6, 37, 12.4, 0.95, "#5576c9", -0.24);
  put(2, track.length * 0.48, -13.1, 1.23, PINK, 0.35);
  for (let i = 0; i < (high ? 83 : 59); i++) {
    const side = i % 2 === 0 ? 1 : -1,
      d = 40 + rng() * (track.length - 46);
    const which = (i * 17 + 2) % list.length;
    const scale = 0.62 + rng() * 0.91;
    const offset = side * (6.35 + scale * sizes[list[which]] + rng() * 4.1);
    put(
      which,
      d,
      offset,
      scale,
      [TEAL, YELLOW, PINK, "#9162ce", "#d64853"][i % 5],
      -0.7 * side + rng() * 0.53,
    );
  }
  // Small, table-height details give the wheels a sense of speed.
  for (let i = 0; i < (high ? 213 : 112); i++) {
    const v = track.sample(rng() * track.length, (i % 2 ? 1 : -1) * (6.6 + rng() * 7.8));
    const s = 0.097 + rng() * 0.29;
    if (!clear(v.x, v.z, s)) continue;
    const color = (
      id === "toast" ? ["#da7734", "#fac360", "#ffdda1", "#a5412f"] : [TEAL, PINK, YELLOW, MILK]
    )[i % 4];
    const g = art.group(v.x, -0.073, v.z, rng() * turn, s);
    g.shadow(0, 0, 0, 4.6, 3.2);
    if (i % 3 === 0) g.ring(color, 0, 0.3, 0, 0.76, 0.287, undefined, "paint", 10);
    else if (i % 3 === 1) g.box(color, 0, 0.48, 0, 1.28, 1.05, 1.46, 0.28);
    else g.oval(color, 0, 0.516, 0, 1, 0.66, 0.68, 0, "satin", 7);
  }
  return cat;
}

function sunlight(scene, renderer, high, id) {
  const night = id === "moon",
    bath = id === "bath",
    t = themes[id];
  const haze = night ? 0.0092 : bath ? 0.0041 : 0.00645;
  scene.background = new T.Color(t.air);
  scene.fog = new T.FogExp2(t.fog, haze);
  const restore = renderer ? useFilmic(renderer, night ? 0.96 : bath ? 0.8 : 0.88) : null;
  const shadows = high || (renderer?.isWebGLRenderer && !softwareRenderer(renderer));
  const previous = renderer?.shadowMap?.enabled;
  if (renderer?.shadowMap) renderer.shadowMap.enabled = !!shadows;
  let env = null;
  if (renderer?.isWebGLRenderer && renderer.getRenderTarget) {
    env = lightbox(renderer, id, high);
    scene.environment = env.texture;
    scene.environmentIntensity = night ? 0.72 : bath ? 0.62 : 0.73;
  }
  scene.add(
    new T.HemisphereLight(
      night ? "#a4baff" : "#c3e3ff",
      night ? "#9b6cb9" : bath ? "#e6d5cb" : "#edab7d",
      night ? 0.58 : bath ? 0.74 : 0.52,
    ),
  );
  const sun = new T.DirectionalLight(night ? "#b9c9ff" : t.light, night ? 3.04 : bath ? 4.5 : 5.32);
  sun.target.position.set(38, 0, 0);
  sun.position.set(11, 49, -37);
  if (shadows) {
    sun.castShadow = true;
    const size = high > 1 ? 4096 : high ? 2048 : 1024;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 115 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = high ? 0.022 : 0.04;
    sun.shadow.bias = -0.00032;
    sun.shadow.radius = high > 1 ? 3.6 : high ? 2.3 : 1.6;
  }
  scene.add(sun, sun.target);
  const rim = new T.DirectionalLight(night ? "#fe70b4" : "#ffd3a1", night ? 1.28 : 0.48);
  rim.position.set(8, 3, 7);
  scene.add(rim);
  return {
    soft: env?.texture && env.soft.map((c) => c.map((v) => v * scene.environmentIntensity)),
    ease(level) {
      const { shadow } = sun;
      if (level < 3 || shadow.mapSize.x <= 2048) return;
      shadow.mapSize.set(2048, 2048);
      shadow.radius = 2.3;
      shadow.map?.dispose();
      shadow.map = null;
    },
    follow(p) {
      if (!shadows) return;
      // Snap the light to texels to keep the tabletop shadow stable while driving.
      const x = Math.round(p.x * 45) / 45,
        z = Math.round(p.z * 45) / 45;
      sun.position.set(x + (night ? -27 : 21), night ? 35 : id === "sofa" ? 22 : 29, z - 39);
      sun.target.position.set(x, 0, z);
    },
    dispose() {
      if (env) {
        scene.environment = null;
        env.dispose();
      }
      if (renderer?.shadowMap) renderer.shadowMap.enabled = previous;
      restore?.();
    },
  };
}

export function buildRoom(scene, track, renderer, high, reducedMotion) {
  const id = track.id;
  const light = sunlight(scene, renderer, high, id);
  const art = workshop(scene, high, "The house");
  // The tub is a room of its own. Everywhere else shares the boarded floor.
  const bath = id === "bath" ? bathroom(scene, track, high, reducedMotion) : null;
  if (!bath) backdrop(scene, art, id, high);
  const where = bath ? bath.cat : arrange(track, art, high);
  const cat = createCat(high > 1 ? 1 : high ? 0.8 : 0.7);
  cat.name = "Pepper";
  cat.position.set(where.x, -0.063, where.z);
  cat.rotation.y = where.yaw;
  cat.scale.setScalar(1.245);
  scene.add(cat);
  const coat = light.soft && groom(cat, { layers: high > 1 ? 32 : high ? 9 : 4, least: high ? 5 : 3, soft: !!high, step: high > 1 ? 1.35 : high ? 4.2 : 6, ambient: light.soft });
  const feet = art.group(where.x, -0.069, where.z, where.yaw, 1.245);
  feet.shadow(0, 0.01, 0, 15, 12, 0.87);
  for (const s of [-1, 1]) feet.shadow(s * 3, 0.02, 2, 6, 5, 0.74);
  art.finish();
  dressSet(scene, id, high);
  const [head, ...perk] = ["cat-head", "cat-ear-left", "cat-ear-right", "cat-lid-upper-left", "cat-lid-upper-right", "cat-pupil-left", "cat-pupil-right"].map((name) => cat.getObjectByName(name));
  bath?.dress(head);
  const rng = randomSequence(577),
    coords = [];
  for (let i = 0; i < (high > 1 ? 1500 : high ? 610 : 220); i++)
    coords.push(rng() * 144 - 25, rng() * 21 + 2.7, rng() * 126 - 63);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  const dust = new T.Points(
    geo,
    new T.PointsMaterial({
      color: id === "moon" ? "#ffd683" : "#fff5bf",
      map: hazeTexture(),
      transparent: true,
      blending: T.AdditiveBlending,
      opacity: 0.66,
      size: id === "moon" ? 0.37 : 0.22,
      depthWrite: false,
    }),
  );
  dust.name = "Sunlit dust";
  scene.add(dust);
  return {
    follow: light.follow,
    sound: bath?.sound,
    see: coat?.see,
    ease(level) {
      light.ease(level);
      coat?.limit([32, 22, 15, 11][level]);
    },
    animate(time, tick, point, drivers, models, cars) {
      const t = reducedMotion ? 0 : time;
      bath?.animate(time, drivers, models, cars);
      const gaze = 0.54 + 0.28 * Math.sin(t * 0.86);
      const reach = tick < 0 ? 0 : pawAt(tick).swipe;
      poseCat(cat, { time: t, gaze, swipe: reach });
      // Follow the approaching cars with the head, independently of the planted paws.
      const aim = Math.atan2(point.x - where.x, point.z - where.z) - where.yaw;
      const tilt = Math.atan2(Math.sin(aim), Math.cos(aim));
      head.rotation.y += T.MathUtils.clamp(tilt, -0.35, 0.67) * 0.94;
      head.rotation.z += 0.073 + 0.057 * Math.cos(t * 1.41);
      head.rotation.x += 0.096;
      // Drowsy while the pack is away. She perks up as the cars come by.
      const keen = 1 - T.MathUtils.smoothstep(Math.hypot(point.x - where.x, point.z - where.z), 9, 30);
      head.position.y += 0.14 * keen;
      perk.forEach((part, i) => {
        const side = i % 2 ? 1 : -1;
        if (i < 2) part.rotation.set(part.rotation.x + 0.1 * keen, part.rotation.y - side * 0.16 * keen, part.rotation.z + side * 0.07 * keen);
        else if (i < 4) part.rotation.x += part.rotation.x < -0.8 ? 0.13 - 0.2 * keen : 0;
        else part.scale.multiplyScalar(0.94 + 0.16 * keen);
      });
      dust.position.set(Math.cos(t * 0.32) * 1.2, Math.sin(t * 0.46), Math.sin(t * 0.18) * 2);
    },
    dispose() {
      coat?.dispose();
      light.dispose();
    },
  };
}
