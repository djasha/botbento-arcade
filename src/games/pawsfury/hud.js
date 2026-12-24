import * as T from "three";

// Floating health, Fury, rescue and stock indicators. No canvas or DOM dependency.
export function indicators(root) {
  const m = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ depthTest: false, depthWrite: false }), 96);
  m.frustumCulled = false;
  m.renderOrder = 20;
  root.add(m);
  const tmp = new T.Object3D(),
    color = new T.Color();
  function draw(camera, state, ready) {
    let count = 0;
    m.visible = !ready;
    if (ready) return;
    for (const a of [...state.players, ...state.enemies]) {
      if (a.respawn) continue;
      const player = a.id < 2,
        boss = a.kind === "tanuki";
      const w = boss ? 3.85 : player ? 1.97 : 1.12;
      const y = a.y + (boss ? 4.19 : player ? 2.69 : 1.65) + state.tilt * a.x;
      const pixel = (x, dy, width, height, tint) => {
        tmp.position.set(x, dy, 0).applyQuaternion(camera.quaternion);
        tmp.position.x += a.x;
        tmp.position.y += y;
        tmp.position.z += a.z;
        tmp.quaternion.copy(camera.quaternion);
        tmp.scale.set(width, height, 1);
        tmp.updateMatrix();
        m.setMatrixAt(count, tmp.matrix);
        m.setColorAt(count++, color.set(tint));
      };
      const tint = a.id === 0 ? 0xff6239 : a.id === 1 ? 0x2ffaff : 0xff2358;
      const fraction = a.hp ? a.hp / a.max : a.revive / 60;
      pixel(0, 0, w + 0.09, player ? 0.27 : 0.18, 0x1a1436);
      pixel(((fraction - 1) * w) / 2, player ? 0.043 : 0, w * fraction, 0.102, a.hp ? tint : 0x6dff86);
      if (player) {
        pixel(((a.fury / 100 - 1) * w) / 2, -0.073, (w * a.fury) / 100, 0.055, a.fury === 100 ? 0xffffff : 0xffc427);
        for (let i = 0; i < (state.versus ? a.stocks : a.id + 1); i++) pixel(-w / 2 + 0.077 + i * 0.177, 0.239, 0.128, 0.117, tint);
      }
    }
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  return draw;
}
