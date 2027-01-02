import * as T from "three";
import { vanAt } from "./course.js";
import { createFlora } from "./flora.js";
import { createLand } from "./land.js";
import { moods } from "./moods.js";
import { buildStructures, carGeometry, coneGeometry, conePlaces, paints, vanGeometry } from "./props.js";
import { createRoad } from "./road.js";
import { createSky } from "./sky.js";
import { createAir, toon, v3 } from "./toon.js";

const INK = "#232844";

/** The whole coast for one course: sky, sea, land, town, traffic and road. */
export function createWorld({ renderer, scene, track, shadows = true, samples = 4, dense = 1, reach = 640, skyWidth = 6144 }) {
  const mood = moods[track.id], shared = createAir(), group = new T.Group();
  group.name = "Kaze Drift coast";
  scene.add(group);
  shared.uSun.value.set(...mood.sun).normalize();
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
  const soils = land.geometries.map(g => { const m = new T.Mesh(g, soil); m.name = "Land"; m.receiveShadow = true; g.computeBoundingBox(); group.add(m); return m; });
  const built = buildStructures({ track, land, mood });
  const timber = own(toon(shared, { emit: true, rim: 0.12, side: T.DoubleSide, lit, name: "structures" }));
  const blocks = built.geometries.map(g => { const m = new T.Mesh(own(g), timber); m.name = "Structures"; m.castShadow = m.receiveShadow = true; group.add(m); return m; });
  const wires = new T.Mesh(own(built.always), timber);
  wires.name = "Wires and landmarks";
  wires.frustumCulled = false;
  group.add(wires);
  const flora = own(createFlora({ track, land, mood, shared, dense, reach, keep: (x, z) => !built.taken.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r) }));
  group.add(flora.group);

  // Traffic and cones share one matrix buffer with their ink hulls.
  const paint = own(toon(shared, { emit: true, rim: 0.3, lit, name: "paint" })), ink = own(toon(shared, { ink: 0.011, name: "ink hull" }));
  ink.vertexColors = false;
  ink.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace("vTone = color;", "vTone = " + "vec3(" + v3(INK).toArray().map(v => v.toFixed(3)).join(",") + ");").replace("* mix(clamp(.42 + far * .17, .5, 5.), -1., color.b)", "* clamp(.5 + far * .1, .6, 4.)").replace("step(abs(color.r - color.g) + abs(color.g - color.b), .004)", "0."); };
  const fleet = (name, geometry, count, outlined = true) => {
    own(geometry);
    const mesh = new T.InstancedMesh(geometry, paint, Math.max(1, count));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3).fill(1), 3);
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
  const vans = fleet("Kei vans", vanGeometry(lit), track.vans.filter(v => v.kind === "van").length);
  const cars = fleet("Small cars", carGeometry(lit), track.vans.filter(v => v.kind === "car").length);
  const traffic = [vans, cars], places = conePlaces(track), cones = fleet("Cones", coneGeometry(), places.length);
  track.vans.forEach((v, i) => { v.slot = i; v.mesh = v.kind === "van" ? vans : cars; });

  // Halos around the street lamps. Additive, and mirrored like everything else.
  let halos = null;
  if (lit) {
    const geometry = own(new T.InstancedBufferGeometry());
    geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute("spot", new T.InstancedBufferAttribute(new Float32Array(built.lamps.flatMap(l => [l.x, l.y, l.z, l.halo])), 4));
    geometry.instanceCount = built.lamps.length;
    const material = own(new T.ShaderMaterial({
      name: "halo", transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTint: shared.uLampTint, uPower: { value: mood.lamps } },
      vertexShader: "attribute vec4 spot; varying vec2 vAt; varying float vFar; void main(){ vAt = position.xy; vec4 p = viewMatrix * vec4(spot.xyz, 1.); vFar = -p.z; p.xy += position.xy * (1.9 * spot.w + vFar * .013); gl_Position = projectionMatrix * p; }",
      fragmentShader: "uniform vec3 uTint; uniform float uPower; varying vec2 vAt; varying float vFar; void main(){ float r = length(vAt); float g = exp(-r * r * 7.) * .55 + exp(-r * r * 60.) * .8 + .1 * smoothstep(1., 0., r); gl_FragColor = vec4(uTint * g * uPower * exp(-vFar * .0035) * step(r, 1.), 1.); }",
    }));
    halos = new T.Mesh(geometry, material);
    halos.name = "Lamp halos";
    halos.frustumCulled = false;
    halos.renderOrder = 60;
    group.add(halos);
  }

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
  const flying = new Map();
  places.forEach((c, i) => { m.compose(p.set(c.x, c.y + 0.01, c.z), q.setFromEuler(e.set(0, -c.yaw, 0)), one); cones.setMatrixAt(i, m); });
  const byGate = new Map();
  places.forEach((c, i) => { if (!byGate.has(c.gate)) byGate.set(c.gate, []); byGate.get(c.gate).push(i); });

  const world = {
    group, mood, shared, land, sky, road, flora, built, track, sun, vans, cars, cones, places,
    /** Move traffic, cones, planting and light. `tick` counts from the start of the race. */
    update(time, tick, from, to, knocked) {
      shared.uTime.value = time;
      sky.update(time);
      flora.show(from, to);
      vans.count = cars.count = 0;
      for (const v of track.vans) {
        const d = vanAt(v, tick), mesh = v.mesh;
        v.now = d;
        // Only the ones a lens can see take a place in the buffer.
        if (d < from - 30 || d > to + 640) continue;
        track.sample(d, v.x, s);
        const hum = Math.sin(time * 21 + v.slot * 4) * 0.006;
        m.compose(p.set(s.x, s.y + hum, s.z), q.setFromEuler(e.set(-Math.atan(s.grade), -s.yaw + Math.PI, 0, "YXZ")), one);
        mesh.instanceColor.array.set(paints[v.paint % paints.length], mesh.count * 3);
        mesh.setMatrixAt(mesh.count++, m);
      }
      for (const mesh of traffic) { mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true; mesh.visible = mesh.count > 0; mesh.userData.line.count = mesh.count; }
      if (knocked) for (const [gate, hit] of knocked) {
        const age = (tick + 156 - hit.tick) / 60;
        if (flying.get(gate) === "down" && age > 2.4) continue;
        for (const i of byGate.get(gate) ?? []) {
          const c = places[i], close = Math.max(0.25, 1 - Math.abs(c.side - hit.x) * 0.45), t = Math.min(age, 1.5), run = hit.v * 0.5 * close * (t - t * t * 0.26), away = Math.sign(c.side - hit.x || 1) * (0.9 + c.i * 0.3) * close * t;
          const up = Math.max(0, (3.4 * close * t - 4.9 * t * t)), roll = Math.min(1.5, t * 7 * close);
          track.sample(c.d + run, c.side + away, s);
          m.compose(p.set(s.x, s.y + up + 0.14 * Math.min(1, t * 5), s.z), q.setFromEuler(e.set(-roll - run * 1.4 * Math.min(1, t), -s.yaw + away, 0, "YXZ")), one);
          cones.setMatrixAt(i, m);
        }
        cones.instanceMatrix.needsUpdate = true;
        flying.set(gate, age > 2.4 ? "down" : "up");
      }
    },
    /** Aim the sun's shadow box and the lamps at one rider. Call before drawing their view. */
    light(d) {
      // Snap the shadow box to its own texels so edges do not crawl.
      const step = 68 / 2048;
      high.copy(shared.uSun.value);
      track.sample(d + 20, 0, s);
      sun.target.position.set(Math.round(s.x / step) * step, Math.round(s.y / step) * step, Math.round(s.z / step) * step);
      if (high.y < 0.3) { high.y = 0.3; high.normalize(); }
      sun.position.copy(sun.target.position).addScaledVector(high, 95);
      if (lit) {
        const list = built.lamps, lamps = shared.uLamps.value;
        let at = 0;
        while (at < list.length && list[at].d < d - 24) at++;
        // The last ones in reach come up slowly, so no pool of light pops in.
        for (let i = 0; i < lamps.length; i++) { const l = list[Math.min(list.length - 1, at + i)], fade = Math.min(1, Math.max(0, (96 - Math.abs(l.d - d)) / 30)); lamps[i].set(l.x, l.y, l.z, at + i < list.length ? mood.lamps * l.power * fade : 0); }
      }
    },
    /** Leave out what one pass cannot show. Puddles only need the next stretch. */
    cull(d, mirror, wide) {
      track.sample(d, 0, s);
      const back = wide ? 500 : mirror ? 20 : 60, ahead = mirror ? 190 : 620, room = wide ? 900 : mirror ? 50 : 150, deep = mirror ? 330 : 1e5;
      for (let i = 0; i < blocks.length; i++) blocks[i].visible = built.reach[i][1] > d - back && built.reach[i][0] < d + ahead;
      for (let i = 0; i < soils.length; i++) { const b = soils[i].geometry.boundingBox; soils[i].visible = b.min.z < s.z + room && b.max.z > s.z - deep; }
      if (mirror) return;
      for (const mesh of traffic) { let close = false; for (const v of track.vans) if (v.mesh === mesh && v.now > d - 20 && v.now < d + 90) close = true; mesh.userData.line.visible = close; }
      let close = false;
      for (let i = 0; i < places.length; i++) if (places[i].d > d - 20 && places[i].d < d + 70) close = true;
      cones.userData.line.visible = close;
    },
    restand() { flying.clear(); places.forEach((c, i) => { m.compose(p.set(c.x, c.y + 0.01, c.z), q.setFromEuler(e.set(0, -c.yaw, 0)), one); cones.setMatrixAt(i, m); }); cones.instanceMatrix.needsUpdate = true; },
    dispose() {
      scene.remove(group);
      for (const t of trash) t.dispose();
      sun.shadow.map?.dispose();
      for (const mesh of [vans, cars, cones]) { mesh.dispose(); mesh.userData.line?.dispose(); }
    },
  };
  return world;
}
