import * as T from "three";

// Floating health, Fury, rescue and stock indicators. No canvas or DOM dependency.
export function indicators(root) {
  const m = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ depthTest: false, depthWrite: false, fog: false }), 128);
  const tmp = new T.Object3D(),
    color = new T.Color();
  // Allocate tints before the shader compiles.
  m.setColorAt(0, color.setHex(0xffffff));
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.instanceColor.setUsage(T.DynamicDrawUsage);
  m.frustumCulled = false;
  m.renderOrder = 20;
  root.add(m);
  let count = 0,
    camera,
    ox = 0,
    oy = 0,
    oz = 0,
    clock = 0;
  function pixel(x, dy, width, height, tint) {
    if (width <= 0 || count >= m.instanceMatrix.count) return;
    tmp.position.set(x, dy, 0).applyQuaternion(camera.quaternion);
    tmp.position.x += ox;
    tmp.position.y += oy;
    tmp.position.z += oz;
    tmp.quaternion.copy(camera.quaternion);
    tmp.scale.set(width, height, 1);
    tmp.updateMatrix();
    m.setMatrixAt(count, tmp.matrix);
    m.setColorAt(count++, color.setHex(tint));
  }
  return function draw(view, state, ready, actors, dt = 0) {
    m.visible = !ready;
    if (ready) return;
    camera = view;
    count = 0;
    clock += dt;
    for (let n = 0; n < actors.length; n++) {
      const a = actors[n];
      if (a.respawn) continue;
      const player = a.id < 2,
        boss = a.kind === "tanuki";
      const w = boss ? 3.85 : player ? 1.97 : 1.12;
      ox = a.x;
      oy = a.y + (boss ? 4.19 : player ? 2.69 : 1.65) + state.tilt * a.x;
      oz = a.z;
      const tint = a.id === 0 ? 0xff6239 : a.id === 1 ? 0x2ffaff : 0xff2358;
      const down = a.hp <= 0,
        fraction = down ? a.revive / 60 : a.hp / a.max;
      // A pale strip shows what the last blows took, then drains to match.
      if (!(a.shown >= fraction) || down) a.shown = fraction;
      else a.shown += (fraction - a.shown) * (1 - Math.exp(-dt * 5));
      pixel(0, 0, w + 0.09, player ? 0.27 : 0.18, 0x1a1436);
      const y = player ? 0.043 : 0;
      pixel(((a.shown - 1) * w) / 2, y, w * a.shown, 0.102, 0xfff0c2);
      pixel(((fraction - 1) * w) / 2, y, w * fraction, 0.102, down ? 0x6dff86 : a.flash > 3 ? 0xffffff : tint);
      if (boss) pixel(0.1 * w, 0, 0.035, 0.18, 0x1a1436);
      if (player) {
        const full = a.fury === 100;
        pixel(((a.fury / 100 - 1) * w) / 2, -0.073, (w * a.fury) / 100, 0.055, full && Math.sin(clock * 14) > 0 ? 0xffffff : 0xffc427);
        for (let i = 0; i < (state.versus ? a.stocks : a.id + 1); i++) pixel(-w / 2 + 0.077 + i * 0.177, 0.239, 0.128, 0.117, tint);
      }
    }
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  };
}
