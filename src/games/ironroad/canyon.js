// The canyon and the sky over it. The ground is one heightfield whose columns
// follow the road, so detail is spent beside the race and not a mile away.
import * as THREE from "three";
import { atZ, Z_FAR, Z_NEAR } from "./route.js";
import { dusty, HAZE, SKY_TURN, SUN, SUN_ANGLE } from "./air.js";
import { rimLight } from "../../pbr-craft.js";

const hash = (x, y) => {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
export function noise(x, y = 0) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
}
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const FLOOR = -47;

// Lone buttes: road distance as a fraction of z, offset, radius, height.
const buttes = [[-330, 118, 25, 92], [-760, 170, 38, 118], [-1290, 104, 22, 80], [-1720, 190, 44, 128], [-2280, 122, 27, 98], [-2790, 165, 36, 120], [-3330, 112, 24, 88], [-3800, 180, 42, 126], [-4400, 126, 30, 104], [150, 150, 34, 104]];

function terrace(h, z, u) {
  const wobble = (noise(z / 60, u / 60) - .5) * 9, step = 15.5, t = (h + wobble) / step, i = Math.floor(t), f = t - i;
  return (i + .16 * f + .84 * smooth(.42, .72, f)) * step - wobble;
}
// Ground height at `u` metres right of the road, relative to the deck.
export function ground(u, z) {
  const s = Math.abs(u);
  const rough = (noise(z / 15 + 7, u / 15) - .5) * 5 + (noise(z / 6.3, u / 6.3) - .5) * 2.1;
  let h = FLOOR + (noise(z / 90, u / 90) - .5) * 11 + (noise(z / 21, u / 21) - .5) * 3;
  if (u < 0) {
    const foot = 42 + (noise(z / 165, 3) - .5) * 26 + (noise(z / 43, 5) - .5) * 19 + (noise(z / 14, 8) - .5) * 7;
    const top = 104 + (noise(z / 250, 11) - .5) * 88 + (noise(z / 55, 4) - .5) * 16;
    const r = (s - Math.max(29, foot)) / 74;
    if (r > 0) h += terrace(Math.min(1, Math.pow(Math.min(1, r), .8)) * top + rough * Math.min(1, r * 5), z, u);
    if (s > 170) h += smooth(.52, .60, noise(z / 210 + 3, u / 170)) * 62 + rough;
  } else {
    const foot = 150 + (noise(z / 320, 21) - .5) * 90 + (noise(z / 46, 22) - .5) * 24 + (noise(z / 15, 25) - .5) * 7;
    const top = 44 + (noise(z / 240, 27) - .5) * 46;
    const r = (s - foot) / 66;
    if (r > 0) h += terrace(Math.min(1, r) * top + rough * Math.min(1, r * 5), z, u);
    if (s > 330) h += terrace(smooth(.50, .60, noise(z / 230 + 17, u / 190)) * (86 + 60 * noise(z / 400, 31)) + rough, z, u);
    for (const [bz, bu, radius, height] of buttes) {
      const dz = z - bz, du = u - bu;
      if (Math.abs(dz) > radius * 2.4 || Math.abs(du) > radius * 2.4) continue;
      const dist = Math.hypot(dz, du) + (noise(z / 13, u / 13) - .5) * 13 + (noise(z / 34, u / 34) - .5) * 14;
      // A cap on a sheer column on a skirt of rubble.
      const cap = 1 - smooth(radius * .66, radius * .98, dist), skirt = Math.max(0, 1 - dist / (radius * 2.2));
      h = Math.max(h, FLOOR + terrace(cap * height * .78 + skirt * skirt * height * .42 + rough * (cap + skirt), z, u));
    }
  }
  return h;
}

function columns(gap) {
  const out = [];
  for (const [from, to, step] of [[-800, -190, 34], [-190, -118, 7], [-118, -26, 2.7], [-26, 30, 9], [30, 84, 5], [84, 250, 4.2], [250, 420, 11], [420, 840, 26]]) {
    const n = Math.max(1, Math.round((to - from) / (step * gap)));
    for (let i = 0; i < n; i++) out.push(from + (to - from) * i / n);
  }
  out.push(840);
  return out;
}

export function createCanyon(root, air, surfaces, { gap = 1, high = true } = {}) {
  const material = canyonMaterial(air, surfaces, high);
  const geometries = prepared.get(gap) ?? canyonGeometry(gap);
  for (const g of geometries) {
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "Canyon";
    root.add(mesh);
  }
}

const prepared = new Map();
export function installCanyon(gap, chunks) { prepared.set(gap, chunks); }

export function canyonGeometry(gap) {
  const us = columns(gap), w = us.length, dz = 5.2 * gap;
  const zs = [];
  for (let z = Z_NEAR; z > Z_FAR; z -= dz) zs.push(z);
  const rows = zs.length, hs = new Float32Array(rows * w), mid = zs.map(z => { const p = atZ(z); return { x: p.x, y: p.y }; });
  for (let i = 0; i < rows; i++) for (let j = 0; j < w; j++) hs[i * w + j] = mid[i].y + ground(us[j], zs[i]);

  // Column lookup for the light march.
  const low = us[0], span = us.at(-1) - low, table = new Uint16Array(Math.ceil(span) + 1);
  for (let i = 0, j = 0; i < table.length; i++) { while (j < w - 2 && us[j + 1] <= low + i) j++; table[i] = j; }
  const sample = (x, z) => {
    const i = Math.round((Z_NEAR - z) / dz);
    if (i < 0 || i >= rows) return -1e4;
    const u = x - mid[i].x;
    return u <= low || u >= low + span ? -1e4 : hs[i * w + table[Math.floor(u - low)]];
  };
  const shade = new Float32Array(rows * w * 2);
  for (let i = 0; i < rows; i++) for (let j = 0; j < w; j++) {
    const k = i * w + j, x = mid[i].x + us[j], y = hs[k] + .8, z = zs[i];
    let lit = 1;
    for (let q = 1, t = 7 * gap; q < 15 && lit > 0; q++, t *= 1.34) {
      const over = sample(x + SUN.x * t, z + SUN.z * t) - (y + SUN.y * t);
      if (over > 0) lit = Math.min(lit, 1 - over / (1.5 + t * .035));
    }
    // Hollows collect less sky.
    let around = 0;
    for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [6, 2], [-6, -2]]) around += hs[Math.max(0, Math.min(rows - 1, i + a)) * w + Math.max(0, Math.min(w - 1, j + b))];
    shade[k * 2] = Math.max(0, lit);
    shade[k * 2 + 1] = Math.max(.32, Math.min(1, 1 - (around / 6 - hs[k]) * .035));
  }

  const bite = Math.max(4, Math.round(44 / gap)), meshes = [];
  for (let start = 0; start < rows - 1; start += bite) {
    const end = Math.min(rows - 1, start + bite), n = end - start + 1;
    const pos = new Float32Array(n * w * 3), nor = new Float32Array(n * w * 3), sh = new Float32Array(n * w * 2), index = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) {
      const r = start + i, k = r * w + j, o = i * w + j;
      pos[o * 3] = mid[r].x + us[j]; pos[o * 3 + 1] = hs[k]; pos[o * 3 + 2] = zs[r];
      // Normals from the grid itself, so chunks meet without seams.
      const ja = Math.max(0, j - 1), jb = Math.min(w - 1, j + 1), ia = Math.max(0, r - 1), ib = Math.min(rows - 1, r + 1);
      const sx = (hs[r * w + jb] - hs[r * w + ja]) / (us[jb] - us[ja]);
      const run = zs[ia] - zs[ib], lean = (mid[ib].x - mid[ia].x) / run;
      const sz = (hs[ib * w + j] - hs[ia * w + j]) / run - sx * lean;
      const l = 1 / Math.hypot(sx, sz, 1);
      nor[o * 3] = -sx * l; nor[o * 3 + 1] = l; nor[o * 3 + 2] = sz * l;
      sh[o * 2] = shade[k * 2]; sh[o * 2 + 1] = shade[k * 2 + 1];
      if (i < n - 1 && j < w - 1) index.push(o, o + 1, o + w, o + 1, o + w + 1, o + w);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("shade", new THREE.BufferAttribute(sh, 2));
    g.setIndex(index);
    meshes.push(g);
  }
  return meshes;
}

function canyonMaterial(air, surfaces, high) {
  const extra = {
    uCliff: { value: surfaces.get("cliff_diff") }, uCliffN: { value: surfaces.get("cliff_nor") }, uCliffR: { value: surfaces.get("cliff_rough") },
    uSand: { value: surfaces.get("sand_diff") }, uSandN: { value: surfaces.get("sand_nor") },
    uRock: { value: surfaces.detail("rock") }, uDune: { value: surfaces.detail("sand") },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.uniforms = extra;   // Lets the stage find and release these textures.
  dusty(m, air, {
    key: "canyon" + high,
    extra(shader) {
      Object.assign(shader.uniforms, extra);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 shade; varying vec2 vShade;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShade = shade;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
        varying vec2 vShade; uniform sampler2D uCliff, uCliffN, uCliffR, uSand, uSandN, uRock, uDune; float gFlat, gNear; vec2 gW; vec2 gP, gQ; vec4 gStone, gSlab, gRipple;`)
        .replace("#include <color_fragment>", `
          vec3 gn = normalize(vUp);
          vec4 wide = texture2D(uNoise, vWorld.xz*.0061 + vWorld.y*.0021), tight = texture2D(uNoise, vWorld.xz*.047 + vWorld.y*.031);
          gW = pow(abs(gn.xz) + .02, vec2(4.0)); gW /= gW.x + gW.y;
          gP = vWorld.zy*vec2(.062,.071); gQ = vWorld.xy*vec2(.062,.071);
          gFlat = smoothstep(.60, .84, gn.y + (tight.r-.5)*.42);
          // Joints and cracks: hand-sized plates up close, whole slabs far away.
          gNear = 1. - smoothstep(60., 260., length(vWorld-cameraPosition));
          vec2 gD = gW.x > .5 ? gP : gQ, gDx = gW.x > .5 ? dFdx(gP) : dFdx(gQ), gDy = gW.x > .5 ? dFdy(gP) : dFdy(gQ);
          gStone = mix(vec4(.5,.5,1.,.88), textureGrad(uRock, gD*1.15, gDx*1.15, gDy*1.15), gNear);
          gSlab = textureGrad(uRock, gD*.31 + .37, gDx*.31, gDy*.31);
          gRipple = mix(vec4(.5,.5,1.,.95), texture2D(uDune, vWorld.xz*.13), gNear);
          vec3 near_ = texture2D(uCliff, gP).rgb*gW.x + texture2D(uCliff, gQ).rgb*gW.y;
          vec3 far_ = texture2D(uCliff, gP*.19).rgb*gW.x + texture2D(uCliff, gQ*.19).rgb*gW.y;
          float l = dot(near_, vec3(.3,.55,.15)), L = dot(far_, vec3(.3,.55,.15));
          float band = texture2D(uNoise, vec2(.13, vWorld.y*.0185 + (wide.r-.5)*.16)).r*.65 + texture2D(uNoise, vec2(.71, vWorld.y*.061 + (tight.g-.5)*.05)).g*.35;
          vec3 red = mix(vec3(.42,.135,.062), vec3(.80,.415,.215), smoothstep(.36,.64,band));
          red = mix(red, vec3(.86,.60,.38), smoothstep(.60,.72,band)*.65);
          vec3 rock = .66*mix(near_*vec3(1.35,.86,.62), red*(l*2.5+.10), .72)*(.50 + L*1.9);
          vec3 streak = texture2D(uNoise, vec2(vWorld.x+vWorld.z, vWorld.y*.09)*.055).rgb;
          rock *= .78 + .5*streak.g;
          vec3 sand = texture2D(uSand, vWorld.xz*.085).rgb*.6 + texture2D(uSand, vWorld.xz*.017).rgb*.4;
          sand = mix(sand, dot(sand, vec3(.33))*vec3(1.30,.86,.55), .55)*(.74 + .5*wide.g)*.72;
          // Ledges hold rubble the colour of the wall, not dune sand.
          float shelf = smoothstep(-34., -8., vWorld.y - uHaze.z);
          sand = mix(sand, rock*1.15 + vec3(.05,.022,.010), shelf*.72);
          rock *= mix(1., gStone.b, .75)*mix(.80, 1.10, gSlab.b);
          sand *= mix(1., gRipple.b, .7);
          diffuseColor.rgb = mix(rock, sand, gFlat);`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = clamp(mix((texture2D(uCliffR, gP).g*gW.x + texture2D(uCliffR, gQ).g*gW.y)*(.35+.75*gStone.a), gRipple.a, gFlat), .3, 1.);`)
        .replace("#include <normal_fragment_maps>", `
          vec3 a = texture2D(uCliffN, gP).xyz*2.0-1.0, b = texture2D(uCliffN, gQ).xyz*2.0-1.0;
          vec3 c = texture2D(uCliffN, gP*.19).xyz*2.0-1.0, e = texture2D(uCliffN, gQ*.19).xyz*2.0-1.0;
          vec3 s = texture2D(uSandN, vWorld.xz*.085).xyz*2.0-1.0;
          vec3 bump = vec3(0., a.y*1.1 + c.y*1.2, a.x*1.1 + c.x*1.2)*gW.x + vec3(b.x*1.1 + e.x*1.2, b.y*1.1 + e.y*1.2, 0.)*gW.y;
          vec2 j = (gStone.xy*2.-1.)*.42 + (gSlab.xy*2.-1.)*.5, k = (gRipple.xy*2.-1.)*.55;
          bump += vec3(0., j.y, j.x)*gW.x + vec3(j.x, j.y, 0.)*gW.y;
          vec3 wn = normalize(normalize(vUp) + mix(bump, vec3(s.x*.6 + k.x, 0., s.y*.6 + k.y), gFlat));
          normal = normalize((viewMatrix*vec4(wn, 0.)).xyz);`)
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          reflectedLight.directDiffuse *= vShade.x; reflectedLight.directSpecular *= vShade.x;
          float pit = vShade.y*mix(gStone.b*mix(.7, 1., gSlab.b), gRipple.b, gFlat);
          reflectedLight.indirectDiffuse *= pit; reflectedLight.indirectSpecular *= pit*.5;
          // Sunlit walls bounce warm light back into the shade.
          reflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(.34,.165,.075)*vShade.y*(.4+.6*max(0., .5-.5*normal.y));`);
    },
  });
  // Ledges and ridge lines catch the low sun, but only where it reaches them.
  return high ? rimLight(m, { sun: air.uSun, tint: 0xffa860, strength: .55, power: 3.4, mask: "vShade.x*(1.-.6*gFlat)" }) : m;
}

export function createSky(air, surfaces) {
  const map = surfaces.get("sky");
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: true, fog: false,
    defines: map ? { PHOTO: 1 } : {},
    uniforms: { ...air, uSky: { value: map }, uTurn: { value: SKY_TURN / (Math.PI * 2) }, uHot: { value: 1 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position = p.xyww; }",
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform sampler2D uSky; uniform float uTurn, uHot; ${HAZE}
      float ridge(float a, float f, float s){ return texture2D(uNoise, vec2(a*f, s)).r; }
      void main(){
        vec3 d = normalize(vDir);
        float turn = atan(d.z, d.x)/6.2831853 + .5;
        #ifdef PHOTO
          float down = acos(clamp(d.y, -1., 1.))/3.14159265*(2048./1100.);
          vec3 c = texture2D(uSky, vec2(fract(turn + uTurn), 1.0-min(down, .985))).rgb;
          c = pow(c, vec3(1.12))*vec3(1.22,1.02,.86)*1.18;
        #else
          vec2 q = d.xz/(abs(d.y)+.16);
          float cloud = smoothstep(.46,.78, texture2D(uNoise, q*.06).r*.6 + texture2D(uNoise, q*.17+.3).g*.42);
          vec3 c = mix(vec3(.62,.44,.30), vec3(.17,.24,.34), smoothstep(0.,.62,d.y));
          c = mix(c, vec3(1.0,.70,.44)*(.8+.7*max(dot(d,uSun),0.)), cloud*.75);
        #endif
        vec3 haze = hazeLight(d);
        float horizon = exp(-max(d.y, 0.)*10.5);
        c = mix(c, haze, clamp(horizon*.97, 0., 1.));
        // Two tiers of far mesas, already half lost in dust.
        float az = turn*6.2831853;
        for (int i = 0; i < 2; i++){
          float f = i == 0 ? 0.11 : 0.19, n = ridge(az, f, i == 0 ? .21 : .63);
          float top = (i == 0 ? .020 : .008) + (i == 0 ? .070 : .046)*smoothstep(.44,.56,n) + .008*ridge(az, f*9., .4);
          float in_ = smoothstep(top+.0016, top-.0016, d.y);
          vec3 tone = mix(haze, vec3(.24,.125,.085), i == 0 ? .20 : .34);
          c = mix(c, mix(tone, haze, smoothstep(top, -.03, d.y)*.8), in_);
        }
        float s = max(dot(d, uSun), 0.);
        c += uHot*(vec3(1.0,.62,.30)*pow(s, 90.)*.9 + vec3(1.,.74,.44)*pow(s, 900.)*4. + vec3(1.,.86,.62)*smoothstep(.99982,.99993,s)*42.);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), material);
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  dome.name = "Sky";
  return dome;
}

// Image-based light. The photographed sky has no ground under it, and paint
// that reflects a bright nothing looks like clay, so the bake adds what a car
// on this road would really mirror: dark deck below and a lit wall to the left.
export function bakeEnvironment(renderer, surfaces, air, sun) {
  if (!renderer?.isWebGLRenderer) return null;
  const photo = surfaces.sky(), scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, defines: photo ? { PHOTO: 1 } : {},
    uniforms: { ...air, uSun: { value: sun.clone() }, uSky: { value: photo }, uTurn: { value: (SKY_TURN + SUN_ANGLE - Math.atan2(sun.z, sun.x)) / (Math.PI * 2) } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }",
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform sampler2D uSky; uniform float uTurn; ${HAZE}
      void main(){ vec3 d = normalize(vDir); float az = atan(d.z, d.x)/6.2831853;
        #ifdef PHOTO
          vec3 c = min(texture2D(uSky, vec2(fract(az + .5 + uTurn), asin(clamp(d.y, -1., 1.))/3.14159265 + .5)).rgb, vec3(4.))*vec3(1.18,1.0,.86);
        #else
          vec3 c = mix(vec3(.70,.46,.29), vec3(.17,.24,.35), smoothstep(0.,.6,d.y));
        #endif
        float s = max(dot(d, uSun), 0.);
        c = mix(c, hazeLight(d), exp(-max(d.y,0.)*9.)*.8) + vec3(1.,.58,.28)*pow(s, 26.)*2.6;
        float n = texture2D(uNoise, vec2(az*1.7, .3)).r, layer = texture2D(uNoise, vec2(az*.9, d.y*1.6)).g;
        float left = smoothstep(.05,.75,-d.x), top = left*(.40+.30*n) + .035;
        vec3 wall = mix(vec3(.20,.105,.075), vec3(.86,.36,.145)*(.45+1.0*layer), left*max(.25, uSun.x));
        c = mix(c, wall, smoothstep(top+.02, top-.02, d.y));
        vec3 deck = mix(vec3(.21,.135,.085), vec3(.052,.043,.037), smoothstep(0.,-.22,d.y));
        c = mix(c, deck, smoothstep(.004,-.012,d.y));
        gl_FragColor = vec4(c, 1.); }`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), material);
  scene.add(ball);
  const target = pmrem.fromScene(scene, 0, .1, 100, { size: 256 });
  ball.geometry.dispose();
  material.dispose();
  pmrem.dispose();
  return target;
}