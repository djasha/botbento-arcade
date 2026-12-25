import * as T from "three";
import { rigid } from "./assets.js";

export function capacity(shapes) {
  let vertices = 0, indices = 0;
  for (const g of shapes) {
    vertices = Math.max(vertices, g.attributes.position.count);
    indices = Math.max(indices, g.index.count);
  }
  return { vertices, indices };
}

// A small fixed cast of pivots with interchangeable vertex-painted parts.
// Only repack on costume or food changes. Walking, waving, sliding and tossing
// all use the same bone matrices as the chefs, with no multi-draw extension.
export function movingParts(parent, name, parts, material) {
  let vertices = 0, indices = 0;
  for (const part of parts) {
    vertices += part.capacity.vertices;
    indices += part.capacity.indices;
  }
  const geo = new T.BufferGeometry();
  const keys = ["position", "normal", "color"];
  for (const key of keys) geo.setAttribute(key, new T.BufferAttribute(new Float32Array(vertices * 3), 3));
  const joint = new T.BufferAttribute(new Uint16Array(vertices * 4), 4);
  geo.setAttribute("skinIndex", joint);
  // The rigid shader reads only the joint index, but Three's CPU bounds
  // and raycasting still expect a valid unit weight on each vertex.
  const weight = new T.BufferAttribute(new Uint8Array(vertices * 4), 4);
  for (let i = 0; i < vertices; i++) weight.setX(i, 1);
  geo.setAttribute("skinWeight", weight);
  const index = new T.BufferAttribute(vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), 1);
  geo.setIndex(index);
  const mesh = new T.SkinnedMesh(geo, rigid(material));
  mesh.name = name;
  mesh.boundingSphere = new T.Sphere(new T.Vector3(), 16);
  mesh.frustumCulled = false;
  mesh.bind(new T.Skeleton(parts.map(p => p.node), parts.map(() => new T.Matrix4())), new T.Matrix4());
  parent.add(mesh);
  const active = new Array(parts.length);
  function update() {
    let changed = false;
    for (let i = 0; i < parts.length; i++) {
      const next = parts[i].geometry;
      if (active[i] !== next) {
        active[i] = next;
        changed = true;
      }
    }
    if (!changed) return;
    let n = 0, start = 0;
    for (let i = 0; i < active.length; i++) {
      const g = active[i];
      if (!g) continue;
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        geo.attributes[key].array.set(g.attributes[key].array, start * 3);
      }
      const end = start + g.attributes.position.count;
      for (let j = start; j < end; j++) joint.setX(j, i);
      const source = g.index.array;
      for (let j = 0; j < source.length; j++) index.array[n++] = start + source[j];
      start = end;
    }
    for (const key of keys) geo.attributes[key].needsUpdate = true;
    index.needsUpdate = joint.needsUpdate = true;
    geo.setDrawRange(0, n);
    mesh.visible = n > 0;
  }
  return { mesh, update };
}
