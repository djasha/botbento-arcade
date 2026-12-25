import * as T from "three";
import { detailPalette } from "../../world-craft.js";
import { rimLight } from "../../pbr-craft.js";
import { cookware, lanternLight, noren } from "./finish.js";
import { art, group, box, disc, ball, hoop, line, fuse, rigid, lantern, food, plated, wine, red, gold, cream, teal } from "./assets.js";
import { batchRig } from "../../rig-batch.js";
import { movingParts, capacity } from "./batch.js";
import { buildCustomers } from "./customers.js";
import { chef, highFives, FIVE } from "./chefs.js";
import { nooks, TABLE } from "./dining.js";
import { sakura } from "./sakura.js";
import { islets, tide } from "./islets.js";
import { counter, station, nook, CANDLE, LANTERNS, SET, dark, wood, light, navy } from "./props.js";
import { counters, harbor, steam } from "./harbor.js";
import { buildKit } from "./wings.js";
import { ready, recipes, nearest, guides } from "./sim.js";
import { base, bins, isFresh, steps } from "./bistro.js";

const tau = Math.PI * 2,
  white = new T.Color(0xffffff);
function surface(name, color, repeat = 1) {
  const maps = art()?.maps[name];
  const m = new T.MeshStandardMaterial({
    color,
    metalness: name === "steel" ? 0.61 : 0,
    roughness: name === "steel" ? .35 : name === "cedar" ? .49 : .85,
    ...(maps ?? {}),
    normalScale: new T.Vector2(0.38, 0.38),
  });
  if (maps)
    for (const key of ["map", "normalMap", "roughnessMap"]) {
      m[key] = maps[key].clone();
      m[key].repeat.set(repeat, repeat);
      m[key].needsUpdate = true;
    }
  if (name === "cedar") {
    // Pale hinoki over the original cedar normal, color and roughness maps.
    // Staggered joints and grain remain visible in the map-free offline build.
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec2 board;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\nboard = position.xz;");
      shader.fragmentShader = "varying vec2 board;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        #ifdef USE_MAP
          diffuseColor.rgb = diffuseColor.rgb * .88 + vec3(.31,.165,.078);
        #endif
        vec2 plank = board * vec2(1.55, .27);
        plank.y += floor(plank.x) * .47;
        vec2 seam = abs(fract(plank) - .5);
        vec2 edge = smoothstep(vec2(.5) - fwidth(plank) * 1.3, vec2(.5), seam);
        float grain = sin(53. * board.x + 1.4 * sin(board.y * 2. + board.x));
        diffuseColor.rgb *= .98 + .023 * grain + .045 * sin(floor(plank.x) * 4.) - .23 * max(edge.x, edge.y);
      `);
    };
  }
  return m;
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
  fuse(g).castShadow = false;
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
function pavilion(g, level, curtains) {
  for (const i of [-1, 1]) {
    for (const x of [1.005, 5.834]) {
      box(g, wood, i * x, 1.226, -3.73, 0.176, 2.82, 0.19, 0.038);
      box(g, gold, i * x, 1.664, -3.73, 0.192, 0.094, 0.213);
    }
    box(g, red, i * 3.402, 2.54, -3.73, 5.177, 0.159, 0.243, 0.053);
    for (let j = 0; j < 5; j++) {
      const x = i * (1.473 + j * 0.958);
      const c = level === 1 ? 0x15957d : j % 2 ? 0xc22c38 : 0xf14f31;
      box(curtains, c, x, 2.103, -3.73, 0.928, 0.775, 0.077, 0.039);
      box(curtains, gold, x, 1.799, -3.678, 0.879, 0.027, 0.026);
      if (j % 2 === 0) badge(curtains, x, 2.166, -3.68, cream);
    }
    box(g, wine, i * 1.003, 1.12, -3.738, 0.226, 1.926, 0.257);
  }
  box(g, wine, 0, 2.684, -3.73, 12.387, 0.194, 0.443, 0.078);
  box(g, gold, 0, 2.784, -3.73, 12.376, 0.04, 0.476);
  box(g, navy, 0, 2.916, -3.73, 12.561, 0.247, 0.622, 0.068);
  for (let i = -22; i <= 22; i++) disc(g, 0x2c626f, i * 0.276, 3.029, -3.715, 0.076, 0.686, 0.091, 8).rotation.x = 1.571;
}

function surroundings(g, p, level, animated, grand, dusk, low, mood) {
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
    // As with the sea, shade the paving only where the stalls leave it visible.
    // It is matt and dark, so it keeps its grain and joints but skips the
    // reflections. That pays for the blossom above it.
    const { color, map, normalMap, normalScale } = surface("stone", 0xc0a2b8, 9);
    const stone = new T.MeshLambertMaterial({ color, map, normalMap, normalScale });
    const paving = box(p, stone, 0, -1.108, 0, 64, 0.441, 64);
    paving.castShadow = false;
    paving.renderOrder = 2;
    for (const i of [-1, 1]) {
      for (let j = -2; j <= 2; j++) roof(g, i * 11.535, j * 4.562);
      sakura(g, i * 8.68, -1.726, i);
      sakura(g, i * 7.64, 6.81, i * 2);
    }
    for (let j = -2; j <= 2; j++) roof(g, j * 4.596, -9.361);
    return;
  }
  animated.push(harbor(p, dusk, mood));
  islets(g, grand, low);
  // The bistro grows out over this water, so only the lone stall moors boats.
  for (const i of grand ? [] : [-1, 1]) {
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
}

function kitchen(g, p, level, stations, animated, grand, detail, sun) {
  box(g, wine, 0, -0.392, 0, 12.63, 0.652, 8.233, 0.143);
  box(g, wood, 0, -0.124, 0, 12.512, 0.279, 8.144, 0.075);
  const floor = box(
    p,
    surface(level === 1 ? "tile" : "cedar", level === 1 ? 0xffecbb : 0xffd7a1, 2),
    0,
    -0.041,
    0,
    12.301,
    0.131,
    7.965,
  );
  // Let depth testing skip the PBR textures under the counters and chefs.
  floor.material.name = level === 1 ? "Porcelain tile" : "Lacquered cedar";
  detail(floor.material, level === 1 ? "plaster" : "wood", { project: "position.zx", scale: .7, bump: .36, cavity: .52 });
  floor.renderOrder = 1;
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
    if (s.key === "plot" || Math.abs(x) > 6) continue;
    const unit = group(g, x, 0, z);
    counter(unit, s, level === 2 ? 0xa93141 : teal, steel);
    // The bistro's machines and herbs change, so its kit dresses those counters.
    if (!grand || SET.includes(s.key)) station(group(unit, 0, 0.922, 0), s);
  }
  if (steel.children.length) {
    const top = surface("steel", 0xced6de);
    detail(top,"steel",{project:"position.xz",scale:1.85,bump:.67});
    fuse(steel, top).castShadow = false;
  }
  // Behind the service bell, the cedar arcade continues under the noren.
  const curtains = group(p, 0, 0, -2.71);
  pavilion(group(g, 0, 0, -2.71), level, curtains);
  noren(fuse(curtains), detail, sun, animated);
  box(g, wine, 0, -0.22, -5.21, 12.58, 0.46, 2.72);
  for (let i = 0; i < 8; i++)
    box(g, i % 2 ? 0xbc7044 : 0xcf8353, 0, 0.029, -4.065 - 0.33 * i, 12.46, 0.067, 0.317);
  box(g, level === 1 ? teal : 0xb53344, 0, 0.065, -4.82, 12.42, 0.006, 1.37);
  for (const s of [-1, 1]) {
    box(g, gold, 0, 0.069, -4.82 + s * 0.605, 12.42, 0.004, 0.032);
    for (let i = 0; i < 4; i++)
      box(g, gold, s * (2.4 + i), 0.07, -4.8, 0.14, 0.005, 0.14).rotation.y = 0.785;
  }
  const shades = group();
  for (const i of [-1, 1]) {
    for (const [x, z, y] of LANTERNS) {
      if (z > -4) {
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
      if (grand) continue;
      const lamp = lantern(shades, x * i, y, z);
      fuse(lamp);
      lamps.push(lamp);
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
    const track = group(p), bridge = group(track), belt = group(track);
    box(bridge, gold, 0, 0.132, 0, 1.228, 0.118, 1.473, 0.077);
    for (let j = -2; j <= 2; j++) box(bridge, wood, 0, 0.203, j * 0.282, 1.204, 0.051, 0.241);
    box(belt, teal, 0, 0.45, 0, 0.794, 0.62, 0.778, 0.09);
    box(belt, gold, 0, 0.76, 0, 0.884, 0.093, 0.869, 0.052);
    fuse(bridge);
    fuse(belt);
    const conveyor = batchRig(track, () => true, rigid(new T.MeshStandardMaterial({ vertexColors: true })));
    conveyor.castShadow = conveyor.receiveShadow = true;
    animated.push((t, state, z) => {
      bridge.position.z = z;
      belt.position.z = -z;
    });
  }
  return { lamps, shades };
}

// One draw for every spark, puff, petal and splash. Each particle has its own
// size, color and fade. Nothing is allocated after setup.
const tints = [red, teal, gold, cream, 0xff7cb3, 0xffd98a, 0xffffff, 0x79be3e, 0xb7a9b8, 0xff9bbb, 0x4cc3f7].map((c) => new T.Color(c));
const GOLD = 2,
  CREAM = 3,
  PINK = 4,
  SPARK = 5,
  STEAM = 6,
  LEAF = 7,
  SMOKE = 8,
  PETAL = 9,
  WATER = 10;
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
    } else if (kind === "splash") {
      // A sprinkle from the can, then a crown of drops off the soil.
      for (let i = 0; i < 9; i++) spawn(x + ((i % 3) - 1) * 0.28, 1.75 + (i % 2) * 0.12, z + (Math.floor(i / 3) - 1) * 0.24, 0, -1.2, 0, 0.36, WATER, 6, 0.17, 0, 0.95);
      for (let i = 0; i < 14; i++) {
        const a = i * 0.449;
        spawn(x + Math.sin(a) * 0.2, 0.8, z + Math.cos(a) * 0.18, 1.2 * Math.sin(a), 2.3 + (i % 3) * 0.5, 1.1 * Math.cos(a), 0.6, i % 4 ? WATER : STEAM, 9, 0.19, 0, 1);
      }
    } else if (kind === "harvest" || kind === "glory") {
      const n = kind === "glory" ? 40 : 20;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          v = 0.5 + (i % 5) * 0.34;
        spawn(x, 0.95, z, v * Math.sin(a), 2.2 + (i % 4) * 0.7, v * Math.cos(a), 0.75 + (i % 3) * 0.14, i % 3 ? GOLD : i % 2 ? LEAF : CREAM, 6.5, 0.22, 0, 1);
      }
    } else if (kind === "glint") {
      for (let i = 0; i < 5; i++) spawn(x + Math.sin(i * 2.4) * 0.45, 1 + (i % 3) * 0.3, z + Math.cos(i * 2.4) * 0.35, 0, 0.55, 0, 0.8, GOLD, 0, 0.2, -0.1, 1);
    } else if (kind === "five" || kind === "delight") {
      // A ring of sparks off two palms, or a few off a cleared table.
      const n = kind === "five" ? 26 : 9;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          v = (n > 9 ? 1.1 : 0.4) + (i % 4) * 0.42;
        spawn(x, n > 9 ? 1.62 : 0.8, z, v * Math.sin(a), 0.7 + (i % 5) * 0.52, v * Math.cos(a), 0.6 + (i % 3) * 0.16, [GOLD, PINK, CREAM, SPARK][i % 4], 3.4, i % 4 ? 0.2 : 0.29, 0, 1);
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
  function twinkle(x, y, z, i) {
    spawn(x + Math.sin(i * 2.4) * 0.34, y + (i % 3) * 0.1, z + Math.cos(i * 2.4) * 0.3, 0, 0.42, 0, 0.62, i % 3 ? GOLD : CREAM, 0, 0.17, -0.08, 1);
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
      if (state.camp?.tier === 3 && last % 2 === 0) {
        const side = last % 4 ? -1 : 1;
        const x = side * (7.8 + 2.1 * Math.sin(last * 2.4));
        const z = Math.sin(last * 1.37) * 4.1;
        spawn(x, 3.8, z, -side * 0.37, -0.77, 0.18, 4.5, PETAL, 0, 0.27, 0, 0.93);
        spawn(x, 0.48, -z, 0.12, 0.32, -0.09, 2.1, GOLD, 0, 0.22, -0.05, 1);
      }
      const a = last * 2.399;
      if (state.daily === "bloom" && !(low && last % 3)) {
        // Pollen drifts in off the garden and hangs in the sun.
        const wide = 6.4 + state.camp.tier * 1.5;
        spawn(wide * Math.sin(a) - 1, 0.7 + 1.3 * Math.abs(Math.cos(last * 1.7)), 4.2 * Math.cos(last * 1.13), 0.42, 0.16, 0.14 * Math.sin(last), 4.2, last % 4 ? SPARK : CREAM, 0, 1.15 + (last % 3) * 0.4, 0.2, 1);
      } else if (state.daily === "lantern" && last % 3 === 0) {
        // Paper lights rise from the bay around the deck.
        const side = last % 2 ? 1 : -1;
        spawn(side * (7 + (state.camp.tier - 1) * 1.9 + 2 * Math.abs(Math.sin(a))), -0.7, 5 * Math.cos(last * 1.27) - 1.4, 0.1, 0.62, 0, 5, last % 4 ? SPARK : GOLD, 0, 2.5, -0.8, 1);
      }
      for (let i = 0; i < state.stations.length; i++) {
        const s = state.stations[i],
          wok = s.key === "wok";
        if (s.off || (!wok && s.key !== "rice" && s.key !== "pot" && s.key !== "brew")) continue;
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
  return { burst, update, dust, sweat, twinkle, clear };
}

// Square frames around counters, drawn as one instanced mesh: one per chef for
// the counter in reach, and a pulsing gold one on each useful next step.
const FRAMES = 14;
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
        side = Math.abs(s.x) > 5 && Math.abs(s.z) < 2.5;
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
    night = level === 2,
    grand = !!state.camp,
    dusk = state.mode === "cozy";
  const detail = detailPalette(!low);
  const { background, environment, environmentIntensity, fog } = scene;
  const fov = camera.fov;
  const root = group(scene),
    fixed = group(root),
    animated = [];
  // How far the lantern festival has turned the light, from 0 to 1.
  const mood = { glow: 0 };
  scene.background = new T.Color(night ? 0x2e234a : dusk ? 0xffc39a : level === 1 ? 0x99d08c : 0x78dfec);
  const mist = new T.Fog(scene.background, 32, 70);
  scene.fog = mist;
  if (art()) {
    scene.environment = art().sky;
    scene.environmentIntensity = night ? 0.183 : 0.257;
  }
  const sky = new T.HemisphereLight(night ? 0xc9bbff : dusk ? 0xffe3d6 : 0xe0f3ff, night ? 0x8665aa : 0xf9b08c, night ? 0.957 : 1.217);
  root.add(sky);
  const key = new T.DirectionalLight(night ? 0xffb075 : dusk ? 0xffc27d : 0xffe4bf, night ? 1.322 : 1.546);
  key.position.set(-6, 10, 4);
  root.add(key);
  key.castShadow = !low;
  Object.assign(key.shadow.camera, { left: -8, right: 8, bottom: -6, top: 6, near: 0.5, far: 27 });
  if (grand) Object.assign(key.shadow.camera, { left: -11.5, right: 11.5, bottom: -7.5, top: 7.5, far: 32 });
  key.shadow.mapSize.set(1024, grand ? 640 : 768);
  key.shadow.normalBias = 0.021;
  key.shadow.bias = -0.00038;
  key.shadow.radius = 1.2;
  const rim = new T.DirectionalLight(0xc5eeff, night ? 1.263 : 0.69);
  rim.position.set(5, 4, -6);
  root.add(rim);
  const sun = rim.position.clone().normalize();
  // Radial billboards light the paper shades. A warm rim gives the
  // counters bounce light without evaluating a point light per lantern.
  if (night) {
    const bounce = new T.DirectionalLight(0xff7528, 0.53);
    bounce.position.set(0, 2, -3);
    root.add(bounce);
  }
  // Each light and its festival color. The lanterns themselves burn brighter.
  const evening = [[scene.background, 0xff9d70], [sky.color, 0xd9b8f5], [sky.groundColor, 0xd08aa0], [key.color, 0xffa257], [rim.color, 0xffb27a]].map(([color, to]) => [color, color.clone(), new T.Color(to)]);
  let lit = 0;
  function festival(dt, on) {
    const goal = on ? 1 : 0;
    if (lit === goal) return;
    lit = reduced || !clock ? goal : Math.abs(goal - lit) < 0.004 ? goal : lit + (goal - lit) * (1 - Math.exp(-dt * 2.2));
    mood.glow = lit;
    for (const [color, from, to] of evening) color.lerpColors(from, to, lit);
    sky.intensity = 1.217 - 0.2 * lit;
    key.intensity = 1.546 - 0.24 * lit;
    halos.material.color.setScalar(1 + 0.75 * lit);
  }
  const scenery = group(root);
  surroundings(scenery, root, level, animated, grand, dusk, low, mood);
  const inland = night || level === 1;
  const backdrop = fuse(scenery, inland ? new T.MeshLambertMaterial({ vertexColors: true }) : tide(scenery, animated));
  backdrop.castShadow = false;
  backdrop.receiveShadow = false;
  const { lamps: paper, shades } = kitchen(fixed, root, level, state.stations, animated, grand, detail, sun);
  const kit = grand ? buildKit(root, state) : null;
  const footprints = counters(root, key, low);
  animated.push(steam(root));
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
  const lamps = [];
  for (const lamp of paper) glow(lamp, 0, 0.21, 0.174, 2.96, night ? 0.86 : 0.372);
  if (kit) {
    lamps.push(kit.glow);
    for (const { g, size } of kit.lamps) glow(g, 0, 0.21, 0.174, 2.96 * size ** 0.4, dusk ? 0.62 : 0.42);
  }
  for (const s of state.stations) if (s.key === "wok" || s.key === "pass") glow(root, s.x, 1.53, s.z, 1.75, 0.494);
  if (paper.length && nooks(state)) {
    // Two lantern tables along the walkway join the kitchen's own meshes.
    const candles = group(shades);
    for (const i of [-1, 1]) {
      nook(group(fixed, i * TABLE.x, 0, TABLE.z), i);
      lantern(candles, i * CANDLE.x, CANDLE.y, CANDLE.z).scale.setScalar(CANDLE.size);
      glow(root, i * CANDLE.x, CANDLE.y + 0.05, CANDLE.z + 0.16, 1.7, night ? 0.8 : 0.42);
    }
    fuse(candles);
  }
  if (night) {
    const canopy = group(shades);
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
    fuse(canopy);
  }
  const countersMesh = fuse(fixed);
  countersMesh.castShadow = false;
  cookware(countersMesh, detail);
  if (kit) cookware(kit.skin, detail);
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
  const cooks = group(root);
  const chefs = players.map((p) => chef(cooks, p.accent, p.id, stars));
  if (paper.length) {
    root.add(shades);
    lamps.push(batchRig(shades, () => true, rigid(new T.MeshLambertMaterial({ vertexColors: true }))));
  }
  for (const m of lamps) {
    m.castShadow = false;
    lanternLight(m.material, sun);
  }
  const halos = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    transparent: true, map: falloff, blending: T.AdditiveBlending, depthWrite: false,
  }), glows.length);
  const quad = new T.Object3D();
  halos.frustumCulled = false;
  for (let i = 0; i < glows.length; i++)
    halos.setColorAt(i, new T.Color(0xff7b23).multiplyScalar(glows[i].opacity));
  root.add(halos);
  const depth = low ? null : rigid(new T.MeshDepthMaterial());
  // Both chefs keep independent pivots but share one colour and one shadow draw.
  const skin = batchRig(cooks, () => true, rigid(new T.MeshStandardMaterial({ vertexColors: true })));
  // Keep the lead chef as the animated mesh anchor. Attached skinning maps
  // both sets of world-space joints back into that moving frame.
  chefs[0].root.add(skin);
  rimLight(skin.material, { sun, tint: 0xffc882, strength: .56, power: 2.7, shadowed: false });
  skin.castShadow = skin.receiveShadow = !low;
  if (depth) skin.customDepthMaterial = depth;
  const shadows = new T.InstancedMesh(
    new T.PlaneGeometry(1.76, 1.76).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: wine, map: falloff, transparent: true, opacity: 0.74, depthWrite: false }),
    10,
  );
  shadows.frustumCulled = false;
  root.add(shadows);
  const fx = particles(root, night, low, falloff);
  // Every food is built before the shift, so no first use drops a frame.
  const dishes = Object.keys(recipes).map(plated);
  const foods = new Map(),
    edible = new T.MeshStandardMaterial({ vertexColors: true });
  for (const key of new Set([...bins, "salmon", "peeled", "tempura", "broth", ...Object.values(steps).map((s) => s[1]), "shiso", "scallion", "leaf", "yuzu", ...dishes]))
    foods.set(key, fuse(food(null, key), edible).geometry);
  // One skin for trays, hands, flying food and both departing diners.
  const foodParts = [], room = capacity(foods.values());
  function foodPart(parent) {
    const part = {
      node: group(parent), capacity: room, geometry: null,
      set(key) { this.geometry = key ? foods.get(key) : null; },
    };
    foodParts.push(part);
    return part;
  }
  function slot(parent, x, y, z) {
    const g = group(parent, x, y, z);
    const meshes = [foodPart(g), foodPart(g)];
    return { group: g, meshes, code: null, born: -10 };
  }
  function fill(s, one, two) {
    s.born = one || two ? clock : -10;
    for (let i = 0; i < 2; i++) {
      const key = i ? two : one,
        m = s.meshes[i];
      m.set(key);
      if (!key) continue;
      m.node.position.x = two ? (i ? 0.189 : -0.189) : 0;
      m.node.scale.setScalar(two ? 0.621 : 1);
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
    else if (ready(o)) fill(s, plated(o.dish));
    else fill(s, o.parts[0], o.parts[1]);
  }
  // Food lands with a small plop.
  function settle(s, size = 1) {
    const u = clock - s.born;
    s.group.scale.setScalar(size * (reduced || u > 0.5 ? 1 : 1 + 0.3 * Math.exp(-9 * u) * Math.cos(19 * u)));
  }
  const holders = grand
    ? [["shelf", -2.4, 3], ["a", 1.55, 3], ["b", 3.15, 3], ["shelf", 9.2, 1.7]]
    : state.stations.filter((s) => ["shelf", "a", "b", "belt"].includes(s.key)).map((s) => [s.key, s.x, s.z]);
  const trays = holders.map(([key, x, z]) => ({ key, x, station: null, busy: false, slot: slot(root, x, key === "belt" ? 0.815 : 1.133, z) }));
  const pans = kit ? kit.pans.map((at) => slot(root, ...at)) : [];
  let bound = null,
    burners = null;
  // A purchase or a new shift lays the counters out again.
  function bind() {
    bound = state.stations;
    footprints(bound);
    for (const t of trays) t.station = bound.find((s) => s.key === t.key && s.x === t.x) ?? null;
    burners = bound.find((s) => s.slots) ?? null;
  }
  const hands = chefs.map((rig) => slot(rig.carry, 0, 0, 0));
  const flights = [0, 1, 2, 3].map(() => {
    const part = foodPart(root);
    return { part, mesh: part.node, live: false, start: 0, x: 0, z: 0, tx: 0, tz: 0, chef: -1, tray: null };
  });
  const flightTicks = 0.27 * 60;
  const views = [0, 1].map(() => ({ x: 0, z: 0, angle: 0 }));
  const aims = [0, 1].map((i) => ({ station: null, born: 0, color: new T.Color(players[i].accent) }));
  const ring = new T.Color(),
    guide = new T.Color(0xffd23f),
    spot = new T.Vector3();
  // `time` drives scenery and quickens in fever. `clock` is plain seconds.
  let time = 0,
    clock = 0,
    lastTick = -1;
  /** Called on the first frame drawn after the event. */
  function react(e) {
    if (kit && e.kind === "water") kit.spray(e.plot);
    if (kit && e.kind === "steam") kit.steam();
    if (reduced) return;
    const bed = e.plot === undefined ? null : state.stations.find((s) => s.plot === e.plot);
    const rig = chefs[e.slot],
      turn = rig ? Math.atan2(state.chefs[e.slot].dx, state.chefs[e.slot].dz) : 0;
    switch (e.kind) {
      case "toss": {
        const f = flights.find((q) => !q.live);
        rig.bump(-2.4);
        if (!f) return;
        f.live = true;
        f.part.set(e.to !== undefined && state.chefs[e.to].orderId ? plated(e.item) : base(e.item));
        f.start = state.frame;
        f.x = e.x;
        f.z = e.z;
        f.tx = e.tx;
        f.tz = e.tz;
        f.chef = e.to ?? -1;
        f.tray = f.chef < 0 ? trays.find((q) => q.x === e.tx && q.key === e.at) : null;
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
      case "fry":
        rig.bump(1.9);
        return fx.burst(e.x, e.z, "wok", turn);
      case "steam":
        return fx.burst(e.x, e.z, "pot", Math.PI);
      case "ding":
        return fx.burst(e.x, e.z, "glint");
      case "plant":
        rig.bump(1.9);
        return fx.burst(bed.x, bed.z, "land");
      case "water":
        rig.bump(-1.6);
        return fx.burst(bed.x, bed.z, "splash");
      case "sprout":
      case "ripe":
        return fx.burst(e.x, e.z, "glint");
      case "harvest":
        rig.cheer(0.4);
        return fx.burst(bed.x, bed.z, "harvest");
      case "serve":
        rig.cheer(0.72);
        if (e.fresh || e.vip) fx.burst(e.x, e.z, "glory");
        if (e.critic) customers.salute(e.x, time);
        return fx.burst(e.x, e.z, "serve");
      case "star":
        for (const c of chefs) c.cheer(1.1);
        return fx.burst(e.x, e.z, "star");
      case "fever":
        for (const c of chefs) c.cheer(1.1);
        return fx.burst(e.x, e.z, "fever");
      case "five": {
        // Each chef turns a palm to the other, wherever they stand.
        for (let i = 0; i < 2; i++) {
          const a = views[i],
            b = views[1 - i];
          chefs[i].five(FIVE, Math.atan2(b.x - a.x, b.z - a.z) - a.angle);
          if (Math.hypot(b.x - a.x, b.z - a.z) > 2.4) fx.burst(a.x, a.z, "delight");
        }
        customers.cheer(e.x, e.z, time);
        return fx.burst(e.x, e.z, "five");
      }
      case "loved":
        return fx.burst(e.x, e.z, "glint");
      case "tip":
        return fx.burst(Math.sign(e.x) * TABLE.x, TABLE.z, "delight");
      case "expire":
        return fx.burst(e.x, e.z, "expire");
    }
  }
  const lens = { lift: 0, tickets: 0 };
  const fives = highFives(state);
  const customers = buildCustomers(root, state, camera, lens, reduced, foodPart, shadows);
  const meals = movingParts(root, "kitchen-food", foodParts, edible);
  rimLight(edible, { sun, tint: 0xffdb94, strength: .42, power: 2.4, shadowed: false });
  meals.mesh.receiveShadow = true;
  // How much world to show: the stall, the stall and its terrace, or all of it.
  const FRAMING = [null, { x: 0, w: 14.68 }, { x: -1.72, w: 18.1 }, { x: 0, w: 21.5 }];
  const shot = { x: 0, w: 14.68, pan: 0, tier: 0 };
  let party = 0,
    seen = 0,
    span = 0,
    side = 0;
  function frameShot(dt, idle, cpu) {
    if (state.phase !== "shop" || !seen) seen = state.camp.tier;
    const target = FRAMING[seen];
    const ease = shot.tier && !reduced ? 1 - Math.exp(-dt * 2.1) : 1;
    shot.tier = seen;
    shot.x += (target.x - shot.x) * ease;
    shot.w += (target.w - shot.w) * ease;
    // A tall screen keeps the stall's scale and follows its chefs instead.
    // On a shared screen it widens until both fit.
    const apart = you < 0 && cpu < 0 && !idle ? Math.abs(views[0].x - views[1].x) + 6.2 : 0;
    const fit = Math.max(12.8 * camera.aspect, apart, 14.68);
    span += (fit - span) * (ease === 1 || !span ? 1 : 1 - Math.exp(-dt * 3.4));
    const wide = lens.phone ? shot.w : Math.min(shot.w, span);
    const slack = (shot.w - wide) / 2;
    const lead = you >= 0 ? views[you].x : cpu === 1 ? views[0].x : cpu === 0 ? views[1].x : (views[0].x + views[1].x) / 2;
    const goal = slack > 0.05 ? Math.max(-slack, Math.min(slack, (idle ? 0 : lead) - shot.x)) : 0;
    shot.pan += (goal - shot.pan) * (ease === 1 ? 1 : 1 - Math.exp(-dt * 4.2));
    return wide;
  }
  function render(dt, mode, alpha, previous, cpu = -1) {
    const idle = mode === "ready";
    // Ambient motion uses the same fractional tick as the chefs. The
    // ready camera and the first frame after a pause use wall time.
    const tick = state.frame + alpha;
    const step = lastTick < 0 ? dt : Math.max(0, Math.min(0.067, (tick - lastTick) / 60));
    const elapsed = mode === "play" ? step : idle ? dt : 0;
    lastTick = mode === "play" ? tick : -1;
    clock += elapsed;
    if (!reduced) time += elapsed * (state.fever ? 1.26 : 1);
    const bridge = previous.bridge + (state.bridge - previous.bridge) * alpha;
    if (bound !== state.stations) bind();
    if (grand) festival(elapsed, state.daily === "lantern");
    if (kit) {
      // New wings wait for the panel to close, then arrive piece by piece.
      if (state.phase !== "shop" && kit.sync(clock, reduced || clock <= 0.2) && clock > 0.2) {
        side = state.camp.tier === seen ? 0 : state.camp.tier === 2 ? -8 : 8;
        party = clock + 0.35;
      }
      if (party && clock > party) {
        party = 0;
        if (!reduced) {
          for (const c of chefs) c.cheer(1.1);
          for (let i = -1; i <= 1; i++) fx.burst(side + i * 1.4, i, "glory");
        }
      }
      kit.update(time, clock, mode === "play" ? alpha : 1, reduced);
      for (let i = 0; i < pans.length; i++) {
        held(pans[i], base(burners?.slots[i]?.item) ?? null);
        settle(pans[i], 0.52);
      }
    }
    for (let i = 0; i < animated.length; i++) animated[i](time, state, bridge);
    for (let i = 0; i < lamps.length; i++) lamps[i].material.emissive.set(state.fever ? 0xffab18 : night || lit > 0.5 ? 0xb7350a : 0x4f1002);
    for (let i = 0; i < trays.length; i++) {
      const tray = trays[i],
        s = tray.station;
      if (!s) {
        held(tray.slot, null);
        continue;
      }
      tray.slot.group.position.z = s.key === "belt" ? -bridge : s.z;
      // The counter keeps its old look until a thrown item touches down.
      if (!tray.busy) {
        if (s.key === "a" || s.key === "b") plating(tray.slot, state.orders[s.key === "a" ? 0 : 1]);
        else held(tray.slot, base(s.item));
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
      const y = level === 1 && Math.abs(x) < 0.644 ? 0.237 : 0.048 + (x > 5.9 ? 0.055 * Math.min(1, (x - 5.9) * 2) : 0);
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
      held(hands[i], p.task || coming ? null : p.orderId ? plated(p.hand) : base(p.hand));
      settle(hands[i]);
      if (reduced) continue;
      // Garden food shimmers in the hand and on the way to the pass.
      if (kit && p.hand && Math.floor(time * 7) !== Math.floor((time - elapsed) * 7))
        if (isFresh(p.hand) || (p.orderId && state.orders.find((o) => o.id === p.orderId)?.fresh))
          fx.twinkle(x + Math.sin(angle) * 0.42, 1.05, z + Math.cos(angle) * 0.42, Math.floor(time * 7));
      if (p.moving && !idle && Math.floor(time * 13) !== Math.floor((time - elapsed) * 13)) fx.dust(x - p.dx * 0.264, z - p.dz * 0.264);
      if (late && !idle && Math.floor(time * 2.6 + i * 0.5) !== Math.floor((time - elapsed) * 2.6 + i * 0.5))
        fx.sweat(x, z, Math.floor(time * 2.6) + i);
    }
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      if (!f.live) continue;
      const u = Math.min(1, (tick - f.start) / flightTicks);
      // Home in on a walking teammate or the moving belt.
      const tx = f.chef < 0 ? f.tx : views[f.chef].x,
        tz = f.chef < 0 ? (f.tray?.key === "belt" ? -bridge : f.tz) : views[f.chef].z;
      f.mesh.position.set(f.x + (tx - f.x) * u, 0.95 + 5.6 * u * (1 - u), f.z + (tz - f.z) * u);
      f.mesh.rotation.set(0, u * 2.2, u * tau);
      if (u < 1) continue;
      f.live = false;
      f.part.set(null);
      if (f.tray) f.tray.busy = false;
      else {
        chefs[f.chef].bump(3.1);
        fx.burst(tx, tz, "land");
      }
    }
    // Counter frames. The assistant never lights one up.
    if (mode === "play" && !state.finished && (!kit || state.phase === "play")) {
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
        frames.add(s, s.key === "belt" ? -bridge : s.z, pop - (i && aims[0].station === s && cpu !== 0 ? 0.13 : 0), ring.copy(aim.color).lerp(white, pop * 2));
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
    const wide = kit ? frameShot(elapsed, idle, cpu) : 14.68,
      cx = shot.x + shot.pan;
    const phone = !idle && lens.phone;
    const extra = phone ? Math.max(0, wide - 14.68) : 0;
    const across = (idle ? Math.max(15.47, wide * 0.94) : wide + .18 * extra) / camera.aspect;
    // On phones keep both wings and the dining stools in frame. Fit the
    // kitchen between the tickets and the controls, even with a 2P rail.
    const height = idle ? Math.max(9.75, across) : Math.max(13.16 * (1 + 1.15 * lens.lift), across, phone ? 16 + .24 * extra : 0);
    const distance = height / (2 * Math.tan(0.266));
    // Keep the same haze behind the stall when a narrow viewport or
    // an extra wing forces the camera farther out.
    const retreat = Math.max(0, distance - 26);
    mist.near = 32 + retreat;
    mist.far = 70 + retreat;
    const aim = idle ? 1.59 : phone ? (camera.aspect < 1 ? -1.2 : 1.6 - .16 * extra) : 2.56 + ((height - Math.max(13.16, across)) * 0.41) / Math.cos(tilt);
    camera.fov = (0.532 * 180) / Math.PI;
    camera.position.set(
      cx + Math.sin(orbit) * distance * Math.cos(tilt),
      aim + distance * Math.sin(tilt),
      Math.cos(orbit) * distance * Math.cos(tilt),
    );
    camera.lookAt(cx, aim, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    customers.draw(alpha, idle, time);
    shadows.instanceMatrix.needsUpdate = true;
    meals.update();
    quad.quaternion.copy(camera.quaternion);
    for (let i = 0; i < glows.length; i++) {
      const { parent, offset, size } = glows[i];
      quad.position.copy(offset).applyQuaternion(parent.quaternion).add(parent.position);
      quad.scale.set(size * parent.scale.x, size * parent.scale.x, 1);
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
    for (const f of flights) { f.live = false; f.part.set(null); }
    customers.reset();
    fives.reset();
    for (const tray of trays) tray.busy = false;
    for (const s of [...pans, ...hands, ...trays.map((t) => t.slot)]) s.code = undefined;
    lastTick = -1;
    time = clock = party = shot.tier = seen = span = 0;
    bound = null;
    kit?.reset();
    fx.clear();
  }
  const dress = (n) => chefs.forEach((rig, i) => rig.dress(n, players[i].custom));
  function dispose() {
    detail.dispose();
    const resources = new Set();
    for (const g of foods.values()) resources.add(g);
    root.traverse((o) => {
        if (o.shadow) resources.add(o.shadow);
        if (!o.material) return;
        if (o.isInstancedMesh) resources.add(o);
        if (o.skeleton) resources.add(o.skeleton);
        resources.add(o.material);
        resources.add(o.geometry);
        for (const k of ["map", "normalMap", "roughnessMap"]) if (o.material[k]) resources.add(o.material[k]);
    });
    for (const obj of resources) obj.dispose();
    depth?.dispose();
    scene.remove(root);
    Object.assign(scene, { background, environment, environmentIntensity, fog });
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  return { render, react, reset, dress, dispose, views, lens,
    /** Once per simulation tick. Queues what only the eye and ear care about. */
    step(queue) {
      customers.step(queue);
      fives.step(queue);
    },
  };
}
