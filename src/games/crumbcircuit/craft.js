import * as T from "three";
import { block, ball, fuse, lathe, place, tint, tube } from "./toys-shape.js";
import { hazeTexture } from "./surfaces.js";

export const PI = Math.PI,
  turn = PI * 2;
export const YELLOW = "#fbbd32",
  INK = "#192944",
  MILK = "#fff3cd",
  PINK = "#ff6578",
  TEAL = "#19ada8",
  LEAF = "#52a85d";
const mat = (x, y, z, angle, scale) =>
  new T.Matrix4().compose(
    new T.Vector3(x, y, z),
    new T.Quaternion().setFromEuler(new T.Euler(...(Array.isArray(angle) ? angle : [0, angle, 0]), "YXZ")),
    new T.Vector3(scale, scale, scale),
  );

// Bake the set by finish, so a breakfast table with hundreds of little details
// costs a few material passes. Moving pieces stay separate from the scenery.
export function workshop(parent, high, name) {
  const opaque = new Map(),
    shadows = [];
  const one = new T.Matrix4();
  function tools(frame = one) {
    function add(g, color, position, rotation, scale = 1, finish = "paint") {
      tint(g, color);
      if (position) place(g, position, rotation, scale);
      g.applyMatrix4(frame);
      const group = opaque.get(finish) ?? [];
      group.push(g);
      opaque.set(finish, group);
    }
    function shadow(x, y, z, w, d, a = 0.58) {
      const g = new T.PlaneGeometry(w, d)
        .rotateX(-PI / 2)
        .translate(x, y, z)
        .applyMatrix4(frame);
      const color = g.getAttribute("position").count;
      const tones = new Float32Array(color * 4);
      for (let i = 0; i < color; i++) tones.set([0.064, 0.024, 0.032, a], i * 4);
      g.setAttribute("color", new T.Float32BufferAttribute(tones, 4));
      shadows.push(g);
    }
    return {
      add,
      shadow,
      group: (x = 0, y = 0, z = 0, angle = 0, scale = 1) =>
        tools(frame.clone().multiply(mat(x, y, z, angle, scale))),
      box: (color, x, y, z, w, h, d, r = 0, angle = 0, m) =>
        add(
          r > 0 ? block(w, h, d, Math.min(w / 2, h / 2, d / 2, r), 3) : new T.BoxGeometry(w, h, d),
          color,
          [x, y, z],
          Array.isArray(angle) ? angle : [0, angle, 0],
          1,
          m,
        ),
      oval: (color, x, y, z, w, h = w, d = w, angle = 0, m, n = high ? 14 : 10) =>
        add(
          ball(1, n, Math.max(5, Math.round(n * 0.68))),
          color,
          [x, y, z],
          Array.isArray(angle) ? angle : [0, angle, 0],
          [w, h, d],
          m,
        ),
      cyl: (color, x, y, z, r, h, base = r, m, n = high ? 24 : 16, angle) =>
        add(new T.CylinderGeometry(r, base, h, n), color, [x, y, z], angle, 1, m),
      ring: (color, x, y, z, r, t, rot = [-PI / 2, 0, 0], m, n = high ? 28 : 20) =>
        add(new T.TorusGeometry(r, t, high ? 7 : 5, n), color, [x, y, z], rot, 1, m),
      pot: (color, x, y, z, profile, m, n = high ? 32 : 22) =>
        add(lathe(profile, n), color, [x, y, z], undefined, 1, m),
      line: (color, path, r, m, n = 14) => add(tube(path, r, n, high ? 7 : 5), color, null, null, 1, m),
    };
  }
  function finish() {
    const properties = {
      paint: { roughness: 0.55 },
      satin: { roughness: 0.33, metalness: 0.08 },
      metal: { roughness: 0.24, metalness: 0.7 },
      felt: { roughness: 0.9 },
      syrup: { roughness: 0.18, metalness: 0.11 },
      shade: { roughness: 0.83 },
    };
    for (const [key, parts] of opaque) {
      const material =
        key === "light"
          ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
          : new T.MeshStandardMaterial({ vertexColors: true, ...properties[key] });
      const mesh = new T.Mesh(fuse(parts), material);
      mesh.name = name + " / " + key;
      mesh.castShadow = high && !["light", "shade"].includes(key);
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    if (shadows.length) {
      const shade = new T.Mesh(
        fuse(shadows),
        new T.MeshBasicMaterial({
          map: hazeTexture(),
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      );
      shade.name = name + " / ambient shadows";
      shade.renderOrder = 1;
      parent.add(shade);
    }
    opaque.clear();
    shadows.length = 0;
  }
  return { ...tools(), finish };
}

export const inLane = (kit, track, d, x = 0, lift = 0, angle = 0, scale = 1) => {
  const p = track.sample(d, x, lift);
  return kit.group(p.x, p.y, p.z, [Math.atan(p.slope), p.yaw, 0]).group(0, 0, 0, angle, scale);
};
