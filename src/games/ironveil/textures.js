// Procedural PBR CanvasTexture maps (normal, roughness, micro-albedo) and a
// dark cinematic PMREM reflection environment for Ironveil Duel in the browser.
// Safe to import in Node (returns null maps when document/canvas is unavailable
// so GLTFExporter exports pure geometry + PBR scalars with zero external textures).
import * as THREE from "three";

function makeCanvas(size) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

// Convert a scalar heightfield [0..1] into a tangent-space RGB normal CanvasTexture.
function heightToNormal(height, size, strength = 2.4, repeatX = 1, repeatY = 1) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      d[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function heightToRoughness(height, size, lo = 0.25, hi = 0.78, repeatX = 1, repeatY = 1) {
  const c = makeCanvas(size);
  if (!c) return null;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const v = Math.round((lo + (hi - lo) * height[i]) * 255);
    const o = i * 4;
    d[o] = d[o + 1] = d[o + 2] = v;
    d[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

// Deterministic fast value noise for organic grain, metal scratches, and stone cracks.
function hash2(x, y, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, y, period, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, period, seed) {
  return (
    smoothNoise(x, y, period, seed) * 0.55 +
    smoothNoise(x * 2, y * 2, period * 2, seed + 7) * 0.30 +
    smoothNoise(x * 4, y * 4, period * 4, seed + 19) * 0.15
  );
}

// Create cached procedural PBR map sets for Mortal Kombat fighters & stone stages.
let cachedMaps = null;
export function getCombatMaps() {
  if (cachedMaps) return cachedMaps;
  if (typeof document === "undefined") {
    return { quilted: null, steel: null, cloth: null, stone: null };
  }
  const S = 128;

  // 1. Quilted MK ninja leather vest (diamond stitching + pebbled leather grain).
  const qH = new Float32Array(S * S);
  const qR = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * 6, v = (y / S) * 6;
      const d1 = Math.abs(((u + v) % 1 + 1) % 1 - 0.5) * 2;
      const d2 = Math.abs(((u - v) % 1 + 1) % 1 - 0.5) * 2;
      const seam = Math.min(d1, d2);
      const puff = Math.pow(Math.min(1, seam * 3.2), 0.55);
      const grain = fbm(x / 8, y / 8, 16, 11);
      qH[y * S + x] = puff * 0.78 + grain * 0.22;
      qR[y * S + x] = 0.25 + (1 - puff) * 0.55 + grain * 0.2;
    }
  }

  // 2. Forged battle-scarred steel (brushed micro-streaks + hammer dimples).
  const sH = new Float32Array(S * S);
  const sR = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const streak = smoothNoise(x / 16, y / 2.2, 64, 41);
      const dent = fbm(x / 12, y / 12, 16, 83);
      sH[y * S + x] = streak * 0.45 + dent * 0.55;
      sR[y * S + x] = 0.15 + dent * 0.65 + (1 - streak) * 0.2;
    }
  }

  // 3. Heavy woven dark shinobi cloth (diagonal twill weave + subtle creases).
  const cH = new Float32Array(S * S);
  const cR = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const twill = ((x + y) & 3) < 2 ? 0.68 : 0.34;
      const fold = fbm(x / 16, y / 16, 8, 107);
      cH[y * S + x] = twill * 0.45 + fold * 0.55;
      cR[y * S + x] = 0.65 + fold * 0.3;
    }
  }

  // 4. Chiseled dark temple masonry (ashlar stone blocks + chipped mortar).
  const mH = new Float32Array(S * S);
  const mR = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const row = Math.floor((y / S) * 4);
      const off = (row % 2) * 0.5;
      const bx = (((x / S) * 2 + off) % 1);
      const by = ((y / S) * 4) % 1;
      const edge = Math.min(Math.min(bx, 1 - bx) * 2, Math.min(by, 1 - by));
      const bevel = Math.min(1, edge * 14);
      const rock = fbm(x / 8, y / 8, 16, 211);
      mH[y * S + x] = bevel * (0.65 + rock * 0.35);
      mR[y * S + x] = 0.38 + (1 - bevel) * 0.45 + rock * 0.35;
    }
  }

  cachedMaps = {
    quilted: {
      normalMap: heightToNormal(qH, S, 3.0, 2, 2),
      roughnessMap: heightToRoughness(qR, S, 0.32, 0.82, 2, 2),
    },
    steel: {
      normalMap: heightToNormal(sH, S, 2.2, 2, 2),
      roughnessMap: heightToRoughness(sR, S, 0.16, 0.46, 2, 2),
    },
    cloth: {
      normalMap: heightToNormal(cH, S, 1.6, 3, 3),
      roughnessMap: heightToRoughness(cR, S, 0.68, 0.94, 3, 3),
    },
    stone: {
      normalMap: heightToNormal(mH, S, 3.4, 4, 2),
      roughnessMap: heightToRoughness(mR, S, 0.48, 0.90, 4, 2),
    },
  };
  return cachedMaps;
}

// Build a high-contrast dark fighting-arena reflection environment using a
// procedural equirectangular canvas so metallic steel/gold armor gleams with
// fiery rim highlights instead of reflecting flat black.
export function buildArenaEnvMap(stage) {
  const c = makeCanvas(256);
  if (!c) return null;
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");

  // Sky-to-ground moody gradient.
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, stage.skyTop);
  grad.addColorStop(0.38, stage.skyMid);
  grad.addColorStop(0.54, stage.skyBot);
  grad.addColorStop(0.62, "#1c1518");
  grad.addColorStop(1.0, "#09070a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Sharp overhead key specular strip + warm/cool dual fighting rim lights.
  const drawSpot = (cx, cy, r, color, alpha) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  drawSpot(128, 36, 42, stage.sun, 0.95);
  drawSpot(46, 56, 36, stage.rim, 0.85);
  drawSpot(210, 56, 36, stage.fill, 0.78);
  drawSpot(128, 108, 48, stage.glow, 0.55);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
