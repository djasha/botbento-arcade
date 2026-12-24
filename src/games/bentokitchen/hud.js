import { Vector3 } from "three";
import { label, nearest, prep, recipes, ready, stages } from "./sim.js";

const ink = "#272035",
  paper = "#fff7df",
  mint = "#36d7b4",
  yellow = "#ffca4d";
const tray = ["#d94732", "#008578"];
const short = { salmon: "Salmon › chop", tempura: "Shrimp › chop › fry", broth: "Stock › simmer" };
const color = ["#ff7552", "#29d1be"];

// Project the bubbles after the camera settles. One transparent surface keeps
// them crisp on high-DPI screens without adding a draw per glyph or label.
export function createHud(renderer, camera, state, players) {
  const view = renderer?.domElement;
  if (!view?.parentElement || typeof document === "undefined") return { draw() {}, dispose() {} };
  const overlay = document.createElement("canvas");
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  view.after(overlay);
  const ctx = overlay.getContext("2d"),
    vec = new Vector3();
  let w, h;
  function point(x, y, z) {
    vec.set(x, y, z).project(camera);
    return [((1 + vec.x) * w) / 2, ((1 - vec.y) * h) / 2];
  }
  function rect(x, y, width, height, r, c) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  function text(t, x, y, size, c = ink, align = "center", max = 1000) {
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = c;
    ctx.font = "900 " + size + "px system-ui,sans-serif";
    ctx.fillText(t, x, y, max);
  }
  function tag(t, x, y, bg, fg, size = 14) {
    const a = t.length * size * 0.59 + size * 1.27;
    rect(x - a / 2, y - size * 0.914 + 2, a, size * 1.91, size, ink);
    rect(x - a / 2, y - size * 0.914, a, size * 1.85, size, bg);
    text(t, x, y, size, fg, "center", a - size * 0.77);
  }
  function ticket(o, i, x, y, width) {
    const dish = recipes[o.dish],
      a = tray[i];
    rect(x, y + 4, width, 88, 15, ink);
    rect(x, y, width, 88, 15, paper);
    rect(x + 8, y + 8, 26, 26, 9, a);
    text(i ? "B" : "A", x + 21, y + 21, 17, paper);
    text(dish.name, x + 43, y + 20, 17, ink, "left", width - 101);
    text(Math.ceil(o.ticks / 60) + "s", x + width - 12, y + 21, 15, o.ticks < 600 ? tray[0] : a, "right");
    let start = x + 10;
    if (ready(o)) {
      text(o.taken ? "Bring to SERVE" : "Pick up tray " + (i ? "B" : "A"), x + width / 2, y + 53, 16, a);
    } else {
      const names = dish.needs.map((k) => short[k] ?? label(k));
      const total = names.reduce((n, s) => n + s.length + 3, 0);
      names.forEach((s, j) => {
        const size = ((width - 18) * (s.length + 3)) / total - 3;
        const done = o.parts.includes(dish.needs[j]);
        rect(start, y + 39, size, 26, 8, done ? mint : "#f3e1c1");
        text((done ? "✓ " : "") + s, start + size / 2, y + 52, 13, ink, "center", size - 6);
        start += size + 3;
      });
    }
    rect(x + 11, y + 73, width - 22, 6, 4, "#ecd7b6");
    rect(x + 11, y + 73, ((width - 22) * o.ticks) / o.limit, 6, 4, o.ticks < 600 ? tray[0] : a);
  }
  let frame = -1, lastMode = "", lastCpu = -1;
  function draw(mode, cpu) {
    const scale = Math.max(0.53, Math.min(view.clientWidth / 1032, view.clientHeight / 675, 1.48));
    w = view.clientWidth / scale;
    h = view.clientHeight / scale;
    const ratio = Math.min(2, window.devicePixelRatio || 1) * scale;
    const resized = overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio);
    // The play camera is fixed. Labels and tickets change only on sim ticks.
    if (!resized && mode === lastMode && cpu === lastCpu && (mode !== "play" || frame === state.frame)) return;
    frame = state.frame;
    lastMode = mode;
    lastCpu = cpu;
    if (resized) {
      overlay.width = Math.round(w * ratio);
      overlay.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (mode !== "play" || !w) return;
    const small = w < 890;
    const shell = view.parentElement.classList.contains("stage");
    const top = shell ? Math.max(75 / scale, 65) : 17;
    const compact = shell && h < 890;
    const width = Math.min(304, (w - 38) / 2);
    const y = top;
    const selected = state.chefs.map((p) => nearest(state, p));
    for (const s of state.stations) {
      const i = selected.indexOf(s);
      const serve = s.key === "pass",
        a = s.key === "a",
        b = s.key === "b";
      const [x, y] = point(s.x, serve ? 1.598 : s.z > 2 ? 0.596 : 1.72, s.z);
      const emphasis = i !== -1 || serve || a || b;
      const bg = i !== -1 ? players[i].accent : serve ? yellow : a || b ? tray[+b] : ink;
      const name = s.item ? label(s.item) : label(s.key);
      if (small && !emphasis && !["wok", "board", "pot", "belt"].includes(s.key)) continue;
      const nearTop = s.z < -2 && y < top + (compact ? 66 : 93);
      tag(
        serve ? "▲ SERVE" : name,
        x,
        nearTop ? top + (compact ? 82 : 110) : y,
        bg,
        serve ? ink : paper,
        emphasis ? 15 : 13,
      );
    }
    state.chefs.forEach((p, i) => {
      const above = p.z > -0.97;
      const [x, y] = point(p.x, above ? 2.31 : 0, p.z + (above ? 0 : 0.557));
      const c = players[i].accent || color[i];
      const task = prep[p.hand];
      const note = p.hand ? "  " + label(p.hand) + (task ? " › " + label(task[0]) : p.orderId ? " › Serve" : "") : "";
      tag((i === cpu ? "CPU" : "P" + (i + 1)) + note, x, y, ink, c, 15);
      if (p.work && task) {
        ctx.beginPath();
        ctx.arc(x, y + (above ? 35 : -35), 14, -Math.PI * 0.5, -Math.PI * 0.5 + (Math.PI * 2 * p.work) / task[2]);
        ctx.lineWidth = 6;
        ctx.strokeStyle = yellow;
        ctx.stroke();
      }
    });
    ctx.save();
    if (compact) {
      ctx.translate(0, y);
      ctx.scale(1, 0.738);
    }
    ticket(state.orders[0], 0, w / 2 - width - 6, compact ? 0 : y, width);
    ticket(state.orders[1], 1, w / 2 + 6, compact ? 0 : y, width);
    ctx.restore();
    const f = state.fever,
      level = stages[state.level];
    const bonus = f ? (state.level === 2 ? "FESTIVAL RUSH" : "FEVER") + " ×2" : state.combo + " COMBO";
    const cx = small ? w / 2 : w / 2 + width + 94,
      cy = small ? y + 122 : y + 35;
    rect(cx - 78, cy - 31, 156, 70, 14, f ? yellow : ink);
    text(bonus, cx, cy - 12, 14, f ? ink : paper);
    for (let i = 0; i < 3; i++)
      text(
        "★",
        cx + (i - 1) * 24,
        cy + 11,
        22,
        state.score >= level.stars[i] ? (f ? ink : yellow) : f ? "#d29424" : "#75687c",
      );
    rect(cx - 65, cy + 26, 130, 5, 3, "#635565");
    rect(
      cx - 65,
      cy + 26,
      130 * (f ? f / (state.level === 2 ? 1440 : 960) : state.chain / (state.level === 2 ? 1080 : 1440)),
      5,
      3,
      mint,
    );
    if (!small) {
      const cx = w / 2 - width - 94;
      rect(cx - 78, y + 8, 156, 70, 14, ink);
      text(state.score.toLocaleString("en-US") + " pts", cx, y + 30, 21, yellow);
      text("NEXT ★  " + (level.stars[state.stars] ?? "MAX"), cx, y + 57, 13, paper);
    }
    if (state.level === 1) {
      const [x, y] = point(0, 0.27, state.bridge);
      text("↔", x, y, 26, paper);
    }
    if (!shell) {
      const left = Math.ceil((state.total - state.frame) / 60);
      tag(
        Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + "   ·   " + state.served + " served",
        w / 2,
        h - 33,
        ink,
        paper,
      );
    }
  }
  return { draw, dispose: () => overlay.remove() };
}
