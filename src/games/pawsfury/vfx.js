import * as T from "three";
import { hook, inject } from "../../pbr-craft.js";
import { pads, tiles, shockPeriod, shockWarning, tileRadius, rushTicks, rushLock, rushRadius } from "./roster.js";
import { predictRush } from "./sim.js";

const confettiColors = [0xff417a, 0xffd747, 0x40faff, 0xb880ff, 0xfff7c2];
const tau = Math.PI * 2,
  ease = (f) => 1 - (1 - f) ** 3,
  clamp01 = (x) => Math.max(0, Math.min(1, x)),
  // The fight camera always looks down at this pitch, so flat stars can face it.
  PITCH = -0.611;
const SWING = new Set(["light", "aerial"]);
// Seconds on screen. Anything not listed here has no effect of its own.
const lives = {
  hit: 0.34, ko: 0.8, break: 0.42, bounce: 0.4, eat: 0.45, revive: 1, volley: 0.5, spark: 0.26, special: 0.46,
  ultimate: 0.75, twin: 0.7, pound: 0.46, light: 0.24, aerial: 0.27, roll: 0.34, land: 0.32, full: 0.6, call: 0.5,
  stagger: 0.55, respawn: 0.6,
};
const tints = [0xff6620, 0x33faff];
// Fury runs from a fighter's own color to white gold.
const HOT = 0xffe9a0;
const magic = { bao: 0xff7a24, shiba: 0x2ff0ff, kitsune: 0xd07bff, mochi: 0xffd640 };

/** A crescent that fades to black, which additive blending draws as nothing. */
function crescent() {
  const pos = [], rgb = [], index = [], n = 30, sweep = 2.7;
  for (let i = 0; i <= n; i++) {
    const u = i / n, angle = -u * sweep,
      width = 0.4 * Math.sin(Math.PI * (0.06 + 0.94 * (1 - u))) ** 0.55 * (1 - u * 0.55),
      light = (1 - u) ** 1.35;
    for (const [r, k] of [[1.03, 0], [1, 1], [1 - width * 0.42, 0.42], [1 - width, 0]]) {
      pos.push(Math.cos(angle) * r, Math.sin(angle) * r, 0);
      rgb.push(light * k, light * k, light * k);
    }
    if (i < n)
      for (let j = 0; j < 3; j++) {
        const a = i * 4 + j;
        index.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
  }
  return colored(pos, rgb, index);
}
/** A soft shaft of light: brightest along the middle and at the floor. It stands facing the camera. */
function shaft() {
  const pos = [], rgb = [], index = [], n = 12, rows = [[0, 0.15], [0.035, 0.85], [0.3, 0.42], [0.65, 0.14], [1, 0]];
  rows.forEach(([y, k], j) => {
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * 2 - 1,
        v = k * (1 - x * x) ** 2;
      pos.push(x, y, 0);
      rgb.push(v, v, v);
      if (i < n && j < rows.length - 1) {
        const a = j * (n + 1) + i;
        index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
    }
  });
  return colored(pos, rgb, index);
}
/** Comic-book impact star with uneven points. */
function starburst() {
  const pos = [0, 0, 0], index = [], n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * tau,
      r = i % 2 ? 0.52 : [1, 0.76, 0.92, 0.7, 1, 0.8, 0.94, 0.72, 0.98, 0.78, 0.86][i / 2];
    pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    index.push(0, i + 1, ((i + 1) % n) + 1);
  }
  return colored(pos, null, index);
}
function colored(pos, rgb, index) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  if (rgb) g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(index);
  return g;
}

export function upload(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

export function effects(root, high, reduced) {
  const dummy = new T.Object3D(),
    color = new T.Color(),
    meshes = [];
  function batch(geometry, count, material) {
    const m = new T.InstancedMesh(geometry, material, count);
    // Allocate the tint buffer now. Adding it at the first hit would rebuild the shader mid-fight.
    m.setColorAt(0, color.setHex(0xffffff));
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.instanceColor.setUsage(T.DynamicDrawUsage);
    m.frustumCulled = false;
    m.renderOrder = 3;
    m.count = 0;
    root.add(m);
    meshes.push(m);
    return m;
  }
  const flat = () => new T.MeshBasicMaterial({ side: T.DoubleSide, depthWrite: false });
  function glow(options) {
    const m = new T.MeshBasicMaterial({
      side: T.DoubleSide, depthWrite: false, transparent: true, blending: T.AdditiveBlending, fog: false, ...options,
    });
    m.forceSinglePass = true;
    return m;
  }
  const star = batch(new T.OctahedronGeometry(), high ? 620 : 330, flat());
  const ring = batch(new T.RingGeometry(0.934, 1, 48), 72, flat());
  const slash = batch(crescent(), 40, glow({ vertexColors: true }));
  const beam = batch(shaft(), 16, glow({ vertexColors: true }));
  const burst = batch(starburst(), 96, flat());
  const ball = batch(new T.SphereGeometry(1, 9, 7), 170, new T.MeshStandardMaterial({ roughness: 0.58 }));
  const shadow = batch(new T.CircleGeometry(1, 24), 34, new T.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }));
  // Only soften the dark contact discs. The red danger circles in the same
  // batch must keep their exact boundary.
  hook(shadow.material, "contact", shader => {
    shader.vertexShader = "varying vec2 vDisc;\n" + inject(shader.vertexShader, "#include <begin_vertex>", "vDisc = position.xy;");
    shader.fragmentShader = "varying vec2 vDisc;\n" + inject(shader.fragmentShader, "#include <color_fragment>",
      "if (diffuseColor.r < .08) diffuseColor.a *= 1.65 * (1. - smoothstep(.14, 1., length(vDisc)));");
  });
  // The star's centre burns white while the ink outline stays dark.
  hook(burst.material, "impact", shader => {
    shader.vertexShader = "varying vec2 vSpark;\n" + inject(shader.vertexShader, "#include <begin_vertex>", "vSpark = position.xy;");
    shader.fragmentShader = "varying vec2 vSpark;\n" + inject(shader.fragmentShader, "#include <color_fragment>", `
      float heat = smoothstep(.18, .82, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
      float core = 1. - smoothstep(.04, .69, length(vSpark));
      diffuseColor.rgb += heat * core * (diffuseColor.rgb * 3. + vec3(1., .74, .38));`);
  });
  shadow.renderOrder = 0;
  burst.renderOrder = 4;
  // Soft additive halos share one tiny radial alpha mask and one draw call.
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 32;
      pixels.set([255, 255, 255, Math.round(245 * Math.max(0, 1 - r) ** 3)], (y * 64 + x) * 4);
    }
  const mask = new T.DataTexture(pixels, 64, 64);
  mask.magFilter = T.LinearFilter;
  mask.needsUpdate = true;
  const halo = batch(new T.PlaneGeometry(), 160, glow({ map: mask }));
  const point = new T.Vector3();
  // A fixed pool of events, reused in turn.
  const events = Array.from({ length: 56 }, () => ({ type: "", life: 0 }));
  const view = { x: 0, y: 0, punch: 0, flash: 0 };
  let cursor = 0,
    shake = 0,
    side = 1,
    punch = 0,
    clock = 0,
    fade = 1;
  function put(m, c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (m.count >= m.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(rx, ry, rz);
    dummy.updateMatrix();
    m.setMatrixAt(m.count, dummy.matrix);
    color.setHex(c);
    if (fade !== 1) color.multiplyScalar(fade);
    m.setColorAt(m.count++, color);
  }
  const lay = (m, c, x, y, z, r, tilt = 0) => put(m, c, x, y, z, r, r, 1, -Math.PI / 2, 0, tilt);
  /** Sweep a crescent around a fighter. Sides alternate through a combo. */
  function cut(c, x, y, z, r, yaw, f, way, tilt = 0, reach = 2.7) {
    const head = -Math.PI / 2 - reach * 0.44 + reach * ease(f);
    fade = (1 - f) ** 1.2;
    dummy.rotation.order = "YXZ";
    put(slash, c, x, y, z, r, way * r, r, -Math.PI / 2 + tilt, yaw, way > 0 ? head : -Math.PI - head);
    dummy.rotation.order = "XYZ";
    fade = 1;
  }
  function pop(c, x, y, z, size, f, spin) {
    const k = f < 0.22 ? 0.55 + 0.45 * ease(f / 0.22) : 1 - ((f - 0.22) / 0.78) ** 2;
    const s = size * k;
    if (s <= 0.01) return;
    // An ink outline keeps the star crisp over bright clouds and wood.
    put(burst, 0x1c1230, x, y - 0.03, z - 0.05, s * 1.13, s * 1.13, 1, PITCH, 0, spin);
    // Layers step towards the camera so the white core always wins.
    put(burst, c, x, y, z, s, s, 1, PITCH, 0, spin);
    put(burst, f < 0.1 ? 0xffffff : 0xffd62e, x, y + 0.035, z + 0.05, s * 0.76, s * 0.76, 1, PITCH, 0, spin + 0.14);
    put(burst, 0xffffff, x, y + 0.07, z + 0.1, s * 0.46, s * 0.46, 1, PITCH, 0, spin - 0.1);
  }
  function spray(n, c, x, y, z, r, size, f, lift = 1, twist = 0) {
    for (let j = 0; j < n; j++) {
      const a = j * 2.39996 + twist,
        d = r * (0.72 + 0.28 * Math.sin(11 * j)),
        k = (1 - f) * size;
      put(
        star, j % 4 === 1 ? 0xffffff : j % 4 === 3 ? 0xffed57 : c,
        x + d * Math.cos(a), y + d * Math.sin(a) * lift, z + Math.sin(12 * j) * d * 0.62,
        k, k * 0.2, k * 0.22, 0, 0, a,
      );
    }
  }
  function puffs(n, c, x, y, z, r, size, f) {
    for (let j = 0; j < n; j++) {
      const a = (tau * j) / n + 0.4,
        w = size * (1 - f) * (0.8 + 0.3 * Math.sin(j * 5));
      put(ball, c, x + Math.cos(a) * r, y + f * 0.35, z + Math.sin(a) * r, w, w * 0.8, w);
    }
  }
  function emit(e, tick) {
    const life = lives[e.type];
    if (!life) return;
    const slot = events[cursor++ % events.length];
    slot.type = e.type;
    slot.life = life;
    slot.tick = tick;
    slot.id = e.id;
    slot.x = e.x;
    slot.y = e.y || 0;
    slot.z = e.z;
    slot.dx = e.dx || 0;
    slot.dz = e.dz || 0;
    slot.force = e.force || 0;
    slot.kind = e.kind;
    slot.streak = e.streak || 0;
    slot.count = e.count || 0;
    slot.ring = !!e.ring;
    slot.final = !!e.final;
    slot.spin = (cursor * 1.37) % tau;
    if (reduced) return;
    const jolt = { hit: 0.05 + slot.force * 0.34, ko: 0.2, ultimate: 0.24, twin: 0.34, pound: e.kind === "tanuki" ? 0.24 : 0.05, stagger: 0.2 }[e.type];
    if (jolt) {
      shake = Math.max(shake, jolt);
      side = e.dx < 0 ? -1 : 1;
    }
    if (e.type === "ko" || e.type === "ultimate" || e.type === "twin" || slot.force >= 0.25) punch = Math.max(punch, e.type === "hit" ? 0.5 : 1);
  }

  function draw(dt, t, actors, s, ready, heroes, lamps) {
    clock += dt;
    for (const m of meshes) m.count = 0;
    const neon = s.arena === "neon-dojo";
    for (let i = 0; i < lamps.length; i++) {
      const p = lamps[i];
      put(halo, neon ? 0x26eaff : 0xff8022, p.x, p.y - 0.42, p.z + 0.26, 1.91, 1.91, 1);
    }
    if (!ready && !s.ended) warnings(s);
    if (s.victory) confetti(s.curtain, s.victory);
    for (let i = 0; i < heroes.length; i++) {
      const rig = heroes[i],
        a = actors[i];
      if (!rig.root.visible) continue;
      energy(rig, a, t, ready);
      if (a.victory) celebrate(rig, a, t);
    }
    for (let i = 0; i < (high ? 98 : 41); i++) {
      const x = 9 * Math.sin(47 * i) + Math.sin(t + i),
        y = (i * 13.2 + t * 0.63) % 7,
        z = Math.sin(i * 71) * 5 - 2;
      put(star, i % 2 ? 0xffdc70 : 0xff846a, x, y, z, 0.015, 0.046, 0.016, 0, t, t + i);
    }
    for (let n = 0; n < actors.length; n++) if (!actors[n].respawn) aura(actors[n], t, s, ready, heroes);
    view.flash = 0;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (!e.life) continue;
      const f = Math.max(0, (s.clock - e.tick) / 60 / e.life);
      if (f >= 1) e.life = 0;
      else effect(e, f, actors, s);
    }
    if (s.team) dragons(1 - s.team / 64, t, s);
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.visible = m.count > 0;
      if (!m.visible) continue;
      // Send only the instances in use, not the whole pool.
      upload(m.instanceMatrix, m.count);
      upload(m.instanceColor, m.count);
    }
    const drop = Math.exp(-dt * 13);
    shake *= drop;
    punch *= Math.exp(-dt * 8);
    view.x = side * shake * Math.cos(clock * 92);
    view.y = 0.6 * shake * Math.sin(clock * 71);
    view.punch = punch;
    return view;
  }

  /** Charged paws and weapons. They burn larger, whiter and faster as the Fury meter fills. */
  const drawn = (w) => w.visible;
  function energy(rig, a, t, ready) {
    if (!a.victory && a.hp <= 0) return;
    const heat = a.victory ? 1 : ready ? 0.45 : a.fury / 100,
      full = a.fury === 100,
      pace = reduced ? 0 : t * (1 + heat * 0.8),
      flicker = 1 + (reduced ? 0 : (0.04 + 0.06 * heat) * Math.sin(t * 21 + a.id * 2)),
      size = (0.62 + 0.62 * heat + (a.pose ? 0.25 : 0)) * flicker;
    for (let j = 0; j < 2; j++) {
      rig.arms[j].localToWorld(point.set(j ? 0.13 : -0.13, 0.091, 0.67));
      put(halo, rig.glow, point.x, point.y, point.z, size, size, 1);
      if (heat > 0.3) {
        fade = Math.min(1, (heat - 0.3) * 1.3);
        put(halo, HOT, point.x, point.y, point.z + 0.06, size * 0.5, size * 0.5, 1);
        fade = 1;
      }
      // Bare fists smoulder from a quarter meter up. At full Fury the weapon takes over.
      if (heat > 0.25 && !rig.weapons.some(drawn)) signature(rig.root.name, rig.glow, 1 + Math.round(4 * heat), heat, pace + j * 0.23, 0.45 + 0.4 * heat);
      if (rig.root.name === "shiba")
        // Plasma arcs jump round the gauntlets.
        for (let i = 0; i < 2 + Math.round(3 * heat); i++) {
          const g = i * 2.4 + Math.floor(pace * 14 + j * 3) * 1.9,
            r = 0.24 + 0.06 * Math.sin(g * 3);
          put(halo, i % 2 ? 0xe8ffff : rig.glow, point.x + Math.cos(g) * r, point.y + Math.sin(g) * r, point.z + 0.12, 0.5 + 0.3 * heat, 0.075, 1, 0, 0, g + 1.2);
        }
    }
    for (let j = 0; j < rig.weapons.length; j++) {
      const w = rig.weapons[j];
      if (!w.visible) continue;
      const kind = rig.root.name;
      // Both ends of the staff burn. The other weapons have one bright heart.
      for (let end = 0; end < (kind === "bao" ? 2 : 1); end++) {
        w.localToWorld(point.set(0, kind === "bao" ? (end ? -1.34 : 1.34) : kind === "shiba" ? 0 : 0.62, kind === "mochi" ? 0.3 : 0));
        const { x, y, z } = point,
          wide = (1.05 + 0.75 * heat) * flicker * (end ? 0.72 : 1);
        put(halo, rig.glow, x, y, z + 0.12, wide, wide, 1);
        put(halo, HOT, x, y, z + 0.16, wide * (0.34 + 0.2 * heat), wide * (0.34 + 0.2 * heat), 1);
        signature(kind, rig.glow, 3 + Math.round(4 * heat) + (full ? 2 : 0), heat, pace + end * 0.18, 1);
      }
    }
  }
  /** Each fighter's own energy, drawn round `point`: flame, plasma, foxfire or stars. */
  function signature(kind, glow, n, heat, pace, scale) {
    const { x, y, z } = point;
    for (let i = 0; i < n; i++) {
      const k = (pace * 1.7 + i / n) % 1,
        sway = Math.sin(i * 5.1 + pace * 6) * scale;
      if (kind === "bao") {
        // Tongues of flame lick upwards and thin out.
        const s = (1 - k) * (0.75 + 0.5 * heat) * scale;
        put(halo, i % 3 ? (i % 2 ? 0xffb02e : glow) : 0xfff0a8, x + sway * 0.1 * (0.4 + k), y + (0.06 + k * (0.42 + 0.4 * heat)) * scale, z + 0.14, 0.42 * s, 0.95 * s, 1, 0, 0, sway * 0.25);
        // A solid core, so the flame still reads against a pale sky.
        if (i % 2) put(star, i % 4 === 1 ? 0xff7a1c : 0xffb52e, x + sway * 0.07 * (0.4 + k), y + (0.05 + k * (0.36 + 0.3 * heat)) * scale, z + 0.08, 0.05 * s, 0.17 * s, 0.03, 0, 0, sway * 0.25);
      } else if (kind === "kitsune") {
        // Foxfire wisps wander off each fan.
        const g = i * 2.4 + pace * 2.2,
          r = (0.3 + 0.3 * k) * scale,
          s = 0.075 * (1 - k) * (1 + heat) * scale;
        put(ball, i % 2 ? 0xffd9ff : glow, x + Math.cos(g) * r, y + Math.sin(g) * r * 0.8 + k * 0.25 * scale, z + 0.1, s, s * 1.4, s);
      } else {
        // Stars ring the hammer. Sparks ring the disc, and come from the ember pool to save a draw.
        const plasma = kind === "shiba",
          g = (i / n) * tau + pace * (plasma ? 9 : 2.6),
          r = (plasma ? 0.44 : 0.52 + 0.1 * heat) * scale,
          s = (plasma ? 0.07 : 0.085) * (0.8 + 0.6 * heat) * scale;
        put(plasma ? star : burst, i % 2 ? 0xffffff : glow, x + Math.cos(g) * r, y + Math.sin(g) * r * 0.75, z + 0.14, plasma ? s * 0.3 : s, plasma ? s * 1.5 : s, plasma ? s * 0.3 : 1, PITCH, 0, plasma ? g : g * 2);
      }
    }
  }
  // Cross two tapered diamond strokes at the tip of each arrow. Rotate the
  // entire decal onto the deck after aiming it in the XZ plane.
  function chevron(x, z, angle, size, tint, tilt = 0, lift = 0.09) {
    const y = x * tilt + lift;
    dummy.rotation.order = "ZYX";
    put(halo, tint, x, y, z, 2.5 * size, 2.8 * size, 1, -Math.PI / 2, -angle, tilt);
    for (let side = -1; side <= 1; side += 2) {
      const turn = angle + side * 0.87;
      const cx = x + size * (0.24 * Math.cos(angle) - 0.36 * Math.cos(turn));
      const cz = z + size * (0.24 * Math.sin(angle) - 0.36 * Math.sin(turn));
      put(star, 0x43112f, cx, y + tilt * (cx - x), cz, 0.67 * size, 0.01, 0.23 * size, 0, -turn, tilt);
      put(star, tint, cx, y + tilt * (cx - x) + 0.016, cz, 0.55 * size, 0.01, 0.14 * size, 0, -turn, tilt);
    }
    dummy.rotation.order = "XYZ";
  }
  function warnings(s) {
    if (s.arena === "neon-dojo") {
      const left = shockPeriod - s.time % shockPeriod;
      if (left > shockWarning) return;
      const r = tileRadius * (0.42 + 0.3 * left / shockWarning);
      for (const [x, z] of tiles)
        for (let side = -1; side <= 1; side += 2) {
          const tint = left <= 12 ? 0xffffff : 0xffd048;
          chevron(x + side * r, z, side > 0 ? Math.PI : 0, 0.77, tint);
          chevron(x, z + side * r, -side * Math.PI / 2, 0.77, tint);
        }
    } else if (s.arena === "sky-galleon") {
      for (const [x, z] of pads) {
        const angle = Math.atan2(-Math.sign(z) * 0.18, -Math.sign(x) * 0.64);
        chevron(x, z, angle, 1, 0xffea68, s.tilt, 0.31);
        chevron(x + 1.3 * Math.cos(angle), z + 1.3 * Math.sin(angle), angle, 0.82, 0xffb52b, s.tilt);
      }
      // The downhill rail lights up in the direction of the actual slide.
      if (Math.abs(s.tilt) > 0.016 && s.enemies[0]?.move !== "rush") {
        const sign = -Math.sign(s.tilt);
        for (let j = 0; j < 3; j++)
          chevron(sign * (5 + 0.77 * j), 0, sign > 0 ? 0 : Math.PI, 0.85, Math.abs(s.tilt) > 0.055 ? 0xff5a2b : HOT, s.tilt);
      }
    }
  }
  const path = new Float64Array(2 * (1 + Math.ceil(rushTicks / 4))), forecast = {};
  function lane(a, s, k) {
    const n = predictRush(a, s, forecast, path), tilt = s.tilt;
    const edge = a.wind <= rushLock ? 0xffffff : 0xffb525;
    for (let i = 2; i < n; i += 2) {
      const dx = path[i] - path[i - 2], dz = path[i + 1] - path[i - 1];
      const step = Math.hypot(dx, dz), angle = Math.atan2(dz, dx);
      if (step < 0.01) continue;
      const x = path[i] - dx / 2, z = path[i + 1] - dz / 2;
      dummy.rotation.order = "ZYX";
      put(shadow, 0xb00020, x, x * tilt + 0.066, z, step * 0.86, rushRadius, 1, -Math.PI / 2, -angle, tilt);
      dummy.rotation.order = "XYZ";
      for (let j = -1; j <= 1; j += 2) {
        const rx = x + dz / step * j * rushRadius, rz = z - dx / step * j * rushRadius;
        if (i % 4 === 2) chevron(rx, rz, angle, 0.6, edge, tilt);
        else {
          dummy.rotation.order = "ZYX";
          put(star, edge, rx, rx * tilt + 0.09, rz, step * 0.74, 0.02, 0.092, 0, -angle, tilt);
          dummy.rotation.order = "XYZ";
        }
      }
      chevron(x, z, angle, 1.22, (i - 2) / n < k ? edge : 0xff5626, tilt);
    }
    dummy.rotation.order = "ZYX";
    put(ring, edge, forecast.x, forecast.x * tilt + 0.1, forecast.z, rushRadius, rushRadius, 1, -Math.PI / 2, 0, tilt);
    dummy.rotation.order = "XYZ";
  }
  function confetti(t, k) {
    for (let i = 0; i < (high ? 110 : 54); i++) {
      const x = 5.3 * Math.sin(83 * i) + 0.5 * Math.sin(t * 2 + i);
      const y = 5 - ((i * 1.37 + t * (1.6 + 0.4 * Math.sin(i))) % 5);
      put(star, confettiColors[i % 5], x, y, 2.2 * Math.cos(i * 43), 0.044 * k, 0.106 * k, 0.012, t * 4 + i, i, t * 3 + i);
    }
  }
  function celebrate(rig, a, t) {
    if (a.kind === "shiba") {
      // Two plasma fingers spring from the raised gauntlet.
      rig.arms[1].localToWorld(point.set(0.13, 0.09, 0.66));
      for (let j = -1; j <= 1; j += 2) {
        const x = point.x + j * 0.12, y = point.y + 0.23;
        put(halo, 0x23ffff, x, y, point.z, 0.38, 1.12, 1, 0, 0, -j * 0.42);
        put(star, 0x0a3174, x, y, point.z - 0.06, 0.105, 0.37, 0.07, 0, 0, -j * 0.42);
        put(star, 0xbfffff, x, y, point.z, 0.072, 0.32, 0.065, 0, 0, -j * 0.42);
      }
    } else if (a.kind === "kitsune") {
      for (let i = 0; i < 5; i++) {
        const g = i * 2.4 + t * 1.4;
        const x = a.x + 1.46 * Math.cos(g), y = 1.8 + 1.2 * Math.sin(g);
        put(halo, 0xff58b2, x, y, 0, 1, 1, 1);
        for (let j = 0; j < 5; j++) {
          const p = j * tau / 5 + t;
          put(star, 0xffb1ed, x + 0.11 * Math.cos(p), y + 0.11 * Math.sin(p), 0, 0.105, 0.054, 0.04, 0, 0, p);
        }
      }
    }
  }
  function aura(a, t, s, ready, heroes) {
    if (s.victory > 0.5 && !a.victory) return;
    const y = s.tilt * a.x,
      boss = a.kind === "tanuki",
      size = (boss ? 1.35 : a.kind === "gear" ? 0.54 : 0.71) * (1 - Math.min(0.45, a.y * 0.12));
    put(shadow, 0x170d31, a.x, y + 0.063, a.z, size * 1.23, size * .86, 1, -Math.PI / 2, 0, s.tilt);
    if (s.ended) return;
    if (a.kind === "gear" && a.flash > 3) put(halo, HOT, a.x, y + a.y + 0.9, a.z + 0.4, 2, 2, 1);
    if (a.wind > 0) {
      const k = 1 - a.wind / (a.windup || 20);
      if (a.move === "rush") {
        lane(a, s, k);
      } else {
        const r = boss ? 3.45 : 1.85,
          grow = r * k;
        lay(ring, 0xff3b2b, a.x, y + 0.078, a.z, r);
        lay(shadow, 0xff2410, a.x, y + 0.066, a.z, grow);
        lay(ring, k > 0.72 ? 0xffffff : 0xffb525, a.x, y + 0.079, a.z, grow);
        if (boss)
          for (let i = 0; i < 12; i++) {
            const g = (i / 12) * tau + k;
            put(star, 0xff5a2b, a.x + Math.cos(g) * r, y + 0.16, a.z + Math.sin(g) * r, 0.07, 0.12 + 0.3 * k, 0.07);
          }
      }
    }
    if (boss && a.stun > 0)
      for (let i = 0; i < 6; i++) {
        const g = (i / 6) * tau + t * 4.4;
        put(star, i % 2 ? 0xfff27a : 0xffc02e, a.x + Math.cos(g) * 1.35, a.y + 4 + 0.12 * Math.sin(t * 8 + i), a.z + Math.sin(g) * 0.95, 0.17, 0.2, 0.17, t * 5, t * 3);
      }
    if (ready || a.id >= 2) return;
    const tint = tints[a.id];
    lay(ring, tint, a.x, y + 0.076, a.z, 0.792);
    if (a.running && a.y < 0.02 && !reduced)
      for (let i = 0; i < 4; i++) {
        const k = (t * 4 + i * 0.25) % 1;
        put(ball, 0xffdea8, a.x - a.dx * k * 0.8 + 0.21 * Math.sin(12 * i), y + 0.07 + k * 0.18, a.z - a.dz * k * 0.8, 0.142 * (1 - k), 0.12 * (1 - k), 0.14 * (1 - k));
      }
    if (a.anim === "roll" && a.pose > 0)
      for (let i = 1; i <= 5; i++) {
        fade = 0.75 * (1 - i / 6);
        put(halo, heroes[a.id].glow, a.x - a.vx * i * 1.5, a.y + y + 0.75, a.z - a.vz * i * 1.5, 1.9 - i * 0.18, 1.9 - i * 0.18, 1);
        fade = 1;
      }
    if (a.hp <= 0) return beacon(a, y, t);
    if (a.fury === 100) {
      fade = 0.55 + 0.2 * Math.sin(t * 9);
      put(beam, heroes[a.id].glow, a.x, y + 0.05, a.z, 1.15, a.call ? 5.5 : 2.3, 1);
      fade = 1;
      for (let i = 0; i < 8; i++) {
        const phase = (i * tau) / 8 + t * 3;
        put(star, 0xffdc35, a.x + 0.77 * Math.cos(phase), y + 0.41 + ((t * 0.9 + i * 0.37) % 1) * 1.5, a.z + 0.77 * Math.sin(phase), 0.046, 0.16, 0.046);
      }
    }
    if (a.call) {
      const k = (t * 1.9) % 1;
      lay(ring, 0xffffff, a.x, y + 0.09, a.z, 0.8 + k * 2.2);
      lay(ring, tint, a.x, y + 0.09, a.z, 0.8 + ((k + 0.5) % 1) * 2.2);
    }
  }
  /** Find me, stand here, and how long is left: one column, one circle, twelve lamps. */
  function beacon(a, y, t) {
    const k = clamp01((a.revive || 0) / 60),
      beat = 0.5 + 0.5 * Math.sin(t * (4 + 9 * k));
    fade = 0.4 + 0.15 * beat + 0.12 * k;
    put(beam, 0x3dffa2, a.x, y + 0.04, a.z, 1.25 + 0.12 * beat, 6 + 2 * k, 1);
    fade = 0.35;
    put(beam, 0xeaffd0, a.x, y + 0.04, a.z + 0.02, 0.45 + 0.3 * k, 3 + 2 * k, 1);
    fade = 1;
    lay(ring, 0x3dffa2, a.x, y + 0.08, a.z, 1.95);
    lay(ring, 0xb8ffd9, a.x, y + 0.085, a.z, 1.95 * (1 - ((t * 0.8) % 1)));
    for (let i = 0; i < 12; i++) {
      const g = (i / 12) * tau - Math.PI / 2,
        lit = i / 12 < k,
        s = lit ? 0.17 : 0.07;
      put(star, lit ? 0xfff6a0 : 0x2d9c6d, a.x + Math.cos(g) * 1.42, y + 0.16 + (lit ? 0.09 : 0), a.z + Math.sin(g) * 1.42, s, s * 1.5, s, 0, t * 2);
    }
    // A bobbing plus above the fallen friend.
    const top = y + 2.05 + 0.13 * Math.sin(t * 4);
    put(star, 0xffffff, a.x, top, a.z + 0.3, 0.09, 0.4, 0.09);
    put(star, 0xffffff, a.x, top, a.z + 0.3, 0.4, 0.09, 0.09);
    put(halo, 0x4dffae, a.x, top, a.z + 0.2, 2 + k, 2 + k, 1);
    if (k > 0) put(halo, 0xfff2a0, a.x, y + 0.9, a.z + 0.3, 1 + 2.4 * k, 1 + 2.4 * k, 1);
  }

  function effect(e, f, actors, s) {
    const { x, z } = e,
      floor = s.tilt * x,
      y = e.y + floor + 0.887,
      out = ease(f),
      tint = tints[e.id] ?? 0xff5a30;
    if (SWING.has(e.type)) {
      // Trails stay with the fighter through the lunge.
      const a = actors[e.id] ?? e,
        yaw = Math.atan2(e.dx, e.dz),
        way = e.streak === 2 ? -1 : 1,
        h = a.y + floor + 0.86,
        air = e.type === "aerial" ? 0.4 : 0;
      if (e.streak === 3) {
        cut(tint, a.x, h, a.z, 2.35, yaw, f, 1, 0.16 + air, 4.7);
        cut(0xffffff, a.x, h + 0.02, a.z, 2.2, yaw, f, 1, 0.16 + air, 4.7);
        cut(0xffc94a, a.x, h + 0.34, a.z, 1.75, yaw + 2.4, f, 1, -0.2, 4.2);
        lay(ring, tint, a.x, floor + 0.1, a.z, 0.7 + out * 1.8);
      } else {
        cut(tint, a.x, h, a.z, 1.72, yaw, f, way, way * 0.2 + air);
        cut(0xffffff, a.x, h + 0.02, a.z, 1.6, yaw, f, way, way * 0.2 + air);
      }
      return;
    }
    switch (e.type) {
      case "hit": {
        const heavy = e.force >= 0.25,
          mid = e.force >= 0.1,
          size = heavy ? 1.55 : mid ? 0.98 : 0.66;
        pop(e.id < 2 ? 0xff3b4d : heavy ? 0xff6a1f : 0xff9a28, x - e.dx * 0.42, y + 0.18, z - e.dz * 0.42 + 0.45, size, f, e.spin);
        spray(heavy ? 18 : 8, 0xffb13a, x, y, z, 0.3 + out * (heavy ? 2 : 1.05), heavy ? 0.6 : 0.36, f, 1, e.spin);
        if (heavy) {
          put(ring, 0xffffff, x, y, z, 0.3 + out * 2.1, 0.3 + out * 2.1, 1, PITCH);
          // Smoke streaks along the launch.
          for (let j = 0; j < 7; j++) {
            const d = out * (0.5 + j * 0.36),
              w = 0.2 * (1 - f) * (1 - j * 0.09);
            put(ball, 0xffe7bd, x + e.dx * d, y - 0.25 + 0.12 * Math.sin(j * 4), z + e.dz * d, w, w, w);
          }
        }
        put(halo, 0xffd040, x, y, z + 0.4, 2.6 * size * (1 - f), 2.6 * size * (1 - f), 1);
        return;
      }
      case "ko":
        if (e.final) {
          const r = 1.45 + 1.45 * ease(s.impact) + 0.55 * out;
          view.flash = Math.max(view.flash, 0.9 * (1 - f) ** 4);
          put(ring, HOT, x, y, z + 0.1, r, r, 1, PITCH);
          for (let i = 0; i < 16; i++) {
            const g = i * tau / 16 + f;
            const size = (i % 2 ? 0.16 : 0.31) * (1 - f);
            const dy = r * Math.sin(g);
            put(burst, i % 2 ? 0xffffff : 0xffcf21, x + r * Math.cos(g), y + 0.82 * dy,
              z + 0.1 - 0.574 * dy, size, size, 1, PITCH, 0, g);
          }
        }
        if (e.ring) {
          // Fireworks where they left the stage.
          const top = y + 2.4 * out;
          fade = 1 - f;
          put(beam, tint, x, floor - 1, z, 0.9 * (1 - f * 0.5), 9, 0.9 * (1 - f * 0.5));
          fade = 1;
          for (let j = 0; j < 3; j++) spray(16, [tint, 0xffe14a, 0xff5fc4][j], x, top, z, (0.7 + j) * (0.2 + 1.5 * out), 0.6, f, 1, j);
          pop(tint, x, top, z + 0.5, 2, f, e.spin);
          return;
        }
        pop(e.id < 2 || e.kind === "tanuki" ? 0xff2f3f : 0xff7a24, x, y + 0.3, z + 0.5, e.kind === "gear" ? 1.35 : e.final ? 1.9 : 2.6, f, e.spin);
        put(ring, 0xfff2c0, x, y, z, 0.3 + out * 3.4, 0.3 + out * 3.4, 1, PITCH);
        spray(e.kind === "gear" ? 14 : 30, 0xffa02e, x, y, z, 0.3 + out * 2.9, 0.62, f, 1, e.spin);
        puffs(8, 0xffe9cf, x, floor + 0.3, z, 0.4 + out * 1.7, 0.42, f);
        return;
      case "special": {
        const c = magic[e.kind],
          yaw = Math.atan2(e.dx, e.dz),
          a = actors[e.id] ?? e;
        if (e.kind === "shiba") {
          for (let j = -2; j <= 2; j++)
            put(star, j ? c : 0xffffff, x + e.dx * (0.6 + out * 2.4) + e.dz * j * 0.3, y - 0.1 + 0.16 * (j % 2), z + e.dz * (0.6 + out * 2.4) - e.dx * j * 0.3, 0.05, 0.05, 1.5 * (1 - f), 0, yaw);
          cut(c, a.x, y, a.z, 1.9, yaw, f, 1, 0.9);
          cut(c, a.x, y, a.z, 1.9, yaw, f, -1, -0.9);
        } else if (e.kind === "kitsune") {
          for (let j = -1; j <= 1; j++) cut(j ? c : 0xffc7f2, a.x, y + 0.2 + j * 0.3, a.z, 2 + 0.24 * j, yaw + j * 0.5, f, j < 0 ? -1 : 1, j * 0.35);
          spray(14, 0xff8ae0, a.x, y + 0.4, a.z, 0.5 + 1.8 * out, 0.42, f, 1, out * 2);
        } else if (e.kind === "mochi") {
          for (let j = 0; j < 3; j++) lay(ring, j ? c : 0xffffff, x, floor + 0.1, z, 0.4 + ease(clamp01(f * 1.3 - j * 0.12)) * 3.5);
          for (let j = 0; j < 10; j++) {
            const g = (j / 10) * tau;
            put(burst, j % 2 ? c : 0xffffff, x + Math.cos(g) * 2.7 * out, floor + 0.3 + 1.5 * Math.sin(Math.PI * f), z + Math.sin(g) * 2.7 * out, 0.27 * (1 - f), 0.27 * (1 - f), 1, PITCH, 0, f * 5 + j);
          }
          puffs(10, 0xeaf6ff, x, floor + 0.14, z, 0.6 + out * 2.8, 0.36, f);
        } else {
          cut(c, a.x, y - 0.2, a.z, 3.3, yaw, f, 1, 0.08, 6);
          cut(0xffe36a, a.x, y + 0.1, a.z, 2.7, yaw + Math.PI, f, 1, -0.1, 6);
          for (let j = 0; j < 16; j++) {
            const g = j * 2.4 + out * 4,
              r = 0.8 + 2.1 * out;
            put(star, j % 3 ? c : 0xffe36a, x + Math.cos(g) * r, floor + 0.3 + 1.6 * f + 0.2 * (j % 4), z + Math.sin(g) * r, 0.11 * (1 - f), 0.42 * (1 - f), 0.11 * (1 - f));
          }
        }
        put(halo, c, x, y, z + 0.3, 4.5 * (1 - f), 4.5 * (1 - f), 1);
        return;
      }
      case "ultimate": {
        const a = actors[e.id] ?? e;
        view.flash = Math.max(view.flash, 0.6 * (1 - f) ** 2);
        // Bright on the first beat, then thin enough to see the caster through.
        fade = 0.5 * (1 - f) ** 1.6;
        put(beam, tint, x, floor, z - 0.6, 1.1 + 1.9 * out, 11, 1);
        put(beam, 0xffffff, x, floor, z - 0.6, 0.4 + 0.5 * out, 9, 1);
        fade = 1;
        for (let j = 0; j < 3; j++) {
          lay(ring, j === 1 ? 0xffffff : tint, x, floor + 0.1 + j * 0.02, z, 0.5 + 5.4 * ease(clamp01(f * 1.4 - j * 0.14)));
          cut(j ? tint : 0xffe57a, a.x, y + j * 0.55 - 0.3, a.z, 3.6 - j * 0.6, j * 2 + f * 5, f, 1, 0.1 * j, 5.4);
        }
        spray(34, tint, x, y + 0.4, z, 0.5 + out * 4.4, 0.85, f, 0.8, out);
        return;
      }
      case "pound": {
        const r = e.kind === "tanuki" ? 3.6 : 1.9;
        lay(ring, 0xffffff, x, floor + 0.1, z, r * (0.3 + 0.7 * out));
        lay(ring, 0xff5a2b, x, floor + 0.09, z, r * (0.2 + 0.62 * out));
        puffs(e.kind === "tanuki" ? 16 : 6, 0xffe2bd, x, floor + 0.16, z, r * (0.3 + 0.66 * out), r * 0.12, f);
        if (e.kind === "tanuki") {
          pop(0xff3b2b, x, floor + 0.6, z + 1, 2.1, f, e.spin);
          for (let j = 0; j < 14; j++) {
            const g = (j / 14) * tau;
            put(star, 0xffa33a, x + Math.cos(g) * r * out, floor + 0.2 + 1.3 * Math.sin(Math.PI * f) * (0.5 + (j % 3) * 0.3), z + Math.sin(g) * r * out, 0.16 * (1 - f), 0.16 * (1 - f), 0.16 * (1 - f), f * 9, j);
          }
        }
        return;
      }
      case "break":
        if (e.kind === "bomb") {
          view.flash = Math.max(view.flash, 0.3 * (1 - f) ** 2);
          pop(0xff3d1c, x, y, z + 0.5, 2.7, f, e.spin);
          puffs(12, 0x5b4a63, x, floor + 0.7, z, 0.4 + 2.2 * out, 0.62, f);
        }
        spray(18, 0xd08a45, x, y - 0.2 + 0.9 * Math.sin(Math.PI * f), z, 0.3 + 1.9 * out, 0.55, f, 0.7, e.spin);
        return;
      case "volley":
        put(ring, 0xffffff, x, y, z + 0.4, 0.5 + 1.5 * out, 0.5 + 1.5 * out, 1, PITCH);
        // One orbiting pair of comets, orange and cyan, per link in the rally.
        for (let j = 0; j < 6 + e.count * 4; j++) {
          const g = j * Math.PI + f * 6 + j * 0.16,
            r = 0.8 + out * (0.7 + e.count * 0.12);
          put(star, tints[j % 2], x + Math.cos(g) * r, y + Math.sin(g) * r, z + 0.5, 0.36 * (1 - f), 0.09, 0.09, 0, 0, g + Math.PI / 2);
        }
        return;
      case "revive":
        view.flash = Math.max(view.flash, 0.35 * (1 - f) ** 2);
        fade = 0.6 * (1 - f);
        put(beam, 0x66ffb0, x, floor, z, 0.9 + 1.5 * out, 9, 0.9 + 1.5 * out);
        put(beam, 0xfff4a8, x, floor, z, 0.5 + 0.5 * out, 8, 0.5 + 0.5 * out);
        fade = 1;
        pop(0x2fe08a, x, y + 0.75, z + 0.7, 1.9, Math.min(1, f * 1.7), 0.2);
        for (let j = 0; j < 3; j++) lay(ring, [0xffffff, 0x3dffa2, 0xffe36a][j], x, floor + 0.1, z, 0.4 + 3 * ease(clamp01(f * 1.3 - j * 0.12)));
        spray(28, 0x5dffb0, x, y + 0.3 + f, z, 0.4 + 2.3 * out, 0.6, f, 1, f * 2);
        return;
      case "land": {
        const k = clamp01(e.force);
        puffs(7, 0xffe9cf, x, floor + 0.09, z, 0.35 + out * (0.6 + k), 0.13 + 0.17 * k, f);
        if (k > 0.5) lay(ring, 0xfff2d0, x, floor + 0.09, z, 0.5 + out * 1.1);
        return;
      }
      case "roll":
        puffs(6, 0xffffff, x, floor + 0.12, z, 0.3 + out * 0.7, 0.2, f);
        return;
      case "stagger":
        pop(0xffc21f, x, e.y + floor + 2.4, z + 1.2, 2.2, f, e.spin);
        spray(20, 0xffe36a, x, e.y + floor + 2.2, z + 0.6, 0.5 + 2.4 * out, 0.6, f);
        return;
      case "full":
      case "call":
      case "respawn":
        fade = 1 - f;
        put(beam, tint, x, floor, z, 0.7 + 0.7 * out, 6, 0.7 + 0.7 * out);
        fade = 1;
        lay(ring, tint, x, floor + 0.1, z, 0.5 + 1.8 * out);
        spray(12, tint, x, y + f, z, 0.4 + 1.2 * out, 0.4, f);
        return;
      default: {
        // Pickups, springs, sparks.
        const c = e.type === "eat" ? (e.kind === "star" ? 0xffd640 : 0x8dff9a) : 0xffd139;
        put(ring, c, x, y, z, 0.24 + out * 1.04, 0.24 + out * 1.04, 1, e.type === "bounce" ? -Math.PI / 2 : PITCH);
        put(halo, c, x, y, z + 0.32, 3 * (1 - f), 3 * (1 - f), 1);
        spray(11, c, x, y + (e.type === "eat" ? f * 0.8 : 0), z, 0.24 + out * 1.04, 0.43, f, 1, e.spin);
      }
    }
  }

  /** Two dragons corkscrew out from the middle, climb over the arena and leave a pillar of light. */
  function dragons(u, t, s) {
    const gone = clamp01((u - 0.78) / 0.22),
      size = clamp01(u / 0.12) * (1 - gone * gone);
    view.flash = Math.max(view.flash, 1.1 * (1 - clamp01(u / 0.3)) ** 2);
    fade = (1 - u) ** 0.7;
    const wide = 1.6 + 1.7 * Math.sin(Math.PI * u);
    put(beam, 0xff9a2a, 0, 0, 0, wide, 15, 1);
    put(beam, 0xffe9a8, 0, 0, 0.02, wide * 0.36, 12, 1);
    fade = 1;
    for (let j = 0; j < 4; j++) {
      const k = clamp01(u * 2.1 - j * 0.24);
      if (k > 0 && k < 1) lay(ring, j % 2 ? 0x37f0ff : 0xff7a2a, 0, 0.1 + j * 0.01, 0, 0.6 + 8.4 * ease(k), s.tilt);
    }
    if (size <= 0) return;
    const n = high ? 34 : 24;
    for (let who = 0; who < 2; who++) {
      const main = who ? 0x18cdf2 : 0xff4a1c,
        belly = who ? 0xd8fbff : 0xffd873,
        fin = who ? 0x8af7ff : 0xffb52e,
        glow = who ? 0x22d8ff : 0xff6a20;
      for (let i = n - 1; i >= 0; i--) {
        const v = Math.max(0, u * 1.18 - i * 0.0125);
        const swing = v * tau * 1.75 + who * Math.PI,
          r = 0.9 + 4.1 * Math.sin(Math.PI * Math.min(1, v * 0.92)),
          x = Math.sin(swing) * r * 1.16,
          z = Math.cos(swing) * r * 0.62,
          y = 1.05 + 3.1 * v * v + 0.42 * Math.sin(swing * 2 + who);
        const w = size * (i ? 0.44 * (1 - i / n) ** 0.7 + 0.05 : 0.6);
        // Tangent of the path, for fins and face.
        const heading = Math.atan2(Math.cos(swing) * 1.16, -Math.sin(swing) * 0.62);
        if (i) {
          put(ball, i % 3 ? main : belly, x, y, z, w, w * 0.94, w, 0, heading);
          if (i % 2) put(star, fin, x, y + w * 1.12, z, w * 0.22, w * 0.72, w * 0.5, -0.4, heading);
          if (i % 4 === 1) put(halo, glow, x, y, z + 0.2, w * 6, w * 6, 1);
          continue;
        }
        const fx = Math.sin(heading),
          fz = Math.cos(heading);
        put(ball, main, x, y, z, w, w * 0.84, w * 1.12, 0, heading);
        put(ball, belly, x + fx * w * 0.86, y - w * 0.16, z + fz * w * 0.86, w * 0.56, w * 0.4, w * 0.6, 0, heading);
        for (let j = -1; j <= 1; j += 2) {
          const ax = fz * j,
            az = -fx * j;
          put(ball, 0xffffff, x + fx * w * 0.6 + ax * w * 0.5, y + w * 0.46, z + fz * w * 0.6 + az * w * 0.5, w * 0.24, w * 0.28, w * 0.24);
          put(ball, 0x1a1030, x + fx * w * 0.78 + ax * w * 0.54, y + w * 0.48, z + fz * w * 0.78 + az * w * 0.54, w * 0.12, w * 0.17, w * 0.12);
          put(star, 0xfff0b0, x - fx * w * 0.35 + ax * w * 0.42, y + w * 1.12, z - fz * w * 0.35 + az * w * 0.42, w * 0.13, w * 0.72, w * 0.13, -0.5, heading, j * -0.35);
          put(star, fin, x + fx * w * 1.2 + ax * w * 0.75, y - w * 0.1 + 0.08 * Math.sin(t * 14), z + fz * w * 1.2 + az * w * 0.75, w * 0.06, w * 0.06, w * 0.95, 0, heading + j * 0.8);
        }
        put(halo, glow, x, y, z + 0.4, w * 9, w * 9, 1);
      }
    }
    spray(high ? 40 : 20, 0xffc23a, 0, 1.6 + 3 * u, 0, 1 + 6.4 * ease(u), 0.7, u, 0.6, u * 3);
  }

  return {
    emit,
    draw,
    reset() {
      for (const e of events) e.life = 0;
      shake = punch = 0;
    },
  };
}
