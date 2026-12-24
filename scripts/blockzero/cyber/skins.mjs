// Colour, relief, roughness and light for each operator, in metres on the body.
import { AREA, HEAD, BODY, TAU, PI, clamp, mix, step, noise, fbm, hash } from "./kit.mjs";
import { FREE } from "./figures.mjs";
import { Sheet, rgb, seg, ink, box, lay, shade, glow, seam, cloth, hard, hazard, circuit, stamp, keffiyeh, palette, CLOTH, HAIR, SKIN, TEAM } from "./paint.mjs";
const { abs, max, min, hypot, floor, sin, cos, round } = Math;
export const GLASS = 160;

/** Areas addressed by where they sit on the wearer. */
function charts(head, body) {
  const sleeve = s => fn => body.fill(AREA[s > 0 ? "left" : "right"], (u, v, px) => fn(.097 + .57 * u, (.5 - v) * TAU, px, s));
  return {
    torso: fn => body.fill(AREA.torso, (u, v, px) => fn((u - .5) * TAU, 1.52 - .62 * v, px)),
    skirt: fn => body.fill(AREA.skirt, (u, v, px) => fn((u - .5) * TAU, .95 - .55 * v, px)),
    arms: fn => { sleeve(1)(fn); sleeve(-1)(fn); },
    legs: fn => body.fill(AREA.leg, (u, v, px) => fn((.5 - v) * TAU, .1 + .83 * u, px)),
    shell: fn => head.fill(AREA.shell, (u, v, px) => fn((u - .5) * TAU, 1.84 - .36 * v, px)),
    collar: fn => head.fill(AREA.collar, (u, v, px) => fn((u - .5) * TAU, 1 - v, px)),
    front: (x0, y0, x1, y1, fn) => { const [a, b, c, d] = AREA.front; head.fill([mix(a, c, x0), mix(b, d, y0), mix(a, c, x1), mix(b, d, y1)], fn); },
    tile: (sheet, k, fn) => { const s = sheet ? body : head, [x, y, r, b] = AREA[sheet ? "gear" : "tiles"], n = sheet ? 4 : 2, w = (r - x) / n, h = (b - y) / 2; s.fill([x + w * (k % n), y + h * floor(k / n), x + w * (k % n + 1), y + h * (floor(k / n) + 1)], fn); },
  };
}
const back = a => Math.atan2(sin(a - PI), cos(a - PI));
/** Chamfered panel: a machined edge, a groove around it and light wear on the arris. */
function panel(px, d, { groove = .0022, edge = .5, lift = 1 } = {}) {
  const g = ink(abs(d), groove, groove * .5); px.h += lift * step(.004, -.004, d); shade(px, 1 - .55 * g); lay(px, px.c.map(v => min(1, v * 1.5 + .04)), edge * ink(abs(d + groove * 2.2), groove * .55, groove * .4));
}
const bolt = (px, x, y, cx, cy, r) => { const d = hypot(x - cx, y - cy); if (d > r * 1.6) return; const k = ink(d, r, r * .2); shade(px, 1 - .5 * ink(abs(d - r), r * .16, r * .12)); lay(px, [.36, .38, .4], .55 * k); px.r = mix(px.r, .36, k); px.h += k * .8 * (1 - ink(seg(x, y, cx - r * .5, cy, cx + r * .5, cy), r * .14)); };
const carbon = (px, x, y, s = .0085, tone = .2) => { const i = floor(x / s), j = floor(y / s), m = ((i + j) % 4 + 4) % 4, u = x / s - i, v = y / s - j, warp = m < 2, k = sin(PI * (warp ? u : v)); shade(px, 1 - tone + tone * 1.9 * (warp ? .35 + .65 * k : .15 + .5 * k)); px.h += .35 * k; };
const scratch = (px, x, y, seed, k = .3) => { const n = noise(x * 260, y * 22, seed) * noise(x * 13, y * 40, seed + 3); if (n > .33) { lay(px, px.c.map(v => min(1, v * 1.8 + .05)), k); px.r = min(.6, px.r + .06); } };
const team = (px, k) => { if (k > .5) px.a = TEAM; };
/** Webbing with a woven ridge and stitched edges. v crosses the strap when across is false. */
const webbing = (px, u, v, colour, across) => { const c = across ? v : u, l = across ? u : v; px.c = colour.map(q => q * (1 + .1 * sin(l * 190))); px.r = .78; px.h = .5 * sin(l * 190); for (const e of [.14, .86]) if (abs(c - e) < .03 && (l * 26 % 1) < .6) lay(px, colour.map(q => q * 2 + .06), .6); shade(px, .7 + .3 * step(0, .08, min(c, 1 - c))); };
const glass = (px, colour, u, v) => { px.c = colour.map(q => q * (1 + .7 * step(.75, 0, v))); px.r = .3; px.a = GLASS; px.h = 0; };
const pouch = (px, u, v, colour, accent, seed) => {
  cloth(px, colour, u * .1, v * .1, { rough: .76, seed }); const d = box(u, v, .5, .5, .44, .43, .07); panel(px, d, { groove: .012, edge: .25 }); seam(px, abs(v - .36), .013, 2);
  if (box(u, v, .5, .36, .1, .13, .03) < 0) { webbing(px, (u - .4) * 5, v, colour.map(q => q * .7)); } if (accent) glow(px, accent, ink(seg(u, v, .24, .68, .24, .82), .018, .01) + ink(seg(u, v, .3, .82, .48, .82), .014, .01));
};

const paints = {
  8(c, head, body) {
    const cyan = rgb(0x2df4ff), ink0 = rgb(0x1b1d22), ink1 = rgb(0x24272d), matte = [.105, .112, .125];
    // Only a sliver of skin shows. The shell chart is all hair, its middle at the
    // nape, with one bright section over the left temple.
    c.tile(HEAD, 1, (u, v, px) => { const n = fbm(u * 5, v * 5, 2); px.c = [.71, .5, .4].map(q => q * (1 + .035 * n)); px.r = .56 + .05 * n; px.a = SKIN; });
    c.shell((a, y, px) => { const s = a * 26 + .6 * noise(a * 6, y * 9, 4), str = noise(s * 2.4, y * 4, 8) * .7 + noise(s * 6, y * 7, 9) * .3; px.c = [.066, .07, .086].map(v => v * (1 + .75 * str)); px.r = .5; px.a = HAIR; px.h = str * 1.2; const w = a + PI, k = step(.2, .16, abs(w - .9)) + step(.09, .06, abs(w - TAU + .9)) + step(.05, .035, abs(w - 2.2)); lay(px, [.10, .82, .9].map(v => v * (1 + .4 * str)), clamp(k) * step(1.835, 1.8, y)); });
    c.front(0, 0, 1, .5, (u, v, px) => { // Visor: black frame, one unbroken strip of light, scan ticks.
      hard(px, [.05, .056, .066], u, v, { rough: .4 }); panel(px, box(u, v * .3, .5, .15, .485, .135, .03), { groove: .003, edge: .5 });
      const x = u - .5, w = .19 - .1 * step(.2, .46, abs(x)), d = abs(v - .48 - .06 * abs(x)); if (d < w + .07 && abs(x) < .455) glass(px, [.05, .13, .15], u, v);
      const strip = ink(d, w * .62, .02) * step(.44, .432, abs(x)); glow(px, mix3(cyan, [.7, 1, 1], .8 * step(.4, .05, d / w)), strip); if (strip > .5 && (abs(u * 38 % 1 - .5) < .06 || abs(d - w * .36) < .012)) { lay(px, [.02, .34, .4], .55); }
      if (v > .8 && (u * 60 % 1) < .4 && abs(x) < .16) glow(px, cyan, step(.8, .84, v) * step(.94, .9, v));
    });
    c.front(0, .5, 1, 1, (u, v, px) => { // Filter mask with a circuit-cut cheek and vertical vents.
      const x = (u - .5) * .24, y = (1 - v) * .1; hard(px, matte, x, y, { rough: .6 }); px.h = -4 * abs(x) * 10;
      seam(px, abs(abs(u - .5) - .17 - .1 * v), .006, 2.6); seam(px, abs(v - .2 - .5 * abs(u - .5)), .013, 2); const q = abs(u - .5);
      if (q < .13 && v > .38 && v < .86) { const s = ((u * 26) % 1 + 1) % 1; px.h -= 2.6 * step(.32, .22, abs(s - .5)); shade(px, 1 - .7 * step(.32, .22, abs(s - .5))); }
      if (q > .2 && q < .43) glow(px, cyan, .95 * circuit((q - .2) * 30, v * 5.5, 7, .1) * step(.92, .85, v) * step(.12, .2, v)); glow(px, cyan, ink(seg(q, v, .16, .42, .16, .8), .0055, .003));
    });
    c.tile(HEAD, 0, (u, v, px) => { hard(px, [.09, .095, .11], u * .05, v * .05); const r = hypot(u - .5, v - .5); panel(px, r - .4, { groove: .02 }); glow(px, cyan, ink(abs(r - .26), .03, .015)); });
    c.collar((a, t, px) => { // Traced high collar, brightest toward the opening.
      const x = a * .11, y = t * .1; cloth(px, ink1, x, y, { rough: .66, crease: .3 }); const f = step(.0, .12, t) * step(1, .9, t); glow(px, cyan, circuit(a * 7.2, t * 5.2, 3, .085) * f); glow(px, cyan, ink(abs(t - .93), .022, .012)); seam(px, abs(t - .07), .02);
    });
    c.torso((a, y, px) => {
      const x = a * .165, b = back(a) * .165; cloth(px, matte, x, y, { rough: .74, seed: 12, crease: .55 }); lay(px, ink1, .75 * step(1.36, 1.372, y + .06 * cos(2 * a)));
      for (const d of [abs(abs(a) - .9) * .165, abs(abs(back(a)) - .72) * .165]) seam(px, d, .0016, 1.4); seam(px, abs(y - 1.366 + .06 * cos(2 * a)), .0018, 1.6);
      // Offset storm flap with a lit edge.
      const e = x - .032 - .10 * step(1.25, 1.46, y); seam(px, abs(e), .003, 3); if (e > .004 && e < .018) shade(px, 1.25); glow(px, cyan, ink(abs(e - .011), .0016, .001) * step(1.44, 1.42, y)); if (abs(a) < 1.4) for (let j = 0; j < 5; j++) bolt(px, x, y, .05 + .1 * step(1.25, 1.46, 1.02 + j * .09), 1.02 + j * .09, .0062);
      const tr = circuit((x + .4) * 62, y * 62, 21, .085) * step(.06, .075, x) * step(.155, .14, x) * step(1.1, 1.13, y) * step(1.36, 1.34, y); glow(px, cyan, .9 * tr); lay(px, [.86, .9, .92], .95 * stamp(x, -y, -.043, -1.395, .016, "ZR-08", .09)); if (abs(back(a)) < .7) { glow(px, cyan, ink(abs(abs(b) - .004 - .4 * abs(y - 1.41)), .002, .0012) * step(1.47, 1.46, y) * step(1.37, 1.38, y)); }
    });
    c.skirt((a, y, px) => {
      const x = a * .22; cloth(px, matte, x, y, { rough: .75, seed: 13, crease: .8 }); seam(px, abs(abs(a) - 1.05) * .2, .0018, 1.5); seam(px, abs(abs(back(a)) - .55) * .2, .0018, 1.5);
      const h = y - .43 - .03 * cos(a); lay(px, ink1, step(.085, .08, h)); glow(px, cyan, ink(abs(h - .082), .0022, .0014)); glow(px, cyan, .95 * circuit((a + 4) * 9, y * 42, 31, .09) * step(.075, .068, h) * step(.012, .02, h) * step(.4, .7, abs(sin(a * 1.5)))); const lead = abs(abs(a) - .2 - .02); glow(px, cyan, ink(lead * .2, .0018, .0012));
    });
    c.arms((x, a, px, s) => {
      cloth(px, matte, x, a * .07, { rough: .74, seed: 15, crease: 1 }); if (x < .285) { hard(px, ink1, x, a * .07, { rough: .55 }); panel(px, box(x, a * .08, .215, 0, .052, .075, .02)); lay(px, [.8, .83, .85], ink(abs(x - .262), .003, .001)); }
      seam(px, abs(abs(a) - 1.9) * .07, .0015); glow(px, cyan, ink(abs(x - .335), .0026, .0014)); const band = step(.012, .010, abs(x - .365)); if (band > .5) { px.c = [.62, .66, .68]; team(px, 1); px.r = .6; }
      glow(px, cyan, .9 * circuit((x - .1) * 60, (a + 4) * 4.4, 9, .09) * step(.5, .51, x) * step(.57, .56, x) * (s < 0 ? 1 : 0)); if (x > .57) webbing(px, a * 2, (x - .57) / .085, [.09, .095, .105], true);
    });
    c.legs((a, y, px) => {
      const x = a * .08; cloth(px, [.125, .13, .145], x, y, { rough: .73, seed: 17, crease: 1.1 }); seam(px, abs(a - 1.5) * .08, .0016); seam(px, abs(a + 1.5) * .08, .0016); if (y > .44 && y < .57 && abs(a) < .75) { hard(px, ink0, x, y, { rough: .5 }); panel(px, box(x, y, 0, .505, .052, .052, .02)); glow(px, cyan, ink(seg(x, y, -.02, .53, .02, .53), .0025, .0012)); }
      glow(px, cyan, ink(abs(a - 1.5) * .08, .0017, .001) * step(.6, .61, y) * step(.84, .83, y)); if (abs(y - .31) < .012) { px.c = [.6, .64, .66]; team(px, 1); }
    });
    c.tile(BODY, 0, (u, v, px) => pouch(px, u, v, ink1, cyan, 4));
    c.tile(BODY, 2, (u, v, px) => { hard(px, [.1, .106, .12], u * .2, v * .2, { rough: .5 }); panel(px, box(u, v, .5, .5, .45, .45, .1), { groove: .008 }); panel(px, box(u, v, .5, .42, .26, .24, .08), { groove: .007 }); glow(px, cyan, ink(abs(hypot(u - .5, v - .42) - .15), .014, .007) + ink(hypot(u - .5, v - .42), .04, .015)); for (let j = 0; j < 4; j++) glow(px, cyan, ink(seg(u, v, .3 + j * .13, .84, .36 + j * .13, .84), .012, .006)); for (const [x, y] of [[.14, .14], [.86, .14], [.14, .86], [.86, .86]]) bolt(px, u, v, x, y, .03); });
    c.tile(BODY, 3, (u, v, px) => { hard(px, [.09, .095, .108], u * .08, v * .08, { rough: .45 }); panel(px, box(u, v, .5, .5, .45, .45, .08), { groove: .012 }); if (box(u, v, .5, .42, .36, .27, .05) < 0) { glass(px, [.03, .09, .1], u, v); const w = .42 + .12 * sin(u * 30) * sin(u * 7); glow(px, cyan, ink(abs(v - w), .018, .012)); glow(px, cyan, .8 * step(.2, .25, u) * ((u * 14 % 1) < .55 ? 1 : 0) * step(.6, .62, v) * step(.67, .65, v)); } for (let j = 0; j < 3; j++) glow(px, j ? cyan : [1, .55, .1], ink(hypot(u - .22 - j * .12, v - .84), .03, .014)); });
    c.tile(BODY, 4, (u, v, px) => { hard(px, [.08, .085, .1], u * .1, v * .1, { rough: .44 }); panel(px, box(u, v, .5, .5, .46, .46, .06), { groove: .012 }); if (box(u, v, .5, .5, .38, .36, .05) < 0) { glass(px, [.03, .1, .12], u, v); glow(px, cyan, .85 * circuit(u * 9, v * 7, 5, .1) + ink(abs(v - .5), .012, .008)); } });
    c.tile(BODY, 5, (u, v, px) => { webbing(px, u, v * 8, [.07, .075, .086]); glow(px, cyan, ink(abs(u - .5), .13, .04)); if ((v * 6 % 1) < .1) { px.c = [.05, .055, .065]; px.r = .6; } });
    palette(body, [[0x2df4ff, 0], [0x17191d, .74], [0x0e0f12, .84], [0x3c4048, .36], [0x2df4ff, 0], [0x1a1c21, .8], [0x14161c, .55, HAIR], [0x15171b, .8], [0x9ff6ff, .5], [0x59606b, .34], [0x202329, .7], [0x2a2e35, .66]]);
  },
  9(c, head, body, { face }) {
    const amber = rgb(0xff8a1e), hot = [1, .78, .36], indigo = [.135, .145, .32], black = [.085, .088, .10];
    // The photographed face, regraded: ink-black brows, amber irises, a war stripe under each eye.
    const S = head.size, F = face.size; head.fill([0, 0, 1, 1], (u, v, px) => {
      const x = min(F - 1, floor(u * F)), y = min(F - 1, floor(v * F)), o = (y * F + x) * 4; px.c = [0, 1, 2].map(k => face.data[o + k] / 255); px.a = SKIN; const lum = px.c[0] * .4 + px.c[1] * .4 + px.c[2] * .2;
      const eye = hypot(u - .263, v - .931), scalp = v < .17 + .27 * step(.2, .42, abs(u - .5)); if (eye < .02) { const k = step(.019, .016, eye) * step(.005, .008, eye); lay(px, [1, .52, .06], .85 * k); if (eye < .0065) px.c = [.02, .02, .025]; } else if (v < .56) { px.c = [px.c[0] * .94, px.c[1] * .9, px.c[2] * .92]; if (lum < .3) px.c = px.c.map((q, i) => mix(q, [.045, .045, .06][i] + lum * .5, .75)); }
      if (scalp && (u < .3 || u > .7)) px.a = lum < .34 ? HAIR : SKIN; px.r = .56; px.h = 0;
      // Lost under the mask, the hair and the collar. Kept plain so it costs nothing to store.
      const under = step(.335, .35, v) * step(.29, .3, u) * step(.71, .7, u), top = step(.1, .07, v); lay(px, [.09, .085, .09], max(under, top, step(.47, .5, v) * step(.6, .57, v))); if (v > .575 && u < .15) lay(px, [.12, .05, .05], 1);
      for (const s of [-1, 1]) { const q = (u - .5) * s, d = seg(q, v, .045, .316, .15, .3); lay(px, [.75, .16, .06], .92 * ink(d, .0065, .003)); lay(px, [.75, .16, .06], .92 * ink(seg(q, v, .06, .331, .135, .319), .003, .002)); }
    });
    const free = (k, fn) => head.fill(FREE[k], fn);
    free("mask", (u, v, px) => { // Carbon oni jaw: bared teeth, flared cheek vents full of embers.
      const x = (u - .5) * .26, y = (.5 - v) * .115, q = abs(x); hard(px, [.105, .108, .12], x, y, { rough: .43 }); carbon(px, x, y, .006, .24);
      const lip = .012 + .1 * q - 1.1 * q * q, m = y + .021 - .16 * q; panel(px, box(x, y, 0, 0, .118, .05, .02), { groove: .0018 });
      if (q < .052) { const open = abs(m) - .0125 * (1 - (q / .054) ** 2); if (open < 0) { px.c = [.03, .02, .02]; px.h = -5; px.r = .6; glow(px, amber, .75 * step(-.002, -.009, open)); const t = (q / .0088 + .5) % 1, up = m > 0 ? 1 : -1, len = .0095 * (1 - (q / .06) ** 2) * (1 - abs(t - .5) * 1.7); if (.0115 * (1 - (q / .054) ** 2) - abs(m) < len) { px.c = [.86, .8, .69]; px.r = .42; px.h = 2 * up * up; } } else { lay(px, [.44, .07, .04], ink(open, .0032, .0014)); px.h += 2.2 * ink(open - .002, .003, .002); } }
      for (let j = 0; j < 4; j++) { const d = seg(q, y, .062 + j * .012, -.012 + j * .003, .073 + j * .0125, .02 - j * .002); seam(px, max(0, d - .0008), .0036, 3); glow(px, mix3(amber, hot, ink(d, .001, .001)), ink(d, .0021, .0009)); }
      for (const [a, b, e, f] of [[.012, .043, .05, .03], [.05, .03, .1, .036]]) { px.h += 1.8 * ink(seg(q, y, a, b, e, f), .003, .003); lay(px, [.62, .4, .17], .85 * ink(seg(q, y, a, b, e, f), .0014, .0008)); } lay(px, [.44, .07, .04], .9 * ink(seg(q, y, 0, .012, 0, .044), .0028, .001)); seam(px, abs(q - .057), .0011, 1.4);
    });
    free("hair", (u, v, px) => { const s = noise(u * 130, v * 3, 3) * .6 + noise(u * 330, v * 5, 5) * .4; px.c = [.055, .056, .078].map(q => q * (1 + .85 * s)); px.r = .48 + .14 * s; px.a = HAIR; px.h = s * 2; lay(px, [.5, .1, .05], .8 * step(.012, .008, abs(u - .5))); });
    free("ear", (u, v, px) => { hard(px, [.1, .1, .115], u * .05, v * .05); const r = hypot(u - .5, v - .5); panel(px, r - .42, { groove: .025 }); glow(px, amber, ink(abs(r - .25), .035, .02)); });
    free("rib", (u, v, px) => { const k = sin(u * TAU * 42); px.c = [.07, .075, .15].map(q => q * (1 + .4 * k)); px.h = 2.2 * k; px.r = .8; px.a = CLOTH; if (abs(v - .3) < .07 || abs(v - .52) < .035) lay(px, amber.map(q => q * .92), .95); });
    c.torso((a, y, px) => {
      const x = a * .165, b = back(a) * .165; cloth(px, indigo, x, y, { rough: .56, cloud: .16, seed: 31, crease: 1.7 }); px.r = clamp(px.r, .44, .7);
      lay(px, black, step(1.3, 1.31, y + .05 * cos(a * 2)) * .85); seam(px, abs(y - 1.3 + .05 * cos(a * 2)), .0018, 1.8); glow(px, amber, ink(abs(y - 1.293 + .05 * cos(a * 2)), .0015, .001) * step(.35, .4, abs(a)) * step(1.4, 1.35, abs(a)));
      const z = abs(x); if (z < .02) { shade(px, .75); if (z < .0065) { px.c = (y * 210 % 1) < .55 ? [.56, .5, .42] : [.1, .1, .11]; px.r = .38; px.h = 1.5; } seam(px, abs(z - .018), .001); }
      lay(px, [.9, .86, .8], .95 * stamp(x, -y, .078, -1.352, .018, "KD-09", .09)); lay(px, [.75, .16, .06], .95 * ink(abs(hypot(x + .095, y - 1.35) - .021), .0035, .001)); lay(px, [.75, .16, .06], .95 * ink(seg(x, y, -.116, 1.329, -.074, 1.371), .003, .001));
      // Horned mask crest on the back.
      if (abs(back(a)) < 1.2) { const q = abs(b), k = max(ink(seg(q, y, .028, 1.2, .085, 1.275), .008 * step(1.29, 1.2, y) + .0008, .001), ink(seg(q, y, .085, 1.275, .075, 1.315), .004, .001), ink(seg(q, y, .018, 1.13, .052, 1.155), .0075, .001), ink(seg(q, y, .01, 1.045, .052, 1.07), .005, .001), ink(seg(q, y, .052, 1.07, .058, 1.1), .004, .001)); lay(px, [.96, .52, .13], .97 * k); if (k > .5) px.r = .6; glow(px, amber, ink(seg(q, y, .026, 1.137, .044, 1.15), .0025, .001)); }
      if (abs(y - 1.0) < .013) { px.c = [.64, .6, .56]; px.r = .6; team(px, 1); }
    });
    c.skirt((a, y, px) => cloth(px, indigo, a * .2, y));
    c.arms((x, a, px, s) => {
      cloth(px, indigo, x, a * .08, { rough: .55, cloud: .16, seed: 33, crease: 1.9 }); px.r = clamp(px.r, .44, .7); if (x < .15) lay(px, black, .85); seam(px, abs(abs(a) - 1.7) * .08, .0016);
      const st = abs(a * .08); if (x > .36 && x < .6) { lay(px, [.9, .86, .8], .9 * ink(abs(st - .013), .0022, .0008)); } if (abs(x - .4) < .012) { px.c = [.64, .6, .56]; team(px, 1); }
      if (s < 0) { const d = stamp(x, a * .08, .5, .055, .03, "09", .1); lay(px, [.96, .52, .13], .95 * d); } else lay(px, [.9, .86, .8], .95 * stamp(x, a * .08, .5, .055, .022, "RONIN", .1)); if (x > .6) { const k = sin(a * 24); px.c = [.07, .075, .15].map(q => q * (1 + .4 * k)); px.h = 2 * k; if (abs(x - .63) < .006) lay(px, amber.map(q => q * .92), .95); }
    });
    c.legs((a, y, px) => { const x = a * .085; cloth(px, black, x, y, { rough: .72, seed: 35, crease: 1.6 }); seam(px, abs(a - 1.5) * .085, .0018); seam(px, abs(a + 1.3) * .085, .0018); lay(px, [.96, .52, .13], .9 * ink(abs(a - 1.62) * .085, .0026, .0008) * step(.58, .6, y)); if (abs(y - .61) < .01) { px.c = [.64, .6, .56]; team(px, 1); } });
    c.tile(BODY, 0, (u, v, px) => pouch(px, u, v, [.1, .103, .13], amber, 6));
    c.tile(BODY, 1, (u, v, px) => { hard(px, [.105, .108, .122], u * .2, v * .06, { rough: .42 }); carbon(px, u * .2, v * .06, .006, .22); panel(px, box(u, v, .5, .5, .47, .42, .05), { groove: .02 }); glow(px, amber, ink(abs(v - .84), .035, .015) * step(.46, .44, abs(u - .5))); for (let j = 0; j < 7; j++) { const x = .14 + j * .12; lay(px, [.75, .16, .06], .95 * ink(seg(u, v, x - .02, .2, x + .02, .42), .013, .005)); lay(px, [.75, .16, .06], .95 * ink(seg(u, v, x + .02, .2, x - .02, .42), .013, .005)); } });
    c.tile(BODY, 2, (u, v, px) => { hard(px, [.11, .113, .128], u * .13, v * .13, { rough: .42 }); carbon(px, u * .13, v * .13, .006, .22); panel(px, box(u, v, .5, .5, .45, .46, .12), { groove: .013 }); panel(px, box(u, v, .5, .5, .22, .34, .1), { groove: .01 }); glow(px, amber, ink(seg(u, v, .5, .3, .5, .7), .016, .008)); for (const x of [.16, .84]) for (const y of [.2, .8]) bolt(px, u, v, x, y, .035); });
    c.tile(BODY, 3, (u, v, px) => { hard(px, [.5, .36, .17], u * .05, v * .05, { rough: .33 }); panel(px, box(u, v, .5, .5, .44, .42, .1), { groove: .025 }); glow(px, amber, ink(abs(hypot(u - .5, v - .5) - .19), .05, .02)); });
    body.fill([.5, .78, .75, .88], (u, v, px) => { hard(px, [.10, .035, .04], u * .5, v * .06, { rough: .31, wear: .12 }); if ((v > .28 && v < .31) || (v > .69 && v < .72)) glow(px, amber, 1); const l = u % .33; if (l < .02) { px.c = [.5, .36, .17]; px.r = .35; } });
    c.tile(BODY, 6, (u, v, px) => { const d = min(abs((u * 2 + v * 5) % 1 - .5), abs((u * 2 - v * 5 + 9) % 1 - .5)); px.c = [.12, .11, .13]; px.r = .74; px.h = 0; if (d < .16) { px.c = [.62, .57, .5]; px.h = 1; } });
    c.tile(BODY, 7, (u, v, px) => { webbing(px, u, v * 8, [.075, .078, .095]); lay(px, amber.map(q => q * .8), .9 * ink(abs(u - .5), .05, .02)); });
    palette(body, [[0xff8a1e, 0], [0x16171c, .74], [0x0d0d11, .84], [0x3b3d46, .36], [0xff8a1e, 0], [0x17181f, .78], [0x101119, .5, HAIR], [0x1c1e3c, .78], [0xe6d9bf, .42], [0x8a6430, .33], [0x191a22, .66], [0x23253f, .62]]);
  },
  10(c, head, body) {
    const mag = rgb(0xff2fae), pale = [1, .72, .93], white = [.63, .65, .68], suit = [.085, .09, .102], grey = [.44, .46, .49];
    const shell = (px, x, y, s) => hard(px, white, x, y, { rough: .4, wear: .018, seed: s });
    c.shell((a, y, px) => {
      const x = a * .117, b = abs(back(a)) * .117, q = abs(x); shell(px, x, y, 3); px.r = max(.4, px.r);
      for (const d of [abs(y - 1.618 - .02 * step(.6, 1.5, abs(a))), abs(q - .105 - .12 * (1.8 - y))]) seam(px, d, .0013, 1.8); seam(px, abs(y - 1.753), .0012, 1.4); if (b < .055) seam(px, abs(b - .05), .0014, 1.6);
      if (y > 1.724 && y < 1.75 && abs(a) < 1.6) { lay(px, [.15, .155, .17], .95); if ((a * 9 % 1 + 1) % 1 < .1) shade(px, .5); }
      lay(px, [.12, .125, .14], step(1.55, 1.546, y)); lay(px, [.1, .105, .12], .9 * stamp(x, -y, .088, -1.783, .0125, "NX-10", .1)); if (q > .012 && q < .03 && y > 1.75) { px.c = [.5, .52, .55]; team(px, 1); }
      glow(px, mag, ink(abs(b - .02), .0015, .0009) * step(1.6, 1.62, y) * step(1.8, 1.79, y)); if (b < .013 && y < 1.7 && y > 1.6) { shade(px, .3); glow(px, mag, .95 * ((y * 130 % 1) < .4 ? 1 : 0) * step(.009, .007, b)); }
      if (y > 1.562 && y < 1.62 && q > .072 && q < .2) { seam(px, abs(q - .078), .001); for (let j = 0; j < 3; j++) { const d = seg(q, y, .12 + j * .012, 1.578, .13 + j * .012, 1.604); if (d < .003) { px.c = [.06, .062, .07]; px.h = -2; } } }
    });
    c.front(0, 0, 1, .5, (u, v, px) => { glass(px, [.085, .06, .10], u, v); const x = u - .5, d = abs(v - .5 - .1 * abs(x) * 2 * abs(x)), w = .125 * step(.485, .3, abs(x)) + .025; // One luminous bar across smoked glass.
      const e = box(u, v * .32, .5, .16, .492, .15, .03); if (e > -.006) { px.c = [.12, .125, .14]; px.r = .45; px.a = CLOTH; } const bar = ink(d, w, .022) * step(.475, .468, abs(x)); glow(px, mix3(mag, pale, step(.75, .15, d / w)), bar); if (bar > .4 && (u * 46 % 1) < .13) lay(px, [.42, .02, .26], .8); glow(px, mag, .85 * step(.3, .31, abs(x)) * step(.42, .41, abs(x)) * ((u * 70 % 1) < .4 ? 1 : 0) * ink(abs(v - .82), .03, .012)); });
    c.front(0, .5, 1, 1, (u, v, px) => { const x = (u - .5) * .12, y = v * .07; shell(px, x, y, 5); panel(px, box(x, y, 0, .035, .054, .031, .014), { groove: .0016, edge: .2 }); const q = abs(u - .5); for (let j = 0; j < 4; j++) { const d = seg(q, v, .06 + j * .075, .36, .09 + j * .06, .74); if (d < .02) { px.c = [.05, .052, .06]; px.h = -3; px.r = .6; } } glow(px, mag, ink(seg(q, v, 0, .86, .13, .86), .02, .01)); });
    c.tile(HEAD, 1, (u, v, px) => { const r = hypot(u - .5, v - .5), a = Math.atan2(v - .5, u - .5); hard(px, r > .33 ? white : suit, u * .06, v * .06, { rough: .4 }); for (const e of [.46, .34, .18]) seam(px, abs(r - e), .012, 2); glow(px, mag, ink(abs(r - .26), .028, .012) * (abs(a) > .5 ? 1 : 0)); if (r < .15) { px.c = [.3, .31, .33]; px.r = .35; } });
    c.collar((a, t, px) => { hard(px, suit, a * .1, t * .1); px.h = 2 * sin(t * 60); });
    c.torso((a, y, px) => {
      const x = a * .16, q = abs(x), b = abs(back(a)) * .16, front = abs(a) < PI / 2; hard(px, suit, x, y, { rough: .5 }); carbon(px, x, y, .0075, .3); px.a = CLOTH;
      const p = (cx, cy, w, h, c, col) => { const d = box(front ? q : b, y, cx, cy, w, h, c); if (d < .003) { if (d < 0 && col) shell(px, x, y, 7); panel(px, d, { groove: .0016, edge: .3 }); } };
      if (front) { p(.078, 1.343, .072, .082, .028, 1); for (let j = 0; j < 3; j++) p(.039 + .002 * j, 1.083 + j * .064, .034, .0285, .012); p(.155, 1.122, .054, .092, .026, 0); lay(px, [.1, .105, .12], .9 * stamp(x, -y, -.098, -1.398, .012, "GHOST", .09)); glow(px, mag, ink(seg(q, y, .05, 1.285, .118, 1.285), .0018, .001) + ink(seg(q, y, .118, 1.285, .133, 1.3), .0018, .001)); glow(px, mag, .95 * ink(abs(q - .0035 - .001), .0014, .0008) * step(1.02, 1.03, y) * step(1.25, 1.24, y)); if (q > .1 && q < .118 && y > 1.36 && y < 1.4) { px.c = [.5, .52, .55]; team(px, 1); } }
      else { p(.085, 1.31, .062, .108, .03, 1); glow(px, mag, ink(seg(b, y, .045, 1.24, .125, 1.215), .0018, .001)); if (y > 1.33 && y < 1.36 && b > .05 && b < .12) { px.c = [.5, .52, .55]; team(px, 1); } }
      glow(px, mag, .9 * ink(abs(abs(a) - 1.5) * .16, .0014, .0008) * step(1.02, 1.04, y) * step(1.38, 1.36, y));
    });
    c.skirt((a, y, px) => hard(px, suit, a * .2, y));
    c.arms((x, a, px) => {
      const z = a * .075, q = abs(z); hard(px, suit, x, z, { rough: .5 }); carbon(px, x, z, .0075, .3); const p = (cx, w, h, c, col) => { const d = box(x, q, cx, 0, w, h, c); if (d < .003) { if (d < 0 && col) shell(px, x, z, 9); panel(px, d, { groove: .0016, edge: .3 }); } };
      p(.21, .08, .1, .04, 1); p(.328, .028, .075, .02, 0); p(.537, .088, .082, .03, 1); glow(px, mag, ink(abs(x - .24 + .3 * q), .0019, .001) * step(.075, .07, q) + ink(seg(x, q, .48, .035, .585, .035), .0016, .001)); if (abs(x - .185) < .012 && q < .06) { px.c = [.5, .52, .55]; team(px, 1); } glow(px, mag, ink(abs(x - .644), .003, .0015));
    });
    c.legs((a, y, px) => {
      const x = a * .08, q = abs(x); hard(px, suit, x, y, { rough: .5 }); carbon(px, x, y, .0075, .3); const p = (cy, w, h, c, col) => { const d = box(x, y, .003, cy, w, h, c); if (d < .003) { if (d < 0 && col) shell(px, x, y, 11); panel(px, d, { groove: .0016, edge: .3 }); } };
      p(.71, .083, .108, .035, 0); p(.52, .063, .053, .03, 1); p(.315, .083, .113, .035, 1); glow(px, mag, ink(seg(x, y, .07, .64, .07, .78), .0018, .001) + ink(seg(q, y, .0, .3, .035, .335), .0018, .001) + ink(abs(y - .59), .0022, .0012)); if (abs(y - .4) < .01 && q < .07) { px.c = [.5, .52, .55]; team(px, 1); } glow(px, mag, .8 * ink(abs(abs(a) - 2.4) * .08, .0013, .0008) * step(.2, .24, y));
    });
    c.tile(BODY, 2, (u, v, px) => { hard(px, white, u * .04, v * .05, { rough: .42 }); panel(px, box(u, v, .5, .5, .44, .43, .14), { groove: .03 }); if (box(u, v, .5, .5, .2, .26, .08) < 0) glow(px, mag, 1); });
    c.tile(BODY, 3, (u, v, px) => { hard(px, suit, u * .06, v * .06, { rough: .4 }); const r = hypot(u - .5, v - .5); panel(px, r - .44, { groove: .03 }); glow(px, mix3(mag, pale, step(.18, .02, r)), ink(abs(r - .3), .035, .02) + ink(r, .15, .03)); });
    palette(body, [[0xff2fae, 0], [0x15161a, .7], [0x0e0f12, .82], [0x8f959d, .42], [0xff2fae, 0], [0x2a2d33, .55], [0x17181c, .7], [0x17181c, .7], [0xd5d9de, .45], [0x7a808a, .34], [0x9ea3aa, .5], [0x1b1d22, .56]]);
  },
  11(c, head, body) {
    const orange = rgb(0xff6a10), hot = [1, .72, .3], black = [.096, .098, .104], yellow = [.93, .67, .07], paintW = [.84, .85, .82];
    const metal = (px, x, y, s, r = .5) => { hard(px, black, x, y, { rough: r, wear: .1, seed: s }); scratch(px, x, y, s, .28); };
    const warn = (px, x, y, k, s = 26) => { if (k <= 0) return; const h = hazard(x, y, s); lay(px, h > .5 ? yellow : [.05, .05, .054], k * (.93 - .5 * step(.3, .55, fbm(x * 60, y * 60, 5)))); if (k > .5) px.r = .56; };
    c.shell((a, y, px) => {
      const x = a * .128; metal(px, x, y, 3, .54); seam(px, abs(y - 1.63), .0015, 1.8); seam(px, abs(abs(x) - .165), .0015, 1.6); if (y > 1.764 && y < 1.792 && abs(a) < 1.36) warn(px, x, y, 1); if (abs(x) < .022 && y > 1.795) { px.c = [.6, .6, .6]; team(px, 1); }
      if (abs(a) > 1.28 && abs(a) < 2.2 && y < 1.626 && y > 1.55) for (let j = 0; j < 5; j++) { const d = seg(abs(a), y, 1.42 + j * .13, 1.572, 1.42 + j * .13, 1.606); if (d < .004) { px.c = [.03, .03, .034]; px.h = -2.5; } }
    });
    // Smoked glass scored with tags. Orange holograms float along the brow and jaw.
    c.front(0, 0, 1, 1, (u, v, px) => {
      const x = (u - .5) * .3, y = (.5 - v) * .22, q = abs(x), e = box(x, y, 0, 0, .148, .108, .024); glass(px, [.075, .078, .088], u, v); px.r = .34;
      if (e > -.007) { metal(px, x, y, 8, .5); px.a = CLOTH; panel(px, e + .007, { groove: .001 }); return; }
      const w = .0009 + .0007 * noise(x * 40, y * 40, 2), tag = (...p) => { let d = 9; for (let i = 2; i < p.length; i += 2) d = min(d, seg(x, y, p[i - 2], p[i - 1], p[i], p[i + 1])); return ink(d, w, .0004); };
      const etched = clamp(tag(-.128, -.02, -.112, .02, -.103, -.012, -.09, .024, -.084, -.02) + tag(-.074, .018, -.074, -.018, -.056, -.018, -.052, .004, -.074, .004) + tag(.052, .026, .088, -.022) + tag(.088, .026, .052, -.022) + ink(abs(hypot(x - .07, y - .002) - .03), w, .0004) + tag(.104, .022, .13, .022, .106, -.016, .134, -.016) + tag(-.13, -.04, -.05, -.034, -.07, -.043) + tag(.03, -.043, .13, -.036, .115, -.028) + .95 * stamp(x, -y, -.092, .056, .021, "NO GODS", .07) + .95 * stamp(x, -y, .094, .062, .017, "BLK-00", .08) + tag(-.036, -.066, -.022, -.05, -.012, -.07, .0, -.052, .012, -.071, .024, -.054, .036, -.068));
      lay(px, [.6, .62, .62], .72 * etched); if (etched > .3) { px.r = .72; px.a = CLOTH; }
      const seg0 = (d, l, h, n) => ink(abs(d), h, .0007) * step(l, l - .002, q) * (abs(x * n % 1) < .82 ? 1 : 0), scan = .78 + .22 * sin(y * 2600);
      glow(px, mix3(orange, hot, ink(abs(y - .052), .0016, .001)), scan * seg0(y - .052, .118, .0048, 22)); glow(px, orange, .95 * seg0(y - .0385, .085, .0014, 60)); glow(px, mix3(orange, hot, .2), scan * step(.0275, .0268, q) * step(.007, .0078, q) * ink(abs(y - .012 - .35 * (q - .016)), .0044, .0009)); glow(px, orange, .95 * ink(abs(y + .083 - .1 * q), .0022, .0008) * step(.075, .073, q) * (abs(x * 90 % 1) < .6 ? 1 : 0));
      if (q > .1) glow(px, orange, .9 * ink(abs(q - .137), .0014, .0007) * step(-.06, -.055, y) * step(.07, .065, y));
    });
    c.tile(HEAD, 0, (u, v, px) => { metal(px, u * .08, v * .1, 6); const q = box(u, v, .5, .5, .44, .44, .12); panel(px, q, { groove: .016 }); if (v < .22) warn(px, u * .08, v * .1, 1, 40); });
    c.tile(HEAD, 1, (u, v, px) => { metal(px, u * .05, v * .05, 7); const r = hypot(u - .5, v - .5); panel(px, r - .42, { groove: .02 }); glow(px, orange, ink(abs(r - .27), .035, .015)); });
    c.collar((a, t, px) => { cloth(px, [.115, .118, .122], a * .13, t * .1, { rough: .78 }); for (const k of [.2, .5, .8]) seam(px, abs(t - k), .025, 3); seam(px, abs((a * 2.2 % 1 + 1) % 1 - .5) * .5, .012, 1.4); });
    c.torso((a, y, px) => {
      const f = abs(a) < PI / 2, x = a * .17, z = f ? x : back(a) * .17, q = abs(z); cloth(px, [.13, .134, .14], x, y, { rough: .78, seed: 41, crease: 1.2 }); const d = box(q, y, 0, 1.245, .172, .193, .04);
      if (d < .002) { metal(px, x, y, 42, .52); panel(px, d, { groove: .002 }); seam(px, abs(y - 1.235), .0018, 2); if (y < 1.235) for (let j = 0; j < 4; j++) if (abs(y - 1.075 - j * .038) < .009) { webbing(px, (x * 9 % 1 + 1) % 1, (y - 1.066 - j * .038) / .018, [.11, .113, .118], true); } }
      if (f) { const g = box(q, y, 0, 1.325, .105, .08, .03); if (g < .002) { metal(px, x, y, 44, .47); panel(px, g, { groove: .002, edge: .7 }); warn(px, x, y, step(1.271, 1.269, y) * step(-.004, -.006, g)); lay(px, paintW, .92 * stamp(x, -y, 0, -1.33, .043, "RIOT", .11) * step(-.4, -.05, noise(x * 70, y * 70, 6))); lay(px, [.95, .4, .07], .9 * stamp(x, -y, 0, -1.382, .013, "CYBER ENFORCER", .1)); glow(px, orange, ink(seg(q, y, .0, 1.289, .085, 1.289), .0022, .001)); for (const cx of [.09]) bolt(px, q, y, cx, 1.392, .006); } }
      else if (d < 0) { warn(px, x, y, step(1.095, 1.093, y)); }
      if (abs(a) > 1.08 && abs(a) < 2.05 && y < 1.25 && y > 1.04) { metal(px, x, y, 45); seam(px, abs(y - 1.15), .0016); glow(px, orange, ink(abs(y - 1.222), .002, .001)); }
      if (f && q > .115 && q < .15 && y > 1.29 && y < 1.4) { px.c = [.6, .6, .6]; team(px, 1); }
    });
    c.skirt((a, y, px) => cloth(px, [.13, .134, .14], a * .2, y));
    c.arms((x, a, px, s) => {
      const z = a * .085, q = abs(z); cloth(px, [.13, .134, .14], x, z, { rough: .78, seed: 47, crease: 1.5 }); const p = (cx, w, h, k) => { const d = box(x, q, cx, 0, w, h, k); if (d < .002) { metal(px, x, z, 48); panel(px, d, { groove: .002, edge: .6 }); } return d; };
      const g = p(.1875, .0625, .126, .03); if (g < -.004) { warn(px, x, z, step(.226, .228, x)); lay(px, paintW, .92 * stamp(z, x * (1), 0, .178, .044, "11", .12) * step(-.4, -.05, noise(x * 70, z * 70, 7))); } p(.29, .045, .11, .02); if (abs(x - .305) < .009) { px.c = [.6, .6, .6]; team(px, 1); }
      p(.435, .04, .084, .025); const h = p(.56, .07, .106, .02); if (h < -.004) { warn(px, x, z, step(.605, .607, x)); glow(px, orange, ink(seg(x, q, .505, .03, .59, .03), .0021, .001)); if (s > 0) lay(px, paintW, .85 * stamp(z, x, 0, .55, .022, "KEEP BACK", .1)); }
    });
    c.legs((a, y, px) => {
      const x = a * .088, q = abs(x); cloth(px, [.13, .134, .14], x, y, { rough: .78, seed: 51, crease: 1.6 }); const p = (cx, cy, w, h, k) => { const d = box(x, y, cx, cy, w, h, k); if (d < .002) { metal(px, x, y, 52); panel(px, d, { groove: .002, edge: .6 }); } return d; };
      const t = p(.026, .73, .092, .108, .025); if (t < -.004) { warn(px, x, y, step(.655, .653, y)); for (const q of [.034, .052]) lay(px, paintW, .9 * ink(seg(x, y, q, .762, q, .79), .0034, .001)); } p(0, .5225, .079, .066, .025); if (abs(y - .5225) < .012 && q < .03) glow(px, orange, ink(abs(y - .5225), .003, .001)); const h = p(0, .31, .1, .118, .025); if (h < -.004) { warn(px, x, y, step(.395, .397, y)); seam(px, abs(q - .05), .0016); if (abs(y - .25) < .011) { px.c = [.6, .6, .6]; team(px, 1); } }
    });
    c.tile(BODY, 0, (u, v, px) => pouch(px, u, v, [.12, .124, .13], orange, 8)); c.tile(BODY, 1, (u, v, px) => { pouch(px, u, v, [.12, .124, .13], null, 9); warn(px, u * .1, v * .1, step(.8, .81, v) * step(.92, .91, v), 40); });
    c.tile(BODY, 2, (u, v, px) => { metal(px, u * .2, v * .2, 12); panel(px, box(u, v, .5, .5, .45, .45, .1), { groove: .008 }); for (let j = 0; j < 6; j++) if (abs(v - .2 - j * .055) < .014 && abs(u - .5) < .28) { px.c = [.03, .03, .035]; px.h = -3; if (j % 2) glow(px, orange, step(.012, .006, abs(v - .2 - j * .055))); } warn(px, u * .2, v * .2, step(.8, .805, v) * step(.45, .44, abs(u - .5))); lay(px, paintW, .9 * stamp(u, v, .5, .66, .11, "11", .12)); });
    c.tile(BODY, 3, (u, v, px) => { metal(px, u * .1, v * .1, 13); panel(px, box(u, v, .5, .5, .43, .43, .14), { groove: .014 }); warn(px, u * .1, v * .1, step(.3, .29, v) * step(.4, .39, abs(u - .5)), 36); });
    palette(body, [[0xff6a10, 0], [0x17181a, .76], [0x0f1011, .85], [0x3f4246, .37], [0xff6a10, 0], [0x1d1f21, .8], [0x17181a, .7], [0x1a1b1d, .82], [0xeea80f, .55], [0x63666b, .34], [0x1c1d20, .6], [0x26282b, .7]]);
  },
  12(c, head, body) {
    const amber = rgb(0xff8c10), hot = [1, .74, .28], olive = [.3, .315, .19], dark = [.2, .212, .135], drab = [.24, .235, .165], webb = [.17, .178, .115];
    const plateC = (px, x, y, s) => { hard(px, olive, x, y, { rough: .56, wear: .09, seed: s }); scratch(px, x, y, s, .2); };
    c.shell((a, y, px) => { if (y < 1.55 || (y > 1.664 && y < 1.712 && abs(a) < .85)) { px.c = [.8, .795, .77]; px.r = .82; px.a = CLOTH; return; } // under the cowl and behind the goggles
      const u = a / TAU + .5, v = (1.84 - y) / .36; keffiyeh(px, u, v * .4 + .008 * sin(a * 2), { net: 28, border: 9, seed: 2, aspect: 1 }); const f = .5 + .5 * sin(v * 30 + 2.2 * sin(a + .6)); shade(px, .82 + .18 * f); px.h += f * 1.6;
      // Bold bars run along the band over the brow and the one over the nose.
      for (const [y0, y1, k] of [[1.722, 1.768, .012], [1.592, 1.655, -.01]]) { const t = (y - y0 - k * sin(a) - .008 * cos(2 * a)) / (y1 - y0); if (t > 0 && t < 1) { keffiyeh(px, u * 3, .66 + (1 - t) * .22, { net: 12, border: .8, seed: 4, aspect: 1.1 }); shade(px, .9 + .1 * sin(t * PI)); } } });
    c.collar((a, t, px) => { const u = a / TAU + .5; keffiyeh(px, u, .16 + t * .2, { net: 26, border: 9, seed: 6, aspect: 1.1 }); const f = .5 + .5 * sin(t * 26 + 2 * a); shade(px, .8 + .2 * f); px.h += f * 2; });
    body.fill([.5, .68, .75, .88], (u, v, px) => { // The free corner: net in the middle, bars and olive leaves down both edges.
      const e = min(u, 1 - u), edge = keffiyeh(px, u, v, { net: 21, border: 9, seed: 8 }); if (e < .16) { const w = 1 - e; keffiyeh(px, v * 1.05, .02 + w * .98, { net: 21, border: .9, seed: 9 }); } const f = .5 + .5 * sin(u * 38 + 4 * v); shade(px, .86 + .14 * f); px.h += f * 1.6; });
    c.front(0, 0, 1, .5, (u, v, px) => { hard(px, [.1, .1, .092], u * .22, v * .09, { rough: .5 }); const x = (u - .5) * .22, y = (.5 - v) * .09; panel(px, box(x, y, 0, 0, .104, .038, .014), { groove: .0015 }); for (const s of [-1, 1]) { const r = hypot(x - s * .041, y); if (r < .036) { px.c = [.05, .045, .04]; } glow(px, amber, .9 * ink(abs(r - .0375), .0015, .0007)); } for (const q of [-.094, .094]) bolt(px, x, y, q, -.026, .004); glow(px, amber, ink(seg(x, y, -.012, .027, .012, .027), .0018, .0008)); });
    c.front(0, .5, 1, 1, (u, v, px) => hard(px, [.1, .1, .092], u, v));
    c.tile(HEAD, 0, (u, v, px) => { const r = hypot(u - .5, v - .5), a = Math.atan2(v - .5, u - .5); px.c = mix3(amber, hot, step(.34, .05, r)); px.r = 0; px.h = 0; if (abs(r - .36) < .022 || abs(r - .2) < .012 || (r > .2 && r < .36 && abs(((a / TAU * 12) % 1 + 1) % 1 - .5) < .07)) lay(px, [.42, .16, .01], .85); if (r > .46) { px.c = [.08, .07, .05]; px.r = .4; } });
    c.torso((a, y, px) => {
      const f = abs(a) < PI / 2, x = a * .165, z = f ? x : back(a) * .165, q = abs(z); cloth(px, dark, x, y, { rough: .8, cloud: .2, seed: 61, crease: 1.5 }); const d = box(q, y, 0, 1.23, .14, .178, .035);
      if (d < .002) { cloth(px, olive, x, y, { rough: .76, cloud: .14, seed: 62, crease: .2 }); panel(px, d, { groove: .002, edge: .3 }); for (let j = 0; j < 9; j++) { const t = (y - 1.072 - j * .036) / .02; if (t > 0 && t < 1 && q < .128) { webbing(px, (x * 13 % 1 + 1) % 1, t, webb, true); if (abs((x * 26 % 1 + 1) % 1 - .5) < .05) shade(px, .6); } } }
      if (f && box(x, y, .072, 1.345, .038, .017, .004) < 0) { px.c = [.1, .105, .08]; px.h = 1.5; px.r = .7; lay(px, [.9, .89, .82], .95 * stamp(x, -y, .072, -1.345, .015, "TQ-12", .1)); }
      if (!f && box(z, y, 0, 1.3, .062, .025, .006) < 0) { px.c = [.62, .63, .55]; px.h = 1.5; px.r = .62; team(px, 1); }
      if (abs(a) > .94 && abs(a) < 1.9 && y > 1.05 && y < 1.2) { plateC(px, x, y, 63); seam(px, abs(y - 1.125), .0016); glow(px, amber, ink(abs(y - 1.183), .0018, .0009)); }
    });
    c.skirt((a, y, px) => cloth(px, dark, a * .2, y));
    c.arms((x, a, px, s) => {
      const z = a * .08, q = abs(z); cloth(px, dark, x, z, { rough: .8, cloud: .12, seed: 65, crease: 1.4 }); seam(px, abs(abs(a) - 1.8) * .08, .0016); const p = (cx, w, h, k) => { const d = box(x, q, cx, 0, w, h, k); if (d < .002) { plateC(px, x, z, 66); panel(px, d, { groove: .002, edge: .55 }); } return d; };
      const g = p(.2125, .0625, .098, .03); if (g < -.004) { glow(px, amber, ink(seg(x, q, .245, 0, .245, .06), .0019, .0009)); lay(px, [.88, .87, .8], .9 * stamp(z, x, 0, .2, .026, s > 0 ? "12" : "TQ", .11)); } if (abs(x - .325) < .014) { px.c = [.62, .63, .55]; px.r = .7; team(px, 1); } p(.4425, .0425, .068, .028); if (x > .6) webbing(px, a * 3, (x - .6) / .06, webb, true);
    });
    c.legs((a, y, px) => { const x = a * .085; cloth(px, drab, x, y, { rough: .8, cloud: .12, seed: 67, crease: 1.4 }); seam(px, abs(a - 1.5) * .085, .0018); seam(px, abs(a + 1.4) * .085, .0018); const d = box(x, y, 0, .5175, .072, .0625, .028); if (d < .002) { plateC(px, x, y, 68); panel(px, d, { groove: .002, edge: .55 }); glow(px, amber, ink(seg(abs(x), y, .0, .497, .026, .512), .0019, .0009)); } if (abs(y - .6) < .011) { px.c = [.62, .63, .55]; team(px, 1); } });
    c.tile(BODY, 2, (u, v, px) => { cloth(px, olive, u * .09, v * .12, { rough: .76, seed: 5, crease: .2 }); panel(px, box(u, v, .5, .52, .44, .44, .05), { groove: .014, edge: .3 }); if (v < .3) { hard(px, [.13, .13, .125], u * .05, v * .05, { rough: .4 }); if ((u * 9 % 1) < .16) shade(px, .5); } seam(px, abs(v - .31), .014, 2); if (abs(u - .5) < .11 && v < .62) webbing(px, (u - .39) / .22, v * 2, webb); });
    c.tile(BODY, 3, (u, v, px) => pouch(px, u, v, olive.map(q => q * .92), null, 7)); c.tile(BODY, 6, (u, v, px) => { hard(px, [.15, .15, .14], u * .05, v * .05, { rough: .4 }); panel(px, box(u, v, .5, .5, .42, .4, .1), { groove: .025 }); if (box(u, v, .5, .5, .2, .07, .02) < 0) glow(px, amber, 1); });
    c.tile(BODY, 7, (u, v, px) => { hard(px, [.12, .12, .11], u * .08, v * .08, { rough: .44 }); panel(px, box(u, v, .5, .5, .45, .45, .08), { groove: .014 }); if (box(u, v, .5, .5, .35, .33, .04) < 0) { glass(px, [.1, .075, .03], u, v); const r = hypot(u - .5, v - .5); glow(px, amber, ink(abs(r - .22), .014, .008) + ink(abs(r - .1), .012, .007) + ink(seg(u, v, .5, .5, .66, .34), .012, .007)); } });
    palette(body, [[0xff8c10, 0], [0x1d1e18, .76], [0x12120f, .86], [0x3a3a35, .4], [0xff8c10, 0], [0x33361f, .82], [0x2b2d1d, .8], [0xb9b7ad, .84], [0xeceade, .8], [0x5f6156, .36], [0x3b3524, .74], [0x4a432e, .76]]);
  },
  13(c, head, body) {
    const ice = rgb(0x7fe9ff), hot = [.9, 1, 1], white = [.65, .68, .71], cobalt = [.10, .27, .66], grey = [.33, .37, .43], navy = [.075, .1, .175];
    const quilted = (px, x, y, col, s) => { cloth(px, col, x, y, { rough: .66, cloud: .05, seed: s, crease: .9 }); };
    const plateC = (px, x, y, s, col = white) => { hard(px, col, x, y, { rough: .47, wear: .045, seed: s }); };
    c.shell((a, y, px) => { const x = a * .135, b = abs(x); quilted(px, x, y, white, 3); // The hood chart has its middle at the back.
      if (b < .036) { lay(px, cobalt, 1); glow(px, ice, ink(abs(b - .03), .0014, .0008) * step(1.52, 1.54, y)); if (b < .02 && y > 1.6 && y < 1.7) { px.c = [.55, .58, .62]; team(px, 1); } } for (const d of [abs(b - .037), abs(abs(a) - 1.2) * .135]) seam(px, d, .0016, 1.8); if (y < 1.55) { lay(px, cobalt, step(1.55, 1.545, y)); seam(px, abs(y - 1.548), .0016); } });
    c.collar((a, t, px) => { const k = sin(a * 40 + 6 * t); px.c = cobalt.map(q => q * (1.05 + .22 * k)); px.h = 1.6 * k; px.r = .74; px.a = CLOTH; });
    c.front(0, 0, 1, .5, (u, v, px) => { hard(px, white, u * .25, v * .09, { rough: .42, wear: .02 }); const x = u - .5, e = box(u, v * .34, .5, .17, .487, .155, .045); panel(px, e, { groove: .003, edge: .2 }); const g = box(u, v * .34, .5, .175, .445, .105, .05); if (g < 0) { glass(px, [.07, .13, .18], u, v); const d = abs(v - .5 + .08 * cos(x * 6)), strip = ink(d, .13, .02) * step(.42, .41, abs(x)); glow(px, mix3(ice, hot, step(.1, .02, d)), strip); if (strip > .4 && (abs((u * 30 % 1) - .5) < .055)) lay(px, [.1, .42, .56], .7); glow(px, ice, .8 * ink(abs(v - .74), .012, .006) * step(.25, .24, abs(x)) * ((u * 60 % 1) < .6 ? 1 : 0)); } else if (g < .012) { px.c = cobalt; } lay(px, cobalt, .95 * stamp(u, v * .34, .5, .034, .02, "VK-13", .1)); });
    c.front(.2, .75, .8, 1, (u, v, px) => { const x = (u - .5) * .13, y = v * .075; hard(px, white, x, y, { rough: .45, wear: .02 }); panel(px, box(x, y, 0, .0375, .058, .034, .016), { groove: .0016, edge: .3 }); const q = abs(x); if (q < .026) { px.c = cobalt; seam(px, abs(q - .026), .0011); for (let j = 0; j < 4; j++) if (abs(y - .02 - j * .0115) < .0028) { px.c = [.03, .04, .07]; px.h = -2.5; } } glow(px, ice, ink(seg(q, y, .036, .06, .05, .046), .0015, .0007)); });
    c.tile(HEAD, 0, (u, v, px) => { hard(px, grey, u * .04, v * .04, { rough: .42 }); const r = hypot(u - .5, v - .5); panel(px, r - .4, { groove: .03 }); if (r < .3 && ((u * 8) % 1) < .35) { px.c = [.05, .07, .1]; } });
    c.torso((a, y, px) => {
      const f = abs(a) < PI / 2, x = a * .175, z = f ? x : back(a) * .175, q = abs(z); quilted(px, x, y, white, 71); const yoke = y - 1.385 - .03 * cos(2 * a);
      if (yoke > 0) lay(px, cobalt, 1); seam(px, abs(yoke), .002, 2); if (abs(a) > 1.2 && abs(a) < 1.95 && yoke < 0) lay(px, cobalt, 1); seam(px, abs(abs(a) - 1.2) * .175, .0018, 1.8); seam(px, abs(abs(a) - 1.95) * .175, .0018, 1.8);
      if (abs(x) < .008) { px.c = (y * 200 % 1) < .55 ? [.6, .66, .72] : navy; px.r = .4; } seam(px, abs(abs(x) - .014), .0011);
      const d = box(q, y, 0, 1.22, .124, .118, .03); if (f && d < .002) { cloth(px, navy, x, y, { rough: .72, crease: .2 }); panel(px, d, { groove: .002 }); } if (f) { lay(px, [.94, .96, .98], .95 * stamp(x, -y, .062, -1.402, .013, "VALK", .1)); if (box(x, y, -.062, 1.402, .026, .008, .003) < 0) { px.c = [.55, .58, .62]; team(px, 1); } }
      glow(px, ice, ink(abs(yoke + .012), .0015, .0008) * step(.5, .55, abs(a)) * step(1.15, 1.1, abs(a)));
    });
    c.skirt((a, y, px) => { const x = a * .2, h = y - .765 - .018 * cos(a); quilted(px, x, y, white, 73); if (abs(a) > 1.15 && abs(a) < 2.0) lay(px, cobalt, 1); lay(px, cobalt, step(.036, .034, h)); seam(px, abs(h - .035), .0018, 1.8); seam(px, abs(abs(a) - 1.15) * .2, .0018); seam(px, abs(abs(a) - 2.0) * .2, .0018); glow(px, ice, ink(abs(h - .044), .0014, .0008)); seam(px, abs(abs(x) - .012), .0013); });
    c.arms((x, a, px, s) => {
      const z = a * .083, q = abs(z); quilted(px, x, z, white, 75); const puff = abs(((x - .1) / .062 % 1) - .5); px.h += 3 * cos(puff * PI); seam(px, abs(puff - .5) * .062, .0016, 1.6); if (abs(a) > 2.1) lay(px, cobalt, 1); const p = (cx, w, h, k, col) => { const d = box(x, q, cx, 0, w, h, k); if (d < .002) { plateC(px, x, z, 76, col); panel(px, d, { groove: .002, edge: .4 }); } return d; };
      const g = p(.22, .065, .097, .032, cobalt); if (g < -.004) { glow(px, ice, ink(abs(g + .012), .0016, .0008)); lay(px, [.94, .96, .98], .95 * stamp(z, x, 0, .218, .034, "13", .11)); } if (abs(x - .345) < .012) { px.c = [.55, .58, .62]; team(px, 1); } p(.4425, .0425, .074, .025, grey); const h = p(.55, .05, .087, .02, white); if (h < 0 && s > 0) glow(px, ice, .95 * step(.02, .019, q) * ((x * 90 % 1) < .55 ? 1 : 0) * step(.515, .52, x) * step(.585, .58, x)); if (x > .612) { const k = sin(a * 24); px.c = cobalt.map(v => v * (1 + .2 * k)); px.h = 2 * k; px.r = .76; }
    });
    c.legs((a, y, px) => { const x = a * .085; cloth(px, [.26, .3, .37], x, y, { rough: .76, cloud: .1, seed: 77, crease: 1.7 }); if (a > .9 && a < 2.1) lay(px, cobalt, .9); seam(px, abs(a - .9) * .085, .0016); seam(px, abs(a - 2.1) * .085, .0016); const p = (cy, w, h, k, col) => { const d = box(x, y, 0, cy, w, h, k); if (d < .002) { plateC(px, x, y, 78, col); panel(px, d, { groove: .002, edge: .4 }); } return d; }; p(.515, .076, .065, .028, white); if (abs(y - .515) < .02) glow(px, ice, ink(seg(abs(x), y, 0, .507, .026, .52), .002, .0009)); const h = p(.31, .09, .108, .025, white); if (h < 0) { if (abs(x) < .024) lay(px, cobalt, 1); seam(px, abs(abs(x) - .024), .0015); } if (abs(y - .61) < .01) { px.c = [.55, .58, .62]; team(px, 1); } });
    c.tile(BODY, 0, (u, v, px) => { // Thermal core: three lit coils behind a machined frame.
      hard(px, white, u * .13, v * .18, { rough: .44, wear: .02 }); panel(px, box(u, v, .5, .5, .455, .46, .12), { groove: .01, edge: .3 }); const d = box(u, v, .5, .47, .31, .31, .1); if (d < 0) { px.c = [.035, .05, .08]; px.r = .5; px.h = -3; for (let j = 0; j < 4; j++) { const y = .25 + j * .147, l = abs(v - y - .018 * sin(u * 22)); glow(px, mix3(ice, hot, step(.02, 0, l)), ink(l, .034, .016) * step(.275, .265, abs(u - .5))); } } else panel(px, d, { groove: .01 }); lay(px, cobalt, .95 * stamp(u, v, .5, .885, .075, "THERMAL", .11)); for (const x of [.1, .9]) for (const y of [.12, .88]) bolt(px, u, v, x, y, .025); });
    c.tile(BODY, 1, (u, v, px) => { hard(px, cobalt, u * .06, v * .17, { rough: .45 }); panel(px, box(u, v, .5, .5, .43, .46, .1), { groove: .014 }); for (let j = 0; j < 6; j++) glow(px, ice, (j < 4 ? .95 : .25) * step(.028, .02, abs(v - .8 + j * .1)) * step(.24, .22, abs(u - .5))); });
    c.tile(BODY, 2, (u, v, px) => { hard(px, white, u * .25, v * .3, { rough: .46, wear: .03 }); panel(px, box(u, v, .5, .5, .455, .455, .1), { groove: .008, edge: .3 }); if (box(u, v, .5, .5, .13, .4, .05) < 0) { px.c = cobalt; for (let j = 0; j < 7; j++) glow(px, ice, step(.012, .008, abs(v - .2 - j * .075)) * step(.085, .08, abs(u - .5))); } for (const s of [.22, .78]) { panel(px, box(u, v, s, .5, .1, .32, .05), { groove: .007 }); lay(px, cobalt, .95 * stamp(u, v, s, .3, .07, s < .5 ? "EXO" : "13", .11)); } });
    c.tile(BODY, 5, (u, v, px) => pouch(px, u, v, grey, ice, 9)); c.tile(BODY, 6, (u, v, px) => { hard(px, grey, u * .05, v * .05, { rough: .38 }); panel(px, box(u, v, .5, .5, .42, .4, .1), { groove: .025 }); if (box(u, v, .5, .5, .2, .07, .02) < 0) glow(px, ice, 1); });
    palette(body, [[0x7fe9ff, 0], [0x1a2233, .74], [0x141a26, .84], [0x6c7684, .37], [0x7fe9ff, 0], [0x1c2a4a, .78], [0x16203a, .76], [0x24459c, .78], [0xdbe3ea, .5], [0x8e98a5, .34], [0x9aa3ae, .6], [0x35518f, .66]]);
  },
};
const mix3 = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

export function skin(look, size, source = {}) {
  const head = new Sheet(size), body = new Sheet(size);
  paints[look](charts(head, body), head, body, source);
  return { head, body };
}
