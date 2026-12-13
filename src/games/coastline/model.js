import * as THREE from "three";
import { meta } from "./meta.js";

const PI = Math.PI;
const black = 0x10141b;
const rubber = 0x141721;
const carbon = 0x28313c;
const silver = 0xcad8e1;
const white = 0xffffff;
const wheelZ = [-1.36, 1.39];
const both = [-1, 1];

// Join all surfaces of one finish into one draw call, retaining smooth normals
// on the lofts, crisp bevels at panel edges and separate editable materials.
class Batch {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.tint = [];
    this.indices = [];
  }

  add(g, color = white) {
    const base = this.positions.length / 3;
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      this.positions.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normals.push(n.getX(i), n.getY(i), n.getZ(i));
      const c = typeof color === "function" ? color(i) : color;
      const tint = c.isColor ? c : new THREE.Color(c);
      this.tint.push(tint.r, tint.g, tint.b);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) this.indices.push(base + g.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.indices.push(base + i);
    }
    g.dispose();
  }

  slab(x, y, z, width, height, depth, tint, pitch = 0, yaw = 0, roll = 0) {
    const g = new THREE.BoxGeometry(width, height, depth);
    g.rotateX(pitch).rotateY(yaw).rotateZ(roll).translate(x, y, z);
    this.add(g, tint);
  }

  line(points, radius, tint, segments = points.length * 2, sides = 5) {
    const path = new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)));
    this.add(new THREE.TubeGeometry(path, segments, radius, sides), tint);
  }

  // Rows run front to back. Columns run left to right.
  sheet(rows, cols, point, tint = white, reverse = false) {
    const pos = [], ix = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        pos.push(...point(i / rows, j / cols, i, j));
        if (i === rows || j === cols) continue;
        const a = i * (cols + 1) + j, b = a + cols + 1;
        if (reverse) ix.push(a, a + 1, b, b, a + 1, b + 1);
        else ix.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    this.add(g, typeof tint === "function" ? i => tint(Math.floor(i / (cols + 1)) / rows, (i % (cols + 1)) / cols) : tint);
  }

  mesh(name, settings) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.tint, 3));
    g.setIndex(this.indices);
    const Finish = settings.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const m = new Finish({ vertexColors: true, ...settings });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = m.name = name;
    return mesh;
  }
}

// Stations: longitudinal position, half-width, height of centre deck, raised shoulder.
const stations = [
  [-2.28, 0.76, 0.49, 0.015], [-2.21, 0.95, 0.56, 0.06],
  [-1.91, 1.002, 0.64, 0.10], [-1.59, 1.037, 0.715, 0.14],
  [-1.32, 1.046, 0.739, 0.14], [-1.02, 1.014, 0.761, 0.10],
  [-0.71, 0.993, 0.774, 0.044], [-0.2, 0.969, 0.758, 0.028],
  [0.36, 0.979, 0.733, 0.067], [0.84, 1.055, 0.764, 0.13],
  [1.22, 1.094, 0.786, 0.148], [1.49, 1.094, 0.80, 0.14],
  [1.78, 1.07, 0.80, 0.13], [2.12, 1.037, 0.829, 0.056],
  [2.25, 0.982, 0.818, 0.023],
];

function section(z) {
  let i = 1;
  while (i < stations.length - 1 && z > stations[i][0]) i++;
  const a = stations[i - 1], b = stations[i];
  const t = (z - a[0]) / (b[0] - a[0]);
  const width = THREE.MathUtils.lerp(a[1], b[1], t);
  const deck = THREE.MathUtils.lerp(a[2], b[2], t);
  const rise = THREE.MathUtils.lerp(a[3], b[3], t);
  const dz = Math.min(...wheelZ.map(p => Math.abs(z - p)));
  const arch = dz <= 0.425 ? 0.341 + Math.sqrt(0.425 ** 2 - dz ** 2) : 0.158;
  return [
    [0, deck], [0.36, deck + rise * 0.05], [0.60, deck - 0.02 + rise * 0.28],
    [0.73, deck + 0.48 * rise], [0.84, deck + 0.9 * rise], [0.93, deck + rise],
    [0.982, deck + rise * 0.81], [1, Math.max(deck + rise * 0.54 - 0.04, arch + 0.03)],
    [0.997, Math.max(deck - 0.14, arch + 0.016)], [0.962, Math.max(0.32, arch + 0.006)],
    [0.963, arch], [0.739, arch - 0.008], [0.694, 0.152], [0, 0.152],
  ].map(([x, y]) => [x * width, y, z]);
}

function coachwork(paint, detail) {
  const count = detail ? 54 : 22;
  const slices = Array.from({ length: count + 1 }, (_, i) => section(-2.28 + i * 4.53 / count));
  const edge = slices[0].length - 1;
  const locate = (i, j) => {
    const [x, y, z] = slices[i][Math.abs(j - edge)];
    return [j < edge ? -x : x, y, z];
  };
  paint.sheet(count, edge * 2, (_, __, i, j) => locate(i, j),
    (v, t) => {
      const shoulder = Math.abs(t - 0.5);
      if (shoulder > 0.365) return 0x78767d;
      if (shoulder > 0.29) return 0xb0a7a4;
      if (shoulder < 0.085 && v > 0.6) return 0xd0c8c6;
      return white;
    });
  // Bridge top and bottom on each end without collapsing normals at a pole.
  for (const i of [0, count]) {
    paint.sheet(1, 14, (v, u, _, j) => {
      const [x, top, z] = locate(i, j + edge - 7);
      return [x, THREE.MathUtils.lerp(top, 0.155, v), z];
    }, white, i === 0);
  }
}

const canopy = [
  [-1.19, 0.832, 0.777, 0.77], [-1, 0.829, 0.888, 0.77],
  [-0.72, 0.822, 1.073, 0.773], [-0.43, 0.812, 1.229, 0.781],
  [-0.25, 0.804, 1.294, 0.787], [0.12, 0.798, 1.306, 0.80],
  [0.4, 0.794, 1.277, 0.818], [0.69, 0.787, 1.19, 0.827],
  [0.99, 0.766, 1.061, 0.847], [1.30, 0.739, 0.916, 0.844],
  [1.52, 0.694, 0.814, 0.810],
];
function glassPoint(i, u, lift = 0) {
  const [z, w, h, base] = canopy[i];
  const curve = 1 - 0.12 * u ** 2 - 0.88 * u ** 8;
  return [u * w, base + curve * (h - base) + lift, z + 0.022 * u ** 2];
}

function cockpit(paint, trim, glass, detail) {
  const blue = new THREE.Color(0x38516c), dusk = new THREE.Color(0x0c1724);
  glass.sheet(10, detail ? 20 : 10, (_, v, i) => glassPoint(i, 2 * v - 1),
    (t, v) => dusk.clone().lerp(blue, (0.9 - Math.abs(v - 0.5)) * (0.35 + 0.65 * Math.sin(PI * t))));
  paint.sheet(3, 10, (_, v, i) => glassPoint(i + 3, (v - 0.5) * 1.47, 0.012));
  for (const sign of both) {
    paint.line(canopy.map((_, i) => glassPoint(i, sign * 0.746, 0.012)), 0.029, white, detail ? 22 : 9);
    if (!detail) {
      trim.slab(sign * 0.957, 0.841, -0.73, 0.31, 0.057, 0.08, carbon);
      paint.slab(sign * 1.044, 0.861, -0.73, 0.21, 0.065, 0.117, white);
      continue;
    }
    trim.line(canopy.map((_, i) => glassPoint(i, sign)), 0.016, black);
    // Swept rear buttress and the B-pillar.
    paint.sheet(4, 3, (_, v, i) => glassPoint(i + 6, sign * (0.745 + 0.25 * v * ((i + 0.1) / 4.1)), 0.017), white, sign < 0);
    trim.line([glassPoint(5, sign * 0.747, 0.012), glassPoint(5, sign * 0.89, 0.012), glassPoint(5, sign, 0.009)], 0.032, black);
    trim.line([[sign * 0.811, 0.792, -0.713], [sign * 0.97, 0.898, -0.747]], 0.025, black);
    paint.add(new THREE.SphereGeometry(1, 10, 6).scale(0.154, 0.055, 0.088).translate(sign * 1.041, 0.925, -0.767));
    glass.slab(sign * 1.053, 0.928, -0.705, 0.199, 0.061, 0.02, silver, 0.03, sign * 0.15);
    paint.line([[sign * 0.754, 0.834, 0.83], [sign * 0.812, 0.839, 1.25], [sign * 0.896, 0.896, 1.8]], 0.025, white);
  }
  if (detail) {
    trim.line([glassPoint(6, -0.727, 0.012), glassPoint(6, 0, 0.018), glassPoint(6, 0.727, 0.012)],
      0.016, black, 12);
    trim.line([glassPoint(9, -0.747, 0.008), glassPoint(9, 0, 0.011), glassPoint(9, 0.747, 0.008)],
      0.012, carbon, 10);
    for (let i = 0; i < 6; i++) {
      trim.slab(0, 0.817 + i * 0.004, 1.57 + i * 0.081, 1.19 - 0.054 * i, 0.018, 0.043, carbon, 0.21);
    }
  }
}

function ends(paint, trim, rear, front, detail) {
  // Twin splitters, swept brushstroke lamps and an open-looking diffuser.
  trim.slab(0, 0.149, -2.203, 1.87, 0.064, 0.247, carbon);
  trim.slab(0, 0.293, -2.286, 1.285, 0.211, 0.052, black, 0.05);
  trim.slab(0, 0.508, 2.254, 1.867, 0.443, 0.042, black);
  trim.slab(0, 0.211, 2.222, 1.877, 0.168, 0.16, carbon, -0.19);
  trim.slab(0, 0.683, 2.286, 1.864, 0.14, 0.032, rubber);
  rear.slab(0, 0.667, 2.31, 0.904, 0.024, 0.023, white);
  rear.slab(0, 0.221, 2.309, 0.136, 0.038, 0.022, white);
  for (const d of both) {
    const line = points => points.map(([x, y, z]) => [x * d, y, z]);
    front.line(line([[0.53, 0.537, -2.238], [0.803, 0.591, -2.234], [0.922, 0.626, -2.151]]),
      0.024, white, detail ? 8 : 3);
    trim.slab(0.759 * d, 0.334, -2.265, 0.257, 0.196, 0.058, black, 0, -d * 0.1);
    rear.line(line([[0.391, 0.666, 2.313], [0.651, 0.69, 2.315], [0.903, 0.729, 2.314],
      [0.987, 0.747, 2.253], [1.032, 0.766, 2.115]]), 0.021, white, detail ? 14 : 6);
    if (!detail) {
      trim.add(new THREE.TorusGeometry(0.108, 0.021, 4, 10).translate(d * 0.714, 0.423, 2.317), 0xa4b3b9);
      trim.slab(d * 0.511, 0.869, 2.05, 0.046, 0.171, 0.088, carbon);
      trim.slab(d * 0.785, 0.288, 2.299, 0.072, 0.169, 0.15, black, -0.21);
      trim.slab(d * 0.349, 0.208, 2.321, 0.071, 0.223, 0.17, black, -0.23);
    }
    if (detail) {
      rear.line(line([[0.612, 0.635, 2.309], [0.873, 0.676, 2.311], [0.922, 0.693, 2.307]]),
        0.009, white, 7);
      for (let i = 0; i < 10; i++) {
        trim.slab(d * (0.494 + 0.04 * i), 0.669 + i * 0.0063, 2.335, 0.005, 0.046, 0.007, rubber, 0, 0, -0.38 * d);
      }
      // Exhaust halos and brake cooling ducts.
      const x = d * 0.728;
      trim.add(new THREE.TorusGeometry(0.103, 0.023, 6, 18).translate(x, 0.409, 2.311), 0x8292a5);
      trim.add(new THREE.TorusGeometry(0.097, 0.006, 4, 18).translate(x, 0.409, 2.338), silver);
      trim.add(new THREE.TorusGeometry(0.075, 0.008, 4, 16).translate(x, 0.409, 2.321), 0x424b57);
      for (let i = 0; i < 4; i++) {
        trim.slab(d * 0.457, 0.548 - 0.048 * i, 2.302, 0.107 + 0.03 * i, 0.015, 0.027, 0x313747);
      }
      trim.add(new THREE.CircleGeometry(0.095, 16).translate(x, 0.409, 2.311), 0x07080a);
      trim.line(line([[0.419, 0.32, 2.312], [0.539, 0.558, 2.314], [0.892, 0.609, 2.306],
        [0.938, 0.325, 2.284]]), 0.022, carbon, 14);
      trim.line(line([[0.942, 0.243, -0.857], [0.974, 0.207, -0.232], [1.036, 0.195, 0.955]]),
        0.046, carbon);
      trim.line(line([[0.965, 0.268, 0.056], [1.021, 0.392, 0.647], [1.063, 0.642, 0.852]]),
        0.052, black);
      trim.slab(0.981 * d, 0.70, 0.291, 0.028, 0.034, 0.137, carbon);
      trim.slab(0.508 * d, 0.899, 2.045, 0.033, 0.18, 0.085, black, 0.42);
      trim.slab(0.951 * d, 0.986, 2.114, 0.028, 0.111, 0.231, carbon, -0.08);
      trim.slab(d * 0.037, 0.753, 2.31, 0.086, 0.013, 0.02, silver, 0, 0, d * 0.52);
      for (let j = 0; j < 4; j++) {
        trim.slab(d * (0.158 + j * 0.19), 0.195, 2.286, 0.029, 0.165, 0.18, black, -0.33);
      }
    }
  }
  if (!detail) {
    trim.slab(0, 0.473, 2.308, 0.578, 0.165, 0.027, 0x4e5661);
    trim.slab(0, 0.477, 2.329, 0.527, 0.128, 0.024, black);
    trim.slab(0, 0.954, 2.113, 1.82, 0.047, 0.128, black, -0.16);
  }
  if (detail) {
    trim.slab(0, 1.276, 0.444, 0.49, 0.042, 0.067, black);
    rear.slab(0, 1.279, 0.481, 0.414, 0.015, 0.012, white);
    trim.slab(0, 0.613, 2.289, 1.073, 0.017, 0.029, 0x404753);
    trim.sheet(2, 16, (v, u) => [1.91 * (u - 0.5), 0.965 + v * 0.03 + 0.094 * (u - 0.5) ** 2, 2.017 + v * 0.198], carbon);
    trim.slab(0, 0.995, 2.195, 1.89, 0.034, 0.038, black);
    trim.slab(0, 0.482, 2.294, 0.682, 0.161, 0.024, carbon);
    trim.slab(0, 0.482, 2.307, 0.644, 0.13, 0.019, rubber);
    // Twin silver chevrons, geometry only.
    for (const side of both) {
      trim.slab(side * 0.076, 0.48, 2.321, 0.137, 0.019, 0.012, silver, 0, 0, side * 0.38);
    }
  }
}

function axle(batch, sign = 1, z = 0, detail = false) {
  const x = detail ? 0 : sign * 0.917;
  const y = detail ? 0 : 0.361;
  function drum(offset, radius, width, tint, sides) {
    batch.add(new THREE.CylinderGeometry(radius, radius, width, sides).rotateZ(PI / 2)
      .translate(x + sign * offset, y, z), tint);
  }
  drum(0, 0.36, 0.292, rubber, detail ? 28 : 10);
  drum(0.146, 0.263, 0.013, carbon, detail ? 24 : 10);
  if (!detail) return;
  drum(0.157, 0.211, 0.01, 0x586475, 24);
  drum(0.175, 0.075, 0.028, black, 12);
  drum(0.19, 0.041, 0.007, silver, 10);
  batch.add(new THREE.TorusGeometry(0.271, 0.015, 5, 24).rotateY(PI / 2)
    .translate(sign * 0.155, 0, 0), 0x8795a0);
  for (let i = 0; i < 10; i++) {
    const theta = i * PI / 5;
    batch.slab(sign * 0.177, 0.159 * Math.cos(theta), 0.159 * Math.sin(theta),
      0.023, 0.208, 0.029, i % 2 ? 0x9aa3ac : carbon, theta - 0.19);
  }
}

export function buildCar(accent, detail) {
  const group = new THREE.Group();
  group.name = "Mistral GT";
  const paint = new Batch(), trim = new Batch(), glass = new Batch(), rear = new Batch(), front = new Batch();
  coachwork(paint, detail);
  cockpit(paint, trim, glass, detail);
  ends(paint, trim, rear, front, detail);
  for (const d of both) {
    if (detail) {
      const wheel = new Batch();
      axle(wheel, d, 0, true);
      const mesh = wheel.mesh(d < 0 ? "Left turbine" : "Right turbine", { roughness: 0.53, metalness: 0.36 });
      for (const z of wheelZ) {
        const actual = mesh.clone();
        actual.name += z < 0 ? " front" : " rear";
        actual.position.set(d * 0.917, 0.361, z);
        group.add(actual);
        const lip = [];
        for (let j = 0; j <= 12; j++) {
          const theta = PI * j / 12;
          const along = z + 0.404 * Math.cos(theta);
          lip.push([d * (section(along)[7][0] - 0.018), 0.36 + 0.404 * Math.sin(theta), along]);
        }
        trim.line(lip, 0.019, black, 16);
      }
    } else {
      for (const z of wheelZ) axle(trim, d, z);
    }
  }
  group.add(
    paint.mesh("Lacquer", {
      color: accent, roughness: 0.185, metalness: 0.49, envMapIntensity: 1.48,
      ...(detail ? { clearcoat: 0.74, clearcoatRoughness: 0.082 } : {}),
    }),
    trim.mesh("Graphite and aluminium", { roughness: 0.415, metalness: 0.29, side: THREE.DoubleSide }),
    glass.mesh("Panoramic glass", { roughness: 0.091, metalness: 0.87, envMapIntensity: 1.48 }),
    rear.mesh("Tail ribbon", { color: 0xff5625, emissive: 0xff2206, emissiveIntensity: 1.84 }),
    front.mesh("Running lights", { color: 0xfff7dc, emissive: 0xffe9c9, emissiveIntensity: 1.75 }),
  );
  return group;
}

export function createAsset(accent = meta.accent) {
  return buildCar(accent, true);
}
