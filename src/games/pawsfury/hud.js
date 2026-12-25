import * as T from "three";
import { upload } from "./vfx.js";

const INK = 0x1a1436;
// Floating health, Fury, rescue and stock indicators. No canvas or DOM dependency.
export function indicators(root) {
  const m = new T.InstancedMesh(new T.PlaneGeometry(), // Sorted with the glows and drawn after them, so no beam can wash a bar out.
    new T.MeshBasicMaterial({ depthTest: false, depthWrite: false, fog: false, transparent: true }), 160);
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
      // Ink plate inside a pale keyline, so the bar reads on clouds, wood and neon alike.
      const tall = player ? 0.3 : boss ? 0.24 : 0.18,
        y = player ? 0.05 : 0,
        bar = player ? 0.13 : boss ? 0.15 : 0.1;
      if (player || boss) pixel(0, 0, w + 0.17, tall + 0.07, 0xfff4dc);
      pixel(0, 0, w + 0.1, tall, INK);
      const low = !down && fraction < 0.28 && player && Math.sin(clock * 11) > 0;
      pixel(((a.shown - 1) * w) / 2, y, w * a.shown, bar, 0xfff0c2);
      const hue = down ? 0x6dff86 : a.flash > 3 ? 0xffffff : low ? 0xff2e44 : tint;
      pixel(((fraction - 1) * w) / 2, y, w * fraction, bar, hue);
      // A lit top edge gives the fill some body.
      pixel(((fraction - 1) * w) / 2, y + bar * 0.31, w * fraction, bar * 0.24, down ? 0xd2ffd9 : a.id === 0 ? 0xffb494 : a.id === 1 ? 0xc4feff : 0xff8aa6);
      if (player) for (let i = 1; i < 4; i++) pixel((i / 4 - 0.5) * w, y, 0.018, bar, INK);
      if (boss) pixel(0.1 * w, 0, 0.045, tall, 0xfff4dc);
      if (player) {
        const full = a.fury === 100,
          k = a.fury / 100;
        pixel(0, -0.085, w, 0.07, 0x43305e);
        pixel(((k - 1) * w) / 2, -0.085, w * k, 0.07, full ? (Math.sin(clock * 14) > 0 ? 0xffffff : 0xffe04a) : k > 0.6 ? 0xffb21c : 0xf08a1e);
        for (let i = 0; i < (state.versus ? a.stocks : a.id + 1); i++) {
          pixel(-w / 2 + 0.077 + i * 0.2, 0.275, 0.17, 0.16, INK);
          pixel(-w / 2 + 0.077 + i * 0.2, 0.275, 0.12, 0.11, tint);
        }
      }
    }
    m.count = count;
    upload(m.instanceMatrix, count);
    upload(m.instanceColor, count);
  };
}
