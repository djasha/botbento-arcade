import * as T from "three";
import { LIGHTS } from "./sim.js";
import { paintSurface } from "./surfaces.js";

// A viewport-local instrument cluster. A horizontal or vertical split gets
// a full readout per driver. The shell still owns all controls and navigation.
export function instruments(renderer, race, options) {
  if (!renderer?.isWebGLRenderer || typeof document === "undefined") return { panel() {}, dispose() {} };
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 2;
  const geometry = new T.PlaneGeometry(1, 1);
  const screens = [];
  function screen(w, h) {
    const map = paintSurface(w, h, () => {});
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    const material = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const mesh = new T.Mesh(geometry, material);
    scene.add(mesh);
    const ctx = map.image.getContext("2d");
    function place(x, y, width, height, vp) {
      mesh.visible = true;
      mesh.scale.set((2 * width) / vp.z, (2 * height) / vp.w, 1);
      mesh.position.set(-1 + (2 * (x + width / 2)) / vp.z, -1 + (2 * (y + height / 2)) / vp.w, 0);
    }
    function refresh(key, fn) {
      if (mesh.name === key) return;
      mesh.name = key;
      ctx.clearRect(0, 0, w, h);
      fn(ctx);
      map.needsUpdate = true;
    }
    const panel = { place, refresh, mesh, map };
    screens.push(panel);
    return panel;
  }
  const gauges = [screen(480, 160), screen(480, 160)];
  const radar = screen(320, 270);
  const countdown = screen(368, 164);
  const tags = race.two ? [screen(132, 92), screen(132, 92)] : [];
  const tip = new T.Vector3();
  const vp = new T.Vector4();
  const path = [];
  const track = race.track;
  for (let i = 0; i < 175; i++) {
    const p = track.sample((track.length * i) / 175);
    path.push([65 + 2.18 * p.x, 135 + 2.18 * p.z]);
  }
  const fill = "#fffbed",
    petrol = "#111b30e8",
    cyan = "#62ffe3",
    coral = "#ff8159";
  const two = options.coopMode === "local2p" || options.mode === "botvbot";
  function panel(slot, view, other) {
    if (race.ended || !race.tick) return;
    const c = race.cars[slot],
      t = race.tick - LIGHTS;
    renderer.getViewport(vp);
    const w = vp.z,
      h = vp.w;
    const small = w < 600 || h < 435;
    const stacked = two && vp.x === 0 && (vp.y !== 0 || w === renderer.domElement.clientWidth);
    const size = Math.min(small ? 162 : 206, Math.max(104, w * 0.46), h * 0.62);
    for (const s of screens) s.mesh.visible = false;
    const gauge = gauges[slot],
      speed = t < 0 || c.finishAt ? 0 : Math.round(c.speed * 3.6),
      charge = Math.floor(c.charge);
    const drift = Math.round(c.drift * 10);
    const label = c.finishAt
      ? "FINISH"
      : drift >= 8
        ? "RELEASE"
        : c.boost > 0
          ? "BOOST"
          : c.draft
            ? "DRAFT"
            : drift
              ? "DRIFT"
              : charge >= 30
                ? "READY"
                : "CHARGE";
    const tint = slot === 0 ? coral : cyan;
    gauge.refresh([speed, charge, label, drift, c.place, c.lap].join("-"), (ctx) => {
      ctx.fillStyle = petrol;
      ctx.beginPath();
      ctx.roundRect(2, 2, 476, 156, 39);
      ctx.fill();
      ctx.strokeStyle = "#fff4e23b";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = fill;
      ctx.textAlign = "right";
      ctx.font = "italic 900 78px Arial";
      ctx.fillText(String(speed), 157, 90);
      ctx.font = "bold 24px Arial";
      ctx.fillStyle = "#c8ddeb";
      ctx.textAlign = "center";
      ctx.fillText("KM/H", 89, 125);
      ctx.textAlign = "left";
      if (two) {
        ctx.fillStyle = tint;
        ctx.font = "900 30px Arial";
        ctx.fillText("P" + (slot + 1), 190, 49);
        ctx.fillStyle = fill;
        ctx.font = "bold 26px Arial";
        ctx.fillText(c.place + "/6    LAP " + c.lap + "/3", 262, 48);
      }
      const y = two ? 89 : 70;
      ctx.fillStyle = drift >= 8 ? "#fff197" : cyan;
      ctx.font = "900 32px Arial";
      ctx.fillText(label, 190, y, 151);
      ctx.textAlign = "right";
      ctx.font = "900 36px Arial";
      ctx.fillText(charge + "%", 447, y);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i < Math.round(charge * 0.1) ? (charge >= 30 ? cyan : "#ffbf5b") : "#405064";
        ctx.beginPath();
        ctx.roundRect(191 + i * 26, y + 16, 22, 18, 4);
        ctx.fill();
        if (i < drift) {
          ctx.fillStyle = drift >= 8 ? "#ffdb59" : coral;
          ctx.fillRect(191 + i * 26, y + 41, 22, 6);
        }
      }
    });
    // The shared shell reserves the top for stats and the bottom corners
    // for the joystick and pedals. Keep each driver's own readout in the
    // space towards the divider, even when the split orientation changes.
    let x = (w - size) / 2,
      y = small ? 17 : 24;
    if (two && !stacked) {
      x = slot === 0 ? w - size - 12 : 12;
      if (w < size + (slot === 0 ? 175 : 293)) y = h > 446 ? 171 : h - size / 3 - 82;
    } else if (stacked) {
      x = 10;
      y = slot === 0 ? 12 : h - size / 3 - 12;
    } else if (w < 790) {
      if (h >= 450) {
        x = 14;
        y = h - size / 3 - (w > 710 ? 116 : 84);
      } else x = Math.max(130, x - 43);
    }
    gauge.place(Math.max(3, Math.min(x, w - size - 3)), Math.max(5, y), size, size / 3, vp);
    if (!two && w >= 820 && h >= 500) {
      radar.refresh(String(Math.floor(race.tick / 4)), (ctx) => {
        ctx.beginPath();
        for (const [x, y] of path) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.lineJoin = "round";
        ctx.lineWidth = 21;
        ctx.strokeStyle = "#121a34d4";
        ctx.stroke();
        ctx.lineWidth = 7;
        ctx.strokeStyle = "#fff6e2d4";
        ctx.stroke();
        for (const p of [...race.cars].sort((a, b) => Number(a === c) - Number(b === c))) {
          const q = track.sample(p.distance),
            active = p === c;
          ctx.beginPath();
          ctx.arc(65 + q.x * 2.18, 135 + q.z * 2.18, active ? 13 : 7, 0, Math.PI * 2);
          ctx.fillStyle = active ? cyan : race.two && p.slot < 2 ? coral : fill;
          ctx.fill();
          ctx.lineWidth = active ? 5 : 3;
          ctx.strokeStyle = "#172238";
          ctx.stroke();
        }
      });
      const d = Math.min(w * 0.144, 146);
      radar.place(w - d - 16, options.device?.() === "gamepad" ? 20 : 166, d, d * 0.844, vp);
    }
    // Only the other human gets a roof tag. It tracks the actual rendered
    // body, including jumps, through the current camera and scissor.
    if (race.two && other?.visible && view) {
      tip.copy(other.position);
      tip.y += 1.67;
      const distance = tip.distanceTo(view.position);
      tip.project(view);
      const left = w * (1 + tip.x) * 0.5,
        bottom = h * (1 + tip.y) * 0.5;
      if (
        distance < 51 &&
        tip.z < 1 &&
        tip.z > 0 &&
        left > 19 &&
        left < w - 19 &&
        bottom > h * 0.25 &&
        bottom < h * 0.81
      ) {
        const tag = tags[1 - slot];
        tag.refresh("P" + (2 - slot), (ctx) => {
          ctx.fillStyle = petrol;
          ctx.beginPath();
          ctx.roundRect(6, 1, 120, 67, 22);
          ctx.fill();
          ctx.fillStyle = slot === 0 ? cyan : coral;
          ctx.beginPath();
          ctx.moveTo(47, 69);
          ctx.lineTo(85, 69);
          ctx.lineTo(66, 91);
          ctx.fill();
          ctx.textAlign = "center";
          ctx.font = "900 48px Arial";
          ctx.fillText("P" + (2 - slot), 66, 52);
        });
        const d = Math.min(small ? 38 : 49, Math.max(31, 51 - distance * 0.55));
        tag.place(left - d / 2, bottom, d, (d * 92) / 132, vp);
      }
    }
    if (t < 45 && !c.finishAt) {
      const text = t >= 0 ? "GO!" : String(Math.ceil(-t / 48));
      countdown.refresh(text, (ctx) => {
        ctx.fillStyle = petrol;
        ctx.beginPath();
        ctx.roundRect(36, 8, 296, 145, 50);
        ctx.fill();
        ctx.fillStyle = t >= 0 ? cyan : "#ffde6e";
        ctx.font = "italic 900 115px Arial";
        ctx.textAlign = "center";
        ctx.fillText(text, 181, 119);
      });
      const d = Math.min(w * 0.36, h * 0.33, 183);
      countdown.place((w - d) / 2, h * 0.49, d, d * 0.446, vp);
    }
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = auto;
    }
  }
  return {
    panel,
    dispose() {
      for (const s of screens) {
        s.map.dispose();
        s.mesh.material.dispose();
      }
      geometry.dispose();
      scene.clear();
    },
  };
}
