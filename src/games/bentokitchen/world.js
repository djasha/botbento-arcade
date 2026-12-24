import * as T from "three";
import { art, group, box, disc, ball, hoop, line, fuse, lantern, food, wine, red, gold, cream, teal } from "./assets.js";
import { batchRig } from "../../rig-batch.js";
import { chef } from "./chefs.js";
import { supplies, ready } from "./sim.js";

const dark = 0x392538,
  wood = 0x9d4625,
  light = 0xffbd65,
  navy = 0x143950;
const tau = Math.PI * 2;
function surface(name, color, repeat = 1) {
  const maps = art()?.maps[name];
  const m = new T.MeshStandardMaterial({
    color,
    metalness: name === "steel" ? 0.61 : 0,
    roughness: 0.88,
    ...(maps ?? {}),
    normalScale: new T.Vector2(0.38, 0.38),
  });
  if (maps)
    for (const key of ["map", "normalMap", "roughnessMap"]) {
      m[key] = maps[key].clone();
      m[key].repeat.set(repeat, repeat);
      m[key].needsUpdate = true;
    }
  return m;
}
function range(p, key) {
  const pot = key === "pot";
  box(p, navy, 0, 0.079, 0, 1.13, 0.152, 1.048, 0.078);
  disc(p, 0xff5423, 0, 0.165, 0, 0.406, 0.133);
  hoop(p, 0xffce26, 0, 0.231, 0, 0.394, 0.051);
  disc(p, pot ? 0x9dbac6 : 0x292433, 0, 0.367, 0, 0.523, pot ? 0.384 : 0.254, pot ? 0.49 : 0.31);
  const rim = pot ? 0.56 : 0.498;
  hoop(p, 0xe6e1ce, 0, rim, 0, 0.521, 0.025);
  disc(p, pot ? 0xe58737 : 0x873721, 0, rim, 0, 0.469, 0.015);
  for (const s of [-1, 1]) box(p, dark, s * 0.555, 0.43, 0, 0.216, 0.09, 0.141, 0.036);
  for (let j = 0; j < 8; j++)
    ball(
      p,
      [0x82be4e, cream, 0xff5a18][j % 3],
      0.309 * Math.sin(j * 2.4),
      rim + 0.021,
      0.28 * Math.cos(j * 2.4),
      0.078,
      0.048,
      0.062,
    );
}
function station(p, s) {
  if (supplies.includes(s.key)) {
    if (s.key === "rice") {
      disc(p, navy, 0, 0.123, 0, 0.53, 0.218, 0.434);
      for (let i = 0; i < 3; i++) hoop(p, light, 0, 0.132 + i * 0.074, 0, 0.486, 0.052);
      food(p, s.key, 0, 0.224, 0).scale.setScalar(1.4);
    } else {
      box(p, wine, 0, 0.079, 0, 1.105, 0.152, 1.019, 0.07);
      box(p, 0xc15d32, 0, 0.153, 0, 1.003, 0.036, 0.916, 0.04);
      for (let j = 0; j < 3; j++) {
        const g = food(p, s.key, (j - 1) * 0.226, 0.169 + (j === 1 ? 0.103 : 0), ((j % 2) - 0.5) * 0.215);
        g.rotation.y = 0.347 + j * 0.36;
        g.scale.setScalar(s.key === "stock" ? 0.831 : 0.922);
      }
    }
  } else if (s.key === "pot" || s.key === "wok") range(p, s.key);
  else if (s.key === "board") {
    box(p, wood, 0, 0.048, 0, 1.244, 0.095, 1.017, 0.07);
    box(p, light, 0, 0.112, 0, 1.244, 0.062, 1.017, 0.063);
    for (const i of [-1, 1]) box(p, wood, 0.49 * i, 0.145, 0, 0.037, 0.005, 0.91);
    const knife = group(p);
    knife.rotation.y = 0.646;
    box(knife, navy, 0, 0.177, 0.282, 0.103, 0.085, 0.365, 0.027);
    box(knife, 0xd1e5eb, 0, 0.18, -0.183, 0.237, 0.063, 0.555, 0.033);
    box(knife, 0xffffff, 0.105, 0.213, -0.18, 0.035, 0.008, 0.478);
  } else if (s.key === "pass") {
    box(p, teal, 0, 0.03, 0, 1.328, 0.062, 1.054, 0.047);
    for (let j = 0; j < 4; j++) box(p, 0x125568, 0, 0.071, (j - 1.5) * 0.25, 1.204, 0.018, 0.037);
    for (const i of [-1, 1]) box(p, gold, 0.681 * i, 0.069, 0, 0.039, 0.057, 1.16);
    disc(p, gold, 0, 0.172, -0.331, 0.162, 0.156, 0.239);
    ball(p, 0xffeb76, 0, 0.29, -0.331, 0.062);
  } else {
    const tray = s.key === "a" || s.key === "b";
    box(p, tray ? (s.key === "a" ? red : teal) : wood, 0, 0.055, 0, 1.292, 0.118, 1.155, 0.075);
    if (tray) {
      disc(p, cream, 0, 0.154, 0, 0.523, 0.091, 0.448);
      hoop(p, 0xe4a163, 0, 0.203, 0, 0.45, 0.021);
    }
  }
}
function tree(p, x, z, night) {
  const g = group(p, x, -0.8, z);
  line(
    g,
    dark,
    [
      [0, 0, 0],
      [0.21, 1, 0],
      [0, 2.08, 0.221],
      [-0.36, 2.52, 0],
    ],
    0.242,
  );
  for (let i = 0; i < 14; i++) {
    const t = i * 2.4;
    const c = night ? [0xf17bb1, 0xff9eb6, 0xc74285] : [0x47a786, 0x89c957, 0x237c66];
    ball(g, c[i % 3], Math.sin(t) * 1.33, 2.9 + Math.sin(i * 1.037) * 0.568, Math.cos(t) * 1.02, 0.962, 0.693, 0.885);
  }
  ball(g, night ? 0xffbdcf : 0x89d668, 0, 3.61, 0, 1.114, 0.74, 1.053);
}
function boat(p, x, z) {
  const g = group(p, x, -0.898, z);
  g.rotation.y = x > 0 ? 0.77 : -0.45;
  ball(g, wood, 0, 0, 0, 0.798, 0.383, 1.81);
  ball(g, light, 0, 0.157, 0, 0.768, 0.3, 1.712);
  ball(g, navy, 0, 0.216, 0, 0.696, 0.294, 1.58);
  for (const i of [-1, 0, 1]) box(g, light, 0, 0.502, i * 0.715, 1.261, 0.071, 0.323, 0.052);
  box(g, wine, 0.181, 0.508, 0, 0.075, 0.074, 3.178).rotation.y = -0.391;
  ball(g, gold, 0.692, 0.515, -1.326, 0.141, 0.049, 0.382).rotation.y = -0.391;
  for (let i = 0; i < 3; i++) disc(g, red, -0.278, 0.61, i * 0.219 - 0.626, 0.137, 0.28);
  fuse(g);
  return g;
}
function roof(p, x, z) {
  const g = group(p, x, 0, z);
  box(g, wood, 0, 0.132, 0, 3.41, 2.4, 2.043);
  for (let i = -2; i <= 2; i++) box(g, 0xffac49, i * 0.648, 0.932, 1.03, 0.486, 0.876, 0.069);
  for (const j of [-1, 1]) {
    const half = group(g, 0, 1.958, j * 0.712);
    half.rotation.x = j * 0.424;
    box(half, 0x2c365c, 0, 0, 0, 4.319, 0.16, 1.742);
    for (let i = -9; i <= 9; i++)
      disc(half, 0x49517a, i * 0.229, 0.07, 0, 0.079, 1.749, 0.092, 8).rotation.x = Math.PI / 2;
    box(half, red, 0, -0.157, j * 0.797, 4.41, 0.121, 0.184);
  }
}
function badge(parent, x, y, z, col) {
  disc(parent, col, x, y, z, 0.242, 0.034).rotation.x = Math.PI / 2;
  box(parent, red, x, y, z + 0.023, 0.213, 0.212, 0.032).rotation.z = 0.785;
}
function pavilion(g, level) {
  for (const i of [-1, 1]) {
    for (const x of [1.005, 5.834]) {
      box(g, wood, i * x, 1.226, -3.73, 0.176, 2.82, 0.19, 0.038);
      box(g, gold, i * x, 1.664, -3.73, 0.192, 0.094, 0.213);
    }
    box(g, red, i * 3.402, 2.54, -3.73, 5.177, 0.159, 0.243, 0.053);
    for (let j = 0; j < 5; j++) {
      const x = i * (1.473 + j * 0.958);
      const c = level === 1 ? 0x15957d : j % 2 ? 0xc22c38 : 0xf14f31;
      box(g, c, x, 2.103, -3.73, 0.928, 0.775, 0.077, 0.039);
      box(g, gold, x, 1.799, -3.678, 0.879, 0.027, 0.026);
      if (j % 2 === 0) badge(g, x, 2.166, -3.68, cream);
    }
    box(g, wine, i * 1.003, 1.12, -3.738, 0.226, 1.926, 0.257);
  }
  box(g, wine, 0, 2.684, -3.73, 12.387, 0.194, 0.443, 0.078);
  box(g, gold, 0, 2.784, -3.73, 12.376, 0.04, 0.476);
  box(g, navy, 0, 2.916, -3.73, 12.561, 0.247, 0.622, 0.068);
  for (let i = -22; i <= 22; i++) disc(g, 0x2c626f, i * 0.276, 3.029, -3.715, 0.076, 0.686, 0.091, 8).rotation.x = 1.571;
}

function island(g, x, z, w, color) {
  ball(g, color, x, -1.062, z, w, 1.333, w * 0.836);
  for (let i = 0; i < 6; i++)
    ball(g, 0x59b890, x + Math.sin(i * 2.4) * w * 0.611, 0.088, z + Math.cos(i * 2.4) * w * 0.478, 0.892, 0.615, 0.862);
}

function surroundings(g, p, level, animated) {
  const night = level === 2;
  if (level === 1) {
    box(g, 0x498e63, 0, -1.1, 0, 80, 0.25, 100);
    for (const s of [-1, 1]) {
      box(g, navy, s * 6.492, 0.101, 0, 0.243, 1.227, 26);
      box(g, gold, s * 6.492, 0.751, 0, 0.275, 0.069, 26);
      for (let i = -5; i <= 5; i++) box(g, wood, s * 6.492, 1.575, i * 2.65, 0.231, 2.009, 0.17);
      box(g, teal, s * 6.492, 2.539, 0, 0.319, 0.25, 28);
      for (const j of [-1, 1]) {
        box(g, 0x185563, 0, -0.405, 6.28 * j, 13, 0.564, 4.554);
        for (let i = -3; i <= 3; i++) {
          box(g, 0x914026, i * 1.775, 0.18, 6.31 * j, 1.601, 0.827, 1.385, 0.099);
          box(g, 0xe57848, i * 1.775, 0.646, 6.31 * j, 1.622, 0.209, 1.426, 0.093);
          box(g, 0xa54129, i * 1.775, 0.98, 7 * j, 1.622, 0.831, 0.189, 0.084);
        }
      }
    }
    const grove = group(p);
    for (let i = 0; i < 48; i++) {
      const x = (i % 2 ? 1 : -1) * (8 + ((i * 53) % 13) * 0.41),
        z = ((i * 17) % 41) - 21;
      disc(grove, i % 3 ? 0x9dd751 : 0x3b9857, x, 0.332, z, 0.111, 5, 0.142, 7);
      for (let j = 0; j < 3; j++) disc(grove, 0x83c64b, x, 0.63 + j * 0.903, z, 0.139, 0.08, 0.151, 7);
      ball(grove, 0x459948, x + 0.321, 2.16, z, 0.636, 0.174, 0.229).rotation.z = 0.663;
    }
    fuse(grove).castShadow = false;
    animated.push((t) => (grove.position.z = (t * 6) % 10));
    return;
  }
  if (night) {
    box(p, surface("stone", 0x977ea4, 9), 0, -1.108, 0, 64, 0.441, 64).castShadow = false;
    for (const i of [-1, 1]) {
      for (let j = -2; j <= 2; j++) roof(g, i * 11.535, j * 4.562);
      tree(g, i * 8.68, -1.726, true);
      tree(g, i * 7.64, 6.81, true);
    }
    for (let j = -2; j <= 2; j++) roof(g, j * 4.596, -9.361);
    return;
  }
  box(g, 0x0bafbc, 0, -1.237, 0, 89, 0.451, 89);
  const sparkle = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xdbfff4 }), 100);
  sparkle.frustumCulled = false;
  p.add(sparkle);
  const blink = new T.Object3D();
  animated.push((t) => {
    for (let i = 0; i < sparkle.count; i++) {
      const twinkle = Math.max(0, Math.sin(t * 2.3 + i * 1.027)) ** 4;
      blink.position.set(((i * 67) % 283) / 13 - 10.87 + 0.236 * Math.sin(i + t), -0.968, ((i * 13) % 101) / 6 - 8.47);
      blink.scale.set(0.318 * twinkle, 0.014, 0.051 * twinkle);
      blink.updateMatrix();
      sparkle.setMatrixAt(i, blink.matrix);
    }
    sparkle.instanceMatrix.needsUpdate = true;
  });
  const water = group(p);
  for (let i = 0; i < 280; i++) {
    const x = ((i * 73) % 347) / 11 - 15,
      z = ((i * 29) % 283) / 12 - 12;
    box(
      water,
      [0x60e0d3, 0x128ba8, 0xb1ffef, 0x079aaa][i % 4],
      x,
      -0.993,
      z,
      0.169 + (i % 7) * 0.178,
      0.022,
      0.051 + (i % 5) * 0.021,
    );
  }
  fuse(water).castShadow = false;
  animated.push((t) => {
    water.position.x = Math.sin(t * 0.809) * 0.44;
    water.position.z = Math.sin(t) * 0.13;
  });
  for (const i of [-1, 1]) {
    island(g, i * 12.66, -4.1, 3.364, 0x459a92);
    tree(g, i * 11, -3.54, false);
    const b = boat(p, i * 8.162, i * 1.927);
    animated.push((t) => {
      b.position.y = -0.883 + Math.sin(t * 1.677 + i) * 0.085;
      b.rotation.z = Math.sin(t + i) * 0.075;
    });
    for (let j = 0; j < 4; j++) {
      const z = j * 2.603 - 3.9;
      disc(g, wood, i * 6.384, -0.226, z, 0.221, 1.832);
      disc(g, light, i * 6.384, 0.712, z, 0.229, 0.074);
      for (let k = 0; k < 3; k++) hoop(g, 0xeab871, i * 6.384, 0.429 + k * 0.071, z, 0.231, 0.043);
      if (j < 3)
        line(
          g,
          0xd99b57,
          [
            [i * 6.384, 0.451, z],
            [i * 6.384, 0.106, z + 1.3],
            [i * 6.384, 0.451, z + 2.603],
          ],
          0.048,
        );
    }
  }
  for (let i = -2; i <= 2; i++) island(g, i * 6.483, -12.382, 3.632, 0x408f91);
}

function kitchen(g, p, level, stations, animated) {
  box(g, wine, 0, -0.392, 0, 12.63, 0.652, 8.233, 0.143);
  box(g, wood, 0, -0.124, 0, 12.512, 0.279, 8.144, 0.075);
  const floor = box(
    p,
    surface(level === 1 ? "tile" : "cedar", level === 1 ? 0xffecbb : 0xffc28a, 2),
    0,
    -0.041,
    0,
    12.301,
    0.131,
    7.965,
  );
  floor.castShadow = false;
  for (const i of [-1, 1]) {
    box(g, gold, i * 6.207, -0.291, 0, 0.124, 0.113, 8.061);
    box(g, gold, 0, -0.291, i * 4.11, 12.598, 0.113, 0.077);
    for (let k = 0; k < 2; k++) {
      const c = k ? 0xffd38a : 0x803c24;
      box(g, c, i * (4.402 + k * 0.071), 0.033, 0, 0.033, 0.009, 4.335);
      box(g, c, 0, 0.033, i * (2.051 + k * 0.065), 8.842, 0.009, 0.03);
    }
  }
  const steel = group(p);
  const lamps = [];
  for (const s of stations) {
    if (s.key === "belt") continue;
    const { x, z } = s;
    const side = Math.abs(x) > 5;
    const w = side ? 1.378 : 1.49,
      d = side ? 1.382 : 1.38;
    const unit = group(g, x, 0, z);
    box(unit, wine, 0, 0.369, 0, w - 0.021, 0.714, d - 0.012, 0.069);
    box(unit, level === 2 ? 0xa93141 : teal, 0, 0.394, 0, w - 0.096, 0.526, d + 0.017, 0.065);
    box(unit, 0x0d4251, 0, 0.396, d * 0.5 + 0.023, w - 0.261, 0.303, 0.042, 0.037);
    box(unit, gold, 0, 0.479, d * 0.5 + 0.057, 0.314, 0.053, 0.069, 0.012);
    box(unit, light, 0, 0.702, 0, w, 0.078, d, 0.031);
    box(unit, wood, 0, 0.784, 0, w - 0.01, 0.15, d, 0.038);
    if (["wok", "pot"].includes(s.key)) box(steel, cream, x, 0.875, z, w - 0.03, 0.104, d - 0.02, 0.037);
    else box(unit, 0xffcf80, 0, 0.87, 0, w - 0.033, 0.102, d - 0.039, 0.045);
    station(group(unit, 0, 0.922, 0), s);
  }
  const chrome = fuse(steel, surface("steel", 0xced6de));
  chrome.receiveShadow = true;
  pavilion(g, level);
  for (const i of [-1, 1]) {
    for (const [x, z, y] of [
      [5.953, -3.189, 2.136],
      [0.946, -3.565, 2.213],
      [6.023, 2.958, 1.97],
    ]) {
      if (z > 0) {
        box(g, wood, x * i, 0.998, z + 0.177, 0.173, 2.348, 0.173);
        line(
          g,
          wine,
          [
            [x * i, 2.106, z + 0.177],
            [x * i, 2.685, z + 0.174],
            [x * i, 2.614, z - 0.354],
          ],
          0.055,
        );
      }
      const lamp = lantern(p, x * i, y, z);
      const bulb = fuse(lamp);
      lamps.push(bulb);
      animated.push((t) => {
        lamp.position.y = y + Math.sin(t * 2.067 + x * i) * 0.055;
        lamp.rotation.z = Math.sin(t * 1.529 + x) * 0.092;
      });
    }
    // Potted bamboo and a trio of condiments flank the open front.
    const pot = group(g, i * 5.311, 0, 3.212);
    disc(pot, 0x146370, 0, 0.281, 0, 0.424, 0.491, 0.312);
    hoop(pot, gold, 0, 0.519, 0, 0.415, 0.043);
    for (let j = -2; j <= 2; j++)
      ball(pot, j % 2 ? 0x349164 : 0x89cb49, j * 0.161, 0.79, Math.cos(j * 3) * 0.14, 0.138, 0.432, 0.111).rotation.z =
        -j * 0.427;
    if (i === -1)
      for (let j = 0; j < 3; j++) {
        const x = -4.557 + j * 0.282;
        disc(g, j === 1 ? cream : 0xc33825, x, 0.265, 3.379, 0.112, 0.391, 0.138);
        disc(g, navy, x, 0.513, 3.379, 0.078, 0.132);
      }
  }
  if (level === 1) {
    box(g, navy, 0, 0.035, 0, 0.823, 0.082, 4.82);
    for (let j = -11; j <= 11; j++) box(g, 0x748a99, 0, 0.087, j * 0.21, 0.807, 0.037, 0.128);
    const bridge = group(p),
      belt = group(p);
    box(bridge, gold, 0, 0.132, 0, 1.228, 0.118, 1.473, 0.077);
    for (let j = -2; j <= 2; j++) box(bridge, wood, 0, 0.203, j * 0.282, 1.204, 0.051, 0.241);
    box(belt, teal, 0, 0.45, 0, 0.794, 0.62, 0.778, 0.09);
    box(belt, gold, 0, 0.76, 0, 0.884, 0.093, 0.869, 0.052);
    fuse(bridge);
    fuse(belt);
    animated.push((t, state, z) => {
      bridge.position.z = z;
      belt.position.z = -z;
    });
  }
  return lamps;
}

function particles(parent, night, low) {
  const count = low ? 70 : 170;
  const geo = new T.BufferGeometry(),
    positions = new T.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute("position", positions);
  const colors = new T.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute("color", colors);
  const mat = new T.PointsMaterial({
    size: 0.186,
    vertexColors: true,
    transparent: true,
    opacity: 0.87,
    depthWrite: false,
  });
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  parent.add(points);
  const parts = Array.from({ length: count }, () => ({ life: 0 }));
  let cursor = 0;
  const rgb = new T.Color();
  function spawn(x, y, z, dx, dy, dz, life, c, gravity = 0) {
    const i = cursor++ % count;
    Object.assign(parts[i], { x, y, z, dx, dy, dz, life, gravity });
    rgb.set(c);
    colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    colors.needsUpdate = true;
  }
  function burst(x, z, type) {
    const n = type === "fever" ? 54 : type === "serve" ? 21 : 6;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4,
        v = 0.6 + (i % 7) * 0.38;
      spawn(
        x,
        type === "dash" ? 0.116 : type === "sizzle" ? 0.866 : 1.22,
        z,
        v * Math.sin(a),
        1 + (i % 5),
        v * Math.cos(a),
        0.57 + (i % 3) * 0.104,
        n > 6 ? [red, teal, gold, cream, 0xff7cb3][i % 5] : gold,
        8,
      );
    }
  }
  function dust(x, z) {
    spawn(x, 0.13, z, 0.048, 0.312, 0.12, 0.339, cream);
  }
  function clear() {
    for (const a of parts) a.life = 0;
    last = -1;
  }
  let last = -1;
  function update(dt, t, state) {
    if (Math.floor(t * 9) !== last) {
      last = Math.floor(t * 9);
      if (night) spawn(8 * Math.sin(last * 2.399), 5, 5 * Math.cos(last * 1.27), 0.45, -1.43, 0.125, 3.55, 0xff9bbb);
      for (const s of state.stations) {
        if (!["rice", "wok", "pot"].includes(s.key)) continue;
        spawn(
          s.x + Math.cos(t * 29) * 0.258,
          1.48,
          s.z + Math.sin(t * 29) * 0.242,
          0.103,
          0.68,
          0.016,
          0.63,
          s.key === "wok" ? gold : cream,
        );
      }
    }
    parts.forEach((a, i) => {
      if (a.life <= 0) {
        positions.setXYZ(i, 0, -40, 0);
        return;
      }
      a.life -= dt;
      a.x += a.dx * dt;
      a.y += a.dy * dt;
      a.z += a.dz * dt;
      a.dy -= a.gravity * dt;
      positions.setXYZ(i, a.x, a.y, a.z);
    });
    positions.needsUpdate = true;
  }
  return { burst, update, dust, clear };
}

export function buildWorld(scene, camera, state, players, stars, low, reduced) {
  const level = state.level,
    night = level === 2;
  const root = group(scene),
    fixed = group(root),
    animated = [];
  scene.background = new T.Color(night ? 0x2e234a : level === 1 ? 0x99d08c : 0x78dfec);
  if (art()) {
    scene.environment = art().sky;
    scene.environmentIntensity = night ? 0.183 : 0.257;
  }
  root.add(new T.HemisphereLight(night ? 0xc9bbff : 0xe0f3ff, night ? 0x8665aa : 0xf9b08c, night ? 0.957 : 1.217));
  const key = new T.DirectionalLight(night ? 0xffb075 : 0xffe4bf, night ? 1.322 : 1.546);
  key.position.set(-6, 10, 4);
  root.add(key);
  key.castShadow = !low;
  Object.assign(key.shadow.camera, { left: -8, right: 8, bottom: -6, top: 6, near: 0.5, far: 27 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.021;
  key.shadow.bias = -0.00038;
  key.shadow.radius = 2.2;
  const rim = new T.DirectionalLight(0xc5eeff, night ? 1.263 : 0.69);
  rim.position.set(5, 4, -6);
  root.add(rim);
  // Radial billboards light the paper shades. A warm rim gives the
  // counters bounce light without evaluating a point light per lantern.
  if (night) {
    const bounce = new T.DirectionalLight(0xff7528, 0.53);
    bounce.position.set(0, 2, -3);
    root.add(bounce);
  }
  const scenery = group(root);
  surroundings(scenery, root, level, animated);
  const backdrop = fuse(scenery, new T.MeshLambertMaterial({ vertexColors: true }));
  backdrop.castShadow = false;
  backdrop.receiveShadow = false;
  const lamps = kitchen(fixed, root, level, state.stations, animated);
  const pass = hoop(root, new T.MeshBasicMaterial({ color: 0xffe064 }), 0, 1.018, -3, 0.48, 0.032);
  pass.castShadow = false;
  animated.push((t) => pass.scale.setScalar(0.97 + 0.09 * Math.sin(4.2 * t)));
  // A shared radial falloff softens the light around paper shades and flames.
  const data = new Uint8Array(64 * 64 * 4);
  for (let j = 0; j < 64 * 64; j++) {
    const d = Math.hypot((j % 64) - 31.5, Math.floor(j / 64) - 31.5) / 32;
    data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d) ** 2)], j * 4);
  }
  const falloff = new T.DataTexture(data, 64, 64);
  falloff.magFilter = T.LinearFilter;
  falloff.needsUpdate = true;
  // Camera-facing quads share one instanced draw, including the moving lamps.
  const glows = [];
  function glow(parent, x, y, z, size, opacity) {
    glows.push({ parent, offset: new T.Vector3(x, y, z), size, opacity });
  }
  for (const m of lamps) glow(m.parent, 0, 0.21, 0.174, 2.96, night ? 0.86 : 0.372);
  for (const s of state.stations) if (s.key === "wok" || s.key === "pass") glow(root, s.x, 1.53, s.z, 1.75, 0.494);
  if (night) {
    const canopy = group(root);
    for (const j of [-1, 1]) {
      line(
        fixed,
        wine,
        [
          [j * 6, 2.8, -4],
          [j * 7.331, 1.622, 0],
          [j * 8.46, 2.84, 4.4],
        ],
        0.046,
      );
      for (let i = -2; i <= 2; i++) {
        const x = j * (7.324 + i * 0.545),
          z = i * 1.946,
          y = 1.304 + i * i * 0.243;
        const g = lantern(canopy, x, y, z);
        g.scale.setScalar(0.793);
        glow(root, x, y + 0.197, z + 0.241, 2.98, 0.876);
      }
    }
    lamps.push(fuse(canopy));
  }
  fuse(fixed, new T.MeshPhongMaterial({ vertexColors: true, shininess: 24, specular: 0x120a0a }));
  const petals =
    night && !reduced
      ? new T.InstancedMesh(new T.SphereGeometry(1, 6, 4), new T.MeshBasicMaterial({ color: 0xffbcd2 }), low ? 29 : 72)
      : null;
  if (petals) {
    const temp = new T.Object3D();
    petals.frustumCulled = false;
    root.add(petals);
    animated.push((t) => {
      for (let i = 0; i < petals.count; i++) {
        temp.position.set(
          8.36 * Math.cos(i * 7.8) + 0.54 * Math.sin(t * 0.9 + i),
          5.27 - ((t * 0.787 + i * 0.693) % 5.77),
          5.21 * Math.sin(i * 2.4) + 0.44 * Math.sin(t + i),
        );
        temp.scale.set(0.068, 0.014, 0.039);
        temp.rotation.set(t + i, 2 * t + i, t * 0.9 + i * 0.176);
        temp.updateMatrix();
        petals.setMatrixAt(i, temp.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
    });
  }
  for (const m of lamps) m.castShadow = false;
  const chefs = players.map((p) => chef(root, p.accent, p.id, stars));
  const halos = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    transparent: true, map: falloff, blending: T.AdditiveBlending, depthWrite: false,
  }), glows.length);
  const quad = new T.Object3D();
  halos.frustumCulled = false;
  for (let i = 0; i < glows.length; i++)
    halos.setColorAt(i, new T.Color(0xff7b23).multiplyScalar(glows[i].opacity));
  root.add(halos);
  for (const rig of chefs) {
    const separate = [rig.band, rig.tool, rig.wok, rig.ribbon];
    const skin = batchRig(rig.root, mesh => !separate.includes(mesh.parent),
      new T.MeshStandardMaterial({ vertexColors: true }));
    skin.castShadow = skin.receiveShadow = !low;
    for (const part of separate) part.children[0].castShadow = false;
  }
  const shadows = players.map(() => {
    const g = group(root);
    disc(
      g,
      new T.MeshBasicMaterial({ color: wine, transparent: true, opacity: 0.247, depthWrite: false }),
      0,
      0,
      0,
      0.478,
      0.003,
    ).castShadow = false;
    return g;
  });
  const fx = particles(root, night, low);
  const props = new Map();
  function prop(key) {
    if (!props.has(key)) {
      const g = food(null, key);
      fuse(g).castShadow = false;
      props.set(key, g);
    }
    return props.get(key);
  }
  function held(g, key) {
    if (g.userData.item === key) return;
    g.userData.item = key;
    g.clear();
    if (key) g.add(prop(key).clone());
  }
  function plating(g, o) {
    if (o.taken || ready(o) || o.parts.length < 2) {
      held(g, o.taken ? null : ready(o) ? o.dish : o.parts[0]);
      return;
    }
    const key = o.parts.join("+");
    if (g.userData.item === key) return;
    g.userData.item = key;
    g.clear();
    o.parts.forEach((item, i) => {
      const mesh = prop(item).clone();
      mesh.position.x = i ? 0.189 : -0.189;
      mesh.scale.setScalar(0.621);
      g.add(mesh);
    });
  }
  const trays = state.stations
    .filter((s) => ["shelf", "a", "b", "belt"].includes(s.key))
    .map((s) => {
      const group3 = group(root, s.x, s.key === "belt" ? 0.815 : 1.133, s.z);
      return { index: state.stations.indexOf(s), group3 };
    });
  const flights = [];
  let time = 0;
  function react(e) {
    if (reduced) return;
    if (e.kind === "toss") {
      const obj = prop(e.item).clone();
      root.add(obj);
      flights.push({ obj, e, start: time });
    } else if (["fever", "serve", "chop", "sizzle", "dash", "done"].includes(e.kind)) fx.burst(e.x, e.z, e.kind);
  }
  function render(dt, mode, alpha, previous) {
    const idle = mode === "ready";
    const elapsed = mode === "play" || idle ? dt : 0;
    if (!reduced) time += elapsed * (state.fever ? 1.26 : 1);
    const bridge = previous.bridge + (state.bridge - previous.bridge) * alpha;
    for (const animate of animated) animate(time, state, bridge);
    for (const bulb of lamps) bulb.material.emissive.set(state.fever ? 0xffab18 : night ? 0xb7350a : 0x4f1002);
    for (const { index, group3 } of trays) {
      const s = state.stations[index],
        o = state.orders[s.key === "a" ? 0 : 1];
      group3.position.z = s.key === "belt" ? -bridge : s.z;
      if (s.key === "a" || s.key === "b") plating(group3, o);
      else held(group3, s.item);
    }
    for (let i = 0; i < chefs.length; i++) {
      const rig = chefs[i];
      const p = state.chefs[i],
        last = previous[i];
      const x = last.x + (p.x - last.x) * alpha,
        z = last.z + (p.z - last.z) * alpha;
      const y = level === 1 && Math.abs(x) < 0.644 ? 0.237 : 0.048;
      rig.root.position.set(x, y, z);
      const size = idle ? 1.41 : 1;
      rig.root.scale.setScalar(size);
      shadows[i].position.set(x, y - 0.006, z);
      shadows[i].scale.set(size, 1, size * 0.802);
      const delta = Math.atan2(p.dx, p.dz) - last.angle;
      rig.pose(time, p, idle, reduced, last.angle + alpha * Math.atan2(Math.sin(delta), Math.cos(delta)));
      held(rig.carry, p.task ? null : p.hand);
      if (!reduced && p.moving && Math.floor(time * 13) !== Math.floor((time - elapsed) * 13)) {
        // Dash dust uses the same fixed-size particle pool as cooking.
        if (p.dash) fx.burst(x, z, "dash");
        else fx.dust(x - p.dx * 0.264, z - p.dz * 0.264);
      }
    }
    for (let i = flights.length - 1; i >= 0; i--) {
      const { obj, start, e } = flights[i],
        u = Math.min(1, (time - start) * 3.438);
      obj.position.set(e.x + (e.tx - e.x) * u, 1 + 6 * u * (1 - u), e.z + (e.tz - e.z) * u);
      obj.rotation.z = u * tau;
      if (u === 1) {
        root.remove(obj);
        flights.splice(i, 1);
      }
    }
    if (idle && !reduced && Math.floor(time * 14) !== Math.floor((time - elapsed) * 14)) {
      for (const rig of chefs) {
        const point = rig.root.localToWorld(new T.Vector3(0.35, 0.542, 0.92));
        fx.burst(point.x, point.z, "sizzle");
      }
    }
    if (!reduced) fx.update(elapsed, time, state);
    else fx.update(0, 0, state);
    const tilt = idle ? 0.65 : 0.93;
    const orbit = idle ? 0.129 + 0.089 * Math.sin(time * 0.325) : 0;
    const height = Math.max(idle ? 8.82 : 10.9, (idle ? 15.47 : 14.68) / camera.aspect);
    const distance = height / (2 * Math.tan(0.266));
    const aim = idle ? 0.86 : 0.98;
    camera.fov = (0.532 * 180) / Math.PI;
    camera.position.set(
      Math.sin(orbit) * distance * Math.cos(tilt),
      aim + distance * Math.sin(tilt),
      Math.cos(orbit) * distance * Math.cos(tilt),
    );
    camera.lookAt(0, aim, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    quad.quaternion.copy(camera.quaternion);
    for (let i = 0; i < glows.length; i++) {
      const { parent, offset, size } = glows[i];
      quad.position.copy(offset).applyQuaternion(parent.quaternion).add(parent.position);
      quad.scale.set(size, size, 1);
      quad.updateMatrix();
      halos.setMatrixAt(i, quad.matrix);
    }
    halos.instanceMatrix.needsUpdate = true;
  }
  function reset(n) {
    for (const rig of chefs) rig.dress(n);
    for (const f of flights) root.remove(f.obj);
    flights.length = 0;
    time = 0;
    fx.clear();
  }
  function dispose() {
    const resources = new Set();
    for (const obj of [root, ...props.values()])
      obj.traverse((o) => {
        if (!o.material) return;
        if (o.isInstancedMesh) resources.add(o);
        if (o.skeleton) resources.add(o.skeleton);
        resources.add(o.material);
        resources.add(o.geometry);
        for (const k of ["map", "normalMap", "roughnessMap"]) if (o.material[k]) resources.add(o.material[k]);
      });
    for (const obj of resources) obj.dispose();
    key.shadow.dispose();
    scene.remove(root);
    scene.environment = null;
  }
  return { render, react, reset, dispose };
}
