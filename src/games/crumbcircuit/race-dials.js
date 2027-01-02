import { DRIFT_READY } from "./handling.js";
import { SNAP_TICKS } from "./sim.js";
import { letter, measure } from "./lettering.js";

// The cockpit, painted as toys: a tin speedometer, enamel bolts for boost, a
// strip of embossed tape for advice and die-cut stickers for the big moments.
export const ink = "#232038",
  paper = "#fff6de",
  tomato = "#dc3f2a",
  teal = "#0c7c78",
  honey = "#ffc53d";
const TOP = 120;
const FROM = Math.PI * 0.75,
  SWEEP = Math.PI * 1.5;
const BOLT = "M13.5 0L1 18.5H9.6L6.6 33L22 12.6H12.9L17.4 0Z";

const down = (ctx, y, h, ...stops) => {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
};
function plate(ctx, x, y, w, h, r, fill, line, width) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function disc(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
// A darker and a lighter version of a driver's paint.
function shade(hex, t) {
  const n = parseInt(hex.slice(1), 16),
    to = t < 0 ? 0 : 255;
  return "#" + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * Math.abs(t)).toString(16).padStart(2, "0")).join("");
}

// Everything on the dial that never changes. 150 units square.
export function dialFace(ctx, paint) {
  const c = 75;
  disc(ctx, c, c + 2.5, 72, "#120c1c66");
  disc(ctx, c, c, 71.5, down(ctx, 3, 144, "#fff3c4", "#e5ac4b", "#8a5220", "#d99c42"));
  disc(ctx, c, c, 66, down(ctx, 9, 132, "#7c4618", "#f4cf7d"));
  disc(ctx, c, c, 63.5, ink);
  disc(ctx, c, c, 61.5, paper);
  // A printed band in the driver's own paint, red where the toy is flat out.
  for (const [from, to, colour] of [
    [0, 84, shade(paint, 0.06)],
    [85, TOP, tomato],
  ]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(c, c, 54.5, FROM + (from / TOP) * SWEEP, FROM + (to / TOP) * SWEEP);
    ctx.stroke();
  }
  ctx.strokeStyle = ink;
  for (let v = 0; v <= TOP; v += 5) {
    const a = FROM + (v / TOP) * SWEEP,
      major = v % 20 === 0;
    ctx.lineWidth = major ? 2.6 : 1.1;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (major ? 46 : 51), c + Math.sin(a) * (major ? 46 : 51));
    ctx.lineTo(c + Math.cos(a) * 58.5, c + Math.sin(a) * 58.5);
    ctx.stroke();
  }
  for (const v of [20, 40, 60, 80, 100]) {
    const a = FROM + (v / TOP) * SWEEP;
    letter(ctx, String(v), c + Math.cos(a) * 36, c + Math.sin(a) * 36, 7.4, { fill: ink, lean: 0, weight: 2.6, gap: 3.8 });
  }
  const glass = ctx.createLinearGradient(28, 14, 84, 92);
  glass.addColorStop(0, "#ffffffb0");
  glass.addColorStop(0.5, "#ffffff00");
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(c - 14, c - 30, 40, 24, -0.5, 0, Math.PI * 2);
  ctx.fill();
}

// The needle turns as its own little sheet, so it never costs a repaint.
export function needle(ctx) {
  ctx.fillStyle = "#1a102455";
  ctx.beginPath();
  ctx.moveTo(12.4, 66);
  ctx.lineTo(16, 13);
  ctx.lineTo(19.6, 66);
  ctx.fill();
  ctx.fillStyle = down(ctx, 10, 70, "#ff6a4d", "#c42a1c");
  ctx.beginPath();
  ctx.moveTo(10.6, 76);
  ctx.lineTo(14.1, 11);
  ctx.quadraticCurveTo(15, 9, 15.9, 11);
  ctx.lineTo(19.4, 76);
  ctx.fill();
  disc(ctx, 15, 65, 10.5, "#1a102466");
  disc(ctx, 15, 64, 10, down(ctx, 54, 20, "#fff0b6", "#c98a35", "#8d5524"));
  disc(ctx, 15, 64, 5, down(ctx, 59, 10, "#8d5524", "#ffe7a0"));
}

// The counter window under the hub. 92 by 46 units.
export function counter(panel, speed) {
  panel.refresh(String(speed), (ctx) => {
    plate(ctx, 2, 2, 88, 41, 11, down(ctx, 2, 41, "#fff0b6", "#b87a30"));
    plate(ctx, 4.5, 4.5, 83, 36, 9, down(ctx, 4, 37, "#15132a", "#2f2b4b"));
    letter(ctx, String(speed), 46, 22.5, 26, { fill: ["#fffdf3", "#ffe6a8"], weight: 3.7, lean: 0.06, limit: 76 });
  });
}

export const turn = (speed) => (0.5 - Math.min(1.03, Math.max(-0.01, speed / TOP))) * SWEEP;

function word(c, tick) {
  const fuel = c.charge >= 30;
  if (c.finishAt) return ["FINISH", ink, paper];
  if (c.stun > 0) return ["HIT", tomato, paper];
  if (c.drift >= DRIFT_READY) return ["RELEASE", honey, ink];
  if (c.drift > 0) return ["DRIFT", "#2260a8", paper];
  if (c.boost > 0) return ["TURBO", tomato, paper];
  if (c.draft) return ["DRAFT", teal, paper];
  return fuel ? ["READY", teal, paper] : ["CHARGE", "#4d4860", paper];
}

// The painted tin tail of the dial, 226 by 150 units. Each bolt is one paid boost.
export function tail(panel, c, tick, split, paint) {
  const fuel = Math.floor(c.charge),
    drift = Math.ceil(c.drift * 24),
    hot = c.drift >= DRIFT_READY,
    left = hot && tick <= c.snapUntil ? Math.ceil(((c.snapUntil - tick) * 12) / SNAP_TICKS) : 0;
  const [title, colour, text] = word(c, tick);
  panel.refresh([title, drift, left, fuel, split && c.place, split && c.lap].join("-"), (ctx) => {
    const top = split ? 17 : 46,
      foot = 143;
    plate(ctx, -30, top + 3, 251, foot - top, 20, "#120c1c55");
    plate(ctx, -30, top, 251, foot - top, 20, down(ctx, top, foot - top, shade(paint, 0.24), paint, shade(paint, -0.3)));
    plate(ctx, -30, top + 4.5, 246.5, foot - top - 9, 16, null, "#fff6deb8", 1.5);
    if (split) {
      plate(ctx, 72, 24, 38, 22, 7, paper);
      letter(ctx, "P" + (c.slot + 1), 91, 35, 13, { fill: ink, lean: 0 });
      const line = { fill: paper, edge: [ink, 2.3], lean: 0 };
      letter(ctx, c.place + "/6", 132, 35, 12.5, { ...line, limit: 30 });
      letter(ctx, "LAP " + c.lap, 184, 35, 12.5, { ...line, limit: 48 });
    }
    plate(ctx, 70, 52, 143, 49, 14, ink, "#ffffff3d", 1.2);
    for (let i = 0; i < 3; i++) {
      const fill = Math.min(1, Math.max(0, c.charge / 30 - i)),
        full = fill >= 1,
        path = new Path2D(BOLT);
      ctx.save();
      ctx.translate(83 + i * 46, 59.5);
      ctx.scale(1.08, 1.05);
      ctx.lineJoin = "round";
      ctx.lineWidth = full ? 5 : 3.2;
      ctx.strokeStyle = full ? "#fff3c9" : "#6a6586";
      ctx.stroke(path);
      ctx.fillStyle = "#3b3757";
      ctx.fill(path);
      if (fill > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(-2, 33 * (1 - fill), 28, 34);
        ctx.clip();
        ctx.fillStyle = full ? down(ctx, 0, 33, "#ffe681", "#ffb020") : "#d98a2f";
        ctx.fill(path);
        ctx.restore();
      }
      if (full) {
        ctx.strokeStyle = "#fffdf0";
        ctx.lineWidth = 1.5;
        ctx.stroke(new Path2D("M14 3L5.4 15.6"));
      }
      ctx.restore();
    }
    // Embossed tape. While you slide it fills up like a tape measure.
    plate(ctx, 70, 107, 143, 27, 4, drift && !hot ? ink : colour);
    if (drift && !hot) {
      ctx.fillStyle = colour;
      ctx.fillRect(70, 107, 143 * Math.min(1, drift / 24), 27);
      ctx.fillStyle = honey;
      ctx.fillRect(70 + 143 * DRIFT_READY - 1.5, 107, 3, 27);
    } else if (hot && left) {
      ctx.fillStyle = "#fff6de";
      ctx.fillRect(70, 129, (143 * left) / 12, 5);
    } else {
      ctx.fillStyle = "#ffffff38";
      ctx.fillRect(70, 107, 143, 2);
    }
    plate(ctx, 70, 107, 143, 27, 4, null, ink, 1.6);
    letter(ctx, title, 141.5, 120, 14, { fill: text, lean: 0.06, limit: 126, edge: text === paper ? ["#0000003a", 1] : undefined });
  });
}

// Three enamel lamps on a hanging sign. 300 by 92 units.
export function lights(panel, t, c, auto) {
  const step = Math.ceil(-t / 48),
    go = t >= 0;
  const ready = c.launch > 0 && c.launch <= 48;
  const title = go ? (ready ? "QUICK START" : "GO!") : step === 1 ? (ready ? "HOLD GAS" : "GAS NOW") : auto ? "GAS ON 1" : "WAIT FOR 1";
  panel.refresh(Math.max(0, step) + "-" + title, (ctx) => {
    plate(ctx, 3, 9, 294, 80, 22, "#120c1c55");
    plate(ctx, 3, 5, 294, 80, 22, down(ctx, 5, 80, "#fffdf3", "#f1dcae"));
    plate(ctx, 9, 11, 282, 68, 17, go ? teal : ink);
    plate(ctx, 13, 15, 274, 60, 14, null, "#fff6de66", 1.3);
    for (let i = 0; i < 3; i++) {
      const x = 41 + i * 39,
        lit = i < 4 - step,
        colour = !lit ? "#454062" : go ? "#8dffd0" : step === 1 ? honey : "#ff5a3c";
      disc(ctx, x, 45, 18, down(ctx, 27, 36, "#fff0b6", "#a86d2b"));
      disc(ctx, x, 45, 15, colour);
      if (lit) {
        ctx.fillStyle = "#ffffffa8";
        ctx.beginPath();
        ctx.ellipse(x - 5, 38, 5.5, 3.4, -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!go) letter(ctx, String(3 - i), x, 46, 14, { fill: lit ? ink : paper, lean: 0 });
    }
    letter(ctx, title, 213, 45, title === "GO!" ? 34 : 21, { fill: ["#fffef6", "#ffe08a"], edge: ["#15122a", 1.5], limit: 128 });
  });
}

// Keep time-sensitive instructions next to the car in both viewports. The
// paper label can then remain available for team position and network status.
const cheer = [["#fffdf0", "#ffd75e"], ink],
  warn = [["#fff3ea", "#ff8a66"], "#5c1414"],
  cue = [["#ffffff", "#9ff5df"], "#0b5563"];
export function raceCall(c, tick) {
  if (c.finishAt) return ["FINISHED", cheer];
  if (c.air > 0 && !c.rollAt && tick - c.hopAt <= 24) return ["TAP DRIFT / ROLL", cheer];
  if (c.drift >= DRIFT_READY && tick <= c.snapUntil) return ["RELEASE DRIFT", cheer];
  if (c.noteUntil > tick && c.note && c.note !== "Boost!" && c.note !== "Quick start") {
    if (c.note === "Tap Drift to roll") return;
    return [c.note.toUpperCase(), c.impactAt + 48 >= tick ? warn : cue];
  }
  if (c.draft && c.charge >= 30 && c.boost <= 0) return ["DRAFT / BOOST NOW", cue];
}

// A die-cut sticker. Every message in a view has the same letter size, so a
// long one takes a second line or moves below the gauge instead of shrinking.
export const CALL = { w: 680, h: 128, cap: 24 };
const PEN = 3.9,
  GAP = 5.6,
  LINE = 1.72,
  // Coloured edge, dark backing and paper rim, from the letter outwards.
  SKIN = [2.1, 3.4, 1.2];
const WIDE = PEN + 2 * SKIN.reduce((a, b) => a + b);
const long = (text) => measure(text, GAP, WIDE);
const BADGE = 2.5;

// `beside` is the free width next to the gauge and `below` the one under it.
export function callShape(message, combo, cap, beside, below) {
  const badge = combo > 1 ? BADGE : 0,
    words = message.split(" ");
  const one = { lines: [message], wide: long(message) + badge };
  const two = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])
    .map((lines) => ({ lines, wide: Math.max(long(lines[0]), long(lines[1]) + badge) }))
    .sort((a, b) => a.wide - b.wide)[0];
  const shapes = two ? [one, two] : [one];
  for (const [room, under] of [
    [beside, false],
    [below, true],
  ])
    for (const shape of shapes) {
      // A tenth smaller is hard to notice. Any less would be hard to read.
      const fits = Math.min(cap, room / shape.wide);
      if (fits >= cap * (shape === shapes.at(-1) ? 0.9 : 1)) return { ...shape, cap: fits, under };
    }
  const last = shapes.at(-1);
  return { ...last, cap: below / last.wide, under: true };
}

export function callout(panel, [, [fill, edge]], { lines, wide }, combo) {
  panel.refresh(lines.join("/") + edge + combo, (ctx) => {
    const { w, h, cap } = CALL,
      run = combo > 1;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.022);
    const left = (-wide * cap) / 2;
    const rows = lines.map((text, i) => {
      const size = long(text) + (run && i === lines.length - 1 ? BADGE : 0);
      return { text, x: left + ((wide - size) / 2 + long(text) / 2) * cap, y: (i - (lines.length - 1) / 2) * LINE * cap, end: left + ((wide + size) / 2) * cap };
    });
    // All the paper first, then all the backing, so two lines are one sticker.
    const pass = (colour, weight, more) => {
      for (const { text, x, y } of rows) letter(ctx, text, x, y, cap, { fill: colour, weight, gap: GAP, ...more });
    };
    pass(paper, WIDE);
    pass("#17122b", WIDE - 2 * SKIN[2]);
    pass(fill, PEN, { edge: [edge, SKIN[0]] });
    if (run) {
      const { end, y } = rows.at(-1);
      ctx.translate(end - cap * 1.16, y);
      ctx.rotate(0.14);
      const star = (r, colour) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        for (let i = 0; i < 24; i++) ctx.lineTo(Math.cos((i * Math.PI) / 12) * (i % 2 ? r : r * 0.82), Math.sin((i * Math.PI) / 12) * (i % 2 ? r : r * 0.82));
        ctx.fill();
      };
      star(cap * 1.24, "#17122b");
      star(cap * 1.15, paper);
      star(cap * 1.02, tomato);
      letter(ctx, "\u00d7" + combo, 0, 0, cap * 0.78, { fill: paper, edge: ["#5c1414", 1.6], lean: 0 });
    }
  });
}

// A pennant over the other player's car. 70 by 58 units.
export function pennant(panel, slot, paint) {
  panel.refresh("P" + slot, (ctx) => {
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.roundRect(5, 4, 60, 34, 10);
    ctx.moveTo(25, 37);
    ctx.lineTo(35, 54);
    ctx.lineTo(45, 37);
    ctx.fillStyle = paint;
    ctx.strokeStyle = paper;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fill();
    letter(ctx, "P" + (slot + 1), 35, 21, 19, { fill: paper, edge: [ink, 2.6], lean: 0 });
  });
}

// A felt patch with the whole lap stitched on, drawn once. Cars are pins.
export function patch(ctx, w, h, route, start) {
  plate(ctx, 4, 7, w - 8, h - 9, 22, "#120c1c55");
  plate(ctx, 4, 3, w - 8, h - 9, 22, down(ctx, 3, h - 9, "#2d7a72", "#1c5a5c"));
  // Wool, as short hairs in both directions.
  for (let i = 0; i < 900; i++) {
    const x = 7 + ((i * 97.13) % (w - 14)),
      y = 6 + ((i * 41.77) % (h - 15));
    ctx.strokeStyle = i % 2 ? "#ffffff12" : "#06262812";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(i) * 4, y + Math.sin(i) * 4);
    ctx.stroke();
  }
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.setLineDash([6.5, 5]);
  plate(ctx, 9, 8, w - 18, h - 19, 17, null, "#ffe9b8", 1.8);
  ctx.setLineDash([]);
  for (const [colour, width] of [["#0b3236", 12], ["#fff3d6", 8.4]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke(route);
  }
  ctx.setLineDash([1.6, 4.4]);
  ctx.strokeStyle = "#c79c5f";
  ctx.lineWidth = 1.7;
  ctx.stroke(route);
  ctx.setLineDash([]);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.a);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = (i + (i > 2)) % 2 ? ink : "#fff";
    ctx.fillRect(i > 2 ? 0 : -3, -4.5 + (i % 3) * 3, 3, 3);
  }
  ctx.restore();
}

// A glass-headed sewing pin. 24 units square.
export function pin(ctx, colour) {
  disc(ctx, 12.8, 13.6, 9.4, "#06182055");
  disc(ctx, 12, 12, 9.6, paper);
  disc(ctx, 12, 12, 7.8, colour);
  ctx.fillStyle = "#ffffffb8";
  ctx.beginPath();
  ctx.ellipse(9.4, 8.9, 3, 1.9, -0.7, 0, Math.PI * 2);
  ctx.fill();
}
