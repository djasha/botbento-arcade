import * as T from "three";
import { PI, TAU, V, sheet, mixColor, Sculpt } from "./mesh.js";
import { meta } from "./meta.js";

const ink = 0x142043, deep = 0x172750, navy = 0x253669, silk = 0xffefe1;
const sun = 0xffbc4f, edge = 0xffdf89, white = 0xfff9d4, red = 0xff522e;

function finishes() {
  const base = { side: T.DoubleSide, vertexColors: true };
  return {
    Lacquer: new T.MeshStandardMaterial({ ...base, name: "Enamel", roughness: .51, metalness: .07 }),
    Brass: new T.MeshStandardMaterial({ ...base, name: "Gold leaf", roughness: .31, metalness: .25 }),
    Glow: new T.MeshBasicMaterial({ ...base, name: "Luminescent silk" }),
  };
}

function wing(side, accent, materials) {
  const p = new Sculpt();
  const dark = mixColor(deep, accent, .22), light = mixColor(accent, white, .49);
  const front = u => -1.32 + 1.45 * u - .32 * Math.sin(PI * u);
  const chord = u => 2.4 * (1 - u ** 1.58) + .12;
  const point = (u, v, h = 0) => V(
    side * (u * 3.02 + .12 * Math.sin(PI * v) * (1 - u)),
    .07 + .34 * u ** 3 + .24 * Math.sin(PI * u) + (.19 * Math.sin(PI * v) - .13 * v) * (1 - u) + h,
    front(u) + chord(u) * v,
  );
  const band = (a, b, start, end, color, h = .018, material = "Lacquer", tint) => {
    p.add(sheet(Math.max(4, Math.round(26 * (b - a))), 5,
      (x, y) => {
        const u = a + (b - a) * x;
        const v0 = typeof start === "function" ? start(u, x) : start;
        const v1 = typeof end === "function" ? end(u, x) : end;
        return point(u, v0 + y * (v1 - v0), h);
      }, tint), color, undefined, undefined, undefined, material);
  };
  const line = (color, a, b, v, radius, h, material) => {
    const path = Array.from({length: 17}, (_, i) => {
      const u = a + (b - a) * i / 16;
      return point(u, typeof v === "function" ? v(u) : v, h);
    });
    p.thread(color, path, radius, material);
  };

  band(0, 1, 0, 1, ink, -.038);
  band(0, 1, 0, 1, 0xffffff, 0, "Lacquer",
    (u, v) => mixColor(ink, dark, .18 + .72 * Math.sin(PI * u) * Math.sin(PI * v)));
  // Seven scalloped feathers edged with narrow veins. The ray's colour
  // remains legible under a dark sky even with very dark custom paint.
  for (let i = 0; i < 7; i++) {
    const from = .035 + i * .124, to = from + .123;
    const vane = (u, t) => .69 + .48 * Math.sin(t * PI) ** .77;
    band(from, to, .39, vane, 0xffffff, .012, "Lacquer",
      (_, v) => mixColor(dark, accent, .17 + .69 * v));
    band(from + .013, to - .013, (u, t) => .68 + .34 * Math.sin(t * PI),
      (u, t) => .69 + .42 * Math.sin(t * PI), i % 2 ? sun : light, .029, "Glow");
    p.thread(sun, [point(from, .48, .028), point(from, .7, .03), point(from + .025, .96, .025)], .009);
  }

  // Overlapping lacquer bands sweep out from the shoulder.
  const hem = u => .38 + .28 * Math.sin(PI * u);
  band(.025, .993, .09, hem, 0xffffff, .035, "Lacquer",
    (u, v) => mixColor(dark, accent, .28 + .5 * Math.sin(PI * u) + .19 * v));
  band(.01, .99, .05, u => .19 + .1 * Math.sin(u * PI), ink, .055);
  band(.09, .965, .146, u => .17 + .1 * Math.sin(u * PI), accent, .07, "Glow");
  line(sun, .002, .99, .046, .048, .025);
  line(edge, .04, .991, .071, .018, .068, "Glow");
  line(sun, .05, .97, hem, .019, .054);
  line(light, .17, .93, u => hem(u) + .075, .012, .046, "Glow");
  // Gilded compass roses in the wing panels.
  for (const [u, v, size] of [[.33, .44, .168], [.64, .43, .098], [.805, .41, .047]]) {
    const c = point(u, v, .078);
    p.add(p.jewel, sun, c, [size * 1.24, .047, size * 1.4], undefined, "Brass");
    p.add(p.jewel, ink, c.clone().add(V(0, .031, 0)), [size * .85, .038, size * 1.01]);
    p.add(p.jewel, white, c.clone().add(V(0, .052, 0)), [size * .43, .034, size * .64], undefined, "Glow");
    if (u < .4) {
      for (let i = 0; i < 10; i++) {
        const theta = i * TAU / 10;
        p.ball(edge, c.clone().add(V(Math.sin(theta) * .242, .003, Math.cos(theta) * .26)), [.015, .013, .015], undefined, "Glow");
      }
    }
  }
  p.ball(sun, point(.96, .32, .02), [.15, .07, .13], undefined, "Brass");
  p.ball(white, point(.988, .4, .066), [.092, .048, .11], undefined, "Glow");
  const part = p.group(side > 0 ? "Starboard wing" : "Port wing", materials);
  part.position.x = side * .19;
  return part;
}

function courier(p, accent) {
  const leather = 0x743441;
  // Saddle, riding boots and brass stirrups.
  p.ball(leather, V(0, .367, -.02), [.38, .18, .53]);
  for (const s of [-1, 1]) {
    p.rod(navy, V(s * .15, .57, .04), V(s * .36, .48, -.24), .122);
    p.rod(leather, V(s * .36, .48, -.24), V(s * .435, .25, 0), .104);
    p.ball(ink, V(s * .43, .22, -.08), [.123, .091, .19]);
    p.rod(sun, V(s * .49, .34, -.18), V(s * .43, .22, .02), .027, "Brass");
    p.rod(navy, V(s * .21, .88, -.046), V(s * .32, .7, -.15), .091);
    p.rod(silk, V(s * .32, .7, -.15), V(s * .29, .648, -.48), .076);
    p.ball(leather, V(s * .29, .648, -.465), [.083, .074, .092]);
    p.thread(edge, [V(s * .27, .63, -.48), V(s * .27, .54, -.69), V(s * .35, .42, -.93)], .024);
  }
  p.ball(0x344278, V(0, .729, -.037), [.276, .31, .198], [-.23, 0, 0]);
  p.ball(sun, V(0, .623, .012), [.272, .053, .202], [-.2, 0, 0], "Brass");
  p.add(p.cube, leather, V(0, .787, .14), [.303, .275, .143], [-.23, 0, 0]);
  p.add(p.cube, 0xc15b3d, V(0, .848, .19), [.322, .124, .111], [-.25, 0, 0]);
  p.add(p.jewel, edge, V(0, .8, .26), [.048, .053, .024], undefined, "Brass");

  // Ivory flight helmet, amber visor, dark trim and ear caps.
  p.ball(0x1a2651, V(0, 1.158, -.158), [.257, .265, .257]);
  p.ball(silk, V(0, 1.21, -.172), [.266, .246, .26]);
  p.ball(0x532e49, V(0, 1.145, -.337), [.245, .146, .14]);
  p.ball(0xffab3f, V(0, 1.158, -.359), [.229, .119, .13], undefined, "Brass");
  p.thread(red, [V(0, 1.244, .085), V(0, 1.412, -.029), V(0, 1.454, -.17), V(0, 1.36, -.36)], .033, "Lacquer");
  for (const s of [-1, 1]) {
    p.ball(ink, V(s * .242, 1.156, -.14), [.071, .135, .131]);
    p.ball(sun, V(s * .276, 1.156, -.14), [.047, .103, .106], undefined, "Brass");
    p.ball(accent, V(s * .311, 1.156, -.14), [.022, .061, .064], undefined, "Glow");
    p.add(p.jewel, edge, V(s * .285, 1.265, -.03), [.036, .12, .035], [.7, 0, -.32 * s], "Brass");
  }
  p.ball(red, V(0, .969, -.093), [.293, .105, .252]);
  p.ball(0xff9d32, V(0, .941, -.081), [.278, .044, .256]);
}

function scarf(materials) {
  const p = new Sculpt();
  const silkPoint = (t, v) => V(
    .19 * Math.sin(t * 7) + t * .38 + (v - .5) * (.24 - t * .106),
    .12 * Math.sin(t * 8 + v) + .112 * t + .19 * t * (v - .5), t * 1.43 - (1 - Math.abs(v * 2 - 1)) * .146 * t ** 7,
  );
  p.add(sheet(19, 5, silkPoint, (t, v) => mixColor(red, 0xffab2a, .43 * t + v * .33)), 0xffffff);
  p.add(sheet(16, 1, (t, v) => silkPoint(t, .1 + v * .081).add(V(0, .006, 0))), white, undefined, undefined, undefined, "Glow");
  const group = p.group("Coral pennant", materials);
  group.position.set(0, .977, .07);
  return group;
}

function tails(accent, materials) {
  const p = new Sculpt();
  for (const s of [-1, 1]) {
    const point = (t, v) => V(
      s * (.18 + .46 * Math.sin(t * 2.25) + .105 * Math.sin(t * 7.3) + (v - .5) * (.185 - .146 * t)),
      .006 - t * .19 + .142 * Math.sin(t * 5.7) + (v - .5) * .122 * Math.sin(t * 9),
      t * 1.94,
    );
    p.add(sheet(22, 2, point, (t) => mixColor(navy, accent, .8 * t)), 0xffffff);
    p.thread(sun, Array.from({length: 14}, (_, i) => point(i / 13, .04)), .014);
    p.add(p.jewel, edge, point(.947, .5), [.095, .05, .17], [.1, -.19 * s, 0], "Brass");
    p.add(p.jewel, accent, point(.96, .5).add(V(0, .047, 0)), [.061, .044, .118], [.1, -.19 * s, 0], "Glow");
  }
  const part = p.group("Starlight tails", materials);
  part.position.set(0, .063, .909);
  return part;
}

export function createAsset(accent = meta.accent) {
  const materials = finishes();
  const model = new T.Group();
  model.name = meta.assetName;
  const p = new Sculpt();
  // A tapered keel wrapped with overlapping lacquer plates.
  p.ball(silk, V(0, -.057, -.25), [.595, .286, 1.33]);
  p.ball(ink, V(0, .047, -.18), [.651, .318, 1.42]);
  p.ball(accent, V(0, .098, -.357), [.616, .292, 1.244]);
  p.ball(navy, V(0, .183, -.287), [.531, .27, 1.223]);
  for (const s of [-1, 1]) {
    const horn = [V(.427 * s, .078, -.81), V(.56 * s, .149, -1.28), V(.72 * s, .24, -1.73), V(.62 * s, .273, -1.97)];
    p.thread(ink, horn, .086, "Lacquer", 8);
    p.thread(edge, horn.map(v => v.clone().add(V(0, .061, 0))), .033);
    p.ball(sun, horn[3], [.078, .067, .112], undefined, "Brass");
    p.ball(ink, V(s * .396, .203, -1.207), [.145, .103, .199]);
    p.ball(white, V(s * .436, .246, -1.263), [.082, .063, .115], undefined, "Glow");
    p.thread(sun, [V(s * .195, .227, -1.427), V(s * .412, .32, -.596),
      V(s * .492, .264, .163), V(s * .276, .23, .811), V(0, .142, 1.192)], .038);
    p.thread(lighten(accent), [V(s * .488, .211, .031), V(s * .461, .191, .48),
      V(s * .238, .131, 1.038)], .021, "Glow");
  }
  p.add(new T.TorusGeometry(.214, .043, 8, 28), sun, V(0, .077, 1.071), [1, .86, 1], [-.27, 0, 0], "Brass");
  p.ball(accent, V(0, .08, 1.112), [.177, .163, .183], undefined, "Glow");
  p.ball(white, V(0, .098, 1.18), [.114, .11, .138], undefined, "Glow");
  p.add(p.jewel, sun, V(0, .339, -.997), [.127, .119, .305], [.15, 0, 0], "Brass");
  courier(p, accent);
  model.add(p.group("Keel and pilot", materials), wing(-1, accent, materials), wing(1, accent, materials),
    tails(accent, materials), scarf(materials));
  return model;
}
function lighten(accent) {
  return mixColor(accent, white, .38);
}
