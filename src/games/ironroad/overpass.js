// The highway: deck, barriers, steel, broken spans, gantries and hazards.
import * as THREE from "three";
import { AFTER, BEFORE, altitude, frame, orient, place } from "./route.js";
import { BLOCKS, CHECKPOINTS, JUMPS, LENGTH, RAMP, STRIPS } from "./sim.js";
import { Kit, pose } from "./kit.js";
import { dusty } from "./air.js";
import { noise } from "./canyon.js";

export const EDGE = 8.15;      // Inner face of the crash barrier.
const START = -BEFORE + 20, END = LENGTH + AFTER - 60;
const p = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Matrix4();

// Sweeps a [side, height] outline along the road. Faces look to the left of the
// outline's direction, so run closed shapes clockwise.
export function ribbon(outline, d0, d1, step, { banked = true, closed = false, rise } = {}) {
  const n = Math.max(1, Math.ceil((d1 - d0) / step)), segs = closed ? outline.length : outline.length - 1;
  const pos = [], uv = [], index = [];
  let run = 0;
  for (let s = 0; s < segs; s++) {
    const a = outline[s], b = outline[(s + 1) % outline.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const d = d0 + (d1 - d0) * i / n, up = rise ? rise(d) : 0;
      for (const [o, u] of [[a, run], [b, run + len]]) {
        place(d, o[0], o[1] + up, p, banked);
        pos.push(p.x, p.y, p.z);
        uv.push(u, d);
      }
      if (i < n) { const k = base + i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    run += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Stretches of standing deck between the broken spans, cut to `size` pieces.
export function* stretches(size, from = START, to = END) {
  let d = from;
  const stops = [...JUMPS.map(j => [j.lip, j.land]), [to, to]];
  for (const [end, next] of stops) {
    while (d < end - .01) {
      const stop = Math.min(end, d + size);
      yield [d, stop];
      d = stop;
    }
    d = next;
  }
}
export const standing = d => !JUMPS.some(j => d > j.lip - 1 && d < j.land + 1);
const inside = (d, pad) => JUMPS.some(j => d > j.d - pad && d < j.land + pad);

export function instances(root, geometry, material, poses, { shadow = true, receive = true, group = 0, color } = {}) {
  const lots = new Map();
  poses.forEach((matrix, i) => {
    const key = group ? Math.floor(-matrix.elements[14] / group) : 0;
    if (!lots.has(key)) lots.set(key, []);
    lots.get(key).push([matrix, i]);
  });
  const out = [];
  for (const lot of lots.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, lot.length);
    lot.forEach(([matrix, i], k) => {
      mesh.setMatrixAt(k, matrix);
      if (color) mesh.setColorAt(k, color(i));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = receive;
    root.add(mesh);
    out.push(mesh);
  }
  return out;
}
export const at = (d, side, h, turn = 0, banked = true, scale = 1) => {
  const out = frame(d, side, h, new THREE.Matrix4(), banked);
  if (turn) out.multiply(q.makeRotationY(turn));
  if (scale !== 1) out.scale(new THREE.Vector3(scale, scale, scale));
  return out;
};

export function createSteelwork(air, surfaces) {
  const std = (set, repeat, options, patch) => {
    const maps = set ? surfaces.maps(set, options.normal ?? 1) : {};
    delete options.normal;
    const mat = new THREE.MeshStandardMaterial({ ...maps, ...options });
    // One texture per set is shared, so the scale lives in the shader.
    return dusty(mat, air, {
      ...patch, key: [patch?.key, repeat].join(),
      extra(shader) {
        if (set) shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
          vMapUv *= ${repeat.toFixed(4)}; vNormalMapUv *= ${repeat.toFixed(4)}; vRoughnessMapUv *= ${repeat.toFixed(4)};`);
        patch?.extra?.(shader);
      },
    });
  };
  return {
    std,
    girder: std("steel", .42, { color: 0xb9a08c, metalness: .72, roughness: 1 }, { dust: .55, grime: .75 }),
    painted: std("paint", .5, { color: 0xc58a4e, metalness: .45, roughness: 1 }, { dust: .5, grime: 1 }),
    dark: std("plate", .6, { color: 0x6f6a64, metalness: .8, roughness: 1 }, { dust: .5, grime: .55 }),
    concrete: std("concrete", .36, { color: 0xd8c3aa, metalness: 0, roughness: 1 }, { dust: .55, grime: .18 }),
    rust: std("rust", .8, { color: 0xffffff, metalness: .35, roughness: 1 }, { dust: .5 }),
  };
}

export function createOverpass(root, air, surfaces, steel, { high = true, headless = false } = {}) {
  const step = headless ? 24 : 4, size = 120;
  const { std } = steel;
  const add = (geometry, material, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    root.add(mesh);
    return mesh;
  };

  // --- Deck -------------------------------------------------------------
  const road = std("asphalt", .27, { color: 0xffffff, metalness: 0, roughness: 1, normal: 1.15 }, {
    key: "road",
    extra(shader) {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vRoad;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = vec2(uv.x - 8.4, uv.y);");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
        varying vec2 vRoad; float gSand = 0., gLine = 0., gSeam = 0., gOil = 0.;`)
        .replace("#include <color_fragment>", `
        { vec2 r = vRoad; float edge = abs(r.x);
          vec4 n1 = texture2D(uNoise, r*vec2(.043,.021)), n2 = texture2D(uNoise, r*vec2(.21,.11)), n3 = texture2D(uNoise, r*1.3);
          vec3 broad = texture2D(map, vMapUv*.23).rgb;
          vec3 c = diffuseColor.rgb*(.42 + broad*1.5)*vec3(.92,.82,.73);
          // Repair patches in slightly different mixes.
          vec2 cell = floor(r/vec2(3.6, 17.) + .5); float pick = fract(sin(dot(cell, vec2(12.99,78.23)))*4375.5);
          c *= pick > .74 ? .72 : pick < .12 ? 1.18 : 1.;
          float lane = abs(fract((r.x+7.2)/3.6)-.5)*3.6;
          float rub = exp(-pow((lane-.82)/.30, 2.))*(.45+n1.g*.9);
          c *= 1. - .36*rub;
          gOil = smoothstep(.60,.80, n2.r*.7+n1.g*.4)*exp(-lane*lane*5.);
          c *= 1. - .45*gOil;
          // Hairline cracks filled with tar.
          float crack = smoothstep(.018,.004, abs(n2.g*.7+n3.r*.3-.5))*smoothstep(.45,.60,n1.r);
          c *= 1. - .62*crack;
          float worn = smoothstep(.30,.56, n2.r*.55+n3.b*.50);
          float dash = step(fract(r.y/12.), .36);
          float inner = (smoothstep(.085,.065,abs(edge-3.6)) + smoothstep(.085,.065,edge))*dash;
          float outer = smoothstep(.095,.075,abs(edge-7.45));
          gLine = clamp(inner+outer, 0., 1.)*worn*.88;
          vec3 paint = r.x < -7. ? vec3(.62,.34,.075) : vec3(.60,.56,.49);
          c = mix(c, paint*(.72+.4*n3.g), gLine);
          float s = abs(fract(r.y/24.)-.5)*24.;
          gSeam = smoothstep(11.86, 11.90, s);
          c = mix(c, mix(vec3(.055,.045,.040), vec3(.24,.17,.12), smoothstep(11.93,11.95,s)), gSeam);
          // Sand banked against the barriers and strewn across the lanes.
          float bank = smoothstep(4.6, 8.3, edge);
          vec4 rake = texture2D(uNoise, r*vec2(.36,.034) + n1.rg*.10);
          gSand = smoothstep(.56,.80, rake.r*.52 + n1.g*.22 + n3.b*.20 + bank*.40 - .04);
          float gust = texture2D(uNoise, vec2(r.x*.045 + uTime*.055, r.y*.0085 - uTime*.17)).r*texture2D(uNoise, vec2(r.x*.13 + uTime*.12, r.y*.028 - uTime*.42)).g;
          gSand = clamp(gSand*.80 + smoothstep(.30,.52,gust)*.26, 0., .95);
          c = mix(c, uDust*(.82+.42*n3.b), gSand);
          diffuseColor.rgb = c; }`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor*.98 - .06*gLine - .20*gOil, .46, 1.); roughnessFactor = mix(roughnessFactor, .97, gSand);
          roughnessFactor = mix(roughnessFactor, .45, gSeam*(1.-gSand));`)
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = gSeam*.8*(1.-gSand);");
    },
  });
  for (const [a, b] of stretches(size)) {
    add(ribbon([[-8.4, 0], [8.4, 0]], a, b, step), road, { cast: false });
    // Slab edge, soffit, and the walkway outside each barrier.
    add(ribbon([[10.6, .12], [10.6, -.62], [8.2, -.95], [-8.2, -.95], [-10.6, -.62], [-10.6, .12]], a, b, step), steel.concrete, { cast: true });
    for (const s of [-1, 1]) {
      const wall = [[8.15, 0], [8.15, .08], [8.33, .30], [8.40, .90], [8.60, .90], [8.67, .30], [8.85, .08], [8.85, .12], [10.6, .12]];
      add(ribbon(s > 0 ? wall : wall.map(([x, y]) => [-x, y]).reverse(), a, b, step), barrier(), { cast: true });
      const rail = [[-.035, -.035], [-.035, .035], [.035, .035], [.035, -.035]];
      for (const h of [.72, 1.18]) add(ribbon(rail.map(([x, y]) => [s * 10.45 + x, .12 + h + y]), a, b, step, { closed: true }), steel.painted, { cast: h > 1 });
      const beam = [[-.32, -.98], [.32, -.98], [.32, -1.04], [.05, -1.1], [.05, -2.35], [.36, -2.42], [.36, -2.5], [-.36, -2.5], [-.36, -2.42], [-.05, -2.35], [-.05, -1.1], [-.32, -1.04]];
      add(ribbon(beam.map(([x, y]) => [s * 7.6 + x, y]), a, b, step, { closed: true }), steel.girder, { cast: false });
    }
  }
  function barrier() {
    return barrier.made ??= std("concrete", .40, { color: 0xe3cfb6, metalness: 0, roughness: 1, normal: 1.3 }, {
      key: "barrier", dust: .35,
      extra(shader) {
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWall;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = uv;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vWall;")
          .replace("#include <roughnessmap_fragment>", `
          { float f = abs(fract(vWall.y/4.)-.5)*4.; vec4 g = texture2D(uNoise, vWall*vec2(.31,.045)); vec4 h = texture2D(uNoise, vWall*vec2(1.9,.21));
            // Cast joints, tyre rub, spalled patches and sun-bleached hazard paint.
            diffuseColor.rgb *= 1. - .72*smoothstep(1.955,1.985,f);
            float low = 1.-smoothstep(.0,.7,vUp.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035,.031,.028), low*smoothstep(.50,.70,h.r*.55+g.g*.5)*.62);
            float panel = step(fract(vWall.y/48.), .25)*low;
            float chev = step(.5, fract((vWall.y + vWall.x*1.4)/1.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.045,.040,.036), vec3(.62,.27,.035), chev), panel*smoothstep(.34,.56,h.g*.6+g.r*.5)*.86);
          }
          #include <roughnessmap_fragment>`);
      },
    });
  }

  // --- Steel ------------------------------------------------------------
  const kit = new Kit();
  // One 12 m bay of Warren truss under the deck edge.
  kit.box("t", .34, .30, 12, 0, -6.6, 0);
  for (const [a, b] of [[-6, -3], [0, -3], [0, 3], [6, 3]]) kit.rod("t", [0, -2.4, a], [0, -6.5, b], .15, 4);
  kit.box("t", .24, 4.2, .24, 0, -4.5, 0);
  kit.box("t", .30, .7, .9, .06, -6.35, -3); kit.box("t", .30, .7, .9, .06, -6.35, 3);
  const truss = kit.bake("t");
  const bays = [];
  for (let d = START; d < END; d += 12) if (standing(d) && standing(d - 6) && standing(d + 6)) for (const s of [-1, 1]) bays.push(at(d, s * 7.6, 0));
  instances(root, truss, steel.girder, bays, { shadow: false, group: 360 });

  kit.box("post", .09, 1.25, .09, 0, .74, 0);
  kit.box("post", .20, .03, .20, 0, .135, 0);
  const posts = [];
  for (let d = START; d < END; d += 3) if (standing(d)) for (const s of [-1, 1]) posts.push(at(d, s * 10.45, 0));
  instances(root, kit.bake("post"), steel.painted, posts, { group: 360 });

  // Twin-column piers with braced legs, reaching past the canyon floor.
  for (const x of [-6.2, 6.2]) {
    kit.box("pier", 2.5, 64, 2.9, x, -39.4, 0);
    kit.box("pier", 3.3, 1.4, 3.7, x, -8.2, 0);
  }
  kit.box("pier", 19, 2.2, 3.4, 0, -7.9, 0);
  for (const y of [-22, -38]) kit.box("pier", 10, 1.6, 1.8, 0, y, 0);
  const pier = kit.bake("pier"), piers = [];
  for (let d = START + 24; d < END; d += 48) if (standing(d)) { const f = at(d, 0, 0, 0, false); piers.push(f); }
  instances(root, pier, steel.concrete, piers, { shadow: false, group: 480 });

  // Through-truss bays the road runs inside.
  const H = 7.6, W = 9.6;
  for (const s of [-1, 1]) {
    for (const z of [-6, 0]) {
      kit.box("bay", .10, H, .44, s * (W - .16), H / 2, z); kit.box("bay", .10, H, .44, s * (W + .16), H / 2, z); kit.box("bay", .34, H, .07, s * W, H / 2, z);
      kit.box("bay", .7, .9, .8, s * W, .5, z);
      kit.rod("bay", [s * W, H - 1.9, z], [s * (W - 2.4), H - .1, z], .12, 4);
    }
    for (const y of [H, H - .52]) kit.box("bay", .50, .10, 12, s * W, y, 0);
    kit.box("bay", .10, .52, 12, s * W, H - .26, 0);
    kit.rod("bay", [s * W, .7, -6], [s * W, H - .5, 0], .13, 4);
    kit.rod("bay", [s * W, H - .5, 0], [s * W, .7, 6], .13, 4);
    kit.box("bay", .06, 1.1, 1.5, s * (W + .2), H - .7, 0);
  }
  for (const z of [-6, 0]) {
    kit.box("bay", W * 2, .10, .42, 0, H + .05, z); kit.box("bay", W * 2, .10, .42, 0, H - .58, z);
    for (let i = -5; i < 5; i++) kit.rod("bay", [i * 1.9, i % 2 ? H : H - .55, z], [(i + 1) * 1.9, i % 2 ? H - .55 : H, z], .055, 4);
  }
  kit.rod("bay", [-W, H + .05, -6], [W, H + .05, 0], .085, 4); kit.rod("bay", [W, H + .05, -6], [-W, H + .05, 0], .085, 4);
  kit.rod("bay", [-W, H + .05, 0], [W, H + .05, 6], .085, 4); kit.rod("bay", [W, H + .05, 0], [-W, H + .05, 6], .085, 4);
  const bay = kit.bake("bay"), through = [];
  for (const [a, b] of [[-150, -78], [372, 456], [1210, 1294], [1880, 1964], [2230, 2314], [3320, 3428], [3930, 3978], [4590, 4662], [5010, 5118]])
    for (let d = a; d < b; d += 12) through.push(at(d + 6, 0, 0));
  instances(root, bay, steel.girder, through, { group: 480 });

  // Sign gantries. Checkpoints carry a lit bar the full width of the road.
  for (const s of [-1, 1]) {
    for (const [x, z] of [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) kit.rod("sign", [s * 9.6 + x, .1, z], [s * 9.6 + x, 8.1, z], .06, 6);
    for (let i = 0; i < 8; i++) {
      kit.rod("sign", [s * 9.6 - .35, .1 + i, -.35], [s * 9.6 + .35, 1.1 + i, -.35], .03, 4);
      kit.rod("sign", [s * 9.6 + .35, .1 + i, .35], [s * 9.6 + .35, 1.1 + i, -.35], .03, 4);
      kit.rod("sign", [s * 9.6 - .35, .1 + i, -.35], [s * 9.6 - .35, 1.1 + i, .35], .03, 4);
    }
    kit.box("sign", 1.3, .5, 1.3, s * 9.6, .3, 0);
  }
  for (const y of [6.7, 8.1]) for (const z of [-.4, .4]) kit.box("sign", 19.9, .13, .13, 0, y, z);
  for (let i = -8; i < 8; i++) for (const z of [-.4, .4]) kit.rod("sign", [i * 1.2, i % 2 ? 6.7 : 8.1, z], [(i + 1) * 1.2, i % 2 ? 8.1 : 6.7, z], .035, 4);
  kit.box("sign", 19, .04, .7, 0, 6.62, 0);
  const sign = kit.bake("sign");
  const gantries = [[-14, 0], ...CHECKPOINTS.map(d => [d - 6, 1]), [LENGTH, 2], [300, 3], [1130, 3], [2060, 3], [2590, 3], [3570, 3], [4180, 3]];
  instances(root, sign, steel.painted, gantries.map(([d]) => at(d, 0, 0)));
  const board = std("paint", .4, { color: 0x3c5a4c, metalness: .25, roughness: 1 }, { dust: .55, grime: 1, key: "board" });
  const boards = new Kit().slab("b", 5.2, 1.9, .12, 0, 0, 0).slab("b", 4.9, .06, .16, 0, .84, 0).slab("b", 4.9, .06, .16, 0, -.84, 0).bake("b");
  instances(root, boards, board, gantries.filter(g => g[1] === 3).flatMap(([d], i) => [at(d, i % 2 ? -4.2 : 3.4, 7.35).multiply(pose(0, 0, .55, i % 3 ? 0 : .07, 0, i % 2 ? .02 : -.045)), ...(i % 2 ? [at(d, 4.2, 7.3).multiply(pose(0, 0, .55))] : [])]));

  const lamp = (color, power) => new THREE.MeshStandardMaterial({ color: 0x140a04, emissive: color, emissiveIntensity: power, roughness: .4 });
  const amber = dusty(lamp(0xff9a2e, 6), air), red = dusty(lamp(0xff2a10, 5), air), white = dusty(lamp(0xffd9a0, 4.5), air);
  const bar = new THREE.BoxGeometry(16.2, .20, .10);
  instances(root, bar, amber, CHECKPOINTS.map(d => at(d - 6, 0, 6.38)), { shadow: false, receive: false });
  instances(root, bar, white, [at(-14, 0, 6.38), at(LENGTH, 0, 6.38)], { shadow: false, receive: false });
  const bulbs = [];
  for (const [d] of gantries) for (const s of [-1, 1]) bulbs.push(at(d, s * 9.6, 8.35));
  instances(root, new THREE.CylinderGeometry(.11, .14, .26, 10), red, bulbs, { shadow: false, receive: false });
  // Start and finish carry a chequered board.
  const check = dusty(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), air, {
    key: "check", dust: .6,
    extra: s => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "vec2 k = floor(vLocal.xy/.55); diffuseColor.rgb = mod(k.x+k.y,2.) < 1. ? vec3(.030) : vec3(.62,.57,.49);"); },
  });
  instances(root, new THREE.BoxGeometry(16.5, 1.1, .08), check, [at(-14, 0, 7.4).multiply(pose(0, 0, .5)), at(LENGTH, 0, 7.4).multiply(pose(0, 0, .5))]);
  const line = std("asphalt", .3, { color: 0xffffff, roughness: 1 }, {
    key: "finish",
    extra: s => { s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "vec2 k = floor(vLocal.xz/.8); diffuseColor.rgb = mix(diffuseColor.rgb*.3, vec3(.60,.55,.47), step(.5, mod(k.x+k.y,2.)));"); },
  });
  for (const d of [0, LENGTH]) { const g = new THREE.PlaneGeometry(16, 2.4).rotateX(-Math.PI / 2); const mesh = add(g, line, { cast: false }); mesh.applyMatrix4(at(d, 0, .012)); }

  // --- Broken spans -----------------------------------------------------
  const hazard = std("plate", .5, { color: 0xffffff, metalness: .55, roughness: 1 }, {
    key: "ramp", dust: .3, grime: .4,
    extra: s => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vRamp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRamp = uv;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vRamp;").replace("#include <map_fragment>", `#include <map_fragment>
        { float side = min(vRamp.x, 15.2-vRamp.x), chev = step(.5, fract((vRamp.y + abs(vRamp.x-7.6)*.9)/3.4));
          vec4 w = texture2D(uNoise, vRamp*vec2(.4,.13));
          float band = max(1.-smoothstep(.55,.60,side), .55*smoothstep(.40,.55,w.r)*step(2.2,side));
          diffuseColor.rgb = mix(diffuseColor.rgb*.55, chev > .5 ? vec3(.78,.32,.03) : vec3(.035,.032,.03), band*smoothstep(.30,.46,w.g*.7+w.b*.3)); }`);
    },
  });
  const chunk = new THREE.DodecahedronGeometry(1, 1);
  {
    const v = chunk.attributes.position;
    for (let i = 0; i < v.count; i++) { p.fromBufferAttribute(v, i); p.multiplyScalar(.72 + .5 * noise(p.x * 2.3 + 9, p.y * 2.3 + p.z * 3.1)); v.setXYZ(i, p.x, p.y, p.z); }
    chunk.computeVertexNormals();
  }
  const rubble = [], bars = [];
  for (const j of JUMPS) {
    const rise = d => RAMP.rise * Math.max(0, (d - j.d) / RAMP.run) ** 2 + .02;
    const wide = 7.6;
    add(ribbon([[-wide, 0], [wide, 0]], j.d, j.lip, 1.3, { rise }), hazard);
    for (const s of [-1, 1]) {
      const g = ribbon(s > 0 ? [[wide, 0], [wide, -.24]] : [[-wide, -.24], [-wide, 0]], j.d, j.lip, 1.3, { rise });
      add(g, steel.girder);
    }
    const frameKit = new Kit();
    for (const x of [-6, -2, 2, 6]) for (const [d, h] of [[14, .40], [19, .75], [24, 1.25]]) {
      frameKit.box("f", .18, h, .18, x, h / 2, -d);
      frameKit.rod("f", [x, .05, -d + 2.4], [x, h, -d], .06, 4);
    }
    frameKit.box("f", 15, .20, .2, 0, 1.42, -25.8);
    const f = add(frameKit.bake("f"), steel.girder); f.applyMatrix4(at(j.d, 0, 0));
    for (const [d, dir] of [[j.lip, 1], [j.land, -1]]) for (let i = 0; i < 46; i++) {
      const x = -10.4 + 20.8 * noise(i * 7.7, d), big = .25 + .75 * noise(i * 3.1, d + 9);
      const f1 = at(d + dir * (noise(i * 5.3, d) * 1.5 - .25), x, -.45 - .3 * noise(i, 4), i * 2.4);
      rubble.push(f1.scale(new THREE.Vector3(big * 1.1, big * .55, big)));
      if (i % 2) bars.push(at(d, x, -.2 - .55 * noise(i, 8), 0).multiply(pose(0, 0, -dir * .75, Math.PI / 2 + (noise(i, 2) - .5) * .9, (noise(i, 3) - .5) * .8, 0)));
    }
    // Warning lamps and boards ahead of the gap.
    for (const s of [-1, 1]) for (const back of [0, 60, 120]) bulbs.push(at(j.d - back, s * 8.5, 1.02));
  }
  // Scanned rock where the art is loaded, a cut lump where it is not.
  const scan = propMaker(air, surfaces)("boulder_b");
  if (scan) {
    const fit = pose(0, 0, 0).makeScale(2.1 / scan.size.x, 2.1 / scan.size.y, 2.1 / scan.size.z).multiply(new THREE.Matrix4().makeTranslation(0, -scan.size.y / 2, 0));
    for (const { geometry, material } of scan.parts) { material.color.setRGB(.80, .74, .68); instances(root, geometry.applyMatrix4(fit), material, rubble); }
    chunk.dispose();
  } else instances(root, chunk, steel.concrete, rubble);
  instances(root, new THREE.CylinderGeometry(.022, .022, 2.1, 5), steel.rust, bars);
  const markers = JUMPS.flatMap(j => [-1, 1].flatMap(s => [0, 24, 48, 72, 96].map(b => at(j.d - b, s * 8.5, 1.02))));
  const beacons = instances(root, new THREE.SphereGeometry(.13, 12, 8), amber.clone(), markers, { shadow: false, receive: false });
  dusty(beacons[0].material, air);
  instances(root, new THREE.CylinderGeometry(.09, .13, .16, 10), steel.dark, markers.map(k => k.clone().multiply(pose(0, -.09, 0))), { shadow: false });

  // --- Boost strips -----------------------------------------------------
  const stripMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air },
    vertexShader: "varying vec2 vUv; varying vec3 vWorld; void main(){ vUv=uv; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `varying vec2 vUv; varying vec3 vWorld; ${HAZE_LITE}
      void main(){ vec2 u = vUv; float along = u.y*10.; float arrow = abs(u.x-.5)*3.2;
        float c = fract(along*.62 + arrow*.55 - uTime*2.4); float chev = smoothstep(.0,.06,c)*(1.-smoothstep(.30,.38,c));
        float side = smoothstep(.0,.03,u.x)*smoothstep(.0,.03,1.-u.x), rim = 1.-smoothstep(.02,.055,min(u.x,1.-u.x));
        float fade = smoothstep(0.,.10,u.y)*smoothstep(0.,.10,1.-u.y);
        float worn = .55+.6*texture2D(uNoise, u*vec2(.7,2.)).g;
        vec3 col = mix(vec3(1.,.26,.03), vec3(1.,.44,.08), chev);
        gl_FragColor = vec4(col*(chev*1.05*worn + rim*.9 + .05)*side*fade, 1.); }`,
  });
  const plate = new Kit().slab("p", 3.5, .035, 9.2, 0, .018, 0).bake("p");
  instances(root, plate, steel.dark, STRIPS.map(s => at(s.d, s.x, .003)), { shadow: false });
  const glow = new THREE.PlaneGeometry(3.3, 9).rotateX(-Math.PI / 2);
  instances(root, glow, stripMaterial, STRIPS.map(s => at(s.d, s.x, .045)), { shadow: false, receive: false });

  return { amber, red, steel, blocks: createBlocks(root, air, surfaces, steel, { amber }), dress: () => dressing(root, air, surfaces, steel, high && !headless), altitude, inside };
}
const HAZE_LITE = "uniform float uTime; uniform sampler2D uNoise;";

// Photo-scanned props share geometry. Materials are cloned per game and dusted.
export function propMaker(air, surfaces) {
  const cache = new Map();
  return name => {
    if (cache.has(name)) return cache.get(name);
    const source = surfaces.prop(name), parts = [];
    if (source) {
      source.updateMatrixWorld(true);
      const root = new THREE.Matrix4().copy(source.matrixWorld).invert();
      const box = new THREE.Box3();
      source.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(q.multiplyMatrices(root, o.matrixWorld));
        const mat = o.material.clone();
        for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) if (mat[key]) { mat[key] = mat[key].clone(); mat[key].needsUpdate = true; mat[key].anisotropy = 4; }
        g.computeBoundingBox();
        box.union(g.boundingBox);
        parts.push({ geometry: g, material: dusty(mat, air, { dust: .32, key: "prop" }) });
      });
      // Stand on the ground, centred.
      const c = box.getCenter(new THREE.Vector3());
      for (const part of parts) part.geometry.translate(-c.x, -box.min.y, -c.z);
      cache.set(name, { parts, size: box.getSize(new THREE.Vector3()) });
    } else cache.set(name, null);
    return cache.get(name);
  };
}

function createBlocks(root, air, surfaces, steel, { amber }) {
  const prop = propMaker(air, surfaces);
  const drumMaterial = steel.std("paint", 1.3, { color: 0xa8300f, metalness: .4, roughness: 1 }, { dust: .5, grime: 1, key: "drum" });
  const simple = {
    drum_red: () => new Kit().spin("d", [[.27, 0], [.285, .012], [.285, .29], [.298, .30], [.285, .31], [.285, .58], [.298, .59], [.285, .60], [.285, .86], [.27, .875], [0, .865]], 28).bake("d").rotateZ(Math.PI / 2),
    tyre: () => new THREE.TorusGeometry(.22, .09, 12, 28).rotateX(Math.PI / 2).translate(0, .09, 0),
    jersey: () => new Kit().sweep("j", [[-.30, 0], [-.30, .08], [-.12, .3], [-.07, .82], [.07, .82], [.12, .3], [.30, .08], [.30, 0]].reverse(), 1.54).bake("j").rotateY(Math.PI / 2),
  };
  const fallback = { drum_red: drumMaterial, tyre: steel.std(null, 1, { color: 0x151413, roughness: .9 }, { dust: .5, key: "tyre" }), jersey: steel.concrete };
  const part = name => prop(name) ?? { parts: [{ geometry: simple[name] ? simple[name]() : simple.drum_red(), material: fallback[name] ?? drumMaterial }] };
  const kit = new Kit();
  // Folded steel road plate with raker legs and a battered chevron board.
  kit.slab("plate", 3.3, .95, .07, 0, .66, 0, -.16); kit.slab("plate", 3.3, .10, .10, 0, 1.15, .08); kit.slab("plate", 3.3, .10, .10, 0, .20, -.07);
  for (const x of [-1.45, -.5, .5, 1.45]) { kit.rod("legs", [x, 1.12, .02], [x, .04, -.85], .045, 6); kit.box("legs", .16, .05, 1.2, x, .03, -.35); }
  const chevron = steel.std("plate", .7, { color: 0xffffff, metalness: .4, roughness: 1 }, {
    key: "chevron", dust: .35, grime: .8,
    extra: s => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      { float c = step(.5, fract((vLocal.x*sign(vLocal.x) + vLocal.y*.9)/.62)); vec4 w = texture2D(uNoise, vLocal.xy*.6);
        diffuseColor.rgb = mix(diffuseColor.rgb*.5, c > .5 ? vec3(.80,.30,.025) : vec3(.62,.57,.49), smoothstep(.28,.44,w.r*.6+w.b*.35)); }`); },
  });
  const board = kit.bake("plate"), legs = kit.bake("legs"), bulb = new THREE.SphereGeometry(.09, 12, 8);
  const defs = { drum: part("drum_red"), tyre: part("tyre"), jersey: part("jersey") };

  // Every loose piece gets its own launch when the row is hit.
  const lots = { drum: [], tyre: [], jersey: [], board: [], legs: [], bulb: [] };
  for (const b of BLOCKS) {
    const put = (type, x, h, z, turn = 0, heavy = 1, lay = 0) => lots[type].push({ id: b.id, home: at(b.d - z, b.x + x, h, turn).multiply(pose(0, 0, 0, lay)), heavy, side: x });
    if (b.kind === 0) {
      put("jersey", -.82, 0, 0, .10, 3); put("jersey", .82, 0, .12, -.07, 3);
      put("drum", -1.3, 0, -1.1, .4); put("drum", 1.25, 0, -1.25, 2.1); put("tyre", .1, 0, -1.0, 1); put("tyre", .12, .19, -1.0, 2);
      put("bulb", -.82, .92, 0); put("bulb", .82, .92, .12);
    } else if (b.kind === 1) {
      put("drum", -1.15, 0, 0, .3); put("drum", -.40, 0, .1, 1.7); put("drum", .38, 0, -.05, 2.9); put("drum", 1.12, 0, .12, 4.2);
      put("drum", -.75, 0, -.72, 1.2); put("drum", .02, 0, -.68, 5.2); put("drum", .78, 0, -.70, 3.3);
      put("drum", -.36, .88, -.30, .8); put("tyre", 1.5, 0, -.9, .3); put("tyre", 1.5, .19, -.9, 1.3); put("tyre", -1.6, 0, -.5, .3);
    } else {
      put("board", 0, 0, 0, 0, 2); put("legs", 0, 0, 0, 0, 2); put("bulb", -1.45, 1.28, -.02); put("bulb", 1.45, 1.28, -.02);
      put("drum", -1.9, 0, -.7, 1.1); put("tyre", 1.7, 0, -.5, .5); put("tyre", 1.72, .19, -.5, 2.5);
    }
  }
  const meshes = {};
  const make = (type, parts) => { meshes[type] = parts.flatMap(({ geometry, material }) => instances(root, geometry, material, lots[type].map(l => l.home))); meshes[type].forEach(k => { k.frustumCulled = false; }); };
  make("drum", defs.drum.parts); make("tyre", defs.tyre.parts); make("jersey", defs.jersey.parts);
  make("board", [{ geometry: board, material: chevron }]); make("legs", [{ geometry: legs, material: steel.dark }]); make("bulb", [{ geometry: bulb, material: amber }]);

  const flying = new Set(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scl = new THREE.Vector3(), turn = new THREE.Quaternion(), axis = new THREE.Vector3();
  const write = (type, i, matrix) => { for (const k of meshes[type]) { k.setMatrixAt(i, matrix); k.instanceMatrix.needsUpdate = true; } };
  return {
    reset() {
      flying.clear();
      for (const type of Object.keys(lots)) lots[type].forEach((l, i) => { if (l.moved) { l.moved = false; write(type, i, l.home); } });
    },
    hit(id, speed) {
      const row = BLOCKS[id];
      orient(row.d, m);
      const ahead = new THREE.Vector3(-m.elements[8], -m.elements[9], -m.elements[10]), side = new THREE.Vector3(m.elements[0], m.elements[1], m.elements[2]);
      for (const type of Object.keys(lots)) lots[type].forEach((l, i) => {
        if (l.id !== id) return;
        const r = noise(i * 3.7, id * 5.1), t = noise(i * 9.1, id * 2.3), kick = speed / l.heavy;
        l.moved = true;
        const v = ahead.clone().multiplyScalar(kick * (.55 + r * .5)).addScaledVector(side, (l.side * 1.6 + (t - .5) * 7) * 2.2 / l.heavy);
        v.y += (5 + 8 * r) / Math.sqrt(l.heavy);
        flying.add({ type, i, v, spin: new THREE.Vector3(r - .5, t - .5, r * t - .3).normalize(), rate: (6 + 9 * t) / l.heavy, matrix: l.home.clone(), floor: l.home.elements[13], life: 4.5 });
      });
    },
    update(dt) {
      for (const f of flying) {
        f.life -= dt;
        f.matrix.decompose(pos, rot, scl);
        f.v.y -= 19 * dt;
        pos.addScaledVector(f.v, dt);
        if (pos.y < f.floor && f.v.y < 0 && f.life > 1) { pos.y = f.floor; f.v.y *= -.38; f.v.x *= .72; f.v.z *= .72; f.rate *= .7; }
        rot.premultiply(turn.setFromAxisAngle(axis.copy(f.spin), f.rate * dt));
        f.matrix.compose(pos, rot, scl);
        write(f.type, f.i, f.matrix);
        if (f.life <= 0) flying.delete(f);
      }
    },
  };
}

// Set dressing outside the barriers, where nobody can hit it.
function dressing(root, air, surfaces, steel, rich) {
  const prop = propMaker(air, surfaces);
  const scatter = (name, count, make, options) => {
    const def = prop(name);
    if (!def) return;
    const list = [];
    for (let i = 0; i < count; i++) { const f = make(i, def.size); if (f) list.push(f); }
    for (const { geometry, material } of def.parts) instances(root, geometry, material, list, { group: 700, ...options });
  };
  const spot = (i, seed) => 60 + (LENGTH + 500) * noise(i * 13.7, seed);
  const ledge = (i, seed, scale = 1) => { const d = spot(i, seed), s = noise(i * 5.1, seed + 3) > .42 ? 1 : -1; return standing(d - 3) && standing(d + 3) ? at(d, s * (9.25 + .6 * noise(i, seed)), .12, i * 1.9, true, scale) : null; };
  const n = rich ? 1 : .4;
  scatter("drum", 150 * n, i => ledge(i, 41));
  scatter("drum_red", 90 * n, i => ledge(i, 43));
  scatter("tyre", 110 * n, i => ledge(i, 47));
  scatter("jerrycan", 60 * n, i => ledge(i, 53));
  scatter("floods", 46 * n, (i, size) => {
    const d = 90 + i * 108, s = i % 2 ? 1 : -1;
    return standing(d) ? at(d, s * 9.6, .12, s > 0 ? Math.PI / 2 + .5 : -Math.PI / 2 - .5, true, 2.35 / Math.max(.5, size.y)) : null;
  });
}
