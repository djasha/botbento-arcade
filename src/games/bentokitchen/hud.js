import { Vector3 } from "three";
import { guides, label, nearest, prep, recipes, ready, source, supplies } from "./sim.js";
import { icon } from "./icons.js";

const ink = "#272035",
  paper = "#fff7df",
  mint = "#36d7b4",
  yellow = "#ffca4d",
  coral = "#ff7552";
const tray = ["#d94732", "#008578"];
const fonts = new Map();
const font = (size) => fonts.get(size) ?? fonts.set(size, "900 " + size + "px system-ui,sans-serif").get(size);
// Icons for the steps each ingredient still needs, in cooking order.
const steps = Object.fromEntries(
  Object.entries(source).map(([made, raw]) => {
    const path = [];
    for (let k = raw; prep[k]; k = prep[k][1]) path.push(prep[k][0]);
    return [made, path];
  }),
);
const short = { salmon: "Salmon", tempura: "Shrimp", broth: "Stock" };

// Two transparent layers. The board holds tickets and counter labels and is
// repainted only when something on it changes. The live layer holds what moves
// between ticks, so chef tags glide with the chefs on a 120 Hz display.
export function createHud(renderer, camera, state, players, { you = -1, reduced = false, views, lens = {} } = {}) {
  const view = renderer?.domElement;
  if (!view?.parentElement || typeof document === "undefined") return { draw() {}, react() {}, reset() {}, dispose() {} };
  const layers = [0, 1].map(() => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    return canvas;
  });
  view.after(...layers);
  const shell = view.parentElement.classList.contains("stage");
  const [board, live] = layers.map((c) => c.getContext("2d"));
  let ctx = board;
  const at = new Vector3();
  let w = 0,
    h = 0,
    ratio = 1,
    css = 0,
    cssHeight = 0,
    sized = "",
    age = 99,
    bar = 0;
  function project(x, y, z) {
    at.set(x, y, z).project(camera);
    at.x = ((1 + at.x) * w) / 2;
    at.y = ((1 - at.y) * h) / 2;
    return at;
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
    ctx.font = font(size);
    ctx.fillText(t, x, y, max);
  }
  function wide(t, size) {
    ctx.font = font(size);
    return ctx.measureText(t).width;
  }
  function tag(t, x, y, bg, fg, size = 14, mark) {
    const gap = mark ? size * 1.35 : 0,
      a = wide(t, size) + size * 1.3 + gap;
    rect(x - a / 2, y - size * 0.914 + 2, a, size * 1.91, size, ink);
    rect(x - a / 2, y - size * 0.914, a, size * 1.85, size, bg);
    if (mark) icon(ctx, mark, x - a / 2 + size * 1.05, y, size * 1.5);
    text(t, x + gap / 2, y, size, fg);
  }
  function ticket(o, i, x, y, width) {
    const dish = recipes[o.dish],
      late = o.ticks < 600,
      a = late ? tray[0] : tray[i];
    const flash = late && !reduced && o.ticks % 60 > 40;
    rect(x, y + 4, width, 88, 15, ink);
    rect(x, y, width, 88, 15, flash ? "#ffe0c9" : paper);
    rect(x + 8, y + 7, 26, 26, 9, tray[i]);
    text(i ? "B" : "A", x + 21, y + 20.5, 17, paper);
    icon(ctx, o.dish, x + 51, y + 20, 28);
    text(dish.name, x + 70, y + 20, 16, ink, "left", width - 122);
    text(Math.ceil(o.ticks / 60) + "s", x + width - 12, y + 21, 15, a, "right");
    if (ready(o)) {
      rect(x + 9, y + 37, width - 18, 30, 9, o.taken ? "#f3e1c1" : yellow);
      text(o.taken ? "On its way to Serve" : "Ready · Pick up tray " + (i ? "B" : "A"), x + width / 2, y + 52.5, 15, ink);
    } else {
      let total = 0;
      for (const k of dish.needs) total += 1 + 0.42 * (steps[k]?.length ?? 0);
      let start = x + 9;
      for (const k of dish.needs) {
        const path = steps[k],
          done = o.parts.includes(k);
        const size = ((width - 18) * (1 + 0.42 * (path?.length ?? 0))) / total - 3;
        rect(start, y + 37, size, 30, 9, done ? mint : "#f3e1c1");
        icon(ctx, done ? k : (source[k] ?? k), start + 17, y + 52, 25);
        const tools = done || !path ? 0 : path.length * 19;
        text(done ? "✓" : (short[k] ?? label(k)), start + 31, y + 52.5, done ? 17 : 13, ink, "left", size - 36 - tools);
        for (let j = 0; j < path?.length && !done; j++) icon(ctx, path[j], start + size - tools + j * 19 + 8, y + 52, 18);
        start += size + 3;
      }
    }
    rect(x + 11, y + 74, width - 22, 6, 4, "#ecd7b6");
    rect(x + 11, y + 74, Math.max(6, ((width - 22) * o.ticks) / o.limit), 6, 4, a);
  }
  // What a tray still needs, floating in front of it.
  function missing(o, x, y) {
    let n = 0;
    for (const k of recipes[o.dish].needs) if (!o.parts.includes(k)) n++;
    if (!n || o.taken) return;
    const pitch = 25;
    rect(x - (n * pitch) / 2 - 5, y - 14, n * pitch + 10, 29, 14, "#272035e0");
    let j = 0;
    for (const k of recipes[o.dish].needs) if (!o.parts.includes(k)) icon(ctx, k, x + (j++ - (n - 1) / 2) * pitch, y, 22);
  }

  // Compare the few values the board shows instead of repainting every tick.
  const seen = [];
  let index = 0,
    dirty = true;
  function mark(v) {
    if (seen[index] !== v) {
      seen[index] = v;
      dirty = true;
    }
    index++;
  }
  function scan(mode, cpu) {
    index = 0;
    mark(mode);
    mark(cpu);
    mark(state.score);
    mark(state.combo);
    mark(state.served);
    mark(state.fever > 0);
    mark(state.fever >> 3);
    mark(state.chain >> 3);
    mark(Math.ceil((state.total - state.frame) / 60));
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i],
        o = state.orders[i];
      mark(nearest(state, p));
      mark(p.hand);
      mark(p.x < 0);
      mark(o.id);
      mark(o.parts.length);
      mark(o.taken);
      mark(o.ticks >> 3);
      mark(o.ticks < 600 && o.ticks % 60 > 40);
    }
    for (let i = 0; i < state.stations.length; i++) mark(state.stations[i].item);
  }
  function below(id) {
    const r = view.parentElement.querySelector(id)?.getBoundingClientRect();
    return r?.height ? r.bottom - view.getBoundingClientRect().top + 7 : 0;
  }
  function measure() {
    // Reading layout every frame would flush the shell's own updates.
    if (sized === view.width + "x" + view.height && age++ < 30) return false;
    age = 0;
    // Tickets start below the arcade's own bar, and the camera makes room.
    const under = shell ? Math.max(below("#progress"), below("#audio")) || 75 : 0,
      moved = Math.abs(under - bar) > 0.5;
    if (moved) bar = under;
    sized = view.width + "x" + view.height;
    css = view.clientWidth;
    cssHeight = view.clientHeight;
    lens.lift = shell ? Math.max(0, bar - 75) / cssHeight : 0;
    const scale = Math.max(0.53, Math.min(css / 1032, cssHeight / 675, 1.48));
    w = css / scale;
    h = cssHeight / scale;
    ratio = Math.min(2, window.devicePixelRatio || 1) * scale;
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (layers[0].width === width && layers[0].height === height) return moved;
    for (const c of layers) {
      c.width = width;
      c.height = height;
    }
    for (const s of sprites) s.code = null;
    return true;
  }
  const demanded = (key) => {
    for (const o of state.orders)
      if (!o.taken) for (const k of recipes[o.dish].needs) if ((source[k] ?? k) === key && !o.parts.includes(k)) return true;
    return false;
  };
  function paint(cpu) {
    ctx = board;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const scale = css / w,
      small = w < 890,
      top = shell ? Math.max(bar / scale, 65) : 17,
      compact = shell && h < 890;
    const width = Math.min(304, (w - 38) / 2);
    const one = nearest(state, state.chefs[0]),
      two = nearest(state, state.chefs[1]);
    for (const s of state.stations) {
      if (s.key === "belt") continue;
      const i = s === one && cpu !== 0 ? 0 : s === two && cpu !== 1 ? 1 : -1;
      const serve = s.key === "pass",
        a = s.key === "a",
        b = s.key === "b";
      let next = false;
      for (const p of state.chefs) if (p.slot !== cpu && (you < 0 || p.slot === you) && guides(state, p, s)) next = true;
      const { x, y } = project(s.x, serve ? 1.598 : s.z > 2 ? 0.596 : 1.72, s.z);
      const needed = supplies.includes(s.key) && demanded(s.key);
      const emphasis = i !== -1 || next || serve || a || b;
      if (small && !emphasis && !needed && !["wok", "board", "pot"].includes(s.key)) continue;
      const nearTop = s.z < -2 && y < top + (compact ? 66 : 93);
      const ty = nearTop ? top + (compact ? 82 : 110) : y;
      const bg = next ? yellow : i !== -1 ? players[i].accent : serve ? yellow : a || b ? tray[+b] : needed ? paper : ink;
      const fg = next || serve || (needed && i === -1) ? ink : i !== -1 ? contrast(players[i].accent) : paper;
      if (a || b) missing(state.orders[+b], x, ty + 32);
      if (!emphasis && !needed) ctx.globalAlpha = 0.8;
      tag((next && !serve ? "▼ " : "") + (serve ? "▲ SERVE" : s.item ? label(s.item) : label(s.key)), x, ty, bg, fg, emphasis ? 15 : 13);
      ctx.globalAlpha = 1;
    }
    ctx.save();
    if (compact) {
      ctx.translate(0, top);
      ctx.scale(1, 0.738);
    }
    ticket(state.orders[0], 0, w / 2 - width - 6, compact ? 0 : top, width);
    ticket(state.orders[1], 1, w / 2 + 6, compact ? 0 : top, width);
    ctx.restore();
    const f = state.fever;
    const bonus = f ? (state.level === 2 ? "FESTIVAL RUSH" : "FEVER") + " ×2" : state.combo % 3 ? 3 - (state.combo % 3) + " MORE TO FEVER" : state.combo ? state.combo + " COMBO" : shell && state.stars < 3 ? "NEXT ★  " + state.goals[state.stars].toLocaleString("en-US") : "COMBO";
    const cx = small ? w / 2 : w / 2 + width + 94,
      cy = small ? top + 122 : top + 35;
    rect(cx - 78, cy - 31, 156, 70, 14, f ? yellow : ink);
    text(bonus, cx, cy - 12, 13, f ? ink : paper, "center", 142);
    for (let i = 0; i < 3; i++)
      text("★", cx + (i - 1) * 24, cy + 11, 22, state.score >= state.goals[i] ? (f ? ink : yellow) : f ? "#d29424" : "#75687c");
    rect(cx - 65, cy + 26, 130, 5, 3, "#635565");
    rect(cx - 65, cy + 26, 130 * (f ? f / state.feverLimit : state.chain / state.chainLimit), 5, 3, f ? coral : mint);
    // The arcade already shows the score.
    if (!small && !shell) {
      const left = w / 2 - width - 94;
      rect(left - 78, top + 8, 156, 70, 14, ink);
      text(state.score.toLocaleString("en-US") + " pts", left, top + 30, 21, yellow);
      text(state.stars < 3 ? "NEXT ★  " + state.goals[state.stars].toLocaleString("en-US") : "ALL STARS", left, top + 57, 13, paper);
    }
    if (!shell) {
      const left = Math.ceil((state.total - state.frame) / 60);
      tag(Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + "   ·   " + state.served + " served", w / 2, h - 33, ink, paper);
    }
  }
  // Accent colors come from the player, so pick readable text for each one.
  const shades = new Map();
  function contrast(hex) {
    if (!shades.has(hex)) {
      const n = parseInt(hex.slice(1), 16);
      const light = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
      shades.set(hex, light > 118 ? ink : paper);
    }
    return shades.get(hex);
  }

  // Chef tags are small cached pictures, redrawn when their words change.
  const sprites = [0, 1].map(() => {
    const canvas = document.createElement("canvas");
    return { canvas, ctx: canvas.getContext("2d"), code: null, cpu: false, w: 0, x: 0, y: 0 };
  });
  function name(i, cpu) {
    const s = sprites[i],
      p = state.chefs[i];
    if (s.code === (p.hand ?? "") && s.cpu === (i === cpu)) return s;
    s.code = p.hand ?? "";
    s.cpu = i === cpu;
    const task = prep[p.hand];
    const who = i === cpu ? "CPU" : i === you ? "You" : "P" + (i + 1);
    const words = p.hand ? "  " + label(p.hand) + (task ? "  ›" : p.orderId ? "  › Serve" : "") : "";
    ctx = s.ctx;
    const a = wide(who + words, 15) + 22 + (p.hand ? 24 : 0) + (task ? 22 : 0);
    s.w = a;
    s.canvas.width = Math.ceil((a + 4) * ratio);
    s.canvas.height = Math.ceil(36 * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // The accent gives an edge, a triangle for the human seats and the name.
    const c = players[i].accent;
    rect(1, 2, a, 30, 15, c);
    rect(3, 4, a - 4, 26, 13, ink);
    text(who, 12, 17.5, 15, lighten(c), "left");
    let x = 12 + wide(who, 15);
    if (p.hand) {
      icon(ctx, p.hand, x + 20, 17, 24);
      x += 24;
      text(words, x, 17.5, 15, paper, "left");
      if (task) icon(ctx, task[0], x + wide(words, 15) + 13, 17, 20);
    }
    return s;
  }
  const tints = new Map();
  function lighten(hex) {
    if (!tints.has(hex)) {
      const n = parseInt(hex.slice(1), 16),
        part = (v) => Math.round(Math.max(v, 60) + (255 - Math.max(v, 60)) * 0.32);
      tints.set(hex, "rgb(" + part(n >> 16) + "," + part((n >> 8) & 255) + "," + part(n & 255) + ")");
    }
    return tints.get(hex);
  }

  const pops = Array.from({ length: 6 }, () => ({ age: 9, x: 0, z: 0, text: "", color: yellow, size: 24 }));
  let popped = 0;
  function pop(x, z, words, color, size) {
    const p = pops[popped++ % pops.length];
    p.age = 0;
    p.x = x;
    p.z = z;
    p.text = words;
    p.color = color;
    p.size = size;
  }
  function react(e) {
    if (e.kind === "serve") pop(e.x, e.z, "+" + e.points, yellow, 27);
    else if (e.kind === "star") pop(0, -0.4, "★ " + e.stars + " of 3", yellow, 32);
    else if (e.kind === "fever") pop(0, 0.6, state.level === 2 ? "Festival Rush ×2" : "Fever ×2", coral, 34);
    else if (e.kind === "expire") pop(e.x, e.z - 0.4, "Too late!", "#ffb09a", 22);
  }
  let empty = true;
  function draw(mode, cpu, alpha = 1, dt = 0, bridge = state.bridge) {
    const resized = measure();
    dirty ||= resized;
    if (mode !== "play" || !w) {
      age = 99;
      if (empty && !resized) return;
      for (const c of [board, live]) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, layers[0].width, layers[0].height);
      }
      empty = dirty = true;
      return;
    }
    empty = false;
    scan(mode, cpu);
    if (dirty) paint(cpu);
    dirty = false;

    ctx = live;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (state.level === 1) {
      const belt = state.stations[state.stations.length - 1];
      let next = false;
      for (let i = 0; i < 2; i++) if (i !== cpu && (you < 0 || i === you) && guides(state, state.chefs[i], belt)) next = true;
      project(0, 0.27, bridge);
      text("↔", at.x, at.y, 26, paper);
      project(0, 1.42, -bridge);
      if (belt.item) icon(ctx, belt.item, at.x, at.y - 25, 24);
      tag(next ? "▼ Belt" : "Belt", at.x, at.y, next ? yellow : ink, next ? ink : paper, 13);
    }
    for (let i = 0; i < 2; i++) {
      const s = name(i, cpu),
        above = views[i].z > -0.97;
      project(views[i].x, above ? 2.31 : 0, views[i].z + (above ? 0 : 0.557));
      s.x = at.x;
      s.y = at.y;
    }
    // Two chefs at one counter keep both tags readable.
    const [one, two] = sprites;
    const crowd = (one.w + two.w) / 2 + 4 - Math.abs(one.x - two.x);
    if (crowd > 0 && Math.abs(one.y - two.y) < 33) {
      const push = (one.x > two.x ? crowd : -crowd) / 2;
      one.x += push;
      two.x -= push;
    }
    ctx = live;
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i],
        s = sprites[i];
      const above = views[i].z > -0.97;
      // Keep a tag at the kitchen's edge inside the screen.
      const x = Math.max(s.w / 2 + 4, Math.min(w - s.w / 2 - 4, s.x)),
        y = s.y;
      ctx.drawImage(s.canvas, x - s.w / 2 - 1, y - 17, s.canvas.width / ratio, s.canvas.height / ratio);
      const task = prep[p.hand];
      if (p.work && task) {
        const rate = p.task ? (state.fever ? 2 : 1) : 0,
          part = Math.min(1, Math.max(0, p.work + (alpha - 1) * rate) / task[2]);
        const cy = y + (above ? 37 : -37);
        ctx.beginPath();
        ctx.arc(x, cy, 17, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(x, cy, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part);
        ctx.lineWidth = 6;
        ctx.strokeStyle = p.task ? yellow : "#a99a86";
        ctx.stroke();
      }
    }
    for (let i = 0; i < pops.length; i++) {
      const p = pops[i];
      if (p.age > 1.1) continue;
      p.age += dt;
      const u = p.age / 1.1,
        size = reduced ? 1 : 1 + 0.5 * Math.exp(-p.age * 11);
      if (u >= 1) continue;
      project(p.x, 1.9 + (reduced ? 0.5 : 1.3 * (1 - (1 - u) ** 2)), p.z);
      ctx.globalAlpha = Math.min(1, (1 - u) * 3);
      const { x, y } = at;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      ctx.font = font(p.size);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 7;
      ctx.strokeStyle = ink;
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
  function reset() {
    for (const p of pops) p.age = 9;
    dirty = true;
  }
  return { draw, react, reset, dispose: () => layers.forEach((c) => c.remove()) };
}
