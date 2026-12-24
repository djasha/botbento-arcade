import * as T from "three";
const tau = Math.PI * 2;
export function effects(root, high, reduced) {
  const dummy = new T.Object3D(),
    color = new T.Color();
  const batch = (geometry, count, lit = false) => {
    const mat = lit
      ? new T.MeshStandardMaterial({ roughness: 0.58 })
      : new T.MeshBasicMaterial({ side: T.DoubleSide, depthWrite: false });
    const m = new T.InstancedMesh(geometry, mat, count);
    m.frustumCulled = false;
    m.renderOrder = 3;
    root.add(m);
    return m;
  };
  const star = batch(new T.OctahedronGeometry(), high ? 540 : 250);
  const ring = batch(new T.RingGeometry(0.934, 1, 48), 58);
  const arc = batch(new T.RingGeometry(0.84, 1, 32, 1, 0, 3.82), 24);
  const ball = batch(new T.SphereGeometry(1, 9, 7), 100, true);
  const shadow = batch(new T.CircleGeometry(1, 24), 22);
  shadow.material.transparent = true;
  shadow.material.opacity = 0.35;
  shadow.renderOrder = 0;
  // Soft additive halos share one tiny radial alpha mask and one draw call.
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 32;
      pixels.set([255, 255, 255, Math.round(245 * Math.max(0, 1 - r) ** 3)], (y * 64 + x) * 4);
    }
  const mask = new T.DataTexture(pixels, 64, 64);
  mask.magFilter = T.LinearFilter;
  mask.needsUpdate = true;
  const halo = batch(new T.PlaneGeometry(), 48);
  halo.material.transparent = true;
  halo.material.map = mask;
  halo.material.blending = T.AdditiveBlending;
  halo.material.forceSinglePass = true;
  const point = new T.Vector3();
  const meshes = [star, ring, arc, ball, shadow, halo];
  let events = [],
    shake = 0;
  function put(m, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (m.count >= m.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(rx, ry, rz);
    dummy.updateMatrix();
    m.setMatrixAt(m.count, dummy.matrix);
    m.setColorAt(m.count++, color.set(c));
  }
  function emit(e, tick) {
    if (
      [
        "hit",
        "ko",
        "break",
        "bounce",
        "eat",
        "revive",
        "volley",
        "spark",
        "special",
        "ultimate",
        "twin",
        "pound",
        "light",
        "aerial",
      ].includes(e.type)
    )
      events.push({ ...e, age: 0, tick });
    if (events.length > 48) events.shift();
    if (!reduced && ["hit", "ko", "ultimate", "twin"].includes(e.type))
      shake = (e.dx < 0 ? -1 : 1) * (e.type === "hit" ? 0.074 : 0.18);
  }
  function draw(dt, t, actors, s, ready, heroes, lamps) {
    for (const m of meshes) m.count = 0;
    for (const lamp of lamps) {
      const p = lamp.position;
      put(halo, s.arena === "neon-dojo" ? 0x26eaff : 0xff8022, p.x, p.y - 0.42, p.z + 0.26, 1.91, 1.91, 1);
    }
    for (const [i, rig] of heroes.entries()) {
      if (!rig.root.visible) continue;
      const sizer = actors[i].fury === 100 ? 1.54 : actors[i].pose ? 0.91 : 0.66;
      for (const [j, arm] of rig.arms.entries()) {
        arm.localToWorld(point.set(j ? 0.13 : -0.13, 0.091, 0.67));
        put(halo, rig.glow, point.x, point.y, point.z, sizer, sizer, 1);
      }
      for (const w of rig.weapons)
        if (w.visible) {
          w.localToWorld(point.set(0, rig.root.name === "bao" ? 1.34 : 0.59, 0));
          put(halo, rig.glow, point.x, point.y, point.z + 0.12, 1.42, 1.42, 1);
          put(star, 0xfff796, point.x, point.y, point.z + 0.088, 0.062, 0.169, 0.063, 0, 0, t * 0.8);
        }
    }
    for (let i = 0; i < (high ? 98 : 41); i++) {
      const x = 9 * Math.sin(47 * i) + Math.sin(t + i),
        y = (i * 13.2 + t * 0.63) % 7,
        z = Math.sin(i * 71) * 5 - 2;
      put(star, i % 2 ? 0xffdc70 : 0xff846a, x, y, z, 0.015, 0.046, 0.016, 0, t, t + i);
    }
    for (const a of actors) {
      if (a.respawn) continue;
      const y = s.tilt * a.x,
        boss = a.kind === "tanuki",
        size = boss ? 1.35 : a.kind === "gear" ? 0.54 : 0.71;
      put(shadow, 0x170d31, a.x, y + 0.063, a.z, size, size * 0.687, 1, -Math.PI / 2, 0, s.tilt);
      if (a.wind) {
        const r = boss ? 3.45 : 1.85;
        put(ring, 0xff3b2b, a.x, y + 0.078, a.z, r, r, 1, -Math.PI / 2);
        const pulse = r * (1 - a.wind / (boss ? 35 : 21));
        put(ring, 0xffb525, a.x, y + 0.079, a.z, pulse, pulse, 1, -Math.PI / 2);
      }
      if (!ready && a.id < 2) {
        const tint = a.id === 0 ? 0xff6035 : 0x2ffaff;
        put(ring, tint, a.x, y + 0.076, a.z, 0.792, 0.792, 1, -Math.PI / 2);
        if (a.running && !a.y && !reduced)
          for (let i = 0; i < 4; i++) {
            const k = (t * 4 + i * 0.25) % 1;
            put(
              ball,
              0xffdea8,
              a.x - a.dx * k * 0.8 + 0.21 * Math.sin(12 * i),
              y + 0.07 + k * 0.18,
              a.z - a.dz * k * 0.8,
              0.142 * (1 - k),
              0.12 * (1 - k),
              0.14 * (1 - k),
            );
          }
        if (a.fury === 100 || !a.hp)
          for (let i = 0; i < 8; i++) {
            const phase = (i * tau) / 8 + t * 3;
            put(
              star,
              a.hp ? 0xffdc35 : 0x71ffae,
              a.x + 0.77 * Math.cos(phase),
              y + 0.41 + 0.29 * Math.sin(t * 6 + i),
              a.z + 0.77 * Math.sin(phase),
              0.046,
              0.16,
              0.046,
            );
          }
      }
    }
    for (const e of events) {
      e.age = Math.max(e.age, (s.tick - e.tick) / 60);
      const big = ["ko", "ultimate", "twin", "revive"].includes(e.type);
      const swing = ["light", "special", "aerial"].includes(e.type);
      const life = big ? 0.69 : swing ? 0.229 : 0.334;
      const f = e.age / life;
      if (f >= 1) continue;
      const x = e.x,
        z = e.z,
        y = e.y + s.tilt * x + 0.887;
      const col = e.id === 1 ? 0x33faff : 0xff6620;
      if (swing) {
        const r = (e.type === "special" ? 2.54 : 1.62) * (0.72 + 0.38 * f);
        for (let i = 0; i < 2; i++)
          put(
            arc,
            i ? 0xfff9ba : col,
            x,
            y + f * 0.31,
            z,
            r - i * 0.12,
            r - i * 0.12,
            1,
            -1.28,
            0.19,
            Math.atan2(e.dx, e.dz) - 3 + f * 3 + i * 0.25,
          );
      } else {
        const r = 0.24 + Math.sqrt(f) * (big ? 3.6 : 1.04);
        put(ring, big ? col : 0xffd139, x, y, z, r, r, 1, e.type === "pound" ? -Math.PI / 2 : 0);
        put(halo, big ? col : 0xffe434, x, y, z + 0.32, 3 * (1 - f), 3 * (1 - f), 1);
        if (e.type === "hit" && e.force > 0.2)
          for (let j = 0; j < 9; j++) {
            const angle = (tau * j) / 9,
              d = 0.42 + f * 0.71;
            const width = 0.174 * (1 - f);
            put(ball, 0xffe7bd, x + Math.sin(angle) * d, y + Math.cos(angle) * d, z, width, width, width);
          }
        for (let j = 0; j < (big ? 32 : 11); j++) {
          const a = j * 2.39996,
            d = r * (0.69 + 0.24 * Math.sin(11 * j)),
            k = (1 - f) * (big ? 0.69 : 0.43);
          put(
            star,
            [0xffed57, 0xffffff, col, 0xff9831][j % 4],
            x + d * Math.cos(a),
            y + d * Math.sin(a),
            z + Math.sin(12 * j) * d * 0.68,
            k,
            k * 0.204,
            k * 0.22,
            0,
            0,
            a,
          );
        }
      }
      e.age += dt;
    }
    events = events.filter((e) => e.age < 0.7);
    if (s.team)
      for (const sign of [-1, 1])
        for (let i = 0; i < 28; i++) {
          const phase = s.team * 0.184 + i * 0.109,
            r = 3.96 + i * 0.04,
            d = 0.394 * (1 - i / 30);
          const x = sign * Math.sin(phase) * r,
            z = sign * Math.cos(phase) * r,
            y = 1.19 + 0.827 * Math.sin(phase * 2);
          put(ball, sign === 1 ? 0xff5223 : 0x23edff, x, y, z, d, d, d);
          if (i === 0)
            for (const k of [-1, 1]) {
              put(star, 0xffe15b, x + k * 0.21, y + 0.35, z, 0.119, 0.33, 0.102, 0.4, 0, k * 0.4);
              put(ball, 0xffffff, x + k * 0.155, y + 0.071, z + 0.319, 0.09, 0.116, 0.08);
            }
        }
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    shake *= Math.exp(-dt * 17);
    return shake * Math.cos(t * 117);
  }
  return {
    emit,
    draw,
    reset() {
      events = [];
      shake = 0;
    },
  };
}
