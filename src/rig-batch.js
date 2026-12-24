import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// One rigid influence per vertex. Keep the existing pivot hierarchy for
// animation, and leave equipment with independent visibility out of the skin.
// Source positions are in pivot space, so the inverse bind matrices are identity.
export function batchRig(root, include, material) {
  const parts = [], joints = [], meshes = [];
  root.traverse(node => {
    if (node.isMesh && include(node)) meshes.push(node);
  });
  for (const mesh of meshes) {
    const geo = mesh.geometry;
    // The baked rigs use quantized, interleaved attributes while the
    // procedural trim uses floats. Decode before baking the mesh transform.
    for (const name of ["position", "normal"]) {
      const attr = geo.attributes[name];
      if (!attr) { geo.computeVertexNormals(); continue; }
      if (attr.array instanceof Float32Array && !attr.isInterleavedBufferAttribute) continue;
      const decoded = new T.Float32BufferAttribute(new Float32Array(attr.count * 3), 3);
      for (let i = 0; i < attr.count; i++) decoded.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i));
      geo.setAttribute(name, decoded);
    }
    mesh.updateMatrix();
    geo.applyMatrix4(mesh.matrix);
    for (const name of Object.keys(geo.attributes))
      if (name !== "position" && name !== "normal" && name !== "color") geo.deleteAttribute(name);
    const { position, color } = geo.attributes;
    const rgb = new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
    const index = new T.Uint16BufferAttribute(new Uint16Array(position.count * 4), 4);
    const weight = new T.Float32BufferAttribute(new Float32Array(position.count * 4), 4);
    const tint = mesh.material.color;
    for (let i = 0; i < position.count; i++) {
      rgb.setXYZ(i, tint.r * color.getX(i), tint.g * color.getY(i), tint.b * color.getZ(i));
      index.setX(i, joints.length);
      weight.setX(i, 1);
    }
    geo.setAttribute("color", rgb);
    geo.setAttribute("skinIndex", index);
    geo.setAttribute("skinWeight", weight);
    if (!geo.index) geo.setIndex(Array.from({ length: position.count }, (_, i) => i));
    joints.push(mesh.parent);
    parts.push(geo);
    mesh.removeFromParent();
    mesh.material.dispose();
  }
  const skin = new T.SkinnedMesh(mergeGeometries(parts), material);
  for (const part of parts) part.dispose();
  skin.bind(new T.Skeleton(joints, joints.map(() => new T.Matrix4())), new T.Matrix4());
  // Avoid recomputing a skinned bounding sphere by walking every vertex.
  skin.frustumCulled = false;
  root.add(skin);
  return skin;
}
