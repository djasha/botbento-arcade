import * as THREE from "three";

const PI = Math.PI;
const BOTH = [-1, 1];
const UP = new THREE.Vector3(0, 1, 0);
const pale = 0xe9e5d7;
const steel = 0xbacbce;
const charcoal = 0x1b2530;
const night = 0x10263a;
const rubber = 0x111922;
const rope = 0xd9ad73;
const vec = p => new THREE.Vector3(...p);
const plus = ([x, y, z], dx, dy, dz) => [x + dx, y + dy, z + dz];

// One indexed mesh per surface finish. No image resources, custom shaders,
// renderer state, canvas, physical lights or asynchronous loading.
class Finish {
  constructor(name, settings = {}) {
    this.name = name;
    this.settings = settings;
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.indices = [];
    this.palette = new Map();
  }

  tint(hex) {
    if (!this.palette.has(hex)) this.palette.set(hex, new THREE.Color(hex));
    return this.palette.get(hex);
  }

  add(geometry, color = 0xffffff) {
    const first = this.positions.length / 3;
    const { position, normal } = geometry.attributes;
    const tint = this.tint(color);
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.colors.push(tint.r, tint.g, tint.b);
    }
    for (const i of geometry.index.array) this.indices.push(first + i);
    geometry.dispose();
  }

  face(points, color = 0xffffff) {
    const first = this.positions.length / 3;
    const normal = vec(points[1]).sub(vec(points[0]))
      .cross(vec(points[2]).sub(vec(points[0]))).normalize();
    const tint = this.tint(color);
    for (const p of points) {
      this.positions.push(...p);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(tint.r, tint.g, tint.b);
    }
    this.indices.push(first, first + 1, first + 2);
    if (points.length === 4) this.indices.push(first, first + 2, first + 3);
  }

  box(p, size, color, angles = [0, 0, 0]) {
    const g = new THREE.BoxGeometry(...size);
    g.rotateX(angles[0]).rotateY(angles[1]).rotateZ(angles[2]).translate(...p);
    this.add(g, color);
  }

  rod(a, b, radius, color, sides = 7, cap = false) {
    const delta = vec(b).sub(vec(a));
    const g = new THREE.CylinderGeometry(radius, radius, delta.length(), sides, 1, !cap);
    const orientation = new THREE.Quaternion().setFromUnitVectors(UP, delta.normalize());
    const centre = vec(a).lerp(vec(b), 0.5);
    g.applyQuaternion(orientation).translate(centre.x, centre.y, centre.z);
    this.add(g, color);
  }

  rail(points, radius, color, sides = 6, segments = points.length * 2) {
    const path = new THREE.CatmullRomCurve3(points.map(vec));
    this.add(new THREE.TubeGeometry(path, segments, radius, sides, false), color);
  }

  oval(p, size, color, segments = 12) {
    this.add(new THREE.SphereGeometry(1, segments, 8).scale(...size).translate(...p), color);
  }

  ring(p, radius, tube, color, side = 0, arc = PI * 2, angle = 0) {
    const g = new THREE.TorusGeometry(radius, tube, 6, Math.max(4, Math.ceil(24 * arc / (PI * 2))), arc);
    g.rotateZ(angle).rotateY(side).translate(...p);
    this.add(g, color);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, ...this.settings });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = geometry.name = material.name = this.name;
    return mesh;
  }
}

// Fore to aft. Each station defines Z, half-beam, gunwale height and the
// amount of rake on the stem below the waterline. The transom is almost flat.
const sections = [
  [-4.97, 0.037, 1.61, 1.00], [-4.63, 0.53, 1.53, 0.88],
  [-4.12, 0.944, 1.41, 0.68], [-3.48, 1.23, 1.27, 0.41],
  [-2.65, 1.425, 1.162, 0.19], [-1.66, 1.515, 1.092, 0.04],
  [-0.68, 1.55, 1.057, 0], [0.42, 1.555, 1.044, 0],
  [1.57, 1.536, 1.042, 0], [2.74, 1.512, 1.042, 0],
  [3.71, 1.469, 1.046, 0], [4.63, 1.381, 1.067, 0],
];

function halfSection([z, w, rim, rake], d) {
  const deck = Math.max(0.91, rim - 0.19);
  return [
    [0, -0.915 + 0.48 * rake, z + 1.24 * rake],
    [d * w * 0.806, -0.397 + 0.25 * rake, z + 0.86 * rake],
    [d * w * 0.923, -0.069, z + 0.67 * rake],
    [d * w * 0.934, 0.073, z + 0.57 * rake],
    [d * w * 0.954, 0.149, z + 0.45 * rake],
    [d * w * 0.986, rim - 0.355, z + 0.13 * rake],
    [d * w * 0.996, rim - 0.256, z + 0.071 * rake],
    [d * w, rim - 0.072, z],
    [d * w * 0.984, rim, z],
    [d * w * 0.90, rim, z],
    [d * w * 0.9, deck, z],
  ];
}

function hull({ shell, paint, fixtures, rail, soft }) {
  const colors = [0x7a2825, 0x972d27, night, pale, 0x122e43, 0xffffff, 0x182e44, 0x334557, 0x707980, 0x384956];
  for (const d of BOTH) {
    const stations = sections.map(row => halfSection(row, d));
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i - 1], b = stations[i];
      for (let j = 0; j < colors.length; j++) {
        const quad = [a[j], a[j + 1], b[j + 1], b[j]];
        (j === 5 ? paint : shell).face(d > 0 ? quad : quad.reverse(), colors[j]);
      }
      const a0 = [0, a[10][1], a[10][2]], b0 = [0, b[10][1], b[10][2]];
      const deck = [a0, b0, b[10], a[10]];
      fixtures.face(d > 0 ? deck : deck.reverse(), 0x57616a);
    }
    const wale = sections.map(([z, w, rim]) => [d * w, rim - 0.137, z]);
    soft.rail(wale, 0.089, rubber, 8, 29);
    rail.rail(sections.map(([z, w, h]) => [d * w * 0.952, h, z]), 0.024, steel);
    // A raised bow rail swept down towards the open stern.
    const stanchions = sections.map(([z, w, h]) => [d * w * 0.939, h, z]);
    const crowns = stanchions.map(p => plus(p, 0, 0.756, 0));
    for (const [i, p] of stanchions.entries()) {
      if (i === 1 || (i === 0 && d === -1)) continue;
      rail.rod(p, crowns[i], 0.025, steel);
      fixtures.rod(p, plus(p, 0, 0.068, 0), 0.056, charcoal, 7, true);
    }
    rail.rail(crowns, 0.032, pale, 7, 28);
    rail.rail(crowns.map(p => plus(p, 0, -0.384, 0)), 0.0165, steel, 5, 26);
    const inner = [d * 0.474, 1.823, 4.63];
    rail.rod(crowns.at(-1), inner, 0.031, pale);
    rail.rod(inner, plus(inner, 0, -0.82, 0), 0.028, steel);
    rail.rod(plus(crowns.at(-1), 0, -0.384, 0), plus(inner, 0, -0.384, 0), 0.019, steel);
    // Towing eyes, fender ropes, and ribbed cylindrical fenders.
    for (const i of [4, 6, 8, 10]) {
      const [z, w, h] = sections[i];
      const x = d * (w + 0.065);
      const ya = h - 0.173, yb = h - 0.766;
      soft.rail([plus(crowns[i], 0, -0.33, 0), [d * w, h + 0.08, z], [x, ya, z + 0.041]], 0.016, rope, 4);
      soft.rod([x, ya, z + 0.034], [x, yb, z + 0.11], 0.087, 0x172534, 9, true);
      for (const f of [0.08, 0.84]) {
        const p = [x, ya + (yb - ya) * f, z + 0.034 + f * 0.076];
        soft.rod(p, plus(p, 0, -0.062, 0.008), 0.094, 0x314456, 9);
      }
    }
  }
  for (const i of [0, sections.length - 1]) {
    const left = halfSection(sections[i], -1), right = halfSection(sections[i], 1);
    for (let j = 0; j < 8; j++) {
      const points = j === 0 ? [left[0], right[1], left[1]] : [left[j], right[j], right[j + 1], left[j + 1]];
      (j === 5 ? paint : shell).face(i ? points : points.reverse(), colors[j]);
    }
    const rim = [left[8], right[8], right[9], left[9]];
    // Top lip and inner face have a small thickness on the transom.
    if (i) {
      const insideL = plus(rim[3], 0, 0, -0.114), insideR = plus(rim[2], 0, 0, -0.114);
      shell.face([rim[0], rim[1], insideR, insideL], 0x7c8991);
      fixtures.face([insideL, insideR, plus(insideR, 0, -0.155, 0), plus(insideL, 0, -0.155, 0)], 0x46545e);
    }
  }
  soft.rod([-1.38, 0.93, 4.63], [1.38, 0.93, 4.63], 0.089, rubber, 10, true);
  rail.rod([-0.034, 2.366, -4.97], [0.034, 2.366, -4.97], 0.032, pale);
}

// Wheelhouse corner points run clockwise as viewed from above. Raising the
// forward windows past the base gives the glass a reverse rake.
function cabinRing(y, scale, extension) {
  const points = [
    [-0.69, -2.38 - extension], [0.69, -2.38 - extension],
    [1.025, -1.96 - extension], [1.056, 1.31], [0.893, 1.59],
    [-0.893, 1.59], [-1.056, 1.31], [-1.025, -1.96 - extension],
  ];
  return points.map(([x, z]) => [x * scale, y, z * scale]);
}

function band(finish, lower, upper, tint) {
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    finish.face([lower[i], upper[i], upper[j], lower[j]], tint);
  }
}

function lid(finish, ring, tint, up) {
  const root = [0, ring[0][1], 0];
  for (let i = 0; i < ring.length; i++) {
    const next = ring[(i + 1) % ring.length];
    finish.face(up ? [root, next, ring[i]] : [root, ring[i], next], tint);
  }
}

function wheelhouse({ paint, glass, rail, fixtures, shell, lamps }) {
  const base = cabinRing(0.89, 1.015, 0);
  const belt = cabinRing(1.88, 1, 0);
  const top = cabinRing(2.86, 1, 0.217);
  band(paint, base, belt);
  band(paint, belt, top);
  band(paint, top, cabinRing(2.984, 1.012, 0.217));
  band(shell, cabinRing(1.015, 1.017, 0.012), cabinRing(1.127, 1.015, 0.012), 0x283746);
  band(fixtures, cabinRing(1.765, 1.006, 0.006), cabinRing(1.833, 1.006, 0.006), pale);

  const panes = [3, 1, 4, 0, 3, 0, 4, 1];
  for (let i = 0; i < panes.length; i++) {
    const next = (i + 1) % 8;
    const a = vec(belt[i]), b = vec(belt[next]);
    const outward = UP.clone().cross(b.clone().sub(a)).normalize();
    const point = (u, v, off) => a.clone().lerp(b, u)
      .lerp(vec(top[i]).lerp(vec(top[next]), u), v)
      .addScaledVector(outward, off).toArray();
    for (let n = 0; n < panes[i]; n++) {
      const u = n / panes[i], w = 1 / panes[i];
      const rect = (inset, bottom, height, off) => [
        point(u + w * inset, bottom, off),
        point(u + w * inset, height, off),
        point(u + w * (1 - inset), height, off),
        point(u + w * (1 - inset), bottom, off),
      ];
      fixtures.face(rect(0.035, 0.018, 0.977, 0.011), charcoal);
      glass.face(rect(0.099, 0.087, 0.916, 0.02), 0xffdb87);
      // Interior shades and a thin top band of reflected sky.
      fixtures.face(rect(0.099, 0.816, 0.907, 0.024), 0xae6431);
      if (i === 0) {
        fixtures.rod(point(u + w * 0.2, 0.063, 0.045), point(u + w * 0.72, 0.57, 0.045), 0.015, charcoal, 5);
      }
    }
  }
  const underside = cabinRing(2.964, 1.13, 0.078);
  const rim = cabinRing(3.054, 1.13, 0.078);
  const cap = cabinRing(3.154, 1.072, 0.078);
  band(shell, underside, rim, charcoal);
  band(paint, rim, cap);
  lid(fixtures, cap, pale, true);
  lid(fixtures, underside, 0x4f5662, false);
  // Stern access door with a raised step, watertight jamb and handles.
  fixtures.box([0, 1.426, 1.626], [0.642, 0.976, 0.052], charcoal);
  paint.box([0, 1.458, 1.66], [0.513, 0.864, 0.032], 0xe0ded7);
  fixtures.box([0, 1.07, 1.68], [0.52, 0.106, 0.041], 0x5b6366);
  rail.box([0, 0.971, 1.778], [0.71, 0.085, 0.242], steel);
  rail.rod([0.187, 1.787, 1.706], [0.067, 1.787, 1.706], 0.026, pale, 6, true);
  for (const d of BOTH) {
    fixtures.box([0.303 * d, 1.904, 1.628], [0.055, 1.893, 0.041], charcoal);
    rail.rail([[d * 0.382, 1.468, 1.638], [d * 0.382, 1.516, 1.74],
      [d * 0.382, 2.138, 1.74], [d * 0.382, 2.195, 1.638]], 0.019, pale);
    fixtures.box([d * 0.77, 2.979, 1.776], [0.345, 0.173, 0.116], charcoal, [0.26, 0, 0]);
    lamps.box([d * 0.77, 2.98, 1.84], [0.268, 0.112, 0.025], pale, [0.26, 0, 0]);
    rail.rod([d * 1.17, 1.825, -1.926], [d * 1.17, 1.825, 1.29], 0.02, pale);
    for (const z of [-1.924, -0.28, 1.274]) {
      rail.rod([d * 1.025, 1.825, z], [d * 1.17, 1.825, z], 0.019, steel);
    }
    fixtures.box([d * 1.077, 1.466, -1.29], [0.033, 0.423, 0.598], 0x3a4144);
    for (let slot = 0; slot < 5; slot++) {
      fixtures.box([d * 1.1, 1.296 + slot * 0.081, -1.29], [0.044, 0.038, 0.56], 0xa9a299);
    }
    fixtures.box([d * 0.63, 1.42, 1.619], [0.393, 0.436, 0.041], 0x932f22);
    paint.box([d * 0.63, 1.426, 1.653], [0.332, 0.363, 0.04]);
    rail.box([d * 0.63, 1.556, 1.683], [0.134, 0.024, 0.022], steel);
  }
}

// A braced light mast, open-array radar, radome, whips and working lamps.
function bridge({ paint, fixtures, lamps, port, starboard, rail, signal }) {
  fixtures.box([0, 3.224, 0.42], [1.27, 0.155, 0.64], charcoal);
  fixtures.rod([0, 3.22, 0.42], [0, 5.776, 0.42], 0.058, charcoal, 9, true);
  rail.rod([0, 4.729, 0.42], [0, 5.62, 0.42], 0.063, steel, 8);
  for (const d of BOTH) {
    fixtures.rod([d * 0.54, 3.25, 0.54], [d * 0.085, 4.92, 0.42], 0.044, charcoal, 7);
    fixtures.rod([d * 0.32, 3.145, -0.64], [0, 4.91, 0.42], 0.035, charcoal, 6);
    fixtures.rod([d * 0.42, 3.664, 0.53], [0, 4.119, 0.42], 0.025, charcoal, 5);
    rail.rod([d * 0.6, 3.18, 1.243], [d * 0.071, 4.44, 0.42], 0.018, steel, 5);
    rail.rod([d * 0.877, 3.238, 1.153], [d * 0.94, 4.186, 1.245], 0.032, steel, 6);
    fixtures.rod([d * 0.94, 4.183, 1.245], [d * 0.99, d > 0 ? 5.553 : 5.134, 1.368], 0.012, charcoal, 5);
    fixtures.box([d * 1.094, 3.225, -1.34], [0.202, 0.119, 0.35], charcoal);
    (d < 0 ? port : starboard).oval([d * 1.11, 3.31, -1.34], [0.104, 0.079, 0.118], 0xffffff, 10);
    fixtures.rod([d * 0.723, 3.151, -0.227], [d * 0.723, 3.312, -0.227], 0.112, charcoal, 9, true);
    signal.rod([d * 0.723, 3.306, -0.227], [d * 0.723, 3.431, -0.227], 0.094, 0x90daff, 9, true);
  }
  // A slightly angled scanner gives a clear silhouette from the stern.
  fixtures.box([0, 4.463, 0.274], [0.603, 0.082, 0.49], charcoal);
  fixtures.rod([0, 4.493, 0.15], [0, 4.682, 0.15], 0.163, pale, 12, true);
  fixtures.box([0, 4.764, 0.126], [1.62, 0.139, 0.125], pale, [0, -0.15, 0]);
  rail.rod([-0.687, 5.175, 0.42], [0.687, 5.175, 0.42], 0.029, steel);
  fixtures.rod([-0.643, 5.19, 0.42], [-0.643, 5.504, 0.42], 0.017, charcoal);
  fixtures.rod([0, 5.645, 0.42], [0, 5.755, 0.42], 0.127, charcoal, 10, true);
  lamps.rod([0, 5.743, 0.42], [0, 5.937, 0.42], 0.092, 0xffffff, 12, true);
  fixtures.rod([0, 5.933, 0.42], [0, 5.964, 0.42], 0.105, charcoal, 10, true);
  fixtures.rod([-0.648, 3.14, 0.964], [-0.648, 3.35, 0.964], 0.223, charcoal, 12, true);
  fixtures.oval([-0.648, 3.417, 0.964], [0.251, 0.224, 0.251], pale, 16);
  // Searchlight and protective yoke.
  paint.box([0.533, 3.228, -2.086], [0.352, 0.171, 0.435]);
  fixtures.rod([0.533, 3.538, -1.9], [0.533, 3.538, -2.299], 0.188, charcoal, 12, true);
  for (const d of BOTH) {
    rail.box([0.533 + 0.192 * d, 3.407, -2.105], [0.037, 0.352, 0.065], steel);
  }
  rail.ring([0.533, 3.538, -2.31], 0.174, 0.022, pale);
  lamps.rod([0.533, 3.538, -2.288], [0.533, 3.538, -2.319], 0.16, 0xfffff5, 14, true);
  fixtures.box([-0.391, 3.19, -1.407], [0.823, 0.071, 1.004], charcoal);
  fixtures.box([-0.391, 3.24, -1.407], [0.723, 0.043, 0.922], 0x496572);
}

function lifeRing({ paint, bright, soft }, p, yaw = 0) {
  const arc = PI / 2, contrast = PI / 9;
  for (let i = 0; i < 4; i++) {
    paint.ring(p, 0.264, 0.065, 0xffffff, yaw, arc - contrast, i * arc + contrast / 2);
    bright.ring(p, 0.264, 0.066, pale, yaw, contrast, i * arc - contrast / 2);
  }
  soft.ring(p, 0.349, 0.013, rope, yaw);
}

function equipment(parts) {
  const { paint, fixtures, rail, bright, soft, lamps } = parts;
  // Teak sole with a narrow drainage channel and flush engine access hatch.
  for (let i = -8; i <= 8; i++) {
    const tint = [0x9d7451, 0xb28359, 0x92674c, 0xab7852][(i + 8) % 4];
    fixtures.box([i * 0.139, 0.92, 3.08], [0.133, 0.024, 2.87], tint);
  }
  fixtures.box([0, 0.95, 3.146], [0.812, 0.05, 1.037], charcoal);
  fixtures.box([0, 0.986, 3.146], [0.761, 0.036, 0.982], 0x52616b);
  rail.box([0, 1.016, 3.468], [0.166, 0.024, 0.069], steel);
  for (const d of BOTH) {
    // D-shaped mooring bollards and warning strips along the gangways.
    for (const [z, h, x] of [[-3.55, 1.11, 0.783], [3.996, 0.963, 1.105]]) {
      const p = [d * x, h, z];
      fixtures.box(p, [0.193, 0.079, 0.347], charcoal);
      rail.rod(p, plus(p, 0, 0.18, 0), 0.073, steel, 8, true);
      rail.rod(plus(p, 0, 0.147, -0.19), plus(p, 0, 0.147, 0.19), 0.034, steel, 7, true);
    }
    bright.box([d * 1.214, 0.946, 3.102], [0.042, 0.029, 2.803], 0xffc94d);
    fixtures.box([d * 1.28, 1.064, 4.663], [0.204, 0.117, 0.129], charcoal);
    lamps.box([d * 1.28, 1.075, 4.74], [0.127, 0.063, 0.035], 0xffdb91);
    lifeRing(parts, [d * 1.184, 1.471, 0.647], d * PI / 2);
    // Folding stern ladder and its twin rails rise above the aft sill.
    const x = d * 0.257;
    rail.rail([[x, 0.176, 4.927], [x, 0.89, 4.927], [x, 1.327, 4.886],
      [x, 1.443, 4.724], [x, 1.382, 4.504], [x, 0.981, 4.461]], 0.031, steel, 6, 16);
    fixtures.rod([x, 0.278, 4.60], [x, 0.278, 4.914], 0.04, charcoal);
    fixtures.rod([x, 0.796, 4.60], [x, 0.796, 4.914], 0.04, charcoal);
  }
  for (let j = 0; j < 4; j++) {
    rail.box([0, 0.202 + j * 0.27, 4.921], [0.538, 0.052, 0.078], steel);
  }
  lifeRing(parts, [0.873, 1.432, 4.741]);

  // A winch and wound line on the port side.
  fixtures.box([-0.844, 1.026, 3.283], [0.724, 0.206, 0.559], charcoal);
  for (const d of BOTH) {
    paint.box([-0.844 + 0.263 * d, 1.257, 3.283], [0.062, 0.436, 0.493]);
    const x = -0.844 + d * 0.216;
    fixtures.rod([x, 1.378, 3.283], [x - d * 0.036, 1.378, 3.283], 0.231, charcoal, 14, true);
  }
  for (let j = 0; j < 8; j++) {
    const x = -1.021 + j * 0.045;
    soft.rod([x, 1.378, 3.283], [x + 0.043, 1.378, 3.283], j % 2 ? 0.168 : 0.154, rope, 12);
  }
  soft.rail([[-0.796, 1.53, 3.264], [-0.905, 1.425, 3.59], [-1.055, 1.223, 3.852],
    [-1.108, 1.117, 4.05]], 0.021, rope);
  // A lashed rescue float and compact deck locker.
  fixtures.box([0.852, 1.175, 2.46], [0.64, 0.471, 1.004], 0x414d57);
  fixtures.box([0.852, 1.431, 2.46], [0.681, 0.082, 1.039], pale);
  fixtures.rod([0.852, 1.712, 2.155], [0.852, 1.712, 2.765], 0.246, pale, 14);
  for (const d of BOTH) {
    const z = 2.46 + d * 0.305;
    fixtures.oval([0.852, 1.712, z], [0.246, 0.246, 0.137], pale);
    soft.rod([0.852, 1.712, z - d * 0.08], [0.852, 1.712, z - d * 0.154], 0.254, 0x294358, 14);
  }
  // Foredeck anchor windlass and a low watertight hatch.
  fixtures.rod([0, 1.10, -3.865], [0, 1.365, -3.865], 0.174, charcoal, 12, true);
  rail.rod([0, 1.356, -3.865], [0, 1.438, -3.865], 0.207, steel, 12, true);
  fixtures.box([0, 1.06, -2.993], [0.896, 0.105, 0.637], charcoal, [0.11, 0, 0]);
  paint.box([0, 1.126, -2.993], [0.787, 0.052, 0.551], 0xf2ede2, [0.11, 0, 0]);
  soft.rail([[0.14, 1.354, -3.801], [0.167, 1.295, -4.229], [0.05, 1.56, -4.864]], 0.032, rope, 6, 8);
}

export function createAsset(accent = "#ff5429") {
  const parts = {
    shell: new Finish("Deep V hull", { metalness: 0.26, roughness: 0.32 }),
    paint: new Finish("Rescue enamel", {
      color: accent, emissive: accent, emissiveIntensity: 0.056, metalness: 0.18, roughness: 0.25,
    }),
    rail: new Finish("Brushed rails", { metalness: 0.59, roughness: 0.31 }),
    fixtures: new Finish("Deck and fittings", { metalness: 0.21, roughness: 0.51 }),
    soft: new Finish("Lines and fenders", { metalness: 0.015, roughness: 0.84 }),
    bright: new Finish("Retroreflective bands", { emissive: 0xffdeb7, emissiveIntensity: 0.19, roughness: 0.61 }),
    glass: new Finish("Amber wheelhouse", { emissive: 0xffa13e, emissiveIntensity: 1.09, roughness: 0.17, metalness: 0.52 }),
    lamps: new Finish("Warm work lights", { emissive: 0xffd49a, emissiveIntensity: 2.24 }),
    port: new Finish("Port light", { color: 0xed1408, emissive: 0xff0802, emissiveIntensity: 2.82 }),
    starboard: new Finish("Starboard light", { color: 0x0ca765, emissive: 0x0bff86, emissiveIntensity: 2.56 }),
    signal: new Finish("Blue beacons", { emissive: 0x138eff, emissiveIntensity: 1.37 }),
  };
  hull(parts);
  wheelhouse(parts);
  bridge(parts);
  equipment(parts);
  const vessel = new THREE.Group();
  vessel.name = "Breakwater rescue launch";
  for (const part of Object.values(parts)) vessel.add(part.build());
  return vessel;
}
