import * as T from "three";
import { ITEMS } from "./items.js";
import { courses, cup } from "./cup.js";
import { classification, tier, ordinal, BEAT, GRID } from "./sim.js";
import { LAPS } from "./tracks.js";

// Every label is painted into one texture when the race loads. A frame then
// only moves quads, so neither view ever uploads a canvas while you drive.
const SIZE = 1024,
  QUADS = 64;
const INK = "#141630",
  WHITE = "#fffbe9",
  YELLOW = "#ffe050",
  MINT = "#5affce";
const FONT = "italic 900 ",
  FAMILY = "px system-ui, sans-serif";

// Item pictures in a 100 unit square.
const pictures = [
  // Turbo Bento: a boxed lunch with a flame behind it.
  (c) => {
    blob(c, "#ff5a36", [6, 50, 30, 22, 44, 34, 40, 46, 44, 66, 30, 78, 6, 50]);
    blob(c, "#ffd23a", [18, 51, 32, 36, 44, 42, 44, 62, 32, 68, 18, 51]);
    plate(c, 36, 26, 56, 48, 9, "#fff6df");
    plate(c, 41, 31, 21, 38, 5, "#ff7050");
    plate(c, 66, 31, 21, 17, 5, "#66d06f");
    plate(c, 66, 52, 21, 17, 5, "#ffc93a");
    disc(c, 51.5, 50, 6, "#fff6df");
  },
  // Star Shield
  (c) => {
    blob(c, "#ffe043", star(50, 53, 44, 20));
    blob(c, "#fff7bd", star(50, 53, 24, 11));
  },
  // Dumpling
  (c) => {
    c.beginPath();
    c.ellipse(50, 60, 40, 29, 0, 0, 7);
    c.fillStyle = "#fff0dc";
    c.fill();
    c.stroke();
    for (const x of [30, 43, 57, 70]) disc(c, x, 34 + Math.abs(x - 50) * 0.22, 8.5, "#ffd9b0");
    disc(c, 37, 59, 4.4, INK);
    disc(c, 63, 59, 4.4, INK);
    disc(c, 27, 68, 5, "#ff7dbc");
    disc(c, 73, 68, 5, "#ff7dbc");
  },
  // Magnet
  (c) => {
    for (const [width, tint] of [
      [32, INK],
      [22, "#2fb9f2"],
    ]) {
      c.beginPath();
      c.moveTo(25, 20);
      c.lineTo(25, 52);
      c.arc(50, 52, 25, Math.PI, 0, true);
      c.lineTo(75, 20);
      c.lineWidth = width;
      c.lineCap = "butt";
      c.strokeStyle = tint;
      c.stroke();
    }
    c.fillStyle = "#fff6df";
    c.fillRect(14, 14, 22, 16);
    c.fillRect(64, 14, 22, 16);
  },
  // Oil-Soy
  (c) => {
    c.beginPath();
    c.ellipse(52, 80, 42, 13, 0, 0, 7);
    c.fillStyle = "#4d2a7c";
    c.fill();
    c.stroke();
    plate(c, 30, 30, 36, 50, 11, "#8a5be0");
    plate(c, 39, 12, 18, 20, 5, "#ff5a4a");
    plate(c, 30, 45, 36, 19, 2, "#fff6df");
    disc(c, 48, 54.5, 6, "#8a5be0");
  },
  // Team Nitro
  (c) => {
    blob(c, "#ff7852", [38, 6, 12, 54, 30, 54, 20, 94, 56, 42, 36, 42, 50, 6, 38, 6]);
    blob(c, "#29e4ff", [72, 6, 46, 54, 64, 54, 54, 94, 92, 42, 71, 42, 84, 6, 72, 6]);
  },
];
function star(x, y, outer, inner) {
  const points = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      r = i % 2 ? inner : outer;
    points.push(x + r * Math.cos(a), y + r * Math.sin(a));
  }
  return points;
}
function blob(c, tint, points) {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fillStyle = tint;
  c.stroke();
  c.fill();
}
function plate(c, x, y, w, h, r, tint) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = tint;
  c.stroke();
  c.fill();
}
function disc(c, x, y, r, tint) {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fillStyle = tint;
  c.fill();
}

/** The label sheet, shared by both views. */
export function hudArt(track) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d");
  if (!c) return null;
  canvas.width = canvas.height = SIZE;
  const cells = {};
  let x = 2,
    y = 2,
    row = 0;
  // Shelf packing at two texels per HUD unit.
  function cell(name, w, h, paint, scale = 2) {
    const W = Math.ceil(w * scale),
      H = Math.ceil(h * scale);
    if (x + W + 3 > SIZE) {
      x = 2;
      y += row + 3;
      row = 0;
    }
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    paint(c);
    c.restore();
    cells[name] = { u: x / SIZE, v: y / SIZE, du: W / SIZE, dv: H / SIZE, w, h };
    x += W + 3;
    row = Math.max(row, H);
  }
  function word(text, size, outline = 0, name = text + size) {
    c.font = FONT + size + FAMILY;
    const pad = 3 + outline,
      w = c.measureText(text).width + pad * 2 + size * 0.1;
    cell(name, w, size * 1.24 + outline, () => {
      c.font = FONT + size + FAMILY;
      c.textBaseline = "alphabetic";
      if (outline) {
        c.lineWidth = outline * 2;
        c.lineJoin = "round";
        c.strokeStyle = INK;
        c.strokeText(text, pad, size * 0.96 + outline / 2);
      }
      c.fillStyle = "#fff";
      c.fillText(text, pad, size * 0.96 + outline / 2);
    }, size < 30 ? 1.6 : 2);
  }
  const area = 104;
  const path = Array.from({ length: 160 }, (_, i) => track.pose((i / 160) * track.length).p);
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const p of path) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.z);
    bottom = Math.max(bottom, p.z);
  }
  const zoom = (area - 20) / Math.max(right - left, bottom - top);
  const map = { cx: (left + right) / 2, cz: (top + bottom) / 2, zoom };
  // The two HUDs share the same eight centreline samples. Sub-tick camera
  // interpolation does not affect the map, whose dots move < 0.4 px/tick.
  const pose = { p: new T.Vector3() };
  const dots = Array.from({ length: 8 }, () => ({ d: NaN, x: 0, y: 0 }));
  function markers(karts) {
    for (let i = 0; i < dots.length; i++) {
      const dot = dots[i], d = karts[i].d;
      if (dot.d === d) continue;
      const p = track.pose(d, 0, 0, pose).p;
      dot.d = d;
      dot.x = 52 + (p.x - map.cx) * zoom;
      dot.y = 52 + (p.z - map.cz) * zoom;
    }
    return dots;
  }
  cell("map", area, area, () => {
    c.lineJoin = "round";
    c.beginPath();
    for (const p of path) c.lineTo(area / 2 + (p.x - map.cx) * zoom, area / 2 + (p.z - map.cz) * zoom);
    c.closePath();
    for (const [width, tint] of [
      [11, INK],
      [5, WHITE],
    ]) {
      c.lineWidth = width;
      c.strokeStyle = tint;
      c.stroke();
    }
    // Finish line
    const a = track.pose(0, -14).p,
      b = track.pose(0, 14).p;
    c.beginPath();
    c.moveTo(area / 2 + (a.x - map.cx) * zoom, area / 2 + (a.z - map.cz) * zoom);
    c.lineTo(area / 2 + (b.x - map.cx) * zoom, area / 2 + (b.z - map.cz) * zoom);
    c.lineWidth = 3;
    c.strokeStyle = "#ff3c5c";
    c.stroke();
  });
  const panel = (name, w, h, r = 13) =>
    cell(name, w, h, () => {
      c.fillStyle = "#fff";
      c.beginPath();
      c.roundRect(0, 0, w, h, r);
      c.fill();
    });
  // Tall cells first, so every shelf is filled with cells of its own height.
  panel("slot", 92, 92, 20);
  cell("ring", 100, 100, () => {
    c.beginPath();
    c.roundRect(3, 3, 94, 94, 22);
    c.lineWidth = 5;
    c.strokeStyle = "#fff";
    c.stroke();
  });
  cell("dot", 24, 24, () => disc(c, 12, 12, 11.5, "#fff"));
  cell("bar", 12, 12, () => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 12, 12);
  });
  pictures.forEach((paint, i) =>
    cell("item" + i, 100, 100, () => {
      c.strokeStyle = INK;
      c.lineWidth = 7;
      c.lineJoin = "round";
      paint(c);
    }, 1.36),
  );
  panel("status", 152, 62);
  panel("speed", 149, 52);
  panel("badge", 47, 52, 10);
  word("?", 44);
  word("GO!", 38, 3);
  for (let i = 1; i <= 3; i++) word("" + i, 38, 3);
  panel("banner", 228, 42, 14);
  for (let i = 0; i < 10; i++) word("" + i, 34);
  for (let i = 1; i <= 8; i++) word(ordinal(i), 31);
  for (const text of ["MINI TURBO", "SUPER TURBO", "ULTRA TURBO", "SLIPSTREAM!", "ROCKET START!", "SPIN OUT", "BLOCKED!", "FINISH!"]) word(text, 24);
  word("LAP 2 / 3", 19, 0, "secondLap");
  word("FINAL LAP!", 19);
  word("BEST", 13);
  for (const n of [1, 2]) word("P" + n, 21);
  panel("strip", 152, 24, 12);
  word("/8", 16);
  for (let i = 1; i < LAPS; i++) word("LAP " + i + "/" + LAPS, 16);
  word("FINAL LAP", 16);
  word("KM/H", 14);
  word("LINK", 13);
  for (let i = 0; i < 10; i++) word("" + i, 13);
  for (const [name] of ITEMS) word(name, 15, 2.5);

  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.premultiplyAlpha = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.anisotropy = 2;
  const material = new T.ShaderMaterial({
    uniforms: { sheet: { value: texture }, view: { value: new T.Vector2(1, 1) } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    premultipliedAlpha: true,
    vertexShader: `attribute vec4 rect,cell,tint;uniform vec2 view;varying vec2 at;varying vec4 c;
    void main(){at=cell.xy+cell.zw*uv;c=tint;
      vec2 p=(rect.xy+rect.zw*uv)/view;
      gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);}`,
    fragmentShader: `uniform sampler2D sheet;varying vec2 at;varying vec4 c;
    void main(){vec4 t=texture2D(sheet,at);gl_FragColor=vec4(t.rgb*c.rgb,t.a)*c.a;}`,
  });
  return {
    cells,
    markers,
    material,
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const tints = {
  ink: rgb(INK),
  white: rgb(WHITE),
  plain: [1, 1, 1],
  yellow: rgb(YELLOW),
  mint: rgb(MINT),
  dim: rgb("#5b6090"),
  one: rgb("#ff7852"),
  two: rgb("#29e4ff"),
  red: rgb("#ff5670"),
};
const levels = [tints.dim, tints.two, rgb("#ff8c38"), rgb("#ff72ef")];
const items = ITEMS.map(([, , tint]) => rgb(tint));
const places = Array.from({ length: 9 }, (_, i) => ordinal(i) + "31");
const laps = Array.from({ length: LAPS + 1 }, (_, i) => (i === LAPS ? "FINAL LAP16" : "LAP " + i + "/" + LAPS + "16"));
const digits = Array.from({ length: 10 }, (_, i) => i + "34"),
  small = Array.from({ length: 10 }, (_, i) => i + "13"),
  itemNames = ITEMS.map(([name]) => name + "15"),
  itemCells = ITEMS.map((_, i) => "item" + i),
  turbos = ["", "MINI TURBO24", "SUPER TURBO24", "ULTRA TURBO24"];

/**
 * How far the shell's own stats, key chips and touch pad reach into the canvas,
 * in CSS pixels. Switching from gamepad to touch can reveal the pad without
 * resizing the canvas. Without a shell every edge is free.
 */
export function shellEdges(canvas) {
  const stage = canvas?.closest?.(".stage"),
    edges = { top: 0, bottom: 0 };
  let width = 0,
    height = 0,
    wait = 0;
  const ids = ["stats", "progress", "rivals", "audio", "fav-game", "report-issue", "pad"];
  const watch = stage && typeof ResizeObserver === "function" ? new ResizeObserver(() => { wait = 0; }) : null;
  if (watch) for (const id of ids) {
    const el = stage.querySelector("#" + id);
    if (el) watch.observe(el);
  }
  function measure(w, h) {
    if (!stage || (w === width && h === height && --wait > 0)) return edges;
    width = w;
    height = h;
    wait = 90;
    const frame = canvas.getBoundingClientRect();
    edges.top = edges.bottom = 0;
    for (const id of ids) {
      const box = stage.querySelector("#" + id)?.getBoundingClientRect();
      if (!box?.height || box.top >= frame.bottom) continue;
      if (id === "pad") edges.bottom = Math.max(0, frame.bottom - box.top);
      else edges.top = Math.max(edges.top, box.bottom - frame.top);
    }
    return edges;
  }
  measure.dispose = () => watch?.disconnect();
  return measure;
}

/** One view's overlay, drawn as a single instanced call over its scene. */
export function createHud(art, slot) {
  const { cells, markers, material } = art;
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const rect = new T.InstancedBufferAttribute(new Float32Array(QUADS * 4), 4),
    uv = new T.InstancedBufferAttribute(new Float32Array(QUADS * 4), 4),
    tint = new T.InstancedBufferAttribute(new Float32Array(QUADS * 4), 4);
  for (const [name, a] of [["rect", rect], ["cell", uv], ["tint", tint]]) geometry.setAttribute(name, a.setUsage(T.DynamicDrawUsage));
  const quads = new T.Mesh(geometry, material);
  quads.frustumCulled = false;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  scene.add(quads);
  const own = slot ? tints.two : tints.one,
    name = "P" + (slot + 1) + "21";
  const lastCell = [], lastTint = [], lastAlpha = [];
  let n = 0, rectsChanged = false, cellsChanged = false, tintsChanged = false;
  function quad(cell, x, y, w, h, color, alpha = 1) {
    if (n === QUADS) return;
    const c = cells[cell],
      i = n * 4;
    if (rect.array[i] !== Math.fround(x) || rect.array[i + 1] !== Math.fround(y) ||
        rect.array[i + 2] !== Math.fround(w) || rect.array[i + 3] !== Math.fround(h)) {
      rect.setXYZW(n, x, y, w, h);
      rectsChanged = true;
    }
    if (lastCell[n] !== c) {
      lastCell[n] = c;
      uv.setXYZW(n, c.u, c.v, c.du, c.dv);
      cellsChanged = true;
    }
    if (lastTint[n] !== color || lastAlpha[n] !== alpha) {
      lastTint[n] = color;
      lastAlpha[n] = alpha;
      tint.setXYZW(n, color[0], color[1], color[2], alpha);
      tintsChanged = true;
    }
    n++;
  }
  /** Draw a cell at its own size around (x, y). `align` is 0 left, 0.5 centre, 1 right. */
  function print(cell, x, y, color, align = 0, scale = 1, alpha = 1) {
    const c = cells[cell];
    quad(cell, x - c.w * scale * align, y - (c.h * scale) / 2, c.w * scale, c.h * scale, color, alpha);
  }
  function number(value, x, y, color, set, tracking) {
    // Right-aligned digits, so the units never jitter as the speed changes.
    let v = Math.round(value);
    do {
      print(set[v % 10], x, y, color, 1);
      x -= tracking;
      v = Math.floor(v / 10);
    } while (v);
  }
  let banner = "",
    born = 0,
    place = 0,
    placeAt = -1e9,
    lastTick = -1,
    lastWidth, lastHeight, lastAbove, lastBelow, lastSide,
    held = -1,
    heldAt = -1e9,
    guard = 0,
    blockedAt = -1e9;
  /**
   * `above` and `below` are the pixels of this view the shell covers. `side`
   * stacks the map and speed against the divider: 1 right, -1 left, 0 apart.
   */
  function draw(renderer, s, width, height, above = 0, below = 0, side = 0) {
    // A second presentation of this tick still needs compositing, but its
    // geometry and instance buffers can be reused verbatim.
    if (lastTick === s.tick && lastWidth === width && lastHeight === height &&
        lastAbove === above && lastBelow === below && lastSide === side) {
      renderer.render(scene, camera);
      return;
    }
    lastWidth = width;
    lastHeight = height;
    lastAbove = above;
    lastBelow = below;
    lastSide = side;
    rectsChanged = cellsChanged = tintsChanged = false;
    // Match 580 units of height, and never fewer than 470 across.
    const aspect = width / height,
      wide = aspect > 1.75,
      w = Math.max(470, 580 * aspect, (wide ? 235 : 318) * width / Math.max(height * .32, height - above - below)),
      h = w / aspect,
      k = s.karts[slot],
      now = s.tick;
    if (now < lastTick) {
      placeAt = heldAt = blockedAt = -1e9;
      banner = "";
      guard = 0;
      held = -1;
    }
    lastTick = now;
    if (k.rank !== place) {
      place = k.rank;
      placeAt = now;
    }
    if (k.item !== held) {
      held = k.item;
      heldAt = now;
    }
    if (guard > 1 && !k.shield && !k.done) blockedAt = now;
    guard = k.shield;
    n = 0;
    const top = 16 + Math.max(0, above * (h / height) - 8),
      bottom = h - 18 - Math.max(0, below * (h / height) - 8);
    quad("status", 15, top, 152, 62, tints.ink, 0.88);
    quad("badge", 20, top + 5, 47, 52, own);
    print(name, 43, top + 31, tints.ink, 0.5);
    const pop = 1 + 0.16 * Math.max(0, 1 - (now - placeAt) / 14);
    print(places[place], 71, top + 23, place === 1 ? tints.yellow : tints.white, 0, pop);
    print("/816", 160, top + 27, tints.white, 1, 1, 0.8);
    const lap = k.lap, final = lap === LAPS;
    print(laps[lap], 73, top + 47, final ? tints.yellow : tints.white, 0, 1, final && now % 40 < 8 ? 0.55 : 1);
    if (s.coop) {
      quad("strip", 15, top + 67, 152, 24, tints.ink, 0.88);
      print("LINK13", 22, top + 79, tints.mint);
      number(s.syncs, 82, top + 79, tints.white, small, 8.5);
      quad("bar", 90, top + 76, 68, 7, tints.dim);
      quad("bar", 90, top + 76, s.sync > 92 ? 68 : (68 * s.link) / 100, 7, s.sync > 92 ? tints.yellow : tints.mint);
    }

    // Item window. The picture spins through the roulette, then lands.
    const x = w - 108,
      cx = x + 46;
    quad("slot", x, top, 92, 92, tints.ink, 0.88);
    const rolling = k.roulette && k.item >= 0,
      item = rolling ? (k.item + Math.ceil(k.roulette / 3)) % ITEMS.length : k.item;
    if (item >= 0) {
      const landed = Math.max(0, 1 - Math.max(0, now - heldAt - 18) / 12),
        scale = 0.74 * (rolling ? 0.86 : 1 + 0.28 * landed);
      quad("ring", x - 1, top - 1, 94, 94, rolling ? tints.dim : items[item]);
      print(itemCells[item], cx, top + 42, tints.plain, 0.5, scale);
      if (!rolling) print(itemNames[item], cx, top + 82, tints.white, 0.5);
    } else print("?44", cx, top + 47, tints.dim, 0.5, 1, 0.75);

    // A short split view has room for a single row above the touch controls.
    if (bottom - top < 365) side = 0;
    const sx = side < 0 ? 16 : w - 165;
    quad("speed", sx, bottom - 52, 149, 52, tints.ink, 0.88);
    number(Math.abs(k.speed) * 3.6, sx + 93, bottom - 25, k.boost ? tints.yellow : tints.white, digits, 20.5);
    print("KM/H14", sx + 141, bottom - 20, tints.white, 1);
    // The drift gauge fills through three steps with the same colours as the sparks.
    const level = tier(k.charge);
    for (let i = 0; i < 3; i++) {
      const from = i ? (i === 1 ? 27 : 62) : 0,
        to = i ? (i === 1 ? 62 : 105) : 27,
        fill = Math.min(1, Math.max(0, (k.charge - from) / (to - from)));
      quad("bar", sx + 5 + 48 * i, bottom - 62, 43, 7, tints.ink, 0.88);
      if (fill) quad("bar", sx + 6 + 48 * i, bottom - 61, 41 * fill, 5, level ? levels[level] : tints.white);
    }

    const mx = side > 0 ? w - 119 : 15,
      my = bottom - (side ? 174 : 104);
    print("map", mx, my + 52, tints.plain);
    const dots = markers(s.karts);
    for (let i = 7; i >= 0; i--) {
      // Rivals first, then the partner, with this driver on top.
      const id = i > 1 ? i : i ? 1 - slot : slot;
      const r = id === slot ? 8.5 : id < 2 ? 6.5 : 4,
        px = mx + dots[id].x,
        py = my + dots[id].y;
      quad("dot", px - r, py - r, r * 2, r * 2, tints.ink);
      quad("dot", px - r + 2, py - r + 2, r * 2 - 4, r * 2 - 4, id === 0 ? tints.one : id === 1 ? tints.two : tints.white);
    }

    if (now < GRID + BEAT) {
      const step = Math.floor(now / BEAT), go = step === 3,
        mid = w / 2, y = top + 28, pop = 1 + 0.22 * (1 - (now % BEAT) / BEAT) ** 4;
      quad("banner", mid - 61, y - 21, 122, 42, tints.ink, 0.95);
      for (let i = 0; i < 3; i++) {
        const x = mid + (i - 1) * 37;
        quad("dot", x - 15, y - 15, 30, 30, go ? tints.mint : i <= step ? tints.red : tints.dim);
        if (i <= step) quad("dot", x - 8, y - 10, 10, 7, tints.white, 0.64);
      }
      print(go ? "GO!38" : (3 - step) + "38", mid, y + 57, go ? tints.mint : tints.yellow, 0.5, 1.38 * pop);
    }
    const showSplit = !k.done && k.bestLap && now - k.lapAt < 108;
    if (showSplit) {
      const y = top + (s.coop ? 97 : 68);
      quad("status", 15, y, 152, 57, tints.ink, 0.93);
      print(final ? "FINAL LAP!19" : "secondLap", 91, y + 16, tints.yellow, 0.5);
      print("BEST13", 25, y + 40, tints.mint);
      // m:ss.cc from integer ticks, reusing the speedometer's digit atlas.
      let time = Math.round(k.bestLap * 100 / 60);
      const minutes = Math.floor(time / 6000);
      time %= 6000;
      for (let i = 0; i < 4; i++) {
        print(small[time % 10], 147 - i * 10 - (i >= 2 ? 5 : 0), y + 40, tints.white, 0.5);
        time = Math.floor(time / 10);
      }
      number(minutes, 105, y + 40, tints.white, small, 10);
      quad("dot", 103, y + 36, 3, 3, tints.white);
      quad("dot", 103, y + 42, 3, 3, tints.white);
      quad("dot", 128, y + 42, 3, 3, tints.white);
    }

    const text = k.done ? "FINISH!24"
      : k.spin ? "SPIN OUT24"
      : k.rocket ? "ROCKET START!24"
      : s.sync > 108 ? "SLIPSTREAM!24"
      : now - blockedAt < 45 ? "BLOCKED!24"
      : turbos[level];
    if (text !== banner) {
      banner = text;
      born = now;
    }
    if (text) {
      const age = Math.min(1, (now - born) / 9),
        scale = 1 + 0.16 * (1 - age) * (1 - age),
        tone = k.spin ? tints.red : level && text === turbos[level] ? levels[level] : tints.yellow;
      // Clear of the status panel on a narrow view, and of the road ahead.
      const y = top + (wide ? 34 : k.rocket && now < GRID + BEAT ? 159 : showSplit && w < 620 ? 183 : 118);
      const mid = wide ? w / 2 - 220 : w / 2;
      quad("banner", mid - 114 * scale, y - 21 * scale, 228 * scale, 42 * scale, tints.ink, 0.88);
      print(text, mid, y, tone, 0.5, scale);
    }
    geometry.instanceCount = n;
    if (rectsChanged) rect.needsUpdate = true;
    if (cellsChanged) uv.needsUpdate = true;
    if (tintsChanged) tint.needsUpdate = true;
    const view = material.uniforms.view.value;
    if (view.x !== w || view.y !== h) {
      view.set(w, h);
      material.uniformsNeedUpdate = true;
    }
    renderer.render(scene, camera);
  }
  return { draw, compile: (renderer) => renderer.compile?.(scene, camera), dispose: () => geometry.dispose() };
}

// Menu-only DOM. The player replaces the overlay after the first ready
// render, and reduced motion may have no further frames to mount a banner.
const cupStyle = `<style>
.tk-cup{box-sizing:border-box;width:min(100%,360px);margin:8px 0;padding:10px 14px;border-radius:16px;
  color:#fff9ed;background:linear-gradient(110deg,#19152ff7,#272042f2);border:1px solid #ffda8752;
  font:650 13px/1.35 system-ui,sans-serif;font-variant-numeric:tabular-nums;text-align:left}
.tk-cup header,.tk-cup div{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.tk-cup header{color:var(--metal);font-weight:850;margin-bottom:4px}
.tk-cup header b{font:italic 900 16px system-ui;text-transform:uppercase}
.tk-cup svg{width:32px;height:32px;filter:drop-shadow(0 2px 2px #130925);flex:none}
.tk-cup header span{display:flex;align-items:center;gap:4px}
.tk-cup div{border-top:1px solid #fff2;padding-top:4px;margin-top:4px}
.tk-cup button{color:#73ffda;font:inherit;min-height:30px;padding:0 3px;text-decoration:underline;text-underline-offset:3px}
.tk-cup div span:last-child{color:#ffe594}
.tk-cup details{margin-top:5px}
.tk-cup summary{cursor:pointer;color:#73ffda}
.tk-cup ol{padding-left:24px;columns:2;margin:6px 0 0}
.tk-cup li{break-inside:avoid}
.tk-cup .tk-win{justify-content:center;font-size:18px;text-shadow:0 1px 10px var(--metal)}
.tk-cup .tk-win svg{width:48px;height:48px}
@media(max-height:510px),(max-width:440px){
  .tk-cup{margin:4px 0;padding:6px 10px;font-size:12px}
  .tk-cup header b{font-size:14px}
  .tk-cup svg,.tk-cup .tk-win svg{width:25px;height:25px}
  .tk-cup div{margin-top:2px;padding-top:2px}
}
@media(min-width:720px) and (max-height:510px){
  .result:has(>.tk-cup){display:grid;grid-template-columns:1fr 1fr;column-gap:18px;width:min(100%,740px);max-width:740px}
  .result:has(>.tk-cup)>:not(.tk-cup,.actions){grid-column:1}
  .result>.tk-cup{grid-area:1 / 2 / 6;align-self:center}
  .result>.tk-cup~.actions{grid-column:2}
}
</style>`;
const metals = { Gold: "#ffda57", Silver: "#d5ebff", Bronze: "#ffab78" };
function badge(medal) {
  if (!medal) return "";
  return `<svg viewBox="0 0 52 48" aria-hidden="true">
    <path fill="none" stroke="currentColor" stroke-width="4" d="M15 10H5Q5 24 19 24M37 10H47Q47 24 33 24"/>
    <path fill="currentColor" d="M12 5H40Q40 26 29 29V35L36 38V42H16V38L23 35V29Q12 26 12 5"/>
    <path fill="#602140" opacity=".32" d="M35 7H40Q40 26 29 29V35L36 38H26V26Q35 25 35 7"/>
    <path fill="#fff9de" d="M11 4H41V7H11ZM6 26L8 30L12 32L8 33L6 38L5 33L1 32L5 30ZM44 1L46 4L50 5L46 6L44 9L43 6L40 5L43 4Z"/>
    <path fill="#682849" d="M26 10L28 15L33 15L29 19L30 24L26 21L22 24L23 19L19 15L24 15ZM14 42H38V45H14Z"/>
  </svg>`;
}
function clock(ticks) {
  if (!ticks) return "—";
  const t = Math.round(ticks * 100 / 60);
  const two = (n) => String(n).padStart(2, "0");
  return Math.floor(t / 6000) + ":" + two(Math.floor(t / 100) % 60) + "." + two(t % 100);
}
const formatName = { solo: "Solo", team: "Team", versus: "Versus" };
function placeInCup(table, id) {
  const i = table.findIndex((row) => row.id === id);
  return ordinal(i + 1) + " · " + table[i].points + " pts";
}
function cupHeading({ medal, best, temporary }) {
  const color = metals[medal ?? best] ?? YELLOW;
  return `${cupStyle}<header style="--metal:${color}" class="${medal ? "tk-win" : ""}">
    <b>Grand Prix</b><span>${badge(medal ?? best)}${medal ? medal + "!" : best ? "Best · " + best : "3 races"}</span>
    </header>${temporary ? "Saved for this visit only" : ""}`;
}

export function cupPanel(overlay, s, options, slots) {
  const level = ["relaxed", "expert"].includes(options.difficulty) ? options.difficulty : "standard";
  const paired = s.coop ? "team" : "versus";
  const online = !s.solo && slots.length === 1;
  const panel = document.createElement("section");
  panel.className = "tk-cup";
  panel.setAttribute("aria-label", "Grand Prix Cup");
  function next(round, result = false) {
    const stage = courses[round];
    if (!stage) return "";
    const label = (result ? "Next · " : (round + 1) + "/3 · ") + stage.name;
    if (online || stage.id === s.track.id) return `<span>${label}</span>`;
    return `<button type="button" data-course="${stage.id}">${label} →</button>`;
  }
  // Route through the player's picker so the race, replay and room picks
  // always refer to the same course. Rematches online belong to the host.
  panel.onclick = (event) => {
    const id = event.target.dataset.course;
    if (!id) return;
    overlay.querySelector("#modes")?.click();
    const choice = overlay.querySelector(`[data-field="stage"] [data-choice="${id}"]`);
    choice?.click();
    choice?.focus();
  };
  function ready() {
    const menu = overlay.querySelector(".launch-menu");
    if (!menu) return;
    const solo = cup.preview(level, "solo");
    const pair = cup.preview(level, paired);
    function line(format, run) {
      const place = run.round ? " · " + placeInCup(run.table, 0) : "";
      return `<div><span>${formatName[format]}${place}</span>${next(run.round)}</div>`;
    }
    const progress = solo.round || pair.round ? line("solo", solo) + line(paired, pair)
      : `<div>First race${next(0)}</div>`;
    panel.innerHTML = cupHeading(solo) + progress +
      `<div>Best lap · ${courses[s.track.index].name}<span>${clock(solo.laps[s.track.id])}</span></div>`;
    menu.prepend(panel);
  }
  const observer = new MutationObserver(ready);
  observer.observe(overlay, { childList: true });
  ready();
  function result() {
    const card = overlay.querySelector(".result");
    const race = classification(s);
    if (!card || !race) return;
    const format = s.solo ? "solo" : paired;
    const team = format === "team";
    const run = cup.record(level, format, race, slots);
    const { table, round, counted } = run;
    function name(i) {
      if (team) return i ? "Team " + (i + 1) : "Our team";
      return i < (s.solo ? 1 : 2) ? "P" + (i + 1) : "Kart " + (i + 1);
    }
    const places = (team ? [0] : slots).map((i) => name(i) + " " + placeInCup(table, i)).join(" · ");
    const label = counted ? formatName[format] + " · Race " + round + "/3" : "Single race";
    panel.innerHTML = cupHeading(run) +
      `<div>${label}${next(round, true)}</div>
       <div>${run.record ? "New best lap" : "Best lap"}<span>${clock(run.laps[s.track.id])}</span></div>` +
      (round ? `<details><summary>Standings · ${places}</summary><ol>${table.map(({ id, points }) =>
        `<li>${name(id)} · ${points} pts</li>`).join("")}</ol></details>` : "");
    card.querySelector(".actions")?.before(panel);
  }
  return { result, dispose() { observer.disconnect(); panel.remove(); } };
}
