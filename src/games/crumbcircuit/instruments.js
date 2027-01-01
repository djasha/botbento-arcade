import * as T from "three";
import { telemetry, lights, callout, raceCall } from "./race-dials.js";
import { LIGHTS } from "./sim.js";
import { paintSurface } from "./surfaces.js";

// A viewport-local instrument cluster. A horizontal or vertical split gets
// a full readout per driver. The shell still owns all controls and navigation.
export function instruments(renderer, race, options) {
  if (!renderer?.isWebGLRenderer || typeof document === "undefined")
    return { panel() {}, draw() {}, dispose() {} };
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
      // Upload before the world pass so a Canvas copy never interrupts
      // the full-resolution colour resolve between the lens and the dials.
      renderer.initTexture(map);
    }
    const panel = { place, refresh, mesh, map };
    screens.push(panel);
    return panel;
  }
  const gauges = [screen(540, 180), screen(540, 180)];
  const radar = screen(320, 270);
  const countdown = [screen(440, 128), screen(440, 128)];
  const calls = [screen(612, 96), screen(612, 96)];
  const desktop = window.matchMedia?.("(pointer:fine) and (min-width:1020px)");
  const tags = race.two ? [screen(132, 92), screen(132, 92)] : [];
  const tip = new T.Vector3();
  const vp = new T.Vector4();
  const path = new Path2D();
  const track = race.track;
  for (let i = 0; i < 175; i++) {
    const p = track.sample((track.length * i) / 175);
    path.lineTo(65 + 2.18 * p.x, 135 + 2.18 * p.z);
  }
  path.closePath();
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
    const stacked = two && vp.x === 0 && (vp.y !== 0 || Math.abs(w - renderer.domElement.clientWidth) < 2);
    const size = Math.min(two ? 193 : 234, Math.max(102, w * (two ? 0.389 : 0.38)), h * 0.49);
    for (const s of screens) s.mesh.visible = false;
    const gauge = gauges[slot];
    telemetry(gauge, c, race.tick, t < 0, two);
    const bottomLeft = desktop?.matches || options.device?.() === "gamepad";
    let x = Math.max(10, w * 0.018),
      y;
    const topBar = w <= 710 && !two ? (h < 443 ? 64 : 99) : Math.min(93, 72 + w * 0.012);
    if (two) {
      // Top and bottom seat HUDs face the divider. In a narrow vertical
      // split put the dials below the toolbar on their own side.
      if (stacked) {
        y = slot === 0 ? 10 : h - size / 3 - 9;
        if (slot === 0) x = w - size - 10;
      } else {
        x = slot === 0 ? 10 : w - size - 10;
        y = h - size / 3 - (h < 460 ? 62 : topBar);
      }
    } else {
      y = bottomLeft ? 27 : h - size / 3 - topBar + 5;
    }
    gauge.place(Math.max(3, Math.min(x, w - size - 3)), Math.max(4, y), size, size / 3, vp);
    if (!two && w >= 820 && h >= 500) {
      radar.refresh(String(Math.floor(race.tick / 4)), (ctx) => {
        ctx.lineJoin = "round";
        ctx.lineWidth = 21;
        ctx.strokeStyle = "#121a34d4";
        ctx.stroke(path);
        ctx.lineWidth = 7;
        ctx.strokeStyle = "#fff6e2d4";
        ctx.stroke(path);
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
      radar.place(
        w - d - 16,
        options.device?.() === "gamepad" ? 22 : desktop?.matches ? 95 : 165,
        d,
        d * 0.844,
        vp,
      );
    }
    // Only the other human gets a roof tag. It tracks the actual rendered
    // body, including jumps, through the current camera and scissor.
    if (race.two && other?.visible && view) {
      tip.copy(other.position);
      tip.y += 1.88;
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
    const short = w < 475 || h < 400;
    const margin = stacked
      ? slot === 1
        ? 9
        : w < 711
          ? 100
          : topBar
      : two
        ? Math.max(66, Math.min(90, h * 0.16 + 10))
        : topBar;
    const narrow = !two && !bottomLeft && w < 995;
    const sideCall = (d) =>
      two && !stacked
        ? slot === 0
          ? w - d - 9
          : 9
        : (stacked && slot === 1) || narrow
          ? w - d - 9
          : (w - d) / 2;
    const safeWidth =
      (two && !stacked) || (stacked && slot === 1) || narrow ? Math.max(100, w - size - 30) : w;
    if (t < (c.launch > 0 && c.launch <= 48 ? 41 : 23) && !c.finishAt) {
      const d = Math.min(w * (two ? 0.41 : 0.52), h * 0.49, 206, safeWidth);
      const left = sideCall(d);
      const plate = countdown[slot];
      lights(plate, t, c, options.isTouch && (!two || slot === 0));
      plate.place(left, h - margin - d * 0.291, d, d * 0.291, vp);
    } else {
      const call = raceCall(c, race.tick);
      if (call) {
        const d = Math.min(w * (two ? 0.44 : 0.57), h * 0.67, short ? 186 : 240, safeWidth);
        const left = sideCall(d);
        const plate = calls[slot];
        callout(plate, call, c.combo);
        plate.place(left, h - margin - d * 0.157 - 6, d, d * 0.157, vp);
      }
    }
  }
  function draw() {
    if (race.ended || !race.tick) return;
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
    draw,
    prepare() {
      renderer.compile?.(scene, camera);
    },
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
