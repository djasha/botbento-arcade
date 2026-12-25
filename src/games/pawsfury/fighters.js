import { batchRig } from "../../rig-batch.js";
import * as T from "three";
import { batch, group, lacquer } from "./assets.js";
import { characters, rushLock } from "./roster.js";

const ink = 0x211934,
  gold = 0xffb42b,
  cream = 0xffedca,
  white = 0xfffafa;
const sides = [-1, 1];
const coats = { bao: 0xd94016, shiba: 0xf88a28, kitsune: 0xffe9ee, mochi: 0xdff6ff, tanuki: 0x9d5545 };
const TAU = Math.PI * 2,
  MIDDLE = 0.78;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// Ticks each move lasts in sim.js.
const spans = { roll: 20, throw: 16, lift: 10, special: 26, ultimate: 35, twin: 44, rush: 36 };
const [LEAN, TURN, ROLL, LIFT, PUSH, NOD, TILT, LEFT, RIGHT, REACHL, REACHR, SPREAD, STEP, TUCK, CHANNELS] = Array.from(
  { length: 15 },
  (_, i) => i,
);
const gear = { bao: 0x262240, shiba: 0x193350, kitsune: 0x762886, mochi: 0x4476b5, tanuki: 0x322940 };

function weapon(parent, kind, accent, live) {
  const w = group(parent, "Signature");
  // In a match the charged parts are brighter than white paint could be.
  const glow = live ? new T.Color(accent).multiplyScalar(1.9) : accent;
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
  const { add, build } = batch(face, "Mask", false, true);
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
  const b = batch(body, "Tunic", false, true),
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
    for (const i of sides) add("loop", gold, i * 0.13, 1.604, 0, 0.138, 0.137, 0.55);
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
    const a = batch(arm, "Paw", false, true);
    a.add("puff", dark, i * 0.065, -0.026, 0.108, 0.173, 0.166, 0.243, -0.12);
    a.add("drum", gold, i * 0.113, -0.02, 0.254, 0.184, 0.12, 0.184, Math.PI / 2);
    a.add("glove", mob ? 0xb03c42 : dark, i * 0.115, 0.035, 0.417, 0.215, 0.198, 0.204);
    a.add("puff", glow, i * 0.115, 0.084, 0.48, 0.209, 0.151, 0.172);
    for (let k = -1; k <= 1; k++) a.add("knob", boss ? gold : cream, i * 0.115 + k * 0.083, 0.084, 0.63, 0.033, 0.043, 0.026);
    a.add("puff", dark, i * 0.02, -0.04, 0.523, 0.096, 0.096, 0.107);
    a.build();
    if (!mob && !boss && (i === 1 || kind === "kitsune")) {
      const w = weapon(arm, kind, glow, batchBody);
      w.position.set(i * 0.113, 0.032, 0.56);
      w.rotation.z = -i * 0.28;
      if (kind === "bao") {
        w.position.y = 0.17;
        w.scale.setScalar(0.831);
      }
      w.size = w.scale.x;
      weapons.push(w);
    }
    const boot = group(body, "Boot " + i, i * 0.247, 0.206, 0);
    boots.push(boot);
    const f = batch(boot, "Sandal", false, true);
    f.add("puff", dark, 0, 0.132, 0, 0.17, 0.217, 0.169);
    f.add("boot", dark, 0, -0.018, 0.046, 0.205, 0.159, 0.265);
    f.add("orb", gold, 0, -0.127, 0.083, 0.196, 0.042, 0.237);
    f.add("drum", glow, 0, 0.102, 0, 0.193, 0.052, 0.193);
    f.build();
  }
  // Weapons join the body's draw. A sheathed one shrinks to nothing on its own joint.
  if (batchBody)
    batchRig(root, () => true, lacquer()).renderOrder = -4;
  const materials = [];
  if (!mob) root.traverse((n) => {
    if (n.isMesh) materials.push(n.material);
  });
  const scale = boss ? 1.64 : mob ? 0.8 : kind === "mochi" ? 1.06 : 1;
  root.scale.setScalar(scale);
  // Each frame writes a target pose, then the joints chase it. Blows snap, recoveries ease.
  const pose = new Float64Array(CHANNELS),
    goal = new Float64Array(CHANNELS);
  let fresh = true,
    squash = 0,
    recoil = 0,
    lastY = 0,
    lastFlash = 0,
    lastAnim = "",
    tumbleX = 1,
    tumbleZ = 0;
  function settle() {
    fresh = true;
    squash = recoil = lastY = lastFlash = 0;
    lastAnim = "";
  }
  /** Returns the landing speed on the frame the feet touch down, otherwise 0. */
  function animate(a, t, dt = 0, ready = false) {
    const anim = a.pose > 0 ? a.anim : "",
      heavy = a.streak === 3,
      span = anim === "light" || anim === "aerial" ? (heavy ? 24 : 14) : anim === "pound" ? (boss ? 38 : 52) : (spans[anim] ?? 20);
    const p = anim ? clamp01(1 - a.pose / span) : 1;
    // Full extension on contact, a short hold, then follow-through.
    const blow = p < 0.3 ? 1 + 0.16 * Math.sin((p / 0.3) * Math.PI) : 1 - smooth((p - 0.3) / 0.55);
    const load = a.chain > 0 ? smooth((p - 0.72) / 0.28) : 0;
    const vy = a.vy || 0,
      air = a.y > 0.12,
      run = a.running && !anim ? 1 : a.running ? 0.45 : 0;
    const stride = run * Math.sin(t * 17 + (a.id || 0)),
      breath = Math.sin(t * 3 + (a.id || 0) * 1.7);
    let spinX = 0,
      spinY = 0,
      spinZ = 0,
      stretch = air ? Math.max(-0.12, Math.min(0.2, vy * 0.9)) : 0.02 * breath + 0.05 * Math.abs(stride);
    let armed = false,
      twirl = 0;
    goal.fill(0);
    goal[LEAN] = 0.15 * run;
    goal[ROLL] = 0.05 * stride;
    goal[LIFT] = 0.05 * Math.abs(stride) + (ready ? 0.03 * Math.abs(Math.sin(t * 3.4 + (a.id || 0))) : 0);
    goal[NOD] = 0.03 + 0.03 * breath - (air ? vy * 1.1 : 0);
    goal[TILT] = 0.04 * Math.sin(t * 2 + (a.id || 0));
    goal[LEFT] = -0.25 - 0.55 * stride - 0.06 * breath;
    goal[RIGHT] = -0.25 + 0.55 * stride - 0.06 * breath;
    goal[STEP] = 0.119 + 0.21 * stride;
    goal[TUCK] = air ? 0.16 : 0;
    if (a.carry) goal[LEFT] = goal[RIGHT] = -1.65;
    switch (anim) {
      case "light":
      case "aerial": {
        const near = a.streak === 2 ? LEFT : RIGHT,
          far = near === LEFT ? RIGHT : LEFT,
          side = near === LEFT ? 1 : -1;
        if (heavy) {
          armed = true;
          goal[PUSH] = 0.24 * blow;
          stretch = 0.16 * blow;
          if (kind === "mochi") {
            goal[LEAN] = 0.52 * blow;
            goal[LEFT] = goal[RIGHT] = 0.3 - 2.5 * smooth((p - 0.4) / 0.5) * (1 - smooth((p - 0.85) / 0.15));
            stretch = -0.2 * blow;
          } else {
            spinY = TAU * (1 - (1 - Math.min(1, p / 0.62)) ** 3);
            goal[LEFT] = goal[RIGHT] = kind === "shiba" ? -1.5 * blow : -0.1;
            goal[SPREAD] = 1.05 * blow;
            goal[LIFT] = 0.34 * Math.sin(Math.PI * Math.min(1, p / 0.62));
          }
        } else {
          armed = kind === "kitsune";
          goal[near] = -0.12 - 0.32 * blow;
          goal[near === LEFT ? REACHL : REACHR] = 0.6 * blow;
          // Drop the back shoulder and cock the other paw for the next beat.
          goal[far] = 0.35 * blow - 0.3 * load;
          goal[near === LEFT ? REACHR : REACHL] = -0.16 * blow - 0.2 * load;
          goal[TURN] = side * (0.62 * blow - 0.3 * load);
          goal[ROLL] = side * 0.12 * blow;
          goal[LEAN] = 0.2 * blow;
          goal[PUSH] = 0.2 * blow - 0.07 * load;
          stretch = 0.09 * blow;
        }
        if (anim === "aerial") {
          goal[LEAN] = 0.62 * blow;
          goal[TUCK] = 0.3;
        }
        break;
      }
      case "throw":
        goal[LEFT] = goal[RIGHT] = -1.9 + 2 * smooth(p / 0.25);
        goal[LEAN] = 0.42 * blow;
        goal[PUSH] = 0.16 * blow;
        break;
      case "lift":
        goal[LEAN] = 0.5 * (1 - p);
        goal[LEFT] = goal[RIGHT] = 0.4 - 2.05 * p;
        break;
      case "special":
        armed = true;
        if (kind === "shiba") {
          goal[LEAN] = 0.72 * blow;
          goal[LEFT] = goal[RIGHT] = -0.05 - 0.75 * blow;
          goal[REACHL] = goal[REACHR] = 0.42 * blow;
          goal[STEP] = 0.42 * blow;
          twirl = p * 30;
          stretch = 0.14 * blow;
        } else if (kind === "kitsune") {
          spinX = -TAU * smooth(p / 0.7);
          goal[SPREAD] = 1.2 * blow;
          goal[LEFT] = goal[RIGHT] = -0.7 * blow;
          goal[TUCK] = 0.3;
        } else if (kind === "mochi") {
          goal[LEFT] = goal[RIGHT] = 0.42 - 2.7 * smooth((p - 0.3) / 0.3) * (1 - smooth((p - 0.72) / 0.28));
          goal[LEAN] = 0.6 * blow;
          stretch = -0.24 * blow + 0.2 * smooth((p - 0.3) / 0.3) * (1 - p);
        } else {
          spinY = TAU * 2 * (1 - (1 - p) ** 2);
          goal[SPREAD] = 0.8 * blow;
          goal[LEFT] = goal[RIGHT] = -0.2;
          twirl = p * 26;
          goal[LIFT] = 0.22 * Math.sin(Math.PI * p);
        }
        break;
      case "ultimate":
        armed = true;
        spinY = TAU * 3 * (1 - (1 - p) ** 2.2);
        goal[LEFT] = goal[RIGHT] = -2.3 + 1.7 * smooth((p - 0.55) / 0.35);
        goal[SPREAD] = 0.7;
        goal[LIFT] = 0.85 * Math.sin(Math.PI * Math.min(1, p * 1.12));
        stretch = 0.2 * Math.sin(Math.PI * p);
        twirl = p * 34;
        break;
      case "twin":
        // Both partners rise back to back with their arms to the sky.
        armed = true;
        spinY = TAU * 2 * smooth(p);
        goal[LEFT] = goal[RIGHT] = -2.75 + 0.12 * Math.sin(t * 40);
        goal[SPREAD] = 0.42;
        goal[NOD] = -0.42;
        goal[LIFT] = 1.35 * Math.sin(Math.PI * p);
        goal[TUCK] = 0.22;
        stretch = 0.18 * Math.sin(Math.PI * p);
        twirl = p * 20;
        break;
      case "roll": {
        if (lastAnim !== "roll") {
          const s = Math.sin(a.angle || 0),
            c = Math.cos(a.angle || 0),
            ahead = (a.vx || 0) * s + (a.vz || 0) * c,
            across = (a.vx || 0) * c - (a.vz || 0) * s;
          tumbleX = Math.abs(across) > Math.abs(ahead) ? 0 : ahead < 0 ? -1 : 1;
          tumbleZ = tumbleX ? 0 : across < 0 ? 1 : -1;
        }
        const turn = TAU * (1 - (1 - p) ** 1.7);
        spinX = tumbleX * turn;
        spinZ = tumbleZ * turn;
        goal[LEFT] = goal[RIGHT] = -1.2;
        goal[TUCK] = 0.42;
        goal[NOD] = 0.5;
        stretch = -0.2 * Math.sin(Math.PI * p);
        break;
      }
      case "pound":
        goal[LEFT] = goal[RIGHT] = 0.55 * blow - 0.3;
        goal[LEAN] = (boss ? 0.5 : 0.62) * blow;
        goal[PUSH] = 0.18 * blow;
        stretch = -0.24 * blow;
        break;
      case "rush":
        goal[LEAN] = 0.62;
        goal[LEFT] = goal[RIGHT] = -0.12;
        goal[REACHL] = goal[REACHR] = 0.35;
        goal[STEP] = 0.4 * Math.sin(t * 34);
        goal[NOD] = -0.4;
        break;
    }
    if (a.wind > 0) {
      // Match the braced stance to the moment the floor lane stops tracking.
      const k = smooth(1 - a.wind / (a.windup || 20)),
        tremble = k * k * 0.05 * Math.sin(t * 74);
      if (a.move === "rush") {
        goal[LEAN] = (a.wind <= rushLock ? 0.67 : 0.42) * k;
        goal[LEFT] = goal[RIGHT] = 1.05 * k;
        goal[PUSH] = -0.3 * k;
        goal[STEP] = 0.24 + 0.16 * Math.sin(t * 38) * k;
        stretch = -0.16 * k;
      } else {
        goal[LEFT] = goal[RIGHT] = -0.4 - 2.35 * k;
        goal[LEAN] = -0.34 * k;
        goal[LIFT] = (boss ? 0.16 : 0.24) * k;
        stretch = 0.13 * k;
      }
      goal[ROLL] = tremble;
      goal[TURN] = tremble * 2;
    } else if (a.stun > 0 && !anim) {
      if (boss) {
        goal[ROLL] = 0.2 * Math.sin(t * 7);
        goal[LEAN] = 0.22 + 0.08 * Math.sin(t * 9);
        goal[TILT] = 0.38 * Math.sin(t * 7 + 1);
        goal[LEFT] = goal[RIGHT] = 0.35;
      } else {
        goal[LEAN] = air ? -0.85 : -0.38;
        goal[NOD] = -0.35;
        goal[LEFT] = goal[RIGHT] = -1.35;
        goal[SPREAD] = 0.6;
        goal[TUCK] = 0.12;
      }
    }
    if (a.assist > 0) {
      goal[RIGHT] = -2.35 + 0.1 * Math.sin(t * 18);
      goal[LEAN] = 0.3;
      goal[TURN] = -0.3;
    }
    if (a.victory) {
      // The curtain call takes over even for a partner who fell in the last wave.
      goal.fill(0);
      spinX = spinY = spinZ = stretch = 0;
      armed = kind === "bao" || kind === "kitsune";
      goal[NOD] = -0.12 + 0.05 * breath;
      goal[STEP] = 0.14;
      if (kind === "bao") {
        goal[LEFT] = -1.2;
        goal[RIGHT] = -0.72;
        goal[SPREAD] = 0.72;
        goal[TURN] = -0.18;
        twirl = t * 9;
      } else if (kind === "shiba") {
        goal[LIFT] = 0.46 + 0.13 * breath;
        goal[TUCK] = 0.18;
        goal[LEFT] = 0.31;
        goal[RIGHT] = -1.44;
        goal[SPREAD] = 0.7;
        goal[TILT] = -0.18;
      } else if (kind === "kitsune") {
        goal[SPREAD] = 0.87;
        goal[LEFT] = -0.58 - 0.64 * breath;
        goal[RIGHT] = -0.58 + 0.64 * breath;
        goal[ROLL] = 0.12 * breath;
      } else {
        const phase = (t * 1.55) % 1;
        const hop = 4 * phase * (1 - phase);
        goal[LIFT] = hop * 0.64;
        goal[LEFT] = goal[RIGHT] = -1.25 * hop;
        goal[SPREAD] = 0.95;
        goal[LEAN] = -0.23 * hop;
        stretch = 0.3 * hop - 0.19;
      }
    } else if (a.hp <= 0) {
      // Down but reaching up, higher as the high-five charges.
      const k = (a.revive || 0) / 60;
      goal.fill(0);
      goal[ROLL] = 1.32 - 1.05 * k;
      goal[LIFT] = 0.22;
      goal[RIGHT] = -1.2 - 1.2 * k + 0.12 * Math.sin(t * 9);
      goal[LEFT] = -0.6;
      goal[STEP] = 0.1;
      goal[NOD] = 0.2 - 0.4 * k;
      stretch = 0.02 * breath;
    }
    const step = Math.min(dt, 1 / 30),
      snap = fresh ? 1 : 1 - Math.exp(-dt * (anim && p < 0.34 ? 72 : anim ? 30 : 20));
    for (let i = 0; i < CHANNELS; i++) pose[i] += (goal[i] - pose[i]) * snap;
    // A small spring carries jumps, landings and hits past their target and back.
    let landed = 0;
    if (!ready && !fresh) {
      if (lastY > 0.05 && a.y <= 0.02) {
        landed = 0.3 + Math.min(0.7, Math.abs(vy) + lastY);
        recoil -= 4.4 * landed;
      } else if (lastY <= 0.02 && a.y > 0.02) recoil += 2.6;
      if (a.flash > lastFlash) recoil -= boss ? 0.9 : 3.2;
    }
    lastY = a.y || 0;
    lastFlash = a.flash || 0;
    lastAnim = anim;
    // Reduced motion passes a whole second: take the pose, skip the bounce.
    if (dt >= 1) squash = recoil = 0;
    else if (fresh || !dt) squash = fresh ? stretch : squash;
    else {
      recoil += ((stretch - squash) * 560 - recoil * 25) * step;
      squash = Math.max(-0.36, Math.min(0.34, squash + recoil * step));
    }
    fresh = false;
    body.scale.set(1 - squash * 0.62, 1 + squash, 1 - squash * 0.62);
    body.rotation.set(pose[LEAN] + spinX, pose[TURN] + spinY, pose[ROLL] + spinZ);
    // Somersaults turn about the belly. The body group pivots at the feet.
    body.position.set(
      MIDDLE * Math.sin(spinZ),
      pose[LIFT] + MIDDLE * (2 - Math.cos(spinX) - Math.cos(spinZ)),
      pose[PUSH] - MIDDLE * Math.sin(spinX),
    );
    if (face) {
      face.rotation.set(pose[NOD], -0.45 * pose[TURN], pose[TILT]);
      tail.rotation.y = (0.45 + 0.25 * run) * Math.sin(t * (3 + 6 * run) + (a.id || 0));
      tail.rotation.x = -0.9 * squash - (air ? vy * 1.6 : 0);
    }
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1,
        arm = arms[i],
        boot = boots[i];
      arm.rotation.x = pose[i ? RIGHT : LEFT];
      arm.rotation.y = sign * pose[SPREAD];
      arm.position.z = pose[i ? REACHR : REACHL];
      arm.position.y = 0.805 + 0.02 * breath + sign * 0.03;
      boot.position.z = sign * pose[STEP];
      boot.position.y = 0.186 + Math.max(0, sign * stride * 0.18) + pose[TUCK] * (i ? 1 : 0.55);
      boot.rotation.x = pose[TUCK] * 1.4 - sign * 0.5 * stride;
    }
    for (const w of weapons) {
      // A full meter draws the weapon and keeps it out.
      w.visible = armed || (ready && kind === "bao") || (!a.victory && a.fury === 100 && a.hp > 0 && !a.carry);
      w.scale.setScalar(w.visible ? w.size : 0);
      w.rotation.x = a.victory ? -w.parent.rotation.x : armed ? 0.72 : 0.19;
      if (kind === "kitsune") w.rotation.z = Math.sign(w.position.x) * (a.victory ? -0.8 + 0.5 * breath : -0.28);
      w.rotation.y = kind === "shiba" ? twirl : 0;
      if (kind === "bao") w.rotation.z = -0.28 + twirl;
    }
    const pulse = a.victory ? 0.1 : a.flash > 3 ? 0.34 : a.fury === 100 ? 0.14 + 0.09 * Math.sin(t * 8) : a.inv > 20 ? 0.1 + 0.1 * Math.sin(t * 34) : 0;
    const danger = a.wind > 0 ? 0.34 * smooth(1 - a.wind / (a.windup || 20)) * (0.6 + 0.4 * Math.sin(t * 30)) : 0;
    for (const m of materials) m.emissive.setRGB(pulse + danger, pulse * (a.flash > 3 ? 0.82 : 0.54), pulse * (a.flash > 3 ? 0.62 : 0.21));
    return landed;
  }
  return { root, animate, settle, arms, weapons, glow: new T.Color(glow).getHex(), owner: -1 };
}

export function createAsset(accent = "#ff5a36") {
  const root = group(null, "Bao · Guardian of the flame"),
    bao = fighter("bao", accent);
  bao.animate({ hp: 1, id: 0 }, 0, 0, true);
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
