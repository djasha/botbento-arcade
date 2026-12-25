import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let pending, baked;
export function prepare() {
  if (typeof document === "undefined" || location.protocol === "file:") return;
  const load = async () => {
    // The site's CSP confines the WASM meshopt decoder to the art worker.
    const { artPack, offline } = await import("../../art.js");
    if (offline()) return;
    const pack = artPack("./bentokitchen/");
    const maps = {}, cues = {};
    const [glb, sky] = await Promise.all([
      pack.model("chef"),
      new HDRLoader().loadAsync(pack.url("harbor.hdr")),
      ...["door", "joy", "sigh"].map(async name => {
        // Audio is optional in the portable player and on older cached builds.
        try {
          const response = await fetch(pack.url(name + ".wav"));
          if (response.ok) cues[name] = await response.arrayBuffer();
        } catch { /* The mixer has built-in effects for this case. */ }
      }),
      ...["cedar", "tile", "stone", "steel"].map(async (name) => {
        const [map, normalMap, roughnessMap] = await Promise.all(
          ["Diffuse", "nor_gl", "Rough"].map((suffix) => pack.image(name + "-" + suffix, suffix === "Diffuse")),
        );
        map.colorSpace = T.SRGBColorSpace;
        for (const t of [map, normalMap, roughnessMap]) {
          t.wrapS = t.wrapT = T.RepeatWrapping;
          t.anisotropy = 4;
        }
        maps[name] = { map, normalMap, roughnessMap };
      }),
    ]);
    sky.mapping = T.EquirectangularReflectionMapping;
    baked = { maps, sky, cues, chef: glb.scene };
  };
  return (pending ??= load().catch(() => {
    pending = null;
  }));
}
export const art = () => baked;

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}
export function mesh(parent, geometry, tint, x, y, z) {
  const m = new T.Mesh(geometry, tint?.isMaterial ? tint : new T.MeshStandardMaterial({ color: tint }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
// BoxGeometry orders faces +X, -X, +Y, -Y, +Z, -Z.
const beveled = [...new T.BoxGeometry().index.array];
for (const [a, b, c, d] of [
  [0, 1, 9, 11], [3, 2, 13, 15], [4, 5, 10, 8], [7, 6, 14, 12],
  [2, 0, 17, 19], [1, 3, 22, 20], [5, 7, 18, 16], [6, 4, 21, 23],
  [11, 10, 16, 17], [8, 9, 20, 21], [12, 13, 19, 18], [15, 14, 23, 22],
]) beveled.push(a, b, c, a, c, d);
beveled.push(0, 11, 17, 1, 20, 9, 2, 19, 13, 3, 15, 22, 4, 8, 21, 5, 16, 10, 6, 23, 14, 7, 12, 18);

export function box(p, c, x, y, z, w, h, d, r = 0) {
  const g = new T.BoxGeometry(w, h, d);
  if (r >= 0.032) {
    // Inset the six faces. Their 24 existing vertices also form twelve
    // smooth bevels and eight corner triangles, with no extra vertex rings.
    const a = g.attributes.position;
    r = Math.min(r, w * 0.47, h * 0.47, d * 0.47);
    for (let i = 0; i < 24; i++) {
      const axis = i >> 3;
      for (let j = 0; j < 3; j++) {
        if (axis === j) continue;
        const v = a.getComponent(i, j);
        a.setComponent(i, j, v - Math.sign(v) * r);
      }
    }
    g.setIndex(beveled);
    g.clearGroups();
  }
  return mesh(p, g, c, x, y, z);
}
export function ball(p, c, x, y, z, w, h = w, d = w, n = Math.max(w, h, d) < 0.16 ? 6 : 9) {
  const m = mesh(p, new T.SphereGeometry(1, n, Math.round(n * 0.7)), c, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
export function disc(p, c, x, y, z, r, h, b = r, n = Math.max(r, b) < 0.18 ? 8 : 12) {
  return mesh(p, new T.CylinderGeometry(r, b, h, n), c, x, y, z);
}
export function hoop(p, c, x, y, z, r, t) {
  const m = mesh(p, new T.TorusGeometry(r, t, 4, r < 0.2 ? 12 : 18), c, x, y, z);
  m.rotation.x = Math.PI / 2;
  return m;
}
export function line(p, c, points, width) {
  const path = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)));
  return mesh(p, new T.TubeGeometry(path, points.length * 2, width, 5, false), c, 0, 0, 0);
}

// Every joint in a batch carries exactly one influence. Fetch its matrix
// once instead of blending four bones per vertex. Keep the bind transforms
// because the chefs move their entire rigs through the scene.
export function rigid(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <skinbase_vertex>", "mat4 pivot = bindMatrixInverse * getBoneMatrix(skinIndex.x) * bindMatrix;")
      .replace("#include <skinnormal_vertex>", "objectNormal = mat3(pivot) * objectNormal;")
      .replace("#include <skinning_vertex>", "transformed = (pivot * vec4(transformed, 1.)).xyz;");
  };
  return material;
}

// Collapse one rigid assembly into a single vertex-painted draw.
export function fuse(root, material = new T.MeshStandardMaterial({ vertexColors: true })) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(),
    parts = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry;
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) m.material.color.toArray(colors, i);
    // A painted gradient survives the merge, tinted by its material.
    const paint = g.attributes.color?.array;
    if (paint) for (let i = 0; i < colors.length; i++) colors[i] *= paint[i];
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(g);
    m.geometry.dispose();
    m.material.dispose();
  });
  root.clear();
  return mesh(root, mergeGeometries(parts), material, 0, 0, 0);
}

export const wine = 0x482437,
  red = 0xd93e32,
  gold = 0xffb33e,
  cream = 0xfff4d4,
  teal = 0x097878;
export function lantern(p, x, y, z) {
  const g = group(p, x, y, z);
  for (const i of [-1, 1]) {
    disc(g, wine, 0, i * 0.4, 0, 0.248, 0.105);
    disc(g, gold, 0, i * 0.37, 0, 0.256, 0.027);
  }
  for (let i = -4; i <= 4; i++) {
    // Open rings meet edge to edge. Only the two end caps need lids.
    const top = 0.366 - 0.007 * (i + 0.5) ** 2;
    const bottom = 0.366 - 0.007 * (i - 0.5) ** 2;
    mesh(g, new T.CylinderGeometry(top, bottom, 0.079, 12, 1, true), 0xff6936, 0, i * 0.079, 0);
    mesh(g, new T.CylinderGeometry(bottom + 0.006, bottom + 0.006, 0.014, 12, 1, true), 0xe43426, 0, i * 0.079 - 0.035, 0);
  }
  disc(g, cream, 0, 0, 0.353, 0.149, 0.024).rotation.x = Math.PI / 2;
  box(g, red, 0, 0, 0.378, 0.136, 0.136, 0.025).rotation.z = 0.785;
  disc(g, gold, 0, -0.528, 0, 0.034, 0.2, 0.069);
  ball(g, red, 0, -0.49, 0, 0.06);
  return g;
}
export function food(parent, key, x = 0, y = 0, z = 0) {
  const g = group(parent, x, y, z);
  const fish = () => {
    box(g, 0xff6f45, 0, 0.108, 0, 0.65, 0.2, 0.41, 0.07);
    for (let j = -1; j < 2; j++) box(g, 0xffd4a4, j * 0.153, 0.208, 0, 0.043, 0.012, 0.37).rotation.y = -0.27;
  };
  if (key === "fish" || key === "salmon") fish();
  else if (key === "rice" || key === "onigiri") {
    ball(g, cream, 0, 0.16, 0, 0.324, 0.19, 0.273);
    for (let i = 0; i < 9; i++)
      ball(g, 0xffffff, Math.cos(i * 3) * 0.19, 0.3 - (i % 3) * 0.018, Math.sin(i * 3) * 0.14, 0.071, 0.052, 0.058);
    if (key === "onigiri") box(g, 0x12383a, 0, 0.151, 0.216, 0.242, 0.271, 0.12, 0.035);
  } else if (key === "nori") {
    for (let j = 0; j < 3; j++)
      box(g, j === 2 ? 0x195048 : 0x132e39, 0, 0.05 + j * 0.052, 0, 0.53, 0.047, 0.54, 0.022).rotation.y = j * 0.22;
    box(g, 0xb9da67, 0, 0.18, 0, 0.112, 0.02, 0.67);
  } else if (key === "shrimp" || key === "peeled" || key === "tempura") {
    for (let j = 0; j < 5; j++)
      ball(
        g,
        key === "tempura" ? 0xffb21d : j % 2 ? 0xffd1b6 : 0xff6748,
        (j - 2) * 0.118,
        0.135,
        Math.sin(j * 0.88) * 0.193,
        0.133,
        0.12,
        0.13,
      );
    for (const i of [-1, 1]) ball(g, red, 0.32 + i * 0.068, 0.145, -0.139, 0.073, 0.06, 0.14).rotation.y = i * -0.49;
  } else if (key === "egg") {
    ball(g, cream, 0, 0.113, 0, 0.261, 0.12, 0.306);
    ball(g, 0xff9a13, 0, 0.224, 0.03, 0.142, 0.068, 0.148);
  } else if (key === "garnish") {
    for (let i = -1; i <= 1; i++)
      ball(g, i === 0 ? 0x53c45c : 0xaada48, i * 0.134, 0.166, 0, 0.114, 0.23, 0.077).rotation.z = -i * 0.786;
  } else if (key === "noodles") {
    for (let i = -2; i <= 2; i++)
      line(
        g,
        0xffc940,
        [
          [-0.3, 0.08, i * 0.09],
          [-0.12, 0.17, i * 0.09 + 0.04],
          [0.113, 0.19, i * 0.09],
          [0.3, 0.1, i * 0.09 + 0.05],
        ],
        0.046,
      );
  } else if (key === "stock" || key === "broth" || key === "ramen") {
    disc(g, red, 0, 0.172, 0, 0.355, 0.29, 0.213);
    hoop(g, cream, 0, 0.322, 0, 0.352, 0.028);
    disc(g, 0xce6226, 0, 0.325, 0, 0.33, 0.013);
    if (key === "ramen") food(g, "egg", 0.08, 0.33, 0.04).scale.setScalar(0.54);
  } else if (extras[key]) extras[key](g);
  else {
    box(g, wine, 0, 0.094, 0, 0.83, 0.188, 0.616, 0.065);
    box(g, key === "golden" ? gold : red, 0, 0.18, 0, 0.84, 0.048, 0.626, 0.035);
    food(g, "rice", -0.16, 0.211, 0).scale.setScalar(0.66);
    food(g, key === "sashimi" ? "fish" : "tempura", 0.172, 0.206, 0).scale.setScalar(0.61);
    food(g, "garnish", 0.183, 0.259, -0.106).scale.setScalar(0.44);
  }
  return g;
}

const dish = (g, color, rim, r = 0.44) => {
  disc(g, color, 0, 0.05, 0, r, 0.075, r * 0.72, 20);
  hoop(g, rim, 0, 0.088, 0, r - 0.015, 0.022);
};
const leaf = (g, color, x, y, z, turn, size = 1) => {
  const m = ball(g, color, x, y, z, 0.1 * size, 0.022, 0.2 * size);
  m.rotation.set(-0.32, turn, 0);
  return m;
};
const seared = (g, x, y, z, k = 1) => {
  box(g, 0xf07a3c, x, y, z, 0.62 * k, 0.19 * k, 0.36 * k, 0.07);
  box(g, 0x9c3f1c, x, y + 0.093 * k, z, 0.56 * k, 0.03, 0.31 * k, 0.012);
  for (let j = -1; j < 2; j++) box(g, 0x5c2414, x + j * 0.17 * k, y + 0.112 * k, z, 0.045 * k, 0.012, 0.31 * k).rotation.y = 0.5;
  box(g, 0xffd9a0, x - 0.1 * k, y + 0.118 * k, z + 0.05 * k, 0.2 * k, 0.01, 0.03 * k).rotation.y = -0.3;
};
const dumpling = (g, x, z, turn, fried, k = 1) => {
  const d = group(g, x, 0, z);
  d.rotation.y = turn;
  d.scale.setScalar(k);
  ball(d, fried ? 0xffd27a : 0xfff1d6, 0, 0.14, 0, 0.24, 0.13, 0.13);
  if (fried) ball(d, 0xd9802b, 0, 0.09, 0.02, 0.235, 0.085, 0.135);
  for (let i = -2; i <= 2; i++) ball(d, fried ? 0xffe3a6 : 0xffffff, i * 0.08, 0.245 - Math.abs(i) * 0.022, 0, 0.044, 0.05, 0.05);
};
const slice = (g, x, y, z, k = 1) => {
  disc(g, 0xffc21c, x, y, z, 0.12 * k, 0.035);
  disc(g, 0xfff3b0, x, y + 0.012, z, 0.095 * k, 0.026);
  for (let i = 0; i < 3; i++) box(g, 0xffd84a, x, y + 0.026, z, 0.17 * k, 0.006, 0.014).rotation.y = (i * Math.PI) / 3;
};
// The bistro's pantry and its gourmet plates.
const extras = {
  shiso(g) {
    for (let i = 0; i < 5; i++) leaf(g, i % 2 ? 0x8c4fa3 : 0x3fa35a, Math.sin(i * 1.26) * 0.15, 0.1 + i * 0.018, Math.cos(i * 1.26) * 0.15, i * 1.26, 1.15);
  },
  scallion(g) {
    for (let i = -2; i <= 2; i++) {
      disc(g, 0x54b948, i * 0.07, 0.11 + (i % 2) * 0.03, 0.06, 0.032, 0.5, 0.032, 7).rotation.x = 1.571;
      disc(g, 0xfff7e0, i * 0.07, 0.11 + (i % 2) * 0.03, -0.24, 0.036, 0.14, 0.042, 7).rotation.x = 1.571;
    }
    box(g, gold, 0, 0.13, 0, 0.36, 0.13, 0.06, 0.02);
  },
  leaf(g) {
    for (let i = 0; i < 6; i++) leaf(g, [0x2e9e4c, 0x7fd158, 0x4cb851][i % 3], Math.sin(i * 1.05) * 0.13, 0.1 + i * 0.02, Math.cos(i * 1.05) * 0.13, i * 1.05, 1);
  },
  yuzu(g) {
    ball(g, 0xffc21c, -0.09, 0.2, 0.02, 0.2, 0.18, 0.2);
    ball(g, 0xffd445, 0.17, 0.15, -0.06, 0.15, 0.14, 0.15);
    leaf(g, 0x3fa35a, -0.05, 0.38, 0, 0.9, 0.7);
  },
  mochi(g) {
    for (const [x, z, c] of [[-0.15, 0.08, 0xffc4d6], [0.15, 0.08, 0xfffaf0], [0, -0.14, 0xb9e08c]]) ball(g, c, x, 0.13, z, 0.16, 0.12, 0.16);
  },
  seared(g) {
    seared(g, 0, 0.12, 0);
  },
  dumpling(g) {
    dumpling(g, -0.11, -0.1, 0.3, false, 0.9);
    dumpling(g, 0.1, 0.13, -0.2, false, 0.9);
  },
  potsticker(g) {
    dumpling(g, -0.11, -0.1, 0.3, true, 0.9);
    dumpling(g, 0.1, 0.13, -0.2, true, 0.9);
  },
  matcha(g) {
    disc(g, 0x3a3150, 0, 0.15, 0, 0.33, 0.25, 0.2);
    disc(g, 0x86c93f, 0, 0.275, 0, 0.3, 0.02);
    hoop(g, 0xb8e56f, 0, 0.288, 0, 0.15, 0.022);
  },
  tea(g) {
    disc(g, cream, 0, 0.17, 0, 0.25, 0.3, 0.19);
    hoop(g, gold, 0, 0.315, 0, 0.245, 0.02);
    disc(g, 0xffb52b, 0, 0.312, 0, 0.225, 0.014);
    slice(g, 0.05, 0.335, 0.03, 0.9);
  },
  // Four rolls on a dark slate, each with its own bright center.
  maki(g) {
    box(g, 0x24344d, 0, 0.04, 0, 0.92, 0.075, 0.56, 0.03);
    [[-0.27, 0.1, 0xff7a45], [0, 0.1, 0x7fd158], [0.27, 0.1, 0xff7a45], [-0.14, -0.14, 0xffc21c], [0.14, -0.14, 0x9a59b5]].forEach(([x, z, c]) => {
      disc(g, 0x17353a, x, 0.17, z, 0.128, 0.19, 0.128, 14);
      disc(g, 0xffffff, x, 0.268, z, 0.106, 0.014, 0.106, 14);
      disc(g, c, x, 0.278, z, 0.052, 0.014, 0.052, 10);
    });
    leaf(g, 0x8c4fa3, 0.36, 0.13, -0.16, 0.6, 0.9);
    leaf(g, 0x3fa35a, -0.36, 0.13, -0.15, -0.7, 0.9);
  },
  gyoza(g) {
    dish(g, 0x2f7fa3, cream, 0.47);
    for (let i = -1; i <= 1; i++) dumpling(g, i * 0.2, 0.02 - Math.abs(i) * 0.03, 1.571 - i * 0.16, true, 0.86);
    disc(g, 0x4a2030, 0.33, 0.12, 0.24, 0.1, 0.07, 0.08);
    for (let i = 0; i < 8; i++) disc(g, 0x54b948, Math.sin(i * 2.4) * 0.23, 0.29, Math.cos(i * 2.4) * 0.11, 0.024, 0.018, 0.024, 6);
  },
  grill(g) {
    box(g, 0x3c4a5e, 0, 0.045, 0, 0.94, 0.08, 0.54, 0.04);
    ball(g, cream, -0.28, 0.13, 0, 0.17, 0.1, 0.18);
    seared(g, 0.13, 0.17, 0, 0.88);
    slice(g, 0.1, 0.285, 0.04);
    slice(g, 0.26, 0.28, -0.03, 0.86);
    leaf(g, 0x3fa35a, -0.1, 0.2, -0.17, 0.5, 0.8);
  },
  // A tall glass: matcha, cream, matcha, and mochi on top.
  parfait(g) {
    disc(g, 0xdff6f2, 0, 0.03, 0, 0.2, 0.05);
    disc(g, 0x5fae35, 0, 0.13, 0, 0.17, 0.16, 0.12);
    disc(g, 0xfffaf0, 0, 0.25, 0, 0.2, 0.09, 0.17);
    disc(g, 0x86c93f, 0, 0.345, 0, 0.23, 0.1, 0.2);
    for (let i = 0; i < 9; i++) ball(g, i % 2 ? 0xfffaf0 : 0x9bd957, Math.sin(i * 0.9) * (0.15 - i * 0.014), 0.42 + i * 0.024, Math.cos(i * 0.9) * (0.15 - i * 0.014), 0.075, 0.05, 0.075);
    ball(g, 0xffc4d6, -0.13, 0.46, 0.09, 0.085, 0.075, 0.085);
    ball(g, 0xb9e08c, 0.14, 0.46, 0.07, 0.085, 0.075, 0.085);
    ball(g, red, 0, 0.66, 0, 0.055);
    box(g, 0xf0b55e, 0.12, 0.6, -0.08, 0.05, 0.36, 0.05, 0.02).rotation.z = -0.4;
  },
  // Two lacquer tiers with gold corners. The biggest plate in the book.
  imperial(g) {
    box(g, 0x5a1226, 0, 0.09, 0, 0.98, 0.18, 0.72, 0.05);
    box(g, gold, 0, 0.18, 0, 1, 0.03, 0.74, 0.03);
    box(g, 0x7c1a30, 0, 0.23, 0, 0.92, 0.09, 0.66, 0.04);
    for (const x of [-1, 1]) for (const z of [-1, 1]) ball(g, gold, x * 0.46, 0.21, z * 0.33, 0.05);
    box(g, gold, 0, 0.285, 0, 0.03, 0.05, 0.62);
    seared(g, -0.22, 0.33, 0.12, 0.6);
    slice(g, -0.24, 0.42, 0.14, 0.7);
    food(g, "tempura", 0.23, 0.26, 0.1).scale.setScalar(0.62);
    disc(g, cream, -0.22, 0.34, -0.19, 0.1, 0.14, 0.08);
    disc(g, 0xffb52b, -0.22, 0.41, -0.19, 0.088, 0.012);
    for (let i = 0; i < 3; i++) ball(g, [0xffc4d6, 0xfffaf0, 0xb9e08c][i], 0.1 + i * 0.13, 0.33, -0.2, 0.065, 0.055, 0.065);
  },
  ebi(g) {
    dish(g, 0x7c2b2b, gold, 0.47);
    ball(g, cream, -0.24, 0.16, 0.08, 0.16, 0.11, 0.16);
    for (let i = 0; i < 2; i++) {
      const s = food(g, "tempura", 0.12, 0.06 + i * 0.06, 0.12 - i * 0.2);
      s.scale.setScalar(0.72);
      s.rotation.y = 0.35 - i * 0.2;
    }
    leaf(g, 0x3fa35a, -0.2, 0.15, -0.22, 0.6, 0.9);
    disc(g, 0x4a2030, -0.34, 0.13, -0.1, 0.09, 0.06, 0.07);
  },
};
/** The tempura part and the tempura set share a name but not a plate. */
export const plated = (id) => (id === "tempura" ? "ebi" : id);
