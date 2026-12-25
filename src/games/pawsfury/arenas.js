import * as T from "three";
import { batch, group, surface } from "./assets.js";
import { pads, tiles, halfDepth as D, halfWidth as W } from "./roster.js";

const tau = Math.PI * 2,
  gold = 0xffb436,
  navy = 0x272140,
  red = 0xc52c1c;
const sides = [-1, 1];
function mesh(root, geo, mat, x, y, z) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  root.add(m);
  return m;
}
function sky(root, colors) {
  const geometry = new T.SphereGeometry(165, 48, 80);
  const p = geometry.attributes.position,
    rgb = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 165;
    const color = new T.Color(colors[0])
      .lerp(new T.Color(colors[1]), T.MathUtils.smoothstep(y, -0.27, 0.06))
      .lerp(new T.Color(colors[2]), T.MathUtils.smoothstep(y, 0.04, 0.27))
      .lerp(new T.Color(colors[3]), T.MathUtils.smoothstep(y, 0.2, 0.59));
    rgb.push(...color.toArray());
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  mesh(root, geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false }), 0, 0, 0);
}
function pagoda(b, x, y, z, r, levels) {
  for (let n = 0; n < levels; n++) {
    const w = r * (1 - n * 0.112),
      h = y + n * r * 0.85;
    b.add("cube", 0x952434, x, h, z, w * 1.22, r * 0.81, w * 1.22);
    for (let j = -2; j <= 2; j++) b.add("cube", 0xffae49, x + j * 0.196 * w, h, z + w * 0.62, 0.115 * w, 0.38 * r, 0.03);
    for (let j = 0; j < 6; j++) {
      const s = 1 - j * 0.103;
      b.add("cube", j === 0 ? gold : navy, x, h + r * (0.416 + j * 0.067), z, w * 2 * s, 0.086 * r, w * 2 * s);
    }
    for (const i of sides) b.add("cube", navy, x + i * w * 0.94, h + r * 0.521, z, w * 0.38, 0.11 * r, w * 2, 0.0, 0, i * 0.45);
  }
  b.add("spike", gold, x, y + r * (levels * 0.85 + 0.25), z, 0.086 * r, 1.1 * r, 0.086 * r);
}

function lantern(root, neon) {
  const l = batch(root, "Silk lanterns", true);
  l.add("orb", neon ? 0x3bfffe : 0xff4024, 0, -0.42, 0, 0.235, 0.361, 0.235);
  l.add("orb", neon ? 0xffffff : 0xffcb54, 0, -0.42, 0, 0.241, 0.267, 0.241);
  for (let j = -3; j <= 3; j++) {
    const r = 0.238 * Math.sqrt(1 - (j * 0.25) ** 2);
    l.add("drum", j % 3 === 0 ? navy : neon ? 0x5362fb : 0xff6a29, 0, -0.42 + j * 0.09, 0, r + 0.008, 0.022, r + 0.008);
  }
  l.add("drum", navy, 0, -0.416, 0, 0.1, 0.83, 0.1);
  l.add("spike", gold, 0, -0.94, 0, 0.057, 0.32, 0.057);
  return l.build();
}
// One draw for a row of identical pieces.
function copies(source, count) {
  const m = new T.InstancedMesh(source.geometry, source.material, count);
  m.name = source.name;
  m.frustumCulled = false;
  source.parent.add(m);
  source.removeFromParent();
  return m;
}

export function arena(root, id, high) {
  const ship = id === "sky-galleon",
    neon = id === "neon-dojo";
  const trim = neon ? 0x1bf2fd : gold,
    accent = neon ? 0xf339ba : ship ? 0x147486 : red;
  const floor = group(root, "Court"),
    b = batch(root, "Horizon"),
    f = batch(floor, "Inlay");
  const cloud = group(root, "Cloud sea"),
    c = batch(cloud, "Nimbus");
  const lamps = [],
    shocks = [];
  sky(
    root,
    neon
      ? [0x201047, 0xdd378a, 0x50208a, 0x101038]
      : ship
        ? [0xa6e9f8, 0xfff6cd, 0x4fdaf8, 0x2c54be]
        : [0x90487e, 0xffc579, 0xff614b, 0x722d87],
  );
  mesh(
    root,
    new T.CircleGeometry(neon ? 6.1 : 5.4, 80),
    new T.MeshBasicMaterial({ color: neon ? 0xff609f : 0xfff5ba, fog: false }),
    0,
    6.8,
    -49,
  );
  if (neon) for (let j = 0; j < 6; j++) b.add("cube", 0x752576, 0, 2.6 + j * 0.84, -48, 12, 0.44 - 0.056 * j, 0.1);
  for (let j = 0; j < (high ? 46 : 26); j++) {
    const t = j * 2.39996,
      x = Math.sin(t) * (12 + j * 0.59),
      z = -6 - Math.abs(Math.cos(t)) * (9 + j * 0.56);
    const h = (neon ? 7 : 3) + Math.sin(j * 79) * 3;
    if (neon) {
      b.add("cube", 0x27154b, x, h - 9, z, 3.7, 16, 3.2);
      for (let i = 0; i < 11; i++) b.add("cube", i % 4 ? 0x9144ce : trim, x, h - 1.42 - i * 0.67, z + 1.61, 2.9, 0.123, 0.03);
      b.add("cube", accent, x - 1.82, h - 9, z + 1.62, 0.1, 16, 0.03);
    } else {
      if (!ship) b.add("spike", 0x713764, x * 1.8, -10, z * 1.8, 8, 22 + h * 3, 8);
      for (let i = -2; i <= 2; i++)
        c.add("puff", ship ? 0xf9ffff : 0xffc094, x + i * 1.86, h * 0.5 - 3.6 + Math.cos(i), z, 2.9, 1.9 - 0.4 * Math.abs(i), 2);
    }
  }
  if (!neon) c.build();
  if (!ship && !neon) {
    for (const i of sides) {
      pagoda(b, i * 12.5, 0, -17, 2.95, 4);
      pagoda(b, i * 24, -1, -33, 3.2, 5);
      // Torii frame and curled eaves
      b.add("drum", red, i * 6.75, 2.47, -6.25, 0.31, 6.55, 0.31);
      for (const y of [0.25, 1.1, 4, 5.57]) b.add("drum", gold, i * 6.75, y, -6.25, 0.349, 0.15, 0.349);
      b.add("cube", navy, i * 8.41, 5.96, -6.25, 2.35, 0.344, 0.95, 0, 0, i * 0.28);
      b.add("cube", 0x502447, i * 8.7, 0.6, -4.8, 0.54, 6, 0.54, 0, 0, -i * 0.27);
      for (let j = 0; j < 15; j++) {
        const x = i * (8.7 + 0.91 * Math.cos(j * 2.1)),
          y = 2.6 + Math.sin(j) * 1.84;
        b.add("puff", j % 3 ? 0xff647a : 0xffb28c, x, y, -5.33 + Math.sin(j) * 0.45, 1.44, 0.73, 1.36);
      }
    }
    b.add("cube", red, 0, 4.37, -6.25, 16.3, 0.34, 0.47);
    b.add("cube", red, 0, 5.36, -6.25, 16.6, 0.46, 0.74);
    b.add("cube", navy, 0, 5.652, -6.25, 15.18, 0.35, 0.94);
    b.add("cube", gold, 0, 5.079, -6.25, 16.6, 0.077, 0.76);
    b.add("cube", navy, 0, 4.8, -5.91, 1.04, 1.22, 0.23);
    b.add("gem", gold, 0, 4.8, -5.76, 0.394, 0.445, 0.076);
  }
  if (ship) {
    for (const i of sides) {
      b.add("drum", 0x704036, i * 6.6, 2.23, -5.5, 0.19, 9.55, 0.19);
      b.add("cube", gold, i * 6.6, 6.6, -5.48, 4.1, 0.155, 0.18);
      for (let j = 0; j < 12; j++)
        b.add(
          "cube",
          j % 4 === 0 ? 0xdb3d30 : 0xffedc9,
          i * 6.6,
          6.4 - j * 0.32,
          -5.53 + 0.61 * Math.sin(j * 0.29),
          3.68,
          0.336,
          0.134,
        );
      b.add("orb", 0xf84732, i * 12, 4.37, -17, 2.43, 3.54, 2.43);
      b.add("orb", creamColor, i * 12, 4.37, -17, 2.5, 1.64, 2.55);
      b.add("cube", 0x794136, i * 12, 0.65, -17, 1.45, 0.92, 1.35);
      for (let j = 0; j < 3; j++) {
        b.add("drum", navy, i * 8.4, -0.13, j * 3 - 3, 0.64, 1.65, 0.64, 0, 0, i * 1.2);
        b.add("drum", gold, i * 9.08, 0.139, j * 3 - 3, 0.691, 0.202, 0.69, 0, 0, i * 1.2);
      }
    }
  }
  if (neon) {
    for (const i of sides)
      for (let j = 0; j < 3; j++) {
        const x = i * (5 + j * 1.5);
        b.add("cube", navy, x, 2.63, -6.91, 1.24, 5.33, 0.193);
        for (const k of sides) b.add("cube", trim, x + k * 0.529, 2.63, -6.79, 0.039, 5.33, 0.05);
        for (let k = 0; k < 4; k++) b.add("gem", accent, x, 1.18 + k, -6.77, 0.39, 0.443, 0.111);
      }
    for (const [x, z] of tiles) {
      shocks.push([x, 0.029, z]);
      for (const i of sides) f.add("cube", trim, x + i * 1.23, 0.053, z, 0.043, 0.016, 2.5);
    }
  }
  // Lantern lines arc down to frame the skyline.
  for (let j = -8; j <= 8; j++) {
    const h = 2.87 + 0.024 * j * j;
    b.add("cube", navy, j, h, -5.64, 1.04, 0.032, 0.034, 0, 0, j * 0.048);
    if (j % 2 === 0 && j !== 0) lamps.push(new T.Vector3(j, h, -5.64));
  }
  const silk = copies(lantern(root, neon), lamps.length),
    peg = new T.Object3D();
  let panels;
  if (shocks.length) {
    panels = copies(mesh(floor, new T.BoxGeometry(2.5, 0.019, 2.5), new T.MeshBasicMaterial({ color: accent }), 0, 0, 0), shocks.length);
    shocks.forEach((at, i) => panels.setMatrixAt(i, new T.Matrix4().makeTranslation(...at)));
  }
  b.build();
  const deck = surface(ship ? "deck" : "oak", 3.4, 2.22, neon ? 0x544382 : ship ? 0xffca9a : 0xf7b184);
  const wood = mesh(floor, new T.PlaneGeometry(W * 2, D * 2), deck, 0, 0, 0);
  wood.rotation.x = -Math.PI / 2;
  f.add("cube", navy, 0, -0.42, 0, W * 2, 0.8, D * 2);
  f.add("cube", accent, 0, -0.27, 0, W * 2 + 0.08, 0.3, D * 2 + 0.08);
  for (const i of sides) {
    for (let j = 0; j < 3; j++) {
      const inset = 0.1 + j * 0.17;
      f.add("cube", j === 1 ? accent : trim, 0, 0.009, i * (D - inset), W * 2 - inset * 2, 0.021, j === 1 ? 0.27 : 0.062);
      f.add("cube", j === 1 ? accent : trim, i * (W - inset), 0.009, 0, j === 1 ? 0.27 : 0.062, 0.021, D * 2 - inset * 2);
    }
    if (!ship && !neon) {
      const roof = mesh(floor, new T.BoxGeometry(1.38, 0.32, D * 2), surface("tile", 2, 4, 0xb5acd5), i * (W + 0.5), -0.49, 0);
      roof.rotation.z = -i * 0.416;
      for (let j = -9; j <= 9; j++) f.add("drum", navy, i * (W + 0.56), -0.34, j * 0.51, 0.088, 1.44, 0.088, 0, 0, i * 1.15);
    }
    for (let j = 0; j < 6; j++) {
      const x = i * (1.4 + j * 1.2);
      f.add("hex", accent, x, 0.318, -D - 0.054, 0.104, 0.77, 0.104);
      f.add("orb", trim, x, 0.716, -D - 0.054, 0.123, 0.1, 0.123);
    }
  }
  f.add("cube", accent, 0, 0.48, -D - 0.063, 15.08, 0.136, 0.126);
  for (const r of [2.56, 2.74, 3.03]) f.add(new T.TorusGeometry(r, 0.033, 5, 80), trim, 0, 0.012, 0, 1, 1, 1, Math.PI / 2);
  f.add("drum", neon ? navy : accent, 0, 0.009, 0, 2.54, 0.01, 2.54);
  f.add("orb", trim, 0, 0.019, 0.41, 1.06, 0.007, 0.796);
  for (const i of sides) {
    f.add("orb", trim, i * 0.46, 0.019, -0.891, 0.36, 0.007, 0.541, 0, -i * 0.14);
    f.add("orb", trim, i * 1.31, 0.019, -0.302, 0.33, 0.007, 0.457, 0, -i * 0.52);
  }
  for (const [x, z] of pads) {
    for (const [r, h, color] of [
      [1, 0.175, navy],
      [0.91, 0.213, trim],
      [0.81, 0.248, accent],
      [0.61, 0.256, ship ? navy : trim],
    ])
      f.add("drum", color, x, h / 2, z, r, h, r);
    if (ship) {
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        f.add("hex", trim, x + 0.73 * Math.sin(angle), 0.261, z + 0.73 * Math.cos(angle), 0.061, 0.058, 0.061);
      }
    } else if (!neon) {
      for (let j = 0; j < 12; j++) {
        const angle = (j * Math.PI) / 6;
        f.add("cube", red, x + 0.699 * Math.sin(angle), 0.255, z + 0.699 * Math.cos(angle), 0.043, 0.031, 0.395, 0, angle);
      }
    }
    for (const i of sides) f.add("cube", ship ? trim : accent, x + i * 0.174, 0.279, z, 0.48, 0.048, 0.132, 0, -i * 0.72);
  }
  f.build();
  return {
    floor,
    lamps,
    animate(t, s) {
      floor.rotation.z = s.tilt;
      cloud.position.x = 2 * Math.sin(t * 0.13);
      for (let i = 0; i < lamps.length; i++) {
        peg.position.copy(lamps[i]);
        peg.rotation.z = 0.107 * Math.sin(t * 1.9 + i);
        peg.updateMatrix();
        silk.setMatrixAt(i, peg.matrix);
      }
      silk.instanceMatrix.needsUpdate = true;
      // Shock tiles warn for fifty ticks, faster near the end, and flash white as they fire.
      const beat = s.time % 210;
      panels?.material.color.setHex(
        s.time > 60 && beat < 7 ? 0xffffff : beat > 160 ? (beat % (beat > 190 ? 6 : 12) > (beat > 190 ? 2 : 6) ? 0xff3732 : 0xffbc41) : 0x4d2584,
      );
    },
  };
}
const creamColor = 0xffecbb;

export function item(kind) {
  const root = group(null, kind);
  const { add, build } = batch(root, "Prize");
  if (kind === "crate" || kind === "chest") {
    const chest = kind === "chest";
    add("cube", chest ? red : 0x995028, 0, 0.465, 0, 0.9, 0.9, 0.9);
    for (const i of sides) {
      add("cube", chest ? gold : 0xffb054, 0, 0.45 + i * 0.411, 0, 0.995, 0.122, 0.995);
      add("cube", gold, i * 0.401, 0.45, 0, 0.089, 0.92, 0.978);
      add("cube", 0xe19842, 0, 0.45, i * 0.46, 0.118, 1.06, 0.086, 0, 0, 0.788);
    }
    add("gem", gold, 0, 0.453, 0.522, 0.206, 0.206, 0.065);
  } else if (kind === "bomb") {
    add("orb", navy, 0, 0.399, 0, 0.419, 0.419, 0.419);
    add("drum", gold, 0, 0.804, 0, 0.101, 0.234, 0.102);
    add("gem", 0xff3916, 0, 0.96, 0, 0.113, 0.172, 0.113);
    for (const i of sides) add("cube", red, 0, 0.449, 0.418, 0.08, 0.413, 0.063, 0, 0, i * 0.81);
  } else if (kind === "star") {
    for (let i = 0; i < 5; i++)
      add(
        "spike",
        gold,
        0.18 * Math.sin((i * tau) / 5),
        0.489 + 0.18 * Math.cos((i * tau) / 5),
        0,
        0.172,
        0.488,
        0.116,
        0,
        0,
        (-i * tau) / 5,
      );
  } else if (kind === "dumpling") {
    add("orb", creamColor, 0, 0.37, 0, 0.374, 0.269, 0.36);
    for (let i = -2; i <= 2; i++) add("puff", whiteColor, 0.089 * i, 0.563, 0, 0.049, 0.11, 0.13, 0, 0, i * 0.38);
  } else {
    add("orb", kind === "disc" ? 0x15f9ff : 0xff49e6, 0, 0.76, 0, 0.347, kind === "disc" ? 0.081 : 0.277, 0.347);
    add("hoop", creamColor, 0, 0.76, 0, 0.388, 0.388, 0.388, Math.PI / 2);
  }
  build();
  return root;
}
const whiteColor = 0xffffff;
