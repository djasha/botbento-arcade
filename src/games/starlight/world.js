// Three venues, each with a backstage atelier at the origin and a catwalk set RUNWAY_Z
// behind it. One fixed set of lights serves both, so a scene change never recompiles shaders.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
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
  build(root, cast = true) { for (const [m, gs] of this.piles) { const mesh = new T.Mesh(metres(mergeGeometries(gs), m.userData.metres ?? 1), m); mesh.castShadow = cast && !m.transparent && !m.userData.glow; mesh.receiveShadow = !m.userData.glow; root.add(mesh); gs.forEach((g) => g.dispose()); } this.piles.clear(); return root; }
}
function archShape(w, h, t, base = 0) { const s = new T.Shape(), r = w / 2, R = r + t; s.moveTo(-R, base); s.lineTo(-R, h); s.absarc(0, h, R, Math.PI, 0, true); s.lineTo(R, base); s.lineTo(r, base); s.lineTo(r, h); s.absarc(0, h, r, 0, Math.PI, false); s.lineTo(-r, base); return s; }
const arch = (w, h, t, d, seg = 24) => new T.ExtrudeGeometry(archShape(w, h, t), { depth: d, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: seg }).translate(0, 0, -d / 2);
/** A wall with an arched doorway. */
function doorway(w, h, open, rise, d, round = false) { const s = new T.Shape(), o = new T.Path(), r = open / 2; s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); if (round) s.absarc(0, h, w / 2, Math.PI, 0, true); s.lineTo(w / 2, h); s.lineTo(w / 2, 0); s.closePath(); o.moveTo(-r, .001); o.lineTo(-r, rise); o.absarc(0, rise, r, Math.PI, 0, true); o.lineTo(r, .001); o.closePath(); s.holes.push(o); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -d); }
function drape(w, h, folds, depth = .13, gather = 0) {
  const g = new T.PlaneGeometry(w, h, folds * 10, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w + .5, y = p.getY(i) / h + .5, pull = gather * Math.sin(clamp(y, 0, 1) * Math.PI) ** .7; p.setX(i, (x * (1 - pull) - .5) * w); p.setZ(i, Math.sin(x * folds * TAU) * depth * (.6 + .5 * (1 - y)) + Math.sin(x * folds * 2.3 * TAU + 1) * depth * .25); }
  g.computeVertexNormals(); return g;
}
const bulbs = (list, r = .045) => mergeGeometries(list.map(([x, y, z]) => place(new T.SphereGeometry(r, 10, 8), x, y, z)));

// Average colour of each scan. Dividing by it makes a surface average out to the tint asked for.
const MEAN = { marble: [177, 157, 123], parquet: [147, 112, 77], plaster: [143, 136, 122], terrazzo: [137, 109, 87], velvet: [173, 46, 73] };
function materials(assets, high, look) {
  const tex = assets?.textures, all = [];
  const keep = (m) => { all.push(m); return m; };
  const surf = (name, color, scale = 1, over = {}) => {
    const M = high && (over.clearcoat || over.sheen) ? T.MeshPhysicalMaterial : T.MeshStandardMaterial, { clearcoat, sheen, sheenColor, sheenRoughness, ...rest } = over;
    const m = keep(new M({ color, roughness: .6, ...rest, ...(M === T.MeshPhysicalMaterial ? { clearcoat: clearcoat ?? 0, clearcoatRoughness: .08, sheen: sheen ?? 0, sheenRoughness: sheenRoughness ?? .4, sheenColor: new T.Color(sheenColor ?? "#fff") } : {}) })); m.userData.metres = scale;
    if (tex) { const c = new T.Color(`rgb(${MEAN[name].join()})`); m.color.setRGB(m.color.r / c.r, m.color.g / c.g, m.color.b / Math.max(c.b, .05), T.LinearSRGBColorSpace); m.map = copyTexture(tex[name + "_diff"]); m.normalMap = copyTexture(tex[name + "_nor"]); if (over.roughness === undefined) { m.roughnessMap = copyTexture(tex[name + "_rough"]); m.roughness = 1; } }
    return m;
  };
  const glow = (color, power = 1) => { const m = keep(new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) })); m.userData.glow = true; return m; };
  return {
    all, surf, glow,
    marble: surf("marble", "#fbf3ea", 2, { roughness: .13 }), gold: keep(new T.MeshStandardMaterial({ color: "#e3b25c", metalness: 1, roughness: .24 })), dark: keep(new T.MeshStandardMaterial({ color: "#1d1626", roughness: .5, metalness: .3 })),
    velvet: surf("velvet", look.drape, .8, { sheen: 1, sheenColor: look.drape, sheenRoughness: .35, side: T.DoubleSide, roughness: .85 }), wall: surf(look.wall[0], look.wall[1], 2.5), floor: surf(look.floor[0], look.floor[1], look.floor[2], { roughness: look.floor[3] * .8 }),
    bulb: glow("#fff0cf", 2.6), neon: glow(look.neon, 2.1), pink: glow(look.accent, 2),
    glass: keep(new T.MeshPhysicalMaterial({ color: "#e8f6ff", roughness: .04, transparent: true, opacity: .16, metalness: .1, depthWrite: false })), white: keep(new T.MeshStandardMaterial({ color: "#fffaf2", roughness: .7 })),
  };
}

function prop(assets, name, height, fallback) {
  const g = new T.Group(), p = assets?.props?.[name];
  if (!p) { if (fallback) g.add(fallback()); return g; }
  const size = p.box.getSize(new T.Vector3()), c = p.box.getCenter(new T.Vector3()), s = height / size.y;
  for (const q of p.parts) { const m = new T.Mesh(q.geometry.clone(), own(q.material)); m.applyMatrix4(q.matrix); m.castShadow = m.receiveShadow = true; g.add(m); }
  for (const m of g.children) m.position.sub(new T.Vector3(c.x, p.box.min.y, c.z)); g.scale.setScalar(s); const out = new T.Group(); out.add(g); return out;
}
// The shell frees a scene's textures on rebuild, so props wear copies of the cached ones.
function own(m) { const c = m.clone(); for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) if (m[k]) c[k] = m[k].clone(); return c; }

function beam(color, length, radius, power = 1) {
  const g = new T.CylinderGeometry(.06, radius, length, 28, 1, true).translate(0, -length / 2, 0);
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uColor: { value: new T.Color(color) }, uPower: { value: power }, uTime: { value: 0 } },
    vertexShader: "varying vec2 vUv; varying vec3 vN, vV, vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec4 q=viewMatrix*w; vV=-normalize(q.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*q; }",
    fragmentShader: NOISE + "varying vec2 vUv; varying vec3 vN, vV, vW; uniform vec3 uColor; uniform float uPower, uTime; void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),2.2); float d=pow(clamp(vUv.y,0.,1.),1.6)*smoothstep(0.,.16,vUv.y); float n=.65+.5*noise(vW.xy*.9+vec2(uTime*.12,-uTime*.07)+vW.z); gl_FragColor=vec4(uColor*e*d*n*uPower*1.8,1.); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.userData.noMirror = true; return mesh;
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
  const m = new T.MeshStandardMaterial({ color: "#ffffff", roughness: .75 }), u = m.userData.u = { uTime: { value: 0 }, uCheer: { value: .3 }, uRim: { value: new T.Color(look.neon) }, uDim: { value: look.guests } }, group = new T.Group();
  m.onBeforeCompile = (q) => {
    Object.assign(q.uniforms, u);
    q.vertexShader = q.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 raise; attribute float kind; attribute vec2 seat; flat varying float vKind; varying float vSeat; uniform float uTime, uCheer;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vKind=kind; vSeat=seat.x; float w=uTime*(2.4+seat.x*1.6)+seat.x*40., on=smoothstep(-.15,.25,uCheer*1.1-seat.y+.22*sin(uTime*.7+seat.x*30.));
        transformed+=raise*clamp(on*(.86+.14*sin(w*1.7)),0.,1.); transformed.y+=abs(sin(w))*.07*uCheer*smoothstep(.0,.9,position.y); transformed.x+=sin(w*.5)*.03*position.y;`);
    q.fragmentShader = q.fragmentShader.replace("#include <common>", "#include <common>\nflat varying float vKind; varying float vSeat; uniform vec3 uRim; uniform float uDim;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 wear=mix(vec3(.10,.08,.13),.5+.5*cos(6.283*(vSeat*1.7+vec3(0.,.33,.6))),.42), skin=mix(vec3(.80,.53,.40),vec3(.22,.12,.08),fract(vSeat*5.3)), hair=mix(vec3(.05,.03,.03),vec3(.42,.27,.13),pow(fract(vSeat*9.1),3.));
        diffuseColor.rgb=(vKind<.2?skin:vKind<.45?hair:wear)*uDim;`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.5); totalEmissiveRadiance+=uRim*rim*.22;");
  };
  for (let v = 0; v < 3; v++) {
    const mine = spots.map((s, i) => [s, i]).filter(([, i]) => i % 3 === v), g = guest(assets, v), mesh = new T.InstancedMesh(g, m, mine.length), d = new T.Object3D(), seat = new Float32Array(mine.length * 2);
    mine.forEach(([[x, y, z, ry], i], k) => { d.position.set(x, y, z); d.rotation.y = ry; d.scale.setScalar(.77 + (i * 37 % 10) * .008); d.updateMatrix(); mesh.setMatrixAt(k, d.matrix); seat[k * 2] = (i * .61803) % 1; seat[k * 2 + 1] = (i * .41421 + .13) % 1; });
    g.setAttribute("seat", new T.InstancedBufferAttribute(seat, 2)); mesh.frustumCulled = false; mesh.userData.noMirror = true; group.add(mesh);
  }
  group.userData.u = u; return group;
}
const QUAD = () => { const g = new T.InstancedBufferGeometry(), p = new T.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute("position", p.attributes.position); g.setAttribute("uv", p.attributes.uv); return g; };
/** Popping camera flashes in the stands. */
function flashes(spots, count) {
  const g = QUAD(), at = new Float32Array(count * 4); for (let i = 0; i < count; i++) { const s = spots[(i * 7) % spots.length]; at.set([s[0] + ((i * .37) % 1 - .5) * .4, s[1] + 1.35, s[2] + ((i * .73) % 1 - .5) * .4, (i * .61803) % 1], i * 4); }
  g.setAttribute("at", new T.InstancedBufferAttribute(at, 4)); g.instanceCount = count;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 }, uRate: { value: .3 } },
    vertexShader: "attribute vec4 at; varying vec2 vUv; varying float vA; uniform float uTime, uRate; float h(float n){ return fract(sin(n)*43758.5453); } void main(){ vUv=uv*2.-1.; float t=uTime*(1.6+at.w)+at.w*20., k=floor(t), f=fract(t); vA=step(h(k*7.1+at.w*91.),uRate)*exp(-f*11.); vec4 p=viewMatrix*modelMatrix*vec4(at.xyz,1.); p.xy+=position.xy*(.25+1.5*vA); p.z+=.2; gl_Position=projectionMatrix*p; }",
    fragmentShader: "varying vec2 vUv; varying float vA; void main(){ float r=length(vUv); float s=exp(-r*r*16.)+.35*exp(-abs(vUv.x)*26.-abs(vUv.y)*3.)+.35*exp(-abs(vUv.y)*26.-abs(vUv.x)*3.); gl_FragColor=vec4(vec3(.92,.96,1.)*s*vA*3.2,1.); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.noMirror = true; return mesh;
}
/** Drifting motes or falling confetti in a box that never runs out. */
function confetti(count, size, area, colors, fall) {
  const g = QUAD(), a = new Float32Array(count * 4), c = new Float32Array(count * 3), col = new T.Color();
  for (let i = 0; i < count; i++) { a.set([(i * .61803) % 1, (i * .75487) % 1, (i * .56984) % 1, (i * .31783) % 1], i * 4); col.set(colors[i % colors.length]).toArray(c, i * 3); }
  g.setAttribute("seed", new T.InstancedBufferAttribute(a, 4)); g.setAttribute("tint", new T.InstancedBufferAttribute(c, 3)); g.instanceCount = count;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: { value: 0 }, uAmount: { value: 1 }, uArea: { value: new T.Vector3(...area) }, uSize: { value: size }, uFall: { value: fall } },
    vertexShader: "attribute vec4 seed; attribute vec3 tint; varying vec3 vC; varying vec2 vUv; varying float vG; uniform float uTime, uAmount, uSize, uFall; uniform vec3 uArea; void main(){ vUv=uv*2.-1.; float t=uTime*(uFall*(.6+seed.w*.8)); vec3 p=vec3((seed.x-.5)*uArea.x,(1.-fract(seed.y+t/uArea.y))*uArea.y,(seed.z-.5)*uArea.z); p.x+=sin(uTime*.8+seed.w*40.)*.35; p.z+=cos(uTime*.6+seed.x*40.)*.25; float a=uTime*(2.+seed.w*4.)+seed.x*40.; vec2 q=position.xy*vec2(1.,.62)*uSize*(.6+seed.w)*step(seed.w,uAmount); q.y*=mix(1.,cos(a),step(.2,uFall)); vG=.55+.45*sin(a*1.3); vC=tint; vec4 v=viewMatrix*modelMatrix*vec4(p,1.); v.xy+=mat2(cos(a*.3),sin(a*.3),-sin(a*.3),cos(a*.3))*q; gl_Position=projectionMatrix*v; }",
    fragmentShader: "varying vec3 vC; varying vec2 vUv; varying float vG; uniform float uFall; void main(){ float r=length(vUv), soft=exp(-r*r*5.); float a=uFall>.2?.95:soft*vG; if(a<.02) discard; gl_FragColor=vec4(vC*(uFall>.2?.55+vG*1.5:1.9),a); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.userData.noMirror = true; return mesh;
}
/** Sparkle bursts. The CPU only writes a particle once, when it is born. */
export class Sparkles {
  constructor(count) {
    const g = QUAD(); this.n = count; this.i = 0; this.a = new T.InstancedBufferAttribute(new Float32Array(count * 4).fill(-99), 4); this.v = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4); this.c = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3); this.seed = 7;
    g.setAttribute("born", this.a); g.setAttribute("vel", this.v); g.setAttribute("tint", this.c); g.instanceCount = count;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 } },
      vertexShader: "attribute vec4 born, vel; attribute vec3 tint; varying vec2 vUv; varying vec3 vC; uniform float uTime; void main(){ vUv=uv*2.-1.; float t=uTime-born.w, k=t/vel.w; float on=step(0.,t)*step(k,1.); vec3 p=born.xyz+vel.xyz*(1.-exp(-t*2.6))/2.6+vec3(0.,-1.1*t*t,0.); vec4 q=viewMatrix*modelMatrix*vec4(p,1.); float tw=.5+.5*sin(t*24.+born.x*30.); q.xy+=position.xy*.17*on*(1.-k)*(.45+tw); vC=tint*(1.+tw)*(1.-k*k); gl_Position=projectionMatrix*q; }",
      fragmentShader: "varying vec2 vUv; varying vec3 vC; void main(){ float r=length(vUv); float s=exp(-r*r*9.)+.5*exp(-abs(vUv.x)*20.-abs(vUv.y)*3.2)+.5*exp(-abs(vUv.y)*20.-abs(vUv.x)*3.2); gl_FragColor=vec4(vC*s,1.); }" });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.userData.noMirror = true; this.time = m.uniforms.uTime; this.color = new T.Color();
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  burst(p, color, n = 40, speed = 2.6, life = .95, flat = .5) {
    this.color.set(color);
    for (let k = 0; k < n; k++) { const i = this.i++ % this.n, a = this.rnd() * TAU, up = this.rnd() * 1.4 - flat, s = speed * (.35 + this.rnd()); this.a.setXYZW(i, p.x + (this.rnd() - .5) * .25, p.y + (this.rnd() - .5) * .3, p.z + (this.rnd() - .5) * .25, this.time.value); this.v.setXYZW(i, Math.cos(a) * s, up * s, Math.sin(a) * s, life * (.6 + this.rnd() * .7)); const w = this.rnd() * .6; this.c.setXYZ(i, mix(this.color.r, 1, w), mix(this.color.g, 1, w), mix(this.color.b, 1, w)); }
    this.a.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
}

/** Real mirror image of the show in the polished deck, at reduced size. */
class Deck {
  constructor(renderer, material, high) {
    this.on = !!(high && renderer?.getContext); this.camera = new T.PerspectiveCamera(); this.matrix = new T.Matrix4(); this.y = 0;
    this.target = this.on ? new T.WebGLRenderTarget(640, 360, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }) : null;
    if (!this.on) return;
    const u = { tMirror: { value: this.target.texture }, uMirror: { value: this.matrix }, uStrength: { value: 1 } }; this.u = u;
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec4 vMirror; varying float vUp; uniform mat4 uMirror;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvMirror=uMirror*modelMatrix*vec4(position,1.); vUp=normal.y;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vMirror; varying float vUp; uniform sampler2D tMirror; uniform float uStrength;")
        .replace("#include <opaque_fragment>", `if(vUp>.9){ vec2 q=vMirror.xy/vMirror.w+(normal.xz-normalize(vNormal).xz)*.05; float f=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.);
          vec3 r=(textureLod(tMirror,q,.6).rgb*.45+textureLod(tMirror,q,2.).rgb*.35+textureLod(tMirror,q,3.4).rgb*.2); outgoingLight=mix(outgoingLight,min(r,vec3(8.)),clamp((.24+.62*f)*uStrength,0.,.9)); }
          #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => "starlightdeck";
  }
  render(renderer, scene, camera, hide) {
    if (!this.on) return;
    const c = this.camera, y = this.y, p = camera.getWorldPosition(V1), d = camera.getWorldDirection(V2); c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = camera.far; c.updateProjectionMatrix();
    c.up.set(0, -1, 0); c.position.set(p.x, 2 * y - p.y, p.z); c.lookAt(p.x + d.x, 2 * y - p.y - d.y, p.z + d.z); c.updateMatrixWorld();
    this.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Tilt the near plane onto the deck, so the plinth and floor below it cannot block the view.
    const e = c.projectionMatrix.elements; P4.set(0, 1, 0, -(y + .004)).applyMatrix4(M4.copy(c.matrixWorldInverse).invert().transpose()); Q4.set((Math.sign(P4.x) + e[8]) / e[0], (Math.sign(P4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); P4.multiplyScalar(2 / P4.dot(Q4)); e[2] = P4.x; e[6] = P4.y; e[10] = P4.z + 1; e[14] = P4.w;
    const tone = renderer.toneMapping, shadow = renderer.shadowMap.autoUpdate, was = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    renderer.toneMapping = T.NoToneMapping; renderer.shadowMap.autoUpdate = false; const before = renderer.getRenderTarget(); renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(before);
    renderer.toneMapping = tone; renderer.shadowMap.autoUpdate = shadow; hide.forEach((o, i) => { o.visible = was[i]; });
  }
  dispose() { this.target?.dispose(); }
}
const V1 = new T.Vector3(), V2 = new T.Vector3(), P4 = new T.Vector4(), Q4 = new T.Vector4(), M4 = new T.Matrix4();

function skyDome(top, mid, low, sun) {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) }, s: { value: sun }, uTime: { value: 0 } },
    vertexShader: "varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
    fragmentShader: NOISE + "varying vec3 d; uniform vec3 a,b,c,s; uniform float uTime; void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec3 k=mix(c,b,smoothstep(0.,.16,h)); k=mix(k,a,smoothstep(.12,.7,h)); float g=max(dot(n,normalize(s)),0.); k+=vec3(1.,.50,.20)*pow(g,14.)*.42+vec3(1.,.78,.48)*pow(g,1600.)*3.; vec2 q=n.xz/(h+.12); float cl=0.,w=.5; for(int i=0;i<5;i++){ cl+=noise(q*1.5+uTime*.008)*w; q=q*2.1+3.; w*=.5; } cl=smoothstep(.48,.86,cl)*smoothstep(.01,.12,h); k=mix(k,mix(vec3(.95,.45,.42),vec3(1.,.74,.52),g),cl*.75); gl_FragColor=vec4(k,1.); }" });
  const mesh = new T.Mesh(new T.SphereGeometry(400, 40, 24), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return mesh;
}
function sea(sun) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, s: { value: sun } }, vertexShader: "varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: NOISE + "varying vec3 w; uniform float uTime; uniform vec3 s; void main(){ vec3 v=normalize(cameraPosition-w); float dist=length(cameraPosition-w); vec2 p=w.xz; vec2 g=vec2(0.); float a=1.; for(int i=0;i<4;i++){ p=mat2(.8,.6,-.6,.8)*p; float f=.5*pow(2.,float(i)); g+=(vec2(noise(p*f+uTime*.7+vec2(.1,0.)),noise(p*f+uTime*.7+vec2(0.,.1)))-noise(p*f+uTime*.7))*a*2.2; a*=.7; } g/=1.+dist*.012; vec3 n=normalize(vec3(-g.x,1.,-g.y)); float fr=pow(1.-max(dot(n,v),0.),4.); vec3 r=reflect(-v,n); vec3 sky=mix(vec3(.95,.42,.25),vec3(.16,.15,.42),smoothstep(0.,.6,r.y)); vec3 c=mix(vec3(.015,.10,.18),sky,.12+.8*fr); float gl=pow(max(dot(r,normalize(s)),0.),180.); c+=vec3(1.,.66,.36)*gl*2.2; c=mix(c,vec3(.92,.40,.24),smoothstep(120.,420.,dist)*.7); gl_FragColor=vec4(c,1.); }" });
  const mesh = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), m); mesh.position.y = -9; return mesh;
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
      const pool = liquid(.70); pool.position.set(s.x, .51, s.z); const cup = liquid(.33); cup.position.set(s.x, .985, s.z); const fall = new T.Mesh(turned([[.36, 1.0], [.41, .8], [.44, .52]], 40), waterfall()); fall.position.set(s.x, 0, s.z); root.add(pool, cup, fall); live.dye = [pool.material, cup.material, fall.material];
      DYES.forEach((d, i) => { const a = i / 6 * TAU + .3, v = new T.Mesh(turned([[.045, 0], [.055, .02], [.05, .13], [.02, .17], [.024, .20]], 14), new T.MeshPhysicalMaterial({ color: d.hex, roughness: .08, clearcoat: 1, emissive: d.hex, emissiveIntensity: .55 })); v.position.set(s.x + Math.cos(a) * .76, .55, s.z + Math.sin(a) * .76); root.add(v); });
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
  kit.build(root); return { root, live };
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
  const g = assets?.figure ? assets.figure[kind].clone() : mergeGeometries(garment(kind).map(([, q]) => q.index ? q.toNonIndexed() : q)), m = couture(kind, assets?.figure ? assets : null, high); tint(m, kind, { q: 0, d: -1 });
  const mesh = new T.Mesh(g, m), out = new T.Group(); g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()), k = size / Math.max(s.x * (centre ? 1 : 0), s.y, s.z * (centre ? 1 : 0)); mesh.castShadow = !m.transparent; mesh.position.set(-c.x * k, (centre ? -c.y : -b.min.y) * k, -c.z * k); mesh.scale.setScalar(k); if (m.transparent) mesh.renderOrder = 3; out.add(mesh); out.userData.material = m; return out;
}

// ---- the show -----------------------------------------------------------------------
function buildRunway(venue, look, M, assets, high, renderer) {
  const root = new T.Group(), kit = new Kit(), live = { beams: [], turn: [], chandeliers: [] }; root.position.z = RUNWAY_Z; const L = FRONT - BACK, mid = (FRONT + BACK) / 2;
  const deckMat = venue === "shibuya-prism" ? new T.MeshStandardMaterial({ color: "#241a4a", roughness: .08, metalness: .35 }) : M.surf("marble", venue === "riviera-terrace" ? "#ffeedd" : "#f7ece4", 2.4, { roughness: .08 }); const deck = new Deck(renderer, deckMat, high); deck.y = DECK;
  const top = new T.Mesh(metres(box(HALF * 2, .12, L, 0, DECK - .06, mid), 2.4), deckMat); top.receiveShadow = true; root.add(top); live.top = top; kit.add(M.dark, box(HALF * 2 - .1, DECK - .1, L - .1, 0, (DECK - .1) / 2, mid));
  for (const k of [-1, 1]) { kit.add(M.gold, box(.05, .05, L, k * (HALF + .01), DECK - .02, mid)); kit.add(k > 0 || venue !== "shibuya-prism" ? M.neon : M.pink, box(.035, .05, L, k * (HALF + .03), DECK - .14, mid)); } kit.add(M.neon, box(HALF * 2, .05, .035, 0, DECK - .14, FRONT + .03)); kit.add(M.gold, box(HALF * 2 + .1, .05, .05, 0, DECK - .02, FRONT + .01));
  kit.add(M.floor, box(34, .2, 34, 0, -.1, mid));
  if (venue === "shibuya-prism") for (let i = 0; i < 12; i++) kit.add(i % 2 ? M.neon : M.pink, box(HALF * 2 - .5, .008, .018, 0, DECK + .003, BACK + 1 + i * 1.15));
  // Stands.
  const spots = [], rows = high ? 3 : 2, per = 13; for (const k of [-1, 1]) for (let r = 0; r < rows; r++) { const x = k * (3.15 + r * .95); kit.add(M.dark, box(.9, .16 + r * .26, L - .6, x, (.16 + r * .26) / 2, mid + .3)); for (let i = 0; i < per; i++) spots.push([x + ((i * 7 + r * 3) % 5 - 2) * .05, .14 + r * .26, BACK + 1.6 + i * (L - 1.6) / per + (r % 2) * .4, k * -Math.PI / 2 + ((i * 13 + r) % 7 - 3) * .06]); }
  for (let i = 0; i < 10; i++) { const k = i % 2 ? 1 : -1, x = 2.7 + (i >> 1) * .78; spots.push([k * x, 0, FRONT + 1.5 + (i >> 1) % 2 * .8, Math.PI + k * .35]); }
  const guests = crowd(assets, look, spots); root.add(guests); live.guests = guests.userData.u; const pops = flashes(spots, high ? 90 : 40); root.add(pops); live.pops = pops.material.uniforms;
  // Velvet stanchions along the front row.
  for (const k of [-1, 1]) for (let i = 0; i < 7; i++) { const z = BACK + 2 + i * 1.95; kit.add(M.gold, rod(.022, .8, k * 2.45, .4, z, 10), place(new T.SphereGeometry(.045, 12, 8), k * 2.45, .83, z), place(turned([[.12, 0], [.12, .03], [.03, .07]], 18), k * 2.45, 0, z)); if (i < 6) { const c = new T.QuadraticBezierCurve3(new T.Vector3(k * 2.45, .74, z), new T.Vector3(k * 2.45, .42, z + .97), new T.Vector3(k * 2.45, .74, z + 1.95)); kit.add(M.velvet, new T.TubeGeometry(c, 12, .028, 7)); } }
  // Portal and curtains.
  const pz = BACK - .2; live.curtains = []; for (const k of [-1, 1]) { const g = drape(3.4, 6.3, 9, .16); g.translate(k * 1.7, 3.15, 0); const c = new T.Mesh(g, M.velvet); c.position.set(0, 0, pz - .75); c.castShadow = true; root.add(c); live.curtains.push([c, k]); }
  const pel = new T.Mesh(drape(6.6, 1.3, 14, .12), M.velvet); pel.position.set(0, venue === "riviera-terrace" ? 5.2 : 5.6, pz - .55); root.add(pel);
  const cam = prop(assets, "filmcam", 1.5); cam.position.set(2.85, 0, BACK + .3); cam.rotation.y = -.25; root.add(cam);
  if (venue === "grand-atelier") {
    const W = 7.4, sky = M.glow("#ffe6c4", 1.5); for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = BACK + 1 + i * 3; kit.add(M.wall, place(arch(2.05, 3.1, .46, .5), k * W, 0, z, Math.PI / 2)); kit.add(sky, place(new T.ShapeGeometry(archShape(.01, 3.1, 1.02), 20), k * (W + .3), 0, z, k * -Math.PI / 2)); kit.add(M.marble, place(turned([[.24, 0], [.24, .2], [.17, .28], [.15, 3.0], [.22, 3.15], [.25, 3.3]], 22), k * (W - .42), 0, z + 1.5)); kit.add(M.gold, box(.5, .08, .5, k * (W - .42), 3.34, z + 1.5)); }
    for (const k of [-1, 1]) kit.add(M.wall, box(.7, .8, 20, k * W, 5.0, mid)), kit.add(M.gold, box(.86, .09, 20, k * (W - .02), 4.62, mid)); kit.add(M.wall, doorway(15.2, 5.2, 6.3, 3.0, .4, true).translate(0, 0, pz)); kit.add(M.velvet, place(drape(8, 7, 20, .1), 0, 3.5, pz - 1.6)); kit.add(M.wall, place(arch(6.3, 3.0, .5, .5), 0, 0, pz)); kit.add(M.gold, place(arch(6.2, 3.0, .07, .62), 0, 0, pz));
    for (let i = 0; i < 7; i++) kit.add(M.gold, place(new T.TorusGeometry(W, .07, 6, 40, Math.PI), 0, 5.2, BACK + i * 2.7)); const vault = new T.Mesh(new T.CylinderGeometry(W + .1, W + .1, 20, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(0, 5.2, mid), M.glow("#f7c9a8", .30)); vault.material.side = T.DoubleSide; root.add(vault);
    for (let i = 0; i < 3; i++) { const c = prop(assets, "chandelier", 2.0, () => chandelier(M)); c.position.set(0, 5.6, BACK + 3 + i * 4.6); root.add(c); live.chandeliers.push(c); } for (const k of [-1, 1]) { const b = prop(assets, "bust", .8); b.position.set(k * 3.9, 1.1, BACK + .5); root.add(b); kit.add(M.marble, box(.6, 1.1, .6, k * 3.9, .55, BACK + .5)); }
  } else if (venue === "shibuya-prism") {
    const rib = (s, z, m) => { const pts = [[-6.2, 0], [-7.2, 3.4], [-3.4, 7], [3.4, 7], [7.2, 3.4], [6.2, 0]].map(([x, y]) => new T.Vector3(x * s, y * s, z)); for (let i = 0; i < 5; i++) { const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), g = new T.CylinderGeometry(.045, .045, d.length(), 8); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); const c = a.clone().add(b).multiplyScalar(.5); kit.add(m, g.translate(c.x, c.y, c.z)); const h = new T.CylinderGeometry(.15, .15, a.distanceTo(b), 6); h.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d)); kit.add(M.dark, h.translate(c.x * 1.03, c.y * 1.03, c.z - .1)); } };
    for (let i = 0; i < 8; i++) rib(1, BACK + i * 2.25, i % 2 ? M.neon : M.pink); const main = screen(9, 5, look.accent, look.neon); main.position.set(0, 3, pz - .8); root.add(main); live.turn.push({ screen: main }); for (const k of [-1, 1]) for (let i = 0; i < 2; i++) { const s = screen(4.6, 2.2, look.accent, look.neon); s.position.set(k * 7, 3.6, BACK + 4.5 + i * 6); s.rotation.y = k * -Math.PI / 2; root.add(s); live.turn.push({ screen: s }); }
    const prism = new T.MeshPhysicalMaterial({ color: "#e9dcff", roughness: .04, metalness: .15, iridescence: 1, iridescenceIOR: 1.7, clearcoat: 1, flatShading: true, emissive: "#7a4dff", emissiveIntensity: .35 }); for (let i = 0; i < 14; i++) { const k = i % 2 ? 1 : -1, p = new T.Mesh(new T.OctahedronGeometry(.26 + (i * 5 % 4) * .09).scale(1, 1.7, 1), prism); p.position.set(k * (3.2 + (i * 3 % 5) * .55), 3.7 + (i * 7 % 5) * .42, BACK + 1.4 + i * 1.05); root.add(p); live.turn.push({ spin: p, y: p.position.y, k: i }); } kit.add(M.dark, box(20, 9, .4, 0, 4.5, pz - 1.2));
  } else {
    for (const k of [-1, 1]) for (let i = 0; i < 26; i++) kit.add(M.white, place(turned([[.07, 0], [.10, .06], [.05, .18], [.09, .42], [.04, .6], [.08, .7]], 10), k * 7.2, .12, BACK - .5 + i * .62)); for (const k of [-1, 1]) kit.add(M.marble, box(.36, .12, 17, k * 7.2, .88, mid), box(.36, .12, 17, k * 7.2, .06, mid)); kit.add(M.wall, place(arch(6.3, 2.6, .55, .7), 0, 0, pz), doorway(8.4, 6.9, 6.3, 2.6, .4).translate(0, 0, pz)); kit.add(M.marble, box(8.9, .22, .9, 0, 6.95, pz - .2)); kit.add(M.marble, place(arch(6.2, 2.6, .1, .82), 0, 0, pz)); for (const k of [-1, 1]) kit.add(M.wall, place(arch(1.9, 2.5, .4, .6), k * 5.3, 0, pz)), kit.add(M.marble, box(.5, .14, .8, k * 6.7, 2.6, pz));
    const petal = M.surf("velvet", "#f0408c", .5, { roughness: .8 }); const blooms = []; for (let i = 0; i < (high ? 260 : 110); i++) { const a = i / (high ? 260 : 110) * Math.PI, r = 3.55 + (i * 7 % 10) * .045, side = i % 3; const x = side ? Math.cos(a) * r : (i % 2 ? 1 : -1) * (3.5 + (i % 5) * .08), y = side ? 2.65 + Math.sin(a) * r : .3 + (i * 11 % 23) * .11; blooms.push(place(new T.IcosahedronGeometry(.09 + (i * 3 % 4) * .025, 0), x, y, pz + .4 + (i * 5 % 7) * .05, i)); } kit.add(petal, ...blooms);
    const strings = []; for (let s = 0; s < 8; s++) for (let i = 0; i <= 20; i++) { const t = i / 20, z = BACK + s * 2.2; strings.push([mix(-7.2, 7.2, t), 6.1 - Math.sin(t * Math.PI) * .8 + Math.sin(s) * .1, z]); } kit.add(M.bulb, bulbs(strings, .055)); for (const k of [-1, 1]) for (let s = 0; s < 8; s += 1) kit.add(M.white, rod(.05, 6.2, k * 7.2, 3.1, BACK + s * 2.2, 8)); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { const o = prop(assets, i % 2 ? "planter" : "olive", i % 2 ? .6 : 2.3); o.position.set(k * 6.5, 0, BACK + 2.4 + i * 5.2); root.add(o); }
    for (let i = 0; i < 4; i++) { const b = new T.Group(), hull = new T.Mesh(new T.CylinderGeometry(.9, .5, 6, 8, 1).scale(1, 1, .5).rotateZ(Math.PI / 2), M.white), s = new T.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(2.2, 3, 0, 8); s.closePath(); const sail = new T.Mesh(new T.ShapeGeometry(s), new T.MeshBasicMaterial({ color: "#ffe2c4", side: T.DoubleSide, fog: true })); sail.position.y = .8; b.add(hull, sail); b.position.set(-90 + i * 55, -8.4, -60 - (i * 37 % 40)); b.scale.setScalar(1.3); root.add(b); live.turn.push({ boat: b, k: i }); }
  }
  // Moving beams with real light behind two of them.
  for (let i = 0; i < 8; i++) { const k = i % 2 ? 1 : -1, b = beam(i % 4 < 2 ? look.beam : look.accent, 9.5, 1.15, venue === "riviera-terrace" ? .16 : venue === "shibuya-prism" ? .34 : .22); b.position.set(k * 4.4, 7.0, BACK + 1.2 + (i >> 1) * 3.9); root.add(b); live.beams.push(b); kit.add(M.dark, rod(.16, .4, k * 4.4, 7.1, BACK + 1.2 + (i >> 1) * 3.9, 12)); }
  live.follow = [0, 1].map(() => { const b = beam("#fff3dd", 9, .85, .30); root.add(b); return b; }); live.pools = [0, 1].map((i) => { const m = new T.Mesh(new T.RingGeometry(.50, .58, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(i ? "#8ae9ff" : "#ff9ecb").multiplyScalar(1.6), transparent: true, opacity: .8, depthWrite: false, blending: T.AdditiveBlending })); m.position.y = DECK + .012; m.renderOrder = 2; root.add(m); return m; });
  live.rain = confetti(high ? 420 : 160, .085, [9, 7.5, 15], ["#ffd77a", "#ff8fc0", "#fff4da", look.neon, look.accent], .95); live.rain.position.z = mid; root.add(live.rain); live.motes = confetti(high ? 170 : 70, .06, [11, 6, 16], ["#ffe6b0", "#fff6e2", look.neon], .10); live.motes.position.z = mid; root.add(live.motes);
  kit.build(root); return { root, live, deck };
}

const Grade = { uniforms: { tDiffuse: { value: null }, uFlash: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 }, uWarm: { value: new T.Vector3(1, 1, 1) } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: "uniform sampler2D tDiffuse; uniform float uFlash,uFade,uTime; uniform vec3 uWarm; varying vec2 vUv; void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; if(any(isnan(c))||any(isinf(c))) c=vec3(1.); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.13)*mix(vec3(1.),uWarm,smoothstep(0.,.8,l)); c=.18*pow(max(c,0.)/.18,vec3(1.07)); c+=vec3(1.,.97,.93)*uFlash; vec2 m=vUv-.5; c*=1.-smoothstep(.35,.95,length(m*vec2(.95,1.05)))*.42; float g=fract(sin(dot(gl_FragCoord.xy+mod(uTime,7.)*61.,vec2(12.9898,78.233)))*43758.5453)-.5; c*=1.+g*.022; gl_FragColor=vec4(c*(1.-uFade),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" };

export function createWorld({ scene, camera, renderer, venue, assets, high }) {
  const look = LOOKS[venue] ?? LOOKS["grand-atelier"], M = materials(assets, high, look), root = new T.Group(); scene.add(root);
  scene.background = new T.Color(look.sky); scene.fog = new T.Fog(...look.fog); if (assets) { scene.environment = assets.hdr[venue].clone(); scene.environment.needsUpdate = true; } scene.environmentIntensity = look.env;
  const atelier = buildAtelier(venue, look, M, assets, high), runway = buildRunway(venue, look, M, assets, high, renderer); root.add(atelier.root, runway.root);
  const time = []; let dome = null;
  if (venue === "riviera-terrace") { const s = new T.Vector3(-.55, .13, -.82); dome = skyDome("#2f3176", "#c65a76", "#ff9a4e", s); const w = sea(s); root.add(dome, w); time.push(dome.material.uniforms.uTime, w.material.uniforms.uTime); }
  const sparkles = new Sparkles(high ? 900 : 360); root.add(sparkles.mesh); time.push(sparkles.time);
  // Hand-written shaders draw straight to the screen on low, so they convert colour like the rest.
  root.traverse((o) => { const m = o.material; if (m?.isShaderMaterial) m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"); });
  // The same six lights play both sets.
  const hemi = new T.HemisphereLight(look.fill[0], look.fill[1], look.fill[2] * (assets ? 1 : 1.9)), sun = new T.DirectionalLight(look.sun[0], look.sun[1]), rim = new T.DirectionalLight(look.rim[0], look.rim[1]), spots = [0, 1].map((i) => new T.SpotLight(i ? "#e6f3ff" : "#ffeeda", 60, 16, .30, .7, 1.6)), wash = new T.PointLight(look.accent, 14, 14, 1.6);
  sun.castShadow = high; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025; sun.shadow.radius = 3; const sc = sun.shadow.camera; root.add(hemi, sun, sun.target, rim, rim.target, wash, ...spots, ...spots.map((s) => s.target));
  let draw = null; const hide = [];
  if (renderer?.getContext) {
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = look.exposure;
    runway.root.traverse((o) => { if (o.userData.noMirror) hide.push(o); }); hide.push(runway.live.top, sparkles.mesh);
    if (high) {
      const size = renderer.getSize(new T.Vector2()), ratio = renderer.getPixelRatio(), target = new T.WebGLRenderTarget(Math.max(1, size.x * ratio), Math.max(1, size.y * ratio), { type: T.HalfFloatType, samples: 4 }), composer = new EffectComposer(renderer, target); composer.setPixelRatio(ratio); composer.setSize(size.x, size.y);
      const bloom = new UnrealBloomPass(new T.Vector2(size.x, size.y), look.bloom, .62, 1.5), grade = new ShaderPass(Grade), pass = new RenderPass(scene, camera), hp = bloom.materialHighPassFilter;
      hp.fragmentShader = hp.fragmentShader.replace("vec4 texel = texture2D( tDiffuse, vUv );", "vec4 texel = texture2D( tDiffuse, vUv ); if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.); texel = clamp(texel, 0., 7.);"); for (const p of [pass, bloom, grade]) composer.addPass(p); bloom.setSize(size.x * ratio * .36, size.y * ratio * .36); grade.uniforms.uWarm.value.set(...(venue === "shibuya-prism" ? [1.02, .97, 1.06] : [1.05, 1, .95]));
      draw = () => { if (runway.root.visible) runway.deck.render(renderer, scene, camera, hide); composer.render(); }; draw.u = grade.uniforms;
      draw.resize = (w, h, dpr) => { composer.setPixelRatio(dpr); composer.setSize(w, h); bloom.setSize(w * dpr * .36, h * dpr * .36); }; draw.dispose = () => { for (const p of [bloom, grade]) p.dispose(); composer.dispose(); target.dispose(); };
    }
  }
  let onShow = null;
  function set(show) {
    if (show === onShow) return; onShow = show; atelier.root.visible = !show; runway.root.visible = show; const k = show ? look.show : { sun: 1, env: 1, fill: 1 };
    scene.environmentIntensity = show ? k.env : look.env; hemi.intensity = look.fill[2] * (assets ? 1 : 1.9) * k.fill; sun.intensity = look.sun[1] * k.sun; rim.intensity = look.rim[1] * (show ? 1 : 0); wash.intensity = show ? 14 : 4; const z = show ? RUNWAY_Z - 1 : 0, r = show ? 8.5 : 8; sun.target.position.set(0, 0, z); sun.position.set(look.sun[2][0] * 1.5, look.sun[2][1] * 1.5, z + look.sun[2][2] * 1.5); Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 34 }); sc.updateProjectionMatrix(); rim.target.position.set(0, 1, z); rim.position.set(5, 6, z - 9); wash.position.set(0, 3.2, show ? RUNWAY_Z + BACK + 2 : -3.4);
    for (const [i, s] of spots.entries()) { s.intensity = show ? 112 : 44; s.angle = show ? .20 : .34; if (!show) { s.position.set((i ? 1 : -1) * 2.55, 6.5, 3.2); s.target.position.set((i ? 1 : -1) * 2.55, 1.2, -.35); } }
  }
  const dyeTo = new T.Color("#ff9ad0");
  function update(t, dt, info) {
    for (const u of time) u.value = t; const A = atelier.live, R = runway.live;
    if (atelier.root.visible) {
      A.displays.forEach((p, i) => { p.rotation.y = t * .6 + i; p.position.y = 1.34 + Math.sin(t * 1.6 + i * 1.3) * .03; const on = info.focus?.includes(p.userData.id ?? -1); p.scale.setScalar(mix(p.scale.x, on ? 1.18 : 1, .15)); }); A.racks.forEach((p) => { const on = info.focus?.includes(p.userData.id ?? -1); p.rotation.y = mix(p.rotation.y, on ? Math.sin(t * 2) * .35 : 0, .1); });
      if (info.dye) dyeTo.set(info.dye); for (const m of A.dye) { m.uniforms.uTime.value = t; m.uniforms.uColor.value.lerp(dyeTo, .06); } if (A.sew) A.sew.position.y = .82 + (info.sewing ? Math.abs(Math.sin(t * 38)) * .012 : 0); for (const b of A.bulbs) b.material.color.set("#fff0cf").multiplyScalar(2 + .9 * Math.sin(t * 5)); for (const s of A.turn) s.screen.material.uniforms.uTime.value = t; A.rings.forEach((r, i) => r.scale.setScalar(1 + .015 * Math.sin(t * 3 + i)));
    }
    if (runway.root.visible) {
      const { hype = .3, flash = 0, open = 1, rain = 0, walkers = [], finale = 0 } = info; R.guests.uTime.value = t; R.guests.uCheer.value = clamp(.15 + hype * .85, 0, 1); R.pops.uTime.value = t; R.pops.uRate.value = clamp(.10 + hype * .42 + flash, 0, .95); R.rain.material.uniforms.uTime.value = t; R.rain.material.uniforms.uAmount.value = rain; R.motes.material.uniforms.uTime.value = t;
      for (const [c, k] of R.curtains) { c.scale.x = mix(1, .24, open); c.position.x = k * mix(0, 2.45, open); }
      R.beams.forEach((b, i) => { b.material.uniforms.uTime.value = t; const k = i % 2 ? 1 : -1; b.rotation.set(Math.sin(t * .55 + i * 1.4) * .32, 0, k * (-.42 + Math.sin(t * .7 + i * 2.1) * .30)); b.material.uniforms.uPower.value = (venue === "riviera-terrace" ? .15 : venue === "shibuya-prism" ? .34 : .20) * (1 + hype * .7 + finale); });
      for (const s of R.turn) if (s.screen) s.screen.material.uniforms.uTime.value = t; else if (s.spin) { s.spin.rotation.y = t * .5 + s.k; s.spin.position.y = s.y + Math.sin(t * .8 + s.k) * .18; } else s.boat.position.y = -8.4 + Math.sin(t * .6 + s.k) * .25;
      walkers.forEach((w, i) => { const s = spots[i], x = w.x, z = w.z, b = R.follow[i]; s.position.set(x + (i ? 3 : -3), 7.6, RUNWAY_Z + z + 5); s.target.position.set(x, 1.4, RUNWAY_Z + z); s.intensity = 112 * (1 + flash * .5); b.position.set(x * .5 + (i ? 3.4 : -3.4), 8.4, z - 2.4); b.lookAt(V1.set(x, .5, RUNWAY_Z + z)); b.rotateX(-Math.PI / 2); b.material.uniforms.uTime.value = t; b.material.uniforms.uPower.value = .22 + finale * .2; R.pools[i].visible = w.light !== undefined; if (w.light !== undefined) { R.pools[i].position.x = w.light; R.pools[i].position.z = z; R.pools[i].material.opacity = w.lit ? 1 : .4; } });
    }
    if (draw?.u) { draw.u.uTime.value = t; draw.u.uFlash.value = info.flash ? info.flash * .10 : 0; draw.u.uFade.value = info.fade ?? 0; }
  }
  // Hand each prop its station number so it can answer when someone comes close.
  let d = 0, r = 0; for (const s of STATIONS) { if (s.type === "display") atelier.live.displays[d++].userData.id = s.id; if (s.type === "rack") atelier.live.racks[r++].userData.id = s.id; }
  return { root, look, set, update, draw, sparkles, sign: atelier.live.sign, dispose() { runway.deck.dispose(); sun.shadow.dispose?.(); for (const s of spots) s.dispose(); } };
}
