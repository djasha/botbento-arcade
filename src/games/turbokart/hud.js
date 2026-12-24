import * as T from "three";
import { ITEMS } from "./items.js";
import { tier, ordinal } from "./sim.js";
import { wrap } from "./tracks.js";

export function createHud(track) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d");
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map, depthTest: false, depthWrite: false, transparent: true }),
  );
  scene.add(quad);
  const path = Array.from({ length: 128 }, (_, i) => track.pose((i / 128) * track.length).p);
  const ink = "#161830",
    white = "#fffbe9",
    yellow = "#ffe050",
    mint = "#5affce";
  function box(x, y, w, h, color, r = 13) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function label(text, x, y, size, color = white, align = "left") {
    c.font = "italic 900 " + size + "px sans-serif";
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(text, x, y);
  }
  let last = -1,
    lastAspect = 0;
  function draw(renderer, s, slot, aspect, split) {
    if (lastAspect !== aspect || Math.abs(last - s.tick) >= 3 || s.ended || last < 0) {
      lastAspect = aspect;
      last = s.tick;
      const w = Math.max(470, Math.round(580 * aspect)),
        h = Math.round(w / aspect);
      const scale = Math.min(1.5, 1024 / w, 1024 / h);
      if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
        map.dispose();
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
      }
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.clearRect(0, 0, w, h);
      const k = s.karts[slot],
        color = slot ? "#29e4ff" : "#ff7852",
        pos = ordinal(k.rank);
      const top = split ? 19 : 61;
      box(15, top, 152, 62, "#141630e8");
      box(20, top + 5, 47, 52, color, 10);
      label("P" + (slot + 1), 43, top + 38, 20, ink, "center");
      label(pos, 75, top + 30, 29, yellow);
      label("/8", 137, top + 29, 16);
      label("LAP  " + k.lap + " / 3", 77, top + 51, 15);
      const item = k.roulette && k.item >= 0 ? (k.item + Math.ceil(k.roulette / 3)) % ITEMS.length : k.item;
      const [name, icon, tint] = ITEMS[item] ?? ["ITEM", "·", "#b3b9d3"];
      box(w - 150, top, 135, 62, "#141630e8");
      label(icon, w - 82, top + 31, 31, tint, "center");
      label(name, w - 82, top + 52, 15, white, "center");
      if (s.coop) {
        box(15, top + 67, 152, 24, "#141630e8");
        box(84, top + 76, 74, 7, "#444669");
        if (s.link) box(84, top + 76, (74 * s.link) / 100, 7, mint);
        label("LINK " + s.syncs, 26, top + 84, 13, mint);
      }
      const bottom = h - 22;
      box(w - 165, bottom - 52, 149, 52, "#141630e8");
      label(Math.round(Math.abs(k.speed) * 3.6), w - 82, bottom - 14, 34, k.boost ? yellow : white, "right");
      label("KM/H", w - 73, bottom - 15, 15);
      const stage = tier(k.charge);
      for (let i = 0; i < 3; i++)
        box(w - 160 + 48 * i, bottom - 59, 42, 5, stage > i ? ["#29e4ff", "#ff8c38", "#ff72ef"][i] : ink);
      const caption = k.done
        ? "FINISH"
        : s.sync > 108
          ? "SYNC BOOST"
          : k.spin
            ? "SPIN!"
            : stage
              ? ["", "MINI", "SUPER", "ULTRA"][stage] + " TURBO"
              : "";
      if (caption) {
        box(w / 2 - 88, top + 103, 176, 35, ink);
        label(caption, w / 2, top + 128, 19, yellow, "center");
      }
      c.save();
      c.translate(70, bottom - 60);
      c.lineJoin = "round";
      c.beginPath();
      path.forEach((p) => c.lineTo((p.x - 104) * 0.39, p.z * 0.39));
      c.closePath();
      c.lineWidth = 10;
      c.strokeStyle = ink;
      c.stroke();
      c.lineWidth = 4;
      c.strokeStyle = white;
      c.stroke();
      for (let i = 7; i >= 0; i--) {
        const p = path[Math.floor((wrap(s.karts[i].d, track.length) / track.length) * 128)];
        const r = i === slot ? 8 : i < 2 ? 6 : 3.2;
        c.fillStyle = i === 0 ? "#ff6947" : i === 1 ? "#1bdaf9" : white;
        c.beginPath();
        c.arc((p.x - 104) * 0.39, p.z * 0.39, r, 0, Math.PI * 2);
        c.lineWidth = 2;
        c.strokeStyle = ink;
        c.stroke();
        c.fill();
      }
      c.restore();
      map.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  return {
    draw,
    dispose() {
      map.dispose();
      quad.geometry.dispose();
      quad.material.dispose();
    },
  };
}
