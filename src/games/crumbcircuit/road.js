import * as T from "three";
import { gates, HOOP_HEIGHT } from "./gates.js";
import { surfaceLight } from "./lightbox.js";
import { WIDTH, PAW, KICKER, delta, pawAt } from "./circuit.js";
import { workshop, inLane, soften, INK, MILK, YELLOW, PI, turn } from "./craft.js";
import { themes, raceMaterial, hazeTexture } from "./surfaces.js";
import { fuse, lathe, place, tint, tube } from "./toys-shape.js";

// Follow the actual track frame, including the uphill and downhill stretches.
function strip(track, section, segments) {
  const pos = [],
    uv = [],
    index = [],
    n = section.length;
  for (let i = 0; i <= segments; i++) {
    const d = (i * track.length) / segments;
    for (let j = 0; j < n; j++) {
      const [x, h] = section[j],
        p = track.sample(d, x, h);
      pos.push(p.x, p.y, p.z);
      uv.push(j / (n - 1), i / segments);
      if (i < segments && j < n - 1) {
        const a = i * n + j;
        index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Share the lighting normal across the UV seam at the finish line.
  const normals = geo.attributes.normal;
  for (let j = 0; j < n; j++) {
    const a = new T.Vector3().fromBufferAttribute(normals, j);
    a.add(new T.Vector3().fromBufferAttribute(normals, segments * n + j)).normalize();
    for (const k of [j, segments * n + j]) normals.setXYZ(k, a.x, a.y, a.z);
  }
  return geo;
}

function trackBed(scene, track, high) {
  const theme = themes[track.id],
    n = Math.round(track.length * (high ? 1.9 : 1.35));
  const top = new T.Mesh(
    strip(
      track,
      [
        [-WIDTH, 0],
        [WIDTH, 0],
      ],
      n,
    ),
    raceMaterial(track.id, Math.round(track.length / 12), high),
  );
  top.name = "The race ribbon";
  top.receiveShadow = true;
  // Near things are drawn first, then the road, the floor and the walls, so
  // nothing large is shaded only to be covered.
  top.renderOrder = 1;
  surfaceLight(top.material, track.id, "road");
  scene.add(top);
  const cuts = [];
  for (const s of [-1, 1]) {
    const slice = (section, color) => {
      const pts = section.map(([x, y]) => [s * x, y]);
      const geometry = strip(track, s === 1 ? pts : pts.reverse(), n);
      cuts.push(tint(geometry, color));
    };
    slice(
      [
        [5.34, -0.03],
        [5.34, 0.27],
        [5.39, 0.33],
        [5.57, 0.33],
        [5.62, 0.27],
        [5.62, -0.13],
      ],
      theme.rail,
    );
    slice(
      [
        [5.335, 0.15],
        [5.335, 0.215],
      ],
      theme.stripe,
    );
    slice(
      [
        [5.32, -0.06],
        [5.63, -0.06],
        [5.63, -0.41],
        [5.51, -0.5],
        [5.32, -0.5],
      ],
      theme.trim,
    );
    slice(
      [
        [5.39, -0.49],
        [5.39, -7],
      ],
      theme.seam,
    );
  }
  const edge = new T.Mesh(fuse(cuts), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.43 }));
  edge.name = "Moulded barrier";
  edge.receiveShadow = true;
  scene.add(edge);
}

function arrow(k, x, y, z, w, substance, flip = false) {
  for (const sign of [-1, 1])
    k.box(
      substance,
      x + sign * w * 0.23,
      y,
      z,
      w * 0.55,
      0.034,
      w * 0.14,
      0,
      (flip ? -1 : 1) * sign * -0.44,
      "light",
    );
}

function hurdles(kit, track, high) {
  const id = track.id,
    theme = themes[id];
  for (const item of track.items) {
    const { d, x, kind } = item;
    if (kind === "sky" || kind === "button" || kind === "paw" || kind === "roller") continue;
    const k = inLane(kit, track, d, x, 0.035);
    if (kind === "pad" || kind === "ramp") {
      const ramp = kind === "ramp";
      const p = ramp
        ? k.group(0, KICKER.height / 2, KICKER.run / 2, [Math.atan(KICKER.height / KICKER.run), 0, 0])
        : k;
      const len = ramp ? Math.hypot(KICKER.height, KICKER.run) : 3.72;
      p.box(ramp ? "#314656" : INK, 0, 0, 0, 3.32, 0.085, len, 0.038, 0, "satin");
      for (const s of [-1, 1]) {
        p.box(ramp ? "#e78c1c" : theme.rail, 1.63 * s, 0.03, 0, 0.19, 0.15, len, 0.04);
        p.box(ramp ? "#fff2be" : theme.accent, 1.47 * s, 0.074, 0, 0.065, 0.028, len * 0.92, 0, 0, "light");
        if (ramp) k.box(theme.trim, 1.555 * s, 0.266, 0.61, 0.26, 0.55, 1.36, 0.03);
      }
      for (const a of [-1, 0, 1]) arrow(p, 0, 0.069, a * 1.12, 2.39, ramp ? "#ffe777" : "#6cfff7");
    } else {
      const color = { toast: "#a82b57", moon: "#de447b", bath: "#7a4fd8" }[id] ?? "#26778f";
      const glaze = { sofa: "#3ee8df", bath: "#f3c8ff" }[id] ?? "#ff8b99";
      k.oval(color, 0, 0.016, 0, 1.22, 0.048, 1.16, 0.5, "syrup");
      for (let j = 0; j < 7; j++) {
        const a = (turn * j) / 7;
        k.oval(
          color,
          Math.cos(a),
          0.024,
          Math.sin(a),
          0.31 + 0.13 * Math.cos(a * 4),
          0.065,
          0.45,
          0,
          "syrup",
          10,
        );
      }
      for (let j = 0; j < 4; j++) {
        const a = j * 1.72,
          r = id === "sofa" ? 0.36 : 0.105;
        k.oval(glaze, Math.cos(a) * 1.32, r, Math.sin(a) * 1.3, r, r, r, 0, "satin", 12);
      }
      k.oval(glaze, -0.4, 0.073, 0.38, 0.35, 0.017, 0.09, -0.34, "satin");
      k.oval(MILK, 0.23, 0.073, -0.67, 0.11, 0.016, 0.047, 0.16, "satin");
    }
  }
  // Toy warning paddles along the outside of tight bends.
  for (let d = 12; d < track.length - 8; d += 6.8) {
    const b = track.bend(d);
    const side = b < 0 ? 1 : -1;
    const k = inLane(kit, track, d, side * 5.73, 0, -side * 0.61);
    if (Math.abs(b) > 0.63) {
      k.box(INK, 0, 0.63, 0, 0.135, 1.12, 0.14);
      k.box(theme.trim, 0, 1.17, 0, 1.52, 0.83, 0.116, 0.052);
      for (const i of [-1, 1])
        for (const s of [-1, 1])
          k.box(
            MILK,
            i * 0.313,
            s * 0.144 + 1.17,
            0.071,
            0.457,
            0.129,
            0.03,
            0,
            [0, 0, s * side * 0.73],
            "light",
          );
    } else if (high) {
      k.box(theme.stripe, 0, 0.205, 0, 0.27, 0.39, 0.33, 0.06);
      k.box(theme.accent, 0, 0.437, 0, 0.23, 0.095, 0.33, 0.04, 0, "light");
    }
  }
}

function startLine(kit, track, scene) {
  const kit0 = inLane(kit, track, 0);
  const t = themes[track.id];
  const lenses = ["#55ffb3", "#ffda54", "#ff343d"].map(
    (color) => new T.MeshBasicMaterial({ color, toneMapped: false }),
  );
  const bead = new T.SphereGeometry(0.152, 18, 12);
  for (let i = 0; i < 20; i++)
    for (let j = 0; j < 3; j++)
      kit0.box((i + j) % 2 ? INK : MILK, (i - 9.5) * 0.53, 0.014, (j - 1) * 0.52, 0.533, 0.013, 0.526);
  for (const s of [-1, 1]) {
    const k = kit0.group(s * 5.91, 0, 0, 0, 0.715);
    k.box(INK, 0, 0.255, 0, 1.13, 0.53, 1.24, 0.15);
    k.cyl(t.trim, 0, 1.79, 0, 0.245, 3.55, 0.27, "satin");
    k.cyl(t.stripe, 0, 2.5, 0, 0.273, 0.34, 0.273);
    k.oval(YELLOW, 0, 3.67, 0, 0.34, 0.34, 0.34, 0, "satin");
    // Semaphore board built from a little folded strip of card.
    k.box(INK, -s * 0.43, 2.35, 0.06, 0.75, 2.02, 0.37, 0.14);
    for (let i = 0; i < 3; i++) {
      const bulb = new T.Mesh(bead, lenses[i]),
        q = track.sample(0, s * 5.6);
      bulb.name = "Start light";
      bulb.scale.z = 0.45;
      bulb.rotation.y = q.yaw;
      bulb.position.set(q.x - 0.193 * q.dx, (1.79 + i * 0.56) * 0.715, q.z - 0.193 * q.dz);
      scene.add(bulb);
    }
    for (let x = 0; x < 5; x++)
      for (let y = 0; y < 3; y++)
        k.box(
          (x + y) % 2 ? MILK : INK,
          s * (0.42 + 0.45 * x),
          2.42 + 0.4 * y,
          0.11 * Math.sin(x * 1.37),
          0.46,
          0.41,
          0.035,
          0,
          0.24 * s * Math.sin(x * 1.37),
        );
  }
  const tones = lenses.map((lens) => lens.color.clone());
  return (tick) => {
    const active = tick >= 0 ? 0 : tick >= -48 ? 1 : 2;
    lenses.forEach((lens, i) => lens.color.copy(tones[i]).multiplyScalar(i === active ? 1 : 0.103));
  };
}

// A pressed brass button: a rolled rim, a dished middle and a cross of red
// thread still caught in the holes.
function buttonGeometry(high) {
  const items = [],
    n = high > 1 ? 56 : high ? 28 : 18;
  const add = (g, c, at = [0, 0, 0], turn) => items.push(tint(place(g, at, turn), c));
  const side = soften(
    [
      [0.001, 0.028],
      [0.2, 0.03],
      [0.262, 0.05],
      [0.3, 0.083],
      [0.365, 0.098],
      [0.404, 0.055],
      [0.408, -0.055],
      [0.365, -0.098],
      [0.3, -0.083],
      [0.262, -0.05],
      [0.2, -0.03],
      [0.001, -0.028],
    ],
    0.03,
    high > 1 ? 2 : 1,
  );
  const deep = new T.Color("#d97a12"),
    gold = new T.Color("#ffb92e"),
    pale = new T.Color("#ffe88a"),
    tone = new T.Color();
  add(lathe(side.reverse(), n).rotateX(PI / 2), (p, i) => {
    const r = Math.hypot(p.getX(i), p.getY(i)),
      lift = Math.abs(p.getZ(i));
    return tone.copy(deep).lerp(gold, Math.min(1, lift * 9)).lerp(pale, Math.max(0, lift - 0.07) * 22 * (r > 0.3 ? 1 : 0));
  });
  for (const face of [1, -1]) {
    for (const x of [-0.085, 0.085])
      for (const y of [-0.085, 0.085])
        add(new T.CircleGeometry(0.047, high > 1 ? 14 : 8), "#6b2c10", [x, y, face * 0.0335], [0, face > 0 ? 0 : PI, 0]);
    for (const s of [-1, 1])
      add(
        tube(
          [-1, -0.5, 0, 0.5, 1].map((t) => [t * 0.085, t * s * 0.085, face * (0.03 + 0.026 * (1 - t ** 4) + (s > 0 ? 0.012 * (1 - t * t) : 0))]),
          0.017,
          high > 1 ? 10 : 5,
          high > 1 ? 7 : 4,
        ),
        "#e5433a",
      );
  }
  return fuse(items);
}

function buttons(scene, track, high) {
  const points = track.items
    .filter((o) => o.kind === "button" || o.kind === "sky")
    .map((o) => ({
      ...o,
      p: track.sample(o.d, o.x, o.kind === "sky" ? HOOP_HEIGHT + (o.lift ?? 0) : 0.79),
    }));
  const coins = new T.InstancedMesh(
    buttonGeometry(high),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.27,
      metalness: 0.27,
      emissive: "#f07808",
      emissiveIntensity: 0.31,
    }),
    points.length,
  );
  const glow = new T.InstancedMesh(
    new T.PlaneGeometry(1.62, 1.62),
    new T.MeshBasicMaterial({
      color: "#ffb12c",
      transparent: true,
      map: hazeTexture(),
      blending: T.AdditiveBlending,
      opacity: 0.39,
      depthWrite: false,
    }),
    points.length,
  );
  // Their shadows tell the driver which lane each one hangs over.
  const prints = new T.InstancedMesh(
    new T.PlaneGeometry(1.15, 0.62).rotateX(-PI / 2),
    new T.MeshBasicMaterial({
      color: "#1d0f1c",
      transparent: true,
      map: hazeTexture(),
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    points.length,
  );
  prints.name = "Button shadows";
  prints.renderOrder = 1;
  const ground = points.map(({ d, x, kind }) => {
    const p = track.sample(d, x),
      size = kind === "sky" ? 1.35 : 1;
    return new T.Matrix4().compose(
      new T.Vector3(p.x, p.y + 0.03, p.z),
      new T.Quaternion().setFromEuler(new T.Euler(Math.atan(p.slope), p.yaw, 0, "YXZ")),
      new T.Vector3(size, 1, size),
    );
  });
  coins.name = "Gold buttons";
  glow.name = "Button halos";
  for (const mesh of [coins, glow, prints]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  const o = new T.Object3D(),
    frustum = new T.Frustum(),
    clip = new T.Matrix4();
  // Enclose the larger spinning halo including its entire bob. Never cull
  // a button just because the centre has crossed a viewport edge.
  const bounds = new T.Sphere(new T.Vector3(), Math.SQRT1_2 * 1.62 + 0.105);
  return (time, distance, view) => {
    if (view) {
      // Refresh once before both the pickup test and the HUD tag projection.
      view.updateMatrixWorld();
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    }
    // Three caches the first bounding sphere to sort transparent layers.
    // Seed it with the original full set so the starting camera never
    // changes how the halos blend with smoke later in the race.
    const cull = view && glow.boundingSphere !== null;
    let shown = 0;
    for (const [i, { p, d }] of points.entries()) {
      // Cull behind this driver only. A second viewport can still see and
      // collect the same button. Restore it automatically on the next lap.
      const ahead = delta(d - distance, track.length);
      if (ahead < 0.42 && ahead > -13) continue;
      bounds.center.set(p.x, p.y, p.z);
      if (cull && !frustum.intersectsSphere(bounds)) continue;
      o.position.set(p.x, p.y + 0.104 * Math.sin(time * 3.1 + i * 0.7), p.z);
      o.rotation.set(0, p.yaw + 0.77 * Math.sin(time * 3.4 + i * 0.28), 0.19 * Math.sin(time * 1.4));
      o.updateMatrix();
      coins.setMatrixAt(shown, o.matrix);
      prints.setMatrixAt(shown, ground[i]);
      o.rotation.set(0, p.yaw, 0);
      o.updateMatrix();
      glow.setMatrixAt(shown++, o.matrix);
    }
    coins.count = glow.count = prints.count = shown;
    coins.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = prints.instanceMatrix.needsUpdate = true;
  };
}

export function buildRoad(scene, track, high) {
  trackBed(scene, track, high);
  const k = workshop(scene, high, "Course furniture");
  const lights = startLine(k, track, scene);
  hurdles(k, track, high);
  const targets = gates(scene, track, k, high);
  k.finish();
  const animate = buttons(scene, track, high);
  const p = track.sample(PAW, 3.42, 0.041);
  const warning = new T.Mesh(
    new T.RingGeometry(0.62, 0.85, 30),
    new T.MeshBasicMaterial({
      color: "#ff5d45",
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  warning.rotation.x = -PI / 2;
  warning.position.set(p.x, p.y, p.z);
  scene.add(warning);
  return (time, tick, distance, knocks, view) => {
    lights(tick);
    animate(time, distance, view);
    targets(time, tick, distance, knocks);
    const trigger = pawAt(tick);
    warning.visible = tick >= 0 && (trigger.warning || trigger.hit);
    warning.scale.setScalar(1.52 + Math.sin(time * 18) * 0.28);
    warning.material.opacity = trigger.hit ? 0.9 : 0.55;
  };
}
