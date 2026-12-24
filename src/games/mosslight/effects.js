// Light that moves: fireflies, sparks, haloes, the Harmony Link, mirror beams,
// ground rings and water ripples. One draw call per kind, no per-frame garbage.
import * as THREE from "three";
import { decal, halos, motes, ribbon, shafts } from "./shaders.js";
import { random } from "./masonry.js";

const { sin, cos, min, max, sqrt, PI } = Math, TAU = PI * 2;
export const SUN = [1, .52, .13], MOON = [.3, .95, .85], PEARL = [1, .8, .5], ROSE = [1, .5, .66];

export function createEffects(root, U, { high, reducedMotion }) {
  const COUNT = high ? 420 : 260, FIXED = 120, quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index; g.setAttribute("position", quad.attributes.position);
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage), hue = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("spot", spot); g.setAttribute("hue", hue); g.instanceCount = COUNT;
  const glow = new THREE.Mesh(g, halos(U));
  glow.frustumCulled = false; glow.renderOrder = 8; root.add(glow);

  // Slots 0..FIXED are placed by name each frame, the rest are sparks.
  let used = 0;
  const put = (i, x, y, z, size, c, k, phase) => { spot.setXYZW(i, x, y, z, size); hue.setXYZW(i, c[0] * k, c[1] * k, c[2] * k, phase); };
  const sparks = Array.from({ length: COUNT - FIXED }, () => ({ life: 0, span: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, drag: 1, fall: 0, size: .1, c: SUN }));
  let next = 0;
  const roll = random(77);
  function spark(x, y, z, o = {}) {
    const p = sparks[next]; next = (next + 1) % sparks.length;
    const a = roll(0, TAU), s = (o.speed ?? 2) * roll(.4, 1);
    p.x = x + cos(a) * (o.ring ?? 0); p.y = y + roll(0, o.high ?? 0); p.z = z + sin(a) * (o.ring ?? 0);
    p.vx = cos(a) * s; p.vz = sin(a) * s; p.vy = roll(.3, 1) * (o.up ?? 2);
    p.life = p.span = (o.life ?? .8) * roll(.7, 1.3); p.size = (o.size ?? .14) * roll(.6, 1.3); p.fall = o.fall ?? 3; p.drag = o.drag ?? 2.2; p.c = o.color ?? SUN;
  }
  const burst = (x, y, z, n, o) => { for (let i = 0; i < (reducedMotion ? n >> 1 : n); i++) spark(x, y, z, o); };

  // -- ribbons ---------------------------------------------------------------
  function strip(steps, material) {
    const geo = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array((steps + 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage), uv = [], idx = [];
    for (let k = 0; k < 2; k++) for (let i = 0; i <= steps; i++) {
      uv.push(i / steps, 0, i / steps, 1);
      if (i) { const b = (k * (steps + 1) + i) * 2; idx.push(b - 2, b - 1, b, b - 1, b + 1, b); }
    }
    geo.setAttribute("position", pos); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 7; root.add(mesh);
    // Two crossed sheets along the path: it reads as a cord from any camera.
    mesh.userData.lay = (at, width) => {
      const a = lay.a, b = lay.b;
      for (let i = 0; i <= steps; i++) {
        at(i / steps, a); at(min(1, i / steps + .01), b);
        if (i === steps) at(1 - .01, b), b.set(2 * a.x - b.x, 2 * a.y - b.y, 2 * a.z - b.z);
        const dx = b.x - a.x, dz = b.z - a.z, l = sqrt(dx * dx + dz * dz) || 1, w = width;
        pos.setXYZ(i * 2, a.x, a.y - w, a.z); pos.setXYZ(i * 2 + 1, a.x, a.y + w, a.z);
        const j = (steps + 1 + i) * 2;
        pos.setXYZ(j, a.x - dz / l * w, a.y, a.z + dx / l * w); pos.setXYZ(j + 1, a.x + dz / l * w, a.y, a.z - dx / l * w);
      }
      pos.needsUpdate = true;
    };
    return mesh;
  }
  const lay = { a: new THREE.Vector3(), b: new THREE.Vector3() };
  const link = strip(28, ribbon(U, "#ffb045", "#3fe6d2"));
  const beams = Array.from({ length: 10 }, () => strip(1, ribbon(U, "#ffb045", "#ffd890")));
  for (const b of beams) b.material.uniforms.uTwist.value = .35;

  // -- rings on the ground ----------------------------------------------------
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), rings = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(plane, decal(U, "ring", "#ffffff"));
    m.visible = false; m.renderOrder = 6; m.userData = { life: 0, span: 1, size: 1 }; root.add(m);
    return m;
  });
  let ringAt = 0;
  function ring(x, y, z, size, color, span = .7, power = 1) {
    const m = rings[ringAt]; ringAt = (ringAt + 1) % rings.length;
    m.position.set(x, y + .04, z); m.userData.life = m.userData.span = span; m.userData.size = size; m.userData.power = power;
    m.material.uniforms.uColor.value.setRGB(...color); m.visible = true;
  }
  const snores = Array.from({ length: 5 }, () => {
    const m = new THREE.Mesh(plane, decal(U, "ring", "#bcd9ff"));
    m.visible = false; m.renderOrder = 6; root.add(m);
    return m;
  });

  // -- air --------------------------------------------------------------------
  const dust = new THREE.Points(new THREE.BufferGeometry(), motes(U, "#ffe9b0")), n = high ? 260 : 120, seeds = new Float32Array(n * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = roll();
  dust.geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  dust.frustumCulled = false; dust.renderOrder = 9; root.add(dust);

  const ripples = Array.from({ length: 8 }, () => new THREE.Vector4());
  let rippleAt = 0;
  function ripple(x, z, size = 1) { ripples[rippleAt].set(x, z, size, 1); rippleAt = (rippleAt + 1) % 8; }

  return {
    ripples, dust, spark, burst, ring, ripple,
    begin() { used = 0; },
    /** A soft light for this frame only. */
    halo(x, y, z, size, color, k = 1, phase = 0) { if (used < FIXED && k > .01) put(used++, x, y, z, size, color, k, phase); },
    end(dt) {
      for (let i = used; i < FIXED; i++) spot.setW(i, 0);
      for (let i = 0; i < sparks.length; i++) {
        const p = sparks[i];
        if (p.life <= 0) { spot.setW(FIXED + i, 0); continue; }
        p.life -= dt;
        const d = max(0, 1 - p.drag * dt);
        p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.fall * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = max(0, p.life / p.span);
        put(FIXED + i, p.x, p.y, p.z, p.size * (.4 + .6 * k), p.c, min(1, k * 2.2), .3);
      }
      spot.needsUpdate = hue.needsUpdate = true;
      for (const m of rings) {
        if (!m.visible) continue;
        m.userData.life -= dt;
        const t = 1 - m.userData.life / m.userData.span;
        if (t >= 1) { m.visible = false; continue; }
        m.scale.setScalar(m.userData.size * (.25 + .75 * (1 - (1 - t) ** 3))); m.material.uniforms.uPower.value = (1 - t) ** 1.6 * m.userData.power;
      }
      for (const r of ripples) if (r.w > 0) r.w = max(0, r.w - dt * .55);
    },
    link(a, b, power, time) {
      link.visible = power > .01;
      if (!link.visible) return;
      const dx = b.x - a.x, dz = b.z - a.z, l = sqrt(dx * dx + dz * dz), u = link.material.uniforms;
      u.uPower.value = power; u.uLength.value = l;
      link.userData.lay((t, p) => { const w = sin(t * PI); p.set(a.x + dx * t, a.y + (b.y - a.y) * t + w * (.18 + .1 * sin(time * 2.3 + t * 5)), a.z + dz * t); }, .34);
    },
    beams(list) {
      let i = 0;
      for (const beam of list) for (let k = 1; k < beam.points.length && i < beams.length; k++) {
        const m = beams[i++], [x0, z0] = beam.points[k - 1], [x1, z1] = beam.points[k], u = m.material.uniforms, l = Math.abs(x1 - x0) + Math.abs(z1 - z0);
        m.visible = true; u.uLength.value = l * .6; u.uPower.value = .95;
        if (beam.kind === "sun") { u.uA.value.set("#ffa02e"); u.uB.value.set("#ffd37a"); } else { u.uA.value.set("#2fdcc8"); u.uB.value.set("#b8fff2"); }
        m.userData.lay((t, p) => p.set(x0 + (x1 - x0) * t, beam.y, z0 + (z1 - z0) * t), .2);
      }
      for (; i < beams.length; i++) beams[i].visible = false;
    },
    snores(list, centre, y, reach) {
      snores.forEach((m, i) => {
        const r = list[i];
        m.visible = Boolean(r);
        if (!r) return;
        m.position.set(centre.x, y, centre.z); m.scale.setScalar(r.r / .93); m.material.uniforms.uPower.value = 1.5 * min(1, max(0, reach - r.r) / 5);
      });
    },
    /** Fixed sun shafts for a chapter. list: [x, y, z, length, width]. */
    shafts(list, sun, strength) {
      const pos = [], uv = [], seed = [], idx = [], d = new THREE.Vector3(...sun).normalize(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
      list.forEach(([x, y, z, len, w], i) => {
        side.crossVectors(d, up).normalize();
        const b = pos.length / 3, s = roll();
        for (const [k, t] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { pos.push(x + d.x * len * t + side.x * w * k * (1 - t * .35), y + d.y * len * t + side.y * w * k * (1 - t * .35), z + d.z * len * t + side.z * w * k); uv.push((k + 1) / 2, t); seed.push(s); }
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, shafts(U, strength));
      m.renderOrder = 10; m.frustumCulled = false;
      return m;
    },
    clear() { for (const p of sparks) p.life = 0; for (const m of rings) m.visible = false; for (const r of ripples) r.w = 0; link.visible = false; for (const b of beams) b.visible = false; for (const s of snores) s.visible = false; },
  };
}
