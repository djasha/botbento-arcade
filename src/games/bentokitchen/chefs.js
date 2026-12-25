import * as T from "three";
import { art, group, box, disc, ball, hoop, line, fuse, lantern, food, wine, red, gold, cream } from "./assets.js";

// The synchronous exporter and offline player use the same joints and poses
// with primitive cushions in place of Blender's fluted and pinched surfaces.
function joint(parent, name, x, y, z, tint, build) {
  const g = group(parent, x, y, z);
  g.name = name;
  const baked = art()?.chef.getObjectByName(name);
  if (baked) {
    const m = baked.clone();
    m.geometry = m.geometry.clone();
    m.material = new T.MeshStandardMaterial({ vertexColors: true, color: tint });
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  } else {
    build(g);
    fuse(g);
  }
  return g;
}
// Each chef keeps the same baked head and wears their own hair color. The
// accessories below join the same skin, so a distinct face costs no draw.
const hairs = { yuzu: 0x3d5a45, kuma: 0x8a4a22, hana: 0x3a2350 };
function dye(m, id) {
  const { color } = m.geometry.attributes;
  if (!hairs[id] || !color) return;
  const base = new T.Color(0x522439),
    next = new T.Color(hairs[id]),
    rgb = new T.Float32BufferAttribute(new Float32Array(color.count * 3), 3);
  for (let i = 0; i < color.count; i++) {
    const r = color.getX(i),
      g = color.getY(i),
      b = color.getZ(i),
      q = r / base.r;
    // Shaded copies of the hair tone, clear of the darker eyes and mouth.
    if (q > 0.6 && q < 1.1 && Math.abs(g / base.g - q) < 0.14 && Math.abs(b / base.b - q) < 0.14)
      rgb.setXYZ(i, next.r * q, next.g * q, next.b * q);
    else rgb.setXYZ(i, r, g, b);
  }
  m.geometry.setAttribute("color", rgb);
}
function accessories(head, hat, id) {
  if (id === "kuma") {
    // Round bear ears peek over the toque.
    for (const i of [-1, 1]) {
      ball(hat, 0x8a4a22, i * 0.385, 0.42, 0.04, 0.155, 0.155, 0.09);
      ball(hat, 0xffc793, i * 0.385, 0.415, 0.105, 0.088, 0.09, 0.04);
    }
  } else if (id === "hana") {
    // Two buns tied with blossoms.
    for (const i of [-1, 1]) {
      ball(head, hairs.hana, i * 0.515, 0.075, -0.1, 0.19, 0.185, 0.18);
      for (let j = 0; j < 5; j++)
        ball(head, 0xff8fb8, i * 0.545 + 0.056 * Math.cos(j * 1.257), 0.135 + 0.056 * Math.sin(j * 1.257), 0.062, 0.043, 0.043, 0.028);
      ball(head, gold, i * 0.545, 0.135, 0.088, 0.03);
    }
  } else if (id === "yuzu") {
    // Round glasses and a sprig on top.
    for (const i of [-1, 1]) {
      hoop(head, 0x2b6f5b, i * 0.183, 0, 0.462, 0.122, 0.016).rotation.set(0, i * 0.3, 0);
      ball(hat, 0x7fb93a, i * 0.09, 0.61, 0.02, 0.105, 0.036, 0.062).rotation.z = i * 0.5;
    }
    box(head, 0x2b6f5b, 0, 0.012, 0.482, 0.13, 0.024, 0.024);
  }
}
// How far an eased value travels in `dt`. Frame rate does not change the feel.
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
export function chef(parent, accent, id = "momo", stars = 0) {
  const root = group(parent),
    body = group(root);
  const skin = 0xffbd86,
    hair = 0x512437;
  joint(body, "Body", 0, 0, 0, 0xffffff, (g) => {
    ball(g, cream, 0, 0.48, 0, 0.345, 0.333, 0.26);
    ball(g, wine, 0, 0.2, 0, 0.285, 0.139, 0.224);
    ball(g, gold, 0, 0.426, 0.281, 0.072, 0.07, 0.032);
  });
  const apron = joint(body, "Apron", 0, 0, 0, accent, (g) => {
    box(g, accent, 0, 0.409, 0.171, 0.614, 0.396, 0.206, 0.09);
    disc(g, accent, 0, 0.631, 0, 0.319, 0.122);
    for (const s of [-1, 1]) box(g, accent, s * 0.154, 0.55, 0.22, 0.08, 0.239, 0.055);
  });
  const head = joint(body, "Head", 0, 1.021, 0, 0xffffff, (g) => {
    ball(g, skin, 0, 0, 0, 0.495, 0.43, 0.446);
    ball(g, hair, 0, 0.106, -0.127, 0.505, 0.406, 0.414);
    for (const s of [-1, 1]) {
      ball(g, skin, s * 0.485, -0.034, 0, 0.094, 0.118, 0.08);
      ball(g, 0xff8575, s * 0.282, -0.104, 0.359, 0.085, 0.046, 0.029);
      ball(g, hair, s * 0.32, 0.247, 0.267, 0.136, 0.184, 0.114).rotation.z = s * 0.627;
      ball(g, hair, s * 0.18, 0.144, 0.397, 0.069, 0.022, 0.024).rotation.z = -s * 0.2;
    }
    ball(g, hair, -0.076, 0.305, 0.346, 0.229, 0.09, 0.12).rotation.z = 0.32;
    ball(g, wine, 0, -0.124, 0.43, 0.078, 0.06, 0.022);
    ball(g, red, 0, -0.15, 0.449, 0.042, 0.021, 0.011);
  });
  for (const m of head.children) if (m.isMesh) dye(m, id);
  const eyes = joint(head, "Eyes", 0, 0, 0, 0xffffff, (g) => {
    for (const s of [-1, 1]) {
      ball(g, wine, s * 0.181, 0, 0.417, 0.058, 0.088, 0.035);
      ball(g, 0xffffff, s * 0.181 - 0.013, 0.032, 0.447, 0.019);
    }
  });
  const hat = joint(head, "Hat", 0, 0.327, 0, 0xffffff, (g) => {
    disc(g, cream, 0, 0.099, 0, 0.45, 0.238, 0.407);
    for (let i = 0; i < 9; i++)
      ball(g, cream, 0.305 * Math.cos(i * 0.698), 0.329, 0.278 * Math.sin(i * 0.698), 0.242, 0.252, 0.218);
    ball(g, cream, 0, 0.363, 0, 0.38, 0.258, 0.35);
  });
  // One trim per reward. Only the earned one has any size.
  const bands = [accent, 0xff91b0, gold].map((tint) =>
    joint(hat, "Band", 0, 0, 0, tint, (g) => disc(g, 0xffffff, 0, 0.05, 0, 0.456, 0.099)),
  );
  const pin = group(hat, 0.204, 0.096, 0.383);
  if (id === "kuma") {
    for (const i of [-1, 1]) ball(pin, 0x984121, i * 0.091, 0.076, 0, 0.075);
    ball(pin, 0xe98337, 0, 0, 0, 0.104);
  } else {
    for (let i = 0; i < 5; i++)
      ball(
        pin,
        id === "hana" ? 0xff72a1 : id === "yuzu" ? 0xb3d936 : red,
        0.074 * Math.cos(i * 1.257),
        0.074 * Math.sin(i * 1.257),
        0,
        0.062,
        0.062,
        0.042,
      );
    ball(pin, gold, 0, 0, 0.036, 0.054);
  }
  fuse(pin);
  const extra = [group(head), group(hat)];
  accessories(extra[0], extra[1], id);
  for (const g of extra) if (g.children.length) fuse(g);
  const hands = [],
    boots = [];
  for (const s of [-1, 1]) {
    hands.push(
      joint(body, "Hand", s * 0.352, 0.49, 0.114, 0xffffff, (g) => {
        ball(g, cream, 0, 0, 0, 0.148);
        ball(g, skin, 0, 0, 0.124, 0.127);
      }),
    );
    boots.push(joint(root, "Boot", s * 0.154, 0.11, 0.043, 0xffffff, (g) => ball(g, wine, 0, 0, 0, 0.14, 0.109, 0.195)));
  }
  const tool = group(hands[1], 0, 0, 0.246);
  box(tool, wine, 0, 0, 0, 0.076, 0.077, 0.333, 0.019);
  box(tool, 0xd5f5fa, 0, 0.065, 0.233, 0.062, 0.235, 0.332, 0.038);
  fuse(tool);
  const wok = group(hands[1], 0, 0, 0.22);
  box(wok, wine, 0, 0, 0.12, 0.064, 0.065, 0.369);
  disc(wok, 0x24304b, 0, 0, 0.473, 0.264, 0.124, 0.153);
  hoop(wok, 0xbfdce0, 0, 0.062, 0.473, 0.265, 0.019);
  for (let j = 0; j < 8; j++)
    ball(
      wok,
      [gold, red, 0x79be3e, cream][j % 4],
      Math.sin(j * 2.4) * 0.139,
      0.071,
      0.468 + Math.cos(j * 2.4) * 0.138,
      0.064,
      0.059,
      0.053,
    );
  fuse(wok);
  const carry = group(body, 0, 0.603, 0.579);
  const ribbon = group(apron);
  box(ribbon, gold, 0, 0.294, 0.275, 0.568, 0.038, 0.033);
  for (const i of [-1, 1]) box(ribbon, cream, 0.155 * i, 0.416, 0.278, 0.078, 0.078, 0.022).rotation.z = 0.785;
  fuse(ribbon);
  // Hidden parts stay in the shared skin at zero size. They cost no draw.
  function show(g, on) {
    if (g.visible === on && g.scale.x === +on) return;
    g.visible = on;
    g.scale.setScalar(+on);
  }
  let toque = 1;
  // A chosen accent outranks the pink trim. The golden toque outranks both.
  function dress(n, custom = false) {
    show(ribbon, n >= 1);
    const trim = n >= 3 ? 2 : n >= 2 && !custom ? 1 : 0;
    bands.forEach((g, i) => show(g, i === trim));
    toque = n >= 2 ? 1.105 : 1;
    hat.scale.setScalar(toque);
  }
  dress(stars);

  // Drawn motion only. Everything eases on render time, so a pose never snaps
  // to a simulation tick at 120 Hz.
  const m = { walk: 0, lag: 0, stride: 0, dash: 0, carry: 0, busy: 0, squash: 0, speed: 0, cheer: 0, worry: 0, look: 0, sway: 0, swing: 0, five: 0, side: 1, turn: 0 };
  function rest() {
    for (const k in m) m[k] = 0;
  }
  /** A springy squash (positive) or stretch (negative). */
  function bump(force) {
    m.speed += force;
  }
  function cheer(seconds) {
    m.cheer = Math.max(m.cheer, seconds);
  }
  /** Raise the palm nearest a teammate standing at `bearing`, and clap it. */
  function five(seconds, bearing) {
    m.five = seconds;
    m.side = Math.sin(bearing) < 0 ? -1 : 1;
    m.turn = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  }
  function pose(t, p, ready, reduced, angle = Math.atan2(p.dx, p.dz), dt = 0, alpha = 1, rate = 1, worry = 0, look = 0) {
    const still = reduced || !dt;
    const span = still ? 1e9 : dt;
    const moving = p.moving && !reduced ? 1 : 0;
    m.walk += (moving - m.walk) * ease(span, 15);
    m.lag += (m.walk - m.lag) * ease(span, 5.5);
    m.dash += ((p.dash && !reduced ? 1 : 0) - m.dash) * ease(span, 20);
    m.carry += ((p.hand && !p.task ? 1 : 0) - m.carry) * ease(span, 18);
    m.busy += ((p.task ? 1 : 0) - m.busy) * ease(span, 22);
    m.worry += (worry - m.worry) * ease(span, 7);
    m.look += (look - m.look) * ease(span, 8);
    m.stride += dt * (15.5 + 7 * m.dash) * m.walk;
    m.cheer = Math.max(0, m.cheer - dt);
    m.five = Math.max(0, m.five - dt);
    if (reduced) m.squash = m.speed = m.cheer = m.five = 0;
    else {
      m.speed += (-260 * m.squash - 17 * m.speed) * dt;
      m.squash = Math.max(-0.2, Math.min(0.24, m.squash + m.speed * dt));
    }
    const wave = reduced ? 0 : Math.sin(t * 4 + p.slot);
    const walk = Math.sin(m.stride) * m.walk,
      step = Math.abs(walk);
    // Knife and wok land on the exact ticks that sound: twelve per stroke.
    const stroke = reduced || !(p.task || ready) ? 0 : ready ? t * 1.5 : (p.work + (alpha - 1) * rate) / 12;
    const lift = Math.sin(Math.PI * (stroke - Math.floor(stroke))),
      flip = Math.sin(Math.PI * stroke) ** 2;
    const party = Math.min(1, m.cheer * 5),
      hop = party * Math.abs(Math.sin(m.cheer * 10.5));
    // Up in a tenth of a second, a slap at the top, and back to work.
    const palm = Math.min(1, m.five * 6) * Math.min(1, (FIVE - m.five) * 11),
      slap = palm * Math.max(0, 1 - Math.abs(m.five - FIVE + 0.2) * 9);

    body.position.y = 0.02 * wave * (1 - m.walk) + step * 0.075 + hop * 0.17;
    body.rotation.set(m.walk * 0.055 + 0.31 * m.dash, palm * Math.max(-0.7, Math.min(0.7, m.turn * 0.5)), -m.side * palm * 0.1 + walk * 0.092 + (party ? party * Math.sin(m.cheer * 10.5) * 0.09 : 0));
    const squash = m.squash + 0.035 * m.walk * Math.cos(2 * m.stride) - 0.05 * m.dash - 0.04 * hop + 0.012 * wave;
    body.scale.set(1 + squash * 0.55, 1 - squash, 1 + squash * 0.55 + 0.08 * m.dash);
    head.rotation.x = (ready ? -0.25 : -0.205) + m.busy * 0.1 + step * 0.03;
    head.rotation.y = m.look * 0.42 * (1 - m.busy);
    head.rotation.z = wave * 0.055 - walk * 0.05;
    // The toque is soft. It trails starts and stops and flops against the step.
    m.sway += (walk - m.sway) * ease(span, 9);
    m.swing += (m.squash - m.swing) * ease(span, 12);
    hat.rotation.set((m.lag - m.walk) * 0.42 - 0.07 * m.walk - 0.1 * m.dash, 0, -m.sway * 0.2 + wave * 0.018);
    hat.position.y = 0.322 + 0.034 * step + wave * 0.012 + hop * 0.04;
    hat.scale.set(toque * (1 + m.swing * 0.4), toque * (1 - m.swing * 0.9 + 0.05 * step), toque * (1 + m.swing * 0.4));
    const blink = !reduced && (t + 0.6 + p.slot * 0.82) % 3.31 < 0.122;
    eyes.scale.set(1 + 0.13 * m.worry, blink ? 0.095 : (1 + 0.17 * m.worry) * (1 - 0.62 * party) * (1 - 0.18 * m.busy), 1);
    eyes.position.x = m.look * 0.03;
    eyes.position.y = 0.012 * party - 0.012 * m.busy;
    const board = p.task === "board",
      pan = p.task === "wok" || p.task === "pot";
    for (let i = 0; i < 2; i++) {
      const h = hands[i],
        s = i ? 1 : -1;
      // Rest, carry, work and celebrate blend into one another.
      let x = s * (0.352 - 0.075 * m.carry),
        y = 0.49 + 0.075 * m.carry + s * walk * 0.05,
        z = 0.114 + 0.215 * m.carry - s * walk * 0.13 * (1 - m.carry);
      if (board) {
        y += i ? 0.05 + 0.2 * lift : 0.02;
        z += i ? 0.12 : 0.17;
        x += i ? -0.13 : 0.1;
      } else if (pan) {
        y += i ? 0.03 + 0.15 * flip : 0.05 * lift;
        z += i ? 0.1 + 0.08 * flip : 0.05;
      } else if (ready) {
        x = i ? 0.352 : -0.481 - wave * 0.042;
        y = i ? 0.49 + flip * 0.1 : 0.746 + wave * 0.097;
        z = i ? 0.114 : 0.193;
      }
      x += s * party * 0.1;
      y += party * (0.36 + 0.09 * Math.sin(m.cheer * 21 + i * 2));
      if (s === m.side && palm) {
        // Out past the brim of the toque, where both cameras can see it.
        x += (s * (0.8 + 0.13 * slap) - x) * palm;
        y += (1.36 + 0.14 * slap - y) * palm;
        z += (0.16 - z) * palm;
      }
      h.scale.setScalar(1 + (s === m.side ? 0.42 * palm : 0));
      h.position.set(x, y, z);
      h.scale.y *= 1 + 0.12 * lift * m.busy;
      boots[i].position.z = 0.04 + s * walk * 0.145;
      boots[i].position.y = 0.107 + Math.max(0, s * walk) * 0.12 + hop * 0.15;
      boots[i].rotation.x = -s * walk * 0.35;
    }
    show(tool, board);
    show(wok, ready || pan);
    tool.rotation.x = -0.5 * lift;
    wok.rotation.x = ready || pan ? 0.1 - 0.42 * flip : 0;
    root.rotation.y = ready ? (p.slot ? -0.28 : 0.28) : angle;
  }
  return { root, carry, pose, dress, bump, cheer, five, rest };
}

/** How long a high-five lasts, in seconds. */
export const FIVE = 0.85;
/**
 * Spots the moments two chefs should celebrate: a fever, or a pass that ends
 * in the other chef's hands. Runs beside the shift and never changes it, so
 * both devices of an online match see the same clap on the same tick.
 */
export function highFives(state) {
  const cue = { kind: "five", slot: -1, x: 0, z: 0, pass: false };
  const FLY = 17, REST = 110;
  let due = -1, to = 0, item = null, rest = 0;
  function clap(queue, pass) {
    const [a, b] = state.chefs;
    cue.x = (a.x + b.x) / 2;
    cue.z = (a.z + b.z) / 2;
    cue.pass = pass;
    due = -1;
    rest = REST;
    queue.push(cue);
  }
  function step(queue) {
    if (rest) rest--;
    let fever = false;
    for (let i = 0; i < state.events.length; i++) {
      const e = state.events[i];
      if (e.kind === "fever") fever = true;
      else if (e.kind === "toss" && e.to !== undefined && !rest) {
        due = FLY;
        to = e.to;
        item = state.chefs[to].hand;
      }
    }
    if (fever) return clap(queue, false);
    if (due < 0 || due--) return;
    // A clean pass is still in the catcher's hands when it lands.
    if (item && state.chefs[to].hand === item) clap(queue, true);
  }
  function reset() {
    due = -1;
    rest = 0;
  }
  return { step, reset };
}

export function createAsset(accent = "#ff6b4a") {
  const g = group();
  g.name = "Momo's lantern stall";
  const rig = chef(g, accent);
  rig.root.position.set(-0.308, 0, 0);
  rig.pose(0.28, { slot: 0 }, true, false);
  const counter = group(g);
  disc(counter, wine, 0, -0.103, 0, 1.272, 0.195, 1.163, 40);
  hoop(counter, gold, 0, -0.049, 0, 1.245, 0.031);
  box(counter, 0xa8512b, 0.657, 0.278, 0.29, 0.716, 0.556, 0.748, 0.065);
  box(counter, 0xffb667, 0.657, 0.588, 0.29, 0.82, 0.105, 0.838, 0.042);
  box(counter, wine, 0.792, 0.955, -0.299, 0.089, 1.95, 0.088);
  box(counter, wine, 0.782, 1.923, -0.117, 0.102, 0.094, 0.553);
  lantern(counter, 0.782, 1.43, 0.101).scale.setScalar(0.807);
  food(counter, "golden", 0.652, 0.649, 0.362).scale.setScalar(0.81);
  for (let i = 0; i < 2; i++)
    line(
      counter,
      cream,
      [
        [0.56 + i * 0.143, 0.945, 0.531],
        [0.591 + i * 0.143, 1.029, 0.52],
        [0.546 + i * 0.143, 1.122, 0.525],
      ],
      0.012,
    );
  fuse(counter);
  return g;
}
