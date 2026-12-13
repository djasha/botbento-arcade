import * as THREE from "three";
import { Parts } from "./geometry.js";
import { LANE } from "./course.js";
import { meta } from "./meta.js";

const ink = 0x182034,
  coat = 0x185b65,
  velvet = 0x33223b,
  cuff = 0x69aeac;
const leather = 0x8c4029,
  dark = 0x452435,
  brass = 0xf3af45,
  bone = 0xffdfa2;
const hair = 0x552938,
  skin = 0xc4734d;
const half = Math.PI * 0.5;
const both = [-1, 1];

const folds = 24;
function makeScarf(accent) {
  const geometry = new THREE.BufferGeometry();
  const colors = [],
    triangles = [];
  const tint = new THREE.Color();
  for (let tail = 0; tail < 2; tail++) {
    const offset = tail * (folds + 1) * 3;
    for (let k = 0; k <= folds; k++) {
      for (let i = 0; i < 3; i++) {
        tint.set(k === folds - 3 || k === folds - 5 ? bone : accent);
        tint.multiplyScalar(i === 0 ? 0.64 : i === 1 ? 1 : 1.24);
        colors.push(tint.r, tint.g, tint.b);
        const a = offset + k * 3 + i;
        if (i < 2 && k < folds) triangles.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
    }
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(colors.length), 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.4);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  mesh.name = "Scarf";
  mesh.position.set(-0.112, 0.582, 0.158);
  mesh.castShadow = true;
  return mesh;
}

function flow(scarf, time, idle, slide) {
  scarf.rotation.x = -slide * 1.03;
  const geometry = scarf.geometry;
  const pos = geometry.attributes.position;
  let v = 0;
  for (let tail = 0; tail < 2; tail++) {
    const phase = time * (idle ? 3.3 : 8.5) + tail * 0.79;
    for (let k = 0; k <= folds; k++) {
      const t = k / folds,
        wind = Math.sin(7.54 * t - phase);
      const x = -t * (idle ? 0.989 : 0.676) + t * (tail * 0.234 + 0.095 * Math.sin(phase * 0.61 + t));
      const y =
        (0.139 - 0.19 * tail) * Math.sin(Math.PI * t) +
        (0.092 + 0.071 * t) * wind * t -
        t * t * (0.154 + 0.078 * tail) +
        slide * t * 0.322;
      const z = t * (idle ? 0.871 : 1.33) * (1 - tail * 0.211);
      const tilt = 0.762 + 0.414 * Math.sin(5.8 * t - phase * 0.616);
      for (let i = -1; i <= 1; i++) {
        const w = i * (0.119 - tail * 0.03) * (1 - 0.14 * t);
        pos.setXYZ(v++, x + w * Math.cos(tilt), y + w * Math.sin(tilt) + (i === 0 ? 0.014 : 0), z + w * 0.22);
      }
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

export function createAsset(accent = meta.accent) {
  const root = new THREE.Group();
  root.name = "Pip";
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 });
  cloth.name = "Dyed fabric and leather";
  function joint(parent, name, x, y, z, build) {
    const p = new Parts();
    build(p);
    const node = p.mesh(cloth, name);
    node.position.set(x, y, z);
    node.castShadow = true;
    parent.add(node);
    return node;
  }

  const hips = joint(root, "Hips", 0, 0.865, 0, (p) => {
    p.soft(0, 0.005, 0, 0.405, 0.225, 0.303, ink);
    p.soft(0, 0.092, 0, 0.457, 0.082, 0.326, leather);
    p.soft(0, 0.094, -0.164, 0.1, 0.054, 0.023, brass);
    p.soft(-0.206, 0.047, 0.052, 0.12, 0.15, 0.23, dark, 0, 0, -0.12);
  });
  const jacket = joint(hips, "Jacket", 0, 0.067, 0, (p) => {
    p.soft(0, 0.28, 0, 0.46, 0.505, 0.326, coat);
    p.oval(0, 0.413, -0.01, 0.552, 0.269, 0.362, coat);
    p.soft(0, 0.087, 0, 0.475, 0.05, 0.347, cuff);
    p.soft(0, 0.245, -0.166, 0.018, 0.321, 0.012, brass);
    for (const side of both) {
      p.soft(side * 0.159, 0.32, -0.143, 0.048, 0.441, 0.05, leather, 0, 0, -side * 0.13);
      p.soft(side * 0.178, 0.376, -0.171, 0.062, 0.069, 0.019, brass);
      p.soft(side * 0.166, 0.491, 0.012, 0.063, 0.081, 0.292, dark);
    }
    // Flap, binding, buckles and enamel post emblem on the back of the bag.
    p.soft(0, 0.251, 0.235, 0.45, 0.463, 0.225, dark);
    p.soft(0, 0.261, 0.267, 0.409, 0.426, 0.187, leather);
    p.soft(0, 0.36, 0.315, 0.431, 0.186, 0.118, 0xbb6333);
    p.soft(0, 0.245, 0.362, 0.232, 0.14, 0.025, bone);
    for (const side of both) {
      p.bar([side * 0.112, 0.307, 0.377], [0, 0.231, 0.377], 0.018, 0.009, leather);
      p.soft(side * 0.164, 0.248, 0.363, 0.031, 0.32, 0.035, dark);
      p.soft(side * 0.164, 0.173, 0.379, 0.045, 0.049, 0.024, brass);
    }
    p.column(0, 0.231, 0.387, 0.034, 0.034, 0.019, accent, 10, half);
    p.column(0, 0.486, 0.232, 0.072, 0.072, 0.548, bone, 12, 0, 0, half);
    for (const side of both)
      p.column(side * 0.157, 0.486, 0.232, 0.077, 0.077, 0.045, leather, 12, 0, 0, half);
    p.oval(0, 0.559, 0, 0.522, 0.178, 0.433, accent);
    p.oval(-0.075, 0.613, 0.029, 0.425, 0.126, 0.423, accent, 0, 0, -0.11);
  });

  joint(jacket, "Head", 0, 0.754, -0.008, (p) => {
    p.oval(0, 0.007, -0.025, 0.404, 0.425, 0.392, skin);
    p.oval(0, 0.036, 0.062, 0.454, 0.424, 0.371, hair);
    p.oval(0, -0.035, -0.212, 0.066, 0.069, 0.045, skin);
    for (const side of both) {
      p.oval(side * 0.188, -0.018, -0.014, 0.081, 0.117, 0.077, skin);
      p.oval(side * 0.084, -0.007, -0.207, 0.038, 0.072, 0.019, ink);
      p.oval(side * 0.084, 0.009, -0.219, 0.014, 0.016, 0.006, bone);
      p.soft(side * 0.086, 0.053, -0.199, 0.078, 0.017, 0.017, hair, 0, 0, side * 0.13);
      p.oval(side * 0.184, 0.017, -0.081, 0.073, 0.226, 0.104, hair, 0, 0, -side * 0.22);
      p.oval(side * 0.176, -0.059, 0.117, 0.128, 0.234, 0.153, 0x6a3340, -0.22, 0, side * 0.14);
      p.oval(side * 0.11, -0.106, 0.162, 0.151, 0.184, 0.14, hair, -0.4, 0, side * 0.25);
    }
    p.oval(0, 0.168, 0.02, 0.537, 0.295, 0.51, velvet);
    p.column(0, 0.117, 0.014, 0.248, 0.252, 0.084, ink, 24);
    p.column(0, 0.091, 0.014, 0.25, 0.25, 0.021, brass, 24);
    p.oval(0, 0.092, -0.193, 0.461, 0.042, 0.319, dark, -0.16);
    p.oval(0, 0.302, 0.027, 0.073, 0.041, 0.069, brass);
    p.column(0, 0.161, 0.01, 0.269, 0.269, 0.032, accent, 24);
    for (const side of both) {
      p.column(side * 0.103, 0.186, -0.225, 0.086, 0.08, 0.073, brass, 14, half, -side * 0.24);
      p.oval(side * 0.11, 0.185, -0.257, 0.132, 0.126, 0.065, 0x205062);
      p.oval(side * 0.11 - 0.025, 0.21, -0.289, 0.041, 0.019, 0.006, bone);
      p.column(side * 0.25, 0.105, 0, 0.039, 0.039, 0.02, brass, 10, 0, 0, half);
    }
  });

  for (const side of both) {
    const id = side === 1 ? "R" : "L";
    const thigh = joint(hips, "Thigh" + id, side * 0.116, 0, 0, (p) => {
      p.soft(0, -0.175, 0, 0.206, 0.435, 0.232, ink);
      p.soft(0, -0.277, 0, 0.21, 0.042, 0.235, side > 0 ? leather : velvet);
    });
    const shin = joint(thigh, "Shin" + id, 0, -0.39, 0, (p) => {
      p.soft(0, -0.116, 0, 0.159, 0.332, 0.172, velvet);
      p.oval(0, 0, -0.022, 0.18, 0.186, 0.175, dark);
      p.soft(0, -0.266, 0, 0.173, 0.24, 0.179, leather);
      p.soft(0, -0.172, 0, 0.195, 0.075, 0.204, bone);
      p.soft(0, -0.235, 0, 0.183, 0.043, 0.19, dark);
      p.soft(side * 0.09, -0.234, 0, 0.024, 0.046, 0.054, brass);
    });
    joint(shin, "Boot" + id, 0, -0.39, 0, (p) => {
      p.soft(0, 0.002, -0.058, 0.192, 0.171, 0.329, dark);
      p.soft(0, -0.07, -0.058, 0.194, 0.05, 0.337, 0x191629);
      p.soft(0, -0.036, -0.058, 0.195, 0.019, 0.335, brass);
    });
    const sleeve = joint(jacket, "Sleeve" + id, side * 0.263, 0.445, 0, (p) => {
      p.soft(0, -0.102, 0, 0.175, 0.344, 0.195, coat);
      p.soft(0, -0.115, 0, 0.181, 0.056, 0.201, cuff);
      p.oval(0, -0.252, 0, 0.165, 0.172, 0.166, coat);
    });
    joint(sleeve, "Glove" + id, 0, -0.266, 0, (p) => {
      p.soft(0, -0.101, 0, 0.148, 0.267, 0.155, coat);
      p.soft(0, -0.2, 0, 0.161, 0.078, 0.176, bone);
      p.oval(0, -0.294, 0, 0.154, 0.2, 0.177, dark);
      p.oval(-side * 0.059, -0.27, -0.051, 0.072, 0.126, 0.091, leather);
    });
  }
  jacket.add(makeScarf(accent));
  animateCourier(rigFor(root), { y: 0, x: 0, lane: 0, stride: 0 }, 0, true);
  return root;
}

export function rigFor(root) {
  const rig = {};
  root.traverse((node) => {
    rig[node.name] = node;
  });
  return rig;
}

export function animateCourier(rig, state, time, idle) {
  const wave = Math.sin(time * 2.4);
  const jump = Math.min(1, state.y * 2.6);
  const slide = Math.min(1, (state.slide || 0) * 10);
  const stumble = Math.sin((Math.PI * (state.stumble || 0)) / 0.62);
  const lean = (state.lane * LANE - state.x) / LANE;
  const phase = idle ? 0 : state.stride;
  const bob = idle ? wave * 0.009 : -0.047 * Math.cos(2 * phase - 2.05);
  const impact = Math.sin((Math.PI * (state.bounce || 0)) / 0.26);
  const fall = THREE.MathUtils.smoothstep(-state.vy || 0, 0.2, 8.7);
  rig.Hips.position.y = 0.807 + bob * (1 - jump) - 0.563 * slide - 0.129 * impact - 0.13 * stumble;
  rig.Hips.rotation.y = -0.31 * (state.lead || 1) * jump;
  rig.Jacket.rotation.set(
    (idle ? -0.051 + wave * 0.02 : -0.258 - 0.04 * Math.sin(phase * 2)) +
      slide * 1.28 -
      jump * (0.08 + 0.14 * fall) -
      stumble * 0.52 -
      0.21 * impact,
    idle ? -0.28 : 0.15 * Math.sin(phase) * (1 - jump) + 0.52 * (state.lead || 1) * jump,
    -0.18 * lean + 0.13 * stumble - 0.133 * (state.lead || 1) * jump,
  );
  rig.Head.rotation.set(
    idle ? 0.069 : 0.204 - 0.28 * slide,
    idle ? -0.78 + 0.08 * wave : 0.25 * -lean,
    0.04 * wave,
  );
  for (const side of both) {
    const id = side === 1 ? "R" : "L";
    const t = (phase / (2 * Math.PI) + (side > 0 ? 0 : 0.5)) % 1;
    // Two-link leg IK. The boot stays planted through the contact part
    // of each stride, then swings forward with the heel lifted.
    const f = Math.max(0, (t - 0.32) / 0.68);
    const forward = idle
      ? side * 0.124
      : t <= 0.32
        ? 0.35 - (0.76 * t) / 0.32
        : -0.41 + 0.76 * f * f * (3 - 2 * f) - 0.222 * Math.sin(2 * Math.PI * f);
    const lift = idle ? 0 : 0.441 * Math.sin(Math.PI * f) * (1 + 0.32 * Math.cos(Math.PI * f));
    const drop = rig.Hips.position.y - 0.099 - lift;
    const bend = Math.acos(
      THREE.MathUtils.clamp((forward * forward + drop * drop) / (0.39 * 0.39 * 2) - 1, -1, 1),
    );
    let upper = Math.atan2(forward, drop) + 0.5 * bend;
    let lower = -bend;
    // Tuck the forward knee, extend the landing foot, then absorb the
    // impact through the pelvis and shoulders. Use the actual takeoff leg.
    const leads = (state.lead || 1) === side;
    upper += jump * ((leads ? 1.27 - 0.72 * fall : -0.61 + 0.74 * fall) - upper);
    lower += jump * ((leads ? -1.17 + 0.69 * fall : -1.91 + 1.01 * fall) - lower);
    upper += slide * ((side > 0 ? 1.42 : 1.91) - upper);
    lower += slide * ((side > 0 ? -0.08 : -0.96) - lower);
    rig["Thigh" + id].rotation.set(upper, 0, side * (leads ? 0.238 : 0.134) * jump);
    rig["Shin" + id].rotation.x = lower;
    rig["Boot" + id].rotation.x = -upper - lower - lift * 1.08 - jump * 0.39 - slide * 0.74;
    const swing = Math.cos(t * Math.PI * 2 + 0.21);
    const pump = -0.408 - 0.89 * swing;
    const airArm = leads ? -1.06 + 0.58 * fall : 1.24 - 1.17 * fall;
    rig["Sleeve" + id].rotation.set(
      idle ? -0.319 : pump + (airArm - pump) * jump - 0.32 * impact,
      0,
      side * (0.127 + (0.776 + 0.49 * fall) * jump + 0.45 * stumble + 0.28 * slide + 0.23 * impact),
    );
    rig["Glove" + id].rotation.x = idle ? 0.57 : 1.14 - 0.69 * jump;
  }
  flow(rig.Scarf, time, idle, slide);
}
