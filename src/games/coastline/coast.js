import * as THREE from "three";
import { LENGTH, randomStream } from "./race.js";
import { road, offset } from "./route.js";
import { cliffMaterial } from "./cliff.js";

const PI = Math.PI;
const distance = 160;
const sides = [-1, 1];
const add = (a, x, y, z) => [a[0] + x, a[1] + y, a[2] + z];

// Baked directional face light in a single indexed batch per stretch of coast.
// The change of hue between sun and shade keeps even distant silhouettes legible.
class CoastMesh {
  constructor() {
    this.position = [];
    this.colors = [];
    this.faces = [];
    this.fabric = [];
    this.palette = new Map();
  }

  face(a, b, c, d, tint, light = 1, fabric = 0) {
    let col = this.palette.get(tint);
    if (!col) {
      col = new THREE.Color(tint);
      this.palette.set(tint, col);
    }
    const i = this.position.length / 3;
    const red = Math.min(255, Math.round(255 * col.r * light));
    const green = Math.min(255, Math.round(255 * col.g * (light * 0.89 + 0.11)));
    const blue = Math.min(255, Math.round(255 * col.b * (light * 0.66 + 0.34)));
    this.position.push(...a, ...b, ...c);
    this.colors.push(red, green, blue, red, green, blue, red, green, blue);
    this.faces.push(i, i + 1, i + 2);
    this.fabric.push(fabric, fabric, fabric);
    if (d) {
      this.position.push(...d);
      this.fabric.push(fabric);
      this.colors.push(red, green, blue);
      this.faces.push(i, i + 2, i + 3);
    }
  }

  // A small oriented solid. x and z are its half-width and half-depth vectors.
  box(p, x, z, height, tint) {
    const bottom = [
      add(p, -x[0] - z[0], 0, -x[1] - z[1]), add(p, x[0] - z[0], 0, x[1] - z[1]),
      add(p, x[0] + z[0], 0, x[1] + z[1]), add(p, -x[0] + z[0], 0, -x[1] + z[1]),
    ];
    const top = bottom.map(point => add(point, 0, height, 0));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face(bottom[i], bottom[j], top[j], top[i], tint, [1, 0.48, 0.67, 1.12][i]);
    }
    this.face(...top, tint, 1.26);
  }

  drum(p, base, cap, height, count, tint, stretch = 1) {
    let a = add(p, base, 0, 0), b = add(p, cap, height, 0);
    for (let i = 1; i <= count; i++) {
      const u = (i / count) * PI * 2;
      const x = Math.cos(u), z = Math.sin(u) * stretch;
      const c = add(p, base * x, 0, base * z), d = add(p, cap * x, height, cap * z);
      const intensity = 0.80 - 0.37 * Math.cos(u - 0.23) - 0.13 * Math.sin(u);
      this.face(a, c, d, cap ? b : null, tint, intensity);
      a = c;
      b = d;
    }
  }

  finish(name, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("color", new THREE.Uint8BufferAttribute(this.colors, 3, true));
    if (material.isMeshBasicMaterial) g.setAttribute("fabric", new THREE.Uint8BufferAttribute(this.fabric, 1));
    g.setIndex(this.faces);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    return mesh;
  }
}

function slope(s) {
  const jag = Math.sin(s * 3.742) + 0.49 * Math.sin(s * 1.038);
  const open = Math.min(1, Math.max(0, 0.55 + 0.72 * Math.sin(s / 103 + 0.86)));
  const height = (7.1 + 3.6 * Math.sin(s / 42) + 1.92 * jag) * open + 2.8;
  const shoulder = 8.5 + Math.cos(s / 11.74) + (1 - open) * 15;
  return [
    [6.24, -0.52], [shoulder, -0.1], [shoulder + 0.63 + jag * 0.65, height * 0.3],
    [shoulder + 2.2 + jag, height * 0.52], [shoulder + 2.73 + jag * 0.71, height * 0.77],
    [shoulder + 5.9 + jag, height * 0.83], [shoulder + 8.9 - jag, height],
    [shoulder + 15.5 + jag, height + 0.2], [shoulder + 31, height + 8 + jag * 3.3],
    [shoulder + 61, height + 16 + 9 * Math.cos(s / 25)],
  ];
}

function cypress(g, p, size, random, low) {
  const tint = random() > 0.48 ? 0x366350 : 0x29544b;
  const w = size * (0.077 + random() * 0.051);
  g.drum(add(p, 0, -size * 0.26, 0), 0.043, w * 0.94, size * 0.28, 5, 0x322e29);
  g.drum(p, w * 0.94, w, size * 0.6, low ? 4 : 6, tint);
  g.drum(add(p, 0, size * 0.6, 0), w, 0, size * 0.4, low ? 4 : 6, tint);
}

function canopy(g, p, radius, random, low, palette) {
  // Offset rings of chipped triangles produce soft, broken-up silhouettes.
  const sides = low ? 5 : 7;
  const h = radius * (0.64 + random() * 0.36);
  const top = add(p, radius * 0.13, h, 0), root = add(p, 0, -h * 0.71, 0);
  let prev = add(p, radius, 0, 0);
  for (let i = 1; i <= sides; i++) {
    const t = i * 2 * PI / sides;
    const w = radius * (0.74 + random() * 0.38);
    const next = i === sides ? add(p, radius, 0, 0) :
      add(p, Math.cos(t) * w, (random() - 0.52) * h * 0.75, Math.sin(t) * w);
    const light = 0.78 - 0.29 * Math.cos(t) + random() * 0.32;
    g.face(prev, root, next, null, palette[0], light * 0.78);
    g.face(prev, next, top, null, palette[1], light);
    prev = next;
  }
}

function scrub(g, p, width, random, low) {
  const tint = random() < 0.55 ? [0x273c2b, 0x759341] : [0x173828, 0x4d7638];
  canopy(g, p, width, random, low, tint);
  for (const d of sides) {
    canopy(g, add(p, -width * 0.47, -width * 0.05, d * 0.77 * width), width * 0.65, random, low, tint);
  }
}

function pine(g, p, size, random, low) {
  const tint = random() > 0.45 ? 0x507844 : 0x3d644a;
  const w = size * 0.43;
  const crown = add(p, 0, size * 0.71, 0);
  g.drum(add(p, 0, -1.4, 0), size * 0.049, size * 0.018, size * 0.77 + 1.4, 5, 0x564134);
  g.drum(crown, 0.16, w, size * 0.1, low ? 5 : 8, 0x234238);
  g.drum(add(crown, 0, size * 0.1, 0), w, w * 0.73, size * 0.124, low ? 5 : 8, tint);
  g.drum(add(crown, 0, size * 0.224, 0), w * 0.731, 0, size * 0.08, low ? 5 : 8, 0x78904c);
  for (let j = 0; j < (low ? 3 : 6); j++) {
    const angle = j * 2 * PI / (low ? 3 : 6);
    const pos = add(crown, w * 0.77 * Math.cos(angle), w * (0.08 + random() * 0.36), w * 0.73 * Math.sin(angle));
    canopy(g, pos, w * (0.39 + random() * 0.17), random, low, [0x24422c, tint]);
  }
}

function villa(g, p, w, h, random, low) {
  const wall = [0xf4ddbc, 0xf1c493, 0xf3eee1, 0xe9ab8c][Math.floor(4 * random())];
  const half = 0.75 * w;
  g.box(p, [w, 0], [0, half], h, wall);
  g.drum(add(p, 0, h - 0.08, 0), 1.33 * w, 0, 1.36, 4, 0xb8513c, 0.96);
  if (low) return;
  for (let y = h - 1.58; y > 0.55; y -= 2.62) {
    for (const d of sides) {
      const x = d * w * 0.52;
      const pane = add(p, x, y, half + 0.025);
      g.face(add(pane, -0.34, 0, 0), add(pane, 0.34, 0, 0),
        add(pane, 0.34, 0.98, 0), add(pane, -0.34, 0.98, 0), 0x275165);
      const side = add(p, -w - 0.025, y, x * 0.68);
      g.face(add(side, 0, 0, -0.33), add(side, 0, 0, 0.33),
        add(side, 0, 0.96, 0.33), add(side, 0, 0.96, -0.33), 0x355261);
    }
  }
}

function signal(g, r, direction, height, color) {
  const point = (x, y, z) => {
    const p = offset(r, direction * (6.78 + x), y);
    return add(p, -r.sideZ * z, 0, r.sideX * z);
  };
  g.drum(point(0, -1, 0), 0.058, 0.041, height + 1, 5, 0xa5a8b1);
  const edge = (u, v) => point(0.055 + u * 0.98 + 0.17 * v, height - 3.9 + 3.9 * v, u * -0.48);
  g.face(edge(0, 0), edge(1, 0.06), edge(1, 0.95), edge(0, 1), color, 1, 1);
  for (let i = 0; i < 3; i++) {
    const v = 0.24 + i * 0.123;
    const tick = (u, t) => add(edge(u, t), 0, 0, 0.025);
    g.face(tick(0.16, v), tick(0.82, v + 0.077), tick(0.82, v + 0.136), tick(0.16, v + 0.059), 0xffecd7);
  }
}

function coastSegment(g, cliff, s, random, low) {
  const a = road(s), b = road(s + 5);
  // A brushed steel rail with a lit chamfer and dark lower lip.
  for (const d of sides) {
    const strip = (x0, y0, x1, y1, color) => g.face(
      offset(a, x0 * d, y0), offset(a, x1 * d, y1),
      offset(b, x1 * d, y1), offset(b, x0 * d, y0), color,
    );
    strip(6.25, -0.65, 6.25, 0.16, 0x494b56);
    if (d === -1) {
      strip(5.77, -1.54, 6.25, -0.65, 0x574941);
      strip(5.77, -1.58, 5.49, -2.27, 0x443831);
      if (s % 15 === 0) g.box(offset(a, -4.36, -28), [1.23, 0], [0, 1.52], 26.7, 0x665850);
    }
    strip(6.25, 0.16, 6.66, 0.16, 0xa49180);
    strip(6.11, 0.385, 6.11, 0.455, 0x515665);
    strip(6.11, 0.455, 6.12, 0.574, d < 0 ? 0x879097 : 0xbeb6ad);
    strip(6.12, 0.574, 6.24, 0.59, 0xffe4bd);
    const p = offset(a, 6.285 * d, 0.02);
    g.box(p, [0.092, 0], [0, 0.09], 0.67, 0x737782);
    g.box(add(p, 0, 0.67, 0), [0.088, 0], [0, 0.088], 0.082, d < 0 ? 0xffe5ad : 0xff582e);
  }

  const e = slope(s);
  const p = e.map(([x, y]) => offset(a, x, y));
  const q = slope(s + 5).map(([x, y]) => offset(b, x, y));
  const rock = [0x615647, 0x716053, 0x887461, 0xa38665, 0x84735c, 0x9c875e, 0x687748, 0x69704a, 0x798363];
  for (let j = 0; j < rock.length; j++) {
    const shade = 0.55 + random() * 0.83;
    cliff.face(p[j], p[j + 1], q[j], null, rock[j], shade);
    cliff.face(q[j], q[j + 1], p[j + 1], null, rock[j], shade * (0.55 + random() * 0.72));
  }
  const foot = Math.min(9.1, e[1][0]);
  if (s % 15 === 0 || (!low && s % 15 === 10)) {
    scrub(g, offset(a, foot - 0.34, 0.21), 0.76 + 0.81 * random(), random, low);
  }
  if (s % 45 === 15) {
    pine(g, offset(a, foot - 0.2, -0.13), 5.2 + 1.4 * random(), random, low);
    cypress(g, offset(a, foot + 0.54, -0.29), 6.4 + 0.8 * random(), random, low);
  }
  if (s % 25 === 0) {
    scrub(g, add(p[3], -0.24, 0, 0), 1.59 + 1.13 * random(), random, low);
  }
  if (s % 10 === 0) {
    const tree = (s % 30 === 0) ? pine : cypress;
    const idx = s % 40 === 0 ? 4 : 6;
    tree(g, add(p[idx], 0, -0.63, 0), 3.8 + random() * 4.7, random, low);
    if (e[1][0] > 13.5) {
      villa(g, offset(a, e[1][0] - 3.56, -1.1), 2.4 + random(), 5 + random() * 6, random, low);
      cypress(g, offset(a, 8.9, -0.6), 3.1 + random() * 4.5, random, low);
    }
    if (!low) {
      cypress(g, add(p[8], 0, -3.5, 0), 7 + random() * 8, random, false);
      canopy(cliff, offset(a, 7.23 + 0.51 * random(), 0.1), 0.58 + 0.61 * random(), random, false, [0x736152, 0x95856e]);
    }
  }
  if (s % 65 === 35) signal(g, a, -1, 5.7, 0xea4a33);
  if (s % 65 === 40) signal(g, a, 1, 5.6, 0xe74a29);
  if (s % 40 === 15) {
    // Retroreflective bend chevrons on the outside of the upcoming turn.
    const d = a.bank > 0 ? 1 : -1;
    const v = (x, y, z) => {
      const pos = offset(a, d * (6.68 + x), y);
      return add(pos, z * d * 0.25, 0, z - x * 0.46);
    };
    g.drum(v(0, -0.3, 0), 0.059, 0.056, 1.55, 4, 0x78797c);
    g.face(v(-0.46, 1, 0), v(0.46, 1, 0), v(0.46, 1.9, 0), v(-0.46, 1.9, 0), 0x272d3c);
    for (const side of sides) {
      g.face(v(-0.364, 1.45, 0.012), v(0.02, 1.45, 0.012), v(0.363, 1.45 + side * 0.36, 0.012),
        v(0.019, 1.45 + side * 0.36, 0.012), 0xffcc58);
    }
  }
}

// The coloured tower and its island use fixed world positions, so their scale
// and parallax change continuously as the car rounds the headland.
function beacon(g, x, s, random, low) {
  const base = [x, -15.7, -s];
  g.drum(base, 28, 16, 10.1, 11, 0x776861);
  g.drum(add(base, 0, 10, 0), 16.1, 1, 1.5, 11, 0x788049);
  const top = add(base, 0, 11.1, 0);
  for (let j = 0; j < 4; j++) {
    g.drum(add(top, 0, 5.5 * j, 0), 3.32 - 0.29 * j, 3.03 - 0.29 * j, 5.51, 12,
      j === 2 ? 0xb84334 : 0xffead0);
  }
  g.drum(add(top, 0, 22, 0), 2.74, 2.74, 0.85, 12, 0x293342);
  g.drum(add(top, 0, 22.8, 0), 1.94, 1.94, 2.87, 12, 0xffda7a);
  g.drum(add(top, 0, 25.56, 0), 2.45, 0, 1.9, 12, 0x913a31);
  g.drum(add(top, 0, 27.3, 0), 0.12, 0.065, 2.14, 5, 0x2f3439);
  villa(g, add(top, -6.12, -0.92, -1), 3.44, 4.34, random, low);
  cypress(g, add(top, 7, -1, 1.77), 8.31, random, low);
  cypress(g, add(top, 9.3, -1, 0.25), 5.32, random, low);
  for (let j = 0; j < 8; j++) {
    const t = j * PI / 4, w = 2.03;
    g.drum(add(top, Math.cos(t) * w, 22.8, Math.sin(t) * w), 0.11, 0.11, 2.91, 4, 0x583227);
  }
}

function yacht(g, origin, h, tint) {
  const p = (x, y, z = 0) => add(origin, h * x, h * y, h * z);
  g.face(p(-0.43, 0.108), p(0.54, 0.108), p(0.38, 0.006), p(-0.35, 0.006), 0xf1ebda);
  g.face(p(-0.012, 1), p(-0.012, 0.153), p(-0.32, 0.132, 0.075), null, tint, 1, 1);
  g.face(p(0.015, 0.954), p(0.015, 0.162), p(0.368, 0.162, 0.111), null, 0xfff7d4, 1, 1);
}

function gate(g, s) {
  const r = road(s);
  const x = [r.sideX, r.sideZ], z = [-r.sideZ, r.sideX];
  const blade = (at, along, w, h, tint) => g.box(offset(r, at, along), x.map(v => v * w), z.map(v => v * 0.19), h, tint);
  for (const d of sides) {
    blade(6.53 * d, -1, 0.191, 8.228, 0x2f3746);
    blade(6.53 * d, 0.24, 0.208, 3.2, 0xe94825);
  }
  blade(0, 5.96, 6.774, 1.324, s === LENGTH ? 0x252d39 : 0xd93b2a);
  if (s === LENGTH) {
    for (let row = 0; row < 3; row++) {
      for (let j = row % 2; j < 30; j += 2) {
        const p = (u, v) => add(offset(r, -6.6 + u * 0.44, 5.96 + v * 0.44), z[0] * 0.22, 0, z[1] * 0.22);
        g.face(p(j, row), p(j + 1, row), p(j + 1, row + 1), p(j, row + 1), 0xfff8e8);
      }
    }
  } else {
    for (let j = 0; j < 3; j++) {
      const p = (u, v) => add(offset(r, -1.5 + j * 1.05 + u + v * 0.42, 6.13 + v), z[0] * 0.22, 0, z[1] * 0.22);
      g.face(p(0, 0), p(0.52, 0), p(0.52, 0.95), p(0, 0.95), 0xfff1dc);
    }
  }
}

export function createCoast(scene, seed, low, grain, relief) {
  const strata = cliffMaterial(grain, relief);
  const parts = [];
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Grazing sun through the sailcloth and course flags. Keep the baked
  // vertex colour and the same draw for the surrounding villas and trees.
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float fabric; varying float through;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 ray=normalize(position-cameraPosition);
        through=fabric*pow(max(0.,dot(ray,normalize(vec3(-.245,.157,-.958)))),3.);`);
    shader.fragmentShader = "varying float through;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", `
        outgoingLight+=diffuseColor.rgb*vec3(.98,.53,.22)*through;
        #include <opaque_fragment>`);
  };
  for (let start = -distance; start <= LENGTH + 400; start += distance) {
    const random = randomStream(seed + start + 7726);
    const g = new CoastMesh(), rock = new CoastMesh();
    for (let s = start; s < start + distance; s += 5) {
      coastSegment(g, rock, s, random, low);
      if (s > 0 && s % 800 === 0 && s <= LENGTH) gate(g, s);
      if (s % 65 === 20) yacht(g, [road(s).x - 52 - random() * 96, -14.98, -s], 8 + 9 * random(), random() > 0.7 ? 0xe56b45 : 0xffdfad);
    }
    if (start === 0 || start === 3040 || start === 1600) {
      const s = start + 145;
      beacon(g, Math.min(road(s - 50).x, road(s).x, road(s + 50).x) - 64, s, random, low);
    }
    const mesh = g.finish("Coast " + start, material);
    const cliff = rock.finish("Limestone " + start, strata);
    parts.push({ start, mesh, cliff });
    scene.add(mesh, cliff);
  }
  return {
    draw(s) {
      for (const part of parts) {
        part.mesh.visible = part.cliff.visible = part.start < s + 395 && part.start + distance > s - 28;
      }
    },
  };
}
