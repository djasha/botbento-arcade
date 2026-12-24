// The model viewer keeps the original hierarchy. In play each piece is rigidly
// attached to one joint, so the whole sprite takes one colour and one depth draw.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { dress } from "./shaders.js";

export function bindSprite(rig, U) {
  const joints = [], pieces = [], { materials, hero } = rig;
  rig.root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry, n = g.attributes.position.count, id = joints.length;
    const indices = new Uint16Array(n * 4), weights = new Uint8Array(n * 4);
    const surface = new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4);
    const m = o.material;
    for (let i = 0; i < n; i++) {
      indices[4 * i] = id;
      weights[4 * i] = 1;
      surface.setXYZW(i, m.roughness, m.metalness, +(m === materials.skin), +(m === materials.glow));
    }
    g.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    g.setAttribute("surface", surface);
    joints.push(o); pieces.push(g);
    o.visible = false;
  });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  dress(mat, U, hero ? "#a5fff0" : "#ffd08a", .85);
  const dressShader = mat.onBeforeCompile;
  mat.customProgramCacheKey = () => "mosslight-rig";
  mat.onBeforeCompile = shader => {
    dressShader(shader);
    shader.uniforms.skinLight = { value: materials.skin.emissive };
    shader.uniforms.lampLight = { value: materials.glow.emissive };
    shader.vertexShader = "attribute vec4 surface; varying vec4 vSurface;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface;");
    shader.fragmentShader = "varying vec4 vSurface; uniform vec3 skinLight, lampLight;\n" + shader.fragmentShader
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vSurface.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurface.y;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += skinLight * vSurface.z + lampLight * vSurface.w;");
  };
  const mesh = new THREE.SkinnedMesh(mergeGeometries(pieces), mat);
  // Input vertices are already in joint space. The transforms of hidden
  // source nodes still follow the actor, including its squash and stretch.
  mesh.bind(new THREE.Skeleton(joints, joints.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = rig.id + " skin";
  const lamp = materials.glow.emissive.clone(), skin = materials.skin.emissive.clone();
  mesh.onBeforeRender = () => {
    materials.glow.emissive.copy(lamp).multiplyScalar(materials.glow.emissiveIntensity);
    materials.skin.emissive.copy(skin).multiplyScalar(materials.skin.emissiveIntensity);
  };
  return mesh;
}

// Merge consecutive depth slices. Each eye can select a contiguous range of
// indices without rewriting or uploading the static vertex buffers.
export function landscape(root, group, cameraPasses, shadow = false, aqueduct = false) {
  const slices = group.children.sort((a, b) => b.userData.depth - a.userData.depth);
  if (!slices.length) return;
  const geometry = mergeGeometries(slices.map(m => m.geometry));
  const m = new THREE.Mesh(geometry, slices[0].material);
  m.name = shadow ? "Arches and columns" : "Landscape";
  m.receiveShadow = true; m.castShadow = shadow; m.frustumCulled = false;
  root.add(m);
  let offset = 0;
  const spans = slices.map(piece => {
    const start = offset;
    offset += piece.geometry.index.count;
    piece.geometry.dispose();
    return { start, end: offset, z: piece.userData.depth };
  });
  cameraPasses.push(camera => {
    const z = camera.position.z;
    // Show the landing across the long, open barge run from its launch.
    const far = shadow ? 54 : aqueduct && z < -38 ? 76 : 46;
    let start = offset, end = 0;
    for (const slice of spans) {
      if (slice.z > z + 6 || slice.z < z - far) continue;
      start = Math.min(start, slice.start);
      end = slice.end;
    }
    geometry.setDrawRange(start, Math.max(0, end - start));
    m.visible = end > start;
  });
}

// Compact the visible instances for each eye. Only the prefix is uploaded.
export function scatter(root, cameraPasses, name, geo, mat, list, distance) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  mesh.name = name; mesh.frustumCulled = false; mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (list[0][1]) {
    mesh.setColorAt(0, list[0][1]);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  geo.computeBoundingSphere();
  for (const item of list) {
    const bound = geo.boundingSphere.clone().applyMatrix4(item[0]);
    bound.radius += .45;
    item.push(bound);
  }
  root.add(mesh);
  cameraPasses.push((camera, frustum) => {
    let count = 0;
    for (const [matrix, color, sphere] of list) {
      if (camera.position.distanceToSquared(sphere.center) > distance * distance || !frustum.intersectsSphere(sphere)) continue;
      mesh.setMatrixAt(count, matrix);
      if (color) mesh.setColorAt(count, color);
      count++;
    }
    mesh.visible = count > 0; mesh.count = count;
    if (!count) return;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, count * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(0, count * 3);
      mesh.instanceColor.needsUpdate = true;
    }
  });
}

// One multi-draw for independent moving pieces, retaining per-piece frustum
// culling. Three also supplies a normal draw fallback without WEBGL_multi_draw.
export function machinery(root, stone, cameraPasses) {
  const moving = [], giant = [];
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || o.isBatchedMesh) return;
    if (o.material !== stone || o.isInstancedMesh || o.userData.growing || o.name) {
      o.castShadow = o.name === "Arches and columns";
      return;
    }
    let parent = o;
    while (parent && parent.name !== "Guardian") parent = parent.parent;
    (parent ? giant : moving).push(o);
  });
  for (const parts of [moving, giant]) {
    if (!parts.length) continue;
    const shadow = parts === giant;
    const mesh = new THREE.BatchedMesh(parts.length,
      parts.reduce((n, o) => n + o.geometry.attributes.position.count, 0),
      parts.reduce((n, o) => n + o.geometry.index.count, 0), stone);
    mesh.name = shadow ? "Guardian stone" : "Mechanisms";
    mesh.frustumCulled = false;
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    const items = parts.map(o => {
      if (o.matrixWorld.determinant() < 0) {
        // The right moon door is mirrored. BatchedMesh cannot flip its winding.
        const a = o.geometry.index.array;
        for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
      }
      const id = mesh.addInstance(mesh.addGeometry(o.geometry));
      const sphere = o.geometry.boundingSphere;
      o.visible = false;
      return { id, o, sphere };
    });
    root.add(mesh);
    const bound = new THREE.Sphere();
    cameraPasses.push(camera => {
      let any = false;
      for (const { id, o, sphere } of items) {
        bound.copy(sphere).applyMatrix4(o.matrixWorld);
        let show = camera.position.distanceTo(bound.center) < (shadow ? 160 : 40) + bound.radius;
        for (let p = o.parent; show && p !== root; p = p.parent) show = p.visible;
        mesh.setVisibleAt(id, show);
        if (show) { mesh.setMatrixAt(id, o.matrixWorld); any = true; }
      }
      mesh.visible = any;
    });
  }
}

// Identical crystals share geometry, with independent heat and colour.
export function lanterns(root, cameraPasses) {
  const sets = new Map(), nearby = [];
  root.traverse(o => {
    if (o.userData.lamp) {
      const name = o.userData.lamp.replace(/guardian_eye[LR]/, "guardian_eye");
      if (!sets.has(name)) sets.set(name, []);
      sets.get(name).push(o);
    } else if (o.isMesh && (o.material.uniforms?.uFill || o.material.uniforms?.uGrow ||
      o.material.uniforms?.uShore || o.userData.growing || o.name.startsWith("lantern") ||
      (o.isInstancedMesh && !o.name))) nearby.push(o);
  });
  const bound = new THREE.Sphere();
  for (const [name, parts] of sets) {
    if (parts.length === 1) {
      if (!name.startsWith("guardian")) nearby.push(parts[0]);
      continue;
    }
    const first = parts[0], g = first.geometry, mesh = new THREE.InstancedMesh(g, first.material, parts.length);
    mesh.name = name; mesh.frustumCulled = false;
    const heat = new THREE.InstancedBufferAttribute(new Float32Array(parts.length * 2), 2);
    g.setAttribute("heat", heat);
    for (const p of parts) p.visible = false;
    root.add(mesh);
    cameraPasses.push((camera, frustum) => {
      let count = 0;
      for (const p of parts) {
        bound.copy(g.boundingSphere).applyMatrix4(p.matrixWorld);
        if ((!name.startsWith("guardian") && camera.position.distanceToSquared(bound.center) > 40 ** 2) || !frustum.intersectsSphere(bound)) continue;
        let show = true;
        for (let parent = p.parent; show && parent !== root; parent = parent.parent) show = parent.visible;
        if (!show) continue;
        const u = p.material.uniforms;
        mesh.setMatrixAt(count, p.matrixWorld); mesh.setColorAt(count, u.uColor.value);
        heat.setXY(count, u.uIdle.value, u.uPower.value); count++;
      }
      mesh.visible = count > 0; mesh.count = count;
      if (count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = heat.needsUpdate = true;
    });
    mesh.setColorAt(0, first.material.uniforms.uColor.value);
  }
  for (const o of nearby) if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  cameraPasses.push(camera => {
    for (const o of nearby) {
      bound.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      o.layers.mask = camera.position.distanceTo(bound.center) < 36 + bound.radius ? 1 : 0;
    }
  });
}

// Static falls differ in length and speed. Bake those into vertices and keep
// only the independently opening sluice and tide lift on their own uniforms.
export function waterfalls(root) {
  const groups = new Map();
  for (const m of root.children) {
    const u = m.material?.uniforms;
    if (!u?.uSolid || u.uAmount.value !== 1 || u.uSpeed.value < 0) continue;
    const key = u.uTint.value.getHex() + "/" + u.uSpeed.value + "/" + u.uSolid.value;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geometries = list.map(o => {
      const geo = o.geometry, scale = o.material.uniforms.uScale.value;
      o.updateMatrix(); geo.applyMatrix4(o.matrix);
      const attr = new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2);
      for (let i = 0; i < attr.count; i++) attr.setXY(i, scale.x, scale.y);
      geo.setAttribute("waterScale", attr);
      root.remove(o);
      return geo;
    });
    const m = new THREE.Mesh(mergeGeometries(geometries), list[0].material);
    m.material.defines = { MERGED_FALL: 1 };
    m.renderOrder = list[0].renderOrder; root.add(m);
    for (const g of geometries) g.dispose();
    for (let i = 1; i < list.length; i++) list[i].material.dispose();
  }
}
