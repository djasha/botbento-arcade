// What makes each racer itself: hardware and livery on top of the shared loft.
import * as THREE from "three";
import { TAU, ball, grid, lathe, lerp, place, steps, tube } from "./toys-shape.js";
import { CHROME, CREAM, GOLD, INK, STEEL } from "./toys-kit.js";
import { wheelParts } from "./toys-wheel.js";

const LENS = "#fff3cf", CORE = "#ffffff", RED = "#e0180f", AMBER = "#ffa02e", HOT = "#ff9a72";
const sideBadge = (k, z, y, r) => k.both((s) => k.badge((u, v, l) => [s * (k.sideX(y + v, z - s * u) + l), y + v, z - s * u], () => [s, 0, 0], r));
// Painted sill skirt with a contrast pinstripe, between the wheels.
const skirts = (k, color, line) => k.both((s) => { k.flow(s, 1.52, 1.93, -0.36, 0.3, color, 0.006, 12); k.flow(s, 1.42, 1.47, -0.37, 0.31, line, 0.006, 12); });

// Zip: endurance coupe. Swan-neck wing, twin fairings and six injection trumpets.
function zip(k) {
  const { add, both, hues: [cream, navy], topY, spec: { front, rear, cockpit: pit } } = k;
  for (const [a, b] of [[-0.15, -0.035], [0.035, 0.15]]) k.stripe(a, b, front + 0.04, pit.z - pit.rz * 1.36, cream);
  both((s) => {
    k.flow(s, 0.7, 0.8, -0.98, 0.98, navy); k.flow(s, 0.825, 0.845, -0.98, 0.98, cream);
    // Fairings behind the seat carry polished roll hoops.
    const x0 = s * 0.25;
    add("paint", grid(steps(0, 1, 12), steps(0, Math.PI, 12), (t, a) => { const z = lerp(0.27, 0.9, t), w = 0.125 * Math.sqrt(1 - t ** 2.4) * (1 - 0.25 * t), h = 0.15 * (1 - t ** 1.7); return [x0 + Math.cos(a) * w, topY(x0, z) - 0.03 + Math.sin(a) ** 0.8 * (h + 0.03), z]; }, { out: (x, y) => [x - x0, y - 0.55, 0] }), k.accent);
    add("trim", place(new THREE.CircleGeometry(0.122, 18, 0, Math.PI), [x0, topY(x0, 0.27) - 0.02, 0.272], [0, Math.PI, 0], [1, 1.2, 1]), navy);
    k.rod("metal", steps(0, Math.PI, 8).map((a) => [x0 + Math.cos(a) * 0.085, topY(x0, 0.31) + 0.1 + Math.sin(a) * 0.15, 0.33]), 0.017, CHROME, 16);
    k.stripe(x0 - 0.03, x0 + 0.03, 0.34, 0.74, cream, (x, z) => { const t = (z - 0.27) / 0.63, w = 0.125 * Math.sqrt(1 - t ** 2.4) * (1 - 0.25 * t), q = Math.min(1, Math.abs(x - x0) / w); return topY(x0, z) - 0.03 + (1 - q * q) ** 0.4 * (0.15 * (1 - t ** 1.7) + 0.03); });
    // Trumpets stand in a black engine bay.
    for (let i = 0; i < 3; i++) add("metal", place(lathe([[0.019, 0], [0.019, 0.075], [0.024, 0.098], [0.038, 0.114], [0.035, 0.117], [0.016, 0.09]], 14), [s * 0.055, topY(0, 0.5) + 0.004, 0.44 + i * 0.105], [0.16, 0, -s * 0.14]), i % 2 ? GOLD : CHROME);
    k.halo(s * 0.43, 0.535, rear + 0.016, 0.076); k.halo(s * 0.272, 0.535, rear + 0.016, 0.06, AMBER);
    k.thruster(s * 0.225, 0.29, 1.135, 0.098, "#ff8a1f");
    k.lamp("head", s * 0.385, 0.42, k.faceZ(0.385, 0.42, -1) - 0.004, 0.074, -1, LENS, CORE, 1.15, 0.85); k.lamp("head", s * 0.235, 0.425, k.faceZ(0.235, 0.425, -1) - 0.006, 0.046, -1, LENS, CORE);
    k.slab("trim", [0.17, 0.09, 0.05], [s * 0.4, 0.27, front + 0.06], INK); k.brick("head", [0.1, 0.016, 0.02], [s * 0.4, 0.27, front + 0.032], LENS, [0, 0, s * 0.2]);
    k.slab("trim", [0.03, 0.3, 0.075], [s * 0.27, 0.9, 0.99], navy, [-0.28, 0, 0], 0.012);
    k.slab("trim", [0.11, 0.05, 0.018], [s * 0.55, 0.3, -1.06], navy, [0.3, -s * 0.5, s * 0.25]);
    k.louvres(s * 0.45, -0.77, 4, 0.13, 0.05); k.deckScrew(s * 0.2, -0.92); k.deckScrew(s * 0.2, 0.84); k.towHook(s * 0.52, 0.42, rear + 0.01);
  });
  k.slab("trim", [0.24, 0.026, 0.36], [0, topY(0, 0.54) + 0.002, 0.545], "#22252d", [0.05, 0, 0]);
  k.slab("trim", [0.97, 0.18, 0.03], [0, 0.535, rear], INK); k.plate(0.535, rear + 0.02, 0.22);
  for (const y of [0.465, 0.605]) k.brick("metal", [0.94, 0.01, 0.014], [0, y, rear + 0.017], CHROME);
  k.diffuser(1.1, 0.74); k.splitter(0.155, 0.5, navy);
  k.grille(0.3, front + 0.012, 0.46, 0.13, 3);
  k.badge((u, v, l) => [u, topY(u, -0.66 - v) + l, -0.66 - v], () => [0, 1, 0], 0.15);
  k.checker(10, 2, (u, v) => { const x = lerp(-0.42, 0.42, u); return [x, topY(x, 0.94 + v * 0.085) + 0.006, 0.94 + v * 0.085]; }, () => [0, 1, 0], [navy, cream]);
  skirts(k, navy, cream); sideBadge(k, 0, 0.385, 0.14);
  k.wing(1.24, 0.25, [0, 1.055, 1.01], k.accent, navy);
}

// Bolt: desert buggy. Exposed cage, a lamp bar and a full-size spare strapped to the tail.
function bolt(k) {
  const { add, both, hues: [sun, lemon], topY, spec: { front, rear } } = k;
  const tubeIn = (line, r = 0.021, segments) => k.rod("paint", line, r, CREAM, segments);
  const hoop = (w, h, z0, z1, top) => [[-w, topY(w, z0) - 0.02, z0], [-w * 0.95, lerp(h, top, 0.7), lerp(z0, z1, 0.6)], [-w * 0.72, top, z1], [0, top + 0.006, z1], [w * 0.72, top, z1], [w * 0.95, lerp(h, top, 0.7), lerp(z0, z1, 0.6)], [w, topY(w, z0) - 0.02, z0]];
  tubeIn(hoop(0.43, 0.64, -0.36, -0.1, 1.06), 0.022, 34); tubeIn(hoop(0.45, 0.62, 0.42, 0.38, 1.1), 0.022, 34);
  both((s) => {
    tubeIn([[s * 0.31, 1.06, -0.1], [s * 0.33, 1.1, 0.14], [s * 0.32, 1.1, 0.38]], 0.02, 8);
    tubeIn([[s * 0.35, 1.07, 0.39], [s * 0.4, 0.86, 0.66], [s * 0.45, topY(0.45, 0.92), 0.92]], 0.02, 10);
    tubeIn([[s * 0.43, 0.83, 0.4], [s * 0.46, 0.8, 0.05], [s * 0.43, 0.8, -0.265]], 0.017, 10);
    for (const [x, y, z] of [[0.32, 1.1, 0.38], [0.31, 1.06, -0.1], [0.43, 0.83, 0.4]]) add("metal", place(ball(0.03, 10, 7), [s * x, y, z]), CHROME);
    k.flow(s, (t) => 0.5 + 0.12 * t, (t) => 0.72 + 0.1 * t, -1.0, 0.98, sun); k.flow(s, (t) => 0.75 + 0.1 * t, (t) => 0.78 + 0.1 * t, -1.0, 0.98, CREAM);
    k.slab("trim", [0.2, 0.235, 0.036], [s * 0.455, 0.475, rear + 0.006], INK);
    k.lamp("tail", s * 0.455, 0.535, rear + 0.03, 0.058, 1, RED, HOT); k.lamp("tail", s * 0.455, 0.41, rear + 0.03, 0.042, 1, "#e8650f", "#ffe08a");
    k.thruster(s * 0.2, 0.345, 1.135, 0.096, "#35e0ff");
    k.slab("trim", [0.2, 0.19, 0.04], [s * 0.42, 0.47, front + 0.004], INK); k.lamp("head", s * 0.42, 0.47, front - 0.016, 0.078, -1, LENS, CORE);
    for (const x of [0.085, 0.24]) k.lamp("head", s * x, 1.115, -0.13, 0.06, -1, LENS, CORE);
    k.slab("trim", [0.2, 0.16, 0.016], [s * 0.53, 0.18, 1.045], sun, [0.12, 0, 0]); k.brick("trim", [0.2, 0.022, 0.02], [s * 0.53, 0.25, 1.05], INK);
    k.rod("metal", [[s * 0.33, 0.2, -1.05], [s * 0.34, 0.27, -1.14], [s * 0.3, 0.56, -1.13], [s * 0.26, 0.62, -1.02]], 0.019, CHROME, 14);
    k.deckScrew(s * 0.33, -0.55); k.deckScrew(s * 0.33, -0.95); k.towHook(s * 0.3, 0.24, -1.13);
    // Jerry cans behind the seats.
    k.slab("paint", [0.13, 0.15, 0.1], [s * 0.34, topY(0.34, 0.56) + 0.07, 0.56], lemon, [0, 0, 0], 0.02); k.brick("trim", [0.1, 0.02, 0.104], [s * 0.34, topY(0.34, 0.56) + 0.08, 0.56], INK);
  });
  for (const y of [0.34, 0.54]) k.rod("metal", [[-0.33, y, -1.14], [0, y, -1.15], [0.33, y, -1.14]], 0.017, CHROME, 8);
  // Spare leans on the deck, tread and rim toward the chase camera.
  const [rubber, rim] = wheelParts("steel", k.accent, lemon), lean = new THREE.Matrix4().makeTranslation(0, 0.755, 0.87).multiply(new THREE.Matrix4().makeRotationX(-0.42)).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(0.8, 0.84, 0.84));
  k.bin.trim.push(rubber.applyMatrix4(lean)); k.bin.metal.push(rim.applyMatrix4(lean));
  for (const a of [Math.PI / 4, -Math.PI / 4]) k.brick("trim", [0.45, 0.03, 0.012], [0, 0.8, 0.974], sun, [-0.42, 0, a]);
  k.slab("trim", [0.62, 0.13, 0.03], [0, 0.515, rear], INK); k.plate(0.515, rear + 0.02, 0.24);
  k.diffuser(1.08, 0.66, 0.18, 4); k.grille(0.45, front, 0.5, 0.15, 3); k.splitter(0.19, 0.5, sun, 0.03);
  k.badge((u, v, l) => [u, topY(u, -0.72 - v) + l, -0.72 - v], () => [0, 1, 0], 0.17, sun);
  skirts(k, sun, CREAM); sideBadge(k, 0, 0.4, 0.14);
}

// Pop: chopped party van. Driver through the sunroof, roof wing, booster pods under twin doors.
function pop(k) {
  const { add, both, topY, hues: [cherry, blue], spec: { front, rear }, cabin } = k, roof = cabin.roofY;
  both((s) => {
    k.flow(s, 0.97, 1.3, -1.0, 1.0, CREAM, 0.005, 26); k.flow(s, 1.02, 1.12, -1.0, 1.0, cherry, 0.007, 26);
    k.slab("metal", [0.155, 0.235, 0.034], [s * 0.455, 0.5, rear + 0.002], CHROME);
    k.halo(s * 0.455, 0.555, rear + 0.022, 0.056); k.lamp("tail", s * 0.455, 0.438, rear + 0.022, 0.044, 1, "#ef6c12", "#ffd05a");
    k.thruster(s * 0.225, 0.275, 1.135, 0.1, "#ff4fa0");
    k.lamp("head", s * 0.375, 0.46, front + 0.006, 0.095, -1, LENS, CORE);
    k.slab("trim", [0.026, 0.14, 0.11], [s * 0.3, 0.955, 0.98], blue, [-0.3, 0, 0], 0.01);
    // Chrome side pipes with a heat shield.
    k.rod("metal", [[s * 0.5, 0.22, -0.36], [s * 0.6, 0.2, -0.3], [s * 0.615, 0.19, 0], [s * 0.6, 0.2, 0.28]], 0.034, CHROME, 16, 9);
    for (let i = 0; i < 5; i++) k.brick("trim", [0.02, 0.018, 0.05], [s * 0.644, 0.2, -0.2 + i * 0.1], INK);
    for (const y of [0.41, 0.58]) k.slab("metal", [0.04, 0.024, 0.022], [s * 0.34, y, rear + 0.01], CHROME);
    k.slab("metal", [0.022, 0.08, 0.022], [s * 0.035, 0.52, rear + 0.014], CHROME);
    k.star((u, v) => [s * (k.sideX(0.335 + v, 0.19 - s * u) + 0.007), 0.335 + v, 0.19 - s * u], () => [s, 0, 0], 0.062, blue);
    k.star((u, v) => [s * (k.sideX(0.335 + v, -0.22 - s * u) + 0.007), 0.335 + v, -0.22 - s * u], () => [s, 0, 0], 0.062, blue);
    k.rod("trim", [[s * 0.5, 0.66, -0.58], [s * 0.57, 0.69, -0.6], [s * 0.62, 0.72, -0.6]], 0.012, INK, 5); add("paint", place(ball(0.055, 12, 8), [s * 0.64, 0.735, -0.6], [0, 0, 0], [1, 0.72, 0.62]), cherry); add("metal", place(ball(0.045, 12, 7), [s * 0.64, 0.735, -0.578], [0, 0, 0], [0.9, 0.66, 0.34]), CHROME);
    k.towHook(s * 0.36, 0.4, rear + 0.014);
  });
  k.rod("trim", [[0, 0.39, rear + 0.002], [0, 0.5, rear + 0.002], [0, 0.63, rear + 0.002]], 0.006, INK, 4, 4);
  k.plate(0.435, rear + 0.014, 0.2);
  both((s) => { k.slab("paint", [0.2, 0.2, 0.014], [s * 0.245, 0.51, rear + 0.002], CREAM); k.star((u, v) => [s * 0.245 + u, 0.515 + v, rear + 0.0105], () => [0, 0, 1], 0.066, cherry); });
  // Bonnet: cherry chevrons and a chrome-lipped air scoop.
  both((s) => { for (const [a, color] of [[0.0, cherry], [0.1, CREAM]]) add("paint", grid(steps(0, 0.3, 8), [0, 0.07], (x, d) => { const z = -1.02 + a + d + x * 0.42; return [s * x, topY(x, z) + 0.006, z]; }, { out: () => [0, 1, 0] }), color); });
  for (const x of [-0.17, 0, 0.17]) k.ledBar(x - 0.07, x + 0.07, roof(x, 0.92) + 0.016, 1.016, 0.036, 3);
  k.slab("trim", [0.56, 0.055, 0.09], [0, roof(0, 0.92) + 0.014, 0.965], INK);
  k.badge((u, v, l) => [u, roof(u, 0.62 - v) + l, 0.62 - v], () => [0, 1, 0], 0.19, cherry);
  k.checker(12, 2, (u, v) => { const x = lerp(-0.4, 0.4, u), z = -0.53 + v * 0.1; return [x, roof(x, z) + 0.006, z]; }, () => [0, 1, 0], [cherry, CREAM]);
  k.diffuser(1.09, 0.72); k.splitter(0.165, 0.54, cherry, 0.035);
  k.grille(0.335, front - 0.002, 0.44, 0.1, 2);
  const line = steps(-1, 1, 12).map((t) => [t * 0.5, 0.235, Math.max(-1.135, k.faceZ(t * 0.5, 0.3, -1) - 0.02)]);
  k.rod("metal", line, 0.027, CHROME, 20, 8);
  k.badge((u, v, l) => [-u, 0.5 + v, front - 0.002 - l], () => [0, 0, -1], 0.07, cherry);
  sideBadge(k, -0.01, 0.37, 0.12);
  k.wing(1.16, 0.22, [0, 1.03, 1.02], CREAM, cherry, 0.15);
}

// Jet: salt-flat rocket. Twin nacelles burn above the deck, with canted tail fins.
function jet(k) {
  const { add, both, hues: [mint, gold], topY, spec: { front, rear, cockpit: pit } } = k;
  k.stripe(-0.1, 0.1, front + 0.07, pit.z - pit.rz * 1.36, mint); for (const s of [-1, 1]) k.stripe(s * 0.135 - 0.012, s * 0.135 + 0.012, front + 0.09, pit.z - pit.rz * 1.36, CREAM);
  both((s) => {
    const x = s * 0.335, y = 0.685, pod = (profile, n = 20) => place(lathe(profile, n), [x, y, 0], [Math.PI / 2, 0, 0]);
    add("paint", pod([[0.1, 0.27], [0.126, 0.3], [0.142, 0.42], [0.146, 0.62], [0.134, 0.86], [0.112, 1.0]], 22), k.accent);
    add("paint", pod([[0.1455, 0.5], [0.1485, 0.52], [0.1485, 0.64], [0.1455, 0.66]], 22), mint); add("paint", pod([[0.143, 0.69], [0.147, 0.7], [0.1455, 0.73], [0.14, 0.74]], 22), CREAM);
    add("metal", place(new THREE.TorusGeometry(0.108, 0.02, 7, 22), [x, y, 0.275]), CHROME);
    add("trim", place(new THREE.CircleGeometry(0.104, 18), [x, y, 0.3], [0, Math.PI, 0]), "#0c0b10");
    for (let i = 0; i < 9; i++) { const a = i * TAU / 9; k.brick("metal", [0.085, 0.026, 0.008], [x + Math.cos(a) * 0.055, y + Math.sin(a) * 0.055, 0.285], STEEL, [0.5, 0, a]); }
    add("metal", place(new THREE.ConeGeometry(0.032, 0.07, 12), [x, y, 0.262], [-Math.PI / 2, 0, 0]), gold);
    k.slab("trim", [0.07, 0.16, 0.42], [x, 0.545, 0.62], "#211b2c", [0, 0, 0], 0.02);
    k.thruster(x, y, 1.1, 0.112, "#2dffb0", 0.16);
    const fin = new THREE.Shape(); fin.moveTo(0.52, 0); fin.bezierCurveTo(0.68, 0.06, 0.8, 0.2, 0.9, 0.31); fin.quadraticCurveTo(1.0, 0.36, 1.03, 0.3); fin.bezierCurveTo(1.02, 0.18, 0.99, 0.08, 0.94, 0);
    const blade = (d, scale) => { const g = new THREE.ExtrudeGeometry(fin, { depth: d, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 7 }); g.translate(-0.8, 0, -d / 2); g.scale(scale, scale, 1); g.translate(0.8, 0, 0); return place(g, [s * 0.435, 0.745, 0], [0, -Math.PI / 2, 0]).applyMatrix4(new THREE.Matrix4().makeTranslation(s * 0.435, 0.745, 0).multiply(new THREE.Matrix4().makeRotationZ(-s * 0.38)).multiply(new THREE.Matrix4().makeTranslation(-s * 0.435, -0.745, 0))); };
    add("paint", blade(0.018, 1), mint); add("paint", blade(0.03, 0.62), k.accent);
    k.ledBar(s * 0.17, s * 0.47, 0.465, rear + 0.016, 0.062, 5); k.lamp("head", s * 0.4, 0.43, k.faceZ(0.4, 0.43, -1) - 0.012, 0.07, -1, LENS, CORE, 1.1, 0.9);
    k.rod("metal", [[s * 0.4, 0.3, -0.38], [s * 0.55, 0.24, -0.28], [s * 0.575, 0.2, 0], [s * 0.57, 0.2, 0.28]], 0.032, CHROME, 18, 9);
    k.louvres(s * 0.42, -0.52, 4, 0.11, 0.045); k.flow(s, 0.62, 0.72, -1.0, 0.3, gold); k.deckScrew(s * 0.25, -0.9); k.towHook(s * 0.28, 0.345, rear + 0.02);
  });
  k.slab("trim", [0.98, 0.115, 0.03], [0, 0.465, rear + 0.002], INK); k.plate(0.465, rear + 0.02, 0.22);
  // Headrest spine with a gold crest.
  add("paint", grid(steps(0, 1, 12), steps(0, Math.PI, 12), (t, a) => { const z = lerp(0.27, 0.98, t), w = 0.11 * Math.sqrt(1 - t ** 2.2) * (1 - 0.3 * t); return [Math.cos(a) * w, topY(0, z) - 0.03 + Math.sin(a) ** 0.8 * (0.03 + 0.15 * (1 - t ** 1.8)), z]; }, { out: (x, y) => [x, y - 0.5, 0] }), k.accent);
  k.louvres(0, 0.4, 4, 0.1, 0.07, (x, z) => topY(0, z) + 0.15 * (1 - ((z - 0.27) / 0.71) ** 1.8) - 0.004, gold);
  add("metal", place(new THREE.TorusGeometry(0.1, 0.02, 8, 28), [0, 0.345, front - 0.004], [0, 0, 0], [2, 0.84, 1]), CHROME);
  add("trim", place(new THREE.CircleGeometry(0.1, 24), [0, 0.345, front - 0.003], [0, Math.PI, 0], [2, 0.84, 1]), "#08080a");
  for (const x of [-0.13, -0.065, 0, 0.065, 0.13]) k.brick("metal", [0.013, 0.13, 0.013], [x, 0.345, front - 0.01], CHROME);
  k.diffuser(1.1, 0.72, 0.18); k.splitter(0.15, 0.44, mint, 0.02);
  k.badge((u, v, l) => [u, topY(u, -0.64 - v) + l, -0.64 - v], () => [0, 1, 0], 0.15, gold);
  sideBadge(k, 0, 0.375, 0.125);
  k.wing(0.74, 0.2, [0, 0.93, 0.98], k.accent, gold, 0.1);
}

export const DRESS = { zip, bolt, pop, jet };
