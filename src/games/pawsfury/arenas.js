import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bake, batch, breeze, cull, group, surface } from "./assets.js";
import { translucent } from "../../pbr-craft.js";
import { galleon } from "./galleon.js";
import { pads, tiles, shockPeriod, shockWarning, tileRadius, halfDepth as D, halfWidth as W } from "./roster.js";

const tau = Math.PI * 2,
  gold = 0xffb436,
  navy = 0x272140,
  red = 0xc52c1c;
const sides = [-1, 1];
function mesh(root, geo, mat, x, y, z) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  root.add(m);
  return m;
}
/** Lights for a room. Fighters and decks use them live. Distant scenery bakes them in. */
export const lighting = (id) =>
  id === "neon-dojo"
    ? {
        key: { color: 0xffdefd, power: 2.05, at: [-4, 8, 5] },
        rim: { color: 0x00eaff, power: 2.51, at: [2, 4, -6] },
        sky: 0xb9dcff, ground: 0x933bb1, fill: 1.47, fog: 0x61278f, haze: 0.03,
      }
    : id === "sky-galleon"
      ? {
          key: { color: 0xffefd0, power: 2.2, at: [-4, 8, 5] },
          rim: { color: 0xffc070, power: 2.6, at: [2, 4.4, -6] },
          sky: 0xfff6e6, ground: 0x6fb4c6, fill: 1.5, fog: 0xffe3b0, haze: 0.013,
        }
      : {
          key: { color: 0xffedcc, power: 2.05, at: [-4, 8, 5] },
          rim: { color: 0xffae71, power: 2.51, at: [2, 4, -6] },
          sky: 0xfff4ee, ground: 0xb7708a, fill: 1.47, fog: 0xff9476, haze: 0.029,
        };
// One draw for the whole backdrop: a five-stop gradient and the sun's disc. It fills in last,
// so only pixels nothing else covered pay for it.
function sky(root, colors, sun, radius, streaks) {
  const color = (c) => new T.Color(c);
  const m = mesh(
    root,
    new T.SphereGeometry(165, 12, 8),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { stops: { value: colors.map(color) }, sun: { value: color(sun) }, radius: { value: radius }, streaks: { value: streaks } },
      vertexShader: `varying vec3 at;
        void main() { at = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 at;
        uniform vec3 stops[5], sun;
        uniform float radius, streaks;
        void main() {
          float y = normalize(at).y;
          vec3 c = mix(stops[0], stops[1], smoothstep(-.66, -.2, y));
          c = mix(c, stops[2], smoothstep(-.27, .06, y));
          c = mix(c, stops[3], smoothstep(.04, .27, y));
          c = mix(c, stops[4], smoothstep(.2, .59, y));
          // The sun hangs at a fixed spot behind the arena, so it shifts as the camera moves.
          vec3 ray = at - cameraPosition;
          vec2 p = cameraPosition.xy + ray.xy * ((-49. - cameraPosition.z) / ray.z) - vec2(0., 6.8);
          float d = ray.z < 0. ? length(p) : 1e3;
          if (streaks > 0.) {
            float wisp = sin(y * 46. + sin(at.x * .021) * 2.4) * sin(y * 19. - at.x * .013 + 1.);
            c = mix(c, vec3(1., .93, .78), .3 * smoothstep(.25, .95, wisp) * smoothstep(-.03, .05, y) * smoothstep(.5, .12, y));
            c += vec3(.26, .15, .03) * exp(-d * .08);
          }
          c = mix(sun, c, smoothstep(-.5, .5, (d - radius) / max(fwidth(d), 1e-4)));
          // Warm the low sky around the disc, fading into each arena's own haze.
          c += sun * .24 * exp(-.075*d) * (1. - smoothstep(.03, .4, abs(y)));
          // Keep the sunset saturated through the film roll-off.
          c = mix(vec3(dot(c, vec3(.25, .65, .1))), c, 1.22);
          gl_FragColor = vec4(max(c, 0.), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
    0, 0, 0,
  );
  m.name = "Sky";
  m.renderOrder = 2;
}
/** Banks of cloud as one shell: faces buried inside a neighbour are never built. */
function clouds(c, puffs, high) {
  const probe = new T.Vector3();
  const [close, far] = [high ? [14, 10] : [10, 7], high ? [12, 8] : [10, 7]].map((n) => new T.SphereGeometry(1, ...n));
  for (const p of puffs) {
    // Banks at the back, and those rolling past beneath the hull, need less detail.
    const shape = p[2] < -13 || p[1] < -8 ? far : close,
      { position, normal } = shape.attributes,
      { index } = shape;
    const near = puffs.filter((q) => q !== p && Math.abs(q[0] - p[0]) < q[3] + p[3] && Math.abs(q[1] - p[1]) < q[4] + p[4] && Math.abs(q[2] - p[2]) < q[5] + p[5]);
    const hidden = (i) => {
      probe.fromBufferAttribute(position, i);
      const x = p[0] + probe.x * p[3], y = p[1] + probe.y * p[4], z = p[2] + probe.z * p[5];
      return near.findIndex((q) => ((x - q[0]) / q[3]) ** 2 + ((y - q[1]) / q[4]) ** 2 + ((z - q[2]) / q[5]) ** 2 < 0.97);
    };
    const inside = Array.from({ length: position.count }, (_, i) => hidden(i)),
      order = [];
    for (let i = 0; i < index.count; i += 3) {
      const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (inside[face[0]] < 0 || inside[face[0]] !== inside[face[1]] || inside[face[0]] !== inside[face[2]]) order.push(...face);
    }
    if (!order.length) continue;
    const g = new T.BufferGeometry();
    g.setAttribute("position", position);
    g.setAttribute("normal", normal);
    g.setIndex(order);
    c.add(g, p[6], ...p.slice(0, 6));
  }
}
function pagoda(b, x, y, z, r, levels) {
  for (let n = 0; n < levels; n++) {
    const w = r * (1 - n * 0.112),
      h = y + n * r * 0.85;
    b.add("cube", 0x952434, x, h, z, w * 1.22, r * 0.81, w * 1.22);
    for (let j = -2; j <= 2; j++) b.add("cube", 0xffae49, x + j * 0.196 * w, h, z + w * 0.62, 0.115 * w, 0.38 * r, 0.03);
    for (let j = 0; j < 6; j++) {
      const s = 1 - j * 0.103;
      b.add("cube", j === 0 ? gold : navy, x, h + r * (0.416 + j * 0.067), z, w * 2 * s, 0.086 * r, w * 2 * s);
    }
    for (const i of sides) b.add("cube", navy, x + i * w * 0.94, h + r * 0.521, z, w * 0.38, 0.11 * r, w * 2, 0.0, 0, i * 0.45);
  }
  b.add("spike", gold, x, y + r * (levels * 0.85 + 0.25), z, 0.086 * r, 1.1 * r, 0.086 * r);
}

function lantern(root, neon) {
  const l = batch(root, "Silk lanterns", true);
  l.add("puff", neon ? 0x3bfffe : 0xff4024, 0, -0.42, 0, 0.235, 0.361, 0.235);
  l.add("puff", neon ? 0xffffff : 0xffcb54, 0, -0.42, 0, 0.241, 0.267, 0.241);
  for (let j = -3; j <= 3; j++) {
    const r = 0.238 * Math.sqrt(1 - (j * 0.25) ** 2);
    l.add("hex", j % 3 === 0 ? navy : neon ? 0x5362fb : 0xff6a29, 0, -0.42 + j * 0.09, 0, r + 0.008, 0.022, r + 0.008);
  }
  l.add("drum", navy, 0, -0.416, 0, 0.1, 0.83, 0.1);
  l.add("spike", gold, 0, -0.94, 0, 0.057, 0.32, 0.057);
  return l.build();
}
// One draw for a row of identical pieces.
function copies(source, count) {
  const m = new T.InstancedMesh(source.geometry, source.material, count);
  m.name = source.name;
  m.frustumCulled = false;
  source.parent.add(m);
  source.removeFromParent();
  return m;
}

/** Sunlit crowns, gold edges towards the sun and turquoise bellies, melting into the haze with distance. */
function paint({ attributes: { position, normal, color } }) {
  const crown = new T.Color(0xfffaf0), side = new T.Color(0xffc987), belly = new T.Color(0x7fb6dc), deep = new T.Color(0x4fb8d6), haze = new T.Color(0xffdc9c);
  const c = new T.Color(), n = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i);
    const far = T.MathUtils.smoothstep(-position.getZ(i), 9, 34),
      low = T.MathUtils.smoothstep(-position.getY(i), 5, 12);
    c.copy(belly).lerp(crown, T.MathUtils.smoothstep(n.y * 0.92 + n.z * 0.2 - n.x * 0.3, -0.12, 0.86));
    c.lerp(side, 0.8 * T.MathUtils.smoothstep(-n.z * 0.75 + n.y * 0.3 + n.x * 0.3, 0.3, 0.95));
    c.lerp(deep, 0.42 * low * (1 - 0.55 * Math.max(0, n.y)));
    c.lerp(haze, 0.6 * far);
    color.setXYZ(i, c.r, c.g, c.b);
  }
}
/** A pool of low sun across the planks, falling off into the corners. */
function sunlight(wood, low) {
  const { position } = wood.geometry.attributes,
    rgb = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / W, y = position.getY(i) / D,
      k = Math.exp(-((x + 0.12 - y * 0.2) ** 2) * 1.5 - (y - 0.2) ** 2 * 1.2),
      edge = 1 - 0.3 * Math.max(Math.abs(x), Math.abs(y)) ** 5;
    if (!low) rgb.push(1, 1, 1);
    else rgb.push((0.94 + 0.62 * k) * edge, (0.9 + 0.5 * k) * edge, (0.92 + 0.3 * k) * edge);
  }
  wood.geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
}

export function arena(root, id, high, detail, sun) {
  const light = lighting(id);
  const ship = id === "sky-galleon",
    neon = id === "neon-dojo";
  const trim = neon ? 0x1bf2fd : gold,
    accent = neon ? 0xf339ba : ship ? 0x147486 : red;
  const floor = group(root, "Court"),
    b = batch(root, "Horizon", false, true),
    f = batch(floor, "Inlay", false, true);
  const cloud = group(root, "Cloud sea"),
    c = batch(cloud, "Nimbus");
  const lamps = [],
    shocks = [];
  sky(
    root,
    neon
      ? [0x201047, 0x201047, 0xdd378a, 0x50208a, 0x101038]
      : ship
        ? [0x23a9cf, 0x7fdbe0, 0xffe0a0, 0x8fe3da, 0x1fa3cb]
        : [0x90487e, 0x90487e, 0xffc579, 0xff614b, 0x722d87],
    neon ? 0xff609f : ship ? 0xfff0bd : 0xfff5ba,
    neon ? 6.1 : 5.4,
    ship ? 1 : 0,
  );
  const puffs = [];
  if (neon) for (let j = 0; j < 6; j++) b.add("cube", 0x752576, 0, 2.6 + j * 0.84, -48, 12, 0.44 - 0.056 * j, 0.1);
  for (let j = 0; j < (high ? 46 : 26); j++) {
    // Gaps in the galleon's cloud sea let the turquoise depths through.
    if (ship && j % 3 === 1) continue;
    const t = j * 2.39996,
      x = Math.sin(t) * (12 + j * 0.59),
      z = -6 - Math.abs(Math.cos(t)) * (9 + j * 0.56);
    const h = (neon ? 7 : 3) + Math.sin(j * 79) * 3;
    if (neon) {
      b.add("cube", 0x27154b, x, h - 9, z, 3.7, 16, 3.2);
      for (let i = 0; i < 11; i++) b.add("cube", i % 4 ? 0x9144ce : trim, x, h - 1.42 - i * 0.67, z + 1.61, 2.9, 0.123, 0.03);
      b.add("cube", accent, x - 1.82, h - 9, z + 1.62, 0.1, 16, 0.03);
    } else {
      if (!ship) b.add("spike", 0x713764, x * 1.8, -10, z * 1.8, 8, 22 + h * 3, 8);
      for (let i = -2; i <= 2; i++)
        puffs.push([x + i * 1.86, h * 0.5 - (ship ? 4.9 : 3.6) + Math.cos(i), z, 2.9, 1.9 - 0.4 * Math.abs(i), 2, 0xffc094]);
    }
  }
  if (ship)
    // More cloud rolls past below, on both sides and under the hull.
    for (let j = 0; j < (high ? 30 : 16); j++) {
      const t = j * 2.39996,
        x = Math.sin(t) * (11 + j * 0.5),
        z = 7 + Math.cos(t) * 9;
      for (let i = -1; i <= 1; i++)
        puffs.push([x + i * 2.3, -10.5 + Math.sin(j * 7) * 1.6 + Math.cos(i * 1.3) * 0.8, z + Math.sin(j + i) * 0.8, 3.1 - 0.4 * Math.abs(i), 1.7 - 0.35 * Math.abs(i), 2.5, 0xffffff]);
    }
  if (!neon) clouds(c, puffs, high);
  if (!ship && !neon) {
    for (const i of sides) {
      pagoda(b, i * 12.5, 0, -17, 2.95, 4);
      pagoda(b, i * 24, -1, -33, 3.2, 5);
      // Torii frame and curled eaves
      b.add("drum", red, i * 6.75, 2.47, -6.25, 0.31, 6.55, 0.31);
      for (const y of [0.25, 1.1, 4, 5.57]) b.add("drum", gold, i * 6.75, y, -6.25, 0.349, 0.15, 0.349);
      b.add("cube", navy, i * 8.41, 5.96, -6.25, 2.35, 0.344, 0.95, 0, 0, i * 0.28);
      b.add("cube", 0x502447, i * 8.7, 0.6, -4.8, 0.54, 6, 0.54, 0, 0, -i * 0.27);
      for (let j = 0; j < 15; j++) {
        const x = i * (8.7 + 0.91 * Math.cos(j * 2.1)),
          y = 2.6 + Math.sin(j) * 1.84;
        b.add("puff", j % 3 ? 0xff647a : 0xffb28c, x, y, -5.33 + Math.sin(j) * 0.45, 1.44, 0.73, 1.36, 0, 0, 0, .26);
      }
    }
    b.add("cube", red, 0, 4.37, -6.25, 16.3, 0.34, 0.47);
    b.add("cube", red, 0, 5.36, -6.25, 16.6, 0.46, 0.74);
    b.add("cube", navy, 0, 5.652, -6.25, 15.18, 0.35, 0.94);
    b.add("cube", gold, 0, 5.079, -6.25, 16.6, 0.077, 0.76);
    b.add("cube", navy, 0, 4.8, -5.91, 1.04, 1.22, 0.23);
    b.add("gem", gold, 0, 4.8, -5.76, 0.394, 0.445, 0.076);
  }
  if (ship) {
    galleon(f);
    // Sister ships drift in convoy, clear of the sails.
    for (const [x, y, z, r] of [[-19, 0.4, -21, 2.3], [20.5, -1.4, -25, 2.1], [2.6, -7.2, -30, 1.7]]) {
      b.add("orb", 0xf0573f, x, y, z, r * 1.5, r, r);
      for (const k of [-0.55, 0, 0.55]) b.add("orb", creamColor, x + k * r * 1.5, y, z, r * 0.2, r * (1.03 - k * k * 0.5), r * (1.03 - k * k * 0.5));
      b.add("orb", 0x8a4a2c, x, y - r * 1.42, z, r * 0.8, r * 0.3, r * 0.36);
      b.add("cube", gold, x, y - r * 1.27, z, r * 1.5, r * 0.08, r * 0.7);
      b.add("spike", gold, x - r * 1.5, y, z, r * 0.4, r * 0.7, r * 0.08, 0, 0, -Math.PI / 2);
    }
  }
  if (neon) {
    for (const i of sides)
      for (let j = 0; j < 3; j++) {
        const x = i * (5 + j * 1.5);
        b.add("cube", navy, x, 2.63, -6.91, 1.24, 5.33, 0.193);
        for (const k of sides) b.add("cube", trim, x + k * 0.529, 2.63, -6.79, 0.039, 5.33, 0.05);
        for (let k = 0; k < 4; k++) b.add("gem", accent, x, 1.18 + k, -6.77, 0.39, 0.443, 0.111);
      }
    for (const [x, z] of tiles) {
      shocks.push([x, 0.029, z]);
      for (const i of sides) f.add("cube", trim, x + i * 1.23, 0.053, z, 0.043, 0.016, 2.5);
    }
  }
  // Lantern lines arc down to frame the skyline.
  for (let j = -8; j <= 8; j++) {
    const h = 2.87 + 0.024 * j * j;
    b.add("cube", navy, j, h, -5.64, 1.04, 0.032, 0.034, 0, 0, j * 0.048);
    if (j % 2 === 0 && j !== 0) lamps.push(new T.Vector3(j, h, -5.64));
  }
  const silk = copies(lantern(root, neon), lamps.length),
    peg = new T.Object3D();
  silk.renderOrder = -1;
  silk.material.color.setScalar(1.65);
  let panels;
  if (shocks.length) {
    panels = copies(mesh(floor, new T.BoxGeometry(2 * tileRadius, 0.019, 2 * tileRadius), new T.MeshBasicMaterial({ color: accent }), 0, 0, 0), shocks.length);
    shocks.forEach((at, i) => panels.setMatrixAt(i, new T.Matrix4().makeTranslation(...at)));
  }
  // Hang two silk pennants from bamboo staves. A common sway attribute
  // keeps the hems, blossom crowns and ship's canvas in their original batches.
  if (!ship) for (const side of sides) {
    const x = side * 5.1;
    b.add("drum", 0x995222, x, 1.92, -6.1, .047, 4.3, .047);
    b.add("drum", gold, x, 4.05, -5.94, .046, 1.03, .046, 0, 0, Math.PI / 2);
    for (const [w, h, y, z, color] of [[.86, 1.84, 3.12, -5.8, accent], [.76, .06, 2.34, -5.78, trim], [.36, .36, 3.05, -5.77, trim]]) {
      const cloth = new T.PlaneGeometry(w, h, 4, 8);
      const points = cloth.attributes.position;
      if (w === h) cloth.rotateZ(Math.PI / 4);
      cloth.setAttribute("sway", new T.Float32BufferAttribute(Array.from({ length: points.count }, (_, j) => (4.05 - y - points.getY(j)) * .45), 1));
      b.add(cloth, color, x, y, z);
    }
  }
  const horizon = cull(b.build()), scenery = [], wind = [];
  if (ship) scenery.push(bake(horizon, light));
  else {
    wind.push(breeze(horizon));
    detail(horizon.material, "cloth", { project: "position.xy", bump: .18, cavity: .28, rough: .4 });
    translucent(horizon.material, { sun, tint: neon ? 0xff96ed : 0xffad77, thin: .42, mask: "vThin" });
  }
  if (!neon) {
    const bank = cull(c.build());
    if (ship) paint(bank.geometry);
    scenery.push(ship ? bank : bake(bank, light));
    if (ship) {
      bank.material.dispose();
      // The sky's own haze is painted in, so the fog must not grey it again.
      bank.material = new T.MeshBasicMaterial({ vertexColors: true, fog: false });
    }
    bank.renderOrder = 1;
  }
  const deck = surface(ship ? "deck" : "oak", 3.4, 2.22, neon ? 0x544382 : ship ? 0xffd9ae : 0xf7b184);
  deck.vertexColors = true;
  deck.roughness = .52;
  detail(deck, "wood", { project: "uv * vec2(3.4, 2.22)", bump: .28, cavity: .46, rough: .65 });
  const wood = mesh(floor, new T.PlaneGeometry(W * 2, D * 2, ship ? 24 : 1, ship ? 16 : 1), deck, 0, 0, 0);
  wood.receiveShadow = true;
  wood.rotation.x = -Math.PI / 2;
  // The mat goes down first and hides the boards beneath it.
  wood.renderOrder = -1;
  sunlight(wood, ship);
  f.add("cube", navy, 0, -0.42, 0, W * 2, 0.8, D * 2);
  f.add("cube", accent, 0, ship ? -0.18 : -0.27, 0, W * 2 + 0.08, 0.3, D * 2 + 0.08);
  if (ship) f.add("cube", gold, 0, -0.36, 0, W * 2 + 0.16, 0.07, D * 2 + 0.16);
  const slopes = [];
  for (const i of sides) {
    for (let j = 0; j < 3; j++) {
      const inset = 0.1 + j * 0.17;
      f.add("cube", j === 1 ? accent : trim, 0, 0.009, i * (D - inset), W * 2 - inset * 2, 0.021, j === 1 ? 0.27 : 0.062);
      f.add("cube", j === 1 ? accent : trim, i * (W - inset), 0.009, 0, j === 1 ? 0.27 : 0.062, 0.021, D * 2 - inset * 2);
    }
    if (!ship && !neon) {
      slopes.push(new T.BoxGeometry(1.38, 0.32, D * 2).rotateZ(-i * 0.416).translate(i * (W + 0.5), -0.49, 0));
      for (let j = -9; j <= 9; j++) f.add("drum", navy, i * (W + 0.56), -0.34, j * 0.51, 0.088, 1.44, 0.088, 0, 0, i * 1.15);
    }
    for (let j = 0; j < 6; j++) {
      const x = i * (1.4 + j * 1.2);
      f.add("hex", accent, x, 0.318, -D - 0.054, 0.104, 0.77, 0.104);
      f.add("orb", trim, x, 0.716, -D - 0.054, 0.123, 0.1, 0.123);
    }
  }
  if (slopes.length) mesh(floor, mergeGeometries(slopes), detail(surface("tile", 2, 4, 0xb5acd5), "plaster", { scale: 3, bump: .44, cavity: .46 }), 0, 0, 0);
  f.add("cube", accent, 0, 0.48, -D - 0.063, 15.08, 0.136, 0.126);
  for (const r of [2.56, 2.74, 3.03]) f.add(new T.TorusGeometry(r, 0.033, 5, 80), trim, 0, 0.012, 0, 1, 1, 1, Math.PI / 2);
  f.add("drum", neon ? navy : accent, 0, 0.009, 0, 2.54, 0.01, 2.54);
  f.add("orb", trim, 0, 0.019, 0.41, 1.06, 0.007, 0.796);
  for (const i of sides) {
    f.add("orb", trim, i * 0.46, 0.019, -0.891, 0.36, 0.007, 0.541, 0, -i * 0.14);
    f.add("orb", trim, i * 1.31, 0.019, -0.302, 0.33, 0.007, 0.457, 0, -i * 0.52);
  }
  for (const [x, z] of pads) {
    for (const [r, h, color] of [
      [1, 0.175, navy],
      [0.91, 0.213, trim],
      [0.81, 0.248, accent],
      [0.61, 0.256, ship ? navy : trim],
    ])
      f.add("drum", color, x, h / 2, z, r, h, r);
    if (ship) {
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        f.add("hex", trim, x + 0.73 * Math.sin(angle), 0.261, z + 0.73 * Math.cos(angle), 0.061, 0.058, 0.061);
      }
    } else if (!neon) {
      for (let j = 0; j < 12; j++) {
        const angle = (j * Math.PI) / 6;
        f.add("cube", red, x + 0.699 * Math.sin(angle), 0.255, z + 0.699 * Math.cos(angle), 0.043, 0.031, 0.395, 0, angle);
      }
    }
    if (!ship) for (const i of sides) f.add("cube", accent, x + i * 0.174, 0.279, z, 0.48, 0.048, 0.132, 0, -i * 0.72);
  }
  // Nothing under the boards can be seen.
  const below = (v) => v.y < -0.001 && Math.abs(v.x) <= W && Math.abs(v.z) <= D;
  const inlay = cull(f.build(), (...face) => face.every(below));
  if (ship) {
    wind.push(breeze(inlay));
    translucent(inlay.material, { sun, tint: 0xffda99, thin: .34, mask: "vThin" });
  }
  detail(inlay.material, "wood", { project: "position.xz * .35 + position.y * .18", bump: .14, cavity: .26 });
  inlay.receiveShadow = true;
  inlay.renderOrder = -2;
  return {
    floor,
    lamps,
    /** Baked scenery still flares with the room's lights. */
    flare(k) {
      for (const m of scenery) m.material.color.setScalar(1 + 0.6 * k);
    },
    animate(t, s) {
      for (const clock of wind) clock.value = t;
      floor.rotation.z = s.tilt;
      cloud.position.x = 2 * Math.sin(t * 0.13);
      for (let i = 0; i < lamps.length; i++) {
        peg.position.copy(lamps[i]);
        peg.rotation.z = 0.107 * Math.sin(t * 1.9 + i);
        peg.updateMatrix();
        silk.setMatrixAt(i, peg.matrix);
      }
      silk.instanceMatrix.needsUpdate = true;
      // Shock tiles warn for fifty ticks, faster near the end, and flash white as they fire.
      const beat = s.time % shockPeriod;
      panels?.material.color.setHex(
        s.time > 60 && beat < 7 ? 0xffffff : beat >= shockPeriod - shockWarning ? (beat % (beat > 190 ? 6 : 12) > (beat > 190 ? 2 : 6) ? 0xbf1938 : 0x69092c) : 0x4d2584,
      );
    },
  };
}
const creamColor = 0xffecbb;

export function item(kind) {
  const root = group(null, kind);
  const { add, build } = batch(root, "Prize");
  if (kind === "crate" || kind === "chest") {
    const chest = kind === "chest";
    add("cube", chest ? red : 0x995028, 0, 0.465, 0, 0.9, 0.9, 0.9);
    for (const i of sides) {
      add("cube", chest ? gold : 0xffb054, 0, 0.45 + i * 0.411, 0, 0.995, 0.122, 0.995);
      add("cube", gold, i * 0.401, 0.45, 0, 0.089, 0.92, 0.978);
      add("cube", 0xe19842, 0, 0.45, i * 0.46, 0.118, 1.06, 0.086, 0, 0, 0.788);
    }
    add("gem", gold, 0, 0.453, 0.522, 0.206, 0.206, 0.065);
  } else if (kind === "bomb") {
    add("orb", navy, 0, 0.399, 0, 0.419, 0.419, 0.419);
    add("drum", gold, 0, 0.804, 0, 0.101, 0.234, 0.102);
    add("gem", 0xff3916, 0, 0.96, 0, 0.113, 0.172, 0.113);
    for (const i of sides) add("cube", red, 0, 0.449, 0.418, 0.08, 0.413, 0.063, 0, 0, i * 0.81);
  } else if (kind === "star") {
    for (let i = 0; i < 5; i++)
      add(
        "spike",
        gold,
        0.18 * Math.sin((i * tau) / 5),
        0.489 + 0.18 * Math.cos((i * tau) / 5),
        0,
        0.172,
        0.488,
        0.116,
        0,
        0,
        (-i * tau) / 5,
      );
  } else if (kind === "dumpling") {
    add("orb", creamColor, 0, 0.37, 0, 0.374, 0.269, 0.36);
    for (let i = -2; i <= 2; i++) add("knob", whiteColor, 0.089 * i, 0.563, 0, 0.049, 0.11, 0.13, 0, 0, i * 0.38);
  } else {
    add("puff", kind === "disc" ? 0x15f9ff : 0xff49e6, 0, 0.76, 0, 0.347, kind === "disc" ? 0.081 : 0.277, 0.347);
    add("loop", creamColor, 0, 0.76, 0, 0.388, 0.388, 0.388, Math.PI / 2);
  }
  build();
  return root;
}
const whiteColor = 0xffffff;
