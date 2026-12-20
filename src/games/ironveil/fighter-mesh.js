// Sculpted Mortal Kombat–style 3D martial-arts fighter mesh builder.
// Uses smooth multi-ring anatomical lofts (heroic 8-head physique, sculpted
// pectorals/abs/deltoids/biceps/quads/calves), form-fitting contoured 3D armor
// & V-harnesses (zero floating flat boards!), curved cloth drapes, 5-knuckle
// combat fists, armored shin greaves, sculpted respirator half-masks & hoods,
// and signature melee weapons. Pure MeshStandardMaterial for clean GLB export.
import * as THREE from "three";
import { getCombatMaps } from "./textures.js";

const TAU = Math.PI * 2;

function ensureUnitNormals(geo) {
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    const len = Math.hypot(x, y, z);
    if (!Number.isFinite(len) || len < 1e-5) n.setXYZ(i, 0, 1, 0);
    else if (Math.abs(len - 1) > 1e-4) n.setXYZ(i, x / len, y / len, z / len);
  }
  return geo;
}

// Smooth closed lofted anatomical mesh with outward winding & vertex-color AO.
function buildLoft(rings, segs = 16, baseColor = 0xffffff) {
  const cols = segs;
  const rows = rings.length;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const col = new THREE.Color(baseColor);

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const v = r / Math.max(1, rows - 1);
    const ox = ring.ox || 0;
    const oz = ring.oz || 0;
    const ao = ring.ao ?? 1;
    for (let s = 0; s <= cols; s++) {
      const u = s / cols;
      const a = u * TAU;
      let ca = Math.cos(a);
      let sa = Math.sin(a);
      let rx = ring.rx;
      let rz = ring.rz;
      if (ring.chest && sa > 0) {
        const pec = Math.sin(Math.min(1, Math.abs(ca)) * Math.PI) * sa * ring.chest;
        const sternum = Math.exp(-ca * ca * 24) * sa * ring.chest * 0.52;
        rz += pec - sternum;
      }
      if (ring.abs && sa > 0) {
        const ab = Math.sin(Math.min(1, Math.abs(ca) * 1.4) * Math.PI) * sa * ring.abs;
        const linea = Math.exp(-ca * ca * 32) * sa * ring.abs * 0.45;
        rz += ab - linea;
      }
      if (ring.back && sa < 0) {
        const spine = Math.exp(-ca * ca * 26) * (-sa) * ring.back * 0.45;
        rz -= spine;
      }
      if (ring.square) {
        const p = 1 / (1 + ring.square * 0.45);
        ca = Math.sign(ca) * Math.pow(Math.abs(ca), p);
        sa = Math.sign(sa) * Math.pow(Math.abs(sa), p);
      }
      positions.push(ox + ca * rx, ring.y, oz + sa * rz);
      uvs.push(u, v);
      const shade = Math.max(0.60, Math.min(1.0, ao * (0.93 + sa * 0.07)));
      colors.push(col.r * shade, col.g * shade, col.b * shade);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < cols; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }

  const capRing = (ringIdx, flip) => {
    const ring = rings[ringIdx];
    if (ring.rx <= 0.002 && ring.rz <= 0.002) return;
    const centerIdx = positions.length / 3;
    positions.push(ring.ox || 0, ring.y, ring.oz || 0);
    uvs.push(0.5, ringIdx === 0 ? 0 : 1);
    const sh = Math.max(0.55, Math.min(1, (ring.ao ?? 1) * 0.88));
    colors.push(col.r * sh, col.g * sh, col.b * sh);
    const base = ringIdx * stride;
    for (let s = 0; s < cols; s++) {
      if (flip) indices.push(centerIdx, base + s + 1, base + s);
      else indices.push(centerIdx, base + s, base + s + 1);
    }
  };
  capRing(0, false);
  capRing(rows - 1, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return ensureUnitNormals(geo);
}

// Build a curved ribbon/panel lofted along a 3D spine for form-fitting shoulder
// straps, curved MK armor collars, draped loincloths, and curved war-horns.
function buildCurvedStrip(sections) {
  const rows = sections.length;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  for (let r = 0; r < rows; r++) {
    const s = sections[r];
    const prev = sections[Math.max(0, r - 1)];
    const next = sections[Math.min(rows - 1, r + 1)];
    const dir = new THREE.Vector3(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();
    const rawN = new THREE.Vector3(s.nx ?? 0, s.ny ?? 0, s.nz ?? 1);
    const nor = rawN.addScaledVector(dir, -rawN.dot(dir));
    if (nor.lengthSq() < 1e-5) nor.set(0, 0, 1);
    nor.normalize();
    const bin = new THREE.Vector3().crossVectors(dir, nor).normalize();
    const v = r / Math.max(1, rows - 1);
    const hw = s.w * 0.5;
    const ht = (s.t ?? 0.012) * 0.5;
    const ao = s.ao ?? 1;
    const pts = [
      [s.x + bin.x * hw + nor.x * ht, s.y + bin.y * hw + nor.y * ht, s.z + bin.z * hw + nor.z * ht, 0, ao],
      [s.x - bin.x * hw + nor.x * ht, s.y - bin.y * hw + nor.y * ht, s.z - bin.z * hw + nor.z * ht, 1, ao],
      [s.x - bin.x * hw - nor.x * ht, s.y - bin.y * hw - nor.y * ht, s.z - bin.z * hw - nor.z * ht, 1, ao * 0.86],
      [s.x + bin.x * hw - nor.x * ht, s.y + bin.y * hw - nor.y * ht, s.z + bin.z * hw - nor.z * ht, 0, ao * 0.86],
    ];
    for (let k = 0; k < 4; k++) {
      positions.push(pts[k][0], pts[k][1], pts[k][2]);
      uvs.push(pts[k][3], v);
      const sh = Math.max(0.58, Math.min(1, pts[k][4]));
      colors.push(sh, sh, sh);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    const o0 = r * 4, o1 = (r + 1) * 4;
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      indices.push(o0 + k, o1 + k, o1 + kn, o0 + k, o1 + kn, o0 + kn);
    }
  }
  indices.push(0, 1, 2, 0, 2, 3);
  const last = (rows - 1) * 4;
  indices.push(last, last + 2, last + 1, last, last + 3, last + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return ensureUnitNormals(geo);
}

// Build a smooth curved 3D horn or weapon blade along center-spine + radius.
function buildCurvedTube(points, segs = 10) {
  // points: [{ x, y, z, r, ao=1 }]
  const rows = points.length;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  for (let i = 0; i < rows; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(rows - 1, i + 1)];
    const dir = new THREE.Vector3(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();
    const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const bin = new THREE.Vector3().crossVectors(dir, up).normalize();
    const nor = new THREE.Vector3().crossVectors(bin, dir).normalize();
    const v = i / Math.max(1, rows - 1);
    const ao = p.ao ?? 1;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = p.x + (bin.x * ca + nor.x * sa) * p.r;
      const py = p.y + (bin.y * ca + nor.y * sa) * p.r;
      const pz = p.z + (bin.z * ca + nor.z * sa) * p.r;
      positions.push(px, py, pz);
      uvs.push(s / segs, v);
      const sh = Math.max(0.6, Math.min(1, ao));
      colors.push(sh, sh, sh);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * stride + s, b = a + 1, c = (r + 1) * stride + s, d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return ensureUnitNormals(geo);
}

// Build a beveled sculpted armor plate or blade from 2D XY points.
function buildPlate(points, depth = 0.02, bevel = 0.005) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  return ensureUnitNormals(geo);
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addPivot(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function makeMat(color, metalness, roughness, opts = {}) {
  const { emissive = 0x000000, emissiveIntensity = 0, vertexColors = false, maps = null, normalScale = 0.7, side = THREE.FrontSide } = opts;
  const mat = new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
    vertexColors,
    side,
  });
  if (maps?.normalMap) {
    mat.normalMap = maps.normalMap;
    mat.normalScale = new THREE.Vector2(normalScale, normalScale);
  }
  if (maps?.roughnessMap) mat.roughnessMap = maps.roughnessMap;
  return mat;
}

// Build a contoured MK shoulder-to-waist harness strap that hugs the 3D chest & back seamlessly.
function buildOverShoulderStrap(side, bulk, mat, width = 0.095) {
  const s = side;
  const b = bulk;
  // Wraps smoothly from front-center waist -> over pec -> over shoulder -> down back to rear waist.
  const pts = [
    { x: s * 0.036 * b, y: 0.01, z: 0.132 * b, w: width * 0.72, t: 0.018, nx: 0, ny: 0, nz: 1, ao: 0.84 },
    { x: s * 0.068 * b, y: 0.12, z: 0.148 * b, w: width * 0.85, t: 0.020, nx: s * 0.15, ny: 0, nz: 1, ao: 0.92 },
    { x: s * 0.125 * b, y: 0.25, z: 0.184 * b, w: width * 1.05, t: 0.022, nx: s * 0.28, ny: 0.1, nz: 1, ao: 0.98 },
    { x: s * 0.165 * b, y: 0.37, z: 0.175 * b, w: width * 1.15, t: 0.022, nx: s * 0.35, ny: 0.35, nz: 0.88, ao: 1.0 },
    { x: s * 0.165 * b, y: 0.455, z: 0.04 * b, w: width * 1.18, t: 0.024, nx: s * 0.3, ny: 1, nz: 0.1, ao: 1.0 },
    { x: s * 0.155 * b, y: 0.43, z: -0.115 * b, w: width * 1.12, t: 0.022, nx: s * 0.28, ny: 0.45, nz: -0.85, ao: 0.96 },
    { x: s * 0.115 * b, y: 0.28, z: -0.165 * b, w: width * 1.02, t: 0.020, nx: s * 0.22, ny: 0, nz: -1, ao: 0.94 },
    { x: s * 0.062 * b, y: 0.12, z: -0.138 * b, w: width * 0.84, t: 0.018, nx: s * 0.12, ny: 0, nz: -1, ao: 0.88 },
    { x: s * 0.035 * b, y: 0.01, z: -0.126 * b, w: width * 0.72, t: 0.018, nx: 0, ny: 0, nz: -1, ao: 0.82 },
  ];
  return new THREE.Mesh(buildCurvedStrip(pts), mat);
}

// Sculpted closed fist with palm, armored knuckle guard, elemental strip, and curled thumb.
function buildFist(leatherMat, steelMat, glowMat, side, scale = 1) {
  const g = new THREE.Group();
  const palm = buildLoft([
    { y: 0.0, rx: 0.036 * scale, rz: 0.028 * scale, ao: 0.86 },
    { y: -0.045 * scale, rx: 0.047 * scale, rz: 0.036 * scale, square: 0.45, ao: 1 },
    { y: -0.095 * scale, rx: 0.043 * scale, rz: 0.042 * scale, oz: 0.008 * scale, square: 0.55, ao: 0.94 },
    { y: -0.115 * scale, rx: 0.028 * scale, rz: 0.026 * scale, oz: 0.006 * scale, ao: 0.80 },
  ], 10);
  addMesh(g, palm, leatherMat);
  addMesh(g, new THREE.BoxGeometry(0.086 * scale, 0.032 * scale, 0.022 * scale), steelMat, 0, -0.068 * scale, 0.035 * scale);
  addMesh(g, new THREE.BoxGeometry(0.072 * scale, 0.010 * scale, 0.011 * scale), glowMat, 0, -0.068 * scale, 0.046 * scale);
  addMesh(g, new THREE.CapsuleGeometry(0.015 * scale, 0.040 * scale, 4, 8), leatherMat, -side * 0.040 * scale, -0.055 * scale, 0.026 * scale, 0.55, 0, side * 0.6);
  return g;
}

// Sculpted Mortal Kombat combat boot seated flush at y = -0.125.
function buildBoot(leatherMat, steelMat, trimMat, scale = 1) {
  const g = new THREE.Group();
  const ankle = buildLoft([
    { y: 0.02, rx: 0.054 * scale, rz: 0.060 * scale, ao: 0.88 },
    { y: -0.04, rx: 0.056 * scale, rz: 0.072 * scale, oz: 0.016 * scale, ao: 0.95 },
    { y: -0.095, rx: 0.062 * scale, rz: 0.115 * scale, oz: 0.056 * scale, square: 0.5, ao: 1.0 },
    { y: -0.115, rx: 0.058 * scale, rz: 0.124 * scale, oz: 0.062 * scale, square: 0.65, ao: 0.76 },
  ], 12);
  addMesh(g, ankle, leatherMat);
  addMesh(g, new THREE.BoxGeometry(0.112 * scale, 0.024, 0.252 * scale), steelMat, 0, -0.113, 0.058 * scale);
  addMesh(g, new THREE.SphereGeometry(0.054 * scale, 10, 8, 0, TAU, 0, Math.PI * 0.55), steelMat, 0, -0.096, 0.130 * scale, 0.2, 0, 0);
  addMesh(g, new THREE.BoxGeometry(0.108 * scale, 0.020, 0.030 * scale), trimMat, 0, -0.015, 0.062 * scale);
  return g;
}

// Kaelen's twin crossed serrated back katanas.
function buildKatana(steelMat, trimMat, wrapMat, glowMat, length = 0.84) {
  const g = new THREE.Group();
  const blade = buildPlate([
    [-0.015, 0], [0.015, 0], [0.013, length * 0.72], [0.004, length], [-0.011, length * 0.86], [-0.014, length * 0.4],
  ], 0.007, 0.002);
  addMesh(g, blade, steelMat, 0, 0.12, 0);
  addMesh(g, new THREE.BoxGeometry(0.005, length * 0.74, 0.010), glowMat, 0.011, 0.12 + length * 0.42, 0);
  addMesh(g, new THREE.CylinderGeometry(0.046, 0.046, 0.014, 8), trimMat, 0, 0.115, 0);
  addMesh(g, new THREE.CylinderGeometry(0.017, 0.020, 0.24, 8), wrapMat, 0, -0.01, 0);
  addMesh(g, new THREE.SphereGeometry(0.024, 8, 6), trimMat, 0, -0.135, 0);
  return g;
}

// Tariq's massive rune-inlaid obsidian war-hammer strapped to back.
function buildWarHammer(steelMat, trimMat, wrapMat, glowMat) {
  const g = new THREE.Group();
  addMesh(g, new THREE.CylinderGeometry(0.022, 0.026, 0.98, 10), wrapMat, 0, 0.22, 0);
  addMesh(g, new THREE.CylinderGeometry(0.032, 0.032, 0.075, 8), trimMat, 0, -0.26, 0);
  addMesh(g, new THREE.CylinderGeometry(0.105, 0.105, 0.30, 8), steelMat, 0, 0.68, 0, 0, 0, Math.PI / 2);
  addMesh(g, new THREE.CylinderGeometry(0.118, 0.118, 0.048, 8), trimMat, 0, 0.68, 0, 0, 0, Math.PI / 2);
  addMesh(g, new THREE.BoxGeometry(0.32, 0.038, 0.215), glowMat, 0, 0.68, 0);
  addMesh(g, new THREE.ConeGeometry(0.046, 0.15, 6), trimMat, 0, 0.81, 0);
  return g;
}

// Vesper's dual curved shadow-sickles — blade & glowing rune edge aligned in the EXACT same XY plane!
function buildShadowSickle(steelMat, wrapMat, glowMat) {
  const g = new THREE.Group();
  addMesh(g, new THREE.CylinderGeometry(0.015, 0.018, 0.24, 8), wrapMat, 0, 0, 0);
  addMesh(g, new THREE.CylinderGeometry(0.026, 0.026, 0.022, 8), steelMat, 0, 0.11, 0);
  // Curved metallic crescent blade in the YZ plane extending cleanly forward (+Z) from top of hilt (+Y).
  const blade = buildPlate([
    [0.0, 0.0], [0.036, 0.03], [0.09, 0.16], [0.22, 0.24], [0.28, 0.17],
    [0.18, 0.18], [0.08, 0.10], [0.012, -0.01],
  ], 0.008, 0.002);
  addMesh(g, blade, steelMat, 0, 0.11, 0, 0, -Math.PI / 2, 0);
  // Thin glowing inner cutting edge hugging the exact same curve!
  const glowEdge = buildPlate([
    [0.04, 0.05], [0.095, 0.155], [0.215, 0.228], [0.268, 0.175],
    [0.205, 0.205], [0.09, 0.132], [0.035, 0.035],
  ], 0.011, 0.001);
  addMesh(g, glowEdge, glowMat, 0, 0.11, 0, 0, -Math.PI / 2, 0);
  return g;
}

// Build a full Mortal Kombat–style sculpted fighter rig.
export function buildMortalFighterRig(profile, accentOverride, { useBrowserMaps = true } = {}) {
  const maps = useBrowserMaps ? getCombatMaps() : { quilted: null, steel: null, cloth: null, stone: null };
  const accentHex = accentOverride || profile.accent;
  const isBrute = profile.headgear === "helm";
  const isKunoichi = profile.headgear === "hood";
  const isWraith = profile.headgear === "mask";
  const isShinobi = profile.headgear === "ronin";
  const scale = isBrute ? 1.09 : isKunoichi ? 0.97 : isWraith ? 0.98 : 1.03;
  const bulk = isBrute ? 1.22 : isKunoichi ? 0.84 : isWraith ? 0.89 : 1.02;
  const bareArms = isBrute || isShinobi || isKunoichi;
  const bareChest = isBrute;

  // Gritty Mortal Kombat PBR palette: brushed gunmetal steel (never chrome mirror),
  // warm visible human skin with subtle bounce, quilted leather, deep twill cloth.
  const cloth = makeMat(profile.cloth, 0.06, 0.80, { vertexColors: true, maps: maps.cloth, normalScale: 0.65 });
  const leather = makeMat(new THREE.Color(profile.cloth).multiplyScalar(0.68), 0.14, 0.56, { vertexColors: true, maps: maps.quilted, normalScale: 0.85 });
  const tabard = makeMat(accentHex, 0.12, 0.58, { emissive: accentHex, emissiveIntensity: 0.10, vertexColors: true, maps: maps.quilted, normalScale: 0.95, side: THREE.DoubleSide });
  const steel = makeMat(profile.armor, 0.74, 0.36, { maps: maps.steel, normalScale: 0.55 });
  const darkSteel = makeMat(new THREE.Color(profile.armor).multiplyScalar(0.54), 0.72, 0.40, { maps: maps.steel, normalScale: 0.60 });
  const trim = makeMat(profile.trim, 0.82, 0.28, { emissive: profile.trim, emissiveIntensity: 0.12, maps: maps.steel, normalScale: 0.40 });
  const glow = makeMat(accentHex, 0.12, 0.20, { emissive: accentHex, emissiveIntensity: 1.75 });
  const skinCol = new THREE.Color(profile.skin);
  const skin = makeMat(skinCol, 0.03, 0.56, { vertexColors: true, emissive: skinCol, emissiveIntensity: 0.08 });
  const hairMat = makeMat(0x14131a, 0.08, 0.72, { vertexColors: true });
  const eyeMat = makeMat(0xfffbe6, 0, 0.08, { emissive: isShinobi ? 0xffe066 : accentHex, emissiveIntensity: 2.4 });
  const socketMat = makeMat(0x0b0a10, 0.04, 0.92);

  const root = new THREE.Group();
  root.name = profile.name;
  root.scale.setScalar(scale);

  // Pelvis, Warrior Belt & Curved Draped Split MK Loincloths (hips at y = 0.96).
  const hips = addPivot(root, 0, 0.96, 0);
  const pelvisGeo = buildLoft([
    { y: -0.10, rx: 0.144 * bulk, rz: 0.114 * bulk, ao: 0.76 },
    { y: -0.02, rx: 0.168 * bulk, rz: 0.128 * bulk, ao: 0.90 },
    { y: 0.07, rx: 0.158 * bulk, rz: 0.120 * bulk, ao: 0.98 },
  ], 16);
  addMesh(hips, pelvisGeo, leather);

  const beltGeo = buildLoft([
    { y: 0.015, rx: 0.172 * bulk, rz: 0.135 * bulk, square: 0.30, ao: 0.86 },
    { y: 0.065, rx: 0.168 * bulk, rz: 0.132 * bulk, square: 0.30, ao: 1.0 },
    { y: 0.105, rx: 0.164 * bulk, rz: 0.128 * bulk, square: 0.30, ao: 0.94 },
  ], 16);
  addMesh(hips, beltGeo, darkSteel);
  const buckle = buildPlate([
    [-0.056, -0.044], [0.056, -0.044], [0.068, 0], [0.046, 0.048], [-0.046, 0.048], [-0.068, 0],
  ], 0.022, 0.006);
  addMesh(hips, buckle, trim, 0, 0.06, 0.134 * bulk);
  addMesh(hips, new THREE.OctahedronGeometry(0.022, 0), glow, 0, 0.06, 0.150 * bulk);

  // Curved draped front & back MK battle loincloths (smoothly follows hip curve, never stiff!).
  const loinFront = addPivot(hips, 0, 0.01, 0.124 * bulk);
  const frontDrape = buildCurvedStrip([
    { x: 0, y: 0.0, z: 0.0, w: 0.165, t: 0.014, nz: 1, ao: 0.90 },
    { x: 0, y: -0.14, z: 0.024, w: 0.185, t: 0.013, nz: 1, ao: 0.98 },
    { x: 0, y: -0.32, z: 0.036, w: 0.205, t: 0.012, nz: 1, ao: 0.95 },
    { x: 0, y: -0.45, z: 0.040, w: 0.125, t: 0.010, nz: 1, ao: 0.86 },
    { x: 0, y: -0.51, z: 0.042, w: 0.024, t: 0.008, nz: 1, ao: 0.78 },
  ]);
  addMesh(loinFront, frontDrape, tabard);
  const frontInner = buildCurvedStrip([
    { x: 0, y: -0.03, z: 0.014, w: 0.122, t: 0.006, nz: 1, ao: 0.88 },
    { x: 0, y: -0.16, z: 0.036, w: 0.138, t: 0.006, nz: 1, ao: 0.96 },
    { x: 0, y: -0.34, z: 0.048, w: 0.146, t: 0.006, nz: 1, ao: 0.92 },
    { x: 0, y: -0.44, z: 0.052, w: 0.060, t: 0.005, nz: 1, ao: 0.82 },
  ]);
  addMesh(loinFront, frontInner, leather);
  addMesh(loinFront, new THREE.OctahedronGeometry(0.032, 0), trim, 0, -0.22, 0.050).scale.set(0.65, 1.35, 0.25);

  const loinBack = addPivot(hips, 0, 0.01, -0.124 * bulk);
  const backDrape = buildCurvedStrip([
    { x: 0, y: 0.0, z: 0.0, w: 0.185, t: 0.014, nz: -1, ao: 0.88 },
    { x: 0, y: -0.16, z: -0.030, w: 0.210, t: 0.013, nz: -1, ao: 0.96 },
    { x: 0, y: -0.36, z: -0.048, w: 0.230, t: 0.012, nz: -1, ao: 0.92 },
    { x: 0, y: -0.50, z: -0.056, w: 0.110, t: 0.010, nz: -1, ao: 0.82 },
    { x: 0, y: -0.56, z: -0.060, w: 0.025, t: 0.008, nz: -1, ao: 0.76 },
  ]);
  addMesh(loinBack, backDrape, tabard);
  const backInner = buildCurvedStrip([
    { x: 0, y: -0.04, z: -0.014, w: 0.135, t: 0.006, nz: -1, ao: 0.86 },
    { x: 0, y: -0.34, z: -0.060, w: 0.165, t: 0.006, nz: -1, ao: 0.92 },
    { x: 0, y: -0.48, z: -0.068, w: 0.060, t: 0.005, nz: -1, ao: 0.80 },
  ]);
  addMesh(loinBack, backInner, leather);

  // Fitted lamellar hip tassets hugging the outer hips cleanly.
  const tassetPlate = buildPlate([
    [-0.082, 0], [0.082, 0], [0.095, -0.22], [0, -0.26], [-0.095, -0.22],
  ], 0.014, 0.004);
  for (const s of [-1, 1]) {
    const tp = addPivot(hips, s * 0.174 * bulk, 0.01, 0);
    tp.rotation.z = s * 0.16;
    addMesh(tp, tassetPlate, darkSteel, 0, 0, 0, 0, s * Math.PI / 2, 0);
    addMesh(tp, new THREE.BoxGeometry(0.010, 0.19, 0.028), trim, s * 0.013, -0.11, 0);
  }

  // Sculpted Heroic V-Taper Athletic Torso (visible pecs, abs, lats, trapezius slopes!).
  const torso = addPivot(hips, 0, 0.09, 0);
  const torsoGeo = buildLoft([
    { y: 0.00, rx: 0.150 * bulk, rz: 0.116 * bulk, ao: 0.80 },
    { y: 0.10, rx: 0.162 * bulk, rz: 0.122 * bulk, abs: 0.018 * bulk, ao: 0.90 },
    { y: 0.21, rx: 0.205 * bulk, rz: 0.144 * bulk, chest: 0.032 * bulk, back: 0.024, ao: 0.97 },
    { y: 0.33, rx: 0.242 * bulk, rz: 0.156 * bulk, chest: 0.048 * bulk, back: 0.036, ao: 1.0 },
    { y: 0.42, rx: 0.226 * bulk, rz: 0.136 * bulk, chest: 0.018 * bulk, ao: 0.96 },
    { y: 0.485, rx: 0.126 * bulk, rz: 0.096 * bulk, ao: 0.90 }, // sculpted traps
    { y: 0.535, rx: 0.068 * bulk, rz: 0.068 * bulk, ao: 0.88 }, // muscular neck
    { y: 0.59, rx: 0.064 * bulk, rz: 0.066 * bulk, ao: 0.86 },
  ], 18);
  addMesh(torso, torsoGeo, bareChest ? skin : cloth);

  // Per-fighter CONTOURED 3D MK armor / V-harness (wraps tight around rib cage — ZERO flat floating boards!).
  if (isBrute) {
    // Tariq (Shao Kahn vibe): BARE muscular bronze chest & abs crossed by tight spiked X-harness + bronze war medallion!
    for (const s of [-1, 1]) {
      const strap = buildOverShoulderStrap(s, bulk * 1.01, leather, 0.068);
      strap.castShadow = true;
      torso.add(strap);
      // Studded bronze clasps along shoulder straps.
      addMesh(torso, new THREE.CylinderGeometry(0.024, 0.024, 0.018, 8), trim, s * 0.145 * bulk, 0.35, 0.188 * bulk, Math.PI / 2, 0, 0);
    }
    // Central skull/war-shield bronze chest clasp uniting the X-harness.
    const med = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.026, 8), trim);
    med.position.set(0, 0.26, 0.175 * bulk);
    med.rotation.x = Math.PI / 2;
    torso.add(med);
    addMesh(torso, new THREE.OctahedronGeometry(0.028, 0), glow, 0, 0.26, 0.190 * bulk);
  } else if (isShinobi) {
    // Kaelen (MK Scorpion vibe): Iconic contoured quilted amber V-vest wrapping snugly over shoulders to waist!
    for (const s of [-1, 1]) {
      const strap = buildOverShoulderStrap(s, bulk * 1.01, tabard, 0.122);
      strap.castShadow = true;
      torso.add(strap);
      // Dark leather armor trim & gold buckle over collarbone.
      addMesh(torso, new THREE.BoxGeometry(0.062, 0.032, 0.022), trim, s * 0.145 * bulk, 0.37, 0.188 * bulk, 0.25, s * 0.28, s * 0.15);
    }
    // Contoured ribbed obsidian abdominal sash wrapping waist cleanly.
    const waistWrap = buildLoft([
      { y: 0.00, rx: 0.158 * bulk, rz: 0.126 * bulk, ao: 0.84 },
      { y: 0.13, rx: 0.170 * bulk, rz: 0.134 * bulk, ao: 0.96 },
    ], 16);
    addMesh(torso, waistWrap, leather);
  } else if (isKunoichi) {
    // Nadia (MK Kitana / Sub-Zero kunoichi vibe): Form-fitting sculpted ice-blue armored bodice + slender waist belt!
    const corset = buildLoft([
      { y: 0.00, rx: 0.156 * bulk, rz: 0.122 * bulk, ao: 0.84 },
      { y: 0.11, rx: 0.168 * bulk, rz: 0.130 * bulk, ao: 0.94 },
      { y: 0.23, rx: 0.212 * bulk, rz: 0.152 * bulk, chest: 0.038 * bulk, ao: 1.0 },
      { y: 0.34, rx: 0.244 * bulk, rz: 0.160 * bulk, chest: 0.044 * bulk, ao: 1.0 },
      { y: 0.40, rx: 0.215 * bulk, rz: 0.138 * bulk, ao: 0.92 },
    ], 18);
    addMesh(torso, corset, tabard);
    for (const s of [-1, 1]) {
      const strap = buildOverShoulderStrap(s, bulk * 1.02, leather, 0.056);
      strap.castShadow = true;
      torso.add(strap);
    }
    addMesh(torso, new THREE.OctahedronGeometry(0.026, 0), trim, 0, 0.31, 0.185 * bulk);
  } else {
    // Vesper (MK Noob Saibot / Wraith vibe): Form-fitting ribbed obsidian shadow cuirass + violet rune veins!
    const cuirass = buildLoft([
      { y: 0.02, rx: 0.158 * bulk, rz: 0.124 * bulk, square: 0.25, ao: 0.82 },
      { y: 0.16, rx: 0.194 * bulk, rz: 0.142 * bulk, square: 0.25, ao: 0.94 },
      { y: 0.33, rx: 0.248 * bulk, rz: 0.162 * bulk, chest: 0.040 * bulk, square: 0.25, ao: 1.0 },
      { y: 0.42, rx: 0.228 * bulk, rz: 0.142 * bulk, ao: 0.92 },
    ], 18);
    addMesh(torso, cuirass, darkSteel);
    for (const s of [-1, 1]) {
      const strap = buildOverShoulderStrap(s, bulk * 1.02, tabard, 0.046);
      strap.castShadow = true;
      torso.add(strap);
    }
    addMesh(torso, new THREE.OctahedronGeometry(0.030, 0), glow, 0, 0.30, 0.192 * bulk).scale.set(0.7, 1.5, 0.4);
  }

  // Sculpted high warrior neck collar (leather/cloth, hugs traps cleanly).
  const collarGeo = buildLoft([
    { y: 0.46, rx: 0.116 * bulk, rz: 0.108 * bulk, ao: 0.86 },
    { y: 0.515, rx: 0.094 * bulk, rz: 0.094 * bulk, ao: 0.98 },
    { y: 0.545, rx: 0.086 * bulk, rz: 0.088 * bulk, ao: 0.92 },
  ], 14);
  addMesh(torso, collarGeo, leather);

  // Flowing sculpted cloth sash / cape tail attached at upper back (hangs naturally under gravity, whips on motion).
  const scarfA = addPivot(torso, 0, 0.44, -0.145 * bulk);
  const sashGeoA = buildCurvedStrip([
    { x: 0, y: 0.0, z: 0.0, w: 0.16, t: 0.013, nz: -1, ao: 0.86 },
    { x: 0, y: -0.16, z: -0.024, w: 0.19, t: 0.011, nz: -1, ao: 0.96 },
    { x: 0, y: -0.34, z: -0.036, w: 0.20, t: 0.010, nz: -1, ao: 0.92 },
    { x: 0, y: -0.42, z: -0.042, w: 0.17, t: 0.009, nz: -1, ao: 0.86 },
  ]);
  addMesh(scarfA, sashGeoA, isWraith || isBrute ? leather : tabard);
  const scarfB = addPivot(scarfA, 0, -0.41, -0.042);
  const sashGeoB = buildCurvedStrip([
    { x: 0, y: 0.0, z: 0.0, w: 0.17, t: 0.009, nz: -1, ao: 0.88 },
    { x: 0, y: -0.18, z: -0.016, w: 0.17, t: 0.008, nz: -1, ao: 0.94 },
    { x: 0, y: -0.34, z: -0.028, w: 0.10, t: 0.008, nz: -1, ao: 0.84 },
    { x: 0, y: -0.42, z: -0.032, w: 0.02, t: 0.007, nz: -1, ao: 0.78 },
  ]);
  addMesh(scarfB, sashGeoB, tabard);

  // Back-mounted signature weapons.
  if (isShinobi) {
    // Kaelen: Twin crossed ninja katanas strapped across back!
    for (const s of [-1, 1]) {
      const k = buildKatana(steel, trim, leather, glow, 0.84);
      k.position.set(s * 0.04, 0.24, -0.168 * bulk);
      k.rotation.set(0.10, 0, s * -0.54);
      torso.add(k);
    }
  } else if (isBrute) {
    // Tariq: Massive obsidian rune war-hammer strapped diagonally across muscular back!
    const hammer = buildWarHammer(darkSteel, trim, leather, glow);
    hammer.position.set(0.06, 0.14, -0.20 * bulk);
    hammer.rotation.set(0.08, 0, -0.58);
    torso.add(hammer);
  }

  // Sculpted Realistic Human Martial-Artist Head (visible brow skin, recessed sockets, fierce MK masks/hoods/helms).
  const head = addPivot(torso, 0, 0.585, 0.01);
  const skullGeo = buildLoft([
    { y: -0.015, rx: 0.050, rz: 0.066, oz: 0.018, ao: 0.78 }, // chiseled chin
    { y: 0.025, rx: 0.074, rz: 0.092, oz: 0.012, ao: 0.90 },  // jawline
    { y: 0.078, rx: 0.090, rz: 0.104, oz: 0.004, ao: 0.98 },  // cheekbones
    { y: 0.132, rx: 0.094, rz: 0.110, oz: -0.004, ao: 1.0 },  // brow/temples
    { y: 0.185, rx: 0.088, rz: 0.104, oz: -0.010, ao: 0.98 }, // cranium
    { y: 0.222, rx: 0.052, rz: 0.062, oz: -0.010, ao: 0.92 }, // crown
  ], 16);
  addMesh(head, skullGeo, skin);

  // Recessed dark eye sockets, sculpted brow ridge & intense glowing MK eyes.
  addMesh(head, new THREE.BoxGeometry(0.128, 0.032, 0.036), socketMat, 0, 0.112, 0.088);
  for (const s of [-1, 1]) {
    addMesh(head, new THREE.BoxGeometry(0.036, 0.013, 0.016), eyeMat, s * 0.035, 0.112, 0.106, 0, s * 0.22, s * -0.15);
  }
  addMesh(head, new THREE.BoxGeometry(0.142, 0.018, 0.038), isBrute ? darkSteel : skin, 0, 0.132, 0.094, 0.14, 0, 0);

  if (isShinobi) {
    // Kaelen (MK11 Scorpion): Sculpted contoured ninja hood framing visible brow/eyes + ribbed iron skull-respirator half-mask!
    const hood = buildLoft([
      { y: 0.02, rx: 0.108, rz: 0.116, oz: -0.024, ao: 0.78 },
      { y: 0.11, rx: 0.114, rz: 0.126, oz: -0.024, ao: 0.94 },
      { y: 0.195, rx: 0.108, rz: 0.122, oz: -0.022, ao: 1.0 },
      { y: 0.242, rx: 0.064, rz: 0.080, oz: -0.036, ao: 0.94 },
      { y: 0.246, rx: 0.016, rz: 0.024, oz: -0.075, ao: 0.84 },
    ], 16);
    addMesh(head, hood, leather);
    // Gold/amber hood brow trim framing the eyes cleanly.
    addMesh(head, new THREE.TorusGeometry(0.098, 0.012, 6, 16, Math.PI), tabard, 0, 0.145, 0.020, Math.PI / 2 - 0.55, 0, 0);
    // Sculpted MK Scorpion metallic ribbed respirator half-mask (covers nose bridge & jaw, leaves brow/eyes dramatic!).
    const mask = buildLoft([
      { y: -0.022, rx: 0.058, rz: 0.082, oz: 0.030, square: 0.65, ao: 0.80 },
      { y: 0.032, rx: 0.092, rz: 0.104, oz: 0.026, square: 0.60, ao: 0.96 },
      { y: 0.084, rx: 0.095, rz: 0.102, oz: 0.018, square: 0.50, ao: 1.0 },
    ], 14);
    addMesh(head, mask, darkSteel);
    for (const s of [-1, 1]) {
      for (let v = 0; v < 3; v++) {
        addMesh(head, new THREE.BoxGeometry(0.036, 0.008, 0.014), trim, s * 0.044, 0.016 + v * 0.020, 0.114 - v * 0.002, 0, s * 0.35, s * -0.16);
      }
    }
    // Central vertical steel nose-bridge ridge on respirator.
    addMesh(head, new THREE.BoxGeometry(0.018, 0.084, 0.016), steel, 0, 0.042, 0.120);
  } else if (isKunoichi) {
    // Nadia (MK Kitana / Frost kunoichi): Sleek dark sculpted hair + silver winged brow diadem + contoured ice-blue face veil + flowing ponytail!
    const veil = buildLoft([
      { y: -0.020, rx: 0.056, rz: 0.080, oz: 0.028, ao: 0.82 },
      { y: 0.034, rx: 0.088, rz: 0.098, oz: 0.022, ao: 0.96 },
      { y: 0.084, rx: 0.092, rz: 0.098, oz: 0.015, ao: 1.0 },
    ], 14);
    addMesh(head, veil, tabard);
    addMesh(head, new THREE.BoxGeometry(0.020, 0.082, 0.014), steel, 0, 0.036, 0.114);
    // Sleek sculpted dark warrior hair dome + swept framing locks.
    const hair = buildLoft([
      { y: 0.10, rx: 0.098, rz: 0.110, oz: -0.016, ao: 0.84 },
      { y: 0.16, rx: 0.102, rz: 0.115, oz: -0.014, ao: 0.96 },
      { y: 0.215, rx: 0.080, rz: 0.092, oz: -0.014, ao: 1.0 },
      { y: 0.236, rx: 0.038, rz: 0.046, oz: -0.014, ao: 0.94 },
    ], 16);
    addMesh(head, hair, hairMat);
    const diadem = buildPlate([
      [-0.088, 0], [-0.042, 0.042], [0, 0.064], [0.042, 0.042], [0.088, 0], [0.038, 0.012], [0, 0.022], [-0.038, 0.012],
    ], 0.012, 0.003);
    addMesh(head, diadem, steel, 0, 0.136, 0.098, -0.22, 0, 0);
    addMesh(head, new THREE.OctahedronGeometry(0.020, 0), glow, 0, 0.165, 0.108);
    // Curved sculpted warrior ponytail.
    const tail = buildCurvedTube([
      { x: 0, y: 0.19, z: -0.09, r: 0.036, ao: 0.90 },
      { x: 0, y: 0.14, z: -0.17, r: 0.042, ao: 0.96 },
      { x: 0, y: -0.02, z: -0.22, r: 0.034, ao: 0.92 },
      { x: 0, y: -0.22, z: -0.25, r: 0.020, ao: 0.84 },
      { x: 0, y: -0.34, z: -0.27, r: 0.006, ao: 0.78 },
    ], 10);
    addMesh(head, tail, hairMat);
  } else if (isBrute) {
    // Tariq (MK Shao Kahn): Brutal skull-visored obsidian war-helm with smooth curved bone-gold horns!
    const helm = buildLoft([
      { y: -0.01, rx: 0.102, rz: 0.114, oz: 0.006, square: 0.45, ao: 0.82 },
      { y: 0.07, rx: 0.114, rz: 0.124, oz: 0.004, square: 0.45, ao: 0.96 },
      { y: 0.15, rx: 0.118, rz: 0.128, oz: -0.004, square: 0.40, ao: 1.0 },
      { y: 0.222, rx: 0.088, rz: 0.100, oz: -0.008, ao: 0.96 },
      { y: 0.250, rx: 0.040, rz: 0.048, oz: -0.008, ao: 0.92 },
    ], 14);
    addMesh(head, helm, darkSteel);
    const jawPlate = buildPlate([
      [-0.082, 0.074], [0.082, 0.074], [0.068, -0.022], [0.022, -0.034], [-0.022, -0.034], [-0.068, -0.022],
    ], 0.024, 0.006);
    addMesh(head, jawPlate, trim, 0, 0.02, 0.116);
    addMesh(head, new THREE.BoxGeometry(0.158, 0.030, 0.028), socketMat, 0, 0.112, 0.116);
    for (const s of [-1, 1]) {
      addMesh(head, new THREE.BoxGeometry(0.040, 0.015, 0.015), eyeMat, s * 0.036, 0.112, 0.132, 0, s * 0.2, s * -0.14);
      // Smooth sweeping multi-segment curved bull/warlord horns!
      const horn = buildCurvedTube([
        { x: s * 0.095, y: 0.15, z: 0.02, r: 0.032, ao: 0.84 },
        { x: s * 0.165, y: 0.185, z: 0.04, r: 0.026, ao: 0.94 },
        { x: s * 0.220, y: 0.245, z: 0.065, r: 0.018, ao: 1.0 },
        { x: s * 0.242, y: 0.320, z: 0.085, r: 0.009, ao: 0.96 },
        { x: s * 0.236, y: 0.365, z: 0.095, r: 0.002, ao: 0.92 },
      ], 10);
      addMesh(head, horn, trim);
    }
    const crest = buildPlate([[-0.012, 0], [0.012, 0], [0.012, 0.11], [0, 0.15], [-0.012, 0.11]], 0.16, 0.003);
    addMesh(head, crest, trim, 0, 0.18, 0.0);
  } else {
    // Vesper (MK Noob Saibot / Shadow Wraith): Deep pointed wraith hood + metallic horned oni respirator!
    const hood = buildLoft([
      { y: 0.02, rx: 0.118, rz: 0.126, oz: -0.018, ao: 0.76 },
      { y: 0.11, rx: 0.124, rz: 0.134, oz: -0.020, ao: 0.94 },
      { y: 0.20, rx: 0.112, rz: 0.128, oz: -0.034, ao: 0.98 },
      { y: 0.252, rx: 0.052, rz: 0.070, oz: -0.082, ao: 0.90 },
      { y: 0.236, rx: 0.012, rz: 0.015, oz: -0.155, ao: 0.80 },
    ], 14);
    addMesh(head, hood, leather);
    const oniMask = buildLoft([
      { y: -0.018, rx: 0.058, rz: 0.082, oz: 0.030, square: 0.65, ao: 0.82 },
      { y: 0.038, rx: 0.088, rz: 0.100, oz: 0.024, square: 0.60, ao: 0.98 },
      { y: 0.086, rx: 0.092, rz: 0.098, oz: 0.016, square: 0.55, ao: 1.0 },
    ], 12);
    addMesh(head, oniMask, darkSteel);
    for (const s of [-1, 1]) {
      addMesh(head, new THREE.ConeGeometry(0.018, 0.11, 5), glow, s * 0.072, 0.172, 0.058, 0.35, 0, s * -0.38);
      addMesh(head, new THREE.BoxGeometry(0.014, 0.076, 0.014), trim, s * 0.082, 0.044, 0.088, 0, 0, s * 0.22);
    }
  }

  // Sculpted Muscular Arms, Low-Profile Fitted Shoulder Guards (ZERO black balloons!), Bracers, Fists & Weapons.
  function makeArm(side) {
    const sh = addPivot(torso, side * 0.256 * bulk, 0.398, 0);

    // Sculpted organic rounded deltoid cap -> muscular bicep -> tricep taper!
    const upperArm = buildLoft([
      { y: 0.055, rx: 0.068 * bulk, rz: 0.074 * bulk, ao: 0.94 },
      { y: 0.005, rx: 0.080 * bulk, rz: 0.084 * bulk, ao: 1.0 },   // rounded deltoid peak
      { y: -0.095, rx: 0.074 * bulk, rz: 0.078 * bulk, ao: 0.98 }, // muscular bicep
      { y: -0.215, rx: 0.064 * bulk, rz: 0.066 * bulk, ao: 0.94 },
      { y: -0.300, rx: 0.054 * bulk, rz: 0.056 * bulk, ao: 0.88 },
    ], 14);
    addMesh(sh, upperArm, bareArms ? skin : cloth);

    // Sleek low-profile fitted shoulder armor cap (ONLY hugs outer deltoid — never giant balloons!).
    if (isBrute) {
      // Spiked bronze-trimmed warlord half-pauldron hugging the massive shoulder.
      const cap = buildLoft([
        { y: -0.04, rx: 0.094 * bulk, rz: 0.104 * bulk, ao: 0.84 },
        { y: 0.02, rx: 0.100 * bulk, rz: 0.108 * bulk, square: 0.4, ao: 0.98 },
        { y: 0.075, rx: 0.066 * bulk, rz: 0.074 * bulk, ao: 1.0 },
      ], 12);
      addMesh(sh, cap, darkSteel, side * 0.022, 0.022, 0, 0, 0, side * -0.42);
      addMesh(sh, new THREE.ConeGeometry(0.024, 0.12, 6), trim, side * 0.095, 0.072, 0, 0, 0, side * -0.68);
    } else if (isShinobi || isWraith) {
      // Sleek curved shinobi/wraith lamellar shoulder blade hugging upper deltoid cleanly.
      const cap = buildPlate([
        [-0.062, 0], [0.062, 0], [0.074, -0.095], [0, -0.122], [-0.074, -0.095],
      ], 0.016, 0.004);
      const cp = addPivot(sh, side * 0.068 * bulk, 0.045, 0);
      cp.rotation.z = side * 0.34;
      addMesh(cp, cap, isShinobi ? tabard : darkSteel, 0, 0, 0, 0, side * Math.PI / 2, 0);
      addMesh(cp, new THREE.BoxGeometry(0.010, 0.088, 0.022), trim, side * 0.014, -0.055, 0);
    }
    // Tactical dark leather bicep wrap (classic MK martial-artist silhouette).
    addMesh(sh, new THREE.CylinderGeometry(0.073 * bulk, 0.069 * bulk, 0.044, 12), leather, 0, -0.145, 0);

    const elbow = addPivot(sh, 0, -0.30, 0);
    addMesh(elbow, new THREE.SphereGeometry(0.048 * bulk, 10, 8), darkSteel, 0, 0.0, -0.025 * bulk);
    // Tapered muscular forearm encased in armored steel MK shinobi bracer.
    const forearm = buildLoft([
      { y: 0.01, rx: 0.056 * bulk, rz: 0.058 * bulk, ao: 0.90 },
      { y: -0.09, rx: 0.064 * bulk, rz: 0.066 * bulk, square: 0.35, ao: 1.0 },
      { y: -0.20, rx: 0.052 * bulk, rz: 0.052 * bulk, square: 0.45, ao: 0.95 },
      { y: -0.26, rx: 0.043 * bulk, rz: 0.041 * bulk, ao: 0.88 },
    ], 12);
    addMesh(elbow, forearm, darkSteel);
    addMesh(elbow, new THREE.BoxGeometry(0.020 * bulk, 0.18, 0.026 * bulk), trim, side * 0.054 * bulk, -0.13, 0);
    addMesh(elbow, new THREE.BoxGeometry(0.011 * bulk, 0.13, 0.014 * bulk), glow, side * 0.064 * bulk, -0.13, 0);

    const fist = buildFist(leather, steel, glow, side, isBrute ? 1.16 : 1.0);
    fist.position.set(0, -0.26, 0.006);
    elbow.add(fist);

    if (isKunoichi) {
      // Nadia: twin razor cryo-wind wrist blades mounted cleanly along outer bracer.
      const blade = buildPlate([
        [0, 0], [0.026, -0.08], [0.022, -0.30], [0.0, -0.42], [-0.020, -0.24], [-0.012, -0.04],
      ], 0.007, 0.002);
      addMesh(elbow, blade, steel, side * 0.070, -0.06, -0.04, 0.32, Math.PI / 2, 0);
      addMesh(elbow, new THREE.BoxGeometry(0.007, 0.32, 0.011), glow, side * 0.074, -0.21, -0.09, 0.32, 0, 0);
    } else if (isWraith) {
      // Vesper: dual curved shadow-sickles gripped cleanly forward in combat hands!
      const sickle = buildShadowSickle(steel, leather, glow);
      sickle.position.set(0, -0.32, 0.02);
      sickle.rotation.set(Math.PI * 0.56, side * 0.14, 0);
      elbow.add(sickle);
    }
    return { sh, elbow };
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Sculpted Athletic Legs, Thigh Straps, Armored Knee Guards, Shin Greaves & Combat Boots.
  function makeLeg(side) {
    const hip = addPivot(hips, side * 0.116 * bulk, -0.04, 0);
    const thigh = buildLoft([
      { y: 0.02, rx: 0.092 * bulk, rz: 0.096 * bulk, ao: 0.86 },
      { y: -0.14, rx: 0.096 * bulk, rz: 0.102 * bulk, oz: 0.010, ao: 0.98 },
      { y: -0.30, rx: 0.078 * bulk, rz: 0.082 * bulk, oz: 0.004, ao: 0.95 },
      { y: -0.42, rx: 0.062 * bulk, rz: 0.066 * bulk, ao: 0.88 },
    ], 14);
    addMesh(hip, thigh, cloth);
    addMesh(hip, new THREE.CylinderGeometry(0.096 * bulk, 0.092 * bulk, 0.040, 12), leather, 0, -0.16, 0.006);
    addMesh(hip, new THREE.BoxGeometry(0.032, 0.085, 0.052), darkSteel, side * 0.096 * bulk, -0.16, 0.01);

    const knee = addPivot(hip, 0, -0.43, 0);
    const kneeCap = buildPlate([
      [-0.046, -0.042], [0.046, -0.042], [0.055, 0.01], [0, 0.058], [-0.055, 0.01],
    ], 0.022, 0.006);
    addMesh(knee, kneeCap, steel, 0, 0.005, 0.056 * bulk, -0.12, 0, 0);
    addMesh(knee, new THREE.OctahedronGeometry(0.015, 0), trim, 0, 0.008, 0.076 * bulk);

    const shin = buildLoft([
      { y: 0.00, rx: 0.064 * bulk, rz: 0.070 * bulk, ao: 0.90 },
      { y: -0.12, rx: 0.074 * bulk, rz: 0.082 * bulk, oz: -0.008, ao: 1.0 },
      { y: -0.26, rx: 0.060 * bulk, rz: 0.066 * bulk, square: 0.35, ao: 0.95 },
      { y: -0.38, rx: 0.050 * bulk, rz: 0.054 * bulk, ao: 0.88 },
    ], 14);
    addMesh(knee, shin, darkSteel);
    addMesh(knee, new THREE.BoxGeometry(0.044 * bulk, 0.31, 0.024 * bulk), steel, 0, -0.20, 0.062 * bulk, 0.04, 0, 0);
    addMesh(knee, new THREE.BoxGeometry(0.012 * bulk, 0.25, 0.011 * bulk), trim, 0, -0.20, 0.074 * bulk, 0.04, 0, 0);

    const boot = buildBoot(leather, darkSteel, trim, isBrute ? 1.08 : 1.0);
    boot.position.set(0, -0.38, 0.0);
    knee.add(boot);

    return { hip, knee };
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  const flashMats = [cloth, leather, tabard, steel, darkSteel, skin];
  const baseEmissive = flashMats.map((m) => m.emissive.clone());
  const baseEmissiveInt = flashMats.map((m) => m.emissiveIntensity);

  return {
    root,
    hips,
    torso,
    head,
    scarfA,
    scarfB,
    loinFront,
    loinBack,
    armL,
    armR,
    legL,
    legR,
    glow,
    flashMats,
    baseEmissive,
    baseEmissiveInt,
  };
}
