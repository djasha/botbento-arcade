import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { finishPart, lacquer } from "./finish.js";
import { parts } from "./assets.js";
import { tier, STALL, ROCKET } from "./sim.js";
import { RECOVERY } from "./items.js";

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
      return scene.children.length > 0;
    })
    .catch(() => {
      loading = null;
    })); // The embedded recipe also works offline.
}

function buildPart(recipe, distant = false) {
  const meshes = recipe.map(([shape, color, x, y, z, w, h, d, rz, rx, ry]) => {
    let g;
    if (shape === "box") g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.21);
    else {
      g =
        shape === "ball"
          ? new T.SphereGeometry(0.5, distant ? 8 : 14, distant ? 5 : 9)
          : new T.CylinderGeometry(shape === "cyl" ? 0.5 : 0.055, 0.5, 1, distant ? 8 : 18);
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

// A single continuous section from the inboard face over the crown and
// rolled shoulder into the recessed alloy hub. Red is the livery mask.
function racingSlick() {
  const rubber = 0x23263a, accent = 0xff0000;
  const section = [
    [0, -0.26, rubber], [0.4, -0.26, rubber], [0.46, -0.22, rubber],
    [0.475, -0.16, 0x34384a], [0.48, 0, 0x383c4f], [0.475, 0.16, 0x34384a],
    [0.46, 0.22, rubber], [0.43, 0.257, rubber], [0.406, 0.269, rubber],
    [0.4, 0.271, accent], [0.373, 0.275, accent], [0.367, 0.275, rubber],
    [0.316, 0.277, rubber], [0.309, 0.281, 0x76859a], [0.293, 0.29, 0xf3faff],
    [0.269, 0.284, 0xb5d3ef], [0.253, 0.254, 0x526783], [0.247, 0.203, 0x121832],
    [0.11, 0.203, 0x101428], [0.103, 0.273, 0xffaf16], [0.078, 0.291, 0xffdf68],
    [0.067, 0.293, rubber], [0, 0.293, rubber],
  ];
  const tire = new T.LatheGeometry(section.map(([r, x]) => new T.Vector2(r, x)), 28).rotateZ(-Math.PI / 2);
  const colors = section.map(([, , hex]) => new T.Color(hex));
  const rgb = new Float32Array(tire.attributes.position.count * 3);
  for (let i = 0; i < rgb.length / 3; i++) colors[i % colors.length].toArray(rgb, i * 3);
  tire.setAttribute("color", new T.BufferAttribute(rgb, 3));
  const spokes = [0, 1, 2].map((i) => {
    const g = new T.BoxGeometry(0.044, 0.51, 0.055).rotateX(i * Math.PI / 3).translate(0.242, 0, 0);
    const tint = new T.Color(0xc5dcff);
    const data = new Float32Array(g.attributes.position.count * 3);
    for (let j = 0; j < data.length; j += 3) tint.toArray(data, j);
    return g.setAttribute("color", new T.BufferAttribute(data, 3));
  });
  return mergeGeometries([tire, ...spokes]);
}

// Beyond 27 m the hub detail is smaller than a pixel.
const farWheel = [
  ["cyl", "17203b", 0, 0, 0, 0.94, 0.56, 0.94, 90, 0, 0],
  ["cyl", "ffbd25", 0, 0, 0, 0.5, 0.62, 0.5, 90, 0, 0],
  ["cyl", "fff4db", 0, 0, 0, 0.2, 0.66, 0.2, 90, 0, 0],
];

export function kartModel(animal, accent, cache = {}, gallery = false) {
  const root = new T.Group(),
    paint = new T.Color(accent);
  // The gallery exports real meshes. In a race every part is a bare pivot whose
  // geometry goes into the shared batch.
  const mat = gallery && new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 });
  const local = {},
    pieces = [];
  function part(name, parent, x, y, z) {
    if (!cache[name]) {
      if (name === "wheel") cache[name] = racingSlick();
      else cache[name] = !gallery && library?.[name] ? library[name].clone() : buildPart(parts[name]);
    }
    let g = cache[name];
    if (name === "body" || name === "wheel") {
      if (!local[name]) {
        const tinted = (local[name] = g.clone()),
          c = tinted.attributes.color;
        for (let i = 0; i < c.count; i++)
          if (c.getX(i) > 0.99 && c.getY(i) < 0.001 && c.getZ(i) < 0.001) c.setXYZ(i, paint.r, paint.g, paint.b);
      }
      g = local[name];
    }
    const mesh = gallery ? new T.Mesh(g, mat) : new T.Object3D();
    pieces.push({ node: mesh, shape: g });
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
      if (x < 0) wheel.rotation.y = Math.PI;
      wheels.push(wheel);
    }
  return { root, body, head, ears, pipes, scarf, wheels, bar, parts: pieces, motion: motionState() };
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

// Smooth, render-only follow-through. The simulation never reads any of it.
const STIFF = 230,
  DAMP = 13.5;
export function motionState() {
  return { squash: 0, squashV: 0, pitch: 0, pitchV: 0, drift: 0, turbo: 0, pulse: 0, dust: 0, spin: 0 };
}

/** Feed a race event into the springs of the kart it happened to. */
export function kick(rig, kind, strength = 0) {
  const m = rig.motion;
  switch (kind) {
    case "hop":
      m.squashV += 5.2;
      break;
    case "jump":
      m.squashV += 6.5;
      m.pitchV += 1.6;
      break;
    case "touch":
      m.squashV -= 4.6;
      m.dust = 0.7;
      break;
    case "land":
      m.squashV -= Math.min(8, strength * 0.62);
      m.pitchV -= 1.5;
      m.dust = 1;
      break;
    case "stall":
      m.squashV -= 6;
      m.pitchV -= 1.6;
      break;
    case "rocket":
      m.turbo = 1;
      m.pitchV += 3;
      m.squashV -= 4;
      break;
    case "boost":
      m.pitchV += 2.3;
      m.squashV -= 1.6;
      break;
    case "chime":
      m.pulse = 1;
      break;
    case "bonk":
    case "slip":
      m.squashV += 6;
      break;
    case "wall":
      m.squashV -= 1.4 + strength * 0.1;
      break;
  }
}

const soft = (rate, dt) => (dt ? 1 - Math.exp(-dt * rate) : 1);

/** Pose one driver and kart. `spin` counts down to zero through whole turns. */
export function animate(rig, k, t, dt, motion, steer, h, spin) {
  const m = rig.motion,
    { body, head, ears, scarf, pipes, bar, wheels, root } = rig;
  m.drift += (k.drift - m.drift) * soft(13, dt);
  m.turbo += ((k.boost ? 1 : 0) - m.turbo) * soft(k.boost ? 20 : 8, dt);
  if (motion && dt) {
    const step = Math.min(dt, 0.033);
    m.squashV += (-STIFF * m.squash - DAMP * m.squashV) * step;
    m.squash = T.MathUtils.clamp(m.squash + m.squashV * step, -0.32, 0.28);
    m.pitchV += (-150 * m.pitch - 13 * m.pitchV) * step;
    m.pitch = T.MathUtils.clamp(m.pitch + m.pitchV * step, -0.2, 0.2);
    m.pulse = Math.max(0, m.pulse - step * 3.2);
    m.dust = Math.max(0, m.dust - step * 2.6);
  } else if (!motion) m.squash = m.squashV = m.pitch = m.pitchV = m.pulse = m.dust = 0;
  const { squash, drift, turbo } = m,
    pace = Math.min(1.4, Math.abs(k.speed) / 36),
    wave = Math.sin(t * (13 + 11 * pace) + k.id * 1.9),
    flap = Math.sin(t * (17 + 15 * pace) + k.id),
    air = Math.min(1, h);
  // Use the actual hit duration, even if a replay resumes mid-spin.
  const left = k.spinTicks ? spin / k.spinTicks : 0;
  m.spin = left;
  root.rotation.y = -steer * 0.17 - drift * 0.34 + motion * Math.PI * 2 * left * (1.6 - 0.6 * left);
  root.rotation.x = m.pitch;
  root.rotation.z = motion * (drift * 0.045 + Math.sin(left * Math.PI * 2) * 0.23);
  // Weight rolls to the outside wheels while the driver leans for the apex.
  body.rotation.z = (steer * 0.075 + drift * 0.05) * motion;
  body.position.y = (squash * 0.42 + (k.rev ? 0.042 : 0.011) * Math.sin(t * 47 + k.id) * (1 + turbo) + air * 0.07) * motion;
  body.scale.set(1 - squash * 0.48, 1 + squash, 1 - squash * 0.48);
  head.rotation.z = (-steer * 0.2 - drift * 0.2 + wave * 0.022) * motion;
  head.rotation.y = -steer * 0.36 - drift * 0.2;
  head.rotation.x = (air * -0.12 + turbo * 0.09 - squash * 0.5) * motion;
  head.position.y = 2.16 + squash * 0.24 * motion;
  ears.rotation.x = (flap * (0.03 + pace * 0.055) - 0.2 * pace - turbo * 0.16 + squash * 1.1) * motion;
  ears.rotation.z = (steer + drift) * 0.09 * motion;
  scarf.rotation.x = (0.1 * pace + flap * (0.06 + pace * 0.15) + squash * 0.8) * motion;
  scarf.rotation.y = (steer * 0.24 + drift * 0.22 + wave * 0.1 * pace) * motion;
  scarf.scale.z = 1 + (0.16 * pace + 0.28 * turbo) * motion;
  pipes.position.y = 0.6 + (Math.sin(t * 59 + k.id) * 0.012 * (1 + turbo) + squash * 0.1) * motion;
  bar.rotation.y = -steer * 0.38 + drift * 0.5;
  for (let i = 0; i < 4; i++) {
    const w = wheels[i];
    w.rotation.x = -w.position.x * rig.d / 0.48;
    if (w.position.z < 0) w.rotation.y = (w.position.x < 0 ? Math.PI : 0) + bar.rotation.y * 0.86;
    w.position.y = 0.48 - air * 0.12 * motion;
  }
  // A small celebration for drivers waiting at the line.
  if (k.done) root.position.y = motion * Math.abs(Math.sin(t * 5.2 + k.id)) * 0.34;
  else root.position.y = motion * 0.48 * Math.sin(left * Math.PI);
}

const TIERS = [0xffffff, 0x25b4ff, 0xff8420, 0xff5ce0];
const PARTS = 10;

function plain(geometry, name) {
  // One attribute layout for every source: baked glTF or the inline recipe.
  const { position, normal, color } = geometry.attributes,
    out = new T.BufferGeometry(),
    rgb = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    rgb[i * 3] = color.getX(i);
    rgb[i * 3 + 1] = color.getY(i);
    rgb[i * 3 + 2] = color.getZ(i);
  }
  out.setAttribute("position", position.clone());
  out.setAttribute("normal", normal.clone());
  out.setAttribute("color", new T.BufferAttribute(rgb, 3));
  out.setIndex(geometry.index ? geometry.index.clone() : Array.from({ length: position.count }, (_, i) => i));
  return finishPart(out, name);
}

function shaded(geometry, light) {
  const { position } = geometry.attributes,
    rgba = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    rgba.fill(light(position.getX(i), position.getY(i), position.getZ(i)), i * 4, i * 4 + 3);
    rgba[i * 4 + 3] = 0.4;
  }
  return geometry.setAttribute("color", new T.BufferAttribute(rgba, 4));
}

// The core and sheath have independent lengths. Taper the light as well as
// the radius so the cooler tips dissolve into the road without a hard edge.
function plume(core) {
  const bands = core ? [
    [0.7, 0, 0xffffff, 1], [1, 0.19, 0xffffe5, 1], [0.74, 0.52, 0xffdb66, 0.95],
    [0.35, 0.81, 0xff970c, 0.68], [0, 1, 0xff5900, 0],
  ] : [
    [0.5, 0, 0xffb223, 0.7], [0.95, 0.17, 0xff6100, 0.66], [1, 0.32, 0xff4900, 0.56],
    [0.68, 0.58, 0xff6200, 0.51], [0.52, 0.71, 0xff3388, 0.38],
    [0.34, 0.83, 0x20ceff, 0.59], [0, 1, 0x16efff, 0],
  ];
  const g = new T.LatheGeometry(bands.map(([r, z]) => new T.Vector2(r, z)), 12).rotateX(Math.PI / 2);
  const rgba = new Float32Array(g.attributes.position.count * 4);
  const color = new T.Color();
  for (let i = 0; i < rgba.length / 4; i++) {
    const [, , hex, alpha] = bands[i % bands.length];
    color.setHex(hex).multiplyScalar(core ? 3.6 : 1.16).toArray(rgba, i * 4);
    rgba[i * 4 + 3] = alpha;
  }
  return g.setAttribute("color", new T.BufferAttribute(rgba, 4));
}

function batch(root, instances, geometries, material) {
  let vertices = 0,
    indices = 0;
  for (const g of geometries) {
    vertices += g.attributes.position.count;
    indices += g.index.count;
  }
  const mesh = new T.BatchedMesh(instances, vertices, indices, material);
  mesh.sortObjects = false;
  mesh.frustumCulled = false; // Every instance is culled for each view instead.
  const ids = geometries.map((g) => {
    const id = mesh.addGeometry(g);
    g.dispose();
    return id;
  });
  root.add(mesh);
  return { mesh, ids };
}

/**
 * Draws the whole field in four calls a view: bodywork, solid effects, glow and
 * contact shadows. The pivots stay ordinary nodes, so poses are easy to edit.
 */
export function garage(root, rigs, shadowMap, high = true, detail) {
  const SPARKS = high ? 16 : 10,
    PUFFS = high ? 6 : 4;
  const MOTES = high ? 8 : 4;
  const namesByShape = new Map(rigs.flatMap(r => r.parts.map(p => [p.shape,p.node.name])));
  const all = [...namesByShape.keys()];
  // Small facial details and gloves use the same shapes with fewer segments
  // beyond 27 metres. Both eyes use the nearer camera's level of detail.
  const distant = new Map([["wheel", plain(buildPart(farWheel, true), "wheel")]]);
  for (const { head, bar } of rigs)
    for (const { name } of [head, bar])
      if (!distant.has(name)) distant.set(name, plain(buildPart(parts[name], true), name));
  const paint = batch(
    root,
    rigs.length * PARTS,
    [...all.map(g => plain(g, namesByShape.get(g))), ...distant.values()],
    lacquer(detail),
  );
  paint.mesh.castShadow = high;
  const names = [...distant.keys()];
  // Keep the instance colour channel off here. Paint is in the vertices.
  for (const rig of rigs)
    for (const p of rig.parts) {
      p.near = paint.ids[all.indexOf(p.shape)];
      p.id = paint.mesh.addInstance(p.near);
      p.distant = names.includes(p.node.name) ? paint.ids[all.length + names.indexOf(p.node.name)] : null;
      p.far = false;
    }
  const cone = new T.ConeGeometry(1, 1, 7).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    puff = new T.IcosahedronGeometry(1, 1);
  puff.setIndex(Array.from({ length: puff.attributes.position.count }, (_, i) => i));
  const star = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = i % 2 ? 0.47 : 1;
    if (!i) star.moveTo(0, r);
    else star.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  const solid = batch(root, rigs.length * (SPARKS + PUFFS + 3),
    [cone, puff, new T.ShapeGeometry(star), new T.BoxGeometry()], new T.MeshBasicMaterial());
  // Vertex colours shape the light: rims for the bubble, a soft pool on the road.
  const ball = shaded(new T.SphereGeometry(1, 20, 12), (x, y) => 0.45 + 0.55 * Math.abs(y)),
    ring = shaded(new T.TorusGeometry(1, 0.11, 6, 28).rotateX(Math.PI / 2), () => 1),
    pool = shaded(new T.RingGeometry(0.02, 1, 18, 3).rotateX(-Math.PI / 2), (x, y, z) => (1 - Math.min(1, Math.hypot(x, z))) ** 2.1 * 2.2);
  const mote = shaded(new T.SphereGeometry(1, 5, 3), () => 1);
  const glow = batch(
    root,
    rigs.length * (8 + MOTES),
    [ball, ring, pool, plume(false), plume(true), mote],
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  const floor = batch(
    root,
    rigs.length,
    [new T.PlaneGeometry(3.9, 4.4).rotateX(-Math.PI / 2)],
    new T.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }),
  );
  glow.mesh.renderOrder = 2;
  const color = new T.Color(),
    local = new T.Matrix4(),
    at = new T.Vector3(),
    size = new T.Vector3(),
    turn = new T.Quaternion(),
    level = new T.Quaternion(),
    euler = new T.Euler();
  function add(set, shape, tint) {
    const id = set.mesh.addInstance(set.ids[shape]);
    set.mesh.setColorAt(id, color.setHex(tint));
    set.mesh.setVisibleAt(id, false);
    return { mesh: set.mesh, id, on: false, shown: false, tint };
  }
  for (const rig of rigs) {
    rig.shade = floor.mesh.addInstance(floor.ids[0]);
    rig.flames = [0, 1, 2, 3].map((i) => add(glow, 3 + i % 2, 0xffffff));
    rig.motes = Array.from({ length: MOTES }, (_, i) => add(glow, 5, i % 3 ? 0xffcf40 : 0x5eefff));
    rig.sparks = Array.from({ length: SPARKS }, () => add(solid, 0, TIERS[1]));
    rig.puffs = Array.from({ length: PUFFS }, () => add(solid, 1, 0xfff1de));
    rig.stars = [0, 1, 2].map((i) => add(solid, 2, i === 1 ? 0xffffff : 0xffdc28));
    rig.shield = add(glow, 0, 0xffe64e);
    rig.embers = [0, 1].map(() => add(glow, 2, TIERS[1]));
    rig.ring = add(glow, 1, TIERS[1]);
    rig.effects = [...rig.flames, ...rig.motes, ...rig.sparks, ...rig.puffs, ...rig.stars, rig.shield, ...rig.embers, rig.ring];
    rig.shown = true;
  }
  function paintTo(fx, hex) {
    if (fx.tint === hex) return;
    fx.tint = hex;
    fx.mesh.setColorAt(fx.id, color.setHex(hex));
  }
  function set(fx, rig, x, y, z, sx, sy, sz, q = level, parent = rig.root) {
    fx.on = true;
    local.compose(at.set(x, y, z), q, size.set(sx, sy, sz)).premultiply(parent.matrixWorld);
    fx.mesh.setMatrixAt(fx.id, local);
  }
  /** After animate() and placement. `distance` is to the nearest camera. */
  function place(rig, k, t, motion, h, distance) {
    const m = rig.motion;
    rig.frame.updateMatrixWorld(true);
    const lod = distance > 27;
    for (let i = 0; i < PARTS; i++) {
      const p = rig.parts[i];
      if (p.distant != null && p.far !== lod) paint.mesh.setGeometryIdAt(p.id, (p.far = lod) ? p.distant : p.near);
      paint.mesh.setMatrixAt(p.id, p.node.matrixWorld);
    }
    const shade = Math.max(0.42, 1 - Math.max(0, h) * 0.085);
    local.compose(rig.pose.p, turn.setFromEuler(euler.set(rig.pose.pitch, rig.pose.yaw, rig.pose.bank, "YXZ")), size.setScalar(shade));
    floor.mesh.setMatrixAt(rig.shade, local);

    for (const fx of rig.effects) fx.on = false;
    const { turbo, pulse, dust } = m,
      charge = k.drift ? tier(k.charge) : 0;
    if (m.spin || (k.grace > RECOVERY - 21 && !k.done)) {
      const recovery = m.spin ? 0 : (RECOVERY - k.grace) / 21;
      for (let i = 0; i < 3; i++) {
        const a = i * 2.0944 + motion * (m.spin * 8 + recovery * 1.7);
        const orbit = 1.15 + recovery, r = (0.31 + 0.07 * Math.cos(a)) * (1 - recovery);
        // Parent these to the chassis frame so they face the chase camera.
        turn.setFromEuler(euler.set(-0.19, 0, a * 1.5));
        set(rig.stars[i], rig, Math.cos(a) * orbit, 3.58 + Math.sin(a * 2) * 0.2 + recovery * 0.64,
          Math.sin(a) * orbit, r, r, r, turn, rig.frame);
      }
    }
    if (k.stall && motion) {
      for (let i = 0; i < PUFFS; i++) {
        const u = 1 - k.stall / STALL, r = (0.16 + 0.28 * Math.sin(u * Math.PI)) * (1 - u ** 4);
        set(rig.puffs[i], rig, (i % 2 ? 1 : -1) * (0.63 + i * u * 0.22),
          0.65 + u * (1 + i * 0.17), 1.82 + u * (1 + i % 3 * 0.37), r, r, r);
      }
    }
    if (turbo > 0.03) {
      const launch = 1 + motion * Math.max(0, 1 - (ROCKET - k.rocket) / 30) * 0.85;
      for (let i = 0; i < 4; i++) {
        const inner = i % 2,
          side = i < 2 ? -0.64 : 0.64,
          flick = 1 + motion * (0.14 * Math.sin(t * 51 + i * 2.2) + 0.09 * Math.sin(t * 83 + k.id)),
          wide = launch * (inner ? 0.175 : 0.32) * (0.58 + turbo * 0.42);
        turn.setFromEuler(euler.set(-0.04 + 0.035 * motion * Math.sin(t * 39 + i), side * 0.07, 0));
        set(rig.flames[i], rig, side, 0, 0.34, wide, wide, (inner ? 1.42 : 2.15) * turbo * flick * launch, turn, rig.pipes);
      }
      for (let i = 0; motion && i < rig.motes.length; i++) {
        const u = (t * 3.2 + i * 0.38197 + k.id * 0.27) % 1,
          side = i % 2 ? 1 : -1,
          r = 0.055 * (1 - u * u) * turbo;
        set(rig.motes[i], rig, side * (0.68 + 0.4 * Math.cos(i * 7) * u),
          0.22 * Math.sin(i * 4.1) + u * 0.35, 0.78 + u * 2.3 * turbo, r, r, r * 3, level, rig.pipes);
      }
    }
    if (charge) {
      const hex = TIERS[charge],
        grow = 0.78 + charge * 0.24;
      for (let i = 0; i < SPARKS; i++) {
        const side = i % 2 ? 1 : -1,
          u = (t * (2.5 + charge * 0.4) + i * 0.618) % 1,
          fan = ((i * 0.37) % 1) - 0.2;
        const fx = rig.sparks[i];
        if (charge === 3) {
          fx.tint = -1;
          fx.mesh.setColorAt(fx.id, color.setHSL((t * 0.9 + i / SPARKS) % 1, 1, 0.6));
        } else paintTo(fx, i % 5 === 4 ? 0xffffff : hex);
        // A cone out of the contact patch: up, out and back, then falling.
        turn.setFromEuler(euler.set(-0.5 + u * 0.95 - fan * 0.4, side * (0.24 + fan * 0.6), 0, "YXZ"));
        const thick = 0.135 * grow * (1 - u * u);
        set(
          fx,
          rig,
          side * (1.02 + u * (0.3 + fan * 0.9)),
          0.12 + u * (1.5 - u * 1.35) * (0.55 + fan * 0.7) * grow,
          1.22 + u * 1.65,
          thick,
          thick,
          (0.34 + 0.5 * u) * grow,
          turn,
        );
      }
      for (let i = 0; i < 2; i++) {
        paintTo(rig.embers[i], hex);
        const r = (0.9 + charge * 0.24) * (1 + pulse * 0.6 + motion * 0.09 * Math.sin(t * 40 + i));
        set(rig.embers[i], rig, i ? 1.05 : -1.05, 0.07, 1.45, r, 1, r * 1.35);
      }
    }
    if (pulse > 0.02 && charge) {
      paintTo(rig.ring, TIERS[charge]);
      const r = 1.2 + (1 - pulse) * 2.1;
      set(rig.ring, rig, 0, 0.32, 0.6, r, pulse * 1.6, r);
    }
    // Tyre smoke before the first spark, and a burst of dust on touchdown.
    const smoke = k.drift && !charge && h < 0.1;
    if (motion && (smoke || dust > 0.02))
      for (let i = 0; i < PUFFS; i++) {
        const side = i % 2 ? 1 : -1,
          u = dust > 0.02 ? 1 - dust : (t * 2.6 + i * 0.37) % 1,
          r = Math.sin(Math.min(1, u * 1.1 + 0.08) * Math.PI) * (dust > 0.02 ? 0.27 : 0.19);
        if (r > 0.02)
          set(rig.puffs[i], rig, side * (0.95 + u * 0.8), 0.14 + u * 0.45, (dust > 0.02 ? (i >> 1) - 1 : 1.25) + u * 1.3, r, r, r);
      }
    if (k.shield || k.magnet) {
      paintTo(rig.shield, k.shield ? 0xffd83a : 0x33d6ff);
      // Blink through the last second so the end is never a surprise.
      const last = Math.max(k.shield, k.magnet),
        beat = last < 60 && motion ? 0.9 + 0.1 * Math.sin(last * 0.7) : 1 + 0.025 * motion * Math.sin(t * 9);
      set(rig.shield, rig, 0, 1.33, 0, 1.88 * beat, 2 * beat, 2.05 * beat);
    }
  }
  /** Apply visibility for the next view. `hidden` is a bit per kart. */
  function show(hidden) {
    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i],
        on = !(hidden & (1 << i));
      if (rig.shown !== on) {
        rig.shown = on;
        for (const part of rig.parts) paint.mesh.setVisibleAt(part.id, on);
        floor.mesh.setVisibleAt(rig.shade, on);
      }
      for (const fx of rig.effects) {
        const shown = on && fx.on;
        if (shown === fx.shown) continue;
        fx.shown = shown;
        fx.mesh.setVisibleAt(fx.id, shown);
      }
    }
  }
  // Reuse the tyre spark slots for paper once racing ends.
  const paper = [0xff4f64, 0xffd232, 0x3dfcc3, 0x44ceff, 0xff87eb, 0xffffff];
  function celebrate(rig, time) {
    for (let i = 0; i < SPARKS; i++) {
      const fx = rig.sparks[i], seed = i + rig.shade * 7;
      const u = (time * 0.58 + (i % 4) * 0.25) % 1;
      const a = seed * 2.4, r = 1.4 + 3.4 * u;
      if (!rig.paper) solid.mesh.setGeometryIdAt(fx.id, solid.ids[3]);
      paintTo(fx, paper[seed % paper.length]);
      turn.setFromEuler(euler.set(a + time * 8, a, time * 5 + i));
      set(fx, rig, r * Math.cos(a), 1 + u * (19 - 20 * u), Math.sin(a) * r,
        0.14, 0.29, 0.025, turn, rig.frame);
    }
    rig.paper = true;
  }
  function resetPaper() {
    for (const rig of rigs) if (rig.paper) {
      for (const fx of rig.sparks) solid.mesh.setGeometryIdAt(fx.id, solid.ids[0]);
      rig.paper = false;
    }
  }
  return { place, show, celebrate, resetPaper, meshes: [paint.mesh, solid.mesh, glow.mesh, floor.mesh] };
}

/** The Team Slipstream: one camera-facing strip bent in the vertex shader. */
export function slipstream(root, colors) {
  const STEPS = 30,
    along = new Float32Array((STEPS + 1) * 6),
    index = [];
  for (let i = 0; i <= STEPS; i++) {
    along.set([i / STEPS, -1, 0, i / STEPS, 1, 0], i * 6);
    const n = i * 2;
    if (i < STEPS) index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(along, 3));
  geometry.setIndex(index);
  const uniforms = {
    a: { value: new T.Vector3() },
    b: { value: new T.Vector3() },
    c: { value: new T.Vector3() },
    tintA: { value: new T.Color(colors[0]) },
    tintB: { value: new T.Color(colors[1]) },
    power: { value: 0 },
    flare: { value: 0 },
    time: { value: 0 },
  };
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `uniform vec3 a,b,c;uniform float power,flare,time;varying vec2 v;varying float near;
    void main(){
      float t=position.x,r=1.-t;v=vec2(t,position.y);
      vec3 p=r*r*a+2.*r*t*c+t*t*b,way=2.*r*(c-a)+2.*t*(b-c);
      p.y+=sin(t*3.14159)*.2*sin(time*7.+t*9.);
      near=smoothstep(2.5,7.,distance(cameraPosition,p));
      vec3 side=normalize(cross(way+vec3(0.,.0001,0.),cameraPosition-p));
      float w=(.26+.4*power+.4*flare)*(.38+.62*sin(t*3.14159));
      gl_Position=projectionMatrix*viewMatrix*vec4(p+side*position.y*w,1.);}`,
      fragmentShader: `uniform vec3 tintA,tintB;uniform float power,flare,time;varying vec2 v;varying float near;
    void main(){
      float edge=abs(v.y),core=1.-smoothstep(.08,.42,edge),body=1.-smoothstep(.3,1.,edge);
      float flow=smoothstep(.45,.95,sin((v.x*4.-edge*.35)*6.283-time*13.)*.5+.5);
      vec3 rainbow=.6+.4*cos(6.283*(v.x*1.4-time*1.6+vec3(0.,.33,.67)));
      vec3 mint=vec3(.05,1.,.62),c=v.x<.5?mix(tintA,mint,smoothstep(.0,.42,v.x)):mix(mint,tintB,smoothstep(.58,1.,v.x));
      c=mix(c,rainbow,flare);
      c=mix(c,vec3(1.),core*.26+flow*core*.3);
      float ends=smoothstep(0.,.1,v.x)*smoothstep(0.,.1,1.-v.x);
      gl_FragColor=vec4(c,(body*(.62+.3*flow)+core*.4)*ends*near*clamp(power*1.6+.25+flare,0.,1.));
      #include <colorspace_fragment>
    }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.material.forceSinglePass = true;
  mesh.renderOrder = 3;
  root.add(mesh);
  return { mesh, uniforms };
}
