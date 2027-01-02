import * as T from "three";
import { INK, MILK, PI, turn, workshop } from "./craft.js";
import { poseToy } from "./toys.js";

// Prepare the finish photo on the home straight with the rest of the track.
// The stand stays hidden until posePodium brings the actual cars onto it.
export function makePodium(scene, track, two, high) {
  const stand = new T.Group();
  stand.name = "Collector's plinth";
  stand.visible = false;
  const p = track.sample(-4);
  stand.position.set(p.x, p.y + 0.035, p.z);
  stand.rotation.y = p.yaw;
  scene.add(stand);
  const kit = workshop(stand, high, "Finish");
  const radius = two ? 2.4 : 1.65;
  const gold = "#ffc560",
    red = "#b32734";
  kit.shadow(0, -0.02, 0, radius * 3.1, radius * 3.1);
  kit.cyl(INK, 0, 0.085, 0, radius, 0.17, radius + 0.037, "satin", 80);
  kit.cyl(red, 0, 0.28, 0, radius - 0.03, 0.31, radius, "satin", 80);
  kit.cyl("#242e4c", 0, 0.47, 0, radius, 0.115, radius, "satin", 80);
  for (const height of [0.13, 0.426, 0.524])
    kit.ring(gold, 0, height, 0, radius, 0.024, undefined, "metal", 80);
  kit.ring("#e84a31", 0, 0.53, 0, radius - 0.076, 0.012, undefined, "satin", 80);
  // A billiard-green felt top with a hand-sewn hem.
  kit.cyl("#1f6b66", 0, 0.528, 0, radius - 0.1, 0.012, radius - 0.1, "felt", 80);
  for (let i = 0; i < 72; i++) {
    const a = (turn * i) / 72,
      r = radius - 0.19;
    kit.oval("#ffe3a4", Math.sin(a) * r, 0.5345, Math.cos(a) * r, 0.034 + r * 0.008, 0.0035, 0.009, [0, a, 0], "fabric", 6);
  }
  for (let i = 3; i < 54; i++) {
    const a = (turn * i) / 56,
      r = radius - 0.006;
    const edge = kit.group(Math.sin(a) * r, 0.278, Math.cos(a) * r, a);
    edge.oval(i % 2 ? gold : MILK, 0, 0, 0, 0.042, 0.042, 0.026, 0, i % 2 ? "metal" : "bulb", 8);
  }
  const crest = kit.group(0, 0.29, radius + 0.015);
  crest.oval(INK, 0, 0, 0, 0.355, 0.221, 0.042);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      crest.box(
        gold,
        side * (0.43 + 0.03 * i),
        0.065 * i - 0.065,
        0,
        0.26 + i * 0.064,
        0.051,
        0.035,
        0.01,
        0,
        "metal",
      );
    const flag = kit.group(side * radius * 0.79, 0, -radius * 0.57, [0, side * -0.3, -side * 0.16]);
    flag.cyl(gold, 0, 1.18, 0, 0.02, 2.38, 0.028, "metal", 10);
    flag.oval(gold, 0, 2.39, 0, 0.062, 0.062, 0.062, 0, "metal");
    // Lay two-sided checks on a curled cloth instead of using a flat decal.
    for (let x = 0; x < 6; x++)
      for (let y = 0; y < 4; y++) {
        const a = x * 0.97;
        flag.box(
          (x + y) % 2 ? INK : MILK,
          side * (0.077 + 0.135 * x),
          2.21 - 0.133 * y - 0.054 * Math.sin(a * 0.58),
          0.068 * Math.sin(a),
          0.149,
          0.139,
          0.014,
          0,
          [0, -side * 0.445 * Math.cos(a), -side * 0.21 * Math.cos(a * 0.58)],
          "fabric",
        );
      }
  }
  const badge = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (PI * i) / 5,
      r = i % 2 ? 0.088 : 0.19;
    const x = Math.sin(a) * r,
      y = Math.cos(a) * r;
    if (i === 0) badge.moveTo(x, y);
    else badge.lineTo(x, y);
  }
  badge.closePath();
  const medal = new T.ExtrudeGeometry(badge, {
    depth: 0.021,
    bevelSegments: 2,
    bevelSize: 0.009,
    bevelThickness: 0.009,
  });
  crest.add(medal, "#ffd34d", [0, -0.013, 0.043], undefined, 1, "satin");
  kit.finish();
  return stand;
}

// The photo is rendered once and on resize. Keep the optical axis on the
// faces and shift the projection to reserve space for the result controls.
export function posePodium(stand, fleet, view, two, canvas) {
  stand.visible = true;
  const seats = two ? 2 : 1;
  for (let i = 0; i < fleet.length; i++) {
    const { car, shadow } = fleet[i];
    car.visible = shadow.visible = i < seats;
    if (i >= seats) continue;
    const side = two ? (i === 0 ? -1 : 1) : 0;
    car.position
      .set(side * 1.102, 0.545, 0)
      .applyQuaternion(stand.quaternion)
      .add(stand.position);
    car.rotation.set(0, stand.rotation.y + PI + (two ? -side * 0.414 : 0.665), 0);
    poseToy(car, { roll: 0, steer: side ? -0.16 * side : 0.25, brake: 0, boost: 0, time: 1.6 });
    shadow.position.copy(car.position);
    shadow.position.y -= 0.008;
    shadow.quaternion.copy(car.quaternion);
    shadow.scale.setScalar(1);
    shadow.material.uniforms.uBody.value.setW(0.54);
    shadow.material.uniforms.uBody.value.z = 0.43;
    shadow.material.uniforms.uGrip.value = 0.52;
  }
  const w = canvas.clientWidth || 1,
    h = canvas.clientHeight || 1;
  const stacked = h >= w;
  const available = stacked ? w : Math.max(w * 0.36, w - Math.min(Math.max(302, 0.47 * w), 484) - 26);
  const band = stacked ? Math.max(152, Math.min(h * 0.42, h - 492)) : h;
  const top = stacked ? 48 : Math.min(46, h * 0.095);
  const gutter = !stacked && w <= 600 ? 40 : 0;
  const height = Math.max(
    ((two ? 5.84 : 4.57) * h) / Math.max(1, available - gutter),
    ((two ? 3.92 : 3.65) * h) / Math.max(90, band - top),
  );
  const focus = stand.position.clone();
  focus.y += 1.135;
  view.position.set(0, 1.64, 6.42).applyQuaternion(stand.quaternion).add(focus);
  view.lookAt(focus);
  view.near = 0.086;
  view.far = 235;
  view.fov = (2 * Math.atan(height / (2 * view.position.distanceTo(focus))) * 180) / PI;
  view.updateProjectionMatrix();
  view.projectionMatrix.elements[8] = 1 - (available + gutter) / w;
  view.projectionMatrix.elements[9] = (2 * top + 0.915 * (band - top)) / h - 1;
  view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
}
