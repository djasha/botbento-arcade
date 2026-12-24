import * as T from "three";
import { art, group, box, disc, ball, hoop, line, fuse, lantern, food, wine, red, gold, cream, teal } from "./assets.js";
import { batchRig } from "../../rig-batch.js";
import { chef } from "./chefs.js";
import { supplies, ready, recipes, nearest, guides } from "./sim.js";

const dark = 0x392538,
  wood = 0x9d4625,
  light = 0xffbd65,
  navy = 0x143950;
const tau = Math.PI * 2,
  white = new T.Color(0xffffff);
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

// One draw for every spark, puff, petal and splash. Each particle has its own
// size, color and fade. Nothing is allocated after setup.
const tints = [red, teal, gold, cream, 0xff7cb3, 0xffd98a, 0xffffff, 0x79be3e, 0xb7a9b8, 0xff9bbb].map((c) => new T.Color(c));
const GOLD = 2,
  CREAM = 3,
  PINK = 4,
  SPARK = 5,
  STEAM = 6,
  LEAF = 7,
  SMOKE = 8,
  PETAL = 9;
function particles(parent, night, low, map) {
  const count = low ? 90 : 220;
  const geo = new T.BufferGeometry(),
    positions = new T.BufferAttribute(new Float32Array(count * 3), 3),
    colors = new T.BufferAttribute(new Float32Array(count * 4), 4),
    sizes = new T.BufferAttribute(new Float32Array(count), 1);
  geo.setAttribute("position", positions);
  geo.setAttribute("color", colors);
  geo.setAttribute("aSize", sizes);
  const mat = new T.PointsMaterial({ size: 1, map, vertexColors: true, transparent: true, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float aSize;\n" + shader.vertexShader.replace("gl_PointSize = size;", "gl_PointSize = size * aSize;");
  };
  const points = new T.Points(geo, mat);
  points.frustumCulled = false;
  parent.add(points);
  const parts = Array.from({ length: count }, () => ({
    x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, life: 0, span: 1, gravity: 0, size: 0, grow: 0, alpha: 1,
  }));
  let cursor = 0,
    last = -1;
  function spawn(x, y, z, dx, dy, dz, life, tint, gravity, size, grow, alpha) {
    const i = cursor++ % count,
      a = parts[i],
      c = tints[tint];
    a.x = x;
    a.y = y;
    a.z = z;
    a.dx = dx;
    a.dy = dy;
    a.dz = dz;
    a.life = a.span = life;
    a.gravity = gravity;
    a.size = size;
    a.grow = grow;
    a.alpha = alpha;
    colors.setXYZ(i, c.r, c.g, c.b);
  }
  /** `turn` is the way the chef faces, so effects leave the counter side. */
  function burst(x, z, kind, turn = 0) {
    const fx = Math.sin(turn),
      fz = Math.cos(turn);
    if (kind === "chop") {
      for (let i = 0; i < 6; i++) {
        const a = turn + (i - 2.5) * 0.55;
        spawn(x + fx * 0.72, 1.14, z + fz * 0.72, 1.3 * Math.sin(a), 1.7 + (i % 3) * 0.6, 1.3 * Math.cos(a), 0.36, i % 2 ? CREAM : LEAF, 9, 0.17, 0, 1);
      }
    } else if (kind === "wok") {
      // Three pieces leave the pan and fall back in, over a spit of sparks.
      for (let i = 0; i < 3; i++)
        spawn(x + fx * 0.7 + (i - 1) * 0.13, 1.08, z + fz * 0.7, (1 - i) * 0.22, 3.3 + i * 0.3, 0, 0.6, [0, GOLD, LEAF][i], 11, 0.3, 0, 1);
      for (let i = 0; i < 4; i++) {
        const a = i * 2.4 + cursor;
        spawn(x + fx * 0.72, 1, z + fz * 0.72, 1.1 * Math.sin(a), 1.4 + (i % 3) * 0.5, 1.1 * Math.cos(a), 0.34, SPARK, 5, 0.13, 0, 1);
      }
    } else if (kind === "pot") {
      for (let i = 0; i < 3; i++)
        spawn(x + fx * 0.72 + (i - 1) * 0.16, 1.24, z + fz * 0.72, (i - 1) * 0.14, 0.85, 0, 0.8, STEAM, 0, 0.34, 0.6, 0.42);
    } else if (kind === "dash" || kind === "land") {
      for (let i = 0; i < 6; i++) {
        const a = turn + Math.PI + (i - 2.5) * (kind === "dash" ? 0.3 : 1.05);
        spawn(x, 0.16, z, 1.6 * Math.sin(a), 0.5 + (i % 3) * 0.2, 1.6 * Math.cos(a), 0.4, CREAM, 0, 0.26, 0.5, 0.62);
      }
    } else if (kind === "expire") {
      for (let i = 0; i < 9; i++) spawn(x, 1.2, z, 0.8 * Math.sin(i * 2.4), 0.8 + (i % 3) * 0.25, 0.8 * Math.cos(i * 2.4), 0.85, SMOKE, 0, 0.4, 0.7, 0.6);
    } else {
      const n = kind === "fever" ? 48 : kind === "star" ? 30 : kind === "serve" ? 22 : 8;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          v = 0.6 + (i % 7) * 0.38;
        spawn(x, 1.22, z, v * Math.sin(a), 1.4 + (i % 5) * 0.9, v * Math.cos(a), 0.62 + (i % 3) * 0.12, n < 9 || kind === "star" ? (i % 3 ? GOLD : STEAM) : i % 5, 8, n < 9 ? 0.18 : 0.24, 0, 1);
      }
    }
  }
  function dust(x, z) {
    spawn(x, 0.13, z, 0.05, 0.34, 0.12, 0.4, CREAM, 0, 0.17, 0.35, 0.55);
  }
  function sweat(x, z, i) {
    spawn(x + (i % 2 ? 0.34 : -0.34), 1.52, z, i % 2 ? 0.7 : -0.7, 1.1, 0.1, 0.42, STEAM, 6, 0.14, 0, 0.9);
  }
  function clear() {
    for (const a of parts) a.life = 0;
    last = -1;
  }
  function update(dt, t, state) {
    const beat = Math.floor(t * 9);
    if (beat !== last && dt) {
      last = beat;
      if (night) spawn(8 * Math.sin(last * 2.399), 5, 5 * Math.cos(last * 1.27), 0.45, -1.43, 0.125, 3.55, PETAL, 0, 0.17, 0, 1);
      for (let i = 0; i < state.stations.length; i++) {
        const s = state.stations[i],
          wok = s.key === "wok";
        if (!wok && s.key !== "rice" && s.key !== "pot") continue;
        // Steam widens and thins as it climbs. The wok adds an ember.
        const a = last * 2.4 + i;
        if ((last + i) % 2) spawn(s.x + Math.cos(a) * 0.2, 1.42, s.z + Math.sin(a) * 0.16, 0.12, 0.66, 0.02, 1.25, STEAM, 0, 0.3, 0.52, 0.3);
        else if (wok) spawn(s.x + Math.cos(a) * 0.3, 1.36, s.z + Math.sin(a) * 0.26, 0.1, 0.9, 0, 0.6, SPARK, 0, 0.11, 0, 1);
      }
      if (state.fever) spawn(5.6 * Math.sin(last * 1.9), 0.4, 3.4 * Math.cos(last * 2.7), 0, 1.5, 0, 1.7, last % 2 ? GOLD : PINK, 0, 0.19, 0, 0.9);
    }
    for (let i = 0; i < count; i++) {
      const a = parts[i];
      if (a.life <= 0) {
        positions.setXYZ(i, 0, -40, 0);
        continue;
      }
      a.life -= dt;
      a.dy -= a.gravity * dt;
      a.x += a.dx * dt;
      a.y += a.dy * dt;
      a.z += a.dz * dt;
      const u = Math.max(0, a.life / a.span);
      positions.setXYZ(i, a.x, a.y, a.z);
      sizes.setX(i, a.size + a.grow * (1 - u));
      colors.setW(i, a.alpha * Math.min(1, u * 2.4));
    }
    positions.needsUpdate = sizes.needsUpdate = colors.needsUpdate = true;
  }
  return { burst, update, dust, sweat, clear };
}

// Square frames around counters, drawn as one instanced mesh: one per chef for
// the counter in reach, and a pulsing gold one on each useful next step.
const FRAMES = 8;
function highlights(parent) {
  const geometry = new T.TorusGeometry(Math.SQRT1_2, 0.021, 4, 4).rotateZ(Math.PI / 4).rotateX(Math.PI / 2);
  const mesh = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color: 0xffffff }), FRAMES);
  mesh.frustumCulled = false;
  const obj = new T.Object3D();
  for (let i = 0; i < FRAMES; i++) mesh.setColorAt(i, white);
  parent.add(mesh);
  let n = 0;
  return {
    mesh,
    add(s, z, grow, color) {
      if (n >= FRAMES) return;
      const belt = s.key === "belt",
        side = Math.abs(s.x) > 5;
      obj.position.set(s.x, belt ? 0.82 : 0.945, z);
      obj.scale.set((belt ? 0.93 : side ? 1.42 : 1.52) + grow, 2.2, (belt ? 0.92 : 1.43) + grow);
      obj.updateMatrix();
      mesh.setMatrixAt(n, obj.matrix);
      mesh.setColorAt(n++, color);
    },
    done() {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      n = 0;
    },
  };
}

export function buildWorld(scene, camera, state, players, stars, low, reduced, you = -1) {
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
  const frames = highlights(root);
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
    // Tools, trims and accessories share the skin. Hidden ones have no size.
    const skin = batchRig(rig.root, () => true, new T.MeshStandardMaterial({ vertexColors: true }));
    skin.castShadow = skin.receiveShadow = !low;
  }
  const shadows = new T.InstancedMesh(
    new T.CylinderGeometry(0.478, 0.478, 0.003, 20),
    new T.MeshBasicMaterial({ color: wine, transparent: true, opacity: 0.247, depthWrite: false }),
    2,
  );
  shadows.frustumCulled = false;
  root.add(shadows);
  const fx = particles(root, night, low, falloff);
  // Every food is built before the shift, so no first use drops a frame.
  const dishes = Object.keys(recipes);
  const foods = new Map(),
    edible = new T.MeshStandardMaterial({ vertexColors: true });
  for (const key of [...supplies, "salmon", "peeled", "tempura", "broth", ...dishes])
    foods.set(key, fuse(food(null, key), edible).geometry);
  // A slot shows up to two foods by swapping geometry on the same two meshes.
  function slot(parent, x, y, z) {
    const g = group(parent, x, y, z);
    const meshes = [0, 1].map(() => {
      const m = new T.Mesh(foods.get("rice"), edible);
      m.receiveShadow = true;
      m.visible = false;
      g.add(m);
      return m;
    });
    return { group: g, meshes, code: null, born: -10 };
  }
  function fill(s, one, two) {
    s.born = one || two ? clock : -10;
    for (let i = 0; i < 2; i++) {
      const key = i ? two : one,
        m = s.meshes[i];
      m.visible = !!key;
      if (!key) continue;
      m.geometry = foods.get(key);
      m.position.x = two ? (i ? 0.189 : -0.189) : 0;
      m.scale.setScalar(two ? 0.621 : 1);
    }
  }
  function held(s, key) {
    if (s.code === key) return;
    s.code = key;
    fill(s, key);
  }
  function plating(s, o) {
    const code = o.id * 8 + (o.taken ? 7 : o.parts.length);
    if (s.code === code) return;
    s.code = code;
    if (o.taken) fill(s);
    else if (ready(o)) fill(s, o.dish);
    else fill(s, o.parts[0], o.parts[1]);
  }
  // Food lands with a small plop.
  function settle(s) {
    const u = clock - s.born;
    s.group.scale.setScalar(reduced || u > 0.5 ? 1 : 1 + 0.3 * Math.exp(-9 * u) * Math.cos(19 * u));
  }
  const trays = state.stations
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => ["shelf", "a", "b", "belt"].includes(s.key))
    .map(({ s, index }) => ({ index, busy: false, slot: slot(root, s.x, s.key === "belt" ? 0.815 : 1.133, s.z) }));
  const hands = chefs.map((rig) => slot(rig.carry, 0, 0, 0));
  const flights = [0, 1, 2, 3].map(() => {
    const mesh = new T.Mesh(foods.get("rice"), edible);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, live: false, start: 0, x: 0, z: 0, tx: 0, tz: 0, chef: -1, tray: null };
  });
  const FLIGHT = 0.27;
  const views = [0, 1].map(() => ({ x: 0, z: 0, angle: 0 }));
  const aims = [0, 1].map((i) => ({ station: null, born: 0, color: new T.Color(players[i].accent) }));
  const lit = new T.Color(),
    guide = new T.Color(0xffd23f),
    spot = new T.Vector3();
  // `time` drives scenery and quickens in fever. `clock` is plain seconds.
  let time = 0,
    clock = 0;
  /** Called on the first frame drawn after the event. */
  function react(e) {
    if (reduced) return;
    const rig = chefs[e.slot],
      turn = rig ? Math.atan2(state.chefs[e.slot].dx, state.chefs[e.slot].dz) : 0;
    switch (e.kind) {
      case "toss": {
        const f = flights.find((q) => !q.live);
        rig.bump(-2.4);
        if (!f) return;
        f.live = f.mesh.visible = true;
        f.mesh.geometry = foods.get(e.item);
        f.start = clock;
        f.x = e.x;
        f.z = e.z;
        f.tx = e.tx;
        f.tz = e.tz;
        f.chef = e.to ?? -1;
        f.tray = f.chef < 0 ? trays.find((q) => state.stations[q.index].x === e.tx && state.stations[q.index].key === e.at) : null;
        if (f.tray) f.tray.busy = true;
        return;
      }
      case "chop":
        return fx.burst(e.x, e.z, "chop", turn);
      case "sizzle":
        return fx.burst(e.x, e.z, e.at, turn);
      case "dash":
        rig.bump(-3);
        return fx.burst(e.x, e.z, "dash", turn);
      case "pick":
      case "plate":
      case "swap":
        return rig.bump(1.9);
      case "done":
        rig.bump(-2.2);
        return fx.burst(e.x, e.z, "done");
      case "miss":
        return rig.bump(1.2);
      case "serve":
        rig.cheer(0.72);
        return fx.burst(e.x, e.z, "serve");
      case "star":
        for (const c of chefs) c.cheer(1.1);
        return fx.burst(e.x, e.z, "star");
      case "fever":
        for (const c of chefs) c.cheer(1.1);
        return fx.burst(e.x, e.z, "fever");
      case "expire":
        return fx.burst(e.x, e.z, "expire");
    }
  }
  const lens = { lift: 0 };
  function render(dt, mode, alpha, previous, cpu = -1) {
    const idle = mode === "ready";
    const elapsed = mode === "play" || idle ? dt : 0;
    clock += elapsed;
    if (!reduced) time += elapsed * (state.fever ? 1.26 : 1);
    const bridge = previous.bridge + (state.bridge - previous.bridge) * alpha;
    for (let i = 0; i < animated.length; i++) animated[i](time, state, bridge);
    for (let i = 0; i < lamps.length; i++) lamps[i].material.emissive.set(state.fever ? 0xffab18 : night ? 0xb7350a : 0x4f1002);
    for (let i = 0; i < trays.length; i++) {
      const tray = trays[i],
        s = state.stations[tray.index];
      tray.slot.group.position.z = s.key === "belt" ? -bridge : s.z;
      // The counter keeps its old look until a thrown item touches down.
      if (!tray.busy) {
        if (s.key === "a" || s.key === "b") plating(tray.slot, state.orders[s.key === "a" ? 0 : 1]);
        else held(tray.slot, s.item);
      }
      settle(tray.slot);
    }
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i],
        last = previous[i],
        v = views[i];
      v.x = last.x + (p.x - last.x) * alpha;
      v.z = last.z + (p.z - last.z) * alpha;
      // Turning takes a few frames instead of one tick.
      const goal = Math.atan2(p.dx, p.dz) - v.angle;
      v.angle += Math.atan2(Math.sin(goal), Math.cos(goal)) * (reduced || !dt ? 1 : 1 - Math.exp(-dt * 19));
    }
    // Chefs pass through each other in the rules. Draw them side by side.
    const near = idle ? 0 : Math.max(0, 0.62 - Math.sqrt((views[0].x - views[1].x) ** 2 + (views[0].z - views[1].z) ** 2)) / 2;
    if (near) {
      views[0].z -= near;
      views[1].z += near;
    }
    const late = state.orders[0].ticks < 600 || state.orders[1].ticks < 600;
    for (let i = 0; i < 2; i++) {
      const rig = chefs[i],
        p = state.chefs[i],
        { x, z, angle } = views[i];
      const y = level === 1 && Math.abs(x) < 0.644 ? 0.237 : 0.048;
      const size = idle ? 1.41 : 1;
      rig.root.position.set(x, y, z);
      rig.root.scale.setScalar(size);
      quad.position.set(x, y - 0.006, z);
      quad.quaternion.identity();
      quad.scale.set(size, 1, size * 0.802);
      quad.updateMatrix();
      shadows.setMatrixAt(i, quad.matrix);
      // Glance at the other chef, more openly while standing still.
      const mate = views[1 - i],
        away = Math.atan2(mate.x - x, mate.z - z) - angle;
      const look = idle || reduced ? 0 : Math.sin(away) * (Math.cos(away) > -0.3 ? 1 : 0) * (p.moving ? 0.4 : 1);
      rig.pose(time, p, idle, reduced, angle, elapsed, alpha, state.fever ? 2 : 1, late && !idle ? 1 : 0, look);
      let coming = false;
      for (let j = 0; j < flights.length; j++) coming ||= flights[j].live && flights[j].chef === i;
      held(hands[i], p.task || coming ? null : p.hand);
      settle(hands[i]);
      if (reduced) continue;
      if (p.moving && !idle && Math.floor(time * 13) !== Math.floor((time - elapsed) * 13)) fx.dust(x - p.dx * 0.264, z - p.dz * 0.264);
      if (late && !idle && Math.floor(time * 2.6 + i * 0.5) !== Math.floor((time - elapsed) * 2.6 + i * 0.5))
        fx.sweat(x, z, Math.floor(time * 2.6) + i);
    }
    shadows.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      if (!f.live) continue;
      const u = Math.min(1, (clock - f.start) / FLIGHT);
      // Home in on a walking teammate or the moving belt.
      const tx = f.chef < 0 ? f.tx : views[f.chef].x,
        tz = f.chef < 0 ? (state.stations[f.tray?.index]?.key === "belt" ? -bridge : f.tz) : views[f.chef].z;
      f.mesh.position.set(f.x + (tx - f.x) * u, 0.95 + 5.6 * u * (1 - u), f.z + (tz - f.z) * u);
      f.mesh.rotation.set(0, u * 2.2, u * tau);
      if (u < 1) continue;
      f.live = f.mesh.visible = false;
      if (f.tray) f.tray.busy = false;
      else {
        chefs[f.chef].bump(3.1);
        fx.burst(tx, tz, "land");
      }
    }
    // Counter frames. The assistant never lights one up.
    if (mode === "play" && !state.finished) {
      const beat = reduced ? 0 : 0.5 + 0.5 * Math.sin(clock * 5.5);
      for (let i = 0; i < 2; i++) {
        const p = state.chefs[i];
        if (i === cpu || (you >= 0 && i !== you)) continue;
        for (let j = 0; j < state.stations.length; j++) {
          const s = state.stations[j];
          if (guides(state, p, s)) frames.add(s, s.key === "belt" ? -bridge : s.z, 0.1 + 0.07 * beat, guide);
        }
      }
      for (let i = 0; i < 2; i++) {
        if (i === cpu) continue;
        const aim = aims[i],
          s = nearest(state, state.chefs[i]) ?? null;
        if (s !== aim.station) {
          aim.station = s;
          aim.born = clock;
        }
        if (!s) continue;
        const pop = reduced ? 0 : 0.22 * Math.exp(-(clock - aim.born) * 14);
        frames.add(s, s.key === "belt" ? -bridge : s.z, pop - (i && aims[0].station === s && cpu !== 0 ? 0.13 : 0), lit.copy(aim.color).lerp(white, pop * 2));
      }
    }
    frames.done();
    if (idle && !reduced && Math.floor(time * 5) !== Math.floor((time - elapsed) * 5)) {
      for (const rig of chefs) {
        rig.root.localToWorld(spot.set(0.35, 0.542, 0.2));
        fx.burst(spot.x, spot.z, "wok", 0);
      }
    }
    fx.update(reduced ? 0 : elapsed, time, state);
    const tilt = idle ? 0.65 : 0.93;
    const orbit = idle ? 0.129 + 0.089 * Math.sin(time * 0.325) : 0;
    // Step back and look higher when tickets sit lower. The front counter stays
    // where it was on screen.
    const across = (idle ? 15.47 : 14.68) / camera.aspect,
      close = Math.max(idle ? 8.82 : 10.9, across);
    const height = idle ? close : Math.max(10.9 * (1 + 1.15 * lens.lift), across);
    const distance = height / (2 * Math.tan(0.266));
    const aim = idle ? 0.86 : 0.98 + ((height - close) * 0.41) / Math.cos(tilt);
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
    chefs.forEach((rig, i) => {
      rig.dress(n, players[i].custom);
      rig.rest();
      views[i].angle = Math.atan2(state.chefs[i].dx, state.chefs[i].dz);
      aims[i].station = null;
    });
    for (const f of flights) f.live = f.mesh.visible = false;
    for (const tray of trays) tray.busy = false;
    time = clock = 0;
    fx.clear();
  }
  function dispose() {
    const resources = new Set();
    for (const g of foods.values()) resources.add(g);
    root.traverse((o) => {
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
  return { render, react, reset, dispose, views, lens };
}
