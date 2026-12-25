// The desert itself: one strip of ground that runs from wall to wall, the
// flood standing in it, and the stone that has fallen on both.
import * as THREE from "three";
import { LENGTH, WASHES, lift, shallowsAt } from "./sim.js";
import { AFTER, BEFORE, flooded, heading, shore, spread, surface } from "./route.js";
import { ROCK, SUN, stoneRelief, weathered } from "./air.js";
import { hook, inject, rimLight } from "../../pbr-craft.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
export function random(seed) { let i = 0; return (a = 0, b = 1) => a + (b - a) * hash(++i, 17, seed); }
function value(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * p + (c - a) * q + (a - b - c + d) * p * q;
}
const fbm = (x, y, s, octaves = 3) => { let sum = 0, all = 0; for (let o = 0, a = 1; o < octaves; o++, a *= .5) { sum += value(x * (1 << o), y * (1 << o), s + o) * a; all += a; } return sum / all; };

// Where the cliffs stand, one figure per 150 m from 450 m before the grid:
// [distance to the foot, height]. The left wall stays low so the evening sun
// reaches the floor and lights the tall one opposite.
const RIGHT = [[70, 46], [62, 44], [50, 40], [46, 36], [74, 32], [126, 30], [165, 36], [185, 42], [175, 34], [146, 38], [124, 44], [92, 46], [56, 50], [37, 56], [35, 62], [41, 58], [45, 52], [38, 60], [33, 58], [22, 60], [15.5, 64], [17, 68], [15.5, 60], [16.5, 72], [20, 64], [32, 56], [28, 58], [16.5, 68], [18, 72], [15.5, 62], [15.5, 68], [17, 60], [28, 54], [45, 48], [64, 42], [96, 40], [140, 38]];
const LEFT = [[58, 14], [66, 9], [60, 7], [56, 6.5], [84, 9], [146, 20], [200, 26], [215, 30], [195, 24], [168, 26], [146, 28], [112, 26], [66, 20], [41, 15], [31, 14], [34, 16], [38, 17], [41, 14], [31, 13], [20, 12], [15.2, 11], [16, 14], [16.5, 11], [15, 13], [18, 12], [29, 14], [31, 13], [17.5, 11], [15.5, 14], [16.5, 11], [15, 12], [17, 13], [27, 15], [42, 18], [74, 26], [112, 32], [150, 36]];
const table = (list, d, k) => { const at = clamp((d + 450) / 150, 0, list.length - 1.001), i = Math.floor(at), t = at - i; return mix(list[i][k], list[i + 1][k], t * t * (3 - 2 * t)); };
export const foot = (side, d) => table(side < 0 ? LEFT : RIGHT, d, 0);

// Ground past the racing room, out to the foot of the cliffs.
export function ground(d, u) {
  const far = Math.abs(u);
  if (far <= 14) return surface(d, u);
  const F = foot(Math.sign(u), d), wet = flooded(d), edge = 14 + (F - 14) * .60;
  const flat = surface(d, Math.sign(u) * 14) - lift(d) + lift(d) * smooth(36, 15, far);
  const crest = 1 - Math.abs(2 * fbm(d / 74 + u * .006, u / 46, 5, 2) - 1), open = smooth(30, 110, F);
  const dune = (crest * crest * 6.5 + fbm(d / 21, u / 17, 8, 2) * .9) * open * smooth(15, 64, far) + .8 * smooth(14, F, far) + (fbm(d / 6, u / 5, 9, 2) - .5) * .22 * smooth(14, 18, far);
  const pool = 1.9 * smooth(edge - 3, F, far) + (fbm(d / 9, u / 8, 12, 2) - .55) * .5 * smooth(14, 20, far);
  return flat + mix(dune, pool, wet);
}

// [metres past the foot, share of the height, how much of it is bare rock]
const TALL = [[0, 0, .25], [1.3, .035, .6], [2.0, .10, .9], [2.6, .19, 1], [3.0, .29, 1], [3.5, .37, 1], [6.2, .40, .75], [6.9, .50, 1], [7.4, .60, 1], [8.0, .70, 1], [8.5, .77, 1], [12, .80, .75], [12.7, .89, 1], [13.6, .98, 1], [16, 1.02, .8], [34, 1.07, .55], [80, 1.02, .5], [190, 1.16, .55], [420, .8, .5]];
const STEPPED = [[0, 0, .25], [1.0, .06, .6], [1.6, .20, .95], [2.0, .38, 1], [2.5, .56, 1], [4.0, .60, .75], [4.6, .78, 1], [5.2, .94, 1], [7.5, 1.02, .75], [24, 1.12, .4], [47, 1.3, .5], [52, 2.0, .95], [55, 2.8, 1], [58, 3.5, 1], [63, 3.6, .8], [66, 4.25, 1], [90, 4.5, .55], [200, 4.2, .5], [430, 2.6, .5]];
const INNER = Array.from({ length: 21 }, (_, i) => (i - 10) * 1.4), REACH = [.10, .24, .42, .62, .82];

let kept = null;
export function terrain(gap = 3, bake = true) {
  if (kept?.gap === gap) return kept;
  const rows = [];
  for (let d = -BEFORE + 6; d < LENGTH + AFTER - 10; d += (d < -190 || d > LENGTH + 260 ? 3 : 1) * gap) rows.push(d);
  const side = REACH.length + TALL.length, wide = INNER.length + side * 2, count = rows.length * wide;
  const pos = new Float32Array(count * 3), course = new Float32Array(count * 3), out = { x: 0, z: 0 };
  rows.forEach((d, i) => {
    const line = [];
    for (const s of [-1, 1]) {
      const F = foot(s, d), grow = smooth(13, 60, F), column = [];
      for (const t of REACH) { const u = s * (14 + Math.max(.05, F - 14) * t); column.push([u, ground(d, u), Math.abs(u), t > .7 ? .12 : 0]); }
      const base = ground(d, s * F), notch = 1 - Math.abs(2 * value(d / 64, s * 3, 41) - 1), H = table(s < 0 ? LEFT : RIGHT, d, 1) * (.80 + .42 * fbm(d / 88, s, 44, 2)) * (1 - .42 * smooth(.74, 1, notch));
      let up = F;
      for (const [push, share, bare] of s < 0 ? STEPPED : TALL) {
        const rise = Math.min(1, share * 3), y = base + H * share + (fbm(d / 13, share * 5, 47) - .5) * H * .05 * rise;
        // Buttresses, then flutes between them, then broken edges.
        const swell = (fbm(d / 34, share * .8 + s * 9, 51, 2) - .38) * (s < 0 ? 7 : 11) * rise + (value(d / 7.5, share * 2.2, 57) - .5) * 2.6 * rise + (value(d / 2.7, share * 11, 61) - .5) * 1.1 * rise;
        const u = Math.max(13.9 + share * 2, F + push * (1 + grow * .6) + swell * (push > 70 ? 6 : 1));
        const last = column.at(-1);
        up += Math.hypot(u - Math.abs(last[0]), y - last[1]);
        column.push([s * u, y, up, bare]);
      }
      line.push(column);
    }
    const all = [...line[0].reverse(), ...INNER.map(u => [u, ground(d, u), u, 0]), ...line[1]];
    all.forEach(([u, y, up, bare], j) => {
      const k = (i * wide + j) * 3;
      spread(d, u, out);
      pos[k] = out.x; pos[k + 1] = y; pos[k + 2] = out.z;
      // Offset on the floor, metres up the face on the wall.
      course[k] = d; course[k + 1] = up * (u < 0 && j < side ? -1 : 1); course[k + 2] = bare;
    });
  });
  const index = new Uint32Array((rows.length - 1) * (wide - 1) * 6);
  let n = 0;
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < wide - 1; j++) { const a = i * wide + j; index.set([a, a + 1, a + wide, a + 1, a + wide + 1, a + wide], n); n += 6; }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  whole.setIndex(new THREE.BufferAttribute(index, 1));
  whole.computeVertexNormals();
  const normal = whole.attributes.normal.array, shade = new Uint8Array(count * 2).fill(255);
  if (bake) shadeLand(pos, normal, shade, rows.length, wide);
  return kept = { gap, rows, wide, side, pos, normal, course, shade, index };
}

// Marches a coarse height map toward the sun, and round the compass for sky
// light. The live shadow map only covers the cars and the near walls.
const CELL = 5;
let grid = null;
function shadeLand(pos, normal, shade, rows, wide) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  const w = Math.ceil((x1 - x0) / CELL) + 2, h = Math.ceil((z1 - z0) / CELL) + 2, map = new Float32Array(w * h).fill(-50);
  for (let i = 0; i < rows; i++) for (let j = 0; j < wide - 1; j++) {
    const a = (i * wide + j) * 3, b = a + 3, steps = Math.min(90, Math.ceil(Math.hypot(pos[b] - pos[a], pos[b + 2] - pos[a + 2]) / 4)) || 1;
    for (let q = 0; q < steps; q++) { const t = q / steps, k = ((mix(pos[a + 2], pos[b + 2], t) - z0) / CELL | 0) * w + ((mix(pos[a], pos[b], t) - x0) / CELL | 0), y = mix(pos[a + 1], pos[b + 1], t); if (y > map[k]) map[k] = y; }
  }
  const at = (x, z) => { const i = (x - x0) / CELL | 0, j = (z - z0) / CELL | 0; return i < 0 || j < 0 || i >= w || j >= h ? -50 : map[j * w + i]; };
  const flat = Math.hypot(SUN.x, SUN.z), sx = SUN.x / flat, sz = SUN.z / flat, rise = SUN.y / flat;
  const sunny = (x, y, z) => { let s = 1; for (let r = 7; r < 230; r += r < 60 ? 4 : 9) { s = Math.min(s, .5 + (y + r * rise - at(x + sx * r, z + sz * r)) / (.6 + r * .10)); if (s <= 0) return 0; } return clamp(s); };
  const rose = Array.from({ length: 8 }, (_, i) => [Math.cos(i * .785 + .3), Math.sin(i * .785 + .3)]);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] + normal[i] * 5, y = pos[i + 1] + .5, z = pos[i + 2] + normal[i + 2] * 5, k = i / 3 * 2;
    shade[k] = 255 * sunny(x, y, z);
    let open = 0;
    for (const [cx, cz] of rose) { let worst = 0; for (const r of [7, 15, 30, 60]) worst = Math.max(worst, (at(x + cx * r, z + cz * r) - y) / r); open += 1 - worst / Math.hypot(1, worst); }
    shade[k + 1] = 255 * clamp(.18 + open / 8 * .86);
  }
  grid = sunny;
}
// How much sun a point gets, for stones that stand past the shadow map.
export const sunAt = (x, y, z) => grid ? grid(x, y, z) : 1;

// The strata reader without the loose-stone colour stage.
const STRATA = ROCK.slice(0, ROCK.indexOf("vec2 gFace;")) + "vec2 gFace;\n";
const LAND = /* glsl */ `
{ float d = vCourse.x, u = vCourse.y, far = length(vWorld-cameraPosition); vec2 p = vWorld.xz; vec3 up = normalize(vUp);
  vec4 n1 = texture2D(uNoise, p*.0105), n2 = texture2D(uNoise, p*.083);
  float wall = smoothstep(.34, .58, vCourse.z + (n2.r-.5)*.55 + (.72-up.y)*.35);
  // Wind-combed sand: fine ripples riding on broad ones.
  vec4 s1 = texture2D(uSand, p*.17 + n1.rg*.5), s2 = texture2D(uSand, p.yx*.029); float crest = clamp((.99-s1.a)*11., 0., 1.), swell = clamp((.99-s2.a)*11., 0., 1.);
  vec3 sand = mix(vec3(.40,.205,.115), vec3(.64,.405,.262), crest*.42+swell*.34+n1.r*.30-.03); sand = mix(sand, sand*vec3(1.02,.80,.70), smoothstep(1250.,1650.,d+(n1.g-.5)*300.)*.8); gSlope = (s1.xy*2.-1.)*.62; gAt = p; float rough = .96;
  gHollow = mix(1., s1.b, .55);
  // Ruts: many passes pressed side by side, darker and tighter than loose sand.
  float lane = smoothstep(11.5, 7.6, abs(u) + (n2.g-.5)*3.)*(1.-wall);
  if (lane > .01) { vec2 r = vec2(u*.105, d*.0026); float r0 = texture2D(uNoise, r).g, r1 = texture2D(uNoise, r+vec2(.012,0.)).g, g0 = texture2D(uNoise, r*vec2(3.1,1.7)+.4).r, g1 = texture2D(uNoise, r*vec2(3.1,1.7)+.4+vec2(.016,0.)).r;
    float press = smoothstep(.60,.40,r0)*.7+smoothstep(.58,.40,g0)*.5, tread = sin(d*20.9+sign(sin(u*24.))*1.2)*smoothstep(26., 9., far)*press;
    gRut = ((r1-r0)*3.6+(g1-g0)*3.2)*lane; sand = mix(sand, sand*vec3(.72,.66,.62), lane*press*.8); sand *= 1.-.10*tread*lane; rough -= .16*lane*press; }
  // Flood mud, dried and curled, wherever water stood last week.
  float low = smoothstep(2.6, .5, vWorld.y + (n1.g-.5)*2.4)*(1.-wall)*uWet, cracked = low*smoothstep(-.02,.10,vWorld.y);
  if (cracked > .01) { vec4 m = texture2D(uMud, p*.21); vec3 mud = mix(vec3(.30,.155,.085), vec3(.60,.385,.235), m.a*.65+n2.r*.35)*(.45+.55*m.b); sand = mix(sand, mud, cracked); gSlope = mix(gSlope, (m.xy*2.-1.)*1.1, cracked); gHollow = mix(gHollow, m.b, cracked); }
  // The bed: pebbles of every colour the cliffs have shed.
  float bed = smoothstep(.12,-.06,vWorld.y)*(1.-wall);
  if (bed > .01) { vec4 a = texture2D(uPebble, p*.36), b = texture2D(uPebble, p.yx*.13+.3); float hue = texture2D(uNoise, floor(p*3.2)*.137).b; vec3 stone = mix(vec3(.31,.155,.095), vec3(.62,.47,.35), smoothstep(.35,.7,hue*.5+n2.b*.5)); stone = mix(stone, vec3(.23,.215,.20), smoothstep(.55,.72,n2.g)*.7);
    stone *= .30+.95*a.a*(.6+.6*b.a); sand = mix(sand, stone, bed); gSlope = mix(gSlope, (a.xy*2.-1.)*1.25, bed); gHollow = mix(gHollow, a.b*mix(1.,b.b,.5), bed); rough = mix(rough, .55, bed); }
  vec2 face = vec2(d, abs(u)); vec4 r1 = vec4(.5,.5,1.,.9), r2 = r1;
  if (wall > .01) { r1 = texture2D(uRock, face*vec2(.058,.066)); r2 = texture2D(uRock, face*.27+.3); vec4 broad = texture2D(uNoise, face*.0131);
    vec3 stone = strata(face, vWorld.y, r1, broad)*(.70+.42*r2.b); float ledge = smoothstep(.66,.92,up.y)*smoothstep(.30,.55,broad.g+.1); stone = mix(stone, sand, ledge*.9);
    sand = mix(sand, stone, wall); gHollow = mix(gHollow, r1.b*mix(1.,r2.b,.7), wall); rough = mix(rough, .84, wall); gStone = vec4((r1.xy*2.-1.)*1.7, (r2.xy*2.-1.)*1.0*smoothstep(90.,20.,far))*wall*(1.-ledge*.8); gFace = face; }
  gSlope *= (1.-wall)/(1.+far*.012); gRough = rough; gHollow *= mix(.30, 1., vShade.y); diffuseColor.rgb = sand; }`;

export function createLand(root, air, surfaces, { gap = 3, bake = true, high = true, shadows = true } = {}) {
  const land = terrain(gap, bake), { rows, wide, pos } = land;
  const share = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(land.normal, 3), course: new THREE.BufferAttribute(land.course, 3), shade: new THREE.BufferAttribute(land.shade, 2, true) };
  const material = weathered(new THREE.MeshStandardMaterial({ name: "Desert", roughness: 1, metalness: 0 }), air, {
    key: "land", vertex: "attribute vec3 course; attribute vec2 shade; varying vec3 vCourse; varying vec2 vShade; //main vCourse = course; vShade = shade;",
    head: `varying vec3 vCourse; varying vec2 vShade; uniform sampler2D uSand, uMud, uPebble; uniform float uWet; vec2 gSlope, gAt; float gRut = 0., gRough = 1.; ${STRATA}`,
    color: LAND, light: "{ float off = length(vWorld.xz-uShade.xy), baked = mix(1., vShade.x, uShade.w*smoothstep(uShade.z*.74, uShade.z, off)); reflectedLight.directDiffuse *= baked; reflectedLight.directSpecular *= baked; }",
    uniforms: { uRock: { value: surfaces.cliff() }, uSand: { value: surfaces.detail("sand") }, uMud: { value: surfaces.mud() }, uPebble: { value: surfaces.pebble() }, uWet: { value: 1 } },
  });
  hook(material, "relief", shader => {
    shader.fragmentShader = inject(shader.fragmentShader, "#include <roughnessmap_fragment>", "roughnessFactor *= gRough;");
    shader.fragmentShader = inject(shader.fragmentShader, "#include <normal_fragment_maps>", "normal = bendBy(normal, -vViewPosition, gAt, gSlope); if (abs(gRut) > .002) normal = bendBy(normal, -vViewPosition, vec2(vCourse.y, vCourse.x), vec2(-gRut, 0.)); if (dot(gStone, gStone) > .0) { normal = bendBy(normal, -vViewPosition, gFace, gStone.xy); normal = bendBy(normal, -vViewPosition, gFace, gStone.zw); }");
  });
  if (high) rimLight(material, { sun: air.uSun, tint: 0xffb676, strength: .5, power: 4, mask: "smoothstep(.4,.9,vCourse.z)*vShade.x" });
  const span = Math.max(2, Math.round(90 / gap));
  for (let i = 0; i < rows.length - 1; i += span) {
    const g = new THREE.BufferGeometry(), end = Math.min(rows.length - 1, i + span);
    for (const [name, a] of Object.entries(share)) g.setAttribute(name, a);
    g.setIndex(new THREE.BufferAttribute(land.index.subarray(i * (wide - 1) * 6, end * (wide - 1) * 6), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (let r = i; r <= end; r += Math.max(1, end - i >> 2)) for (let j = 0; j < wide; j++) box.expandByPoint(v.fromArray(pos, (r * wide + j) * 3));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    g.boundingSphere.radius += 6;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "Desert"; mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }
  return { material, land };
}

// --- Loose stone -----------------------------------------------------------

// A ball pushed about by noise, then split along flat planes: a fallen block.
export function stoneGeometry(seed, detail = 3, squash = .8) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, r = random(seed), v = new THREE.Vector3();
  const cuts = Array.from({ length: 9 }, () => [new THREE.Vector3(r(-1, 1), r(-.7, 1), r(-1, 1)).normalize(), r(.56, .84)]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(.84 + .34 * fbm(v.x * 1.7 + seed, v.y * 1.7 + v.z * 2.1, seed));
    for (const [n, h] of cuts) { const over = v.dot(n) - h; if (over > 0) v.addScaledVector(n, -over * .94); }
    v.multiplyScalar(1 + .05 * (value(v.x * 6 + 9, v.y * 6 + v.z * 5, seed + 4) - .5));
    p.setXYZ(i, v.x, v.y * squash, v.z);
  }
  return weld(g);
}
// Icosahedrons come unshared. Join equal corners so the light rolls over them.
function weld(g) {
  const p = g.attributes.position, seen = new Map(), pos = [], index = [];
  for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map(n => Math.round(n * 2e3)).join(); if (!seen.has(key)) { seen.set(key, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } index.push(seen.get(key)); }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(index.filter((_, i) => { const t = i - i % 3; return index[t] !== index[t + 1] && index[t + 1] !== index[t + 2] && index[t] !== index[t + 2]; }));
  out.computeVertexNormals();
  g.dispose();
  return out;
}
export function rockMaterial(air, surfaces, high = true, key = "") {
  const m = stoneRelief(weathered(new THREE.MeshStandardMaterial({ name: "Sandstone", color: 0xffffff, roughness: .86, metalness: 0 }), air, { rock: surfaces.cliff(), key: "stone" + key }));
  return high ? rimLight(m, { sun: air.uSun, tint: 0xffb676, strength: .6, power: 4 }) : m;
}
const spot = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), matrix = new THREE.Matrix4(), euler = new THREE.Euler();
export const stand = (d, u, sink, sx, sy, sz, yaw = 0, tip = 0, roll = 0) => { spread(d, u, spot); spot.y = ground(d, u) - sink; return new THREE.Matrix4().compose(spot, turn.setFromEuler(euler.set(tip, yaw, roll)), size.set(sx, sy, sz)); };

// Splits a crowd into stretches of course, so each can be culled.
export function scatter(root, geometry, material, list, { shadow = false, stretch = 260, name = "" } = {}) {
  const groups = new Map(), made = [];
  for (const o of list) { const key = Math.floor(o.d / stretch); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); }
  for (const group of groups.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, group.length);
    group.forEach((o, i) => { mesh.setMatrixAt(i, o.m); if (o.c) mesh.setColorAt(i, o.c); });
    mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    root.add(mesh); made.push(mesh);
  }
  return made;
}

// A span of rock left standing over the course. Its legs drop straight into the
// foot of each cliff, and the crown is thinnest where the weather got through.
function archGeometry(d, height, thick, seed) {
  const left = foot(-1, d) + 3, right = foot(1, d) + 3, pos = [], index = [], n = 52, m = 24, a = heading(d), out = { x: 0, z: 0 }, base = surface(d, 0) - lift(d) - 5;
  const path = t => { const k = 2 * t - 1, w = Math.sign(k) * Math.pow(Math.abs(Math.sin(k * Math.PI / 2)), .62); return [mix(-left, right, (w + 1) / 2), base + (height + 5) * Math.pow(Math.cos(k * Math.PI / 2), .58)]; };
  for (let i = 0; i <= n; i++) {
    const t = .002 + .996 * i / n, [u, y] = path(t), [u0, y0] = path(Math.max(0, t - .012)), [u1, y1] = path(Math.min(1, t + .012)), l = Math.hypot(u1 - u0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (u1 - u0) / l;
    const fat = thick * (1 + .85 * Math.pow(Math.abs(2 * t - 1), 2.2)) * (.8 + .45 * fbm(t * 5, 2, seed));
    for (let j = 0; j <= m; j++) {
      const q = j % m / m * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), r = fat * (.76 + .5 * fbm(t * 9 + c, s * 1.6 + 5, seed + 3)) * (1 - .14 * Math.pow(Math.abs(c * s) * 2, 2));
      const ledge = (value(3, (y + ny * c * r) * .55, seed + 8) - .5) * 1.3, along = s * (r * 1.15 + ledge);
      spread(d, u + nx * c * r, out);
      pos.push(out.x + Math.sin(a) * along, y + ny * c * r, out.z - Math.cos(a) * along);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const k = i * (m + 1) + j; index.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Close the seam round the tube.
  const v = g.attributes.normal;
  for (let i = 0; i <= n; i++) { const k = i * (m + 1), e = k + m, x = v.getX(k) + v.getX(e), y = v.getY(k) + v.getY(e), z = v.getZ(k) + v.getZ(e), l = Math.hypot(x, y, z) || 1; v.setXYZ(k, x / l, y / l, z / l); v.setXYZ(e, x / l, y / l, z / l); }
  return g;
}
// A tower of soft and hard beds: neck in, shoulder out, cap on top.
function hoodooGeometry(seed) {
  const pos = [], index = [], n = 30, m = 18, r = random(seed), lean = r(-.12, .12);
  for (let i = 0; i <= n; i++) {
    const t = i / n, bed = fbm(t * 7, 1, seed), cap = smooth(.80, .84, t) * .55, girth = (.30 * Math.pow(1 - t, 1.6) + .11 + .13 * bed + cap * (.25 + .1 * r())) * smooth(1.02, .97, t);
    for (let j = 0; j <= m; j++) { const q = j % m / m * Math.PI * 2, k = girth * (.8 + .4 * fbm(Math.cos(q) * 1.4 + 5, Math.sin(q) * 1.4 + t * 6, seed + 2)); pos.push(Math.cos(q) * k + lean * t * t, t, Math.sin(q) * k); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const k = i * (m + 1) + j; index.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}
// A mesa: talus skirt, sheer face, a step, a flat top.
function mesaGeometry(seed) {
  const pos = [0, 1, 0], index = [], shape = [[0, 1.0], [.30, .74], [.36, .63], [.70, .58], [.72, .50], [.99, .46], [1, .40]], m = 40;
  shape.forEach(([y, r], i) => { for (let j = 0; j < m; j++) { const q = j / m * Math.PI * 2, k = r * (.72 + .55 * fbm(Math.cos(q) * 1.5 + 4, Math.sin(q) * 1.5 + 4, seed, 4)) + (value(j * .9, i, seed + 5) - .5) * .06; pos.push(Math.cos(q) * k, y + (value(j * .4, i, seed + 8) - .5) * .05 * (i && i < 6), Math.sin(q) * k); } });
  for (let i = 0; i < shape.length - 1; i++) for (let j = 0; j < m; j++) { const a = 1 + i * m + j, b = 1 + i * m + (j + 1) % m; index.push(a, a + m, b, b, a + m, b + m); }
  for (let j = 0; j < m; j++) index.push(1 + 6 * m + j, 0, 1 + 6 * m + (j + 1) % m);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

export const ARCHES = [[1650, 30, 4.4], [3186, 34, 5.2], [3385, 27, 3.8], [4452, 33, 4.6]];
export function createStone(root, air, surfaces, { high = true, headless = false, shadows = true } = {}) {
  const material = rockMaterial(air, surfaces, high), r = random(77);
  const blocks = [3, 8, 14].map((s, i) => stoneGeometry(s, headless ? 1 : high ? 3 : 2, [.8, .7, .95][i])), pebbles = [21, 27].map(s => stoneGeometry(s, headless ? 0 : 1, .55));
  const lists = [[], [], []], small = [[], []];
  const total = headless ? 60 : high ? 620 : 300;
  for (let i = 0; i < total; i++) {
    // Most fallen rock lies near the cliff it fell from.
    const d = r(-160, LENGTH + 260), s = r() < .5 ? -1 : 1, F = foot(s, d), near = r() < .72, u = s * (near ? F - Math.pow(r(), 2) * Math.min(26, F - 13) * .9 : r(15, Math.max(16, F))), k = near ? .5 + Math.pow(r(), 3) * 3.4 : .3 + Math.pow(r(), 3) * 1.5;
    if (Math.abs(u) - k * 1.1 < 13.6) continue;
    lists[i % 3].push({ d, m: stand(d, u, k * .28, k * r(.8, 1.25), k * r(.7, 1.1), k * r(.8, 1.25), r(0, 6.3), r(-.3, .3), r(-.3, .3)) });
  }
  // Stones on the bed. They stay under the surface wherever a car may drive.
  for (let i = 0; i < (headless ? 40 : high ? 2100 : 700); i++) {
    const w = WASHES[Math.floor(r() * 3.999)], d = r(w.from + 14, w.to - 14), F = Math.min(foot(-1, d), foot(1, d)), u = r() < .6 ? r(-13, 13) : (r() < .5 ? -1 : 1) * r(13, Math.max(15, F * .8)), bar = Math.abs(u - shallowsAt(d)) < 3.2;
    const k = bar ? r(.05, .10) : Math.abs(u) < 13 ? r(.10, .34) : r(.15, .8);
    small[i % 2].push({ d, m: stand(d, u, k * .16, k * r(.8, 1.4), k * r(.7, 1), k * r(.8, 1.4), r(0, 6.3)) });
  }
  // Dry gravel along the margins of the track.
  for (let i = 0; i < (headless ? 20 : high ? 1500 : 500); i++) {
    const d = r(130, LENGTH), s = r() < .5 ? -1 : 1; if (shore(d) < 6) continue;
    const u = s * (9 + Math.pow(r(), 1.6) * Math.min(26, foot(s, d) - 9)), k = r(.05, .26) * (Math.abs(u) > 14 ? 1.7 : .7);
    small[i % 2].push({ d, m: stand(d, u, k * .2, k * r(.8, 1.4), k, k * r(.8, 1.4), r(0, 6.3)) });
  }
  lists.forEach((list, i) => scatter(root, blocks[i], material, list, { shadow: shadows, name: "Fallen rock" }));
  small.forEach((list, i) => scatter(root, pebbles[i], material, list, { shadow: false, name: "Pebbles" }));
  for (const [i, [d, h, t]] of ARCHES.entries()) { const mesh = new THREE.Mesh(archGeometry(d, h, t, 31 + i), material); mesh.name = "Arch"; mesh.castShadow = shadows; mesh.receiveShadow = true; root.add(mesh); }
  const towers = [5, 11].map(hoodooGeometry), tall = [[], []];
  for (let i = 0; i < (headless ? 4 : 34); i++) { const d = i < 8 ? r(-150, 120) : i < 26 ? r(150, 1480) : r(1560, 2340), s = r() < .5 ? -1 : 1, F = foot(s, d), u = s * (F > 60 ? r(26, F * .85) : F - r(0, 4)), h = r(7, 19) * (F > 60 ? 1 : .8); if (Math.abs(u) < 21) continue; tall[i % 2].push({ d, m: stand(d, u, h * .06, h * .62, h, h * .62, r(0, 6.3)) }); }
  tall.forEach((list, i) => scatter(root, towers[i], material, list, { shadow: shadows, stretch: 420, name: "Hoodoo" }));
  const mesas = [2, 9, 13].map(mesaGeometry), wide = [[], [], []];
  for (let i = 0; i < (headless ? 3 : 30); i++) { const d = -340 + i * 192 + r(-60, 60), s = i % 2 ? -1 : 1, u = s * (foot(s, d) + r(150, 520)), k = r(70, 170), h = r(70, 165); spread(d, u, spot); wide[i % 3].push({ d, m: new THREE.Matrix4().compose(spot.setY(4), turn.setFromEuler(euler.set(0, r(0, 6.3), 0)), size.set(k, h, k * r(.6, 1.1))) }); }
  wide.forEach((list, i) => scatter(root, mesas[i], material, list, { stretch: 700, name: "Mesa" }));
  return { material, blocks };
}
