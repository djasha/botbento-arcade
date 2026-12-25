import * as THREE from "three";
import { centre, randomStream, LANE } from "./course.js";
import { lens } from "./rain.js";
import { Parts } from "./geometry.js";

const slate = 0x243247,
  seam = 0x254451,
  mint = 0x89cbc2;
const gold = 0xffbf46,
  cream = 0xffedb3,
  vermilion = 0xcf4431;
const sides = [-1, 1];

function patina(seed) {
  const random = randomStream(seed);
  const n = 256;
  const pixels = new Uint8Array(4 * n * n);
  const grains = Array.from({ length: n }, () => random() * 28);
  // Scratches run along the standing seams. Layer patches of verdigris
  // with a few surviving traces of the original warm copper.
  const salt = Array.from({ length: n * n }, () => random());
  function field(x, y, cell) {
    const i = Math.floor(x / cell),
      j = Math.floor(y / cell);
    const fx = x / cell - i,
      fy = y / cell - j;
    const size = n / cell;
    const at = (a, b) => salt[(a % size) + (b % size) * n];
    return (
      (1 - fy) * (at(i, j) * (1 - fx) + at(i + 1, j) * fx) +
      fy * (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx)
    );
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const offset = 4 * (j * n + i);
      const weather = 0.56 * field(i, j, 32) + 0.28 * field(i, j, 8) + 0.16 * field(i, j, 4);
      const wear = Math.max(0, 0.37 - weather) * 172;
      const grain = Math.min(247, Math.floor(142 + weather * 79 + random() * 34 + grains[i]));
      pixels.set([Math.min(255, grain + wear), grain + 5, grain + 7 - wear, 255], offset);
    }
  const texture = new THREE.DataTexture(pixels, n, n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function roofMesh(start, end, last, random, material, high) {
  const center = (start + end) * 0.5;
  const length = end - start;
  const p = new Parts();
  const bands = Math.ceil(length / 3.7);
  const stride = length / bands;
  const shades = [0x428a86, 0x4a8586, 0x448389, 0x508d88, 0x437c84];
  const columns = high ? 12 : 8;
  const width = 8 / columns;
  for (let j = 0; j < bands; j++) {
    const z = length * 0.5 - stride * (j + 0.5);
    p.box(0, -5.64, z, 7.96, 11.15, stride + 0.012, 0xbb6251);
    for (let i = 0; i < columns; i++) {
      const x = (i + 0.5) * width - 4;
      p.deck(x, 0, z, width + 0.001, stride + 0.002, shades[Math.floor(random() * shades.length)]);
      p.deck(x - width * 0.5, 0.023, z, 0.047, stride + 0.005, seam);
      if (high) p.deck(x - width * 0.5 + 0.019, 0.035, z, 0.021, stride + 0.003, mint);
    }
    p.deck(0, 0.012, z - stride * 0.5, 7.998, 0.051, 0x30545f);
    for (const side of sides) {
      p.box(side * 4.027, 0.041, z, 0.27, 0.146, stride + 0.014, slate);
      p.box(side * 4.027, 0.111, z, 0.249, 0.04, stride + 0.015, 0xb57443);
      p.box(side * 3.764, 0.016, z, 0.057, 0.019, stride * 0.66, cream);
      p.box(side * 4.049, -0.61, z, 0.277, 0.29, stride + 0.011, 0xffbc73);
      p.box(side * 3.966, -1.07, z, 0.16, 0.08, stride + 0.003, slate);
      if (j % 3 === 0) {
        const height = j % 6 === 0 ? 1.65 : 0.61;
        p.box(side * 3.99, height / 2, z, 0.092, height, 0.092, slate);
        p.box(side * 3.99, 0.183, z, 0.275, 0.245, 0.275, slate);
        p.box(side * 3.99, height - 0.008, z, 0.291, 0.088, 0.29, slate);
        p.box(side * 3.99, height + 0.128, z, 0.219, 0.372, 0.22, lens);
        for (const dx of sides) {
          for (const dz of sides)
            p.box(side * 3.99 + 0.109 * dx, height + 0.138, z + 0.105 * dz, 0.025, 0.349, 0.025, slate);
        }
        p.box(side * 3.99, height + 0.185, z, 0.236, 0.025, 0.235, slate);
        p.box(side * 3.99, height + 0.333, z, 0.331, 0.081, 0.33, slate);
        p.column(side * 3.99, height + 0.473, z, 0.221, 0.021, 0.219, slate, 4, 0, Math.PI / 4);
      }
    }
  }

  for (const side of sides) {
    const z = (side * length) / 2;
    p.box(0, -0.23, z, 8.32, 0.417, 0.174, slate);
    p.box(0, -0.461, z, 8.22, 0.125, 0.21, gold);
    for (let i = -2; i <= 2; i++) {
      p.box(i * 1.55, -2.91, z, 1.02, 2.72, 0.114, 0x343248);
      p.box(i * 1.55, -2.83, z, 0.075, 2.88, 0.124, lining);
    }
  }
  const lip = -length / 2;
  if (!last) {
    for (const lane of [-1, 0, 1]) {
      for (const offset of [3.17, 4.15])
        for (const side of sides) {
          p.box(lane * LANE + side * 0.352, 0.046, lip + offset, 0.892, 0.027, 0.168, gold, 0, -side * 0.56);
        }
    }
    for (let i = 0; i < 22; i++) {
      p.box((i - 10.5) * 0.36, 0.049, lip + 0.15, 0.36, 0.048, 0.336, i % 2 ? gold : slate);
    }
  } else {
    // Copper mail arch at the station.
    for (const side of sides) {
      p.box(side * 3.25, 2.52, lip + 4, 0.48, 5.05, 0.596, slate);
      p.oval(side * 3.25, 5.31, lip + 4, 0.56, 0.56, 0.56, gold);
      p.box(side * 3.26, 0.86, lip + 4, 0.76, 1.68, 0.79, lining);
    }
    p.box(0, 4.43, lip + 4, 6.76, 0.926, 0.474, vermilion);
    p.box(0, 0.046, lip + 4, 7.87, 0.03, 0.31, cream);
    for (let i = -4; i <= 4; i++)
      p.box(i * 0.72, 4.41, lip + 4.25, 0.322, 0.322, 0.05, cream, 0, 0, Math.PI / 4);
  }

  const mesh = p.mesh(material, "Standing seam roof");
  const geometry = mesh.geometry;
  const positions = geometry.attributes.position;
  const uv = new Float32Array(positions.count * 2);
  // Bend the strips together. Their transverse edges meet at the same
  // centreline even where the street turns between adjacent roofs.
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      d = center - positions.getZ(i);
    positions.setX(i, x + centre(d) - centre(center));
    uv[i * 2] = x * 0.264;
    uv[i * 2 + 1] = d * 0.143;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.computeBoundingSphere();
  mesh.position.set(centre(center), 0, -center);
  mesh.receiveShadow = high;
  return mesh;
}

const lining = 0xebba86;
function obstacle(h, material) {
  const p = new Parts();
  if (h.kind === "chimney") {
    for (const lane of h.lanes) {
      const x = lane * LANE;
      p.box(x, 0.565, 0, 1.37, 1.13, 0.94, 0xa54232);
      p.box(x, 0.139, 0, 1.59, 0.235, 1.14, slate);
      p.box(x, 1.09, 0, 1.51, 0.209, 1.076, slate);
      p.box(x, 0.95, 0, 1.45, 0.119, 1.021, gold);
      for (const side of sides) {
        p.box(x + side * 0.221, 0.62, 0.48, 0.567, 0.122, 0.041, cream, 0, 0, -side * 0.676);
        p.box(x + side * 0.464, 0.041, 1.46, 0.294, 0.024, 1.86, gold, 0, -side * 0.266);
      }
    }
  } else {
    for (const side of sides) {
      p.box(side * 3.6, 1.62, 0, 0.146, 3.24, 0.165, slate);
      p.oval(side * 3.6, 3.32, 0, 0.232, 0.232, 0.232, gold);
    }
    p.box(0, 2.12, 0, 7.34, 1.706, 0.138, vermilion);
    p.box(0, 2.977, 0, 7.65, 0.136, 0.227, slate);
    p.box(0, 1.263, 0, 7.65, 0.129, 0.227, gold);
    for (let i = -5; i <= 5; i++) p.box(i * 0.661, 2.142, 0, 0.334, 1.58, 0.159, cream);
    for (const lane of [-1, 0, 1]) {
      p.box(LANE * lane, 2.12, 0.141, 1.21, 1.172, 0.12, slate);
      for (const side of sides)
        for (const offset of [2.36, 1.99]) {
          p.box(LANE * lane + side * 0.19, offset, 0.236, 0.531, 0.124, 0.06, gold, 0, 0, side * 0.675);
        }
    }
  }
  const mesh = p.mesh(material, h.kind);
  mesh.position.set(centre(h.at), 0, -h.at);
  mesh.castShadow = true;
  return mesh;
}

export function makeTrack(scene, route, seed, high) {
  const random = randomStream(seed + 972);
  const map = patina(seed + 25);
  const roof = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    metalness: 0.075,
    map,
  });
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .61 });
  const roofs = route.roofs.map(({ start, end }, i) =>
    roofMesh(start, end, i === route.roofs.length - 1, random, roof, high),
  );
  const obstacles = route.hazards.filter((h) => h.kind !== "gap").map((h) => obstacle(h, trim));
  scene.add(...roofs, ...obstacles);
  return {
    roofs, roof, trim,
    draw(d) {
      for (const mesh of roofs) {
        const ahead = -mesh.position.z - d;
        mesh.visible = ahead > -45 && ahead < (high ? 206 : 149);
      }
      // Take awnings out of the camera path once the runner is underneath.
      for (const mesh of obstacles) {
        const ahead = -mesh.position.z - d;
        mesh.visible = ahead > -0.61 && ahead < (high ? 168 : 117);
      }
    },
  };
}
