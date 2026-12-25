// The quarry around the corridor: sky, terraced walls, wet asphalt, rubble mounds,
// floodlight towers and scattered yard props. None of it collides with the rig.
import * as T from "three";
import { GLOW, HAZE, dusk, fbm, getAssets, maps, quarryRock, skyTexture, weather } from "./assets.js";
import { bannerGeometry, CAUSTICS, hotCore, MIRROR, surfaceDetail, translucent, windBlown, windDepth } from "../../pbr-craft.js";
import { Kit, at, box } from "./geo.js";
import { LENGTH, LEVEL, ROAD } from "./level.js";
import { hash } from "./modules.js";

const P = Math.PI, NEAR = 70, FAR = -(LENGTH + 130);

function skyDome(shared) {
  const map = skyTexture();
  // The painted glow sits at u = .645; turn the dome so it lands on GLOW.
  const turn = Math.atan2(GLOW.z, GLOW.x) - (.645 - .5) * Math.PI * 2;
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { ...shared, uSky: { value: map }, uTurn: { value: turn } },
    defines: map ? { PAINTED: 1 } : {},
    vertexShader: "varying vec3 vRay; void main(){ vRay=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky; uniform float uTurn; varying vec3 vRay; ${HAZE}
      void main(){
        vec3 r=normalize(vRay); float glow=max(dot(r,uGlow),0.);
        #ifdef PAINTED
          float u=fract((atan(r.z,r.x)-uTurn)/6.2831853+.5), v=asin(clamp(r.y,-1.,1.))/3.14159265+.5;
          vec3 c=textureGrad(uSky,vec2(u,max(v,.503)),dFdx(r.xz)*.2,dFdy(r.xz)*.2).rgb;
          c=pow(c,vec3(1.45))*1.05;                          // Regain some of the range the JPEG lost.
          c*=mix(vec3(1.),vec3(1.5,.92,.5),pow(glow,5.)); c+=vec3(2.6,1.05,.3)*pow(glow,260.)*2.;
        #else
          float h=clamp(r.y,0.,1.);
          vec3 c=mix(vec3(.55,.42,.42),vec3(.14,.19,.36),pow(h,.55))+vec3(1.6,.62,.18)*pow(glow,6.)*(1.-h);
        #endif
        c=mix(c,hazeColor(r),smoothstep(.17,-.02,r.y)*.8);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(400, 48, 24), material);
  mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.name = "Sky";
  return mesh;
}

function grid(cols, rows, place, uv) {
  const p = new Float32Array(cols * rows * 3), t = new Float32Array(cols * rows * 2), i = [];
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    const o = b * cols + a, q = place(a, b);
    p.set(q, o * 3); t.set(uv(a, b, q), o * 2);
    if (a < cols - 1 && b < rows - 1) i.push(o, o + 1, o + cols, o + 1, o + cols + 1, o + cols);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setAttribute("uv", new T.BufferAttribute(t, 2)); g.setIndex(i); g.computeVertexNormals();
  return g;
}

// Quarry profile: [distance beyond the yard, height] with benches cut at intervals.
const TERRACE = [[0, -.6], [1.2, .6], [2.6, 5], [4.2, 11.5], [5.2, 13], [9, 13.4], [13, 13.8], [14.4, 17], [16.4, 25], [18, 29.5], [19.5, 30.6], [25, 31], [30, 31.6], [31.6, 36], [34, 45], [36, 50], [40, 52], [60, 55], [100, 60]];
function cliffs(material) {
  const group = new T.Group(), steps = [], arc = [0];
  for (let k = 0; k < TERRACE.length - 1; k++) { const n = TERRACE[k + 1][1] - TERRACE[k][1] > 3 ? 4 : 2; for (let j = 0; j < n; j++) steps.push(TERRACE[k].map((v, q) => v + (TERRACE[k + 1][q] - v) * j / n)); }
  steps.push(TERRACE.at(-1));
  for (let k = 1; k < steps.length; k++) arc.push(arc[k - 1] + Math.hypot(steps[k][0] - steps[k - 1][0], steps[k][1] - steps[k - 1][1]));
  const wall = (length, seed, spacing = 3.2) => {
    const rows = Math.round(length / spacing) + 1;
    const g = grid(steps.length, rows, (a, b) => {
      const s = b * spacing, [d, y] = steps[a], bulge = (fbm(s / 260 + .13 * seed, .3, 6, seed, 4) - .5) * 15, rough = (fbm(s / 90, a / 9, 9, seed + 5, 4) - .5) * 5.2;
      const lift = 1 + (fbm(s / 300, .7, 5, seed + 9, 3) - .5) * .7, edge = Math.min(1, a / 4);
      return [d + (bulge + 3) * edge + rough * edge, y * lift + (a ? (fbm(s / 60, a / 7, 11, seed + 3, 3) - .5) * 2.2 * edge : 0), s];
    }, (a, b) => [b * spacing / 11, arc[a] / 11]);
    const m = new T.Mesh(g, material); m.receiveShadow = true; m.name = "Quarry Wall";
    return m;
  };
  const long = NEAR - FAR;
  const right = wall(long, 3); right.position.set(33, 0, NEAR); right.rotation.y = 0; right.scale.z = -1;
  const left = wall(long, 8); left.position.set(-33, 0, FAR); left.rotation.y = Math.PI; left.scale.z = -1;
  const end = wall(150, 5); end.rotation.y = Math.PI / 2; end.scale.z = -1; end.position.set(-75, 0, FAR + 26);
  const start = wall(150, 6); start.rotation.y = -Math.PI / 2; start.scale.z = -1; start.position.set(75, 0, NEAR - 26);
  for (const m of [right, left, end, start]) { // Bake the mirror so lighting stays correct.
    m.updateMatrix(); m.geometry.applyMatrix4(m.matrix); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    const idx = m.geometry.index.array, p = m.geometry.attributes.position, a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    // Face the road: flip the winding when the first vertical face looks away.
    let sum = 0;
    for (let i = 0; i < idx.length; i += 30) { a.fromBufferAttribute(p, idx[i]); b.fromBufferAttribute(p, idx[i + 1]).sub(a); c.fromBufferAttribute(p, idx[i + 2]).sub(a); sum += b.cross(c).y; }
    if (sum < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    m.geometry.computeVertexNormals();
    group.add(m);
  }
  return group;
}

export function createWorld(root, shared, materials, modules, low, { relief, mirror } = {}) {
  const owned = [], own = (o) => (owned.push(o), o);
  const sky = skyDome(shared); root.add(sky);
  const groundMat = (set, scale, o, w) => own(weather(new T.MeshStandardMaterial({ ...maps(set, scale), ...o }), shared, w));

  // Gravel yard.
  const long = NEAR - FAR;
  const yard = new T.Mesh(grid(24, Math.round(long / 5) + 1, (a, b) => {
    const x = -40 + a * 80 / 23, z = NEAR - b * 5, side = Math.max(0, Math.abs(x) - ROAD - 1.5);
    return [x, Math.min(.5, side * .03) * (fbm(x / 80 + .5, b / 40, 9, 4, 3)) * 1.6 - .02, z];
  }, (a, b, q) => [q[0] / 5.2, q[2] / 5.2]), groundMat("gravel", 1, { color: 0xa8978a, roughness: 1, normalScale: new T.Vector2(1.2, 1.2) }, { macro: 1, gray: .25, calm: .42, blend: true }));
  yard.receiveShadow = true; yard.name = "Yard"; root.add(yard);
  if (yard.geometry.attributes.normal.getY(100) < 0) { const i = yard.geometry.index.array; for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]]; yard.geometry.computeVertexNormals(); }

  // Asphalt with worn paint, crumbling shoulders and standing water that mirrors the dusk.
  const asphalt = groundMat("asphalt", 1, { color: 0xb9b2ab, roughness: 1, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, normalScale: new T.Vector2(1.3, 1.3) }, { macro: .7 });
  surfaceDetail(asphalt, { map: relief.get("asphalt"), scale: 2.6, bump: .45, cavity: .8, rough: .5, uv: "vCraftUv" });
  const base = asphalt.onBeforeCompile;
  asphalt.onBeforeCompile = (s) => {
    base(s);
    if (mirror) Object.assign(s.uniforms, mirror.uniforms);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nfloat puddle=0.; ${mirror ? MIRROR : ""} ${CAUSTICS}`)
      .replace("#include <alphamap_fragment>", `
#ifdef USE_MAP
 float n1=mottle(vSpot.xz*vec2(.16,.075)), n2=mottle(vSpot.xz*1.9)*.2, wear=mottle(vSpot.zx*.7+9.)*.2;
 float rim=abs(vSpot.x)+(n2-.1)*9.+(wear-.1)*7.;
 diffuseColor.a*=1.-smoothstep(${(ROAD - .3).toFixed(1)},${(ROAD + .5).toFixed(1)},rim);
 float line=max(smoothstep(.13,.09,abs(vSpot.x))*step(.42,fract(vSpot.z/9.)),smoothstep(.12,.08,abs(abs(vSpot.x)-8.1)));
 vec3 ink=abs(vSpot.x)>4.?vec3(.62,.34,.05):vec3(.55,.53,.49);
 diffuseColor.rgb=mix(diffuseColor.rgb,ink,line*smoothstep(.16,.07,n2)*.75);
 float tracks=smoothstep(.55,.0,abs(abs(vSpot.x+sin(vSpot.z*.02)*2.2)-1.55)); diffuseColor.rgb*=1.-tracks*.28*smoothstep(.05,.14,wear);
 puddle=smoothstep(.40,.33,n1+(n2-.1)*.5)*smoothstep(${(ROAD - .6).toFixed(1)},6.5,abs(vSpot.x));
 float damp=smoothstep(.52,.36,n1); diffuseColor.rgb*=1.-damp*.35;
 diffuseColor.rgb*=mix(1.,.34,puddle);
#endif`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
 if(puddle>.001){ // Still water mirrors the real scene where a mirror is drawn, and painted dusk elsewhere.
  vec2 w=vSpot.xz*1.3+vec2(uTime*.35,-uTime*.22); vec2 wind=vec2(cloudy(w)-cloudy(w+vec2(.35,0.)),cloudy(w)-cloudy(w+vec2(0.,.35)))*.05*smoothstep(.35,.7,cloudy(vSpot.xz*.23+uTime*.06));
  vec3 ray=normalize(vSpot-cameraPosition), up=reflect(ray,normalize(vec3(wind.x,1.,wind.y))); float f=.03+.97*pow(1.-max(up.y,0.),5.);
  vec3 dusk=mix(hazeColor(up),vec3(.13,.17,.38),smoothstep(0.,.45,up.y))+vec3(1.6,.6,.16)*pow(max(dot(up,uGlow),0.),60.);
${mirror ? "  vec4 seen=craftMirror(vSpot,wind*.35); dusk=mix(dusk,min(seen.rgb,vec3(9.)),seen.a);" : ""}
  // Shallow rims show the bed, crossed by threads of focused evening light.
  float shallow=smoothstep(1.,.35,puddle); vec3 bed=diffuseColor.rgb*(.35+uWarm*craftCaustics(vSpot.xz*1.6,uTime*.55)*1.3)*shallow;
  gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.016,.014,.013)+bed+dusk*min(1.,f*1.9+.05),puddle);
 }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.2,puddle);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,puddle*.985));");
  };
  asphalt.customProgramCacheKey = () => "wreck-road" + Boolean(mirror);
  const road = new T.Mesh(new T.PlaneGeometry(ROAD * 2 + 3, long).rotateX(-Math.PI / 2).translate(0, .035, (NEAR + FAR) / 2), asphalt);
  { const p = road.geometry.attributes.position, uv = road.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4.2, p.getZ(i) / 4.2); }
  road.receiveShadow = true; road.name = "Road"; root.add(road);

  const rock = groundMat("cliff", 1, { color: 0xe6e2e6, roughness: 1, normalScale: new T.Vector2(1.25, 1.25) }, { macro: .8, gray: .42, big: .75, blend: true });
  quarryRock(rock, relief);
  if (!low) dusk(rock, shared, .14, 3.6);
  root.add(cliffs(rock));

  // Rubble that builds up in the simulation's height field, redrawn around the rig.
  const RX = 34, RZ = low ? 70 : 120, mound = new T.Mesh(grid(RX, RZ, (a, b) => [a, 0, -b], (a, b) => [a, b]), groundMat("gravel", 1, { color: 0xb5a99e, roughness: 1, normalScale: new T.Vector2(1.8, 1.8) }, { macro: .9, gray: .3 }));
  mound.frustumCulled = false; mound.receiveShadow = true; mound.name = "Rubble"; root.add(mound);
  {
    const i = mound.geometry.index.array; for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
    if (mound.geometry.attributes.normal.getY(0) > 0) for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
    mound.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  }
  function heap(pile, z0) {
    // pile is 48 cells wide from x = -48, 2 m apart, starting at z = 24.
    const p = mound.geometry.attributes.position, uv = mound.geometry.attributes.uv, n = mound.geometry.attributes.normal, first = Math.floor((24 - z0) / 2), h = (i, k) => i < 0 || i >= 48 || k < 0 || k >= 360 ? 0 : pile[i + 48 * k];
    for (let b = 0; b < RZ; b++) for (let a = 0; a < RX; a++) {
      const i = a + 7, k = first + b, o = b * RX + a, y = h(i, k), j = hash(i, k), x = -48 + i * 2 + 1, z = 24 - k * 2 - 1;
      p.setXYZ(o, x + (j - .5) * 1.2 * Math.min(1, y), y > .03 ? y * (.72 + j * .5) - .06 : -.35, z);
      uv.setXY(o, x / 3.4, z / 3.4);
      const dx = h(i - 1, k) - h(i + 1, k), dz = h(i, k + 1) - h(i, k - 1), l = Math.hypot(dx, 4, dz);
      n.setXYZ(o, dx / l, 4 / l, -dz / l * -1);
    }
    p.needsUpdate = uv.needsUpdate = n.needsUpdate = true;
  }

  // ---- static dressing --------------------------------------------------------
  const place = (parts, spots, shadow = true) => {
    if (!spots.length) return;
    for (const { geometry, material } of parts) {
      const g = own(geometry.clone());
      g.setAttribute("aShift", new T.InstancedBufferAttribute(Float32Array.from({ length: spots.length * 2 }, (_, i) => hash(i, 77)), 2));
      const mesh = own(new T.InstancedMesh(g, material, spots.length));
      spots.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.name = "Dressing"; mesh.computeBoundingSphere();
      root.add(mesh);
    }
  };
  const lampKit = new Kit();
  for (const x of [-.55, .55]) for (const z of [-.55, .55]) lampKit.bar("steel", [x, 0, z], [x * .5, 17, z * .5], .11, .11, 0);
  for (let i = 0; i < 9; i++) { const y = i * 1.85, w = .55 - i * .029, f = i % 2 ? 1 : -1; for (const s of [-1, 1]) { lampKit.bar("steel", [-w * f, y, s * w], [w * f, y + 1.85, s * w], .05, .05, 0); lampKit.bar("steel", [s * w, y, -w * f], [s * w, y + 1.85, w * f], .05, .05, 0); } }
  lampKit.add("concrete", box(2, .8, 2, .08), at(0, .3, 0)); lampKit.add("steel", box(3.6, .12, 1.1, .01), at(0, 17, 0));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { lampKit.add("steel", box(.95, .7, .3, .03), at(-1.15 + i * 1.15, 17.6 + j * .85, .3, .35)); lampKit.add("lit", box(.8, .55, .04, .005), at(-1.15 + i * 1.15, 17.55 + j * .85, .47, .35)); }
  for (const b of lampKit.bins.values()) b.tint = true;
  const lampParts = [...lampKit.bins.keys()].map((k) => ({ geometry: own(lampKit.geometry(k, 1)), material: k === "lit" ? own(weather(new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc988, emissiveIntensity: 9 }), shared)) : materials[k] }));
  for (const { material } of lampParts) if (material !== materials.steel && material !== materials.concrete) hotCore(material, { white: .5 });
  const lights = [];
  for (let d = -20; d < LENGTH + 60; d += 74) for (const s of [-1, 1]) lights.push(at(s * 30.2, 0, -d - (s > 0 ? 20 : 0), 0, -s * 1.25));
  place(lampParts, lights);
  // Torn site pennants on the towers. The low glow shines straight through them.
  {
    const wind = { time: shared.uTime, amount: .32, length: 2.6, speed: 5 }, cloth = own(weather(new T.MeshStandardMaterial({ color: 0xb4480f, roughness: 1, side: T.DoubleSide }), shared));
    surfaceDetail(cloth, { map: relief.get("cloth"), scale: 2, bump: 1.2 });
    translucent(cloth, { sun: shared.uGlow, tint: 0xff8a34, thin: .16, spread: 4, mask: "(.4+.6*gDetail.b)" });
    windBlown(cloth, wind);
    const flags = own(new T.InstancedMesh(own(bannerGeometry({ width: 4.2, height: 1.5, tatter: .45, taper: .35, seed: 12 })), cloth, lights.length));
    lights.forEach((m, i) => flags.setMatrixAt(i, at(m.elements[12], 14.6, m.elements[14], 0, (hash(i, 5) - .5) * .9 + (m.elements[12] > 0 ? P : 0))));
    flags.castShadow = !low; flags.customDepthMaterial = own(windDepth(wind)); flags.frustumCulled = false; flags.name = "Site pennants";
    root.add(flags);
  }

  const free = (x, d, r) => !LEVEL.some((p) => { const w = p.kind === "frame" ? p.nx * 2.2 : p.kind === "bridge" ? 17 : 5, l = p.kind === "frame" ? p.nd * 2.2 : 5; return Math.abs(x - p.x) < w + r && Math.abs(d - p.d) < l + r; });
  const props = getAssets()?.props ?? {};
  const strew = (name, count, near, far, size, wobble = 0) => {
    const list = [];
    for (let i = 0, t = 0; i < count && t < count * 8; t++) {
      const s = hash(t, name.length, 1) > .5 ? 1 : -1, x = s * (near + hash(t, 2, name.length) * (far - near)), d = -20 + hash(t, 3, name.length * 3) * (LENGTH + 90), k = size * (.7 + hash(t, 5) * .7);
      if (!free(x, d, k * 1.5)) continue;
      list.push(at(x, 0, -d, (hash(t, 6) - .5) * wobble, hash(t, 7) * 6.28, (hash(t, 8) - .5) * wobble, k)); i++;
    }
    const parts = props[name]?.map(({ geometry, material }) => ({ geometry, material: skin(material) }));
    if (parts) place(parts, list);
  };
  const skins = new Map();
  const skin = (m) => { if (!skins.has(m)) { const c = m.clone(); for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap"]) if (c[key]) { c[key] = own(c[key].clone()); c[key].needsUpdate = true; } if (/rock|boulder/.test(m.name)) c.color.set(0xb0a49c); skins.set(m, own(weather(c, shared, { macro: .5, gray: /rock|boulder/.test(m.name) ? .5 : 0 }))); } return skins.get(m); };
  function dress() {
    strew("boulder", low ? 30 : 90, 27, 33.5, 1.7, .5); strew("crag", low ? 16 : 46, 31, 37, 2.6, .3);
    strew("crate", 34, 12.6, 30, 1.5); strew("generator", 12, 13, 30, 2.1); strew("tyre", 40, 11.8, 30, 1.5, 3); strew("box", 10, 27, 31, 1.6);

  }

  // Works on the quarry rim keep the skyline busy after the corridor falls.
  const rim = (key, spots) => place(modules.get(key), spots.map(([x, y, z, r = 0, k = 1]) => at(x, y, z, 0, r, 0, k)), false);
  const stacks = [[-88, 58, -190, 1.5], [96, 60, -330, 1.6], [104, 60, -352, 1.4], [-92, 58, -470, 1.6], [90, 58, -610, 1.7], [80, 57, -120, 1.3]];
  rim("stack0", stacks.flatMap(([x, y, z, k]) => Array.from({ length: 13 }, (_, j) => [x, y - 14 + j * 3.4 * k, z, 0, k * (1 - j * .02)])));
  rim("ring0", stacks.flatMap(([x, y, z], i) => i % 2 ? [] : [0, 1, 2, 3, 4, 5].map((j) => [x + Math.sign(x) * 13, y - 10 + j * 4.2, z + 5, 0, 1.45])));
  for (const [x, z, f] of [[-74, -300, 1], [78, -500, -1], [-70, -640, 1]]) { rim("mast0", Array.from({ length: 15 }, (_, j) => [x, 26 + j * 4.6, z, 0, 1.4])); rim("jib0", Array.from({ length: 10 }, (_, j) => [x + f * (j * 4.7 - 9), 95, z, 0, 1.4])); }

  return {
    heap, dress, flat: [yard, road, mound],
    update(camera) { sky.position.copy(camera.position); },
    dispose() {
      sky.geometry.dispose(); sky.material.uniforms.uSky.value?.dispose(); sky.material.dispose();
      root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && ["Yard", "Road", "Rubble", "Quarry Wall"].includes(o.name)) o.geometry.dispose(); });
      if (mirror) mirror.dispose();
      for (const o of owned) { if (o.isMaterial) for (const k of ["map", "normalMap", "roughnessMap"]) o[k]?.dispose(); o.dispose?.(); }
    },
  };
}
