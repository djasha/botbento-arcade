import * as T from "three";
import { group, box as block, disc, ball as sphere, hoop, line, fuse, rigid, lantern, food, wine, red, gold, cream, teal } from "./assets.js";
import { batchRig } from "../../rig-batch.js";
import { TABLE } from "./dining.js";
import { counter, range, station, nook, CANDLE, LANTERNS, wood, light, navy, dark } from "./props.js";
import { GROW, thirsty } from "./bistro.js";

// Everything in the bistro that can be bought, grown or moved is one skinned
// mesh with a bone per piece. A new wing is a set of bones that grow from zero,
// so a full garden and five machines cost the same draw call as an empty deck.
const cedar = 0xc9753a,
  soil = 0x5b3324,
  leafy = 0x3fa35a;
// Leaves, fruit and trim are a few pixels wide and there are hundreds of them.
const ball = (p, c, x, y, z, w, h = w, d = w) => sphere(p, c, x, y, z, w, h, d, Math.max(w, h, d) < 0.17 ? 6 : 10);
const box = (p, c, x, y, z, w, h, d, r) => block(p, c, x, y, z, w, h, d, r > 0.02 ? r : 0);
const back = (u) => (u >= 1 ? 1 : u <= 0 ? 0 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2);

// batchRig assigns each contiguous part a single joint. Repack only the
// index buffer when a purchase or growth stage changes the visible set.
function visibleParts(skin) {
  const { geometry, skeleton } = skin;
  const { index, attributes } = geometry;
  const source = index.array.slice();
  const parts = [];
  for (let start = 0; start < source.length;) {
    const joint = attributes.skinIndex.getX(source[start]);
    let end = start + 3;
    while (end < source.length && attributes.skinIndex.getX(source[end]) === joint) end += 3;
    parts.push({ pivot: skeleton.bones[joint], indices: source.subarray(start, end), visible: null });
    start = end;
  }
  return () => {
    let dirty = false;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      let node = part.pivot;
      while (node !== skin.parent && node.scale.x) node = node.parent;
      const visible = node === skin.parent;
      if (part.visible !== visible) {
        part.visible = visible;
        dirty = true;
      }
    }
    if (!dirty) return;
    let n = 0;
    for (const part of parts) if (part.visible) {
      index.array.set(part.indices, n);
      n += part.indices.length;
    }
    geometry.setDrawRange(0, n);
    index.needsUpdate = true;
  };
}

export function buildKit(parent, state) {
  const root = group(parent),
    lampRoot = group(parent);
  const pieces = [],
    lamps = [];
  /** A rigid part with its own pivot. Children are added after the parent. */
  function part(p, x, y, z, build) {
    const g = group(p, x, y, z);
    if (build) {
      build(g);
      fuse(g);
    }
    return g;
  }
  /** A part that exists only while `when` says so. `order` staggers its arrival. */
  function piece(x, y, z, build, when, order = 0, p = root) {
    const g = part(p, x, y, z, build);
    pieces.push({ g, when, order, shown: false, born: -9 });
    return g;
  }
  const owns = (id) => state.camp.machines.includes(id);
  const uses = (key) => state.stations.some((s) => s.key === key && !s.off);
  const tier = (n) => () => state.camp.tier >= n;
  const top = 0.922;

  // ---- The core kitchen's changing counters ----
  const cover = (g) => {
    box(g, navy, 0, 0.13, 0, 1.12, 0.26, 0.98, 0.1);
    box(g, 0x2f7fa3, 0, 0.262, 0, 0.94, 0.02, 0.8, 0.02);
    for (const x of [-1, 1]) box(g, gold, x * 0.03, 0.29, 0, 0.13, 0.07, 0.26, 0.03).rotation.y = x * 0.6;
    disc(g, cream, 0.3, 0.275, 0.24, 0.1, 0.012);
  };
  for (const s of state.stations) {
    if (!["pot", "stock", "noodles", "egg", "shrimp", "dumpling"].includes(s.key)) continue;
    const { key, x, z } = s;
    if (key !== "dumpling") piece(x, top, z, (g) => station(g, s), () => uses(key));
    else
      piece(x, top, z, (g) => {
        for (let i = 0; i < 2; i++) {
          disc(g, 0xe0a356, 0, 0.09 + i * 0.17, 0, 0.52, 0.15, 0.52, 20);
          hoop(g, 0xa9672d, 0, 0.16 + i * 0.17, 0, 0.51, 0.026);
        }
        disc(g, 0xfff1d6, 0, 0.345, 0, 0.46, 0.02);
        for (const [a, b] of [[-0.2, -0.12], [0.2, -0.12], [0, 0.17]]) food(g, "dumpling", a, 0.32, b).scale.setScalar(0.62);
      }, () => uses(key));
    piece(x, top, z, cover, () => !uses(key));
  }
  const wok = state.stations.find((s) => s.key === "wok");
  piece(wok.x, top, wok.z, cover, () => !uses("wok"));
  piece(wok.x, top, wok.z, (g) => range(g, "wok"), () => uses("wok") && !owns("burner"));
  // Twin burners: two small pans over two rings of flame.
  const burner = piece(wok.x, top, wok.z, (g) => {
    box(g, 0x33405a, 0, 0.07, 0, 1.36, 0.14, 1.1, 0.06);
    box(g, 0xd7e2e8, 0, 0.09, 0.53, 1.3, 0.12, 0.05, 0.02);
    for (const x of [-1, 1]) {
      disc(g, gold, x * 0.33, 0.1, 0.57, 0.06, 0.05).rotation.x = 1.571;
      hoop(g, 0x1d2438, x * 0.33, 0.24, -0.03, 0.27, 0.03);
      disc(g, 0x292433, x * 0.33, 0.32, -0.03, 0.31, 0.15, 0.2);
      hoop(g, 0xe6e1ce, x * 0.33, 0.4, -0.03, 0.31, 0.022);
      disc(g, 0x6d2f22, x * 0.33, 0.392, -0.03, 0.28, 0.014);
      box(g, wine, x * 0.33, 0.36, -0.5, 0.09, 0.07, 0.38, 0.03);
    }
  }, () => uses("wok") && owns("burner"));
  const flames = [-1, 1].map((x) =>
    part(burner, x * 0.33, 0.16, -0.03, (g) => {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        ball(g, i % 2 ? 0xffce26 : 0xff6a2b, Math.sin(a) * 0.27, 0.05, Math.cos(a) * 0.27, 0.05, 0.1, 0.05);
      }
    }));

  const rice = state.stations.find((s) => s.key === "rice");
  const pot = piece(rice.x, top, rice.z, (g) => {
    disc(g, navy, 0, 0.123, 0, 0.53, 0.218, 0.434);
    for (let i = 0; i < 3; i++) hoop(g, light, 0, 0.132 + i * 0.074, 0, 0.486, 0.052);
    disc(g, 0xe9d8ae, 0, 0.2, 0, 0.47, 0.04);
  }, () => !owns("cooker"));
  const mound = part(pot, 0, 0.2, 0, (g) => void food(g, "rice", 0, 0, 0).scale.setScalar(1.4));
  const cooker = piece(rice.x, top, rice.z, (g) => {
    disc(g, 0x2b3a56, 0, 0.05, 0, 0.5, 0.1, 0.5, 22);
    disc(g, cream, 0, 0.26, 0, 0.55, 0.36, 0.49, 22);
    hoop(g, red, 0, 0.36, 0, 0.545, 0.035);
    box(g, navy, 0, 0.23, 0.5, 0.42, 0.2, 0.1, 0.04);
    box(g, mintish, 0, 0.25, 0.556, 0.26, 0.07, 0.01);
    for (const x of [-1, 1]) box(g, red, x * 0.57, 0.33, 0, 0.13, 0.08, 0.26, 0.03);
    disc(g, 0xffffff, 0, 0.44, 0, 0.48, 0.03);
  }, () => owns("cooker"));
  const lid = part(cooker, 0, 0.46, -0.42, (g) => {
    ball(g, cream, 0, 0.02, 0.42, 0.52, 0.17, 0.52);
    hoop(g, 0xd7e2e8, 0, 0.02, 0.42, 0.51, 0.03);
    disc(g, red, 0, 0.21, 0.42, 0.08, 0.09, 0.06);
    ball(g, gold, 0, 0.27, 0.42, 0.075);
  });

  const board = state.stations.find((s) => s.key === "board");
  piece(board.x, top, board.z, (g) => station(g, board), () => !owns("turbo"));
  const turbo = piece(board.x, top, board.z, (g) => {
    box(g, 0x33405a, 0, 0.06, 0, 1.28, 0.12, 1.04, 0.05);
    box(g, 0xffcf80, 0, 0.135, 0.05, 1.12, 0.05, 0.84, 0.03);
    for (let i = -4; i <= 4; i++) box(g, 0xe3a154, i * 0.12, 0.163, 0.05, 0.016, 0.004, 0.8);
    box(g, 0xd7e2e8, 0.54, 0.34, -0.32, 0.16, 0.5, 0.2, 0.05);
    box(g, red, 0.54, 0.56, -0.32, 0.2, 0.09, 0.24, 0.03);
    ball(g, gold, 0.54, 0.64, -0.32, 0.06);
  }, () => owns("turbo"));
  const blade = part(turbo, 0.42, 0.42, -0.32, (g) => {
    box(g, 0xd7e2e8, -0.32, 0, 0, 0.62, 0.07, 0.08, 0.02);
    for (let i = 0; i < 3; i++) box(g, 0xf4fbff, -0.24 - i * 0.16, -0.12, 0.02, 0.035, 0.24, 0.4, 0.01);
  });

  // The warm shelf over the pass: a copper hood and a glowing bar.
  piece(0, top, -3, (g) => {
    for (const x of [-1, 1]) box(g, 0xb8692f, x * 0.66, 0.36, -0.46, 0.07, 0.72, 0.07, 0.02);
    box(g, 0xe38a45, 0, 0.75, -0.34, 1.46, 0.09, 0.42, 0.04);
    box(g, gold, 0, 0.71, -0.12, 1.46, 0.04, 0.03);
  }, () => owns("heater"));
  piece(0, top + 0.68, -3.3, (g) => box(g, 0xff8a2a, 0, 0, 0, 1.24, 0.045, 0.2, 0.02), () => owns("heater"), 2, lampRoot);

  const crateAt = state.stations.find((s) => s.key === "crate");
  piece(crateAt.x, top, crateAt.z, cover, () => !uses("crate"));
  const crate = piece(crateAt.x, top, crateAt.z, (g) => {
    box(g, 0x8a4b22, 0, 0.05, 0, 1.2, 0.1, 1.02, 0.03);
    for (const z of [-1, 1]) box(g, cedar, 0, 0.17, z * 0.48, 1.2, 0.26, 0.07, 0.02);
    for (const x of [-1, 0, 1]) box(g, cedar, x * 0.57, 0.17, 0, 0.06, 0.24, 0.94, 0.02);
    box(g, cedar, 0, 0.17, 0, 1.16, 0.22, 0.05);
  }, () => uses("crate"));
  const herbKeys = ["shiso", "scallion", "leaf", "yuzu"];
  const tufts = herbKeys.map((k, i) => part(crate, (i % 2) * 0.56 - 0.28, 0.12, (i > 1) * 0.46 - 0.23, (g) => food(g, k).scale.setScalar(0.86)));

  // The bistro book, open on its stand. The counter is the way into the panel.
  const desk = state.stations.find((s) => s.key === "desk");
  piece(desk.x, top, desk.z, (g) => {
    box(g, teal, 0, 0.03, 0, 1.2, 0.05, 0.98, 0.03);
    const book = group(g, 0, 0.13, 0.04);
    book.rotation.x = 0.36;
    box(book, red, 0, 0, 0, 0.94, 0.05, 0.62, 0.02);
    for (const x of [-1, 1]) {
      box(book, cream, x * 0.225, 0.045, 0, 0.43, 0.05, 0.56, 0.02);
      for (let i = 0; i < 4; i++) box(book, 0xd2b48a, x * 0.225, 0.073, i * 0.1 - 0.17, 0.3, 0.004, 0.025);
    }
    box(book, gold, 0.3, 0.076, 0.12, 0.13, 0.006, 0.13);
    disc(g, gold, -0.45, 0.1, -0.33, 0.11, 0.09);
    disc(g, 0xffd36a, -0.45, 0.16, -0.33, 0.11, 0.03);
  }, () => true);

  // ---- Garden beds ----
  const plots = [[-4.1, 3], [-9.2, 1.7], [-9.2, 0], [-9.2, -1.7], [-7.4, -3.1]].map(([x, z], i) => {
    const mine = () => state.camp.beds > i && (!i || state.camp.tier > 1);
    // The spare corner before there is a bed: stacked pots, or a marked lot.
    piece(x, 0, z, (g) => {
      if (!i) {
        box(g, wine, 0, 0.2, 0, 1.3, 0.36, 1.2, 0.06);
        for (const [a, b] of [[-0.3, 0.1], [0.3, 0.1], [0, -0.28]]) disc(g, 0xc8653a, a, 0.52, b, 0.25, 0.34, 0.17);
      } else {
        for (const s of [-1, 1]) {
          box(g, 0xe9d8ae, s * 0.66, 0.05, 0, 0.05, 0.03, 1.2);
          box(g, 0xe9d8ae, 0, 0.05, s * 0.6, 1.36, 0.03, 0.05);
        }
        disc(g, wood, 0, 0.24, 0, 0.03, 0.42);
        box(g, cream, 0, 0.44, 0.02, 0.4, 0.24, 0.04, 0.02);
        for (const r of [0, 1.571]) box(g, leafy, 0, 0.44, 0.045, 0.14, 0.035, 0.01).rotation.z = r;
      }
    }, () => !mine() && (!i || state.camp.tier > 1), i);
    const bed = piece(x, 0, z, (g) => {
      box(g, wine, 0, 0.06, 0, 1.44, 0.12, 1.26, 0.04);
      for (let j = 0; j < 3; j++) {
        const y = 0.2 + j * 0.2;
        for (const s of [-1, 1]) {
          box(g, j % 2 ? cedar : 0xd98546, 0, y, s * 0.6, 1.46, 0.185, 0.09, 0.025);
          box(g, j % 2 ? 0xd98546 : cedar, s * 0.7, y, 0, 0.09, 0.185, 1.2, 0.025);
        }
      }
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        box(g, 0x8a4b22, a * 0.69, 0.38, b * 0.59, 0.15, 0.74, 0.15, 0.03);
        ball(g, gold, a * 0.69, 0.77, b * 0.59, 0.06);
      }
      box(g, soil, 0, 0.6, 0, 1.3, 0.1, 1.1, 0.02);
      for (let j = 0; j < 14; j++) ball(g, j % 3 ? 0x74432c : 0x4a281c, Math.sin(j * 2.4) * 0.5, 0.65, Math.cos(j * 2.4) * 0.4, 0.07, 0.03, 0.07);
    }, mine, 1 + i);
    const wet = part(bed, 0, 0.655, 0, (g) => {
      box(g, 0x35190f, 0, 0, 0, 1.24, 0.02, 1.04, 0.02);
      for (let j = 0; j < 6; j++) ball(g, 0x8fdcf2, Math.sin(j * 2.1) * 0.46, 0.012, Math.cos(j * 2.1) * 0.37, 0.05, 0.008, 0.04);
    });
    const spots = [[-0.36, -0.22], [0.02, 0.16], [0.38, -0.2]];
    const seed = part(bed, 0, 0.66, 0, (g) => {
      for (const [a, b] of spots) {
        ball(g, 0x8a5236, a, 0.02, b, 0.13, 0.06, 0.13);
        ball(g, 0xffe9b0, a, 0.085, b, 0.035, 0.045, 0.035);
      }
    });
    const sprout = part(bed, 0, 0.66, 0, (g) => {
      for (const [a, b] of spots) {
        disc(g, 0x7fd158, a, 0.09, b, 0.02, 0.18);
        for (const s of [-1, 1]) ball(g, 0x9be35d, a + s * 0.075, 0.19, b, 0.09, 0.03, 0.05).rotation.z = s * 0.5;
      }
    });
    const lush = herbKeys.map((k) => part(bed, 0, 0.66, 0, (g) => spots.forEach(([a, b], j) => plant(g, k, a, b, j))));
    const ripe = herbKeys.map((k) => part(bed, 0, 0.66, 0, (g) => spots.forEach(([a, b], j) => fruit(g, k, a, b, j))));
    // A drop asks for water. A star says pick me.
    const drop = part(bed, 0, 1.72, 0, (g) => {
      ball(g, 0x38b6f0, 0, 0, 0, 0.13, 0.14, 0.13);
      disc(g, 0x38b6f0, 0, 0.14, 0, 0.004, 0.2, 0.105);
      ball(g, 0xe4faff, -0.045, 0.02, 0.1, 0.034, 0.045, 0.03);
    });
    const star = part(bed, 0, 1.86, 0, (g) => {
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * Math.PI * 2;
        const ray = disc(g, 0xffd23f, Math.sin(a) * 0.11, Math.cos(a) * 0.11, 0, 0.002, 0.17, 0.075, 5);
        ray.rotation.z = -a;
      }
      disc(g, 0xffe88a, 0, 0, 0, 0.085, 0.09).rotation.x = 1.571;
    });
    return { i, bed, wet, seed, sprout, lush, ripe, drop, star, stage: -1, born: -9, splash: -9 };
  });

  // ---- The closed ends of a small stall ----
  for (const [side, n] of [[-1, 2], [1, 3]])
    piece(side * 5.95, 0, 1.93, (g) => {
      for (let i = -2; i <= 2; i++) disc(g, i % 2 ? 0x9dd751 : 0x7cb844, 0, 0.42, i * 0.22, 0.065, 0.8 + (i % 2) * 0.08, 0.07, 8);
      for (const y of [0.3, 0.62]) box(g, 0xe0a356, 0, y, 0, 0.09, 0.06, 1.06, 0.02);
      box(g, cream, side * 0.02, 0.66, 0, 0.12, 0.26, 0.5, 0.03);
      box(g, n === 2 ? leafy : gold, side * -0.05, 0.66, 0, 0.02, 0.1, 0.24, 0.01);
    }, () => state.camp.tier < n);

  // Lantern tables for guests who eat in, once the terrace has opened.
  // The one beside the golden pass turns its stool inward when the pass opens.
  piece(-TABLE.x, 0, TABLE.z, (g) => nook(g, -1), tier(2), 6);
  piece(TABLE.x, 0, TABLE.z, (g) => nook(g, 1), () => state.camp.tier === 2, 6);
  piece(TABLE.x, 0, TABLE.z, (g) => nook(g, -1), tier(3), 6);

  let spout, whisk;
  terrace();
  pavilion();
  function lamp(x, y, z, size, when, order, sway = 1) {
    const g = piece(x, y, z, (k) => {
      const l = lantern(k, 0, 0, 0);
      l.scale.setScalar(size);
    }, when, order, lampRoot);
    lamps.push({ g, size, y, x, order, sway });
    return g;
  }
  for (const i of [-1, 1]) for (const [x, z, y] of LANTERNS) lamp(x * i, y, z, 1, () => true, 0);
  lamp(-CANDLE.x, CANDLE.y, CANDLE.z, CANDLE.size, tier(2), 8, 0);
  lamp(CANDLE.x, CANDLE.y, CANDLE.z, CANDLE.size, () => state.camp.tier === 2, 8, 0);
  lamp(2 * TABLE.x - CANDLE.x, CANDLE.y, CANDLE.z, CANDLE.size, tier(3), 8, 0);
  function rope(points, when, order) {
    piece(0, 0, 0, (g) => line(g, wine, points, 0.022), when, order);
  }
  function terrace() {
    const when = tier(2);
    piece(-8.2, 0, -0.2, (g) => {
      box(g, wine, 0, -0.36, 0, 4.24, 0.5, 8.1, 0.1);
      box(g, 0x8a4b22, 0, -0.1, 0, 4.16, 0.14, 8.02, 0.04);
      for (let i = 0; i < 12; i++) box(g, i % 2 ? 0xf0b26a : 0xe39f56, 0, -0.005, (i - 5.5) * 0.664, 4.08, 0.05, 0.63, 0.015);
      for (const x of [-1.7, 1.7]) for (const z of [-3.4, 3.4]) disc(g, wood, x, -0.8, z, 0.16, 0.9);
      box(g, gold, 0, -0.2, 4.03, 4.2, 0.07, 0.03);
    }, when, 0);
    // Stepping stones through the doorway and along the deck.
    piece(0, 0, 0, (g) => {
      for (const [x, z, r] of [[-5.5, 1.93, 0.36], [-6.25, 1.98, 0.32], [-7, 1.7, 0.38], [-7.45, 0.85, 0.34], [-7.3, -0.1, 0.37], [-7.5, -1.05, 0.33]]) {
        disc(g, 0xa7b0b5, x, 0.035, z, r, 0.05, r * 1.06, 9);
        disc(g, 0xc6ced1, x, 0.062, z, r * 0.86, 0.012, r * 0.86, 9);
      }
    }, when, 2);
    // Low rails and a leafy trellis at the back.
    piece(-10.2, 0, 0, (g) => {
      for (let i = -3; i <= 3; i++) box(g, wood, 0, 0.36, i * 1.14 - 0.2, 0.1, 0.72, 0.1, 0.02);
      for (const y of [0.34, 0.68]) box(g, 0xe0a356, 0, y, -0.2, 0.07, 0.07, 7.7, 0.02);
    }, when, 3);
    piece(-8.2, 0, 3.72, (g) => {
      for (let i = -2; i <= 2; i++) box(g, wood, i * 0.96, 0.22, 0, 0.09, 0.44, 0.09, 0.02);
      box(g, 0xe0a356, 0, 0.44, 0, 4, 0.07, 0.09, 0.02);
    }, when, 3);
    piece(-8.6, 0, -4.05, (g) => {
      for (const x of [-1.5, -0.5, 0.5, 1.5]) box(g, wood, x, 1.05, 0, 0.1, 2.1, 0.1, 0.02);
      for (let i = 0; i < 5; i++) box(g, 0xe0a356, 0, 0.55 + i * 0.36, 0.02, 3.3, 0.05, 0.05);
      for (let i = 0; i < 22; i++)
        ball(g, [leafy, 0x7fd158, 0x2e8f55][i % 3], -1.55 + (i % 8) * 0.44, 1.25 + ((i * 7) % 9) * 0.12, 0.08, 0.24, 0.17, 0.13);
      for (let i = 0; i < 9; i++) ball(g, i % 2 ? 0xffffff : 0xff9bbb, -1.5 + i * 0.38, 1.3 + ((i * 5) % 7) * 0.13, 0.2, 0.07, 0.07, 0.04);
    }, when, 4);
    // A bamboo spout that fills, tips and knocks: the terrace's little clock.
    piece(-9.75, 0, -3.35, (g) => {
      disc(g, 0x8d989d, 0, 0.2, 0, 0.4, 0.38, 0.3, 11);
      disc(g, 0x5fd0ee, 0, 0.385, 0, 0.33, 0.02);
      disc(g, 0x6f9f3d, -0.34, 0.6, -0.2, 0.05, 1.2);
      disc(g, 0x9dd751, -0.12, 1.1, -0.1, 0.05, 0.6).rotation.z = 1.25;
      for (let i = 0; i < 5; i++) ball(g, 0xb9c3c7, Math.sin(i * 1.3) * 0.5, 0.06, Math.cos(i * 1.3) * 0.5, 0.13, 0.08, 0.12);
    }, when, 5);
    spout = piece(-9.6, 0.72, -3.3, (g) => {
      disc(g, 0x9dd751, 0.05, 0, 0, 0.065, 0.62).rotation.z = 1.571;
      disc(g, 0x5d8a33, 0.05, 0, 0, 0.07, 0.05).rotation.z = 1.571;
    }, when, 5);
    const ends = [[-6.35, 2.75, -3.9], [-10.2, 2.45, -3.9], [-10.2, 2.35, 3.6]];
    piece(0, 0, 0, (g) => {
      for (const [x, y, z] of ends.slice(1)) box(g, wood, x, y / 2, z, 0.12, y, 0.12, 0.03);
    }, when, 4);
    rope([ends[0], [-8.2, 2.2, -3.9], ends[1]], when, 5);
    rope([ends[1], [-10.2, 1.85, -0.2], ends[2]], when, 5);
    lamp(-7.5, 2.02, -3.9, 0.52, when, 7);
    lamp(-9, 2, -3.9, 0.52, when, 9);
    lamp(-10.2, 1.72, -1.9, 0.52, when, 11);
    lamp(-10.2, 1.66, 1.5, 0.52, when, 13);
  }
  function pavilion() {
    const when = tier(3);
    piece(8.2, 0, -0.2, (g) => {
      box(g, wine, 0, -0.32, 0, 4.24, 0.6, 8.1, 0.1);
      box(g, 0x7c1a30, 0, 0, 0, 4.16, 0.1, 8.02, 0.04);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
        box(g, (i + j) % 2 ? 0xd9d08a : 0xcfc47a, i * 2 - 1, 0.055, (j - 1.5) * 1.95, 1.9, 0.03, 1.86, 0.01);
        box(g, 0x24344d, i * 2 - 1, 0.058, (j - 1.5) * 1.95 + 0.95, 1.94, 0.03, 0.06);
      }
      box(g, gold, 0, -0.1, 4.03, 4.24, 0.08, 0.04);
      box(g, red, -0.9, 0.08, 0.4, 1.1, 0.02, 6, 0.01);
      for (const x of [-1, 1]) box(g, gold, -0.9 + x * 0.5, 0.092, 0.4, 0.04, 0.01, 6);
    }, when, 0);
    // Stone lanterns mark the doorway. The carved arch frames the golden pass.
    piece(6.45, 0, 1.93, (g) => {
      for (const s of [-1, 1]) {
        disc(g, 0x8d989d, 0, 0.12, s * 0.86, 0.17, 0.24, 0.22, 8);
        disc(g, 0xa7b0b5, 0, 0.4, s * 0.86, 0.08, 0.36, 0.1, 8);
        box(g, 0xffb84d, 0, 0.7, s * 0.86, 0.22, 0.2, 0.22, 0.03);
        disc(g, 0x8d989d, 0, 0.88, s * 0.86, 0.06, 0.15, 0.25, 6);
        ball(g, gold, 0, 0.99, s * 0.86, 0.05);
      }
    }, when, 3);
    piece(8.24, 0, -5.25, (g) => {
      box(g, wine, 0, -0.22, 0, 4.08, 0.46, 2.75);
      box(g, 0xe2a454, 0, 0.035, 0, 4.08, 0.054, 2.73);
      box(g, 0xb53344, 0, 0.065, 0.43, 4.08, 0.006, 1.37);
      for (const s of [-1, 1]) box(g, gold, 0, 0.069, 0.43 + s * 0.605, 4.08, 0.004, 0.032);
    }, when, 0);
    piece(7.4, 0, -6.44, (g) => {
      for (const s of [-1, 1]) {
        disc(g, red, s * 0.92, 1.25, 0, 0.11, 2.5, 0.14, 12);
        disc(g, dark, s * 0.92, 0.14, 0, 0.18, 0.28);
        disc(g, gold, s * 0.92, 1.7, 0, 0.13, 0.08);
      }
      box(g, red, 0, 2.12, 0, 2.3, 0.14, 0.15, 0.03);
      box(g, wine, 0, 2.52, 0, 2.7, 0.16, 0.26, 0.04);
      box(g, gold, 0, 2.63, 0, 2.8, 0.05, 0.3, 0.02);
      box(g, gold, 0, 2.31, 0.04, 0.36, 0.28, 0.12, 0.02);
      for (const s of [-1, 1]) box(g, gold, s * 1.36, 2.68, 0, 0.18, 0.13, 0.27, 0.03).rotation.z = s * 0.5;
    }, when, 4);
    // Three gilded screens stand behind the golden pass.
    piece(8.9, 0, -6.55, (g) => {
      for (let i = -1; i <= 1; i++) {
        const f = group(g, i * 0.86, 1.05, Math.abs(i) * 0.12);
        f.rotation.y = -i * 0.24;
        box(f, dark, 0, 0, 0, 0.88, 1.9, 0.09, 0.02);
        box(f, i ? 0xf6cf73 : 0xffe09a, 0, 0, 0.045, 0.78, 1.76, 0.03);
        if (i) {
          line(f, 0x5a2b1c, [[-0.28 * i, -0.8, 0.08], [-0.08 * i, -0.1, 0.08], [0.22 * i, 0.5, 0.08]], 0.026);
          for (let j = 0; j < 7; j++) ball(f, j % 2 ? 0xff9bbb : 0xffffff, (-0.22 + j * 0.08) * i, -0.3 + j * 0.14, 0.09, 0.08, 0.08, 0.03);
        } else {
          disc(f, red, 0, 0.25, 0.07, 0.25, 0.02).rotation.x = 1.571;
          for (let j = 0; j < 3; j++) ball(f, 0x2f7fa3, (j - 1) * 0.24, -0.62, 0.06, 0.17, 0.2, 0.03);
        }
      }
    }, when, 4);
    piece(10.2, 0, -0.2, (g) => {
      for (let i = -3; i <= 3; i++) {
        box(g, red, 0, 0.4, i * 1.2, 0.1, 0.8, 0.1, 0.02);
        ball(g, gold, 0, 0.84, i * 1.2, 0.08);
      }
      for (const y of [0.38, 0.72]) box(g, red, 0, y, 0, 0.07, 0.07, 7.6, 0.02);
    }, when, 3);
    piece(8.2, 0, 3.72, (g) => {
      for (let i = -2; i <= 2; i++) box(g, red, i * 0.96, 0.24, 0, 0.09, 0.48, 0.09, 0.02);
      box(g, gold, 0, 0.48, 0, 4, 0.07, 0.09, 0.02);
    }, when, 3);
    // Bonsai on a stand, in the corner by the front rail.
    piece(9.55, 0, 3.05, (g) => {
      box(g, dark, 0, 0.3, 0, 0.84, 0.08, 0.62, 0.02);
      for (const a of [-1, 1]) for (const b of [-1, 1]) box(g, dark, a * 0.34, 0.16, b * 0.23, 0.07, 0.26, 0.07);
      box(g, 0x2f7fa3, 0, 0.44, 0, 0.66, 0.2, 0.44, 0.05);
      line(g, 0x6b3a22, [[0.05, 0.5, 0], [-0.12, 0.72, 0], [0.12, 0.92, 0.02], [-0.03, 1.12, 0]], 0.055);
      for (const [x, y, w] of [[-0.24, 0.86, 0.24], [0.27, 1, 0.25], [-0.03, 1.22, 0.3]]) {
        ball(g, 0x2e8f55, x, y, 0, w, 0.11, w * 0.8);
        ball(g, 0x57b865, x, y + 0.05, 0.02, w * 0.75, 0.08, w * 0.6);
      }
    }, when, 6);
    const vip = (key, x, z, build, on, order) => {
      piece(x, 0, z, (g) => counter(g, { key, x, z }, 0x9a2036), when, order);
      if (build) piece(x, top, z, build, () => state.camp.tier > 2 && on(), order + 1);
      if (on !== yes) piece(x, top, z, cover, () => state.camp.tier > 2 && !on(), order + 1);
    };
    const yes = () => true;
    vip("pass", 7.4, -3.1, (g) => {
      box(g, gold, 0, 0.03, 0, 1.34, 0.06, 1.06, 0.03);
      box(g, 0xffe9a8, 0, 0.066, 0, 1.18, 0.02, 0.9, 0.02);
      for (const x of [-1, 1]) for (const z of [-1, 1]) disc(g, red, x * 0.56, 0.09, z * 0.42, 0.055, 0.06);
      disc(g, gold, 0, 0.18, -0.32, 0.17, 0.16, 0.25);
      ball(g, red, 0, 0.31, -0.32, 0.07);
    }, yes, 5);
    vip("mochi", 9.2, 0, (g) => {
      box(g, 0xf4d9c0, 0, 0.05, 0, 1.12, 0.09, 1, 0.04);
      for (let i = 0; i < 9; i++) ball(g, [0xffc4d6, 0xfffaf0, 0xb9e08c][i % 3], ((i % 3) - 1) * 0.32, 0.16, (Math.floor(i / 3) - 1) * 0.29, 0.14, 0.11, 0.13);
    }, () => uses("mochi"), 6);
    vip("shelf", 9.2, 1.7, (g) => station(g, { key: "shelf" }), yes, 7);
    vip("brew", 9.2, -1.7, (g) => {
      box(g, 0x33405a, 0, 0.05, 0, 1.24, 0.1, 1.08, 0.04);
      disc(g, 0xc98a2e, -0.28, 0.4, -0.18, 0.27, 0.62, 0.31, 18);
      ball(g, 0xe9b04e, -0.28, 0.72, -0.18, 0.27, 0.16, 0.27);
      ball(g, red, -0.28, 0.9, -0.18, 0.06);
      disc(g, 0xc98a2e, 0.02, 0.5, -0.05, 0.04, 0.34).rotation.z = 0.9;
      disc(g, 0x86c93f, -0.28, 0.42, 0.13, 0.11, 0.05).rotation.x = 1.571;
      disc(g, 0x3a3150, 0.3, 0.2, 0.18, 0.31, 0.2, 0.2);
      disc(g, 0x86c93f, 0.3, 0.3, 0.18, 0.28, 0.02);
      for (let i = 0; i < 2; i++) disc(g, cream, 0.12 + i * 0.32, 0.17, -0.34, 0.1, 0.16, 0.07);
    }, () => uses("brew"), 7);
    whisk = piece(9.5, top + 0.42, -1.52, (g) => {
      disc(g, 0xe0b874, 0, 0.14, 0, 0.045, 0.24);
      for (let i = 0; i < 8; i++) disc(g, 0xf0d3a0, Math.sin(i * 0.785) * 0.06, -0.03, Math.cos(i * 0.785) * 0.06, 0.012, 0.18);
    }, () => uses("brew"), 9);
    rope([[6.45, 2.4, -6.45], [8.2, 2.6, -6.36], [10.2, 2.4, -3.85]], when, 6);
    piece(10.2, 0, 3.6, (g) => box(g, red, 0, 1.2, 0, 0.12, 2.4, 0.12, 0.03), when, 5);
    rope([[10.2, 2.4, -3.85], [10.2, 1.95, -0.1], [10.2, 2.4, 3.6]], when, 6);
    lamp(6.35, 1.78, -6.32, 0.5, when, 8);
    lamp(10.2, 1.78, -1.9, 0.66, when, 10);
    lamp(10.2, 1.78, 1.6, 0.66, when, 12);
    lamp(9.95, 2.02, -3.72, 0.6, when, 14);
  }


  const skin = batchRig(root, () => true, rigid(new T.MeshStandardMaterial({ vertexColors: true })));
  const compact = visibleParts(skin);
  const glow = batchRig(lampRoot, () => true, rigid(new T.MeshLambertMaterial({ vertexColors: true })));
  skin.receiveShadow = true;
  skin.name = "bistro-kit";
  glow.castShadow = false;

  let clock = 0,
    kick = -9,
    built,
    rev,
    known,
    s,
    hob;
  /** Match the pieces to what the bistro owns. New ones hop in one by one. */
  function sync(now, snap) {
    if (built === state.stations && rev === state.camp.rev) return false;
    built = state.stations;
    rev = state.camp.rev;
    let first = Infinity,
      any = false;
    for (const p of pieces) {
      const on = !!p.when();
      if (on === p.shown) continue;
      p.shown = on;
      if (on && p.order < first) first = p.order;
      p.fresh = on;
      any = true;
    }
    for (const p of pieces) if (p.fresh) {
      p.born = snap ? -9 : now + (p.order - first) * 0.09;
      p.fresh = false;
    }
    return any;
  }
  const hide = (g, k) => g.scale.setScalar(k < 0.001 ? 0 : k);
  function update(time, now, alpha, reduced) {
    clock = now;
    for (const p of pieces) hide(p.g, p.shown ? (reduced ? 1 : back((now - p.born) / 0.55)) : 0);
    for (const l of lamps) {
      l.g.position.y = l.y + (reduced ? 0 : Math.sin(time * 1.9 + l.x + l.order) * 0.04 * l.sway);
      l.g.rotation.z = reduced ? 0 : Math.sin(time * 1.4 + l.order) * 0.08 * l.sway;
    }
    const { camp, chefs } = state;
    if (known !== state.stations) {
      known = state.stations;
      s = known.find((k) => k.key === "rice");
      hob = known.find((k) => k.key === "wok");
    }
    hide(mound, s.stock ? 0.55 + (0.45 * s.stock) / s.cap : 0.0011);
    const u = now - kick;
    lid.rotation.x = -(s.stock ? 0.16 : 0.02) - (u < 0.7 && !reduced ? 0.34 * Math.abs(Math.sin(u * 13)) * (1 - u / 0.7) : 0);
    lid.position.y = 0.46 + (reduced ? 0 : 0.012 * Math.sin(time * 9));
    const pans = hob.slots;
    for (let i = 0; i < 2; i++) {
      const busy = pans?.[i] && !pans[i].done;
      flames[i].scale.set(1, (busy ? 1.5 : 0.7) + (reduced ? 0 : 0.3 * Math.sin(time * 17 + i * 2)), 1);
      flames[i].rotation.y = reduced ? 0 : time * 0.8;
    }
    const chop = chefs[0].task === "board" || chefs[1].task === "board",
      stir = chefs[0].task === "brew" || chefs[1].task === "brew";
    blade.rotation.z = chop && !reduced ? 0.34 * Math.abs(Math.sin(now * 17)) - 0.05 : 0.42;
    whisk.rotation.y = stir ? now * 14 : 0;
    whisk.position.x = 9.5 + (stir ? 0.09 * Math.sin(now * 14) : 0);
    for (let i = 0; i < 4; i++) hide(tufts[i], 0.62 + 0.07 * camp.fresh[i]);
    // The spout fills for five seconds, then tips.
    const cycle = reduced ? 0 : time % 5.5;
    spout.rotation.z = cycle > 4.7 ? -0.75 * Math.sin(((cycle - 4.7) / 0.8) * Math.PI) : 0.26;
    for (const k of plots) {
      const plot = camp.plots[k.i],
        { stage, crop } = plot;
      if (k.stage !== stage || k.crop !== crop) {
        if (k.stage >= 0) k.born = now;
        k.stage = stage;
        k.crop = crop;
      }
      const rate = stage && stage < 4 && state.phase === "play" ? (plot.water ? 4 : 1) : 0;
      const grown = Math.min(1, (plot.grow + (alpha - 1) * rate) / GROW);
      const plop = reduced ? 1 : 1 + 0.26 * Math.exp(-6 * (now - k.born)) * Math.cos(15 * (now - k.born));
      const wind = reduced ? 0 : Math.sin(time * 1.7 + k.i * 1.3) * 0.05 + 0.16 * Math.exp(-3 * (now - k.splash)) * Math.sin((now - k.splash) * 16);
      hide(k.wet, stage && plot.water ? 1 : 0);
      hide(k.seed, stage === 1 ? plop * (0.9 + 0.3 * grown) : 0);
      hide(k.sprout, stage === 2 ? plop * (0.8 + 0.6 * grown) : 0);
      k.sprout.rotation.z = wind;
      for (let i = 0; i < 4; i++) {
        const mine = i === crop;
        hide(k.lush[i], mine && stage > 2 ? plop * (stage === 4 ? 1 : 0.72 + 0.25 * grown) : 0);
        hide(k.ripe[i], mine && stage === 4 ? plop * (1 + (reduced ? 0 : 0.04 * Math.sin(now * 4 + k.i))) : 0);
        k.lush[i].rotation.z = k.ripe[i].rotation.z = wind;
      }
      const bob = reduced ? 0 : Math.sin(now * 3 + k.i) * 0.06;
      hide(k.drop, thirsty(plot) ? 1 : 0);
      k.drop.position.y = (stage > 2 ? 1.72 : 1.3) + bob;
      hide(k.star, stage === 4 ? 1 : 0);
      k.star.position.y = 1.9 + bob;
      k.star.rotation.y = reduced ? 0 : now * 1.8;
    }
    compact();
  }
  const spray = (plot) => (plots[plot].splash = clock);
  return {
    sync, update, spray, lamps, glow, skin,
    steam: () => (kick = clock),
    /** True while a new wing is still arriving. */
    arriving: (now) => pieces.some((p) => p.shown && now < p.born + 0.6 && p.born > 0),
    pans: [-1, 1].map((x) => [wok.x + x * 0.33, top + 0.36, wok.z - 0.03]),
    reset() {
      clock = 0;
      kick = -9;
      for (const k of plots) k.stage = -1, (k.born = k.splash = -9);
      for (const p of pieces) p.shown = false;
      built = null;
      sync(0, true);
    },
  };
}
const mintish = 0x7ff0cf;

function plant(g, key, x, z, j) {
  const turn = j * 2.1;
  if (key === "shiso")
    for (let i = 0; i < 8; i++) {
      const a = turn + i * 0.785 + (i > 4 ? 0.4 : 0),
        r = i > 4 ? 0.09 : 0.17;
      const m = ball(g, i % 3 ? 0x7a3f92 : 0x3fa35a, x + Math.sin(a) * r, (i > 4 ? 0.4 : 0.24) + (i % 2) * 0.05, z + Math.cos(a) * r, 0.12, 0.035, 0.15);
      m.rotation.set(-0.35, a, 0);
    }
  else if (key === "scallion")
    for (let i = 0; i < 6; i++) {
      const a = turn + i * 1.05,
        m = disc(g, i % 2 ? 0x54b948 : 0x86d65a, x + Math.sin(a) * 0.09, 0.32, z + Math.cos(a) * 0.09, 0.012, 0.66 + (i % 3) * 0.1, 0.034, 6);
      m.rotation.set(Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2);
    }
  else if (key === "leaf") {
    ball(g, 0x2e8f4a, x, 0.2, z, 0.2, 0.2, 0.19);
    for (let i = 0; i < 9; i++) ball(g, i % 2 ? 0x4cb851 : 0x3a9e48, x + Math.sin(i * 2.4) * 0.15, 0.28 + (i % 3) * 0.05, z + Math.cos(i * 2.4) * 0.14, 0.085, 0.07, 0.085);
  } else {
    disc(g, 0x7a4a28, x, 0.18, z, 0.035, 0.38, 0.05, 7);
    ball(g, 0x3a9e48, x, 0.46, z, 0.2, 0.18, 0.19);
    for (let i = 0; i < 4; i++) ball(g, 0x57b865, x + Math.sin(i * 1.6) * 0.12, 0.52, z + Math.cos(i * 1.6) * 0.12, 0.11, 0.09, 0.11);
  }
}
function fruit(g, key, x, z, j) {
  const turn = j * 2.1;
  for (let i = 0; i < 5; i++) {
    const a = turn + i * 1.256;
    if (key === "shiso") ball(g, 0xffd23f, x + Math.sin(a) * 0.13, 0.42 + (i % 2) * 0.07, z + Math.cos(a) * 0.13, 0.05, 0.05, 0.05);
    else if (key === "scallion") ball(g, 0xffd23f, x + Math.sin(a) * 0.19, 0.66 + (i % 3) * 0.05, z + Math.cos(a) * 0.19, 0.045, 0.1, 0.045);
    else if (key === "leaf") ball(g, 0xd4f25a, x + Math.sin(a) * 0.12, 0.44 + (i % 2) * 0.05, z + Math.cos(a) * 0.12, 0.045, 0.1, 0.03).rotation.y = a;
    else ball(g, i % 2 ? 0xffc21c : 0xffd84a, x + Math.sin(a) * 0.19, 0.4 + (i % 3) * 0.08, z + Math.cos(a) * 0.18, 0.085, 0.082, 0.085);
  }
}
