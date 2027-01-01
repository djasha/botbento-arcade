// Reusable die-cast hardware. Every maker drops tinted geometry into one of the car's material bins.
import * as THREE from "three";
import { TAU, ball, block, build, disc, grid, lathe, lerp, numeral, place, ring, steps, tint, tube } from "./toys-shape.js";

export const CREAM = "#fff0d2", INK = "#15171d", CHROME = "#f3f6fa", STEEL = "#8d96a3", GOLD = "#ffc94f";

export function makeKit(shell, spec, accent, hues) {
  const bin = { paint: [], metal: [], trim: [], glass: [], tail: [], head: [], glow: [], wing: [] }, flames = [];
  const { topY, sideX, faceZ, section, along, edge } = shell;
  const add = (to, geometry, color) => bin[to].push(tint(geometry, color));
  const both = (make) => { make(-1); make(1); };
  const up = () => [0, 1, 0];
  const brick = (to, [w, h, d], at, color, turn) => add(to, place(new THREE.BoxGeometry(w, h, d), at, turn), color);
  const slab = (to, [w, h, d], at, color, turn, r = Math.min(w, h, d) * 0.42) => add(to, place(block(w, h, d, r), at, turn), color);
  const rod = (to, line, r, color, segments = line.length * 3, sides = 7) => add(to, tube(line, r, segments, sides), color);
  const screw = (x, y, z, r = 0.011) => add("metal", place(new THREE.CylinderGeometry(r, r, 0.008, 6, 1), [x, y, z], [Math.PI / 2, 0, 0]), CHROME);
  const deckScrew = (x, z, r = 0.011) => add("metal", place(new THREE.CylinderGeometry(r, r, 0.008, 6, 1), [x, topY(x, z) + 0.003, z]), CHROME);

  // Livery. `flow` rides the bodywork: p is 0 on the spine, 1 at the widest point, 2 at the sill.
  const flow = (side, p0, p1, z0, z1, color, lift = 0.005, rows = 22) => {
    const lo = typeof p0 === "function" ? p0 : () => p0, hi = typeof p1 === "function" ? p1 : () => p1;
    add("paint", grid(steps(z0, z1, rows), steps(0, 1, 4), (z, v) => {
      const s = section(z), t = (z - z0) / (z1 - z0), p = Math.min(lerp(lo(t), hi(t), v), edge(s) - 0.03), a = along(s, Math.max(0, p - 0.01)), b = along(s, Math.min(2, p + 0.01)), c = along(s, p);
      const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1;
      return [side * (c[0] + nx / l * lift), c[1] + ny / l * lift, z];
    }, { out: (x, y) => [x * 0.6, y - 0.3, 0] }), color);
  };
  const stripe = (x0, x1, z0, z1, color, h = topY, lift = 0.005) => add("paint", grid(steps(z0, z1, 20), steps(x0, x1, 3), (z, x) => [x, h(x, z) + lift, z], { out: up }), color);
  // Alternating squares as two merged patches, each square its own quad.
  const checker = (nu, nv, at, out, colors = [INK, CREAM]) => {
    colors.forEach((color, k) => {
      const points = [], index = [];
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        if ((i + j) % 2 !== k) continue;
        const o = points.length;
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) points.push(at((i + a) / nu, (j + b) / nv));
        index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
      }
      add("paint", build(points, index, out), color);
    });
  };
  const star = (at, out, r, color, tips = 5) => {
    const points = [at(0, 0)], index = [];
    for (let i = 0; i < tips * 2; i++) { const a = i * Math.PI / tips + Math.PI / 2, q = i % 2 ? r * 0.46 : r; points.push(at(Math.cos(a) * q, Math.sin(a) * q)); index.push(0, i + 1, (i + 1) % (tips * 2) + 1); }
    add("paint", build(points, index, out), color);
  };
  const badge = (at, out, r, ringColor = hues[1], field = CREAM) => {
    add("paint", disc(r, (u, v) => at(u, v, 0.008), out), field);
    add("paint", grid([r * 0.84, r * 0.94], ring(28), (q, a) => at(q * Math.cos(a), q * Math.sin(a), 0.0105), { wrap: true, out }), ringColor);
    const wide = spec.number.length > 1;
    add("paint", numeral(spec.number, r * (wide ? 0.78 : 1.04), r * (wide ? 0.11 : 0.14), (u, v) => at(u, v, 0.014), out), INK);
  };
  const plate = (y, z, w = 0.25) => {
    slab("paint", [w, 0.11, 0.016], [0, y, z], CREAM);
    add("paint", numeral(spec.number, 0.074, 0.0105, (u, v) => [u, y + v, z + 0.011], () => [0, 0, 1]), INK);
    both((s) => screw(s * w * 0.42, y, z + 0.008, 0.008));
  };

  // Layered lamp: machined bezel, dark well, domed lens, bright core.
  const lamp = (to, x, y, z, r, dir, lens, core, sx = 1, sy = 1) => {
    add("metal", place(new THREE.TorusGeometry(r, r * 0.16, 6, 20), [x, y, z], [0, 0, 0], [sx, sy, 1]), CHROME);
    add("trim", place(new THREE.CylinderGeometry(r, r, 0.03, 16), [x, y, z - dir * 0.012], [Math.PI / 2, 0, 0], [sx, 1, sy]), INK);
    add(to, place(ball(r * 0.9, 14, 8), [x, y, z], [0, 0, 0], [sx, sy, 0.34]), lens);
    add(to, place(ball(r * 0.4, 10, 6), [x, y, z + dir * r * 0.27], [0, 0, 0], [sx, sy, 0.3]), core);
  };
  // Afterburner tail lamp: a red ring around a hot centre.
  const halo = (x, y, z, r, hot = "#ffb08a") => {
    add("metal", place(new THREE.TorusGeometry(r, r * 0.13, 6, 22), [x, y, z]), CHROME);
    add("trim", place(new THREE.CylinderGeometry(r, r, 0.024, 18), [x, y, z - 0.01], [Math.PI / 2, 0, 0]), INK);
    add("tail", place(new THREE.TorusGeometry(r * 0.68, r * 0.2, 7, 22), [x, y, z + 0.004]), "#f0160c");
    add("tail", place(ball(r * 0.27, 10, 7), [x, y, z + 0.006], [0, 0, 0], [1, 1, 0.6]), hot);
  };
  const ledBar = (from, to, y, z, h, count, color = "#f0160c") => {
    const x0 = Math.min(from, to), x1 = Math.max(from, to), w = (x1 - x0) / count;
    for (let i = 0; i < count; i++) brick("tail", [w * 0.78, h, 0.026], [x0 + (i + 0.5) * w, y, z], color, [0, 0, -0.28 * Math.sign(x0 + x1)]);
  };

  // Turbo thruster: heat-tinted can, ceramic ring, vanes over a glowing throat.
  const thruster = (x, y, z, r, hue, length = 0.26) => {
    const at = (profile, n = 22) => place(lathe(profile.map(([q, t]) => [q * r, t]), n), [x, y, z], [Math.PI / 2, 0, 0]);
    const heat = ["#9aa3b0", "#c9a765", "#b0609a", "#4c6fd0"].map((c) => new THREE.Color(c));
    add("metal", at([[0.5, -length], [0.8, -length * 0.85], [0.86, -length * 0.45], [0.98, -length * 0.3], [1.0, -0.045]]), (p, i) => {
      const t = Math.min(2.999, Math.max(0, (p.getZ(i) - z + length) / (length - 0.045) * 3)), k = Math.floor(t);
      return heat[k].clone().lerp(heat[k + 1], t - k);
    });
    add("paint", at([[1.0, -0.052], [1.17, -0.046], [1.22, -0.018], [1.16, 0.008], [1.02, 0.014], [0.92, 0.0]]), "#fff8ea");
    add("metal", at([[0.93, 0.004], [0.87, 0.008], [0.8, -0.03], [0.74, -0.07]]), "#6d5f78");
    const white = new THREE.Color("#ffffff"), tintHue = new THREE.Color(hue), g = grid([0.001, 0.3, 0.56, 0.8], ring(20), (q, a) => [x + q * r * Math.cos(a), y + q * r * Math.sin(a), z - 0.07 + q * 0.03], { wrap: true, out: () => [0, 0, 1] });
    add("glow", g, (_, i) => white.clone().lerp(tintHue, [0.3, 0.72, 1, 1][Math.floor(i / 20)]));
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.3; brick("trim", [r * 0.5, 0.009, 0.02], [x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52, z - 0.034], "#201a24", [0, 0, a]); }
    flames.push([x, y, z - 0.02, r, hue]);
  };
  const diffuser = (z, w, y = 0.17, fins = 5) => {
    slab("trim", [w, 0.05, 0.2], [0, y + 0.05, z - 0.09], "#1f2229", [0.16, 0, 0]);
    for (let i = 0; i < fins; i++) slab("trim", [0.018, 0.11, 0.2], [lerp(-w / 2 + 0.02, w / 2 - 0.02, i / (fins - 1)), y, z - 0.07], i % 2 ? "#2d313a" : hues[1], [0.1, 0, 0]);
  };
  const towHook = (x, y, z) => { add("trim", place(new THREE.TorusGeometry(0.03, 0.01, 6, 14), [x, y, z], [0, 0.35, 0]), "#ff3b2f"); };
  const grille = (y, z, w, h, bars) => {
    slab("trim", [w, h, 0.05], [0, y, z], INK);
    for (let i = 0; i < bars; i++) brick("metal", [w * 0.88, 0.012, 0.012], [0, y + (i - (bars - 1) / 2) * h / (bars + 0.6), z - 0.026], CHROME);
  };
  const splitter = (y, w, color = "#1f2229", reach = 0.045) => {
    const loop = [[-reach, 0.011], [-reach - 0.01, 0], [-reach, -0.011], [0.14, -0.011], [0.14, 0.011]];
    add("trim", grid(steps(-w, w, 14), [0, 1, 2, 3, 4], (x, i) => [x, y + loop[i][1], Math.max(-1.165, faceZ(x, y + 0.08, -1) + loop[i][0])], { wrap: true, out: (x, v, z) => [0, (v - y) * 30, z < -1.1 ? -0.1 : 0] }), color);
  };
  const louvres = (x, z, n, w, gap = 0.045, h = topY, color = INK) => { for (let i = 0; i < n; i++) brick("trim", [w, 0.016, 0.02], [x, h(x, z + i * gap) + 0.004, z + i * gap], color, [-0.5, 0, 0]); };

  // Cambered wing with drooped tips, in its own bin so it can work as an airbrake. Local to its hinge.
  const wing = (span, chord, [x, y, z], color, edge, tip = 0.17) => {
    const loop = ring(12).map((a) => [Math.cos(a) * chord / 2, Math.sin(a) * 0.017 - 0.02 * Math.cos(a) ** 2 + (Math.cos(a) > 0.6 ? 0.022 : 0)]);
    const foil = grid([-0.5, -0.37, -0.3001, -0.2999, -0.15, 0, 0.15, 0.2999, 0.3001, 0.37, 0.5].map((t) => t * span), loop.map((_, i) => i), (px, i) => [x + px, y + loop[i][1] - 0.02 * Math.abs(px * 2 / span) ** 3, z + loop[i][0]], { wrap: true });
    add("wing", foil, (p, i) => Math.abs(p.getX(i) - x) > span * 0.3 ? edge : color);
    slab("wing", [span * 0.98, 0.014, 0.022], [x, y + 0.008, z + chord * 0.5], edge);
    both((s) => {
      slab("wing", [0.022, tip, chord * 1.32], [x + s * span / 2, y - tip * 0.18, z + 0.008], edge, [0, 0, 0], 0.009);
      add("wing", place(new THREE.CylinderGeometry(tip * 0.2, tip * 0.2, 0.006, 14), [x + s * (span / 2 + 0.012), y - tip * 0.16, z], [0, 0, Math.PI / 2]), CREAM);
    });
  };
  // Leather-rimmed cockpit bored into the deck, with a bucket seat.
  const cockpit = ({ z: cz, rx, rz }, leather, apron = accent) => {
    const oval = (s, a) => [Math.cos(a) * rx * s, cz + Math.sin(a) * rz * s], at = (s, a, lift) => { const [x, z] = oval(s, a); return [x, topY(x, z) + lift, z]; };
    add("paint", grid([1.26, 1.2, 1.13, 1.06, 1], ring(36), (s, a) => at(s, a, 0.004), { wrap: true, out: up }), apron);
    add("trim", grid([1.01, 0.95, 0.88], ring(28), (s, a) => at(s, a, s > 1 ? 0.01 : s > 0.9 ? -0.06 : -0.19), { wrap: true, out: (x, y, z) => [-x, 0.1, cz - z] }), "#241d27");
    add("trim", grid([0.9, 0.001], ring(20), (s, a) => at(s, a, -0.17), { wrap: true, out: up }), "#17131a");
    add("trim", tube(ring(24).map((a) => at(1.0, a, 0.012)), 0.024, 36, 7, true), leather);
    slab("trim", [rx * 1.25, 0.24, 0.07], [0, topY(0, cz) - 0.01, cz + rz * 0.74], leather, [0.18, 0, 0], 0.03);
    add("trim", place(new THREE.TorusGeometry(0.062, 0.011, 6, 18), [0, topY(0, cz) + 0.03, cz - rz * 0.72], [-0.35, 0, 0]), INK);
  };
  const windscreen = ({ z: cz, rx, rz }, h, rake = 0.13, frame = CHROME) => {
    const reach = 1.12, at = (a, t) => { const x = Math.sin(a) * rx * 1.2 * (1 - t * 0.1), z = cz - Math.cos(a) * rz * 1.2 + t * rake, base = topY(x, z); return [x, lerp(base + 0.004, base + h * (1 - 0.35 * (a / reach) ** 2), t), z]; };
    add("glass", grid(steps(-reach, reach, 16), steps(0, 1, 4), at, { out: (x, y, z) => [x, 0.1, z - cz] }), "#ffffff");
    for (const t of [0, 1]) rod("metal", steps(-reach, reach, 12).map((a) => at(a, t)), t ? 0.012 : 0.009, frame, 22, 6);
  };
  return { bin, flames, add, both, brick, slab, rod, screw, deckScrew, flow, stripe, checker, star, badge, plate, lamp, halo, ledBar, thruster, diffuser, towHook, grille, splitter, louvres, wing, cockpit, windscreen, ...shell, spec, accent, hues };
}
