import * as T from "three";
import { PAW, LAPS } from "./circuit.js";
import { workshop, inLane, YELLOW, PINK, TEAL, PI, turn } from "./craft.js";
import { ivy } from "./botany.js";
import { plant } from "./props.js";
import { surfaceLight } from "./lightbox.js";
import { themes, paintSurface, randomSequence, windowArt } from "./surfaces.js";
import { TUB, shore, bathwater, waterfall, tiles } from "./bath-water.js";
import { peaks, foamMaterial, soapBubbles, carpets, soapFilm, crossed } from "./bath-foam.js";
import { washSound } from "./bath-sound.js";
import {
  duckBody,
  duckFace,
  duckHat,
  sponge,
  soap,
  bottle,
  bomb,
  sailboat,
  tug,
  tap,
  wand,
  caddy,
  candle,
  towels,
  shell,
  CREAM,
  CORAL,
  MINT,
  LILAC,
} from "./bath-toys.js";

const WALL = { x: 99, z: 97 };
const WANDS = [
  { d: 164, color: "#ff8fb0", side: -1 },
  { d: 367, color: "#8f7bea", side: 1 },
];
const RADIUS = 7.5;

// Foam keeps the shading that was baked into its creases.
function baked(kit, geometry, scale, squash = 1, spin = 0) {
  const g = geometry.clone().rotateY(spin),
    data = g.attributes.color.array.slice(),
    c = new T.Color();
  kit.add(g, (_, i) => c.fromArray(data, i * 3), [0, 0, 0], [0, 0, 0], [scale, scale * squash, scale], "foam");
}

function walls(scene, kit, high) {
  const t = themes.bath;
  const tone = {
    grout: "#d3e7e6",
    glaze: [
      ["#fbfffd", "#e6f5f2"],
      ["#f5fdfb", "#dcf0ee"],
      ["#fffdf8", "#eaf5f0"],
      ["#e6f8f4", "#c6e9e4"],
    ],
  };
  const face = tiles(paintSurface, tone);
  const map = windowArt("bath");
  const glass = new T.MeshBasicMaterial({
    map,
    color: map ? "#ffffff" : t.sky,
    toneMapped: false,
    fog: false,
  });
  for (let side = 0; side < 4; side++) {
    const a = PI * 0.5 * side,
      away = side % 2 ? WALL.x : WALL.z,
      wide = side % 2 ? 210 : 214;
    const px = TUB.x - Math.sin(a) * away,
      pz = TUB.z - Math.cos(a) * away;
    const k = kit.group(px, 0, pz, a);
    const art = face?.clone();
    art?.repeat.set(wide / 27, 92 / 27);
    const wall = new T.Mesh(
      new T.PlaneGeometry(wide, 92),
      new T.MeshStandardMaterial({ map: art ?? null, color: face ? "#ffffff" : t.wall, roughness: 0.24 }),
    );
    wall.name = "Bathroom tiles";
    wall.position.set(px, 46, pz);
    wall.rotation.y = a;
    surfaceLight(wall.material, "bath", "shade");
    scene.add(wall);
    // A painted border of waves runs around the whole room.
    k.box(t.trim, 0, 22.3, 0.24, wide, 0.9, 0.5, 0.2, 0, "satin");
    k.box("#fffaf0", 0, 25, 0.16, wide, 4.5, 0.34, 0.1, 0, "satin");
    k.box(t.trim, 0, 27.7, 0.24, wide, 0.9, 0.5, 0.2, 0, "satin");
    for (let i = -17; i <= 17; i++) {
      const x = i * 6;
      k.ring(i % 2 ? "#ff9fb6" : t.trim, x, 24.3, 0.34, 1.55, 0.34, [0, 0, 0], "satin", 18);
      k.oval(i % 2 ? "#ffd15e" : "#ff9fb6", x + 3, 25.4, 0.36, 0.62, 0.62, 0.16, 0, "satin", 9);
    }
    if (side === 0 || side === 3) {
      const at = side === 0 ? 27 : -6,
        w = 66;
      const pane = new T.Mesh(new T.PlaneGeometry(w, 40), glass);
      pane.position.set(px + at * Math.cos(a) + Math.sin(a), 51, pz - at * Math.sin(a) + Math.cos(a));
      pane.rotation.y = a;
      pane.name = "Window to the garden";
      scene.add(pane);
      const f = k.group(at, 31);
      for (const x of [-33, -11, 11, 33]) f.box(t.frame, x, 20, 1.3, 1.5, 42, 1.9, 0.3, 0, "satin");
      for (const y of [0, 27, 40.4]) f.box(t.frame, 0, y, 1.4, 68, 1.4, 2, 0.3, 0, "satin");
      f.box(t.frame, 0, -0.7, 3, 73, 1.9, 7, 0.5, 0, "satin");
      for (const s of [-1, 1])
        for (let i = 0; i < 8; i++) {
          const c = i % 2 ? "#ffb9c9" : "#ffd3dc";
          f.cyl(c, s * (32 + i * 1.5), 20.4, 3 + 0.7 * (i % 2), 1.3, 47, 1.9, "felt", 12);
        }
      f.cyl("#ffd06b", 0, 44.4, 3.4, 0.55, 90, 0.55, "metal", 12, [0, 0, PI / 2]);
      plant(f.group(-22, 0.3, 3.2, 0, 2), PINK);
      bottle(f.group(20, 0.3, 3, 0.3, 1.5), "#58c6d4", "slim");
      bottle(f.group(25.5, 0.3, 3.3, -0.2, 1.2), "#ffb648", "round");
      ivy(f.group(5, 40, 2.6, 0, 1.9), 9 + side, 16, high ? 17 : 11);
    }
    if (side === 1) {
      // The far end: a porthole mirror between two towel rails.
      const m = k.group(4, 51, 0.5);
      m.cyl("#c9eef2", 0, 0, 0.3, 13.4, 0.5, 13.4, "chrome", 56, [PI / 2, 0, 0]);
      m.ring("#ffcf6b", 0, 0, 0.7, 13.9, 1.1, [0, 0, 0], "metal", 64);
      for (let i = 0; i < 12; i++) {
        const b = (i * turn) / 12;
        m.oval("#ffe9b4", Math.sin(b) * 17.4, Math.cos(b) * 17.4, 1, 1.25, 1.25, 1.25, 0, "bulb", 12);
      }
      for (const s of [-1, 1]) {
        const rail = k.group(4 + 41 * s, 47, 2);
        rail.cyl("#eef4f8", 0, 11, 1.6, 0.5, 27, 0.5, "chrome", 12, [0, 0, PI / 2]);
        for (let i = 0; i < 9; i++)
          rail.box(
            [PINK, CREAM][Math.floor(i / 3) % 2],
            -9.6 + i * 2.4,
            0.4,
            2 + 0.22 * Math.sin(i * 1.7),
            2.44,
            21.6,
            1.1,
            0.44,
            0,
            "felt",
          );
      }
    }
    if (side === 2) {
      // Shelves of bath salts opposite the window.
      for (let level = 0; level < 2; level++) {
        const s = k.group(-4, 38 + level * 21, 3);
        s.box("#f6fbfa", 0, 0, 0, 92, 1.5, 9, 0.5, 0, "satin");
        for (let i = 0; i < 11; i++) {
          const g = s.group(-41 + i * 8.2, 0.75, 0.4, 0, 1.56);
          const c = [TEAL, CORAL, LILAC, YELLOW, PINK, "#64b5ee"][(i * 5 + level) % 6];
          if (i % 4 === 1) towels(g.group(0, 0, 0, 0, 0.62), [c, CREAM, MINT]);
          else if (i % 4 === 3) candle(g.group(0, 0, 0, 0, 1.7), "#ffe0d0");
          else bottle(g, c, i % 2 ? "slim" : "round");
        }
      }
    }
  }
}

// Foam letters stuck to the wet porcelain, a little crooked, as if by hand.
function letters(scene) {
  const inks = ["#ff6f91", "#ffb92e", "#2fb9c9", "#9a7bf0", "#ff8a4c", "#4fc08d"];
  const map = paintSurface(1536, 320, (ctx, w) => {
    ctx.font = "1000 250px Manrope, 'Arial Black', Arial, sans-serif";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const word = [..."BUBBLE BAY"],
      gap = 6,
      wide = word.map((c) => ctx.measureText(c).width + gap);
    const fit = Math.min(1, (w - 70) / wide.reduce((a, b) => a + b));
    let x = (w - fit * wide.reduce((a, b) => a + b)) / 2;
    word.forEach((c, i) => {
      if (c !== " ") {
        ctx.save();
        ctx.translate(x + (wide[i] * fit) / 2, 166 + 9 * Math.sin(i * 2.2));
        ctx.rotate(0.075 * Math.sin(i * 3.7 + 1));
        ctx.scale(fit, fit);
        ctx.textAlign = "center";
        // A thick slab of foam, lit from above.
        const ink = new T.Color(inks[i % inks.length]);
        ctx.strokeStyle = ctx.fillStyle = "#" + ink.clone().multiplyScalar(0.62).getHexString();
        ctx.lineWidth = 26;
        for (let k = 13; k > 0; k--) ctx.strokeText(c, k * 0.5, k);
        ctx.strokeStyle = ctx.fillStyle = "#" + ink.getHexString();
        ctx.strokeText(c, 0, 0);
        ctx.fillText(c, 0, 0);
        ctx.strokeStyle = "#ffffff5c";
        ctx.lineWidth = 5;
        ctx.strokeText(c, -2, -3);
        ctx.restore();
      }
      x += wide[i] * fit;
    });
  });
  if (!map) return;
  const material = new T.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.7 });
  const sheet = new T.PlaneGeometry(50, 10.4);
  for (const [x, z, yaw] of [
    [TUB.x - TUB.halfX - 1.5, 6, PI / 2],
    [12, TUB.z + TUB.halfZ + 1.5, PI],
    [TUB.x + TUB.halfX + 1.5, 18, -PI / 2],
  ]) {
    const sign = new T.Mesh(sheet, material);
    sign.name = "Foam letters";
    sign.position.set(x, 8, z);
    sign.rotation.set(-0.27, yaw, 0, "YXZ");
    scene.add(sign);
  }
}

// Bottles, towels and candles on the wide shelf of the tub.
function deck(kit, high) {
  const on = (a, out = 11, angle = 0, scale = 1) => {
    const p = shore(a, out);
    return kit.group(p.x, 17.88, p.z, Math.atan2(TUB.x - p.x, TUB.z - p.z) + angle, scale);
  };
  const colors = [TEAL, CORAL, LILAC, "#5fb4ee", "#ffb23e", PINK, "#63c088"];
  // The chase camera sees the window side of the tub before anything else.
  for (const [a, kind, scale, angle = 0] of [
    [4.05, "round", 2.5],
    [4.13, "slim", 2.35, 0.3],
    [4.235, "candle", 2.1],
    [4.33, "towels", 1.55, 0.14],
    [4.55, "slim", 2.5, -0.2],
    [4.62, "round", 2, 0.3],
    [4.86, "plant", 2.1],
    [5, "candle", 2.3],
    [5.09, "round", 2.55, -0.2],
    [5.34, "towels", 1.5, -0.2],
    [5.62, "slim", 2.6],
    [5.72, "round", 2.2, 0.3],
    [5.98, "plant", 2.2],
    [6.16, "candle", 2.2],
    [0.16, "towels", 1.6],
    [0.34, "slim", 2.5],
    [0.44, "round", 2.3],
    [0.72, "plant", 2],
    [2.35, "round", 2.4],
    [2.5, "slim", 2.4],
    [2.8, "candle", 2.1],
    [3.02, "towels", 1.6],
    [3.3, "plant", 2.1],
    [3.52, "round", 2.4],
    [3.7, "slim", 2.3],
  ]) {
    const g = on(a, 11, angle, scale);
    const c = colors[Math.round(a * 31) % colors.length];
    if (kind === "candle") {
      candle(g.group(-1.4, 0, 0, 0, 1), "#ffdccb");
      candle(g.group(1.3, 0, 0.6, 0, 0.7), "#fff1d8");
    } else if (kind === "towels") towels(g, [c, CREAM, MINT]);
    else if (kind === "plant") plant(g, c);
    else bottle(g, c, kind);
  }
  if (high)
    for (let i = 0; i < 9; i++) shell(on(0.9 + i * 0.14, 9.6, i, 1.1), i % 2 ? "#ffc9b8" : "#cfe6ff");
}

export function bathroom(scene, track, high, still) {
  const kit = workshop(scene, high, "Bath");
  const rng = randomSequence(2207);
  const samples = Array.from({ length: Math.ceil(track.length) }, (_, i) => track.sample(i));
  const taken = [],
    resting = [],
    ducks = [];
  const clear = (x, z, r, gap = 0.3) =>
    !taken.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (q.r + r + gap) ** 2) &&
    !samples.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (5.72 + r) ** 2) &&
    Math.abs(x - TUB.x) < TUB.halfX - r - 3 &&
    Math.abs(z - TUB.z) < TUB.halfZ - r - 3;
  walls(scene, kit, high);
  deck(kit, high);
  letters(scene);

  // The same spot by the first bend as in every other room.
  const p = track.sample(PAW, 10.66),
    cat = { x: p.x + p.dx * 6.82, z: p.z + p.dz * 6.82, yaw: p.yaw - 1.21, r: 7.4 };
  taken.push(cat);
  const tray = kit.group(cat.x, -0.06, cat.z, cat.yaw, 1.06);
  caddy(tray);
  candle(tray.group(6.3, 0.02, -4.6, 0, 0.86));
  candle(tray.group(5.2, 0.02, -6, 0, 0.6), "#ffc9d6");
  soap(tray.group(-6, 0.02, -5, 0.5, 0.72), "#a8e6d6");

  const shapes = Array.from({ length: 6 }, (_, i) =>
    peaks(i + 1, (high ? 30 : 19) - (i % 3) * 5, 0.5 + 0.13 * (i % 3), high ? 11 : 8),
  );
  function berg(x, z, r, tall = 1, quiet = false) {
    const g = kit.group(x, TUB.level - 0.05, z);
    baked(g, shapes[Math.floor(rng() * shapes.length)], r, tall, rng() * turn);
    if (quiet) return;
    // Clear bubbles sit in the folds of the pile.
    for (let i = 0; i < (high ? 1 + r * 0.8 : 1); i++) {
      const a = rng() * turn,
        q = 0.35 + rng() * 0.62;
      const b = Math.min(1.5, (0.14 + 0.3 * rng() ** 2) * (0.6 + r * 0.34));
      resting.push({
        x: x + Math.cos(a) * r * q,
        y: TUB.level + r * tall * 0.56 * (1 - q * q) + b * 0.55,
        z: z + Math.sin(a) * r * q,
        r: b,
        tone: rng(),
      });
    }
  }
  function place(d, x, r, build, { angle = 0, scale = 1, suds = 0, sink = 0, force = false } = {}) {
    const q = track.sample(d, x);
    if (!force && !clear(q.x, q.z, r)) return null;
    taken.push({ x: q.x, z: q.z, r, suds });
    build(kit.group(q.x, TUB.level - sink, q.z, q.yaw + angle, scale), q);
    return q;
  }
  function duck(d, x, scale, color, angle = 0, hat = null) {
    const q = track.sample(d, x),
      r = scale * 1.28;
    if (!clear(q.x, q.z, r)) return;
    taken.push({ x: q.x, z: q.z, r });
    ducks.push({ x: q.x, z: q.z, yaw: q.yaw + angle, scale, color, hat, phase: rng() * 9 });
  }

  // The running tap comes first. Everything else keeps clear of its splash.
  const lip = [54.5, 21.5, 38.5];
  tap(kit, [60, 17.8, shore(PI / 2, 11).z], lip);
  const pool = { x: lip[0], z: lip[2] };
  taken.push({ ...pool, r: 4.4, suds: 7 });
  for (let i = 0; i < 9; i++) {
    const a = (i * turn) / 9 + 0.2;
    berg(pool.x + Math.cos(a) * 3.6, pool.z + Math.sin(a) * 3.2, 1.5 + 0.7 * rng(), 1.05);
  }

  // Compose the grid by hand: a flotilla on the left, Pepper on the right.
  const gold = "#ffb400";
  duck(35, -11.6, 3.2, gold, 0.95, "captain");
  place(5, -11.4, 2.6, (g) => sponge(g), { angle: 0.5, scale: 1.15 });
  duck(12.4, -8.2, 0.95, "#ff9db6", 0.5);
  duck(15.2, -9.1, 0.8, "#8fdcd0", 0.7);
  place(51, -14, 3.3, (g) => sailboat(g), { angle: 0.7, scale: 1.2 });
  place(3.5, 9.9, 2, (g) => bomb(g), { scale: 1.1 });
  place(33, 13.5, 2.4, (g) => tug(g), { angle: 2.3, scale: 0.95 });
  duck(88, -13, 2.6, "#ff9db6", 0.5, "bow");
  duck(122, 12.5, 2.3, "#7fd6e8", -0.7, "knit");
  place(139, -13, 3.4, (g) => sailboat(g, "#8f7bea"), { angle: 0.4, scale: 1.25 });
  // The flagship between the foam straight and the big jump.
  duck(204, -16, 4.7, gold, -0.85, "captain");
  duck(228, 13, 2.7, "#ffb35c", 0.6, "knit");
  place(262, 13.8, 2.7, (g) => tug(g), { angle: 2.6, scale: 1.1 });
  duck(318, 12.4, 2.9, gold, -0.8, "bow");
  duck(344, -12.5, 3.2, "#8fdcd0", 0.9, "captain");
  place(356, 11.4, 3.3, (g) => sailboat(g, "#ffb23e"), { angle: -0.6, scale: 1.2 });
  duck(430, 13, 3, "#ff9db6", -0.5, "knit");
  duck(452, -12, 2.5, gold, 0.5);
  place(462, 11.6, 2.6, (g) => sponge(g, "#ff9fc0", 4), { angle: -0.4, scale: 1.15 });

  // A parade of ducklings along the two straights.
  for (let i = 0; i < 5; i++) duck(182 + i * 3.6, 8.3 + 0.5 * Math.sin(i * 2), 0.86, gold, -0.1);
  for (let i = 0; i < 4; i++) duck(386 + i * 3.7, -8.5, 0.86, ["#ff9db6", gold, "#8fdcd0", "#b79bf0"][i], 0.1);

  // Suds pile up against the road and at the feet of its hills.
  for (let d = 1; d < track.length; d += high ? 3.1 : 4.6) {
    for (const s of [-1, 1]) {
      const chance = rng(),
        r = 0.7 + 1.5 * rng() ** 1.6;
      const q = track.sample(d + rng() * 2, 0);
      if (chance > 0.62 + Math.min(0.3, q.y * 0.08)) continue;
      const at = track.sample(d + rng() * 2, s * (5.75 + r * 0.96));
      if (!clear(at.x, at.z, r, -0.5)) continue;
      taken.push({ x: at.x, z: at.z, r: r * 0.8, suds: 2.4 });
      berg(at.x, at.z, r, 1 + 0.2 * rng());
    }
  }
  // Islands further out, biggest first.
  const isles = high ? 104 : 62;
  for (let i = 0; i < isles; i++) {
    const s = i % 2 ? 1 : -1,
      d = 46 + rng() * (track.length - 54);
    const big = 1 - i / isles;
    const kind = i % 5;
    const r = kind < 3 ? 1.9 + 4.4 * big * rng() + 1.2 * big : 2.1 + rng();
    const x = s * (6.7 + r + rng() * 7.5);
    const q = track.sample(d, x);
    if (!clear(q.x, q.z, r * 0.86)) continue;
    taken.push({ x: q.x, z: q.z, r: r * 0.86, suds: 3.4 });
    if (kind < 3) {
      berg(q.x, q.z, r, 0.92 + 0.3 * rng());
      if (kind === 1 && r > 3) berg(q.x + r * 0.9, q.z + r * 0.3, r * 0.52, 1, true);
    } else {
      const g = kit.group(q.x, TUB.level, q.z, rng() * turn, r / 2.35);
      const c = [PINK, MINT, LILAC, CORAL, "#ffd257"][i % 5];
      if (i % 4 === 0) soap(g, c);
      else if (i % 4 === 1) bomb(g, c, "#fff1c9");
      else if (i % 4 === 2) sponge(g, i % 3 ? "#ffd257" : "#ff9fc0", i);
      else bottle(g.group(0, 0.5, -2.6, [PI / 2 - 0.1, 0, 0.6], 0.9), c, i % 3 ? "slim" : "round");
      berg(q.x + r * 0.72, q.z - r * 0.5, r * 0.5, 1, true);
    }
  }
  const spare = [gold, "#ff9db6", "#8fdcd0", "#b79bf0", "#ffb35c"];
  for (let i = 0; i < (high ? 26 : 13); i++) {
    const s = 0.8 + rng() * 0.7;
    duck(50 + rng() * (track.length - 56), (i % 2 ? 1 : -1) * (7 + s + rng() * 9), s, spare[i % 5], rng() * turn);
  }

  // Bubble wands.
  const films = WANDS.map(({ d, color, side }) => {
    const q = track.sample(d, 0, 4.55);
    wand(inLane(kit, track, d, 0, 4.55), RADIUS, color, side);
    const film = soapFilm(RADIUS);
    film.mesh.position.set(q.x, q.y, q.z);
    film.mesh.rotation.y = q.yaw;
    scene.add(film.mesh);
    return { ...film, d };
  });

  kit.finish();
  const foam = foamMaterial();
  scene.traverse((o) => {
    if (!o.isMesh || !o.name.startsWith("Bath / ")) return;
    const finish = o.name.slice(7);
    if (finish === "foam") o.material = foam;
    else if (o.material.isMeshStandardMaterial) surfaceLight(o.material, "bath", finish);
  });

  const water = bathwater(scene, track, taken, high);
  water.pourAt(pool.x, pool.z);
  scene.add(
    waterfall(
      [
        [lip[0], lip[1] - 0.1, lip[2]],
        [lip[0], lip[1] - 7, lip[2] - 0.25],
        [lip[0], lip[1] - 15, lip[2] - 0.6],
        [lip[0], TUB.level - 0.2, lip[2] - 0.9],
      ],
      1.86,
      water.clock,
    ),
  );

  // Every duck shares one body and one face. Only the paint and the bob differ.
  const vinyl = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.34,
    clearcoat: 0.7,
    clearcoatRoughness: 0.16,
    emissive: "#ff7a1a",
    emissiveIntensity: 0.07,
    name: "Duck vinyl",
  });
  const glaze = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.26 });
  // Ducklings are a few dozen pixels tall. They get a lighter mould.
  const broods = [true, false].map((large) => {
    const members = ducks.filter((one) => one.scale > 1.8 === large);
    const fine = high && large;
    const [bodies, faces] = [
      [duckBody(fine), vinyl, "Rubber ducks"],
      [duckFace(fine), glaze, "Rubber ducks / faces"],
    ].map(([geometry, material, name]) => {
      const mesh = new T.InstancedMesh(geometry, material, members.length);
      mesh.name = name;
      mesh.castShadow = material === vinyl;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(mesh);
      return mesh;
    });
    members.forEach((one, i) => {
      bodies.setColorAt(i, new T.Color(one.color));
      Object.assign(one, { bodies, faces, i });
    });
    return { bodies, faces };
  });
  const hats = [];
  for (const [i, one] of ducks.entries()) {
    if (!one.hat) continue;
    const g = new T.Group();
    g.name = "Duck's hat";
    const k = workshop(g, high, "Hat");
    duckHat(k, one.hat);
    k.finish();
    scene.add(g);
    hats[i] = g;
  }
  const bubbles = soapBubbles(scene, track, resting, high, still);
  const foamed = carpets(scene, track, high);
  const o = new T.Object3D(),
    before = [];
  let last = 0;
  return {
    cat,
    dress(head) {
      // Pepper got here first: a foam hairdo and a duckling on top.
      const g = new T.Group();
      g.name = "Foam hairdo";
      const pile = new T.Mesh(peaks(9, high ? 24 : 15, 0.86, high ? 11 : 8), foam);
      pile.scale.set(1.72, 1.9, 1.5);
      pile.castShadow = pile.receiveShadow = true;
      g.add(pile);
      const rider = new T.Group();
      const body = new T.Mesh(
        broods[1].bodies.geometry,
        new T.MeshStandardMaterial({ vertexColors: true, color: gold, roughness: 0.3 }),
      );
      rider.add(body, new T.Mesh(broods[1].faces.geometry, glaze));
      body.castShadow = true;
      rider.position.set(0.12, 1.62, 0.12);
      rider.rotation.set(0.06, 0.35, 0.09);
      rider.scale.setScalar(0.47);
      g.add(rider);
      g.position.set(0, 2.1, 0.42);
      g.rotation.x = -0.08;
      head.add(g);
    },
    // Big ducks are worth hearing. Ducklings would never stop.
    sound: (ctx, output, noise) =>
      washSound(ctx, output, noise, track, {
        tap: pool,
        ducks: ducks.filter((one) => one.scale > 1.3),
        films: films.map((film) => film.d),
      }),
    animate(time, drivers, cars, racers) {
      const t = still ? 0 : time,
        dt = Math.max(0, Math.min(0.1, time - last));
      last = time;
      water.clock.value = still ? 2 : time;
      for (const [i, one] of ducks.entries()) {
        const s = one.scale,
          calm = 1 / (0.7 + s * 0.35);
        o.position.set(
          one.x,
          TUB.level - 0.1 * s + 0.07 * s ** 0.5 * Math.sin(t * 1.7 * calm + one.phase),
          one.z,
        );
        o.rotation.set(
          0.06 * Math.sin(t * 1.5 * calm + one.phase * 2),
          one.yaw + 0.16 * Math.sin(t * 0.5 * calm + one.phase),
          0.075 * Math.cos(t * 1.24 * calm + one.phase),
          "YXZ",
        );
        o.scale.setScalar(s);
        o.updateMatrix();
        one.bodies.setMatrixAt(one.i, o.matrix);
        one.faces.setMatrixAt(one.i, o.matrix);
        if (hats[i]) {
          hats[i].position.copy(o.position);
          hats[i].quaternion.copy(o.quaternion);
          hats[i].scale.copy(o.scale);
        }
      }
      for (const { bodies, faces } of broods)
        bodies.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = true;
      racers.forEach((c, i) => {
        const from = before[i];
        before[i] = c.distance;
        if (from === undefined || c.distance <= from || c.distance > track.length * LAPS + 1) return;
        for (const film of films) if (crossed(track, from, c.distance, film.d)) film.pass(c.x, c.air - 4);
      });
      for (const film of films) film.step(dt, t);
      bubbles(t, drivers, cars);
      foamed(time, cars, racers);
    },
  };
}
