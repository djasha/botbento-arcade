import * as THREE from "three";
import { randomStream } from "./race.js";

// Bake the view of three folded ranges once. Each azimuth traces a real elevation
// profile from foreground to summit. Nearby ridges occlude the far faces and the
// local slope controls snow, light and shade. No additional draw call per ridge.
export function makeLandscape(low) {
  const width = low ? 1280 : 2304, height = low ? 166 : 280;
  const depth = low ? 54 : 88;
  const data = new Uint8Array(width * height * 4);
  const random = randomStream(54719);
  const noise = Float32Array.from({ length: 16384 }, () => random() - 0.5);
  function sample(x, y) {
    const a = Math.floor(x), b = Math.floor(y);
    const s = x - a, t = y - b;
    const ix = a & 127, nx = (a + 1) & 127, iy = (b & 127) * 128, ny = ((b + 1) & 127) * 128;
    return (noise[ix + iy] * (1 - s) + noise[nx + iy] * s) * (1 - t)
      + (noise[ix + ny] * (1 - s) + noise[nx + ny] * s) * t;
  }
  let previous = new Float32Array(width), row = new Float32Array(width);
  const filled = new Int32Array(width);
  const step = height / 0.345;
  const angles = Float32Array.from({ length: width }, (_, i) => 4 * (i / width - 0.5));
  const gold = angles.map(a => Math.exp(-((a + 0.248) ** 2) * 8.5));

  for (let k = 0; k < 3; k++) {
    const sunlit = [0.52, 0.41, 0.32][k];
    const radius = [0.086, 0.148, 0.20][k];
    const shift = [0.016, -0.044, 0.066][k];
    const mass = angles.map(a => {
      const valley = 1 - 0.96 * Math.exp(-((a + 0.25 + shift) ** 2) * 19);
      return radius * valley + 0.008 + 0.014 * k;
    });
    previous.fill(0);
    for (let j = 1; j <= depth; j++) {
      const v = j / depth, ridge = 1.04 * v + 0.08 * Math.sin(v * Math.PI);
      for (let i = 0; i < width; i++) {
        const a = angles[i];
        const warp = sample(a * 5.55, v * 2.8 + 9 * k) * 0.134;
        const x = a + (v - 1) * (k === 1 ? 0.103 : -0.124) + warp;
        const profile = sample(x * 6.2, k * 7.9 + v * 1.96) * 0.69 +
          sample(x * 15.5, k * 11.4 + v * 3.16) * 0.3 +
          sample(x * 35.7, k * 10.1 + v * 8.2) * 0.165 +
          sample(x * 92, k * 17 + v * 16.1) * 0.074 +
          sample(x * 241, k * 19 + v * 48) * 0.041;
        row[i] = Math.max(0, mass[i] * (ridge + profile * (0.33 + v * 0.72)));
      }

      for (let i = 0; i < width; i++) {
        const top = Math.min(height - 1, Math.floor(row[i] * step));
        if (top <= filled[i]) continue;
        const slope = (row[Math.min(i + 1, width - 1)] - row[Math.max(0, i - 1)]) * width / 8;
        const steep = (row[i] - previous[i]) * depth;
        const illumination = (slope * 0.88 + 0.18 - 0.62 * steep) /
          Math.sqrt(0.138 + slope * slope + steep * steep * 2.5);
        const lit = Math.min(1, Math.max(0, illumination * 0.98 + 0.12));
        const light = sunlit * (0.22 * illumination + 0.78 * lit);
        const snow = Math.min(1, Math.max(0, (row[i] - 0.161 + 0.013 * illumination -
          0.024 * Math.abs(steep) + sample(i * 0.17, v * 58) * 0.037) * 34));
        const mist = Math.min(0.92, 0.11 + k * 0.157 + 0.46 * Math.exp(-row[i] * 23) + gold[i] * 0.36);
        const shade = 68 + 38 * v + 96 * light;
        const red = shade + 42 * lit + 115 * snow;
        const green = shade + 11 + 8 * lit + 108 * snow;
        const blue = shade + 31 - 11 * lit + 90 * snow;
        const r = Math.min(255, red * (1 - mist) + (229 + 27 * gold[i]) * mist);
        const g = Math.min(255, green * (1 - mist) + (197 + 29 * gold[i]) * mist);
        const b = Math.min(255, blue * (1 - mist) + (182 + 19 * gold[i]) * mist);
        for (let y = filled[i]; y < top; y++) {
          const p = (y * width + i) * 4;
          data[p] = r;
          data[p + 1] = g;
          data[p + 2] = b;
          data[p + 3] = 255;
        }
        filled[i] = top;
      }
      const tmp = previous;
      previous = row;
      row = tmp;
    }
  }
  // Extend the RGB border one pixel so bilinear filtering does not produce a dark halo.
  for (let i = 0; i < width; i++) {
    const j = (filled[i] * width + i) * 4;
    for (let c = 0; c < 3; c++) data[j + c] = data[j + c - width * 4];
  }
  const map = new THREE.DataTexture(data, width, height);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
