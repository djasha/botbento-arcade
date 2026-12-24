import { batchRig } from "../../rig-batch.js";
import * as T from "three";
import { batch, group } from "./assets.js";
import { characters } from "./roster.js";

const ink = 0x211934,
  gold = 0xffb42b,
  cream = 0xffedca,
  white = 0xfffafa;
const sides = [-1, 1];
const coats = { bao: 0xd94016, shiba: 0xf88a28, kitsune: 0xffe9ee, mochi: 0xdff6ff, tanuki: 0x9d5545 };
const gear = { bao: 0x262240, shiba: 0x193350, kitsune: 0x762886, mochi: 0x4476b5, tanuki: 0x322940 };

function weapon(parent, kind, glow) {
  const w = group(parent, "Signature");
  const { add, build } = batch(w, "Relic");
  if (kind === "kitsune") {
    for (let i = -4; i <= 4; i++) {
      const t = i * 0.28;
      add("cube", i % 2 ? 0xff4363 : cream, 0.39 * Math.sin(t), 0.39 * Math.cos(t), 0, 0.19, 0.69, 0.065, 0, 0, -t);
      add("cube", gold, 0.34 * Math.sin(t), 0.34 * Math.cos(t), 0.04, 0.026, 0.72, 0.03, 0, 0, -t);
    }
  } else if (kind === "shiba") {
    add("drum", ink, 0, 0, 0, 0.48, 0.1, 0.48);
    add("hoop", glow, 0, 0, 0, 0.5, 0.5, 0.5, Math.PI / 2);
    add("drum", glow, 0, 0, 0, 0.26, 0.13, 0.26);
  } else {
    const hammer = kind === "mochi";
    add("drum", hammer ? ink : 0xa83112, 0, 0, 0, 0.067, hammer ? 1.25 : 2.44, 0.067);
    for (const i of sides)
      for (let j = 0; j < 4; j++) {
        add("drum", j === 0 ? glow : gold, 0, i * (1.11 - j * 0.26) * (hammer ? 0.5 : 1), 0, 0.092, j === 0 ? 0.24 : 0.048, 0.092);
      }
    if (hammer) {
      add("hex", ink, 0, 0.72, 0, 0.36, 0.88, 0.36, 0, 0, Math.PI / 2);
      for (const i of sides) add("hex", gold, i * 0.43, 0.72, 0, 0.4, 0.13, 0.4, 0, 0, Math.PI / 2);
      for (let i = 0; i < 5; i++)
        add("spike", glow, 0.17 * Math.sin(i * 1.257), 0.72 + 0.17 * Math.cos(i * 1.257), 0.36, 0.14, 0.38, 0.08, 0, 0, -i * 1.257);
    } else
      for (const i of sides) {
        add("drum", gold, 0, i * 1.23, 0, 0.11, 0.065, 0.11);
        add("gem", 0xfff39c, 0, i * 1.33, 0, 0.09, 0.16, 0.09);
      }
  }
  build();
  return w;
}

function head(parent, kind, glow) {
  const face = group(parent, "Head", 0, 1.47, 0.04);
  const { add, build } = batch(face, "Mask");
  const bao = kind === "bao",
    dog = kind === "shiba",
    fox = kind === "kitsune";
  const cat = kind === "mochi",
    boss = kind === "tanuki";
  const fur = coats[kind],
    dark = gear[kind],
    earH = fox ? 0.49 : dog ? 0.38 : cat ? 0.29 : 0.255;
  add(kind + "Head", fur, 0, 0, 0, 0.685, 0.575, 0.563);
  for (const i of sides) {
    const x = i * 0.48,
      y = 0.395 + (earH - 0.25) * 0.65,
      tilt = -i * (fox ? 0.36 : 0.48);
    add(kind + "Ear", bao ? cream : fur, x, y, -0.014, 0.212, earH, 0.16, 0, 0, tilt);
    add(kind + "Ear", bao ? ink : fox ? 0xfc5790 : 0xb94e4b, x, y, 0.056, 0.152, earH * 0.8, 0.14, 0, 0, tilt);
    if (bao || boss) {
      add("orb", boss ? ink : cream, i * 0.448, -0.112, 0.31, 0.267, 0.125, 0.17, 0, -i * 0.25, i * 0.45);
      add("spike", boss ? ink : cream, i * 0.587, -0.124, 0.235, 0.13, 0.36, 0.145, 0, 0, -i * 1.26);
      add("orb", boss ? ink : 0x821f14, i * 0.255, -0.045, 0.475, 0.162, 0.2, 0.087, 0, i * 0.37, -i * 0.46);
    }
    if (dog || boss) {
      add("hex", ink, i * 0.635, 0.005, 0, 0.245, 0.144, 0.245, 0, 0, Math.PI / 2);
      add("hex", glow, i * 0.71, 0.005, 0, 0.176, 0.08, 0.176, 0, 0, Math.PI / 2);
      add("hex", dark, i * 0.751, 0.005, 0, 0.112, 0.09, 0.112, 0, 0, Math.PI / 2);
      add("cube", glow, i * 0.815, 0.008, 0, 0.052, 0.108, 0.053, 0, 0, -0.27);
    }
    if (fox || cat)
      for (let j = 0; j < 2; j++)
        add("orb", fox ? 0xe11b4f : 0x497da8, i * 0.424, -0.1 - j * 0.075, 0.437, 0.115, 0.024, 0.03, 0, i * 0.65, i * 0.32);
    add("orb", cream, i * 0.182, -0.222, 0.445, 0.245, 0.145, 0.123, 0, i * 0.34, i * 0.34);
    add("orb", boss ? 0xff2335 : ink, i * 0.259, 0.003, 0.514, 0.094, 0.125, 0.055, 0, i * 0.34, -i * 0.08);
    add("orb", boss ? 0xffff84 : white, i * 0.25 - 0.018, 0.052, 0.565, 0.033, 0.039, 0.016);
    add("puff", dog ? glow : white, i * 0.277, -0.052, 0.562, 0.015, 0.014, 0.009);
    add("orb", bao || dog ? cream : dark, i * 0.27, 0.147, 0.515, 0.118, 0.041, 0.038, 0, i * 0.38, i * 0.29);
    add("orb", 0xff816e, i * 0.406, -0.118, 0.473, 0.066, 0.033, 0.019, 0, i * 0.61);
    add("orb", cream, i * 0.074, -0.19, 0.551, 0.115, 0.084, 0.063);
    add("orb", ink, i * 0.044, -0.218, 0.612, 0.055, 0.012, 0.009, 0, 0, -i * 0.32);
  }
  add("orb", cat ? 0xf06483 : ink, 0, -0.134, 0.599, 0.075, 0.052, 0.037);
  add("orb", white, -0.018, -0.116, 0.63, 0.024, 0.01, 0.009);
  add("drum", dark, 0, 0.291, -0.013, 0.65, 0.133, 0.558, -0.043);
  add("drum", glow, 0, 0.325, -0.013, 0.654, 0.042, 0.562, -0.043);
  add("hex", gold, 0, 0.29, 0.565, 0.111, 0.046, 0.111, Math.PI / 2);
  add("gem", glow, 0, 0.29, 0.604, 0.063, 0.08, 0.03);
  if (boss) {
    add("hex", ink, 0, 0.475, 0, 0.535, 0.18, 0.475);
    for (const i of sides) add("spike", gold, 0.39 * i, 0.635, 0, 0.112, 0.52, 0.15, 0, 0, -i * 0.81);
    add("gem", gold, 0, 0.62, 0.405, 0.154, 0.29, 0.075);
  } else for (const i of sides) add("spike", fur, i * 0.086, 0.54, 0, 0.122, 0.235, 0.11, 0, 0, -0.54);
  build();
  return face;
}

export function fighter(kind, accent, batchBody = false) {
  const root = group(null, kind),
    body = group(root, "Stance");
  const boss = kind === "tanuki",
    mob = kind === "gear";
  const glow = accent ?? characters.find((c) => c.id === kind)?.accent ?? "#ff244a";
  const dark = gear[kind] ?? ink;
  const b = batch(body, "Tunic"),
    add = b.add;
  const arms = [],
    boots = [],
    weapons = [];
  let face, tail;
  if (mob) {
    add("orb", 0x625475, 0, 0.82, 0, 0.63, 0.59, 0.57);
    add("cube", ink, 0, 0.855, 0.441, 0.95, 0.38, 0.25);
    for (const i of sides) {
      add("cube", 0xff3444, i * 0.203, 0.887, 0.58, 0.23, 0.095, 0.041, 0, 0, i * 0.29);
      add("hex", gold, i * 0.589, 0.854, 0, 0.216, 0.164, 0.216, 0, 0, Math.PI / 2);
    }
    add("drum", gold, 0, 1.46, 0, 0.049, 0.26, 0.049);
    for (const i of sides) add("hoop", gold, i * 0.13, 1.604, 0, 0.138, 0.137, 0.55);
    for (let j = 0; j < 8; j++) {
      const t = (j * Math.PI) / 4;
      add("cube", gold, 0.58 * Math.sin(t), 0.82 + 0.58 * Math.cos(t), -0.02, 0.14, 0.186, 0.17, 0, 0, -t);
    }
  } else {
    face = head(body, kind, glow);
    if (boss)
      for (const i of sides) {
        add("hex", gold, i * 0.505, 0.934, 0.09, 0.258, 0.315, 0.292, 0, 0, i * 0.4);
        add("hex", ink, i * 0.505, 1.027, 0.09, 0.265, 0.21, 0.29, 0, 0, i * 0.4);
        add("spike", cream, i * 0.651, 1.211, 0.11, 0.099, 0.409, 0.099, 0, 0, -i * 0.424);
      }
    add(kind + "Coat", dark, 0, 0.693, 0, 0.41, 0.474, 0.35);
    add("orb", boss ? 0x86525c : cream, 0, 0.735, 0.147, 0.299, 0.359, 0.245);
    for (const i of sides) add("cube", boss ? gold : dark, i * 0.144, 0.831, 0.342, 0.094, 0.46, 0.053, 0, i * 0.3, -i * 0.56);
    add("drum", glow, 0, 0.575, 0, 0.466, 0.122, 0.411);
    add("hex", gold, 0, 0.571, 0.424, 0.089, 0.05, 0.089, Math.PI / 2);
    add("drum", glow, 0, 1.023, 0, 0.48, 0.18, 0.429);
    for (const i of sides) add("orb", boss ? 0x803340 : glow, i * 0.196, 0.819, -0.441, 0.242, 0.471, 0.081, 0.46, 0, -i * 0.28);
    tail = group(body, "Tail", 0, 0.56, -0.186);
    const t = batch(tail, "Plume");
    if (kind === "kitsune") {
      for (let i = -1; i <= 1; i++) {
        t.add("orb", white, i * 0.361, 0.376, -0.451, 0.221, 0.592, 0.207, -0.62, 0, -i * 0.64);
        t.add("gem", glow, i * 0.658, 0.758, -0.722, 0.134, 0.307, 0.143, -0.62, 0, -i * 0.64);
      }
    } else {
      for (let i = 0; i < 7; i++) {
        const c = kind === "bao" ? (i % 2 ? 0x812020 : 0xff6925) : i === 6 ? cream : coats[kind];
        const r = (kind === "mochi" ? 0.1 : 0.165) + 0.038 * Math.sin(i * 0.6);
        t.add("orb", c, 0.055 * i, 0.025 * i * i - 0.072 * i, -0.216 - 0.128 * i, r, r, r);
      }
    }
    t.build();
  }
  b.build();
  for (const i of sides) {
    const arm = group(body, "Gauntlet " + i, i * (mob ? 0.57 : 0.424), 0.81, 0);
    arms.push(arm);
    const a = batch(arm, "Paw");
    a.add("orb", dark, i * 0.065, -0.026, 0.108, 0.173, 0.166, 0.243, -0.12);
    a.add("drum", gold, i * 0.113, -0.02, 0.254, 0.184, 0.12, 0.184, Math.PI / 2);
    a.add("glove", mob ? 0xb03c42 : dark, i * 0.115, 0.035, 0.417, 0.215, 0.198, 0.204);
    a.add("orb", glow, i * 0.115, 0.084, 0.48, 0.209, 0.151, 0.172);
    for (let k = -1; k <= 1; k++) a.add("puff", boss ? gold : cream, i * 0.115 + k * 0.083, 0.084, 0.63, 0.033, 0.043, 0.026);
    a.add("orb", dark, i * 0.02, -0.04, 0.523, 0.096, 0.096, 0.107);
    a.build();
    if (!mob && !boss && (i === 1 || kind === "kitsune")) {
      const w = weapon(arm, kind, glow);
      w.position.set(i * 0.113, 0.032, 0.56);
      w.rotation.z = -i * 0.28;
      if (kind === "bao") {
        w.position.y = 0.17;
        w.scale.setScalar(0.831);
      }
      weapons.push(w);
    }
    const boot = group(body, "Boot " + i, i * 0.247, 0.206, 0);
    boots.push(boot);
    const f = batch(boot, "Sandal");
    f.add("orb", dark, 0, 0.132, 0, 0.17, 0.217, 0.169);
    f.add("boot", dark, 0, -0.018, 0.046, 0.205, 0.159, 0.265);
    f.add("orb", gold, 0, -0.127, 0.083, 0.196, 0.042, 0.237);
    f.add("drum", glow, 0, 0.102, 0, 0.193, 0.052, 0.193);
    f.build();
  }
  if (batchBody) batchRig(root, m => m.name !== "Relic",
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.065 }));
  const materials = [];
  root.traverse((n) => {
    if (n.isMesh) materials.push(n.material);
  });
  function animate(a, t, ready = false) {
    const attack = ["light", "aerial", "pound", "throw"].includes(a.anim);
    const cast = ["special", "ultimate", "twin"].includes(a.anim);
    const punch = attack ? Math.sin(Math.PI * Math.min(1, a.pose / (a.streak === 3 ? 24 : 14))) : 0;
    const scale = boss ? 1.64 : mob ? 0.8 : kind === "mochi" ? 1.06 : 1;
    const stride = a.running ? Math.sin(t * 17) : 0,
      breath = Math.sin(t * 3 + a.id) * 0.025;
    const stretch = a.flash ? -0.14 : a.wind ? -0.11 : a.y > 0.1 ? 0.075 : breath + 0.055 * Math.abs(stride);
    root.scale.setScalar(scale);
    body.scale.set(1 - stretch * 0.6, 1 + stretch, 1 - stretch * 0.6);
    body.rotation.x = a.anim === "roll" ? a.pose * 0.314 : a.flash ? -0.23 : 0.08 * punch;
    body.rotation.z = !a.hp ? 1.35 : a.stun ? 0.16 : 0.041 * stride;
    body.rotation.y =
      cast && kind !== "kitsune"
        ? (a.pose / 26) * 2 * Math.PI
        : attack && a.streak === 3
          ? (a.pose / 24) * 2 * Math.PI
          : 0.22 * punch;
    if (face) {
      face.rotation.z = 0.038 * Math.sin(t * 2 + a.id) - 0.064 * punch;
      face.rotation.x = 0.025 + breath + (a.wind ? 0.2 : 0);
      tail.rotation.y = 0.45 * Math.sin(t * 3 + a.id);
    }
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1;
      const swing = a.streak % 2 === i || a.streak === 3 ? punch : 0;
      arms[i].rotation.x = a.carry || a.wind ? -1.65 : -0.25 - 0.45 * swing + sign * (0.28 * stride + breath * 3);
      arms[i].position.z = swing * 0.51;
      arms[i].position.y = 0.805 + breath + sign * 0.052;
      boots[i].position.z = sign * (0.119 + 0.159 * stride);
      boots[i].position.y = 0.186 + Math.max(0, sign * stride * 0.16);
    }
    for (const w of weapons) {
      w.visible = cast || (ready && kind === "bao") || (kind === "kitsune" && attack);
      w.rotation.x = cast ? 1.38 - a.pose * 0.066 : 0.19;
    }
    const flash = a.flash > 3 ? 0.34 : a.fury === 100 ? 0.13 + 0.09 * Math.sin(t * 8) : 0;
    for (const m of materials) m.emissive.setRGB(flash, flash * 0.54, flash * 0.21);
  }
  return { root, animate, arms, weapons, glow };
}

export function createAsset(accent = "#ff5a36") {
  const root = group(null, "Bao · Guardian of the flame"),
    bao = fighter("bao", accent);
  bao.animate({ hp: 1, id: 0 }, 0, true);
  root.add(bao.root);
  const { add, build } = batch(root, "Carved lantern");
  const stone = 0x4b4660;
  for (const [y, r, h, c] of [
    [-0.1, 0.96, 0.2, stone],
    [-0.23, 0.82, 0.07, gold],
    [-0.32, 0.71, 0.13, ink],
    [-0.65, 0.46, 0.6, 0xff9126],
    [-0.99, 0.66, 0.14, stone],
    [-1.1, 0.58, 0.105, gold],
    [-1.23, 0.81, 0.181, ink],
  ])
    add("hex", c, 0, y, 0, r, h, r);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    add("cube", stone, 0.5 * Math.sin(a), -0.65, 0.5 * Math.cos(a), 0.09, 0.65, 0.09, 0, a);
    add("gem", ink, 0.49 * Math.sin(a + 0.393), -0.65, 0.49 * Math.cos(a + 0.393), 0.09, 0.148, 0.065, 0, a + 0.393);
  }
  build();
  return root;
}
