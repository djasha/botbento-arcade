// Rounded toy lettering for the dials and stickers. Every letter is one pen
// stroke on a 14-unit cap height, so a wider pen gives the outline and the
// die-cut edge for free, and the downloadable game needs no font file.
const glyphs = {
  A: [10, "M0 14L5 0L10 14M2 9.4H8"],
  B: [8.3, "M0 0V14H4.4A3.8 3.75 0 0 0 4.4 6.5H0M0 0H4A3.2 3.25 0 0 1 4 6.5"],
  C: [9.4, "M9.4 2.2A5.8 7 0 1 0 9.4 11.8"],
  D: [9.2, "M0 0V14H2.6A6.6 7 0 0 0 2.6 0Z"],
  E: [7.4, "M7.4 0H0V14H7.4M0 6.8H6.2"],
  F: [7.2, "M7.2 0H0V14M0 6.8H6"],
  G: [10.2, "M9.4 2.2A5.8 7 0 1 0 10.2 11V7.8H6.4"],
  H: [8.8, "M0 0V14M8.8 0V14M0 6.9H8.8"],
  I: [0.1, "M0 0V14"],
  J: [6.2, "M6.2 0V10.2A3.2 3.8 0 0 1 0 10.8"],
  K: [8.6, "M0 0V14M8.2 0L0 8M3.1 5.1L8.6 14"],
  L: [6.8, "M0 0V14H6.8"],
  M: [11.6, "M0 14V0L5.8 9L11.6 0V14"],
  N: [9.2, "M0 14V0L9.2 14V0"],
  O: [11.6, "M5.8 0A5.8 7 0 1 0 5.8 14A5.8 7 0 1 0 5.8 0Z"],
  P: [8.3, "M0 14V0H4.3A4 4 0 0 1 4.3 8H0"],
  Q: [11.6, "M5.8 0A5.8 7 0 1 0 5.8 14A5.8 7 0 1 0 5.8 0ZM7.8 9.8L11.4 14.3"],
  R: [8.6, "M0 14V0H4.3A4 4 0 0 1 4.3 8H0M4.3 8L8.6 14"],
  S: [7.8, "M7.5 2.3C6.7 .7 5.3 0 3.9 0C1.8 0 .3 1.4 .3 3.4C.3 8 7.8 5.9 7.8 10.5C7.8 12.6 6.1 14 3.9 14C2.1 14 .7 13.2 0 11.5"],
  T: [8.8, "M0 0H8.8M4.4 0V14"],
  U: [9.2, "M0 0V9.3A4.6 4.7 0 0 0 9.2 9.3V0"],
  V: [9.8, "M0 0L4.9 14L9.8 0"],
  W: [13.6, "M0 0L3.5 14L6.8 3.2L10.1 14L13.6 0"],
  X: [8.8, "M0 0L8.8 14M8.8 0L0 14"],
  Y: [9.2, "M0 0L4.6 7.4L9.2 0M4.6 7.4V14"],
  Z: [8.4, "M0 0H8.4L0 14H8.4"],
  0: [9, "M4.5 0A4.5 7 0 1 0 4.5 14A4.5 7 0 1 0 4.5 0Z"],
  1: [9, "M2.4 2.8L6 0V14"],
  2: [9, "M.4 3.8A4.1 3.8 0 1 1 7.6 6.3L.2 14H8.8"],
  3: [9, "M.7 2.3C1.4 .8 2.8 0 4.4 0A3.4 3.25 0 0 1 4.1 6.5A3.9 3.75 0 1 1 .2 11.4"],
  4: [9, "M6.5 14V0L0 9.8H9"],
  5: [9, "M7.9 0H1.7L1 6.3C2 5.5 3.2 5.1 4.4 5.1A4.4 4.45 0 1 1 .3 11.5"],
  6: [9, "M7.3 .2C3.6 1.5 .3 5 .3 9.5A4.2 4.5 0 1 0 8.7 9.5A4.2 4.2 0 0 0 .5 8.6"],
  7: [9, "M.2 0H8.7L3.3 14"],
  8: [9, "M4.5 0A3.7 3.25 0 1 0 4.5 6.5A4.3 3.75 0 1 0 4.5 14A4.3 3.75 0 1 0 4.5 6.5A3.7 3.25 0 1 0 4.5 0Z"],
  9: [9, "M1.7 13.8C5.4 12.5 8.7 9 8.7 4.5A4.2 4.5 0 1 0 .3 4.5A4.2 4.2 0 0 0 8.5 5.4"],
  "/": [5.6, "M5.6 -.6L0 14.6"],
  "\u00d7": [6.4, "M0 4.4L6.4 10.8M6.4 4.4L0 10.8"],
  "!": [0.1, "M0 0V8.6M0 13.7V14"],
  "+": [7, "M0 7.4H7M3.5 3.9V10.9"],
  "-": [5, "M0 7.4H5"],
  ".": [0.1, "M0 13.8V14"],
  "'": [0.1, "M0 0V2.6"],
  " ": [3.4, ""],
};
const pens = new Map();
function pen(letter) {
  if (!pens.has(letter)) {
    const [width, d] = glyphs[letter] ?? glyphs["-"];
    pens.set(letter, { width, path: new Path2D(d) });
  }
  return pens.get(letter);
}

// How long a line is, in cap heights, with a pen of this weight.
export const measure = (text, gap = 4.9, weight = 3.5) =>
  ([...text].reduce((sum, l) => sum + (glyphs[l] ?? glyphs["-"])[0] + gap, -gap) + weight) / 14;

// Draw one line, centred on y. `fill` can be a colour or a [top, bottom] pair.
// `edge` and `rim` are [colour, thickness] layers behind the letters.
export function letter(ctx, text, x, y, cap, options = {}) {
  const { fill = "#fff", edge, rim, align = "center", limit = Infinity, lean = 0.1, weight = 3.5, gap = 4.9, shine } = options;
  const run = [...text].map(pen);
  const width = run.reduce((sum, p) => sum + p.width + gap, -gap);
  const k = Math.min(cap / 14, limit / (width + weight));
  const left = align === "center" ? x - (width * k) / 2 : align === "right" ? x - (width + weight / 2) * k : x + (weight / 2) * k;
  ctx.save();
  ctx.transform(k, 0, -lean * k, k, left + lean * 7 * k, y - 7 * k);
  ctx.lineCap = ctx.lineJoin = "round";
  function pass(colour, line) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = line;
    ctx.save();
    for (const p of run) {
      ctx.stroke(p.path);
      ctx.translate(p.width + gap, 0);
    }
    ctx.restore();
  }
  const outer = (rim?.[1] ?? 0) + (edge?.[1] ?? 0);
  if (rim) pass(rim[0], weight + outer * 2);
  if (edge) {
    pass(edge[0], weight + edge[1] * 2);
    ctx.save();
    ctx.translate(0, edge[1] * 0.5);
    pass(edge[0], weight + edge[1] * 2);
    ctx.restore();
  }
  let ink = fill;
  if (Array.isArray(fill)) {
    ink = ctx.createLinearGradient(0, -1, 0, 15);
    fill.forEach((c, i) => ink.addColorStop(i / (fill.length - 1), c));
  }
  pass(ink, weight);
  if (shine) {
    ctx.translate(-weight * 0.16, -weight * 0.2);
    pass(shine, weight * 0.2);
  }
  ctx.restore();
  return width * k;
}
