import * as T from "three";
import { hazeTexture } from "./surfaces.js";

// Two contact strips per car. Each sample stores the actual tyre position,
// including chassis yaw. Discontinuities (airtime, braking gaps, restarts)
// break the strip instead of drawing a black line across the table.
function prints(scene, drivers) {
  const capacity = 66,
    count = capacity * 2 * drivers,
    indices = [];
  const xyz = new T.BufferAttribute(new Float32Array(count * 12), 3);
  const rgba = new T.BufferAttribute(new Float32Array(count * 16), 4);
  for (let i = 0; i < count * 4; i += 4) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", xyz.setUsage(T.DynamicDrawUsage));
  geo.setAttribute("color", rgba.setUsage(T.DynamicDrawUsage));
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  mesh.material.forceSinglePass = true;
  mesh.name = "Fading skid marks";
  mesh.frustumCulled = false;
  scene.add(mesh);
  const p = new T.Vector3(),
    last = Array.from({ length: drivers * 2 }, () => ({ point: new T.Vector3(), marked: false, at: 0 }));
  const age = new Float32Array(count);
  const heat = new Float32Array(count);
  let frame = 0,
    changed = false;
  function reset() {
    last.forEach((o) => {
      o.marked = false;
    });
    frame = 0;
    changed = false;
    age.fill(-1000);
    rgba.array.fill(0);
    geo.setDrawRange(0, 0);
  }
  reset();
  function record(tick, c, car) {
    const hot = c.air <= 0 && !c.finishAt && (c.drift > 0.07 || c.stun > 0 || (c.brake && c.speed > 10));
    for (let i = 0; i < 2; i++) {
      const n = c.slot * 2 + i,
        prev = last[n];
      if (!hot) {
        prev.marked = false;
        continue;
      }
      p.set(i === 0 ? -0.53 : 0.53, 0.002, 0.713)
        .applyQuaternion(car.quaternion)
        .add(car.position);
      if (prev.marked && tick > prev.at && tick - prev.at < 5 && p.distanceToSquared(prev.point) < 4) {
        const a = prev.point,
          b = p;
        const span = 0.067 / Math.max(0.018, Math.hypot(a.x - b.x, a.z - b.z));
        const dx = (b.z - a.z) * span,
          dz = (a.x - b.x) * span;
        const j = (frame % capacity) * drivers * 2 + n,
          v = j * 4;
        xyz.setXYZ(v, a.x + dx, a.y, a.z + dz);
        xyz.setXYZ(v + 1, a.x - dx, a.y, a.z - dz);
        xyz.setXYZ(v + 2, b.x + dx, b.y, b.z + dz);
        xyz.setXYZ(v + 3, b.x - dx, b.y, b.z - dz);
        changed = true;
        age[j] = tick;
        heat[j] = c.stun ? 0.66 : 0.23 + 0.23 * c.drift;
      }
      prev.marked = true;
      prev.at = tick;
      prev.point.copy(p);
    }
  }
  function draw(tick) {
    let active = false;
    for (let j = 0; j < count; j++) {
      if (age[j] < 0) continue;
      const left = Math.max(0, 1 - (tick - age[j]) / capacity);
      if (left <= 0) age[j] = -1000;
      else active = true;
      for (let i = j * 4; i < j * 4 + 4; i++) rgba.setXYZW(i, 0.031, 0.013, 0.024, heat[j] * left * left);
    }
    geo.setDrawRange(0, active ? count * 6 : 0);
    if (active) rgba.needsUpdate = true;
    if (changed) xyz.needsUpdate = true;
    changed = false;
    frame++;
  }
  return { record, draw, reset };
}

export function wake(scene, models, reduced) {
  const marks = prints(scene, models.length);
  // Keep the jets in their own car's space. In split-screen a trailing car can
  // be visible to one camera but need to be hidden from the other.
  const material = new T.PointsMaterial({
    map: hazeTexture(),
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    size: 0.91,
    depthWrite: false,
  });
  const jets = models.map(({ car }) => {
    const mesh = car.getObjectByName("toy-flame");
    mesh.material.blending = T.AdditiveBlending;
    mesh.material.color.setScalar(1.48);
    const xyz = [],
      rgb = [];
    for (const [x, y, z, , hue] of mesh.userData.ports) {
      const tint = new T.Color(hue);
      for (const [offset, strength] of [
        [0.12, 2.54],
        [0.49, 0.93],
      ]) {
        xyz.push(x, y, z + offset);
        const g = strength * (reduced ? 0.52 : 1);
        rgb.push(tint.r * g, tint.g * g, tint.b * g);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    const glow = new T.Points(geometry, material);
    glow.name = "Turbo afterglow";
    glow.renderOrder = 3;
    car.add(glow);
    return glow;
  });
  let previous = -1;
  function reset() {
    previous = -1;
    for (const jet of jets) jet.visible = false;
    marks.reset();
  }
  reset();
  return {
    reset,
    step(cars, tick) {
      for (const c of cars) {
        if (previous !== tick) marks.record(tick, c, models[c.slot].car);
        jets[c.slot].visible = c.boost > 0 && !c.finishAt;
      }
      if (previous !== tick) marks.draw(tick);
      previous = tick;
    },
  };
}
