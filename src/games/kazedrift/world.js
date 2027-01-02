import * as T from "three";
import { vanAt } from "./course.js";
import { createFlora } from "./flora.js";
import { createLand, FAR } from "./land.js";
import { moods } from "./moods.js";
import { buildStructures, carGeometry, coneGeometry, conePlaces, paints, vanGeometry } from "./props.js";
import { createBeams, createLanterns } from "./lights.js";
import { createRoad } from "./road.js";
import { share, shadowRange } from "./shape.js";
import { createSky } from "./sky.js";
import { createAir, toon, v3 } from "./toon.js";

const INK = "#232844";
const DETAIL = 130, AHEAD = 620, CLOSE = 34; // metres of full structures, of any structures, and of full vans

/** The whole coast for one course: sky, sea, land, town, traffic and road. */
export function createWorld({ renderer, scene, track, shadows = true, samples = 4, dense = 1, reach = 640, skyWidth = 6144, views = 1 }) {
  const mood = moods[track.id], shared = createAir(), group = new T.Group();
  group.name = "Kaze Drift coast";
  scene.add(group);
  shared.uSun.value.set(...mood.sun).normalize();
  // Where the sun or moon stands in the picture, which is not always where the light comes from.
  if (mood.moon) { const [az, el] = mood.moon.map(v => (v * Math.PI) / 180); shared.uMoon.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); } else shared.uMoon.value.copy(shared.uSun.value);
  for (const [u, k] of [["uLight", "light"], ["uShade", "shade"], ["uRim", "rim"], ["uFog", "fog"], ["uGlow", "glow"]]) shared[u].value.copy(v3(mood[k]));
  shared.uHaze.value = mood.haze;
  shared.uNight.value = mood.night;
  shared.uWind.value = mood.wind;
  const lit = mood.lamps > 0, trash = [];
  const own = thing => (trash.push(thing), thing);

  const land = own(createLand(track, mood));
  const sky = own(createSky({ renderer, shared, id: track.id, mood, seed: track.seed, width: skyWidth, depths: land.depths }));
  group.add(sky.mesh);
  const road = own(createRoad({ track, shared, mood, samples }));
  group.add(road.mesh);

  const soil = own(toon(shared, { ground: true, rim: 0, blur: 0.16, lit, name: "land" }));
  const built = buildStructures({ track, land, mood });
  const timber = own(toon(shared, { emit: true, rim: 0.12, side: T.DoubleSide, lit, name: "structures" }));
  // The coast and everything built on it are long strips. Each mesh draws one stretch of one strip.
  const strip = (name, source, material, layer = 0) => {
    const mesh = new T.Mesh(own(share(source.geometry)), material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.layers.set(layer);
    group.add(mesh);
    return { mesh, open(from, to) { const a = source.starts[Math.max(0, from)], b = source.starts[Math.min(source.starts.length - 1, to)]; mesh.geometry.setDrawRange(a, Math.max(0, b - a)); mesh.visible = b > a; } };
  };
  const ground = strip("Land", land.near, soil), beyond = strip("Land away", land.far, soil, 1);
  const blocks = strip("Structures", built.near, timber), distant = strip("Structures away", built.far, timber, 1), behind = strip("Structures behind", built.far, timber, 1);
  blocks.mesh.castShadow = true;
  const shade = shadowRange(blocks.mesh, { start: 0, count: 0 });
  own(built.near.geometry); own(built.far.geometry);
  const marks = new T.Mesh(own(built.sea), timber);
  marks.name = "Landmarks at sea";
  marks.frustumCulled = false;
  marks.layers.set(1);
  group.add(marks);
  const lanterns = own(createLanterns({ list: built.lanterns, lamps: built.lamps, shared, mood, views }));
  group.add(lanterns.group);
  // On festival night a few cars wait by the road with their lights on.
  const parked = [];
  if (mood.night > 0.9) for (let d = 130, i = 0; d < track.length + 60; d += 148, i++) {
    let q = d;
    while (land.wall(q - 4) || land.wall(q) || land.wall(q + 4)) q++;
    const at = track.sample(q, -7.5, {}), y = land.profile(-7.5, at.y, q, at.x, at.z);
    if (built.taken.some(([a, b, r]) => Math.hypot(a - at.x, b - at.z) < r + 2)) continue;
    built.taken.push([at.x, at.z, 3]);
    parked.push({ kind: i % 2 ? "van" : "car", paint: i % 5, d: q, x: -7.5, y, parked: true });
  }
  const flora = own(createFlora({ track, land, mood, shared, dense, reach, views, keep: (x, z) => !built.taken.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r) }));
  group.add(flora.group);

  // Traffic and cones share one matrix buffer with their ink hulls.
  const paint = own(toon(shared, { emit: true, rim: 0.3, lit, name: "paint" })), ink = own(toon(shared, { ink: 0.011, name: "ink hull" }));
  ink.vertexColors = false;
  ink.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace("vTone = color;", "vTone = " + "vec3(" + v3(INK).toArray().map(v => v.toFixed(3)).join(",") + ");").replace("* mix(clamp(.42 + far * .17, .5, 5.), -1., color.b)", "* clamp(.5 + far * .1, .6, 4.)").replace("step(abs(color.r - color.g) + abs(color.g - color.b), .004)", "0."); };
  const cast = own(new T.MeshDepthMaterial()); // shadows of everything instanced
  const fleet = (name, geometry, count, outlined = true) => {
    own(geometry);
    const mesh = new T.InstancedMesh(geometry, paint, Math.max(1, count));
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3).fill(1), 3);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.customDepthMaterial = cast;
    group.add(mesh);
    if (outlined) {
      const line = new T.InstancedMesh(geometry, ink, Math.max(1, count));
      line.instanceMatrix = mesh.instanceMatrix;
      line.name = name + " ink";
      line.frustumCulled = false;
      line.layers.set(1);
      group.add(line);
      mesh.userData.line = line;
    }
    return mesh;
  };
  // A van has every bolt and its ink line within reach. Mirrored, in shadow and further off it is a simpler one.
  const kinds = [["van", "Kei vans", vanGeometry], ["car", "Small cars", carGeometry]].map(([kind, name, make]) => {
    const all = [...track.vans, ...parked].filter(v => v.kind === kind), near = fleet(name, make(lit), all.length), away = fleet(name + " away", make(lit, 0.4), all.length, false);
    near.layers.set(1);
    away.castShadow = true;
    // The shadow map wants all of them, while the picture stops short of the near ones.
    const shade = { instances: 0 }, was = { count: 0 };
    away.onBeforeShadow = () => { was.count = away.count; away.count = shade.instances; };
    away.onAfterShadow = () => { away.count = was.count; };
    return { all, near, away, shade, far: 0, total: 0 };
  });
  const places = conePlaces(track), cones = fleet("Cones", coneGeometry(), places.length), stands = new Float32Array(places.length * 16);
  cones.castShadow = true;

  // Headlights in the sea mist.
  const beams = mood.night > 0.1 ? own(createBeams({ shared, lamps: { head: [0.49, 0.69, -1.77], tail: [0.56, 0.8, 1.75] }, count: kinds.reduce((n, k) => n + k.all.length, 0) })) : null;
  if (beams) group.add(beams.mesh);

  // One sun with a shadow box that travels with the riders.
  const sun = new T.DirectionalLight(0xffffff, 1);
  sun.name = "Sun";
  sun.castShadow = shadows;
  if (shadows) {
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 190 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 2;
  }
  group.add(sun, sun.target);

  const m = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), s = {}, high = new T.Vector3();
  const flying = new Map(), gates = [...new Set(places.map(c => c.gate))].map(gate => ({ gate, cones: places.flatMap((c, i) => (c.gate === gate ? [i] : [])) }));
  const stand = () => places.forEach((c, i) => m.compose(p.set(c.x, c.y + 0.01, c.z), q.setFromEuler(e.set(0, -c.yaw, 0)), one).toArray(stands, i * 16));
  stand();
  const put = (mesh, v) => { mesh.instanceColor.array.set(paints[v.paint % paints.length], mesh.count * 3); mesh.setMatrixAt(mesh.count++, m); };

  const world = {
    group, mood, shared, land, sky, road, flora, built, track, sun, kinds, cones, places, lanterns,
    /** Move traffic, cones and light. `tick` counts from the start of the race. */
    update(time, tick, from, to, knocked) {
      shared.uTime.value = time;
      sky.update(time);
      if (beams) beams.mesh.count = 0;
      for (let j = 0; j < kinds.length; j++) {
        const k = kinds[j];
        k.near.count = k.away.count = 0;
        // The far ones come first, so the picture can leave the near ones to the better model.
        for (let round = 0; round < 2; round++) {
          for (let i = 0; i < k.all.length; i++) {
            const v = k.all[i], d = v.parked ? v.d : vanAt(v, tick), close = d > from - 14 && d < to + CLOSE;
            // Only the ones a lens can see take a place in the buffer.
            if (d < from - 60 || d > to + 640 || close !== (round === 1)) continue;
            track.sample(d, v.x, s);
            const hum = Math.sin(time * 21 + v.start) * 0.006, turn = v.parked ? 0 : Math.PI;
            m.compose(p.set(s.x, v.parked ? v.y : s.y + hum, s.z), q.setFromEuler(e.set((v.parked ? -1 : 1) * Math.atan(s.grade), -s.yaw + turn, 0, "YXZ")), one);
            put(k.away, v);
            if (beams) beams.mesh.setMatrixAt(beams.mesh.count++, m);
            if (close) put(k.near, v);
          }
          if (!round) k.far = k.away.count;
        }
        k.total = k.away.count;
        k.near.instanceMatrix.needsUpdate = k.near.instanceColor.needsUpdate = k.near.count > 0;
        k.away.instanceMatrix.needsUpdate = k.away.instanceColor.needsUpdate = k.away.count > 0;
        k.near.visible = k.near.userData.line.visible = k.near.count > 0;
        k.near.userData.line.count = k.near.count;
      }
      if (beams) { beams.mesh.instanceMatrix.needsUpdate = true; beams.mesh.visible = beams.mesh.count > 0; }
      if (knocked?.size) for (let j = 0; j < gates.length; j++) {
        const { gate, cones: row } = gates[j], hit = knocked.get(gate);
        if (!hit) continue;
        const age = (tick + 156 - hit.tick) / 60;
        if (flying.get(gate) === "down" && age > 2.4) continue;
        for (let r = 0; r < row.length; r++) {
          const i = row[r], c = places[i], close = Math.max(0.25, 1 - Math.abs(c.side - hit.x) * 0.45), t = Math.min(age, 1.5), run = hit.v * 0.5 * close * (t - t * t * 0.26), away = Math.sign(c.side - hit.x || 1) * (0.9 + c.i * 0.3) * close * t;
          const up = Math.max(0, (3.4 * close * t - 4.9 * t * t)), roll = Math.min(1.5, t * 7 * close);
          track.sample(c.d + run, c.side + away, s);
          m.compose(p.set(s.x, s.y + up + 0.14 * Math.min(1, t * 5), s.z), q.setFromEuler(e.set(-roll - run * 1.4 * Math.min(1, t), -s.yaw + away, 0, "YXZ")), one).toArray(stands, i * 16);
        }
        flying.set(gate, age > 2.4 ? "down" : "up");
      }
      // Rows further off than this are a few pixels of orange.
      const a = cones.instanceMatrix.array;
      cones.count = 0;
      for (let i = 0; i < places.length; i++) if (places[i].d > from - 20 && places[i].d < to + 260) { const at = cones.count++ * 16; for (let j = 0; j < 16; j++) a[at + j] = stands[i * 16 + j]; }
      cones.instanceMatrix.needsUpdate = true;
      cones.visible = cones.count > 0;
      cones.userData.line.count = cones.count;
    },
    /** Aim the sun's shadow box and the lamps at one rider. Call before drawing their view. */
    light(d, back = false) {
      // Snap the shadow box to its own texels so edges do not crawl.
      const step = 68 / 2048;
      high.copy(shared.uSun.value);
      track.sample(d + 20, 0, s);
      sun.target.position.set(Math.round(s.x / step) * step, Math.round(s.y / step) * step, Math.round(s.z / step) * step);
      if (high.y < 0.3) { high.y = 0.3; high.normalize(); }
      sun.position.copy(sun.target.position).addScaledVector(high, 95);
      if (lit) {
        const list = built.lamps, lamps = shared.uLamps.value, hues = shared.uLampHue.value, from = back ? d - 70 : d - 14;
        let at = 0;
        while (at < list.length && list[at].d < from) at++;
        // The last ones in reach come up slowly, so no pool of light pops in.
        for (let i = 0; i < lamps.length; i++) {
          const l = list[Math.min(list.length - 1, at + i)], fade = Math.min(1, Math.max(0, (from + 104 - l.d) / 26)) * Math.min(1, (l.d - from) / 5);
          lamps[i].set(l.x, l.y, l.z, at + i < list.length ? mood.lamps * l.power * fade : 0);
          hues[i] = l.hue;
        }
      }
    },
    /**
     * Open every strip on what one pass can show. Puddles only need the next stretch.
     * `wide` is for the cameras off the race line and `back` for a lens that looks up the hill.
     */
    cull(d, mirror, wide, view = 0, back = false) {
      track.sample(d, 0, s);
      const piece = built.piece, { band } = land, ends = land.near.starts.length - 1;
      if (back) {
        ground.open(band(s.z - 40), band(s.z + (mirror ? 170 : FAR)) + 1);
        beyond.open(mirror ? 0 : band(s.z + FAR), mirror ? 0 : ends);
        blocks.open(piece(d - (mirror ? 125 : DETAIL)), piece(d + 30) + 1);
        behind.open(mirror ? 0 : piece(d - AHEAD), mirror ? 0 : piece(d - DETAIL));
        distant.open(0, 0);
      } else {
        const edge = band(s.z - (mirror ? 170 : FAR)), full = piece(d + (mirror ? 125 : DETAIL)) + 1, first = piece(d - (mirror ? 6 : wide ? 60 : 12));
        ground.open(edge, band(s.z + (wide ? 220 : 30)) + 1);
        beyond.open(0, mirror ? 0 : edge + 1);
        blocks.open(first, full);
        distant.open(mirror ? 0 : full, mirror ? 0 : piece(d + AHEAD));
        behind.open(0, 0);
      }
      if (!mirror) { const a = built.near.starts[piece(d - 24)]; shade.start = a; shade.count = built.near.starts[piece(d + 58)] - a; }
      road.from(wide || back ? d - 300 : d - 14);
      flora.show(d, view, mirror, back);
      lanterns.show(d, view, back);
      for (let i = 0; i < kinds.length; i++) { const k = kinds[i]; k.away.count = mirror ? k.total : k.far; k.away.visible = k.total > 0; k.shade.instances = k.total; }
      if (mirror) return;
      let close = false;
      for (let i = 0; i < places.length; i++) if (places[i].d > d - 20 && places[i].d < d + 70) close = true;
      cones.userData.line.visible = close;
    },
    restand() { flying.clear(); stand(); },
    dispose() {
      scene.remove(group);
      for (const t of trash) t.dispose();
      sun.shadow.map?.dispose();
      for (const mesh of [cones, ...kinds.flatMap(k => [k.near, k.away])]) { mesh.dispose(); mesh.userData.line?.dispose(); }
    },
  };
  return world;
}
