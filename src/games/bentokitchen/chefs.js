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
  const band = joint(hat, "Band", 0, 0, 0, accent, (g) => disc(g, 0xffffff, 0, 0.05, 0, 0.456, 0.099));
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
  function dress(n) {
    ribbon.visible = n >= 1;
    band.children[0].material.color.set(n >= 3 ? gold : n >= 2 ? 0xff91b0 : accent);
    hat.scale.setScalar(n >= 2 ? 1.105 : 1);
  }
  dress(stars);
  function pose(t, p, ready, reduced, angle = Math.atan2(p.dx, p.dz)) {
    const wave = reduced ? 0 : Math.sin(t * 4 + p.slot);
    const walk = p.moving && !reduced ? Math.sin(t * 16) : 0;
    const chop = (p.task || ready) && !reduced ? Math.sin(t * 19) : 0;
    body.position.y = 0.023 * wave + Math.abs(walk) * 0.078;
    body.rotation.set(p.dash ? 0.35 : Math.abs(walk) * 0.09, 0, walk * 0.079);
    head.rotation.x = ready ? -0.25 : -0.205;
    head.rotation.z = wave * 0.059;
    eyes.scale.y = !reduced && (t + 0.6 + p.slot * 0.82) % 3.31 < 0.122 ? 0.095 : 1;
    hat.position.y = 0.322 + 0.031 * Math.abs(walk) + wave * 0.013;
    for (let i = 0; i < 2; i++) {
      const h = hands[i];
      h.position.x = ready && !i ? -0.481 - wave * 0.042 : (i ? 1 : -1) * 0.352;
      h.position.y = ready && !i ? 0.746 + wave * 0.097 : 0.49 + (i === 1 ? chop * 0.105 : 0);
      h.position.z = ready && !i ? 0.193 : p.hand ? 0.309 : 0.107;
      h.scale.y = 1 + 0.14 * chop;
      boots[i].position.z = 0.04 + (i ? 1 : -1) * walk * 0.135;
      boots[i].position.y = 0.107 + Math.max(0, (i ? 1 : -1) * walk) * 0.111;
    }
    tool.visible = p.task === "board";
    wok.visible = ready || p.task === "wok" || p.task === "pot";
    wok.rotation.x = wave * 0.18;
    root.rotation.y = ready ? (p.slot ? -0.28 : 0.28) : angle;
  }
  return { root, carry, pose, dress, band, tool, wok, ribbon };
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
