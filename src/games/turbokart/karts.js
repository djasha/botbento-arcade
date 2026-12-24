import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { parts } from "./assets.js";
import { tier } from "./sim.js";

let library, loading;
// The single-file export forbids network requests and uses the inline rig.
export function hasArtPack() {
  return (
    typeof document !== "undefined" &&
    typeof document.querySelector === "function" &&
    !document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")
  );
}
export function prepare() {
  if (!hasArtPack()) return;
  return (loading ??= new GLTFLoader()
    .loadAsync("./turbokart/pepper.glb")
    .then(({ scene }) => {
      library = Object.fromEntries(scene.children.map((m) => [m.name, m.geometry]));
    })
    .catch(() => {
      loading = null;
    })); // The embedded recipe also works offline.
}

function buildPart(recipe) {
  const meshes = recipe.map(([shape, color, x, y, z, w, h, d, rz, rx, ry]) => {
    let g;
    if (shape === "box") g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.21);
    else {
      g =
        shape === "ball"
          ? new T.SphereGeometry(0.5, 14, 9)
          : new T.CylinderGeometry(shape === "cyl" ? 0.5 : 0.055, 0.5, 1, 18);
      g = g.toNonIndexed().scale(w, h, d);
    }
    g.deleteAttribute("uv");
    g.rotateX((rx * Math.PI) / 180)
      .rotateZ((rz * Math.PI) / 180)
      .rotateY((ry * Math.PI) / 180)
      .translate(x, y, z);
    const tint = new T.Color("#" + color);
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    g.setAttribute("color", colors);
    return g;
  });
  return mergeGeometries(meshes);
}

export function kartModel(animal, accent, cache = {}, gallery = false) {
  const root = new T.Group(),
    paint = new T.Color(accent);
  const mat = gallery
    ? new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 })
    : new T.MeshPhongMaterial({ vertexColors: true, shininess: 34, specular: 0x252331 });
  const local = {};
  function part(name, parent, x, y, z) {
    let g = (cache[name] ??= !gallery && library?.[name] ? library[name].clone() : buildPart(parts[name]));
    if (name === "body" || name === "wheel") {
      if (!local[name]) {
        const tinted = (local[name] = g.clone()),
          c = tinted.attributes.color;
        for (let i = 0; i < c.count; i++)
          if (c.getX(i) > 0.99 && c.getY(i) < 0.001 && c.getZ(i) < 0.001) c.setXYZ(i, paint.r, paint.g, paint.b);
      }
      g = local[name];
    }
    const mesh = new T.Mesh(g, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const body = part("body", root, 0, 0, 0),
    head = part(animal, body, 0, 2.16, 0.08);
  const ears = part(animal + "Ears", head, 0, 0.48, 0);
  const scarf = part("scarf", body, 0, 1.62, 0.4),
    pipes = part("pipes", body, 0, 0.6, 1.25);
  const bar = part("bar", body, 0, 1.28, -0.57);
  const wheels = [];
  for (const x of [-1, 1])
    for (const z of [-0.94, 0.95]) {
      const wheel = part("wheel", root, x, 0.48, z);
      wheel.rotation.order = "YXZ";
      wheels.push(wheel);
    }
  return { root, body, head, ears, pipes, scarf, wheels, bar };
}

export function createAsset(accent = "#ff5e3a") {
  const podium = new T.Group(),
    { root, head } = kartModel("kibo", accent, {}, true);
  podium.name = "Kibo • Pepper Kart";
  podium.add(root);
  root.position.y = -0.95;
  head.rotation.y = -0.17;
  const base = new T.Mesh(
    new T.CylinderGeometry(2.37, 2.46, 0.32, 64),
    new T.MeshStandardMaterial({ color: 0x181f3b }),
  );
  base.position.y = -1.12;
  podium.add(base);
  const stripe = new T.MeshStandardMaterial({ color: accent });
  const rim = new T.Mesh(new T.TorusGeometry(2.365, 0.048, 8, 64), stripe);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.98;
  podium.add(rim);
  const white = new T.MeshStandardMaterial({ color: 0xfff3da });
  for (let row = 0; row < 5; row++) {
    const seg = new T.RingGeometry(0.01 + 0.46 * row, 0.47 + 0.46 * row, 3, 1, 0, Math.PI / 12);
    for (let j = row % 2; j < 24; j += 2) {
      const m = new T.Mesh(seg, white);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = (j * Math.PI) / 12;
      m.position.y = -0.956;
      podium.add(m);
    }
  }
  return podium;
}

export function effects(rig) {
  const { root } = rig;
  const sphere = new T.SphereGeometry(1, 16, 10);
  const shield = new T.Mesh(
    sphere,
    new T.MeshBasicMaterial({ color: 0x8fffff, transparent: true, opacity: 0.23, depthWrite: false }),
  );
  shield.scale.set(1.88, 2, 2.05);
  shield.position.y = 1.33;
  root.add(shield);
  const flame = new T.MeshBasicMaterial({ color: 0xff942d }),
    sparks = new T.MeshBasicMaterial({ color: 0x27ccff });
  const cone = new T.ConeGeometry(1, 1, 7);
  const jets = [],
    trail = [];
  for (const i of [-1, 1]) {
    for (const j of [0, 1]) {
      const m = new T.Mesh(cone, j ? new T.MeshBasicMaterial({ color: 0xfff7a7 }) : flame);
      m.rotation.x = Math.PI / 2;
      m.position.set(i * 0.64, 0.58, 1.8);
      root.add(m);
      jets.push(m);
    }
    for (let j = 0; j < 5; j++) {
      const spark = new T.Mesh(cone, sparks);
      spark.rotation.x = Math.PI / 2;
      spark.position.x = i * (1 + j * 0.091);
      root.add(spark);
      trail.push(spark);
    }
  }
  return (k, t, motion, distance, steer, drift) => {
    const charge = tier(k.charge),
      wave = Math.sin(t * 19);
    rig.body.rotation.z = -steer * 0.12 * motion;
    rig.body.position.y = (0.013 * Math.sin(t * 43) + 0.02 * wave) * motion;
    rig.head.rotation.z = (steer * 0.25 + wave * 0.043) * motion;
    rig.head.rotation.y = -steer * 0.33;
    rig.ears.rotation.x = (0.08 * wave - (0.18 * k.speed) / 50) * motion;
    rig.scarf.rotation.x = wave * 0.21 * motion;
    rig.pipes.position.y = 0.6 + wave * 0.026 * motion;
    rig.bar.rotation.y = -steer * 0.34 + drift * 0.47;
    for (const w of rig.wheels) {
      w.rotation.x = -distance / 0.47;
      if (w.position.z < 0) w.rotation.y = rig.bar.rotation.y;
    }
    shield.visible = !!(k.shield || k.magnet);
    shield.material.color.setHex(k.shield ? 0xffe64e : 0x33ecff);
    sparks.color.setHex(charge === 2 ? 0xff842b : 0x26e5ff);
    if (charge === 3) sparks.color.setHSL((t * 2) % 1, 1, 0.61);
    jets.forEach((jet, i) => {
      jet.visible = !!k.boost;
      const size = i % 2 ? 0.16 : 0.25,
        length = (1.64 + 0.35 * wave) * (i % 2 ? 0.76 : 1);
      jet.scale.set(size, length, size);
      jet.position.z = 1.54 + length / 2;
      jet.position.y = i % 2 ? 0.71 : 0.57;
    });
    trail.forEach((m, i) => {
      m.visible = !!charge;
      const u = (t * 3 + i * 0.214) % 1;
      m.scale.set(0.09 * (1 - u), 0.4 + charge * 0.21, 0.09);
      m.position.y = 0.16 + u * (0.2 + (i % 5) * 0.17);
      m.position.z = 1.2 + u * 1.5;
    });
  };
}
