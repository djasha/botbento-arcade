import * as THREE from "three";
import { lens, beacon } from "./rain.js";
import { Parts } from "./geometry.js";
import { centre, heading, randomStream } from "./course.js";

const stone = [0xffc381, 0xc46550, 0xd6846a, 0x8d6970, 0xffdeab, 0xb26050];
const tiles = [0x4c6472, 0x325762, 0x883f3f, 0xc3593b, 0x366868];
const lining = 0xf4bd85,
  iron = 0x293048,
  glass = 0x253b4c,
  amber = lens;
const sides = [-1, 1];

function masonry(seed) {
  // Small staggered bricks and sun-bleached lime joints. Both axes repeat
  // exactly across the edge of the tile.
  const n = 192,
    pixels = new Uint8Array(n * n * 4);
  const random = randomStream(seed + 117);
  const tint = Array.from({ length: 16 * 8 }, () => random() * 16);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const row = Math.floor(y / 12),
        u = (x + (row % 2) * 12) % n;
      const brick = tint[row * 8 + Math.floor(u / 24)];
      const value = Math.floor(230 + brick + random() * 9);
      const grout = y % 12 === 0 || u % 24 === 0;
      const shade = grout ? 177 : value;
      pixels.set([shade, shade, grout ? 198 : shade, 255], 4 * (y * n + x));
    }
  const texture = new THREE.DataTexture(pixels, n, n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function mapWalls(mesh) {
  const { position, normal } = mesh.geometry.attributes;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const side = Math.abs(normal.getX(i)) > Math.abs(normal.getZ(i));
    const top = Math.abs(normal.getY(i)) > 0.8;
    uv[i * 2] = (side && !top ? position.getZ(i) : position.getX(i)) / 5.2;
    uv[i * 2 + 1] = (top ? position.getZ(i) : position.getY(i)) / 5.2;
  }
  mesh.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return mesh;
}

function apartment(p, x, z, h, wall, tile, high) {
  const side = -Math.sign(x),
    facex = x + 4.325 * side,
    facez = z + 5.26;
  p.box(x, h * 0.5 - 5, z, 8.65, h + 10, 10.52, wall);
  p.column(x, h + 1.72, z, 6.76, 1.75, 3.44, tile, 4, 0, Math.PI / 4);
  p.box(x, h - 0.17, z, 8.91, 0.21, 10.69, iron);
  p.box(x, h - 0.45, z, 8.84, 0.14, 10.64, lining);
  p.box(x, h - 3.4, z, 8.78, 0.135, 10.64, lining);
  p.box(x, h + 3.51, z, 2.55, 0.17, 2.55, iron);
  const lit = (i) => (Math.sin((i + 1) * 7.93 + z * 3.1 + x) > 0.38 ? lens : glass);
  for (let j = 0; j < 4; j++) {
    const a = facex + side * 0.054,
      b = z + (j - 1.5) * 2.41;
    const y = h - 1.99;
    p.windowX(a, y, b, 1.84, 1.08, side, lit(j));
    p.box(a, y - 0.97, b, 0.337, 0.141, 1.45, lining);
    if (high) {
      p.box(a, y + 0.978, b, 0.35, 0.164, 1.395, lining);
      p.windowX(a + side * 0.057, y, b, 1.87, 0.051, side, iron);
      p.windowX(a + side * 0.064, y + 0.364, b, 0.061, 1.085, side, iron);
      p.windowX(a, y - 2.6, b, 1.886, 1.108, side, lit(j + 8));
    }
  }
  for (let j = 0; j < 3; j++) {
    const a = x + (j - 1) * 2.36,
      b = facez + 0.039,
      y = h - 1.996;
    p.windowZ(a, y, b, 1.15, 1.91, lit(j + 6));
    p.box(a, y - 0.953, b + 0.044, 1.433, 0.127, 0.377, lining);
    if (high) {
      p.box(a, y + 0.97, b + 0.033, 1.47, 0.155, 0.271, lining);
      p.windowZ(a, y, b + 0.068, 0.068, 1.88, iron);
      p.windowZ(a, y + 0.317, b + 0.061, 1.15, 0.059, iron);
      p.windowZ(a, y - 2.644, b, 1.15, 1.937, lit(j + 3));
      for (const s of sides) p.box(a + s * 0.655, y, b + 0.075, 0.117, 1.865, 0.181, 0xd39975);
    }
  }
  if (high) {
    // A shallow iron balcony catches the rim light above each street.
    p.box(x, h - 2.99, facez + 0.41, 7.34, 0.159, 1.065, iron);
    p.box(x, h - 2.231, facez + 0.89, 7.62, 0.072, 0.076, iron);
    for (let i = -8; i <= 8; i++) p.box(x + i * 0.448, h - 2.572, facez + 0.883, 0.041, 0.762, 0.052, iron);
    for (const s of sides) {
      p.box(x + s * 4.22, h - 3.21, facez, 0.238, 5.69, 0.22, lining);
      p.bar([x + s * 4.8, h, z + 4.8], [x + s * 1.24, h + 3.51, z + 1.24], 0.094, 0.108, iron);
      p.bar([x + s * 4.8, h, z - 4.8], [x + s * 1.24, h + 3.51, z - 1.24], 0.094, 0.108, iron);
    }
  }
  p.box(x + 1.8, h + 2.88, z, 1.43, 2.5, 1.14, 0x84404a);
  p.box(x + 1.8, h + 4.14, z, 1.6, 0.19, 1.26, iron);
  for (const s of sides) p.column(x + 1.8 + s * 0.39, h + 4.41, z, 0.204, 0.242, 0.609, 0xcf664c, 8);
}

function house(p, random, x, z, width, depth, eave, close) {
  const wall = stone[Math.floor(random() * stone.length)];
  const tile = tiles[Math.floor(random() * tiles.length)];
  const side = -Math.sign(x);
  const edge = x + (side * width) / 2;
  p.box(x, (eave - 12) / 2, z, width, eave + 12, depth, wall);
  p.box(x, eave - 0.42, z, width + 0.14, 0.16, depth + 0.18, lining);
  p.box(x, eave - 0.08, z, width + 0.39, 0.26, depth + 0.22, iron);
  p.box(x, eave + 1.1, z, width - 2.8, 2.22, depth, tile);
  for (const s of sides) {
    p.box(x + s * (width / 2 - 0.42), eave + 1.05, z, 1.01, 3, depth + 0.22, tile, 0, 0, s * 0.536);
    p.box(edge + s * 0.01, eave - 3, z + s * (depth * 0.5 - 0.27), 0.16, 5.85, 0.38, lining);
  }
  p.box(x, eave + 2.17, z, width - 1.12, 0.19, depth + 0.21, iron);
  if (close) {
    for (let i = -3; i <= 3; i++) {
      p.box(
        edge - side * 0.417,
        eave + 1.054,
        z + (i * depth) / 8,
        1.051,
        3.04,
        0.049,
        0x533c41,
        0,
        0,
        side * 0.536,
      );
    }
    p.box(edge - side * 0.533, eave + 2.567, z, 0.186, 0.086, depth + 0.19, iron);
  }
  // Windows follow the canal. Copper dormers and chimney pots break the roofline.
  const count = close ? 4 : 3;
  for (let j = 0; j < count; j++) {
    const here = z + depth * ((j + 0.5) / count - 0.5);
    for (let row = 0; row < (close ? 3 : 2); row++) {
      const y = eave - 1.94 - row * 2.75;
      const color = random() < 0.26 ? 0xffb756 : glass;
      p.windowX(edge + side * 0.044, y, here, 1.68, 1.03, side, color);
      if (close) {
        p.box(edge + side * 0.12, y - 0.86, here, 0.31, 0.128, 1.36, lining);
        p.windowX(edge + side * 0.16, y + 0.22, here, 0.055, 1.09, side, iron);
        p.windowX(edge + side * 0.16, y, here, 1.68, 0.064, side, iron);
      }
    }
    if (j % 2 === 0 || close) {
      p.box(edge - side * 0.67, eave + 0.82, here, 1.5, 1.57, 1.17, lining);
      p.windowX(edge + side * 0.11, eave + 0.86, here, 1.18, 0.807, side, random() < 0.35 ? amber : glass);
      p.box(edge + side * 0.14, eave + 0.29, here, 0.246, 0.092, 1.014, iron);
      if (close) {
        p.box(edge + side * 0.156, eave + 0.866, here, 0.071, 1.117, 0.041, iron);
        p.box(edge + side * 0.153, eave + 0.965, here, 0.05, 0.041, 0.859, iron);
      }
      for (const s of sides)
        p.box(edge - side * 0.57, eave + 1.73, here + s * 0.318, 1.68, 0.16, 0.846, iron, s * 0.48);
    }
  }
  for (let j = 0; j < 3; j++) {
    const wx = x + (j - 1) * width * 0.265;
    for (let r = 0; r < 2; r++)
      p.windowZ(wx, eave - 1.91 - 2.7 * r, z + depth * 0.5 + 0.04, 1.08, 1.62, random() < 0.3 ? amber : iron);
  }
  const chimneyX = x + (random() - 0.5) * width * 0.55;
  const chimneyZ = z + depth * (random() - 0.5) * 0.72;
  p.box(chimneyX, eave + 2.76, chimneyZ, 0.84, 1.78, 1.27, 0x934e49);
  p.box(chimneyX, eave + 3.599, chimneyZ, 0.99, 0.175, 1.49, iron);
  p.box(chimneyX, eave + 3.431, chimneyZ, 0.921, 0.156, 1.392, lining);
  p.box(chimneyX, eave + 2.328, chimneyZ, 1.069, 0.196, 1.599, iron);
  for (const s of sides)
    p.column(chimneyX, eave + 3.97, chimneyZ + s * 0.34, 0.205, 0.265, 0.69, 0xa65a46, 7);
  if (close) {
    p.box(x, eave + 2.83, z - 1.67, 1.82, 1.18, 1.29, 0x78464e);
    p.box(x, eave + 3.48, z - 1.67, 2, 0.22, 1.41, copper);
    p.box(x, eave + 4.33, z - 1.67, 0.046, 2, 0.046, iron);
    p.box(x, eave + 5, z - 1.67, 1.31, 0.074, 0.067, iron);
  }
}

const copper = 0x348581;
function clockTower(p, x, y, z) {
  p.box(x, y * 0.5 - 6, z, 4.52, y + 12, 4.66, 0xb56750);
  for (const s of sides) {
    for (const a of sides) p.box(x + s * 2.132, y * 0.5 - 6, z + a * 2.262, 0.401, y + 12, 0.35, lining);
    p.box(x + s * 2.259, y - 2.52, z, 0.08, 3.51, 2.16, iron);
    for (let i = -1; i < 2; i++) p.box(x + s * 2.314, y - 2.56, z + i * 0.59, 0.13, 3.51, 0.12, lining);
  }
  p.box(x, y - 0.296, z, 5.06, 0.396, 5.07, lining);
  p.box(x, y + 2.1, z, 4.79, 4.7, 4.79, 0xd48760);
  p.box(x, y + 4.33, z, 5.23, 0.374, 5.23, lining);
  p.box(x, y + 4.65, z, 5.56, 0.36, 5.55, iron);
  p.column(x, y + 2.12, z + 2.426, 1.972, 1.972, 0.18, iron, 32, Math.PI / 2);
  p.column(x, y + 2.12, z + 2.542, 1.77, 1.77, 0.079, 0xffda94, 32, Math.PI / 2);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    p.box(
      x + Math.sin(a) * 1.46,
      y + 2.12 + Math.cos(a) * 1.46,
      z + 2.612,
      0.097,
      i % 3 ? 0.204 : 0.35,
      0.052,
      iron,
      0,
      0,
      -a,
    );
  }
  p.bar([x, y + 2.12, z + 2.65], [x - 0.65, y + 2.73, z + 2.65], 0.14, 0.13, iron);
  p.bar([x, y + 2.12, z + 2.65], [x + 0.985, y + 3.06, z + 2.65], 0.116, 0.118, iron);
  p.column(x, y + 5.67, z, 3.46, 1.82, 1.84, copper, 4, 0, Math.PI / 4);
  p.column(x, y + 7.33, z, 1.38, 1.29, 1.57, lens, 12);
  for (let i = 0; i < 8; i++)
    p.column(
      x + Math.sin((i * Math.PI) / 4) * 1.39,
      y + 7.33,
      z + Math.cos((i * Math.PI) / 4) * 1.39,
      0.1,
      0.1,
      1.72,
      iron,
      6,
    );
  p.column(x, y + 8.19, z, 1.72, 1.72, 0.21, brass, 12);
  p.oval(x, y + 8.67, z, 3.32, 2.31, 3.32, copper);
  p.column(x, y + 10.41, z, 0.692, 0.05, 2.51, copper, 8);
  p.oval(x, y + 11.94, z, 0.58, 0.58, 0.58, brass);
  p.column(x, y + 12.55, z, 0.055, 0.031, 1.34, iron, 8);
  p.box(x + 0.52, y + 12.83, z, 0.98, 0.44, 0.066, 0xea4b2e);
}

function basilica(p, x, z) {
  p.box(x, -1.2, z, 9.2, 14.4, 8.5, 0xbb6655);
  for (let i = -2; i <= 2; i++) {
    const a = x + 1.67 * i,
      b = z + 1.54 * i;
    p.box(a, 2.555, z + 4.28, 0.76, 4.47, 0.14, iron);
    p.box(x - 4.638, 2.555, b, 0.137, 4.47, 0.766, glass);
    p.column(a - 0.673, 1.7, z + 4.283, 0.132, 0.106, 8.3, lining, 7);
    p.column(x - 4.69, 1.7, b - 0.667, 0.132, 0.106, 8.3, lining, 7);
    p.oval(a, 4.826, z + 4.301, 0.782, 0.813, 0.143, iron);
    p.oval(x - 4.634, 4.826, b, 0.125, 0.813, 0.787, glass);
  }
  for (const y of [-0.08, 5.54]) p.box(x, y, z, 9.637, 0.354, 8.951, lining);
  p.column(x, 6.31, z, 5.13, 5.13, 0.731, lining, 16);
  p.column(x, 8.1, z, 4.39, 4.39, 3.23, 0xc77f5d, 16);
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const dx = Math.sin(angle),
      dz = Math.cos(angle);
    p.column(x + 4.52 * dx, 8.08, z + 4.52 * dz, 0.177, 0.139, 3.41, lining, 7);
    p.box(x + 4.399 * dx, 8.06, z + 4.399 * dz, 0.868, 2.19, 0.071, iron, 0, angle);
  }
  p.column(x, 9.72, z, 4.897, 4.91, 0.436, iron, 16);
  p.oval(x, 9.88, z, 9.75, 8.24, 9.75, copper);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const point = (k) => [
      x + Math.sin(a) * 4.915 * Math.cos(k),
      9.88 + Math.sin(k) * 4.19,
      z + Math.cos(a) * 4.915 * Math.cos(k),
    ];
    for (let k = 0; k < 5; k++) p.bar(point(k * 0.292), point((k + 1) * 0.292), 0.116, 0.14, brass);
  }
  p.column(x, 14.06, z, 1.108, 1.106, 0.373, lining, 12);
  p.column(x, 14.97, z, 0.815, 0.728, 1.58, amber, 8);
  p.column(x, 16.24, z, 1.21, 0.105, 1.27, copper, 8);
  p.oval(x, 17.01, z, 0.562, 0.566, 0.562, brass);
  p.column(x, 17.67, z, 0.049, 0.037, 1.27, iron, 6);
}

const brass = 0xee9e3e;
function bridge(p, z) {
  const mid = 14.7;
  p.box(mid, -4.49, z, 24, 0.668, 3.85, 0x935852);
  p.box(mid, -4.137, z, 24, 0.144, 4.21, lining);
  for (const side of sides) {
    const x0 = mid + 5.72 * side;
    p.column(mid + 11.42 * side, -7.55, z, 1.18, 0.755, 5.81, 0xb9684b, 8);
    p.column(mid + 11.42 * side, -3.64, z, 0.55, 0.55, 1.6, lining);
    const point = (a) => [x0 + 5.57 * Math.cos(a), -9.37 + 4.25 * Math.sin(a), z + 1.8];
    for (let i = 0; i < 12; i++) {
      const a = point((Math.PI * i) / 12),
        b = point((Math.PI * (i + 1)) / 12);
      p.bar(a, b, 0.49, 0.58, lining);
      p.bar(a, [a[0], -4.7, a[2]], 0.176, 0.21, iron);
    }
  }
  p.box(mid, -7.62, z, 0.99, 5.54, 4.32, 0xa56656);
  for (let i = 0; i < 29; i++) p.box(mid - 11.2 + i * 0.8, -3.686, z + 1.78, 0.08, 0.826, 0.08, iron);
  p.box(mid, -3.32, z + 1.78, 22.84, 0.119, 0.133, iron);
  // The last streetcar for the night.
  p.box(mid + 3, -3.08, z, 6.66, 2, 1.78, 0xbd4030);
  p.box(mid + 3, -2.049, z, 6.92, 0.264, 2.03, iron);
  for (let i = 0; i < 7; i++)
    p.box(mid + 0.39 + i * 0.857, -2.82, z + 0.91, 0.711, 0.933, 0.041, i % 2 ? amber : glass);
  p.box(mid + 3, -3.42, z + 0.934, 6.67, 0.16, 0.051, lining);
}

function festival(p, z) {
  const point = (i) => [-6.5 + 1.25 * i, 7.05 + 0.013 * (i - 14) ** 2, z + 0.13 * i];
  for (let i = 0; i < 28; i++) {
    const a = point(i);
    p.bar(a, point(i + 1), 0.029, 0.039, iron);
    const color = [0xf24d33, 0x382d54, 0xffc346, 0xffefe1][i % 4];
    p.column(a[0], a[1] - 0.444, a[2], 0.014, 0.426, 0.86, color, 3);
  }
}

function quarter(index, random, high, material) {
  const p = new Parts();
  p.box(-18, -10, 0, 27, 1, 42.08, 0x513949);
  p.box(37, -9.66, 0, 26, 2.31, 42.08, 0x60384a);
  p.box(24.69, -8.72, 0, 2.22, 0.55, 42.08, lining);
  for (let j = 0; j < 4; j++) {
    const z = 15.75 - 10.5 * j;
    house(p, random, -9.97, z, 8.5, 10.34, random() * 4 - 2.95, high);
    house(p, random, 30.24, z, 8.68, 10.34, random() * 7.16 - 4.2, false);
    for (const x of [-18.5, 38.98]) {
      const h = random() * 7.6 + 1.4;
      apartment(p, x, z, h, stone[Math.floor(random() * stone.length)], tiles[j], high && x < 0);
    }
    for (const x of [-30, 51]) {
      const h = random() * 8.8 + 2.3;
      p.box(x, h * 0.5 - 3, z, 11, h + 6, 11.45, 0x644453);
      p.box(x, h - 0.109, z, 11.24, 0.338, 11.61, 0xb9796e);
      for (let k = -1; k <= 1; k++)
        p.box(x + 5.505 * Math.sign(-x), h - 1.74, z + 2.8 * k, 0.121, 2.32, 1.093, iron);
      if (j % 2 === 0) {
        p.column(x, h + 2.26, z, 4.31, 0.62, 4.53, iron, 8);
        p.column(x, h + 5.76, z, 0.613, 0.056, 2.66, 0x322a3d, 7);
        p.oval(x, h + 7.133, z, 0.492, 0.538, 0.492, brass);
      } else {
        p.column(x, h + 1.53, z, 6.97, 2.077, 3.11, 0x403246, 4, 0, Math.PI / 4);
        p.box(x, h + 3.15, z, 3.32, 0.19, 3.32, lining);
      }
    }
    for (const dx of [-2.35, 2.35]) {
      const x = 24.89,
        h = 2.33 + random() * 2;
      p.column(x, -7.48, z + dx, 0.118, 0.078, 2.04, 0x653931, 6);
      p.oval(x, -7.35 + h / 2, z + dx, 1.12, h, 1.08, 0x264749);
    }
    if (j === index % 4) {
      const x = 15 + random() * 5;
      p.oval(x, -9.992, z, 2.14, 0.971, 5.31, iron);
      p.box(x, -9.57, z, 1.82, 0.37, 3.44, lining);
      p.column(x, -7.81, z, 0.051, 0.04, 3.94, iron, 6);
      p.box(x, -9.01, z - 0.55, 1.45, 0.66, 1.7, 0xb24c36);
    }
  }
  if (index % 3 === 1) clockTower(p, -12, 2, -6);
  if (index % 3 === 2) basilica(p, 29, 13);
  if (index % 3 === 1) bridge(p, 4);
  if (index % 2 === 1) festival(p, -14.51);
  return mapWalls(p.mesh(material, "Canal quarter"));
}

export function makeCity(scene, seed, high) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: masonry(seed) });
  beacon(material);
  const random = randomStream(seed + 506);
  const quarters = Array.from({ length: high ? 5 : 3 }, (_, i) => quarter(i, random, high, material));
  const tiles = [];
  for (let d = 0; d < 840; d += 42) {
    const mesh = quarters[tiles.length % quarters.length].clone();
    mesh.position.set(centre(d), 0, -d);
    mesh.rotation.y = heading(d);
    tiles.push(mesh);
    scene.add(mesh);
  }
  return (d) => {
    for (const mesh of tiles) {
      const ahead = -mesh.position.z - d;
      mesh.visible = ahead > -31 && ahead < (high ? 204 : 153);
    }
  };
}
