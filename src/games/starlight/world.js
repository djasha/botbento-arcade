// Three venues, each with a backstage atelier at the origin and a catwalk set RUNWAY_Z
// behind it. One fixed set of lights serves both, so a scene change never recompiles shaders.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pipeline } from "./pipeline.js";
import { copyTexture } from "../../art.js";
import { POSES, couture, freeze, garment, tint } from "./models.js";
import { ROOM, SPOTS, STATIONS } from "./sim.js";
import { DYES } from "./wardrobe.js";

export const RUNWAY_Z = -70, DECK = .46, FRONT = 5.6, BACK = -8.6, HALF = 1.95;
const TAU = Math.PI * 2, clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
const LOOKS = {
  "grand-atelier": { sky: "#f3dcc8", fog: ["#ecd2c2", 26, 80], env: .62, sun: ["#ffe2b4", 2.5, [-5, 9, 4]], fill: ["#ffeedd", "#a8745f", .75], rim: ["#ffc9d8", 1.1], floor: ["parquet", "#d6a878", 2.2, .42], wall: ["plaster", "#f3e2d2"], accent: "#e9b45c", neon: "#ffd9a0", drape: "#d98a96", beam: "#ffe3b5", show: { sun: .55, env: .46, fill: .95 }, bloom: .34, exposure: .90, guests: .5 },
  "shibuya-prism": { sky: "#0b0718", fog: ["#150a2c", 18, 64], env: .42, sun: ["#c9c2ff", 1.7, [-4, 9, 5]], fill: ["#7f6bff", "#2a0f3e", .85], rim: ["#19e6ff", 2.2], floor: ["terrazzo", "#57506f", 2.6, .16], wall: ["plaster", "#2a2148"], accent: "#ff3fb4", neon: "#19e6ff", drape: "#7a46b8", beam: "#c77bff", show: { sun: .35, env: .26, fill: .5 }, bloom: .5, exposure: 1, guests: .5 },
  "riviera-terrace": { sky: "#e98a66", fog: ["#c9746c", 50, 330], env: .42, sun: ["#ffb070", 2.7, [-6, 5.2, 1.5]], fill: ["#ffbfa6", "#4b3f78", .7], rim: ["#8fb4ff", 1.5], floor: ["terrazzo", "#d79f7b", 3, .4], wall: ["plaster", "#fff0dd"], accent: "#ff7d4a", neon: "#ffd08a", drape: "#e8764f", beam: "#ffd49a", show: { sun: .5, env: .62, fill: .62 }, bloom: .36, exposure: .84, guests: .55 },
};

const NOISE = `float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;

/** Projects texture coordinates in metres so every block shares one material scale. */
function metres(g, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); uv[i * 2] = (ax > ay && ax > az ? p.getZ(i) : p.getX(i)) / scale; uv[i * 2 + 1] = (ay >= ax && ay >= az ? p.getZ(i) : p.getY(i)) / scale; }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2)); return g;
}
const place = (g, x = 0, y = 0, z = 0, ry = 0, s = 1) => { if (s !== 1) g.scale(s, s, s); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
const box = (w, h, d, x, y, z, ry) => place(new T.BoxGeometry(w, h, d), x, y, z, ry);
const rod = (r, h, x, y, z, n = 14, r2 = r) => place(new T.CylinderGeometry(r2, r, h, n), x, y, z);
const turned = (profile, n = 40) => new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), n);
/** Collects static parts per material and merges each pile into one draw call. */
class Kit {
  constructor() { this.piles = new Map(); }
  add(material, ...gs) { const pile = this.piles.get(material) ?? this.piles.set(material, []).get(material); for (let g of gs) { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k); pile.push(g); } return this; }
  build(root, cast = true) {
    // Rails, light strips, seats and untextured trim use one vertex-colour batch.
    const solid = [];
    for (const [m, parts] of this.piles) {
      if (m.map || m.transparent || !m.color) continue;
      this.piles.delete(m);
      const g = mergeGeometries(parts), count = g.attributes.position.count;
      const colors = new Float32Array(count * 3), finish = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        m.color.toArray(colors, i * 3);
        finish[i * 3] = m.roughness ?? 1; finish[i * 3 + 1] = m.metalness ?? 0; finish[i * 3 + 2] = +!!m.userData.glow;
      }
      g.setAttribute("color", new T.BufferAttribute(colors, 3)); g.setAttribute("finish", new T.BufferAttribute(finish, 3));
      solid.push(g);
    }
    if (solid.length) {
      const trim = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide });
      trim.onBeforeCompile = s => {
        s.vertexShader = "attribute vec3 finish; varying vec3 surface;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nsurface=finish;");
        s.fragmentShader = "varying vec3 surface;\n" + s.fragmentShader
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor=surface.x;")
          .replace("#include <metalnessmap_fragment>", "float metalnessFactor=surface.y;")
          .replace("#include <opaque_fragment>", "outgoingLight=mix(outgoingLight,vColor.rgb,surface.z);\n#include <opaque_fragment>");
      };
      this.piles.set(trim, solid);
    }
    for (const [m, gs] of this.piles) { const mesh = new T.Mesh(metres(mergeGeometries(gs), m.userData.metres ?? 1), m); mesh.castShadow = cast && !m.transparent && !m.userData.glow; mesh.receiveShadow = !m.userData.glow; root.add(mesh); gs.forEach((g) => g.dispose()); } this.piles.clear(); return root; }
}
function archShape(w, h, t, base = 0) { const s = new T.Shape(), r = w / 2, R = r + t; s.moveTo(-R, base); s.lineTo(-R, h); s.absarc(0, h, R, Math.PI, 0, true); s.lineTo(R, base); s.lineTo(r, base); s.lineTo(r, h); s.absarc(0, h, r, 0, Math.PI, false); s.lineTo(-r, base); return s; }
const arch = (w, h, t, d, seg = 24) => new T.ExtrudeGeometry(archShape(w, h, t), { depth: d, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1, curveSegments: Math.ceil(seg * .6) }).translate(0, 0, -d / 2);
/** A wall with an arched doorway. */
function doorway(w, h, open, rise, d, round = false) { const s = new T.Shape(), o = new T.Path(), r = open / 2; s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); if (round) s.absarc(0, h, w / 2, Math.PI, 0, true); s.lineTo(w / 2, h); s.lineTo(w / 2, 0); s.closePath(); o.moveTo(-r, .001); o.lineTo(-r, rise); o.absarc(0, rise, r, Math.PI, 0, true); o.lineTo(r, .001); o.closePath(); s.holes.push(o); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -d); }
function drape(w, h, folds, depth = .13, gather = 0) {
  const g = new T.PlaneGeometry(w, h, folds * 7, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w + .5, y = p.getY(i) / h + .5, pull = gather * Math.sin(clamp(y, 0, 1) * Math.PI) ** .7; p.setX(i, (x * (1 - pull) - .5) * w); p.setZ(i, Math.sin(x * folds * TAU) * depth * (.6 + .5 * (1 - y)) + Math.sin(x * folds * 2.3 * TAU + 1) * depth * .25); }
  g.computeVertexNormals(); return g;
}
const bulbs = (list, r = .045) => mergeGeometries(list.map(([x, y, z]) => place(new T.SphereGeometry(r, 6, 4), x, y, z)));

// Average colour of each scan. Dividing by it makes a surface average out to the tint asked for.
const MEAN = { marble: [177, 157, 123], parquet: [147, 112, 77], plaster: [143, 136, 122], terrazzo: [137, 109, 87], velvet: [173, 46, 73] };
function materials(assets, high, look) {
  const tex = assets?.textures, all = [];
  const keep = (m) => { all.push(m); return m; };
  const surf = (name, color, scale = 1, over = {}) => {
    const matte = name === "velvet" || name === "plaster";
    const m = keep(matte ? new T.MeshLambertMaterial({ color, side: over.side ?? T.FrontSide })
      : new T.MeshStandardMaterial({ color, roughness: .6, ...over })); m.userData.metres = scale;
    if (tex) { const c = new T.Color(`rgb(${MEAN[name].join()})`); m.color.setRGB(m.color.r / c.r, m.color.g / c.g, m.color.b / Math.max(c.b, .05), T.LinearSRGBColorSpace); m.map = copyTexture(tex[name + "_diff"]); if (high && !matte) m.normalMap = copyTexture(tex[name + "_nor"]); if (matte) { m.emissive.set(color).multiplyScalar(.14); m.emissiveMap = m.map; } }
    return m;
  };
  const glow = (color, power = 1) => { const m = keep(new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) })); m.userData.glow = true; return m; };
  return {
    all, surf, glow,
    marble: surf("marble", "#fbf3ea", 2, { roughness: .13 }), gold: keep(new T.MeshStandardMaterial({ color: "#e3b25c", metalness: 1, roughness: .24 })), dark: keep(new T.MeshStandardMaterial({ color: "#1d1626", roughness: .5, metalness: .3 })),
    velvet: surf("velvet", look.drape, .8, { side: T.DoubleSide, roughness: .85 }), wall: surf(look.wall[0], look.wall[1], 2.5), floor: surf(look.floor[0], look.floor[1], look.floor[2], { roughness: look.floor[3] * .8 }),
    bulb: glow("#fff0cf", 2.6), neon: glow(look.neon, 2.1), pink: glow(look.accent, 2),
    glass: keep(new T.MeshStandardMaterial({ color: "#e8f6ff", roughness: .04, transparent: true, opacity: .16, metalness: .1, depthWrite: false })), white: keep(new T.MeshStandardMaterial({ color: "#fffaf2", roughness: .7 })),
  };
}

function prop(assets, name, height, fallback) {
  const g = new T.Group(), p = assets?.props?.[name];
  if (!p) { if (fallback) g.add(fallback()); return g; }
  const size = p.box.getSize(new T.Vector3()), c = p.box.getCenter(new T.Vector3()), s = height / size.y;
  for (const q of p.parts) { const m = new T.Mesh(q.geometry, own(q.material)); m.userData.prop = true; m.applyMatrix4(q.matrix); m.castShadow = m.receiveShadow = true; g.add(m); }
  for (const m of g.children) m.position.sub(new T.Vector3(c.x, p.box.min.y, c.z)); g.scale.setScalar(s); const out = new T.Group(); out.add(g); return out;
}
// The shell frees a scene's textures on rebuild, so props wear copies of the cached ones.
function own(m) { const c = m.clone(); for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) if (m[k]) c[k] = m[k].clone(); return c; }

// Keep individual prop placement in the venue descriptions. Repeated imported
// parts share a geometry and material, with one instance matrix per placement.
function instanceProps(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), groups = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.userData.prop) return;
    if (!groups.has(o.geometry)) groups.set(o.geometry, []);
    groups.get(o.geometry).push(o);
  });
  for (const [geometry, group] of groups) {
    if (group.length < 2) continue;
    const mesh = new T.InstancedMesh(geometry, group[0].material, group.length);
    mesh.castShadow = mesh.receiveShadow = true;
    group.forEach((o, i) => {
      mesh.setMatrixAt(i, new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      o.removeFromParent();
    });
    root.add(mesh);
  }
}

function lightRig(look) {
  const geometry = new T.CylinderGeometry(.06, 1.15, 9.5, 20, 1, true).translate(0, -4.75, 0);
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { power: { value: new T.Vector2() }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 tint, n, v; uniform vec2 power;
      void main() {
        vUv=uv;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        v=-normalize(p.xyz); n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        tint=instanceColor*(gl_InstanceID<8?power.x:power.y);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 tint, n, v; uniform float uTime;
      void main(){
        float edge=dot(n,v), d=vUv.y;
        float mist=.88+.1*sin(d*32.+uTime*.75+vUv.x*12.);
        gl_FragColor=vec4(tint*(edge*edge*d*d*mist*1.8),1.);
      }`,
  });
  const mesh = new T.InstancedMesh(geometry, material, 10);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = 5;
  for (let i = 0; i < 10; i++) mesh.setColorAt(i, new T.Color(i >= 8 ? "#fff3dd" : i % 4 < 2 ? look.beam : look.accent));
  return mesh;
}

const PHONE = { ...POSES.stand, armR: [-.42, .10, .95], foreR: [.16, .94, .42], head: [-.08, -.12, 0] }, WAVE = { ...POSES.clap, armL: [.52, .86, .16], foreL: [-.12, 1, .22], head: [-.10, .10, -.06] };
/** Front-row guests in two poses, blended per guest on the GPU. `kind` is skin .1, hair .3, clothes .6, phone .9. */
function guest(assets, i) {
  const calm = [POSES.clap, { ...POSES.stand, ...POSES.hold }, POSES.clap][i], up = [POSES.cheer, PHONE, WAVE][i], source = assets?.figure?.["guest_" + "abc"[i]], g = new T.BufferGeometry(); let p, n, q, kind;
  if (source) { [p, n] = freeze(source, calm); [q] = freeze(source, up); const uv = source.attributes.uv; kind = Float32Array.from({ length: uv.count }, (_, k) => uv.getX(k)); g.setIndex(source.index.clone()); }
  else {
    const s = 9, body = [turned([[.02, 1.02], [.10, 1.0], [.19, .93], [.20, .75], [.17, .5], [.22, .25], [.26, 0]], s).scale(1, 1, .7), place(new T.SphereGeometry(.115, s, 8).scale(.92, 1.15, 1), 0, 1.23, 0), place(new T.SphereGeometry(.128, s, 8), 0, 1.27, -.03), rod(.05, .14, 0, 1.06, 0, 8)], arm = (k, high) => { const a = new T.CapsuleGeometry(.042, .5, 3, 7); return high ? a.rotateZ(k * -.35).translate(k * .32, 1.22, .06) : a.rotateZ(k * .22).translate(k * .26, .68, .08); };
    const [c, h] = [false, true].map((high) => mergeGeometries([...body.map((b) => b.clone()), arm(1, high), arm(-1, high)]).scale(1.7, 1.7, 1.7)); p = c.attributes.position.array; n = c.attributes.normal.array; q = h.attributes.position.array; kind = Float32Array.from({ length: p.length / 3 }, (_, k) => p[k * 3 + 1] > 2.12 ? .3 : p[k * 3 + 1] > 1.85 ? .1 : .6); g.setIndex(c.index);
  }
  g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setAttribute("normal", new T.BufferAttribute(n, 3)); g.setAttribute("raise", new T.BufferAttribute(q.map((v, k) => v - p[k]), 3)); g.setAttribute("kind", new T.BufferAttribute(kind, 1)); return g;
}
function crowd(assets, look, spots) {
  const u = { uTime: { value: 0 }, uCheer: { value: .3 }, uRim: { value: new T.Color(look.neon) }, uDim: { value: look.guests } }, group = new T.Group();
  u.uKey = { value: new T.Color(look.sun[0]) };
  u.uFill = { value: new T.Color(look.fill[0]) };
  const m = new T.ShaderMaterial({
    uniforms: u,
    vertexShader: `attribute vec3 raise;
      attribute float kind;
      attribute vec2 seat;
      uniform float uTime, uCheer, uDim;
      uniform vec3 uKey, uFill, uRim;
      varying vec3 lit;
      void main(){
        float v=seat.x, w=uTime*(2.4+v*1.6)+v*40.;
        float on=smoothstep(-.15,.25,uCheer*1.1-seat.y+.22*sin(uTime*.7+v*30.));
        vec3 p=position+raise*clamp(on*(.86+.14*sin(w*1.7)),0.,1.);
        p.y+=abs(sin(w))*.07*uCheer*smoothstep(.0,.9,position.y);
        p.x+=sin(w*.5)*.03*position.y;
        vec3 wear=mix(vec3(.10,.08,.13),.5+.5*cos(6.283*(v*1.7+vec3(0.,.33,.6))),.42);
        vec3 skin=mix(vec3(.80,.53,.40),vec3(.22,.12,.08),fract(v*5.3));
        vec3 hair=mix(vec3(.05,.03,.03),vec3(.42,.27,.13),pow(fract(v*9.1),3.));
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        float edge=1.-abs((normalMatrix*n).z);
        lit=(kind<.2?skin:kind<.45?hair:wear)*uDim*
          (.12+.32*uFill+uKey*max(0.,dot(n,vec3(-.31,.62,.72)))+uRim*.42*max(0.,-n.z));
        lit+=uRim*edge*edge*edge*.18;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: "varying vec3 lit; void main(){ gl_FragColor=vec4(lit,1.); }",
  });
  for (let v = 0; v < 3; v++) {
    const mine = spots.map((s, i) => [s, i]).filter(([, i]) => i % 3 === v), g = guest(assets, v), mesh = new T.InstancedMesh(g, m, mine.length), d = new T.Object3D(), seat = new Float32Array(mine.length * 2);
    mine.forEach(([[x, y, z, ry], i], k) => { d.position.set(x, y, z); d.rotation.y = ry; d.scale.setScalar(.77 + (i * 37 % 10) * .008); d.updateMatrix(); mesh.setMatrixAt(k, d.matrix); seat[k * 2] = (i * .61803) % 1; seat[k * 2 + 1] = (i * .41421 + .13) % 1; });
    g.setAttribute("seat", new T.InstancedBufferAttribute(seat, 2)); mesh.frustumCulled = false; group.add(mesh);
  }
  group.userData.u = u; return group;
}
const QUAD = () => { const g = new T.InstancedBufferGeometry(), p = new T.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute("position", p.attributes.position); g.setAttribute("uv", p.attributes.uv); return g; };
/** Popping camera flashes in the stands. */
function flashes(spots, count) {
  const g = QUAD(), at = new Float32Array(count * 4); for (let i = 0; i < count; i++) { const s = spots[(i * 7) % spots.length]; at.set([s[0] + ((i * .37) % 1 - .5) * .4, s[1] + 1.35, s[2] + ((i * .73) % 1 - .5) * .4, (i * .61803) % 1], i * 4); }
  g.setAttribute("at", new T.InstancedBufferAttribute(at, 4)); g.instanceCount = count;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 }, uRate: { value: .3 } },
    vertexShader: "attribute vec4 at; varying vec2 vUv; varying float vA; uniform float uTime, uRate; float h(float n){ return fract(sin(n)*43758.5453); } void main(){ vUv=uv*2.-1.; float t=uTime*(1.6+at.w)+at.w*20., k=floor(t), f=fract(t); vA=max(step(h(k*7.1+at.w*91.),uRate)*exp(-f*11.),smoothstep(.76,.99,uRate)*step(.76,at.w)*.55); vec4 p=viewMatrix*modelMatrix*vec4(at.xyz,1.); p.xy+=position.xy*(.25+1.5*vA); p.z+=.2; gl_Position=projectionMatrix*p; }",
    fragmentShader: "varying vec2 vUv; varying float vA; void main(){ float r=length(vUv); float s=exp(-r*r*16.)+.35*exp(-abs(vUv.x)*26.-abs(vUv.y)*3.)+.35*exp(-abs(vUv.y)*26.-abs(vUv.x)*3.); gl_FragColor=vec4(vec3(.92,.96,1.)*s*vA*3.2,1.); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
}
/** Drifting motes or falling confetti in a box that never runs out. */
function confetti(count, size, area, colors, fall) {
  const g = QUAD(), a = new Float32Array(count * 4), c = new Float32Array(count * 3), col = new T.Color();
  for (let i = 0; i < count; i++) { a.set([(i * .61803) % 1, (i * .75487) % 1, (i * .56984) % 1, (i * .31783) % 1], i * 4); col.set(colors[i % colors.length]).toArray(c, i * 3); }
  g.setAttribute("seed", new T.InstancedBufferAttribute(a, 4)); g.setAttribute("tint", new T.InstancedBufferAttribute(c, 3)); g.instanceCount = count;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: { value: 0 }, uAmount: { value: 1 }, uArea: { value: new T.Vector3(...area) }, uSize: { value: size }, uFall: { value: fall } },
    vertexShader: "attribute vec4 seed; attribute vec3 tint; varying vec3 vC; varying vec2 vUv; varying float vG; uniform float uTime, uAmount, uSize, uFall; uniform vec3 uArea; void main(){ vUv=uv*2.-1.; float t=uTime*(uFall*(.6+seed.w*.8)); vec3 p=vec3((seed.x-.5)*uArea.x,(1.-fract(seed.y+t/uArea.y))*uArea.y,(seed.z-.5)*uArea.z); p.x+=sin(uTime*.8+seed.w*40.)*.35; p.z+=cos(uTime*.6+seed.x*40.)*.25; float a=uTime*(2.+seed.w*4.)+seed.x*40.; vec2 q=position.xy*vec2(1.,.62)*uSize*(.6+seed.w)*step(seed.w,uAmount); q.y*=mix(1.,cos(a),step(.2,uFall)); vG=.55+.45*sin(a*1.3); vC=tint; vec4 v=viewMatrix*modelMatrix*vec4(p,1.); v.xy+=mat2(cos(a*.3),sin(a*.3),-sin(a*.3),cos(a*.3))*q; gl_Position=projectionMatrix*v; }",
    fragmentShader: "varying vec3 vC; varying vec2 vUv; varying float vG; uniform float uFall; void main(){ float r=length(vUv), soft=exp(-r*r*5.); float a=uFall>.2?.95:soft*vG; if(a<.02) discard; gl_FragColor=vec4(vC*(uFall>.2?.55+vG*1.5:1.9),a); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}
/** Sparkle bursts. The CPU only writes a particle once, when it is born. */
export class Sparkles {
  constructor(count) {
    const g = QUAD(); this.n = count; this.i = 0; this.a = new T.InstancedBufferAttribute(new Float32Array(count * 4).fill(-99), 4); this.v = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4); this.c = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3); this.seed = 7;
    g.setAttribute("born", this.a); g.setAttribute("vel", this.v); g.setAttribute("tint", this.c); g.instanceCount = count;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 } },
      vertexShader: "attribute vec4 born, vel; attribute vec3 tint; varying vec2 vUv; varying vec3 vC; uniform float uTime; void main(){ vUv=uv*2.-1.; float t=uTime-born.w, k=t/max(.01,vel.w); if(k>1.||k<0.){gl_Position=vec4(2.,2.,2.,1.);return;} float on=step(0.,t)*step(k,1.); vec3 p=born.xyz+vel.xyz*(1.-exp(-t*2.6))/2.6+vec3(0.,-1.1*t*t,0.); vec4 q=viewMatrix*modelMatrix*vec4(p,1.); float tw=.5+.5*sin(t*24.+born.x*30.); q.xy+=position.xy*.17*on*(1.-k)*(.45+tw); vC=tint*(1.+tw)*(1.-k*k); gl_Position=projectionMatrix*q; }",
      fragmentShader: "varying vec2 vUv; varying vec3 vC; void main(){ float r=length(vUv); float s=exp(-r*r*9.)+.5*exp(-abs(vUv.x)*20.-abs(vUv.y)*3.2)+.5*exp(-abs(vUv.y)*20.-abs(vUv.x)*3.2); gl_FragColor=vec4(vC*s,1.); }" });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.time = m.uniforms.uTime; this.color = new T.Color();
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  reset() {
    this.a.array.fill(-99); this.a.needsUpdate = true;
    this.i = 0; this.time.value = 0;
  }
  burst(p, color, n = 40, speed = 2.6, life = .95, flat = .5) {
    if (!this.mesh.visible) return;
    this.color.set(color);
    for (let k = 0; k < n; k++) { const i = this.i++ % this.n, a = this.rnd() * TAU, up = this.rnd() * 1.4 - flat, s = speed * (.35 + this.rnd()); this.a.setXYZW(i, p.x + (this.rnd() - .5) * .25, p.y + (this.rnd() - .5) * .3, p.z + (this.rnd() - .5) * .25, this.time.value); this.v.setXYZW(i, Math.cos(a) * s, up * s, Math.sin(a) * s, life * (.6 + this.rnd() * .7)); const w = this.rnd() * .6; this.c.setXYZ(i, mix(this.color.r, 1, w), mix(this.color.g, 1, w), mix(this.color.b, 1, w)); }
    this.a.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
}

const V1 = new T.Vector3();

function skyDome(top, mid, low, sun) {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) }, s: { value: sun }, uTime: { value: 0 } },
    vertexShader: "varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
    fragmentShader: NOISE + "varying vec3 d; uniform vec3 a,b,c,s; uniform float uTime; void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec3 k=mix(c,b,smoothstep(0.,.16,h)); k=mix(k,a,smoothstep(.12,.7,h)); float g=max(dot(n,normalize(s)),0.); k+=vec3(1.,.50,.20)*pow(g,14.)*.42+vec3(1.,.78,.48)*pow(g,1600.)*3.; vec2 q=n.xz/(h+.12); float cl=0.,w=.5; for(int i=0;i<3;i++){ cl+=noise(q*1.5+uTime*.008)*w; q=q*2.1+3.; w*=.5; } cl=smoothstep(.48,.86,cl)*smoothstep(.01,.12,h); k=mix(k,mix(vec3(.95,.45,.42),vec3(1.,.74,.52),g),cl*.75); gl_FragColor=vec4(k,1.); }" });
  const mesh = new T.Mesh(new T.SphereGeometry(400, 40, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 100; return mesh;
}
function sea(sun) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, s: { value: sun } }, vertexShader: "varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: NOISE + "varying vec3 w; uniform float uTime; uniform vec3 s; void main(){ vec3 v=normalize(cameraPosition-w); float dist=length(cameraPosition-w); vec2 p=w.xz; vec2 g=vec2(0.); float a=1.; for(int i=0;i<2;i++){ p=mat2(.8,.6,-.6,.8)*p; float f=.5*pow(2.,float(i)); g+=(vec2(noise(p*f+uTime*.7+vec2(.1,0.)),noise(p*f+uTime*.7+vec2(0.,.1)))-noise(p*f+uTime*.7))*a*2.2; a*=.7; } g/=1.+dist*.012; vec3 n=normalize(vec3(-g.x,1.,-g.y)); float fr=pow(1.-max(dot(n,v),0.),4.); vec3 r=reflect(-v,n); vec3 sky=mix(vec3(.95,.42,.25),vec3(.16,.15,.42),smoothstep(0.,.6,r.y)); vec3 c=mix(vec3(.015,.10,.18),sky,.12+.8*fr); float gl=pow(max(dot(r,normalize(s)),0.),180.); c+=vec3(1.,.66,.36)*gl*2.2; c=mix(c,vec3(.92,.40,.24),smoothstep(120.,420.,dist)*.7); gl_FragColor=vec4(c,1.); }" });
  const mesh = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), m); mesh.position.y = -9; mesh.renderOrder = 90; return mesh;
}
/** An animated show screen: scrolling bars, scan lines and prisms in the venue's colours. */
function screen(w, h, a, b) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, a: { value: new T.Color(a) }, b: { value: new T.Color(b) }, r: { value: w / h } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: NOISE + "varying vec2 vUv; uniform float uTime,r; uniform vec3 a,b; void main(){ vec2 p=(vUv-.5)*vec2(r,1.); float t=uTime*.4; float d=abs(p.x)+abs(p.y); float ring=smoothstep(.05,0.,abs(fract(d*3.-t)-.5)-.12); float bars=step(.55,noise(vec2(floor(vUv.x*24.),floor(t*3.))))*smoothstep(.0,.6,noise(vec2(vUv.x*24.,t*2.))-vUv.y*.9); vec3 c=mix(a,b,.5+.5*sin(d*5.-t*2.))*ring*.9+mix(b,a,vUv.y)*bars*.7+a*.05; c*=.75+.25*sin(vUv.y*420.); vec2 e=smoothstep(vec2(0.),vec2(.02),vUv)*smoothstep(vec2(0.),vec2(.02),1.-vUv); gl_FragColor=vec4(c*e.x*e.y*1.5,1.); }" });
  return new T.Mesh(new T.PlaneGeometry(w, h), m);
}
function marquee(w, h, look) {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas"), texture = canvas ? new T.CanvasTexture(canvas) : null; if (canvas) { canvas.width = 1024; canvas.height = Math.round(1024 * h / w); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8; }
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial(texture ? { map: texture } : { color: look.accent })); mesh.material.color.multiplyScalar(1.5); let last = "";
  mesh.userData.write = (title, line, dyes) => {
    const key = title + line; if (!canvas || key === last) return; last = key; const c = canvas.getContext("2d"), W = canvas.width, H = canvas.height, bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#1a0f24"); bg.addColorStop(1, "#2c1436"); c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = look.accent; c.shadowBlur = 26; c.fillStyle = "#fff6e6"; let size = H * .36; c.font = `600 ${size}px Georgia, "Times New Roman", serif`; while (c.measureText(title).width > W * .88) c.font = `600 ${size -= 4}px Georgia, "Times New Roman", serif`; c.fillText(title, W / 2, H * .36); c.fillText(title, W / 2, H * .36);
    c.shadowBlur = 0; c.fillStyle = look.neon; c.font = `500 ${H * .13}px system-ui, sans-serif`; c.fillText(line, W / 2, H * .66); dyes.forEach((d, i) => { c.fillStyle = d; c.beginPath(); c.arc(W / 2 + (i - 1) * H * .22, H * .85, H * .065, 0, TAU); c.fill(); }); texture.needsUpdate = true;
  };
  return mesh;
}

// ---- backstage --------------------------------------------------------------------
function buildAtelier(venue, look, M, assets, high) {
  const root = new T.Group(), kit = new Kit(), X = ROOM.x + .75, Z = ROOM.z + .55, live = { displays: [], racks: [], turn: [], bulbs: [] };
  const floorGeo = box(X * 2 + 6, .2, Z * 2 + 6, 0, -.1, 1); kit.add(M.floor, floorGeo);
  // A runner of velvet and brass inlay leads the eye to the pedestals.
  const inlay = new T.RingGeometry(1.42, 1.47, 72).rotateX(-Math.PI / 2); for (const s of STATIONS) if (s.type === "model") kit.add(M.gold, inlay.clone().translate(s.x, .012, s.z)); kit.add(M.gold, box(X * 2 - .8, .012, .045, 0, .006, Z - 1.0), box(X * 2 - .8, .012, .045, 0, .006, -Z + 1.3));
  const back = -Z - .3;
  if (venue === "grand-atelier") {
    kit.add(M.wall, box(X * 2 + 1, 1.1, .3, 0, .55, back)); const sky = M.glow("#fff0d6", 1.35);
    for (let i = -2; i <= 2; i++) { const x = i * 2.9; kit.add(M.wall, place(arch(1.9, 2.75, .5, .34), x, 0, back)); kit.add(sky, place(new T.ShapeGeometry(archShape(.01, 2.75, .95), 24), x, .9, back - .12)); kit.add(M.white, box(.05, 3.0, .06, x, 2.3, back + .02), box(1.9, .05, .06, x, 1.9, back + .02), box(1.9, .05, .06, x, 2.8, back + .02)); }
    kit.add(M.gold, box(X * 2 + 1, .09, .42, 0, 1.12, back)); kit.add(M.wall, box(X * 2 + 1.2, .7, .4, 0, 4.75, back)); kit.add(M.gold, box(X * 2 + 1.2, .07, .5, 0, 4.42, back));
    for (const k of [-1, 1]) { kit.add(M.wall, box(.3, 1.1, Z * 2 - 1, k * (X + .15), .55, -.5)); kit.add(M.gold, box(.42, .07, Z * 2 - 1, k * (X + .15), 1.12, -.5)); for (let i = 0; i < 3; i++) kit.add(M.marble, place(turned([[.2, 0], [.2, .14], [.15, .2], [.13, 2.6], [.19, 2.75], [.22, 2.9], [.22, 3]], 24), k * (X + .15), 1.1, -Z + .4 + i * 2.6)); }
    for (const x of [-4.35, -1.45, 1.45, 4.35]) { const d = new T.Mesh(drape(.8, 3.4, 4, .07, .35), M.velvet); d.position.set(x, 2.75, back + .28); d.castShadow = true; root.add(d); }
    for (const x of [-3.4, 3.4]) { const c = prop(assets, "chandelier", 1.5, () => chandelier(M)); c.position.set(x, 3.5, -2.6); root.add(c); }
  } else if (venue === "shibuya-prism") {
    kit.add(M.wall, box(X * 2 + 1, 4.6, .3, 0, 2.3, back - .5)); for (let i = -4; i <= 4; i++) { const x = i * 1.65; kit.add(i % 2 ? M.neon : M.pink, box(.06, 4.2, .06, x, 2.2, back - .28)); kit.add(M.dark, box(.7, 4.3, .12, x + .82, 2.15, back - .32)); }
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -Z + .2 + i * 2.3; kit.add(M.dark, box(.22, 3.2, .22, k * (X + .3), 1.6, z)); kit.add(i % 2 ? M.neon : M.pink, box(.05, 3.0, .05, k * (X + .17), 1.6, z)); } for (const k of [-1, 1]) kit.add(M.dark, box(.2, .5, Z * 2, k * (X + .3), .25, -.4)), kit.add(k > 0 ? M.neon : M.pink, box(.05, .05, Z * 2, k * (X + .2), .52, -.4));
    for (const x of [-4.2, 4.2]) { const s = screen(2.6, 1.6, look.accent, look.neon); s.position.set(x, 3.3, back - .22); root.add(s); live.turn.push({ screen: s }); }
  } else {
    for (let i = 0; i < 22; i++) kit.add(M.white, place(turned([[.07, 0], [.10, .06], [.05, .18], [.09, .42], [.04, .6], [.08, .7]], 14), -X + .3 + i * (X * 2 - .6) / 21, .12, back)); kit.add(M.marble, box(X * 2 + .5, .12, .34, 0, .06, back), box(X * 2 + .5, .12, .38, 0, .88, back));
    for (const x of [-X - .1, -2.9, 2.9, X + .1]) kit.add(M.wall, box(.5, 3.4, .5, x, 1.7, back)), kit.add(M.marble, box(.66, .14, .66, x, 3.42, back)); kit.add(M.white, box(X * 2 + 1.4, .16, .22, 0, 3.6, back)); for (const i of [0, 1, 2, 6, 7, 8]) kit.add(M.white, box(.10, .10, 2.8, -X + i * X / 4, 3.74, back + 1));
    for (const k of [-1, 1]) { kit.add(M.wall, box(.3, .8, Z * 2 - 1, k * (X + .2), .4, -.4)); kit.add(M.marble, box(.42, .08, Z * 2 - 1, k * (X + .2), .84, -.4)); const o = prop(assets, "olive", 1.7); o.position.set(k * (X - .1), .0, back + .55); root.add(o); }
    const line = []; for (let r = 0; r < 3; r++) for (let i = 0; i <= 22; i++) { const t = i / 22; line.push([mix(-X, X, t), 3.55 - Math.sin(t * Math.PI) * .5 + r * .12, back + .3 + r * 1.15]); } kit.add(M.bulb, bulbs(line, .05));
  }
  // Marquee over the back wall.
  const sign = marquee(4.7, 1.15, look); sign.position.set(0, venue === "riviera-terrace" ? 3.8 : 3.62, back + .42); root.add(sign); live.sign = sign; const sw = 2.5, sh = .72, sy = sign.position.y, rim = []; for (let i = 0; i <= 18; i++) { const x = mix(-sw, sw, i / 18); rim.push([x, sy + sh, back + .44], [x, sy - sh, back + .44]); } for (let i = 1; i < 5; i++) for (const k of [-1, 1]) rim.push([k * sw, mix(sy - sh, sy + sh, i / 5), back + .44]); kit.add(M.gold, box(sw * 2 + .24, sh * 2 + .22, .1, 0, sy, back + .34)); const lights = new T.Mesh(bulbs(rim, .055), M.bulb.clone()); root.add(lights); live.bulbs.push(lights);
  // Garment rails: a brass frame, a row of toiles and one full silhouette in front.
  for (const s of STATIONS) {
    if (s.type === "rack") {
      kit.add(M.gold, rod(.028, 1.95, s.x - .85, .98, s.z), rod(.028, 1.95, s.x + .85, .98, s.z), box(1.76, .05, .05, s.x, 1.95, s.z), box(.05, .04, .6, s.x - .85, .03, s.z), box(.05, .04, .6, s.x + .85, .03, s.z)); for (let i = 0; i < 4; i++) { const x = s.x + (i < 2 ? -.68 + i * .22 : .46 + (i - 2) * .22); kit.add([M.velvet, M.white, M.velvet, M.white][i], place(drape(.42, 1.15, 2, .045), x, 1.24, s.z, Math.PI / 2)); }
      const form = piece(s.k, assets, high, 1.62); form.position.set(s.x, .12, s.z + .12); form.userData.k = s.k; root.add(form); live.racks.push(form); kit.add(M.marble, rod(.36, .1, s.x, .05, s.z + .12, 32));
    } else if (s.type === "display") {
      kit.add(M.marble, place(turned([[.38, 0], [.38, .07], [.30, .12], [.27, .75], [.36, .82], [.36, .9], [0, .9]], 32), s.x, 0, s.z)); kit.add(M.velvet, place(new T.CylinderGeometry(.27, .30, .06, 28), s.x, .93, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.365, .016, 8, 36).rotateX(Math.PI / 2), s.x, .86, s.z));
      const p = piece(s.k, assets, high, .62, true); p.position.set(s.x, 1.34, s.z); root.add(p); live.displays.push(p); if (high) { const dome = new T.Mesh(turned([[.31, 0], [.31, .55], [.28, .72], [.18, .84], [0, .9]], 28), M.glass); dome.position.set(s.x, .95, s.z); dome.renderOrder = 3; root.add(dome); }
    } else if (s.type === "sew") {
      kit.add(M.white, box(1.7, .08, .86, s.x, .78, s.z)); kit.add(M.gold, ...[[-.76, -.34], [.76, -.34], [-.76, .34], [.76, .34]].map(([a, b]) => rod(.03, .75, s.x + a, .38, s.z + b))); const mach = prop(assets, "sewing", .55, () => sewingStandIn(M)); mach.position.set(s.x, .82, s.z); mach.rotation.y = Math.PI; root.add(mach); live.sew = mach;
      const cloth = new T.Mesh(drape(.7, .5, 3, .02).rotateX(-Math.PI / 2), M.velvet); cloth.position.set(s.x - .45, .84, s.z); root.add(cloth);
    } else if (s.type === "dye") {
      kit.add(M.marble, place(turned([[.78, 0], [.80, .10], [.70, .16], [.74, .46], [.80, .54], [.72, .56], [.66, .46], [0, .44]], 48), s.x, 0, s.z), place(turned([[.10, .44], [.08, .8], [.34, .92], [.38, 1.0], [.33, 1.0], [.05, .94], [.05, 1.18], [.16, 1.26], [.12, 1.29], [0, 1.27]], 40), s.x, 0, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.79, .02, 8, 48).rotateX(Math.PI / 2), s.x, .54, s.z));
      const pool = liquid(.70); pool.position.set(s.x, .51, s.z); const cup = liquid(.33); cup.position.set(s.x, .985, s.z); const fall = new T.Mesh(turned([[.36, 1.0], [.41, .8], [.44, .52]], 40), waterfall()); fall.position.set(s.x, 0, s.z); root.add(pool, cup, fall); live.liquids = [pool, cup, fall]; live.dye = [pool.material, cup.material, fall.material];
      DYES.forEach((d, i) => { const a = i / 6 * TAU + .3, v = new T.Mesh(turned([[.045, 0], [.055, .02], [.05, .13], [.02, .17], [.024, .20]], 14), new T.MeshStandardMaterial({ color: d.hex, roughness: .08, emissive: d.hex, emissiveIntensity: .55 })); v.position.set(s.x + Math.cos(a) * .76, .55, s.z + Math.sin(a) * .76); root.add(v); });
    } else if (s.type === "model") {
      kit.add(M.marble, place(new T.CylinderGeometry(.96, 1.02, .16, 64), s.x, .08, s.z), place(new T.CylinderGeometry(.80, .84, .14, 64), s.x, .23, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.97, .02, 8, 72).rotateX(Math.PI / 2), s.x, .16, s.z));
      const ring = new T.Mesh(new T.TorusGeometry(.88, .028, 10, 72).rotateX(Math.PI / 2), M.glow(s.slot ? "#8ae9ff" : "#ff9ecb", 1.8)); ring.position.set(s.x, .175, s.z); root.add(ring); (live.rings ??= []).push(ring);
      const disc = new T.Mesh(new T.CylinderGeometry(.74, .74, .02, 48), M.marble); disc.position.set(s.x, .305, s.z); disc.receiveShadow = true; root.add(disc);
    } else {
      kit.add(M.marble, box(2.1, .09, 1.1, 0, .86, s.z)); kit.add(M.gold, box(2.16, .03, 1.16, 0, .80, s.z), ...[[-.9, -.4], [.9, -.4], [-.9, .4], [.9, .4]].map(([a, b]) => place(turned([[.05, 0], [.03, .05], [.045, .4], [.03, .75], [.06, .8]], 14), a, 0, s.z + b))); for (const x of SPOTS) kit.add(M.velvet, place(new T.CylinderGeometry(.24, .25, .03, 30), x, .92, s.z));
    }
  }
  // Dressing: mirrors, seating and flowers around the edge, clear of the walking lanes.
  if (venue !== "riviera-terrace") for (const x of [-5.55, 5.55]) { const m = prop(assets, "mirror", 1.9, () => mirrorStandIn(M)); m.position.set(x * 1.04, .9, back + .35); root.add(m); const c = prop(assets, "console", .85); c.position.set(x * 1.04, 0, back + .38); root.add(c); const v = prop(assets, "vase", .42); v.position.set(x * 1.04 + .3, .86, back + .38); root.add(v); }
  const seat = prop(assets, "sofa", .82); seat.position.set(-X + .35, 0, Z - .1); seat.rotation.y = Math.PI * .72; root.add(seat); const pouf = prop(assets, "ottoman", .42); pouf.position.set(X - .5, 0, Z - .1); root.add(pouf); const bust = prop(assets, "bust", .62); bust.position.set(X - .1, 1.15, -Z + 1.4); if (venue === "grand-atelier") root.add(bust);
  kit.build(root); instanceProps(root); return { root, live };
}
const chandelier = (M) => { const g = new T.Group(), pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([Math.cos(a) * .6, .35, Math.sin(a) * .6]); } g.add(new T.Mesh(new T.TorusGeometry(.6, .03, 8, 48).rotateX(Math.PI / 2).translate(0, .3, 0), M.gold), new T.Mesh(rod(.02, 1.4, 0, .9, 0), M.gold), new T.Mesh(bulbs(pts, .06), M.bulb)); return g; };
const mirrorStandIn = (M) => { const g = new T.Group(); g.add(new T.Mesh(place(new T.TorusGeometry(.5, .06, 10, 48).scale(.8, 1.5, 1), 0, .95, 0), M.gold), new T.Mesh(place(new T.CircleGeometry(.5, 40).scale(.8, 1.5, 1), 0, .95, -.01), M.marble)); return g; };
const sewingStandIn = (M) => { const g = new T.Group(); g.add(new T.Mesh(mergeGeometries([box(.7, .08, .26, 0, .04, 0), box(.16, .36, .2, .26, .24, 0), box(.56, .13, .16, -.02, .42, 0), box(.1, .2, .1, -.26, .28, 0)]), M.dark), new T.Mesh(place(new T.TorusGeometry(.1, .02, 8, 24).rotateY(Math.PI / 2), .38, .34, 0), M.gold)); return g; };
function liquid(r) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color("#ff9ad0") } }, vertexShader: "varying vec3 w; varying vec2 vUv; void main(){ vUv=uv; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: NOISE + "varying vec3 w; varying vec2 vUv; uniform float uTime; uniform vec3 uColor; void main(){ vec2 p=vUv-.5; float a=atan(p.y,p.x), r=length(p); float n=noise(vec2(a*2.+uTime*.6,r*9.-uTime))*.6+noise(w.xz*7.+uTime*.8)*.6; vec3 iri=.55+.45*cos(6.283*(n+vec3(0.,.33,.62))+uTime*.5); float rip=pow(.5+.5*sin(r*46.-uTime*6.),6.); gl_FragColor=vec4(mix(uColor,iri,.32)*(.55+n*.75)+rip*.18,1.); }" });
  return new T.Mesh(new T.CircleGeometry(r, 48).rotateX(-Math.PI / 2), m);
}
const waterfall = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color("#ff9ad0") } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: NOISE + "varying vec2 vUv; uniform float uTime; uniform vec3 uColor; void main(){ float n=noise(vec2(vUv.x*46.,vUv.y*3.-uTime*3.2)); float a=smoothstep(.42,.9,n); gl_FragColor=vec4(mix(uColor,vec3(1.),.45)*1.2,a*.75); }" });

/** A garment off the body: on a rail, on a cushion, in someone's hands or on the table. */
export function piece(kind, assets, high, size = 1, centre = false) {
  const g = assets?.figure ? assets.figure[kind] : mergeGeometries(garment(kind).map(([, q]) => q.index ? q.toNonIndexed() : q)), m = couture(kind, assets?.figure ? assets : null, high); tint(m, kind, { q: 0, d: -1 });
  const mesh = new T.Mesh(g, m), out = new T.Group(); if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()), k = size / Math.max(s.x * (centre ? 1 : 0), s.y, s.z * (centre ? 1 : 0)); mesh.castShadow = !m.transparent; mesh.position.set(-c.x * k, (centre ? -c.y : -b.min.y) * k, -c.z * k); mesh.scale.setScalar(k); if (m.transparent) mesh.renderOrder = 3; out.add(mesh); out.userData.material = m; return out;
}

// ---- the show -----------------------------------------------------------------------
function buildRunway(venue, look, M, assets, high) {
  const root = new T.Group(), kit = new Kit(), live = { turn: [] }; root.position.z = RUNWAY_Z; const L = FRONT - BACK, mid = (FRONT + BACK) / 2;
  const deckMat = venue === "shibuya-prism" ? new T.MeshStandardMaterial({ color: "#241a4a", roughness: .08, metalness: .35 }) : M.surf("marble", venue === "riviera-terrace" ? "#ffeedd" : "#f7ece4", 2.4, { roughness: .08 }); live.height = DECK; live.z = 0;
  live.pools = [new T.Vector4(), new T.Vector4()];
  deckMat.onBeforeCompile = shader => {
    shader.uniforms.walkers = { value: live.pools };
    shader.vertexShader = "varying vec2 deckXZ;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ndeckXZ=position.xz;");
    shader.fragmentShader = "varying vec2 deckXZ; uniform vec4 walkers[2];\n" + shader.fragmentShader
      .replace("#include <opaque_fragment>", `
        for (int i=0;i<2;i++) {
          vec4 w=walkers[i];
          vec2 d=(deckXZ-w.xy)*vec2(1.9,3.);
          outgoingLight*=1.-.46*exp(-dot(d,d)*2.);
          float radius=length(deckXZ-vec2(w.z,w.y));
          float ring=1.-smoothstep(.025,.055,abs(radius-.54));
          outgoingLight+=(i==0?vec3(1.,.26,.52):vec3(.24,.81,1.))*ring*w.w*2.;
        }
        #include <opaque_fragment>
        gl_FragColor.a=0.;`);
  };
  const top = new T.Mesh(metres(box(HALF * 2, .12, L, 0, DECK - .06, mid), 2.4), deckMat); top.renderOrder = -1; top.receiveShadow = true; root.add(top); live.top = top; kit.add(M.dark, box(HALF * 2 - .1, DECK - .1, L - .1, 0, (DECK - .1) / 2, mid));
  for (const k of [-1, 1]) { kit.add(M.gold, box(.05, .05, L, k * (HALF + .01), DECK - .02, mid)); kit.add(k > 0 || venue !== "shibuya-prism" ? M.neon : M.pink, box(.035, .05, L, k * (HALF + .03), DECK - .14, mid)); } kit.add(M.neon, box(HALF * 2, .05, .035, 0, DECK - .14, FRONT + .03)); kit.add(M.gold, box(HALF * 2 + .1, .05, .05, 0, DECK - .02, FRONT + .01));
  kit.add(M.floor, box(34, .2, 34, 0, -.1, mid));
  if (venue === "shibuya-prism") for (let i = 0; i < 12; i++) kit.add(i % 2 ? M.neon : M.pink, box(HALF * 2 - .5, .008, .018, 0, DECK + .003, BACK + 1 + i * 1.15));
  // Stands.
  const spots = [], rows = high ? 3 : 2, per = 13; for (const k of [-1, 1]) for (let r = 0; r < rows; r++) { const x = k * (3.15 + r * .95); kit.add(M.dark, box(.9, .16 + r * .26, L - .6, x, (.16 + r * .26) / 2, mid + .3)); for (let i = 0; i < per; i++) spots.push([x + ((i * 7 + r * 3) % 5 - 2) * .05, .14 + r * .26, BACK + 1.6 + i * (L - 1.6) / per + (r % 2) * .4, k * -Math.PI / 2 + ((i * 13 + r) % 7 - 3) * .06]); }
  for (let i = 0; i < 10; i++) { const k = i % 2 ? 1 : -1, x = 2.7 + (i >> 1) * .78; spots.push([k * x, 0, FRONT + 1.5 + (i >> 1) % 2 * .8, Math.PI + k * .35]); }
  const guests = crowd(assets, look, spots); guests.renderOrder = -2; root.add(guests); live.guests = guests.userData.u; const pops = flashes(spots, high ? 90 : 40); root.add(pops); live.pops = pops.material.uniforms;
  // Velvet stanchions along the front row.
  for (const k of [-1, 1]) for (let i = 0; i < 7; i++) { const z = BACK + 2 + i * 1.95; kit.add(M.gold, rod(.022, .8, k * 2.45, .4, z, 10), place(new T.SphereGeometry(.045, 12, 8), k * 2.45, .83, z), place(turned([[.12, 0], [.12, .03], [.03, .07]], 18), k * 2.45, 0, z)); if (i < 6) { const c = new T.QuadraticBezierCurve3(new T.Vector3(k * 2.45, .74, z), new T.Vector3(k * 2.45, .42, z + .97), new T.Vector3(k * 2.45, .74, z + 1.95)); kit.add(M.velvet, new T.TubeGeometry(c, 12, .028, 7)); } }
  // Portal and curtains.
  const pz = BACK - .2;
  const curtains = new T.InstancedMesh(drape(3.4, 6.3, 9, .16), M.velvet, 2);
  curtains.frustumCulled = false; live.curtains = curtains; root.add(curtains);
  kit.add(M.velvet, place(drape(6.6, 1.3, 14, .12), 0, venue === "riviera-terrace" ? 5.2 : 5.6, pz - .55));
  const cam = prop(assets, "filmcam", 1.5); cam.position.set(2.85, 0, BACK + .3); cam.rotation.y = -.25; root.add(cam);
  if (venue === "grand-atelier") {
    const W = 7.4, sky = M.glow("#ffe6c4", 1.5); for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = BACK + 1 + i * 3; kit.add(M.wall, place(arch(2.05, 3.1, .46, .5), k * W, 0, z, Math.PI / 2)); kit.add(sky, place(new T.ShapeGeometry(archShape(.01, 3.1, 1.02), 20), k * (W + .3), 0, z, k * -Math.PI / 2)); kit.add(M.marble, place(turned([[.24, 0], [.24, .2], [.17, .28], [.15, 3.0], [.22, 3.15], [.25, 3.3]], 22), k * (W - .42), 0, z + 1.5)); kit.add(M.gold, box(.5, .08, .5, k * (W - .42), 3.34, z + 1.5)); }
    for (const k of [-1, 1]) kit.add(M.wall, box(.7, .8, 20, k * W, 5.0, mid)), kit.add(M.gold, box(.86, .09, 20, k * (W - .02), 4.62, mid)); kit.add(M.wall, doorway(15.2, 5.2, 6.3, 3.0, .4, true).translate(0, 0, pz)); kit.add(M.velvet, place(drape(8, 7, 20, .1), 0, 3.5, pz - 1.6)); kit.add(M.wall, place(arch(6.3, 3.0, .5, .5), 0, 0, pz)); kit.add(M.gold, place(arch(6.2, 3.0, .07, .62), 0, 0, pz));
    for (let i = 0; i < 7; i++) kit.add(M.gold, place(new T.TorusGeometry(W, .07, 6, 40, Math.PI), 0, 5.2, BACK + i * 2.7)); const vault = new T.Mesh(new T.CylinderGeometry(W + .1, W + .1, 20, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(0, 5.2, mid), M.glow("#f7c9a8", .30)); vault.material.side = T.DoubleSide; root.add(vault);
    for (let i = 0; i < 3; i++) { const c = prop(assets, "chandelier", 2.0, () => chandelier(M)); c.position.set(0, 5.6, BACK + 3 + i * 4.6); root.add(c); } for (const k of [-1, 1]) { const b = prop(assets, "bust", .8); b.position.set(k * 3.9, 1.1, BACK + .5); root.add(b); kit.add(M.marble, box(.6, 1.1, .6, k * 3.9, .55, BACK + .5)); }
  } else if (venue === "shibuya-prism") {
    const rib = (s, z, m) => { const pts = [[-6.2, 0], [-7.2, 3.4], [-3.4, 7], [3.4, 7], [7.2, 3.4], [6.2, 0]].map(([x, y]) => new T.Vector3(x * s, y * s, z)); for (let i = 0; i < 5; i++) { const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), g = new T.CylinderGeometry(.045, .045, d.length(), 8); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); const c = a.clone().add(b).multiplyScalar(.5); kit.add(m, g.translate(c.x, c.y, c.z)); const h = new T.CylinderGeometry(.15, .15, a.distanceTo(b), 6); h.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d)); kit.add(M.dark, h.translate(c.x * 1.03, c.y * 1.03, c.z - .1)); } };
    for (let i = 0; i < 8; i++) rib(1, BACK + i * 2.25, i % 2 ? M.neon : M.pink); const main = screen(9, 5, look.accent, look.neon); main.position.set(0, 3, pz - .8); root.add(main); live.turn.push({ screen: main }); for (const k of [-1, 1]) for (let i = 0; i < 2; i++) { const s = screen(4.6, 2.2, look.accent, look.neon); s.position.set(k * 7, 3.6, BACK + 4.5 + i * 6); s.rotation.y = k * -Math.PI / 2; root.add(s); live.turn.push({ screen: s }); }
    const prism = new T.MeshStandardMaterial({ color: "#e9dcff", roughness: .04, metalness: .15, flatShading: true, emissive: "#7a4dff", emissiveIntensity: .35 });
    live.prisms = new T.InstancedMesh(new T.OctahedronGeometry(1), prism, 14);
    live.prisms.frustumCulled = false; root.add(live.prisms);
    kit.add(M.dark, box(20, 9, .4, 0, 4.5, pz - 1.2));
  } else {
    for (const k of [-1, 1]) for (let i = 0; i < 26; i++) kit.add(M.white, place(turned([[.07, 0], [.10, .06], [.05, .18], [.09, .42], [.04, .6], [.08, .7]], 10), k * 7.2, .12, BACK - .5 + i * .62)); for (const k of [-1, 1]) kit.add(M.marble, box(.36, .12, 17, k * 7.2, .88, mid), box(.36, .12, 17, k * 7.2, .06, mid)); kit.add(M.wall, place(arch(6.3, 2.6, .55, .7), 0, 0, pz), doorway(8.4, 6.9, 6.3, 2.6, .4).translate(0, 0, pz)); kit.add(M.marble, box(8.9, .22, .9, 0, 6.95, pz - .2)); kit.add(M.marble, place(arch(6.2, 2.6, .1, .82), 0, 0, pz)); for (const k of [-1, 1]) kit.add(M.wall, place(arch(1.9, 2.5, .4, .6), k * 5.3, 0, pz)), kit.add(M.marble, box(.5, .14, .8, k * 6.7, 2.6, pz));
    const petal = M.surf("velvet", "#f0408c", .5, { roughness: .8 }); const blooms = []; for (let i = 0; i < (high ? 260 : 110); i++) { const a = i / (high ? 260 : 110) * Math.PI, r = 3.55 + (i * 7 % 10) * .045, side = i % 3; const x = side ? Math.cos(a) * r : (i % 2 ? 1 : -1) * (3.5 + (i % 5) * .08), y = side ? 2.65 + Math.sin(a) * r : .3 + (i * 11 % 23) * .11; blooms.push(place(new T.IcosahedronGeometry(.09 + (i * 3 % 4) * .025, 0), x, y, pz + .4 + (i * 5 % 7) * .05, i)); } kit.add(petal, ...blooms);
    const strings = []; for (let s = 0; s < 8; s++) for (let i = 0; i <= 20; i++) { const t = i / 20, z = BACK + s * 2.2; strings.push([mix(-7.2, 7.2, t), 6.1 - Math.sin(t * Math.PI) * .8 + Math.sin(s) * .1, z]); } kit.add(M.bulb, bulbs(strings, .055)); for (const k of [-1, 1]) for (let s = 0; s < 8; s += 1) kit.add(M.white, rod(.05, 6.2, k * 7.2, 3.1, BACK + s * 2.2, 8)); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { const o = prop(assets, i % 2 ? "planter" : "olive", i % 2 ? .6 : 2.3); o.position.set(k * 6.5, 0, BACK + 2.4 + i * 5.2); root.add(o); }
    const sail = new T.Shape();
    sail.moveTo(0, 0); sail.quadraticCurveTo(2.2, 3, 0, 8); sail.closePath();
    const canvas = M.glow("#ffe2c4"); canvas.side = T.DoubleSide;
    for (let i = 0; i < 4; i++) {
      const x = -90 + i * 55, z = -60 - (i * 37 % 40);
      kit.add(M.white, place(new T.CylinderGeometry(.9, .5, 6, 8, 1).scale(1, 1, .5).rotateZ(Math.PI / 2), x, -8.4, z, 0, 1.3));
      kit.add(canvas, place(new T.ShapeGeometry(sail), x, -7.36, z, 0, 1.3));
    }
  }
  live.lights = lightRig(look); root.add(live.lights);
  live.pivot = new T.Object3D();
  for (let i = 0; i < 8; i++) kit.add(M.dark, rod(.16, .4, (i % 2 ? 1 : -1) * 4.4, 7.1, BACK + 1.2 + (i >> 1) * 3.9, 12));
  live.rain = confetti(high ? 420 : 160, .085, [9, 7.5, 15], ["#ffd77a", "#ff8fc0", "#fff4da", look.neon, look.accent], .95); live.rain.position.z = mid; root.add(live.rain);  live.motes = confetti(high ? 170 : 70, .06, [11, 6, 16], ["#ffe6b0", "#fff6e2", look.neon], .10); live.motes.position.z = mid; root.add(live.motes);
  kit.build(root); instanceProps(root);
  // The cast, audience and deck cover most of the polished floor. Fill its
  // remaining pixels last so hidden marble and parquet skip the PBR shader.
  for (const mesh of root.children) if (mesh.material === M.floor) mesh.renderOrder = 10;
  return { root, live };
}

export function createWorld({ scene, camera, renderer, venue, assets, high }) {
  const look = LOOKS[venue] ?? LOOKS["grand-atelier"], M = materials(assets, high, look), root = new T.Group(); scene.add(root);
  scene.background = new T.Color(look.sky); scene.fog = new T.Fog(...look.fog); if (assets) { scene.environment = assets.hdr[venue].clone(); scene.environment.needsUpdate = true; } scene.environmentIntensity = look.env;
  const atelier = buildAtelier(venue, look, M, assets, high), runway = buildRunway(venue, look, M, assets, high, renderer); root.add(atelier.root, runway.root);
  runway.live.lights.name = "Runway spots";
  const time = [], sky = []; let dome = null;
  if (venue === "riviera-terrace") { const s = new T.Vector3(-.55, .13, -.82); dome = skyDome("#2f3176", "#c65a76", "#ff9a4e", s); const w = sea(s); root.add(dome, w); sky.push(dome, w); time.push(dome.material.uniforms.uTime, w.material.uniforms.uTime); }
  const sparkles = new Sparkles(high ? 900 : 360); root.add(sparkles.mesh); time.push(sparkles.time);
  // Hand-written shaders draw straight to the screen on low, so they convert colour like the rest.
  const shaders = new Set();
  root.traverse((o) => { const m = o.material; if (m?.isShaderMaterial && !shaders.has(m)) { shaders.add(m); m.forceSinglePass = true; m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"); } });
  // Shared environment plus a warm key, cool edge and hemispherical fill.
  const hemi = new T.HemisphereLight(look.fill[0], look.fill[1]), sun = new T.DirectionalLight(look.sun[0]), rim = new T.DirectionalLight(look.rim[0]);
  root.add(hemi, sun, sun.target, rim, rim.target);
  sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 34 });
  sun.shadow.camera.updateProjectionMatrix();
  let draw = null;
  if (renderer?.getContext) {
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = look.exposure;
    draw = pipeline(renderer, scene, camera, atelier, runway, sun, sky, look, venue === "shibuya-prism", high);
  }
  let onShow = null;
  function set(show) {
    if (show === onShow) return;
    onShow = show; atelier.root.visible = !show; runway.root.visible = show;
    scene.environmentIntensity = show ? look.show.env : look.env;
    hemi.intensity = look.fill[2] * (assets ? 1 : 1.9) * (show ? look.show.fill : 1);
    sun.intensity = show ? look.sun[1] * look.show.sun + 1.85 : look.sun[1];
    rim.intensity = show ? look.rim[1] : .46;
    const z = show ? RUNWAY_Z - 1 : 0;
    sun.target.position.set(0, 0, z);
    if (show) sun.position.set(-3, 6, z + 7);
    else sun.position.set(look.sun[2][0] * 1.5, look.sun[2][1] * 1.5, look.sun[2][2] * 1.5);
    rim.target.position.set(0, 1, z); rim.position.set(5, 6, z - 9);
    for (const o of sky) o.layers.mask = show || !draw ? 1 : 2;
  }
  const dyeTo = new T.Color("#ff9ad0");
  function update(t, dt, info) {
    for (const u of time) u.value = t; const A = atelier.live, R = runway.live;
    if (atelier.root.visible) {
      const clock = info.reducedMotion ? 0 : t;
      for (let i = 0; i < A.displays.length; i++) {
        const p = A.displays[i], on = info.focus.includes(p.userData.id);
        p.rotation.y = clock * .6 + i; p.position.y = 1.34 + Math.sin(clock * 1.6 + i * 1.3) * .03;
        p.scale.setScalar(mix(p.scale.x, on ? 1.18 : 1, Math.min(1, dt * 10)));
      }
      if (!draw) for (const p of A.racks) {
        const on = info.focus.includes(p.userData.id);
        p.rotation.y = mix(p.rotation.y, on ? Math.sin(clock * 2) * .35 : 0, .1);
      }
      if (info.dye) dyeTo.set(info.dye);
      for (const m of A.dye) {
        m.uniforms.uTime.value = clock;
        m.uniforms.uColor.value.lerp(dyeTo, Math.min(1, dt * 4));
      }
      A.sew.position.y = .82 + (info.sewing ? Math.abs(Math.sin(clock * 38)) * .012 : 0);
      for (const s of A.turn) s.screen.material.uniforms.uTime.value = clock;
    }
    if (runway.root.visible) {
      const { hype, flash, open, rain, walkers, finale } = info; R.guests.uTime.value = info.reducedMotion ? 0 : t; R.guests.uCheer.value = clamp(.15 + hype * .85, 0, 1); R.pops.uTime.value = t; R.pops.uRate.value = info.reducedMotion ? -1 : clamp(.10 + hype * .42 + flash, 0, 1); R.rain.visible = rain > 0; R.motes.visible = !info.reducedMotion; R.rain.material.uniforms.uTime.value = t; R.rain.material.uniforms.uAmount.value = rain; R.motes.material.uniforms.uTime.value = t;
      const b = R.pivot, lights = R.lights, clock = info.reducedMotion ? 0 : t;
      if (R.open !== open) {
        R.open = open;
        b.scale.set(1 - .76 * open, 1, 1); b.rotation.set(0, 0, 0);
        for (let i = 0; i < 2; i++) {
          b.position.set((i ? 1 : -1) * (1.7 * b.scale.x + open * 2.45), 3.15, BACK - .95);
          b.updateMatrix(); R.curtains.setMatrixAt(i, b.matrix);
        }
        R.curtains.instanceMatrix.needsUpdate = true; b.scale.setScalar(1);
      }
      lights.material.uniforms.uTime.value = clock;
      lights.material.uniforms.power.value.set((venue === "riviera-terrace" ? .15 : venue === "shibuya-prism" ? .34 : .20) * (1 + hype * .7 + finale), .22 + finale * .2);
      for (let i = 0; i < 8; i++) {
        const k = i % 2 ? 1 : -1;
        b.position.set(k * 4.4, 7, BACK + 1.2 + (i >> 1) * 3.9);
        b.rotation.set(Math.sin(clock * .55 + i * 1.4) * .32, 0, k * (-.42 + Math.sin(clock * .7 + i * 2.1) * .30));
        b.updateMatrix(); lights.setMatrixAt(i, b.matrix);
      }
      for (const s of R.turn) s.screen.material.uniforms.uTime.value = clock;
      if (R.prisms) {
        for (let i = 0; i < 14; i++) {
          const radius = .26 + (i * 5 % 4) * .09;
          b.scale.set(radius, radius * 1.7, radius); b.rotation.set(0, clock * .5 + i, 0);
          b.position.set((i % 2 ? 1 : -1) * (3.2 + (i * 3 % 5) * .55), 3.7 + (i * 7 % 5) * .42 + Math.sin(clock * .8 + i) * .18, BACK + 1.4 + i * 1.05);
          b.updateMatrix(); R.prisms.setMatrixAt(i, b.matrix);
        }
        R.prisms.instanceMatrix.needsUpdate = true;
      }
      R.z = walkers[0].z;
      b.scale.set(.74, .95, .74);
      for (let i = 0; i < 2; i++) {
        const w = walkers[i], x = w.x, z = w.z;
        b.position.set(x * .5 + (i ? 3.4 : -3.4), 8.4, z - 2.4);
        b.lookAt(V1.set(x, .5, z)); b.rotateX(-Math.PI / 2);
        b.updateMatrix(); lights.setMatrixAt(i + 8, b.matrix);
        R.pools[i].set(x, z, w.light ?? x, w.light === undefined ? 0 : w.lit ? 1 : .4);
      }
      b.scale.setScalar(1); lights.instanceMatrix.needsUpdate = true;
    }
    if (draw?.u) { draw.u.uFlash.value = info.flash ? info.flash * .10 : 0; draw.u.uFade.value = info.fade ?? 0; }
  }
  // Hand each prop its station number so it can answer when someone comes close.
  let d = 0, r = 0; for (const s of STATIONS) { if (s.type === "display") atelier.live.displays[d++].userData.id = s.id; if (s.type === "rack") atelier.live.racks[r++].userData.id = s.id; }
  return { root, look, set, update, draw, sparkles, sign: atelier.live.sign, dispose() { sun.shadow.dispose(); } };
}
