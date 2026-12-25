// Everything the puzzles move: bridges, lifts, gates, lamps, mirrors, buds and
// the Stone Guardian. Each builder returns a function that poses it every frame.
import * as THREE from "three";
import { kit } from "./assets.js";
import { stream } from "./batches.js";
import { cascade, decal, dress, lightway } from "./shaders.js";
import { partGeometry, spriteMaterials, table } from "./sprites.js";
import { Batch, piece, random, srgb, terrace, underside } from "./masonry.js";
import { MOON, PEARL, SUN } from "./effects.js";

const { sin, cos, min, max, sqrt, abs, PI } = Math, TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v)), ease = t => t * t * (3 - 2 * t), M = (x = 0, y = 0, z = 0, ry = 0, s = 1) => new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z);
const COLD = { sun: "#ffb14a", tide: "#5df0dc", either: "#ffe0a0", relay: "#ffd9f2" };

/**
 * One lamp out of the kit: a place, a colour and a heat, power 0..1. All lamps
 * are drawn together, so it is not a mesh.
 */
export class Lamp extends THREE.Object3D {
  constructor(name, color, idle = .22, part = name) {
    super();
    const b = new Batch(0);
    b.kit(part, M());
    this.isLamp = true; this.name = name; this.geometry = b.bake(null).children[0].geometry;
    this.color = new THREE.Color(color); this.idle = idle; this.power = 0;
  }
}
/** A relic's lantern is small and far away most of the time: a few plain gold shapes, 380 triangles. */
function relicLantern() {
  const parts = [[new THREE.CylinderGeometry(.26, .31, .12, 9), .06, "#d9962f"], [new THREE.CylinderGeometry(.21, .23, .07, 9), .155, "#ffcc58"], [new THREE.CylinderGeometry(.27, .27, .06, 9), .77, "#ffcc58"],
    [new THREE.CylinderGeometry(.05, .35, .26, 9), .93, "#e8a838"], [new THREE.SphereGeometry(.075, 6, 5), 1.09, "#ffd873"], [new THREE.TorusGeometry(.085, .024, 4, 9), 1.22, "#ffcc58"]];
  for (let i = 0; i < 6; i++) parts.push([new THREE.CylinderGeometry(.021, .021, .6, 4, 1, true).translate(cos(i * TAU / 6) * .235, 0, sin(i * TAU / 6) * .235), .46, "#f2b544"]);
  return parts.map(([geo, y, tint]) => {
    const { position, normal } = geo.translate(0, y, 0).attributes, color = srgb(tint), col = [];
    for (let i = 0; i < position.count; i++) col.push(...color);
    return { pos: position.array, nor: normal.array, col, index: geo.index.array, kind: "gold" };
  });
}
function relicFlame() {
  const g = new THREE.SphereGeometry(.13, 7, 6).scale(1, 1.7, 1), { position, normal } = g.attributes;
  return { pos: position.array, nor: normal.array, col: new Float32Array(position.count * 3).fill(1), index: g.index.array, kind: "gold" };
}
/**
 * The way lantern as part of the scenery: its cage is stone's gold, its flame a
 * lamp. Only the glass stays a mesh of its own. Returns glow(0..1+).
 */
export function wayLantern(root, U, stone, x, y, z, scale) {
  const from = name => { const { position, normal, color } = partGeometry(name).attributes; return { pos: position.array, nor: normal.array, col: Float32Array.from(color.array, c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055), index: partGeometry(name).index.array, kind: "gold" }; };
  const g = new THREE.Group(), cage = new Batch(0), glass = new THREE.Mesh(partGeometry("lanternGlass"), dress(spriteMaterials(0).glass, U, "#ffd9a0", .5));
  const flame = new Lamp("flame", "#ffa24a", .9, from("lanternFlame")), at = name => table[name].pivot.map((v, i) => v - table.lantern.pivot[i]);
  cage.kit(from("lanternCage"), M(...at("lanternCage")), { tint: [1.08, .96, .8] });
  flame.position.set(...at("lanternFlame")); glass.position.set(...at("lanternGlass")); glass.userData.near = true;
  g.add(cage.bake(stone), flame, glass); g.position.set(x, y, z); g.scale.setScalar(scale); root.add(g);
  return k => { flame.power = k; glass.material.emissiveIntensity = .5 * k; };
}
export function createMovers({ root, U, stone, def, meadow, fx }) {
  const poses = [];
  let easeSlow, easeMedium, easeFast;
  const group = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); root.add(g); return g; };
  const add = (parent, batch, cast = true) => { const g = batch.bake(stone, { cast }); parent.add(g); return g; };

  // -- solids ----------------------------------------------------------------
  const builders = {
    plank(s) {
      // A drawbridge hinged at the far gate, let down on two chains.
      const hinge = group(s.x, s.y - .2, s.z - s.d / 2), b = new Batch(0), r = random(5);
      const wood = srgb("#6b4327"), iron = { random: r, tint: srgb("#9a6a3c"), kind: 8, bevel: .03, under: 1.5 }, beam = { random: r, tint: wood, kind: 5, bevel: .05, under: 1.45 };
      for (let i = 0; i < 10; i++) b.block(0, .2 + r(-.01, .01), (i + .5) * s.d / 10, s.w + r(-.12, .05), .3, s.d / 10 - .04, { random: r, tint: srgb(i % 2 ? "#96643a" : "#855630"), kind: 5, bevel: .05, moss: .35, under: 1.25 });
      for (const x of [-1, 1]) b.block(x * (s.w / 2 - .25), .02, s.d / 2, .3, .42, s.d, beam);
      for (const z of [.12, .5, .88]) b.block(0, .26, s.d * z, s.w + .1, .12, .22, { random: r, tint: srgb("#c08245"), kind: 8, bevel: .03 });
      // Raised, the deck shows its underside. A dark board fills the seams, and a
      // timber frame, cross braces and iron straps stand proud of the planks.
      b.block(0, .06, s.d / 2, s.w - .3, .13, s.d - .12, { random: r, tint: srgb("#3b2617"), kind: 5, bevel: .02, under: .9 });
      for (const z of [.17, s.d / 2, s.d - .17]) b.block(0, 0, z, s.w - .74, .36, .34, beam);
      const bay = s.d / 2 - .5, long = sqrt((s.w - 1) ** 2 + bay * bay), lean = Math.atan2(s.w - 1, bay);
      for (const z of [.25, .75]) for (const k of [-1, 1]) b.block(0, -.04, s.d * z, .2, k < 0 ? .2 : .23, long, { ...beam, yaw: k * lean, tint: srgb("#8d5d37") });
      for (const z of [.25, .75]) b.kit("gear", M(0, -.3, s.d * z, 0, .46).multiply(new THREE.Matrix4().makeRotationX(PI / 2)));
      for (const z of [.17, s.d / 2, s.d - .17]) for (const x of [-1, 1]) {
        b.block(x * (s.w / 2 - .25), -.34, z, .46, .1, .46, iron); b.block(x * (s.w / 2 - .25), -.42, z, .17, .09, .17, { ...iron, tint: srgb("#e0ac5e") });
      }
      add(hinge, b);
      const chain = new Batch(0);
      for (let i = 0; i < 12; i++) chain.block(0, .5, -.5 + (i + .5) / 12, i % 2 ? .13 : .05, i % 2 ? .05 : .13, .1, { random: r, tint: srgb("#d09a55"), kind: 8, bevel: .015 });
      const chains = [-1, 1].map(k => { const g = group(); g.userData.side = k; add(g, chain); return g; });
      const tip = new THREE.Vector3(), top = new THREE.Vector3();
      return (o, t) => {
        const a = (1 - ease(clamp(t))) * 1.36;
        hinge.rotation.x = -a;
        for (const c of chains) {
          const k = c.userData.side * (s.w / 2 - .1);
          top.set(k, s.y + 4.3, s.z - s.d / 2 - .1); tip.set(k, s.y + sin(a) * s.d * .92, s.z - s.d / 2 + cos(a) * s.d * .92);
          c.position.copy(top).lerp(tip, .5).y -= 0; c.scale.set(1, 1, top.distanceTo(tip)); c.lookAt(tip); c.position.y -= .47; c.visible = t > .04;
        }
      };
    },
    vine(s) {
      // Three stems that braid across the gap, drawn from the near bank outward.
      const n = 40, z0 = s.z + s.d / 2 + .4, len = s.d + .8, r = random(9), steps = Array.from({ length: n + 1 }, () => new Batch(0));
      const tubes = [[0, .42, "#5c8a34"], [2.1, .34, "#6fa03c"], [4.2, .36, "#4f7d30"], [1.0, .26, "#86b84a"], [3.1, .28, "#6a9a3a"]];
      for (const [phase, rad, color] of tubes) {
        const T = srgb(color);
        const hoop = (c, i) => {
          const t = i / n, a = phase + t * 7, x = sin(a) * (s.w / 2 - .45), y = cos(a) * .14 - .34 + sin(t * PI) * .06;
          for (let k = 0; k < 7; k++) { const q = k / 7 * TAU, f = rad * (.86 + .14 * sin(t * 40 + phase)); c.pos.push(s.x + x + cos(q) * f, s.y + y + sin(q) * f * .7, z0 - len * t); c.nor.push(cos(q), sin(q), 0); const sh = .7 + .3 * sin(q); c.tint.push(T[0] * sh, T[1] * sh, T[2] * sh); c.aux.push(6, 0, 0, 0); }
        };
        for (let i = 1; i <= n; i++) {
          const c = steps[i].chunk(0), base = c.pos.length / 3;
          hoop(c, i - 1); hoop(c, i);
          for (let k = 0; k < 7; k++) { const p = base + k, q = base + (k + 1) % 7; c.idx.push(p, p + 7, q, q, p + 7, q + 7); }
        }
      }
      for (let i = 1; i < n * 2; i++) {
        // Broad leaves make the walking surface, blossoms mark the rails.
        const t = i / (n * 2), x = s.x + r(-.42, .42) * s.w, y = s.y + r(-.05, .015), z = z0 - len * t;
        steps[Math.ceil(t * n)].kit(i % 9 === 0 ? "lotus" : "lilypad", M(i % 9 === 0 ? s.x + (i % 2 ? 1 : -1) * s.w * .5 : x, i % 9 === 0 ? s.y + .05 : y, z, r(0, TAU), i % 9 === 0 ? .42 : r(.34, .58)), { tint: [r(.75, 1), r(.85, 1.05), .8] });
      }
      const grown = steps.slice(1).map(b => { const g = b.bake(stone); root.add(g); return g; });
      let last = 0;
      return (o, t) => {
        const k = Math.round(clamp(t * 1.02) * n);
        grown.forEach((g, i) => { g.visible = i < k; });
        if (k > last) for (let i = 0; i < 2; i++) fx.spark(s.x + r(-1.2, 1.2), s.y, z0 - len * k / n, { color: MOON, speed: 1.4, up: 1.8, life: .7 });
        last = k;
      };
    },
    sunlift(s) {
      const g = group(), k = s.w / 3.2, b = piece(["sunlift", { moss: .25 }], "sunlift_gold"), core = new Lamp("sunlift_glow", "#ffb14a");
      add(g, b); g.add(core); g.scale.setScalar(k);
      return (o, t, time) => {
        const on = def.live(s.loop.by) ? 1 : 0;
        core.power += (on - core.power) * easeSlow;
        g.position.set(o.x, o.y, o.z); core.rotation.y = time;
        if (on) fx.halo(o.x, o.y - .7, o.z, 2.2, SUN, .55, .1);
      };
    },
    lily(s) {
      const g = group(), b = piece(["lilypad", { at: M(0, .02, 0, s.x * 3, s.r) }], ["lotus", { at: M(s.r * .72, .06, -s.r * .5, 1, .8) }], ["lilypad", { at: M(-s.r * .95, -.06, s.r * .55, 2, .42) }]);
      add(g, b);
      return (o, t, time) => { g.position.set(o.x, o.y + sin(time * 1.1 + s.z) * .025, o.z); g.rotation.set(sin(time * .8 + s.z) * .02, 0, cos(time * .9 + s.x) * .02); g.visible = t > .01; };
    },
    bramble(s) {
      const g = group(s.x, s.y - s.h, s.z), b = new Batch(0), r = random(21), c = b.chunk(0);
      for (let k = 0; k < 26; k++) {
        const x0 = r(-.5, .5) * s.w, x1 = clamp(x0 + r(-3, 3), -s.w / 2, s.w / 2), top = r(1.4, s.h + .5), rad = r(.07, .17), dz = r(-.4, .4), base = c.pos.length / 3, T = srgb(["#5a4a34", "#4c3f33", "#6b5a3c"][k % 3]);
        for (let i = 0; i <= 12; i++) {
          const t = i / 12, x = x0 + (x1 - x0) * t + sin(t * 9 + k) * .28, y = sin(t * PI) * top - .2, z = dz + cos(t * 7 + k) * .38;
          for (let q = 0; q < 5; q++) { const a = q / 5 * TAU; c.pos.push(x + cos(a) * rad, y + sin(a) * rad, z + sin(a + 1) * rad); c.nor.push(cos(a), sin(a), sin(a + 1)); c.tint.push(...T.map(v => v * (.7 + .3 * sin(a)))); c.aux.push(4, 90, 0, 0); if (i) { const p = base + (i - 1) * 5 + q, w = base + (i - 1) * 5 + (q + 1) % 5; c.idx.push(p, p + 5, w, w, p + 5, w + 5); } }
          if (i % 3 === 1) b.kit("lotus", M(x, y + .06, z + .2, k + i, .16), { tint: [1, .5, .62] });
        }
      }
      add(g, b);
      const olive = new THREE.Color(.55, .62, .4);
      for (let i = 0; i < 16; i++) meadow.sow("leafball", M(r(-.46, .46) * s.w, r(.3, s.h - .5), r(-.2, .3), r(0, 6), r(.42, .75)), olive, g);
      return (o, t) => { const k = 1 - ease(clamp(t)); g.scale.set(1, max(.001, k), .3 + .7 * k); g.visible = k > .02; };
    },
    lift(s) {
      const g = group(); add(g, piece("lift", "lift_metal"));
      const post = new Batch(0), r = random(3), up = s.loop.dy;
      for (const x of [-1, 1]) post.block(s.x + x * (s.w / 2 + .3), s.y + up + 1.5, s.z - s.d / 2 + .5, .34, up + 5, .34, { random: r, tint: srgb("#b9783f"), kind: 8, bevel: .05, moss: .2, thin: 1 });
      for (const k of [-1, 1]) post.kit("gear", M(s.x + k * (s.w / 2 + .3), s.y + up + 1.2, s.z - s.d / 2 + .78, 0, .8), { thin: 1 });
      add(group(), post);
      return o => { g.position.set(o.x, o.y, o.z); };
    },
    pan(s) { const g = group(); add(g, piece("pan", "pan_gold")); return o => { g.position.set(o.x, o.y, o.z); }; },
    barge(s) {
      const g = group(), light = new Lamp("post_glow", "#ffb14a"), bowl = piece(["post_metal", { at: M(-.52, -2.5, 0) }]), lantern = group();
      add(g, piece("barge", "barge_mast")); lantern.position.set(0, 2.2, -1.95); g.add(lantern); lantern.add(light); light.position.set(-.52, -2.5, 0); add(lantern, bowl);
      light.power = .9;
      return (o, t, time) => {
        const ride = o.t > 0 && o.t < 1 ? 1 : 0;
        g.position.set(o.x, o.y, o.z); g.rotation.set(ride * .12 + sin(time * 1.3) * .012, 0, sin(time * 1.7) * (.012 + ride * .02)); lantern.rotation.x = sin(time * 2.1) * .12;
        fx.halo(o.x, o.y + 1.95, o.z - 1.95, 1.5, SUN, .8, .2);
        if (ride) for (let i = 0; i < 2; i++) fx.spark(o.x + (i ? 2.6 : -2.6), o.y - .1, o.z - 2.2, { color: [.55, .75, .8], speed: 1.5, up: 2.6, life: .55, size: .22 });
      };
    },
    light(s) {
      const geo = new THREE.PlaneGeometry(s.w, s.d).rotateX(-PI / 2), m = new THREE.Mesh(geo, lightway(U));
      m.position.set(s.x, s.y + .01, s.z); m.renderOrder = 4; m.material.uniforms.uLength.value = s.d; root.add(m);
      return (o, t) => { m.visible = t > .01; m.material.uniforms.uGrow.value = clamp(t * 1.02); };
    },
    tidelift(s) {
      const g = group(); add(g, piece(["pan", { at: M(0, 0, 0, 0, 1.24) }], ["pan_gold", { at: M(0, 0, 0, 0, 1.24) }]));
      const col = new THREE.Mesh(stream(new THREE.CylinderGeometry(1.05, 1.35, 1, 24, 1, true).translate(0, .5, 0), { speed: -2.4, tint: "#4fd8d0", scale: [8, 4], solid: .75 }), cascade(U));
      col.renderOrder = 5; col.userData.near = true; root.add(col);
      return o => { g.position.set(o.x, o.y, o.z); const h = o.y - s.y; col.position.set(o.x, s.y - .02, o.z); col.scale.set(1, max(.01, h - .1), 1); col.visible = h > .12; };
    },
    float(s) {
      const g = group(), b = new Batch(0);
      terrace(b, { ...s, x: 0, y: 0, z: 0, h: .5 }, { look: "marble", moss: .5, seed: s.x * 7 + 40, bottom: -.6 });
      underside(b, 0, -.4, 0, s.w * .52, s.d * .52, 2.4, 5 + s.x, undefined, .5);
      add(g, b);
      return (o, t, time) => { g.position.set(o.x, o.y, o.z); g.rotation.z = sin(time * .7 + s.x) * .008; };
    },
  };
  // Doors have no look of their own in the rules: a kit piece stands in the gap.
  const doors = {
    leaf(s) { const g = group(s.x, s.y - s.h, s.z); add(g, piece("keepgate", "keepgate_metal")); return (o, t) => { g.position.y = s.y - s.h - ease(clamp(t * 1.15)) * 5.2; g.visible = t < .98; }; },
    moondoor(s) {
      const halves = [-1, 1].map(k => { const g = group(s.x, s.y - s.h, s.z), glow = new Lamp("moonleaf_glow", k < 0 ? "#ffb14a" : "#5df0dc"); add(g, piece(["moonleaf", { moss: .35 }], "moonleaf_gold")); g.add(glow); g.scale.x = k < 0 ? 1 : -1; g.userData = { k, glow }; return g; });
      return (o, t, time) => { for (const g of halves) { const { k, glow } = g.userData; g.position.x = s.x + k * ease(clamp(t)) * 2.75; glow.power = max(t > 0 ? 1 : 0, def.dev("seal").v) * (.9 + .1 * sin(time * 5)); } };
    },
    sluice(s) {
      const g = group(s.x, s.y - s.h, s.z); add(g, piece("sluice", "sluice_metal", ["eye", { at: M(-2.2, 1.55, .62) }], ["eye", { at: M(2.2, 1.55, .62) }]));
      const eyes = [["eyeS", -2.2, "#ffb14a"], ["eyeM", 2.2, "#5df0dc"]].map(([id, x, c]) => { const m = new Lamp("eye_glow", c, .12); m.position.set(x, 1.55, .62); m.userData.id = id; g.add(m); return m; });
      return (o, t) => {
        g.position.y = s.y - s.h - ease(clamp(t)) * 5.6; g.visible = t < .99;
        for (const e of eyes) { const on = def.dev(e.userData.id).on || t > 0, k = e.power += ((on ? 1 : 0) - e.power) * easeFast; if (k > .1) fx.halo(s.x + e.position.x, g.position.y + 1.55, s.z + .9, 1.5, e.userData.id === "eyeS" ? SUN : MOON, k * .8); }
      };
    },
  };
  for (const s of def.solids) {
    const make = doors[s.id] ?? builders[s.look];
    if (make) poses.push([s.id, make(s)]);
  }

  // -- devices ---------------------------------------------------------------
  const base = new Batch(26);
  function sunny(d) {
    const kind = d.look ?? "sunseed";
    if (kind === "palm") {
      const m = new Lamp("bud_glow", COLD.sun, .1), at = [-6.2, 6.75, -86.7]; m.scale.setScalar(2); m.position.set(at[0], at[1] - 1.6, at[2]); root.add(m);
      return (o, time) => { glowing(m, o); fx.halo(at[0], at[1], at[2], 1.4 + o.v * 2, SUN, .25 + o.v * .8); };
    }
    if (kind === "emitter") return emitter(d, "sun");
    base.kit(kind, M(d.x, d.y, d.z), { moss: .55 }); base.kit(kind + "_gold", M(d.x, d.y, d.z));
    const m = new Lamp(kind + "_glow", COLD.sun, .16); m.position.set(d.x, d.y, d.z); root.add(m);
    return (o, time, dt) => {
      glowing(m, o);
      if (kind === "sunseed") m.rotation.y += dt * .2 * o.v;
      else if (o.v > .4 && Math.random() < dt * 26) fx.spark(d.x, d.y + 1.2, d.z, { color: [1, .5, .14], speed: .5, up: 2.4, fall: -1.2, life: .8, size: .28, ring: .3 });
      fx.halo(d.x, d.y + 1.4, d.z, 1.2 + o.v * 1.9, SUN, .16 + o.v * .75, .3);
    };
  }
  const glowing = (m, o) => m.power += ((o.on ? 1 : o.v * .8) - m.power) * easeFast;
  function emitter(d, kind) {
    base.kit("emitter", M(d.x, d.y, d.z), { moss: .4 }); base.kit("emitter_metal", M(d.x, d.y, d.z)); base.kit("emitter_gold", M(d.x, d.y, d.z));
    const m = new Lamp("emitter_glow", COLD[kind], .14); m.position.set(d.x, d.y, d.z); root.add(m);
    return o => { const k = glowing(m, o); fx.halo(d.x, d.y + 1.55, d.z - .5, 1 + k * 1.2, kind === "sun" ? SUN : MOON, .2 + k * .8); };
  }
  function tidal(d) {
    if (d.look === "emitter") return emitter(d, "tide");
    const palm = d.look === "palm", x = palm ? 6.2 : d.x, y = palm ? 5.95 : d.y, z = palm ? -86.7 : d.z, k = palm ? 1.35 : 1;
    if (!palm) { base.kit("bud", M(x, y, z), { moss: .5 }); base.kit("bud_leaf", M(x, y, z)); }
    const m = new Lamp("bud_glow", COLD.tide, .12); m.position.set(x, y, z); m.scale.setScalar(k); root.add(m);
    const set = new THREE.Group(), petal = petalGeometry(), q = new THREE.Matrix4(), scale = new THREE.Vector3();
    for (let i = 0; i < 13; i++) { const p = new THREE.Mesh(petal, stone); p.matrixAutoUpdate = false; set.add(p); }
    set.position.set(x, y + .52 * k, z); set.scale.setScalar(k); root.add(set);
    let open = -1;
    return (o, time) => {
      glowing(m, o);
      const goal = o.on ? 1 : o.v * .7, next = open < 0 ? goal : open + (goal - open) * easeMedium;
      if (abs(next - open) > .001) {
        open = next;
        for (let i = 0; i < 13; i++) {
          const inner = i < 5, mat = set.children[i].matrix, lift = (inner ? 1.42 : 1.3) - open * (inner ? .72 : 1.12), s = inner ? .8 : 1;
          mat.makeRotationY(i * TAU / (inner ? 5 : 8) + (inner ? .4 : 0)).multiply(q.makeRotationX(-lift)); mat.multiply(q.makeTranslation(0, 0, .1 + open * .1)); mat.scale(scale.setScalar(s)); set.children[i].matrixWorldNeedsUpdate = true;
        }
      }
      fx.halo(x, y + .95, z, 1.1 + o.v * 1.8, MOON, .18 + o.v * .7, .6);
    };
  }
  const devices = {
    sun: sunny, tide: tidal,
    either(d) {
      base.kit("dais", M(d.x, d.y, d.z, 0, .5), { moss: .3 });
      const g = group(d.x, d.y + .9, d.z), m = new Lamp("relay_glow", COLD.either, .2); add(g, piece(["gear", { at: M(0, 0, 0, 0, .85).multiply(new THREE.Matrix4().makeRotationX(PI / 2)) }])); m.position.set(d.x, d.y + 1.5, d.z); m.scale.setScalar(.6); root.add(m);
      return (o, time, dt) => { const k = glowing(m, o); g.rotation.y += dt * (o.on ? 2.2 : o.v * 1.2); m.rotation.y = time; fx.halo(d.x, d.y + 1.5, d.z, 1 + k, PEARL, .25 + k * .6); };
    },
    plate(d) {
      const g = group(d.x, d.y, d.z), honey = new THREE.Color("#ffd890");
      add(g, piece(["plate", { moss: .2 }], "plate_glow"));
      return (o, time) => { g.position.y = d.y - .09 * o.v; fx.wave(d.x, d.y + .2, d.z, 1.7, honey, .22 + .1 * sin(time * 2) + o.v * 1.2); if (o.v > .1) fx.halo(d.x, d.y + .3, d.z, 1.7, PEARL, o.v * .4); };
    },
    seal(d) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), decal(U, "seal", "#ffb14a"));
      m.position.set(d.x, d.y + .03, d.z); m.scale.setScalar(d.all ? 4.6 : 3.4); m.renderOrder = 5; root.add(m);
      return (o, time) => { const u = m.material.uniforms; u.uPower.value = .28 + .08 * sin(time * 1.8) + (o.lit ? .6 : 0) + (o.on ? .8 : 0); u.uFill.value = o.on ? 1 : o.v; };
    },
    relay(d) {
      const g = group(), m = new Lamp("relay_glow", COLD.relay, .3), hoops = group(); g.add(m, hoops); add(hoops, piece("relay"));
      return (o, time, dt, ended) => {
        const show = o.idle || ended ? 0 : 1, k = glowing(m, o), s = g.userData.s = (g.userData.s ?? show) + (show - (g.userData.s ?? show)) * easeSlow;
        g.visible = s > .02; g.scale.setScalar(max(.01, s)); g.position.set(o.x, o.y + .55 + sin(time * 1.4 + d.x) * .1, o.z); m.rotation.y += dt * (.6 + k); hoops.rotation.set(sin(time * .5) * .4, hoops.rotation.y + dt * (.4 + k * 2), 0);
        if (g.visible) fx.halo(o.x, g.position.y, o.z, 1.5 + k * 1.3, [1, .8, .95], s * (.35 + k * .7), .4);
      };
    },
    mirror(d) {
      base.block(d.x, d.y + .8, d.z, 1.1, .8, 1.1, { random: random(d.x * 9 + 70), tint: srgb("#d9d0ba"), bevel: .08, moss: .3 }); base.kit("mirror", M(d.x, d.y + .8, d.z, 0, .72));
      const g = group(d.x, d.y + 1.55, d.z), glass = new Lamp("mirror_glass", "#cfe9ff", .35); add(g, piece(["mirror_yoke", { at: M(0, 0, 0, 0, .82) }], ["mirror_rim", { at: M(0, 0, 0, 0, .86) }])); glass.scale.setScalar(.86); g.add(glass);
      let turn = null, shown = d.state;
      return (o, time) => {
        if (turn === null) { turn = o.state; shown = o.state; }
        if (o.state !== shown) { turn += (o.state - shown + 4) % 4; shown = o.state; }
        const goal = turn * PI / 4; g.rotation.y += (goal - g.rotation.y) * (g.userData.set ? easeFast : 1); g.userData.set = true;
        glass.power *= 1 - easeMedium; if (o.hot) glass.power = .7;
      };
    },
    seesaw(d) {
      base.kit("fulcrum", M(d.x, d.y - .25, d.z), { moss: .4 });
      const g = group(d.x, d.y + .42, d.z); add(g, piece(["seesaw", { moss: .1 }]));
      return (o, time, dt, ended, pose) => {
        const left = pose(d.pans[0]), right = pose(d.pans[1]);
        g.rotation.z = Math.atan2(right.y - left.y, right.x - left.x);
      };
    },
  };
  const live = [];
  for (const d of def.devices) { const make = devices[d.type]; if (make) live.push([d.id, make(d)]); }
  root.add(base.bake(stone));

  // -- golden relics: a small lantern of fireflies, hung where a friend helps --
  const GOLD = [1, .72, .2], honey = new THREE.Color("#ffcf6a");
  const relics = def.relics.map((r, i) => {
    const g = group(r.x, r.y, r.z), cage = new Batch(0), flame = new Lamp("relic_flame", "#ffc04a", .9, relicFlame());
    for (const part of relicLantern()) cage.kit(part, M());
    add(g, cage); flame.position.y = .44; flame.power = 1; g.add(flame); g.scale.setScalar(.62);
    return time => {
      g.visible = !def.relic(i).got;
      if (!g.visible) return;
      const y = r.y + sin(time * 1.6 + i * 2) * .09, beat = .85 + .15 * sin(time * 2.6 + i);
      g.position.y = y - .38; g.rotation.y = time * .7 + i;
      fx.halo(r.x, y, r.z, 1.7, GOLD, .62 * beat, i * .3);
      for (let k = 0; k < 3; k++) { const a = time * (1.5 + k * .2) + k * TAU / 3; fx.halo(r.x + cos(a) * .62, y + sin(a * 1.4 + k) * .3, r.z + sin(a) * .62, .34, GOLD, 1.1, k * .3); }
      // Where a friend can stand to give a lift.
      if (r.stand !== undefined) fx.wave(r.x, r.stand + .05, r.z, .9 + .08 * sin(time * 2), honey, .4 * beat);
    };
  });

  // -- the way lantern at the end of a chapter --------------------------------
  let exit = null;
  if (def.exit) {
    const b = new Batch(0); b.kit("dais", M(def.exit.x, def.exit.y, def.exit.z), { moss: .5 }); b.kit("dais_glow", M(def.exit.x, def.exit.y, def.exit.z)); root.add(b.bake(stone));
    const light = wayLantern(root, U, stone, def.exit.x, def.exit.y + .4, def.exit.z, 1.9);
    let k = 0;
    exit = (on, time, dt) => { k += ((on ? 1 : .12) - k) * min(1, dt * 2.5); light(k * 1.5 * (.94 + .06 * sin(time * 11))); fx.halo(def.exit.x, def.exit.y + 1.5, def.exit.z, 1.6 + k * 3.4, SUN, .12 + k * .9); };
  }

  const giant = def.guardian ? buildGuardian({ root, U, stone, def, meadow, fx }) : null;
  return {
    giant,
    /** pose(id) gives an interpolated solid, dev(id) a device. */
    update({ pose, dev, time, dt, ended }) {
      easeSlow = 1 - Math.exp(-3.5 * dt);
      easeMedium = 1 - Math.exp(-6.3 * dt);
      easeFast = 1 - Math.exp(-13 * dt);
      for (const [id, fn] of poses) { const o = pose(id); fn(o, o.t, time, dt); }
      for (const [id, fn] of live) fn(dev(id), time, dt, ended, pose);
      for (const shine of relics) shine(time);
      exit?.(ended, time, dt);
    },
  };
}

function petalGeometry() { const b = new Batch(0); b.kit("bud_petal", M()); return b.bake(null).children[0].geometry; }

function buildGuardian({ root, U, stone, def, meadow, fx }) {
  const { x, y, z } = def.guardian, body = new THREE.Group(), parts = kit();
  body.name = "Guardian"; body.position.set(x, y, z); root.add(body);
  const nodes = {}, group = (name, parent) => { const g = new THREE.Group(), p = parts[name].pivot, q = parent ? parts[parent].pivot : [0, 0, 0]; g.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); (parent ? nodes[parent] : body).add(g); return nodes[name] = g; };
  const fill = (g, origin, names) => { const b = new Batch(0); for (const n of names) { const p = parts[n].pivot; b.kit(n, M(p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]), { moss: /gold|crown|cuff|smile|halo/.test(n) ? 0 : /head|hand/.test(n) ? .42 : .74 }); } g.add(b.bake(stone)); };
  const torso = group("guardian");
  fill(torso, [0, 0, 0], ["guardian", "guardian_gold", "guardian_legL", "guardian_legR", "guardian_armL", "guardian_armR", "guardian_cuffL", "guardian_cuffR", "guardian_handL", "guardian_handR"]);
  const head = group("guardian_head"); fill(head, parts.guardian_head.pivot, ["guardian_head", "guardian_crown", "guardian_smile"]);
  const halo = group("guardian_halo"); fill(halo, parts.guardian_halo.pivot, ["guardian_halo"]);
  const heart = new Lamp("guardian_heart", "#ffc46a", .08); heart.position.set(...parts.guardian_heart.pivot); torso.add(heart);
  const lids = [], eyes = [], pupils = new Batch(0);
  for (const k of ["L", "R"]) {
    const lid = group("guardian_lid" + k, "guardian_head"); fill(lid, parts["guardian_lid" + k].pivot, ["guardian_lid" + k]); lids.push(lid);
    const eye = new Lamp("guardian_eye" + k, "#bff8ff", .3), p = parts["guardian_eye" + k].pivot, q = parts.guardian_head.pivot; eye.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); head.add(eye); eyes.push(eye);
    // Both pupils and their glints follow the head as one rigid piece.
    const at = eye.position;
    for (const highlight of [false, true]) {
      const geo = highlight ? new THREE.SphereGeometry(.1, 8, 6) : new THREE.SphereGeometry(.34, 12, 8).scale(1, 1.18, .4);
      const { position, normal } = geo.attributes, col = [], color = srgb(highlight ? "#ffffff" : "#1d2b33");
      for (let i = 0; i < position.count; i++) col.push(...color);
      pupils.kit({ pos: position.array, nor: normal.array, col, index: geo.index.array, kind: highlight ? "glow" : "paint" },
        M(at.x + (highlight ? .12 : 0), at.y + (highlight ? .11 : -.06), at.z + (highlight ? .68 : .55)));
      geo.dispose();
    }
  }
  head.add(pupils.bake(stone));
  // Little trees took root on its shoulders while it slept.
  const r = random(8);
  for (let i = 0; i < 20; i++) { const s = i % 2 ? 1 : -1, hat = i > 14; meadow.sow("leafball", hat ? M(r(-2, 2), 19.9 + r(0, .5), r(-1.6, .8), i, r(.5, .9)) : M(s * r(5.4, 8), 12.6 + r(-.2, 1.3), r(-1.6, 1.4), i, r(.6, 1.35)), new THREE.Color().setHSL(r(.2, .3), .45, r(.36, .52)), torso); }
  let wakeUp = 0;
  return {
    get awake() { return wakeUp; },
    update({ clock: time, dt, wake, warm, breath: angle }) {
      wakeUp = wake;
      const breath = sin(angle), k = ease(clamp(wakeUp));
      torso.scale.set(1 + breath * .006, 1 + breath * .008, 1 + breath * .012);
      head.position.y = parts.guardian_head.pivot[1] + breath * .12 + k * .3;
      head.rotation.set(.42 * (1 - k) + breath * .025 - k * .02 + k * .1, k * sin(time * .5) * .14, (1 - k) * .07 + k * sin(time * .7) * .05);
      const blink = k > .6 && time % 4.6 < .16 ? 1 : 0;
      for (const lid of lids) lid.rotation.x = 1.35 - max(0, k * 1.95 - blink * 1.9);
      for (const e of eyes) e.power = k * .12;
      halo.rotation.z = time * (.03 + k * .22); halo.position.y = parts.guardian_halo.pivot[1] + k * .9 + sin(time * .8) * .1;
      heart.power = warm * .55 + k * .5 + max(0, sin(time * 1.5)) * .12 * warm;
      U.uAwake.value = k;
      fx.halo(x, y + 7.4, z + 4.6, 3 + warm * 2.4 + k * 4, SUN, .12 + warm * .4 + k * .5);
      if (k > .05) fx.halo(x, y + 16.5, z - 3, 13, PEARL, k * .38);
      if (k > .05 && Math.random() < dt * 40) fx.spark(x + r(-14, 14), y + r(2, 16), z + r(0, 16), { color: r() < .5 ? SUN : MOON, speed: .6, up: 1.4, fall: -.5, life: 2.2, size: .3 });
    },
  };
}
