// The Block Zero wordmark: straight cuts only, drawn from code, so it stays
// sharp at any size. A cyan and an amber blade split the last zero.
const CUT = 16, BAR = 22, STEM = 27;
/** Outlines on a grid 100 units tall. The even-odd rule turns inner loops into counters. */
const LETTERS = {
  B: w => [[0,0, w-CUT,0, w,CUT, w,41, w-9,50, w,59, w,100-CUT, w-CUT,100, 0,100], [STEM,20, w-25,20, w-25,41, STEM,41], [STEM,59, w-25,59, w-25,80, STEM,80]],
  L: w => [[0,0, STEM,0, STEM,100-BAR, w,100-BAR, w-13,100, 0,100]],
  O: w => [[CUT,0, w,0, w,100-CUT, w-CUT,100, 0,100, 0,CUT], [STEM+5,BAR, w-STEM,BAR, w-STEM,95-BAR, w-STEM-5,100-BAR, STEM,100-BAR, STEM,BAR+5]],
  C: w => [[CUT,0, w,0, w-13,BAR, STEM+5,BAR, STEM,BAR+5, STEM,100-BAR, w,100-BAR, w-13,100, 0,100, 0,CUT]],
  K: w => [[0,0, STEM,0, STEM,100, 0,100], [STEM+6,38, w-33,0, w,0, w-37,50, w,100, w-33,100, STEM+6,62]],
  Z: w => [[13,0, w,0, w,25, 44,100-BAR, w,100-BAR, w-13,100, 0,100, 0,75, w-44,BAR, 0,BAR]],
  E: w => [[CUT,0, w,0, w-13,BAR, STEM,BAR, STEM,100-BAR, w,100-BAR, w-13,100, 0,100, 0,CUT], [STEM+6,40, w-8,40, w-19,60, STEM+6,60]],
  R: w => [[0,0, w-CUT,0, w,CUT, w,49, w-CUT,65, STEM,65, STEM,100, 0,100], [STEM,21, w-26,21, w-26,44, STEM,44], [STEM+9,71, w-29,71, w,100, w-34,100]],
  0: w => [[20,0, w-20,0, w,20, w,80, w-20,100, 20,100, 0,80, 0,20], [36,BAR, w-36,BAR, w-29,BAR+7, w-29,93-BAR, w-36,100-BAR, 36,100-BAR, 29,93-BAR, 29,BAR+7]],
};
/** Technical lettering for the bar under the crest: strokes on a 4 by 6 grid. */
const TECH = { A: "0602204246 0444", B: "00304142334445360600 0333", C: "4010010646", E: "40000646 0333", I: "2026", K: "0006 400346", L: "000646", O: "0040460600", P: "0600404303", R: "0600404303 2346", S: "400003434606", T: "0040 2026", Y: "002340 2326", 0: "0040460600 3115", "-": "1333", "/": "4006" };

const fix = n => +n.toFixed(1);
const draw = points => { let d = ""; for (let i = 0; i < points.length; i += 2) d += (i ? "L" : "M") + fix(points[i]) + " " + fix(points[i + 1]); return d + "Z"; };
const place = (loop, x, y, k) => loop.map((v, i) => i % 2 ? y + v * k : x + v);
/** Keep the part of a loop on one side of a slanted line. `side` is 1 for the right half. */
function halve(loop, edge, side) {
  const out = [], gap = (x, y) => (x - edge(y)) * side;
  for (let i = 0; i < loop.length; i += 2) {
    const [a, b, c, d] = [loop[i], loop[i + 1], loop[(i + 2) % loop.length], loop[(i + 3) % loop.length]], p = gap(a, b), q = gap(c, d);
    if (p >= 0) out.push(a, b);
    if (p * q < 0) { const t = p / (p - q); out.push(a + (c - a) * t, b + (d - b) * t); }
  }
  return out;
}
const area = l => Math.abs(l.reduce((sum, v, i) => sum + (i % 2 ? 0 : v * l[(i + 3) % l.length] - l[(i + 2) % l.length] * l[i + 1]), 0)) / 2;
/** One word as path data, plus the two blades when it ends in a zero. */
function word(text, widths, x, y, k, gap) {
  let path = "", blades = null;
  [...text].forEach((c, i) => {
    const w = widths[i], loops = LETTERS[c](w).map(l => place(l, x, y, k)), last = text === "ZERO" && i === 3;
    if (!last) path += loops.map(draw).join("");
    else {
      const mid = x + w / 2, lean = .46, centre = y + 50 * k, at = off => v => mid + off - (v - centre) * lean;
      for (const side of [-1, 1]) path += loops.map(l => halve(l, at(side * 12.5), side)).filter(l => area(l) > 20).map(draw).join("");
      const blade = (from, to, top, foot) => draw([at(from)(top), top, at(to)(top), top, at(to)(foot), foot, at(from)(foot), foot]);
      blades = [blade(-7.5, -.8, y - 7 * k, y + 100 * k), blade(.8, 7.5, y, y + 107 * k)];
    }
    x += w + gap;
  });
  return { path, blades };
}
function tech(text, x, y, s, step) {
  let d = ""; for (const c of text) { for (const path of (TECH[c] ?? "").split(" ")) for (let i = 0; i < path.length; i += 2) d += (i ? "L" : "M") + fix(x + path[i] * s) + " " + fix(y + path[i + 1] * s); x += c === " " ? step * .6 : step; }
  return d;
}
const frame = (box, name, body) => `<svg class="wordmark" xmlns="http://www.w3.org/2000/svg" viewBox="${box}" ${name ? `role="img" aria-label="${name}"` : 'aria-hidden="true"'}>${body}</svg>`;
const CYAN = "#2ff3e4", AMBER = "#ffa62e", WHITE = "#f7faf9";
const letters = (id, d, fill = WHITE) => `<path data-word="${id}" fill="${fill}" fill-rule="evenodd" d="${d}"/>`;
const slash = ([a, b]) => `<path fill="${CYAN}" d="${a}"/><path fill="${AMBER}" d="${b}"/>`;
const bracket = (x, y, sx, sy, fill) => `<path fill="${fill}" d="${draw([0,0, 30,0, 26,4, 7,4, 4,7, 4,26, 0,30].map((v, i) => i % 2 ? y + v * sy : x + v * sx))}"/>`;

/** One line, for bars and headers: flat colour and heavy strokes only. */
export const logo = (name = "Block Zero") => {
  const a = word("BLOCK", [84, 68, 88, 80, 88], 14, 10, 1, 8), b = word("ZERO", [92, 78, 90, 104], 486, 10, 1, 8);
  return frame("0 0 880 120", name, letters("BLOCK", a.path) + letters("ZERO", b.path) + slash(b.blades));
};
export const wordmark = logo;
/** Two lines in a targeting frame, for the lobby, loading card, posters and covers. */
export const crest = (name = "Block Zero") => {
  const a = word("BLOCK", [78, 62, 82, 74, 80], 19, 13, .84, 7), b = word("ZERO", [96, 82, 94, 111], 19, 107, .84, 7), all = a.path + b.path;
  const ghost = (x, y, fill) => `<path fill="${fill}" fill-rule="evenodd" transform="translate(${x} ${y})" d="${all}"/>`;
  const ticks = [0, 1, 2, 3].map(i => draw([393 + i * 9, 218, 397 + i * 9, 218, 393 + i * 9, 206, 389 + i * 9, 206].map((v, k) => k % 2 ? 424 - v : v))).join("");
  return frame("0 0 442 229", name, bracket(3, 1, 1, 1, CYAN) + bracket(439, 227, -1, -1, AMBER) +
    ghost(-2.2, 1.4, CYAN) + ghost(2.2, -1.4, "#ff5a3c") + letters("BLOCK", a.path) + letters("ZERO", b.path) + slash(b.blades) +
    `<g class="sub"><path fill="${AMBER}" d="${draw([19,206, 31,206, 27,218, 19,218])}"/><path fill="${CYAN}" d="${ticks}"/><path fill="none" stroke="#d5e2e4" stroke-width="2" stroke-linejoin="bevel" d="${tech("BLK-00 // TACTICAL CYBER OPS", 42, 206.5, 1.85, 12.6)}"/></g>`);
};
