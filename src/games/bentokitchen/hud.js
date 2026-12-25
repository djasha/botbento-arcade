import { Vector3 } from "three";
import { guides, label, nearest, prep, recipes, ready } from "./sim.js";
import { base, bins, DAY, goal, isFresh, steps, thirsty, zone } from "./bistro.js";
import { crops, dailies, feverRate, herbs, visiting } from "./campaign.js";
import { plated } from "./assets.js";
import { icon } from "./icons.js";

const ink = "#272035",
  paper = "#fff7df",
  mint = "#36d7b4",
  yellow = "#ffca4d",
  coral = "#ff7552";
const tray = ["#d94732", "#008578"];
const fonts = new Map();
const font = (size) => fonts.get(size) ?? fonts.set(size, "900 " + size + "px system-ui,sans-serif").get(size);
// Where each finished part starts, and the tools it passes on the way.
const before = Object.fromEntries(Object.entries(steps).map(([raw, [tool, made]]) => [made, [raw, tool]]));
const paths = new Map();
export function path(part) {
  if (!paths.has(part)) {
    const tools = [];
    let raw = part;
    for (; before[raw]; raw = before[raw][0]) tools.unshift(before[raw][1]);
    paths.set(part, { raw, tools });
  }
  return paths.get(part);
}
const garden = [...herbs, "matcha", "tea"];
const TICKET = 72;

// One board for tickets and counter labels, plus a live layer for temporary
// effects. The two cached tags can move without repainting either layer.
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
    pending = true,
    density = 0,
    bar = 0;
  function project(x, y, z) {
    at.set(x, y, z).project(camera);
    at.x = ((1 + at.x) * w) / 2;
    at.y = ((1 - at.y) * h) / 2;
    return at;
  }
  const grand = !!state.camp,
    cozy = state.mode === "cozy";
  /** [tool, result, ticks] when the food in hand still needs cooking. */
  function task(p) {
    if (!p.hand || p.orderId) return null;
    if (!grand) return prep[p.hand];
    const part = base(p.hand),
      want = goal(state, part);
    return want === part ? null : steps[part];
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
  // Reserve the painted label bounds. Moving names and short-lived rewards
  // can then avoid them without reading pixels or measuring any DOM nodes.
  const bounds = new Float32Array(4 * 48);
  let occupied = 0, fixed = 0;
  function reserve(x, y, halfWidth, halfHeight) {
    bounds[occupied++] = x - halfWidth;
    bounds[occupied++] = x + halfWidth;
    bounds[occupied++] = y - halfHeight;
    bounds[occupied++] = y + halfHeight;
  }
  function clearY(x, y, halfWidth, halfHeight) {
    let up = y, down = y;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < occupied; i += 4) {
        if (x + halfWidth < bounds[i] || x - halfWidth > bounds[i + 1]) continue;
        const lo = bounds[i + 2] - halfHeight, hi = bounds[i + 3] + halfHeight;
        if (up > lo && up < hi) { up = lo; moved = true; }
        if (down > lo && down < hi) { down = hi; moved = true; }
      }
      if (!moved) break;
    }
    return up < halfHeight || (down < h - halfHeight && down - y < y - up) ? down : up;
  }
  function tag(t, x, y, bg, fg, size = 14, mark) {
    const gap = mark ? size * 1.35 : 0,
      a = wide(t, size) + size * 1.3 + gap;
    if (x < -a / 2 || x > w + a / 2) return;
    x = Math.max(a / 2 + 3, Math.min(w - a / 2 - 3, x));
    if (ctx === board) reserve(x, y, a / 2 + 2, size + 2);
    rect(x - a / 2, y - size * 0.914 + 2, a, size * 1.91, size, ink);
    rect(x - a / 2, y - size * 0.914, a, size * 1.85, size, bg);
    if (mark) icon(ctx, mark, x - a / 2 + size * 1.05, y, size * 1.5);
    text(t, x + gap / 2, y, size, fg);
  }
  // A lacquer tab says which tray, the dish shows what to make, and one chip
  // per part shows where to start and every tool on the way.
  function ticket(o, i, x, y, width) {
    const dish = recipes[o.dish],
      late = !cozy && o.ticks < 600,
      tone = late ? tray[0] : tray[i],
      done = ready(o);
    const flash = late && !reduced && o.ticks % 60 > 40;
    rect(x, y + 4, width, TICKET, 16, "#1d172acc");
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, TICKET, 16);
    ctx.clip();
    rect(x, y, width, TICKET, 0, flash ? "#ffe0c9" : done && !o.taken ? "#fff0b8" : paper);
    rect(x, y, 30, TICKET, 0, tray[i]);
    rect(x + 30, y + TICKET - 6, width - 30, 6, 0, "#ecd7b6");
    rect(x + 30, y + TICKET - 6, cozy ? width - 30 : ((width - 30) * o.ticks) / o.limit, 6, 0, cozy ? mint : tone);
    ctx.restore();
    text(i ? "B" : "A", x + 15, y + TICKET / 2, 20, paper);
    ctx.fillStyle = o.fresh ? "#ffe07a" : "#f6e6c5";
    ctx.beginPath();
    ctx.arc(x + 58, y + 33, 23, 0, Math.PI * 2);
    ctx.fill();
    icon(ctx, plated(o.dish), x + 58, y + 33, 37);
    if (o.fresh) icon(ctx, "star", x + 76, y + 15, 15);
    // Today's visiting critic holds this one.
    if (grand && visiting(state, o.id)) {
      rect(x + 65, y + 38, 24, 24, 12, "#fff7df");
      icon(ctx, "critic", x + 77, y + 50, 21);
    }
    const left = x + 87,
      right = x + width - 9;
    text(dish.name, left, y + 16.5, 15, ink, "left", right - left - (cozy ? 0 : 42));
    if (!cozy) text(Math.ceil(o.ticks / 60) + "s", right, y + 16.5, 14, tone, "right");
    if (done) {
      rect(left, y + 30, right - left, 28, 10, o.taken ? "#f0dfbb" : yellow);
      icon(ctx, "pass", left + 17, y + 44, 21);
      text(o.taken ? "On its way" : "Ready! Pick it up", left + 33, y + 44.5, 14, ink, "left", right - left - 40);
      return;
    }
    let units = 0;
    for (const k of dish.needs) units += o.parts.includes(k) ? 1.25 : 1.25 + 0.86 * path(k).tools.length;
    const gap = 4,
      unit = Math.min(29, (right - left - gap * (dish.needs.length - 1)) / units);
    let at = left;
    for (const k of dish.needs) {
      const { raw, tools } = path(k),
        have = o.parts.includes(k);
      const wide = unit * (have ? 1.25 : 1.25 + 0.86 * tools.length);
      let busy = false;
      if (!have) for (const p of state.chefs) if (p.hand && !p.orderId && (grand ? goal(state, p.hand) : (prep[p.hand]?.[1] ?? p.hand)) === k) busy = true;
      if (busy) rect(at - 1.5, y + 28.5, wide + 3, 31, 11, "#e79a1d");
      rect(at, y + 30, wide, 28, 10, have ? mint : garden.includes(k) ? "#dcefb9" : "#f0dfbb");
      const size = Math.min(27, unit * 1.04);
      icon(ctx, have ? k : raw, at + unit * 0.625, y + 44, size, have ? 0.5 : 1);
      if (have) text("✓", at + wide / 2, y + 44.5, 19, "#0a5f50");
      else for (let j = 0; j < tools.length; j++) icon(ctx, tools[j], at + unit * (1.6 + 0.86 * j), y + 45, size * 0.72);
      at += wide + gap;
    }
  }
  // What a tray still needs, floating in front of it.
  function missing(o, x, y) {
    let n = 0;
    for (const k of recipes[o.dish].needs) if (!o.parts.includes(k)) n++;
    if (!n || o.taken) return;
    const pitch = 25;
    reserve(x, y, (n * pitch) / 2 + 6, 16);
    rect(x - (n * pitch) / 2 - 5, y - 14, n * pitch + 10, 29, 14, "#272035e0");
    let j = 0;
    for (const k of recipes[o.dish].needs) if (!o.parts.includes(k)) icon(ctx, k, x + (j++ - (n - 1) / 2) * pitch, y, 22);
  }

  // Ticket timers change more often than station labels. On wide screens
  // reserve the top band for tickets so a timer update can leave labels alone.
  const seen = [];
  let index = 0,
    dirty = true,
    timers = false;
  function mark(v, timer = false) {
    if (seen[index] !== v) {
      seen[index] = v;
      if (timer) timers = true;
      else dirty = true;
    }
    index++;
  }
  function scan(mode, cpu) {
    index = 0;
    timers = false;
    mark(mode);
    mark(cpu);
    mark(state.score);
    mark(state.combo);
    mark(state.served);
    mark(state.fever > 0);
    mark(state.fever >> 3, true);
    mark(state.chain >> 3, true);
    mark(state.daily);
    if (!grand) mark(Math.ceil((state.total - state.frame) / 60));
    else {
      mark(state.stations);
      mark(state.today.coins);
      mark(state.today.served);
      for (const p of state.camp.plots) mark(p.stage * 16 + p.water * 8 + p.crop);
    }
    // Labels follow the camera when it glides to show a new wing.
    mark(Math.round(camera.position.x * 60));
    mark(Math.round(camera.position.y * 60));
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i],
        o = state.orders[i];
      mark(nearest(state, p));
      mark(p.hand);
      mark(zone(p.x) * 2 + (p.x < 0));
      mark(o.id);
      mark(o.parts.length);
      mark(o.taken);
      mark(o.ticks >> 3, true);
      mark(o.ticks < 600 && o.ticks % 60 > 40, true);
      mark(o.fresh);
    }
    for (let i = 0; i < state.stations.length; i++) {
      mark(state.stations[i].item);
      mark(state.stations[i].stock === 0);
    }
  }
  function below(id) {
    const node = view.parentElement.querySelector(id);
    if (!node || node.hidden || node.style.visibility === "hidden") return 0;
    const r = node.getBoundingClientRect();
    return r.height ? r.bottom - view.getBoundingClientRect().top + 7 : 0;
  }
  // The drawing buffer may resize adaptively while the CSS layout stays put.
  const observer = new ResizeObserver(() => (pending = true));
  observer.observe(view);
  if (shell) for (const el of view.parentElement.querySelectorAll("#progress, #audio, .hudtop, #stats")) observer.observe(el);
  let pill;
  function measure() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!pending && density === dpr) return false;
    pending = false;
    density = dpr;
    // Tickets start below the arcade's own bar, and the camera makes room.
    if (grand && shell && !pill) {
      pill = view.parentElement.querySelector(".bk-play");
      if (pill) observer.observe(pill);
    }
    const under = shell ? Math.max(below("#progress"), below("#stats"), below("#audio"), below(".bk-play")) || 75 : 0,
      moved = Math.abs(under - bar) > 0.5;
    if (moved) bar = under;
    css = view.clientWidth;
    cssHeight = view.clientHeight;
    lens.lift = shell && cssHeight ? Math.max(0, bar - 75) / cssHeight : 0;
    const scale = Math.max(0.53, Math.min(css / 1032, cssHeight / 675, 1.48));
    w = css / scale;
    h = cssHeight / scale;
    ratio = dpr * scale;
    const ticketTop = shell ? Math.max(bar / scale, 65) : 17;
    lens.sideTickets = shell && cssHeight <= 480 && css >= 760;
    lens.tickets = (ticketTop + (lens.sideTickets ? 0 : TICKET + 7)) / h;
    lens.lift = Math.max(lens.lift, lens.tickets - 0.218);
    lens.phone = shell && (css <= 560 || cssHeight <= 480);
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (layers[0].width === width && layers[0].height === height) return moved;
    for (const c of layers) {
      c.width = width;
      c.height = height;
    }
    for (const s of sprites) s.served = undefined;
    return true;
  }
  const demanded = (key) => {
    for (const o of state.orders)
      if (!o.taken) for (const k of recipes[o.dish].needs) if (!o.parts.includes(k)) {
        const { raw } = path(k);
        if (raw === key || (key === "crate" && herbs.includes(raw))) return true;
      }
    return false;
  };
  function bed(s) {
    const plot = state.camp.plots[s.plot],
      name = label(crops[plot.crop].item === "leaf" ? "matcha" : crops[plot.crop].item);
    return !plot.stage ? "Plant " + name : plot.stage === 4 ? "Pick " + name : thirsty(plot) ? "Water" : "Growing";
  }
  function labels(cpu, top, small) {
    const one = nearest(state, state.chefs[0]),
      two = nearest(state, state.chefs[1]);
    for (const s of state.stations) {
      if (s.key === "belt" || s.off) continue;
      const i = s === one && cpu !== 0 ? 0 : s === two && cpu !== 1 ? 1 : -1;
      const serve = s.key === "pass",
        a = s.key === "a",
        b = s.key === "b";
      let next = false;
      for (const p of state.chefs) if (p.slot !== cpu && (you < 0 || p.slot === you) && guides(state, p, s)) next = true;
      const plot = s.key === "plot";
      // Beds speak up when a chef is close. Their drops and stars do the rest.
      if (plot && i === -1 && !next) continue;
      // Put back-row labels on the front lip, below the bell and the
      // moving plate. Leave a full head of space for the diners behind it.
      const back = s.z < -2.5 && !plot;
      const { x, y } = project(s.x, back ? 0.82 : s.z < -1 && !plot ? 1.02 : s.z > 2 ? (plot ? 0.3 : 0.596) : 1.72, back ? s.z + 0.55 : s.z);
      const needed = (bins.includes(s.key) || s.key === "crate") && demanded(s.key);
      const emphasis = i !== -1 || next || serve || a || b;
      if (small && !emphasis && !needed && !["wok", "board", "pot"].includes(s.key)) continue;
      // In the wings, name a counter only when it matters.
      if (s.zone && !emphasis && !needed && zone(state.chefs[you < 0 ? 0 : you].x) !== s.zone) continue;
      const ty = Math.max(y, top + TICKET + 22);
      const bg = next ? yellow : i !== -1 ? players[i].accent : serve ? yellow : a || b ? tray[+b] : needed ? paper : ink;
      const fg = next || serve || (needed && i === -1) ? ink : i !== -1 ? contrast(players[i].accent) : paper;
      if (a || b) missing(state.orders[+b], x, ty + 32);
      if (!emphasis && !needed) ctx.globalAlpha = 0.8;
      const words = plot ? bed(s) : serve ? (s.vip ? "▲ VIP +25%" : "▲ SERVE") : s.stock === 0 ? "Steaming…" : s.item ? label(s.item) : label(s.key);
      const size = back ? (emphasis ? 12 : 11) : emphasis ? 15 : 13;
      tag((next && !serve ? "▼ " : "") + words, x, ty, bg, fg, size, needed && !next ? s.key : undefined);
      ctx.globalAlpha = 1;
    }
  }
  function paint(cpu) {
    ctx = board;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const small = w < 890,
      top = shell ? Math.max(bar * w / css, 65) : 17;
    const width = Math.min(312, (w - 38) / 2),
      event = dailies[state.daily];
    // Split the ticket pair around the customer walkway on short phones.
    const split = lens.sideTickets, inset = 28;
    if (dirty || !shell || small || split) {
      ctx.clearRect(0, 0, w, h);
      occupied = 0;
      // Keep score bursts and chef tags below the customer walkway too.
      const walkway = project(0, 1.05, -3.04).y;
      reserve(w / 2, 0, w / 2, Math.max(top + TICKET + 6, walkway));
      if (small) reserve(w / 2, top + TICKET + 40, event ? 200 : 80, 40);
      labels(cpu, top, small);
      fixed = occupied;
    } else {
      ctx.clearRect(0, 0, w, top + TICKET + 6);
    }
    ticket(state.orders[0], 0, split ? inset : w / 2 - width - 5, top, width);
    ticket(state.orders[1], 1, split ? w - inset - width : w / 2 + 5, top, width);
    const f = state.fever,
      stars = grand && !cozy ? state.today.coins : state.score;
    const goals = state.goals;
    const next = cozy ? "★ in " + (6 - (state.today.served % 6)) + " dishes" : state.stars < 3 ? "Next ★ " + (goals[state.stars] - stars).toLocaleString("en-US") : "All stars!";
    const bonus = f ? (state.level === 2 ? "Festival Rush" : "Fever") + (grand ? " ×" + feverRate(state) : " ×2") : state.combo % 3 ? 3 - (state.combo % 3) + " more to fever" : state.combo ? state.combo + " combo!" : next;
    const cx = split ? w - inset - width / 2 : small ? w / 2 + (event ? 118 : 0) : w / 2 + width + 91,
      cy = split || small ? top + TICKET + 40 : top + 32;
    rect(cx - 78, cy - 28, 156, TICKET - 4, 16, "#1d172acc");
    rect(cx - 78, cy - 32, 156, TICKET, 16, f ? yellow : "#312643");
    text(bonus, cx, cy - 14, 14, f ? ink : paper, "center", 142);
    if (cozy) {
      // Six guests make a star here, and nobody is counting seconds.
      const served = state.today.served % 6;
      for (let i = 0; i < 6; i++) icon(ctx, "pass", cx + (i - 2.5) * 21, cy + 9, 20, i < served ? 1 : 0.24);
    } else for (let i = 0; i < 3; i++) icon(ctx, "star", cx + (i - 1) * 28, cy + 9, 26, stars >= goals[i] ? 1 : 0.24);
    rect(cx - 62, cy + 27, 124, 5, 3, f ? "#d29424" : "#5b4a72");
    rect(cx - 62, cy + 27, 124 * (f ? f / state.feverLimit : state.chain / state.chainLimit), 5, 3, f ? coral : mint);
    if (event && split) occasion(event, inset + width / 2, cy, false);
    else if (event) occasion(event, small ? w / 2 - 84 : w / 2 - width - 94, small ? cy : top + (shell ? 32 : 98), small);
    // The arcade already shows the score.
    if (!small && !shell) {
      const left = w / 2 - width - 94;
      rect(left - 78, top + 8, 156, 70, 14, ink);
      text(state.score.toLocaleString("en-US") + " pts", left, top + 30, 21, yellow);
      text(state.stars < 3 ? "NEXT ★  " + state.goals[state.stars].toLocaleString("en-US") : "ALL STARS", left, top + 57, 13, paper);
    }
    if (!shell) {
      const left = grand ? (cozy ? 0 : Math.ceil((DAY - state.dayTick) / 60)) : Math.ceil((state.total - state.frame) / 60);
      tag(Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") + "   ·   " + state.served + " served", w / 2, h - 33, ink, paper);
    }
  }
  /** Today's event: a paper tag on wide screens, one slim line on small ones. */
  function occasion({ name, tag }, cx, cy, small) {
    if (small) {
      rect(cx - 112, cy - 11, 224, 30, 15, "#1d172acc");
      rect(cx - 112, cy - 13, 224, 30, 15, "#312643");
      icon(ctx, state.daily, cx - 93, cy + 2, 24);
      return text(tag, cx + 12, cy + 2.5, 16, "#ffe9b8", "center", 184);
    }
    rect(cx - 96, cy - 22, 176, 50, 16, "#1d172acc");
    rect(cx - 96, cy - 25, 176, 50, 16, "#312643");
    icon(ctx, state.daily, cx - 74, cy, 32);
    text(name, cx - 53, cy - 9, 13, yellow, "left", 126);
    text(tag, cx - 53, cy + 9, 12.5, paper, "left", 126);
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
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;will-change:transform;visibility:hidden";
    layers[1].after(canvas);
    return { canvas, ctx: canvas.getContext("2d"), code: null, cpu: false, w: 0, x: 0, y: 0, left: NaN, top: NaN };
  });
  function name(i, cpu) {
    const s = sprites[i],
      p = state.chefs[i];
    const tool = task(p)?.[0],
      served = !!p.orderId;
    if (s.code === p.hand && s.tool === tool && s.served === served && s.cpu === (i === cpu)) return s;
    s.code = p.hand;
    s.tool = tool;
    s.served = served;
    s.cpu = i === cpu;
    const who = i === cpu ? "CPU" : i === you ? "You" : "P" + (i + 1);
    const words = p.hand ? "  " + label(p.hand) + (isFresh(p.hand) ? " ✦" : "") + (tool ? "  ›" : p.orderId ? "  › Serve" : "") : "";
    ctx = s.ctx;
    const a = wide(who + words, 15) + 22 + (p.hand ? 24 : 0) + (tool ? 22 : 0);
    s.w = a;
    s.canvas.width = Math.ceil((a + 4) * ratio);
    s.canvas.height = Math.ceil(36 * ratio);
    s.canvas.style.width = s.canvas.width / density + "px";
    s.canvas.style.height = s.canvas.height / density + "px";
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // The accent gives an edge, a triangle for the human seats and the name.
    const c = players[i].accent;
    rect(1, 2, a, 30, 15, c);
    rect(3, 4, a - 4, 26, 13, ink);
    text(who, 12, 17.5, 15, lighten(c), "left");
    let x = 12 + wide(who, 15);
    if (p.hand) {
      icon(ctx, p.orderId ? plated(p.hand) : base(p.hand), x + 20, 17, 24);
      x += 24;
      text(words, x, 17.5, 15, paper, "left");
      if (tool) icon(ctx, tool, x + wide(words, 15) + 13, 17, 20);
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

  const pops = Array.from({ length: 8 }, () => ({ age: 9, x: 0, z: 0, text: "", color: yellow, size: 24 }));
  let popped = 0;
  function pop(x, z, words, color, size) {
    const p = pops[popped++ % pops.length];
    p.age = 0;
    p.x = x;
    p.z = z;
    p.text = words;
    p.width = wide(words, size) + 16;
    p.color = color;
    p.size = size;
  }
  function react(e) {
    if (e.kind === "serve") {
      // Float rewards over the clear floor between the chefs and trays.
      const x = e.vip ? 2.2 : e.x;
      pop(x, e.z + 2.7, "+" + e.points + (grand ? " coins" : ""), yellow, 24);
      if (e.fresh) pop(x, e.z + 1.8, "Garden Fresh +50%", "#b8f07a", 18);
      if (e.critic) pop(x, e.z + 0.9, "Grand Critic +50%", "#ffc4e4", 21);
      if (e.chained) pop(x, e.z + 0.9, "Rush chain +25%", "#ffc08a", 18);
    } else if (e.kind === "harvest") pop(e.x, e.z, crops[e.crop].name + "!", "#b8f07a", 23);
    else if (e.kind === "wait") pop(e.x, e.z, "Almost ready…", "#ffe9b8", 18);
    else if (e.kind === "star" && cozy) pop(0, -0.4, "★ Star earned", yellow, 30);
    else if (e.kind === "star") pop(0, -0.4, "★ " + e.stars + " of 3", yellow, 32);
    else if (e.kind === "fever") pop(0, 0.6, state.level === 2 ? "Festival Rush ×2" : grand ? "Fever ×" + feverRate(state) : "Fever ×2", coral, 34);
    else if (e.kind === "open" && dailies[state.daily]) pop(0, -0.4, dailies[state.daily].name + "!", yellow, 30);
    else if (e.kind === "tip" && e.points) pop(Math.sign(e.x) * 3, e.z + 3.1, "+" + e.points + " Dine-In Delight", yellow, 20);
    else if (e.kind === "loved") pop(e.x > 4 ? 2.2 : e.x, e.z + 3.35, grand ? "★ Favorite dish! +20%" : "★ Favorite dish!", "#ffb5d2", 18);
    else if (e.kind === "five" && e.pass) pop(e.x, e.z - 0.5, "High five!", "#8ff0d2", 23);
    else if (e.kind === "expire") pop(e.x, e.z - 0.4, "Too late!", "#ffb09a", 22);
  }
  let empty = true, liveDirty = false, stations, pans;
  // Only the belt needs a full-height moving layer. For work rings and
  // floating words clear the small regions dirtied by the preceding frame.
  const regions = new Float32Array(4 * (4 + pops.length));
  let end = 0;
  function region(x, y, width, height) {
    regions[end++] = x - width / 2;
    regions[end++] = y - height / 2;
    regions[end++] = width;
    regions[end++] = height;
  }
  function overlay() {
    if (liveDirty) return;
    liveDirty = true;
    live.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  function prepare(mode) {
    if (mode === "play" && (!grand || state.phase === "play") && empty) pending = true;
    if (measure()) dirty = true;
  }
  function draw(mode, cpu, alpha = 1, dt = 0, bridge = state.bridge) {
    const playing = mode === "play" && (!grand || state.phase === "play");
    if (!playing || !w) {
      if (empty) return;
      for (const c of [board, live]) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, layers[0].width, layers[0].height);
      }
      for (const s of sprites) s.canvas.style.visibility = "hidden";
      liveDirty = false;
      empty = dirty = true;
      return;
    }
    if (empty) for (const s of sprites) s.canvas.style.visibility = "";
    empty = false;
    scan(mode, cpu);
    if (dirty || timers) paint(cpu);
    dirty = false;

    ctx = live;
    if (liveDirty) {
      if (state.level === 1) ctx.clearRect(0, 0, w, h);
      else for (let i = 0; i < end; i += 4) ctx.clearRect(regions[i], regions[i + 1], regions[i + 2], regions[i + 3]);
    }
    end = 0;
    liveDirty = false;
    if (state.level === 1) {
      overlay();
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
      project(views[i].x, above ? 2.64 : 0, views[i].z + (above ? 0 : 0.557));
      s.x = Math.max(s.w / 2 + 4, Math.min(w - s.w / 2 - 4, at.x));
      s.y = at.y;
    }
    // Two chefs at one counter keep both tags readable.
    occupied = fixed;
    const one = sprites[0], two = sprites[1];
    const crowd = (one.w + two.w) / 2 + 4 - Math.abs(one.x - two.x);
    if (crowd > 0 && Math.abs(one.y - two.y) < 33) {
      const left = one.x < two.x ? one : two;
      const right = left === one ? two : one;
      const gap = (left.w + right.w) / 2 + 4;
      left.x = Math.max(left.w / 2 + 4, Math.min(left.x - crowd / 2, w - right.w / 2 - gap - 4));
      right.x = left.x + gap;
      if (right.x + right.w / 2 + 4 > w) right.y += 36;
    }
    ctx = live;
    for (let i = 0; i < 2; i++) {
      const p = state.chefs[i],
        s = sprites[i];
      const above = views[i].z > -0.97;
      // Keep a tag at the kitchen's edge inside the screen.
      const x = Math.max(s.w / 2 + 4, Math.min(w - s.w / 2 - 4, s.x)),
        y = clearY(x, s.y, s.w / 2, 18);
      reserve(x, y, s.w / 2, 17);
      const left = Math.round((x - s.w / 2 - 1) * ratio) / density,
        top = Math.round((y - 17) * ratio) / density;
      if (left !== s.left || top !== s.top) {
        s.left = left;
        s.top = top;
        s.canvas.style.transform = "translate3d(" + left + "px," + top + "px,0)";
      }
      const job = task(p);
      if (p.work && job) {
        overlay();
        const quick = p.task === "board" && grand && state.camp.machines.includes("turbo") ? 2 : 1;
        const rate = p.task ? (state.fever ? 2 : 1) * quick : 0,
          part = Math.min(1, Math.max(0, p.work + (alpha - 1) * rate) / job[2]);
        const cy = y + (above ? 37 : -37);
        region(x, cy, 42, 42);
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
    // Hands-free pans carry their own timers.
    if (stations !== state.stations) {
      stations = state.stations;
      pans = grand && stations.find((s) => s.slots);
    }
    for (let i = 0; pans && i < 2; i++) {
      const pan = pans.slots[i];
      if (!pan) continue;
      overlay();
      project(pans.x + (i ? 0.36 : -0.36), 1.42, pans.z + 0.5);
      const { x, y } = at,
        ticks = steps[base(pan.item)]?.[2] ?? 1;
      ctx.beginPath();
      region(x, y, 32, 32);
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fillStyle = pan.done ? mint : ink;
      ctx.fill();
      if (pan.done) text("✓", x, y + 1, 16, ink);
      else {
        ctx.beginPath();
        ctx.arc(x, y, 8.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, (pan.work + alpha) / ticks));
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = yellow;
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
      overlay();
      project(p.x, 1.9 + (reduced ? 0.5 : 1.3 * (1 - (1 - u) ** 2)), p.z);
      ctx.globalAlpha = Math.min(1, (1 - u) * 3);
      const width = p.width * size, height = (p.size * 1.4 + 12) * size;
      let x = Math.max(width / 2, Math.min(w - width / 2, at.x));
      let y = clearY(x, at.y, width / 2, height / 2);
      // Several awards at once can fill a column. Try the opposite side
      // of the aisle before allowing the controls to cover the last one.
      if (y + height / 2 > h - 86) {
        const alternate = w / 2 + (x < w / 2 ? 1 : -1) * Math.min(126, (w - width) / 2);
        const altY = clearY(alternate, at.y, width / 2, height / 2);
        if (altY < y) {
          x = alternate;
          y = altY;
        }
      }
      reserve(x, y, width / 2, height / 2);
      region(x, y, width, height);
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
  function dispose() {
    observer.disconnect();
    for (const s of sprites) s.canvas.remove();
    for (const layer of layers) layer.remove();
  }
  return { draw, react, reset, dispose, prepare };
}
