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
      ["diff", "nor"].map(async (suffix) => {
        const id = key + "-" + suffix;
        const t = await loader.loadAsync(url(id + ".webp"));
        t.wrapS = t.wrapT = T.RepeatWrapping;
        if (suffix === "diff") t.colorSpace = T.SRGBColorSpace;
        textures[id] = t;
      }),
    ),
  ]));
}

function texture(key, suffix, rx, ry) {
  const t = textures[key + "-" + suffix]?.clone();
  t?.repeat.set(rx, ry);
  if (t) t.anisotropy = 4;
  return t ?? null;
}
export function surface(key, rx, ry, color) {
  const mat = new T.MeshLambertMaterial({ color, map: texture(key, "diff", rx, ry), normalMap: texture(key, "nor", rx, ry) });
  mat.normalScale.setScalar(0.58);
  return mat;
}
/** The fighting floor fills most of the screen but never turns, so its lights reduce to three constant dot products. */
export function boards(key, rx, ry, color, light) {
  const map = texture(key, "diff", rx, ry),
    grain = texture(key, "nor", rx, ry);
  const lamp = (l) => new T.Color(l.color).multiplyScalar(l.power / Math.PI),
    from = (l) => new T.Vector3(...l.at).normalize();
  return new T.ShaderMaterial({
    defines: map && grain ? { GRAIN: "" } : {},
    uniforms: {
      map: { value: map }, grain: { value: grain }, tiles: { value: new T.Vector2(rx, ry) }, paint: { value: new T.Color(color) },
      key: { value: lamp(light.key) }, rim: { value: lamp(light.rim) }, keyAt: { value: from(light.key) }, rimAt: { value: from(light.rim) },
      above: { value: new T.Color(light.sky).multiplyScalar(light.fill / Math.PI) }, flare: { value: 0 },
      mist: { value: new T.Color(light.fog) }, haze: { value: light.haze },
    },
    vertexShader: `attribute vec3 sun; uniform vec2 tiles; varying vec2 at; varying vec3 shade; varying float depth;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        at = uv * tiles; shade = sun; depth = -eye.z;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `uniform sampler2D map, grain; uniform vec3 paint, key, rim, keyAt, rimAt, above, mist; uniform float flare, haze;
      varying vec2 at; varying vec3 shade; varying float depth;
      void main() {
        vec3 c = paint * shade, n = vec3(0., 1., 0.);
        #ifdef GRAIN
        c *= texture2D(map, at).rgb;
        vec3 bump = texture2D(grain, at).xyz * 2. - 1.;
        n = normalize(vec3(bump.x * .58, bump.z, -bump.y * .58));
        #endif
        c *= above + key * (1. + .63 * flare) * max(0., dot(n, keyAt)) + rim * (1. + flare) * max(0., dot(n, rimAt));
        gl_FragColor = vec4(mix(mist, c, exp(-haze * haze * depth * depth)), 1.);
        #include <colorspace_fragment>
      }`,
  });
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
  knob: new T.SphereGeometry(1, 8, 5),
  cube: new T.BoxGeometry(1, 1, 1),
  drum: new T.CylinderGeometry(1, 1, 1, 20),
  hex: new T.CylinderGeometry(1, 1, 1, 8),
  spike: new T.ConeGeometry(1, 1, 1, 10),
  gem: new T.OctahedronGeometry(1),
  loop: new T.TorusGeometry(1, 0.041, 4, 16),
  hoop: new T.TorusGeometry(1, 0.041, 6, 48),
};
// Bake rigid pieces per bone into one indexed, vertex-coloured draw.
// Pass a null color to keep a shape's own. `sway` marks cloth for `breeze`.
// With `thrift`, pieces only a few pixels wide use coarser shapes. Use it for scenery and small trim.
export function batch(parent, name, unlit = false, thrift = false) {
  const parts = [];
  const matrix = new T.Matrix4(),
    quat = new T.Quaternion();
  function add(shape, color, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, ax = 0, ay = 0, az = 0, sway = 0) {
    const reach = Math.max(w, d);
    if (thrift && reach < 0.17) {
      if (shape === "drum") shape = "hex";
      else if (shape === "orb" || shape === "puff") shape = reach < 0.14 ? "knob" : "puff";
    }
    const source = typeof shape === "string" ? (sculpts[shape] ?? unit[shape] ?? unit.orb) : shape;
    const geo = source.clone();
    geo.deleteAttribute("uv");
    geo.deleteAttribute("tangent");
    if (!geo.index) geo.setIndex(Array.from({ length: geo.attributes.position.count }, (_, i) => i));
    quat.setFromEuler(new T.Euler(ax, ay, az));
    matrix.compose(new T.Vector3(x, y, z), quat, new T.Vector3(w, h, d));
    geo.applyMatrix4(matrix);
    const count = geo.attributes.position.count;
    if (color !== null) {
      const colorAttr = new Float32Array(count * 3);
      const c = new T.Color(color);
      for (let i = 0; i < colorAttr.length; i += 3) c.toArray(colorAttr, i);
      geo.setAttribute("color", new T.BufferAttribute(colorAttr, 3));
    }
    if (sway && !geo.attributes.sway) geo.setAttribute("sway", new T.BufferAttribute(new Float32Array(count).fill(sway), 1));
    parts.push(geo);
  }
  function build() {
    if (parts.some((g) => g.attributes.sway))
      for (const g of parts)
        if (!g.attributes.sway) g.setAttribute("sway", new T.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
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

// Corners of the space the lobby and fight cameras move in, on any screen shape.
const eyes = [-9, 9].flatMap((x) => [[1.4, 5.9], [1.4, 14], [7.5, 4.2], [7.5, 15.5], [33, 39], [33, 51]].map(([y, z]) => new T.Vector3(x, y, z)));
/** Drop the faces of fixed scenery that no camera can see, and the vertices only they used. `covered` rejects more. */
export function cull(mesh, covered) {
  const { index, attributes } = mesh.geometry,
    { position, sway } = attributes;
  const [a, b, c, n, to] = Array.from({ length: 5 }, () => new T.Vector3());
  const slots = new Int32Array(position.count).fill(-1),
    kept = [],
    order = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(position, face[0]);
    n.subVectors(b.fromBufferAttribute(position, face[1]), a).cross(c.fromBufferAttribute(position, face[2]).sub(a)).normalize();
    // The margin covers a tilting deck and drifting clouds. Cloth bends, so it stays whole.
    if (!sway?.getX(face[0]) && eyes.every((eye) => to.subVectors(eye, a).normalize().dot(n) < -0.1)) continue;
    if (covered?.(a, b, c.fromBufferAttribute(position, face[2]))) continue;
    for (const v of face) {
      if (slots[v] < 0) slots[v] = kept.push(v) - 1;
      order.push(slots[v]);
    }
  }
  const geo = new T.BufferGeometry();
  for (const [name, attr] of Object.entries(attributes)) {
    const size = attr.itemSize,
      out = new Float32Array(kept.length * size);
    kept.forEach((v, i) => {
      for (let j = 0; j < size; j++) out[i * size + j] = attr.array[v * size + j];
    });
    geo.setAttribute(name, new T.BufferAttribute(out, size));
  }
  geo.setIndex(order);
  mesh.geometry.dispose();
  mesh.geometry = geo;
  return mesh;
}
/**
 * Fold a room's fixed lights into the vertex colours of its scenery, which then needs no lighting at all.
 * The fight camera keeps one pitch, so `gloss` can bake its highlights on lacquer and brass as well.
 */
export function bake(mesh, { key, rim, sky, ground, fill }, gloss = 0) {
  const { normal, color } = mesh.geometry.attributes,
    n = new T.Vector3(),
    total = new T.Color(),
    ambient = [new T.Color(ground), new T.Color(sky)];
  const lamps = [key, rim].map((l) => ({ color: new T.Color(l.color), power: l.power, from: new T.Vector3(...l.at).normalize() }));
  for (const l of lamps) l.half = l.from.clone().add(new T.Vector3(0, 0.574, 0.819)).normalize();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    total.lerpColors(ambient[0], ambient[1], 0.5 + 0.5 * n.y).multiplyScalar(fill);
    for (const l of lamps) {
      const k = l.power * (Math.max(0, n.dot(l.from)) + gloss * Math.max(0, n.dot(l.half)) ** 24);
      total.r += l.color.r * k;
      total.g += l.color.g * k;
      total.b += l.color.b * k;
    }
    color.setXYZ(i, (color.getX(i) * total.r) / Math.PI, (color.getY(i) * total.g) / Math.PI, (color.getZ(i) * total.b) / Math.PI);
  }
  mesh.geometry.deleteAttribute("normal");
  mesh.material.dispose();
  mesh.material = new T.MeshBasicMaterial({ vertexColors: true });
  return mesh;
}
/** Paint for jointed models. Every vertex follows exactly one joint, so read one matrix instead of blending four. */
export function lacquer() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.065 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <skinbase_vertex>", "#ifdef USE_SKINNING\nmat4 joint = bindMatrixInverse * getBoneMatrix(skinIndex.x) * bindMatrix;\n#endif")
      .replace("#include <skinnormal_vertex>", "#ifdef USE_SKINNING\nobjectNormal = (joint * vec4(objectNormal, 0.)).xyz;\n#endif")
      .replace("#include <skinning_vertex>", "#ifdef USE_SKINNING\ntransformed = (joint * vec4(transformed, 1.)).xyz;\n#endif");
  };
  mat.customProgramCacheKey = () => "paws-joint";
  return mat;
}
/** Cloth billows in the vertex stage, so sails share the hull's draw. Returns the clock to advance. */
export function breeze(mesh) {
  const clock = { value: 0 };
  mesh.material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = clock;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float sway;\nuniform float breeze;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed.z += sway * (0.17 * sin(breeze * 1.3 + position.x * 0.5) + 0.06 * sin(breeze * 2.9 - position.y * 1.9 + position.x));
        transformed.x += sway * 0.05 * sin(breeze * 1.1 + position.y * 0.8);`,
      );
  };
  mesh.material.customProgramCacheKey = () => "paws-breeze";
  return clock;
}

export function release(root) {
  const resources = new Set();
  root.traverse((n) => {
    if (n.geometry) resources.add(n.geometry);
    if (n.material) {
      resources.add(n.material);
      const inputs = Object.values(n.material.uniforms ?? {}).map((u) => u.value);
      for (const t of [...Object.values(n.material), ...inputs]) if (t?.isTexture) resources.add(t);
    }
    if (n.skeleton) resources.add(n.skeleton);
    if (n.isInstancedMesh) resources.add(n);
  });
  for (const item of resources) item.dispose();
  root.removeFromParent();
}
