import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const sculpts = {},
  textures = {};
let pending;
export async function prepare() {
  if (
    typeof document === "undefined" ||
    document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")
  )
    return;
  const url = (name) =>
    new URL("./pawsfury/" + name + "?v=" + (typeof __ART_VERSION__ === "undefined" ? "1" : __ART_VERSION__), document.baseURI).href;
  const loader = new T.TextureLoader();
  return (pending ??= Promise.allSettled([
    new GLTFLoader().loadAsync(url("sculpts.glb")).then((g) => {
      g.scene.traverse((n) => {
        if (n.isMesh) sculpts[n.name] = n.geometry;
      });
    }),
    ...["tile", "deck", "oak"].flatMap((key) =>
      ["diff", "nor", "arm"].map(async (suffix) => {
        const id = key + "-" + suffix;
        const t = await loader.loadAsync(url(id + ".webp"));
        t.wrapS = t.wrapT = T.RepeatWrapping;
        if (suffix === "diff") t.colorSpace = T.SRGBColorSpace;
        textures[id] = t;
      }),
    ),
  ]));
}

export function surface(key, rx, ry, color) {
  const mat = new T.MeshStandardMaterial({ color, roughness: 0.9 });
  for (const [type, suffix] of [
    ["map", "diff"],
    ["normalMap", "nor"],
    ["roughnessMap", "arm"],
  ]) {
    const src = textures[key + "-" + suffix];
    if (!src) continue;
    const t = src.clone();
    t.repeat.set(rx, ry);
    t.anisotropy = 4;
    mat[type] = t;
  }
  mat.normalScale.setScalar(0.58);
  return mat;
}

export const group = (parent, name, x = 0, y = 0, z = 0) => {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
};

const unit = {
  orb: new T.SphereGeometry(1, 16, 12),
  puff: new T.SphereGeometry(1, 10, 7),
  cube: new T.BoxGeometry(1, 1, 1),
  drum: new T.CylinderGeometry(1, 1, 1, 20),
  hex: new T.CylinderGeometry(1, 1, 1, 8),
  spike: new T.ConeGeometry(1, 1, 1, 10),
  gem: new T.OctahedronGeometry(1),
  hoop: new T.TorusGeometry(1, 0.041, 6, 48),
};
// Bake rigid pieces per bone into one indexed, vertex-coloured draw.
export function batch(parent, name, unlit = false) {
  const parts = [];
  const matrix = new T.Matrix4(),
    quat = new T.Quaternion();
  function add(shape, color, x, y, z, w, h, d, ax = 0, ay = 0, az = 0) {
    const source = typeof shape === "string" ? (sculpts[shape] ?? unit[shape] ?? unit.orb) : shape;
    const geo = source.clone();
    geo.deleteAttribute("uv");
    geo.deleteAttribute("tangent");
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
    quat.setFromEuler(new T.Euler(ax, ay, az));
    matrix.compose(new T.Vector3(x, y, z), quat, new T.Vector3(w, h, d));
    geo.applyMatrix4(matrix);
    const colorAttr = new Float32Array(geo.attributes.position.count * 3);
    const c = new T.Color(color);
    for (let i = 0; i < colorAttr.length; i += 3) c.toArray(colorAttr, i);
    geo.setAttribute("color", new T.BufferAttribute(colorAttr, 3));
    parts.push(geo);
  }
  function build() {
    const mat = unlit
      ? new T.MeshBasicMaterial({ vertexColors: true })
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.065 });
    const mesh = new T.Mesh(mergeGeometries(parts), mat);
    mesh.name = name;
    parent.add(mesh);
    parts.length = 0;
    return mesh;
  }
  return { add, build };
}

export function release(root) {
  const resources = new Set();
  root.traverse((n) => {
    if (n.geometry) resources.add(n.geometry);
    if (n.material) {
      resources.add(n.material);
      for (const t of Object.values(n.material)) if (t?.isTexture) resources.add(t);
    }
    if (n.skeleton) resources.add(n.skeleton);
    if (n.isInstancedMesh) resources.add(n);
  });
  for (const item of resources) item.dispose();
  root.removeFromParent();
}
